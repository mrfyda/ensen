// route.html?service=<number>&date=<date>: a train of the timetable, over the national
// network. `from` and `to` choose a stretch of it, and `board` is the departure board to
// go back to: a station's id and, where the Player chose one, a moment.

import { MissingFile } from "../content/fetch-json.ts";
import { filmedStretch } from "../content/film-way.ts";
import { loadFilms, loadSignals, networkSources } from "../content/network-files.ts";
import { loadRoutePackage } from "../content/route-package.ts";
import { lisbonDate, loadTimetable } from "../content/timetable.ts";
import { timetabledService } from "../content/timetabled-service.ts";
import { trainsAround } from "../content/traffic-services.ts";
import { loadTrain } from "../content/trains.ts";
import { createEngineCoordinate } from "../engine/engine-coordinate.ts";
import { feltBy } from "../engine/limits-ahead.ts";
import { standFor } from "../engine/interlocking.ts";
import { createServiceRunner, parseClock } from "../engine/service-runner.ts";
import { networkWorld } from "../media/sound/world.ts";
import { VideoSource } from "../media/webcodec-source.ts";
import { CATEGORIES, dayName, isDate, km, lisbonClock } from "../shell/board.ts";
import { BARE, builtCredits, openBuiltWorld, openNetworkWorld } from "./built-world.ts";
import { filmCredit } from "./credit-links.ts";
import { createDriveTraffic } from "./drive-traffic.ts";
import { SectionTrack } from "./section-track.ts";
import { told } from "./start-steps.ts";
import { giveUp } from "./way-in.ts";
import { CAUTION } from "./windscreen.ts";
import { openMakers } from "./world-makers.ts";

import type { FilmWay } from "../content/film-way.ts";
import type { RoutePackage } from "../content/route-package.ts";
import type { ServiceSources, TimetabledService, ServiceRun } from "../content/timetabled-service.ts";
import type { AllTrains } from "../content/traffic-services.ts";
import type { TrafficService } from "../engine/traffic.ts";
import type { Train, Trip } from "../content/trains.ts";
import type { DriveTraffic } from "./drive-traffic.ts";
import type { Drive, Leg } from "./drive.ts";
import type { OutsideView } from "./outside-view.ts";
import type { Maker } from "./world-makers.ts";
import type { RailwayNetwork, Scenery } from "../../schemas/types.js";

/** ASSUMED: the map says nothing of sleepers. The spacing of the concrete ones on the filmed CP lines. */
const SLEEPERS_M = 0.6;
/** How near another line has to be for its trains to be drawn (m). */
const BESIDE_M = 700;

/** Null if there is nothing to drive: the page then says why, and stays that way. */
export async function openTimetabled(params: URLSearchParams, status: HTMLElement): Promise<Drive | null> {
  document.title = `Train ${params.get("service") ?? ""} · 沿線 ENSEN`;
  try {
    return await timetabledDrive(params);
  } catch (err) {
    const missing = err instanceof MissingFile;
    if (!missing) console.error(err);
    refuse(status, "This train cannot be driven", missing ? `${err.message}, and this train needs it.` : err instanceof Error ? err.message : String(err), `index.html#${params.get("back") ?? "drive"}`);
    return null;
  }
}

export async function timetabledDrive(params: URLSearchParams): Promise<Drive> {
  const number = Number(params.get("service")), date = params.get("date") ?? "";
  // The world is what takes longest, so it is begun as soon as the run is known, and what it needs is fetched before that.
  const makers = openMakers(), modules = Promise.all([import("./network-world.ts"), import("./near-track.ts")]);
  try {
    if (!Number.isInteger(number) || !number || !isDate(date)) throw new Error("The address needs a train and a date, as in route.html?service=19229&date=2026-12-28.");
    const signals = loadSignals(), sources = await networkSources(await loadTimetable()), service = await timetabledService(sources, number, date);
    if (!service) throw new Error(`The timetable has no train ${number} on ${dayName(date, true)}.`);
    told("service");
    const films = filmsOf(service), all = await trainsAround(sources, await signals, service);
    await modules;
    return drive(service, all, await films, makers, sources, params.get("from"), params.get("to"), params.get("back"));
  } catch (err) {
    for (const { worker } of makers) worker.terminate();
    throw err;
  }
}

/** A film that is there to be played, and where it was shot. */
type FilmAtHand = RoutePackage & { way: FilmWay };

/** The films shot on the track this train runs over, of those that this copy of the game has. */
async function filmsOf({ runs }: TimetabledService<Train>): Promise<FilmAtHand[]> {
  try {
    const ways = (await loadFilms()).filter((way) => runs.some((run) => filmedStretch(way, run)));
    const films = await Promise.all(ways.map(async (way) => {
      const route = await loadRoutePackage(way.route), { ok, headers } = await fetch(route.cfg.video, { method: "HEAD" });
      // Vite answers a missing file with index.html and a 200, not a 404.
      return ok && !headers.get("content-type")?.includes("html") ? [{ ...route, way }] : [];
    }));
    return films.flat();
  } catch (err) {
    console.error("no film for this train:", err);
    return [];
  }
}

function drive(service: TimetabledService<Train>, all: AllTrains, films: FilmAtHand[], makers: Maker[], { index, piece }: Pick<ServiceSources<Train>, "index" | "piece">, from: string | null, to: string | null, back: string | null): Drive {
  const { unit, runs } = service, names = (r: ServiceRun) => r.calls.map((c) => c.station.name);
  // The station a train changes ends at is in both runs: it is taken up there in the second, and finished in the first.
  const first = from ? runs.findIndex((r) => names(r).slice(0, -1).includes(from)) : 0, last = to ? runs.findIndex((r) => names(r).slice(1).includes(to)) : runs.length - 1;
  const calls = runs.flatMap((r, i) => r.calls.slice(i && 1));
  for (const [name, at] of [[from, first], [to, last]] as const) if (at < 0) throw new Error(`Train ${service.number} does not call at ${name} on the way. It calls at ${calls.map((c) => c.station.name).join(", ")}.`);
  if (last < first || (first === last && from && to && names(runs[first]).indexOf(to) <= names(runs[first]).indexOf(from))) throw new Error(`Train ${service.number} calls at ${to} before ${from}.`);
  const taken = calls.find((c) => c.station.name === from) ?? calls[0], leaves = taken.dep!;
  const { source } = index, traffic = createDriveTraffic(all, runs.slice(first, last + 1).map((r, i) => ({ run: first + i, originM: r.originM })));
  const world: Surroundings = { index, all, traffic, track: new SectionTrack(index, piece) };
  let scenery: Scenery["source"] | null = null;
  const legs = runs.slice(first, last + 1).map((run, i, all) =>
    leg(service, run, world, { startAt: (i === 0 && from) || undefined, endAt: (i === all.length - 1 && to) || undefined }, films, (source) => {
      scenery = source;
      if (!source && !told.includes(BARE)) told.push(BARE);
    }, i ? undefined : makers));
  const filmed = legs.some((l) => l.filmed);
  const told = [...notes(service), ...ofTheLine(service, all), ...(filmed ? [`On part of the way the windscreen can show a film that was shot on the same track. The game says when, and F shows it. ${CAUTION.film}`] : [])];
  const label = `${service.category} ${service.number}`, short = inShort(service, all);
  return {
    title: `${label} — ${from ?? calls[0].station.name} → ${to ?? calls.at(-1)!.station.name}`,
    train: unit, units: service.coupledUnits, legs, trip: tripOf(service), film: null, prototype: null,
    traffic,
    back: { href: `index.html#${back ?? `drive/${encodeURIComponent(taken.station.id)}/${service.number}/${dayOf(service)}`}`, label: "Back to the menu" },
    coming: { title: `${lisbonClock(leaves).hm} ${to ?? calls.at(-1)!.station.name}`, under: `${CATEGORIES[service.category]} ${service.number} from ${taken.station.name} with ${withUnits(service.coupledUnits, unit.name)}` },
    notes: told,
    about: named(service),
    assumed: () => [...short, ...told.filter((line) => line === BARE)],
    credits: () => [...builtCredits(index, scenery), `Timetable: ${source.timetable}`, ...(filmed ? films.map((f) => filmCredit(f.meta)) : [])],
  };
}

const tripOf = ({ runs }: TimetabledService<Train>): Trip => ({
  origin: runs[0].calls[0].station.name, destination: runs.at(-1)!.calls.at(-1)!.station.name,
  everyStation: runs.every((r) => r.runner.stations.every((s) => s.stop)),
});

/** What no source says of the train and of its way. */
function guesses(service: TimetabledService<Train>): string[] {
  const metres = (parts: { fromM: number; toM: number }[]) => parts.reduce((sum, p) => sum + p.toM - p.fromM, 0);
  const guessed = metres(service.runs.flatMap((r) => r.trackAssumed)), unposted = metres(service.runs.flatMap((r) => r.limits.filter((l) => l.assumed && l.fromM > 0 && l.toM < r.calls.at(-1)!.posM)));
  return [
    ...(service.assumed ? ["the type of train"] : []), ...(service.couplingAssumed ? ["that a single Unit runs it"] : []),
    ...(guessed ? [`which track it takes, for ${km(guessed)} km`] : []), ...(unposted > 50 ? [`a limit, not scored, for the ${km(unposted)} km where the map has none`] : []),
  ];
}

const withUnits = (n: number, name: string) => `${n === 1 ? "a" : n} ${name}`;
const dayOf = (service: TimetabledService<Train>) => lisbonDate(service.runs[0].calls[0].dep!);
const named = (service: TimetabledService<Train>) => `${CATEGORIES[service.category]} ${service.number}, ${dayName(dayOf(service), true)}, with ${withUnits(service.coupledUnits, service.unit.name)}.`;
const instead = (service: TimetabledService<Train>) => (service.bus ? [`CP runs a bus instead of this train ${dayOf(service) === lisbonDate(new Date()) ? "today" : "that day"}.`] : []);

function notes(service: TimetabledService<Train>): string[] {
  return [
    named(service),
    ...instead(service).map((line) => `${line} You drive the train that runs here when the line is open.`),
    ...(service.runs.length > 1 ? [`Changes ends at ${service.runs[0].calls.at(-1)!.station.name}.`] : []),
    `Assumed: ${[...guesses(service), "the clouds, chosen by the date and not the day's weather", "the look of everything beside the line"].join("; ")}.`,
  ];
}

/** The signals that the train meets, and how many of them no source has. */
function signalsMet({ runs }: TimetabledService<Train>, { signals: plan }: AllTrains) {
  const faced = new Set(runs.flatMap((r) => r.sections.map((s) => s.id))), all = plan.signals.filter((g) => faced.has(g.section * g.facing));
  const met = all.filter((g) => g.kind !== "starting" || plan.systems[g.system].block !== "telephone");
  return { all, met, placed: met.filter((g) => g.assumed).length };
}

function inShort(service: TimetabledService<Train>, all: AllTrains): string[] {
  const { met, placed } = signalsMet(service, all);
  return [
    ...instead(service),
    `Assumed: ${[...guesses(service), "the sky and the look of everything beside the line"].join("; ")}.`,
    ...(placed ? [`${placed === met.length ? "All" : `${placed} of`} ${met.length} signals are placed by rule.`] : []),
  ];
}

/** What is known of the signals and of the other trains, and what is assumed. */
function ofTheLine(service: TimetabledService<Train>, trains: AllTrains): string[] {
  const { signals: plan } = trains, { all, met, placed } = signalsMet(service, trains), over = (block: string) => all.some((g) => plan.systems[g.system].block === block), stands = new Set(met.map((g) => standFor(plan, g)));
  return [
    ...(met.length ? [`Of the ${met.length} signals on the way, ${placed === met.length ? "every one is" : `${placed} are`} placed by rule: no source has ${placed === met.length ? "them" : "those"}.`] : []),
    ...[30, 5].filter((s) => stands.has(s)).map((s) => `A signal with a blue plate can be passed at red${s === 5 ? " on the Cascais line" : ""}: stand ${s} s before it, then go on at sight. All others are a stop until they clear.`),
    ...(over("telephone") ? ["On part of this line the order to go is a person's, by telephone. No signal stands for it: it comes on the screen. Assumed: which of its stations have which signals."] : []),
    ...(over("simplified") ? ["On the Vouga line the order to go comes to the train, and the box at the end of the station shows it. The white board with a red chevron before a station means: go in at sight."] : []),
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

function leg(service: TimetabledService<Train>, run: ServiceRun, { index, all, traffic, track }: Surroundings, stretch: Pick<Leg["runner"], "startAt" | "endAt">, films: FilmAtHand[], learnt: (scenery: Scenery["source"] | null) => void, makers?: Maker[]): Leg {
  const { unit, coupledUnits } = service;
  // Every run's clock counts from the train's first departure of all.
  const clock0 = parseClock(run.runner.anchor.wallClock), since = service.runs[0].calls[0].dep!.getTime(), runner = { ...run.runner, ...stretch };
  const surroundings = {
    run, index, sleeperSpacingM: SLEEPERS_M, day: lisbonDate(service.runs[0].calls[0].dep!), working: all.signals.signals.filter((g) => !g.assumed),
    names: Object.fromEntries(service.runs.flatMap((r) => r.calls.map((c) => [c.station.id, c.station.name]))),
  };
  const momentAt = (clockS: number, posM: number): Parameters<OutsideView["at"]> => {
    const near = run.calls.reduce((a, b) => (Math.abs(b.posM - posM) < Math.abs(a.posM - posM) ? b : a)).station;
    return [new Date(since + (clockS - clock0) * 1000), near.lat, near.lon];
  };
  let begun = makers && openNetworkWorld(surroundings, createServiceRunner(runner).startPosM, makers);
  begun?.catch(() => {});                                    // whoever asks for it is told
  return {
    runner,
    totalM: run.runner.totalM!,
    gradient: run.gradient,
    sounds: networkWorld(run.heard),
    boards: feltBy(run.limits, run.runner.lengthM!),
    tellTime: (view, clockS, posM) => view.at(...momentAt(clockS, posM)),
    filmed: films.flatMap((film) => filmedPart(film, run, stretch))[0],
    async outside(surface, startM, clockS, canvas) {
      const world = begun;
      begun = undefined;
      const [{ createLiving }, { boardsOn }] = await Promise.all([import("./living.ts"), import("./limit-boards.ts")]);
      return openBuiltWorld(surface, startM, {
        ...surroundings, world, canvas, moment: momentAt(clockS, startM), unit, coupledUnits, trip: tripOf(service), learnt,
        living: (stage, light) => createLiving(stage, light, { signals: all.signals, boards: boardsOn(run, all.signals), traffic: traffic.now, track, unit: loadTrain, services: all.services, expected: met(run, all) }),
      });
    },
  };
}

function filmedPart({ way, cfg }: FilmAtHand, run: ServiceRun, { startAt, endAt }: Pick<Leg["runner"], "startAt" | "endAt">): NonNullable<Leg["filmed"]>[] {
  const part = filmedStretch(way, run), at = (name?: string) => run.calls.find((c) => c.station.name === name)?.posM;
  if (!part || part.toM < (at(startAt) ?? 0) || part.fromM > (at(endAt) ?? Infinity)) return [];
  const coord = createEngineCoordinate(cfg);
  return [{
    ...part,
    open: () => ({ coord, source: new VideoSource({ url: cfg.video, frameCount: cfg.frameCount }), frames: cfg.frameCount, frameAt: (posM) => coord.srcTToFrame(part.momentAt(posM)) }),
  }];
}

/** Says why there is nothing to drive, and the way back. */
export function refuse(status: HTMLElement, title: string, why: string, back: string): void {
  giveUp();
  const box = document.createElement("div"), home = Object.assign(document.createElement("a"), { href: back, textContent: "Back to the menu", id: "way-back" });
  status.classList.add("not-yet");
  status.style.display = "";
  const p = document.createElement("p");
  p.append(home, " (esc)");
  box.append(Object.assign(document.createElement("h1"), { textContent: title }), Object.assign(document.createElement("p"), { textContent: why }), p);
  status.replaceChildren(box);
  addEventListener("keydown", (e) => { if (e.key === "Escape") home.click(); });
  home.focus();
}
