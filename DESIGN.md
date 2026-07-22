# DESIGN — train-sim, POC → product modeling

Decision log from the design grilling. The POC spec is in `HANDOFF.md`; the
working prototype is `index.html` / `sim.js` / `config.js`. This file records
*product/architecture* decisions, not the POC mechanics.

Status legend: ✅ decided · 🔜 deferred (revisit) · ❓ open

## Decisions

**D1 — Core mechanic: PASS ✅**
The time-warped real-cab-video "free-driving warp" feels like driving and the
world reads as the HUD speed (the dealbreaker). Verified by the user driving the
build + A/B vs JR East. Everything below is licensed by this being true.

**D2 — Audience: enthusiast-first, UGC-scalable underneath ✅**
Beachhead = train-sim enthusiasts / railfans (proven willingness to pay; crave
real-route authenticity). Architect around the **auto-telemetry pipeline**
(speed extracted from the video itself via optical flow) as the long-term moat,
enabling a UGC/scalable model later. Casual/relaxation is a maybe-later funnel.

**D3 — Commercialization & content rights: deferred 🔜**
Not published; personal use only, using footage the user has permission for.
The licensing / UGC-moderation / trademark tree is correctly parked until there
is intent to distribute. (Note: the right that matters is *video copyright* from
the filmer, not railway trademark.)

**D4 — Game vs experience: EXPERIENCE first ✅**
Freeform immersive driving of a real route, no objectives/scoring yet. Gameplay
(the JR-East precision-stop + speed-adherence loop, which best exploits the
validated speed-control precision) is deferred until the experience is solid.

**D5 — Route unit: full real routes, JR-East model ✅**
Routes are whole real lines, potentially 1h+ (cf. JR East Train Simulator:
Keihin-Tōhoku ~90min, Tōkaidō 104km, sold per-line). Player can drive the full
recording OR a curated interesting subsection. JR East / Ongakukan is itself a
real-*video* sim → validates the approach; their moat is operator partnerships
for clean recordings. **The binding constraint is acquiring recordings**, not
the playback unit.

**D6 — Playback architecture: WebCodecs `VideoDecoder` ✅**
Commit to frame-accurate decode from the compressed video (NOT `video.currentTime`
seeking, which the handoff rightly rejected as imprecise; WebCodecs is exact).
Rationale: a 1h route is ~160k JPEGs (~30GB) as a frame folder vs ~1–2GB as
compressed video; WebCodecs streams GOPs around the cursor with bounded memory.
Implications to design through:
- Needs an MP4 **demuxer** in JS (likely `mp4box.js`) to produce
  `EncodedVideoChunk`s + codec config; WebCodecs decodes but does not demux.
- Browser support: Chromium full; Safari 16.4+; Firefox recent. Fine for a
  personal build on Chrome.
- Seeking = decode forward from nearest keyframe → manage GOP/keyframe interval
  at encode time (shorter GOP = faster seeks, bigger file).

**D7 — Driving is forward-only ✅**
`vel ≥ 0`; the frame index is monotonic. The WebCodecs decoder is a forward
streamer. Backward is only ever a *discrete* seek: `R` reset, and the future
"teleport-back" overrun-recovery (JR East, corrected 2026-07-22: overrun a
stop → message → the train is placed AT the stop position, boarding runs,
continue on the conductor's signal) — re-seek to the nearest earlier keyframe,
resume forward. Never continuous reverse. (Folded into ADR-0003.)

**D8 — Offline ingestion → self-contained Route package ✅**
Raw Recording → (mark Segments) → optical-flow Telemetry → re-encode for WebCodecs
→ package `routes/<id>/{recording.mp4, telemetry.json, meta.json}`. Heavy production
offline; light playback in-browser. `meta.json` carries railway data lifted from the
Recording's own description. (ADR-0004; see `routes/campolide-alverca/meta.json`.)

**D9 — Audio: synthesized & speed-linked ✅**
Traction hum + rail clatter generated from the Player's speed + notch (Web Audio),
not warped source (pitch-shifts; carries the Driver's speed) and not silent. Matches
the warp by construction. Build = later polish pass. (ADR-0005.)

**D10 — Train is a profile, decoupled from Route ✅**
The unit you drive (physics feel + cab audio voice + HUD skin) is data separate
from the recording, in `trains/<id>/profile.js`; the engine loads it by id
(`?train=`, default `cp-uqe-2300`). Audio forced the seam (motor/brake character
is per-unit), and physics + HUD are per-unit too. Engine stays generic; a new
unit = a new profile, no engine change. The clatter *rate* stays on the Route
(`sleeperSpacingM`) — track rhythm, unit voice. (ADR-0007.) Open product call
(authentic vs any-unit-any-route) deferred to roadmap item 4 — the seam supports
both.

## Roadmap (committed order)
1. **WebCodecs rebuild** — drive the full Campolide→Alverca end-to-end (ADR-0003).
   Forward streamer + discrete seeks; the critical path from vignette → real
   experience. Recording already in hand, so the gate is satisfied.
   STATUS: engine built — `webcodec-source.js` (mp4box demux → VideoDecoder,
   decode-ahead + evict-behind, `R` = discrete seek), pluggable via `CONFIG.source`.
   ✅ validated on the 80 s `segment.mp4`. Phase 2: full route built — `route.mp4`
   (1.1 GB, 45.6k frames) + `telemetry-route.js`, on a separate `route.html`.
   Plays, but ROUGH on two fronts: (a) full-buffer load of 1.1 GB is heavy
   (→ streaming demux, backlog); (b) telemetry under-reads at speed (8 km measured
   vs ~25 km real, backlog). The engine scales fine; the open work is memory +
   telemetry accuracy.
2. **Audio** — synthesized (ADR-0005). STATUS: 🚧 built. Two families split on
   the Train/Route seam (ADR-0007):
   - TRAIN (speed+notch-linked, `TRAIN.audio`): aux idle / rumble / GTO traction
     whine (regen down-sweep) / clatter (rate from `ROUTE.sleeperSpacingM`) / brake
     hiss / horn (`H`).
   - ENVIRONMENT (`ROUTE.environment`): wind (speed-linked); ambience bed that
     morphs by POSITION (station→open); position-TRIGGERED one-shots — `departure_chime`,
     `switch` (turnout clunk; cadence scales with player speed + `TRAIN.bogie`
     layout), `crossing_bell` (type ready). Position-linked so events fire where
     they are regardless of the warp. Switches placed in the Campolide departure
     throat (grounded by the documented telemetry-over-read turnouts), positions
     approximate pending footage authoring.
   Unlocks on first keypress; `M` mutes. Open: tune by ear; author real
   crossing/announcement trigger timestamps from the footage (ingestion); GTO
   timbre not yet sample-matched to the reference clip.
   UPDATE 2026-07-19 — first SAMPLE-MATCHED voicing: the GPS-synced 3500
   recording enabled spectral analysis vs ground-truth speed (corr RMS↔speed
   0.78). New `trains/cp-uqe-3500/profile.js` voiced from measurement (whine
   4.6 Hz/km/h dominant family; rumble 94→129 Hz; aux 340–580 Hz cluster), and
   the engine's switch CLACK retuned to real under-cab impacts (66–87% of
   energy in 100–400 Hz, τ 20–60 ms → thump-dominant, not steel clang) —
   benefits the 2300 too. Ear-tune pass still pending (analysis ≠ listening);
   the 2300's GTO timbre still needs a 2300 recording with clean audio.
3. **Realistic synthesized cab HUD** — replace the minimal speed/notch text with a
   rendered cab dashboard (speedometer, notch/handle). The footage has no cab
   interior, so the cab is synthesized. Per-Unit styling arrives with train select.
   STATUS: ✅ built (2026-07-19) — `trains/cp-uqe-2300/hud-skin.js` implements
   `draw(ctx, {kmh, notch, atEnd})`, SOURCED from photos of the real 2311 desk
   (pt.wikipedia "Cabine da CP 2311" + trainlogistic CP2300Cab): ABB 0–140
   white-needle speedo with red LED speed window, centre-zero ±150 kN
   dinamómetro (driven by the profile's own teCurve), CF/CG air gauges,
   indicator tile matrix, master-controller gate on an anthracite fascia.
   Needles smoothed (instrument inertia). Engine falls back to the text HUD
   for units without a skin. Verified in-browser: standstill / P4 / B3 states.
4. **Game wrapper + Route & Train selection** — app shell: pick a Route; the
   Unit comes with it. DECIDED (2026-07-19): **AUTHENTIC ONLY** (ADR-0008) — the Route
   declares its real unit (`ROUTE.unit`, engine reads it as the default);
   `?train=` stays as a dev/debug override only. Menu = Route picker.
   STATUS: ✅ v2 game shell "沿線 ENSEN" (2026-07-19, impeccable craft flow) —
   splash (kanji wordmark + E5/UQE 2300/ICE 3 silhouettes) → main menu →
   route selection (schematic line map from the GPS station tables) →
   service selection (measured timetable + sourced unit datasheet + drive
   modes incl. the Campolide Segment) → hands off to the route pages; Esc
   backs out level by level, keyboard-first throughout, WCAG AA styling.
   Strategy in PRODUCT.md (documentary-atmospheric, nationality-neutral,
   signal-green accent). Route registry = ROUTE_IDS in shell.js; station
   tables live in each route's meta.json. (The 80 s Campolide "Segment" drive
   mode and the standalone dev pages — segment.html, speed-profile.html,
   audio-test.html — were removed 2026-07-19 as non-product dev tools.)
5. **Ingestion productization** — one-command `ingest <recording>` → Route package
   (ADR-0004); feeds the selection menu with content.
   PROGRESS (2026-07-19): second route ingested BY HAND end-to-end
   (alcantara-castanheira: OCR telemetry → keyframes, stop-table-authored
   ambience/chimes, ADR-0004 re-encode, unit profile researched + voiced).
   The manual steps are now a proven checklist to script.
   UPDATE (2026-07-19 pm): sourcing gate codified in `docs/sourcing-criteria.md`
   (global YouTube shortlist + channel intel). Third route telemetry ingested
   (st-moritz-tirano / RhB Bernina) via a new `tools/ocr_overlay.py` — Tesseract
   OCR of the on-screen cumulative-distance overlay (robust to white-on-variable-
   background, where ocr_speed.py's green-mask clustering exploded). Distance
   overlay → exact scale, no CV. recording.mp4 re-encode + play-page wiring are
   BLOCKED on disk (host 99% full) — since UNBLOCKED and completed 2026-07-20
   (re-encode + play page + refined 14-stop table; live in-browser drive still
   unverified → ensen#2).
6. **Explore gameplay elements** — precision-stop, speed adherence, overrun →
   teleport-back (D4).
   STATUS: ✅ SPEC'd & tracked (2026-07-22). Decisions + rejected
   alternatives: ADR-0009 (the timetable is the game; one always-scored mode;
   sourced limits; placed-at-the-stop overrun; no progression). Build-facing
   spec with all v1 numbers: **ensen#1** (ready-for-agent), phases G1–G3,
   G1 = scored run on alcantara-castanheira. Line-speed + departure-time
   sourcing landed (docs/line-speed-sourcing.md): Ōito full primary limits
   map; PT + Bernina partial; departure anchors 3/4 (Campolide synthetic).

## Shell / UI backlog
- ✅ **Line selection: 3D globe** (built 2026-07-19) — the line-selection screen is now
  an interactive 3D globe (`globe.js`). Scrolling the line list *slowly flies* the camera
  from one highlighted line to the next and traces the corridor on the surface — cinematic
  wayfinding that scales to a global catalogue. DECISIONS: **vendored three.js** (r185,
  ESM-only → `vendor/three/three.module.min.js` + `three.core.min.js`, resolved by an
  import map in `index.html`; zero build, joins `mp4box` as the only vendored deps);
  **stylized DARK globe, not photoreal earth** — PALETTE-MATCHED to the shell tokens:
  neutral **charcoal** sphere + gray coastlines/graticule + a soft **neutral** haze rim
  (the shell surfaces are near-zero-chroma, NOT blue), with the muted Tokiwa **--accent**
  green reserved for selection only (rail + selected country) per the design system.
  Transparent canvas floats over the shared darkened hero. Base land geometry = Natural
  Earth 110m coastlines (`assets/geo/ne_110m_land.geojson`, line loops).
  Each configured LINE traces its corridor (coords from `STATION_GEO`, or inline `geo`
  for not-yet-ingested lines); a ~38 km corridor is sub-pixel at globe scale, so the thin
  trace is **upscaled about its own centroid to a ~3.2° minimum span (shape preserved,
  position true)** plus a soft glow marker — a logged wayfinding stylization
  (`MIN_SPAN_DEG`). The SELECTED line's **country is highlighted** (subtle accent fill +
  crisp accent outline) from a compact per-country polygon subset
  (`assets/geo/highlight-countries.geojson` — Portugal + Japan today; regenerate from
  NE 110m `admin_0_countries` when a line adds a new country). FRAMING: the camera **fits the whole globe** with margin
  (`fitDistance()`, adapts to the pane) so it reads clearly as a sphere (option A —
  whole-globe catalogue that flies between pins; chosen over descend-on-select after the
  first zoomed-in cut read as a flat map). `window.EnsenGlobe` API
  (`mount`/`flyTo`/`setActive`); render loop pauses when the view is hidden. SCOPE: the
  drivable Portugal / Lisboa–Norte line plus a **coming-soon** Ōito Line (大糸線, inline
  `geo`; muted card + badge, non-navigable) so the fly-between is demonstrable in-app —
  verified PT↔JP. More lines light it up further as routes land. GRACEFUL FALLBACK: no
  WebGL (or module not yet loaded) → the interim 2D SVG geo-map below.
  **Interim / fallback (built 2026-07-19):** a 2D SVG geo-map in `shell.js` `geoMapSVG()`
  — real station coordinates (`STATION_GEO`, aspect-corrected projection), stylized Tagus +
  Portugal locator inset, with left/right label anti-collision. Line & service screens sit
  over the darkened hero for continuity with splash/menu.

- **Service screen: choose a starting station** (idea, 2026-07-19) — for services with
  identified stops, let the player pick which station to depart from (JR East's "starting
  station selection"); the sim seeks to that station's position and begins there rather
  than always from the origin. Depends on the streaming-demux discrete seek.

## Technical backlog (capabilities, not user features)
- ✅ **Streaming demux for `VideoSource`** (done 2026-07-19) — mp4box fed
  progressively from a `fetch` stream; compressed chunks kept only in a ~30 s
  window around the cursor (byte-based backpressure from the sample table);
  discrete seek = byte-range re-fetch from the RAP before the target
  (`trak.nextSample` after `file.seek`). Verified in-browser on the 1.1 GB
  route: ~30 MB steady heap (was ≥1.1 GB), all seek classes 30–105 ms, zero
  frame lag at warp. Requires a Range-capable server → `tools/serve.py`
  (plain `http.server` falls back to read-and-discard, correct but slow).
  Invariants: Recording must be `+faststart` and `-bf 0` (ADR-0004; violations
  detected + warned). Note for the teleport-back feature: `seek(idx)` must be
  called with the frame the sim cursor will actually play from, and position
  audio triggers currently re-fire when jumping over them (re-arm is R-only).
  (Relates to ADR-0003.)
- **Telemetry accuracy at speed** — the near-band optical flow under-reads above
  ~40 km/h: the close track bed motion-blurs to mush, so measured flow saturates and
  the speed *shape* compresses. Full route read **8 km vs ~25 km real**.
  Tried: a farther/less-blurred band — REJECTED (experiment: near band has the best
  fast/slow ratio 2.6; far band 0.59, reads fast as slower than slow). So a band move
  doesn't fix it. Current stopgap: **rescale the whole profile so total distance =
  real route length (~24 km)** — fixes the average and the worst fast-forward wraps,
  but leaves residual shape-compression. **Key finding:** flow post-processing
  *cannot* fix this — a genuinely-slow stretch and a blurred-fast stretch read the
  *same* flow value, so they're inseparable from flow alone (any rescale that fixes
  one breaks the other). **Audio was tried and failed** on this clip: spectral
  centroid/RMS/low-band correlate ~0 with speed (constant music/ambient bed — no clean
  speed signal). **RAFT was tested and RULED OUT**: on the genuine fastest stretch
  (route t≈1401 s), RAFT and Farneback agree (median 44 vs 40, max 83 vs 84 km/h)
  when compared fairly at 30 fps — a better *algorithm* doesn't recover blur-destroyed
  motion. Verified the route is **~26 km / 25 min ⇒ ~62 km/h avg**, so flow's 8 km is a
  genuine ~3× under-read on the late express — **no fix within the optical-flow family**
  (flow reads blurred *texture*). A 60 fps source would help (shorter exposure), but is
  not required — see the solution below.
  ⚠️ Monocular metric-depth differencing (Depth Anything V2) — got the average right but
  the DISTRIBUTION wrong (read ~100 km/h over the slow departure turnouts; spurious Δdepth
  at turnouts/bridges). REJECTED as built. Kept as a lead, not the answer.
  ✅ **SOLVED — gauge-anchored far-field tracking (ADR-0006).** Rails (1.668 m gauge) fix the
  metric scale via a row→metres map `Z(y)=K/(y−v_h)`; features tracked in the SHARP far field
  (near the vanishing point, where pixel motion is small so blur barely bites even at speed)
  give metric speed. Validated on BOTH ends: departure ~23–30, express ~73–86, fast/slow
  ratio **3.2** (truth ~3.0; flow gave 1.5, depth-differencing got the average but wrong
  shape). Distribution is finally correct. Cheap (LK, no NN → minutes). Tooling
  `tools/gauge_calib.py` + `tools/route_gauge.py`. (See ADR-0006; relates to ADR-0002.)
- ✅ **Version control** (done 2026-07-19) — git repo initialized; `.gitignore`
  excludes the heavy media (`frames/`, `*.mp4`, ~1.7 GB) and scratch artifacts.
  Code + docs + `tools/` committed (45 files, 432 KB). Media reconstitution steps
  live in docs/media-reconstitution.md.
- **Revisit the stack: is standalone HTML + vanilla JS the right base?** — zero-build
  vanilla is ideal for the *engine* (Canvas + WebCodecs are vanilla APIs; a framework
  adds nothing to the render loop). The real decision point is the UI-heavy milestones
  — game wrapper, Route/Train selection, realistic HUD (roadmap 3–4): that's where a
  light bundler + TypeScript (e.g. Vite + TS, no heavy framework) would buy module
  structure and type safety for the decoder/telemetry. Decide then; keep vanilla until
  the UI layer actually demands it.

## Telemetry — CONCLUDED (good enough for the POC; 2026-06-23)
**SCORED against GPS ground truth 2026-07-19** (docs/adr-0006-scorecard.md): the new
Rail World PT Alcântara→Castanheira video has an on-screen GPS speedo; its OCR'd
profile grades ADR-0006 at **+6.5% global** (the ~26 km anchor is wrong — truth is
24 372 m; one-constant fix ×0.9387) with **per-leg scale 1.00 on departure and
express, +8…+26% over-read on the curvy Cintura legs** — the logged
curve/platform over-read, now quantified.
Stopped here deliberately. Best result = gauge-anchored far-field tracking + 5s Gaussian
smoothing + 1.0 m/s² clamp + GPS-verified 24 372 m anchor (ADR-0006; re-anchored ×0.93872
on 2026-07-19, was 26 km): smooth, blur-beating, correct average (~58 km/h) and correct
distribution (departure ~28, express ~85–102). Loaded in `route.html`.
FUNDAMENTAL LIMITER (why we stopped): a SINGLE 30fps golden-hour video under-determines
absolute per-stretch calibration. Beating blur gives the *shape*; pinning absolute speed and
fixing curves/platforms wants known ground truth (published line speeds / GPS / 60fps source)
or multiple videos to cross-check. Not worth more effort for a de-risk POC — the dealbreaker
(speed legibility) already PASSED. Residual curve/platform over-reads + the rail-following fix
are tracked as ensen#5 for if/when a real route is built with better source footage.
MOAT NOTE: auto-telemetry quality is gated by SOURCE FOOTAGE (60fps, clean audio, known
length), not by the CV algorithm — bake this into how routes are sourced.

## Train profiles — sourced, not invented (2026-06-23)
A Train profile (ADR-0007) must be GROUNDED in real unit data, not plausible-sounding
guesses. Findings for the first unit, CP Série 2300 / UQE 2300 (now in
`trains/cp-uqe-2300/profile.js` with cited sources):
- **Spec data exists** and is multi-source (trainlogistic.eu datasheet + PT Wikipedia):
  120 km/h, 3100 kW, 277 kN starting TE (tapers to 92.5 kN @ line speed), 180.4 t,
  4-car M-T-T-M, 1668 mm Iberian gauge (independently corroborates ADR-0006's gauge anchor).
- **Propulsion drives the audio model**: 1992 Siemens GTO VVVF (3-phase async) → rising
  inverter whine + regen down-sweep, NOT a DC motor-roar/contactor unit. The audio synth
  is voiced to this type (timbre not yet sample-matched to the reference clip).
- **Accel/decel are NOT published** for this unit anywhere — derived from TE ÷ mass and
  service-derated (≈0.9 / 1.0 m/s²; cf. comparable RENFE 447). Flagged as estimates.
- **No ready-made sim profile** (OpenRails/MSTS, BVE/OpenBVE, Zusi, TSW) exists for the
  2300 — the "profile database" hope doesn't pan out for this unit. The CPV OpenRails repo
  (github.com/cpvirtual/OR_CPV) has sibling CP EMUs (2240/2500/…) whose plain-text `.eng`
  physics blocks are usable as a STRUCTURAL TEMPLATE only.
MOAT IMPLICATION: train profiles are AUTHORED from spec sheets + propulsion type + a
reference recording — a per-unit research step in ingestion, not a download. Parallels the
route-footage sourcing constraint above.

## Done
- ✅ 1080p playback upgrade (frames + canvas 1920×1080 + aligned telemetry).
- ✅ Telemetry R&D (flow→RAFT→audio→depth→gauge far-field→VO); concluded as above.
- ✅ Strava-style speed-profile artifact (dev tool; removed 2026-07-19).
