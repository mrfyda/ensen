// ─────────────────────────────────────────────────────────────────────────
//  ROUTE CONFIG — describes the RECORDING (what was filmed), not the unit.
//
//  The Train you drive (physics feel + cab audio + HUD skin) lives in
//  trains/<id>/profile.js and is selected by the engine — see ADR-0007
//  (Train/Route seam) and ADR-0008 (the Route declares its authentic unit).
//  This file is route-only: frames, fps, telemetry, and the
//  track geometry the audio/telemetry need.
//
//  See README.md → "Swapping in real footage". You change two things:
//    1) frame metadata (count / fps / url pattern) to match your extraction
//    2) keyframes[]  — the hand-authored ~4-point speed trapezoid (the POC
//       authoring path; superseded for real Routes by MEASURED telemetry,
//       ADR-0002/ADR-0006, emitted as routes/<id>/telemetry.js). Mark:
//       starts-moving / reaches-cruise / starts-braking / stopped, each with
//       its video timestamp (s) + plausible speed (km/h).
//  Smoothness + monotonicity matter; absolute accuracy does NOT.
// ─────────────────────────────────────────────────────────────────────────

const ROUTE = {
  // ── Frame sequence ───────────────────────────────────────────────────
  // REAL footage: Rail World PT "Cabview Campolide ➔ Alverca [4K]"
  // (youtube 0Xwnh6quADk), segment video 70s–150s = the Campolide departure
  // (stopped at platform → accelerate → cruise). 1080p, SOURCE 30fps.
  // 30fps: at POC time this clip could only settle the reality pass, not the
  //   concept pass. Moot now — the core mechanic PASSED on the real build
  //   (DESIGN.md D1), and ingested Routes are 60fps (docs/sourcing-criteria.md).
  fps: 30,
  frameCount: 2400,
  // idx is 0-based; files are f0001.jpg .. f2400.jpg
  frameUrl: (i) => `frames/f${String(i + 1).padStart(4, "0")}.jpg`,

  // Playback source (ADR-0003):
  //   'video'  = WebCodecs decode of `video` (needs http:// — fetch is blocked on file://)
  //   'frames' = JPEG folder via frameUrl (file://-safe, short segments only)
  source: "video",
  video: "segment.mp4",

  // ── Telemetry: MEASURED from the footage (not authored) ────────────────
  // Derived by visual odometry: dense optical flow (Farneback) over the track
  // bed gives a per-frame relative speed; absolute scale comes from the track's
  // own known dimensions — the 0.6 m sleeper spacing (see tools/absflow.py +
  // tools/mkkeys.py). Sampled every 2 s; piecewise-linear; segment-local time.
  //   • SHAPE is assumption-free & validated: ≈0 while stopped, smooth accel,
  //     ~28-32 cruise, a real dip ~video-133s, ends ~22.
  //   • ABSOLUTE scale ±~25% (rests on sleeper≈31px / catenary span≈54m, which
  //     agree: flow→~29, catenary autocorr→~26; both well under the 45 limit).
  // To re-scale the whole curve later, multiply every v by one constant.
  // Total real distance over the segment ≈ 480 m.
  keyframes: [
    { t:  0.0, v:  0 }, { t:  2.0, v:  0 }, { t:  4.0, v:  0 }, { t:  6.0, v:  2 }, { t:  8.0, v:  5 },
    { t: 10.0, v:  8 }, { t: 12.0, v: 11 }, { t: 14.0, v: 15 }, { t: 16.0, v: 17 }, { t: 18.0, v: 20 },
    { t: 20.0, v: 22 }, { t: 22.0, v: 23 }, { t: 24.0, v: 24 }, { t: 26.0, v: 28 }, { t: 28.0, v: 29 },
    { t: 30.0, v: 24 }, { t: 32.0, v: 30 }, { t: 34.0, v: 32 }, { t: 36.0, v: 31 }, { t: 38.0, v: 29 },
    { t: 40.0, v: 32 }, { t: 42.0, v: 32 }, { t: 44.0, v: 32 }, { t: 46.0, v: 32 }, { t: 48.0, v: 27 },
    { t: 50.0, v: 29 }, { t: 52.0, v: 31 }, { t: 54.0, v: 30 }, { t: 56.0, v: 29 }, { t: 58.0, v: 30 },
    { t: 60.0, v: 29 }, { t: 62.0, v: 23 }, { t: 64.0, v: 21 }, { t: 66.0, v: 20 }, { t: 68.0, v: 27 },
    { t: 70.0, v: 22 }, { t: 72.0, v: 23 }, { t: 74.0, v: 22 }, { t: 76.0, v: 22 }, { t: 78.0, v: 22 },
    { t: 80.0, v: 22 },
  ],

  // ── Track geometry ────────────────────────────────────────────────────
  // Sleeper spacing drives the rail-clatter rate in the cab audio engine
  // (audio.js) and is the metric scale used by the telemetry tooling.
  sleeperSpacingM: 0.6,

  // ── Environment audio (ROUTE side of the audio seam — the WORLD's sound,
  //  not the train's; see audio.js / ADR-0005). ───────────────────────────
  environment: {
    // Air-rush, SPEED-linked (rises as you go faster) — true on any route.
    wind: { gainPerKmh: 0.0016, maxGain: 0.14, colorBase: 450, colorPerKmh: 9 },

    // Ambience bed, morphs by POSITION (source-video time, s). This segment
    // departs Campolide platform → opens onto the line. (Approximate; ambience
    // is fuzzy. Bed recipes: station/open/urban/tunnel live in audio.js.)
    ambience: [
      { t: 0,  bed: "station" }, // stopped at the platform
      { t: 18, bed: "open" },    // out on the line after pulling away
    ],

    // Position one-shots: fired when source-time crosses t (forward; re-arm on
    // reset). Only the platform departure is grounded here — real crossings /
    // announcements need timestamps authored from the footage (→ ingestion).
    // The engine also has a "crossing_bell" type ready for authored events.
    triggers: [
      { t: 4, kind: "departure_chime" },
      // ⚠ TWO PROBLEMS HERE (ensen#8, 2026-07-31).
      // 1. These times are in SEGMENT time (source 70s-150s), but route.html loads
      //    telemetry-route.js, which re-points ROUTE at the full 25-min route.mp4
      //    (source -ss 68) WITHOUT overriding `environment` — so the full route
      //    inherits them ~2 s out of place, and only the first 80 s is covered at all.
      // 2. Same defect as the Alcantara list: the turnout labels were taken from the
      //    documented telemetry over-read, not confirmed in the footage.
      // Campolide throat turnouts — pinned to the UNDER-CAB crossing moment (near-
      // field frame inspection), NOT when they first appear up ahead. Two clusters:
      // ~t20–24 and ~t35–43; verified plain track from t45 to the segment end.
      // Clunk cadence then scales with the player's speed.
      { t: 23, kind: "switch", squeal: true },
      { t: 27, kind: "switch" },
      { t: 38, kind: "switch", squeal: true },
      { t: 42, kind: "switch" },
      { t: 45, kind: "switch" },
      // { t: ___, kind: "crossing_bell" },  // ← author from the footage
    ],
  },
};

// Physics feel + cab audio + HUD now live on the TRAIN, not the ROUTE — see
// trains/cp-uqe-2300/profile.js. (Was: maxAccel/maxBrake/rolling here.)
