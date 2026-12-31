# A country is a folder, an entry and a tool

**Status: proposed** (ensen#34, a trial with one line). It widens ADR-0011: one railway, but not of
one country only.

The game was made for Portugal, and much of that was habit and not said anywhere: the clock, the map
grid, the gauge, whose timetable, whose signals. The trial takes in JR West's Ōito Line, Minami-Otari
to Itoigawa, by the same code.

## What a country is

1. **A folder** with the same kinds of files as Portugal's: `countries/<id>/network/`, `scenery/`,
   `timetable/`. Portugal's folder is the root of the repo, so that none of its files moves. What the
   network can do without (rock, bridges, tunnels, canopies, plants, roads) may be missing, and the
   world is made without it.
2. **An entry** in `src/content/countries.ts`: its folder, its place on the globe, the names and colours
   of its categories of train, what its clocks are called, what its trains go by, what the game does not
   have of it yet, what its timetable leaves out, whose limit boards stand there, credits. No other code
   asks which country it is, but where Portugal is the one that is meant when none is named: in an
   address, on the first screen and in the Depot.
3. **A tool** that says to `tools/network.py` what is true of the country (`Country`: grid, usual gauge,
   operator, survey, platform height, source of the limits) and brings the map and the timetable into
   the shape it reads. Japan's is `tools/japan.py`; what the map lacks is by hand in
   `countries/japan/line.yaml`, each figure with its source.

An address names the country: `route.html?country=japan&service=427&date=2027-01-12`. Without a
country it is Portugal, so every address that there was still holds. The menu's are the same way:
`#drive/japan/itoigawa`, `#watch/japan/427/2027-01-12`.

## In the menu

Every country with an entry is in Watch, and its stations can be typed and pointed at in Drive, by
either of their names. Nobody is asked for a country first: who types gets the stations of the country
they are in before the others. A train in the menu knows its railway (`src/shell/railway.ts`), and with
that its clocks and its words. Another country's files are fetched when it is looked at; its timetable,
which is small, when Drive or the globe is opened.

The map finds the land for a country by its stations: the smallest piece in `assets/map/lands.json`
that has them all, and the larger ones it lies on. `tools/menu_map.py` makes, by the same steps as
Portugal's, `track-<id>.json`, the lands, and if the line is to be seen from close by the squares of
`near-<land>.json`.

## Rules

- **What files can say themselves, they say.** A timetable names its time zone, an index its grid and
  whose limits they are, a section its gauge, a block system whether signals are known. So nothing
  has to be passed through the code to the places that need it, and the tests can read a country from
  its files alone.
- **Never another country's signs.** `boards: null` and the block system `unsigned` mean that the game
  does not know a country's signs. Then none is drawn, trains are kept apart all the same, and the
  order to go comes on the screen, which says so.
- **Where signals stand is data, what they look like and order is code.** See below.
- **A Unit may borrow.** `standIn` in a profile names the Unit whose body and cab are shown until its
  own are built. How it runs, sounds and brakes is its own, and the game says what is borrowed.
  A filmed Route does not look at it.
- **What may not be passed on stays out of the repo**, as CP's feed and the Recordings do. JR West's
  timetable pages forbid copies of their times, so none is used: Japan's are our own reading of a train
  diagram that Nagano Prefecture published (`countries/japan/diagram.yaml`). It is off by up to six and
  a half minutes, and the game says on every screen what its trains go by.

## What a country gives for its signals

| | Where | Japan's |
|---|---|---|
| What keeps trains apart, and what the train itself does before a red signal | `block` and `protection` of a system in `network/signals.json`; a new kind is a word in its schema | `special-automatic`, `ats-sw` |
| How far off signals stand, which have a distant one, which lead to a track that ends | `rules` that its tool gives to `tools/signals.py`, from a file by hand with the sources | `signals` in `countries/japan/line.yaml` |
| What else stands beside the track | `signs` in `network/signals.json`, made by its tool; the game adds limits and stopping places from the run | `signs` in `line.yaml` |
| What the signals look like, and which lamps are lit | `headOf` and `litOf` in `signal-forms.ts`, `signal-posts.ts` | as in the ministry's standard |
| What they order | `aspect` in `interlocking.ts`, `speeds` in `traffic.ts` | 45 km/h past yellow |
| What its boards and signs look like | the word in `boards` of its entry, and a file that draws them with `createSigns` of `limit-boards.ts` | `line-signs.ts` |
| The rules, each with its source | a document | `docs/signalling-japan.md` |

The interlocking, the traffic, the panel on the screen and the help before a limit or a signal are the
same for all. A country whose block has one train from station to station needs nothing new there.

## What a third country would need

| | |
|---|---|
| Only data | map extract, stations, platforms, limits, timetable, units' figures; an origin for the grid; credits; the entry |
| Only data, for the menu | the entry; in `tools/menu_map.py` a box for each piece of its land, and squares for close by if they are wanted; if its names are not in Latin letters, the names as written there and `assets/fonts/zen-<id>-500.ttf` and `-700.ttf` with those characters and no others, named in `src/type.css` |
| A few lines of a tool | reading its elevation tiles, if Mapterhorn does not have them; reading its timetable, if it is no GTFS feed |
| Code | its signals and boards, their rules, and its cab signalling; trains and cabs |
| Not tried yet | a grid that spans a country larger than one zone; trains that keep right (`network.py` takes the left of a pair); third rail; so many countries that the stations of all of them are too much to fetch in Drive; Home and the Depot of another country; scenery other than bare ground, whose plants, houses and seasons are Portugal's |

## Alternatives considered

- **A framework of countries with a plug-in each.** Rejected: with two countries nobody knows yet what
  a third would want to change.
- **Portugal in `countries/portugal/` too.** Cleaner to look at, but it moves 1700 files, and every
  tool and test names them.
- **The country's facts in a file that is fetched.** Rejected: every drive would wait for one more
  file, and Portugal's drives are to start as fast as before.
