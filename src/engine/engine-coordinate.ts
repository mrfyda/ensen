// ─────────────────────────────────────────────────────────────────────────
//  ENGINE COORDINATE — the Recording's own distance axis.  (ADR-0002/0006)
//
//  Every Route package carries MEASURED telemetry: the real Driver's speed at
//  each source time. Integrate it and you get the one number the whole engine
//  agrees on — cumulative distance along the recorded line — plus the two
//  mappings built on it:
//
//      source time / frame index  ⇄  distance (m)
//
//  This is what makes the warp exact and the scoring internally consistent.
//  A stop marker is placed by running the Driver's own measured arr/dep offset
//  through posAtSourceT, so the marker sits exactly where the Driver stood; the
//  Player is scored against that same coordinate. Whatever geographic error
//  Telemetry carries, the centimetres ADR-0009 scores in are exact.
//
//  Pure: no DOM, no decoder, no audio. route-page.ts owns the side effects; this owns
//  the arithmetic — which is why the frame↔time conversions live here and not
//  inlined at four call sites. The 59.94 fps Route is the reason that matters
//  (fps is per-Route and must never be assumed).
//
//  An ES module, imported by the engine and by the test suite alike — so the
//  suite drives the same arithmetic the engine does, not a copy of it.
// ─────────────────────────────────────────────────────────────────────────

import type { RouteConfig, RouteTelemetry } from "../../schemas/types.js";

export type Keyframe = RouteTelemetry["keyframes"][number];

// What the coordinate needs from a Route: the authored frame metadata plus the
// generated series, which is exactly what route-package.ts assembles.
export type CoordinateInput = Pick<RouteConfig, "fps" | "frameCount"> & { keyframes: Keyframe[] };

export interface EngineCoordinate {
  fps: number;
  frameCount: number;
  /** Cumulative distance (m) at every source frame. */
  dist: Float64Array;
  totalM: number;
  /** Telemetry speed (m/s) at a source time. */
  speedAt: (t: number) => number;
  frameToSrcT: (idx: number) => number;
  srcTToFrame: (t: number) => number;
  /** Fractional frame index at a position (m) — many-to-one over a dwell. */
  distToFrame: (pos: number) => number;
  frameAtPos: (pos: number) => number;
  distAtFrame: (idx: number) => number;
  posAtSourceT: (t: number) => number;
}


const KMH = 3.6; // m/s → km/h

// Telemetry speed (m/s) at source time t, piecewise-linear between keyframes
// and flat outside them. Keyframes carry km/h; the engine works in m/s.
function makeSpeedAt(keyframes: Keyframe[]): (t: number) => number {
  const k = keyframes;
  return function speedAt(t: number) {
    if (t <= k[0].t) return k[0].v / KMH;
    if (t >= k[k.length - 1].t) return k[k.length - 1].v / KMH;
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i].t) {
        const a = k[i - 1], b = k[i];
        const f = (t - a.t) / (b.t - a.t);
        return (a.v + f * (b.v - a.v)) / KMH;
      }
    }
    return k[k.length - 1].v / KMH;
  };
}

// Cumulative distance at every source frame: the trapezoid rule over the
// telemetry curve, one step per frame. dist[0] is 0 by construction.
function buildDistanceTable(speedAt: (t: number) => number, fps: number, frameCount: number): Float64Array {
  const dt = 1 / fps;
  const dist = new Float64Array(frameCount);
  let d = 0;
  for (let i = 1; i < frameCount; i++) {
    const t0 = (i - 1) * dt, t1 = i * dt;
    d += 0.5 * (speedAt(t0) + speedAt(t1)) * dt; // trapezoid
    dist[i] = d;
  }
  return dist;
}

// position (m) → fractional source-frame index, via binary search + lerp.
//
// MANY-TO-ONE over a dwell: while the Driver stood at a platform the distance
// does not advance, so hundreds of consecutive frames share one distance (48 s
// = 1441 frames at Alcântara's longest stop). The search takes the LAST frame
// of that plateau, which is the right end to take — the Player who drives up
// to the mark gets the platform as the Driver left it, and pulling away
// advances the footage immediately instead of replaying the dwell in slow-mo.
// The skipped band is stationary footage, so the cut is invisible.
function distToFrame(dist: Float64Array, pos: number): number {
  const n = dist.length;
  if (pos <= 0) return 0;
  if (pos >= dist[n - 1]) return n - 1;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (dist[mid] <= pos) lo = mid; else hi = mid - 1;
  }
  const span = dist[lo + 1] - dist[lo];
  return lo + (span > 0 ? (pos - dist[lo]) / span : 0);
}

// Build the coordinate for one Route. `route` supplies telemetry + frame
// metadata: { keyframes, fps, frameCount }.
function createEngineCoordinate(route: CoordinateInput): EngineCoordinate {
  const { keyframes, fps, frameCount } = route;
  // These three break the warp SILENTLY when wrong — a bad fps warps every
  // distance, a bad frameCount truncates or overruns the line — so they are
  // checked here rather than discovered as strange driving.
  if (!Array.isArray(keyframes) || keyframes.length < 2)
    throw new Error("engine coordinate: telemetry needs at least 2 keyframes");
  if (!Number.isFinite(fps) || fps <= 0)
    throw new Error(`engine coordinate: fps must be a positive number, got ${fps}`);
  if (!Number.isInteger(frameCount) || frameCount < 2)
    throw new Error(`engine coordinate: frameCount must be an integer ≥ 2, got ${frameCount}`);

  const speedAt = makeSpeedAt(keyframes);
  const dist = buildDistanceTable(speedAt, fps, frameCount);

  return {
    fps,
    frameCount,
    dist,
    totalM: dist[frameCount - 1],

    speedAt,

    // ── frame ⇄ source time. One place, because fps is per-Route.
    frameToSrcT: (idx: number) => idx / fps,
    srcTToFrame: (t: number) => Math.max(0, Math.min(frameCount - 1, Math.round(t * fps))),

    // ── distance ⇄ frame
    distToFrame: (pos: number) => distToFrame(dist, pos),
    frameAtPos: (pos: number) => Math.round(distToFrame(dist, pos)),
    distAtFrame: (idx: number) => dist[Math.max(0, Math.min(frameCount - 1, idx))],

    // Engine coordinate ← source time: where the Driver was at time t.
    posAtSourceT(t: number) {
      return dist[Math.max(0, Math.min(frameCount - 1, Math.round(t * fps)))];
    },
  };
}

export { createEngineCoordinate, distToFrame, buildDistanceTable, makeSpeedAt };
