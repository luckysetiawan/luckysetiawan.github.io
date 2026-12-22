// The portrait scrubs freely up to the reveal. Beyond it, each gesture moves one screen.
class SectionScroll {
  constructor(playback) {
    this.playback = playback;
    this.durationMs = 800;
    this.wheelThreshold = 60;
    this.wheelGapMs = 180;
    this.trackpadIdleMs = 90;
    this.trackpadBurstMs = 50;
    this.swipeWindowMs = 100;
    this.flickThreshold = 28;
    this.slowSpeed = .15; // CSS pixels per millisecond
    this.flickSpeed = .6;
    this.maxSnapSpeed = 1.2;
    this.lastWheel = -Infinity;
    this.scrubUntil = 0;
    this.frame = 0;

    window.addEventListener("wheel", event => this.wheel(event), { passive: false });
    window.addEventListener("touchstart", event => this.beginSwipe(event), { passive: true });
    window.addEventListener("touchmove", event => this.drag(event), { passive: false });
    window.addEventListener("touchend", event => this.endSwipe(event), { passive: true });
    window.addEventListener("touchcancel", () => this.endSwipe(), { passive: true });
    window.addEventListener("blur", () => {
      this.endSwipe();
      this.endTrackpad(true);
    });
    window.addEventListener("keydown", event => this.key(event));
    window.addEventListener("scroll", () => {
      // Scrollbar and browser navigation can take over before the idle timer.
      if (this.trackpad && Math.abs(window.scrollY - this.trackpad.expected) > 1) {
        this.clearTrackpad();
      }
      this.limitScrub();
    }, { passive: true });
    window.addEventListener("hashchange", () => {
      this.scrubUntil = 0;
      this.clearTrackpad();
    });
  }

  update({ revealY, sections }) {
    const previous = this.stops;
    this.stops = [this.playback.reduced.matches ? 0 : revealY, ...sections.map(section => section.top)];
    this.dragThreshold = Math.max(72, Math.min(160, window.innerHeight * .14));
    // Leave native scrolling available when zoom or large text makes a panel taller.
    this.fits = sections.every(section => section.height <= window.innerHeight + 1);

    // A gesture's starting coordinates no longer apply after a resize.
    const swipe = this.touch || this.trackpad;
    if (swipe && previous.some((y, i) => y !== this.stops[i])) {
      this.touch = null;
      this.clearTrackpad();
      if (swipe.dragging || swipe.resume !== null) return this.stops[swipe.index];
    }

    // A rotation can clamp scrollY in the middle of a slide. Land on the
    // same section in the new layout instead of restoring a partial offset.
    if (this.frame && previous[this.target] !== this.stops[this.target]) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      return this.stops[this.target];
    }
    return null;
  }

  enabled() {
    return this.fits && (!window.visualViewport || window.visualViewport.scale <= 1);
  }

  // A native gesture that starts in the film can coast past the reveal.
  // Keep its momentum in the intro until the visitor starts a new gesture.
  scrubbing(direction) {
    const before = window.scrollY < this.stops[0] - 1;
    this.scrubUntil = before && direction > 0 ? performance.now() + this.wheelGapMs : 0;
    return before;
  }

  limitScrub() {
    if (!this.scrubUntil || !this.playback.isActive()) return;
    const now = performance.now();
    if (now > this.scrubUntil) {
      this.scrubUntil = 0;
      return;
    }
    this.scrubUntil = now + this.wheelGapMs;
    if (window.scrollY >= this.stops[0] - 1) {
      this.wheelUsed = true;
      this.playback.scrollTo(this.stops[0]);
    }
  }

  nearest() {
    // Direct links and the scrollbar can leave us between stops.
    let index = 0;
    while (index + 1 < this.stops.length &&
           window.scrollY >= (this.stops[index] + this.stops[index + 1]) / 2) index++;
    return index;
  }

  wheel(event) {
    if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX) || !this.enabled()) return;

    const now = event.timeStamp;
    const gap = now - this.lastWheel;
    if (gap > this.wheelGapMs) {
      this.wheelUsed = false;
      this.wheelDistance = 0;
    }
    this.lastWheel = now;
    if (this.scrubbing(event.deltaY)) return;
    if (this.trackpad && event.deltaMode !== 0) this.clearTrackpad();
    const trackpad = this.trackpad || this.isTrackpad(event, gap);
    const grab = this.frame && trackpad && gap > this.wheelGapMs;
    // Ignore inertia even after the slide has finished. A fresh gesture can
    // take over a moving slide once the previous stream has gone quiet.
    if (event.momentum || this.wheelUsed || (this.frame && !grab)) {
      event.preventDefault();
      if (event.momentum) this.endTrackpad();
      this.wheelUsed = true;
      return;
    }

    const direction = Math.sign(event.deltaY);
    const index = this.nearest() + direction;
    if (!this.trackpad && !grab && this.stops[index] === undefined) return;
    event.preventDefault();
    if (trackpad) {
      this.dragTrackpad(event.deltaY, now, gap);
      return;
    }

    // Mouse notches retain the original accumulated threshold and fixed slide.
    if (Math.sign(this.wheelDistance) !== direction) this.wheelDistance = 0;
    const unit = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? window.innerHeight : 1;
    this.wheelDistance += event.deltaY * unit;
    if (Math.abs(this.wheelDistance) >= this.wheelThreshold) {
      this.wheelUsed = true;
      this.move(index);
    }
  }

  isTrackpad(event, gap) {
    // Both devices send wheel events. Keep line, page and coarse pixel steps
    // discrete. Rapidly varying deltas can disambiguate a larger first step.
    const size = Math.abs(event.deltaY);
    const varying = this.wheelDistance && gap < this.trackpadBurstMs &&
      Math.abs(this.wheelDistance) !== size;
    return event.deltaMode === 0 && size < this.wheelThreshold &&
      (size < 28 || event.deltaX !== 0 || varying);
  }

  dragTrackpad(delta, time, gap) {
    if (!this.trackpad) {
      const pending = gap < this.trackpadBurstMs ? this.wheelDistance : 0;
      // Wheel events lack a touchstart timestamp. Allow one frame for the first delta.
      this.trackpad = {
        ...this.beginDrag(time - (pending ? gap : 0) - 16),
        dy: pending, dragging: true, lastDelta: 0, decreasing: 0
      };
      this.wheelDistance = 0;
    }
    const pad = this.trackpad;
    // Without a momentum flag, a sustained taper after a flick is usually inertia.
    const decreasing = delta * pad.lastDelta > 0 && Math.abs(delta) < Math.abs(pad.lastDelta);
    if (!decreasing) pad.peak = Math.abs(delta);
    pad.decreasing = decreasing ? pad.decreasing + 1 : 0;
    if (pad.decreasing >= 4 && pad.peak >= 12 && Math.abs(delta) < pad.peak / 2) {
      this.endTrackpad();
      return;
    }
    pad.lastDelta = delta;
    pad.dy += delta;
    this.follow(pad, pad.dy, time);
    pad.expected = window.scrollY;
    clearTimeout(this.trackpadTimer);
    this.trackpadTimer = setTimeout(() => this.endTrackpad(), this.trackpadIdleMs);
  }

  clearTrackpad() {
    clearTimeout(this.trackpadTimer);
    this.trackpad = null;
  }

  endTrackpad(cancelled = false) {
    const pad = this.trackpad;
    if (!pad) return;
    this.clearTrackpad();
    this.wheelUsed = true;
    // The idle timer detects release. Its delay is not part of the swipe.
    this.settle(pad, cancelled);
  }

  beginDrag(time) {
    const resume = this.frame ? this.target : null;
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    return {
      from: window.scrollY, index: this.nearest(), resume,
      velocity: 0, samples: [{ dy: 0, time }]
    };
  }

  beginSwipe(event) {
    this.clearTrackpad();
    this.scrubUntil = 0;
    if (event.touches.length !== 1 || !this.enabled()) {
      this.endSwipe();
      return;
    }

    const finger = event.touches[0];
    this.touch = { ...this.beginDrag(event.timeStamp), x: finger.clientX, y: finger.clientY };
  }

  drag(event) {
    const touch = this.touch;
    if (!touch || !event.cancelable || event.defaultPrevented || event.touches.length !== 1) return;
    const finger = event.touches[0];
    const dy = touch.y - finger.clientY;
    if (!touch.dragging) {
      if (this.scrubbing(dy)) return;
      // Leave horizontal gestures and rewinding the portrait to the browser.
      if (Math.abs(dy) <= Math.abs(finger.clientX - touch.x) ||
          (dy < 0 && touch.from <= this.stops[0] + 1)) {
        this.endSwipe();
        return;
      }
      touch.dragging = true;
    }
    event.preventDefault();
    this.follow(touch, dy, event.timeStamp);
  }

  follow(swipe, dy, time) {
    this.recordSwipe(swipe, dy, time);
    if (this.playback.reduced.matches) return;

    // Keep the starting section fixed even when the gesture crosses a midpoint.
    const min = this.stops[swipe.index - 1] ?? this.stops[0];
    const max = this.stops[swipe.index + 1] ?? this.stops.at(-1);
    this.position(Math.round(Math.max(min, Math.min(max, swipe.from + dy))));
  }

  recordSwipe(swipe, dy, time) {
    const { samples } = swipe;
    const last = samples.at(-1);
    const delta = dy - last.dy;
    // Discard momentum on a reversal, allowing a couple of pixels of finger jitter.
    if (Math.abs(delta) > 2 && delta * (last.dy - samples[0].dy) < 0) {
      samples.splice(0, samples.length - 1);
    }
    samples.push({ dy, time });
    while (time - samples[0].time > this.swipeWindowMs) samples.shift();
  }

  swipeStep(swipe) {
    const { dy, time } = swipe.samples.at(-1);
    const direction = Math.sign(dy);
    const first = swipe.samples[0];
    const elapsed = Math.max(16, time - first.time);
    swipe.velocity = (dy - first.dy) / elapsed;
    const speed = direction * swipe.velocity;
    const fraction = (speed - this.slowSpeed) / (this.flickSpeed - this.slowSpeed);
    const threshold = this.dragThreshold +
      (this.flickThreshold - this.dragThreshold) * Math.max(0, Math.min(1, fraction));
    return Math.abs(dy) >= threshold ? direction : 0;
  }

  endSwipe(event) {
    const touch = this.touch;
    this.touch = null;
    if (!touch) return;
    if (!touch.dragging) {
      if (touch.resume !== null) this.move(touch.resume, touch);
      return;
    }
    // A hold before lifting removes the boost from an earlier flick.
    if (event) this.recordSwipe(touch, touch.y - event.changedTouches[0].clientY, event.timeStamp);
    this.settle(touch, !event);
  }

  settle(swipe, cancelled) {
    const step = cancelled ? 0 : this.swipeStep(swipe);
    const index = swipe.index + step;
    this.move(this.stops[index] === undefined ? swipe.index : index, swipe);
  }

  key(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.isContentEditable || event.target.closest?.("input, textarea, select, button") ||
        !this.enabled()) return;
    const direction = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1, " ": event.shiftKey ? -1 : 1 }[event.key];
    if (!direction || this.scrubbing(direction)) return;
    this.clearTrackpad();
    const index = this.nearest() + direction;
    if (!this.frame && this.stops[index] === undefined) return;
    event.preventDefault();
    if (!this.frame && !event.repeat) this.move(index);
  }

  position(y) {
    if (window.scrollY === y) return;
    this.playback.scrollTo(y);
    this.playback.renderNow();
  }

  snapDuration(distance, speed) {
    // Keep most of the slide time even on a flick. A short pull can still
    // return quickly without spending a full slide on the last few pixels.
    const pace = Math.min(1, speed / this.maxSnapSpeed);
    const fullScreenMs = this.durationMs - 160 * pace;
    const remaining = Math.min(1, distance / window.innerHeight);
    return 200 + (fullScreenMs - 200) * remaining;
  }

  slideProgress(time, slope) {
    // The first control point sets the initial speed. Start at rest for
    // mouse and keyboard input or carry the release velocity after a drag.
    const x1 = .26, x2 = .44;
    const y1 = Math.min(.86, x1 * slope);
    // Solve the curve's x coordinate for elapsed time before sampling y.
    let u = time;
    for (let i = 0; i < 4; i++) {
      const v = 1 - u;
      const x = 3 * v * v * u * x1 + 3 * v * u * u * x2 + u ** 3;
      const dx = 3 * (v * v * x1 + 2 * v * u * (x2 - x1) + u * u * (1 - x2));
      u -= (x - time) / dx;
    }
    const v = 1 - u;
    return 3 * v * v * u * y1 + 3 * v * u * u * .985 + u ** 3;
  }

  move(index, swipe = null) {
    const from = window.scrollY;
    // A direct link may have positioned the heading below the fixed logo.
    // Restore that exact offset on a short pull, unless we grabbed a moving slide.
    const returning = swipe?.index === index && swipe.resume === null;
    const to = returning ? swipe.from : this.stops[index];
    const distance = to - from;
    if (!distance) return;
    if (this.playback.reduced.matches) {
      this.position(to);
      return;
    }
    // Ignore momentum away from the destination on canceled swipes.
    const speed = swipe ? Math.max(0, Math.sign(distance) * swipe.velocity) : 0;
    const duration = swipe ? this.snapDuration(Math.abs(distance), speed) : this.durationMs;
    const slope = speed * duration / Math.abs(distance);
    this.target = index;
    const start = performance.now();
    let expected = from;
    const tick = now => {
      this.frame = 0;
      // A link, the scrollbar or a browser history action takes precedence.
      if (Math.abs(window.scrollY - expected) > 1) return;
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = this.slideProgress(t, slope);
      expected = Math.round(from + distance * eased);
      this.position(expected);
      if (t < 1) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }
}
