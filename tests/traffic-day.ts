// ─────────────────────────────────────────────────────────────────────────
//  pnpm traffic:day — every train of one day on the network at once, with a
//  watcher that checks every second that no two share a protected stretch, that
//  none passes a red, and that all get to the end of their run.
//
//    pnpm traffic:day                     a Wednesday, 03:00 to 04:00 the next day
//    pnpm traffic:day 2027-01-17          another date
//    --from 6 --to 10                     only these hours
//    --country japan                      another country's trains
//    --blind N                            train N sees no signals, to see the check fail
//
//  Trains that wait for one another although all are on time are listed: each
//  points to a mistake in a path, a platform, a time or a block.
//
//  Needs timetable/timetable.json, which is not committed: `pnpm timetable` makes it.
// ─────────────────────────────────────────────────────────────────────────

import { parseArgs } from "node:util";

import { trafficServices } from "../src/content/traffic-services.ts";
import { clocksOf } from "../src/content/timetable.ts";
import { createTraffic } from "../src/engine/traffic.ts";
import { filesOf, openSignals, openSources } from "./sources.ts";
import { watch } from "./traffic-check.ts";

import type { Fault } from "./traffic-check.ts";
import type { Train } from "../src/engine/traffic.ts";

const { values: opts, positionals: [date = "2027-01-13"] } = parseArgs({
  allowPositionals: true,
  options: { from: { type: "string", default: "3" }, to: { type: "string", default: "28" }, blind: { type: "string" }, country: { type: "string", default: "portugal" } },
});
const HOUR = 3600;
/** A wait worth listing (s), and the longest that anything in the rules explains. */
const NOTED_S = 30, TOO_LONG_S = 1800;

const began = performance.now(), startS = Number(opts.from) * HOUR, endS = Number(opts.to) * HOUR;
const files = filesOf(opts.country), sources = openSources(files), signals = openSignals(files), midnight = clocksOf(sources.timetable).moment(date, "00:00");
const at = (s: number) => new Date(midnight.getTime() + s * 1000);
const services = await trafficServices(sources, at(startS), at(endS - 2 * HOUR), midnight);
const traffic = createTraffic({ signals, services, startS }), look = watch(signals);

const clock = (s: number) => new Date((Math.round(s) % 86400) * 1000).toISOString().slice(11, 19);
const name = (t: Train) => `${t.service.category} ${t.service.number}`;
const blind = opts.blind ? traffic.trains.find((t) => t.service.number === Number(opts.blind)) : undefined;
if (opts.blind && !blind) throw new Error(`train ${opts.blind} does not run on ${date}`);

const faults: Fault[] = [], why = new Map<string, { train: Train; before: string; reason: string; key: string }>();
let steps = 0, most = 0;

/** Why a train has been standing for a while, before whoever is in its way has gone. */
function explain(t: Train): void {
  const h = t.record.held.at(-1);
  if (!h || h.seconds !== 5 || h.at + h.seconds < traffic.clockS() - 1) return;
  const { on, lockedIn } = traffic.waitsFor(t);
  const o = (t.gives?.signal === h.signal && !on.length ? t.gives.to : on[0] ?? lockedIn.find((v) => v !== t)) as Train | undefined;
  const place = o && (o.standing ? `standing at ${o.calls[o.call].name}` : `on the way to ${o.calls[o.call + 1]?.name}`);
  const key = !o ? "nobody" : !on.length && t.gives?.signal === h.signal ? "gives way to a train booked before it"
    : o.atEnd || (o.call === 0 && o.standing) ? "its platform is taken by a train that ends or starts there"
    : o.standing ? "a train that has stopped is on its track"
    : t.way.sections.some((i) => o.way.sections.includes(-i)) && !t.way.sections.slice(-40).some((i) => o.way.sections.includes(i)) ? "an opposing train has the track"
    : "follows a train";
  why.set(`${name(t)} ${h.at}`, { train: t, before: h.before, key, reason: o ? `${name(o)}, ${place}` : "" });
}

for (let s = startS; s < endS; s++) {
  if (blind && traffic.running.includes(blind)) { blind.stopAt = blind.way?.main.length ?? 0; blind.askS = Infinity; }
  traffic.tick(1);
  steps++;
  most = Math.max(most, traffic.running.length);
  if (faults.length < 10_000) faults.push(...look(traffic));
  for (const t of traffic.running) explain(t);
}

// ── The report ────────────────────────────────────────────────────────────
const say = console.log, quantile = (xs: number[], q: number) => xs.toSorted((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];
const out = traffic.trains.filter((t) => t.service.runs.at(-1)!.calls.at(-1)!.arrS! < endS - HOUR && t.service.runs[0].calls[0].depS! > startS);
const unfinished = out.filter((t) => !(t.run === t.service.runs.length - 1 && t.record.arrivals.at(-1)?.name === t.calls.at(-1)!.name));
const held = traffic.trains.flatMap((t) => t.record.held.map((h) => ({ ...h, train: t }))), late = out.flatMap((t) => t.record.arrivals.map((a) => a.lateS));
const longest = held.toSorted((a, b) => b.seconds - a.seconds)[0];

say(`${date}, ${clock(startS)} to ${clock(endS)}: ${services.length} trains, at most ${most} at once, looked at ${steps} times`);
for (const kind of ["shares a block", "opposing on a single line", "passed a red", "jumped", "too fast"] as const) {
  const these = faults.filter((f) => f.kind === kind);
  say(`  ${kind}: ${these.length}${these.length ? `, first ${these.slice(0, 3).map((f) => `${clock(f.atS)} ${f.what}`).join("; ")}` : ""}`);
}
say(`  did not get to the end of its run: ${unfinished.length}${unfinished.length ? ` (${unfinished.slice(0, 8).map(name).join(", ")})` : ""}`);
say(`  longest wait at a signal: ${longest ? `${longest.seconds} s, ${name(longest.train)} before ${longest.before} at ${clock(longest.at)}` : "none"}`);
say(`arrivals: ${late.length}, median ${quantile(late, 0.5)} s late, 90% within ${quantile(late, 0.9)} s, 99% within ${quantile(late, 0.99)} s, latest ${quantile(late, 1)} s`);
const waited = new Set(held.filter((h) => h.seconds >= NOTED_S).map((h) => h.train)), total = held.reduce((n, h) => n + h.seconds, 0);
const behind = out.filter((t) => t.record.arrivals.some((a) => a.lateS >= 60)).length;
say(`waiting at signals: ${total} s in all, ${(total / services.length).toFixed(1)} s for each train; ${waited.size} trains wait ${NOTED_S} s or more; ${behind} are a minute late or more at some stop`);
for (const [key, list] of Map.groupBy([...why.values()], (w) => w.key)) {
  const seconds = (w: (typeof list)[number]) => w.train.record.held.find((h) => why.get(`${name(w.train)} ${h.at}`) === w)?.seconds ?? 0;
  const long = list.filter((w) => seconds(w) >= NOTED_S).sort((a, b) => seconds(b) - seconds(a));
  if (long.length) say(`\n${key}: ${long.length}`);
  for (const [where, same] of [...Map.groupBy(long, (w) => w.before)].slice(0, 14)) {
    say(`  before ${where}: ${same.slice(0, 5).map((w) => `${name(w.train)} ${seconds(w)} s (${w.reason})`).join("; ")}${same.length > 5 ? `; and ${same.length - 5} more` : ""}`);
  }
}
say(`\n${((performance.now() - began) / 1000).toFixed(0)} s`);
process.exitCode = faults.length || unfinished.length || (longest?.seconds ?? 0) > TOO_LONG_S ? 1 : 0;
