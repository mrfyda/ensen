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
//  Pure: no DOM, no decoder, no audio. sim.js owns the side effects; this owns
//  the arithmetic — which is why the frame↔time conversions live here and not
//  inlined at four call sites. The 59.94 fps Route is the reason that matters
//  (fps is per-Route and must never be assumed).
//
//  Loaded as a plain <script> in the browser (attaches to globalThis) and as a
//  CommonJS module under `node --test`, matching service-runner.js.
// ─────────────────────────────────────────────────────────────────────────

(function (root) {
  "use strict";

  const KMH = 3.6; // m/s → km/h

  // Telemetry speed (m/s) at source time t, piecewise-linear between keyframes
  // and flat outside them. Keyframes carry km/h; the engine works in m/s.
  function makeSpeedAt(keyframes) {
    const k = keyframes;
    return function speedAt(t) {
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
  function buildDistanceTable(speedAt, fps, frameCount) {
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
  function distToFrame(dist, pos) {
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
  function createEngineCoordinate(route) {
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
      frameToSrcT: (idx) => idx / fps,
      srcTToFrame: (t) => Math.max(0, Math.min(frameCount - 1, Math.round(t * fps))),

      // ── distance ⇄ frame
      distToFrame: (pos) => distToFrame(dist, pos),
      frameAtPos: (pos) => Math.round(distToFrame(dist, pos)),
      distAtFrame: (idx) => dist[Math.max(0, Math.min(frameCount - 1, idx))],

      // Engine coordinate ← source time: where the Driver was at time t.
      posAtSourceT(t) {
        return dist[Math.max(0, Math.min(frameCount - 1, Math.round(t * fps)))];
      },
    };
  }

  const api = { createEngineCoordinate, distToFrame, buildDistanceTable, makeSpeedAt };
  root.EngineCoordinate = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
