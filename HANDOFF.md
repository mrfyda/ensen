# Handoff — Train-Sim POC (time-warped cab video)

> Output of a `/grill-me` session. Self-contained: a fresh `/prototype` session
> should be able to pick this up cold and build it. Stateless grilling saved
> nothing else — this file is the whole context.

## North star

Build a **throwaway web prototype** whose only job is to answer one question:

> **Does driving a time-warped real cab video feel like *driving* (à la JR East
> Train Simulator), or like *scrubbing a video*?**

Single segment, single clip, hands on the controls, A/B'd against the real
JR East Train Simulator. This is a "find out if the mechanic is worth it"
de-risking exercise (we're genuinely undecided whether this becomes a real
product) — NOT a product build. Spend nothing on licensing/legal/polish until
this returns a yes.

## How the mechanic works (Approach A — free-driving warp)

It is NOT a 3D world and NOT `video.playbackRate`. It's **seek-driven**:

1. Player drives via notched power/brake → an inertial physics model computes
   the train's **position** along the segment.
2. A precomputed `distance → frame-index` lookup maps that position to an exact
   source frame.
3. Each render tick: draw `frames[round(index)]` + HUD overlay.

Drive slower than the real driver → slow-mo. Faster → fast-forward. Stopped →
frozen frame. The player covers the real *distances* but at their *own* speeds —
that deviation is the warp.

## Locked decisions

| Axis | Decision |
|---|---|
| Goal | Personal POC to de-risk the mechanic before any commitment |
| Mechanic | (A) Free-driving warp — physics drives position, video shows matching frame |
| Success bar | Indistinguishable in feel from JR East on a depart→cruise→stop run |
| **Dealbreaker** | **#2: does the footage *read* as the speed the HUD claims?** If no, idea is dead |
| Reference | User will buy/install JR East Train Simulator and A/B back-to-back |
| Stack | Plain web — canvas + preloaded image sequence + `requestAnimationFrame` |
| Clip | Rail World PT — *Cabview Campolide → Alverca [4K]* (`youtube.com/watch?v=0Xwnh6quADk`) |
| Segment | ONE ~60–90s station-to-station stretch, daytime |
| Telemetry | Hand-authored trapezoid (~4 keyframes), integrated to distance→frame. Smooth + monotonic matters; accuracy does NOT |
| Physics | Minimum-viable inertial point-mass, feel-tuned. **Inertia is the only load-bearing property** |
| Input | Notched power/brake on keyboard (Power 0–4, Brake 0–4, + coast) |
| HUD | Speed readout (the measuring stick for the dealbreaker) + notch indicator. Nothing else |
| Audio | Muted + deferred. Time-warping pitch-shifts source audio → worse than silence. "Silent" is a known handicap |
| Out of scope | Multiple routes, full multi-station run, menus, signals/ATC/ATS, scoring, doors, weather, save/load, sound, cab interior render |

## The four failure modes we're testing for

1. **Slow-mo judder** at low speed (worse on low-fps source) — has a known fix (high-fps/interpolation), so not fatal on its own.
2. **Speed legibility** — does retimed footage read as the chosen speed? **THE dealbreaker.**
3. **Input causality** — does it feel causal despite train inertia?
4. **Freeze at zero** — known-acceptable (JR East ships it).

Pass = causal + legible + no illusion-breaker.

## Build plan (~100 lines)

1. **(User owns)** Download the clip's video file and pick the ~60–90s segment.
2. `ffmpeg` → extract that segment to a frame sequence **at source fps** (do NOT
   drop frames — temporal resolution *is* slow-mo smoothness), downscaled to
   ~720p (resolution isn't the variable; memory is). `ffmpeg` will also report
   the source **fps** here — record it (see open variable).
3. Hand-author the ~4-keyframe speed curve (mark *starts moving / reaches cruise
   / starts braking / stopped* with their video timestamps + plausible speeds;
   read the in-cab speedometer if the unit shows one). Integrate → build the
   `distance → frame-index` lookup.
4. Loop: read notches → inertial physics → position → frame index →
   draw `frames[idx]` + speed + notch HUD.
5. Drive it; A/B against JR East.

## Verdict logic

- **PASS** (causal + legible + no illusion-breaker, *even silent*) → strong signal.
  Graduate toward public/commercial and THEN reopen the three deferred items:
  **footage licensing** (clip is third-party Rail World PT footage; CP trademarks),
  the **real telemetry pipeline**, and **audio**.
- **BORDERLINE** → prime suspects are *source fps* (#1) and *missing audio*.
  Before judging: re-test on a known-**60fps** clip (the deferred "concept pass")
  and/or add a speed-linked motor hum. Don't kill the idea on a 30fps silent test.
- **FAIL on #2** (world doesn't read as the HUD speed) → concept is dead, polish
  won't save it. STOP. This cheap "no" is the entire point of the exercise.

## Open variable

- **Clip fps is unknown** until step 2. If 60fps, this clip is both concept- and
  reality-pass. If 30fps, it's reality-pass ONLY, and a borderline/fail verdict
  must be re-tested on a separate known-60fps clip before it counts.

## Next step for the fresh session

Run `/prototype`. Prerequisite the user owns: the extracted frame sequence (step
1–2) and the 4 keyframe timestamps (step 3). Everything else is in this file.
