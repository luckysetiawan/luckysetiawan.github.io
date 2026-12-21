// Each exported image represents the same amount of time in the original footage.
class IntroPlayback {
  static resolveAnchor() {
    // A trailing "#" and a URL without a fragment both have an empty location.hash.
    const hashStart = location.href.indexOf("#");
    if (hashStart === -1) return "";

    let id = location.hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // A malformed escape can still be part of a literal element ID.
    }
    if (id && document.getElementById(id)) return id;

    // Remove obsolete routes such as #/3 without navigating or adding a history entry.
    try {
      history.replaceState(history.state, "", location.href.slice(0, hashStart));
    } catch {
      // Playback can still start when the browser disallows URL changes.
    }
    return "top";
  }

  constructor({ reduced, isActive, scheduleRender, renderNow, onInactiveScroll, destination, prepare, frameRate, count }) {
    this.returnDelayMs = 500;
    this.frameMs = 1000 / frameRate;
    this.travelMs = (count - 1) * this.frameMs;
    this.loadTimeoutMs = 12000;
    this.prepare = prepare;
    this.scheduleRender = scheduleRender;
    this.renderNow = renderNow;
    this.reduced = reduced;
    this.isActive = isActive;
    this.destination = destination;
    const anchor = IntroPlayback.resolveAnchor();
    const atStart = window.scrollY === 0 && (!anchor || anchor === "top") && !reduced.matches;
    this.phase = atStart ? "waiting" : "manual";
    this.commandedY = null;

    const input = { capture: true, passive: true };
    const interrupt = () => this.interrupt();
    window.addEventListener("keydown", interrupt, input);
    window.addEventListener("wheel", interrupt, input);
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
    window.addEventListener("hashchange", () => {
      if (IntroPlayback.resolveAnchor() !== "top" || reduced.matches) return;
      // An obsolete route has no native scroll target. Treat it like the corner logo.
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      // Changing only the fragment at frame 1 may produce no scroll event.
      if (this.phase === "manual" || this.phase === "complete") {
        this.phase = "paused";
        this.scheduleReturn();
      }
    });
    window.addEventListener("scroll", () => {
      if (!this.isActive()) return onInactiveScroll();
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

  interrupt() {
    // Only actual scrolling takes over during startup. A tap can leave the page at frame 1.
    if (!this.isActive() || (this.phase !== "playing" && this.phase !== "paused")) return;
    this.cancel();
    this.scheduleReturn();
  }

  suspend() {
    this.touching = false;
    this.commandedY = null;
    this.cancel("paused");
  }

  scrollTo(y) {
    if (window.scrollY === y) return;
    this.commandedY = y;
    window.scrollTo(0, y);
  }

  scheduleReturn() {
    clearTimeout(this.returnTimer);
    this.stopWaiting();
    if (this.reduced.matches || !this.isActive() || window.scrollY >= this.destination() - 1) return;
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
    // A background preload has no playback deadline until the tab becomes visible.
    if (!this.isActive()) {
      this.suspend();
      return;
    }
    const initial = this.phase === "waiting";
    if (!initial && this.phase !== "paused") return;
    clearTimeout(this.returnTimer);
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
    if (this.reduced.matches || !this.isActive() || window.scrollY >= target - 1) {
      this.cancel();
      return;
    }

    // Let the filmed movement slow down naturally. Resume on the same timeline.
    let progress = Math.max(0, window.scrollY / target);
    this.phase = "playing";
    let lastY = window.scrollY;
    let previous = performance.now();
    const tick = now => {
      if (!this.isActive() || this.phase !== "playing") return;
      // After a busy display tick, stretch the shot instead of skipping through the pose.
      const delta = Math.min(this.frameMs, Math.max(0, now - previous));
      previous = now;
      progress = Math.min(1, progress + delta / this.travelMs);
      const next = Math.round(this.destination() * progress);
      if (progress < 1) this.animation = requestAnimationFrame(tick);
      else this.phase = "complete";
      if (next !== lastY) {
        lastY = next;
        this.scrollTo(next);
        // Already inside requestAnimationFrame. Queuing another one loses display ticks.
        this.renderNow();
      }
    };
    this.animation = requestAnimationFrame(tick);
  }
}
