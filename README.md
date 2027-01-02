# 沿線 ENSEN — train sim from real cab footage

Drive real rail lines from their actual cab-ride Recordings: your inertial
driving sets a position along the Route, and the matching real frame is shown —
the **free-driving warp** (drive slower or faster than the original Driver and
the footage runs slow-motion or fast-forward, never `playbackRate`). Product
framing in `PRODUCT.md`; vocabulary in `CONTEXT.md`.

**Drive** opens the rest of the railway: every CP passenger train in the published
timetable, driven over the real national track in the unit that runs it, against CP's own
times. No film is needed. The world outside is made from open map and survey data as the
train moves, in the light of that date and hour. `docs/adr/0011` has the reasons.

Four Routes are ingested: Campolide→Alverca and Alcântara→Castanheira (CP,
Lisbon), St. Moritz→Tirano (RhB Bernina), Minami-Ōtari→Itoigawa (JR West Ōito).

## The menu

Four words, over a train that leaves its platform soon somewhere in the country, another one at
each visit, in the light of the hour:

- **Drive**: type a station or point at one on the map, and choose from what leaves it next. The
  way of the chosen train lights up.
- **Watch**: the trains of Portugal, or of the first line in Japan, where the timetable has them now or
  at another hour of the day. Follow one on the map, go along beside it, or get in. There are no live positions.
- **Cab rides**: the filmed Routes.
- **Depot**: all trains side by side, to one scale. Walk round one at its platform, by day and by
  night, and sit in its cab.

`↑` `↓` choose, `Enter` goes on, `Esc` goes back; the foot of each screen names its other keys, and
a pointer does all of it as well. `Space` on the first screen drives the train in the picture. The
music is made in code: each departure of the day is a note, the further north the higher, and `M`
turns it off. **About** names the keys of the cab and everybody whose data and pictures are seen.

**Settings**, in the foot of every screen, or `S` (in Drive, where letters type a station, by pointer or `Tab`):
the volume of everything that sounds, whether the display is shown while driving, and whether train protection and
vigilance are answered by hand, as they are at first, or by the game. `↑` `↓` choose, `←` `→` change. The same sheet comes over
a drive, which waits meanwhile. All of it is kept for the next visit.

On the dev server `?at=2026-12-30T18:35:00Z` sets the menu's clock.

## Run

Needs Node 24+, pnpm and Chrome. The Python tools (`pnpm timetable`, `pnpm
telemetry:check`, `pnpm route:gate`) also need [uv](https://docs.astral.sh/uv/)
(`brew install uv`) — they run in the project env it makes from `pyproject.toml`.
WebCodecs playback needs `fetch` and a
Range-capable server for instant seeks; Vite's dev server serves true byte ranges
(probed against a 2.3 GB Recording — ADR-0010 D1), so this is all of it:

```bash
pnpm install
pnpm dev                               # http://localhost:5173
```

CP's timetable is downloaded by hand: open <https://publico.cp.pt/gtfs/gtfs.zip> in a
browser, then run `pnpm timetable ~/Downloads/gtfs.zip`. It is kept in `timetable/`
(not committed), and the command says which train runs each Service. Its Python deps
(`pyyaml`, `jsonschema`) are declared in `pyproject.toml` and `uv.lock`: `uv run` makes
the env on first use, so there is nothing to install by hand. Drive, Watch and the Depot's platforms go by it.
Without it they say so, and the cab rides work.

A drive has an address of its own: `route.html?service=<number>&date=<date>` (with `country=japan` before it for a train there), or
`route.html?route=<id>` for a cab ride, with `&from=` and `&to=`, names of stations, for a stretch of it. The track comes from `network/`. The land,
houses and woods come from `scenery/`, which is not committed (see The national network for
how to make it): without it the train still drives, over bare ground level with the track. `pnpm build:online` makes a
copy that can do all this from any server: see The game online.

`tools/serve.py 8137` remains as a standalone Range-capable fallback, out of the
dev path.

**Driving controls:** `↑`/`↓` notch (Power 4 … Coast … Brake 4 … **EB**, one
position below full service brake, 10 s release lockout) · `Space` coast ·
`Enter` confirm (the departure check, the 600 m approach, and whatever your
Unit's own safety device asks), and take back a brake that Convel put in, where the settings do not leave these two to the game · `T` the timetable, on the desk where the cab has a
place for it, and up again · `H` horn · `M` mute · `V` hides the display, and brings it back: hidden, it says only what cannot wait · `S` settings · `P` pause (freezes clock and physics together), and then `G` to go on from another stop of the train · `C` the next view of
the train, with shift the one before, where the Unit has a 3D model · `F` the film or the built world, where there are both · `I` what is assumed on this drive and whose data it is ·
`K` these keys · `R` restart the service (asks
first) · `D` debug · `Esc` closes what is open, the timetable, the keys or the pause; with nothing
open it ends the drive (asks first), back to where in the menu one came from, and records nothing. The views are **Behind**, **Ahead**, **Curb** (by the line, while the train
goes past), **Above** and **Driver**; the camera flies from one to the next, and by itself goes
over to the side where nothing hides the train. In a long tunnel it goes along inside before the
train, and only Ahead and Driver are to be had there. From outside, drag or
`←`/`→` rotates, and scroll or `+`/`-` zooms. The same controls look around
the cab where it is modelled in 3D; without WebGL it falls back to the flat HUD.

`F`, or the button at the lower right, changes what the windscreen shows while the
train is driven, and nothing else. On Campolide → Alverca it puts the national network's track
and land in place of the film, and from then on around the outside view too. On a train of the
timetable that runs on the very track that film was shot on (163 trains on a working day, most
between Sete Rios and Braço de Prata or from Oriente to Alverca), it puts the film in place of
the built world; the button shows when. The film is then a view only: its signals and trains do
not count. Where its train took another track, the built world comes back by itself. At the
timed platforms the two views are at most 14 m apart; between them half of the switches seen in
the film come within 18 m of where the map has one. The first change takes a second or two, the
next ones a frame or two.

A Unit with a 3D model can also be driven without its Recording: the Route opens
in the outside view instead.

Where a Route has a `track.json` (Campolide → Alverca so far), the outside view runs
on the real tracks, switches and platforms, at their real heights, over the real lie of
the land. Rail heights across bridges and through tunnels are carried over from either
side. Grass, masts, station furniture and the look of the bridges are generic; buildings,
signals and roads are not there. Without one, the train runs on plain, straight, level
track. The train feels the gradients where the film lies on the national network
(Campolide → Alverca so far). On every other Route it drives as if on the level.

On a train of the timetable gradients are felt, and shown with a line of the next 2 km;
posted limits are scored, and where the map has no limit an assumed one is shown and not scored. The next lower limit is shown ahead, with
the metres to it and when to brake, and its boards stand beside the track. Where the train and the line both have Convel, it
sounds from 5 km/h over the limit and brakes at 10 over; once the speed is right, `Enter` takes the brake back, or it comes off by itself if that is set to automatic. Everywhere else
the game puts the emergency brake in, at 20 over or after 5 s. A train that changes ends on the way
is driven as two runs and debriefed once.

Driving a Route **is** running its real scheduled service, always scored: a task
panel states the current duty, a wall clock runs 1:1 against the measured
timetable, stops commit inside a ±3 m band scored in centimetres, and the run
ends in a Service debrief: the grade, what is left of each of the four axes, punctuality, stopping accuracy, safety and comfort, over the
stations where the rest went, why it went and what to do about it, and what can be
driven from there next.
Operational ritual is scored too, and the safety equipment is the real Unit's —
the KiHa 120's EB装置, the UQEs' homem-morto, the Allegra's Sicherheitssteuerung,
each at its own sourced cadence. They all watch for an absent Driver, so keeping
the handle moving keeps them quiet; leave the cab to itself and the brake goes in.
A long Route can be taken up part-way, by `&from=` in its address. Out of a pause one can go on from
another stop of the same train, chosen on a line of its stops: that is a new drive, with a score of its own.
Rules and rationale: `docs/adr/0009-gameplay-scored-service-runs.md`.

Heavy media (`*.mp4`) is gitignored — reconstitute per
`docs/media-reconstitution.md`.

## The national network

```bash
python3 tools/network.py --osm /tmp/portugal.json --feed /tmp/gtfs.zip --tiles /tmp/tiles   # about a minute, plus 0.6 GB of tiles the first time
python3 tools/network_line.py cais-do-sodre-cascais --unit cp-ute-3150 --coupled 2 --tiles /tmp/tiles
```

A new build numbers the sections anew, and all that is derived from them has to be made again. It is needed when the
timetable has a stopping pattern without a path: its trains cannot be driven. In this order, with a Python that has what the land
needs (below):

```bash
python3 tools/network.py --osm /tmp/portugal.json --feed timetable/gtfs.zip --tiles /tmp/tiles
python3 tools/network_depth.py          # sinks long tunnels; reads the land over them from scenery/, which may be of the build before
python3 tools/network_clearance.py      # parts tracks that cross
python3 tools/scenery.py …              # as below: the ground follows the rails
python3 tools/film_way.py campolide-alverca     # finds the film's track again, without the film
python3 tools/signals.py
node tools/tunnels.ts /tmp/portugal.json        # the map that network.py read does for these two
node tools/bridges.ts /tmp/portugal.json
node tools/roads.ts /tmp/roads
python3 tools/menu_map.py /tmp/menu-map track
pnpm costs                              # the land's are for one scenery/ alone
```

`tools/rock.py` and `tools/plants.py` have to run again only when track comes into squares that had none. `scenery/` belongs to
one build of `network/`: change both together.

The first line of the build's report is how many of CP's stopping patterns pass every
check. `network/` is a database derived from OpenStreetMap and is available under the
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Wherever it is shown it needs
the credits in `network/index.json`: © OpenStreetMap contributors, Direção-Geral do
Território, and, where the national survey is not finished, Copernicus GLO-30 and Spain's IGN.

### The land beside it

```bash
uv venv /tmp/scenery && VIRTUAL_ENV=/tmp/scenery uv pip install numpy pillow pyyaml shapely osmium pyarrow
/tmp/scenery/bin/python tools/scenery.py --map /tmp/corridor.osm.pbf --buildings /tmp/eubucco --cover /tmp/worldcover --tiles /tmp/tiles --keep /tmp/keep
/tmp/scenery/bin/python tools/scenery_line.py line-net-cais-do-sodre-cascais --ground
```

The first command makes `scenery/`: the ground, water, buildings, trees, fields, roads,
bridges and walls along all of `network/`, in the same squares. It is not committed. What is
missing is downloaded first, about 2.5 GB. It ends with a report, kept in `scenery/report.txt`:
totals, sizes, what is guessed or coarse, and what was dropped and why. The second puts the
scenery beside a line already exported by `tools/network_line.py`; `--ground` also lays the
line's ground from it, in place of terrain tiles.

Besides numpy and pillow, these tools need `shapely`, `osmium` (it reads the map extract)
and `pyarrow` (it reads the building files).

The map extract is cut by [SliceOSM](https://slice.openstreetmap.us). Buildings that the map
lacks come from [EUBUCCO v0.2](https://eubucco.com): they are Microsoft's footprints. Where
the map leaves open ground blank, [ESA WorldCover](https://esa-worldcover.org) (CC BY 4.0) says
whether it is wood, scrub, field or grass.
`scenery/` is a database derived from OpenStreetMap and EUBUCCO and is available under the
ODbL 1.0. Wherever it is shown it needs the credits in `scenery/index.json`.

What grows there is on Portugal's own land-use map, the
[Carta de Uso e Ocupação do Solo 2023](https://www.dgterritorio.gov.pt/dados-abertos) of the
Direção-Geral do Território (CC BY 4.0): vineyards, olive groves, cork oaks, pines and twenty
more kinds. `network/plants/` is made from it, and is committed. Making it again takes 900 MB
of download the first time:

```bash
python3 tools/plants.py /tmp/cos
```

It is changed in that it is cut into cells of 25 m near the track and 50 m as far as hills are
seen. Wherever it is shown it needs the credit in `network/plants.json`.

### Another country

A trial: JR West's Ōito Line in Japan, Minami-Otari to Itoigawa. In the menu it is in **Watch**, and in
**Drive** by typing one of its stations, as Itoigawa or 糸魚川, and its train, the KiHa 120, stands in the
**Depot**. The land is bare. Its signals and signs are Japan's: `docs/signalling-japan.md`. `docs/adr/0015`
says how a country is added.

```bash
uv run --group japan python tools/japan.py network --osm /tmp/oito.json --tiles /tmp/gsi     # two minutes the first time, for 35 MB of elevation tiles
uv run --group japan python tools/japan.py ground --tiles /tmp/gsi --keep /tmp/keep     # some minutes the first time, for more of them
uv run --group japan python tools/japan.py signals --tiles /tmp/gsi     # the signals and signs alone, after a change in line.yaml
uv run --group japan python tools/japan.py timetable
```

`countries/japan/network/` is committed (0.1 MB); it is derived from OpenStreetMap and available under
the ODbL 1.0. `countries/japan/scenery/` is not (5 MB), and without it the train drives over bare
ground level with the track. Heights are from the elevation tiles of the
[Geospatial Information Authority of Japan](https://maps.gsi.go.jp/development/ichiran.html) (Public
Data License 1.0), worked on. What the map lacks is in `countries/japan/line.yaml`, by hand, with its sources.

The times are our own reading of a train diagram that Nagano Prefecture published in April 2026
([page 8](https://www.pref.nagano.lg.jp/kotsu/oitosen/documents/03siryou1.pdf)): `countries/japan/diagram.yaml`.
It has every train at three stations, to a few minutes; the last command works out the others and writes
`countries/japan/timetable/timetable.json`, which is committed. JR West's own pages forbid copying their
times, and nothing of them is used.

## Test

```bash
pnpm test            # Vitest: everything that can be told without a browser
pnpm costs           # writes what cabs, trains, line and land take to draw today into tests/costs.txt, which pnpm test holds them to
pnpm typecheck       # tsc --noEmit at strict — Vite does NOT type-check
pnpm schema:check    # every content file against schemas/ + its invariants
pnpm drive:all       # an autopilot drives every train path in CP's timetable; half a minute
pnpm traffic:day     # every train of a day at once, watched for two in one block; half a minute
pnpm drive:late      # what a late or early Player does to the other trains; two minutes
pnpm drive:browser   # the same autopilot on the real page: its stops must be the same ones
pnpm menu:browser    # every screen of the menu by its keys, how long each key waits, and two drives
pnpm menu:views      # how much is seen of the trains behind the menu's words, all over the country
pnpm world:all       # builds the world along every path, and looks for anything in a train's way
pnpm stations:all    # looks at every station's platforms, roofs and track for what cannot be so
```

`pnpm drive:all --country japan` and `pnpm traffic:day --country japan` do the same for Japan's trains.

The test of the scenery's builder needs `shapely`. Where `python3` lacks it, that test is
skipped: name a Python that has it in `SCENERY_PYTHON`.

Gameplay logic is tested at one seam — the Service runner — with scripted drive
traces: clock / position / velocity / notch go in, emitted events, engine
commands and the final scorecard come out. `tests/route-packages.test.ts` drives
the real Route packages headless through the engine's own arithmetic, so a bad
schedule anchor or stop table fails here rather than in the browser.
`tests/spot-checks.test.ts` pins every Route's integrated distance to the
pre-migration baseline, exactly.

`pnpm drive:all` needs `timetable/` (see above). Its first line is how many of CP's 262
stopping patterns were driven from end to end, each in its own train, through the real
physics and the real Service runner; then come the failures, and the legs that no driving
can keep to CP's time, which point at a wrong limit, path or train. It exits with 1 if any
pattern fails. Name paths from `network/paths.json` to drive only those. With `--traffic` it
drives one train of each among all the others and their signals, which takes about three
minutes. With `--screen` the driver has the speed limits off the screen alone, and the system
must never brake. The other two commands need `timetable/` as well. What the signals mean and where
they stand is in `docs/signalling.md`, and for Japan in `docs/signalling-japan.md`.

`pnpm drive:browser` needs `pnpm dev` running, Chrome, and `timetable/`. It drives five
trains of different kinds from end to end among the others, many times faster than real time; name others as
`19221/2026-12-28`, or `19221/2026-12-28/Oeiras/Cascais` for a stretch, or a filmed Route by its
id. `--change 7 --speed 1` also changes between the film and the built world every seven
seconds, which must not change a stop or the score. `--shots DIR` keeps
pictures on the way. `pnpm world:all` needs `scenery/` and `timetable/`, takes some
minutes on all but three of the computer's cores, and says how far it is.

`pnpm menu:browser` and `pnpm menu:views` need `pnpm dev` running and Chrome, and like the menu
`timetable/` and `scenery/`. The first fails where a key waits longer than 50 ms for its picture, so
let nothing else run beside it; `--firefox` does the same in Firefox. The second takes some minutes.
`node tests/menu-map.ts` looks whether the map holds together while it moves.

To see whether a change shows, `node tests/compare.ts <dir> --port 5173` takes pictures of
the same places in your version and in the one on `main`, compares them by number, and puts
what differs on a sheet; `node tests/pictures.ts` takes them of any place. Both are in
`docs/agents/checking.md`. `node tests/frame-times.ts 19221/2026-12-30 --url A,B` times the same
drive in two versions by turns. `node
tests/water-browser.ts` checks that water flows with every picture, and stands while the
game is paused.

Two things no headless test can reach: the decoded IMAGE (verified frame-exact
against ffmpeg with `tools/spot_check.py` — ADR-0010 D5) and what the sound is LIKE,
which takes an ear. What can be measured of it is: `pnpm test` has what it must and must
not do, and `pnpm sound:check` runs every train over the same course and says how loud it
is, whether it clips or clicks, and what it costs (`--set` brings them all to one
loudness). `http://localhost:5173/sound.html` plays that course with any train, from the
cab or beside the track, and is on the dev server only.

## The game online

```bash
pnpm build:online                      # the whole game in dist/online/, in some ten seconds
npx wrangler dev                       # serves that folder on this computer as Cloudflare would: no account needed
pnpm online:browser                    # walks through it in Chrome, and counts what it fetches; --firefox
```

`dist/online/` is the game as plain files, for Cloudflare Workers static assets: no Worker script, so nothing to
pay for. `tools/build-online.ts` puts there what Vite makes and exactly the content that the page asks for. It stops
where `scenery/` or the timetable is missing, and where a file is too large. Films are left out: **Cab rides** says so.
`pnpm test` checks its list against the addresses in the code. `wrangler.jsonc`, `_headers` and `_redirects` say how
the files are served: at their own names, a missing one as a 404, and only `built/`, whose names have a hash, is kept without asking, for a day:
a wrong 404 that a browser was given while a new version went out is kept as long.

**About** says which version it is, by the commit it was built from: its day and the beginning of its hash, "with changes"
where files were changed and not committed. `version.json` says the same of a site. There is no number to keep.

**A page that is open while a new version goes live** keeps its old code and gets new data from then on. Parts of the code
that it has not loaded yet are gone. A drive started from the menu then opens in a page of its own, with the new
code; other screens say that they could not be read, or stay as they are, until the page is loaded again. A drive that is under way goes on, but
its debrief is only loaded on the way to the last station, and may not come. If the network was built anew its sections have other numbers, and the land ahead may fail to come or not fit; loading the page again mends that.

**Every push to `main` goes online** at <https://ensen.mrfyda.workers.dev>, if the tests pass: `.github/workflows/online.yml`.

`scenery/` and the timetable are not in git. They lie as one archive on a [release](https://github.com/mrfyda/ensen/releases), and
`data.json` names the one that goes with a commit:

```bash
pnpm data:fetch --replace              # puts both here as this commit needs them, in place of those that are here
pnpm data:pack 2027-01-02              # packs those that are here, names them in data.json, and says how to publish them
```

After a new network, land or timetable: pack, publish the release, and push `data.json` in the same commit as `network/`.

## Where things live

| What | Where |
|---|---|
| Product: audience, positioning, principles | `PRODUCT.md` |
| Decision history with full rationale | `docs/adr/` |
| Domain glossary | `CONTEXT.md` |
| Work (issues, specs) | GitHub Issues on `mrfyda/ensen` — config in `AGENTS.md` |
| Reference reports (sourcing, line speeds, media, telemetry accuracy) | `docs/` |
| Simulation — no browser API, what the suite drives | `src/engine/` (`engine-coordinate.ts`, `service-runner.ts`, `losses.ts`, `train-physics.ts`, `autopilot.ts`) |
| Content loaders + validation | `src/content/` (`route-package.ts`, `trains.ts`, `lines-catalogue.ts`, `timetable.ts`, `content-invariants.ts`); `timetabled-service.ts` turns one train on one date into a Service to drive |
| Media decode | `src/media/webcodec-source.ts` |
| The sound: worked out, no recordings, heard from where the picture is taken | `src/media/sound/` (ADR-0012); what the page sees of it is `train-sound.ts`, and where the listener is, `src/route/listener.ts` |
| The drive page (boot, rAF loop, input, canvas) | `src/route/` — entry `route.html`; what it drives is `drive.ts`, made by `filmed-drive.ts` or `timetabled-drive.ts` |
| The Service debrief: what each thing cost and where; what is said of it; the screen, which is one of the menu's; what to drive next | `src/engine/losses.ts`; `src/route/debrief-words.ts`, `debrief.ts`, `what-now.ts` (ADR-0009, ADR-0014) |
| The display while driving: where its parts are, what they say, and both on the page; the timetable on paper and on the screen | `src/route/hud-layout.ts`, `hud-words.ts`, `service-hud.ts`; `timetable-card.ts` (ADR-0013) |
| The way into the cab: how far a drive is from its start, and what is seen of the wait | `src/route/start-steps.ts`, `way-in.ts`, `waiting.ts`, `glide.ts` |
| The world outside: the train and cameras; the world of one line, or of the Network as it is driven; light | `src/route/outside-view.ts`; `route-world.ts`, `network-world.ts` (opened by `built-world.ts`); `route-light.ts`, `daylight.ts` |
| How that world is made, in workers (`world-makers.ts`): track near the train, tunnels, wires, land, houses | `src/route/world-builder.ts` and what it uses: `near-track.ts`, `bores.ts`, `overhead-line.ts`, `world-parts.ts`, `land*.ts` |
| Plants: where each stands, what the time of year makes of them and of the land, their shapes, and how they are drawn | `src/route/growth.ts` (from `land-use.ts`), `season.ts`, `plant-kinds.ts` and `plant-shapes.ts`, `plant-look.ts` |
| 3D models: a Unit's exterior, named by id from its profile, and the cab its HUD skin brings | `src/unit-models/` |
| The menu (ADR-0014): which screen is on and what its keys do; the screens; what is behind them; the drive opened in its page | `src/shell/` — entry `index.html`: `shell.ts`, `keys.ts`, `addresses.ts`; `home.ts`, `drive-from.ts`, `watch.ts` and `beside.ts`, `depot.ts`, `cab-rides.ts`; `to-the-cab.ts` |
| The train behind the menu's words, in a worker, and where its camera stands | `behind.ts` → `backdrop.ts` → `backdrop-worker.ts`; `looks.ts`, `vantage.ts`, all in `src/shell/` |
| The menu's map, in a worker: the globe, the land, the tracks and the trains on them | `src/shell/map.ts` → `map-worker.ts`; `tools/menu_map.py` (needs numpy and Pillow) → `assets/map/`, its sources named in `credits.json` |
| The trains of the Depot from their side, and what is said of them | `tools/depot-pictures.ts` (needs `pnpm dev` running) → `assets/menu/depot/` |
| The settings: what is kept of them; the sheet, which is the same in the menu and over a drive | `src/shell/settings.ts`; `settings-sheet.ts`, put over a drive by `src/route/settings-over.ts` |
| The menu's music | `src/shell/tune.ts` (which notes), `music.ts` (their sound) |
| Cab HUD skins (code, named by id from data) | `src/hud-skins/<id>.ts` (ADR-0010 D4) |
| Content shape (the source of truth) | `schemas/*.schema.json` → generated `schemas/types.d.ts` |
| Tests | `tests/` (`pnpm test`) |
| Route packages | `routes/<id>/` (ADR-0004) |
| A Route's real track plan, for the outside view: authored hints → generated plan | `routes/<id>/track.yaml` → `tools/track_osm.py` → `track.json` (tracks © OpenStreetMap contributors, ODbL; heights Direção-Geral do Território via Mapterhorn, CC BY 4.0) |
| The national network: every CP stopping pattern as a path over real track, in 10 km squares | `tools/network.py` → `network/` (`report.txt` says what is guessed or coarse); one path as a line to drive today: `tools/network_line.py` |
| What the game is told of a country, and the others' files; Japan's network | `src/content/countries.ts`, `countries/<id>/`; `tools/japan.py` → `countries/japan/` (ADR-0015) |
| Speed limits that the map has wrong, with sources | `network/limit-corrections.yaml` |
| Where on that network a film was shot, moment by moment: which trains can show it, and which frame | `tools/film_lineup.py`, then `tools/film_way.py` → `network/films.json`; read by `src/content/film-way.ts`, changed to and from in `src/route/windscreen.ts` |
| The signals of that network, and the other trains between them | `tools/signals.py` → `network/signals.json` (`signals.txt` counts what is mapped and assumed); `src/engine/interlocking.ts`, `src/engine/traffic.ts`; drawn by `src/route/living.ts`; the rules, the looks and their sources: `docs/signalling.md`, and for Japan `docs/signalling-japan.md` |
| What track, platforms, houses, walls, earth and rock are made of | `tools/surfaces.py` (needs numpy and Pillow) → `assets/surfaces/`: made from photographs free of rights, named in its `credits.json`; laid out in metres after photos of Portuguese stations |
| What rock the line runs through, which decides how its cuttings and walls look | `tools/rock.py` → `network/rock.json`, from geological maps that [Macrostrat](https://macrostrat.org) serves (CC BY 4.0); where they know of none it is taken for earth |
| What each bridge of the railway is built of | `tools/bridges.ts` → `network/bridges.json`: by photographs for the great ones (`network/bridges.yaml`, by hand, each with its source), by the map's tags for a few, and assumed by age, length and height for the rest; the file says which |
| Canopies over platforms that are not of steel | `network/canopies.json`, by hand, each with the photograph it is known from; all others are assumed to be of steel |
| Roads, level crossings, car parks, guard rails and fences near the track | `tools/roads.ts` → `network/roads.json` and `network/roads/`: from the map, with every road's height worked out from `scenery/` and `network/`, so it has to run again after either changes. Widths, pavements, surfaces and rails the map does not tell are assumed by rule |
| What each tunnel of the railway is lined with, and whether it has lamps | `tools/tunnels.ts` → `network/tunnels.json`: by photographs and descriptions for a few (`network/tunnels.yaml`, by hand, each with its source), and assumed by age, length and rock for the rest; the file says which |
| What grows beside the railway, by the national land-use map | `tools/plants.py` (needs numpy and Pillow) → `network/plants.json` and `network/plants/` |
| The leaves, twigs and vines that plants are made of, for each season | `blender/plants/sprays.py` → `assets/plants/`; their shapes and colours are assumed |
| The clouds | `tools/skies.py` (needs numpy and Pillow) → `assets/skies/`: taken out of photographs free of rights, named in its `credits.json`. The date and place choose one of six kinds of sky (`src/route/skies.ts`) |
| The land and everything on it along the network → generated, not committed | `tools/scenery.py` → `scenery/` (`report.txt` says what is guessed, coarse or dropped), drawn as a train moves; beside one exported line: `tools/scenery_line.py` |
| Train profiles (physics + where the axles are + what it sounds like + cab HUD skin id) | `trains/<id>/profile.yaml` (ADR-0007) |
| CP's timetable: every train, its calls and times → generated, not committed | `tools/cp_timetable.py` → `timetable/timetable.json` (accents in station names © OpenStreetMap contributors, ODbL) |
| Which train runs each Service, with sources | `trains/assignments.yaml` |
| The filmed Routes, in the order Cab rides shows them | `lines.yaml` (ADR-0010 D8) |
