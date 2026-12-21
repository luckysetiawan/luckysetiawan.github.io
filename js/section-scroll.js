// The portrait scrubs freely up to the reveal. Beyond it, each gesture moves one screen.
class SectionScroll {
  constructor(playback) {
    this.playback = playback;
    this.durationMs = 540;
    this.wheelThreshold = 60;
    this.wheelGapMs = 180;
    this.swipeWindowMs = 100;
    this.flickThreshold = 28;
    this.slowSpeed = .15; // CSS pixels per millisecond
    this.flickSpeed = .6;
    this.lastWheel = -Infinity;
    this.scrubUntil = 0;
    this.frame = 0;

    window.addEventListener("wheel", event => this.wheel(event), { passive: false });
    window.addEventListener("touchstart", event => this.beginSwipe(event), { passive: true });
    window.addEventListener("touchmove", event => this.drag(event), { passive: false });
    window.addEventListener("touchend", event => this.endSwipe(event), { passive: true });
    window.addEventListener("touchcancel", () => this.endSwipe(), { passive: true });
    window.addEventListener("blur", () => this.endSwipe());
    window.addEventListener("keydown", event => this.key(event));
    window.addEventListener("scroll", () => this.limitScrub(), { passive: true });
    window.addEventListener("hashchange", () => { this.scrubUntil = 0; });
  }

  update({ revealY, sections }) {
    const previous = this.stops;
    this.stops = [this.playback.reduced.matches ? 0 : revealY, ...sections.map(section => section.top)];
    this.dragThreshold = Math.max(72, Math.min(160, window.innerHeight * .14));
    // Leave native scrolling available when zoom or large text makes a panel taller.
    this.fits = sections.every(section => section.height <= window.innerHeight + 1);

    // A finger's original coordinates no longer apply after a rotation.
    if (this.touch && previous.some((y, i) => y !== this.stops[i])) {
      const touch = this.touch;
      this.touch = null;
      if (touch.dragging || touch.resume !== null) return this.stops[touch.index];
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

    const now = performance.now();
    if (now - this.lastWheel > this.wheelGapMs) {
      this.wheelUsed = false;
      this.wheelDistance = 0;
    }
    this.lastWheel = now;
    if (this.scrubbing(event.deltaY)) return;
    // Consume the tail of a trackpad flick even if it outlasts the animation.
    if (this.frame || this.wheelUsed) {
      event.preventDefault();
      this.wheelUsed = true;
      return;
    }

    const direction = Math.sign(event.deltaY);
    const index = this.nearest() + direction;
    if (this.stops[index] === undefined) return;
    event.preventDefault();
    if (Math.sign(this.wheelDistance) !== direction) this.wheelDistance = 0;
    const unit = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? window.innerHeight : 1;
    this.wheelDistance += event.deltaY * unit;
    if (Math.abs(this.wheelDistance) >= this.wheelThreshold) {
      this.wheelUsed = true;
      this.move(index);
    }
  }

  beginSwipe(event) {
    this.scrubUntil = 0;
    if (event.touches.length !== 1 || !this.enabled()) {
      this.endSwipe();
      return;
    }

    // A second swipe can grab a slide while it is settling.
    const finger = event.touches[0];
    this.touch = {
      x: finger.clientX, y: finger.clientY, from: window.scrollY,
      index: this.nearest(), resume: this.frame ? this.target : null,
      samples: [{ dy: 0, time: event.timeStamp }],
      dragging: false
    };
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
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
    this.recordSwipe(touch, dy, event.timeStamp);
    if (this.playback.reduced.matches) return;

    // Keep the starting section fixed even when the finger crosses a midpoint.
    const min = this.stops[touch.index - 1] ?? this.stops[0];
    const max = this.stops[touch.index + 1] ?? this.stops.at(-1);
    this.position(Math.round(Math.max(min, Math.min(max, touch.from + dy))));
  }

  recordSwipe(touch, dy, time) {
    const { samples } = touch;
    const last = samples.at(-1);
    const delta = dy - last.dy;
    // Discard momentum on a reversal, allowing a couple of pixels of finger jitter.
    if (Math.abs(delta) > 2 && delta * (last.dy - samples[0].dy) < 0) {
      samples.splice(0, samples.length - 1);
    }
    samples.push({ dy, time });
    while (time - samples[0].time > this.swipeWindowMs) samples.shift();
  }

  swipeStep(touch, event) {
    const dy = touch.y - event.changedTouches[0].clientY;
    const direction = Math.sign(dy);
    // Include the lift time so holding still removes the boost from an earlier flick.
    this.recordSwipe(touch, dy, event.timeStamp);
    const first = touch.samples[0];
    const elapsed = Math.max(16, event.timeStamp - first.time);
    const speed = direction * (dy - first.dy) / elapsed;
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
    const step = event ? this.swipeStep(touch, event) : 0;
    const index = touch.index + step;
    this.move(this.stops[index] === undefined ? touch.index : index, touch);
  }

  key(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.isContentEditable || event.target.closest?.("input, textarea, select, button") ||
        !this.enabled()) return;
    const direction = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1, " ": event.shiftKey ? -1 : 1 }[event.key];
    if (!direction || this.scrubbing(direction)) return;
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
    // Ease out from the release point. A short pull only needs a quick return.
    const duration = swipe ? Math.min(420, 160 + Math.abs(distance) * .29) : this.durationMs;
    this.target = index;
    const start = performance.now();
    let expected = from;
    const tick = now => {
      this.frame = 0;
      // A link, the scrollbar or a browser history action takes precedence.
      if (Math.abs(window.scrollY - expected) > 1) return;
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = swipe ? 1 - (1 - t) ** 2 : t * t * (3 - 2 * t);
      expected = Math.round(from + distance * eased);
      this.position(expected);
      if (t < 1) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }
}
