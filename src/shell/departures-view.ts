// ─────────────────────────────────────────────────────────────────────────
//  DEPARTURES — choose a station, see what leaves next, take a train.
//  Runs on the real clock until the Player chooses a day or time of their own.
//  What is on it comes from board.ts; this is the page and its keys.
// ─────────────────────────────────────────────────────────────────────────

import { lisbonDate, lisbonTime } from "../content/timetable.ts";
import { addDays, CATEGORIES, dayName, duration, isDate, km, lisbonClock, minutesUntil, ownClock } from "./board.ts";
import { $, $$, attr, need } from "./dom.ts";
import { cabOf, loadRailway, noRailway } from "./railway.ts";

import type { BoardRow, Film } from "./board.ts";
import type { Railway } from "./railway.ts";
import type { Station } from "../content/timetable.ts";

const LAST_STATION = "ensen-station";
/** Trains leaving within this many minutes say how soon. */
const SOON = 60;

let rail: Railway | null = null;
let station: Station | null = null;
/** The Player's own day and time, or null for the real clock. */
let chosen: { date: string; time: string } | null = null;
let selected: string | null = null;
/** What the list was made for: the day it starts on, the days of its first and last trains, and the minute. */
let painted: { day: string; first?: string; last?: string; minute: number } = { day: "", minute: 0 };
let ticking: ReturnType<typeof setInterval> | undefined;

const clockHtml = (at: Date) => {
  const { hm, half } = lisbonClock(at);
  return `${hm}${half ? "<small>:30</small>" : ""}`;
};
const clockText = (at: Date) => { const { hm, half } = lisbonClock(at); return half ? `${hm}:30` : hm; };
const from = () => (chosen ? lisbonTime(chosen.date, chosen.time) : new Date());
const rowLinks = () => $$<HTMLAnchorElement>(".board-row");
const minuteNow = () => Math.floor(Date.now() / 60_000);

/** `arg` is a station's id and, where the Player chose one, a moment: `94_2006/2026-12-28T08:00`. */
export async function open(arg: string | null, films: Film[]): Promise<void> {
  const host = need("#departures-body");
  try {
    rail = await loadRailway(films);
  } catch (err) {
    host.innerHTML = noRailway(err);
    $(".back-link", host)?.focus();
    return;
  }
  if (need("#view-departures").hidden) return;       // backed out while it loaded
  const { board } = rail, [id, moment] = arg?.split("/") ?? [];
  const last = localStorage.getItem(LAST_STATION);
  station = board.station(id) ?? board.station(last ?? "") ?? board.find("")[0];
  const given = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(moment ?? "");
  chosen = given && isDate(given[1]) && !Number.isNaN(Date.parse(moment)) ? { date: given[1], time: given[2] } : null;

  host.innerHTML = frame();
  wire(host);
  paintStations();
  paint();
  clearInterval(ticking);
  ticking = setInterval(tick, 1000);
  if (id || last) focusRow(); else need("#station-find").focus({ preventScroll: true });
}

export function close(): void {
  clearInterval(ticking);
}

/** The train to have selected when the board opens. */
export function pointAt(key: string): void { selected = key; }

/** The board as the Player left it, or null if they have not had one. */
export const here = () => (station ? `#departures/${station.id}${chosen ? `/${chosen.date}T${chosen.time}` : ""}` : null);

function frame(): string {
  const { feed, credits } = rail!.timetable;
  return `
    <div class="svc-pane board-pick">
      <div class="station-pick">
        <label for="station-find" class="svc-line">Station</label>
        <input id="station-find" type="text" role="combobox" aria-expanded="false" aria-controls="station-list" aria-autocomplete="list"
          placeholder="Type a name" autocomplete="off" autocapitalize="off" spellcheck="false">
        <ul id="station-list" class="station-list" role="listbox" aria-label="Stations"></ul>
        <p id="station-none" class="tt-cap" role="status"></p>
      </div>
      <div class="board-when">
        <p class="book-on"><label for="board-day">Day</label><input id="board-day" type="date" min="${feed.from}" max="${feed.to}"></p>
        <p class="book-on"><label for="board-time">From</label><input id="board-time" type="time"></p>
        <button id="board-now" class="quiet-btn" type="button">Back to now</button>
      </div>
      <p class="board-links"><a class="back-link" href="#menu">Menu</a><a class="back-link" href="#routes">Filmed routes</a></p>
    </div>
    <div class="svc-main">
      <header class="board-head">
        <div class="svc-head"><h2 id="board-station" lang="pt"></h2><p id="board-moment" class="svc-route-lg"></p></div>
        <p class="board-clock"><b id="board-clock"></b><span>Lisbon time</span><span id="own-clock"></span></p>
      </header>
      <section class="tt-pane" aria-label="Departures">
        <div class="board-table">
          <div class="board-cols" aria-hidden="true"><span>Time</span><span>To</span><span>Train</span><span>Unit</span><span>From here</span></div>
          <ol id="board-rows" class="board-rows"></ol>
        </div>
        <p class="tt-cap">Planned times, not live: CP’s timetable as it was on ${dayName(feed.date, true)}. ${credits}</p>
      </section>
      <p id="board-said" class="unseen" role="status"></p>
    </div>`;
}

// ── The list ──────────────────────────────────────────────────────────────
function paint(): void {
  const start = from(), rows = rail!.board.rows(station!.id, start), day = lisbonDate(start);
  need("#board-station").textContent = station!.name;
  need("#board-moment").textContent = chosen ? `Departures from ${chosen.time} on ${dayName(day, true)}` : "Next departures";
  paintWhen();
  paintClock();

  const list = need("#board-rows");
  list.innerHTML = specialsHtml() + listHtml(rows, day, start);
  list.scrollTop = 0;
  painted = { day, first: rows[0]?.day, last: rows.at(-1)?.day, minute: minuteNow() };
  $("#to-next")?.addEventListener("click", (e) => { const { day, time } = (e.currentTarget as HTMLElement).dataset; choose({ date: day!, time: time! }); focusRow(); });
  if (!rows.some((r) => r.key === selected)) selected = rows[0]?.key ?? null;
  markSelected();
  need("#board-said").textContent = `${station!.name}: ${rows.length === 1 ? "1 train" : `${rows.length} trains`} in the 24 hours ${chosen ? `from ${chosen.time}, ${dayName(day)}` : "from now"}`;
}

/** Trains leave the top of the list and join its end; the rest is not touched, so focus and scroll stay. False if it has to be made again. */
function roll(): boolean {
  const rows = rail!.board.rows(station!.id, from()), list = need("#board-rows");
  if (lisbonDate(from()) !== painted.day || rows[0]?.day !== painted.first) return false;
  const keep = new Set(rows.map((r) => r.key)), had = new Set(rowLinks().map((a) => a.dataset.key));
  const atTop = list.scrollTop === 0;
  for (const a of rowLinks()) {
    if (!a.dataset.key || keep.has(a.dataset.key)) continue;
    const row = a.parentElement!, height = row.offsetHeight;
    row.remove();
    if (!atTop) list.scrollTop -= height;
  }
  for (const r of rows) {
    if (had.has(r.key)) continue;
    list.insertAdjacentHTML("beforeend", (r.day === painted.last ? "" : dayHtml(r.day)) + rowHtml(r));
    painted.last = r.day;
  }
  if (selected && !keep.has(selected)) {
    selected = rows[0]?.key ?? null;
    markSelected();
  }
  for (const a of rowLinks()) if (a.dataset.at) need("i", a).textContent = howSoon(new Date(Number(a.dataset.at)));
  return true;
}

function tick(): void {
  paintClock();
  if (chosen || minuteNow() === painted.minute) return;
  painted.minute = minuteNow();
  const held = document.activeElement?.closest(".board-row") != null;
  if (!roll()) paint(); else paintWhen();
  if (held && document.activeElement === document.body) focusRow();
}

function howSoon(at: Date): string {
  const min = minutesUntil(at, new Date());
  return chosen || min > SOON || min < 0 ? "" : min === 0 ? "now" : `in ${min} min`;
}

const today = () => lisbonDate(new Date());
const relativeDay = (date: string) =>
  (date === today() ? "Today, " : date === addDays(today(), 1) ? "Tomorrow, " : "") + dayName(date, date.slice(0, 4) !== today().slice(0, 4));
const dayHtml = (date: string) => `<li class="b-day"><h3>${relativeDay(date)}</h3></li>`;
const noteHtml = (text: string) => `<li class="b-note">${text}</li>`;

function listHtml(rows: BoardRow[], day: string, start: Date): string {
  const { feed } = rail!.timetable;
  if (day < feed.from || day > feed.to) {
    return dayHtml(day) + (chosen
      ? noteHtml(`CP’s timetable runs from ${dayName(feed.from, true)} to ${dayName(feed.to, true)}.${jump(day < feed.from ? feed.from : feed.to, "00:00", "Go to its " + (day < feed.from ? "first" : "last") + " day")}`)
      : noteHtml(`This copy of CP’s timetable ended on ${dayName(feed.to, true)}. <code>pnpm timetable</code> makes a new one.${jump(feed.to, "00:00", "Go to its last day")}`));
  }
  let html = dayHtml(day);
  if (rows[0]?.day !== day) {
    html += noteHtml(chosen ? (chosen.time === "00:00" ? "No trains on this day." : `No trains on this day from ${chosen.time} on.`) : "No more trains today.");
  }
  if (!rows.length) {
    const next = rail!.board.next(station!.id, start);
    return html + (next
      ? noteHtml(`The next one leaves on ${dayName(lisbonDate(next), true)} at ${clockText(next)}.${jump(lisbonDate(next), lisbonClock(next).hm, "Go to that day")}`)
      : noteHtml(`CP’s timetable has no more trains from here. It ends on ${dayName(feed.to, true)}.`));
  }
  let last = day;
  for (const r of rows) {
    if (r.day !== last) html += dayHtml(last = r.day);
    html += rowHtml(r);
  }
  return html;
}

const jump = (day: string, time: string, label: string) => ` <button id="to-next" class="quiet-btn" type="button" data-day="${day}" data-time="${time}">${label}</button>`;

function rowHtml(r: BoardRow): string {
  const { number, category, date, train: unit, assumed, bus } = r.train, name = rail!.units.get(unit)!.name;
  const stops = r.via.length + r.more;
  const via = r.via.join(", "), more = r.more ? ` and ${r.more} more` : "";
  const marks = [bus ? `Replaced by a bus ${r.day === today() ? "today" : "that day"}` : "", r.film ? "Filmed" : ""].filter(Boolean);
  const cab = cabOf(rail!, unit), drive = [`${km(r.m)} km`, duration(r.seconds)];
  const said = [`${clockText(r.at)} to ${r.to.name}`, `${CATEGORIES[category]} ${number}`, ...marks, stops ? `Calls at ${via}${more}` : "Non-stop",
    name + (assumed ? ", type assumed" : ""), cab, ...drive].join(". ");
  return `<li><a class="board-row" tabindex="-1" href="#train/${number}/${date}/${station!.id}" data-key="${r.key}" data-at="${r.at.getTime()}" aria-label="${attr(said)}">
    <span class="b-time"><b>${clockHtml(r.at)}</b><i>${howSoon(r.at)}</i></span>
    <span class="b-to"><b lang="pt">${r.to.name}</b><span>${stops ? `<span lang="pt">${via}</span><span>${more}</span>` : "Non-stop"}</span></span>
    <span class="b-train"><b>${category} ${number}</b><span lang="pt">${CATEGORIES[category]}</span></span>
    <span class="b-unit"><b>${name}</b><span>${cab}${assumed ? " · type assumed" : ""}</span></span>
    <span class="b-drive"><b>${drive[0]}</b><span>${drive[1]}</span></span>
    ${marks.length ? `<span class="b-marks">${marks.map((m) => `<span class="chip">${m}</span>`).join("")}</span>` : ""}
  </a></li>`;
}

/** Filmed runs from here that no timetable has. */
function specialsHtml(): string {
  const films = rail!.board.specials(station!.id);
  if (!films.length) return "";
  return `<li class="b-day"><h3>Not in the timetable</h3></li>` + films.map(({ id, line, unit, meta: m }) => {
    const drive = [`${m.play.distanceKm} km`, duration(m.play.durationS)], stops = m.play.stops ? `${m.play.stops} stops` : "Non-stop";
    return `<li><a class="board-row" tabindex="-1" href="#service/${line}/${id}" aria-label="${attr(`Any time, to ${m.service.to}. ${m.service.name}. Filmed. ${drive.join(". ")}`)}">
      <span class="b-time"><b>Any time</b></span>
      <span class="b-to"><b lang="pt">${m.service.to}</b><span>${stops}</span></span>
      <span class="b-train"><b>Special</b><span>${m.service.name}</span></span>
      <span class="b-unit"><b>${rail!.units.get(unit)?.name ?? m.railway.unit}</b><span>${cabOf(rail!, unit)}</span></span>
      <span class="b-drive"><b>${drive[0]}</b><span>${drive[1]}</span></span>
      <span class="b-marks"><span class="chip">Filmed</span></span>
    </a></li>`;
  }).join("");
}

function paintClock(): void {
  const now = new Date(), own = ownClock(now);
  need("#board-clock").textContent = lisbonClock(now).hm;
  need("#own-clock").textContent = own ? `Your clock: ${own}` : "";
}

function paintWhen(): void {
  const at = from(), day = need<HTMLInputElement>("#board-day"), time = need<HTMLInputElement>("#board-time");
  // Typing into one of these changes the board at every key, and must not be written over.
  if (document.activeElement !== day) day.value = lisbonDate(at);
  if (document.activeElement !== time) time.value = chosen?.time ?? lisbonClock(at).hm;
  need("#board-now").hidden = !chosen;
}

// ── Choosing ──────────────────────────────────────────────────────────────
function remember(): void {
  localStorage.setItem(LAST_STATION, station!.id);
  history.replaceState(null, "", here());
}

function choose(moment: typeof chosen): void {
  chosen = moment;
  selected = null;
  remember();
  paint();
}

function chooseStation(s: Station): void {
  station = s;
  const field = need<HTMLInputElement>("#station-find");
  field.value = "";
  paintStations();
  selected = null;
  remember();
  paint();
  focusRow();
}

function shiftDay(days: number): void {
  const at = from(), { feed } = rail!.timetable, date = addDays(lisbonDate(at), days);
  if (date < feed.from || date > feed.to) return;
  choose({ date, time: chosen?.time ?? lisbonClock(at).hm });
  focusRow();
}

let found: Station[] = [], pointed = -1;

function paintStations(): void {
  const field = need<HTMLInputElement>("#station-find"), typed = field.value.trim();
  found = rail!.board.find(typed);
  pointed = typed && found.length ? 0 : -1;
  const list = need("#station-list");
  list.innerHTML = found.map((s, i) => `<li id="station-${i}" role="option" lang="pt">${s.name}</li>`).join("");
  $$("li", list).forEach((li, i) => li.addEventListener("click", () => chooseStation(found[i])));
  need("#station-none").textContent = found.length ? "" : `No station called “${typed}”.`;
  paintPointed();
}

function paintPointed(): void {
  const field = need("#station-find");
  $$("#station-list li").forEach((li, i) => li.setAttribute("aria-selected", String(i === pointed)));
  if (pointed < 0) field.removeAttribute("aria-activedescendant");
  else field.setAttribute("aria-activedescendant", `station-${pointed}`);
  $("#station-list [aria-selected='true']")?.scrollIntoView({ block: "nearest" });
}

function wire(host: HTMLElement): void {
  const field = need<HTMLInputElement>("#station-find", host);
  field.addEventListener("input", paintStations);
  field.addEventListener("focus", () => field.setAttribute("aria-expanded", "true"));
  field.addEventListener("blur", () => field.setAttribute("aria-expanded", "false"));
  field.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!found.length) return;
      const n = found.length, step = e.key === "ArrowDown" ? 1 : -1;
      pointed = pointed < 0 ? (step > 0 ? 0 : n - 1) : (pointed + step + n) % n;
      paintPointed();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (found[pointed]) chooseStation(found[pointed]); else if (!field.value) focusRow();
    } else if (e.key === "Escape" && field.value) {
      e.stopPropagation();
      field.value = "";
      paintStations();
    }
  });
  // Otherwise pressing on a station takes the focus from the field, and on a phone that closes the list under the finger.
  need("#station-list", host).addEventListener("pointerdown", (e) => e.preventDefault());

  const day = need<HTMLInputElement>("#board-day", host), time = need<HTMLInputElement>("#board-time", host);
  const typed = () => { if (day.value) choose({ date: day.value, time: time.value || "00:00" }); };
  day.addEventListener("change", typed);
  time.addEventListener("change", typed);
  need("#board-now", host).addEventListener("click", () => { choose(null); focusRow(); });
}

// ── Keyboard ──────────────────────────────────────────────────────────────
function markSelected(): void {
  const rows = rowLinks(), on = rows.find((a) => a.dataset.key === selected) ?? rows[0];
  for (const a of rows) { a.tabIndex = a === on ? 0 : -1; a.dataset.active = String(a === on); }
}

function focusRow(): void {
  (rowLinks().find((a) => a.dataset.active === "true") ?? need("#station-find")).focus({ preventScroll: true });
  document.activeElement?.closest(".board-row")?.scrollIntoView({ block: "nearest" });
}

const STEPS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -8, PageDown: 8, Home: -Infinity, End: Infinity };

/** The keys while no field has them. */
export function key(e: KeyboardEvent): void {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Escape") {
    if ((e.target as HTMLElement).tagName === "INPUT" && rowLinks().length) focusRow(); else location.hash = "#menu";
    return;
  }
  if (!rail) return;
  if ((e.target as HTMLElement).tagName === "INPUT") { if (e.key === "Enter") focusRow(); return; }
  const rows = rowLinks();
  if (e.key in STEPS && rows.length) {
    const at = rows.findIndex((a) => a.dataset.active === "true");
    const to = Math.max(0, Math.min(rows.length - 1, at + STEPS[e.key]));
    rows.forEach((a, i) => { a.tabIndex = i === to ? 0 : -1; a.dataset.active = String(i === to); });
    selected = rows[to].dataset.key ?? null;
    focusRow();
  } else if (e.key === "ArrowLeft") shiftDay(-1);
  else if (e.key === "ArrowRight") shiftDay(1);
  else if (e.key.toLowerCase() === "s") need("#station-find").focus();
  else if (e.key.toLowerCase() === "n") { choose(null); focusRow(); }
  else if (e.key === "Enter" && e.target === document.body) rows.find((a) => a.dataset.active === "true")?.click();
  else return;
  e.preventDefault();
}
