# Audio is synthesized and speed-linked, not warped source

**Status: superseded by ADR-0012.** That the Recording's own sound is not played still holds.

The cab soundscape (traction/motor hum, rail-joint & sleeper clatter, brake hiss)
is **synthesized and driven by the Player's instantaneous speed + notch** via the
Web Audio API — not the Recording's own audio, and not silence.

## Why (the non-obvious part)
A future reader will assume we should play the Recording's audio. We deliberately
do not:
- Warping the source pitch-shifts it (the handoff's "worse than silence").
- The source carries the **Driver's** speed, not the **Player's** — so under the
  warp it would mismatch the visuals.
- Synthesized speed-linked audio *always* matches the warp by construction
  (slow-mo → slow clatter, stopped → silence) and reuses the speed signal we
  already compute, plus the sleeper-spacing constant from Telemetry for clatter rate.

Build is deferred (later polish pass); the approach is committed.
