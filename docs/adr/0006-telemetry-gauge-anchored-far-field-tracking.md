# Telemetry via gauge-anchored far-field tracking

Route Telemetry is measured by tracking track features in the **far field** (near the
vanishing point) and converting their image-row motion to metric speed via a
**rail-gauge-anchored** depth map — NOT by near-field optical flow, learned flow (RAFT),
audio, sleeper-counting, or monocular-depth differencing (all tried and rejected; see
ADR-0002 and the DESIGN.md backlog, retired to the tracker 2026-07-23).

## How it works
- **Scale (gauge):** the two running rails are 1.668 m apart (Iberian gauge). Detected
  once on a clean straight frame, their pixel-separation `w(y)` is linear in image row and
  converges at the horizon, giving the vanishing row `v_h`. With sleeper spacing (0.6 m)
  fixing one constant `K`, the per-row metric depth map is `Z(y) = K / (y − v_h)`. The
  camera is rigid to the train, so this calibration is constant for the whole Recording.
- **Motion (far field):** track features in a band just below `v_h`. There, pixel motion
  is small so the image stays **sharp even at 90 km/h** — exactly where near-field flow
  blurs to mush. Speed = median metric Δ`Z` of tracked features × fps.
- **Absolute anchor:** the profile's total integrated distance is scaled to the verified
  real route length (~26 km).

## Why (the non-obvious insight)
Motion blur is worst in the near field at speed, and runs *along* the rails — so it
destroys the near track-bed texture every texture-based method relied on, but barely
touches the far field. The gauge supplies the correct *large* metric scale in the far
field (each pixel = many metres), which a single-scale near-band flow could not.

## Validation
Fast/slow ratio **3.2** (truth ~3.0; near-field flow gave 1.5). Departure ~23–30 km/h
(validated truth ~30); express ~73–86 km/h (truth ~90). Both ends correct → the speed
*distribution* is right, not just the average (the failure mode of the depth-differencing
and uniform-rescale attempts).

## Consequences / limits
- Tooling: `tools/gauge_calib.py` (rail/gauge calibration + overlay), `tools/route_gauge.py`
  (full-route build). Cheap (LK tracking, no NN) → minutes, not the depth model's ~1 h.
- Calibration `v_h`/`K` assume the track runs straight to the vanishing point at the
  calibrated lateral position. On **sharp curves** the far-field band may miss the rails;
  curves are mostly the slow urban sections where near-field tracking also works, so a
  curve-aware fusion (near-field when slow/curved, far-field when fast/straight) is the
  natural refinement if needed.
- Still benefits from a 60 fps source (less blur, finer far-field motion) but no longer
  requires it.
- **Physical-plausibility post-filter (added):** at non-stop platforms and on curves the
  far-field band tracks off-track structures (platform edges, lineside) → spurious speed
  spikes. Mitigated by a 4 s temporal median + a **1.3 m/s² acceleration limit** (a real
  train cannot jump speed faster than that), applied symmetrically (no lag) before the
  26 km anchor. Removes transient spikes; a *sustained* over-read on a long curve (plausible
  rate, wrong plateau) would survive — the real fix for that is a **per-frame rail-following
  band** (detect the track centerline, place the tracking band on it wherever it curves),
  which is the next refinement if curves still read high.

---
**Postscript (2026-07-19) — scored against GPS ground truth.** A new Rail World PT
cab ride (Alcântara→Castanheira, `routes/alcantara-castanheira`) carries an on-screen
1 Hz GPS speedometer; OCR'd, it grades this method at +6.5% global — almost entirely
the ~26 km research anchor, which is wrong: **GPS truth Campolide→Alverca is 24 372 m**.
`telemetry-route.js` re-anchored ×0.93872. Per-leg shape: 1.00 on departure AND
express; +8…+26% on the curvy Cintura legs (leg = inter-station span) — the sustained curve over-read this
ADR predicted would survive the acceleration clamp, now measured. Full method and
table: `docs/telemetry-scorecard.md`.
