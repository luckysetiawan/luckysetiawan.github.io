// Share one scroll curve between the opening and subsequent returns.
class IntroPlayback {
  constructor(reduced, render, destination) {
    this.holdMs = 500;
    this.travelMs = 2500;
    this.render = render;
    this.reduced = reduced;
    this.destination = destination;
    const navigation = performance.getEntriesByType("navigation")[0];
    const atStart = window.scrollY === 0 && !location.hash && !document.hidden &&
      !reduced.matches && navigation?.type !== "back_forward";
    this.phase = atStart ? "waiting" : "manual";
    this.commandedY = null;

    const input = { capture: true, passive: true };
    const interrupt = () => this.cancel();
    window.addEventListener("keydown", interrupt, input);
    window.addEventListener("wheel", () => {
      // Trackpads can keep sending deltas after reaching the top.
      if (this.phase === "paused") this.scheduleReturn();
      else interrupt();
    }, input);
    window.addEventListener("pointerdown", interrupt, input);
    // Native touch scrolling can cancel pointer events before the finger lifts.
    window.addEventListener("touchstart", () => {
      this.touching = true;
      interrupt();
    }, input);
    const release = event => {
      this.touching = event.touches.length > 0;
      if (this.phase === "paused") this.scheduleReturn();
    };
    window.addEventListener("touchend", release, input);
    window.addEventListener("touchcancel", release, input);
    const suspend = () => {
      this.touching = false;
      interrupt();
    };
    window.addEventListener("pagehide", suspend);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) suspend();
    });
    window.addEventListener("scroll", () => {
      // A scroll event from the last tick can arrive after input cancels playback.
      const commanded = this.commandedY;
      this.commandedY = null;
      if (commanded !== null && Math.abs(window.scrollY - commanded) <= 1) return;
      this.cancel();
      this.phase = "manual";
      this.scheduleReturn();
      render();
    }, { passive: true });
  }

  get active() {
    return this.phase === "waiting" || this.phase === "paused" || this.phase === "playing";
  }

  scheduleReturn() {
    clearTimeout(this.returnTimer);
    if (this.reduced.matches || document.hidden || window.scrollY >= this.destination() - 1) return;
    this.phase = "paused";
    if (!this.touching) this.returnTimer = setTimeout(() => this.play(), this.holdMs);
  }

  cancel(phase = "manual") {
    if (!this.active) return;
    this.phase = phase;
    clearTimeout(this.returnTimer);
    cancelAnimationFrame(this.animation);
    this.render();
  }

  async start(ready) {
    if (this.phase !== "waiting") return;
    const hold = new Promise(resolve => setTimeout(resolve, this.holdMs));
    // If a startup asset stalls, give visitors the poster and manual control.
    const fallback = () => {
      if (this.phase === "waiting") this.cancel("fallback");
    };
    const timeout = setTimeout(fallback, 3000);
    try {
      await Promise.all([hold, ready]);
    } catch {
      fallback();
    } finally {
      clearTimeout(timeout);
    }
    if (this.phase !== "waiting") return;
    if (window.scrollY !== 0) this.cancel();
    else this.play();
  }

  play() {
    const target = this.destination();
    if (this.reduced.matches || document.hidden || window.scrollY >= target - 1) {
      this.cancel();
      return;
    }

    // Invert the opening's easing to resume at the same position and velocity.
    const progress = Math.max(0, window.scrollY / target);
    const offset = Math.acos(1 - 2 * progress) / Math.PI;
    this.phase = "playing";
    this.commandedY = window.scrollY;
    const beginning = performance.now();
    const tick = now => {
      const elapsed = Math.min(1, offset + Math.max(0, now - beginning) / this.travelMs);
      const eased = (1 - Math.cos(elapsed * Math.PI)) / 2;
      this.commandedY = Math.round(this.destination() * eased);
      window.scrollTo(0, this.commandedY);
      if (elapsed < 1) this.animation = requestAnimationFrame(tick);
      else this.phase = "complete";
      this.render();
    };
    this.animation = requestAnimationFrame(tick);
  }
}
