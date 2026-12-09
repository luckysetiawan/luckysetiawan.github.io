// Each responsive poster identifies an independent sequence of numbered frames.
class FrameSequence {
  constructor(source, canvas, count) {
    this.source = source;
    this.canvas = canvas;
    this.context = canvas.getContext("2d", { alpha: false });
    this.count = count;
    this.frames = new Map();
    this.pending = new Map();
    this.ready = new Set();
    this.target = 1;
    this.firstToKeep = 1;
    this.lastToKeep = 5;
    this.drawn = 0;
  }

  async load(index) {
    if (this.frames.has(index)) return true;
    if (this.pending.has(index)) return this.pending.get(index);
    const loading = this.decode(index);
    this.pending.set(index, loading);
    try {
      return await loading;
    } finally {
      this.pending.delete(index);
    }
  }

  async decode(index) {
    const frame = new Image();
    const url = new URL(this.source);
    url.pathname = url.pathname.replace(/\d+(?=\.[^.\/]+$)/, digits =>
      String(index).padStart(digits.length, "0"));
    frame.src = url.href;
    try {
      await frame.decode();
      this.ready.add(index);
      if (index >= this.firstToKeep && index <= this.lastToKeep) this.frames.set(index, frame);
      return true;
    } catch {
      return false;
    }
  }

  // Retain up to seven decoded frames. The browser can reclaim the full-size
  // pixel buffers outside this window and reuse the compressed files on rewind.
  seek(index, onReady) {
    const direction = index >= this.target ? 1 : -1;
    this.target = index;
    this.firstToKeep = Math.max(1, index - (direction > 0 ? 2 : 4));
    this.lastToKeep = Math.min(this.count, index + (direction > 0 ? 4 : 2));
    for (const cached of this.frames.keys()) {
      if (cached < this.firstToKeep || cached > this.lastToKeep) this.frames.delete(cached);
    }
    this.load(index).then(loaded => { if (loaded && this.target === index) onReady(); });
    for (let offset = 1; offset <= 4; offset++) {
      const ahead = index + direction * offset;
      if (ahead < 1 || ahead > this.count) break;
      this.load(ahead);
    }
  }

  // Keep a small number of requests in flight. Scrubbing may request a frame
  // ahead of this queue, sharing the same pending request.
  async preload(first, last, onReady, shouldLoad) {
    let next = first;
    let complete = true;
    const worker = async () => {
      while (next <= last && shouldLoad()) {
        const index = next++;
        if (this.ready.has(index)) continue;
        const loaded = await this.load(index);
        if (loaded) onReady();
        else complete = false;
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    return complete && next > last;
  }

  draw(index) {
    const frame = this.frames.get(index);
    if (!frame || !this.context || this.drawn === index) return;
    if (this.canvas.width !== frame.naturalWidth || this.canvas.height !== frame.naturalHeight) {
      this.canvas.width = frame.naturalWidth;
      this.canvas.height = frame.naturalHeight;
    }
    this.context.drawImage(frame, 0, 0);
    this.canvas.hidden = false;
    this.drawn = index;
  }
}
