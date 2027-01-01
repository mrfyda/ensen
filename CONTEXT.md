# Train-Sim

A driving experience where you pilot a real rail line from its actual cab-ride
video — the footage is time-warped to match how *you* drive, rather than replayed.

## Language

### The sim

**Free-driving warp**:
The core mechanic of a filmed Route. Your inertial driving sets a position along the Route, and the
matching frame of the real Recording is shown — drive slower or faster than the
original and the footage runs in slow-motion or fast-forward.
_Avoid_: scrubbing, playback-rate

**Recording**:
The raw, continuous real cab-ride video of one rail line, as filmed.
_Avoid_: footage, clip, video

**Route**:
A real rail line offered through its own Recording (can be an hour or more, à la JR
East). May traverse several Lines. A train of the timetable needs no Route: it runs
over the Network.
_Avoid_: level, map; "filmed Route" is fine where the difference matters

**Segment**:
A chosen stretch of a Service — from the station the Player books on at to the
one they finish at — driven instead of the whole line. In Drive it begins at the
Player's station and can end at any later Call; of a Cab ride both ends can be chosen, and from a pause another
beginning. It is not authored.
_Avoid_: clip, section, leg

**Telemetry**:
The speed profile of the original Recording that maps every point along the Route
to its exact source frame. Always derived from the Recording itself — by computer
vision, or by reading a speed overlay baked into its frames — never hand-authored.
_Avoid_: keyframes, speed curve, GPS track

**Ground truth**:
Independently exact speed data — e.g. a Recording's own embedded GPS speedometer —
used to anchor Telemetry or score its accuracy.
_Avoid_: reference data, calibration

**Ingestion**:
The offline production process that turns a raw Recording into a Route package
(trim, re-encode, Telemetry, environment authoring, Unit research).
_Avoid_: import, conversion, pipeline (as a noun for this)

**Route package**:
The self-contained folder a Route ships as (`routes/<id>/`): the Recording, the
authored config (`route.yaml`), the generated Telemetry (`telemetry.json`), the
Service metadata (`meta.json`). What Ingestion produces and the menu
consumes — data, fetched at run time, never code (ADR-0010).
_Avoid_: level files, assets

**Authentic pairing**:
The product rule that a Service is driven with its real Unit. The Route declares it, or
the timetable's assignments do; there is no unit picker.
_Avoid_: locked train, realism mode

**Train profile**:
A Unit expressed as drivable data — physics feel, where its axles are, what it sounds
like, which cab HUD skin to wear (`trains/<id>/profile.yaml`). The engine stays generic; a new
Unit is a new profile. The skin itself is engine code, named by id from the
profile (ADR-0010 D4).
_Avoid_: train config, vehicle model

**Cab HUD**:
The synthesized per-Unit dashboard drawn over the footage (the Recording has no cab
interior). Distinct from engine chrome — the help/debug/authoring overlays, which
belong to the tool, not the cab.
_Avoid_: overlay (ambiguous), UI

**Listener**:
Where a drive is heard from: always where its picture is taken from, in the Driver's
seat or at the camera outside (ADR-0012).
_Avoid_: microphone, audio camera

**Room**:
What is around the train and gives its sound back: a platform, a cutting, a bridge, a
tunnel. The Network says where, and on a filmed Route its author's **ambience beds** do.
_Avoid_: background loop, soundtrack, reverb zone

**Position trigger**:
A one-shot Route event (departure chime, switch clunk, crossing bell) that fires
when the Player crosses its position — where it happens, regardless of the warp.
_Avoid_: timed event, cue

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

### The scored run

**Service**:
A real scheduled working: the stations it calls at and its times. Either a train of the
railway's published timetable on one date, or the one a Recording captured, its times
measured off the footage. Driving *is* running a Service; there is no unscored mode.
_Avoid_: mission, scenario, level, session

**Call**:
A station where a Service stops, with its arrival and departure. A station it runs
through is passed, not called at.
_Avoid_: stop (that is the act of coming to a stand, which is scored)

**Run**:
A Service, or part of one, driven forwards from end to end. A train that changes ends on
the way has two: the second starts from the other cab, takes over the clock the first
came in at, and both are debriefed as the one Service they are.
_Avoid_: leg (that is the way from one Call to the next)

**Assumed**:
Worked out or chosen, because no source says: which Unit of two sister series runs a
Service, how many are coupled, a speed limit the map lacks. Always said to the Player,
and never scored.
_Avoid_: default, fallback

**Limit ahead**:
The next speed limit lower than the one in force, told to the Player with the metres to it
and with when braking has to begin.
_Avoid_: speed warning, target speed

**Stop band**:
The ±3 m zone centred on a stop's marker, inside which coming to rest commits the
stop and scores it in centimetres.
_Avoid_: stop zone, tolerance, target

**Scorecard**:
The verdict a Service produces once it is brought home: per-station table, four
axes (punctuality, stopping accuracy, safety and comfort), penalties, letter grade. Presented as the **Service debrief**.
_Avoid_: results, report card; never "driver's debrief" — the Player is not the
Driver

**Loss**:
What one thing on a drive cost, in points of the total, put down to the station where it
arose or to the way there. All of them together are what is missing from 100.
_Avoid_: deduction, mistake; penalty (that is a loss of safety alone)

**Service runner**:
The pure state machine that is the whole gameplay layer: the Player's world per
tick in, the current objective, scoring events and engine commands out.
_Avoid_: game manager, controller, scorer

**Safety device**:
The vigilance equipment a Unit really carries, watching for an absent Driver at
its own sourced cadence. Every control input satisfies it; an unanswered alert
brakes the train.
_Avoid_: nag, watchdog, alarm

**Train protection**:
The equipment that knows the speed limit and brakes a train that is too fast: Convel, on most of
the Network. It works only where the Unit and the line both have it.
_Avoid_: safety device (that one watches the Driver), ATP, speed control

**By hand, automatic**:
Who does what a Driver does: the Player, as at first, or the game. The Player chooses it for each
procedure, so far for train protection and for the safety device. Automatic brings no points, and a
brake that the train put in costs the same.
_Avoid_: assist, realism level, difficulty

### The menu

**Home**:
The first screen: four words in the dark, until the light comes up over a train somewhere in
the country that leaves its platform soon. It is another at each visit.
_Avoid_: splash, start page

**Drive**:
Where the Player chooses a Service of the timetable: a station, and what leaves it next, by
the clock there. "A drive" is what comes of it.
_Avoid_: departures, departure board

**Watch**:
The trains of a railway where its timetable has them at a moment, on the map or from beside
one of them. The game knows no live positions, and says so.
_Avoid_: live map, tracking

**Cab ride**:
A Route, as the menu offers it.
_Avoid_: film, video

**Depot**:
Every Unit side by side, to one scale; and one of them where its next Service begins, to
walk round and to sit in.
_Avoid_: garage, collection; it is no train picker (Authentic pairing)

**Settings**:
One sheet of the few things worth choosing, over any screen of the menu and over a drive, which
waits meanwhile.
_Avoid_: options, preferences

**Way in**:
What is seen between the choice in the menu and the cab, while the drive loads: the camera
goes along the platform to the cab's window and in, or down the map to where the train stands.
_Avoid_: loading screen

**Backdrop**:
A train in the Built world behind the menu's words, by the light of the hour.
_Avoid_: background, video

### The line shared with other trains

**Traffic**:
Every other train of the timetable, run on its path to its booked times around the
Player. CP's passenger trains only: freight and other companies' trains are in no
timetable the game has.
_Avoid_: NPCs, AI trains

**Main signal**:
A signal that can order a stop: a **home** signal before a station or junction, a
**starting** signal at the end of a station track, a **block** signal in between.
_Avoid_: semaphore, light

**Distant signal**:
A signal that only tells what the next main signal shows, and never orders a stop
itself (*sinal avançado*).
_Avoid_: warning light, pre-signal

**Aspect**:
What a signal shows: red, yellow, double yellow or green; on the Cascais line orange, which
can flash. What each orders the Driver to do is in `docs/signalling.md`.
_Avoid_: colour, state

**At sight**:
Running so that the train can stop within the track that is seen, and at 30 km/h at most
(*marcha à vista*). A block signal at danger lets a train go on so, once it has stood there.
_Avoid_: walking pace, caution (that is what a yellow signal orders)

**Home board**:
The home signal of the Vouga line: a white square with a red chevron, which never changes.
Trains go in past it at sight.
_Avoid_: stop board

**Block**:
The track from one main signal to the next. One train at a time.
_Avoid_: section (that is a piece of the network's track), segment (the Player's)

**Block system**:
How trains are kept apart on a stretch of line, as the infrastructure manager
publishes it: automatic, automatic with distants, interposed, telephone, simplified.
_Avoid_: signalling type

**Assumed signal**:
One that no source has, placed by rule and marked as such in the data.
_Avoid_: fake signal, generated signal

**Order to go**:
Leave to enter the next stretch of line, given by a person where no signal gives it: by
telephone or to the train. The game tells it on the screen.
_Avoid_: departure signal, permission

**Passing loop**:
A second track through a station, where a train can be sent so that another gets by.
_Avoid_: siding (a track where trains are left)

**Crossing**:
Two opposing trains passing each other on a single line, at a passing loop. The
timetable says where; a very late train moves it.
_Avoid_: meet; level crossing is always called that in full

**Signal passed at danger**:
Running past a main signal at red, but where that is allowed at sight. The emergency brake goes in, the safety axis
pays, and the train is placed back before the signal.
_Avoid_: running a red light, SPAD (in anything the Player reads)

### The built world

**Network**:
The country's railway as one set of real track, from open map and survey data, in square
pieces. Every Service of the timetable is a path over it.
_Avoid_: map, graph

**Country**:
Whose trains, timetable, clocks and signs a drive goes by. Each has a Network and a Scenery of its own;
Portugal's are the game's first, and an address that names no country means it.
_Avoid_: region, map, world

**Scenery**:
The land along the Network and what stands on it: ground, water, houses, woods, roads.
Where things are is sourced; what they look like is generic.
_Avoid_: environment (that is what is heard), decoration

**Land use**:
What a piece of land is by the national map of it: a vineyard, an olive grove, a pine wood. It
decides which plants stand there. Where each one stands, and its shape, is generic.
_Avoid_: biome, vegetation type; "cover" is what the open map or a satellite has

**Season**:
What the date of the drive makes of plants and fields: bare vines in winter, straw in summer.
It goes by the month and is assumed: every year is like any other.
_Avoid_: weather (there is none)

**Built world**:
What is seen from the cab where there is no Recording, or in place of it where the Player
asks: Network and Scenery, in the light of the Service's own date and time.
_Avoid_: simulation, 3D mode, graphics

### The real railway

**Driver**:
The *person* who really drives: on a filmed Route, the one whose run the Recording captured. The Player's
deviation from the Driver's speed is what creates the warp.
_Avoid_: operator (that's the company), maquinista

**Operator**:
The railway *company* that runs the service (e.g., CP – Comboios de Portugal).
_Avoid_: company, agency, driver

**Line**:
A named physical railway line (e.g., Linha de Cintura). A Route may traverse
several Lines, and so may a Service. In `lines.yaml` the same word names the corridor that
groups the Services recorded over it. All else that is said of a Route comes from its own
`meta.json` (ADR-0010 D8).
_Avoid_: route (that's the product offering), track

**Unit**:
The train vehicle that runs a Service: the one its Recording was filmed from, or the one
the railway gives it in the timetable (e.g., 2× UQE 2300 EMU).
_Avoid_: rolling stock, consist, train
