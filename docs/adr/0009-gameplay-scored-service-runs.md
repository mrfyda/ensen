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
- **The ritual** (G3, built 2026-08-04): one key answers everything the Service
  or the Unit asks — Enter, since Space is already coast. Two calls come from
  the Service itself: the **departure check**, asked on the chime (T−8 s, so it
  is answered before the depart window opens and never competes with the
  instruction to go), and the **600 m approach** confirm to the stop being run
  in on. Both are derived from the stop table and the schedule, which is why G3
  did **not** wait on ensen#8: the confirms story 28 names need no authoring.
  Confirms at *real signals and boards* still do, and remain gated there.
- **Confirm pricing is asymmetric, and each half cites its own source.** A
  missed ritual call is −10, and two missed *in a row* hand the brake to the
  system (the spec's rule). Equipment is priced from the device: a missed
  **EB-device** alert brakes immediately, because the sourced device is 60 s →
  buzzer → 5 s → brake and the buzzer already *was* the warning; a missed
  **vigilance** acknowledgement takes the two-strike rule instead. That last one
  is a deliberate softening and the reason is the control, not the cadence: the
  real device is a held pedal and the Player has a keyboard, so one dropped
  keystroke is not the same event as a foot coming off a pedal.
- **Safety equipment is two genuinely different machines**, and which one a Unit
  has is the authentic difference between driving them. `eb-device` (JR EB装置)
  watches for a *passive cab* — any handle move or the horn satisfies it, so a
  Driver who is driving never hears from it, and it is not armed below 15 km/h.
  `vigilance` (Swiss Sicherheitssteuerung, Portuguese homem-morto) is its own
  channel and driving does **not** carry it. Both live in the Train profile with
  a mandatory `source`, so an invented nag cannot validate.
- **Taking a Service up part-way** (story 31) is keyed by station **name**, not
  row number: four of Campolide's thirteen published rows carry no measured time
  and are dropped before anything is scheduled, so an index means different
  stations on either side of that filter. A start that is not a station the
  Service calls at is refused loudly, listing the ones that would work — the
  caller is a URL a human typed.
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
- **One safety device for every Unit** (a single vigilance nag, relabelled per
  train) — rejected: it would erase the one thing story 29 is for. Modelling the
  EB device's real "passive cab" trigger is what makes the KiHa feel like a
  different cab rather than the same cab with different words.
- **Making driving satisfy the vigilance device too** (which would have made
  every Unit quiet while being driven, and the nag much gentler) — rejected for
  the same reason: on the real pedal it is a separate channel, and collapsing it
  would leave four Units with one device between them.
- **A vigilance cadence tighter than 60 s** — rejected. The only citable band is
  the Swiss 30–60 s / 500–1600 m, no per-vehicle figure is published for any of
  these three Units, and picking the tight end would be inventing a number with
  teeth. The forgiving end is taken, and says so in each profile.
- **Waiting for ensen#8 to build G3 at all** — rejected once it was clear the two
  confirms story 28 names are derivable from data already in the package. Only
  signal/board confirms need the authoring pass.
- **A card that shows the score** — rejected: a timetable card shows times. The
  score is on the HUD and in the debrief, and the card renders the runner's own
  scorecard rows so the two cannot disagree about what the Player did.

## Consequences

- **One new seam: the Service runner** — a pure state machine (per-tick clock/
  position/velocity/Notch + Route metadata in; objective, scoring events,
  engine commands, final scorecard out). Engine command vocabulary is
  deliberately tiny: discrete seek + wait-jump. First Node-testable module in
  the repo (`node --test`, scripted drive traces).
- The Notch scale gains an **EB position** below full service brake (10 s
  release lockout; justified player EB costs ride quality only).
- Safety equipment is **per-Unit authentic** via the Train profile: EB装置 on the
  KiHa 120 (its 保安装置 row reads ATS-SW + EB装置), Sicherheitssteuerung on the
  ABe 8/12 (fitment is regulatory — the AB-EBV requires one on every adhesion,
  rack and tram railway), homem-morto on both UQEs (named by the datasheets down
  to the part number: DEUTA on the 2300, MORS R3142794 on the 3500). Device
  identity is sourced everywhere; the *interval* is published nowhere for the
  three vigilance Units, so each derives it at the forgiving end of the one
  citable band and flags that in its own `source`. Confirm events at real
  signals and boards are still an Ingestion authoring job (ensen#8).
- Engine prerequisite: Position triggers must re-arm above the target on
  backward seeks (today's re-arm is reset-only) — accepted wart in G1, fixed
  during it.
- The Service runner gains two inputs and no new commands: `confirm` and `horn`,
  both **edges** consumed by exactly one tick, so a held key cannot answer a
  prompt that has not been asked. The whole ritual is therefore still testable
  as scripted traces, and the engine still executes two commands and no more.
- Ingestion gains two sourcing steps per Route: line speeds and the wall-clock
  anchor (in-frame platform clocks/departure displays first — they pinned 2 of
  4 routes to the minute in the first pass).
- Warp truths the design leans on: passing a recorded stop is free (its dwell
  frames occupy one km); stopping where the Driver didn't freezes a possibly
  blurred frame (acceptable; Services mirror the recorded stopping pattern per
  ADR-0008, extended: the Service IS the Recording's service).
- New glossary terms pending for CONTEXT.md: Service, Stop band, Scorecard.
