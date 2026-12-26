// ─────────────────────────────────────────────────────────────────────────
//  pnpm drive:late — what a late or early Player does to the other trains.
//
//    pnpm drive:late                 3, 10 and 30 minutes late on five lines, and 2 minutes early
//    pnpm drive:late 521:600 ...     these trains, late by so many seconds (early: a minus)
//
//  The autopilot drives, and stands at its first station until it is as late as
//  asked. Every run is watched like `pnpm traffic:day`, and compared with the same
//  train on time: who else came late, and by how much.
//
//  Needs timetable/timetable.json, which is not committed: `pnpm timetable` makes it.
// ─────────────────────────────────────────────────────────────────────────

import { fork } from "node:child_process";

import { timetabledService } from "../src/content/timetabled-service.ts";
import { formatClock, parseClock } from "../src/engine/service-runner.ts";
import { drive } from "./drive.ts";
import { openSignals, openSources, trafficFor } from "./sources.ts";
import { watch } from "./traffic-check.ts";

import type { Driven } from "./drive.ts";
import type { Fault } from "./traffic-check.ts";

const DATE = "2027-01-13", PROCESSES = 4, NOTED_S = 60, SETTLE_S = 5400;
const CASES: [line: string, train: number][] = [
  ["Norte, double track", 521], ["Sintra, suburban", 18242], ["Douro, single track", 995], ["Minho, single track", 851], ["Beira Baixa, single track", 5621],
];
const LATE_S = [180, 600, 1800];

interface Outcome {
  train: number; lateS: number; finished: boolean; faults: Fault[]; arrivesLateS: number | null; heldS: number; passed: number;
  signals: Driven["signals"]; others: Record<string, number>; stuck: string[];
}

async function run(number: number, lateS: number): Promise<Outcome> {
  const sources = openSources(), plan = openSignals(), service = (await timetabledService(sources, number, DATE))!, earlyS = Math.max(0, -lateS);
  const { traffic, player } = await trafficFor(sources, plan, service, { earlyS }), look = watch(plan);
  const faults: Fault[] = [], signals: Driven["signals"] = [];
  let readyS: number | undefined, last: Driven | null = null, heldS = 0, passed = 0, at = 0;
  // The watcher looks once a second, also through the dead time that the runner skips.
  const tick = traffic.tick;
  traffic.tick = (dt, me) => {
    for (let left = dt; left > 0; left -= 1) {
      tick(Math.min(1, left), me);
      if (Math.floor(traffic.clockS()) !== at) { at = Math.floor(traffic.clockS()); faults.push(...look(traffic)); }
    }
  };
  for (const [i, r] of service.runs.entries()) {
    const wallClock = formatClock(parseClock(r.runner.anchor.wallClock) - earlyS), shifted = { ...r, runner: { ...r.runner, anchor: { ...r.runner.anchor, wallClock } } };
    last = drive(shifted, service.unit.physics, readyS, { traffic, run: i, offsetS: player.runs[0].calls[0].depS! - parseClock(wallClock), lingerS: i ? 0 : Math.max(0, lateS) });
    readyS = last.clockS;
    heldS += last.scorecard.signals?.heldS ?? 0; passed += last.scorecard.signals?.passed ?? 0;
    signals.push(...last.signals);
    if (!last.finished) break;
  }
  for (let s = 0; s < SETTLE_S; s++) traffic.tick(1);
  const others: Outcome["others"] = {};
  for (const t of traffic.trains) if (!t.driven && t.record.arrivals.length) others[`${t.service.category} ${t.service.number}`] = Math.max(...t.record.arrivals.map((a) => a.lateS));
  const stuck = traffic.running.filter((t) => !t.driven && (t.record.held.at(-1)?.seconds ?? 0) > 1800 && t.vel === 0 && !t.standing).map((t) => `${t.service.category} ${t.service.number}`);
  const end = last!.events.findLast((e) => e.type === "arrival");
  return { train: number, lateS, finished: last!.finished, faults, arrivesLateS: end ? end.deltaS - earlyS : null, heldS, passed, signals, others, stuck };
}

const clock = (s: number) => `${s < 0 ? "-" : "+"}${Math.floor(Math.abs(s) / 60)}:${String(Math.round(Math.abs(s)) % 60).padStart(2, "0")}`;

if (process.send) {
  process.on("message", async ([number, lateS]: [number, number]) => process.send!(await run(number, lateS)));
  process.send(null);
} else {
  const asked = process.argv.slice(2).map((a) => a.split(":").map(Number) as [number, number]);
  const cases = asked.length ? asked : [...CASES.flatMap(([, n]) => LATE_S.map((s): [number, number] => [n, s])), [18242, -120] as [number, number], [521, -120] as [number, number]];
  const queue = [...new Set(cases.map(([n]) => n))].map((n): [number, number] => [n, 0]).concat(cases), out: Outcome[] = [], began = performance.now();
  await Promise.all(Array.from({ length: Math.min(PROCESSES, queue.length) }, () => new Promise<void>((done, broken) => {
    const child = fork(import.meta.filename);
    child.on("message", (r: Outcome | null) => {
      if (r) out.push(r);
      const next = queue.shift();
      if (next) child.send(next); else child.disconnect();
    });
    child.on("exit", (code) => (code ? broken(new Error(`a process ended with code ${code}`)) : done()));
  })));
  let bad = 0;
  for (const [n, lateS] of cases) {
    const r = out.find((o) => o.train === n && o.lateS === lateS)!, base = out.find((o) => o.train === n && o.lateS === 0)!;
    const wrong = [...r.faults.map((f) => `${formatClock(f.atS)} ${f.kind}: ${f.what}`), ...(r.finished ? [] : ["the Player never got home"]), ...(r.passed ? ["passed a signal at danger"] : []), ...r.stuck.map((t) => `${t} waits for ever`)];
    if (wrong.length) bad++;
    const hit = Object.entries(r.others).map(([t, s]) => [t, s - (base.others[t] ?? 0)] as const).filter(([, s]) => s >= NOTED_S).sort((a, b) => b[1] - a[1]);
    const notGreen = (o: Outcome) => o.signals.filter((g) => g.aspect !== "green").length;
    console.log(`${(CASES.find(([, t]) => t === n)?.[0] ?? "").padEnd(27)} ${n}, ${lateS < 0 ? "early" : "late"} ${clock(Math.abs(lateS)).slice(1)}: home ${r.arrivesLateS == null ? "never" : clock(r.arrivesLateS)}, waited ${r.heldS} s at signals, ${notGreen(r)} of ${r.signals.length} not green (${notGreen(base)} when it is on time)`);
    console.log(`${" ".repeat(28)}${hit.length} others a minute later than when it is on time${hit.length ? `: ${hit.slice(0, 6).map(([t, s]) => `${t} ${clock(s)}`).join(", ")}${hit.length > 6 ? ", ..." : ""}` : ""}`);
    for (const w of wrong.slice(0, 4)) console.log(`${" ".repeat(28)}WRONG: ${w}`);
  }
  console.log(`\n${cases.length - bad} of ${cases.length} without a fault, in ${((performance.now() - began) / 1000).toFixed(0)} s`);
  process.exitCode = bad ? 1 : 0;
}
