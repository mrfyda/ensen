// ─────────────────────────────────────────────────────────────────────────
//  THE DEMUXER, ON A REAL RECORDING — the half of the decode path that can be
//  tested without a browser.
//
//  webcodec-source.js is 320 lines of streaming demux + decode and was the one
//  untested file in the engine (ensen#9 named it the top residual risk). The
//  decode half needs WebCodecs, so it stays browser-only — but mp4box is pure
//  JS, and the demux half is where "which frame is this?" is actually decided:
//  frame index == mp4 sample number, which only holds because ADR-0004 mandates
//  -bf 0. That is checkable here, against the real media.
//
//  This test earns its place: it is what caught the mp4box v2 upgrade breaking
//  frame delivery in a way that LOOKS fine. v2 parses the moov perfectly, reports
//  the right track, and emits a byte-identical codec description — then delivers
//  ZERO samples, because `keepMdatData` now defaults to off. The engine would
//  have booted, drawn nothing, and blamed the decoder.
//
//  Skips when the Recording is absent: media is gitignored (ADR-0004) and
//  reconstituted per docs/media-reconstitution.md.
// ─────────────────────────────────────────────────────────────────────────

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createFile, DataStream, MP4BoxBuffer, Endianness } from "mp4box";
import { must, ROOT, readRepo } from "./helpers.ts";

import type { Movie } from "mp4box";

const ROUTE = "alcantara-castanheira";
const MEDIA = path.join(ROOT, "routes", ROUTE, "recording.mp4");
const BASELINE = JSON.parse(readRepo("tests/spot-checks.baseline.json")).routes[ROUTE];

// Enough to clear the moov (~436 kB) and land several sample batches.
const READ_BYTES = 8 << 20;
const CHUNK = 1 << 20;

// Drive mp4box the way VideoSource does: append sequentially from byte 0,
// set extraction once the moov lands, release each batch as it arrives.
interface DemuxResult {
  ready: Movie | null;
  batches: number;
  samples: { number: number; is_sync: boolean; cts: number; dts: number }[];
  description: Uint8Array | null;
  errors: string[];
}

function demux({ keepMdatData }: { keepMdatData: boolean }): DemuxResult {
  const file = createFile(keepMdatData);
  const out: DemuxResult = { ready: null, batches: 0, samples: [], description: null, errors: [] };
  file.onError = (e, m) => out.errors.push(`${e} ${m ?? ""}`);
  file.onReady = (info) => { out.ready = info; };
  file.onSamples = (id, _user, samples) => {
    out.batches++;
    for (const s of samples) {
      if (out.samples.length < 400) {
        out.samples.push({ number: s.number, is_sync: s.is_sync, cts: s.cts, dts: s.dts });
      }
    }
    file.releaseUsedSamples(id, samples[samples.length - 1].number + 1);
  };

  const fd = fs.openSync(MEDIA, "r");
  try {
    let pos = 0, started = false;
    while (pos < READ_BYTES) {
      const buf = Buffer.alloc(Math.min(CHUNK, READ_BYTES - pos));
      const n = fs.readSync(fd, buf, 0, buf.length, pos);
      if (!n) break;
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + n);
      file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(ab, pos));
      pos += n;
      if (out.ready && !started) {
        started = true;
        const vt = must(out.ready, "the moov").videoTracks[0];
        const trak = file.getTrackById(vt.id);
        for (const entry of trak.mdia.minf.stbl.stsd.entries) {
          // Same dynamic read as webcodec-source.ts: the description box hangs
          // off the sample entry under the codec's own fourcc.
          const e = entry as unknown as Record<string, { write(ds: DataStream): void } | undefined>;
          const box = e.avcC || e.hvcC || e.vpcC || e.av1C;
          if (box) {
            const ds = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
            box.write(ds);
            out.description = new Uint8Array(ds.buffer, 8);
            break;
          }
        }
        file.setExtractionOptions(vt.id, null, { nbSamples: 100 });
        file.start();
      }
    }
  } finally {
    fs.closeSync(fd);
  }
  return out;
}

// The Recording is gitignored (ADR-0004), so these skip rather than fail on a
// fresh clone — reconstitute per docs/media-reconstitution.md.
const haveMedia = fs.existsSync(MEDIA);
if (!haveMedia) {
  console.warn(`[mp4box-demux] skipped: ${path.relative(ROOT, MEDIA)} absent `
    + "— see docs/media-reconstitution.md");
}
const mediaTest = test.skipIf(!haveMedia);

mediaTest("the Recording demuxes to the frame count the Route declares", () => {
  const { ready, errors } = demux({ keepMdatData: true });
  assert.deepEqual(errors, []);
  assert.ok(ready, "the moov parsed (requires +faststart — ADR-0004)");
  const vt = ready.videoTracks[0];
  // The declared frameCount is what sizes the distance table. If the media and
  // the declaration disagree, every distance past the shortfall is wrong.
  assert.equal(vt.nb_samples, BASELINE.frameCount, "media sample count == declared frameCount");
  assert.equal(vt.codec, "avc1.640028");
  assert.equal(vt.track_width, 1920);
  assert.equal(vt.track_height, 1080);
});

mediaTest("a codec description is extractable for VideoDecoder.configure", () => {
  const { description } = demux({ keepMdatData: true });
  assert.ok(description instanceof Uint8Array);
  // avcC: configurationVersion 1, AVCProfileIndication 100 (High), profile
  // compatibility 0, AVCLevelIndication 40 (level 4.0) — matches avc1.640028.
  assert.equal(description[0], 1, "avcC configurationVersion");
  assert.equal(description[1], 100, "High profile");
  assert.equal(description[3], 40, "level 4.0");
  assert.equal(description.length, 49);
});

mediaTest("samples arrive in order, and every one is B-frame-free (ADR-0004 -bf 0)", () => {
  const { batches, samples } = demux({ keepMdatData: true });
  assert.ok(batches > 0, "extraction delivered at least one batch");
  assert.ok(samples.length > 100, `enough samples to check (${samples.length})`);

  assert.equal(samples[0].number, 0, "extraction starts at sample 0");
  assert.equal(samples[0].is_sync, true, "the first sample is a keyframe");

  samples.forEach((s, i) => {
    // THE invariant the whole engine rests on: with no B-frames, composition
    // order == decode order, so the mp4 sample number IS the display frame
    // index. VideoSource keys its chunk timestamps to that index.
    assert.equal(s.cts, s.dts, `sample ${s.number}: cts == dts (no B-frames)`);
    if (i > 0) assert.equal(s.number, samples[i - 1].number + 1, "sample numbers are contiguous");
  });

  // The pts ladder: 30 fps at timescale 15360 → exactly 512 per frame, from 0.
  const step = samples[1].cts - samples[0].cts;
  assert.equal(step, 512, "one frame is 512 ticks");
  samples.forEach((s) => assert.equal(s.cts, s.number * step, `sample ${s.number} sits on the ladder`));
});

// Pinned deliberately. This is the mp4box v2 trap, as an executable fact: it
// must stay visible, because every symptom points at the decoder instead.
mediaTest("WITHOUT keepMdatData, mp4box v2 parses everything and delivers no samples", () => {
  // createFile()'s own default, spelled out: mp4box 1.x onward discards the mdat
  // unless asked not to, and that is the whole trap.
  const off = demux({ keepMdatData: false });

  assert.ok(off.ready, "the moov still parses — nothing looks wrong here");
  assert.equal(off.ready.videoTracks[0].nb_samples, BASELINE.frameCount);
  assert.ok(off.description, "a byte-identical codec description is still produced");

  assert.equal(off.batches, 0, "…but not one sample is delivered");
  assert.equal(off.samples.length, 0);

  // Which is why VideoSource calls createFile(true). mp4box 1.x flipped the
  // default: 0.5.x/0.6.x kept mdat data, 1.x and 2.x discard it unless asked.
  const on = demux({ keepMdatData: true });
  assert.ok(on.samples.length > 100, "createFile(true) is what makes frames exist");
});
