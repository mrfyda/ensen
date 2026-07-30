# Gameplay: scored Service runs — the timetable is the game

Driving a Route IS running the scheduled service its Recording captured. There
is one mode and it is always scored: a wall clock runs 1:1 against the measured
timetable, stops commit inside a stop band scored in centimetres, and every run
ends in a results screen (per-station table, four-axis score, penalties, letter
grade). The build-facing spec with all committed v1 numbers is the tracker
issue **ensen#1** (`ready-for-agent`); this ADR records the decisions and what
was rejected.

Decided 2026-07-22 with the user across two review rounds, referenced against
JR East Train Simulator (discipline bar; also a real-footage sim, D5) and
Running Train v0.9.3 (presentation structure — task panel, 4-axis scoring,
per-station results — adopted; HP/EXP/line-unlock juice rejected).

## Rules other documents cite

- **Clock rule**: the warp bends footage time, not wall time. The Recording's
  measured arr/dep offsets ARE the schedule (the real run happened in 1:1
  time). Each Route's schedule is anchored to a real wall-clock departure where
  sourced; otherwise a plausible anchor flagged `synthetic: true` in meta.json.
- **Limit rules**: per-Route limit map `limits: [{fromKm, toKm, kmh, source}]`
  in the Route package metadata; every entry cites its source ("if it isn't
  sourced, it isn't shown"). The Unit's maxSpeed (Train profile) is a hard
  ceiling/clamp. **Coverage-gap rule**: segments with no citable limit are
  simply unscored for speed — no invented numbers. The measured Driver profile
  is a *sanity cross-check* on sourced values only, never itself a limit.
  (First sourcing pass: docs/line-speed-sourcing.md.)
- **Ride-quality rate** (settled while building G1, 2026-07-30): the driving
  axis's deductions — jerk, harsh Notch jumps, stop jolt — are divided by the
  Service's station-approach count, not accumulated absolutely. Absolute
  totals punished a 16-stop Route an order of magnitude harder than a 3-stop
  one for identical driving and floored every long Route at 0. Balancing, not
  redesign; the axis weight (20 %) is unchanged.
- **Unscorable terminus** (same date): where a Recording ends within the stop
  band of its own terminus marker — three of the four ingested Routes do —
  the engine's end-of-line clamp decides where the train rests, not the
  Player. That stop is measured but **unscored for accuracy**, and no overrun
  can fire there; its punctuality still counts. Same discipline as the limits
  coverage-gap rule: where the footage cannot support the measurement, no
  number is invented (and none is given away).
- **Overrun**: crossing the stop band's far edge while still moving → the
  train is placed at the stop position (JR East's actual behavior; a small
  backward discrete seek — a cut, never a reverse, per ADR-0001/0003), boarding
  runs, the clock keeps running. Stop scores zero + safety penalty. Skipping a
  stop is impossible by construction.

## Alternatives considered and rejected

- **Drive/Service mode split** (the draft's proposal) — rejected: the scored
  run IS the experience. D4's "experience first" survives as a chrome-restraint
  bar, not a mode.
- **Shadow-the-real-driver speed envelope** (limit derived from measured
  Telemetry + margin) — rejected for sourced real line speeds, the same
  discipline as Train profiles (ADR-0007 "sourced, not invented").
- **Progression** (HP bar, EXP levels, line unlocks, even cross-run grade
  persistence) — cut for now; a run ends at its results screen. When wanted,
  the first step is per-service bests — still no levels or unlocks.
- **Overrun → retry the approach** (teleport ~500 m back) — corrected to JR
  East's real behavior above; there is no retry loop to price.
- **Real-time-always waits** — waits with ≥30 s dead time auto-compress (live
  ~10 s, clock visibly rolls to T−15 s; ritual resumes; reduced-motion → cut).
- **Braking assists** — none; the countdown and stop gauge are all the help.

## Consequences

- **One new seam: the Service runner** — a pure state machine (per-tick clock/
  position/velocity/Notch + Route metadata in; objective, scoring events,
  engine commands, final scorecard out). Engine command vocabulary is
  deliberately tiny: discrete seek + wait-jump. First Node-testable module in
  the repo (`node --test`, scripted drive traces).
- The Notch scale gains an **EB position** below full service brake (10 s
  release lockout; justified player EB costs ride quality only).
- Safety equipment (phase G3) is **per-Unit authentic** via the Train profile
  (EB device on the KiHa 120, vigilance on the ABe 8/12, homem-morto on the
  UQE), with confirm events authored as Position triggers during Ingestion.
- Engine prerequisite: Position triggers must re-arm above the target on
  backward seeks (today's re-arm is reset-only) — accepted wart in G1.
- Ingestion gains two sourcing steps per Route: line speeds and the wall-clock
  anchor (in-frame platform clocks/departure displays first — they pinned 2 of
  4 routes to the minute in the first pass).
- Warp truths the design leans on: passing a recorded stop is free (its dwell
  frames occupy one km); stopping where the Driver didn't freezes a possibly
  blurred frame (acceptable; Services mirror the recorded stopping pattern per
  ADR-0008, extended: the Service IS the Recording's service).
- New glossary terms pending for CONTEXT.md: Service, Stop band, Scorecard.
