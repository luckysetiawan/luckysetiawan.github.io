// Keep the compressed sequence separate from the small window of decoded pixels.
class FrameSequence {
  constructor(context, poster, count, urlFor, onFrame) {
    this.canvas = context.canvas;
    this.context = context;
    this.poster = poster;
    this.count = count;
    this.urlFor = urlFor;
    this.onFrame = onFrame;
    this.drawn = 0;
    this.target = 0;
    this.ahead = 4;
    this.behind = 2;
    this.frames = new Map();
    this.pending = new Map();
    this.files = new Map();
    this.controller = new AbortController();
    // Opening index.html directly uses native images because file: disallows fetch.
    this.canFetch = location.protocol !== "file:" && typeof createImageBitmap === "function";
  }

  download(index) {
    if (!this.files.has(index)) {
      const request = fetch(this.urlFor(index), { signal: this.controller.signal })
        .then(response => {
          if (!response.ok) throw new Error("Missing portrait frame " + index);
          return response.blob();
        })
        .catch(() => {
          this.files.delete(index);
          return null;
        });
      this.files.set(index, request);
    }
    return this.files.get(index);
  }

  prefetch() {
    if (!this.canFetch) return;
    // Warm the late high-resolution still alongside sequential downloads.
    let next = this.ahead + 2;
    const worker = async () => {
      while (next <= this.count && !this.controller.signal.aborted) {
        await this.download(next++);
      }
    };
    if (next <= this.count) this.download(this.count);
    for (let i = 0; i < 3; i++) worker();
  }

  async decode(index) {
    if (index === 1) {
      await this.poster.decode();
      return this.poster;
    }
    if (this.canFetch) {
      const blob = await this.download(index);
      if (!blob || !this.inWindow(index)) return null;
      return createImageBitmap(blob);
    }
    const image = new Image();
    image.src = this.urlFor(index);
    await image.decode();
    return image;
  }

  inWindow(index) {
    return !this.controller.signal.aborted && index >= this.first && index <= this.last;
  }

  load(index) {
    if (this.frames.has(index)) return Promise.resolve(true);
    if (this.pending.has(index)) return this.pending.get(index);
    const work = this.decode(index).catch(() => null).then(frame => {
      this.pending.delete(index);
      if (!this.inWindow(index)) {
        frame?.close?.();
        return false;
      }
      if (frame) this.frames.set(index, frame);
      if (index === this.target) this.onFrame();
      return Boolean(frame);
    });
    this.pending.set(index, work);
    return work;
  }

  seek(index) {
    if (index === this.target) return;
    const direction = index > this.target ? 1 : -1;
    this.target = index;
    this.first = index - (direction > 0 ? this.behind : this.ahead);
    this.last = index + (direction > 0 ? this.ahead : this.behind);
    for (const [cached, frame] of this.frames) {
      if (!this.inWindow(cached)) {
        frame.close?.();
        this.frames.delete(cached);
      }
    }
    for (let offset = 0; offset <= this.ahead; offset++) {
      const nearby = index + direction * offset;
      if (nearby < 1 || nearby > this.count) break;
      this.load(nearby);
    }
  }

  async prepare() {
    this.seek(1);
    const firstFrames = Array.from({ length: Math.min(this.count, this.ahead + 1) },
      (_, i) => this.load(i + 1));
    const loaded = await Promise.all(firstFrames);
    if (!loaded.every(Boolean)) throw new Error("Opening frames unavailable");
  }

  draw(index) {
    this.seek(index);
    const frame = this.frames.get(index);
    if (!frame) return;
    if (this.drawn === index) {
      this.canvas.hidden = false;
      return;
    }
    const width = frame.naturalWidth || frame.width;
    const height = frame.naturalHeight || frame.height;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.context.drawImage(frame, 0, 0);
    this.canvas.hidden = false;
    this.drawn = index;
  }

  dispose() {
    this.controller.abort();
    for (const frame of this.frames.values()) frame.close?.();
    this.frames.clear();
    this.files.clear();
  }
}
