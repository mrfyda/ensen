// ─────────────────────────────────────────────────────────────────────────
//  VideoSource — STREAMING forward WebCodecs frame source.  (ADR-0003, ADR-0006)
//
//  Decodes EXACT frames from a compressed Recording on demand. Nothing close
//  to the whole file lives in memory: the mp4 is fed to MP4Box progressively
//  from a fetch() stream, compressed chunks are kept only in a window around
//  the playback cursor (network pauses when far enough ahead), and decoded
//  frames stay in the small AHEAD/BEHIND window as before. A discrete seek()
//  (reset / future teleport-back) re-fetches from the byte offset MP4Box
//  reports for the target time.
//
//  Pipeline:  fetch stream → MP4Box demux (incremental) → chunk window
//             → VideoDecoder → VideoFrame buffer keyed by frame index.
//
//  Route package invariants (produced by ingestion, ADR-0004):
//    • +faststart (moov before mdat) — required to start demuxing a stream
//    • -bf 0 (no B-frames) — frame index == decode order == display order
//      (violations are detected and warned, not corrected)
//  Server requirement: HTTP Range support makes seeks instant. Vite's dev server
//  serves true byte ranges (verified on a 2.3 GB Recording, ensen#9 step 0), as
//  does tools/serve.py. Without it (python -m http.server), seeks fall back to
//  re-reading the stream from 0 and discarding — correct but slow.
// ─────────────────────────────────────────────────────────────────────────

import { createFile, DataStream, MP4BoxBuffer, Endianness } from "mp4box";

export class VideoSource {
  constructor(opts) {
    this.url = opts.url;
    this.frameCount = opts.frameCount;          // refined from the mp4 on init
    this.AHEAD = opts.ahead ?? 48;              // frames to decode ahead of cursor
    this.BEHIND = opts.behind ?? 8;             // frames kept behind cursor
    this.MAXQ = opts.maxQueue ?? 8;             // decoder backpressure cap
    this.KEEP_AHEAD = opts.keepAheadFrames ?? 900;  // compressed window (~30 s @ 30fps)
    this.chunks = [];                           // sparse: EncodedVideoChunk per frame index
    this.decoded = new Map();                   // index -> VideoFrame
    this.next = 0;                              // next chunk index to feed (-1 = set by next batch)
    this.lastIdx = -1;
    this.lastFrame = null;
    this._config = null;
    this._nb = 0;
    this._fps = 30;
    this._numBase = null;  // mp4box sample.number of the file's first sample (0- or 1-based)
    this._expect = 0;      // next frame index extraction should deliver (contiguity check)
    this._cursor = 0;
    this._paused = false;  // network intentionally idle (far enough ahead)
    this._pumping = false;
    this._eof = false;
    this._flushed = false;
    this._ranges = null;   // server supports Range? (learned on first response)
    this._abort = null;
    this._gen = 0;         // stream generation (bumped by seeks/reconnects)
    this._readerGen = -1;
    this._warnedBframes = false;
  }

  async init(onProgress) {
    if (typeof VideoDecoder === "undefined")
      throw new Error("WebCodecs unavailable — use Chrome/Edge or Safari 16.4+");
    if (location.protocol === "file:")
      throw new Error("open the http:// URL (e.g. http://localhost:8137/index.html) — fetch is blocked on file://");
    onProgress && onProgress("connecting…");

    // keepMdatData=true is LOAD-BEARING. From mp4box 1.x on it defaults to
    // false, and with it off the file parses perfectly, reports the right track
    // and sample count, emits a byte-identical codec description — and delivers
    // ZERO samples. Every symptom points at the decoder. Pinned by
    // tests/mp4box-demux.test.js. Safe because _onSamples releases every batch.
    this._file = createFile(true);
    this._file.onError = (e) => console.error("mp4box:", e);
    const ready = new Promise((resolve, reject) => {
      this._file.onReady = (info) => {
        try { resolve(this._onReady(info)); } catch (e) { reject(e); }
      };
    });
    this._file.onSamples = (id, _user, samples) => this._onSamples(id, samples);

    await this._openStream(0);
    this._pump(); // don't await — runs for the life of the source
    onProgress && onProgress("demuxing (streaming)…");
    await Promise.race([ready, this._timeout(10000,
      "no moov box found — is the Recording encoded with +faststart? (ADR-0004)")]);
    onProgress && onProgress("decoding…");
    this.ensure(0);
    await this._waitFor(0, 8000);
  }

  _onReady(info) {
    const vt = (info.videoTracks && info.videoTracks[0]) || info.tracks.find((t) => t.video);
    if (!vt) throw new Error("no video track in " + this.url);
    this._nb = vt.nb_samples;
    this._vtrak = this._file.getTrackById(vt.id);   // for exact RAP position on seek
    this.frameCount = this._nb || this.frameCount;
    const durS = info.duration / info.timescale;
    if (durS > 0) this._fps = this._nb / durS;
    this._config = {
      codec: vt.codec,
      codedWidth: (vt.video && vt.video.width) || vt.track_width,
      codedHeight: (vt.video && vt.video.height) || vt.track_height,
      description: this._description(this._file, vt.id),
    };
    this.decoder = new VideoDecoder({
      output: (frame) => this.decoded.set(frame.timestamp, frame),
      error: (e) => console.error("VideoDecoder error", e),
    });
    this.decoder.configure(this._config);
    this._file.setExtractionOptions(vt.id, null, { nbSamples: 100 });
    this._file.start();
  }

  _onSamples(id, samples) {
    if (this._numBase === null) this._numBase = samples[0].number;
    // Accept only the contiguous continuation of the expected extraction
    // position, checked PER SAMPLE: after a seek, mp4box flushes its pending
    // pre-seek batch, and may even concatenate it with post-seek samples in
    // one delivery. Stale samples would poison chunks[] far outside the
    // window (and once broke the pause/resume logic that lived on indices).
    for (const s of samples) {
      const i = s.number - this._numBase;
      if (i !== this._expect) continue;   // stale sample from a superseded position
      this._expect++;
      if (!this._warnedBframes && s.cts !== s.dts) {
        this._warnedBframes = true;
        console.warn("B-frames detected — frame indices will drift; re-encode the Recording with -bf 0 (ADR-0004)");
      }
      this.chunks[i] = new EncodedVideoChunk({
        type: s.is_sync ? "key" : "delta",
        timestamp: i,                 // index as timestamp → output.timestamp maps back
        duration: 1,
        data: s.data,
      });
    }
    this._file.releaseUsedSamples(id, samples[samples.length - 1].number + 1);
  }

  // ── network: progressive fetch with windowed backpressure ───────────────

  async _openStream(byteOffset) {
    // generation token: seeks/reconnects supersede any in-flight read — data
    // or readers from an older generation must never touch the demuxer again
    const gen = ++this._gen;
    if (this._abort) this._abort.abort();
    this._abort = new AbortController();
    this._eof = false;
    let resp;
    try {
      resp = await fetch(this.url, {
        headers: byteOffset > 0 || this._ranges === null ? { Range: `bytes=${byteOffset}-` } : {},
        signal: this._abort.signal,
      });
    } catch (e) {
      throw new Error(`couldn't load ${this.url} (${e.message}) — is the local http server running?`);
    }
    if (gen !== this._gen) return;          // superseded while connecting
    if (!resp.ok) throw new Error(`fetch ${this.url} → ${resp.status}`);
    if (this._ranges === null) this._ranges = resp.status === 206;
    this._skip = resp.status === 206 ? 0 : byteOffset;  // no Range support → discard up to offset
    if (this._skip > 0)
      console.warn(`server ignores Range requests — discarding ${(this._skip / 1e6).toFixed(0)} MB to seek; serve with tools/serve.py for instant seeks`);
    this._pos = byteOffset;
    this._reader = resp.body.getReader();
    this._readerGen = gen;
  }

  async _pump() {
    if (this._pumping) return;
    if (!this._reader || this._readerGen !== this._gen) return;  // stale reader (seek in flight)
    const gen = this._gen;
    this._pumping = true;
    try {
      while (!this._eof) {
        // far enough ahead of the cursor (in BYTES, from the sample table — a
        // per-stream monotone check no seek can leave stale) → let the network
        // idle; ensure() resumes us
        if (this._pos > this._windowEndByte()) { this._paused = true; return; }
        const { done, value } = await this._reader.read();
        if (gen !== this._gen) return;      // superseded mid-read — drop the data
        if (done) {
          this._eof = true;
          this._file.flush();
          return;
        }
        let bytes = value;
        if (this._skip > 0) {  // Range-less seek fallback: discard until target offset
          if (bytes.byteLength <= this._skip) { this._skip -= bytes.byteLength; continue; }
          bytes = bytes.subarray(this._skip);
          this._skip = 0;
        }
        const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        this._pos += ab.byteLength;
        // mp4box v2 wants the offset carried by an MP4BoxBuffer rather than a
        // `fileStart` property bolted onto a plain ArrayBuffer.
        this._file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(ab, this._pos - ab.byteLength));
      }
    } catch (e) {
      if (e.name === "AbortError") return;       // superseded by a seek
      console.error("stream error, reconnecting:", e);
      await this._openStream(this._pos);
      this._pumping = false;
      return this._pump();
    } finally {
      this._pumping = false;
    }
  }

  // ── decode window (unchanged interface: ensure / get / seek) ─────────────

  _description(file, trackId) {
    const trak = file.getTrackById(trackId);
    for (const entry of trak.mdia.minf.stbl.stsd.entries) {
      const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
      if (box) {
        const ds = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
        box.write(ds);
        return new Uint8Array(ds.buffer, 8);
      }
    }
    throw new Error("no codec description (avcC/hvcC) found");
  }

  // byte offset one KEEP_AHEAD window past the cursor (Infinity before moov)
  _windowEndByte() {
    if (!this._vtrak) return Infinity;
    const s = this._vtrak.samples[Math.min(this._cursor + this.KEEP_AHEAD, this._nb - 1)];
    return s.offset + s.size;
  }

  _timeout(ms, msg) {
    return new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms));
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

  // Decode-ahead + evict-behind around the playback cursor; also drops
  // compressed chunks behind and wakes the network when the window runs low.
  ensure(cursor) {
    this._cursor = cursor;
    if (this._paused && !this._eof && this._pos < this._windowEndByte()) {
      this._paused = false;
      this._pump();
    }
    if (!this.decoder || this.decoder.state !== "configured") return;
    while (this.next >= 0 && this.next < this.frameCount &&
           this.next <= cursor + this.AHEAD &&
           this.decoder.decodeQueueSize < this.MAXQ) {
      const c = this.chunks[this.next];
      if (!c) break;                 // not yet demuxed
      this.decoder.decode(c);
      this.next++;
    }
    if (this.next >= this.frameCount && !this._flushed) {
      this._flushed = true;
      this.decoder.flush().catch(() => {});   // release the tail frames
    }
    for (const [i, f] of this.decoded) {
      if (i < cursor - this.BEHIND && i !== this.lastIdx) {
        f.close();
        this.decoded.delete(i);
      }
    }
    // never evict at/after `next` — a momentarily-full decoder queue must not
    // let eviction cross the feed pointer (that nulls unfed chunks → feeder
    // stalls on them forever)
    const evictTo = Math.min(cursor - this.BEHIND, this.next);
    for (let i = this._evicted ?? 0; i < evictTo; i++) this.chunks[i] = null;
    this._evicted = Math.max(this._evicted ?? 0, evictTo);
  }

  // Best available frame for idx; holds the last drawn frame if idx isn't decoded
  // yet (forward-only ⇒ lastFrame is always ≤ idx).
  get(idx) {
    const f = this.decoded.get(idx);
    if (f) { this.lastIdx = idx; this.lastFrame = f; return f; }
    return this.lastFrame;
  }

  // Discrete jump (reset / teleport-back). If a keyframe ≤ idx is still in the
  // chunk window, resume decode from it locally; otherwise ask MP4Box for the
  // byte offset of the RAP before idx's time and re-fetch from there.
  seek(idx) {
    for (const [, f] of this.decoded) f.close();
    this.decoded.clear();
    this.lastIdx = -1;
    this.lastFrame = null;
    this._flushed = false;
    if (this.decoder.state !== "closed") this.decoder.reset();
    this.decoder.configure(this._config);

    let key = -1;
    if (this.chunks[idx]) {                // local only if the TARGET is in the window —
      for (let i = idx; i >= 0; i--) {     // else a stale key would decode-through the gap
        const c = this.chunks[i];
        if (!c) break;                     // fell out of the window — need the network
        if (c.type === "key") { key = i; break; }
      }
    }
    if (key >= 0) { this.next = key; return; }

    // network seek: re-fetch from the RAP's byte offset. Invalidate the current
    // stream FIRST — an in-flight read completing after this point must not
    // append pre-seek-position bytes (mp4box would resume extraction there).
    this._gen++;
    const sk = this._file.seek(idx / this._fps, true);
    this.chunks.length = 0;
    this._evicted = 0;
    this._paused = false;
    // file.seek() repositions extraction to the RAP before idx and records it in
    // trak.nextSample — the exact sample number decode must start from. (Not
    // derived from arriving data: mp4box may still flush a stale pre-seek
    // extraction batch; not derived from sk.time: float×fps rounding can miss
    // the RAP by one, and a delta-first feed kills the decoder.)
    this.next = this._vtrak.nextSample - (this._numBase ?? 0);
    this._expect = this.next;
    this._openStream(sk.offset).then(() => this._pump())
      .catch((e) => console.error("seek stream error", e));
  }
}
