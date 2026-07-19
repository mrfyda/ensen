# Telemetry is measured from the Recording, via visual odometry

Route Telemetry (speed → distance → frame mapping) is extracted automatically from
the Recording by dense optical flow over the track bed, scaled by known track
dimensions (Iberian gauge 1.668 m; 0.6 m sleeper spacing) — not hand-authored and
not sourced from the railway operator.

This is the content-scaling moat: any cab-ride Recording can become a Route with no
manual instrumentation, which is precisely the cost that makes JR East / Ongakukan's
operator-partnership model expensive.

## Consequences

- Absolute speed scale carries ~±25% uncertainty; the *shape* of the curve is exact.
  Acceptable because the warp only needs the Player's speed to be internally
  consistent, and at 1× the footage is real by construction.
- Catenary-mast spacing was tried as an absolute-speed ruler and **rejected**: span
  is unknown, curve-dependent, and irregular, so automated detection is unreliable.
