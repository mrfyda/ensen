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
import type { ISOFile, Movie, Sample, Track } from "mp4box";

import { indexEnd } from "./film-index.ts";

/** Why a film is not to be seen, in words for whoever wanted to see it. */
export class NoFilm extends Error {}
const NOT_COMING = "The film does not come: the connection is slow or gone.";
/** After so long with nothing more of it a film is given up (ms). */
const QUIET_MS = 10_000;
/** The first picture takes about so much more than the index (bytes); and what is told until it is there goes no further than this. */
const FIRST_BYTES = 1_500_000, NEARLY = 0.97;

// mp4box types its own trak box internally; this is the surface the source uses
// of it — the sample table (for the byte window) and the extraction position
// (for a seek), both of which are what make a discrete seek exact (ADR-0003).
type TrakBox = ReturnType<ISOFile["getTrackById"]>;

export interface VideoSourceOpts {
  url: string;
  /** From route.yaml, refined from the mp4's own sample count on init. */
  frameCount: number;
  ahead?: number;
  behind?: number;
  maxQueue?: number;
  keepAheadFrames?: number;
}

export class VideoSource {
  url: string;
  frameCount: number;
  AHEAD: number;
  BEHIND: number;
  MAXQ: number;
  KEEP_AHEAD: number;
  /** Sparse: one EncodedVideoChunk per frame index, nulled as it is evicted. */
  chunks: (EncodedVideoChunk | null)[];
  decoded: Map<number, VideoFrame>;
  next: number;
  lastIdx: number;
  lastFrame: VideoFrame | null;
  decoder!: VideoDecoder;
  private _file!: ISOFile;
  private _vtrak?: TrakBox;
  private _config: VideoDecoderConfig | null;
  private _nb: number;
  private _fps: number;
  private _numBase: number | null;
  private _expect: number;
  private _cursor: number;
  private _paused: boolean;
  private _pumping: boolean;
  /** Told when no more of it comes. */
  onTrouble: (why: string) => void = () => {};
  /** Set while the first picture is waited for. */
  private _onShare: ((share: number) => void) | null;
  private _wants: number | null;
  /** Why no more comes. */
  private _broken: unknown;
  private _eof: boolean;
  private _flushed: boolean;
  private _ranges: boolean | null;
  private _abort: AbortController | null;
  private _gen: number;
  private _readerGen: number;
  private _warnedBframes: boolean;
  private _reader?: ReadableStreamDefaultReader<Uint8Array>;
  private _skip = 0;
  private _pos = 0;
  private _evicted = 0;

  constructor(opts: VideoSourceOpts) {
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
    this._onShare = null;
    this._wants = null;
    this._broken = null;
  }

  /** `onShare` hears how much is there of what the first picture needs, 0 to 1. Throws NoFilm. */
  async init(onShare: (share: number) => void = () => {}) {
    if (typeof VideoDecoder === "undefined")
      throw new NoFilm("This browser cannot show a film this way. Chrome, Edge, Firefox and Safari of today can.");
    if (location.protocol === "file:")
      throw new Error("open the http:// URL (e.g. http://localhost:8137/index.html) — fetch is blocked on file://");
    this._onShare = onShare;

    // keepMdatData=true is LOAD-BEARING. From mp4box 1.x on it defaults to
    // false, and with it off the file parses perfectly, reports the right track
    // and sample count, emits a byte-identical codec description — and delivers
    // ZERO samples. Every symptom points at the decoder. Pinned by
    // tests/mp4box-demux.test.js. Safe because _onSamples releases every batch.
    this._file = createFile(true);
    this._file.onError = (e) => console.error("mp4box:", e);
    const ready = new Promise<void>((resolve, reject) => {
      this._file.onReady = (info) => {
        try { resolve(this._onReady(info)); } catch (e) { reject(e); }
      };
    });
    this._file.onSamples = (id, _user, samples) => this._onSamples(id, samples);

    try {
      await this._openStream(0);
      this._pump(); // don't await — runs for the life of the source
      await this._unlessQuiet(ready);
      this.ensure(0);
      await this._unlessQuiet(this._waitFor(0));
      onShare(1);
    } finally { this._onShare = null; }
  }

  /** Waits as long as more of the film comes, however slowly. */
  async _unlessQuiet<T>(wanted: Promise<T>): Promise<T> {
    let at = this._pos, since = performance.now(), look = 0;
    const quiet = new Promise<never>((_, reject) => {
      look = window.setInterval(() => {
        if (this._pos !== at) [at, since] = [this._pos, performance.now()];
        else if (this._broken) reject(this._broken);
        else if (performance.now() - since > QUIET_MS) reject(new NoFilm(NOT_COMING));
      }, 250);
    });
    try { return await Promise.race([wanted, quiet]); } finally { clearInterval(look); }
  }

  _onReady(info: Movie): void {
    const vt: Track | undefined = (info.videoTracks && info.videoTracks[0])
      || info.tracks.find((t) => t.video);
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

  _onSamples(id: number, samples: Sample[]): void {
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
      // A sample with no payload cannot be decoded, and feeding an empty chunk
      // would poison the queue rather than skip the frame. mp4box only hands out
      // data-less samples when extraction is misconfigured (see keepMdatData
      // above), so this reads as the loud version of that bug.
      if (!s.data) throw new Error(`mp4box delivered sample ${s.number} with no data — extraction is misconfigured`);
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

  async _openStream(byteOffset: number): Promise<void> {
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
      console.error(`${this.url}:`, e);
      throw new NoFilm(NOT_COMING);
    }
    if (gen !== this._gen) return;          // superseded while connecting
    // Vite answers a missing file with index.html and a 200, not a 404.
    if (resp.status === 404 || resp.headers.get("content-type")?.startsWith("text/html")) {
      console.error(`no Recording at ${this.url} — see docs/media-reconstitution.md`);
      throw new NoFilm("The film of this ride is not in this copy of the game.");
    }
    if (!resp.ok) throw new Error(`fetch ${this.url} → ${resp.status}`);
    if (this._ranges === null) this._ranges = resp.status === 206;
    this._skip = resp.status === 206 ? 0 : byteOffset;  // no Range support → discard up to offset
    if (this._skip > 0)
      console.warn(`server ignores Range requests — discarding ${(this._skip / 1e6).toFixed(0)} MB to seek; serve with tools/serve.py for instant seeks`);
    this._pos = byteOffset;
    if (!resp.body) throw new Error(`fetch ${this.url} → no response body to stream`);
    this._reader = resp.body.getReader();
    this._readerGen = gen;
  }

  async _pump(): Promise<void> {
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
        if (this._pos === 0 && this._onShare) this._wants = indexEnd(bytes);
        this._pos += ab.byteLength;
        if (this._wants) this._onShare?.(Math.min(NEARLY, this._pos / (this._wants + FIRST_BYTES)));
        // mp4box v2 wants the offset carried by an MP4BoxBuffer rather than a
        // `fileStart` property bolted onto a plain ArrayBuffer.
        this._file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(ab, this._pos - ab.byteLength));
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;   // superseded by a seek
      console.error("stream error, reconnecting:", e);
      try { await this._openStream(this._pos); } catch (err) { this._broken = err; this.onTrouble(NOT_COMING); return; }
      this._pumping = false;
      return this._pump();
    } finally {
      this._pumping = false;
    }
  }

  // ── decode window (unchanged interface: ensure / get / seek) ─────────────

  _description(file: ISOFile, trackId: number): Uint8Array {
    const trak = file.getTrackById(trackId);
    // The codec description box hangs off the sample entry under whichever
    // fourcc the codec uses. mp4box types the entries as the union of every
    // sample-entry kind, so the four names are read off it dynamically — and the
    // throw below is what happens when none is there.
    for (const entry of trak.mdia.minf.stbl.stsd.entries) {
      const e = entry as unknown as Record<string, { write(ds: DataStream): void } | undefined>;
      const box = e.avcC || e.hvcC || e.vpcC || e.av1C;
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

  _waitFor(idx: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const tick = () => {
        if (this.decoded.has(idx)) return resolve();
        if (!this._onShare) return;                    // given up
        this.ensure(idx);
        requestAnimationFrame(tick);
      };
      tick();
    });
  }

  // Decode-ahead + evict-behind around the playback cursor; also drops
  // compressed chunks behind and wakes the network when the window runs low.
  ensure(cursor: number): void {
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
    for (let i = this._evicted; i < evictTo; i++) this.chunks[i] = null;
    this._evicted = Math.max(this._evicted, evictTo);
  }

  // Best available frame for idx; holds the last drawn frame if idx isn't decoded
  // yet (forward-only ⇒ lastFrame is always ≤ idx).
  get(idx: number): VideoFrame | null {
    const f = this.decoded.get(idx);
    if (f) { this.lastIdx = idx; this.lastFrame = f; return f; }
    return this.lastFrame;
  }

  /** Lets go of the network, the decoder and every frame. */
  close(): void {
    this._gen++;
    this._abort?.abort();
    if (this.decoder && this.decoder.state !== "closed") this.decoder.close();
    for (const f of this.decoded.values()) f.close();
    this.decoded.clear();
    this.lastFrame = null;
    this.chunks.length = 0;
  }

  // Discrete jump (reset / teleport-back). If a keyframe ≤ idx is still in the
  // chunk window, resume decode from it locally; otherwise ask MP4Box for the
  // byte offset of the RAP before idx's time and re-fetch from there.
  seek(idx: number): void {
    for (const [, f] of this.decoded) f.close();
    this.decoded.clear();
    this.lastIdx = -1;
    this.lastFrame = null;
    this._flushed = false;
    if (this.decoder.state !== "closed") this.decoder.reset();
    // The config is built in _onReady, and seek() cannot run before init() has
    // awaited it. Without the check a re-configure with null would fail deep in
    // the decoder instead of here.
    if (!this._config) throw new Error("seek before the decoder was configured");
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
    // _vtrak is set in _onReady, which init() awaits before any seek can be
    // asked for — so this is the moov, not an optional.
    if (!this._vtrak) throw new Error("seek before the moov was parsed");
    this.next = this._vtrak.nextSample - (this._numBase ?? 0);
    this._expect = this.next;
    this._openStream(sk.offset).then(() => this._pump())
      .catch((e) => console.error("seek stream error", e));
  }
}
