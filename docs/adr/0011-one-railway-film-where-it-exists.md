# One railway, film where it exists

**Status: accepted** (ensen#20). ADR-0001, 0008 and 0009 still hold for the filmed
Routes, and nothing here has changed how those play.

Every CP passenger train in the published timetable is a Service the Player can drive,
over one national Network, in the Unit that really runs it, against CP's own times. Where
a Recording exists the windscreen can show the real film. The film is a view of the
railway, not a separate game.

## What it amends

- **ADR-0001 (rendering is film only).** The free-driving warp stays what a filmed Route
  is. Everywhere else the windscreen shows a **built world**: real track, real heights,
  real houses, woods and roads, drawn in 3D as the train moves. The reason given for film
  alone was near-zero asset cost for photoreal authenticity. That still holds where a film
  exists, but it made the catalogue grow one Recording at a time. The built world costs no
  assets of a place either: it is made from open map and survey data, and wears a few surfaces
  that serve everywhere (`assets/surfaces/`, made by `tools/surfaces.py`).
- **ADR-0008 (a new Unit needs a Recording).** A Unit becomes playable by having a sourced
  profile and Services that it runs. **Authentic pairing stays, and is wider: the Service
  decides the train, and there is no train picker.** Where no source says which of two
  sister series runs a Service, the likeliest one does, and the game says that it is
  assumed.
- **ADR-0009 (the schedule is measured from the film).** For a train of the timetable the
  schedule is the railway's published one, to the half minute. All scoring rules stay. The
  coverage-gap rule is applied to the map: where no limit is mapped the train is told an
  assumed speed, marked as assumed, and is not scored for it.
- **Three exclusions in ensen#1 are reversed**: time of day, signals that react, and other
  trains (ensen#25).

## Positioning, as PRODUCT.md now has it

> The sim where the railway is the real one: its track, its trains, its timetable. Where a
> cab ride was filmed, the world is that film, and it obeys your driving.

## Rules other documents cite

- **Said-when-assumed rule.** "If it isn't sourced, it isn't shown" is about claims. The
  built world has to show something everywhere, so the rule is split: where a thing *is*
  must be sourced; what it *looks like* is generic, and the game says so on every drive
  (key `I`, the debrief, and the display where it bears on the driving). What nobody maps is left out: no weather, no moon.
  The sky has clouds all the same, as one without looks like no real one: each date and place
  has one of six generic kinds of sky for the whole drive, which is no claim about that day.
  What grows on a piece of land is sourced, from the national land-use map; which plant stands
  where on it, and what the Season makes of it, is generic. Land by the sea that no map names,
  narrow and with water on both sides, is taken for a pier of stone.
  Roads near the track are where the map has them, but no nearer to it than a train leaves
  room for; how high they lie is worked out, and at a level crossing that is as high as the
  rails. A level crossing has the barriers, lights and bells that the map names. How wide a
  road is, its lines, and the forms of what stands beside it are generic where nothing tells,
  and shrubs are cut round every level crossing, so that it is seen.
  Signals are the exception, because trains cannot be kept apart without them: where none
  is mapped they are placed by rule, and the game says how many.
- **Made-as-it-goes rule.** A run can be 632 km, so no world is made in advance for one.
  The browser makes it from the pieces of `network/` and `scenery/` ahead of the train and
  drops it behind. Whatever is worked out must come out the same whichever part of the
  line asks first: a tunnel is worked out whole, and masts stand in rows that two
  neighbouring stretches agree on.
- **The page never works the world out.** Parsing, geometry and pictures are made in
  workers, two for what is near the train and one for the land to the horizon. The page only
  hands finished arrays to the graphics card, less than a megabyte a frame where a piece is
  not larger by itself.
- **The train is the origin.** Everything is drawn relative to its nose. Every built thing
  has a place of its own in double precision, so a train 600 km from its start does not
  shake.
- **Clear-of-the-train rule.** Nothing may stand in the way of a train, whatever the
  sources say: ground is dug from open track and laid over tunnels, and houses, walls and
  bridge ends on the track are left out. `pnpm world:all` looks for exceptions over every
  path in the timetable.

## Alternatives considered

- **A world made in advance for each line** (the prototype: `tools/network_line.py`).
  Rejected: two Services that share track would each carry a copy of it, and there are 246
  stopping patterns. The tool stays, for looking at one line and as the second opinion
  that the browser's tunnels and platforms are tested against.
- **Working tunnels and nearby track out in the network build** as another file. Not
  needed: working out 2 km of it takes at most 0.08 s on the Porto to Pocinho path, off the page.
- **A separate page for the timetable's trains.** Rejected: the controls, the clock, the
  score and the debrief are the same. `drive.ts` says what a drive is made of, and the page
  does not know which kind it has.
- **Refusing a train that has no 3D model.** Rejected: it is driven with the figures for a
  dashboard and the same view ahead.

## Consequences

- `scenery/` (190 MB) and `timetable/` are not committed. Without scenery a train still
  drives, over bare ground level with the track. Without the timetable there are no trains
  to choose, and the page says what is missing.
- Credits are owed for all of it wherever it is seen: OpenStreetMap, Direção-Geral do
  Território (heights, and the land-use map COS 2023, CC BY 4.0), Copernicus and Spain's IGN, EUBUCCO, ESA WorldCover, and CP. The photographs its
  surfaces and clouds are made from are free of rights, and are credited too
  (`assets/surfaces/credits.json`, `assets/skies/credits.json`).
- The rail's height across long bridges is carried over from either side, so the Tagus
  bridge at Lisbon stands far lower than the real one, and on plain piers.
- Where a Recording is lined up with the Network (`network/films.json`), `F` changes the
  windscreen from the film to the built world and back while driving: on the filmed Route all
  the way, and on a train of the timetable for as long as it runs on the very track the film
  was shot on. The one asked for comes up when it is ready to be seen. Only the view changes:
  place, speed, clock, score and signals are the drive's own, and a film's signals and trains
  count for nothing on a train of the timetable. Of the filmed Routes, only Campolide → Alverca
  is lined up so far. A train that a film was made of but whose Route is not (Alcântara-Terra →
  Castanheira) still has two links on its page.
