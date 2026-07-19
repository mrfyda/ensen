# Train-Sim POC — free-driving warp

Throwaway harness to answer one question (see `HANDOFF.md`): **does driving a
time-warped real cab video feel like *driving*, or like *scrubbing a video*?**

Approach A: notched controller → inertial physics → position along the segment
→ `distance→frame` lookup → draw `frames[round(idx)]` + HUD. Not
`playbackRate`; seek-driven. You cover the real *distances* at your *own*
speeds — that deviation is the warp.

## Run

**Real footage is currently loaded** (`frames/` = Campolide departure, 2400
frames @ 30fps; see `config.js`). Just open it:

```bash
open index.html                   # file:// works (loader uses <img>, not fetch)
# or:  python3 -m http.server 8137 && open http://localhost:8137/index.html
```

**Controls:** `↑`/`↓` step the notch (Power 1–4 / Coast / Brake 1–4) · `space`
→ coast · `R` reset run · `D` debug overlay (frame idx, your speed vs. the real
driver's speed at that frame).

> ⚠ `./make-synthetic-frames.sh` regenerates the synthetic `testsrc` set and
> **overwrites `frames/`** — only run it (and revert `config.js` to fps 24 /
> 720 frames) if you want the mechanic-only test back. The synthetic set proves
> the harness runs but cannot answer the dealbreaker.

## Swapping in real footage (HANDOFF.md steps 1–3)

1. Download the clip; pick a ~60–90 s station-to-station daytime segment.
2. Extract frames (keeps source fps, downscales to 720p):
   ```bash
   ./extract-frames.sh INPUT.mp4 00:12:30 75
   ```
   It prints the source **fps** and **frame count** — and note whether the
   source is 60fps (concept+reality pass) or 30fps (reality-only; see the
   "open variable" in `HANDOFF.md`).
3. In `config.js`: set `fps` and `frameCount` to the printed values, and set
   `keyframes`. You can hand-author them, OR measure them (below).

Then re-run and A/B against JR East Train Simulator. Verdict logic is in
`HANDOFF.md` (PASS / BORDERLINE / FAIL-on-#2).

## Telemetry — measured by visual odometry (current default)

The shipped `keyframes` were **not hand-authored** — they're measured from the
footage, so the warp tracks the real driver's acceleration/cruise/slowdown:

```bash
# needs a venv with numpy + opencv-python-headless
tools/absflow.py   # dense optical flow over the track bed -> per-frame speed (km/h)
                   #   absolute scale from the 0.6 m sleeper spacing -> speed_kmh.npy
tools/mkkeys.py    # smooth + sample every 2 s -> paste the keyframes into config.js
tools/calib.py     # one-time ground-scale calibration helper (sleeper period)
```

- **Shape** is assumption-free (validated: ≈0 stopped → smooth accel → cruise).
- **Absolute scale ±~25%** (rests on sleeper≈31 px / catenary span≈54 m, which
  agree at ~26–29 km/h — well under the 45 limit sign). To re-scale, multiply
  every `v` by one constant. Catenary→absolute-speed was tried and is *not*
  reliable on this footage (mast spacing unknown, curve-dependent).

## Files

| File | Role |
|---|---|
| `config.js` | ROUTE config — frame metadata + speed keyframes + track geometry (the recording) |
| `trains/<id>/profile.js` | TRAIN profile — physics feel + cab audio voice + HUD skin (the unit you drive) |
| `trains/<id>/hud-skin.js` | TRAIN cab-dashboard skin (stub; roadmap item 3) |
| `audio.js` | Engine: synthesized speed+notch-linked cab audio (ADR-0005) |
| `sim.js` | Engine: keyframes→distance table, inertial physics, position→frame, render + HUD |
| `index.html` | Canvas + loader |
| `make-synthetic-frames.sh` | Generate synthetic test frames |
| `extract-frames.sh` | Extract a real segment to `frames/` |

## Known limitation — memory

`sim.js` preloads every frame as an `<img>`. Fine for the synthetic set and a
modest real segment. A long 720p sequence at source fps will exceed the decoded
budget — at that point swap the loader for an `ImageBitmap` LRU window around
the cursor. Resolution isn't the variable; memory is.

Audio is **synthesized** (`audio.js`, ADR-0005), split on the Train/Route seam:
**train** sounds are speed/notch-linked (idle hum, GTO traction whine, clatter,
brake hiss, `H` horn from `TRAIN.audio`); **environment** sounds come from
`ROUTE.environment` (speed-linked wind, position-morphing ambience, and
position-triggered one-shots like the departure chime). Never the warped source
(which pitch-shifts → worse than silence). Unlocks on the first keypress; `M`
mutes. (The original POC ran silent; that handicap is now lifted.)
