// DRIVE — a train of the timetable, from the station one is at: what leaves next, and on the
// map behind it where the chosen one goes.

import { COUNTRIES, notThere, placeIn, PORTUGAL } from "../content/countries.ts";
import { departures, nextDeparture } from "../content/timetable.ts";
import { clockAt, dayName, isDate, wayFrom, whenLeaves } from "./board.ts";
import { sooner, stepped } from "./choice.ts";
import { now } from "./clock.ts";
import { $$, attr, need } from "./dom.ts";
import { bringTrain, getOff } from "./get-off.ts";
import { homeStation } from "./home.ts";
import { List } from "./list.ts";
import { nameOf } from "./out.ts";
import { countryNamed, found as foundIn, keyOf, loadRailway, railwayOf, railways, trainIn } from "./railway.ts";
import { made } from "./screen.ts";
import { MAP_MS } from "./stretch.ts";

import type { Country } from "../content/countries.ts";
import type { Departure, Station } from "../content/timetable.ts";
import type { Train } from "./railway.ts";
import type { Menu, Screen } from "./screen.ts";

const DAY = 86_400_000, HOUR = 3_600_000, KEPT = "ensen-station";
/** A train that leaves sooner than this is not for somebody who has still to choose; it may be on the way while the choice stands (ms). */
const TOO_SOON = 20_000;

const HOW = "Type a station, or point at one on the map";

/** The station of the last visit, as an address has it. */
let last: string | null = null;
/** An address there, by its country, which Portugal's do without. */
const split = (parts: string[]): [Country, string[]] => { const country = countryNamed(parts[0]); return country ? [country, parts.slice(1)] : [PORTUGAL, parts]; };

export function driveFrom(menu: Menu, parts: string[]): Screen {
  if (!menu.rail) return without(menu);
  const before = split((last ?? localStorage.getItem(KEPT) ?? "").split("/")), [country, [stationId, number, date, end]] = parts.length ? split(parts) : before, rail = railwayOf(country), lacks = notThere(country);
  if (!rail) return without(menu, country);
  const { timetable, board, clocks } = rail, place = placeIn(country);
  const here = board.station(stationId) ?? originOf(Number(number), date) ?? (country === before[0] ? board.station(before[1][0]) : null) ?? (country === PORTUGAL ? homeStation() : null) ?? board.find("")[0], callHere = ({ calls }: Train) => calls.findIndex((c) => c.station.id === here.id);
  localStorage.setItem(KEPT, last = [...place, here.id].join("/"));
  // What the address says: a train, a moment, or neither.
  const wanted = number && date && isDate(date) ? trainIn(rail, Number(number), date) : null;
  if (wanted && end) {
    const at = callHere(wanted), to = wanted.calls.findIndex((c, i) => i > at && c.station.id === end);
    if (at >= 0 && to > 0) return getOff(menu, wanted, at, to);
  }

  const root = made(`<section class="column drive" aria-label="Drive">
    <label class="from"><span>From</span>
      <span class="field"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.8" cy="6.8" r="4.6"/><path d="m10.3 10.3 4.2 4.2"/></svg><input role="combobox" aria-expanded="false" aria-controls="found" aria-describedby="how" placeholder="Name of a station" autocomplete="off" spellcheck="false" value="${attr(here.name)}"></span>
      <small id="how">${HOW}</small></label>
    <ul class="list found" id="found" role="listbox" aria-label="Stations" hidden></ul>
    <p class="facts" aria-live="polite"></p>
    <p class="small"></p>${lacks && `<p class="small lacks">${lacks}</p>`}
    <p class="go"><button class="start">Start driving</button> <span></span> <button class="less" hidden>Get off sooner</button></p>
  </section>`), list = new List(`What leaves ${here.name} next`, tell, begin, "list trains"), facts = need(".facts", root), small = need(".small", root), less = need(".less", root);
  need(".found", root).after(list.root);
  let rows: Departure[] = [], mapDue = 0;

  function originOf(number: number, date?: string): Station | null {
    return (number && date && isDate(date) && trainIn(rail!, number, date)?.calls[0].station) || null;
  }

  /** Lists what leaves in the day from a moment on. */
  function fill(from: number): boolean {
    const found = departures(timetable, here.id, new Date(from), new Date(from + DAY));
    if (!found.length) return false;
    rows = found;
    let day = clocks.date(new Date(now()));
    list.fill(rows.map((r) => {
      const own = clocks.date(r.at), head = own === day ? undefined : dayName(own);
      day = own;
      return { head, row: `<time>${clockAt(clocks, r.at)}</time> ${attr(r.to.name)}` };
    }), 0);
    return true;
  }

  const chosen = () => rows[list.on], train = () => trainIn(rail, chosen().number, chosen().date)!;
  function tell() {
    const t = train(), k = callHere(t);
    facts.innerHTML = `<b>${nameOf(t)}</b><span class="unit"></span>. ${wayFrom(t, k)}.`;
    const assumed = [...(t.assumed ? ["the type of train"] : []), ...(t.units === null ? ["that one unit runs it"] : [])];
    small.textContent = `${country === PORTUGAL ? "" : `${country.times[0].toUpperCase()}${country.times.slice(1)}. `}${t.bus ? "A bus runs instead of it that day. " : ""}${assumed.length ? `Assumed: ${assumed.join(" and ")}.` : ""}`;
    less.hidden = !stopsFirst();
    void nameUnit(t.train, t.units ?? 1);
    tick();
    clearTimeout(mapDue);
    mapDue = window.setTimeout(light, MAP_MS);
    // One that is still being made would hold up the map on its way.
    menu.behind.forget();
    bringTrain(menu, t, k);
  }
  /** On the map, and in the address. */
  function light() {
    const t = train();
    menu.map?.choose(country.id, { calls: t.calls.map((c) => c.station.id), at: callHere(t) }, here.id);
    menu.stay("drive", ...place, here.id, t.number, t.date);
  }
  async function nameUnit(id: string, units: number) {
    const { loadTrain } = await import("../content/trains.ts"), { name } = await loadTrain(id);
    if (chosen().train === id) need(".unit", facts).textContent = ` with ${units === 1 ? "a" : units} ${name}`;
  }

  /** Whether it stops anywhere before its last station. */
  const stopsFirst = () => rows.length > 0 && train().calls.length - callHere(train()) > 2;
  function part() { if (!stopsFirst()) return; light(); const t = train(); menu.go("drive", ...place, here.id, t.number, t.date, t.calls.at(-1)!.station.id); }
  function begin() { light(); menu.drive(train(), callHere(train())); }
  const leaves = () => rows.map((r) => r.at.getTime());
  function byHours(by: 1 | -1) {
    const kept = chosen(), goal = kept.at.getTime() + by * HOUR, i = sooner(leaves(), list.on, by * HOUR);
    if (i !== null) return list.choose(i);
    // Past an end of the list: the day about there.
    if (fill(by > 0 ? goal : goal - HOUR)) list.choose(by > 0 ? 0 : Math.max(0, rows.findLastIndex((r) => r.at.getTime() <= goal)));
    else if (fill(kept.at.getTime())) list.choose(0);
  }
  function byOne(by: 1 | -1) {
    if (by > 0 && list.on === rows.length - 1) { if (fill(chosen().at.getTime() + 1)) list.choose(0); return; }
    list.step(by);
  }

  function tick(moment = new Date(now())) { if (rows.length) need(".go span", root).textContent = whenLeaves(clocks, chosen().at, moment); }

  const called = wanted?.calls[callHere(wanted)]?.dep;
  const [, day, hour] = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)$/.exec(number ?? "") ?? [], moment = day && isDate(day) ? clocks.moment(day, hour).getTime() : null;
  const soon = now() + TOO_SOON;
  if (fill(called && (called.getTime() < soon || called.getTime() > soon + DAY) ? called.getTime() : moment ?? soon)) list.choose(Math.max(0, called ? rows.findIndex((r) => keyOf(r) === keyOf(wanted!)) : 0));
  else {
    const first = nextDeparture(timetable, here.id, new Date(soon));
    if (first) { fill(first.getTime()); list.choose(0); } else facts.textContent = "The timetable has no train from here.";
  }

  need(".start", root).onclick = begin;
  less.onclick = part;

  // ── Another station, by typing it: what is found takes the place of the trains ──
  const field = need<HTMLInputElement>("input", root), found = need(".found", root), how = need("#how", root);
  let stations: ReturnType<typeof foundIn> = [], sel = 0;
  const go = ({ rail, station }: (typeof stations)[number]) => menu.go("drive", ...placeIn(rail.country), station.id);
  /** Its name as it is written there, and its country where that is another. */
  const more = ({ rail: its, station: { local } }: (typeof stations)[number]) => { const said = [...(local ? [`<span lang="${its.country.lang}">${local}</span>`] : []), ...(its === rail ? [] : [its.country.name])].join(", "); return said && `<small>${said}</small>`; };
  function seek() {
    stations = foundIn(rail!, field.value);
    sel = stepped(stations.length, sel, 0);
    found.innerHTML = stations.map((s, i) => `<li role="option" id="found-${i}" aria-selected="${i === sel}"${i === sel ? ' class="on"' : ""}>${s.station.name}${more(s)}</li>`).join("") || `<li class="none">No station is called that</li>`;
    if (stations.length) field.setAttribute("aria-activedescendant", `found-${sel}`); else field.removeAttribute("aria-activedescendant");
    $$("[role=option]", found).forEach((li, i) => { li.onpointerdown = (e) => { e.preventDefault(); go(stations[i]); }; });
  }
  function asking(on: boolean) {
    root.classList.toggle("asking", on);
    found.hidden = !on;
    field.setAttribute("aria-expanded", String(on));
    how.textContent = on ? "↑ ↓ and enter, or point at one. Esc keeps the old one" : HOW;
    if (!on) field.value = here.name;
  }
  function ask(typed: string) {
    field.focus();
    field.value = typed;
    sel = 0;
    seek();
  }
  field.onfocus = () => { asking(true); field.value = ""; sel = 0; seek(); };
  field.onblur = () => asking(false);
  field.oninput = () => { sel = 0; seek(); };
  // Those of other countries can be meant too.
  for (const other of COUNTRIES) if (!railwayOf(other)) void loadRailway(other).then((it) => { menu.map?.knows(it); if (!found.hidden) seek(); }, (err: unknown) => console.error(err));
  field.onkeydown = (e) => {
    if (e.isComposing) return;
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (by) { e.preventDefault(); sel = stepped(stations.length, sel, by as 1 | -1); seek(); }
    else if (e.key === "Enter" && stations[sel]) go(stations[sel]);
    else if (e.key === "Escape") list.root.focus({ preventScroll: true });
  };

  return {
    root, mapped: true, rail, where: here.name, tick,
    does(deed, key) {
      if (!rows.length && deed !== "type") return;
      if (deed === "next") byOne(1);
      if (deed === "before") byOne(-1);
      if (deed === "later") byHours(1);
      if (deed === "earlier") byHours(-1);
      if (deed === "drive") begin();
      if (deed === "part") part();
      if (deed === "type") ask(key);
    },
    behindReady() {
      if (!menu.map) return;
      for (const it of railways()) menu.map.knows(it);
      menu.map.onPick = (id) => { const own = railways().find((it) => it.board.station(id)); if (own) menu.go("drive", ...placeIn(own.country), id); };
      if (rows.length) tell(); else menu.map.choose(country.id, null, here.id);
    },
    leave() { clearTimeout(mapDue); menu.map?.afterwards(); },
  };
}

/** What is said where there is no timetable, or of another country's while it is read. */
export function without(menu: Menu, country = PORTUGAL): Screen {
  if (menu.rail && country !== PORTUGAL) return reading(menu, country);
  const root = made(`<section class="column"><p class="facts">${menu.none ? `${attr(menu.none)}</p><p>The cab rides do not need one.</p><p class="go"><button class="start">Cab rides</button></p>` : "Reading the timetable…</p>"}</section>`), button = root.querySelector("button"), go = () => menu.go("cab-rides");
  if (button) button.onclick = go;
  return { root, mapped: false, keys: button ? "enter cab rides   esc back" : "esc back", where: "", does(deed) { if (deed === "drive" && button) go(); } };
}
function reading(menu: Menu, country: Country): Screen {
  const root = made('<section class="column"><p class="facts">Reading the timetable…</p></section>');
  void loadRailway(country).then(() => { if (root.isConnected) menu.again(); }, (err: unknown) => { console.error(err); need(".facts", root).textContent = `The timetable of ${country.name} could not be read. Load this page again to try once more.`; });
  return { root, mapped: false, keys: "esc back", where: country.name, does() {} };
}
