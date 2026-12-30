// DEPOT — the trains side by side, all to one scale; and one of them at a platform, to walk
// round, by day and by night, and to sit in its cab. Its pictures and what is said of each
// train are made by tools/depot-pictures.ts.

import UNITS from "../../assets/menu/depot/depot.json";
import { lisbonDate, lisbonTime } from "../content/timetable.ts";
import { sunAt } from "../route/sun.ts";
import { lisbonClock } from "./board.ts";
import { stepped } from "./choice.ts";
import { now } from "./clock.ts";
import { inOrder, named, rowM } from "./depot-line.ts";
import { $$, attr, need } from "./dom.ts";
import { trainOf } from "./railway.ts";
import { made } from "./screen.ts";

import type { DepotUnit } from "./depot-line.ts";
import type { Menu, Screen } from "./screen.ts";

const PICTURES = import.meta.glob<string>("../../assets/menu/depot/*.webp", { query: "?url", import: "default", eager: true });
const pictureOf = ({ id }: DepotUnit) => PICTURES[`../../assets/menu/depot/${id}.webp`];
const RAILWAYS = inOrder(UNITS as DepotUnit[]), ALL = RAILWAYS.flat();
/** A train that is looked at for so long in the line is brought to its platform, to be there when it is gone to (ms). */
const COMES_MS = 1100;
/** Where the sun has gone it is night; and the hours of a day and of a night that are shown instead. */
const DARK_DEG = -3, LISBON = [38.71, -9.13] as const, DAY = "11:00", NIGHT = "23:00";
/** How far a key goes round a train (m), up (degrees) and nearer, and in the cab turns the head (degrees); and how far it is right across the window by hand. */
const STEP_M = 3.5, STEP_DEG = 4, NEARER = 0.86, HEAD_DEG = 9, ACROSS_M = 70, ACROSS_DEG = 80;

let at = 0;

const metres = (m: number) => `${Number(m.toFixed(1))} m`;
const heading = ({ name }: DepotUnit) => { const { kind, series } = named(name); return `<h2><small>${kind}</small> ${series}</h2>`; };
const facts = ({ what, builder, since, kw, kmh, lengthM }: DepotUnit) => `<p class="what">${what ?? ""}</p><dl>${([["Built by", builder], ["In service", since], ["Power", kw && `${kw} kW`], ["Length", metres(lengthM)], ["Fastest", kmh && `${kmh} km/h`]] as const).map(([k, v]) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : "")).join("")}</dl>`;

export function depot(menu: Menu, [id]: string[]): Screen {
  const unit = ALL.find((u) => u.id === id && u.modelled);
  return unit ? walk(menu, unit) : line(menu);
}

/** All of them. */
function line(menu: Menu): Screen {
  const rows = RAILWAYS.map((own) => `<li class="head" role="presentation">${own[0].railway} <span>${own[0].country}</span></li>${own.map((u) => `<li role="option" id="unit-${u.id}" aria-label="${attr(u.name)}, ${metres(u.lengthM)}"><b>${named(u.name).series}</b>${
    u.modelled ? `<img src="${pictureOf(u)}" alt="" decoding="async" style="--long:${(u.lengthM + 2).toFixed(1)}">` : `<i style="--long:${u.lengthM}">${u.cars!.map((m) => `<u style="flex:${m}"></u>`).join("")}</i>`}<span>${metres(u.lengthM)}</span></li>`).join("")}`).join("");
  const root = made(`<section class="depot" aria-label="Depot">
    <div class="cover"></div>
    <ol class="lineup" role="listbox" tabindex="0" aria-label="Trains, to one scale" style="--row:${rowM(ALL)}">${rows}</ol>
    <div class="column unit"><div class="told" aria-live="polite"></div><p class="small"></p><p class="go"><button class="start"></button></p></div>
  </section>`), list = need(".lineup", root), items = $$("[role=option]", list), start = need(".start", root);
  let due = 0;

  function choose(i: number) {
    items[at].classList.remove("on");
    items[at].setAttribute("aria-selected", "false");
    at = i;
    const u = ALL[i], li = items[i];
    li.classList.add("on");
    li.setAttribute("aria-selected", "true");
    list.setAttribute("aria-activedescendant", li.id);
    const head = li.previousElementSibling;
    if (head?.classList.contains("head")) head.scrollIntoView({ block: "nearest" });
    li.scrollIntoView({ block: "nearest" });
    need(".told", root).innerHTML = heading(u) + facts(u);
    need(".small", root).textContent = u.modelled ? (menu.none ? "Without a timetable there is no platform to see it at." : "") : "It has no model yet: only its length is drawn.";
    start.textContent = u.modelled ? "Walk round it" : "To its ride";
    start.hidden = u.modelled && !!menu.none;
    clearTimeout(due);
    due = window.setTimeout(() => { const t = u.modelled && menu.rail && trainOf(menu.rail, u.id, new Date(now())); if (t) menu.behind.show(t, "walk", 0, true); }, COMES_MS);
  }
  function open() {
    const u = ALL[at];
    if (!u.modelled) menu.go("cab-rides", u.film!); else if (!menu.none) menu.go("depot", u.id);
  }
  /** To the first of another railway. */
  function further(by: 1 | -1) {
    const own = RAILWAYS.findIndex((r) => r.includes(ALL[at])), first = stepped(RAILWAYS.length, own, by);
    choose(ALL.indexOf(RAILWAYS[first][0]));
  }
  items.forEach((li, i) => { li.onclick = () => { if (i === at) open(); else choose(i); }; });
  start.onclick = open;
  choose(at);

  return {
    root, mapped: false, where: `<span class="wide">${ALL.length} trains of ${RAILWAYS.length} railways, to one scale. Ten metres from line to line</span>`,
    does(deed) {
      if (deed === "next") choose(stepped(ALL.length, at, 1));
      if (deed === "before") choose(stepped(ALL.length, at, -1));
      if (deed === "later") further(1);
      if (deed === "earlier") further(-1);
      if (deed === "open") open();
    },
    behindReady() { menu.behind.rest(true); items[at].scrollIntoView({ block: "nearest" }); },
    leave() { clearTimeout(due); },
  };
}

/** One of them, where it stands. */
function walk(menu: Menu, unit: DepotUnit): Screen {
  at = ALL.indexOf(unit);
  const train = menu.rail && trainOf(menu.rail, unit.id, new Date(now())), from = train?.calls[0];
  const root = made(`<section class="depot walk" tabindex="-1" aria-label="${attr(unit.name)}">
    <div class="cover"><img src="${pictureOf(unit)}" alt=""></div>
    <div class="column unit">${heading(unit)}<div class="told">${facts(unit)}</div>
      <p class="shots"><button class="on" aria-pressed="true">Outside</button><button aria-pressed="false">Cab</button><button aria-pressed="false">Night</button><button>Drive it</button></p></div>
  </section>`), [outside, cab, night, drive] = $$<HTMLButtonElement>(".shots button", root);
  const isDark = () => sunAt(new Date(now()), ...LISBON).height < DARK_DEG;
  let sitting = false, dark = isDark();

  const press = (button: HTMLElement, on: boolean) => { button.classList.toggle("on", on); button.setAttribute("aria-pressed", String(on)); };
  const it = () => (train && menu.behind.has(train) ? menu.behind.backdrop : null);
  function sit(on: boolean) {
    sitting = on;
    press(outside, !on);
    press(cab, on);
    root.classList.toggle("sitting", on);
    it()?.sit(on);
  }
  function light() {
    press(night, dark);
    it()?.light(dark === isDark() ? null : lisbonTime(lisbonDate(new Date(now())), dark ? NIGHT : DAY).getTime());
  }
  function there() {
    root.classList.add("there");
    if (sitting) sit(true);
    if (dark !== isDark()) light();
  }
  /** Round the train and up, or with the head in the cab: in keys. */
  function step(round: number, up: number) { it()?.stroll(sitting ? { turn: -round * HEAD_DEG, lift: up * HEAD_DEG } : { along: round * STEP_M, lift: up * STEP_DEG }); }
  const nearer = (by: number) => it()?.stroll({ nearer: by });

  outside.onclick = () => sit(false);
  cab.onclick = () => sit(!sitting);
  night.onclick = () => { dark = !dark; light(); };
  drive.onclick = () => { if (train) menu.drive(train, 0, `depot/${unit.id}`); };
  press(night, dark);
  byHand(root, (x, y) => it()?.stroll(sitting ? { turn: x * ACROSS_DEG, lift: y * ACROSS_DEG } : { along: -x * ACROSS_M, lift: y * ACROSS_DEG }), nearer);
  // Not every Unit has a cab.
  void import("../content/trains.ts").then(async ({ loadTrain }) => { cab.hidden = !(await loadTrain(unit.id)).hud?.cab; });

  return {
    root, mapped: false, keys: "← → round it   ↑ ↓ higher   + − nearer   C cab   N night   D drive it   esc back",
    get up(): Screen["up"] { return sitting ? ["depot", unit.id] : ["depot"]; },
    where: from ? `${from.station.name}<span class="wide">, ${lisbonClock(from.dep!).hm} to ${train!.calls.at(-1)!.station.name}</span>` : "",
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
      menu.behind.onReady = () => { if (menu.behind.has(train)) there(); };
      if (menu.behind.has(train)) there();
      menu.behind.show(train, "walk", menu.behind.has(train) ? 1200 : 0, true);
    },
    leave() {
      menu.behind.onReady = () => {};
      it()?.light(null);
      it()?.sit(false);
    },
  };
}

/** Tells of a hand or two on a screen: how far it goes, in shares of the window, and how much nearer it brings what is seen. */
function byHand(root: HTMLElement, moves: (x: number, y: number) => void, nearer: (by: number) => void) {
  const down = new Map<number, [x: number, y: number]>(), apart = () => { const [a, b] = [...down.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  root.onpointerdown = (e) => {
    if ((e.target as HTMLElement).closest("button")) return;
    down.set(e.pointerId, [e.clientX, e.clientY]);
    root.setPointerCapture(e.pointerId);
  };
  root.onpointermove = (e) => {
    const was = down.get(e.pointerId);
    if (!was) return;
    const wide = down.size === 2 ? apart() : 0;
    down.set(e.pointerId, [e.clientX, e.clientY]);
    if (wide) nearer(wide / Math.max(1, apart())); else moves((e.clientX - was[0]) / innerWidth, (e.clientY - was[1]) / innerHeight);
  };
  root.onpointerup = root.onpointercancel = (e) => { down.delete(e.pointerId); };
  root.addEventListener("wheel", (e) => nearer(Math.exp(Math.max(-0.2, Math.min(0.2, e.deltaY / 500)))), { passive: true });
}
