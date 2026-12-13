// Compressed files live for one screen variant. Only nearby motion frames become bitmaps.
class FrameSequence {
  constructor(context, poster, still, count, urlFor, onFrame) {
    this.context = context;
    this.canvas = context.canvas;
    this.poster = poster;
    this.still = still;
    this.count = count;
    this.urlFor = urlFor;
    this.onFrame = onFrame;
    this.ahead = 4;
    this.behind = 2;
    this.drawn = 1;
    this.target = 0;
    this.frames = new Map();
    this.pending = new Map();
    this.files = new Map();
    this.queue = [];
    this.controller = new AbortController();
    this.canFetch = location.protocol !== "file:" && typeof createImageBitmap === "function";

    // The end pose has its own layer so the motion canvas never switches to 4K.
    still.src = urlFor(count);
    this.preloaded = this.preload();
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

  async preload() {
    const final = this.still.decode().then(() => {
      if (this.controller.signal.aborted) return;
      this.finalReady = true;
      if (this.target === this.count - 1) this.onFrame();
    });
    // The poster and final image already own requests 1 and count.
    let next = 2;
    const worker = async () => {
      while (next < this.count && !this.controller.signal.aborted) {
        if (!await this.download(next++)) throw new Error("Portrait download failed");
      }
    };
    try {
      await Promise.all([this.poster.decode(), final, ...Array.from({ length: 5 }, worker)]);
      return !this.controller.signal.aborted;
    } catch {
      return false;
    }
  }

  async prepare() {
    const start = this.target;
    if (!await this.preloaded) throw new Error("Portrait unavailable");
    if (!start || this.target !== start) return;

    // Manual rewinds may have warmed the opposite direction. Prime forward playback.
    this.seek(start);
    while (this.pending.size) {
      await Promise.all(this.pending.values());
      if (this.target !== start) return;
    }
    for (let i = Math.max(2, start); i <= Math.min(start + this.ahead, this.count - 1); i++) {
      if (!this.frames.has(i)) throw new Error("Opening frame unavailable");
    }
  }

  inWindow(index) {
    return !this.controller.signal.aborted &&
      ((index >= this.first && index <= this.last) || index === this.previous);
  }

  async decode(index) {
    const file = await this.download(index);
    if (!file || !this.inWindow(index)) return null;
    if (this.canFetch) return createImageBitmap(file);
    await file.decode();
    return file;
  }

  // Replace queued work on every seek. At most two decodes can outlive a direction change.
  pump() {
    while (this.queue.length && this.pending.size < 2) {
      const index = this.queue.shift();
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
    // A return to the top always needs frames 2–5 next, even after rewinding.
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

  draw(index) {
    // If a visitor skips to the end before the still arrives, show the last motion frame.
    const target = index === this.count && !this.finalReady ? this.count - 1 : index;
    const changed = target !== this.target;
    if (!changed && target === this.drawn) return;

    // Choose before eviction. Only advance toward the requested frame, never past it.
    let next = target;
    if (target > 1 && target < this.count && !this.frames.has(target)) {
      next = this.drawn;
      for (const cached of this.frames.keys()) {
        if ((cached - next) * (target - cached) > 0) next = cached;
      }
    }
    if (next !== this.drawn) {
      if (next > 1 && next < this.count) {
        const frame = this.frames.get(next);
        if (this.canvas.width !== frame.width || this.canvas.height !== frame.height) {
          this.canvas.width = frame.width;
          this.canvas.height = frame.height;
        }
        this.context.drawImage(frame, 0, 0);
      }
      const hideCanvas = next === 1 || next === this.count;
      if (this.canvas.hidden !== hideCanvas) this.canvas.hidden = hideCanvas;
      const hideStill = next !== this.count;
      if (this.still.hidden !== hideStill) this.still.hidden = hideStill;
      this.drawn = next;
    }
    if (changed) this.seek(target);
  }

  // Keep the compressed files and end pose for replays after a longer stay in the content.
  trim() {
    this.queue.length = 0;
    this.first = this.last = this.previous = this.target = 0;
    for (const frame of this.frames.values()) frame.close?.();
    this.frames.clear();
  }

  dispose() {
    this.controller.abort();
    this.trim();
    this.files.clear();
  }
}
