// ─────────────────────────────────────────────────────────────────────────
//  SPOT CHECKS — the engine coordinate, pinned to the pre-migration build.
//
//  ensen#9 replaces the stack under the engine (bundler, modules, TypeScript,
//  and the Route content moving from authored .js to data). None of that is
//  allowed to move a single distance. The risk is not a crash — it is a QUIET
//  drift: a rounded fps, a keyframe lost in a format conversion, an off-by-one
//  in the frame↔time mapping. The engine would still drive; it would just be
//  driving a slightly different line, and every centimetre-scored stop
//  (ADR-0009) would be scored against the wrong mark.
//
//  So tests/spot-checks.baseline.json was captured from the build at
//  c6a054e — BEFORE any of it — by extracting route-page.ts's own math functions from
//  its source text. This asserts the engine still reproduces those numbers
//  EXACTLY. Exact, not approximate: the arithmetic is deterministic, so any
//  difference at all is a real signal and not float noise.
//
//  D5 chose the spot points deliberately: the 59.94 fps Route (the documented
//  trap), one stop band, and one point past frame 300 000. The frame-exactness
//  of the DECODED IMAGE is the other half, and needs the media + a browser —
//  see tools/spot_check.py.
// ─────────────────────────────────────────────────────────────────────────

import { test } from "vitest";
import assert from "node:assert/strict";

import { createEngineCoordinate } from "../src/engine/engine-coordinate.ts";
import { loadRouteConfig, loadMeta, must, readRepo } from "./helpers.ts";

import type { EngineCoordinate } from "../src/engine/engine-coordinate.ts";

// The baseline as it was captured at c6a054e — one entry per Route, holding the
// numbers the engine has to keep reproducing exactly. Written by
// tools/spot_check.py, so the shape is declared here rather than inferred.
interface RouteBaseline {
  fps: number;
  frameCount: number;
  unit: string | null;
  video: string;
  keyframeCount: number;
  lastKeyframeT: number;
  totalM: number;
  speedAtS: Record<string, number>;
  distAtFrame: Record<string, number>;
  frameAtDist: Record<string, number>;
  spotFrame: number;
  spotFrameSrcT: number;
  spotFramePosM: number;
  spotFrameKmh: number;
  spotFrameCmPerFrame: number;
  spotFrameRoundTrip: number;
  stopBand: { station: string; t: number; posM: number; frame: number };
  stations: { name: string; t: number | null; posM: number | null }[];
}

const BASELINE: { routes: Record<string, RouteBaseline> } =
  JSON.parse(readRepo("tests/spot-checks.baseline.json"));

// Every Route is loaded from its own package by id (routes/<id>/route.yaml +
// telemetry.json), which is also what the browser does.
const ROUTE_IDS = [
  "alcantara-castanheira",
  "campolide-alverca",
  "st-moritz-tirano",
  "minami-otari-itoigawa",
];

// Building a coordinate integrates one step per source frame — 420 325 of them
// on the Bernina — so build each Route's once and share it across its tests.
const coordCache = new Map<string, EngineCoordinate>();
const coordFor = (id: string): EngineCoordinate => {
  if (!coordCache.has(id)) coordCache.set(id, createEngineCoordinate(loadRouteConfig(id)));
  return must(coordCache.get(id), `a coordinate for ${id}`);
};

test("the baseline covers every ingested Route", () => {
  assert.deepEqual(Object.keys(BASELINE.routes).sort(), [...ROUTE_IDS].sort());
});

for (const [id, want] of Object.entries(BASELINE.routes)) {
  test(`${id}: the engine coordinate matches the pre-migration baseline`, () => {
    const cfg = loadRouteConfig(id);
    const coord = coordFor(id);

    // Frame metadata. A wrong fps or frameCount warps every distance below it,
    // which is why they are asserted before anything derived from them.
    assert.equal(cfg.fps, want.fps, "fps");
    assert.equal(cfg.frameCount, want.frameCount, "frameCount");
    assert.equal(cfg.unit ?? null, want.unit, "authentic unit (ADR-0008)");
    assert.equal(cfg.video, want.video, "Recording path");
    assert.equal(cfg.keyframes.length, want.keyframeCount, "keyframe count");
    assert.equal(cfg.keyframes[cfg.keyframes.length - 1].t, want.lastKeyframeT, "last keyframe t");

    // The integration is only meaningful over a forward-running series, and a
    // conversion that reordered or duplicated keyframes would still integrate
    // to *something*. Assert the precondition rather than trusting it.
    for (let i = 1; i < cfg.keyframes.length; i++) {
      assert.ok(cfg.keyframes[i].t > cfg.keyframes[i - 1].t,
        `keyframe ${i} runs forwards (t=${cfg.keyframes[i - 1].t} → ${cfg.keyframes[i].t})`);
      assert.ok(Number.isFinite(cfg.keyframes[i].v) && cfg.keyframes[i].v >= 0,
        `keyframe ${i} carries a non-negative speed`);
    }

    assert.equal(coord.totalM, want.totalM, "total recorded distance");

    for (const [t, v] of Object.entries(want.speedAtS)) {
      assert.equal(coord.speedAt(Number(t)), v, `speedAt(${t} s)`);
    }
    for (const [idx, v] of Object.entries(want.distAtFrame)) {
      assert.equal(coord.dist[Number(idx)], v, `dist at frame ${idx}`);
    }
    for (const [posM, v] of Object.entries(want.frameAtDist)) {
      assert.equal(coord.distToFrame(Number(posM)), v, `distToFrame(${posM} m)`);
    }

    // The spot frame the media-facing check drives to (tools/spot_check.py).
    assert.equal(coord.frameToSrcT(want.spotFrame), want.spotFrameSrcT, "spot frame → source time");
    assert.equal(coord.dist[want.spotFrame], want.spotFramePosM, "spot frame → position");
    assert.equal(coord.frameAtPos(want.spotFramePosM), want.spotFrameRoundTrip, "spot frame round-trips");

    // A spot frame is only worth driving to if the train is MOVING there.
    // Inside a dwell the telemetry speed is 0 and hundreds of frames are the
    // same stationary scene, so "did the engine draw frame N or N±2" has no
    // answer and the media check would pass on any of them.
    assert.equal(coord.speedAt(coord.frameToSrcT(want.spotFrame)) * 3.6, want.spotFrameKmh,
      "spot frame telemetry speed");
    assert.ok(want.spotFrameCmPerFrame > 5,
      `the spot frame must sit in a moving stretch — ${want.spotFrameCmPerFrame.toFixed(1)} cm of ground per frame`);
    assert.equal(coord.frameAtPos(want.spotFramePosM), want.spotFrame,
      "a moving spot frame round-trips exactly (no dwell plateau under it)");
  });

  test(`${id}: every stop marker still lands where it did`, () => {
    const coord = coordFor(id);
    const meta = loadMeta(id);

    // Markers are placed by running the Driver's own measured arr/dep offsets
    // through the coordinate. These are the marks the Player is scored against
    // in centimetres, so they are asserted station by station, exactly.
    assert.equal(meta.stations.length, BASELINE.routes[id].stations.length);
    meta.stations.forEach((s, i) => {
      const w = BASELINE.routes[id].stations[i];
      const t = s.arr != null ? s.arr : s.dep != null ? s.dep : s.t;
      assert.equal(s.name, w.name, `station ${i} name`);
      assert.equal(t ?? null, w.t, `${s.name} source time`);
      assert.equal(t == null ? null : coord.posAtSourceT(t), w.posM, `${s.name} marker position`);
    });

    // The stop band D5 singles out: the last SCORED stop (ADR-0009 leaves a
    // terminus the Recording ends on unscored).
    const band = BASELINE.routes[id].stopBand;
    assert.equal(coord.posAtSourceT(band.t), band.posM, `${band.station} stop band position`);
    assert.equal(coord.distToFrame(band.posM), band.frame, `${band.station} stop band frame`);
  });
}
