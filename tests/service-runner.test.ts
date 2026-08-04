// Service runner — the gameplay seam (ensen#1 / ADR-0009).
// External behavior only: emitted events, engine commands, the objective the
// task panel states, and the final scorecard. Never internal state names.

import { test } from "vitest";
import assert from "node:assert/strict";
import {
  mkRunner, mkNonStopRunner, cab, firstOf, allOf, cmdsOf, penalty, posAtSourceT, must,
} from "./helpers.ts";

import type { ServiceRunner } from "../src/engine/service-runner.ts";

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
