// ─────────────────────────────────────────────────────────────────────────
//  pnpm drive:all — the autopilot drives every stopping pattern in CP's
//  timetable, each in its own train, and says how many it brought home.
//
//    pnpm drive:all                      all of them, on 4 processes
//    pnpm drive:all beja-evora ...       only these paths, by their id in network/paths.json
//    --country japan                     another country's trains
//    --network DIR   --trains DIR        other files than the repo's, to see the check fail
//    --traffic                           one train of each, on a Wednesday, among all the others and their signals
//    --screen                            by a Player who has the speed limits off the screen alone: fails if the system ever brakes
//
//  A pattern counts when the Service runner accepted every stop inside its band
//  and the track under it is whole: a platform at every call, no gap, no step.
//  Being late does not fail one, but it is a clue: CP's times are real, so a leg
//  that no driving can keep has a wrong limit, path, mass or power.
//
//  Needs timetable/timetable.json, which is not committed: `pnpm timetable` makes it.
// ─────────────────────────────────────────────────────────────────────────

import { fork } from "node:child_process";
import path from "node:path";
import { parseArgs } from "node:util";

import { timetabledService } from "../src/content/timetabled-service.ts";
import { feltBy } from "../src/engine/limits-ahead.ts";
import { protectionOn } from "../src/engine/protection.ts";
import { teFactor } from "../src/engine/train-physics.ts";
import { drive } from "./drive.ts";
import { createScreenDriver } from "./screen-driver.ts";
import { parseClock } from "../src/engine/service-runner.ts";
import { filesOf, openSignals, openSources, pathsInUse, readJson, trafficFor } from "./sources.ts";

import type { ServiceRun, ServiceSources, TimetabledService } from "../src/content/timetabled-service.ts";
import type { TrainPhysics } from "../src/engine/train-physics.ts";
import type { NetworkSignals, TrainProfile } from "../schemas/types.js";

const PROCESSES = 4;
const BAND_M = 3;
/** CP gives times to the half minute, so a leg can really be this much longer (s). */
const ROUNDING_S = 30;
/** Rise per metre over 100 m that no line here has: network/report.txt gives 24 and 33 per thousand as the most. */
const STEEPEST = { broad: 0.026, metre: 0.036 };
/** Change of slope from one 5 m step to the next: a crest of about 400 m radius, tighter than any the network is built with. */
const KINK = 0.0125;

const { values: { country, ...given }, positionals: only } = parseArgs({
  allowPositionals: true,
  options: { country: { type: "string", default: "portugal" }, network: { type: "string" }, trains: { type: "string" }, traffic: { type: "boolean", default: false }, screen: { type: "boolean", default: false } },
});

const own = filesOf(country), opts = { ...own, ...given, network: given.network ?? own.network, trains: given.trains ?? own.trains };

interface Leg { from: string; to: string; unit: string; km: number; cpS: number; bestS: number; why: string }
interface Result {
  path: string;
  /** One of CP's trains for each way it times this pattern. */
  trains: string[];
  unit: string;
  /** Only ever run by a bus these days. */
  bus: boolean;
  /** Trains in the timetable that call like this. */
  services: number;
  km: number;
  failures: { where: string; cause: string }[];
  stopErrors: number[];
  arrivals: { train: string; station: string; lateS: number }[];
  departures: number[];
  legs: Leg[];
  overspeedS: number;
  systemEbs: number;
  rides: number[];
  shortPlatforms: string[];
  /** Among other trains: the signals it went by, and how it fared at them. */
  signals: { by: number; notGreen: number; assumed: number; passed: number; atSight: number; heldS: number; stoodAt: string[] };
}
/** A Wednesday on which nearly everything runs. The feed starts weeks before most of its trains do. */
const WEDNESDAY = "2027-01-13", FULL_FROM = "2026-12-14";

// ── One pattern ───────────────────────────────────────────────────────────
async function drivePattern(sources: ServiceSources<TrainProfile>, signals: NetworkSignals, id: string): Promise<Result> {
  const tt = sources.timetable;
  const runs = sources.paths.paths.find((p) => p.id === id)!.runs;
  const stops = runs.flatMap((r, i) => r.calls.slice(i && 1)).map((c) => c.stop).join();
  const pattern = tt.patterns.findIndex((p) => p.stations.map((s) => tt.stations[s].id).join() === stops);
  const all = tt.trips.filter((t) => tt.timings[t.timing].pattern === pattern);
  const byRail = all.filter((t) => !tt.assignments[t.assignment].bus), bus = !byRail.length;
  // Every way CP times it, in every train it gives it.
  const ways = [...Map.groupBy(bus ? all : byRail, (t) => `${t.timing} ${tt.assignments[t.assignment].train}`).values()].map(([trip]) => trip);
  const result: Result = {
    path: id, trains: ways.map((t) => `${t.category} ${t.number}`), unit: tt.assignments[ways[0].assignment].train, bus, services: all.length,
    km: 0, failures: [], stopErrors: [], arrivals: [], departures: [], legs: [], overspeedS: 0, systemEbs: 0, rides: [], shortPlatforms: [],
    signals: { by: 0, notGreen: 0, assumed: 0, passed: 0, atSight: 0, heldS: 0, stoodAt: [] },
  };
  const fail = (where: string, cause: string) => {
    if (!result.failures.some((f) => f.where === where && f.cause === cause)) result.failures.push({ where, cause });
  };
  const dayOf = (date: string) => (Date.parse(date) - Date.parse(tt.feed.from)) / 86_400_000;
  const runsOn = (trip: (typeof all)[number], day: number) => tt.calendars[trip.calendar][day] === "1";
  const first = ways.find((t) => runsOn(t, dayOf(WEDNESDAY))) ?? ways[0];
  for (const trip of opts.traffic ? [first] : ways) {
    const day = !opts.traffic ? tt.calendars[trip.calendar].indexOf("1")
      : runsOn(trip, dayOf(WEDNESDAY)) ? dayOf(WEDNESDAY) : tt.calendars[trip.calendar].indexOf("1", dayOf(FULL_FROM));
    try {
      const service = (await timetabledService(sources, trip.number, new Date(Date.parse(tt.feed.from) + day * 86_400_000).toISOString().slice(0, 10)))!;
      driveService(service, signals, result, fail, opts.traffic ? await trafficFor(sources, signals, service) : undefined);
    } catch (err) {
      fail("before the start", err instanceof Error ? err.message : String(err));
    }
  }
  return result;
}

function driveService(
  service: TimetabledService<TrainProfile>, signals: NetworkSignals, result: Result, fail: (where: string, cause: string) => void, others?: Awaited<ReturnType<typeof trafficFor>>,
): void {
  const { unit } = service, train = `${service.category} ${service.number}`;
  let readyS: number | undefined;
  for (const run of service.runs) {
    const { calls } = run;
    for (const [where, cause] of trackFaults(run, service.lengthM, unit.spec.gaugeMm === 1000 ? STEEPEST.metre : STEEPEST.broad)) fail(where, cause);
    for (const c of calls) if (c.platform && !c.fits) result.shortPlatforms.push(`${c.station.name}: ${Math.round(c.platform.toM - c.platform.fromM)} m for ${unit.name}, ${service.lengthM} m`);
    result.km += calls.at(-1)!.posM / 1000;

    const driven = drive({ ...run, runner: { ...run.runner, protection: protectionOn(unit, run, signals) } }, unit.physics, readyS, others && {
      traffic: others.traffic, run: service.runs.indexOf(run),
      offsetS: others.player.runs[0].calls[0].depS! - parseClock(run.runner.anchor.wallClock),
    }, opts.screen ? createScreenDriver(unit.physics) : undefined);
    for (const g of driven.signals) {
      result.signals.by++;
      if (g.aspect !== "green") result.signals.notGreen++;
      if (g.assumed) result.signals.assumed++;
      if (g.atSight) result.signals.atSight++;
      if (g.stood) result.signals.stoodAt.push(whereabouts(run, g.posM));
    }
    result.signals.passed += driven.scorecard.signals?.passed ?? 0;
    result.signals.heldS += driven.scorecard.signals?.heldS ?? 0;
    if (driven.scorecard.signals?.passed) fail("a signal", `passed ${driven.scorecard.signals.passed} at danger`);
    readyS = driven.clockS;
    for (const o of driven.overruns) fail(o.station, `ran past it at ${o.kmh.toFixed(0)} km/h, handle at ${o.notch}, on a slope of ${(o.gradient * 1000).toFixed(0)} per thousand`);
    if (!driven.finished) fail(whereabouts(run, driven.posM), "stands still and cannot go on");
    let stops = driven.overruns.length;
    for (const e of driven.events) {
      if (e.type === "stop") {
        stops++;
        result.stopErrors.push(e.errorM);
        if (e.score == null) fail(e.station, "the track ends inside the stop band, so stopping there proves nothing");
        if (Math.abs(e.errorM) > BAND_M) fail(e.station, `accepted ${e.errorM} m off`);
      } else if (e.type === "arrival") result.arrivals.push({ train, station: e.station, lateS: e.deltaS });
      else if (e.type === "departure") result.departures.push(e.deltaS);
      else if (e.type === "system-brake" || (e.type === "eb" && e.reason === "system")) {
        result.systemEbs++;
        if (opts.screen) fail(whereabouts(run, e.posM), `the system braked: ${e.cause}`);
      }
    }
    if (driven.finished && stops !== calls.length - 1) fail(calls.at(-1)!.station.name, `the runner saw ${stops} stops of ${calls.length - 1}`);
    result.overspeedS += driven.scorecard.penalties.find((p) => p.reason === "overspeed")?.count ?? 0;
    result.rides.push(driven.scorecard.axes.driving.score ?? 0);

    for (let i = 1; i < calls.length; i++) {
      const [a, b] = [calls[i - 1], calls[i]], cpS = (b.arr!.getTime() - a.dep!.getTime()) / 1000, bestS = quickest(run, unit.physics, a.posM, b.posM);
      result.legs.push({
        from: a.station.name, to: b.station.name, unit: unit.name, km: (b.posM - a.posM) / 1000, cpS, bestS,
        why: bestS > cpS + ROUNDING_S ? reason(run, unit.physics, a.posM, b.posM, cpS) : "",
      });
    }
  }
}

const whereabouts = (run: ServiceRun, posM: number) => {
  const next = run.calls.find((c) => c.posM > posM);
  return next ? `${((next.posM - posM) / 1000).toFixed(1)} km before ${next.station.name}` : `past ${run.calls.at(-1)!.station.name}`;
};

/** What is wrong with the track itself, from the tail at the first stop to the nose at the last. */
function trackFaults(run: ServiceRun, lengthM: number, steepest: number): [where: string, cause: string][] {
  const faults: [string, string][] = [];
  for (const c of run.calls) if (!c.platform) faults.push([c.station.name, "no platform beside the track"]);
  const { path: p, pathZ: z, railed: [from, to], fit } = run.track, end = run.calls.at(-1)!.posM;
  let s = -fit[0][1] + Math.hypot(p[2] - p[0], p[3] - p[1]) * from, tail = from, behind = s, slope: number | null = null;
  const seen = new Set<string>();
  const once = (kind: string, posM: number, cause: string) => { if (!seen.has(kind)) { seen.add(kind); faults.push([whereabouts(run, posM), cause]); } };
  if (s > -lengthM) once("tail", 0, `the train's tail is ${(s + lengthM).toFixed(0)} m off the end of the track`);
  for (let i = from + 1; i <= to; i++) {
    const step = Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]), rise = (z[i] - z[i - 1]) / step;
    s += step;
    if (s < -lengthM || s - step > end) { slope = rise; continue; }
    if (step > 12) once("gap", s, `a gap of ${step.toFixed(0)} m in the track`);
    if (slope != null && step > 2 && Math.abs(rise - slope) > KINK) once("kink", s, `the rail's height jumps: from ${(slope * 1000).toFixed(0)} to ${(rise * 1000).toFixed(0)} per thousand in one step`);
    if (step > 2) slope = rise;
    while (s - behind > 100) { tail++; behind += Math.hypot(p[2 * tail] - p[2 * tail - 2], p[2 * tail + 1] - p[2 * tail - 1]); }
    const grade = (z[i] - z[tail]) / Math.max(50, s - behind);
    if (Math.abs(grade) > steepest) once("steep", s, `${(grade * 1000).toFixed(0)} per thousand over 100 m`);
  }
  return faults;
}

// ── What the best driving could do ────────────────────────────────────────
/** Seconds from a stand to a stand: full power, three quarters of the brake, right up to every limit. */
function quickest(run: ServiceRun, phys: TrainPhysics, fromM: number, toM: number, limitOf = (l: ServiceRun["limits"][number]) => l.kmh): number {
  const n = Math.max(2, Math.ceil((toM - fromM) / 10)), ds = (toM - fromM) / n, v2 = new Float64Array(n + 1), slopes = new Float64Array(n + 1);
  const limits = feltBy(run.limits, run.runner.lengthM!);
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const at = fromM + i * ds;
    while (k < limits.length - 1 && limits[k + 1].fromM <= at) k++;
    v2[i] = (Math.min(limitOf(limits[k]), phys.maxSpeed) / 3.6) ** 2;
    slopes[i] = 9.81 * run.gradient(at);
  }
  v2[0] = v2[n] = 0;
  for (let i = n - 1; i > 0; i--) v2[i] = Math.min(v2[i], v2[i + 1] + 2 * ds * Math.max(0.05, 0.75 * phys.maxBrake + phys.rolling + slopes[i]));
  let t = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.sqrt(v2[i]), pull = phys.maxAccel * teFactor(phys, v * 3.6) - phys.rolling - slopes[i];
    v2[i + 1] = Math.min(v2[i + 1], Math.max(1, v2[i] + 2 * ds * pull));
    t += (2 * ds) / (v + Math.sqrt(v2[i + 1]) || 0.1);
  }
  return t;
}

/** Why a leg cannot be run in CP's time: whichever single thing, taken away, makes it possible. */
function reason(run: ServiceRun, phys: TrainPhysics, a: number, b: number, cpS: number): string {
  const kept = (p: TrainPhysics, limitOf?: (l: ServiceRun["limits"][number]) => number) => quickest(run, p, a, b, limitOf) <= cpS + ROUNDING_S;
  const strong = { ...phys, teCurve: undefined };
  if (kept(phys, (l) => (l.assumed ? Infinity : l.kmh))) return "30 km/h assumed where no limit is posted";
  if (kept(strong)) return "the Unit's pull at speed";
  if (kept(phys, () => Infinity)) return "the posted limits";
  if (kept({ ...strong, maxSpeed: Infinity }, () => Infinity)) return "limits and pull together";
  return "no train could";
}

// ── The report ────────────────────────────────────────────────────────────
const quantile = (xs: number[], q: number) => xs.toSorted((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];
const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
const signed = (s: number) => (s < 0 ? "-" : "+") + clock(Math.abs(s));
const isShort = (l: Leg) => l.bestS > l.cpS + ROUNDING_S;

function report(results: Result[], of: number, tookS: number): void {
  const good = results.filter((r) => !r.failures.length), byRail = results.filter((r) => !r.bus), say = console.log;
  say(`${good.length} of ${of} stopping patterns driven from end to end, stopping within ${BAND_M} m at every call`);
  for (const r of results.filter((v) => v.failures.length)) {
    say(`  FAILED ${r.path} (${r.trains[0]}, ${r.unit})`);
    for (const f of r.failures.slice(0, 5)) say(`    ${f.where}: ${f.cause}`);
    if (r.failures.length > 5) say(`    and ${r.failures.length - 5} more`);
  }

  const errors = results.flatMap((r) => r.stopErrors.map(Math.abs));
  const arrivals = byRail.flatMap((r) => r.arrivals).sort((a, b) => b.lateS - a.lateS), late = arrivals.map((a) => a.lateS);
  const departures = byRail.flatMap((r) => r.departures), share = (list: number[], ok: (v: number) => boolean) => `${((100 * list.filter(ok).length) / list.length).toFixed(0)}%`;
  if (errors.length) say(`\nstopping error: median ${quantile(errors, 0.5).toFixed(2)} m, worst ${quantile(errors, 1).toFixed(2)} m, over ${errors.length} stops`);
  if (late.length) {
    say(`arrivals against CP: median ${signed(quantile(late, 0.5))}, ${share(late, (v) => Math.abs(v) <= 15)} within 15 s, ${share(late, (v) => v <= 60)} no more than a minute late; `
      + `latest ${signed(late[0])} (${arrivals[0].train} at ${arrivals[0].station}), earliest ${signed(late.at(-1)!)}`);
    say(`departures: ${share(departures, (v) => v <= 15)} within 15 s of time, latest ${signed(quantile(departures, 1))}`);
  }
  say(`overspeed: ${results.reduce((n, r) => n + r.overspeedS, 0)} s; brakes put in by the system: ${results.reduce((n, r) => n + r.systemEbs, 0)}; `
    + `ride quality: median ${quantile(results.flatMap((r) => r.rides), 0.5).toFixed(0)} of 100, worst ${quantile(results.flatMap((r) => r.rides), 0).toFixed(0)}`);
  if (opts.traffic) {
    const sum = (of: (s: Result["signals"]) => number) => results.reduce((n, r) => n + of(r.signals), 0), by = sum((s) => s.by), held = results.filter((r) => r.signals.heldS > 0);
    say(`\nsignals: went by ${by}, ${((100 * sum((s) => s.assumed)) / by).toFixed(0)}% of them assumed; ${((100 * sum((s) => s.notGreen)) / by).toFixed(1)}% did not show green; passed at danger: ${sum((s) => s.passed)}, at sight after standing: ${sum((s) => s.atSight)}`);
    say(`kept waiting at signals: ${sum((s) => s.heldS)} s in all, by ${held.length} of ${results.length} trains`);
    for (const r of held.sort((a, b) => b.signals.heldS - a.signals.heldS).slice(0, 25)) say(`  ${String(r.signals.heldS).padStart(5)} s  ${r.trains[0]}, ${r.path}: ${r.signals.stoodAt.slice(0, 3).join("; ") || "at a platform"}`);
  }

  const legs = byRail.flatMap((r) => r.legs), short = legs.filter(isShort);
  say(`\nlegs that no driving can keep to CP's time: ${short.length} of ${legs.length}; another ${legs.filter((l) => l.bestS > l.cpS).length - short.length} are short by less than its rounding, ${ROUNDING_S} s`);
  for (const [cause, list] of [...Map.groupBy(short, (l) => l.why)].sort((a, b) => b[1].length - a[1].length)) say(`  ${String(list.length).padStart(5)}  ${cause}`);
  const worst = (list: Leg[], worth: (l: Leg) => number) => [...Map.groupBy(list, (l) => `${l.from} > ${l.to}, ${l.unit}`)]
    .map(([name, same]) => ({ name, ...same.toSorted((a, b) => worth(b) - worth(a))[0] })).sort((a, b) => worth(b) - worth(a));
  if (short.length) say("  the worst, by how much they are short:");
  for (const l of worst(short, (v) => v.bestS - v.cpS).slice(0, 15)) say(`    ${signed(l.bestS - l.cpS)}  ${l.name}: ${l.km.toFixed(1)} km, CP ${clock(l.cpS)}, best ${clock(l.bestS)} (${l.why})`);
  if (legs.length) say("CP's fastest legs, and the best this train could do:");
  for (const l of worst(legs, (v) => v.km / v.cpS).slice(0, 10)) say(`    ${((l.km / l.cpS) * 3600).toFixed(0)} km/h, could ${((l.km / l.bestS) * 3600).toFixed(0)}  ${l.name}: ${l.km.toFixed(1)} km`);

  say("\ntrain type     services  patterns  driven  median late  legs short");
  const services = (list: Result[]) => list.reduce((n, r) => n + r.services, 0);
  for (const [unit, list] of [...Map.groupBy(results, (r) => r.unit)].sort((a, b) => services(b[1]) - services(a[1]))) {
    const railed = list.filter((r) => !r.bus), s = railed.flatMap((r) => r.arrivals.map((a) => a.lateS));
    say([unit.padEnd(14), String(services(list)).padStart(8), String(list.length).padStart(9), String(list.filter((r) => !r.failures.length).length).padStart(7),
      (s.length ? signed(quantile(s, 0.5)) : "-").padStart(12), String(railed.flatMap((r) => r.legs).filter(isShort).length).padStart(11)].join(" "));
  }
  say(`\nplatforms shorter than the train: ${new Set(results.flatMap((r) => r.shortPlatforms)).size}`);
  say(`patterns that a bus runs these days, driven as their train and left out of the times: ${results.length - byRail.length}`);
  say(`${opts.traffic ? results.length : results.reduce((n, r) => n + r.trains.length, 0)} trains, ${results.reduce((n, r) => n + r.km, 0).toFixed(0)} km, in ${tookS.toFixed(0)} s`);
}

// ── The processes ─────────────────────────────────────────────────────────
if (process.send) {
  const sources = openSources(opts), signals = openSignals(opts);
  process.on("message", async (id: string) => process.send!(await drivePattern(sources, signals, id)));
  process.send(null);
} else {
  const began = performance.now(), paths = pathsInUse(readJson(path.join(opts.network, "paths.json")), readJson(opts.timetable));
  const unknown = only.filter((id) => !paths.some((p) => p.id === id));
  if (unknown.length) throw new Error(`no such path: ${unknown.join(", ")}`);
  const length = new Map(paths.map((p) => [p.id, p.runs.reduce((n, r) => n + r.lengthM, 0)]));
  const queue = paths.map((p) => p.id).filter((id) => !only.length || only.includes(id)).sort((a, b) => length.get(b)! - length.get(a)!);
  const of = queue.length, results: Result[] = [];
  await Promise.all(Array.from({ length: Math.min(PROCESSES, of) }, () => new Promise<void>((done, broken) => {
    const child = fork(import.meta.filename, process.argv.slice(2));
    child.on("message", (r: Result | null) => {
      if (r) results.push(r);
      const next = queue.shift();
      if (next) child.send(next); else child.disconnect();
    });
    child.on("exit", (code) => (code ? broken(new Error(`a process ended with code ${code}`)) : done()));
  })));
  report(results, of, (performance.now() - began) / 1000);
  process.exitCode = results.length === of && results.every((r) => !r.failures.length) ? 0 : 1;
}
