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
- **Limits are told ahead** (2026-12-28, after the maintainer was braked by the system at
  a 45 nobody had announced). The HUD shows the next lower limit and the metres to it, and
  says when braking has to begin, from the train's own brake. This takes back "no
  brake-now hints" for speed limits: the real Driver has warning boards and knows the
  line. For stops it stands: the countdown and the gauge are still all the help. A
  limit holds until the train's tail is past it, and the system does not brake a train
  for a sustained overspeed while it is slowing down. Rules and sources:
  docs/signalling.md.
- **Convel brakes by its own rule** (2027-01-01). Train protection belongs to the train and the line
  together. Where both have Convel, it warns from 5 km/h over the limit and puts the full service
  brake in at 10 over, and the Driver takes the brake back with Enter once the speed is right. There
  this takes the place of the system's emergency brake at 20 over or after 5 s, which was one rule for
  all. That one stays wherever the Unit or the line has no Convel, on filmed Routes, and abroad, and
  an assumed limit is enforced by neither. Which Unit has it is in its Train profile, with a source
  (`protection`). Each second over the limit costs one point of safety, as everywhere. A brake that
  Convel put in costs 25, half of what the system's emergency brake costs: it is the service brake,
  and at full power there can be a second between its warning and the brake. Rules and sources:
  docs/signalling.md.
- **By hand, or automatic** (2027-01-01). A Player can leave the safety device and train protection to
  the game, each by itself and at any moment of a drive. At first both are done by hand. Automatic,
  the device never asks, which costs and brings nothing; a brake that train protection put in comes off at
  the limit and the handle goes to coasting, and it costs what it costs by hand. The departure check and
  the approach call are always the Player's.
- **A wait at a red signal costs no punctuality** (2026-12-28). A signal at danger keeps the
  train standing through no fault of the Player. The seconds that it stood there, at a
  platform from when it could have left, are taken off before a departure or an arrival is
  scored, and so on at every stop until the train has caught up. The debrief still shows how
  late it was. A delay of the Player's own counts as before, and so does what braking for the
  signal and starting again cost.
- **What signals order of the speed is scored as a limit** (same date): at sight, and after a
  yellow signal where there is no Convel. Rules and sources: docs/signalling.md. Running up to
  within 30 m of a train at sight costs as much as a signal passed at danger, 100 points.
- **The debrief says where points went** (2027-01-01). Every point missing from 100 is put down
  to one thing at one station, or on the way there. Lateness is carried along the line, so what
  it costs at later stations is put down to where it arose, until the train is in time again.
  A reason is given only where the record of the drive bears it; otherwise the debrief says how
  much was lost, and between which stations. For this the runner keeps what each way to a station
  was like and where each penalty was given. None of it changes the score.
- **Ride-quality rate** (settled while building G1, 2026-07-30): the driving
  axis's (the Player reads it as **Comfort**) deductions — jerk, harsh Notch jumps, stop jolt — are divided by the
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
- **Confirm pricing.** A missed ritual call is −10, and two missed *in a row*
  hand the brake to the system (the spec's rule). Equipment brakes on the
  **first** miss, on every Unit, because every source says its alert is already
  the last warning before the brake — 60 s → buzzer → 5 s → brake on the JR
  device, 30 s → signal → 2,5 s → brake under UIC 641. There is no third chance
  in the real thing, so there is none here.
- **Every safety device watches for the same thing: an absent Driver.** Any
  control input — a notch move, the horn, the confirm key — is the Driver being
  present and settles the device. Units differ only in their numbers (cadence,
  alert window, arming speed), never in behaviour. All of it lives in the Train
  profile with a mandatory `source`, so an invented nag cannot validate.

  This **replaces** an earlier build (2026-08-04) that modelled two kinds — the
  JR EB device watching for a passive cab, the pedal devices asking on their own
  channel — and it was wrong about the very thing it was trying to be faithful
  to. A vigilance pedal is held under the foot and released unconsciously; for an
  attentive driver it **never fires**. Modelling that as a periodic prompt turned
  an invisible background condition into the most demanding interaction in the
  cab — ~90 prompts on a 54-minute Alcântara run — and re-sourcing it to UIC 641
  made it *worse* (30 s, not 60), which is the usual sign that a mapping is wrong
  rather than a number. A keyboard cannot represent a held pedal, so the model
  follows what the device **does**, not the gesture it asks for. The cost is
  accepted: story 29 wanted cab discipline that is "the real Unit's", and three
  of four Units now feel similar in practice.
- **A cadence is a time or a distance, whichever the source uses.** The Swiss
  Sicherheitssteuerung is specified both ways — "500 bis 1600 Metern oder 30 bis
  60 Sekunden (je nach Fahrzeug)" — and the ABe 8/12's own mode is unpublished,
  so it takes the **distance** mode at 1600 m. Distance is the honest pick where
  the mode is unknown: it stays inside the sourced band at every speed, while a
  fixed seconds figure only coincides with the band at one speed and falls
  outside it elsewhere (60 s is 552 m at the Bernina's measured 33.1 km/h
  average, but 333 m on a 20 km/h climb, which the source does not permit).
- **The pause loophole is accepted, deliberately.** Pause freezes clock and
  physics together (story 22), and confirm windows run on that clock — so a
  Player who pauses the moment a prompt appears can never miss one. Pause is for
  stepping away from the desk, nothing is persisted, and the only person the
  exploit costs is the exploiter. Revisit if per-service bests ever land: the
  moment a score is compared across runs, a frozen-clock confirm becomes a way to
  beat a stored number.
- **No idle device indicator.** A Player learns the device exists when it speaks.
  The real desk does carry a lamp, and the real pedal is underfoot — but this sim
  renders no desk at all, and two of four Units ship `hud: null` and fall back to
  the text HUD, so there is nothing to hang a lamp on. Inventing cab furniture is
  worse than omitting it.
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
- **Braking assists** — none for stops; the countdown and stop gauge are all the help.
  (For speed limits see "Limits are told ahead".)
- **Two device behaviours, one per kind** — built, then **rejected and removed**
  the same day; see the rule above. Keeping it would have meant a `kind` field
  that no longer changed anything, which is worse than no field.
- **A cadence tighter than the sourced band's upper bound** — rejected
  throughout. Where a figure is unpublished the forgiving end is taken, and each
  profile says so. Note this cuts the other way too: when UIC 641 turned out to
  specify 30 s for the UQEs, the *sourced* figure was adopted over the gentler
  guess it replaced.
- **Deriving the CP units' cadence from Swiss regulation** — the first build did
  exactly this, and it was the weakest sourcing in the repo: Portuguese hardware
  justified by another country's rule. Replaced by UIC 641, which CP as a UIC
  member is the right corpus for, with the caveat recorded that the leaflet is
  scoped to international traffic while these are suburban workings. The IMT
  regulatory corpus (RGS I/II, ICS 102, Instrução 1/2015) publishes nothing on
  onboard vigilance equipment; a CP or IMT figure would supersede.
- **Leaving the CP devices unscored** (the limits coverage-gap rule applied to
  equipment) — considered seriously and made unnecessary by finding UIC 641. It
  remains the right answer if a device's interval ever has no citable basis at
  all.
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
- Safety equipment is **per-Unit authentic** via the Train profile, in its
  numbers rather than its behaviour:

  | Unit | Device | Cadence | Alert | Armed above | Basis |
  |---|---|---|---|---|---|
  | jrw-kiha120 | EB装置 | 60 s | 5 s | 15 km/h | JR 保安装置 row + 緊急列車停止装置 — all sourced |
  | rhb-abe812 | Sicherheitssteuerung | 1600 m | 5 s | 0 | AB-EBV fitment; band max, mode unpublished |
  | cp-uqe-2300 | Homem-morto (DEUTA) | 30 s | 2,5 s | 20 km/h | UIC 641 |
  | cp-uqe-3500 | Homem-morto (MORS R3142794) | 30 s | 2,5 s | 20 km/h | UIC 641 |

  Device identity is sourced everywhere — the datasheets name the CP units' down
  to the part number. Confirm events at real signals and boards remain an
  Ingestion authoring job (ensen#8).
- Engine prerequisite: Position triggers must re-arm above the target on
  backward seeks (today's re-arm is reset-only) — accepted wart in G1, fixed
  during it.
- The Service runner gains two inputs and no new commands: `confirm` and `horn`,
  both **edges** consumed by exactly one tick, so a held key cannot answer a
  prompt that has not been asked. The whole ritual is therefore still testable
  as scripted traces, and the engine executes three commands and no more: the third, for the handle to
  coast, came with automatic train protection.
- Ingestion gains two sourcing steps per Route: line speeds and the wall-clock
  anchor (in-frame platform clocks/departure displays first — they pinned 2 of
  4 routes to the minute in the first pass).
- Warp truths the design leans on: passing a recorded stop is free (its dwell
  frames occupy one km); stopping where the Driver didn't freezes a possibly
  blurred frame (acceptable; Services mirror the recorded stopping pattern per
  ADR-0008, extended: the Service IS the Recording's service).
- New glossary terms pending for CONTEXT.md: Service, Stop band, Scorecard.
