// CP 9630: its size against the dimensioned drawing, and what its desk reads.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { HUD_SKIN_IDS, UNIT_MODEL_IDS } from "../src/content/trains.ts";
import { createInstruments, FULL_CYLINDER_BAR } from "../src/hud-skins/cp-9630.ts";
import * as UNIT from "../src/unit-models/cp-9630.ts";

const profile = parseYaml(fs.readFileSync("trains/cp-9630/profile.yaml", "utf8"));

test("the 9630 is as long over couplers as its drawing and profile say", () => {
  assert.ok(Math.abs(UNIT.UNIT_M - 38.55) < 1e-9, `${UNIT.UNIT_M} m`);
  assert.equal(profile.spec.lengthM, 38.55);
  assert.equal(UNIT.COUPLER_UP_M, 1.02);
});

test("the figures its drawing prints 1.25 times too large are brought back to scale", () => {
  const printed = { bogieGap: 15.625, axleGap: 2.875, width: 3.28, front: 4.328, top: 4.694 };
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  near(UNIT.BOGIE_GAP_M, printed.bogieGap / 1.25); near(UNIT.AXLE_GAP_M, printed.axleGap / 1.25);
  near(UNIT.WIDTH_M, printed.width / 1.25); near(UNIT.FRONT_TOP_M, printed.front / 1.25); near(UNIT.TOP_M, printed.top / 1.25);
  // As printed they do not fit: two bogie spacings and four 3.1 m overhangs already pass the total.
  assert.ok(2 * printed.bogieGap + 4 * 3.1 > 38.55 && 2 * UNIT.BOGIE_GAP_M + 4 * 3.1 < 38.55);
  // The saloon's seats and aisle, 0.95 + 0.56 + 0.95 m on the plan, leave room for walls and no more.
  assert.ok(UNIT.WIDTH_M > 2.46 && UNIT.WIDTH_M < 2.46 + 0.25);
});

test("the 9630's steps stay within the reach the platforms are checked for", () => {
  assert.ok(UNIT.STEPS_M > UNIT.WIDTH_M / 2 && UNIT.STEPS_M <= 1.68);
});

test("the 9630 ships its exterior and its cab, for metre gauge", () => {
  assert.ok(UNIT_MODEL_IDS.has(profile.model) && HUD_SKIN_IDS.has(profile.hud));
  assert.deepEqual([profile.model, profile.hud, profile.spec.gaugeMm], ["cp-9630", "cp-9630", 1000]);
});

function reads(kmh: number, notch: number, seconds = 8, dt = 1 / 60) {
  const read = createInstruments(profile);
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("the 9630's effort dial follows the datasheet: 75 kN from rest, 12.5 kN at 90 km/h", () => {
  assert.ok(Math.abs(reads(0, 4).effort - 75) < 0.1);
  assert.ok(Math.abs(reads(90, 4).effort - 12.5) < 0.1);
  assert.ok(Math.abs(reads(45, 2).effort - reads(45, 4).effort / 2) < 0.1, "half the notches, half the pull");
});

test("the 9630 has no dynamic brake: braking is on air and the effort dial rests", () => {
  for (const notch of [0, -2, -4, -5]) assert.ok(reads(60, notch).effort < 0.01);
  const running = reads(60, 0), half = reads(60, -2), full = reads(60, -4);
  assert.ok(running.cylinder < 0.01 && running.pipe > 4.9);
  assert.ok(Math.abs(full.cylinder - FULL_CYLINDER_BAR) < 0.05 && Math.abs(half.cylinder - FULL_CYLINDER_BAR / 2) < 0.05);
  assert.ok(Math.abs(full.pipe - 3.5) < 0.05 && Math.abs(half.pipe - 4.25) < 0.05);
});

test("an emergency empties the 9630's brake pipe, as the photograph shows it standing", () => {
  const emergency = reads(60, -5);
  assert.ok(emergency.pipe < 0.05);
  assert.ok(Math.abs(emergency.cylinder - FULL_CYLINDER_BAR) < 0.05);
});

test("the 9630's main reservoir stays between its compressor's limits, however long the shift", () => {
  const read = createInstruments(profile);
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 40_000; i++) {
    const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 100) % 2 ? -5 : 2, atEnd: false }, 0.1);
    low = Math.min(low, reservoir); high = Math.max(high, reservoir);
  }
  assert.ok(low > 7.5 && high < 10.1, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
  assert.ok(high - low > 1.5, "and it does move");
});

test("the 9630's needles arrive alike at any frame rate", () => {
  const slow = reads(80, 3, 1, 1 / 20), fast = reads(80, 3, 1, 1 / 120);
  assert.ok(Math.abs(slow.effort - fast.effort) < 1 && Math.abs(slow.kmh - fast.kmh) < 1);
});
