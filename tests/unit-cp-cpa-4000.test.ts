// CP CPA 4000: the exterior against its dimensioned drawing, and the desk's instruments.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { createInstruments, DYNAMIC_KN, dynamicKN, FULL_CYLINDER_BAR } from "../src/hud-skins/cp-cpa-4000.ts";
import * as CPA from "../src/unit-models/cp-cpa-4000.ts";

const profile = parseYaml(fs.readFileSync("trains/cp-cpa-4000/profile.yaml", "utf8"));
const near = (a: number, b: number, within: number, what = "") => assert.ok(Math.abs(a - b) <= within, `${what} ${a} is not ${b} ± ${within}`);

test("the six cars and their gangways add up to the length written on the drawing", () => {
  const drawn = { endM: 27.2, middleM: 25, unitM: 158.9, widthM: 2.92, roofM: 3.653, roofBoxM: 3.957, foldedPantographM: 4.39, bogieGapM: 19, axleGapM: 2.7 };
  assert.deepEqual([CPA.END_M, CPA.MIDDLE_M], [drawn.endM, drawn.middleM]);
  near(CPA.UNIT_M, drawn.unitM, 1e-9);
  assert.equal(profile.spec.lengthM, drawn.unitM, "and the profile says so");
  assert.deepEqual([2 * CPA.HALF_WIDTH_M, CPA.ROOF_TOP_M, CPA.ROOF_BOX_TOP_M, CPA.FOLDED_PANTOGRAPH_M], [drawn.widthM, drawn.roofM, drawn.roofBoxM, drawn.foldedPantographM]);
  assert.deepEqual([profile.bogie.bogieGapM, profile.bogie.axleGapM], [drawn.bogieGapM, drawn.axleGapM]);
});

test("the nose runs from its tip back to the body without leaving the train's outline", () => {
  let tip = 0, widest = 0, top = 0;
  for (let r = 0; r <= 60; r++) for (let c = 0; c <= 60; c++) {
    const [x, y, z] = CPA.onNose(c / 60, r / 60);
    assert.ok([x, y, z].every(Number.isFinite), `${c}, ${r}`);
    assert.ok(x >= CPA.NOSE_BACK - 1e-6);
    [tip, widest, top] = [Math.max(tip, x), Math.max(widest, Math.abs(z)), Math.max(top, y)];
  }
  near(tip, CPA.END_M, 0.01, "tip");
  near(widest, CPA.HALF_WIDTH_M, 0.01, "half-width");
  near(top, CPA.ROOF_TOP_M, 1e-6, "top");
});

test("paint put at a place on the nose lands on that place", () => {
  for (const [z, y] of [[0, 1.2], [0.6, 1.72], [-0.9, 2.6], [1.0, 3.0]]) {
    const [, atY, atZ] = CPA.onNose(...CPA.fromFront(z, y));
    near(atZ, z, 0.01, "across"); near(atY, y, 0.01, "height");
  }
  for (const [behind, y] of [[1.2, 2.0], [2.4, 2.6], [3.0, 1.5]]) {
    const [x, atY, z] = CPA.onNose(...CPA.fromSide(-1)(behind, y));
    near(CPA.END_M - x, behind, 0.03, "behind the tip"); near(atY, y, 0.01, "height");
    assert.ok(z < 0, "on the left");
  }
});

// ── The desk ─────────────────────────────────────────────────────────────
function reads(kmh: number, notch: number, seconds = 8, dt = 1 / 60) {
  const read = createInstruments(profile);
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("the traction column is full from rest and falls as rated power sets in", () => {
  near(reads(0, 4).traction, 100, 0.5);
  near(reads(0, 2).traction, 50, 0.5);
  near(reads(220, 4).traction, (100 * 65.5) / 210, 0.5);
  near(reads(120, 0).traction, 0, 0.1);
});

test("the dynamic brake holds the datasheet's efforts, and air makes up the rest", () => {
  for (const kmh of [15, 50, 92]) near(dynamicKN(kmh), DYNAMIC_KN, 0.01, `${kmh} km/h`);
  near(dynamicKN(220), 72, 0.5);
  assert.ok(dynamicKN(3) < 40, "fading near a stand");
  const rolling = reads(60, -4), stopping = reads(2, -4), light = reads(60, -1);
  near(rolling.braking, 100, 0.5, "the column shows what the lever asks for");
  assert.ok(stopping.cylinder > rolling.cylinder + 1);
  near(light.cylinder, 0, 0.05, "the motors alone can give a light brake");
});

test("an emergency empties the pipe and fills the cylinders; released, both come back", () => {
  const emergency = reads(60, -5), running = reads(60, 0);
  assert.ok(emergency.pipe < 0.05);
  near(emergency.cylinder, FULL_CYLINDER_BAR, 0.05);
  near(running.pipe, 5, 0.05); near(running.cylinder, 0, 0.05);
});

test("line voltage and current stay on their scales, sagging as it pulls and rising as it brakes", () => {
  const coasting = reads(150, 0), pulling = reads(150, 4), braking = reads(150, -4);
  assert.ok(pulling.kilovolts < coasting.kilovolts && coasting.kilovolts < braking.kilovolts);
  for (let kmh = 0; kmh <= 220; kmh += 20) for (const notch of [4, -4]) {
    const { amps, kilovolts } = reads(kmh, notch);
    assert.ok(amps >= 0 && amps <= 150, `${amps.toFixed(0)} A at ${kmh} km/h`);
    assert.ok(kilovolts > 20 && kilovolts < 30);
  }
});

test("the main reservoir stays between its compressor's limits, however long the shift", () => {
  const read = createInstruments(profile);
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 40_000; i++) {
    const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 100) % 2 ? -5 : 2, atEnd: false }, 0.1);
    low = Math.min(low, reservoir); high = Math.max(high, reservoir);
  }
  assert.ok(low > 7.9 && high < 10.1, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
});
