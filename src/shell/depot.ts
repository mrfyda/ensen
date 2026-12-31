// DEPOT — the trains side by side, all to one scale; and one of them at a platform, to walk
// round, by day and by night, and to sit in its cab. Its pictures and what is said of each
// train are made by tools/depot-pictures.ts.

import UNITS from "../../assets/menu/depot/depot.json";
import { COUNTRIES, PORTUGAL } from "../content/countries.ts";
import { sunAt } from "../route/sun.ts";
import { hashOf } from "./addresses.ts";
import { clockAt } from "./board.ts";
import { byHand } from "./by-hand.ts";
import { stepped } from "./choice.ts";
import { now } from "./clock.ts";
import { inOrder, named, rowM } from "./depot-line.ts";
import { $$, attr, need, press } from "./dom.ts";
import { SAID_IN } from "./keys.ts";
import { List } from "./list.ts";
import { drawingOf } from "./drawings.ts";
import { loadRailway, railwayOf, trainOf } from "./railway.ts";
import { made } from "./screen.ts";
import { fold, worldWait } from "./world-wait.ts";

import type { DepotUnit } from "./depot-line.ts";
import type { Menu, Screen } from "./screen.ts";

const RAILWAYS = inOrder(UNITS as DepotUnit[]), ALL = RAILWAYS.flat();
/** A train that is looked at for so long in the line is brought to its platform, to be there when it is gone to (ms). */
const COMES_MS = 1100;
/** Where the sun has gone it is night; and the hours of a day and of a night that are shown instead. */
const DARK_DEG = -3, DAY = "11:00", NIGHT = "23:00";
/** How far a key goes round a train (m), up (degrees) and nearer, and in the cab turns the head (degrees); and how far it is right across the window by hand. */
const STEP_M = 3.5, STEP_DEG = 4, NEARER = 0.86, HEAD_DEG = 9, ACROSS_M = 70, ACROSS_DEG = 80;
const UNSEEN = "It cannot be shown here.";

let at = 0;

const metres = (m: number) => `${Number(m.toFixed(1))} m`;
const heading = ({ name }: DepotUnit) => { const { kind, series } = named(name); return `<h2><small>${kind}</small> ${series}</h2>`; };
const facts = ({ what, builder, since, kw, kmh, lengthM }: DepotUnit) => `<p class="what">${what ?? ""}</p><dl>${([["Built by", builder], ["In service", since], ["Power", kw && `${kw} kW`], ["Length", metres(lengthM)], ["Fastest", kmh && `${kmh} km/h`]] as const).map(([k, v]) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : "")).join("")}</dl>`;

/** The country whose timetable has a Unit; its railway, once that is read; and whether there is none to read. */
function homeOf(menu: Menu, unit: DepotUnit) {
  const land = COUNTRIES.find(({ name }) => name === unit.country);
  return { land, rail: land ? railwayOf(land) : null, none: !land || (land === PORTUGAL && !!menu.none) };
}

export function depot(menu: Menu, [id]: string[]): Screen {
  const unit = ALL.find((u) => u.id === id && u.modelled);
  return unit ? walk(menu, unit) : line(menu);
}

/** All of them. */
function line(menu: Menu): Screen {
  const root = made(`<section class="depot" aria-label="Depot">
    <div class="cover"></div>
    <div class="column unit"><div class="told" aria-live="polite"></div><p class="small"></p><p class="go"><button class="start"></button> <button class="second">To its ride</button></p></div>
  </section>`), list = new List("Trains, to one scale", tell, open, "lineup"), start = need(".start", root), ride = need(".second", root);
  let due = 0;
  need(".cover", root).after(list.root);
  list.root.style.setProperty("--row", String(rowM(ALL)));
  list.fill(RAILWAYS.flatMap((own) => own.map((u, i) => ({
    head: i ? undefined : `${own[0].railway} <span>${own[0].country}</span>`, says: `${u.name}, ${metres(u.lengthM)}`,
    row: `<b>${named(u.name).series}</b>${u.modelled ? `<img src="${drawingOf(u.id)}" alt="" decoding="async" style="--long:${(u.lengthM + 2).toFixed(1)}">` : `<i style="--long:${u.lengthM}">${u.cars!.map((m) => `<u style="flex:${m}"></u>`).join("")}</i>`}<span>${metres(u.lengthM)}</span>`,
  }))), at);

  function tell() {
    at = list.on;
    const u = ALL[at], { land, none } = homeOf(menu, u);
    need(".told", root).innerHTML = heading(u) + facts(u);
    need(".small", root).textContent = u.modelled ? (none ? "Without a timetable there is no platform to see it at." : "") : "It has no model yet: only its length is drawn.";
    start.textContent = u.modelled ? "Walk round it" : "To its ride";
    start.hidden = u.modelled && none;
    // As in Watch: the ride shows what the game does not have yet of a country.
    ride.hidden = !u.modelled || !u.film || !land?.part;
    clearTimeout(due);
    if (u.modelled && !none) due = window.setTimeout(() => void bring(u).catch(console.error), COMES_MS);
  }
  async function bring(u: DepotUnit) {
    const t = trainOf(await loadRailway(homeOf(menu, u).land), u.id, new Date(now()));
    if (t && ALL[at] === u && root.isConnected) menu.behind.show(t, "walk", 0, true);
  }
  function open() {
    const u = ALL[at];
    if (!u.modelled) toRide(); else if (!homeOf(menu, u).none) menu.go("depot", u.id);
  }
  const toRide = () => menu.go("cab-rides", ALL[at].film!);
  /** To the first of another railway. */
  function further(by: 1 | -1) {
    const own = RAILWAYS.findIndex((r) => r.includes(ALL[at])), first = stepped(RAILWAYS.length, own, by);
    list.choose(ALL.indexOf(RAILWAYS[first][0]));
  }
  start.onclick = open;
  ride.onclick = toRide;
  tell();

  return {
    root, mapped: false, where: `<span class="wide">${ALL.length} trains of ${RAILWAYS.length} railways, to one scale. Ten metres from line to line</span>`,
    does(deed) {
      if (deed === "next") list.step(1);
      if (deed === "before") list.step(-1);
      if (deed === "later") further(1);
      if (deed === "earlier") further(-1);
      if (deed === "open") open();
    },
    behindReady() { menu.behind.rest(true); },
    leave() { clearTimeout(due); },
  };
}

/** One of them, where it stands. */
function walk(menu: Menu, unit: DepotUnit): Screen {
  at = ALL.indexOf(unit);
  const { land = PORTUGAL, rail, none } = homeOf(menu, unit), train = rail && trainOf(rail, unit.id, new Date(now())), from = train?.calls[0], { lat, lon } = from?.station ?? land;
  const root = made(`<section class="depot walk" tabindex="-1" aria-label="${attr(unit.name)}">
    <div class="cover"><img src="${drawingOf(unit.id)}" alt=""></div>
    <div class="column unit">${heading(unit)}<div class="told">${facts(unit)}</div>
      <p class="views" role="group" aria-label="Where it is seen from"><button class="on" aria-pressed="true">Outside</button><button aria-pressed="false">Cab</button><button aria-pressed="false">Night</button><button>Drive it</button></p></div>
  </section>`), [outside, cab, night, drive] = $$<HTMLButtonElement>(".views button", root);
  const isDark = () => sunAt(new Date(now()), lat, lon).height < DARK_DEG;
  const wait = worldWait(UNSEEN);
  let sitting = false, dark = isDark();

  const world = () => (train && menu.behind.has(train) ? menu.behind.backdrop : null);
  function sit(on: boolean) {
    sitting = on;
    press(outside, !on);
    press(cab, on);
    root.classList.toggle("sitting", on);
    world()?.sit(on);
  }
  function light() {
    press(night, dark);
    world()?.light(dark === isDark() ? null : rail!.clocks.moment(rail!.clocks.date(new Date(now())), dark ? NIGHT : DAY).getTime());
  }
  function there() {
    root.classList.add("there");
    sit(sitting);
    light();
  }
  /** Round the train and up, or with the head in the cab: in keys. */
  function step(round: number, up: number) { world()?.stroll(sitting ? { turn: -round * HEAD_DEG, lift: up * HEAD_DEG } : { along: round * STEP_M, lift: up * STEP_DEG }); }
  const nearer = (by: number) => world()?.stroll({ nearer: by });

  outside.onclick = () => sit(false);
  cab.onclick = () => sit(!sitting);
  night.onclick = () => { dark = !dark; light(); };
  drive.onclick = () => { if (train) menu.drive(train, 0, hashOf("depot", unit.id)); };
  press(night, dark);
  if (!none && !(train && menu.behind.has(train))) need(".views", root).before(wait.root);
  byHand(root, {
    moves(x, y) { const [across, down] = [x / innerWidth, y / innerHeight]; world()?.stroll(sitting ? { turn: across * ACROSS_DEG, lift: down * ACROSS_DEG } : { along: -across * ACROSS_M, lift: down * ACROSS_DEG }); }, nearer,
  });
  // Portugal's is read by the menu itself.
  if (!rail && !none && land !== PORTUGAL) loadRailway(land).then(() => { if (root.isConnected) menu.again(); }, (err: unknown) => { console.error(err); wait.root.replaceWith(made(`<p class="small">${UNSEEN}</p>`)); });
  // Not every Unit has a cab.
  void import("../content/trains.ts").then(async ({ loadTrain }) => { cab.hidden = !(await loadTrain(unit.id)).hud?.cab; });

  return {
    root, mapped: false, rail: rail ?? undefined, keys: SAID_IN.walk,
    get up(): Screen["up"] { return sitting ? ["depot", unit.id] : ["depot"]; },
    where: from ? `${from.station.name}<span class="wide">, ${clockAt(train!.rail.clocks, from.dep!)} to ${train!.calls.at(-1)!.station.name}</span>` : "",
    does(deed) {
      if (deed === "later") step(1, 0);
      if (deed === "earlier") step(-1, 0);
      if (deed === "before") step(0, 1);
      if (deed === "next") step(0, -1);
      if (deed === "nearer") nearer(NEARER);
      if (deed === "further") nearer(1 / NEARER);
      if (deed === "inside" || deed === "open") cab.click();
      if (deed === "light") night.click();
      if (deed === "drive") drive.click();
    },
    behindReady() {
      if (!train) return;
      const { behind } = menu;
      behind.onReady = () => { if (behind.has(train)) there(); };
      const it = behind.show(train, "walk", behind.has(train) ? 1200 : 0, true)!;
      behind.onReady();
      if (wait.root.isConnected) void wait.follow(it).then((came) => { if (came) fold(wait.root); });
    },
    leave() { menu.behind.onReady = () => {}; },
  };
}
