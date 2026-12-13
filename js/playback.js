// Each exported image represents the same amount of time in the original footage.
class IntroPlayback {
  constructor({ reduced, scheduleRender, renderNow, destination, prepare, frameRate, count }) {
    this.returnDelayMs = 500;
    this.frameMs = 1000 / frameRate;
    this.travelMs = (count - 1) * this.frameMs;
    this.loadTimeoutMs = 12000;
    this.prepare = prepare;
    this.scheduleRender = scheduleRender;
    this.renderNow = renderNow;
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
      scheduleRender();
    }, { passive: true });
  }

  scheduleReturn() {
    clearTimeout(this.returnTimer);
    this.stopWaiting();
    if (this.reduced.matches || document.hidden || window.scrollY >= this.destination() - 1) return;
    this.phase = "paused";
    if (!this.touching) this.returnTimer = setTimeout(() => this.start(), this.returnDelayMs);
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
    this.scheduleRender();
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
      await this.prepare();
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

    // Let the filmed movement slow down naturally. Resume on the same timeline.
    let progress = Math.max(0, window.scrollY / target);
    this.phase = "playing";
    let lastY = window.scrollY;
    let previous = performance.now();
    const tick = now => {
      // After a busy display tick, stretch the shot instead of skipping through the pose.
      const delta = Math.min(this.frameMs, Math.max(0, now - previous));
      previous = now;
      progress = Math.min(1, progress + delta / this.travelMs);
      const next = Math.round(this.destination() * progress);
      if (progress < 1) this.animation = requestAnimationFrame(tick);
      else this.phase = "complete";
      if (next !== lastY) {
        lastY = next;
        this.commandedY = next;
        window.scrollTo(0, next);
        // Already inside requestAnimationFrame. Queuing another one loses display ticks.
        this.renderNow();
      }
    };
    this.animation = requestAnimationFrame(tick);
  }
}
