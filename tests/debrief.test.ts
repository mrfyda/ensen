// What a drive's score says for itself once it is over: where points went and why, in words, and what can be driven next.

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { countryOf } from "../src/content/countries.ts";
import { clocksOf } from "../src/content/timetable.ts";
import { lostAt, reckon } from "../src/engine/losses.ts";
import { joinScorecards } from "../src/engine/service-runner.ts";
import { heard, linesOf, tellLoss, tellStation } from "../src/route/debrief-words.ts";
import { whatNow } from "../src/route/what-now.ts";
import { cab, mkNonStopRunner, mkRunner, must } from "./helpers.ts";

import type { Loss } from "../src/engine/losses.ts";
import type { Fault, Scorecard, StationRow, TimingCell } from "../src/engine/service-runner.ts";
import type { Timetable } from "../schemas/types.js";

const BRAKES = 0.9;
const near = (a: number, b: number, within = 0.06) => assert.ok(Math.abs(a - b) <= within, `${a} is not ${b}`);
const sum = (losses: Loss[]) => losses.reduce((all, l) => all + l.points, 0);
const clock = (s: number) => [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");

/** What is late by 15 s costs nothing, and by 180 s everything. */
const scored = (own: number) => Math.max(0, Math.min(100, 100 - ((Math.abs(own) - 15) / 165) * 100));
const at = (booked: number, deltaS: number, keptS = 0): TimingCell => ({ scheduledClock: clock(booked), actualClock: clock(booked + deltaS), deltaS, score: scored(deltaS - keptS), keptS });
const WAY: StationRow["way"] = { overKmh: 0, rough: 0, roughM: 0, jolt: 0, inKmh: 50, lastS: 21, slow: null, eb: false, braked: null };
/** Stations three minutes apart, where the train stands for half a minute: how late it came to each and left. */
function card(late: [came: number | null, left: number | null, kept?: [number, number]][], more: Partial<Scorecard> = {}, rows: Partial<StationRow>[] = []): Scorecard {
  const stations = late.map(([came, left, [ka, kd] = [0, 0]], i): StationRow => ({
    name: "ABCDEFG"[i], km: i, arr: came === null ? null : at(36_000 + i * 180, came, ka), dep: left === null ? null : at(36_030 + i * 180, left, kd), stopErrorM: i ? 0.1 : null, stopScore: i ? 100 : null, overrun: false, way: WAY, ...rows[i],
  }));
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length, faults = more.faults ?? [];
  const axes = {
    driving: { score: 100 - mean(stations.slice(1).map((s) => s.way.rough + s.way.jolt)), weight: 0.2, samples: 1 }, stopping: { score: mean(stations.flatMap((s) => s.stopScore ?? [])), weight: 0.25, samples: late.length - 1 },
    punctuality: { score: mean(stations.flatMap((s) => [s.arr, s.dep].flatMap((c) => c?.score ?? []))), weight: 0.3, samples: 1 }, safety: { score: Math.max(0, 100 - faults.reduce((all, f) => all + f.points, 0)), weight: 0.25, samples: 1 },
  };
  return { service: { name: "U 1", from: "A", to: "G" }, syntheticAnchor: false, grade: "A", total: Object.values(axes).reduce((all, a) => all + a.score * a.weight, 0), axes, penalties: [], penaltyTotal: 0, faults, driving: { jerk: 0, notch: 0, jolt: 0 }, signals: null, stations, ...more };
}
const fault = (reason: string, station: number, points: number, more: Partial<Fault> = {}): Fault => ({ reason, station, points, clockS: 36_000 + station * 180, beforeM: 500, kmh: 60, ...more });
const ofTime = (c: Scorecard) => reckon(c).losses.filter((l) => l.of.punctuality);

describe("the reckoning", () => {
  test("adds up to what is missing from 100, for the whole and for each axis", () => {
    const one = card([[null, 130], [125, 117], [20, 12], [-40, 0], [60, null]], { faults: [fault("missed-confirm", 1, 10), fault("overrun", 2, 100), fault("system-eb", 3, 50)] },
      [{}, { way: { ...WAY, rough: 12, jolt: 3 } }, { overrun: true, stopScore: 0, stopErrorM: null }, { stopScore: 90, stopErrorM: -1 }, { way: { ...WAY, jolt: 6 } }]);
    const it = reckon(one);
    near(sum(it.losses), 100 - one.total, 1e-6);
    near(it.axes.reduce((all, a) => all + a.won, 0), one.total);
    near(lostAt(it, one).reduce((a, b) => a + b, 0), 100 - one.total);
    for (const { axis, most } of it.axes) near(it.losses.reduce((all, l) => all + (l.of[axis] ?? 0), 0), most * (1 - one.axes[axis].score! / 100), 1e-6);
  });

  test("does so for a run as the runner scores it, whatever goes wrong", () => {
    const r = mkRunner({ limits: [{ fromKm: 0, toKm: 2, kmh: 40, source: "made up" }] }), c = cab(r, { confirms: ({ kind }) => kind !== "approach" });
    c.standUntilClock("10:00:50");
    c.accelTo(47, { accel: 1.4, notch: 4 });
    c.brakeToStand({ targetPos: 990, standS: 0.5 });
    c.creepTo(999);
    c.standUntil((v) => v.departWindowOpen);
    c.accelTo(36);
    c.cruise({ untilPos: 2004 });
    const one = r.scorecard(), it = reckon(one), reasons = it.losses.flatMap((l) => l.fault?.reason ?? []);
    near(sum(it.losses), 100 - one.total);
    for (const reason of ["overspeed", "missed-confirm", "overrun"]) assert.ok(reasons.includes(reason), reason);
    assert.deepEqual(one.faults.filter((f) => f.reason === "overrun").map((f) => f.station), [2]);
    assert.ok(one.stations[1].way.overKmh > 5 && one.stations[2].way.overKmh === 0, "over the limit on the way to B alone");
    near(one.faults.find((f) => f.reason === "overspeed")!.over!.mostKmh, one.stations[1].way.overKmh, 1e-6);
  });

  test("shares the weight of an axis that was not judged among the others", () => {
    const one = card([[null, 100], [100, null]]);
    one.axes.stopping.score = null;
    one.total = (one.axes.driving.score! * 0.2 + one.axes.punctuality.score! * 0.3 + one.axes.safety.score! * 0.25) / 0.75;
    near(sum(reckon(one).losses), 100 - one.total, 1e-6);
    near(reckon(one).axes.reduce((all, a) => all + a.most, 0), 100, 1e-6);
  });

  test("puts lateness down to where it arose, for as long as it is felt", () => {
    const [stood, ...none] = ofTime(card([[null, 1], [0, 100], [95, 90], [60, 50], [5, 1]]));
    assert.deepEqual([stood.cause, stood.station, stood.s, stood.felt, none.length], ["stood", 1, 100, 3, 0]);
    assert.deepEqual(reckon(card([[null, 1], [0, 100], [95, 90], [60, 50], [5, 1]])).late.map((l) => l.from), [0, 1, 1, 1, 4]);
  });

  test("lets nothing be felt once the train was in time again", () => {
    const [first, second, ...none] = ofTime(card([[null, 60], [50, 40], [10, 1], [70, null]]));
    assert.deepEqual([first.cause, first.station, first.felt], ["stood", 0, 1]);
    assert.deepEqual([second.cause, second.station, second.s, second.felt, none.length], ["way", 3, 69, undefined, 0]);
  });

  test("does not hold against anybody what signals kept the train for", () => {
    assert.deepEqual(ofTime(card([[null, 1], [90, 90, [90, 90]], [90, null, [90, 0]]])), []);
    const [lost] = ofTime(card([[null, 1], [90, 90, [40, 40]], [1, null]]));
    assert.deepEqual([lost.cause, lost.s], ["way", 49]);
  });

  test("tells a train that stood from one whose doors needed the time, and early from late", () => {
    const quick = card([[null, 1], [0, 20], [0, null]]);
    quick.stations[1].dep = { ...at(36_180, 20), score: 90 };
    assert.equal(ofTime(quick)[0].cause, "doors");
    assert.deepEqual(ofTime(card([[null, -30], [1, null]])).map((l) => [l.cause, l.leaving]), [["early", true]]);
    assert.deepEqual(ofTime(card([[null, 1], [-30, 1], [0, null]])).map((l) => [l.cause, l.leaving]), [["early", undefined]]);
  });

  test("takes no more off safety than there is", () => {
    const { losses } = reckon(card([[null, 0], [0, 0], [0, null]], { faults: [fault("signal-at-danger", 1, 100), fault("system-eb", 2, 50)] }));
    assert.deepEqual(losses.map((l) => [l.fault!.reason, l.points]), [["signal-at-danger", 25], ["system-eb", 0]]);
  });

  test("keeps a fault with its station where a train has changed ends", () => {
    const there = card([[null, 0], [0, null]], { faults: [fault("missed-confirm", 1, 10)] }), back = card([[null, 0], [0, 0], [0, null]], { faults: [fault("overrun", 2, 100)] });
    const one = joinScorecards([there, back]);
    assert.deepEqual(one.faults.map((f) => [f.reason, f.station]), [["missed-confirm", 1], ["overrun", 3]]);
    assert.equal(one.stations.length, 4);
    near(sum(reckon(one).losses), 100 - one.total);
  });
});

describe("what the debrief says", () => {
  const way = (s: number, more: Partial<StationRow["way"]>) => { const one = card([[null, 0], [s, null]], {}, [{}, { way: { ...WAY, ...more } }]); return tellLoss(ofTime(one)[0], one, BRAKES); };

  test("gives a reason for time lost on the way only where the record bears it", () => {
    assert.deepEqual(way(60, {}), { what: "1 min lost on the way from A", why: "", next: "" });
    assert.equal(way(60, { slow: { s: 20, kmh: 28, limitKmh: 30 } }).why, "", "what it gave away is less than half of it");
    assert.equal(way(60, { slow: { s: 50, kmh: 56, limitKmh: 60 } }).why, "", "nobody runs at the limit to the last km/h");
    assert.match(way(60, { slow: { s: 50, kmh: 43.4, limitKmh: 90 } }).why, /about 43 km\/h, where 90 is allowed/);
    assert.match(way(60, { lastS: 70 }).why, /last 100 m took 1 min 10 s/);
    assert.match(way(60, { eb: true }).why, /emergency brake/);
    assert.equal(way(60, { braked: "Convel" }).why, "Convel braked on the way.");
  });

  test("names every fault, where it was, and what to do about it", () => {
    for (const [more, what, why] of [
      [fault("signal-at-danger", 1, 100, { name: "S5", beforeM: 1420, kmh: 63.2 }), "Signal S5 passed at danger, 1.4 km before B", "At 63 km/h"],
      [fault("missed-confirm", 1, 10, { label: "Departure check", beforeM: 0 }), "Call not answered, at B", "Departure check"],
      [fault("system-eb", 1, 50, { cause: "gross" }), "Emergency brake, 500 m before B", "more than 20 km/h over"],
      [fault("system-brake", 1, 50, { cause: "Convel", kmh: 130.2, over: { limitKmh: 120, mostKmh: 10.2, lower: false, power: true } }), "Convel braked, 500 m before B", "At 130 km/h, where 120 is allowed."],
      [fault("system-brake", 1, 50, { cause: "Convel", kmh: 74, over: { limitKmh: 60, mostKmh: 14, lower: true, power: false } }), "Convel braked, 500 m before B", "At 74 km/h, where 60 is allowed."],
      [fault("overrun", 1, 100), "Ran past the stop", "250 m before the mark it was still doing 50 km/h. With the full brake it needs 110 m"],
      [fault("overspeed", 1, 8, { over: { limitKmh: 65, mostKmh: 6.2, lower: false, power: true } }), "8 s over the 65, 500 m before B", "71 km/h with power still on"],
      [fault("overspeed", 1, 8, { over: { limitKmh: 65, mostKmh: 6.2, lower: true, power: false } }), "8 s over the 65, 500 m before B", "The limit comes down to 65 there"],
      [fault("too-near", 1, 100), "Too near the train ahead, 500 m before B", "30 m short"], [fault("early-departure", 1, 100), "Left before its time", "doors"],
    ] as [Fault, string, string][]) {
      const one = card([[null, 0], [0, null]], { faults: [more] }), said = tellLoss(reckon(one).losses[0], one, BRAKES);
      assert.equal(said.what, what);
      assert.ok(said.why.includes(why), said.why);
      assert.ok(said.next, `${more.reason}: what to do`);
    }
  });

  test("leaves out of the list what cost next to nothing, and reads it out with the names of the columns", () => {
    const one = card([[null, 2], [0, 100], [80, null]], { faults: [fault("missed-confirm", 2, 10)] }, [{}, { stopScore: 90, stopErrorM: 0.7, way: { ...WAY, jolt: 1 } }, { stopScore: 40, stopErrorM: -2.9, way: { ...WAY, rough: 20, overKmh: 4 } }]);
    const lines = linesOf(one, reckon(one));
    assert.deepEqual(lines.map((l) => l.cells.map((c) => c.text)), [["", "", "", ""], ["+1:40", "+0.7 m", "", ""], ["+1:20", "−2.9 m", "no answer", "rough"]]);
    assert.equal(heard(lines[0]), "10:00 A. Nothing to tell.");
    assert.match(heard(lines[2]), /^10:06 C\. Punctuality: 1 min 20 s late\. Stopping accuracy: 2\.9 metres short\. Safety: call not answered, 4 km\/h over the limit\. Driving quality: rough\. \d+\.\d points lost\.$/);
  });

  test("says of a station where nothing was lost where its lateness came from", () => {
    const one = card([[null, 0], [0, 100], [95, 90], [1, null]]), it = reckon(one);
    assert.deepEqual(tellStation(2, one, it, BRAKES), { what: "1 min 30 s late, most of it from B.", why: "", clocks: "Arrived 10:07:35, left 10:08:00. Stopped 10 cm too far." });
    assert.equal(tellStation(3, one, it, BRAKES).what, "In time.");
  });

  test("says what signals kept the train for, and which stop is not scored", () => {
    const one = card([[null, 0], [45, null, [45, 0]]], {}, [{}, { stopScore: null }]);
    assert.match(tellStation(1, one, reckon(one), BRAKES).clocks, /not scored: the line ends there\. Signals kept it 45 s, which costs nothing\.$/);
  });

  test("has no row for a station that is run through", () => {
    const one = mkNonStopRunner().scorecard();
    assert.deepEqual(linesOf(one, reckon(one)).map((l) => l.name), ["A", "C"]);
  });
});

describe("what now", () => {
  const half = (hms: string) => { const [h, m] = hms.split(":").map(Number); return (h * 60 + m) * 2; }, NAMES = ["Alfa", "Bravo", "Charlie"];
  const trip = (number: number, leaves: string, stations: number[], assignment = 0) => ({ number, leaves, stations, assignment });
  const TRIPS = [trip(1, "10:00", [0, 1, 2]), trip(2, "10:30", [2, 1, 0], 1), trip(3, "10:50", [2, 0]), trip(4, "10:26", [2, 1], 2), trip(5, "23:50", [0, 1])];
  const timetable: Timetable = {
    feed: { date: "2027-05-31", url: "https://example.org/", from: "2027-06-01", to: "2027-06-04" }, credits: "made up", stations: NAMES.map((name, i) => ({ id: `s${i}`, name, lat: 39, lon: -8 })),
    patterns: TRIPS.map((t) => ({ stations: t.stations, m: t.stations.map((_, i) => i * 1000) })), timings: TRIPS.map((t, pattern) => ({ pattern, arr: t.stations.map((_, i) => i * 20), dep: t.stations.map((_, i) => i * 20) })), calendars: ["1111"],
    assignments: ["one", "other", "one"].map((train, i) => ({ id: `a${i}`, train, assumed: false, bus: i === 2 })), trips: TRIPS.map((t, i) => ({ number: t.number, category: "R" as const, start: half(t.leaves), timing: i, calendar: 0, assignment: t.assignment })),
  };
  const rail = { timetable, clocks: clocksOf(timetable), country: countryOf(null) }, now = (number: number, end: string, lateS = 0) => must(whatNow(rail, number, "2027-06-01", end, lateS));

  test("goes on with the same train beyond a stretch of its way", () => {
    assert.deepEqual(now(1, "Bravo").on, { word: "Drive on to Charlie", href: "route.html?service=1&date=2027-06-01&from=Bravo" });
  });

  test("offers a train of the same kind that leaves soon, before another that is sooner; and no bus", () => {
    assert.deepEqual(now(1, "Charlie").on, { word: "10:50 to Alfa", href: "route.html?service=3&date=2027-06-01&from=Charlie" });
    assert.deepEqual(now(1, "Charlie", 2400).on, { word: "10:30 to Alfa", href: "route.html?service=2&date=2027-06-02&from=Charlie" }, "one that has gone is not offered");
  });

  test("leads to the trains from there, at that hour of that day", () => {
    assert.equal(decodeURIComponent(now(1, "Charlie", 60).others.href), "index.html#drive/s2/2027-06-01T10:21");
    assert.equal(decodeURIComponent(now(5, "Bravo", 300).others.href), "index.html#drive/s1/2027-06-02T00:05", "past midnight");
    assert.equal(whatNow(rail, 99, "2027-06-01", "Bravo", 0), null);
  });
});
