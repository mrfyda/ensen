# Authentic Route–Unit pairing (no unit picker)

A Route is always driven with its real Unit — the one its Recording was filmed
from. The Route declares it (`ROUTE.unit`); the engine loads that Train profile
by default; the menu is a Route picker only. `?train=<id>` survives strictly as
a dev/debug override.

Decided 2026-07-19 when the second Route (Alcântara–Castanheira / UQE 3500)
made the question concrete. The seam (ADR-0007) deliberately supports all
options, and both alternatives were considered:

- **Fully decoupled** (any unit on any route) — maximum combinations, but the
  fiction breaks: the footage *is* a specific unit's run (cab height, speed
  envelope, sounds at stops), and pretending otherwise undercuts the product's
  core claim of real-footage authenticity.
- **Hybrid** (authentic default, player may override) — was the recommended
  middle path and was declined: the override becomes the de-facto mode, and
  every Unit×Route combination is an implicit support/QA surface (HUD skins,
  audio voicings, physics ceilings vs recorded line speeds) for combinations
  that are fictional anyway.

Consequences: a new Unit only becomes playable by ingesting a Recording filmed
from it — Unit research is part of Ingestion, not a separate content track; the
menu never needs a unit-selection UI; and the engine's per-unit seams (profile,
HUD skin, audio voice) are exercised exactly once per Route, not combinatorially.
