// route.html?service=<number>&date=<date>: a train of the timetable, over the national
// network. `from` and `to` choose a stretch of it, and `board` is the departure board to
// go back to: a station's id and, where the Player chose one, a moment.

import { MissingFile } from "../content/fetch-json.ts";
import { loadSignals, networkSources } from "../content/network-files.ts";
import { lisbonDate, loadTimetable } from "../content/timetable.ts";
import { timetabledService } from "../content/timetabled-service.ts";
import { trainsAround } from "../content/traffic-services.ts";
import { loadTrain } from "../content/trains.ts";
import { feltBy } from "../engine/limits-ahead.ts";
import { parseClock } from "../engine/service-runner.ts";
import { CATEGORIES, dayName, isDate, km, lisbonClock } from "../shell/board.ts";
import { createDriveTraffic } from "./drive-traffic.ts";
import { SectionTrack } from "./section-track.ts";

import type { ServiceSources, TimetabledService, ServiceRun } from "../content/timetabled-service.ts";
import type { AllTrains } from "../content/traffic-services.ts";
import type { TrafficService } from "../engine/traffic.ts";
import type { Train, Trip } from "../content/trains.ts";
import type { DriveTraffic } from "./drive-traffic.ts";
import type { Drive, Leg } from "./drive.ts";
import type { RailwayNetwork } from "../../schemas/types.js";

/** ASSUMED: the map says nothing of sleepers. The spacing of the concrete ones on the filmed CP lines. */
const SLEEPERS_M = 0.6;
/** How near another line has to be for its trains to be drawn (m). */
const BESIDE_M = 700;
const BARE = "This copy of the game came without the land beside the line. The ground is drawn bare, and level with the track.";
/** How loud the air is by speed, as in every Route package. */
const WIND = { gainPerKmh: 0.0016, maxGain: 0.14, colorBase: 450, colorPerKmh: 9 };

/** Null if there is nothing to drive: the page then says why, and stays that way. */
export async function openTimetabled(params: URLSearchParams, status: HTMLElement): Promise<Drive | null> {
  const number = Number(params.get("service")), date = params.get("date") ?? "", board = params.get("board");
  document.title = `Train ${number || ""} · 沿線 ENSEN`;
  const back = `index.html#departures${board ? `/${board}` : ""}`;
  try {
    if (!Number.isInteger(number) || !number || !isDate(date)) throw new Error("The address needs a train and a date, as in route.html?service=19229&date=2026-12-28.");
    status.textContent = "Looking up the train…";
    const sources = await networkSources(await loadTimetable()), signals = loadSignals(), service = await timetabledService(sources, number, date);
    if (!service) throw new Error(`The timetable has no train ${number} on ${dayName(date, true)}.`);
    status.textContent = "Finding the other trains…";
    return drive(service, await trainsAround(sources, await signals, service), sources, params.get("from"), params.get("to"), board);
  } catch (err) {
    const missing = err instanceof MissingFile;
    if (!missing) console.error(err);
    refuse(status, "This train cannot be driven", missing ? `${err.message}, and this train needs it.` : err instanceof Error ? err.message : String(err), back);
    return null;
  }
}

function drive(service: TimetabledService<Train>, all: AllTrains, { index, piece }: Pick<ServiceSources<Train>, "index" | "piece">, from: string | null, to: string | null, board: string | null): Drive {
  const { unit, runs } = service, names = (r: ServiceRun) => r.calls.map((c) => c.station.name);
  // The station a train changes ends at is in both runs: it is taken up there in the second, and finished in the first.
  const first = from ? runs.findIndex((r) => names(r).slice(0, -1).includes(from)) : 0, last = to ? runs.findIndex((r) => names(r).slice(1).includes(to)) : runs.length - 1;
  const calls = runs.flatMap((r, i) => r.calls.slice(i && 1));
  for (const [name, at] of [[from, first], [to, last]] as const) if (at < 0) throw new Error(`Train ${service.number} does not call at ${name} on the way. It calls at ${calls.map((c) => c.station.name).join(", ")}.`);
  if (last < first || (first === last && from && to && names(runs[first]).indexOf(to) <= names(runs[first]).indexOf(from))) throw new Error(`Train ${service.number} calls at ${to} before ${from}.`);
  const taken = calls.find((c) => c.station.name === from) ?? calls[0], leaves = taken.dep!;
  const { source } = index, traffic = createDriveTraffic(all, runs.slice(first, last + 1).map((r, i) => ({ run: first + i, originM: r.originM })));
  const world: Surroundings = { index, all, traffic, track: new SectionTrack(index, piece) };
  let scenery: string[] = [];
  const legs = runs.slice(first, last + 1).map((run, i, all) =>
    leg(service, run, world, { startAt: (i === 0 && from) || undefined, endAt: (i === all.length - 1 && to) || undefined }, (credits, bare) => {
      scenery = credits;
      if (bare && !told.includes(BARE)) told.push(BARE);
    }));
  const told = [...notes(service), ...ofTheLine(service, all)];
  const label = `${service.category} ${service.number}`;
  return {
    title: `${label} — ${from ?? calls[0].station.name} → ${to ?? calls.at(-1)!.station.name}`,
    train: unit, legs, trip: tripOf(service), film: null, prototype: null,
    traffic,
    back: { href: `index.html#departures/${board ?? `${taken.station.id}/${lisbonDate(leaves)}T${lisbonClock(leaves).hm}`}`, label: "Back to departures" },
    notes: told,
    credits: () => [...new Set([`Track and map: ${source.data}, ${source.licence}`, ...source.heights.map((h) => `${h.credit} (${h.licence})`), ...scenery, `Timetable: ${source.timetable}`])],
  };
}

const tripOf = ({ runs }: TimetabledService<Train>): Trip => ({
  origin: runs[0].calls[0].station.name, destination: runs.at(-1)!.calls.at(-1)!.station.name,
  everyStation: runs.every((r) => r.runner.stations.every((s) => s.stop)),
});

function notes(service: TimetabledService<Train>): string[] {
  const { calls: [first] } = service.runs[0], metres = (parts: { fromM: number; toM: number }[]) => parts.reduce((sum, p) => sum + p.toM - p.fromM, 0);
  const guessed = metres(service.runs.flatMap((r) => r.trackAssumed)), unposted = metres(service.runs.flatMap((r) => r.limits.filter((l) => l.assumed && l.fromM > 0 && l.toM < r.calls.at(-1)!.posM)));
  const assumed = [
    ...(service.assumed ? ["the type of train"] : []), ...(service.couplingAssumed ? ["that a single Unit runs it"] : []),
    ...(guessed ? [`which track it takes, for ${km(guessed)} km`] : []), ...(unposted > 50 ? [`a limit, not scored, for the ${km(unposted)} km where the map has none`] : []),
    "a clear sky", "the look of everything beside the line",
  ];
  const { coupledUnits: n } = service, day = lisbonDate(first.dep!), when = day === lisbonDate(new Date()) ? "today" : "that day";
  return [
    `${CATEGORIES[service.category]} ${service.number}, ${dayName(day, true)}, with ${n === 1 ? "a" : `${n}`} ${service.unit.name}.`,
    ...(service.bus ? [`CP runs a bus instead of this train ${when}. You drive the train that runs here when the line is open.`] : []),
    ...(service.runs.length > 1 ? [`Changes ends at ${service.runs[0].calls.at(-1)!.station.name}.`] : []),
    `Assumed: ${assumed.join("; ")}.`,
  ];
}

/** What is known of the signals and of the other trains, and what is assumed. */
function ofTheLine({ runs }: TimetabledService<Train>, { signals: { signals, systems } }: AllTrains): string[] {
  const faced = new Set(runs.flatMap((r) => r.sections.map((s) => s.id))), met = signals.filter((g) => faced.has(g.section * g.facing));
  const placed = met.filter((g) => g.assumed).length, byPerson = met.some((g) => ["telephone", "simplified"].includes(systems[g.system].block));
  return [
    ...(met.length ? [`Of the ${met.length} signals on the way, ${placed === met.length ? "every one is" : `${placed} are`} placed by rule: no source has ${placed === met.length ? "them" : "those"}.`] : []),
    ...(byPerson ? ["On part of this line the order to go is a person's, by telephone or to the train. A board stands where the train waits for it, and the order comes on the screen."] : []),
    "The other trains are CP's, by its timetable. Freight and Fertagus trains are left out: the timetable does not have them.",
  ];
}

/** What every leg has around it. */
interface Surroundings { index: RailwayNetwork; all: AllTrains; traffic: DriveTraffic; track: SectionTrack }

/** The trains that come anywhere near a run, by when they leave: those that share its track, or run beside it or across. */
function met(run: ServiceRun, { signals: { sections }, services, player }: AllTrains): TrafficService[] {
  const cell = (v: number) => Math.floor(v / BESIDE_M), cells = new Set<string>(), near = new Map<number, boolean>(), ours = new Set(run.sections.map((s) => Math.abs(s.id)));
  /** Places along a section, straight from end to end. */
  const along = ({ ends: [ax, ay, bx, by], lengthM }: (typeof sections)[number]) =>
    Array.from({ length: Math.ceil(lengthM / 300) + 1 }, (_, i, f = i / Math.ceil(lengthM / 300)) => [cell(ax + f * (bx - ax)), cell(ay + f * (by - ay))]);
  for (const s of sections) if (ours.has(s.id)) for (const [i, j] of along(s)) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) cells.add(`${i + a} ${j + b}`);
  for (const s of sections) near.set(s.id, along(s).some(([i, j]) => cells.has(`${i} ${j}`)));
  return services.filter((s) => s !== player && s.runs.some((r) => r.sections.some((i) => near.get(Math.abs(i))))).sort((a, b) => a.runs[0].calls[0].depS! - b.runs[0].calls[0].depS!);
}

function leg(service: TimetabledService<Train>, run: ServiceRun, { index, all, traffic, track }: Surroundings, stretch: Pick<Leg["runner"], "startAt" | "endAt">, learnt: (credits: string[], bare: boolean) => void): Leg {
  const { unit, coupledUnits } = service;
  // Every run's clock counts from the train's first departure of all.
  const clock0 = parseClock(run.runner.anchor.wallClock), since = service.runs[0].calls[0].dep!.getTime();
  const beds = [
    { t: -1e6, bed: "open" as const },
    ...run.calls.flatMap((c) => (c.platform ? [{ t: c.platform.fromM, bed: "station" as const }, { t: c.platform.toM, bed: "open" as const }] : [])),
    ...run.tunnels.filter((t) => t.toM - t.fromM > 20).flatMap((t) => [{ t: t.fromM, bed: "tunnel" as const }, { t: t.toM, bed: "open" as const }]),
  ].sort((a, b) => a.t - b.t);
  const triggers = [...run.switches.map((t) => ({ t, kind: "switch" as const })), ...run.bells.map((t) => ({ t: t - 40, kind: "crossing_bell" as const }))].sort((a, b) => a.t - b.t);
  return {
    runner: { ...run.runner, ...stretch },
    totalM: run.runner.totalM!,
    gradient: run.gradient,
    sounds: { sleeperSpacingM: SLEEPERS_M, environment: { wind: WIND, ambience: beds, triggers } },
    heardAt: (posM) => posM,
    boards: feltBy(run.limits, run.runner.lengthM!),
    tellTime(view, clockS, posM) {
      const near = run.calls.reduce((a, b) => (Math.abs(b.posM - posM) < Math.abs(a.posM - posM) ? b : a)).station;
      view.at(new Date(since + (clockS - clock0) * 1000), near.lat, near.lon);
    },
    async outside(surface, startM) {
      const [{ createOutsideView }, { createNetworkWorld }, { createDaylight }, { createLiving }, { boardsOn }, { runTrack, signalKey }, model] = await Promise.all([
        import("./outside-view.ts"), import("./network-world.ts"), import("./daylight.ts"), import("./living.ts"), import("./limit-boards.ts"), import("./near-track.ts"), unit.model?.() ?? null,
      ]);
      const names = Object.fromEntries(service.runs.flatMap((r) => r.calls.map((c) => [c.station.id, c.station.name])));
      const working = all.signals.signals.filter((g) => !g.assumed).map(signalKey);
      return createOutsideView({
        surface, startM, model, coupledUnits, lengthM: unit.spec.lengthM, trip: tripOf(service),
        async world(_trainM, wireM) {
          const world = await createNetworkWorld({ track: { ...runTrack(run), working }, names, sleeperSpacingM: SLEEPERS_M, wireM }, index.cellM);
          const { heights = [], buildings = [], cover = [] } = world.scenery ?? {};
          learnt([...heights, ...buildings, ...cover].map((v) => `${v.credit} (${v.licence})`), !world.scenery);
          return world;
        },
        light: (stage, world) => createDaylight(stage, world),
        living: (stage, light) => createLiving(stage, light, { signals: all.signals, boards: boardsOn(run, all.signals), traffic: traffic.now, track, unit: loadTrain, services: all.services, expected: met(run, all) }),
      });
    },
  };
}

/** Says why there is nothing to drive, and the way back. */
export function refuse(status: HTMLElement, title: string, why: string, back: string): void {
  const box = document.createElement("div"), home = Object.assign(document.createElement("a"), { href: back, textContent: "Back to departures", id: "way-back" });
  status.classList.add("not-yet");
  status.style.display = "";
  const p = document.createElement("p");
  p.append(home, " (esc)");
  box.append(Object.assign(document.createElement("h1"), { textContent: title }), Object.assign(document.createElement("p"), { textContent: why }), p);
  status.replaceChildren(box);
  addEventListener("keydown", (e) => { if (e.key === "Escape") home.click(); });
  home.focus();
}
