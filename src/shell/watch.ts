// WATCH — the railways of the earth, the trains of one of them where the clock has them, and
// one of those from close by. What has a timetable can be watched; what has a film leads to it.

import { lisbonDate, trainOn } from "../content/timetable.ts";
import { hashOf } from "./addresses.ts";
import { beside } from "./beside.ts";
import { CATEGORIES, isDate, lisbonClock } from "./board.ts";
import { stepped } from "./choice.ts";
import { now, SHIFT } from "./clock.ts";
import { dayLine } from "./day-line.ts";
import { attr, need, said } from "./dom.ts";
import { without } from "./drive-from.ts";
import { SAID_IN } from "./keys.ts";
import { List } from "./list.ts";
import { doing, isOut, KINDS, nameOf, nextOut, outAt, takenUpAt } from "./out.ts";
import { keyOf, trainsAbout } from "./railway.ts";
import { made } from "./screen.ts";

import type { TrainWithCalls } from "./board.ts";
import type { DayLine } from "./day-line.ts";
import type { Deed } from "./keys.ts";
import type { Moving } from "./map-trains.ts";
import type { Railway } from "./railway.ts";
import type { Ride } from "./rides.ts";
import type { Menu, Screen } from "./screen.ts";

const EARTH = "earth", PORTUGAL = { id: "portugal", name: "Portugal", lat: 39.6, lon: -8.2 };
/** Where watching was left, as an address has it. */
const KEPT = "ensen-watch", HOUR = 3_600_000;
const keep = (...place: (string | number)[]) => localStorage.setItem(KEPT, place.join("/"));

/** How far from now the hour is that is looked at (ms), and the train that is chosen. */
let ahead = 0, chosen = "";
const clock = () => now() + ahead, live = () => (ahead ? "By the timetable, at another hour than now." : "By the timetable: the game has no live positions.");

export function watch(menu: Menu, parts: string[]): Screen {
  const { rail } = menu;
  if (!rail) return without(menu);
  const back = !parts.length;
  if (back) { ahead = 0; parts = (localStorage.getItem(KEPT) ?? EARTH).split("/"); }
  const [land, number, date, view] = parts, train = land === PORTUGAL.id && date && isDate(date) ? trainOn(rail.timetable, Number(number), date) : null;
  // Who comes back finds a train that is still on its way, or else its country.
  const goes = train && !train.bus && (!back || isOut(train, now())) ? train : null;
  const place = goes ? [land, goes.number, goes.date] : [land === PORTUGAL.id ? land : EARTH];
  keep(...place);
  if (back) menu.stay("watch", ...place);
  if (goes) chosen = keyOf(goes);
  if (goes && view) return beside(menu, goes, view, { ahead, tellMap: () => tellMap(menu, trainsAbout(rail, clock())) });
  return goes ? follow(menu, rail, goes) : land === PORTUGAL.id ? country(menu, rail) : earth(menu, rail);
}

// ── The earth ────────────────────────────────────────────────────────────
let on = PORTUGAL.id;
function earth(menu: Menu, rail: Railway): Screen {
  const root = made(`<section class="column" aria-label="Watch"><p class="facts"></p><p class="go"><button class="start"></button></p></section>`);
  let lands: { id: string; name: string; lat: number; lon: number; films: Ride[] }[] = [];
  const list = new List("Railways", choose, open), facts = need(".facts", root), go = need<HTMLButtonElement>(".start", root);
  root.prepend(list.root);
  const count = () => outAt(trainsAbout(rail, clock()), clock()).length;

  function fill(rides: Ride[]) {
    const by = new Map([[PORTUGAL.name, { ...PORTUGAL, films: [] as Ride[] }]]);
    for (const r of rides) by.set(r.country, { ...by.get(r.country) ?? { id: r.id, name: r.country, ...r.at }, films: [...by.get(r.country)?.films ?? [], r] });
    lands = [...by.values()];
    list.fill(lands.map(({ id, name }) => ({ row: `${attr(name)}<small>${id === PORTUGAL.id ? howMany(count()) : "on film"}</small>` })), Math.max(0, lands.findIndex(({ id }) => id === on)));
    choose();
  }
  function choose() {
    const { id, films } = lands[list.on];
    on = id;
    facts.textContent = id === PORTUGAL.id ? "Every train where it is now, by the timetable." : `There is no timetable of it yet, but a filmed ride: ${films.map((f) => `${f.from} – ${f.to}`).join(", ")}.`;
    go.textContent = id === PORTUGAL.id ? "Watch its trains" : "To the cab ride";
    show();
  }
  function show() { menu.map?.show({ places: lands.map(({ id, name, lat, lon }) => ({ id, name, lat, lon })), on }); }
  function open() { if (on === PORTUGAL.id) menu.go("watch", on); else menu.go("cab-rides", on); }
  go.onclick = open;
  fill([]);
  void import("./rides.ts").then(({ loadRides }) => loadRides()).then((rides) => { if (root.isConnected) fill(rides); });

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
let told: TrainWithCalls[] | null = null;
function tellMap({ map }: Menu, trains: TrainWithCalls[]) {
  if (!map) return;
  map.clock(SHIFT + ahead);
  if (told === trains) return;
  told = trains;
  map.trains(trains.map((t): Moving => ({
    key: keyOf(t), says: `${nameOf(t)} to ${t.calls.at(-1)!.station.name}`, colour: KINDS[t.category], stops: t.calls.map((c) => c.station.id).join(),
    times: Float64Array.from(t.calls.flatMap(({ arr, dep }) => [arr?.getTime() ?? NaN, dep?.getTime() ?? NaN])),
  })));
}
const howMany = (n: number) => (n === 1 ? "1 train is out" : `${n || "No"} trains are out`);

function country(menu: Menu, rail: Railway): Screen {
  const root = made(`<div class="watching"><section class="column" aria-label="Watch">
    <h2></h2><p class="facts"></p><p class="go"><button class="start">Follow it</button> <span class="small">or pick any train on the map</span></p><p class="small kinds"></p><p class="small live">${live()}</p>
  </section></div>`), head = need("h2", root), kinds = need(".kinds", root), facts = need(".facts", root), go = need(".go", root), list = new List("Trains that are on their way", choose, open);
  head.after(list.root);
  let out: TrainWithCalls[] = [], line: DayLine | null = null, about: TrainWithCalls[] = [];
  const kind = (k: string) => `<i style="background:${KINDS[k]}"></i>${CATEGORIES[k]}`;

  function fill() {
    const trains = trainsAbout(rail, clock()), found = outAt(trains, clock());
    if (trains !== about) {
      about = trains;
      const next = dayLine(trains, { real: now, at: clock, goes });
      if (line) line.root.replaceWith(next.root); else root.append(next.root);
      line = next;
    }
    if (found.length === out.length && found.every((t, i) => t === out[i]) && head.textContent) return;
    const was = list.on;
    out = found;
    const i = out.findIndex((t) => keyOf(t) === chosen);
    list.fill(out.map((t, n) => ({
      key: keyOf(t), head: t.category === out[n - 1]?.category ? undefined : kind(t.category),
      row: `${attr(t.calls.at(-1)!.station.name)}<small>from ${attr(t.calls[0].station.name)}</small>`,
    })), i < 0 ? Math.min(was, Math.max(0, out.length - 1)) : i);
    head.textContent = howMany(out.length);
    kinds.innerHTML = Object.keys(KINDS).filter((k) => out.some((t) => t.category === k)).map((k) => `<span>${kind(k)}</span>`).join("");
    go.hidden = !out.length;
    if (i < 0) choose();
  }
  function choose() {
    chosen = out[list.on] ? keyOf(out[list.on]) : "";
    tell();
    show();
  }
  function tell() {
    const t = out[list.on], next = t ? null : nextOut(trainsAbout(rail, clock()), clock());
    if (t) said(facts, `<b>${nameOf(t)}</b> left ${attr(t.calls[0].station.name)} at ${lisbonClock(t.calls[0].dep!)}. ${attr(doing(t, clock()))}`);
    else said(facts, next ? `The first leaves ${attr(next.calls[0].station.name)} at ${lisbonClock(next.calls[0].dep!)}.` : "");
  }
  function show() { menu.map?.show({ train: chosen || null, along: false }); }
  function open() { const t = out[list.on]; if (t) menu.go("watch", PORTUGAL.id, t.number, t.date); }
  function goes(ms: number) {
    ahead = Math.abs(ms - now()) < 30_000 ? 0 : ms - now();
    menu.behind.dispose();
    tellMap(menu, trainsAbout(rail, clock()));
    menu.tick();
  }
  /** An hour on or back, within the day. */
  function byHours(by: 1 | -1) { const to = clock() + by * HOUR; if (lisbonDate(new Date(to)) === lisbonDate(new Date(now()))) goes(to); }
  function tick() { fill(); tell(); line!.tick(); said(need(".live", root), live()); }
  need(".start", root).onclick = open;
  tick();

  return {
    root, mapped: true, where: PORTUGAL.name, keys: SAID_IN.country, up: ["watch", EARTH], moment: clock, tick,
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
      menu.map.onPick = (key) => { chosen = key; menu.go("watch", PORTUGAL.id, ...key.split("/")); };
      tellMap(menu, trainsAbout(rail, clock()));
      show();
    },
  };
}
const zoom = ({ map }: Menu, deed: Deed) => { if (deed === "nearer") map?.zoom(0.75); if (deed === "further") map?.zoom(1.33); };

// ── One train ────────────────────────────────────────────────────────────
function follow(menu: Menu, rail: Railway, first: TrainWithCalls): Screen {
  const root = made(`<section class="column" aria-label="Watch">
    <p class="from"></p><h2></h2><p class="facts"></p>
    <p class="go"><button class="start">Go along beside it</button> <button class="second"></button></p><p class="small live">${live()}</p>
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
  function show() { menu.map?.show({ train: keyOf(t), along: true }); }
  function step(by: 1 | -1) {
    const out = outAt(trainsAbout(rail, clock()), clock()), i = out.findIndex((o) => keyOf(o) === keyOf(t)), next = out[i < 0 ? 0 : stepped(out.length, i, by)];
    if (!next || next === t) return;
    t = next;
    chosen = keyOf(t);
    menu.stay("watch", PORTUGAL.id, t.number, t.date);
    keep(PORTUGAL.id, t.number, t.date);
    name();
    show();
  }
  const goBeside = () => menu.go("watch", PORTUGAL.id, t.number, t.date, "ahead"), drive = () => menu.drive(t, takenUpAt(t, clock()), hashOf("watch", PORTUGAL.id, t.number, t.date));
  need(".start", root).onclick = goBeside;
  second.onclick = drive;
  name();

  return {
    root, mapped: true, where: PORTUGAL.name, keys: SAID_IN.train, up: ["watch", PORTUGAL.id], moment: clock, tick,
    does(deed) {
      if (deed === "next") step(1);
      if (deed === "before") step(-1);
      if (deed === "open") goBeside();
      if (deed === "drive") drive();
      zoom(menu, deed);
    },
    behindReady() {
      if (!menu.map) return;
      menu.map.onPick = (key) => { if (key !== keyOf(t)) menu.go("watch", PORTUGAL.id, ...key.split("/")); };
      tellMap(menu, trainsAbout(rail, clock()));
      show();
    },
  };
}
