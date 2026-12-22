// Compressed files live for one screen variant. Only nearby motion frames become bitmaps.
class FrameSequence {
  constructor(context, poster, still, count, urlFor, onFrame, motionURL) {
    this.context = context;
    this.canvas = context.canvas;
    this.poster = poster;
    this.still = still;
    this.stillReadyAt = null;
    this.count = count;
    this.urlFor = urlFor;
    this.onFrame = onFrame;
    this.ahead = 4;
    this.behind = 2;
    this.drawn = 1;
    this.target = 0;
    this.frames = new Map();
    this.previews = new Map();
    this.previewStep = Math.ceil(count / 12);
    this.pending = new Map();
    this.files = new Map();
    this.queue = [];
    this.controller = new AbortController();
    this.canFetch = location.protocol !== "file:" && typeof createImageBitmap === "function";

    this.selectingSource = true;
    this.preloaded = this.preload(motionURL);
  }

  download(index) {
    if (!this.files.has(index)) {
      const url = this.urlFor(index);
      const request = this.canFetch
        ? fetch(url, { signal: this.controller.signal }).then(response => {
            if (!response.ok) throw new Error("Missing portrait frame " + index);
            return response.blob();
          })
        : new Promise((resolve, reject) => {
            // Direct file previews cannot fetch blobs. Let the browser cache the image.
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = url;
          });
      this.files.set(index, request.catch(() => null));
    }
    return this.files.get(index);
  }

  async preload(motionURL) {
    try {
      await Promise.all([this.poster.decode(), this.loadMotion(motionURL)]);
      return !this.controller.signal.aborted;
    } catch {
      return false;
    }
  }

  async loadStill() {
    if (this.controller.signal.aborted || this.still.hasAttribute("src")) return;
    this.still.src = this.urlFor(this.count);
    try {
      await this.still.decode();
    } catch {
      // Keep the last motion frame visible if the full-resolution image is unavailable.
      return;
    }
    if (this.controller.signal.aborted) return;
    this.stillReadyAt = performance.now();
    this.onFrame();
  }

  async loadMotion(url) {
    const { signal } = this.controller;
    try {
      this.clip = await MotionClip.load(url, this.count, signal);
    } catch {
      // Older browsers and deployments without the optional clip use the image sequence.
      this.clip = null;
    }
    if (signal.aborted) return;
    this.selectingSource = false;
    this.pump();
    if (!this.clip) await this.preloadImages();
    // Give motion the available bandwidth first. Playback can begin while the still loads.
    this.loadStill();
  }

  async preloadImages() {
    // The poster and final image already own requests 1 and count.
    let next = 2;
    const worker = async () => {
      while (next < this.count && !this.controller.signal.aborted) {
        if (!await this.download(next++)) throw new Error("Portrait download failed");
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
  }

  async prepare() {
    // Releasing a long touch can resume a trimmed sequence without a new scroll event.
    if (!this.target) this.seek(this.drawn);
    const start = this.target;
    if (!await this.preloaded) throw new Error("Portrait unavailable");
    if (!start || this.target !== start) return;

    // Manual rewinds may have warmed the opposite direction. Prime forward playback.
    this.seek(start);
    while (this.pending.size) {
      await Promise.all(this.pending.values());
      if (this.target !== start) return;
    }
    if (this.recovery && !await this.recovery) throw new Error("Motion recovery failed");
    for (let i = Math.max(2, start); i <= Math.min(start + this.ahead, this.count - 1); i++) {
      if (!this.frames.has(i)) throw new Error("Opening frame unavailable");
    }
  }

  inWindow(index) {
    return !this.controller.signal.aborted &&
      ((index >= this.first && index <= this.last) || index === this.previous);
  }

  async decode(index) {
    if (this.clip) {
      try {
        return await this.clip.decode(index);
      } catch {
        // The device can reclaim its video decoder, including during a background pause.
        if (this.controller.signal.aborted || !this.target) return null;
        this.clip.trim();
        this.clip = null;
        this.recovery = this.preloadImages().then(() => !this.controller.signal.aborted, () => false);
      }
    }
    const file = await this.download(index);
    if (!file || !this.inWindow(index)) return null;
    if (this.canFetch) return createImageBitmap(file);
    await file.decode();
    return file;
  }

  // Replace queued work on every seek. At most two decodes can outlive a direction change.
  pump() {
    if (this.controller.signal.aborted) return;
    // While the clip is loading, only an explicit manual seek needs a WebP.
    if (this.selectingSource && this.target === 1) return;
    const limit = this.clip || this.selectingSource ? 1 : 2;
    while (this.queue.length && this.pending.size < limit) {
      const index = this.queue.shift();
      if (this.selectingSource && index !== this.target) continue;
      if (this.frames.has(index) || this.pending.has(index)) continue;
      const work = this.decode(index).catch(() => null).then(frame => {
        this.pending.delete(index);
        if (frame && this.inWindow(index)) {
          this.frames.set(index, frame);
          if (index === this.target || index === this.previous) this.onFrame();
        } else {
          frame?.close?.();
        }
        this.pump();
      });
      this.pending.set(index, work);
    }
  }

  seek(index) {
    const delta = index - this.target;
    // A return to the top always needs frames 2-5 next, even after rewinding.
    const direction = index > 1 && delta < 0 ? -1 : 1;
    const jump = index !== 1 && Math.abs(delta) > this.behind;
    // During a jump keep one recent target available while the newest one decodes.
    this.previous = jump ? this.target : 0;
    this.target = index;
    this.first = index - (direction > 0 ? this.behind : this.ahead);
    this.last = Math.min(this.count - 1, this.first + this.ahead + this.behind);
    this.first = Math.max(2, this.last - this.ahead - this.behind);
    for (const [cached, frame] of this.frames) {
      if (!this.inWindow(cached)) {
        frame.close?.();
        this.frames.delete(cached);
      }
    }

    this.queue.length = 0;
    const steps = jump ? 0 : this.ahead;
    for (let offset = 0; offset <= steps; offset++) {
      const nearby = index + direction * offset;
      if (nearby > 1 && nearby < this.count) this.queue.push(nearby);
    }
    this.pump();
  }

  // Keep at most twelve small seek previews from frames we already painted.
  // They are only used while a large jump waits for another video group.
  rememberPreview(index) {
    if (!this.clip || index % this.previewStep || this.previews.has(index)) return;
    const preview = document.createElement("canvas");
    preview.width = Math.round(this.canvas.width * .4);
    preview.height = Math.round(this.canvas.height * .4);
    const context = preview.getContext("2d", { alpha: false });
    if (!context) return;
    context.drawImage(this.canvas, 0, 0, preview.width, preview.height);
    this.previews.set(index, preview);
  }

  paintMotion(index) {
    const frame = this.frames.get(index);
    this.previewing = !frame;
    if (!frame) {
      this.context.drawImage(this.previews.get(index), 0, 0, this.canvas.width, this.canvas.height);
      return;
    }
    const width = frame.displayWidth ?? frame.width;
    const height = frame.displayHeight ?? frame.height;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.context.drawImage(frame, 0, 0);
    this.rememberPreview(index);
  }

  draw(index) {
    // A manual jump to the end can precede even the motion download.
    const waitingForStill = index === this.count && this.stillReadyAt === null;
    if (waitingForStill) this.loadStill();
    const target = waitingForStill ? this.count - 1 : index;
    const changed = target !== this.target;
    if (!changed && target === this.drawn && !this.previewing) return;

    // Choose before eviction. Only advance toward the requested frame, never past it.
    let next = target;
    if (target > 1 && target < this.count && !this.frames.has(target)) {
      next = this.drawn;
      for (const cached of this.frames.keys()) {
        if ((cached - next) * (target - cached) > 0) next = cached;
      }
      if (Math.abs(target - next) > this.behind) {
        for (const cached of this.previews.keys()) {
          if (cached === target || (cached - next) * (target - cached) > 0) next = cached;
        }
      }
    }
    if (next !== this.drawn || (this.previewing && this.frames.has(next))) {
      if (next === 1 || next === this.count) {
        this.previewing = false;
        if (next === 1) this.canvas.hidden = true;
      } else {
        this.paintMotion(next);
        if (this.canvas.hidden) this.canvas.hidden = false;
      }
      this.drawn = next;
    }
    if (changed) this.seek(target);
  }

  blendStill(progress, blendFrames, blendMs) {
    // Rounding selects the last picture half a frame before the scroll ends.
    let fraction = 0;
    if (this.drawn === this.count) {
      fraction = 1;
    } else if (this.stillReadyAt !== null && blendFrames > 0 && this.drawn >= this.count - blendFrames) {
      const remaining = (1 - progress) * (this.count - 1) - .5;
      fraction = Math.max(0, Math.min(1, 1 - remaining / blendFrames));
    }

    // A late decode can finish after scrolling stops. Limit the blend by time
    // since decode, while allowing an immediate rewind to any earlier frame.
    const t = fraction > 0 ? Math.min(fraction, (performance.now() - this.stillReadyAt) / blendMs) : 0;
    const opacity = t * t * (3 - 2 * t);
    if (opacity !== this.stillOpacity) {
      this.stillOpacity = opacity;
      this.still.style.opacity = opacity;
      if (this.still.hidden !== (opacity === 0)) this.still.hidden = opacity === 0;
      if (opacity === 1) this.canvas.hidden = true;
    }
    return t < fraction;
  }

  // Preserve the painted canvas, poster, still and compressed files for an exact resume.
  trim() {
    this.queue.length = 0;
    this.first = this.last = this.previous = this.target = 0;
    for (const frame of this.frames.values()) frame.close?.();
    this.frames.clear();
    for (const preview of this.previews.values()) preview.width = 0;
    this.previews.clear();
    this.clip?.trim();
  }

  dispose() {
    this.controller.abort();
    this.trim();
    this.clip = null;
    this.files.clear();
  }
}
