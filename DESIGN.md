# DESIGN — train-sim, product & architecture

Product/architecture decisions and the built state. Decision history with full
rationale lives in `docs/adr/`; **work is tracked on the issue tracker**
(GitHub Issues on `mrfyda/ensen` — see AGENTS.md), not here. The POC-era
roadmap, backlogs, and telemetry R&D journal were retired to the tracker and
git history on 2026-07-23.

Status legend: ✅ decided · 🔜 deferred (revisit) · ❓ open

## Decisions

**D1 — Core mechanic: PASS ✅**
The time-warped real-cab-video "free-driving warp" feels like driving and the
world reads as the HUD speed (the dealbreaker). Verified by the user driving the
build + A/B vs JR East. Everything below is licensed by this being true.

**D2 — Audience: enthusiast-first, UGC-scalable underneath ✅**
Beachhead = train-sim enthusiasts / railfans (proven willingness to pay; crave
real-route authenticity). Architect around the **auto-telemetry pipeline**
(speed extracted from the video itself) as the long-term moat, enabling a
UGC/scalable model later. Casual/relaxation is a maybe-later funnel.

**D3 — Commercialization & content rights: deferred 🔜**
Not published; personal use only, using footage the user has permission for.
The licensing / UGC-moderation / trademark tree is correctly parked until there
is intent to distribute. (Note: the right that matters is *video copyright* from
the filmer, not railway trademark.)

**D4 — Game vs experience: EXPERIENCE first, then the timetable ✅**
Freeform immersive driving had to be solid before objectives/scoring. It is;
the gameplay layer is designed AND built — one always-scored Service mode, the
timetable is the game (ADR-0009; build-facing spec = ensen#1). **G1 + G2 are
built** (2026-07-30); G3 (the confirm ritual and per-Unit safety equipment)
waits on authored confirm-event positions, ensen#8.

**D5 — Route unit: full real routes, JR-East model ✅**
Routes are whole real lines, potentially 1h+ (cf. JR East Train Simulator:
Keihin-Tōhoku ~90min, Tōkaidō 104km, sold per-line). Player can drive the full
recording OR a curated interesting subsection. JR East / Ongakukan is itself a
real-*video* sim → validates the approach; their moat is operator partnerships
for clean recordings. **The binding constraint is acquiring recordings**, not
the playback unit.

**D6 — Playback architecture: WebCodecs `VideoDecoder` ✅**
Frame-accurate decode from the compressed video (NOT `video.currentTime`
seeking — rejected at POC time as imprecise; WebCodecs is exact). A 1h route is
~160k JPEGs (~30GB) as frames vs ~1–2GB as video; WebCodecs streams GOPs around
the cursor with bounded memory. Needs an MP4 demuxer in JS (`mp4box.js`);
Chromium-first is fine for a personal build. (ADR-0003.)

**D7 — Driving is forward-only ✅**
`vel ≥ 0`; the frame index is monotonic. Backward is only ever a *discrete*
seek: `R` reset, and the gameplay overrun recovery (placed AT the stop
position, per JR East's actual behavior — ADR-0009) — re-seek to the nearest
earlier keyframe, resume forward. Never continuous reverse. (Folded into
ADR-0003.)

**D8 — Offline ingestion → self-contained Route package ✅**
Raw Recording → Telemetry → re-encode for WebCodecs → package
`routes/<id>/{recording.mp4, route.yaml, telemetry.json, meta.json}`. Heavy
production offline; light playback in-browser. (ADR-0004; the package's
authored/generated split is ADR-0010 D3.)

**D9 — Audio: synthesized & speed-linked ✅**
Traction hum + rail clatter generated from the Player's speed + notch (Web
Audio), not warped source (pitch-shifts; carries the Driver's speed) and not
silent. Matches the warp by construction. (ADR-0005.)

**D10 — Train is a profile, decoupled from Route ✅**
The unit you drive (physics feel + cab audio voice + HUD skin) is data separate
from the recording, in `trains/<id>/profile.yaml`. Engine stays generic; a new
unit = a new profile, no engine change. The clatter *rate* stays on the Route
(`sleeperSpacingM`) — track rhythm, unit voice. (ADR-0007.) The
authentic-vs-any-unit question is resolved: **authentic only** (ADR-0008).

**D11 — Light bundler + TypeScript, and ALL content as data ✅**
pnpm + Vite + TypeScript at `strict` replace the zero-build import map and the
per-page `<script>` lists; every Route package, Unit profile and the lines
catalogue are YAML/JSON fetched at run time, with JSON Schema as the one
definition of their shape (types generated from it, emitters validating against
it, the engine validating what it loads). No UI framework — Canvas/WebCodecs/Web
Audio are vanilla APIs. Vite is transpile-only, so `pnpm typecheck`
(`tsc --noEmit`) is its own mandatory step. Content never arrives as code: the
only first-party thing content may name is a HUD skin id (238 and 197 lines of
`ctx.*` cab drawing cannot be data). This retires "zero dependencies, no build".
(ADR-0010, spec ensen#9.)

## Built state (architecture)

- **Gameplay** — `service-runner.ts`, the one gameplay seam (ADR-0009): a pure,
  DOM-free state machine that takes `{dt, pos, vel, notch}` plus the Route
  package's stop table / schedule anchor / limits map and returns the task-panel
  objective, scoring events, and a two-word engine command vocabulary (discrete
  seek for placed-at-the-stop recovery, wait-compression clock jump). Presented
  by `service-hud.ts` (task panel, 1:1 wall clock, next-two-events strip,
  distance countdown, fine stop gauge with the cm rings, sourced limit badge,
  score, toasts, EB banner) and `service-results.ts` + `service.css` (the
  Service debrief: per-station table, four axes, penalties, letter grade).
  Two rules settled while building, both recorded in ADR-0009: ride quality is
  scored as a RATE per station approach (absolute totals floored every long
  Route at 0), and a terminus the Recording ends ON goes unscored for accuracy
  (the engine's end-of-line clamp, not the Player, decides where it rests —
  three of the four Routes are like this). **The first tested module in the repo**,
  and still the most heavily driven: 81 trace-driven tests under `tests/`
  (Vitest, `node:assert/strict`), one file driving all four real Route packages
  headless through the engine's own arithmetic.
- **Engine** — `sim.ts` + `webcodec-source.ts` + `engine-coordinate.ts` (the
  Recording's distance axis, shared with the test suite): mp4box streaming demux
  → `VideoDecoder`, decode-ahead + evict-behind (~30 MB steady heap on a 1.1 GB
  route; all seek classes 30–105 ms; zero frame lag at warp). Discrete seeks
  only (D7). Needs a Range-capable server — Vite's dev server is one, probed
  against a 2.3 GB Recording (ADR-0010 D1) — and the ADR-0004 encode invariants
  (`+faststart`, `-bf 0`; violations detected and warned, and `has_b_frames=0`
  measured on all four Recordings). The Notch scale now extends to an EB position below full service
  brake, with a 10 s release lockout and per-Unit `ebBrake` (derived, flagged).
  Position triggers re-arm ABOVE the target on a backward seek
  (`audio.rearmFrom`) — the old R-only re-arm was the engine prerequisite
  ADR-0009 booked against G2, now done.
- **Audio** — synthesized, speed-linked (ADR-0005), split on the Train/Route
  seam (ADR-0007): TRAIN voice (aux idle, rumble, traction whine, clatter,
  brake hiss, horn `H`) + ENVIRONMENT (speed-linked wind, position-morphing
  ambience bed, position-triggered one-shots: departure chime, switch clack —
  retuned to measured real under-cab impacts — crossing bell). The 3500's
  voicing is sample-matched from its GPS-synced recording (corr RMS↔speed
  0.78). Polish → ensen#7 (ear-tune, 2300 GTO match), ensen#8 (footage-
  grounded trigger timestamps).
- **Cab HUDs** — per-Unit skins (`trains/<id>/hud-skin.ts`, named by id from the
  profile — ADR-0010 D4): the 2300's is
  sourced from photos of the real 2311 desk; the ABe 8/12's is a stylized TFT
  (no cab reference exists); engine falls back to a text HUD.
- **Shell** — "沿線 ENSEN": splash → menu → line selection → service selection
  → route pages; keyboard-first, WCAG AA; brand strategy in PRODUCT.md. Line
  selection is a 3D globe (`globe.ts`): three.js as a pnpm dependency, loaded by
  a dynamic import so it stays out of the initial load, stylized charcoal globe
  palette-matched to the shell tokens, line corridors upscaled about their
  centroid to a ~3.2° minimum span (shape preserved, position true), selected
  country highlighted from a compact polygon subset
  (`assets/geo/highlight-countries.geojson` — regenerate from NE 110m when a
  new country lands), whole-globe framing (fly-between-pins; descend-on-select
  rejected — read as a flat map), render loop pauses when hidden; no-WebGL
  fallback = the 2D SVG geo-map in `shell.ts`. The shell's IA is data: `lines.yaml`
  authors four fields per line and derives the rest from the corridor's own Route
  (ADR-0010 D8).
- **Telemetry** — CONCLUDED for the POC: gauge-anchored far-field tracking
  (ADR-0006), scored against GPS ground truth at +6.5% global with +8…26%
  curve/platform over-read (docs/adr-0006-scorecard.md); the residual and the
  rail-following fix are tracked as ensen#5. MOAT NOTE: auto-telemetry quality
  is gated by SOURCE FOOTAGE (60 fps, clean audio, known length), not by the
  CV algorithm — baked into docs/sourcing-criteria.md.
- **Train profiles — sourced, not invented**: spec-sheet data + propulsion
  type + a reference recording; accel/decel derived from TE ÷ mass and flagged
  where unpublished; no ready-made sim profiles exist for these units. MOAT
  IMPLICATION: per-Unit research is an Ingestion step, not a download.
- **Routes** — four ingested (Campolide→Alverca, Alcântara→Castanheira,
  St. Moritz→Tirano, Minami-Ōtari→Itoigawa), packaged per ADR-0004. Media is
  gitignored; reconstitution + ingest recipes in docs/media-reconstitution.md.
  Line-speed + departure-time sourcing: docs/line-speed-sourcing.md.
  Productizing the ingest into one command → ensen#6.
- **Schedules & limits** — every Route package's `meta.json` now carries its
  wall-clock `anchor` (Alcântara 19:26 · Bernina 08:48 · Ōito 12:07, each
  citing its in-frame + official evidence; Campolide 05:35 flagged
  `synthetic: true`) and its sourced `limits` map with a `limitsCoverage` note
  naming the stretches deliberately left unscored. Sourcing:
  docs/line-speed-sourcing.md. Both PT routes were re-sourced in pass 2 off
  IP's TVM (reached via OSM's `source:maxspeed=TVM` tagging and validated
  against DR 2026 Anexo 2.1), which put the vias lentas at 160 and retired the
  largest unscored gap. The Bernina stays on its single 65 ceiling: a 69-run
  OSM profile is ready but its position channel is not — that Route's distance
  overlay loses GPS in the galleries, which is now the top sourcing action.

## Open questions ❓

- Stack: zero-build vanilla JS vs light bundler + TS for the UI-heavy layers —
  ensen#9 (decision, human).
