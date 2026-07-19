// ─────────────────────────────────────────────────────────────────────────
//  VideoSource — forward-streaming WebCodecs frame source.  (ADR-0003, ADR-0006)
//
//  Decodes EXACT frames from a compressed Recording on demand, instead of
//  preloading a folder of JPEGs. Forward-only: the cursor advances, we decode
//  ahead of it and close frames behind it. The only backward move is a discrete
//  seek() (reset, and the future overrun→teleport-back) which re-seeks to the
//  nearest earlier keyframe.
//
//  Pipeline:  fetch .mp4 → MP4Box demux → EncodedVideoChunk[] → VideoDecoder
//             → VideoFrame buffer keyed by frame index.
//  Requires MP4Box (vendor/mp4box.all.min.js) and a same-origin http(s) URL
//  (fetch is blocked under file://).
// ─────────────────────────────────────────────────────────────────────────

class VideoSource {
  constructor(opts) {
    this.url = opts.url;
    this.frameCount = opts.frameCount;          // refined from the mp4 on init
    this.AHEAD = opts.ahead ?? 48;              // frames to decode ahead of cursor
    this.BEHIND = opts.behind ?? 8;             // frames kept behind cursor
    this.MAXQ = opts.maxQueue ?? 8;             // decoder backpressure cap
    this.chunks = [];                           // EncodedVideoChunk per frame index
    this.decoded = new Map();                   // index -> VideoFrame
    this.next = 0;                              // next chunk index to feed
    this.gop = 30;                              // detected keyframe interval
    this.lastIdx = -1;
    this.lastFrame = null;
    this._config = null;
    this._nb = 0;
    this._count = 0;   // dense 0-based frame counter (independent of mp4box sample.number base)
  }

  async init(onProgress) {
    if (typeof VideoDecoder === "undefined")
      throw new Error("WebCodecs unavailable — use Chrome/Edge or Safari 16.4+ (or set ROUTE.source='frames')");
    if (location.protocol === "file:")
      throw new Error("open the http:// URL (e.g. http://localhost:8137/index.html) — fetch is blocked on file://");
    onProgress && onProgress("fetching recording…");
    let resp;
    try { resp = await fetch(this.url); }
    catch (e) { throw new Error(`couldn't load ${this.url} (${e.message}) — is the local http server running?`); }
    if (!resp.ok) throw new Error(`fetch ${this.url} → ${resp.status}`);
    const buf = await resp.arrayBuffer();
    onProgress && onProgress("demuxing…");
    await this._demux(buf);
    // detect GOP from the first two keyframes
    const keys = [];
    for (let i = 0; i < this.chunks.length && keys.length < 2; i++)
      if (this.chunks[i] && this.chunks[i].type === "key") keys.push(i);
    if (keys.length === 2) this.gop = keys[1] - keys[0];
    this.frameCount = this._nb || this.frameCount;
    onProgress && onProgress("decoding…");
    this.ensure(0);
    await this._waitFor(0, 8000);
  }

  _demux(buf) {
    return new Promise((resolve, reject) => {
      const file = MP4Box.createFile();
      file.onError = (e) => reject(new Error("mp4box: " + e));
      file.onReady = (info) => {
        const vt = (info.videoTracks && info.videoTracks[0]) || info.tracks.find((t) => t.video);
        if (!vt) return reject(new Error("no video track in " + this.url));
        this._nb = vt.nb_samples;
        this._config = {
          codec: vt.codec,
          codedWidth: (vt.video && vt.video.width) || vt.track_width,
          codedHeight: (vt.video && vt.video.height) || vt.track_height,
          description: this._description(file, vt.id),
        };
        this.decoder = new VideoDecoder({
          output: (frame) => this.decoded.set(frame.timestamp, frame),
          error: (e) => console.error("VideoDecoder error", e),
        });
        this.decoder.configure(this._config);
        file.setExtractionOptions(vt.id, null, { nbSamples: this._nb });
        file.start();
      };
      file.onSamples = (id, _user, samples) => {
        // Samples arrive in order; key by a dense 0-based counter so the frame
        // index always matches distToFrame's 0-based output, regardless of
        // whether mp4box's sample.number is 0- or 1-based.
        for (const s of samples) {
          const i = this._count++;
          this.chunks[i] = new EncodedVideoChunk({
            type: s.is_sync ? "key" : "delta",
            timestamp: i,                 // index as timestamp → output.timestamp maps back
            duration: 1,
            data: s.data,
          });
        }
        file.releaseUsedSamples(id, samples[samples.length - 1].number + 1);
        if (this._count >= this._nb) resolve();
      };
      buf.fileStart = 0;
      file.appendBuffer(buf);
      file.flush();
    });
  }

  // Pull the raw avcC/hvcC/etc. bytes (minus the 8-byte box header) for configure().
  _description(file, trackId) {
    const DS = MP4Box.DataStream || (typeof DataStream !== "undefined" && DataStream);
    const trak = file.getTrackById(trackId);
    for (const entry of trak.mdia.minf.stbl.stsd.entries) {
      const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
      if (box) {
        const ds = new DS(undefined, 0, DS.BIG_ENDIAN);
        box.write(ds);
        return new Uint8Array(ds.buffer, 8);
      }
    }
    throw new Error("no codec description (avcC/hvcC) found");
  }

  _waitFor(idx, timeoutMs) {
    return new Promise((resolve, reject) => {
      const t0 = performance.now();
      const tick = () => {
        if (this.decoded.has(idx)) return resolve();
        if (performance.now() - t0 > timeoutMs) return reject(new Error("decode timeout at frame " + idx));
        this.ensure(idx);
        requestAnimationFrame(tick);
      };
      tick();
    });
  }

  // Decode-ahead + evict-behind around the playback cursor.
  ensure(cursor) {
    if (!this.decoder || this.decoder.state !== "configured") return;
    while (this.next < this.frameCount &&
           this.next <= cursor + this.AHEAD &&
           this.decoder.decodeQueueSize < this.MAXQ) {
      const c = this.chunks[this.next];
      if (!c) break;                 // not yet demuxed
      this.decoder.decode(c);
      this.next++;
    }
    for (const [i, f] of this.decoded) {
      if (i < cursor - this.BEHIND && i !== this.lastIdx) {
        f.close();
        this.decoded.delete(i);
      }
    }
  }

  // Best available frame for idx; holds the last drawn frame if idx isn't decoded
  // yet (forward-only ⇒ lastFrame is always ≤ idx).
  get(idx) {
    const f = this.decoded.get(idx);
    if (f) { this.lastIdx = idx; this.lastFrame = f; return f; }
    return this.lastFrame;
  }

  // Discrete jump (reset / teleport-back): drop buffer, reconfigure, resume from
  // the nearest earlier keyframe.
  seek(idx) {
    for (const [, f] of this.decoded) f.close();
    this.decoded.clear();
    this.lastIdx = -1;
    this.lastFrame = null;
    if (this.decoder.state !== "closed") this.decoder.reset();
    this.decoder.configure(this._config);
    this.next = Math.max(0, Math.floor(idx / this.gop) * this.gop);
  }
}
