# Route acceptance criteria — the post-ingest gate

What makes an ingested Route package shippable. This is the back gate of the
Ingestion pipeline (ADR-0004), the companion to `docs/sourcing-criteria.md`
(the front gate): sourcing decides whether a Recording *can* become a Route;
this decides whether the Route package that came out *did*.

Every gate below was derived from a failure actually found — by hand, after
the fact — in the first four ingests. The rule that produced this document:
**every forensic finding becomes an automated gate, a line in
sourcing-criteria, or it is dropped.** Nothing here is speculative.

## Verdicts

A gated Route lands in exactly one of three states:

- **ACCEPT** — every gate passes. The Route ships.
- **ACCEPT, SCOPE RECORDED** — a gate fails in a way that is a property of the
  *source footage*, the scope is written into `meta.json` (which windows,
  which feature, why), and the Route ships without that feature. Precedent:
  Bernina's snow-buried track → turnout detection scoped to the clear windows
  (ensen#18).
- **REJECT → re-source** — a must-have gate fails and the cause is the
  footage, not the tooling. The Recording goes back through
  `docs/sourcing-criteria.md` as a sourcing task. Fixing the CV instead is
  R&D, and R&D is opt-in (ensen#5), never the default response to a gate
  failure.

The give-up rule, explicitly: **if the gate failure survives the documented
repair for its failure mode, and the mechanism traces to the source footage,
stop.** Re-source or scope; do not tune. (This is the generalisation of
ensen#18's finding: when the rails are not observable, no downstream change
helps.)

## Automatable gates (run by `tools/route_gate.py`)

### A1. Package integrity

- `meta.json`, `route.yaml`, `telemetry.json` schema-valid
  (`pnpm schema-check` — includes the strictly-increasing-`t` invariant).
- Telemetry span covers the re-encode: last keyframe `t` within 1% of
  `frameCount / fps`. A short series flat-extrapolates and the tail of the
  drive is fiction.
- No sampling gap > 2 s between keyframes (nominal cadence is 1 Hz).

### A2. Distance-freeze sweep — *from ensen#10 (Bernina)*

Applies when the telemetry input is a distance trace (`dist_km` in
`speed-ocr.csv`; the Rail Relaxation catalogue is all of this shape). An OCR
read failure freezes the distance, and a frozen distance is indistinguishable
from a station stop once differentiated — it *fabricated* the "Brusio" stop
and silently teleports the Player past ~500 m at km 28.6.

- **Sweep**: find maximal constant-`dist_km` runs. Implied speed = distance
  slope over the 30 s outside each end of the run (from the trace itself, not
  `v_kmh`, which is downstream of the freeze). Expected tick interval at the
  overlay's resolution (0.1 km) is `360 / v_kmh` seconds. Flag any run longer
  than `max(2.5 × expected tick, 10 s)` (validated: 2.5 catches the 33 s
  Brusio freeze; 3 would have let it through at its true 30 km/h).
- **Confirm**: the source burns in its own speed readout, so each flagged run
  is checked against in-frame truth — OCR the speed field at 3 frames inside
  the run, sweeping binarisation thresholds because the numerals sit on
  changing scenery. Source speed > 5 km/h while our distance is frozen =
  **confirmed freeze**; source speed ≈ 0 = real stop, cleared. No manual
  viewing. A dwell and a freeze are *indistinguishable in the trace alone*
  at 0.1 km tick resolution — the approach eats the last tick, so a real
  stop's run also starts at line speed. The in-frame readout is the only
  cheap discriminator; this is why the crop box is package provenance.
- **Verdict**: any confirmed freeze fails the gate until repaired by
  interpolating the frozen interval against the in-frame speed readout
  (ensen#10 fix 3). Unconfirmable runs (media or crop box absent, or the
  numerals unreadable in dark frames) are listed for human check — they do
  not pass silently.

Provenance this needs: the OCR **crop boxes** recorded in `route.yaml`
(`ocr.speedCrop` / `ocr.distCrop`, re-encode pixels — schema'd). The ingest
command (ensen#6) must write them; st-moritz-tirano carries the first one.

### A3. Stop-table / dwell agreement — *from ensen#10 and ensen#2*

The stop table is derived from dwells, so it inherits every telemetry defect.
Re-check it against the final (post-repair) series:

- Every `stations[]` entry with `stop: true` must overlap a telemetry dwell
  (v < 2 km/h for ≥ 5 s) within ±10 s of its `arr`–`dep` window.
- Every dwell ≥ 8 s must be a `stop: true` station, or carry a `note`
  explaining it (signal check, request-stop passed, level-crossing halt).
- Any stop coinciding with an A2-flagged run is SUSPECT regardless of the
  above.

### A4. Per-leg scale — *from ensen#5 (Campolide) and the Alcântara re-anchor*

Absolute scale error is invisible in a drive until a station marker is metres
from the platform. Where `stations[].km` chainage is carried:

- Integrate telemetry distance from `dep(A)` to `arr(B)` for each consecutive
  station pair and compare to `km(B) − km(A)`.
- Report the full per-leg error table. Thresholds: |median error| ≤ 3%,
  no leg beyond 10%.
- Total integrated distance within 2% of the published line length (or the
  route's declared anchor).
- Chainage resets (km decreasing across a Line boundary) exempt that pair
  only, with the exemption printed.

The known residual: gauge-anchored far-field over-reads +8–26% on curves
(quantified in `docs/telemetry-scorecard.md`, decision pending in ensen#5).
A route that fails A4 on curved legs with method-#2 telemetry maps to
**ACCEPT, SCOPE RECORDED** (residual noted in meta) until ensen#5 is decided —
not to silent acceptance, and not to rail-following R&D.

### A5. Physics envelope

Catches OCR glitches and cleaning failures that survive to the final series:

- |acceleration| sustained over any 3 s window ≤ 1.3 m/s² (service traction
  and braking both sit under ~1.1; only emergency exceeds it).
- `v` never exceeds the Unit's documented maximum (from
  `trains/<unit>/profile.yaml`) by more than 5%.
- Flag totals printed; > 0.5% of samples flagged fails the gate.

### A6. Turnout observability — *from ensen#18 (Bernina snow)*

`turnout_detect.py` requires observable rails in the near-field band. Before
trusting its output on a new route, measure the fraction of frames the
follower scores validly, on stratified windows across the whole run:

- ≥ 90% observable → turnout candidates route-wide.
- Below → clear windows recorded in meta, turnout detection **scoped to
  them** (ACCEPT, SCOPE RECORDED). Snow-buried, ballast-buried, or
  chronically occluded track is a *sourcing* property — also feed it back as
  a note on the source in `docs/sourcing-criteria.md`.

This gate runs at ingest (it needs the media and a tuned band/corridor), not
in the quick package check.

## Human gates (cannot be automated, must not be skipped)

### H1. Speed legibility drive — *the dealbreaker (CONTEXT.md)*

Drive three Segments before accepting: the fastest stretch, the worst A4 leg,
and one station approach-and-stop. The question is the defining one: does the
warped footage read as the speed the HUD claims? No instrument replaces this.

### H2. Environment coverage — *from ensen#13 (Campolide inheritance leak)*

- Ambience zones cover the full run: the last zone's `t` is a real authoring
  decision, not the point where authoring stopped. A 25-minute route whose
  last zone sits at t=18 is the failure this gate exists for.
- All trigger times are in the *route* coordinate (the full re-encode's
  source time), verified against footage for at least the first and last
  trigger.

### H3. Unit voice provenance — *from ensen#7/#4*

The Train profile's voicing is either **sample-matched** (reference recording
named in the profile's `sources`, as `cp-uqe-3500` was, corr 0.78) or
**explicitly marked generic** — and if generic, a reference-audio sourcing
task exists. Ear-tuning without a reference is unsteerable; the reference
need not be the Recording itself, only the same unit class with clean audio.

## What this gate is not

It does not re-litigate sourcing (a Recording that passed the front gate but
fails here for footage reasons goes *back* there), it does not gate reference
imagery (see sourcing-criteria's last section), and it does not demand
regenerability — `regenerable: false` telemetry is legal (schema'd, frozen,
ensen#9 D9) but gets no exemption from any check above: the committed series
is gated as-is.

## First run against the four shipped routes (2026-08-05, measured)

The implemented gates (`tools/route_gate.py`) were required to reproduce the
known findings before being trusted — they did, and found more. Every new A3
finding below was verified against the footage before being believed:

| route | verdict | what the gates found |
|---|---|---|
| alcantara-castanheira | REJECT until repaired | A3: real halt ≈t 135–145 missing from the stop table — footage-confirmed, the source GPS reads 0 at t 144, right at the tunnel-dropout exit. A5: 27 windows over 1.3 m/s², mostly GPS-reacquisition jumps after that same dropout (0→40 km/h in ~5 s at t 194–198). A4 passes once the bridged tunnel leg (+16.1%, 27% interp rows) is set aside as approximate-by-construction. |
| campolide-alverca | ACCEPT, SCOPE RECORDED | A4: median +2.0%, worst +21.0% (Entrecampos→Roma-Areeiro) — the documented ensen#5 curve over-read, quantified per leg. Everything else passes. |
| minami-otari-itoigawa | REJECT until repaired | A3: origin pull-up unexplained (rest 0–13, creep to the marker at 13–22 — footage-confirmed — second rest 23–33, dep 35 correct); Itoigawa arrives at the cut (v=4.6 at the last sample), scope note needed. A4: legs swing ±15% on the self-declared-approximate speedo (scope pending ensen#4's cross-check). A5: 35 windows incl. an impossible 2.2 m/s² brake at t 516–521 — cleaning-chain artifacts. |
| st-moritz-tirano | REJECT until repaired | A2: **8 confirmed freezes** — ensen#10 knew 2; the confirm stage found 6 more (km 23.3, 27.8, 30.2, 32.0, 44.3, and one that swallowed the real Miralago brief stop at km 52.4). 2 runs unconfirmable in dark frames (Ospizio Bernina, Campocologno) — human check. A3: the km 28.6 freeze fabricates a 56 s dwell; Cavaglia has a 35 s pre-platform wait worth a meta note. A5: every violation episode sits at a confirmed freeze boundary — corroboration, and they disappear with the ensen#10 repair. |

A verdict of REJECT here means *repair and re-gate* — all three failing routes
fail on repairable telemetry/stop-table defects, not on their footage. The
sourcing bar (front gate) stands: none of these would be re-sourced.
