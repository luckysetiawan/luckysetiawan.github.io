// Share one scroll curve between the opening and subsequent returns.
class IntroPlayback {
  constructor(reduced, render, destination, prepare) {
    this.holdMs = 500;
    this.travelMs = 2500;
    this.loadTimeoutMs = 12000;
    this.prepare = prepare;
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
      if (this.phase !== "paused") this.cancel();
      this.phase = "manual";
      this.scheduleReturn();
      render();
    }, { passive: true });
  }

  scheduleReturn() {
    clearTimeout(this.returnTimer);
    this.stopWaiting();
    if (this.reduced.matches || document.hidden || window.scrollY >= this.destination() - 1) return;
    this.phase = "paused";
    if (!this.touching) this.returnTimer = setTimeout(() => this.start(), this.holdMs);
  }

  stopWaiting() {
    clearTimeout(this.timeout);
    this.attempt = null;
  }

  cancel(phase = "manual") {
    if (!["waiting", "paused", "playing"].includes(this.phase)) return;
    this.phase = phase;
    this.stopWaiting();
    clearTimeout(this.returnTimer);
    cancelAnimationFrame(this.animation);
    this.render();
  }

  async start() {
    const initial = this.phase === "waiting";
    if (!initial && this.phase !== "paused") return;
    this.stopWaiting();
    // A late load must never restart a cancelled opening or an older return.
    const attempt = this.attempt = {};
    const fallback = () => {
      if (this.attempt === attempt) this.cancel("fallback");
    };
    // Start the deadline before window.load, which can itself wait on an image.
    this.timeout = setTimeout(fallback, this.loadTimeoutMs);
    try {
      const hold = initial && new Promise(resolve => {
        const delay = () => setTimeout(resolve, this.holdMs);
        if (document.readyState === "complete") delay();
        else window.addEventListener("load", delay, { once: true });
      });
      await Promise.all([hold, this.prepare()]);
    } catch {
      fallback();
      return;
    }
    if (this.attempt !== attempt) return;
    this.stopWaiting();
    if (initial && window.scrollY !== 0) this.cancel();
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
    let lastY = window.scrollY;
    const beginning = performance.now();
    const tick = now => {
      const elapsed = Math.min(1, offset + Math.max(0, now - beginning) / this.travelMs);
      const eased = (1 - Math.cos(elapsed * Math.PI)) / 2;
      const next = Math.round(this.destination() * eased);
      if (elapsed < 1) this.animation = requestAnimationFrame(tick);
      else this.phase = "complete";
      if (next !== lastY) {
        lastY = next;
        this.commandedY = next;
        window.scrollTo(0, next);
        this.render();
      }
    };
    this.animation = requestAnimationFrame(tick);
  }
}
