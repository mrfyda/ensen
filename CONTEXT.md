# Train-Sim

A driving experience where you pilot a real rail line from its actual cab-ride
video — the footage is time-warped to match how *you* drive, rather than replayed.

## Language

### The sim

**Free-driving warp**:
The core mechanic. Your inertial driving sets a position along the Route, and the
matching frame of the real Recording is shown — drive slower or faster than the
original and the footage runs in slow-motion or fast-forward.
_Avoid_: scrubbing, playback-rate

**Recording**:
The raw, continuous real cab-ride video of one rail line, as filmed.
_Avoid_: footage, clip, video

**Route**:
A full real rail line offered as a drivable experience, derived from one Recording
(can be an hour or more, à la JR East). May traverse several Lines.
_Avoid_: level, map

**Segment**:
A curated, self-contained sub-section of a Route the Player can drive instead of
the whole line.
_Avoid_: clip, section, leg

**Telemetry**:
The speed profile of the original Recording that maps every point along the Route
to its exact source frame. Measured from the Recording itself, not hand-authored.
_Avoid_: keyframes, speed curve, GPS track

**Notch**:
The single combined power/brake handle position the Player sets (positive = power,
zero = coast, negative = brake).
_Avoid_: throttle, lever

**Speed legibility** _(the dealbreaker)_:
Whether the time-warped footage visually reads as the speed the HUD claims. The
make-or-break property; if it fails, the concept fails.
_Avoid_: realism, immersion (those are broader)

**Player**:
The person driving the sim.
_Avoid_: user; never "Driver" (that's the original operator)

### The real railway (Recording metadata)

**Driver**:
The original operator *person* whose run is captured in the Recording. The Player's
deviation from the Driver's speed is what creates the warp.
_Avoid_: operator (that's the company), maquinista

**Operator**:
The railway *company* that runs the service (e.g., CP – Comboios de Portugal).
_Avoid_: company, agency, driver

**Line**:
A named physical railway line (e.g., Linha de Cintura). A Route may traverse
several Lines.
_Avoid_: route (that's the product offering), track

**Unit**:
The train vehicle the Recording was filmed from (e.g., 2× UQE 2300 EMU).
_Avoid_: rolling stock, consist, train
