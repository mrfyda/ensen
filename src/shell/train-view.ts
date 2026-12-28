// ─────────────────────────────────────────────────────────────────────────
//  TRAIN — one train of the timetable before departure: its calls and times,
//  what runs it, what is assumed, and the way to the cab.
//
//  The timetable alone fills the page. The network then adds what only the
//  track can tell: the stations it runs through, and where the map is unsure.
// ─────────────────────────────────────────────────────────────────────────

import { MissingFile } from "../content/fetch-json.ts";
import { filmedStretch } from "../content/film-way.ts";
import { loadFilms, networkSources } from "../content/network-files.ts";
import { routeHref, serviceHref } from "../content/route-package.ts";
import { lisbonDate, trainOn } from "../content/timetable.ts";
import { timetabledService } from "../content/timetabled-service.ts";
import { CATEGORIES, dayName, duration, isDate, km, lisbonClock, minutesUntil } from "./board.ts";
import * as Departures from "./departures-view.ts";
import { $, $$, need } from "./dom.ts";
import { cabOf, loadRailway, noRailway } from "./railway.ts";
import { chosenSegment, photoCredit, segmentControls, segmentLabel, unitBlock, wireSegment } from "./service-panel.ts";

import type { FilmWay } from "../content/film-way.ts";
import type { Film, TrainWithCalls } from "./board.ts";
import type { Railway } from "./railway.ts";
import type { ServiceSources, TimetabledService } from "../content/timetabled-service.ts";
import type { Train } from "../content/trains.ts";

/** Stations passed between two calls that are named outright; more than these fold away. */
const FEW = 3;

let sources: Promise<ServiceSources<Train>> | null = null;
/** The board to go back to. */
let back = "#departures";
/** Drives what the first button says. */
let depart: (() => void) | null = null;
/** Marks the stretch chosen, on every row there is. */
let markStretch = () => {};

/** `arg` is the train's number, its date, and the station whose board it was taken from: `19229/2026-12-28/94_2006`. */
export async function open(arg: string, films: Film[]): Promise<void> {
  const host = need("#train-body"), [number, date, stationId] = arg.split("/");
  depart = null;
  let rail: Railway;
  try {
    rail = await loadRailway(films);
  } catch (err) {
    host.innerHTML = noRailway(err);
    $(".back-link", host)?.focus();
    return;
  }
  if (need("#view-train").hidden) return;            // backed out while it loaded
  const from = rail.board.station(stationId ?? "");
  const known = isDate(date ?? "");
  const train = known ? trainOn(rail.timetable, Number(number), date) : null;
  const leaves = train?.calls.find((c) => c.station.id === from?.id)?.dep;
  // Opened without a board: the real clock's if the train is on it, and otherwise one that starts with the train.
  back = Departures.here() ?? (!from ? "#departures" : `#departures/${from.id}${!leaves || onLiveBoard(leaves) ? "" : `/${lisbonDate(leaves)}T${lisbonClock(leaves).hm}`}`);
  Departures.pointAt(`${number}/${date}`);
  if (!train) {
    host.innerHTML = `<div class="no-railway"><h2>No such train</h2>
      <p>CP’s timetable has no train ${Number(number) || "of that number"}${known ? ` on ${dayName(date, true)}` : ""}.</p>
      <p><a class="back-link" href="${back}">Departures</a></p></div>`;
    $(".back-link", host)?.focus();
    return;
  }
  paint(host, rail, train, Math.max(0, train.calls.slice(0, -1).findIndex((c) => c.station.id === from?.id)), from?.name);
  void addTrack(host, rail, train, films);
}

const onLiveBoard = (at: Date) => minutesUntil(at, new Date()) >= 0 && minutesUntil(at, new Date()) < 24 * 60;

function paint(host: HTMLElement, rail: Railway, train: TrainWithCalls, start: number, boardOf?: string): void {
  const { calls, number, date, bus, assumed, units } = train, unit = rail.units.get(train.train)!;
  const film = rail.board.filmOf(calls), stops = calls.map((c) => c.station.name), runsOn = lisbonDate(calls[0].dep!), isToday = runsOn === lisbonDate(new Date());
  const coupled = units ?? 1, lengthM = unit.spec.lengthM;
  const time = (at: Date | null) => {
    if (!at) return "";
    const { hm, half } = lisbonClock(at);
    return `${hm}${half ? "<small>:30</small>" : ""}${lisbonDate(at) > runsOn ? '<abbr title="the next day">+1</abbr>' : ""}`;
  };
  host.innerHTML = `
    <div class="svc-main">
      <header class="svc-head">
        <p class="svc-line"><a class="back-link" href="${back}">Departures${boardOf ? ` from ${boardOf}` : ""}</a></p>
        <h2 lang="pt">${CATEGORIES[train.category]} ${number}</h2>
        <p class="svc-route-lg" lang="pt">${stops[0]} → ${stops.at(-1)}</p>
        <div class="svc-stats">
          <span>${dayName(runsOn, true)}</span><span id="train-km"></span><span id="train-time"></span><span id="train-stops"></span>
          ${bus ? `<span class="chip">Replaced by a bus${isToday ? " today" : ""}</span>` : ""}${film ? `<span class="chip">Filmed</span>` : ""}
        </div>
        <ul id="train-notes" class="svc-notes">
          ${bus ? `<li>CP runs a bus instead of this train ${isToday ? "today" : "that day"}. You can still drive it, in the train that runs here when the line is open.</li>` : ""}
          ${film ? `<li>A cab ride of this train was filmed by ${film.meta.source.channel}.</li>` : ""}
          <li id="train-assumed"></li>
        </ul>
      </header>
      <section class="tt-pane">
        <div class="tt-scroll" tabindex="0" role="region" aria-label="Calls and times"><table class="timetable">
          <thead><tr><th scope="col">Station</th><th scope="col" class="num">km</th><th scope="col" class="t">arr</th><th scope="col" class="t">dep</th></tr></thead>
          <tbody>${calls.map((c, i) => `<tr data-call="${i}"><th scope="row" lang="pt">${c.station.name}</th><td class="num">${km(c.m)}</td><td class="t">${time(c.arr)}</td><td class="t">${time(c.dep)}</td></tr>`).join("")}</tbody>
        </table></div>
        <p class="tt-cap">CP’s planned times, by Lisbon’s clock, and CP’s distances.</p>
      </section>
    </div>
    <aside class="unit-aside">
      ${segmentControls(stops, start)}
      ${film ? `<button class="start-btn" id="drive-film">Drive the film</button>` : ""}
      <button class="start-btn${film ? " second" : ""}" id="drive-train"></button>
      ${unitBlock(train.train, unit, unit.name, assumed ? "type assumed" : "type confirmed", [
        ["Coupled", `${coupled}${units == null ? ", assumed" : ""}`],
        ...(lengthM ? [["Length", `${(lengthM * coupled).toFixed(0)} m`] as [string, string]] : []),
        ["Cab", cabOf(rail, train.train)],
      ])}
      <p class="svc-credit">${rail.timetable.credits}${photoCredit(unit)} Unit data compiled from public technical sources.</p>
    </aside>`;

  const button = need("#drive-train", host);
  const segment = () => {
    const { from, to } = chosenSegment(host);
    return { from, to, a: from ? stops.indexOf(from) : 0, b: to ? stops.indexOf(to) : stops.length - 1 };
  };
  markStretch = () => {
    const { a, b } = segment(), between = b - a - 1;
    need("#train-km", host).innerHTML = `<b>${km(calls[b].m - calls[a].m)}</b> km`;
    need("#train-time", host).textContent = duration((calls[b].arr!.getTime() - calls[a].dep!.getTime()) / 1000);
    need("#train-stops", host).innerHTML = between ? `<b>${between}</b> ${between === 1 ? "stop" : "stops"} on the way` : "non-stop";
    button.textContent = segmentLabel(chosenSegment(host));
    for (const row of $$("tbody tr", host)) {
      const at = Number(row.dataset.call ?? row.dataset.after);
      row.classList.toggle("terminus", row.dataset.call != null && (at === a || at === b));
      row.classList.toggle("outside", at < a || at > b || (row.dataset.after != null && at >= b));
    }
  };
  wireSegment(host, stops, markStretch);
  markStretch();
  sayAssumed(host, train, []);
  const driveTrain = () => { const { from, to } = segment(); location.href = serviceHref(number, date, from, to, back.split("departures/")[1]); };
  // The film makes the same calls under its own spellings.
  const driveFilm = () => {
    const { from, to, a, b } = segment(), names = film!.meta.stations.filter((s) => s.stop).map((s) => s.name);
    location.href = routeHref(film!.id, from && names[a], to && names[b]);
  };
  button.addEventListener("click", driveTrain);
  $("#drive-film", host)?.addEventListener("click", driveFilm);
  depart = film ? driveFilm : driveTrain;
  need(".start-btn", host).focus({ preventScroll: true });
}

function sayAssumed(host: HTMLElement, { assumed, units }: TrainWithCalls, more: string[]): void {
  const all = [
    ...(assumed ? ["the type of train, which CP does not publish"] : []),
    ...(units == null ? ["that a single Unit runs it, not several coupled"] : []),
    ...more,
  ];
  need("#train-assumed", host).textContent = all.length ? `Assumed: ${all.join("; ")}.` : "";
}

// ── What the track adds ───────────────────────────────────────────────────
async function addTrack(host: HTMLElement, rail: Railway, train: TrainWithCalls, films: Film[]): Promise<void> {
  let service: TimetabledService<Train> | null, ways: FilmWay[];
  const page = host.firstElementChild;
  try {
    sources ??= networkSources(rail.timetable);
    [service, ways] = await Promise.all([timetabledService(await sources, train.number, train.date), loadFilms()]);
  } catch (err) {
    sources = null;
    if (!(err instanceof MissingFile)) console.error("the network adds nothing to this page:", err);
    return;
  }
  if (!service || host.firstElementChild !== page) return;

  const notes: string[] = [], assumed: string[] = [];
  let call = 0, through = 0;
  for (const [i, run] of service.runs.entries()) {
    const passed: string[][] = run.calls.map(() => []);
    let at = -1;
    for (const s of run.runner.stations) if (s.stop) at++; else passed[at].push(s.name);
    passed.forEach((names, k) => {
      if (!names.length) return;
      through += names.length;
      const list = `<span lang="pt">${names.join(", ")}</span>`;
      need(`tr[data-call="${call + k}"]`, host).insertAdjacentHTML("afterend", `<tr class="pass" data-after="${call + k}"><td colspan="4">${
        names.length <= FEW ? `passes ${list}` : `<details><summary>passes ${names.length} stations</summary>${list}</details>`}</td></tr>`);
    });
    call += run.calls.length - 1;
    if (i < service.runs.length - 1) notes.push(`Changes direction at ${run.calls.at(-1)!.station.name}.`);
  }
  if (through) notes.push(`Runs through ${through === 1 ? "1 station" : `${through} stations`} without stopping.`);

  const metres = (parts: { fromM: number; toM: number }[]) => parts.reduce((sum, p) => sum + p.toM - p.fromM, 0);
  for (const way of ways) {
    const shown = metres(service.runs.flatMap((r) => filmedStretch(way, r) ?? [])), film = films.find((f) => f.id === way.route);
    if (shown && film) notes.push(`For ${km(shown)} km it runs on the track of a film, <span lang="pt">${film.meta.title}</span>: from the cab, F shows that film in place of the built world.`);
  }
  const track = metres(service.runs.flatMap((r) => r.trackAssumed));
  if (track) assumed.push(`which track it takes, for ${km(track)} km`);
  const unposted = service.runs.flatMap((r) => {
    const end = r.calls.at(-1)!.posM;
    return r.limits.filter((l) => l.assumed && l.toM > 0 && l.fromM < end).map((l) => ({ kmh: l.kmh, fromM: Math.max(0, l.fromM), toM: Math.min(end, l.toM) }));
  });
  if (metres(unposted) >= 50) assumed.push(`a limit of ${unposted[0].kmh} km/h, not scored, for the ${km(metres(unposted))} km where the map has none`);

  const { data, licence } = (await sources).index.source;
  need(".svc-credit", host).append(` Track: ${data}, ${licence}.`);
  need("#train-assumed", host).insertAdjacentHTML("beforebegin", notes.map((t) => `<li>${t}</li>`).join(""));
  sayAssumed(host, train, assumed);
  markStretch();
}

/** The keys: Enter drives, as on the filmed Services' screen, unless something of its own has the focus. */
export function key(e: KeyboardEvent): void {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Escape") location.hash = back;
  if ((e.key === "ArrowUp" || e.key === "ArrowDown") && (e.target as HTMLElement).tagName !== "SELECT") {
    $("#train-body .tt-scroll")?.scrollBy({ top: e.key === "ArrowUp" ? -114 : 114 });
    e.preventDefault();
  }
  if (e.key === "Enter" && !(e.target as HTMLElement).closest("a, button, summary")) { e.preventDefault(); depart?.(); }
}
