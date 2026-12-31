// WATCH — the railways of the earth, the trains of one of them where the clock has them, and
// one of those from close by. What has a timetable can be watched; what has a film leads to it.

import { COUNTRIES, PORTUGAL } from "../content/countries.ts";
import { hashOf } from "./addresses.ts";
import { beside } from "./beside.ts";
import { clockAt, isDate } from "./board.ts";
import { stepped } from "./choice.ts";
import { now, SHIFT } from "./clock.ts";
import { dayLine } from "./day-line.ts";
import { attr, need, said } from "./dom.ts";
import { without } from "./drive-from.ts";
import { SAID_IN } from "./keys.ts";
import { List } from "./list.ts";
import { doing, isOut, kindOf, nameOf, nextOut, outAt, takenUpAt } from "./out.ts";
import { countryNamed, keyOf, loadRailway, railwayOf, trainIn, trainsAbout } from "./railway.ts";
import { made } from "./screen.ts";

import type { Country } from "../content/countries.ts";
import type { DayLine } from "./day-line.ts";
import type { Deed } from "./keys.ts";
import type { Moving } from "./map-trains.ts";
import type { Railway, Train } from "./railway.ts";
import type { Ride } from "./rides.ts";
import type { Menu, Screen } from "./screen.ts";

const EARTH = "earth";
/** Where watching was left, as an address has it. */
const KEPT = "ensen-watch", HOUR = 3_600_000, DAY = 24 * HOUR;
const keep = (...place: (string | number)[]) => localStorage.setItem(KEPT, place.join("/"));

/** How far from now the hour is that is looked at (ms), and the train that is chosen. */
let ahead = 0, chosen = "", watched: Country = PORTUGAL;
const clock = () => now() + ahead, live = ({ times }: Country) => (ahead ? `By ${times}, at another hour than now.` : `By ${times}: the game has no live positions.`);

export function watch(menu: Menu, parts: string[]): Screen {
  if (!menu.rail) return without(menu);
  const back = !parts.length;
  if (back) { ahead = 0; parts = (localStorage.getItem(KEPT) ?? EARTH).split("/"); }
  const [name, number, date, view] = parts, land = countryNamed(name);
  if (!land) { keep(EARTH); if (back) menu.stay("watch", EARTH); return earth(menu); }
  const rail = railwayOf(land), train = rail && date && isDate(date) ? trainIn(rail, Number(number), date) : null;
  if (!rail) return without(menu, land);
  // Another country can have another day by now.
  if (land !== watched) [watched, ahead] = [land, 0];
  // Who comes back finds a train that is still on its way, or else its country.
  const goes = train && !train.bus && (!back || isOut(train, now())) ? train : null;
  const place = goes ? [land.id, goes.number, goes.date] : [land.id];
  keep(...place);
  if (back) menu.stay("watch", ...place);
  if (goes) chosen = keyOf(goes);
  if (goes && view) return beside(menu, goes, view, { ahead, tellMap: () => tellMap(menu, rail) });
  return goes ? follow(menu, rail, goes) : country(menu, rail);
}

// ── The earth ────────────────────────────────────────────────────────────
let on = PORTUGAL.id;
/** `own`: the country whose trains can be watched; without one there is only a film. */
interface EarthLand { id: string; name: string; lat: number; lon: number; own: Country | null; films: Ride[] }
function earth(menu: Menu): Screen {
  const root = made(`<section class="column" aria-label="Watch"><p class="facts"></p><p class="go"><button class="start"></button> <button class="second"></button></p></section>`);
  let lands: EarthLand[] = [], rides: Ride[] = [];
  const list = new List("Railways", choose, open), facts = need(".facts", root), go = need<HTMLButtonElement>(".start", root), film = need<HTMLButtonElement>(".second", root);
  root.prepend(list.root);
  /** What stands beside its name: nothing until its timetable is read. */
  const says = ({ own }: EarthLand) => { const rail = own && railwayOf(own); return !own ? "on film" : rail ? howMany(outAt(trainsAbout(rail, clock()), clock()).length) : ""; };

  function fill() {
    const by = new Map(COUNTRIES.map((own): [string, EarthLand] => [own.name, { ...own, own, films: [] }]));
    for (const r of rides) by.set(r.country, { ...by.get(r.country) ?? { id: r.id, name: r.country, ...r.at, own: null }, films: [...by.get(r.country)?.films ?? [], r] });
    lands = [...by.values()];
    list.fill(lands.map((it) => ({ row: `${attr(it.name)}<small>${says(it)}</small>` })), Math.max(0, lands.findIndex(({ id }) => id === on)));
    choose();
  }
  function choose() {
    const { id, own, films } = lands[list.on];
    on = id;
    facts.textContent = own ? `${own.part ? `${own.part}. ` : ""}Every train where it is now, by ${own.times}.` : `There is no timetable of it yet, but a filmed ride: ${films.map((f) => `${f.from} – ${f.to}`).join(", ")}.`;
    go.textContent = own ? "Watch its trains" : "To the cab ride";
    film.hidden = !own?.part || !films.length;
    show();
  }
  function show() { menu.map?.show({ places: lands.map(({ id, name, lat, lon }) => ({ id, name, lat, lon })), on }); }
  function open() { menu.go(lands[list.on].own ? "watch" : "cab-rides", on); }
  go.onclick = open;
  film.textContent = "To the cab ride";
  film.onclick = () => menu.go("cab-rides", lands[list.on].films[0].id);
  fill();
  const more = () => { if (root.isConnected) fill(); };
  void import("./rides.ts").then(({ loadRides }) => loadRides()).then((all) => { rides = all; more(); });
  for (const land of COUNTRIES) if (!railwayOf(land)) void loadRailway(land).then(more, (err: unknown) => console.error(err));

  return {
    root, mapped: true, where: "",
    does(deed) {
      if (deed === "next" || deed === "later") list.step(1);
      if (deed === "before" || deed === "earlier") list.step(-1);
      if (deed === "open") open();
    },
    behindReady() {
      if (!menu.map) return;
      menu.map.onPick = (id) => { const i = lands.findIndex((l) => l.id === id); if (i === list.on) open(); else list.choose(i); };
      show();
    },
  };
}

// ── The trains of a country ──────────────────────────────────────────────
/** The day whose trains the map has been told of. */
let told: Train[] | null = null;
function tellMap({ map }: Menu, rail: Railway) {
  const trains = trainsAbout(rail, clock());
  if (!map) return;
  map.clock(SHIFT + ahead);
  map.knows(rail);
  if (told === trains) return;
  told = trains;
  map.trains(rail, trains.map((t): Moving => ({
    key: keyOf(t), says: `${nameOf(t)} to ${t.calls.at(-1)!.station.name}`, colour: kindOf(t).colour, stops: t.calls.map((c) => c.station.id).join(),
    times: Float64Array.from(t.calls.flatMap(({ arr, dep }) => [arr?.getTime() ?? NaN, dep?.getTime() ?? NaN])),
  })));
}
const howMany = (n: number) => (n === 1 ? "1 train is out" : `${n || "No"} trains are out`);

function country(menu: Menu, rail: Railway): Screen {
  const root = made(`<div class="watching"><section class="column" aria-label="Watch">
    <h2></h2><p class="small kinds"></p><p class="facts"></p><p class="go"><button class="start">Follow it</button> <span class="small">or pick any train on the map</span></p><p class="small live">${live(rail.country)}</p>
  </section></div>`), head = need("h2", root), kinds = need(".kinds", root), facts = need(".facts", root), go = need(".go", root), list = new List("Trains that are on their way", choose, open);
  kinds.after(list.root);
  let out: Train[] = [], line: DayLine | null = null, about: Train[] = [];
  const { clocks, country: { id, name: where, categories } } = rail;

  function fill() {
    const trains = trainsAbout(rail, clock()), found = outAt(trains, clock());
    if (trains !== about) {
      about = trains;
      const next = dayLine(rail, trains, { real: now, at: clock, goes });
      if (line) line.root.replaceWith(next.root); else root.append(next.root);
      line = next;
    }
    if (found.length === out.length && found.every((t, i) => t === out[i]) && head.textContent) return;
    const was = list.on;
    out = found;
    const i = out.findIndex((t) => keyOf(t) === chosen);
    list.fill(out.map((t) => ({
      key: keyOf(t), row: `<i style="background:${kindOf(t).colour}"></i>${attr(t.calls.at(-1)!.station.name)}<small>${clockAt(clocks, t.calls[0].dep!)} from ${attr(t.calls[0].station.name)}</small>`,
    })), i < 0 ? Math.min(was, Math.max(0, out.length - 1)) : i);
    head.textContent = howMany(out.length);
    kinds.innerHTML = Object.entries(categories).filter(([k]) => out.some((t) => t.category === k)).map(([, { name, colour }]) => `<span><i style="background:${colour}"></i>${name}</span>`).join("");
    go.hidden = !out.length;
    if (i < 0) choose();
  }
  function choose() {
    chosen = out[list.on] ? keyOf(out[list.on]) : "";
    tell();
    show();
  }
  function tell() {
    const t = out[list.on], next = t ? null : nextOut(trainsAbout(rail, clock()), clock()) ?? nextOut(trainsAbout(rail, clock() + DAY), clock());
    if (t) said(facts, `<b>${nameOf(t)}</b> left ${attr(t.calls[0].station.name)} at ${clockAt(clocks, t.calls[0].dep!)}. ${attr(doing(t, clock()))}`);
    else said(facts, next ? `The first leaves ${attr(next.calls[0].station.name)} at ${clockAt(clocks, next.calls[0].dep!)}.` : "");
  }
  function show() { menu.map?.show({ country: id, train: chosen || null, along: false }); }
  function open() { const t = out[list.on]; if (t) menu.go("watch", id, t.number, t.date); }
  function goes(ms: number) {
    ahead = Math.abs(ms - now()) < 30_000 ? 0 : ms - now();
    menu.behind.dispose();
    tellMap(menu, rail);
    menu.tick();
  }
  /** An hour on or back, within the day. */
  function byHours(by: 1 | -1) { const to = clock() + by * HOUR; if (clocks.date(new Date(to)) === clocks.date(new Date(now()))) goes(to); }
  function tick() { fill(); tell(); line!.tick(); said(need(".live", root), live(rail.country)); }
  need(".start", root).onclick = open;
  tick();

  return {
    root, mapped: true, rail, where, keys: SAID_IN.country, up: ["watch", EARTH], moment: clock, tick,
    does(deed) {
      if (deed === "next") list.step(1);
      if (deed === "before") list.step(-1);
      if (deed === "later") byHours(1);
      if (deed === "earlier") byHours(-1);
      if (deed === "open") open();
      zoom(menu, deed);
    },
    behindReady() {
      if (!menu.map) return;
      menu.map.onPick = (key) => { chosen = key; menu.go("watch", id, ...key.split("/")); };
      tellMap(menu, rail);
      show();
    },
  };
}
const zoom = ({ map }: Menu, deed: Deed) => { if (deed === "nearer") map?.zoom(0.75); if (deed === "further") map?.zoom(1.33); };

// ── One train ────────────────────────────────────────────────────────────
function follow(menu: Menu, rail: Railway, first: Train): Screen {
  const { id, name: where } = rail.country;
  const root = made(`<section class="column" aria-label="Watch">
    <p class="from"></p><h2></h2><p class="facts"></p>
    <p class="go"><button class="start">Go along beside it</button> <button class="second"></button></p><p class="small live">${live(rail.country)}</p>
  </section>`), facts = need(".facts", root), second = need(".second", root);
  let t = first;

  function name() {
    need(".from", root).innerHTML = `<b>${nameOf(t)}</b> from ${attr(t.calls[0].station.name)}`;
    need("h2", root).textContent = t.calls.at(-1)!.station.name;
    tick();
  }
  function tick() {
    said(facts, attr(doing(t, clock())));
    second.textContent = `Drive it from ${t.calls[takenUpAt(t, clock())].station.name}`;
  }
  function show() { menu.map?.show({ country: id, train: keyOf(t), along: true }); }
  function step(by: 1 | -1) {
    const out = outAt(trainsAbout(rail, clock()), clock()), i = out.findIndex((o) => keyOf(o) === keyOf(t)), next = out[i < 0 ? 0 : stepped(out.length, i, by)];
    if (!next || next === t) return;
    t = next;
    chosen = keyOf(t);
    menu.stay("watch", id, t.number, t.date);
    keep(id, t.number, t.date);
    name();
    show();
  }
  const goBeside = () => menu.go("watch", id, t.number, t.date, "ahead"), drive = () => menu.drive(t, takenUpAt(t, clock()), hashOf("watch", id, t.number, t.date));
  need(".start", root).onclick = goBeside;
  second.onclick = drive;
  name();

  return {
    root, mapped: true, rail, where, keys: SAID_IN.train, up: ["watch", id], moment: clock, tick,
    does(deed) {
      if (deed === "next") step(1);
      if (deed === "before") step(-1);
      if (deed === "open") goBeside();
      if (deed === "drive") drive();
      zoom(menu, deed);
    },
    behindReady() {
      if (!menu.map) return;
      menu.map.onPick = (key) => { if (key !== keyOf(t)) menu.go("watch", id, ...key.split("/")); };
      tellMap(menu, rail);
      show();
    },
  };
}
