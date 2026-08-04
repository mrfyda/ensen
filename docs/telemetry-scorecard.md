# Telemetry scorecard: ADR-0006 against GPS ground truth (2026-07-19)

*Not an ADR — this is the validation OF ADR-0006. It was named
`adr-0006-scorecard.md`, which made `ls docs/` read as two ADR-0006s.*

The Rail World PT "Alcântara-Terra → Castanheira do Ribatejo | UQE 3500" cab ride
(routes/alcantara-castanheira) has a 1 Hz GPS speedometer baked into the frames.
Its route contains Campolide→Alverca entirely, so its OCR'd profile
(`speed-ocr.csv`) is per-stretch ground truth for the ADR-0006 gauge-anchored
telemetry (`telemetry-route.js`).

## Method
- Truth: integrate the GPS profile → distance at every second; station stops
  (v=0 runs ≥10 s) identified by the video's own station-name overlays; d=0 at
  Campolide departure.
- ADR side: integrate the telemetry keyframes → d_ADR(t); locate the same
  stations in route.mp4 by frame inspection (platform-center time, ±5–10 s
  ⇒ ±3–13% scale uncertainty on short legs, ±1–3% on long ones).

## Result
| anchor (t in route.mp4) | truth m | ADR m | err | leg scale ADR/truth |
|---|---|---|---|---|
| Sete Rios (132) | 806 | 809 | +0.3% | **1.00** |
| Entrecampos (275) | 2484 | 2489 | +0.2% | **1.00** |
| Roma-Areeiro (365) | 3504 | 3778 | +7.8% | **1.26** ← worst (short leg, ±13%) |
| Braço de Prata (654) | 7175 | 7889 | +9.9% | **1.12** |
| Oriente (773) | 9445 | 10374 | +9.8% | **1.09** |
| Sacavém (888) | 12348 | 13505 | +9.4% | **1.08** |
| Póvoa (1196) | 20102 | 21289 | +5.9% | **1.00** (incl. the express stretch) |
| Alverca (1437) | 24372 | 25963 | +6.5% | **1.09** |

## Verdict
- **Global scale: +6.5% over-read — dominated by the anchor, not the CV.**
  The "~26 km" route-research anchor is wrong: GPS truth Campolide platform →
  Alverca platform is **24 372 m**. Fix is the documented one-constant rescale
  (multiply every keyframe v by 24372/25963 ≈ **0.9387**).
- **Shape: good on slow departure and fast express (scale 1.00 both), over-reads
  +8…+26% on the curvy urban Cintura/Chelas legs** (Entrecampos→Sacavém).
  This confirms the "residual curve/platform over-reads" logged at the time in
  NEXT-TESTS.md (retired to the tracker 2026-07-23; now ensen#5) and
  quantifies them. After re-anchoring, residual per-leg error: mean |err|
  6%, worst +19% (Roma-Areeiro leg, largest measurement uncertainty).
- Context: raw optical flow was 3× off with a wrong shape; depth-differencing
  had the right average with a wrong distribution. Gauge-anchored far-field
  tracking with the corrected anchor is within ~±10% per stretch nearly
  everywhere — good enough for the POC's speed-legibility bar, and now
  verified rather than assumed.

## Loose ends
- Re-anchor `telemetry-route.js` to 24 372 m (×0.9387) — one constant.
- The curve over-read is consistent with gauge-in-curve geometry (rails
  appear wider/foreshortened → Z(y) misestimates); if a real route is built
  from this footage family, correct per-curvature or calibrate against this
  GPS profile directly.
- GPS profile could replace CV telemetry outright for the overlapping stretch
  (map GPS d(t)→route.mp4 t via the 8 anchors).
