// The other trains and the signals between them, on two small made-up railways,
// with the same watcher as `pnpm traffic:day`.
//
// SINGLE: Alfa, 5 km of single line, Bravo with a loop, 5 km more, Charlie. Two
// tracks at each end, one block from station to station.
//
//   1 ──┐                   ┌─ 3 ─┐                   ┌── 6
//       ├──────── 2 ────────┤     ├──────── 5 ────────┤
//   8 ──┘                   └─ 4 ─┘                   └── 7
//
// TWO: the same with a second loop 5 km further, Delta, before Charlie.
//
// DOUBLE: one track of a double line, 8 km, with a signal every 900 m and a halt.

import fs from "node:fs";
import path from "node:path";

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { timetabledService } from "../src/content/timetabled-service.ts";
import { trainsAround } from "../src/content/traffic-services.ts";
import { createAutopilot } from "../src/engine/autopilot.ts";
import { parseClock } from "../src/engine/service-runner.ts";
import { createTraffic, PATIENCE_S, READY_S } from "../src/engine/traffic.ts";
import { reason, shows } from "../src/route/drive-traffic.ts";
import { validate } from "../tools/schema-validate.ts";
import { drive } from "./drive.ts";
import { openSignals, openSources, ROOT } from "./sources.ts";
import { watch } from "./traffic-check.ts";

import type { ServiceView } from "../src/engine/service-runner.ts";
import type { Traffic, TrafficService } from "../src/engine/traffic.ts";
import type { NetworkSignals } from "../schemas/types.js";

type Signal = NetworkSignals["signals"][number];
const signal = (section: number, at: number, facing: 1 | -1, kind: Signal["kind"]): Signal => ({ section, at, facing, kind, system: 0, assumed: true });
const section = (id: number, joints: [number, number], lengthM: number, from: number, kmh = 100) => ({ id, joints, lengthM, ends: [from, 0, from + lengthM, 0], limits: [[0, kmh, kmh, null]] });
const plan = (block: "automatic" | "interposed", rest: Pick<NetworkSignals, "sections" | "switches" | "signals" | "loops">): NetworkSignals => ({
  source: { map: "made up", asOf: "today", tool: "none", systems: "made up" }, systems: [{ block, protection: "convel" }], ...rest,
});

const A = { stop: "a", from: 100, to: 300 }, B = { stop: "b", from: 150, to: 350 }, C = { stop: "c", from: 100, to: 300 };
const SINGLE = plan("interposed", {
  sections: [section(1, [1, 3], 400, 0), section(8, [2, 3], 400, 0), section(2, [3, 4], 5000, 400), section(3, [4, 5], 500, 5400), section(4, [4, 5], 500, 5400, 40),
    section(5, [5, 6], 5000, 5900), section(6, [6, 7], 400, 10900), section(7, [6, 8], 400, 10900)],
  switches: [3, 4, 5, 6],
  signals: [
    signal(1, 380, 1, "starting"), signal(8, 380, 1, "starting"), signal(2, 240, -1, "home"), signal(2, 4760, 1, "home"), signal(2, 3900, 1, "distant"),
    ...[3, 4].flatMap((i) => [signal(i, 480, 1, "starting"), signal(i, 20, -1, "starting")]),
    signal(5, 240, -1, "home"), signal(5, 4760, 1, "home"), signal(6, 20, -1, "starting"), signal(7, 20, -1, "starting"),
  ],
  loops: [
    ...[3, 4].flatMap((i) => [{ after: 2, over: [i], before: 5, platforms: [B] }, { after: -5, over: [-i], before: -2, platforms: [B] }]),
    { after: 5, over: [7], platforms: [C] }, { after: 5, over: [6], platforms: [C] }, { over: [-7], before: -5, platforms: [C] }, { over: [-6], before: -5, platforms: [C] },
    { after: -2, over: [-8], platforms: [A] }, { after: -2, over: [-1], platforms: [A] }, { over: [8], before: 2, platforms: [A] }, { over: [1], before: 2, platforms: [A] },
  ],
});
const D = { stop: "d", from: 150, to: 350 };
const TWO = plan("interposed", {
  sections: [section(1, [1, 3], 400, 0), section(2, [3, 4], 5000, 400), section(3, [4, 5], 500, 5400), section(4, [4, 5], 500, 5400, 40), section(5, [5, 10], 1000, 5900), section(10, [10, 11], 2000, 6900), section(11, [11, 6], 2000, 8900),
    section(6, [6, 7], 500, 10900), section(7, [6, 7], 500, 10900, 40), section(8, [7, 8], 5000, 11400), section(9, [8, 9], 400, 16400), section(12, [8, 12], 400, 16400)],
  switches: [3, 4, 5, 6, 7, 8],
  signals: [
    signal(1, 380, 1, "starting"), ...[2, 8].flatMap((i) => [signal(i, 240, -1, "home"), signal(i, 4760, 1, "home")]), signal(5, 240, -1, "home"), signal(11, 1760, 1, "home"),
    ...[3, 4, 6, 7].flatMap((i) => [signal(i, 480, 1, "starting"), signal(i, 20, -1, "starting")]), signal(9, 20, -1, "starting"), signal(12, 20, -1, "starting"),
  ],
  loops: [
    ...[3, 4].flatMap((i) => [{ after: 2, over: [i], before: 5, platforms: [B] }, { after: -5, over: [-i], before: -2, platforms: [B] }]),
    ...[6, 7].flatMap((i) => [{ after: 11, over: [i], before: 8, platforms: [D] }, { after: -8, over: [-i], before: -11, platforms: [D] }]),
  ],
});
const DOUBLE = plan("automatic", {
  sections: [section(1, [1, 2], 8000, 0, 140), section(2, [2, 3], 400, 8000), section(3, [2, 4], 400, 8000)],
  switches: [2],
  signals: [...[900, 1800, 2700, 3600, 4500, 5400, 6300].map((at) => signal(1, at, 1, "block")), signal(1, 7700, 1, "home")],
  loops: [],
});

/** The same railway with what another kind of line has on it. */
const worked = (on: NetworkSignals, system: NetworkSignals["systems"][number], signals = on.signals, kmh?: number): NetworkSignals => ({
  ...on, systems: [system], signals, sections: kmh ? on.sections.map((s) => ({ ...s, limits: [[0, kmh, kmh, null]] })) : on.sections,
});
const DISTANTS = worked(DOUBLE, { block: "automatic-distants", protection: "convel" }, [
  ...[3000, 5400].flatMap((at) => [signal(1, at - 1000, 1, "distant"), signal(1, at, 1, "block")]), signal(1, 6700, 1, "distant"), signal(1, 7700, 1, "home"),
]);
const CASCAIS = worked(DOUBLE, { block: "automatic", protection: "brake" }, DOUBLE.signals, 90);
const TELEPHONE = worked(SINGLE, { block: "telephone" });
const SIMPLIFIED = worked(SINGLE, { block: "simplified" }, SINGLE.signals.filter((g) => g.kind !== "distant"), 50);

const PHYSICS = { maxAccel: 0.8, maxBrake: 1, ebBrake: 1.2, rolling: 0.05, maxSpeed: 120 };
let number = 0;
/** `times` are the arrival and departure at each call, in seconds. */
function service(sections: number[], calls: [stop: string, atM: number][], times: [number, number][], over: Partial<TrafficService> = {}): TrafficService {
  return {
    number: ++number, category: "R", train: "unit", coupledUnits: 1, lengthM: 100, physics: PHYSICS, tilts: false,
    runs: [{ sections, calls: calls.map(([stop, atM], i) => ({ stop, name: stop.toUpperCase(), atM, platform: [atM - 100, atM + 100],
      arrS: i ? times[i][0] : null, depS: i < calls.length - 1 ? times[i][1] : null })) }], ...over,
  };
}
const east = (times: [number, number][], over = {}) => service([1, 2, 3, 5, 6], [["a", 200], ["b", 5650], ["c", 11100]], times, over);
const west = (times: [number, number][], over = {}) => service([-6, -5, -3, -2, -1], [["c", 200], ["b", 5650], ["a", 11100]], times, over);

/** Runs on, watched, until a moment or until `done`. */
function run(traffic: Traffic, on: NetworkSignals, untilS: number, each?: () => void): void {
  const look = watch(on);
  while (traffic.clockS() < untilS) {
    traffic.tick(1);
    assert.deepEqual(look(traffic), []);
    each?.();
  }
}

/** The Player drives the first run of `me`: no sooner than booked, as the signals allow, and to be on time at the next stop. Tells how long after its time it left each stop, how late it came to the next, and why it was kept at a platform. */
function play(on: NetworkSignals, me: TrafficService, ...others: TrafficService[]) {
  const { calls } = me.runs[0], traffic = createTraffic({ signals: on, services: [me, ...others], startS: calls[0].depS! - 60, player: me }), look = watch(on);
  const at = { run: 0, noseM: calls[0].atM + 50, vel: 0 }, left: number[] = [], late: number[] = [], why = new Set<string>();
  let leavesS = calls[0].depS!;
  while (late.length < calls.length - 1 && traffic.clockS() < 5000) {
    traffic.tick(1, at);
    assert.deepEqual(look(traffic), []);
    const s = traffic.clockS(), next = calls[late.length + 1], signal = traffic.signalAhead(), there = next.atM + 50 - at.noseM;
    if (s < leavesS) continue;
    if (!at.vel && signal?.kind === "starting" && signal.aspect === "red") { why.add(reason(traffic.waitsAt()!, signal)); continue; }
    if (left.length === late.length) left.push(s - calls[late.length].depS!);
    const toM = Math.min(there, (signal?.stopM ?? Infinity) - 10), pace = Math.max(5, Math.min(25, there / Math.max(1, next.arrS! - s - 20)));
    at.vel = toM < 1 ? 0 : Math.min(pace, at.vel + 0.8, Math.sqrt(toM));
    at.noseM += at.vel;
    if (there - at.vel >= 1) continue;
    Object.assign(at, { noseM: next.atM + 50, vel: 0 });
    late.push(s - next.arrS!);
    leavesS = Math.max(next.depS ?? 0, s + 20);
  }
  return { left, late, why: [...why], traffic };
}
const arrivals = (traffic: Traffic) => traffic.trains.map((t) => t.record.arrivals.map((a) => `${a.name} ${a.lateS > 60 ? "late" : "on time"}`));

test("the made-up railways are valid content", () => {
  assert.deepEqual(validate("network-signals", SINGLE), []);
  assert.deepEqual(validate("network-signals", TWO), []);
  for (const on of [DOUBLE, DISTANTS, CASCAIS, TELEPHONE, SIMPLIFIED]) assert.deepEqual(validate("network-signals", on), []);
});

describe("on a single line", () => {
  // Both are booked over the same track at Bravo, as the network's paths are.
  const both = () => ({ e: east([[0, 100], [380, 480], [800, 0]]), w: west([[0, 100], [430, 480], [800, 0]]) });

  test("two trains cross at the loop, though both are booked on the same track", () => {
    const { e, w } = both(), traffic = createTraffic({ signals: SINGLE, services: [e, w], startS: -400 });
    run(traffic, SINGLE, 1100);
    assert.deepEqual(arrivals(traffic), [["B on time", "C on time"], ["B on time", "A on time"]]);
    assert.equal(traffic.running.length, 0, "both are gone a while after they arrive");
  });

  test("an empty train is at its platform before it leaves, and not for long after it arrives", () => {
    const { e } = both(), traffic = createTraffic({ signals: SINGLE, services: [e], startS: -400 });
    const seen: number[] = [];
    run(traffic, SINGLE, 1200, () => { if (traffic.running.length) seen.push(traffic.clockS()); });
    assert.equal(seen[0], 100 - READY_S);
    assert.ok(seen.at(-1)! < 800 + 200);
  });

  // The Player's train stands at Alfa on section 1; the other comes from Charlie.
  const linger = (lateS: number) => {
    const { e, w } = both(), traffic = createTraffic({ signals: SINGLE, services: [e, w], startS: 40, player: e }), other = traffic.trains[1];
    const me = { run: 0, noseM: 250, vel: 0 }, look = watch(SINGLE), stops = [5700, 11150];
    let leaves = 100 + lateS, next = 0, crossedAt = "";
    // The Player: drives as the signals allow, once the time has come.
    for (let s = 40; s < 6000 && (next < stops.length || traffic.running.includes(other)); s++) {
      traffic.tick(1, me);
      assert.deepEqual(look(traffic), []);
      if (!crossedAt && me.noseM > 11300 - other.noseM) crossedAt = me.noseM > 5400 && me.noseM < 6000 ? "Bravo" : me.noseM < 400 ? "Alfa" : "elsewhere";
      if (s < leaves || next === stops.length) continue;
      const stopM = traffic.signalAhead()?.stopM ?? Infinity, there = stops[next] - me.noseM, left = stopM < there ? stopM - 10 : there;
      me.vel = left < 1 ? 0 : Math.min(25, me.vel + 0.8, Math.sqrt(left));
      me.noseM += me.vel;
      if (stops[next] - me.noseM < 1) { me.noseM = stops[next++]; me.vel = 0; leaves = s + 30; }
    }
    return { arrives: me.noseM, crossedAt, other: other.record };
  };

  test("a Player who is a little late is waited for: the crossing stays where it is booked", () => {
    const { arrives, crossedAt, other } = linger(180);
    assert.equal(arrives, 11150);
    assert.equal(crossedAt, "Bravo");
    assert.deepEqual(other.arrivals.map((a) => a.name), ["B", "A"]);
  });

  test("a Player who is very late is not: the other goes on, crosses elsewhere, and both get home", () => {
    const { arrives, crossedAt, other } = linger(1800);
    assert.equal(arrives, 11150);
    assert.equal(crossedAt, "Alfa");
    assert.ok(other.arrivals.at(-1)!.lateS < PATIENCE_S + 120, `${other.arrivals.at(-1)!.lateS} s late`);
  });

  test("a Player who is kept at Alfa is told who has the single line", () => {
    const { e, w } = both(), traffic = createTraffic({ signals: SINGLE, services: [e, w], startS: 40, player: e }), me = { run: 0, noseM: 250, vel: 0 };
    assert.equal(traffic.waitsAt()?.train ?? null, null, "nobody has it yet");
    while (traffic.trains[1].noseM < 6500) traffic.tick(1, me);
    assert.deepEqual([traffic.signalAhead()!.aspect, traffic.signalAhead()!.kind], ["red", "starting"]);
    assert.deepEqual(traffic.waitsAt(), { train: w, first: false, how: "single", standsAt: null, to: "B" });
    const soon = traffic.crossingS()!, from = traffic.clockS();
    assert.ok(soon > 60, `${soon} s until it comes by`);
    while (traffic.crossingS()) traffic.tick(1, me);
    assert.ok(Math.abs(traffic.clockS() - from - soon) < 60, `it came after ${traffic.clockS() - from} s, not ${soon}`);
  });

  test("a train comes in at its time while a slow one is still coming in on the other track", () => {
    const slow = { physics: { ...PHYSICS, maxSpeed: 20 } }, e = east([[0, 0], [1060, 1200], [2300, 0]], slow), w = service([-6, -5, -4, -2, -1], [["c", 200], ["b", 5650], ["a", 11100]], [[0, 650], [950, 1200], [1520, 0]]);
    const traffic = createTraffic({ signals: SINGLE, services: [e, w], startS: -400 });
    let together = 0;
    run(traffic, SINGLE, 2400, () => { if (traffic.running.length === 2 && traffic.running.every((t) => t.standing && t.call === 1)) together++; });
    assert.deepEqual(arrivals(traffic), [["B on time", "C on time"], ["B on time", "A on time"]]);
    assert.ok(together > 60, `${together} s beside each other`);
  });

  test("a train with time to spare waits in the loop, leaves the straight track to the other, and is on time in the end", () => {
    const e = service([1, 2, 3, 5, 6], [["a", 200], ["c", 11100]], [[0, 480], [940, 0]]), w = service([-6, -5, -3, -2, -1], [["c", 200], ["a", 11100]], [[0, 100], [1100, 0]]);
    const traffic = createTraffic({ signals: SINGLE, services: [e, w], startS: -400 }), [there, back] = traffic.trains;
    run(traffic, SINGLE, 1110);
    assert.ok(there.way.sections.includes(3) && back.way.sections.includes(-4), `${there.way.sections} and ${back.way.sections}`);
    assert.ok(back.record.held.some((h) => h.seconds > 60), "it had to wait");
    assert.deepEqual(arrivals(traffic), [["C on time"], ["A on time"]]);
  });

  test("a home signal beyond a halt is not cleared before the train is about to leave the halt", () => {
    const e = service([1, 2, 3, 5, 6], [["a", 200], ["h", 4500], ["b", 5650], ["c", 11100]], [[0, 100], [330, 600], [690, 720], [1100, 0]]);
    const traffic = createTraffic({ signals: SINGLE, services: [e], startS: -400 }), home = SINGLE.signals.findIndex((g) => g.section === 2 && g.at === 4760);
    let clearedS = 0;
    run(traffic, SINGLE, 700, () => { if (!clearedS && traffic.aspect(home) !== "red") clearedS = traffic.clockS(); });
    assert.equal(clearedS, 600 - 45);
  });

  test("nor is the starting signal for a Player who comes to a stand there", () => {
    const me = east([[0, 100], [330, 700], [1100, 0]]), at = { run: 0, noseM: 5650, vel: 5 }, traffic = createTraffic({ signals: SINGLE, services: [me], startS: 320, player: me, at });
    const starting = SINGLE.signals.findIndex((g) => g.section === 3 && g.at === 480);
    while (traffic.aspect(starting) === "red") {
      traffic.tick(1, at);
      at.vel = at.noseM < 5698 ? 2 : 0;
      at.noseM += at.vel;
    }
    assert.equal(traffic.clockS(), 700 - 45);
  });

  test("a train that is overtaken goes on to the station where it is booked to stand for that", () => {
    const over = (stops: [string, number][], times: [number, number][]) => service([1, 2, 3, 5, 10, 11, 6, 8, 9], [["a", 200], ...stops, ["c", 16600]], times);
    const slow = over([["b", 5650], ["d", 11150]], [[0, 100], [330, 390], [750, 1150], [1400, 0]]), fast = over([], [[0, 450], [1090, 0]]);
    const traffic = createTraffic({ signals: TWO, services: [slow, fast], startS: 0 });
    run(traffic, TWO, 1450);
    assert.deepEqual(arrivals(traffic), [["B on time", "D on time", "C on time"], ["C on time"]]);
  });

  // From Bravo to Delta takes 4 minutes. The one behind can be past Bravo 5 minutes after the Player is to leave there.
  const overtaken = (deltaS: number) => {
    const me = service([1, 2, 3, 5, 10, 11, 6, 8, 9], [["a", 200], ["b", 5650], ["d", 11150], ["c", 16600]], [[0, 100], [330, 390], [deltaS, deltaS + 30], [deltaS + 300, 0]]);
    return play(TWO, me, service([1, 2, 3, 5, 10, 11, 6, 8, 9], [["a", 200], ["c", 16600]], [[0, 450], [1090, 0]]));
  };

  test("a Player who is booked to be overtaken is kept where there is time for it, and is on time at the next stop", () => {
    const { left, late, why, traffic } = overtaken(1150);
    assert.ok(left[1] > 200, `left Bravo ${left[1]} s after its time`);
    assert.ok(late.every((s) => s < 30), `${late} s late`);
    assert.equal(why[0], `Red signal: R ${traffic.trains[1].service.number} goes first`);
  });

  test("a Player who has no time for it is not kept", () => {
    const { left, late } = overtaken(700);
    assert.ok(left[1] < 10, `left Bravo ${left[1]} s after its time`);
    assert.ok(late[1] < 30, `${late} s late`);
  });

  test("a fast train loses its time where CP's trains that stop show the line to be slow", () => {
    const over = (stops: [string, number][], times: [number, number][]) => service([1, 2, 3, 5, 10, 11, 6, 8, 9], [["a", 200], ...stops, ["c", 16600]], times);
    const fast = over([], [[0, 100], [1200, 0]]), slow = over([["b", 5650], ["d", 11150]], [[0, 2000], [2460, 2490], [2720, 2750], [2980, 0]]);
    const traffic = createTraffic({ signals: TWO, services: [fast, slow], startS: 0 }), [t] = traffic.trains;
    let passesS = 0;
    run(traffic, TWO, 1250, () => { if (!passesS && t.noseM > 5650) passesS = traffic.clockS(); });
    // A third of the way: 370 s, were it as slow everywhere.
    assert.ok(passesS - 100 > 450, `at Bravo after ${passesS - 100} s of 1100`);
    assert.ok(Math.abs(t.record.arrivals[0].lateS) < 15, `${t.record.arrivals[0].lateS} s late`);
  });

  test("a train that is sent over a slower track makes up for it", () => {
    // The Player stands on the booked one.
    const { traffic } = play(SINGLE, west([[0, 0], [300, 900], [1300, 0]]), service([1, 2, 3, 5, 6], [["a", 200], ["c", 11100]], [[0, 330], [830, 0]])), [, t] = traffic.trains;
    assert.ok(t.way.sections.includes(4), `${t.way.sections}`);
    assert.ok(t.record.arrivals[0]?.lateS < 10, `${t.record.arrivals[0]?.lateS} s late`);
  });

  /** One train that changes ends after the first of two runs, and stands there in between. */
  const changing = (a: TrafficService, b: TrafficService): TrafficService => {
    const [first] = a.runs, [then] = b.runs, last = first.calls.at(-1)!;
    last.depS = then.calls[0].depS;
    then.calls[0].arrS = last.arrS;
    return { ...a, runs: [first, then] };
  };

  test("a train that changes ends does it on the other track, if the Player is booked on its own meanwhile", () => {
    const other = changing(service([-6, -5, -3], [["c", 200], ["b", 5650]], [[0, 120], [370, 0]]), service([3, 5, 6], [["b", 250], ["c", 5700]], [[0, 1000], [1300, 0]]));
    const { late, traffic } = play(SINGLE, east([[0, 160], [400, 540], [860, 0]]), other), [, t] = traffic.trains;
    assert.ok(late.every((s) => s < 30), `${late} s late`);
    while (traffic.clockS() < 1100) traffic.tick(1);
    assert.deepEqual([t.run, t.way.sections], [1, [4, 5, 6]]);
  });

  // Seen from Bravo the other is already standing at Charlie; seen from Delta it is about to leave there.
  test.each([[780, 1400], [1250, 1800]])("an opposing train that leaves at %i s is met at the last loop that the one with time to spare can reach", (leavesS, endS) => {
    const e = service([1, 2, 3, 5, 10, 11, 6, 8, 9], [["a", 200], ["c", 16600]], [[0, 100], [endS, 0]], { lengthM: 400 });
    const w = service([-12, -8, -6, -11, -10, -5, -3, -2, -1], [["c", 200], ["a", 16600]], [[0, leavesS], [leavesS + 640, 0]]);
    const traffic = createTraffic({ signals: TWO, services: [e, w], startS: 0 }), [there, back] = traffic.trains;
    let crossed = 0;
    run(traffic, TWO, 1900, () => { if (!crossed && there.noseM > 16800 - back.noseM && traffic.running.length === 2) crossed = there.noseM; });
    assert.ok(crossed > 10900 && crossed < 11500, `they meet at ${crossed.toFixed(0)} m`);
    assert.deepEqual(arrivals(traffic), [["C on time"], ["A on time"]]);
  });

  test("four trains, two each way at once, never lock each other in", () => {
    const services = [east([[0, 100], [380, 400], [800, 0]]), east([[0, 110], [390, 410], [810, 0]]), west([[0, 100], [380, 400], [800, 0]]), west([[0, 110], [390, 410], [810, 0]])];
    const traffic = createTraffic({ signals: SINGLE, services, startS: -400 });
    run(traffic, SINGLE, 3000);
    assert.deepEqual(traffic.trains.map((t) => t.record.arrivals.length), [2, 2, 2, 2]);
  });

  test("a train that ends turns round as the next one of its kind", () => {
    const e = east([[0, 100], [380, 400], [800, 0]]), back = west([[0, 1400], [1700, 1720], [2100, 0]]);
    const traffic = createTraffic({ signals: SINGLE, services: [e, back], startS: -400 });
    let gone = 0;
    run(traffic, SINGLE, 1390, () => { if (traffic.clockS() > 100 && !traffic.running.length) gone++; });
    assert.equal(gone, 0, "there is always a train standing at Charlie");
  });

  test("the signals at Bravo are at danger until one is cleared, and the distant tells of it", () => {
    const { e } = both(), traffic = createTraffic({ signals: SINGLE, services: [e], startS: -400 });
    const home = SINGLE.signals.findIndex((g) => g.section === 2 && g.at === 4760), distant = SINGLE.signals.findIndex((g) => g.kind === "distant"), showed: string[] = [];
    run(traffic, SINGLE, 900, () => {
      const now = `${traffic.aspect(distant)} ${traffic.aspect(home)}`;
      if (showed.at(-1) !== now) showed.push(now);
    });
    // Yellow at the home signal: the train stops at Bravo, and the starting signal there is at danger.
    assert.deepEqual(showed, ["yellow red", "green yellow", "yellow red"]);
  });
});

describe("on a double line", () => {
  const over = (times: [number, number][], stops: [string, number][], more = {}) => service([1, 2], [["a", 250], ...stops], times, more);

  /**
   * The Player runs up behind a train that stands at the halt at 6 km, and waits at the signal at danger behind it; with `goesOn`,
   * only for as long as it must, and with `standsS`, for so long whatever the rule. Tells what each signal showed as it was passed.
   */
  function follow({ blind = false, on = DOUBLE, goesOn = false, standsS = Infinity, untilS = 900, ahead = over([[0, 0], [300, 1500], [1700, 0]], [["h", 6000], ["c", 8200]]) } = {}) {
    const me = over([[0, 240], [1700, 0]], [["c", 8200]]), third = over([[0, 420], [1800, 0]], [["c", 8200]]);
    const traffic = createTraffic({ signals: on, services: goesOn ? [ahead, me, third] : [ahead, me], startS: 170, player: me }), look = watch(on);
    const player = { run: 0, noseM: 300, vel: 0 }, passed: string[] = [], faults: string[] = [];
    let last = traffic.signalAhead(), stood = 0;
    for (let s = 170; s < untilS; s++) {
      if (s > 240) {
        const g = traffic.signalAhead(), waits = g?.aspect === "red" && !goesOn, stopM = blind || stood >= standsS ? null : waits ? g.distanceM : g?.stopM ?? null, left = stopM === null ? Infinity : stopM - 10;
        const kmh = Math.min(108, ...traffic.speeds().filter((v) => v.fromM < 20).map((v) => v.kmh - 1));
        player.vel = left < 1 ? 0 : Math.min(kmh / 3.6, player.vel + 0.8, Math.sqrt(left));
        player.noseM += player.vel;
        if (!player.vel) stood++;
      }
      traffic.tick(1, player);
      faults.push(...look(traffic).map((f) => f.kind));
      const now = traffic.signalAhead();
      if (last && now?.id !== last.id) passed.push(last.aspect);
      last = now;
    }
    return { passed, last: last!, faults, noseM: player.noseM, waits: traffic.waitsAt(), traffic, stood };
  }

  test("a train behind another passes green, double yellow, yellow, and stands at red", () => {
    const { passed, last, faults, noseM, waits } = follow();
    // 900 m is less than 140 km/h needs to stop in at 0.5 m/s², so the last but two shows double yellow.
    assert.deepEqual(passed, ["green", "green", "green", "double-yellow", "yellow"]);
    assert.equal(last.aspect, "red");
    assert.equal(Math.round(noseM), 5390, "10 m before the signal at 5.4 km");
    assert.deepEqual([waits!.how, waits!.first, waits!.standsAt], ["ahead", false, "H"]);
    assert.deepEqual(faults, []);
  });

  test("a Player who runs past a red is told so, and once put back can wait there and go on", () => {
    const ahead = over([[0, 0], [300, 900], [1100, 0]], [["h", 6000], ["c", 8200]]), me = over([[0, 240], [1700, 0]], [["c", 8200]]);
    const traffic = createTraffic({ signals: DOUBLE, services: [ahead, me], startS: 170, player: me }), player = { run: 0, noseM: 5350, vel: 20 };
    // Brought up to the signal at 5.4 km, behind the train at the halt, and 60 m past it.
    for (let m = 300; m < 5350; m += 25) { player.noseM = m; traffic.tick(1, player); }
    player.noseM = 5460;
    traffic.tick(1, player);
    assert.deepEqual([traffic.signalAhead()!.aspect, traffic.signalAhead()!.distanceM], ["red", -60]);
    assert.equal(traffic.signalAhead()!.roomM, 5950 - 5460, "to the tail of the train at the halt");

    Object.assign(player, { noseM: 5390, vel: 0 });
    const look = watch(DOUBLE), showed = new Set<string>();
    while (traffic.clockS() < 1500) {
      traffic.tick(1, player);
      assert.deepEqual(look(traffic), []);
      assert.equal(traffic.signalAhead()!.distanceM, 10);
      showed.add(traffic.signalAhead()!.aspect);
    }
    assert.equal([...showed][0], "red");
    assert.equal([...showed].at(-1), "green", "the train ahead has left");
    assert.equal(ahead.runs[0].calls.length - 1, traffic.trains[0].record.arrivals.length);
  });

  test("while it is past the signal, nobody comes onto the track it will be put back on", () => {
    const ahead = over([[0, 0], [300, 1500], [1700, 0]], [["h", 6000], ["c", 8200]]), me = over([[0, 240], [1700, 0]], [["c", 8200]]);
    const behind = over([[0, 420], [800, 0]], [["c", 8200]]);
    const traffic = createTraffic({ signals: DOUBLE, services: [ahead, me, behind], startS: 170, player: me }), player = { run: 0, noseM: 300, vel: 25 };
    const look = watch(DOUBLE), third = traffic.trains[2];
    while (player.noseM < 5880) { player.noseM += 20; traffic.tick(1, player); }
    player.vel = 0;
    // It stands there until the one behind has come as near as it is let.
    while (traffic.clockS() < 1000) traffic.tick(1, player);
    assert.ok(third.noseM > 3000 && third.vel === 0, `the train behind waits, at ${third.noseM.toFixed(0)} m`);
    player.noseM = 5390;
    for (let s = 0; s < 60; s++) { traffic.tick(1, player); assert.deepEqual(look(traffic), []); }
  });

  test("on a free line the Player meets green up to the last two before the end, and no signal changes in front of it", () => {
    const me = over([[0, 240], [1700, 0]], [["c", 8200]]), traffic = createTraffic({ signals: DOUBLE, services: [me], startS: 170, player: me });
    const player = { run: 0, noseM: 300, vel: 0 }, showed = new Map<number, string[]>();
    while (player.noseM < 8000) {
      if (traffic.clockS() > 240) { player.vel = Math.min(33, player.vel + 0.8); player.noseM += player.vel; }
      traffic.tick(1, player);
      const next = traffic.signalAhead();
      if (!next || traffic.clockS() < 200) continue;
      const list = showed.get(next.id) ?? [];
      if (list.at(-1) !== next.aspect) showed.set(next.id, [...list, next.aspect]);
    }
    assert.deepEqual([...showed.values()], [...Array(6).fill(["green"]), ["double-yellow"], ["yellow"]]);
  });

  test("a train that is on its way when the day begins can stop for a signal at danger, wherever it is then", () => {
    const ahead = over([[0, 0], [200, 1500], [1700, 0]], [["h", 6000], ["c", 8200]]), behind = over([[0, 210], [600, 0]], [["c", 8200]]);
    for (let startS = 400; startS < 450; startS += 5) {
      const traffic = createTraffic({ signals: DOUBLE, services: [ahead, behind], startS }), [, t] = traffic.trains;
      let was = t.vel;
      run(traffic, DOUBLE, startS + 60, () => { assert.ok(was - t.vel < 1.1 * PHYSICS.maxBrake, `from ${was.toFixed(0)} to ${t.vel.toFixed(0)} m/s in a second, at ${t.noseM.toFixed(0)} m`); was = t.vel; });
    }
  });

  test("one that ignores them is caught: the watcher can fail", () => {
    const { faults } = follow({ blind: true });
    for (const kind of ["passed a red", "shares a block"]) assert.ok(faults.includes(kind), kind);
  });

  // RGS II, 23.2, 28 and 21.1.1. Two yellows before one: docs/signalling.md.
  // 11.1.2 and the definition of RCASA: only a distant tells of a main signal ahead, and only whether that is closed.
  // Annex 1, 3.4 to 3.7: orange for a stop on this stretch, flashing for what the next signal shows.
  test.each([
    ["automatic", DOUBLE, ["green", "green", "green", "double-yellow", "yellow"], ["Green", "Double yellow", "Yellow", "Red"]],
    ["automatic with distants", DISTANTS, ["green", "green", "yellow"], ["Green", "Yellow", "Red"]],
    ["Cascais", CASCAIS, ["green", "green", "green", "double-yellow", "yellow"], ["Green", "Flashing orange", "Orange", "Flashing red"]],
  ] as const)("the signals on an %s line behind another train", (_, on, aspects, words) => {
    const { passed, last } = follow({ on });
    assert.deepEqual([passed, last.aspect], [aspects, "red"]);
    assert.deepEqual([...new Set([...aspects, "red" as const])].map((aspect) => shows({ ...last, aspect })), words);
  });

  test("a block signal at danger can be passed at sight after 30 s, up to the train ahead, and no other comes in behind", () => {
    const { passed, faults, noseM, traffic, last } = follow({ goesOn: true, untilS: 1450 }), [ahead, , third] = traffic.trains;
    assert.equal(passed.at(-1), "red");
    assert.deepEqual(faults, []);
    assert.ok(noseM > 5400 && ahead.tailM - noseM >= 30, `${(ahead.tailM - noseM).toFixed(0)} m behind it`);
    assert.equal(Math.round(last.roomM!), Math.round(ahead.tailM - noseM));
    assert.equal(third.noseM, 5390, "10 m before the signal that the Player's tail is past");
    assert.deepEqual(traffic.speeds().map((s) => [s.kmh, s.why, Math.round(noseM + s.fromM), Math.round(noseM + s.toM)]), [[30, "sight", 5400, 6400]], "until its tail is past the next signal");
  });

  test("once the train ahead is off the block, the Player's train goes on like any other, and is home behind it", () => {
    const { passed, faults, noseM, traffic } = follow({ goesOn: true, untilS: 1800 });
    assert.deepEqual(faults, []);
    assert.ok(noseM > 7700, `${noseM.toFixed(0)} m, ${passed}`);
    assert.deepEqual(traffic.speeds(), []);
  });

  test("a Player who goes on after 20 s has passed a signal at danger", () => {
    const { faults, last } = follow({ standsS: 20, untilS: 600 });
    assert.ok(faults.includes("passed a red") && last.distanceM < 0, `${faults}, ${last.distanceM}`);
  });

  test("on the Cascais line it is 5 s, and 40 km/h", () => {
    const { faults, noseM, traffic, last } = follow({ on: CASCAIS, goesOn: true });
    assert.deepEqual(faults, []);
    assert.equal(last.standS, 0, "at sight already, it need not stand at the next one");
    assert.deepEqual(traffic.speeds().map((s) => [s.kmh, s.why]), [[40, "sight"]]);
    assert.ok(noseM > 5400);
  });

  test("there, a train that has stopped running at sight stands again at the next signal at danger", () => {
    // The one ahead leaves its first halt just as the Player comes up behind it, and has a free block between them when it stands at the second.
    const ahead = over([[0, 0], [250, 375], [480, 1500], [1700, 0]], [["g", 4000], ["h", 6000], ["c", 8200]]);
    const { faults, passed } = follow({ on: CASCAIS, goesOn: true, ahead });
    assert.deepEqual(passed.slice(-3), ["red", "yellow", "red"], `${passed}`);
    assert.deepEqual(faults, []);
  });

  test("the home signal of a station is never passed at danger", () => {
    const ahead = over([[0, 0], [600, 3000], [3100, 0]], [["b", 8200], ["c", 8300]]), me = over([[0, 240], [1700, 0]], [["c", 8200]]);
    const traffic = createTraffic({ signals: DOUBLE, services: [ahead, me], startS: 170, player: me }), player = { run: 0, noseM: 300, vel: 25 };
    while (player.noseM < 7650) { traffic.tick(1, player); player.noseM += 25; }
    player.vel = 0;
    for (let s = 0; s < 120; s++) traffic.tick(1, player);
    const { aspect, kind, standS } = traffic.signalAhead()!;
    assert.deepEqual([aspect, kind, standS, traffic.speeds()], ["red", "home", null, []]);
  });
});

describe("behind another train, with one block from station to station", () => {
  /** The Player leaves Alfa as soon as it may, for Bravo, where a train stands on its track. Tells what was shown on the way, and how fast it was to go. */
  function behind(of: NetworkSignals) {
    const on = { ...of, loops: of.loops.filter((l) => !l.after || !l.before) };        // no way round at Bravo
    const other = east([[0, 100], [500, 900], [1400, 0]]), me = east([[0, 160], [1300, 1400], [1900, 0]]);
    const traffic = createTraffic({ signals: on, services: [other, me], startS: 90, player: me }), look = watch(on), at = { run: 0, noseM: 250, vel: 0 };
    const seen: string[] = [], speeds = new Set<string>();
    let leftS = 0;
    while (traffic.clockS() < 850) {
      traffic.tick(1, at);
      assert.deepEqual(look(traffic), []);
      const g = traffic.signalAhead()!, now = `${g.kind} ${g.aspect}`;
      if (traffic.clockS() > 160 && seen.at(-1) !== now) seen.push(now);
      for (const s of traffic.speeds()) speeds.add(`${s.kmh} ${s.why} ${Math.round(at.noseM + s.fromM)}-${Math.round(at.noseM + s.toM)}`);
      if (traffic.clockS() < 160 || (g.kind === "starting" && g.aspect === "red" && at.noseM < 400)) continue;
      leftS ||= traffic.clockS();
      const left = Math.min(5700 - at.noseM, (g.stopM ?? Infinity) - 10);
      at.vel = left < 1 ? 0 : Math.min(13, at.vel + 0.8, Math.sqrt(left));
      at.noseM += at.vel;
    }
    return { seen, speeds: [...speeds], leftS, noseM: at.noseM };
  }

  // 11.1.2: the distant tells that the home signal is closed.
  test("interposed: held at the station until the line is free, then green, a yellow distant, and red", () => {
    const { seen, speeds } = behind(SINGLE);
    assert.deepEqual(seen, ["starting red", "starting green", "distant yellow", "home red"]);
    assert.deepEqual(speeds, [], "Convel's own panel tells the speed: 23.3.1");
  });

  // 90.4 and 23.3.2.3.
  test("telephone: a person's order to go, and 45 km/h at the home signal after a yellow distant", () => {
    const { seen, speeds } = behind(TELEPHONE);
    assert.deepEqual(seen, ["starting red", "starting green", "distant yellow", "home red"]);
    assert.deepEqual(speeds, ["45 caution 5140-5160"]);
  });

  // 22.1.4 and 22.2.6: the board at the station cannot hold a train, so the order waits until there is room for it.
  test("simplified: no order to go before the station ahead has a track free, and in at sight", () => {
    const { seen, speeds, leftS, noseM } = behind(SIMPLIFIED);
    assert.deepEqual(seen, ["starting red"]);
    assert.deepEqual([leftS, noseM, speeds], [0, 250, []]);
  });

  test("simplified: the home board never changes, and a train goes in at 30 km/h from there to where it stands", () => {
    const me = east([[0, 100], [700, 900], [1500, 0]]), traffic = createTraffic({ signals: SIMPLIFIED, services: [me], startS: 90, player: me }), at = { run: 0, noseM: 250, vel: 0 };
    const seen: string[] = [];
    while (at.noseM < 5700) {
      traffic.tick(1, at);
      const g = traffic.signalAhead()!;
      if (seen.at(-1) !== `${g.kind} ${g.aspect}`) seen.push(`${g.kind} ${g.aspect}`);
      if (traffic.clockS() > 100) at.noseM += 10;
    }
    assert.deepEqual(seen.slice(-3), ["starting green", "home sight", "starting red"]);
    at.noseM = 3000;
    const alone = createTraffic({ signals: SIMPLIFIED, services: [me], startS: 300, player: me, at });
    assert.deepEqual(alone.speeds().map((s) => [s.kmh, s.why, at.noseM + s.fromM, at.noseM + s.toM]), [[30, "sight", 5160, 5700]]);
  });

  test("simplified: an opposing train leaves the Player's track free in the station where they cross, however late the Player is", () => {
    // The Player is reckoned to come to Bravo only after the other is booked to have left it.
    const me = east([[0, 700], [1200, 1300], [1800, 0]]), other = west([[0, 100], [600, 700], [1200, 0]]), at = { run: 0, noseM: 250, vel: 0 };
    const traffic = createTraffic({ signals: SIMPLIFIED, services: [me, other], startS: 40, player: me }), [, t] = traffic.trains;
    while (t.noseM < 3000) traffic.tick(1, at);
    assert.ok(t.way.sections.includes(-4), `${t.way.sections}`);
  });

  // 23.4 and 90.5.1: 30 km/h over the points to a siding, which here is track whose speed nobody has posted.
  test("telephone: a yellow home signal sends the train to a siding at 30 km/h, a green one straight on", () => {
    const siding = { ...TELEPHONE, sections: TELEPHONE.sections.map((s) => (s.id === 3 ? { ...s, limits: undefined } : s)) } as NetworkSignals;
    for (const [on, aspect, speeds] of [[TELEPHONE, "green", []], [siding, "yellow", [[30, "caution", 5400, 5700]]]] as const) {
      const me = east([[0, 100], [380, 480], [900, 0]]), at = { run: 0, noseM: 4000, vel: 20 }, traffic = createTraffic({ signals: on, services: [me], startS: 300, player: me, at });
      for (let s = 0; s < 5; s++) traffic.tick(1, at);
      assert.equal(traffic.aspect(on.signals.findIndex((g) => g.section === 2 && g.at === 4760)), aspect);
      assert.deepEqual(traffic.speeds().map((s) => [s.kmh, s.why, at.noseM + s.fromM, at.noseM + s.toM]), speeds);
    }
  });
});

test("the autopilot stops before a signal at danger, and leaves no platform against one", () => {
  const hands = createAutopilot(PHYSICS, [{ fromM: 0, kmh: 100 }]);
  const view = (over: object) => ({ phase: "running", clockS: 0, nextStop: { distanceM: 5000 }, nextEvents: [], confirm: null, departWindowOpen: false, ordered: [], ...over }) as unknown as ServiceView;
  const signalled = (stopM: number, kind = "block") => ({ signal: { id: 1, name: null, kind, aspect: "red", distanceM: stopM, stopM } });
  let pos = 0, vel = 0, notch = 0;
  for (let i = 0; i < 4000; i++) {
    ({ notch } = hands({ posM: pos, vel, notch, gradient: 0, view: view({ clockS: i * 0.2, ...signalled(2000 - pos) }) }));
    vel = Math.max(0, vel + ((notch / 4) * (notch > 0 ? PHYSICS.maxAccel : PHYSICS.maxBrake) - (vel > 0 ? PHYSICS.rolling : 0)) * 0.2);
    pos += vel * 0.2;
  }
  assert.ok(pos > 1950 && pos < 2000, `stands at ${pos.toFixed(0)} m, before the signal at 2000`);
  const held = { phase: "hold", departWindowOpen: true, nextStop: null };
  assert.ok(hands({ posM: 0, vel: 0, notch: -3, gradient: 0, view: view({ ...held, ...signalled(60, "starting") }) }).notch <= -3);
  assert.ok(hands({ posM: 0, vel: 0, notch: -3, gradient: 0, view: view({ ...held, signal: null }) }).notch > -3);
});

const timetabled = test.skipIf(!fs.existsSync(path.join(ROOT, "timetable/timetable.json")));

/** One of CP's trains driven among only some of the others. */
async function driven(number: number, date: string, others: number[]) {
  const sources = openSources(), plan = openSignals(), service = (await timetabledService(sources, number, date))!, { services, player } = await trainsAround(sources, plan, service), [run] = service.runs;
  const traffic = createTraffic({ signals: plan, services: services.filter((s) => s === player || others.includes(s.number)), startS: player.runs[0].calls[0].depS! - 60, player });
  return { traffic, ...drive(run, service.unit.physics, undefined, { traffic, run: 0, offsetS: player.runs[0].calls[0].depS! - parseClock(run.runner.anchor.wallClock) }) };
}

timetabled("IR 996 is in Pinhão at its time, before IR 995 comes in on the other track, whichever of them the Player drives", async () => {
  for (const [number, of] of [[995, 996], [996, 995]]) {
    const { traffic, events, finished } = await driven(number, "2026-12-28", [of]), other = traffic.trains.find((t) => !t.driven)!.record;
    assert.ok(finished);
    for (const lateS of [events.find((e) => e.type === "arrival" && e.station === "Pinhão")!.deltaS, other.arrivals.find((a) => a.name === "Pinhão")!.lateS]) assert.ok(lateS < 30, `${lateS} s late, with the Player on ${number}`);
  }
});

// IC 682 changes ends there; IR 898 finds its own track taken; U 15752 starts there, where the Player changes ends.
timetabled.each([[590, "Casa Branca", [682]], [731, "Porto Campanhã", [898, 15246, 15651, 15757]], [15755, "Porto Campanhã", [15752]]] as const)("nobody stands on the platform track of train %i at %s", async (number, station, others) => {
  const { events } = await driven(number, "2027-01-13", [...others]), { deltaS } = events.find((e) => e.type === "arrival" && e.station === station)!;
  assert.ok(deltaS < 30, `${deltaS} s late`);
});
