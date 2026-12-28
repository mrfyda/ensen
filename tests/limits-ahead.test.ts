// What the Player is told of the speed limits ahead, and when the system brakes for one
// that is over. The braking distances are worked by hand from the profiles' own brakes.

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { createServiceRunner } from "../src/engine/service-runner.ts";
import { feltBy } from "../src/engine/limits-ahead.ts";
import { step } from "../src/engine/train-physics.ts";
import { loadProfile, mkRunner, must, posAtSourceT, STATIONS } from "./helpers.ts";

import type { LimitAhead } from "../src/engine/limits-ahead.ts";
import type { ServiceEvent, ServiceRunner, ServiceRunnerOpts, ServiceView } from "../src/engine/service-runner.ts";

const SOURCE = "toy line";
type Dip = [fromKm: number, toKm: number, kmh: number, assumed?: boolean];
/** A long way to the next stop, with these limits on it. */
const onTheLine = (unit: string, limits: Dip[], over: Partial<ServiceRunnerOpts> = {}) => {
  const { physics } = loadProfile(unit);
  const runner = createServiceRunner({
    stations: [{ name: "A", km: 0, arr: null, dep: 0, stop: true }, { name: "B", km: 20, arr: 1000, dep: null, stop: true }],
    totalM: 20_500, posAtSourceT: (t) => t * 20, anchor: { wallClock: "10:00:00", sourceT: 0 }, unitMaxKmh: physics.maxSpeed, physics,
    limits: limits.map(([fromKm, toKm, kmh, assumed]) => ({ fromKm, toKm, kmh, source: SOURCE, ...(assumed ? { assumed } : {}) })), ...over,
  });
  return { runner, physics };
};

/** Runs at `kmh` from a place, holding it, until the runner says something or the train is `toM`. */
function run(runner: ServiceRunner, kmh: number, fromM: number, toM: number, until: (v: ServiceView, e: ServiceEvent[]) => boolean = () => false) {
  const events: ServiceEvent[] = [], vel = kmh / 3.6;
  let pos = fromM;
  for (; pos < toM; pos += vel * 0.05) {
    const out = runner.tick({ dt: 0.05, pos, vel, notch: 0 });
    events.push(...out.events);
    if (until(runner.view(), out.events)) break;
  }
  return { pos, events };
}
const near = (got: number, wanted: number, within: number, what = "") => assert.ok(Math.abs(got - wanted) <= within, `${what} ${got}, not ${wanted}`);
const ahead = (r: ServiceRunner): LimitAhead => must(r.view().limitAhead, "a lower limit ahead");

describe("a limit holds for the whole train", () => {
  const felt = (limits: [number, number, number, boolean?][], lengthM: number) => feltBy(limits.map(([fromM, toM, kmh, assumed]) => ({ fromM, toM, kmh, assumed })), lengthM).map((l) => [l.fromM, l.toM, l.kmh]);

  test("a lower one from the nose on, a higher one once the tail is past", () => {
    assert.deepEqual(felt([[0, 1000, 90], [1000, 1100, 45], [1100, 3000, 90]], 200), [[0, 1000, 90], [1000, 1300, 45], [1300, 3200, 90]]);
  });
  test("the lowest of all that the train stands on", () => {
    assert.deepEqual(felt([[0, 500, 90], [500, 550, 60], [550, 600, 30], [600, 900, 80], [900, 2000, 120]], 100), [[0, 500, 90], [500, 550, 60], [550, 700, 30], [700, 1000, 80], [1000, 2100, 120]]);
  });
  test("where none is known, none; and the same one again goes on", () => {
    assert.deepEqual(felt([[0, 500, 90], [800, 900, 90], [900, 1000, 90]], 100), [[0, 600, 90], [800, 1100, 90]]);
  });
});

describe("the runner", () => {
  test("keeps the old limit until the tail is past, and says how far that is", () => {
    const { runner } = onTheLine("cp-uqe-3500", [[0, 1, 45], [1, 20, 90]], { lengthM: 106.6 });
    run(runner, 44, 0, 990);
    assert.deepEqual([runner.view().limit!.kmh, runner.view().limit!.tailM], [45, null]);
    run(runner, 44, 990, 1050);
    assert.equal(runner.view().limit!.kmh, 45);
    near(runner.view().limit!.tailM!, 56.6, 1);
    run(runner, 44, 1050, 1108);
    assert.deepEqual([runner.view().limit!.kmh, runner.view().limit!.tailM], [90, null]);
  });

  test("tells the next lower limit and the metres to it, and no higher one", () => {
    const { runner } = onTheLine("cp-uqe-3500", [[0, 5, 90], [5, 5.1, 45], [5.1, 8, 90], [8, 20, 120]]);
    run(runner, 88, 0, 3000);
    assert.equal(runner.view().limitAhead, null, "two kilometres off is too soon");
    run(runner, 88, 3000, 4100);
    assert.equal(ahead(runner).kmh, 45);
    near(ahead(runner).distanceM, 900, 2);
    assert.equal(ahead(runner).brake, null);
    run(runner, 44, 4100, 5150);
    assert.equal(runner.view().limitAhead, null, "90 and 120 follow, and are not told ahead");
  });

  test("tells the one that needs braking for first, of two that come together", () => {
    const { runner } = onTheLine("cp-uqe-3500", [[0, 5, 90], [5, 5.05, 60], [5.05, 8, 30], [8, 20, 90]]);
    run(runner, 88, 0, 4500);
    assert.equal(ahead(runner).kmh, 30);
    near(ahead(runner).distanceM, 550, 2);
  });

  test("leaves out what lies beyond the next stop until the train stands there", () => {
    const limits = [{ fromKm: 0, toKm: 1.05, kmh: 60, source: SOURCE }, { fromKm: 1.05, toKm: 3, kmh: 30, source: SOURCE }];
    const r = mkRunner({ stations: STATIONS, posAtSourceT, limits, physics: loadProfile("cp-uqe-3500").physics });
    for (let i = 0; i < 1300; i++) r.tick({ dt: 0.1, pos: 0, vel: 0, notch: -3, confirm: true });
    run(r, 50, 1, 997);
    assert.equal(r.view().limitAhead, null);
    for (let i = 0; i < 10; i++) r.tick({ dt: 0.1, pos: 1000, vel: 0, notch: -3 });
    assert.equal(r.view().station, "B");
    assert.deepEqual([ahead(r).kmh, Math.round(ahead(r).distanceM), ahead(r).brake], [30, 50, null]);
  });

  test("says that a limit no source has is assumed, and never brakes for it", () => {
    const { runner } = onTheLine("cp-uqe-3500", [[0, 5, 90], [5, 6, 30, true], [6, 20, 90]]);
    const there = run(runner, 88, 0, 4900);
    assert.deepEqual([ahead(runner).kmh, ahead(runner).assumed], [30, true]);
    const on = run(runner, 88, 4900, 5900);
    assert.deepEqual([runner.view().limit!.kmh, runner.view().limit!.assumed, runner.view().limit!.over], [30, true, false]);
    assert.deepEqual([...there.events, ...on.events].filter((e) => e.type === "eb" || e.type === "overspeed"), []);
  });
});

test("a posted limit is told in time behind an assumed one, for a Player who does not mind that one", () => {
  const { runner } = onTheLine("cp-uqe-3500", [[0, 5, 90], [5, 5.07, 30, true], [5.07, 20, 45]]);
  run(runner, 88, 0, 4390);
  assert.deepEqual([ahead(runner).kmh, ahead(runner).brake], [30, "now"]);
  const { pos } = run(runner, 88, 4390, 5000, (v) => !v.limitAhead!.assumed);
  assert.deepEqual([ahead(runner).kmh, ahead(runner).brake], [45, "now"]);
  near(pos, 5070 - 455 - 98, 5);
});

// Half the service brake with the rolling resistance, after 4 s at the speed the train has.
describe("when braking has to begin", () => {
  const told = (unit: string, over: Partial<ServiceRunnerOpts> = {}, limits: Dip[] = [[0, 10, 90], [10, 20, 45]], kmh = 90) => {
    const { runner } = onTheLine(unit, limits, over);
    const { pos, events } = run(runner, kmh, 0, 10_000, (_, e) => e.some((v) => v.type === "limit-brake"));
    const e = must(events.find((v) => v.type === "limit-brake"), "the word to brake");
    assert.equal(e.kmh, limits[1][2]);
    assert.equal(ahead(runner).brake, "now");
    return 10_000 - pos;
  };
  test("a suburban unit, from 90 to 45: 488 m and 4 s", () => near(told("cp-uqe-3500"), 488 + 100, 5));
  test("a locomotive with old coaches: half as far again", () => near(told("cp-ld-1400"), 732 + 100, 5));
  test("a railcar from 90 to 45", () => near(told("cp-0350"), 469 + 100, 5));
  test("express coaches from 160 to 60", () => near(told("cp-le-5600", {}, [[0, 10, 160], [10, 20, 60]], 160), 1526 + 178, 8));
  test("a train that falls 20 in a thousand needs longer", () => near(told("cp-uqe-3500", { gradient: () => -0.02 }), 826 + 100, 5));
  test("one that is below the limit already is told of it, and not to brake", () => {
    const { runner } = onTheLine("cp-uqe-3500", [[0, 5, 90], [5, 20, 45]]), { events } = run(runner, 44, 0, 4990);
    assert.equal(ahead(runner).brake, null);
    assert.equal(events.filter((e) => e.type === "limit-brake").length, 0);
  });
  test("one that is still speeding up is told sooner, and not untold when the power is off", () => {
    for (const gradient of [0, -0.02]) {
      const { runner, physics } = onTheLine("cp-uqe-3500", [[0, 1.5, 140], [1.5, 20, 45]], { gradient: () => gradient }), way = { dt: 0.05, gradient, totalM: 20_500 };
      let at = { pos: 0, vel: 0 };
      for (let i = 0; i < 8000 && !runner.view().limitAhead?.brake; i++) { at = step(physics, at, { ...way, notch: 4 }); runner.tick({ dt: 0.05, pos: at.pos, vel: at.vel, notch: 4 }); }
      runner.tick({ dt: 0.05, pos: at.pos + at.vel * 0.05, vel: at.vel, notch: 0 });
      assert.equal(ahead(runner).brake, "now");
      // After 4 s more of full power, the easy brake from there still gets it down in time.
      for (let i = 0; i < 80; i++) at = step(physics, at, { ...way, notch: 4 });
      while (at.vel > 12.5) at = step(physics, at, { ...way, notch: -2 });
      near(at.pos, 1490, 12, `on ${gradient}:`);
    }
  });
});

describe("the brake by itself", () => {
  /** A Player who does so much, so long after being told. */
  const drive = (unit: string, limits: Dip[], waitS: number, brake: (a: LimitAhead | null) => number, gradient = 0) => {
    const { runner, physics } = onTheLine(unit, limits, { lengthM: 100, gradient: () => gradient }), events: ServiceEvent[] = [], from = (limits[0][2] - 2) / 3.6;
    let at = { pos: 1000, vel: from }, toldS = Infinity, s = 0, notch = 0;
    for (; at.pos < limits[1][0] * 1000 + 400 && s < 900; s += 0.05) {
      const a = runner.view().limitAhead;
      if (a?.brake && toldS === Infinity) toldS = s;
      const begun = s - toldS >= waitS;
      notch = begun && at.vel > limits[1][2] / 3.6 - 0.3 ? brake(a) : 0;
      if (runner.view().ebLock.active) notch = -5;
      at = step(physics, at, { dt: 0.05, notch, gradient, totalM: 20_500 });
      if (!begun) at.vel = from;                                // held there with the handle, until then
      events.push(...runner.tick({ dt: 0.05, pos: at.pos, vel: at.vel, notch }).events);
    }
    return { events, pointed: runner.scorecard().penalties.find((p) => p.reason === "overspeed")?.points ?? 0 };
  };
  const eb = (d: { events: ServiceEvent[] }) => d.events.filter((e) => e.type === "eb" && e.reason === "system").map((e) => e.cause);
  const TRAINS = ["cp-uqe-3500", "cp-uqe-2300", "cp-ld-1400", "cp-le-5600", "cp-0350", "cp-ute-3150", "jrw-kiha120"], DIP: Dip[] = [[0, 6, 90], [6, 6.1, 45], [6.1, 20, 90]];

  test("never comes in for a Player who begins when told, up or down a hill", () => {
    for (const unit of TRAINS) for (const slope of [-0.015, 0, 0.015]) for (const waitS of [0, 2, 3.9]) {
      const d = drive(unit, DIP, waitS, () => -2, slope);
      assert.deepEqual(eb(d), [], `${unit}, ${slope}, ${waitS} s`);
      assert.equal(d.pointed, 0, `${unit}, ${slope}, ${waitS} s: overspeed`);
    }
  });
  test("nor for one who brakes too little, is told to brake harder, and does", () => {
    for (const unit of TRAINS) {
      let harder = false;
      const d = drive(unit, DIP, 1, (a) => { harder ||= a?.brake === "harder"; return harder ? -4 : -1; });
      assert.ok(harder && d.events.filter((e) => e.type === "limit-brake").length === 2, `${unit} is told again`);
      assert.deepEqual(eb(d), [], unit);
    }
  });
  test("nor for one who is a little over, and slowing down", () => {
    const d = drive("cp-uqe-3500", DIP, 8.5, () => -2);
    assert.ok(d.pointed > 5, `the seconds over still count: ${d.pointed}`);
    assert.deepEqual(eb(d), []);
  });
  test("comes in for one who does nothing, and for one who stays over; and that one sees it coming", () => {
    assert.deepEqual(eb(drive("cp-uqe-3500", DIP, Infinity, () => 0)), ["gross"]);
    const { runner } = onTheLine("cp-uqe-3500", [[0, 20, 60]]), left: (number | null)[] = [];
    const { events } = run(runner, 65, 100, 600, (v, e) => { left.push(v.limit!.brakesInS); return e.some((x) => x.type === "eb"); });
    assert.equal(events.at(-1)!.cause === "sustained" || events.some((e) => e.cause === "sustained"), true);
    near(left[0]!, 5, 0.1);
    near(left[60]!, 2, 0.1);
    assert.equal(left.at(-1), null, "it is in");
  });
});
