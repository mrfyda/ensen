// Service runner — the gameplay seam (ensen#1 / ADR-0009).
// External behavior only: emitted events, engine commands, the objective the
// task panel states, and the final scorecard. Never internal state names.

import { test } from "vitest";
import assert from "node:assert/strict";
import {
  mkRunner, mkNonStopRunner, cab, firstOf, allOf, cmdsOf, penalty, posAtSourceT, must,
} from "./helpers.ts";

import type { Procedure, ServiceCommand, ServiceEvent, ServiceRunner, ServiceRunnerOpts, SpeedInput, StationRow } from "../src/engine/service-runner.ts";

// ── The pre-departure hold ───────────────────────────────────────────────

test("a run opens in a pre-departure hold at the scheduled departure time", () => {
  const r = mkRunner();
  const v = r.view();

  assert.equal(v.objective, "Wait for departure");
  assert.equal(v.station, "A");
  // The anchor pins station A's departure to 10:00:00; the hold opens a minute
  // ahead of it so the cab has its moment before duty.
  assert.equal(v.scheduledClock, "10:00:00");
  assert.equal(v.clock, "09:59:00");
  assert.equal(v.departWindowOpen, false);
});

test("the wall clock runs 1:1 in real time", () => {
  const r = mkRunner({ rules: { compressMinDeadS: 1e9 } }); // hold the compressor off
  cab(r).stand({ seconds: 30 });

  assert.equal(r.view().clock, "09:59:30");
});

test("a wait with real dead time compresses: 10 s lived, then the clock rolls to T−15 s", () => {
  const r = mkRunner();
  const tr = cab(r).stand({ seconds: 12 });

  const [jump] = cmdsOf(tr, "compress");
  assert.ok(jump, "expected a wait-compression clock jump");
  assert.equal(jump.jumpS, 35);                              // lived to T−50, rolled to T−15
  assert.equal(must(firstOf(tr, "compress")).toClock, "09:59:45");
  assert.equal(r.view().clock, "09:59:47");                  // …then 2 s more lived out 1:1
  assert.equal(cmdsOf(tr, "compress").length, 1, "a hold compresses once, not every tick");
});

test("the wait is not cut past a train that is crossed there", () => {
  const r = mkRunner(), jumps: number[] = [];
  let left = 30;                                             // it comes by at T−30, and takes 4 s over it
  for (let i = 0; i < 1000 && r.view().clock !== "09:59:47"; i++) {
    left -= 0.05;
    const { commands } = r.tick({ dt: 0.05, pos: 0, vel: 0, notch: -3, confirm: false, crossingS: left > -4 ? Math.max(0, left) : null });
    for (const c of commands) if (c.cmd === "compress") { jumps.push(Math.round(left)); left -= c.jumpS; }
  }
  assert.deepEqual(jumps, [-4], "once, when it has gone by");
  assert.equal(r.view().clock, "09:59:47");
});

test("a wait with little dead time is lived out in real time", () => {
  // Opening the run 25 s out leaves under the 30 s threshold — nothing to skip.
  const r = mkRunner({ rules: { preDepartureLeadS: 25 } });
  const tr = cab(r).stand({ seconds: 20 });

  assert.equal(cmdsOf(tr, "compress").length, 0);
  assert.equal(r.view().clock, "09:59:55");
});

// ── Departure ────────────────────────────────────────────────────────────

test("the doors close and the chime rings 8 s out, then the depart window opens", () => {
  const r = mkRunner();
  const tr = cab(r).standUntil((v) => v.departWindowOpen);

  assert.equal(must(firstOf(tr, "chime")).clock, "09:59:52");
  assert.equal(must(allOf(tr, "doors").pop(), "a doors event").open, false);
  assert.equal(r.view().clock, "10:00:00");
  assert.equal(r.view().objective, "Depart");
});

test("pulling away after the window opens scores the departure against the timetable", () => {
  const r = mkRunner();
  const c = cab(r);
  c.standUntil((v) => v.departWindowOpen);
  c.stand({ seconds: 6 });                       // 6 s late off the mark
  const tr = c.accelTo(30);

  const dep = must(firstOf(tr, "departure"), "dep");
  assert.equal(dep.station, "A");
  assert.equal(dep.deltaS, 6);
  assert.equal(dep.score, 100);                  // inside the ±15 s full-marks window
  assert.equal(r.view().objective, "Drive to B");
});

test("pulling away before the ritual completes is a heavy safety violation", () => {
  const r = mkRunner();
  const tr = cab(r).accelTo(30);                 // straight off the blocks, a minute early

  assert.equal(must(firstOf(tr, "departure")).early, true);
  assert.equal(must(penalty(tr, "early-departure")).points, 100);
});

test("a departure two minutes down scores no punctuality at all", () => {
  const r = mkRunner();
  const c = cab(r);
  c.standUntil((v) => v.departWindowOpen);
  c.stand({ seconds: 120 });
  const tr = c.accelTo(30);

  const dep = must(firstOf(tr, "departure"), "dep");
  assert.equal(dep.deltaS, 120);
  assert.equal(dep.score, 0);
});

// ── Running: the strip and the approach ──────────────────────────────────

test("the strip lists the next two timetable events with their scheduled times", () => {
  const r = mkRunner();
  const rows = r.view().nextEvents.map((e) => `${e.station} ${e.kind} ${e.clock}`);

  assert.deepEqual(rows, ["A dep 10:00:00", "B arr 10:03:20"]);
});

test("the approach opens the fine gauge under 100 m and the metre readout under 10 m", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();

  c.cruise({ untilPos: 880 });
  assert.equal(must(r.view().nextStop).name, "B");
  assert.equal(must(r.view().nextStop).fine, false);

  c.cruise({ untilPos: 960 });
  assert.equal(must(r.view().nextStop).fine, true);
  assert.equal(must(r.view().nextStop).metres, false);

  c.brakeToStand({ targetPos: 995, standS: 0.2 });
  assert.equal(must(r.view().nextStop).metres, true);
  assert.ok(must(r.view().nextStop).distanceM <= 10, "countdown should be inside 10 m");
});

// ── The stop ─────────────────────────────────────────────────────────────

// Drive A→B and come to a stand `errorM` from B's marker, arriving on time.
function approachB(r: ServiceRunner, errorM: number, opts: { decel?: number; standS?: number } = {}) {
  const c = cab(r);
  c.departOnTime();
  c.brakeToStand({ targetPos: 990, standS: 0.5 });
  c.standUntilClock("10:03:14");
  return { c, tr: c.creepTo(1000 + errorM, opts) };
}

test("an on-time arrival commits inside the band and is scored in centimetres", () => {
  const r = mkRunner();
  const { tr } = approachB(r, 0.4);

  const stop = must(firstOf(tr, "stop"), "stop");
  assert.equal(stop.station, "B");
  assert.equal(stop.errorM, 0.4);
  assert.equal(stop.score, 100);                          // inside the 50 cm bullseye
  assert.equal(must(firstOf(tr, "arrival")).score, 100);        // …and inside ±15 s
  assert.equal(r.view().doorsOpen, true);
  assert.equal(r.view().objective, "Wait for departure");
});

test("stopping accuracy tapers across the rings out to the band edge", () => {
  const scoreFor = (errorM: number) => must(firstOf(approachB(mkRunner(), errorM).tr, "stop"), "stop").score;

  assert.equal(scoreFor(1.2), 90);        // outside 50 cm, inside 1.5 m
  assert.equal(scoreFor(2.25), 65);       // half-way along the 90 → 40 taper
  assert.equal(scoreFor(3), 40);          // right on the band edge
});

test("resting short of the band does not commit, and inching up costs only schedule", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();
  const short = c.brakeToStand({ targetPos: 994, standS: 5 });

  assert.equal(allOf(short, "stop").length, 0, "no commit outside the band");
  assert.equal(r.view().objective, "Drive to B");
  assert.equal(must(r.view().nextStop).errorM, -6);

  const up = c.creepTo(999.5);
  assert.equal(must(firstOf(up, "stop")).errorM, -0.5);
  assert.equal(allOf(up, "penalty").length, 0, "an undershoot carries no penalty");
});

test("blowing through the band places the train at the stop and scores it zero", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();
  const past = c.cruise({ untilPos: 1010 });

  assert.equal(must(firstOf(past, "overrun")).station, "B");
  assert.equal(firstOf(past, "stop"), undefined, "an overrun commits no stop");
  assert.equal(must(cmdsOf(past, "seek")[0]).posM, 1000, "placed AT the stop, never reversed");
  assert.equal(must(penalty(past, "overrun")).points, 100);

  assert.equal(r.view().phase, "hold");        // boarding runs, the clock keeps going
  assert.equal(r.view().station, "B");
  assert.equal(r.view().doorsOpen, true);
});

// ── The dwell ────────────────────────────────────────────────────────────

test("a late arrival gets the minimum boarding ritual, then an immediate depart window", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();
  c.brakeToStand({ targetPos: 990, standS: 0.5 });
  c.standUntilClock("10:05:00");                          // a minute down on B's departure
  const commit = c.creepTo(1000);

  const committedAt = must(firstOf(commit, "stop")).clockS;
  c.standUntil((v) => v.departWindowOpen);
  const ritualS = r.view().clockS - committedAt;
  assert.ok(ritualS > 19.9 && ritualS < 21, `ritual ran ${ritualS.toFixed(1)} s, expected ~20`);
});

test("an on-time dwell holds to the scheduled departure, compressing its dead time", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();
  c.brakeToStand({ targetPos: 990, standS: 0.5 });
  c.standUntilClock("10:03:08");
  assert.ok(firstOf(c.creepTo(1000), "stop"), "expected the stop to commit");

  const dwell = c.standUntil((v) => v.departWindowOpen);
  assert.equal(cmdsOf(dwell, "compress").length, 1, "a 40 s dwell has dead time to cut");
  assert.equal(r.view().clock, "10:04:00");               // …and still departs on the minute
});

// ── The emergency brake ──────────────────────────────────────────────────

test("the emergency brake locks out for 10 s, and a Player's own EB costs no safety", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();
  const brake = c.cruise({ seconds: 1, notch: -5 });

  assert.equal(must(firstOf(brake, "eb")).reason, "player");
  assert.equal(allOf(brake, "penalty").length, 0);
  assert.equal(r.view().ebLock.active, true);
  assert.ok(r.view().ebLock.remainS > 8.9, "the release lockout runs the full 10 s");

  c.stand({ seconds: 11, notch: -5 });
  assert.equal(r.view().ebLock.active, false);
});

// ── Ride quality ─────────────────────────────────────────────────────────

test("a cushioned stop costs no ride quality; a hard one does", () => {
  const soft = mkRunner();
  const cs = cab(soft);
  cs.departOnTime();
  cs.brakeToStand({ targetPos: 999, decel: 0.4, standS: 0.5 });
  assert.equal(soft.view().driving.jolt, 0, "0.4 m/s² is inside the cushion tolerance");

  const hard = mkRunner();
  const ch = cab(hard);
  ch.departOnTime();
  ch.brakeToStand({ targetPos: 999, decel: 1.0, standS: 0.5 });
  assert.equal(hard.view().driving.jolt, 12.5, "25 × (1.0 − 0.5) m/s² over tolerance");
});

test("slamming the handle costs ride quality; single steps are free", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();                                  // coast → P1 is a single step
  assert.equal(r.view().driving.notch, 0);

  c.cruise({ seconds: 0.5, notch: -4 });             // P1 → B4 in one move: 5 steps
  assert.equal(r.view().driving.notch, 8);           // 2 × (5 − 1)
});

test("the brakes of a standing train are let go in one move for nothing", () => {
  const r = mkRunner(), c = cab(r);
  c.stand({ seconds: 1, notch: -3 });
  c.stand({ seconds: 1, notch: 0 });
  assert.equal(r.view().driving.notch, 0);
});

// ── The debrief ──────────────────────────────────────────────────────────

// A→B→C driven to the timetable, stopping on the mark at both platforms.
function driveCleanRun(r: ServiceRunner) {
  const c = cab(r);
  c.departOnTime();
  c.brakeToStand({ targetPos: 990, standS: 0.5 });
  c.standUntilClock("10:03:14");
  c.creepTo(1000.2);
  c.standUntil((v) => v.departWindowOpen);
  c.accelTo(40);
  c.brakeToStand({ targetPos: 1990, standS: 0.5 });
  c.standUntilClock("10:08:14");
  return c.creepTo(2000.1);
}

test("a run driven to the timetable ends in a debrief graded S", () => {
  const r = mkRunner();
  const tr = driveCleanRun(r);

  const card = must(firstOf(tr, "finished")).scorecard;
  assert.equal(r.view().phase, "finished");
  assert.equal(card.axes.stopping.score, 100);
  assert.equal(card.axes.punctuality.score, 100);
  assert.equal(card.axes.safety.score, 100);
  assert.equal(card.penalties.length, 0);
  assert.equal(card.grade, "S");
  assert.ok(card.total >= 95);
});

test("the debrief tables every station: scheduled against actual, and the stop error in cm", () => {
  const r = mkRunner();
  const card = must(firstOf(driveCleanRun(r), "finished")).scorecard;

  assert.deepEqual(card.stations.map((s: { name: string }) => s.name), ["A", "B", "C"]);
  const [a, b, c] = card.stations;

  assert.equal(a.arr, null);                       // the origin has only a departure
  assert.equal(a.dep.scheduledClock, "10:00:00");
  assert.equal(b.arr.scheduledClock, "10:03:20");
  assert.equal(b.dep.scheduledClock, "10:04:00");
  assert.equal(b.stopErrorM, 0.2);
  assert.equal(b.stopScore, 100);
  assert.equal(c.dep, null);                       // …and the terminus only an arrival
  assert.equal(c.stopErrorM, 0.1);
  assert.equal(typeof a.dep.deltaS, "number");
});

test("a chronically late run keeps its stops but loses the punctuality axis", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();
  c.brakeToStand({ targetPos: 990, standS: 0.5 });
  c.standUntilClock("10:06:00");                   // nearly three minutes down
  c.creepTo(1000);
  c.standUntil((v) => v.departWindowOpen);
  c.accelTo(20);                                   // …and dawdling on to the terminus
  const end = c.brakeToStand({ targetPos: 1999, standS: 1 });

  const card = must(firstOf(end, "finished")).scorecard;
  assert.ok(card.axes.punctuality.score < 40, "punctuality should collapse");
  assert.ok(card.axes.stopping.score >= 90, "the stops were still made well");
  assert.equal(card.axes.safety.score, 100, "lateness is not a safety matter");
  assert.ok(["B", "C", "D"].includes(card.grade), `graded ${card.grade}`);
});

test("penalties land on the safety axis, which floors at zero", () => {
  const r = mkRunner();
  const c = cab(r);
  c.accelTo(30);                                   // early departure: −100
  const past = c.cruise({ untilPos: 1010 });       // overrun at B:      −100
  assert.ok(firstOf(past, "overrun"));

  c.standUntil((v) => v.departWindowOpen);
  c.accelTo(40);
  c.brakeToStand({ targetPos: 1990, standS: 0.5 });
  const tr = c.creepTo(2000);

  const card = must(firstOf(tr, "finished")).scorecard;
  assert.equal(card.axes.safety.score, 0, "200 points of penalty floors the axis, not below");
  assert.equal(card.penaltyTotal, 200);
  assert.deepEqual(card.penalties.map((p: { reason: string }) => p.reason).sort(), ["early-departure", "overrun"]);
  assert.equal(card.stations[1].overrun, true);
  assert.equal(card.stations[1].stopScore, 0);
});

test("however badly it goes, the run is never cut short — it always reaches the debrief", () => {
  const r = mkRunner();
  const c = cab(r);
  c.accelTo(60);
  c.cruise({ untilPos: 1010 });                    // blow through B
  c.standUntil((v) => v.departWindowOpen);
  c.accelTo(60);
  const tr = c.cruise({ untilPos: 2010 });         // …and through the terminus too

  assert.ok(firstOf(tr, "finished"), "the Service is still brought home");
  assert.equal(r.view().phase, "finished");
  assert.equal(must(firstOf(tr, "finished")).scorecard.stations[2].overrun, true);
});

test("the live score counter tracks the run as it goes", () => {
  const r = mkRunner();
  assert.equal(r.view().score, 100, "nothing lost yet");

  const c = cab(r);
  c.accelTo(30);                                   // early departure: −100 safety
  assert.ok(r.view().score < 80, `expected the counter to drop, got ${r.view().score}`);
});

// ── A non-stop Service ───────────────────────────────────────────────────

test("a non-stop Service has a two-row timetable and runs through its passing stations", () => {
  const r = mkNonStopRunner();
  assert.deepEqual(
    r.view().nextEvents.map((e) => `${e.station} ${e.kind} ${e.clock}`),
    ["A dep 10:00:00", "C arr 10:08:20"],
  );

  const c = cab(r);
  c.departOnTime();
  assert.equal(r.view().objective, "Drive to C", "the next stop is the terminus, not the pass");

  const through = c.cruise({ untilPos: 1500 });    // straight through B at line speed
  assert.equal(allOf(through, "stop").length, 0);
  assert.equal(allOf(through, "overrun").length, 0);
});

test("a non-stop Service is scored on terminal punctuality and smoothness", () => {
  const r = mkNonStopRunner();
  const c = cab(r);
  c.departOnTime();
  c.cruise({ untilPos: 1500 });
  c.brakeToStand({ targetPos: 1990, standS: 0.5 });
  c.standUntilClock("10:08:14");
  const card = must(firstOf(c.creepTo(2000.2), "finished")).scorecard;

  assert.equal(card.axes.punctuality.samples, 2, "just the origin departure and the arrival");
  assert.equal(card.axes.punctuality.score, 100);
  assert.equal(card.axes.stopping.samples, 1, "only the terminus is a stop");
  assert.equal(card.stations[1].arr, null, "a passing station carries no timetable event");
  assert.equal(card.stations[1].dep, null);
  assert.equal(card.grade, "S");
});

// ── G2: sourced speed limits ─────────────────────────────────────────────
// "If it isn't sourced, it isn't shown" — every limit entry cites where it
// came from, and a stretch with no citable figure is simply unscored.

const CITED = "toy operator data book 2026, table 1";
const limitsTo = (toKm: number, kmh = 40) => [{ fromKm: 0, toKm, kmh, source: CITED }];

test("the limit badge carries the sourced figure and its citation", () => {
  const r = mkRunner({ limits: limitsTo(1.0) });
  cab(r).departOnTime({ kmh: 30 });

  assert.equal(must(r.view().limit).kmh, 40);
  assert.equal(must(r.view().limit).source, CITED);
  assert.equal(must(r.view().limit).over, false);
});

test("a stretch with no citable limit shows no badge and is never scored for speed", () => {
  const r = mkNonStopRunner({ limits: limitsTo(1.0) });
  const c = cab(r);
  c.departOnTime({ kmh: 30 });

  c.cruise({ untilPos: 990 });
  assert.ok(r.view().limit, "still inside the sourced segment");

  c.cruise({ untilPos: 1010 });
  assert.equal(r.view().limit, null, "past it, nothing is claimed");

  const fast = c.accelTo(90, { accel: 2.0 });     // wildly over anything plausible
  c.cruise({ seconds: 8 });
  assert.equal(allOf(fast, "eb").length, 0, "no system EB where no limit is known");
  assert.equal(r.view().overspeed.points, 0);
  assert.equal(r.scorecard().axes.safety.score, 100, "speed cannot cost safety here");
});

test("the warning band opens 3 km/h below the limit", () => {
  const r = mkNonStopRunner({ limits: limitsTo(2.0) });
  const c = cab(r);
  c.departOnTime({ kmh: 36 });
  assert.equal(must(r.view().limit).warn, false);

  c.accelTo(38.5, { accel: 0.3 });
  assert.equal(must(r.view().limit).warn, true);
  assert.equal(must(r.view().limit).over, false);
});

test("running over a sourced limit ticks one penalty point per second", () => {
  // The system EB is held off so the ticks can be read on their own.
  const r = mkNonStopRunner({ limits: limitsTo(2.0), rules: { limitEbSustainS: 1e9 } });
  const c = cab(r);
  c.departOnTime({ kmh: 50, accel: 2.0 });

  const before = r.view().overspeed.points;
  c.cruise({ seconds: 10 });
  const ticked = r.view().overspeed.points - before;
  assert.ok(Math.abs(ticked - 10) < 0.2, `ticked ${ticked} points over 10 s`);
  assert.ok(r.view().score < 100, "the safety axis carries the overspeed");
});

test("gross overspeed trips a system EB with a heavy safety penalty", () => {
  const r = mkNonStopRunner({ limits: limitsTo(2.0) });
  const tr = cab(r).departOnTime({ kmh: 65, accel: 2.0 });   // 25 over a 40 limit

  const eb = must(firstOf(tr, "eb"), "eb");
  assert.equal(eb.reason, "system");
  assert.equal(eb.cause, "gross");
  assert.equal(must(penalty(tr, "system-eb")).points, 50);
  assert.equal(r.view().ebLock.active, true);
});

test("overspeed sustained for 5 s trips the system EB even when it is never gross", () => {
  const r = mkNonStopRunner({ limits: limitsTo(2.0) });
  const c = cab(r);
  c.departOnTime({ kmh: 50, accel: 2.0 });                   // 10 over — never gross
  const tr = c.cruise({ seconds: 6 });

  assert.equal(must(firstOf(tr, "eb")).cause, "sustained");
  assert.equal(must(penalty(tr, "system-eb")).points, 50);
});

test("the Unit's own ceiling clamps a higher sourced limit", () => {
  const r = mkNonStopRunner({ limits: limitsTo(2.0, 160), unitMaxKmh: 100 });
  cab(r).departOnTime({ kmh: 30 });

  assert.equal(must(r.view().limit).kmh, 100);
  assert.equal(must(r.view().limit).sourcedKmh, 160);
  assert.equal(must(r.view().limit).clampedByUnit, true);
});

test("overspeed reaches the debrief as its own penalty line", () => {
  const r = mkNonStopRunner({ limits: limitsTo(2.0), rules: { limitEbSustainS: 1e9 } });
  const c = cab(r);
  c.departOnTime({ kmh: 50, accel: 2.0 });
  c.cruise({ seconds: 10 });
  c.brakeToStand({ targetPos: 1990, standS: 0.5 });
  c.standUntilClock("10:08:14");
  const card = must(firstOf(c.creepTo(2000), "finished")).scorecard;

  const over = card.penalties.find((p: { reason: string }) => p.reason === "overspeed");
  assert.ok(over, "expected an overspeed line in the debrief");
  assert.ok(over.points > 10, `overspeed cost ${over.points} points`);
  assert.ok(card.axes.safety.score < 90);
});

test("a limit sourced from the start of the line is in force on the origin platform", () => {
  // Real Route packages put the origin's marker a little way along the engine
  // coordinate — the Recording starts before the Driver pulls away, so the
  // integrated distance at the scheduled departure is a fraction of a metre in
  // (metres, on a Route whose telemetry creeps). The engine still starts the
  // Player at 0, so a limit authored from km 0 has to cover that gap.
  const r = mkRunner({
    posAtSourceT: (t) => posAtSourceT(t) + 2,
    limits: limitsTo(1.0),
  });

  cab(r, { from: 0 }).stand({ seconds: 1 });
  assert.ok(r.view().limit, "the sourced limit applies from the very start of the line");
  assert.equal(must(r.view().limit).kmh, 40);
});

test("a terminus the Recording ends on is not scored for accuracy", () => {
  // Three of the four ingested Routes end ON their terminus marker: the footage
  // simply stops there. The engine's end-of-line clamp, not the Player, then
  // decides where the train rests — so scoring that stop would hand out a free
  // bullseye and make the overrun unreachable. Accuracy goes unscored instead,
  // the same discipline the limits map uses for untraceable line speeds.
  // Punctuality and ride quality still count (the terminal scoring story 23
  // asks for).
  const r = mkRunner({ totalM: 2000 });        // terminus C sits at 2000 m
  const c = cab(r);
  c.departOnTime();
  c.brakeToStand({ targetPos: 990, standS: 0.5 });
  c.standUntilClock("10:03:14");
  c.creepTo(1000.2);
  c.standUntil((v) => v.departWindowOpen);
  c.accelTo(40);
  c.brakeToStand({ targetPos: 1990, standS: 0.5 });
  c.standUntilClock("10:08:14");
  const tr = c.creepTo(2000);

  const card = must(firstOf(tr, "finished")).scorecard;
  assert.equal(card.axes.stopping.samples, 1, "only B counts — C had nowhere to overrun to");
  assert.equal(card.stations[2].stopScore, null, "the terminus scores no accuracy points");
  assert.equal(card.stations[2].stopErrorM, 0, "…but the error is still reported");
  assert.ok(card.stations[2].arr.score > 0, "its punctuality is scored as normal");
});

test("a terminus with run-off past it is scored like any other stop", () => {
  const r = mkRunner();                        // the default fixture has 100 m of run-off
  const c = cab(r);
  c.departOnTime();
  c.brakeToStand({ targetPos: 990, standS: 0.5 });
  c.standUntilClock("10:03:14");
  c.creepTo(1000.2);
  c.standUntil((v) => v.departWindowOpen);
  c.accelTo(40);
  c.brakeToStand({ targetPos: 1990, standS: 0.5 });
  c.standUntilClock("10:08:14");
  const card = must(firstOf(c.creepTo(2000.1), "finished")).scorecard;

  assert.equal(card.axes.stopping.samples, 2);
  assert.equal(card.stations[2].stopScore, 100);
});

// ── The ritual: confirms (G3, story 28) ──────────────────────────────────
// One key answers everything. The traces here drive the Cab with an explicit
// confirm policy, because the default policy answers — which is what every
// trace above relies on and is the whole point of a competent Driver.

const ignoreAll = () => false;

test("the departure check is asked on the chime, before the window opens", () => {
  const r = mkRunner();
  const tr = cab(r).standUntil((v) => v.departWindowOpen);

  const due = allOf(tr, "confirm-due").filter((e) => e.kind === "departure-check");
  assert.equal(due.length, 1, "one departure check per hold");
  // The chime is 8 s out and the window opens on the minute, so the call is
  // made — and answered — before there is any instruction to move.
  assert.equal(due[0].clock, "09:59:52");
  assert.equal(due[0].windowS, 5);
  assert.equal(must(firstOf(tr, "confirm")).ok, true);
});

test("the approach confirm is asked 600 m out from the stop being approached", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();
  const tr = c.cruise({ untilPos: 500 });

  const [due] = allOf(tr, "confirm-due").filter((e) => e.kind === "approach");
  assert.ok(due, "expected an approach confirm on the run in to B");
  assert.equal(due.label, "Stop position — B");
  // B's marker is at 1000 m, so the call comes at 400 m along.
  assert.ok(tr.events.indexOf(due) >= 0);
  assert.equal(allOf(tr, "confirm-due").filter((e) => e.kind === "approach").length, 1,
    "asked once, not every tick inside 600 m");
});

test("a confirm answered inside the window costs nothing", () => {
  const r = mkRunner();
  const c = cab(r);
  c.departOnTime();
  c.cruise({ untilPos: 600 });

  assert.equal(penalty(c, "missed-confirm"), undefined);
  assert.equal(r.scorecard().axes.safety.score, 100);
  assert.ok(allOf(c, "confirm").every((e) => e.ok === true));
});

test("a confirm left to lapse is a deduction, and the run carries on", () => {
  const r = mkRunner();
  // Ignore ONLY the departure check, so the miss is unambiguous.
  const c = cab(r, { confirms: (p) => p.kind !== "departure-check" });
  const tr = c.standUntil((v) => v.departWindowOpen);

  const missed = allOf(tr, "confirm").filter((e) => !e.ok);
  assert.equal(missed.length, 1);
  assert.equal(missed[0].kind, "departure-check");
  assert.equal(must(penalty(tr, "missed-confirm")).points, 10);
  assert.equal(r.scorecard().axes.safety.score, 90);
  assert.equal(allOf(tr, "eb").length, 0, "one miss does not brake the train");
  assert.equal(r.view().phase, "hold", "…and the Service is still there to be driven");
});

test("two confirms missed in a row hand the brake to the system", () => {
  const r = mkRunner();
  const c = cab(r, { confirms: ignoreAll });
  c.standUntil((v) => v.departWindowOpen);      // miss 1 — the departure check
  // Far enough to reach 400 m, which is 600 m out from B's marker: miss 2.
  const tr = c.accelTo(40, { seconds: 60 });

  const eb = allOf(tr, "eb");
  assert.equal(eb.length, 1, "the second miss in a row brakes");
  assert.equal(eb[0].reason, "system");
  assert.equal(eb[0].cause, "confirm");
  assert.equal(must(penalty(tr, "system-eb")).points, 50);
  assert.equal(r.view().ebLock.active, true);
});

test("answering resets the streak, so misses must be consecutive to brake", () => {
  const r = mkRunner();
  // Miss the first prompt asked (the departure check at A), answer every one
  // after it. The policy is consulted once per prompt, so this counter counts
  // prompts rather than ticks.
  let asked = 0;
  const c = cab(r, { confirms: () => ++asked > 1 });
  c.standUntil((v) => v.departWindowOpen);
  c.accelTo(40, { seconds: 40 });
  const tr = c.brakeToStand({ targetPos: 1000 });

  assert.equal(allOf(c, "eb").length, 0, "a hit between two misses is not a streak");
  assert.ok(allOf(c, "confirm").some((e) => !e.ok), "…and a miss did happen");
  assert.equal(must(firstOf(tr, "stop")).station, "B", "the run reached B regardless");
});

// ── The Unit's own equipment (G3, story 29) ──────────────────────────────
// ONE behaviour, per-Unit numbers. Every device watches for an absent Driver, so
// any control input settles any of them, and an unanswered alert brakes on the
// first miss — every source says its alert is already the last warning. The
// earlier build had a per-Unit behaviour switch; the sourcing killed it, and
// what those tests used to assert is now asserted the other way round.

const EB_DEVICE = {
  device: "EB装置",
  cadenceS: 60,
  alertS: 5,
  armAboveKmh: 15,
  source: "test fixture — the real figures are in trains/jrw-kiha120/profile.yaml",
};
const PEDAL = {
  device: "Homem-morto",
  cadenceS: 30,
  alertS: 2.5,
  armAboveKmh: 20,
  source: "test fixture — the real figures are in trains/cp-uqe-2300/profile.yaml",
};
// Triggered by GROUND COVERED rather than time, as the Swiss device is.
const BY_DISTANCE = {
  device: "Sicherheitssteuerung",
  cadenceM: 400,
  alertS: 5,
  armAboveKmh: 0,
  source: "test fixture — the real figure is in trains/rhb-abe812/profile.yaml",
};

// A Service with the approach ritual moved out of the way, so the only thing
// asking is the device. The approach confirm is tested on its own above; here it
// would answer the device's timer for free (one key answers everything), which
// is correct behaviour and would make these tests about two things at once.
const mkDeviceRunner = (safety: ServiceRunnerOpts["safety"], over = {}) =>
  mkRunner({ safety, rules: { approachConfirmM: 50 }, ...over });

// Pull away and then leave the handle alone — exactly the passive cab an EB
// device watches for. 30 km/h keeps 70 s of running well short of B's marker,
// so nothing here ends by arriving somewhere.
function driveOutPassively(r: ServiceRunner, opts: Parameters<typeof cab>[1] = {}) {
  const c = cab(r, opts);
  c.departOnTime({ kmh: 30 });
  return c;
}

test("the EB device alerts after its cadence of a passive cab", () => {
  const r = mkDeviceRunner(EB_DEVICE);
  const c = driveOutPassively(r);
  const tr = c.cruise({ seconds: 70 });

  const [due] = allOf(tr, "confirm-due").filter((e) => e.kind === "device");
  assert.ok(due, "expected the device to speak up");
  assert.equal(due.label, "EB装置");
  assert.equal(due.windowS, 5);
});

test("driving keeps the EB device satisfied — it watches for a passive cab", () => {
  const r = mkDeviceRunner(EB_DEVICE);
  const c = driveOutPassively(r);
  // Same 70 s, but the handle moves through it the way a Driver's does.
  for (let i = 0; i < 7; i++) c.cruise({ seconds: 10, notch: i % 2 === 0 ? 1 : 2 });

  assert.equal(allOf(c, "confirm-due").filter((e) => e.kind === "device").length, 0);
});

test("the horn satisfies the EB device too — it is on the sourced reset list", () => {
  const r = mkDeviceRunner(EB_DEVICE);
  const c = driveOutPassively(r);
  c.cruise({ seconds: 50 });
  c.soundHorn();
  const tr = c.cruise({ seconds: 40 });         // 90 s of coasting, one horn at 50

  assert.equal(allOf(tr, "confirm-due").filter((e) => e.kind === "device").length, 0,
    "the horn reset the timer, so 90 s of coasting never reaches the cadence");
});

test("a missed EB-device alert brakes on the spot — the buzzer WAS the warning", () => {
  const r = mkDeviceRunner(EB_DEVICE);
  const c = driveOutPassively(r, { confirms: (p) => p.kind !== "device" });
  const tr = c.cruise({ seconds: 70 });

  const eb = allOf(tr, "eb");
  assert.equal(eb.length, 1, "one miss is enough on this device");
  assert.equal(eb[0].cause, "device");
  assert.equal(must(penalty(tr, "system-eb")).points, 50);
});

test("the EB device is not armed below its sourced speed threshold", () => {
  const r = mkDeviceRunner(EB_DEVICE, { rules: { approachConfirmM: 50, compressMinDeadS: 1e9 } });
  // Two full cadences of standing at the platform: a stand is not a passive cab.
  const tr = cab(r).stand({ seconds: 130 });

  assert.equal(allOf(tr, "confirm-due").filter((e) => e.kind === "device").length, 0);
});

test("a pedal device is satisfied by driving too — it watches the CONTROLS", () => {
  // The correction the sourcing forced. UIC 641 trips where "none of the
  // controls are in operation", so a worked handle answers a homem-morto exactly
  // as it answers an EB device. Modelling it as a separate channel made an
  // invisible background condition into ~90 prompts a run.
  const r = mkDeviceRunner(PEDAL);
  const c = cab(r);
  c.departOnTime({ kmh: 30 });
  for (let i = 0; i < 8; i++) c.cruise({ seconds: 8, notch: i % 2 === 0 ? 1 : 2 });

  assert.equal(allOf(c, "confirm-due").filter((e) => e.kind === "device").length, 0,
    "an attentive Driver never hears from any of these devices");
});

test("a missed pedal-device alert brakes on the first miss, like every other device", () => {
  const r = mkDeviceRunner(PEDAL);
  const c = cab(r, { confirms: (p) => p.kind !== "device" });
  c.departOnTime({ kmh: 30 });
  const tr = c.cruise({ seconds: 40 });

  assert.equal(allOf(tr, "confirm").filter((e) => e.kind === "device" && !e.ok).length, 1);
  const eb = allOf(tr, "eb");
  assert.equal(eb.length, 1, "the alert WAS the warning — UIC 641 gives no third chance");
  assert.equal(eb[0].cause, "device");
  assert.equal(must(penalty(tr, "system-eb")).points, 50);
});

test("a device armed above 20 km/h ignores a crawl, as UIC 641 says it should", () => {
  const r = mkDeviceRunner(PEDAL);
  const c = cab(r, { confirms: ignoreAll });
  // Away and then a long crawl below the arming threshold: two full cadences of
  // it, and the device has no business speaking.
  c.departOnTime({ kmh: 15 });
  c.cruise({ seconds: 70 });

  assert.equal(allOf(c, "confirm-due").filter((e) => e.kind === "device").length, 0);
});

test("a distance-triggered device alerts at the same PLACE whatever the speed", () => {
  // Why the Swiss device is modelled in metres: its sourced band is a distance,
  // and a fixed seconds figure only sits inside that band at one speed.
  const alertPosAt = (kmh: number) => {
    const r = mkDeviceRunner(BY_DISTANCE);
    const c = cab(r, { confirms: ignoreAll });
    c.departOnTime({ kmh });
    c.cruise({ untilPos: 900, notch: 1 });
    const due = allOf(c, "confirm-due").find((e) => e.kind === "device");
    return due ? Math.round(due.posM) : null;
  };
  const slow = alertPosAt(20), fast = alertPosAt(45);

  assert.ok(slow != null && slow >= 400, `expected an alert past 400 m, got ${slow}`);
  assert.ok(Math.abs(slow! - fast!) <= 5,
    `the same metre mark at either speed: ${slow} vs ${fast}`);
});

test("where vigilance is automatic no device asks, and it costs and brings nothing", () => {
  const go = (safety: ServiceRunnerOpts["safety"], automatic?: ReadonlySet<Procedure>) => {
    const r = mkRunner({ safety }), c = driveOutPassively(r, { automatic });
    return { asked: allOf(c.cruise({ seconds: 70 }), "confirm-due").map((e) => e.kind), card: r.scorecard() };
  };
  for (const device of [EB_DEVICE, PEDAL, BY_DISTANCE]) {
    const { asked, card } = go(device, new Set(["vigilance"]));
    assert.deepEqual({ asked, card }, go(undefined), device.device);
    assert.ok(asked.includes("approach"), "what the Service asks is still asked");
  }
});

test("a device that asks falls silent when vigilance is made automatic", () => {
  const r = mkDeviceRunner(PEDAL), automatic = new Set<Procedure>(), c = driveOutPassively(r, { confirms: ignoreAll, automatic });
  for (let n = 0; n < 400 && r.view().confirm?.kind !== "device"; n++) c.cruise({ seconds: 0.1 });
  assert.equal(r.view().confirm?.kind, "device");
  automatic.add("vigilance");
  const tr = c.cruise({ seconds: 10 });
  assert.equal(r.view().confirm, null);
  assert.deepEqual([allOf(tr, "eb").length, allOf(tr, "confirm").length], [0, 0]);
});

test("a Unit with no safety block is never nagged", () => {
  const r = mkRunner();                          // no `safety` — none modelled
  const c = cab(r);
  c.departOnTime({ kmh: 20 });
  c.cruise({ seconds: 120 });

  assert.equal(allOf(c, "confirm-due").filter((e) => e.kind === "device").length, 0);
  assert.equal(penalty(c, "missed-confirm"), undefined);
});

// ── Taking the Service up part-way (G3, story 31) ────────────────────────

test("a Service taken up at an intermediate station starts there, on its clock", () => {
  const r = mkRunner({ startAt: "B" });

  assert.equal(r.startPosM, 1000, "the engine is told where to put the train");
  assert.equal(r.view().station, "B");
  assert.equal(r.view().scheduledClock, "10:04:00", "B's own booked departure");
  assert.equal(r.view().clock, "10:03:00", "…and the hold opens a minute ahead of it");
  assert.equal(r.view().objective, "Wait for departure");
});

test("a part-way run is debriefed on what was driven, not on what was skipped", () => {
  const r = mkRunner({ startAt: "B" });
  const c = cab(r, { from: 1000 });
  c.pos = 1000;
  c.departOnTime();
  c.brakeToStand({ targetPos: 1990, standS: 0.5 });
  c.standUntilClock("10:08:14");
  const card = must(firstOf(c.creepTo(2000.1), "finished")).scorecard;

  // The scorecard rides a deliberately permissive event payload, so the row type
  // is named here rather than inferred.
  const names = (card.stations as StationRow[]).map((s) => s.name);
  assert.deepEqual(names, ["B", "C"], "A is not on this card");
  assert.equal(card.service.from, "B");
  assert.equal(card.service.to, "C");
  assert.equal(card.stations[0].arr, null, "no arrival is scored where the Player booked on");
  assert.ok(card.stations[0].dep.score > 0, "…but the departure they made is");
  assert.equal(card.axes.punctuality.samples, 2, "B dep and C arr — the two events they ran");
});

test("a train that came in late from an earlier run leaves after the least ritual, not on time", () => {
  const late = mkRunner({ readyS: 10 * 3600 + 30 });
  assert.equal(late.view().clock, "10:00:30");
  assert.equal(late.view().scheduledClock, "10:00:50");

  const early = mkRunner({ readyS: 9 * 3600 });
  assert.equal(early.view().clock, "09:59:00", "time in hand is not lived through");
  assert.equal(early.view().scheduledClock, "10:00:00");
});

test("taking the Service up somewhere it does not call is refused, loudly", () => {
  assert.throws(() => mkNonStopRunner({ startAt: "B" }), /runs through without calling/);
  assert.throws(() => mkRunner({ startAt: "C" }), /it is the terminus/);
  assert.throws(() => mkRunner({ startAt: "Nowhere" }), /not a station on this Service/);
  // The refusal names what WOULD work, because the caller is a URL a human typed.
  assert.throws(() => mkRunner({ startAt: "Nowhere" }), /A, B/);
});

// A device that asks often, so a second confirm is guaranteed to land while one
// is already standing. Not a real Unit's figures — the real ones are in the
// profiles and are asserted against the real Routes in route-packages.test.ts.
const PEDAL_FAST = { ...PEDAL, cadenceS: 10, alertS: 4 };

test("a confirm asked while another stands waits its turn, and gets its own full window", () => {
  const r = mkRunner({ safety: PEDAL_FAST });
  const c = cab(r, { confirms: ignoreAll });
  c.departOnTime({ kmh: 40 });
  // Far enough to cross the 600 m mark, with the device asking every 10 s
  // throughout — so the approach confirm is raised into an occupied slot.
  const tr = c.cruise({ seconds: 45, notch: 1 });

  const kindsAsked = allOf(tr, "confirm-due").map((e) => e.kind);
  assert.ok(kindsAsked.includes("device"), "the device asked");
  assert.ok(kindsAsked.includes("approach"), "…and so did the approach ritual");

  // Every confirm got the window its own kind carries — a prompt must never be
  // failed for having been asked at a busy moment.
  for (const due of allOf(tr, "confirm-due")) {
    const expected = due.kind === "device" ? PEDAL_FAST.alertS : r.rules.confirmWindowS;
    assert.equal(due.windowS, expected, `${due.kind} window`);
    // Its resolution is exactly one window after it was SHOWN, not after it was
    // first raised.
    const resolved = tr.events.find((e) =>
      e.type === "confirm" && e.kind === due.kind && e.clockS > due.clockS);
    if (resolved) {
      assert.ok(Math.abs(resolved.clockS - due.clockS - expected) <= 0.2,
        `${due.kind} resolved ${(resolved.clockS - due.clockS).toFixed(2)} s after being asked,`
        + ` expected ${expected} s`);
    }
  }
});

test("a device alert drops when the train slows below the device's threshold", () => {
  const r = mkRunner({ safety: EB_DEVICE, rules: { approachConfirmM: 50 } });
  const c = cab(r, { confirms: ignoreAll });
  c.departOnTime({ kmh: 30 });
  c.cruise({ seconds: 60.2 });                  // the alert has just been raised
  assert.equal(must(r.view().confirm).kind, "device", "the device is asking");

  // Braking is the Driver being present in the most obvious way there is, and
  // below 15 km/h the real device is not armed at all. Braked hard enough to be
  // under that threshold inside the alert's own window — which is the whole
  // point: getting the speed off answers the device by disarming it.
  const tr = c.brakeToStand({ targetPos: c.pos + 18, decel: 1.5, standS: 2 });

  assert.equal(r.view().confirm, null, "the alert goes with the speed that armed it");
  assert.equal(penalty(tr, "missed-confirm"), undefined, "…and costs nothing on the way out");
  assert.equal(allOf(tr, "eb").length, 0);
});

// ── The Segment: a chosen stretch of the Service (G3, story 31) ──────────

test("a Service can be brought to a stand short of its terminus", () => {
  const r = mkRunner({ endAt: "B" });

  assert.equal(r.startPosM, 0, "still books on at the origin");
  const card = r.scorecard();
  assert.deepEqual(card.stations.map((s) => s.name), ["A", "B"], "C is not on this card");
  assert.equal(card.service.to, "B");
  // The Service ends on B's arrival, so its booked departure belongs to whoever
  // takes the train on from there — exactly what the published terminus looks like.
  assert.equal(card.stations[1].dep, null);
});

test("a chosen end IS scored for accuracy, where the real terminus often is not", () => {
  // The terminus rule exists because the Recording stops ON its own last marker,
  // so the end-of-line clamp decides where the train rests rather than the
  // Player. Any station short of that has footage running past it.
  const r = mkRunner({ endAt: "B", totalM: 1000.5 });   // B's marker with almost no run-off
  const c = cab(r);
  c.departOnTime();
  c.brakeToStand({ targetPos: 990, standS: 0.5 });
  c.standUntilClock("10:03:14");
  const tr = c.creepTo(1000.4);

  const card = must(firstOf(tr, "finished")).scorecard;
  assert.equal(card.stations[1].stopScore, 100, "the Player owns this stop, so it scores");
  assert.equal(card.axes.stopping.samples, 1);
  assert.equal(r.view().phase, "finished", "…and the Service ends there");
});

test("both bounds together drive only the chosen stretch", () => {
  const r = mkRunner({ startAt: "B", endAt: "C" });
  const card = r.scorecard();

  assert.equal(r.startPosM, 1000);
  assert.deepEqual(card.stations.map((s) => s.name), ["B", "C"]);
  assert.equal(card.service.from, "B");
  assert.equal(card.service.to, "C");
  assert.equal(card.stations[0].arr, null, "no arrival where they booked on");
  assert.equal(card.stations[1].dep, null, "no departure where they finish");
});

test("an end that is not beyond the start, or not a call, is refused loudly", () => {
  assert.throws(() => mkRunner({ endAt: "A" }), /not beyond/);
  assert.throws(() => mkRunner({ startAt: "B", endAt: "B" }), /not beyond/);
  assert.throws(() => mkRunner({ endAt: "Nowhere" }), /not a station on this Service/);
  assert.throws(() => mkNonStopRunner({ endAt: "B" }), /runs through without calling/);
  // The refusal names what WOULD work — the caller is a URL a human typed.
  assert.throws(() => mkRunner({ endAt: "Nowhere" }), /Finish at one of: B, C/);
});

// ── Signals, where the line has working ones ─────────────────────────────

const RED = { id: 7, name: "S3", kind: "home", aspect: "red" } as const;

/** Runs at a steady speed from a place on, past a signal at danger, and stops as the brake is told to. */
function runPast(r: ServiceRunner, signalM: number, fromM: number, vel: number) {
  const events: ServiceEvent[] = [], commands: ServiceCommand[] = [];
  let pos = fromM, v = vel;
  for (let i = 0; i < 600; i++) {
    if (r.view().ebLock.active) v = Math.max(0, v - 0.12);
    pos += v * 0.1;
    const out = r.tick({ dt: 0.1, pos, vel: v, notch: v ? 0 : -3, signal: { ...RED, distanceM: signalM - pos, stopM: signalM - pos } });
    events.push(...out.events); commands.push(...out.commands);
    const back = out.commands.find((c) => c.cmd === "seek");
    if (back?.cmd === "seek") { pos = back.posM; v = 0; }
  }
  return { events, commands, pos };
}

test("running past a signal at danger brakes the train to a stand, costs once, and puts it back before the signal", () => {
  const r = mkRunner();
  cab(r).standUntil((v) => v.departWindowOpen);
  const { events, commands, pos } = runPast(r, 400, 300, 12);

  assert.deepEqual(events.filter((e) => e.type === "eb").map((e) => [e.reason, e.cause]), [["system", "signal"]]);
  assert.deepEqual(events.filter((e) => e.type === "penalty").map((e) => [e.reason, e.points]).filter(([why]) => why === "signal-at-danger" || why === "system-eb"), [["signal-at-danger", 100]]);
  assert.equal(events.filter((e) => e.type === "signal-passed").length, 1);
  assert.equal(commands.filter((c) => c.cmd === "seek").length, 1, "set back once");
  assert.equal(pos, 390);
  assert.equal(r.view().signal!.distanceM, 10);
  assert.deepEqual(r.scorecard().signals!.passed, 1);
  assert.equal(r.scorecard().axes.safety.score, 0);
});

test("a train that comes near another past a signal at danger is put back at once", () => {
  const r = mkRunner(), at = (roomM: number) => cmdsOf(r.tick({ dt: 0.1, pos: 700, vel: 20, notch: -5, signal: { ...RED, distanceM: -100, stopM: -100, roomM } }), "seek");
  assert.deepEqual(at(31), []);
  assert.deepEqual(at(29).map((c) => c.posM), [590]);
});

/** Runs at 20 m/s from 700 m before a signal at danger, where ATS-SW rings 500 m before it, and does with the handle and the key what it is told. */
function ringing(hands: (metres: number, asked: boolean) => { notch: number; confirm?: boolean }) {
  const r = mkRunner(), events: ServiceEvent[] = [], signalM = 1500;
  for (let pos = 800; pos < 1120; pos += 2) {
    const { confirm: due } = r.view(), out = r.tick({ dt: 0.1, pos, vel: 20, ...hands(signalM - pos, due?.kind === "ats"), signal: { ...RED, distanceM: signalM - pos, stopM: signalM - pos, ringsM: 500 } });
    events.push(...out.events.filter((e) => e.kind === "ats" || e.type === "eb"));
  }
  return events.map((e) => (e.type === "eb" ? `eb ${e.cause}` : e.type === "confirm" ? `answered ${e.ok}` : `rings at ${signalM - e.posM}`));
}
test("ATS-SW rings once, 500 m before a signal at danger, and takes an answer only with the brake on", () => {
  assert.deepEqual(ringing((_, asked) => ({ notch: asked ? -2 : 0, confirm: asked })), ["rings at 500", "answered true"]);
  assert.deepEqual(ringing((_, asked) => ({ notch: 1, confirm: asked })), ["rings at 500", "answered false", "eb ats"], "no brake, no answer");
  assert.deepEqual(ringing(() => ({ notch: -2 })), ["rings at 500", "answered false", "eb ats"], "five seconds, and it brakes");
});
test("ATS-SW does not ring for a signal that becomes the one at danger nearer than that", () => {
  const r = mkRunner(), tick = (pos: number, stopM: number | null) => r.tick({ dt: 0.1, pos, vel: 20, notch: 0, signal: { ...RED, aspect: "yellow", distanceM: 100, stopM, ringsM: 500 } }).events.filter((e) => e.kind === "ats");
  assert.deepEqual([tick(700, 900), tick(702, 420), tick(704, 418), tick(706, null), tick(708, 414)].flat(), []);
});

test("a starting signal at danger keeps the train at its platform, and the debrief says for how long", () => {
  const r = mkRunner();
  cab(r).standUntil((v) => v.departWindowOpen);
  const signal = { ...RED, kind: "starting" as const, distanceM: 60, stopM: 60 };
  for (let i = 0; i < 300; i++) r.tick({ dt: 0.1, pos: 0, vel: 0, notch: -3, signal });

  assert.equal(r.view().objective, "Wait for the signal");
  r.tick({ dt: 0.1, pos: 0, vel: 0, notch: -3, signal: { ...signal, aspect: "green", stopM: null } });
  assert.equal(r.view().objective, "Depart");
  assert.deepEqual(r.scorecard().signals, { passed: 0, heldS: 30 });
});

test("time that a signal keeps the train at its platform costs no punctuality there, and the Player's own delay does", () => {
  const leave = (redS: number, ownS: number) => {
    const r = mkRunner();
    cab(r).standUntil((v) => v.departWindowOpen);
    const signal = { ...RED, kind: "starting" as const, distanceM: 60, stopM: 60 }, stand = (seconds: number, aspect: "red" | "green") => { for (let i = 0; i < seconds * 10; i++) r.tick({ dt: 0.1, pos: 0, vel: 0, notch: -3, signal: { ...signal, aspect } }); };
    stand(redS, "red");
    stand(ownS, "green");
    r.tick({ dt: 0.1, pos: 0.1, vel: 1, notch: 1, signal: { ...signal, aspect: "green" } });
    return r.scorecard().stations[0].dep!;
  };
  for (const [redS, ownS, score] of [[172, 5, 100], [172, 200, 0], [0, 172, 0]]) {
    const dep = leave(redS, ownS);
    assert.ok(Math.abs(dep.deltaS! - redS - ownS) <= 1, `it left ${dep.deltaS} s late, and the table says so`);
    assert.equal(dep.score, score, `${redS} s at red and ${ownS} s after`);
  }
});

test("a delay from a signal at danger costs no punctuality further on either, until the train has caught up", () => {
  /** Red at A for so long, then so many seconds of running to B, and from there to C. */
  const scores = (redS: number, toB: number, toC: number) => {
    const r = mkRunner(), tick = (pos: number, vel: number, aspect: "red" | "green" = "green") => r.tick({ dt: 0.1, pos, vel, notch: vel ? 1 : -3, signal: { ...RED, kind: "starting", aspect, distanceM: 60, stopM: 60 } });
    let pos = 0;
    const wait = () => { for (let i = 0; i < 6000 && !r.view().departWindowOpen; i++) tick(pos, 0); };
    const run = (seconds: number) => {
      const from = pos, m = r.view().nextStop?.distanceM ?? 1000, n = seconds * 10;
      for (let i = 1; i <= n; i++) tick(pos = from + m * i / n, i < n ? m / seconds : 0);
      for (let i = 0; i < 20; i++) tick(pos, 0);
    };
    wait();
    for (let i = 0; i < redS * 10; i++) tick(0, 0, "red");
    run(toB); wait(); run(toC);
    return r.scorecard().stations.flatMap(({ arr, dep }) => [arr, dep]).flatMap((t) => (t ? [Math.round(t.score!)] : []));
  };
  assert.deepEqual(scores(172, 200, 260), [100, 100, 100, 100], "it stays as late as the signal made it");
  assert.deepEqual(scores(172, 330, 260).slice(0, 2), [100, 0], "it lost over two minutes more by itself");
  assert.deepEqual(scores(100, 100, 390), [100, 100, 100, 0], "it had caught up at B, and was late again by itself");
});

test("a speed that a signal orders is told ahead, scored like a limit, and gone when the signal says so", () => {
  const r = mkRunner({ physics: { maxAccel: 0.8, maxBrake: 1, ebBrake: 1.2, rolling: 0.05, maxSpeed: 120 } });
  cab(r).standUntil((v) => v.departWindowOpen);
  const at = (pos: number, vel: number, speeds: SpeedInput[]) => { r.tick({ dt: 0.1, pos, vel, notch: 0, signal: null, speeds }); return r.view(); };
  const from = (pos: number): SpeedInput[] => [{ fromM: 400 - pos, toM: 900 - pos, leftM: 800 - pos, kmh: 30, why: "sight" }];
  assert.deepEqual([at(300, 10, from(300)).limitAhead?.kmh, r.view().limit], [30, null]);
  assert.deepEqual([r.view().ordered.map((s) => [s.fromM, s.toM])], [[[400, 900]]]);
  const { limit } = at(500, 10, from(500));
  assert.deepEqual([limit!.kmh, limit!.why, limit!.over, limit!.tailM], [30, "sight", true, null]);
  assert.equal(at(850, 8, from(850)).limit!.tailM, 50, "it still holds for the tail");
  assert.equal(at(901, 8, []).limit, null);
  assert.equal(r.scorecard().penalties.find((p) => p.reason === "overspeed")?.points, 0.1);
});

test("a train that runs up too near another at sight is stopped 40 m from it, and that costs", () => {
  const r = mkRunner(), tick = (roomM: number, vel = 8) => r.tick({ dt: 0.1, pos: 700, vel, notch: 0, signal: { ...RED, distanceM: 300, stopM: 0, roomM } });
  assert.deepEqual(tick(31).commands, []);
  assert.deepEqual(tick(20, 0).commands, [], "one that stands is no matter: the other may have come nearer");
  const { commands, events } = tick(28);
  assert.deepEqual(cmdsOf({ commands, events }, "seek").map((c) => c.posM), [688]);
  assert.deepEqual(events.filter((e) => e.type === "penalty").map((e) => [e.reason, e.points]), [["too-near", 100]]);
});

test("a filmed Route has no signals to obey or to report", () => {
  const r = mkRunner();
  const c = cab(r);
  c.standUntil((v) => v.departWindowOpen);
  c.accelTo(30);

  assert.equal(r.view().signal, null);
  assert.equal(r.scorecard().signals, null);
});
