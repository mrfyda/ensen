// CP UDD 450: the exterior against its dimensioned drawing (trainlogistic.com, eg-0450)
// and the desk's instruments against the series' datasheet.

import { beforeAll, test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import { parse as parseYaml } from "yaml";

import { createInstruments, FULL_CYLINDER_BAR, retarder, RETARDER_AT_KMH, RETARDER_KN } from "../src/hud-skins/cp-udd-450.ts";
import makeCab from "../src/unit-models/cp-udd-450-cab.ts";
import * as UDD from "../src/unit-models/cp-udd-450.ts";
import type { CabModel, UnitCar } from "../src/content/trains.ts";

const profile = parseYaml(fs.readFileSync("trains/cp-udd-450/profile.yaml", "utf8"));
let cars: UnitCar[] = [], cab: CabModel;

beforeAll(() => {
  // The models paint their textures on canvases; their shapes need no picture.
  const nothing = (): unknown => ({ addColorStop() {} });
  const context = (canvas: object) => new Proxy({ canvas } as Record<string, unknown>, {
    get: (own, key: string) => own[key] ?? (key === "createImageData" ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : nothing),
    set: (own, key: string, value) => { own[key] = value; return true; },
  });
  const canvas = () => { const it = { width: 1, height: 1, getContext: () => own }, own = context(it); return it; };
  Object.assign(globalThis, { document: { createElement: canvas } });
  cars = UDD.default(profile).build(0, 1);
  cab = makeCab(profile);
});

/** A car's outermost points: metres behind the leading buffers, above the rail, right of centre. */
function extent({ object, behind }: UnitCar, keep: (mesh: THREE.Mesh) => boolean = () => true) {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3();
  object.traverse((it) => { if (it instanceof THREE.Mesh && keep(it)) box.union(new THREE.Box3().setFromObject(it, true)); });
  return { front: behind - box.max.x, back: behind - box.min.x, top: box.max.y, low: box.min.y, wide: Math.max(box.max.z, -box.min.z) };
}
const near = (value: number, wanted: number, by: number, what: string) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value.toFixed(3)}, drawing ${wanted}`);

test("the drawing's own figures add up to the 450's 51.96 m over the buffers", () => {
  const gangway = 2 * (UDD.CAR_M - UDD.BOGIE_FROM_BUFFER_M - UDD.BOGIE_GAP_M - 3.35);
  near(2 * (0.65 + 3.55 + 18.12 + 3.35) + gangway, 51.96, 1e-9, "length");
  assert.ok(gangway > 0.5 && gangway < 0.7, `${gangway.toFixed(2)} m between the bodies`);
  assert.equal(UDD.UNIT_M, profile.spec.lengthM);
  assert.equal(UDD.UNIT_M, UDD.default(profile).lengthM);
  assert.equal(UDD.BOGIE_GAP_M, profile.bogie.bogieGapM);
});

test("the 450 as built is as long, as wide and as high as the drawing says", () => {
  const [motor, trailer] = cars.map((c) => extent(c));
  near(motor.front, 0, 0.01, "leading buffers");
  near(trailer.back, 51.96, 0.01, "trailing buffers");
  near(motor.back, trailer.front, 0.01, "the cars meet in the gangway");
  near(motor.top, 4.392, 0.08, "roof casing");
  near(motor.low, 0, 0.03, "wheels on the rail");
  // Mirror, handrails and steps stand outside the body's 2.97 m.
  for (const { wide } of [motor, trailer]) assert.ok(wide > UDD.HALF_WIDTH_M && wide < UDD.HALF_WIDTH_M + 0.2, `${wide.toFixed(2)} m from the centre line`);
});

test("the 450's bogies stand where the track is told they are", () => {
  for (const { behind, pivot } of cars) {
    assert.equal(pivot, 9.06);
    const fromEnd = Math.min(behind, UDD.UNIT_M - behind) - pivot;
    near(fromEnd, 0.65 + 3.55, 1e-9, "buffers to the cab bogie");
  }
});

test("the Driver of the 450 sits inside the cab, left of centre, and eye to eye with the windscreen", () => {
  const { behind, up, right } = cab.seat;
  assert.ok(right < -0.4 && right > -(UDD.HALF_WIDTH_M - 0.4), `${right} m`);
  assert.ok(behind > 1.3 && behind < 2.3, `${behind} m, with the bulkhead 2.3 m behind the buffers`);
  assert.ok(up > UDD.FLOOR_Y + 1 && up > 2.15 && up < 3.1, `${up} m`);
});

test("the 450's lever travels and then rests, in every notch", () => {
  for (const notch of [4, 0, -4, -5, 0]) {
    const state = { kmh: 40, notch, atEnd: false, vigilance: false, doorsOpen: false };
    assert.equal(cab.update(state, 1 / 60), true, `towards ${notch}`);
    for (let i = 0; i < 240; i++) cab.update(state, 1 / 60);
    assert.equal(cab.update(state, 1 / 60), false, `at ${notch}`);
  }
});

// ── Instruments ───────────────────────────────────────────────────────────
function reads(kmh: number, notch: number, seconds = 10, dt = 1 / 60) {
  const read = createInstruments(profile);
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("the 450's speedometer reads the speed", () => {
  for (const kmh of [0, 60, 120]) assert.ok(Math.abs(reads(kmh, 0).kmh - kmh) < 0.1);
});

test("the 450's retarder peaks at 2250 kgf at 70 km/h, as its datasheet says", () => {
  near(RETARDER_KN, 2250 * 9.80665 / 1000, 0.05, "2250 kgf");
  assert.equal(retarder(RETARDER_AT_KMH), RETARDER_KN);
  for (const kmh of [0, 20, 50, 69, 71, 90, 120]) assert.ok(retarder(kmh) < RETARDER_KN, `${kmh} km/h`);
  assert.equal(retarder(0), 0);
});

test("air makes up what the 450's retarder does not give", () => {
  const fast = reads(70, -4), slow = reads(5, -4), half = reads(5, -2), running = reads(70, 0);
  assert.ok(slow.cylinderRed > fast.cylinderRed + 0.5);
  assert.ok(half.cylinderRed > 1 && half.cylinderRed < slow.cylinderRed);
  assert.ok(running.cylinderRed < 0.01 && running.cylinderWhite < 0.01, "and lets go when coasting");
  assert.ok(reads(40, 4).cylinderRed < 0.01, "and when pulling");
});

test("only an emergency empties the 450's brake pipe, and fills its cylinders to what the photograph shows", () => {
  const service = reads(50, -4), emergency = reads(50, -5);
  assert.ok(service.pipe > 4.95);
  assert.ok(emergency.pipe < 0.05);
  assert.ok(Math.abs(emergency.cylinderRed - FULL_CYLINDER_BAR[0]) < 0.02 && Math.abs(emergency.cylinderWhite - FULL_CYLINDER_BAR[1]) < 0.02);
  assert.ok(emergency.cylinderRed > service.cylinderRed);
});

test("the 450's reservoir stays within its compressor's limits, however long the shift", () => {
  const read = createInstruments(profile);
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 40_000; i++) {
    const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 100) % 2 ? -5 : 2, atEnd: false }, 0.1);
    low = Math.min(low, reservoir); high = Math.max(high, reservoir);
  }
  assert.ok(low > 7.4 && high < 9.6 && high - low > 1, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
});

test("the 450's needles arrive alike at any frame rate", () => {
  const slow = reads(80, -3, 1, 1 / 20), fast = reads(80, -3, 1, 1 / 120);
  assert.ok(Math.abs(slow.kmh - fast.kmh) < 1 && Math.abs(slow.cylinderRed - fast.cylinderRed) < 0.1);
});
