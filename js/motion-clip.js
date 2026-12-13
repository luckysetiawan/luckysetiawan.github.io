// The motion files are H.264 Annex B streams with an access unit delimiter
// before every picture. Each six-picture group starts with an independent frame.
class MotionClip {
  static async load(url, count, signal) {
    if (!url || location.protocol === "file:" || !window.VideoDecoder || !window.VideoFrame) return null;
    const config = {
      codec: "avc1.640028",
      optimizeForLatency: true,
      // The canvas export uses full-range color. Match the WebP poster and end pose.
      colorSpace: { fullRange: true, matrix: "smpte170m", primaries: "bt709", transfer: "iec61966-2-1" }
    };
    const support = await VideoDecoder.isConfigSupported(config);
    if (!support.supported || signal.aborted) return null;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("Motion clip unavailable");
    const data = new Uint8Array(await response.arrayBuffer());
    return new MotionClip(data, count, config);
  }

  constructor(data, count, config) {
    this.config = config;
    this.groups = new Map();
    this.pictures = new Map();
    const offsets = [];
    // Our encoder writes the four-byte start code followed by NAL type 9.
    for (let i = 0; i + 5 < data.length; i++) {
      if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0 &&
          data[i + 3] === 1 && data[i + 4] === 9) offsets.push(i);
    }
    if (offsets.length !== count - 2) throw new Error("Unexpected motion clip length");

    let group;
    offsets.forEach((offset, i) => {
      const index = i + 2; // WebPs supply the first and last pictures.
      const key = data[offset + 5] === 0x10;
      if (key) group = [];
      if (!group || group.length >= 6) throw new Error("Invalid motion group");
      group.push(new EncodedVideoChunk({
        type: key ? "key" : "delta",
        timestamp: index * 41667,
        data: data.subarray(offset, offsets[i + 1])
      }));
      this.groups.set(index, group);
    });
  }

  // FrameSequence serializes these requests. Clones share pixels and let the
  // scrolling window retain a picture after this decoder moves to another group.
  async decode(index) {
    if (!this.pictures.has(index)) {
      this.releasePictures();
      if (!this.decoder) {
        this.decoder = new VideoDecoder({
          output: frame => this.pictures.set(Math.round(frame.timestamp / 41667), frame),
          error: () => {} // A decoder error also rejects flush() and triggers the WebP fallback.
        });
        this.decoder.configure(this.config);
      }
      for (const chunk of this.groups.get(index)) this.decoder.decode(chunk);
      await this.decoder.flush();
    }
    const picture = this.pictures.get(index);
    if (!picture) throw new Error("Missing decoded picture");
    return picture.clone();
  }

  releasePictures() {
    for (const picture of this.pictures.values()) picture.close();
    this.pictures.clear();
  }

  trim() {
    if (this.decoder && this.decoder.state !== "closed") this.decoder.close();
    this.decoder = null;
    this.releasePictures();
  }
}
