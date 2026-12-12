// Own the automatic scroll only until the first interaction or navigation.
class IntroPlayback {
  constructor(reduced, render) {
    this.holdMs = 500;
    this.travelMs = 2500;
    this.render = render;
    const navigation = performance.getEntriesByType("navigation")[0];
    const atStart = window.scrollY === 0 && !location.hash && !document.hidden &&
      !reduced.matches && navigation?.type !== "back_forward";
    this.phase = atStart ? "waiting" : "manual";
    this.commandedY = 0;

    const cancel = () => this.cancel();
    for (const event of ["wheel", "touchstart", "pointerdown", "keydown", "pagehide"]) {
      window.addEventListener(event, cancel, { capture: true, passive: true });
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancel();
    });
    window.addEventListener("scroll", () => {
      // Also catch native scrollbar drags and scroll restoration.
      if (this.phase === "fallback" && window.scrollY > 0) this.phase = "manual";
      if (Math.abs(window.scrollY - this.commandedY) > 1) cancel();
      render();
    }, { passive: true });
  }

  cancel(phase = "manual") {
    if (this.phase !== "waiting" && this.phase !== "playing") return;
    this.phase = phase;
    cancelAnimationFrame(this.animation);
    this.render();
  }

  async start(ready, destination) {
    if (this.phase !== "waiting") return;
    const hold = new Promise(resolve => setTimeout(resolve, this.holdMs));
    // If a startup asset stalls, give visitors the poster and manual control.
    const timeout = setTimeout(() => this.cancel("fallback"), 3000);
    try {
      await Promise.all([hold, ready]);
    } catch {
      this.cancel("fallback");
    } finally {
      clearTimeout(timeout);
    }
    if (this.phase !== "waiting") return;
    if (window.scrollY !== 0) {
      this.cancel();
      return;
    }

    this.phase = "playing";
    const beginning = performance.now();
    const tick = now => {
      const elapsed = Math.min(1, Math.max(0, (now - beginning) / this.travelMs));
      const eased = (1 - Math.cos(elapsed * Math.PI)) / 2;
      this.commandedY = Math.round(destination() * eased);
      window.scrollTo(0, this.commandedY);
      if (elapsed < 1) this.animation = requestAnimationFrame(tick);
      else this.phase = "complete";
      this.render();
    };
    this.animation = requestAnimationFrame(tick);
  }
}
