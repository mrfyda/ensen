// CP LE 5600 and its Corail coaches: the model against the figures written on the
// drawings, and the desk's needles against the datasheet.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { BRAKE_KN, createInstruments } from "../src/hud-skins/cp-le-5600.ts";
import {
  BUFFER_Y, BUFFER_Z, COACH_AXLE_GAP_M, COACH_BOGIE_GAP_M, COACH_FLOOR, COACH_HALF_WIDTH, COACH_M, COACH_ROOF_TOP, COACH_WHEEL_R, COACH_WINDOW,
} from "../src/unit-models/coach-corail.ts";
import { COACHES, LOCO_BOGIE_IN, LOCO_HALF_WIDTH, LOCO_M, LOCO_WHEEL_R, OVER_PANTOGRAPHS_M } from "../src/unit-models/cp-le-5600.ts";

const profile = parseYaml(fs.readFileSync("trains/cp-le-5600/profile.yaml", "utf8"));
const near = (a: number, b: number, within = 1e-9) => Math.abs(a - b) < within;

test("the locomotive is as long, wide and high as its drawings say, on their wheelbase", () => {
  // eg-5600 and CP5600esq, mm: 20440 over buffers, 4320 + 650 to the bogie, 10500 between them, 3000 wide, 4300 high.
  assert.deepEqual([LOCO_M, 2 * LOCO_HALF_WIDTH, OVER_PANTOGRAPHS_M], [20.44, 3, 4.3]);
  assert.ok(near(LOCO_BOGIE_IN, 0.65 + 4.32));
  assert.ok(near(LOCO_M - 2 * LOCO_BOGIE_IN, profile.bogie.bogieGapM) && profile.bogie.bogieGapM === 10.5);
  assert.equal(profile.bogie.axleGapM, 3);
  assert.equal(2 * LOCO_WHEEL_R, 1.25, "new wheels, off the datasheet");
});

test("the coaches match the figures on their drawings", () => {
  // C-Corail2, mm: 26400 over buffers, 18000 between bogies, 2560 wheelbase, 2825 wide, 4050 high, windows 1400 x 950.
  assert.deepEqual([COACH_M, COACH_BOGIE_GAP_M, COACH_AXLE_GAP_M, 2 * COACH_HALF_WIDTH, COACH_ROOF_TOP], [26.4, 18, 2.56, 2.825, 4.05]);
  assert.deepEqual([COACH_WINDOW, 2 * BUFFER_Z, BUFFER_Y], [[1.4, 0.95], 1.85, 1.06]);
  assert.ok(near(COACH_FLOOR, 0.617 + 0.268 + 0.268), "three steps up from the rail");
  assert.equal(2 * COACH_WHEEL_R, 0.92);
});

test("the train is the formation of IC 723: four second class, the bar, and first class at the tail", () => {
  assert.deepEqual(COACHES.map((c) => c.kind), ["second", "second", "second", "second", "bar", "first"]);
  assert.deepEqual(COACHES.map((c) => c.number), [24, 23, 22, 21, 81, 11]);
  assert.deepEqual(COACHES.map((c) => !!c.tail), [false, false, false, false, false, true], "only the last coach shows tail lamps");
  assert.ok(near(LOCO_M + COACHES.length * COACH_M, profile.spec.lengthM, 0.001), "178.84 m in all, as the profile says");
});

function reads(kmh: number, notch: number, seconds = 8, dt = 1 / 60) {
  const read = createInstruments(profile);
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("the effort dial follows the datasheet: 330 kN at rest, 250 at 70 km/h, 92 at 220", () => {
  for (const [kmh, kn] of [[0, 330], [70, 250], [220, 92]]) assert.ok(near(reads(kmh, 4).effort, kn, 0.1), `at ${kmh} km/h`);
  assert.ok(near(reads(0, 2).effort, 165, 0.1), "half the notches, half the pull");
  assert.ok(near(reads(60, 0).effort, 0, 0.01));
});

test("the electric brake gives 170 kN from 10 to 118.6 km/h, within 5600 kW above and fading below", () => {
  for (const kmh of [10, 71, 118]) assert.ok(near(reads(kmh, -4).effort, -BRAKE_KN, 0.1), `at ${kmh} km/h`);
  assert.ok(near((-reads(200, -4).effort * 200) / 3.6, profile.spec.powerKW, 10));
  assert.ok(near(reads(5, -4).effort, -BRAKE_KN / 2, 0.1));
  assert.ok(near(reads(0, -4).effort, 0, 0.01));
});

test("the red marker shows the effort asked for, before the locomotive gives it", () => {
  const starting = reads(40, 4, 0.15), settled = reads(40, 4), stopping = reads(3, -4);
  assert.ok(starting.asked > starting.effort + 50);
  assert.ok(near(settled.asked, settled.effort, 0.1));
  assert.ok(stopping.asked < stopping.effort - 100, "and what the motors cannot brake at a crawl");
});

test("air brakes the locomotive only for what its motors do not, while the pipe drops for the coaches", () => {
  const rolling = reads(100, -4), crawling = reads(1, -4), coasting = reads(100, 0);
  assert.ok(rolling.cylinderA < 0.5 && crawling.cylinderA > 3);
  assert.ok(near(rolling.pipe, 3.5, 0.05) && near(coasting.pipe, 5, 0.01) && coasting.cylinderA < 0.01);
});

test("an emergency empties the pipe, fills the cylinders and lets the motors go", () => {
  const { pipe, regulated, cylinderA, cylinderB, effort, asked } = reads(100, -5);
  assert.ok(pipe < 0.05 && regulated < 0.05 && cylinderA > 3.7 && cylinderB > 3.6);
  assert.ok(near(effort, 0, 0.01) && near(asked, 0, 0.01));
});

test("the line voltage stays on its dial, dipping as the locomotive pulls and rising as it brakes", () => {
  const pulling = reads(100, 4).kilovolts, coasting = reads(100, 0).kilovolts, braking = reads(100, -4).kilovolts;
  assert.ok(near(coasting, 25, 0.01) && pulling < coasting && braking > coasting);
  assert.ok(pulling > 22 && braking < 27.5);
});

test("the main reservoir stays between its compressor's limits, however long the shift", () => {
  const read = createInstruments(profile);
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 40_000; i++) {
    const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 100) % 2 ? -5 : 2, atEnd: false }, 0.1);
    low = Math.min(low, reservoir); high = Math.max(high, reservoir);
  }
  assert.ok(low > 7 && high < 9.1 && high - low > 1, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
});

test("the needles arrive alike at any frame rate", () => {
  const slow = reads(80, 3, 1, 1 / 20), fast = reads(80, 3, 1, 1 / 120);
  assert.ok(near(slow.effort, fast.effort, 4) && near(slow.kmh, fast.kmh, 1));
});
