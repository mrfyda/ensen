// CP 0350, the Allan railcar: its size against the dimensioned drawing, and its gauges.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { COMPRESSOR_BAR, createInstruments, ELECTRIC_BRAKE_KW, FULL_CYLINDER_BAR, PIPE_BAR } from "../src/hud-skins/cp-0350.ts";
import { HUD_SKIN_IDS, UNIT_MODEL_IDS } from "../src/content/trains.ts";
import { BODY_M, BUFFER_HEIGHT_M, BUFFER_M, DOORS, HALF_WIDTH_M, POD_TOP_M, UNIT_M, WINDOWS } from "../src/unit-models/cp-0350.ts";

const profile = parseYaml(fs.readFileSync("trains/cp-0350/profile.yaml", "utf8"));
/** Written on trainlogistic.com's drawing eg-0350. */
const DRAWN = { overBuffersM: 23.63, bufferM: 0.65, endToBogieM: 3, bogieGapM: 16.33, axleGapM: 3, widthM: 3.17, heightM: 4.235, bufferHeightM: 1.05 };

test("the railcar is as long, wide and high as its dimensioned drawing", () => {
  assert.ok(Math.abs(UNIT_M - DRAWN.overBuffersM) < 1e-9);
  assert.equal(BUFFER_M, DRAWN.bufferM);
  assert.ok(Math.abs(2 * HALF_WIDTH_M - DRAWN.widthM) < 1e-9);
  assert.deepEqual([POD_TOP_M, BUFFER_HEIGHT_M], [DRAWN.heightM, DRAWN.bufferHeightM]);
});

test("its bogies stand 3 m in from the ends of the body, as drawn, and the profile agrees", () => {
  assert.equal(profile.spec.lengthM, DRAWN.overBuffersM);
  assert.deepEqual([profile.bogie.bogieGapM, profile.bogie.axleGapM], [DRAWN.bogieGapM, DRAWN.axleGapM]);
  assert.ok(Math.abs((BODY_M - profile.bogie.bogieGapM) / 2 - DRAWN.endToBogieM) < 1e-9);
});

test("no window runs into another or into a door", () => {
  const openings = [...DOORS, ...WINDOWS].sort(([a], [b]) => a - b);
  openings.forEach(([from, to], i) => {
    assert.ok(to > from && from > 0 && to < BODY_M);
    if (i) assert.ok(from > openings[i - 1][1], `${from} m starts before ${openings[i - 1][1]} m`);
  });
});

test("the profile asks for the cab and the exterior this build ships", () => {
  assert.ok(HUD_SKIN_IDS.has(profile.hud) && UNIT_MODEL_IDS.has(profile.model));
  assert.deepEqual([profile.hud, profile.model], ["cp-0350", "cp-0350"]);
});

function reads(kmh: number, notch: number, seconds = 10, dt = 1 / 60) {
  const read = createInstruments(profile);
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("running, the cylinders are empty and the pipe is full, whatever the power", () => {
  for (const notch of [0, 2, 4]) {
    const r = reads(70, notch);
    assert.ok(Math.abs(r.kmh - 70) < 0.1 && r.cylinder < 0.01 && Math.abs(r.pipe - PIPE_BAR) < 0.01);
  }
});

test("standing, a full service brake is air alone and drops the pipe by a bar and a half", () => {
  const r = reads(0, -4);
  assert.ok(Math.abs(r.cylinder - FULL_CYLINDER_BAR) < 0.02);
  assert.ok(Math.abs(r.pipe - (PIPE_BAR - 1.5)) < 0.02);
});

test("the electric brake takes its 146 kW off the air brake, and no more", () => {
  const wantedKN = profile.spec.massT * profile.physics.maxBrake;
  for (const kmh of [30, 60, 100]) {
    const electricKN = ELECTRIC_BRAKE_KW / (kmh / 3.6);
    assert.ok(Math.abs(reads(kmh, -4).cylinder - FULL_CYLINDER_BAR * (1 - electricKN / wantedKN)) < 0.02, `at ${kmh} km/h`);
  }
  assert.ok(reads(40, -1).cylinder < 0.02, "a light brake at 40 km/h needs no air at all");
  assert.ok(reads(3, -4).cylinder > reads(20, -4).cylinder, "and it lets go as the car stops");
});

test("an emergency empties the pipe and fills the cylinders without the motors", () => {
  const r = reads(60, -5);
  assert.ok(r.pipe < 0.02 && Math.abs(r.cylinder - FULL_CYLINDER_BAR) < 0.02);
});

test("the main reservoir stays between its compressor's limits, however long the shift", () => {
  const read = createInstruments(profile);
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 40_000; i++) {
    const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 100) % 2 ? -5 : 2, atEnd: false }, 0.1);
    low = Math.min(low, reservoir); high = Math.max(high, reservoir);
  }
  assert.ok(low > COMPRESSOR_BAR[0] - 0.5 && high < COMPRESSOR_BAR[1] + 0.05, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
  assert.ok(high - low > 1, "and it does move");
});

test("the needles arrive alike at any frame rate", () => {
  const slow = reads(80, -3, 1, 1 / 20), fast = reads(80, -3, 1, 1 / 120);
  assert.ok(Math.abs(slow.kmh - fast.kmh) < 1 && Math.abs(slow.cylinder - fast.cylinder) < 0.1 && Math.abs(slow.pipe - fast.pipe) < 0.1);
});
