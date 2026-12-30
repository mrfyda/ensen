// DRIVE — a train of the timetable, from the station one is at: what leaves next, and on the
// map behind it where the chosen one goes.

import { departures, lisbonDate, lisbonTime, trainOn } from "../content/timetable.ts";
import { addDays, CATEGORIES, dayName, duration, isDate, km, lisbonClock, until } from "./board.ts";
import { sooner, stepped } from "./choice.ts";
import { now } from "./clock.ts";
import { $$, attr, need } from "./dom.ts";
import { homeStation, keyOf } from "./railway.ts";
import { made } from "./screen.ts";

import type { Departure, Station } from "../content/timetable.ts";
import type { Menu, Screen } from "./screen.ts";

const DAY = 86_400_000, HOUR = 3_600_000, KEPT = "ensen-station";
/** A train that leaves sooner than this is not for somebody who has still to choose; it may be on the way while the choice stands (ms). */
const TOO_SOON = 20_000;
/** The choice has to stand for so long before the map goes there, and before the train itself is made (ms). */
const MAP_MS = 90, TRAIN_MS = 1100;

const HOW = "Type a station, or point at one on the map";

let station: Station | null = null;

export function driveFrom(menu: Menu, [stationId, number, date]: string[]): Screen {
  if (!menu.rail) return without(menu);
  const { timetable, board } = menu.rail;
  station = board.station(stationId) ?? originOf(Number(number), date) ?? station ?? board.station(localStorage.getItem(KEPT) ?? "") ?? homeStation(menu.rail) ?? board.find("")[0];
  const here = station, at = lisbonDate;
  localStorage.setItem(KEPT, here.id);

  const root = made(`<section class="column drive" aria-label="Drive">
    <label class="from"><span>From</span>
      <span class="field"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.8" cy="6.8" r="4.6"/><path d="m10.3 10.3 4.2 4.2"/></svg><input role="combobox" aria-expanded="false" aria-controls="found" aria-describedby="how" placeholder="Name of a station" autocomplete="off" spellcheck="false" value="${attr(here.name)}"></span>
      <small id="how">${HOW}</small></label>
    <ul class="list found" id="found" role="listbox" aria-label="Stations" hidden></ul>
    <ol class="list trains" role="listbox" tabindex="0" aria-label="What leaves ${attr(here.name)} next"></ol>
    <p class="facts" aria-live="polite"></p>
    <p class="small"></p>
    <p class="go"><button class="start">Start driving</button> <span></span></p>
  </section>`), list = need(".trains", root), facts = need(".facts", root), small = need(".small", root);
  let rows: Departure[] = [], items: HTMLElement[] = [], chosen = 0, mapDue = 0, trainDue = 0;

  function originOf(number: number, date?: string): Station | null {
    return (number && date && isDate(date) && trainOn(timetable, number, date)?.calls[0].station) || null;
  }

  /** Lists what leaves in the day from a moment on. */
  function fill(from: number): boolean {
    const found = departures(timetable, here.id, new Date(from), new Date(from + DAY));
    if (!found.length) return false;
    rows = found;
    let day = at(new Date(now()));
    list.innerHTML = rows.map((r, i) => {
      const own = at(r.at), head = own === day ? "" : `<li class="day" role="presentation">${dayName(own)}</li>`;
      day = own;
      return `${head}<li role="option" id="train-${i}"><time>${lisbonClock(r.at).hm}</time> ${r.to.name}</li>`;
    }).join("");
    items = $$("[role=option]", list);
    items.forEach((li, i) => { li.onclick = () => { if (i === chosen) begin(); else choose(i); }; });
    return true;
  }

  const train = () => trainOn(timetable, rows[chosen].number, rows[chosen].date)!;
  function choose(i: number) {
    items[chosen]?.classList.remove("on");
    items[chosen]?.setAttribute("aria-selected", "false");
    chosen = i;
    const li = items[i], t = train(), k = t.calls.findIndex((c) => c.station.id === here.id), last = t.calls.at(-1)!, stops = t.calls.length - 2 - k;
    li.classList.add("on");
    li.setAttribute("aria-selected", "true");
    list.setAttribute("aria-activedescendant", li.id);
    const head = li.previousElementSibling;
    if (head?.classList.contains("day")) head.scrollIntoView({ block: "nearest" });
    li.scrollIntoView({ block: "nearest" });
    facts.innerHTML = `<b>${CATEGORIES[t.category]} ${t.number}</b><span class="unit"></span>. ${duration((last.arr!.getTime() - rows[i].at.getTime()) / 1000)}, ${km(last.m - t.calls[k].m)} km, ${stops ? `${stops} ${stops === 1 ? "stop" : "stops"} on the way` : "no stop on the way"}.`;
    const assumed = [...(t.assumed ? ["the type of train"] : []), ...(t.units === null ? ["that one unit runs it"] : [])];
    small.textContent = `${t.bus ? "A bus runs instead of it that day. " : ""}${assumed.length ? `Assumed: ${assumed.join(" and ")}.` : ""}`;
    void nameUnit(t.train, t.units ?? 1);
    tick();
    clearTimeout(mapDue);
    clearTimeout(trainDue);
    mapDue = window.setTimeout(light, MAP_MS);
    // It stands where it starts from: elsewhere on its way one gets in without seeing it first.
    if (k === 0 && !t.bus) trainDue = window.setTimeout(() => menu.behind.show(t, "drive", 0), TRAIN_MS);
  }
  /** On the map, and in the address. */
  function light() {
    const t = train();
    menu.map?.choose({ calls: t.calls.map((c) => c.station.id), at: t.calls.findIndex((c) => c.station.id === here.id) }, here.id);
    menu.stay("drive", here.id, t.number, t.date);
  }
  async function nameUnit(id: string, units: number) {
    const { loadTrain } = await import("../content/trains.ts"), { name } = await loadTrain(id);
    if (rows[chosen].train === id) need(".unit", facts).textContent = ` with ${units === 1 ? "a" : units} ${name}`;
  }

  function begin() { light(); menu.drive(train(), train().calls.findIndex((c) => c.station.id === here.id)); }
  const leaves = () => rows.map((r) => r.at.getTime());
  function byHours(by: 1 | -1) {
    const goal = rows[chosen].at.getTime() + by * HOUR, i = sooner(leaves(), chosen, by * HOUR);
    if (i !== null) return choose(i);
    // Past an end of the list: the day about there.
    const kept = rows[chosen];
    if (fill(by > 0 ? goal : goal - HOUR)) choose(by > 0 ? 0 : Math.max(0, rows.findLastIndex((r) => r.at.getTime() <= goal)));
    else if (fill(kept.at.getTime())) choose(0);
  }
  function byOne(by: 1 | -1) {
    if (by > 0 && chosen === rows.length - 1) { if (fill(rows[chosen].at.getTime() + 1)) choose(0); return; }
    choose(stepped(rows.length, chosen, by));
  }

  function tick(moment = new Date(now())) { if (rows[chosen]) need(".go span", root).textContent = at(rows[chosen].at) === at(moment) ? until(rows[chosen].at, moment) : dayName(at(rows[chosen].at)); }

  // What the address says: a train, a moment, or neither.
  const wanted = number && date && isDate(date) ? trainOn(timetable, Number(number), date) : null, called = wanted?.calls.find((c) => c.station.id === here.id)?.dep;
  const [, day, hour] = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)$/.exec(number ?? "") ?? [], moment = day && isDate(day) ? lisbonTime(day, hour).getTime() : null;
  const soon = now() + TOO_SOON;
  if (fill(called && (called.getTime() < soon || called.getTime() > soon + DAY) ? called.getTime() : moment ?? soon)) choose(Math.max(0, called ? rows.findIndex((r) => keyOf(r) === keyOf(wanted!)) : 0));
  else {
    const first = nextDay();
    if (first) { fill(first); choose(0); } else facts.textContent = "The timetable has no train from here.";
  }
  function nextDay(): number | null {
    for (let d = at(new Date(now())); d <= timetable.feed.to; d = addDays(d, 1)) {
      const from = Math.max(now(), lisbonTime(d, "00:00").getTime());
      if (departures(timetable, here.id, new Date(from), new Date(from + DAY)).length) return from;
    }
    return null;
  }

  need(".start", root).onclick = begin;
  if (menu.map) menu.map.onPick = (id) => menu.go("drive", id);

  // ── Another station, by typing it: what is found takes the place of the trains ──
  const field = need<HTMLInputElement>("input", root), found = need(".found", root), how = need("#how", root);
  let stations: Station[] = [], sel = 0;
  function seek() {
    stations = board.find(field.value);
    sel = stepped(stations.length, sel, 0);
    found.innerHTML = stations.map((s, i) => `<li role="option" id="found-${i}" aria-selected="${i === sel}"${i === sel ? ' class="on"' : ""}>${s.name}</li>`).join("") || `<li class="none">No station is called that</li>`;
    if (stations.length) field.setAttribute("aria-activedescendant", `found-${sel}`); else field.removeAttribute("aria-activedescendant");
    $$("[role=option]", found).forEach((li, i) => { li.onpointerdown = (e) => { e.preventDefault(); menu.go("drive", stations[i].id); }; });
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
  field.onkeydown = (e) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (by) { e.preventDefault(); sel = stepped(stations.length, sel, by as 1 | -1); seek(); }
    else if (e.key === "Enter" && stations[sel]) menu.go("drive", stations[sel].id);
    else if (e.key === "Escape") list.focus({ preventScroll: true });
  };

  return {
    root, mapped: true, where: here.name, tick,
    does(deed, key) {
      if (!rows.length && deed !== "type") return;
      if (deed === "next") byOne(1);
      if (deed === "before") byOne(-1);
      if (deed === "later") byHours(1);
      if (deed === "earlier") byHours(-1);
      if (deed === "drive") begin();
      if (deed === "type") ask(key);
    },
    behindReady() { if (menu.map && rows.length) { menu.map.onPick = (id) => menu.go("drive", id); choose(chosen); } },
    leave() { clearTimeout(mapDue); clearTimeout(trainDue); },
  };
}

/** What is said where there is no timetable. */
export function without(menu: Menu): Screen {
  const root = made(`<section class="column"><p class="facts">${menu.none ? `${attr(menu.none)}</p><p>The cab rides do not need one.</p><p class="go"><button class="start">Cab rides</button></p>` : "Reading the timetable…</p>"}</section>`), button = root.querySelector("button"), go = () => menu.go("cab-rides");
  if (button) button.onclick = go;
  return { root, mapped: false, keys: button ? "enter cab rides   esc back" : "esc back", where: "", does(deed) { if (deed === "drive" && button) go(); } };
}
