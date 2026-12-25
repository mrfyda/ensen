# Lining a film up with the known track

Can a cab-ride film be placed on a known track plan automatically, with no camera
calibration entered by hand? Tested on Campolide → Alverca with `tools/film_lineup.py`.

## Pass mark, set before any result

- **Pass:** over the eight legs between the stations of `telemetry-scorecard.md`,
  the length error is **2% or less on average and 5% or less at worst**, with no
  setting entered by hand for this film.
- **Truth:** the platform edges timed to 0.1 s in the Route's `track.yaml`, at their
  positions on the map (`track.json`). A station's position is the mean of its two
  edges. Campolide has only the edge it leaves by and Alverca only the edge it
  arrives by. The tool may read none of these times, nor the `fit` in `track.json`,
  which is made from them.
- **Second truth, for mid-leg positions:** the turnouts confirmed in
  `turnout-labels.tsv` against the switches on the map.
- **Baselines:** the Route's telemetry as it is, and the same stretched to the right
  total length.
- **Wrong track:** the same film against a mirrored plan, a reversed plan, a shifted
  plan and other plans must fit clearly worse, or a good fit means nothing.
