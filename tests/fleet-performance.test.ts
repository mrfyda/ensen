// Every CP profile driven on level track by the engine's own physics, against its datasheet.

import { describe, test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { EB_NOTCH, HOLD_NOTCH, step, teFactor } from "../src/engine/train-physics.ts";
import type { Motion, TrainPhysics } from "../src/engine/train-physics.ts";
import type { TrainProfile } from "../schemas/types.js";

/** A train at rest on endless level track. */
function startDrive(phys: TrainPhysics) {
  let at: Motion = { pos: 0, vel: 0 }, notch = 0;
  return {
    step(dt: number) { at = step(phys, at, { dt, notch, gradient: 0, totalM: Infinity }); },
    teFactor: (kmh: number) => teFactor(phys, kmh),
    setNotch(n: number) { notch = n; },
    get kmh() { return at.vel * 3.6; },
  };
}
type Drive = ReturnType<typeof startDrive>;

const DT = 1 / 60;
const FULL_POWER = 4, FULL_BRAKE = -4;
const load = (id: string): TrainProfile => parseYaml(fs.readFileSync(`trains/${id}/profile.yaml`, "utf8"));

/** Seconds at a notch until the speed is reached, or null if it never is. */
function secondsTo(d: Drive, notch: number, reached: (kmh: number) => boolean, limitS = 3600): number | null {
  d.setNotch(notch);
  for (let t = 0; t < limitS; t += DT) {
    if (reached(d.kmh)) return t;
    d.step(DT);
  }
  return null;
}

/** Mean rate (m/s²) between two speeds. */
function rate(d: Drive, notch: number, toKmh: number): number {
  const from = d.kmh;
  const s = secondsTo(d, notch, toKmh > from ? (v) => v >= toKmh : (v) => v <= toKmh);
  assert.ok(s, `never got from ${from.toFixed(0)} to ${toKmh} km/h`);
  return Math.abs(d.kmh - from) / 3.6 / s;
}

// Rates in m/s², efforts in kN, loaded mass in t (seats full, plus 3 standing per m²
// where the train is meant for it). `start` is published; without it, effort and mass
// give it through STARTING_SHARE. `pull` is published effort at a published speed.
// Not published: the 592's effort and power, and the 0350's start, all estimates.
interface Datasheet {
  id: string;
  topKmh: number;
  /** At the wheel. */
  kW: number;
  start?: number;
  effort?: number;
  loadedT?: number;
  /** The rate is a start's, so it is measured up to this speed. */
  startKmh: number;
  pull?: [kmh: number, kN: number][];
  brake?: number;
  emergency?: number;
}

// What is left of effort / loaded mass once wheels spin up and rolling is paid: the
// UTE 2240's official 0.6 m/s² against its 106 kN and 165.6 t.
const STARTING_SHARE = 0.94;

const DATASHEETS: Datasheet[] = [
  { id: "cp-ute-2240", topKmh: 120, kW: 1230, start: 0.6, startKmh: 40, pull: [[0, 106], [120, 23]], brake: 1.128, emergency: 1.128 },
  { id: "cp-ume-3400", topKmh: 140, kW: 1400, start: 1.0, startKmh: 40, pull: [[0, 185]] },
  { id: "cp-cpa-4000", topKmh: 220, kW: 4000, effort: 210, loadedT: 323.3, startKmh: 60, pull: [[0, 210]], brake: 1.15, emergency: 1.4 },
  { id: "cp-utd-592", topKmh: 140, kW: 752, effort: 118, loadedT: 144.4, startKmh: 20 },
  { id: "cp-udd-450", topKmh: 120, kW: 493.5, effort: 84.3, loadedT: 113.5, startKmh: 20, pull: [[0, 84.3], [120, 12.7]] },
  { id: "cp-9630", topKmh: 90, kW: 319, effort: 75, loadedT: 87.7, startKmh: 15, pull: [[0, 75], [90, 12.5]] },
  { id: "cp-0350", topKmh: 100, kW: 252, start: 1.0, startKmh: 10, pull: [[33, 21.4], [100, 6.9]] },
  { id: "cp-le-5600", topKmh: 200, kW: 5600, effort: 330, loadedT: 369.7, startKmh: 5, pull: [[0, 330], [70, 250], [220, 92]] },
  { id: "cp-le-2600", topKmh: 160, kW: 2868, effort: 206, loadedT: 220.1, startKmh: 45, pull: [[0, 206], [89, 116.7], [160, 66.7]] },
  { id: "cp-ld-1400", topKmh: 105, kW: 713, effort: 157.9, loadedT: 223.4, startKmh: 15, pull: [[0, 157.9], [19, 139.3], [105, 23.5]] },
];

const near = (got: number, want: number, share: number, what: string) =>
  assert.ok(Math.abs(got - want) <= want * share, `${what}: ${got.toFixed(3)}, expected ${want.toFixed(3)}`);

describe.each(DATASHEETS)("$id on level track", (sheet) => {
  const train = load(sheet.id);
  const drive = () => startDrive(train.physics);

  test("reaches its top speed and goes no faster", () => {
    const d = drive();
    assert.ok(secondsTo(d, FULL_POWER, (v) => v >= sheet.topKmh - 0.01), `stuck at ${d.kmh.toFixed(1)} km/h`);
    for (let t = 0; t < 60; t += DT) d.step(DT);
    near(d.kmh, sheet.topKmh, 0.001, "top speed");
  });

  test("starts at the rate its datasheet gives", () => {
    const want = sheet.start ?? STARTING_SHARE * sheet.effort! / sheet.loadedT!;
    near(rate(drive(), FULL_POWER, sheet.startKmh), want, 0.03, "starting rate");
  });

  test("pulls what its datasheet says, and never more than its rated power", () => {
    const d = drive(), atRest = train.physics.teCurve![0].kN;
    for (const [kmh, kN] of sheet.pull ?? []) near(d.teFactor(kmh) * atRest, kN, 0.01, `effort at ${kmh} km/h`);
    for (let kmh = 1; kmh <= sheet.topKmh; kmh++) {
      const kW = d.teFactor(kmh) * atRest * kmh / 3.6;
      assert.ok(kW <= sheet.kW * 1.05, `${kW.toFixed(0)} kW at ${kmh} km/h, rated ${sheet.kW}`);
    }
  });
});

test.each(DATASHEETS.filter((s) => s.brake))("$id brakes at its published rates", (sheet) => {
  for (const [notch, want] of [[FULL_BRAKE, sheet.brake!], [EB_NOTCH, sheet.emergency!]]) {
    const d = startDrive(load(sheet.id).physics);
    secondsTo(d, FULL_POWER, (v) => v >= 100);
    near(rate(d, notch, 1), want, 0.02, notch === EB_NOTCH ? "emergency" : "service");
  }
});

test.each([{ id: "cp-uqe-3500", start: 0.9, brake: 0.9 }, { id: "cp-ute-3150", start: 0.65, brake: 1.0 }])("$id starts and brakes at its published rates", ({ id, start, brake }) => {
  const { physics } = load(id);
  near(rate(startDrive(physics), FULL_POWER, 40), start, 0.02, "starting rate");
  const d = startDrive(physics);
  secondsTo(d, FULL_POWER, (v) => v >= physics.maxSpeed - 1);
  near(rate(d, FULL_BRAKE, 1), brake, 0.02, "service");
});

test("a standing train is held on the steepest line, and rolls off it when the brakes are let go", () => {
  for (const id of fs.readdirSync("trains").filter((d) => fs.existsSync(`trains/${d}/profile.yaml`))) {
    const { physics } = load(id), after = (notch: number) => { let at: Motion = { pos: 0, vel: 0 }; for (let t = 0; t < 60; t += DT) at = step(physics, at, { dt: DT, notch, gradient: -0.035, totalM: Infinity }); return at.pos; };
    assert.equal(after(HOLD_NOTCH), 0, id);
    assert.ok(after(0) > 100, id);
  }
});

test("the 2400 drives like the 2300, whose published figures it shares", () => {
  const [d2400, d2300] = ["cp-uqe-2400", "cp-uqe-2300"].map((id) => startDrive(load(id).physics));
  for (const kmh of [40, 80, 119.9]) {
    const s2400 = secondsTo(d2400, FULL_POWER, (v) => v >= kmh), s2300 = secondsTo(d2300, FULL_POWER, (v) => v >= kmh);
    assert.ok(s2400 && s2300, `one of them never reached ${kmh} km/h`);
    near(s2400, s2300, 0.01, `seconds to ${kmh} km/h`);
  }
});

test("a climb holds the train back, a descent sets it rolling, and the line's end stops it", () => {
  const { physics } = load("cp-uqe-2300"), after = (s: number, notch: number, gradient: number, totalM = Infinity) => {
    let at: Motion = { pos: 0, vel: 0 };
    for (let t = 0; t < s; t += DT) at = step(physics, at, { dt: DT, notch, gradient, totalM });
    return at;
  };
  assert.ok(after(30, FULL_POWER, 0.02).vel < after(30, FULL_POWER, 0).vel);
  assert.ok(after(30, 0, -0.02).vel > 0);
  assert.deepEqual(after(30, 0, 0.02), { pos: 0, vel: 0 });
  assert.deepEqual(after(60, FULL_POWER, 0, 200), { pos: 200, vel: 0 });
});
