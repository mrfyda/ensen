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
import { stationField, means } from "./prototype-stops/field.ts";
import { strip } from "./prototype-stops/strip.ts";
import { variant } from "./prototype-stops/variant.ts";
import { made } from "./screen.ts";
import { bookedOf, MAP_MS, wayBetween } from "./stretch.ts";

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
/** PROTOTYPE: where one wants to go, which another train or station does not change. */
let wants: string | null = null;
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
  const proto = variant();
  if (end) wants = end;
  /** PROTOTYPE: the call one gets off at, which is the last one where the train does not stop there. */
  const endOf = (t: Train, k = callHere(t)) => { const i = t.calls.findIndex((c, j) => j > k && c.station.id === wants); return i < 0 ? t.calls.length - 1 : i; };
  if (proto === "0" && wanted && end) {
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
  let rows: Departure[] = [], mapDue = 0, line: ReturnType<typeof strip> | null = null;

  function originOf(number: number, date?: string): Station | null {
    return (number && date && isDate(date) && trainIn(rail!, number, date)?.calls[0].station) || null;
  }

  function callThere(r: Departure) { const t = trainIn(rail!, r.number, r.date)!, k = callHere(t); return t.calls.find((c, j) => j > k && c.station.id === wants); }
  /** Lists what leaves in the day from a moment on. */
  function fill(from: number): boolean {
    const found = departures(timetable, here.id, new Date(from), new Date(from + DAY)).filter((r) => proto !== "A" || !wants || callThere(r));
    if (!found.length) return false;
    rows = found;
    let day = clocks.date(new Date(now()));
    list.fill(rows.map((r) => {
      const own = clocks.date(r.at), head = own === day ? undefined : dayName(own);
      day = own;
      return { head, row: proto === "A" && wants ? `<time>${clockAt(clocks, r.at)}</time> <span class="there">${clockAt(clocks, callThere(r)!.arr!)}</span><small>train to ${attr(r.to.name)}</small>` : `<time>${clockAt(clocks, r.at)}</time> ${attr(r.to.name)}` };
    }), 0);
    return true;
  }

  const chosen = () => rows[list.on], train = () => trainIn(rail, chosen().number, chosen().date)!;
  function tell() {
    const t = train(), k = callHere(t);
    facts.innerHTML = `<b>${nameOf(t)}</b><span class="unit"></span>. ${wayFrom(t, k)}.`;
    const assumed = [...(t.assumed ? ["the type of train"] : []), ...(t.units === null ? ["that one unit runs it"] : [])];
    small.textContent = `${country === PORTUGAL ? "" : `${country.times[0].toUpperCase()}${country.times.slice(1)}. `}${t.bus ? "A bus runs instead of it that day. " : ""}${assumed.length ? `Assumed: ${assumed.join(" and ")}.` : ""}`;
    less.hidden = proto !== "0" || !stopsFirst();
    if (proto !== "0") reword(t, k);
    void nameUnit(t.train, t.units ?? 1);
    tick();
    clearTimeout(mapDue);
    mapDue = window.setTimeout(light, MAP_MS);
    // One that is still being made would hold up the map on its way.
    menu.behind.forget();
    bringTrain(menu, t, k);
  }
  /** PROTOTYPE: what is said of the way, by the variant. */
  function reword(t: Train, k: number) {
    const to = endOf(t, k), calls = bookedOf(t.calls, clocks), part = to < t.calls.length - 1;
    if (proto !== "C") { facts.innerHTML = `<b>${nameOf(t)}</b><span class="unit"></span>. ${part ? `To ${attr(calls[to].name)}: ` : ""}${wayBetween(calls, k, to)}.`; return; }
    const own = calls.slice(k);
    line = strip({ calls: own, at: 0, to: to - k, ends: ["off"], says: `<b>${nameOf(t)}</b><span class="unit"></span>`, changed(_, off) { wants = off === own.length - 1 ? null : t.calls[k + off].station.id; clearTimeout(mapDue); mapDue = window.setTimeout(light, MAP_MS); void nameUnit(t.train, t.units ?? 1); } });
    facts.replaceChildren(line.root);
  }
  /** PROTOTYPE: moves the end by a stop, or to one. */
  function moveEnd(by: number, to?: number) {
    const t = train(), k = callHere(t), i = Math.max(k + 1, Math.min(t.calls.length - 1, to ?? endOf(t, k) + by));
    if (line) return line.by("off", by);
    wants = i === t.calls.length - 1 ? null : t.calls[i].station.id;
    reword(t, k);
    void nameUnit(t.train, t.units ?? 1);
    light();
  }
  /** On the map, and in the address. */
  function light() {
    const t = train();
    const k = callHere(t), to = endOf(t, k), part = proto !== "0" && to < t.calls.length - 1;
    menu.map?.choose(country.id, { calls: t.calls.map((c) => c.station.id), at: k, ...(part && { to }), ...(proto === "B" && { grips: true }) }, here.id);
    menu.stay("drive", ...place, here.id, t.number, t.date, ...(part ? [t.calls[to].station.id] : []));
  }
  async function nameUnit(id: string, units: number) {
    const { loadTrain } = await import("../content/trains.ts"), { name } = await loadTrain(id);
    if (chosen().train === id) need(".unit", facts).textContent = ` with ${units === 1 ? "a" : units} ${name}`;
  }

  /** Whether it stops anywhere before its last station. */
  const stopsFirst = () => rows.length > 0 && train().calls.length - callHere(train()) > 2;
  function part() { if (!stopsFirst()) return; light(); const t = train(); menu.go("drive", ...place, here.id, t.number, t.date, t.calls.at(-1)!.station.id); }
  function begin() { light(); menu.drive(train(), callHere(train()), undefined, proto === "0" ? undefined : endOf(train())); }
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

  let aiming = 0;
  const how = need("#how", root);
  if (proto === "A" && wants && !departures(timetable, here.id, new Date(now()), new Date(now() + DAY)).some(callThere)) wants = null;
  const called = wanted?.calls[callHere(wanted)]?.dep;
  const [, day, hour] = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)$/.exec(number ?? "") ?? [], moment = day && isDate(day) ? clocks.moment(day, hour).getTime() : null;
  const soon = now() + TOO_SOON;
  if (fill(called && (called.getTime() < soon || called.getTime() > soon + DAY) ? called.getTime() : moment ?? soon)) list.choose(Math.max(0, called ? rows.findIndex((r) => keyOf(r) === keyOf(wanted!)) : 0));
  else {
    const first = nextDeparture(timetable, here.id, new Date(soon));
    if (first) { fill(first.getTime()); list.choose(0); } else facts.textContent = "The timetable has no train from here.";
  }

  need(".start", root).onclick = begin;
  root.classList.toggle("proto-steady", proto !== "0");
  const toField = proto === "A" ? whereTo() : null;
  less.onclick = part;

  /** PROTOTYPE, variant A: the field of the destination. */
  function whereTo() {
    const there = new Map<string, { id: string; name: string; note: string }>();
    for (const r of departures(timetable, here.id, new Date(now() + TOO_SOON), new Date(now() + TOO_SOON + DAY))) { const t = trainIn(rail!, r.number, r.date)!; for (const c of t.calls.slice(callHere(t) + 1)) if (!there.has(c.station.id)) there.set(c.station.id, { id: c.station.id, name: c.station.name, note: `${clockAt(clocks, r.at)}, there ${clockAt(clocks, c.arr!)}` }); }
    if (wants && !there.has(wants)) wants = null;
    const all = [...there.values()].sort((a, b) => board.weight(b.id) - board.weight(a.id)), LAST = { id: "", name: "The last stop", note: "of any train" };
    const to = stationField({
      label: "To", value: wants ? there.get(wants)!.name : "", quiet: "the last stop",
      options: (typed) => [...(typed ? [] : [LAST]), ...all.filter((s) => means(typed, s.name))],
      picked(s) { aim(s.id || null); },
      asking(on) { root.classList.toggle("asking", on); how.textContent = on ? "↑ ↓ and enter, or point at one on the map. Esc keeps the old one" : HOW; aiming = on ? Infinity : performance.now() + 400; },
    });
    const label = need("label.from", root);
    root.classList.add("proto-two");
    label.after(to.root, to.list);
    to.root.append(need("#how", root));
    to.input.addEventListener("keydown", (e) => { if (e.key === "Escape") list.root.focus({ preventScroll: true }); });
    return { ...to, has: (id: string) => there.has(id) };
  }
  function aim(id: string | null) {
    wants = id;
    menu.stay("drive", ...place, here.id);
    menu.again();
  }
  // ── Another station, by typing it: what is found takes the place of the trains ──
  const field = need<HTMLInputElement>("input", root), found = need(".found", root);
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
    root, mapped: true, rail, where: here.name, tick, keys: { 0: undefined, A: "↑ ↓ train   ← → an hour   type a station   space where to   enter drive   esc back", B: "↑ ↓ train   ← → an hour   type a station   − + where to get off   enter drive   esc back", C: "↑ ↓ train   ← → an hour   type a station   − + where to get off   enter drive   esc back" }[proto],
    does(deed, key) {
      if (!rows.length && deed !== "type") return;
      if (deed === "next") byOne(1);
      if (deed === "before") byOne(-1);
      if (deed === "later") byHours(1);
      if (deed === "earlier") byHours(-1);
      if (deed === "drive") begin();
      if (deed === "part") { if (proto === "0") part(); else if (proto !== "A") moveEnd(-1); }
      if (deed === "more" && "BC".includes(proto)) moveEnd(1);
      if (deed === "to") toField?.input.focus();
      if (deed === "type") ask(key);
    },
    behindReady() {
      if (!menu.map) return;
      for (const it of railways()) menu.map.knows(it);
      menu.map.onGrip = (_, call) => moveEnd(0, call);
      menu.map.onPick = (id) => {
        if (id.startsWith("grip:")) return;
        if (toField && performance.now() < aiming) { if (toField.has(id)) aim(id); return; }
        const t = proto === "B" && rows.length ? train() : null, stop = t ? t.calls.findIndex((c, j) => j > callHere(t) && c.station.id === id) : -1;
        if (stop > 0) { moveEnd(0, stop); return; }
        const own = railways().find((it) => it.board.station(id)); if (own) menu.go("drive", ...placeIn(own.country), id);
      };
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
