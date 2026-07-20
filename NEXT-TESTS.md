# NEXT TESTS — resume here (telemetry validation)

## 🔨 ROUTE INGESTION BACKLOG (2026-07-19) — Bernina + Ōito
Two new routes sourced + partially ingested this session. Sourcing gate:
`docs/sourcing-criteria.md`. OCR tool: `tools/ocr_overlay.py` (Tesseract, white overlays).
Shortlist + channel intel in memory ([[cab-ride-source-channels]]).

**Bernina — St. Moritz→Tirano (`routes/st-moritz-tirano/`)** — telemetry INGESTED & committed
(distance-overlay OCR: 62.3 km, avg 33 / max ~70 km/h, 9 stops; ABe 8/12 "Allegra" confirmed).
Remaining:
- [x] **recording.mp4 re-encode** — DONE 2026-07-20 (disk cleared, 66 GB free). fmt 299 1080p60
      → `ffmpeg -ss 94 …` (ADR-0004 exact cmd) → routes/st-moritz-tirano/recording.mp4
      (4.7 GB, 420325 frames / 7012.42 s @ 59.94 fps; gitignored). telemetry.js frameCount
      corrected 420720→420325 (the provisional assumed flat 60 fps). First 403'd mid-download —
      fixed with `--concurrent-fragments 5 --retries infinite --continue`.
- [x] **Play page + shell registry** — DONE 2026-07-20. `route-st-moritz-tirano.html` (clone of the
      Alcântara page). Shell is now `LINES`-based (not `ROUTE_IDS`): added a `bernina` line +
      `UNIT_ID["st-moritz-tirano"]="rhb-abe812"` + 10 Bernina `STATION_GEO` coords (Wikipedia).
      telemetry.js gained `unit`/`fps:59.94`/Bernina `environment` (config.js default fps=30 would
      have broken the frame↔time map). Headless-validated (sim.js replay → 61.7 km, frame↔time
      aligned; all 10 stations resolve on the globe). ⚠ LIVE WebCodecs drive NOT yet verified in a
      browser (Chrome extension wasn't connected) — drive http://localhost:8137/route-st-moritz-tirano.html
      (`python3 tools/serve.py 8137`) to confirm it renders + drives before calling it shippable.
- [x] **Stop table refinement** — DONE 2026-07-20. Rebuilt `stations` (14 stops) from ALL v<2 km/h
      dwells (≥3 s) in the OCR trace, mapped to RhB official km (Wikipedia route table; measured
      ×0.9741 → official). Findings that corrected the old guesses: the km-5.8 "Pontresina" stop
      doesn't exist (train only slowed to ~15 km/h there); the real missed stops are Surovas (7.4,
      exact km match), Morteratsch (12.2), Miralago, Brusio, Campocologno. Poschiavo/Li Curt (km 45.3)
      and Brusio/Campascio (56.4) flagged km-ambiguous. Remaining nicety: STATION_GEO coords for the
      5 new brief halts (timetable-only today; globe corridor still traces 9 points). No RhB
      request-vs-regular stopping-pattern source found (agent looked) — brief halts labelled by km.
- [x] **Train profile** — DONE 2026-07-20. `trains/rhb-abe812/profile.js` (ABe 8/12 Allegra):
      spec SOURCED (Stadler, ABB IGBT, 2400 kW DC, 280 kN, 122 t, Bo'Bo'+2'2'+Bo'Bo', 100 km/h,
      1 kV DC / 1000 mm — Wikipedia EN+DE); physics DERIVED from spec.
  - [x] **Cab HUD skin** — `trains/rhb-abe812/hud-skin.js`: stylized modern-TFT panel (digital
        speed + arc, combined power/brake lever, effort bar from teCurve, status tiles). NOT
        photo-faithful (no CC Allegra cab image exists). Verified by headless render over real
        frames (scratchpad hud_driving/station.png). Loaded in route-st-moritz-tirano.html only.
  - [x] **Audio sample-match** — ATTEMPTED (full per-second spectrum vs speed, tools in scratchpad
        audio_analyze.py). RESULT: source unsuitable — corr(RMS,speed)=0.15, NO speed-locked tonal
        family (R²≈0); it's a music/ambient bed, not clean train audio (unlike the GPS-synced 3500,
        corr 0.78). Kept grounded generic voicing; de-emphasised the synthetic whine (no such tone
        in the recording). A measured voicing needs a clean-audio ABe 8/12 recording.

**Ōito — Minami-Ōtari→Itoigawa (`routes/minami-otari-itoigawa/`)** — INGESTED 2026-07-20 (full pipeline, 4th route):
- [x] Speedometer OCR → telemetry.js (3492 keyframes). Digits were BLACK-on-white (scaffold's
      "dark-red" was wrong → no colour mask; crop 82,44@305,1009). 96.9% coverage. Cleaned
      (median-7 + drop >90 needle-occlusion misreads + physics clamp + smooth) and ANCHORED to
      the verified 35.3 km line length (source speedo self-declares "approximate"), capped 95.
- [x] recording.mp4 re-encoded (fmt 299 → -ss 30 trim of the white-card intro + guidance panel;
      ends t=3491 at the Itoigawa arrival, outro card excluded via frameCount 209460). Gitignored.
- [x] Train profile `trains/jrw-kiha120/` (KiHa 120-300 diesel DMU; spec sourced, physics derived,
      generic diesel voicing — whine suppressed, hud:null). Shell: japan-oito converted soon→real
      (9 STATION_GEO coords, UNIT_ID, mapFrom). Headless-validated (35.30 km, frame↔time aligned).
- ⚠ **LOCAL RESEARCH ONLY** — the source video shows an explicit "reproduction and secondary use
      prohibited" notice; recording.mp4 is gitignored / never redistributed. Live in-browser drive
      still unverified (Chrome extension not connected), same as the other routes.
- [ ] Refinements: ear-tune the diesel audio; optional gauge/far-field cross-check of the fast stretch.

**Reusable disk-light ingest recipe (proven on Bernina):**
`URL=$(yt-dlp -f 299 -g <id>)` → `ffmpeg -i "$URL" -vf crop=W:H:X:Y,fps=2 crops/%07d.png`
(streams — stores only crops, not the multi-GB video) → `tools/ocr_overlay.py … --emit routes/<id>/telemetry.js`.
Env: `uv venv v && uv pip install opencv-python-headless numpy` + `tesseract` (brew).

---

Context: see `DESIGN.md` (decisions D1–D9 + roadmap + the long "Telemetry accuracy at
speed" backlog entry). Short version: optical flow / RAFT / audio all FAILED to read
the fast (motion-blurred) express stretches; **monocular metric-depth differencing
(Depth Anything V2) is the breakthrough** — it reads scene *structure* not blurred
*texture*, recovering the speed SHAPE (fast/slow ratio 2.6 vs flow's 1.5, true ~3.0).
Absolute scale anchored to the **verified 26 km** route distance.

## ✅ TELEMETRY SOLVED — gauge-anchored far-field tracking (ADR-0006)
Rails (1.668 m gauge) → metric row→Z map; track features in the SHARP far field (near
vanishing point) → metric speed; anchor total to 26 km. Validated: departure ~23–30,
express ~73–86, ratio 3.2 (truth ~3.0). Fixes the distribution bug (slow start no longer
reads 100). Tooling: `tools/gauge_calib.py` (calibration+overlay), `tools/route_gauge.py`
(full route). Calibration constants for THIS recording: vh=246.7, K=8299 (from cal_1050.jpg
rails + cal_slow.jpg sleeper period 33px). Full-route build = task `bswk7kt9v` → writes
`telemetry-route.js`.
CURRENT BEST telemetry = far-field + physics filter (4s median + 1.3 m/s² accel limit +
26 km anchor). dep t12-18 = [9,13,18,19] (slow ramp ✓), express ~90. Backup:
`telemetry-route-farfield.bak`. Regenerate from scratchpad `speed_gauge.npy` if lost.

RESIDUAL (known, unsolved): over-reads at non-stop PLATFORMS and on CURVES. The physics
filter kills transient spikes but a sustained curve over-read survives. Root cause: the
fixed straight-track far-field band/warp picks up off-track features when the track curves
or a platform intrudes.

TRIED & REJECTED for the residual:
- Physics post-filter (4s median + accel limit): helps transient spikes only — KEPT, but
  not a full fix.
- Gauge-scaled ground-plane VO (bird's-eye homography + phase correlation, `tools/route_vo.py`,
  `tools/vo_build.py`): comparable elsewhere but WORSE at the Campolide departure turnout
  (read 54-106 where truth ~30) — the fixed straight-track warp breaks at turnouts/platforms.
  Reverted. Not the answer with a fixed homography.

PER-FRAME RAIL-FOLLOWING — ATTEMPTED, detection FAILED verification (`tools/railfollow.py`).
Approach: walk up from a bottom seed, per-row brightness-argmax in a local window to find
each rail, build a track-corridor mask. Overlay test (railfollow_overlay_*.jpg) showed it
grabs sunlit BALLAST, not the rails; track-point count swung 1→197 across frames. Root
issue: rail/ballast contrast is low in this golden-hour footage, so brightness-argmax is
inadequate. Did NOT proceed to speed (broken detection → meaningless speed).
  Robust rail detection needs one of:
  - matched-filter RIDGE detection (thin-bright-line kernel per row) + polynomial/curve fit
    of the centerline — cheap next attempt, may work, but must be validated across tunnels,
    sun glare, stations, turnouts (the hard frames), not one clean frame;
  - a LEARNED rail-segmentation model (e.g. trained on RailSem19 / a RailNet-style net) —
    robust but a real dependency + GPU.
  This is a genuine CV sub-project, not a quick patch. The rail-following CONCEPT is still
  the right curve fix (rails are sharp under blur); only the detector needs to be real.

CURRENT SHIPPING TELEMETRY remains far-field + physics filter (best validated). For an
EXPERIENCE POC, recommend driving it and deciding whether curve/platform over-reads actually
break immersion before investing in robust rail detection.

## (superseded) depth telemetry FAILED — kept for history
Built fast (0.18 s/frame, streaming) and the AVERAGE is right (62 vs real 62), but the
DISTRIBUTION is wrong: it reads **~100 km/h over the Campolide departure turnouts where
the validated truth is ~30**. The uniform 26 km anchor fixes the average, not the shape;
depth-differencing's shape is unreliable on the full route (small model + 3 fps + complex
turnout/bridge/platform geometry → spurious large Δdepth). The earlier 2-stretch test
(ratio 2.6) was misleadingly clean. So depth-differencing as built is NOT a solution.
Tally: optical flow, RAFT, audio, depth-differencing all fail to give reliable PER-STRETCH
absolute speed on this 30 fps blurred clip.

WHAT MIGHT ACTUALLY WORK (real R&D, unvalidated — try before claiming):
- **Gauge-anchored per-frame scale** (research open-Q): detect the two rails, fit the known
  1.668 m gauge → recover true metric depth scale *locally*, fixing the distribution (not
  just the average). The one principled lever untried.
- **Proper metric VO/SLAM** (DROID-SLAM/DPVO + gauge scale) instead of naive per-frame
  depth-differencing — bundle adjustment is far more robust than median-Δdepth.
- **60 fps source** — sidesteps the blur that started all this.
- Larger depth model + higher fps + robust outlier rejection might help, but is uncertain.

PRAGMATIC FALLBACK (recommended unless telemetry is a hard requirement): the SEGMENT
(`index.html`, validated ~30 km/h, accurate) is the real deliverable; treat the full route
as a rough demo; get 60 fps footage for future routes. Don't ship the current full-route
telemetry — it's wrong on the slow stretches.

## (history) IN FLIGHT — now complete
- Background job **`buh5w09zx`** = full-route depth telemetry build
  (`tools/route_depth_telemetry.py` / scratchpad `route_depth2.py`): streams
  `route_trim.mp4` at 3 fps, runs Depth-Anything-V2-Metric-Outdoor (small→base→large
  fallback) on MPS, depth-differences tracked features → speed, anchors total to 26 km,
  writes **`telemetry-route.js`** (in the repo — persists) + `speed_depth.npy` (scratchpad).
  - Check: `tail` the task output; look for `DONE-ROUTE-DEPTH2` and the final
    `median-moving / max km/h` line, and the `… N (X s/frame)` rate.
  - Earlier full-Large run was killed: it slurped ~9 GB of frames into RAM → swap thrash.
    The new one streams (bounded RAM). If still slow, drop to 2 fps or the small model.

## TEST 1 — validate the depth telemetry (the decisive one)
When the build finishes:
1. Restart the LAN server if dead: `python3 tools/serve.py 8137` (Range-capable —
   the streaming VideoSource needs it for instant seeks; plain `http.server` works
   but seeks re-read from byte 0)
2. Open **http://localhost:8137/route.html** (NOT file:// — WebCodecs needs fetch).
3. Drive the full route and check:
   - Express stretches (esp. ~route-time 1400 s, the fastest) now feel **fast** (~80–90),
     NOT fast-forward-wrapping.
   - Urban/Cintura parts ~30; station-ish slowdowns preserved.
   - Profile is **smooth** (no per-keyframe jitter) — if jittery, increase smoothing
     in the script (currently ~3 s window) or the keyframe interval.
   - SUCCESS = drives at believable speeds throughout, matching the footage. If so →
     write **ADR-0006 "Telemetry via monocular metric-depth differencing"** and close
     the telemetry problem (it's currently flagged "deserves its own ADR" in DESIGN).

## TEST 2 — tighten the absolute scale (if Test 1 is close but off)
- The 26 km total-distance anchor is uniform. Cross-check per-stretch: the validated
  departure should read ~30 km/h; the express ~80–90. If a stretch is systematically
  off, the depth *shape* may still slightly compress at the extreme → consider a mild
  non-uniform correction, OR the gauge anchor (Test 3).
- ✅ ANSWERED (2026-07-19): real Campolide→Alverca = **24 372 m** from the GPS-overlay
  cab video (docs/adr-0006-scorecard.md); telemetry-route.js re-anchored ×0.93872.
  (rome2rio's 26 km was 6.5% high.)

## TEST 3 — gauge-based scale anchor (deeper; research open-Q #2)
- Instead of (or alongside) the 26 km anchor: detect the two running rails near the
  vanishing point, fit the known **1.668 m Iberian gauge** → recover the true per-frame
  metric depth scale, re-anchoring the depth model's (wrong, car-trained) absolute scale.
  Test whether this beats the total-distance anchor for per-stretch accuracy.

## TEST 4 — cross-check / alternatives (optional, only if Test 1 fails)
- "Image as an IMU" (arXiv:2503.17358, code at jerredchen.github.io/image-as-imu):
  single-blurred-image flow+depth → velocity. Run on the fast stretch; does it agree
  with depth-differencing (~80–90)? Independent confirmation that blur→speed is real.
- Depth model size sweep: small vs base vs large — accuracy/speed tradeoff for the full
  route (large is ~5× slower; small may suffice for the shape).

## ⚠ EPHEMERAL STATE (scratchpad may be wiped on a new session)
Path: `/private/tmp/claude-501/-Users-rafaelcortes-code-sim/b3f2382f-6eef-40e9-8a67-ef5b6aebf590/scratchpad`
Holds (NOT in the repo): the **venv** (torch+torchvision+transformers+opencv+numpy),
`route_trim.mp4` (trimmed journey), `cabview1080.mp4` (full 1080p source), `route.mp4`,
`speed_route.npy` (flow), `speed_depth.npy` (depth, when done).
To reconstitute in a fresh session:
- venv: `python3 -m venv venv && venv/bin/pip install numpy opencv-python-headless torch torchvision transformers`
- source video: re-`yt-dlp -f 137 youtube.com/watch?v=0Xwnh6quADk`
- `route_trim.mp4`: `ffmpeg -i cabview1080.mp4 -ss 68 -t 1450 -c:v libx264 -preset veryfast -g 30 -keyint_min 30 -sc_threshold 0 -bf 0 -crf 23 -an -movflags +faststart route_trim.mp4` (then copy to repo as `route.mp4` for playback)
- R&D scripts are preserved in the repo at `tools/` (route_depth_telemetry.py, route_telemetry.py, absflow.py, calib.py, mkkeys.py, depth_test.py, raft_test2.py).
- Full cited research report: was task `wabthteo0` (deep-research); key leads = Metric3D v2,
  UniDepth V2, Image-as-IMU (ICCV'25). RAFT/audio/flow ruled out (see DESIGN).

## After telemetry is closed — resume the roadmap (DESIGN.md)
Audio (synth, speed-linked) → realistic synth HUD → menu + route/train selection →
ingestion productization → gameplay. Plus tech backlog: streaming demux (large routes),
git init + .gitignore (exclude `frames/`, `*.mp4`), revisit vanilla-JS vs bundler+TS.
