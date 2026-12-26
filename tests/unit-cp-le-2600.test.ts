// CP LE 2600 and its Arco coaches: the built geometry against the drawing's figures, and
// what the desk's instruments read. Node has no canvas, so one that paints nothing stands in.

import { beforeAll, test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import { parse as parseYaml } from "yaml";

import { createInstruments, START_KA, TAPS, TOP_TAP_KV } from "../src/hud-skins/cp-le-2600.ts";
import makeCab from "../src/unit-models/cp-le-2600-cab.ts";
import makeModel, { COACHES, LOCO_M, TRAIN_M } from "../src/unit-models/cp-le-2600.ts";
import { COACH_HALF_WIDTH_M, COACH_M, COACH_ROOF_M } from "../src/unit-models/coach-arco.ts";

import type { UnitCar, UnitModel } from "../src/content/trains.ts";

const profile = parseYaml(fs.readFileSync("trains/cp-le-2600/profile.yaml", "utf8"));

function blankCanvas() {
  const canvas = { width: 1, height: 1, getContext: () => ctx };
  const state: Record<string | symbol, unknown> = { canvas };
  const ctx: unknown = new Proxy(state, {
    get: (target, key) => (key in target ? target[key]
      : key === "createImageData" ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
        : () => ({ addColorStop() {} })),
    set: (target, key, value) => { target[key] = value; return true; },
  });
  return canvas;
}

let model: UnitModel, cars: UnitCar[];
beforeAll(() => {
  (globalThis as { document?: unknown }).document = { createElement: blankCanvas };
  model = makeModel(profile);
  cars = model.build(0, 1);
});

/** Every corner of a car, in its own frame: x ahead of the middle of its bogies. */
function corners(car: UnitCar, keep: (p: THREE.Vector3) => boolean = () => true): THREE.Box3 {
  const bounds = new THREE.Box3(), p = new THREE.Vector3();
  car.object.updateMatrixWorld(true);
  car.object.traverse((it) => {
    if (!(it instanceof THREE.Mesh)) return;
    const at = (it.geometry as THREE.BufferGeometry).getAttribute("position");
    for (let i = 0; i < at.count; i++) if (keep(p.fromBufferAttribute(at, i).applyMatrix4(it.matrixWorld))) bounds.expandByPoint(p);
  });
  return bounds;
}
const near = (a: number, b: number, within: number, what: string) => assert.ok(Math.abs(a - b) <= within, `${what}: ${a.toFixed(3)}, not ${b}`);

test("the locomotive is as long, wide and high as its dimensioned scheme", () => {
  const all = corners(cars[0]);
  near(all.max.x - all.min.x, 17.5, 0.005, "over buffers");
  near(all.min.y, -0.03, 0.002, "flanges just below the rail head");
  near(all.max.y, model.contactWireM, 0.03, "pantograph on the wire");
  const rails = corners(cars[0], (p) => p.y > 1.2 && p.y < 2.55 && Math.abs(p.x) < 6.6);
  near(rails.max.z - rails.min.z, 3.057, 0.005, "over the handrails");
  const folded = corners(cars[0], (p) => p.x > 3 && p.x < 6);
  near(folded.max.y, 4.3, 0.01, "over the lowered pantograph");
  near(cars[0].pivot * 2, 10.294, 1e-9, "between bogie centres");
});

test("the nose is broken: the screen's foot stands back from its head and from the nose", () => {
  const front = (y0: number, y1: number) => corners(cars[0], (p) => p.y > y0 && p.y < y1 && Math.abs(p.z) < 0.09).max.x;
  const nose = front(2.1, 2.2), foot = front(2.58, 2.6), brow = front(3.25, 3.28);
  assert.ok(nose - brow > 0.35 && brow - foot > 0.25, `nose ${nose.toFixed(2)}, screen from ${foot.toFixed(2)} out to ${brow.toFixed(2)}`);
});

test("each Arco is 26.4 m long, 2.867 m wide and 4.05 m high", () => {
  for (const car of cars.slice(1)) {
    const all = corners(car), body = corners(car, (p) => Math.abs(p.x) > 12.95 && p.y > 1.2 && p.y < 3.05);
    near(all.max.x - all.min.x, 26.4, 0.005, "over buffers");
    near(body.max.z - body.min.z, 2.867, 0.02, "over the sides at its ends");
    near(corners(car, (p) => Math.abs(p.x) > 12.95).max.y, 4.05, 0.005, "roof at its ends");
    near(all.min.y, -0.03, 0.002, "flanges just below the rail head");
  }
  assert.deepEqual([COACH_M, 2 * COACH_HALF_WIDTH_M, COACH_ROOF_M], [26.4, 2.867, 4.05]);
});

test("the vehicles stand buffer to buffer, and the profile gives their length", () => {
  assert.equal(cars.length, 1 + COACHES.length);
  let ahead = 0;
  for (const car of cars) {
    const { min, max } = corners(car);
    near(car.behind - max.x, ahead, 0.005, "front buffers");
    ahead = car.behind - min.x;
  }
  near(ahead, TRAIN_M, 0.01, "whole train");
  near(LOCO_M + 3 * COACH_M, profile.spec.lengthM, 1e-9, "profile");
  near(model.lengthM, profile.spec.lengthM, 1e-9, "model");
});

test("nothing reaches further out than the widest train's door steps", () => {
  for (const car of cars) { const { min, max } = corners(car); assert.ok(max.z < 1.68 && min.z > -1.68, `${min.z.toFixed(2)} to ${max.z.toFixed(2)} m`); }
});

/** Lenses that shine red. */
const tailLamps = (car: UnitCar) => {
  let lit = 0;
  car.object.traverse((it) => { if (it instanceof THREE.Mesh && it.material instanceof THREE.MeshBasicMaterial && it.material.color.r > 1 && it.material.color.g < 0.1) lit++; });
  return lit;
};
test("only the last coach shows tail lamps, and only at the end of the train", () => {
  assert.deepEqual(cars.map(tailLamps), [0, 0, 0, 2]);
  assert.deepEqual(model.build(0, 2).map(tailLamps), [0, 0, 0, 0]);
});

// ── The desk ─────────────────────────────────────────────────────────────

/** What the instruments show after a while at a steady speed and notch. */
function settled(kmh: number, notch: number, seconds = 20, dt = 1 / 60) {
  const read = createInstruments(profile);
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("starting at full power each motor takes the datasheet's 1600 A, on the first taps", () => {
  const start = settled(0, 4);
  near(start.motorKa, START_KA, 0.01, "kA");
  assert.ok(start.tap <= 2 && start.motorKv < 0.1, `tap ${start.tap}, ${start.motorKv.toFixed(2)} kV`);
  near(settled(0, 2).motorKa, START_KA / 2, 0.01, "half the handle, half the current");
});

test("the top tap is reached at the motors' continuous rating, and the field weakened above", () => {
  const rated = settled(89, 4), fast = settled(140, 4);
  assert.equal(Math.round(rated.tap), TAPS);
  // 1470 kW a motor on the datasheet.
  near(rated.motorKa * rated.motorKv * 1000, 1470, 60, "kW each");
  assert.ok(rated.shunt < 0.01 && fast.shunt > 0.5);
  near(fast.motorKv, TOP_TAP_KV, 0.01, "kV above it");
});

test("the wheel stands at + while the taps run up, at STOP once there, at - and 0 going back", () => {
  const read = createInstruments(profile), step = (notch: number, seconds: number) => {
    const seen = new Set<string>();
    let r = read({ kmh: 60, notch, atEnd: false });
    for (let t = 0; t < seconds; t += 1 / 60) seen.add((r = read({ kmh: 60, notch, atEnd: false })).wheel);
    return { seen: [...seen], tap: r.tap };
  };
  assert.deepEqual(step(0, 1).seen, ["0"]);
  const up = step(3, 12);
  assert.deepEqual(up.seen, ["+", "stop"]);
  assert.ok(up.tap > 15 && up.tap <= TAPS && Number.isInteger(Math.round(up.tap * 1e6) / 1e6));
  const back = step(0, 12);
  assert.deepEqual(back.seen, ["-", "0"]);
  assert.equal(back.tap, 0);
});

test("the meters stay on their scales at every speed and notch", () => {
  for (let kmh = 0; kmh <= 160; kmh += 20) for (const notch of [-5, -4, 0, 1, 4]) {
    const r = settled(kmh, notch, 12, 1 / 20);
    assert.ok(r.motorKa >= -0.01 && r.motorKa <= 2 && r.motorKv >= -0.01 && r.motorKv <= 2.2, `${kmh} km/h, notch ${notch}`);
    assert.ok(r.lineKv > 22.5 && r.lineKv <= 25.01);
  }
});

test("braking is by air alone: the pipe falls, the cylinders fill, the motors stay out of it", () => {
  const running = settled(80, 0), service = settled(80, -4), emergency = settled(80, -5);
  near(running.pipe, 5, 0.01, "pipe, released"); near(running.cylinder, 0, 0.01, "cylinders, released");
  near(service.pipe, 3.5, 0.02, "pipe, full service"); near(service.cylinder, 3.8, 0.02, "cylinders, full service");
  assert.ok(emergency.pipe < 0.05 && emergency.equalising < 0.05 && emergency.cylinder > 3.75);
  for (const r of [service, emergency]) assert.ok(Math.abs(r.motorKa) < 0.01 && Math.abs(r.motorKv) < 0.01);
});

test("the brake lever is held over only while the equalising reservoir moves, and springs back", () => {
  const read = createInstruments(profile), go = (notch: number, seconds: number) => { let r = read({ kmh: 60, notch, atEnd: false }); for (let t = 0; t < seconds; t += 1 / 60) r = read({ kmh: 60, notch, atEnd: false }); return r.brakeLever; };
  assert.equal(go(0, 1), 0);
  assert.equal(go(-3, 0.2), 1);
  assert.equal(go(-3, 6), 0);
  assert.equal(go(0, 0.2), -1);
  assert.equal(go(0, 6), 0);
});

test("the main reservoir stays between its compressor's limits, however long the shift", () => {
  const read = createInstruments(profile);
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 40_000; i++) { const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 100) % 2 ? -4 : 2, atEnd: false }, 0.1); low = Math.min(low, reservoir); high = Math.max(high, reservoir); }
  assert.ok(low > 6.6 && high < 9.1, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
  assert.ok(high - low > 1.5, "and it does move");
});

test("the cab's levers come to rest, so that its shadows need not be redrawn", () => {
  const cab = makeCab(profile), state = { kmh: 60, atEnd: false, vigilance: false, doorsOpen: false };
  const run = (notch: number, seconds: number) => { let moved = false, last = false; for (let t = 0; t < seconds; t += 1 / 60) moved = (last = cab.update({ ...state, notch }, 1 / 60)) || moved; return { moved, last }; };
  assert.deepEqual(run(0, 1), { moved: false, last: false });
  for (const notch of [4, -4, -5, 0]) assert.deepEqual(run(notch, 20), { moved: true, last: false }, `notch ${notch}`);
});
