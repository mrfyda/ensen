// CP LD 1400: the locomotive and its coaches against the figures written on their drawings
// and plates, the cab's place inside it, and what its needles read.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { ampsFor, CONTINUOUS_KN, createInstruments, GREEN_TO_A, PIPE_BAR, SERVICE_BAR } from "../src/hud-skins/cp-ld-1400.ts";
import { angleOf } from "../src/unit-models/cab-kit.ts";
import * as SCHINDLER from "../src/unit-models/coach-schindler.ts";
import * as SOREFAME from "../src/unit-models/coach-sorefame.ts";
import { AMPS, PLACE, SIX_BAR, SPEED, TEN_BAR } from "../src/unit-models/cp-ld-1400-cab.ts";
import * as LOCO from "../src/unit-models/cp-ld-1400.ts";
import { HUD_SKIN_IDS, UNIT_MODEL_IDS } from "../src/content/trains.ts";
import { profileProblems } from "../src/content/content-invariants.ts";

const profile = parseYaml(fs.readFileSync("trains/cp-ld-1400/profile.yaml", "utf8"));
const near = (got: number, want: number, by = 1e-9) => assert.ok(Math.abs(got - want) <= by, `${got}, expected ${want}`);

test("the 1400 is as long, wide and high as its dimensioned sketch", () => {
  const sketch = { overBuffersM: 12.72, bodyM: 11.58, buffersM: 0.57, bogieInsetM: 2.515, bogiesM: 6.55, axlesM: 2.36, cabM: 3.0, stepsM: 3.26, plateM: 1.407, aboveM: 2.948, roofM: 4.355 };
  assert.deepEqual([LOCO.LOCO_M, LOCO.BODY_M, LOCO.PIVOTS_M, LOCO.AXLES_M], [sketch.overBuffersM, sketch.bodyM, sketch.bogiesM, sketch.axlesM]);
  assert.deepEqual([LOCO.CAB_WIDTH_M, LOCO.STEPS_WIDTH_M, LOCO.PLATE_M, LOCO.ROOF_M], [sketch.cabM, sketch.stepsM, sketch.plateM, sketch.roofM]);
  near(sketch.bodyM + 2 * sketch.buffersM, sketch.overBuffersM);
  near(2 * sketch.bogieInsetM + sketch.bogiesM, sketch.bodyM);
  near(sketch.plateM + sketch.aboveM, sketch.roofM);
});

test("the Schindler is as long, wide and high as its drawing, and the Sorefame as the plate on its side", () => {
  assert.deepEqual([SCHINDLER.LENGTH_M, SCHINDLER.BODY_M, SCHINDLER.PIVOTS_M, SCHINDLER.AXLES_M], [23.64, 22.34, 16.24, 2.7]);
  assert.deepEqual([SCHINDLER.WIDTH_M, SCHINDLER.ROOF_M, SCHINDLER.VENT_TOP_M], [2.97, 3.75, 3.922]);
  assert.deepEqual([SOREFAME.LENGTH_M, SOREFAME.PIVOTS_M], [26.62, 19.0]);
});

test("the train is a locomotive, a Sorefame and three Schindlers, as long as its profile says", () => {
  near(LOCO.TRAIN_M, 12.72 + 26.62 + 3 * 23.64);
  near(profile.spec.lengthM, LOCO.TRAIN_M, 0.005);
  assert.deepEqual(profileProblems(profile, { id: "cp-ld-1400", skins: HUD_SKIN_IDS, models: UNIT_MODEL_IDS }), []);
  assert.deepEqual([profile.hud, profile.model], ["cp-ld-1400", "cp-ld-1400"]);
});

test("the windscreen stands clear of the hood, whose top its foot follows", () => {
  const foot = LOCO.WINDSCREEN.filter(([, y]) => y < 3.9).slice(0, 5);
  foot.forEach(([z, y], i) => { if (i) assert.ok(y <= foot[i - 1][1], `falls away from the middle at ${z}`); });
  for (const [z, y] of LOCO.WINDSCREEN) {
    assert.ok(z > 0 && z < LOCO.CAB_WIDTH_M / 2 && y < LOCO.ROOF_M, `(${z}, ${y}) lies in the cab's front`);
    if (z < LOCO.HOOD_HALF_M) assert.ok(y > 3.47, "and above the hood's shoulder");
  }
});

test("the Driver's desk stands left of the centre, inside the cab, behind the windscreen", () => {
  assert.ok(PLACE.right < -0.5 && PLACE.right > -LOCO.CAB_WIDTH_M / 2);
  assert.ok(PLACE.behind > LOCO.windscreenAt(PLACE.up, PLACE.right));
  assert.ok(PLACE.up > LOCO.PLATE_M && PLACE.up < LOCO.ROOF_M - 1);
});

function reads(kmh: number, notch: number, seconds = 12, dt = 1 / 60) {
  const read = createInstruments(profile);
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("the ammeter stands at the end of the green at the datasheet's continuous pull, and in the yellow starting", () => {
  near(ampsFor(CONTINUOUS_KN), GREEN_TO_A);
  near(reads(19, 4).amps, GREEN_TO_A, 1);
  const starting = reads(0, 4).amps;
  assert.ok(starting > GREEN_TO_A && starting < 780, `${starting.toFixed(0)} A`);
  assert.ok(reads(105, 4).amps < 200 && reads(0, 2).amps < starting);
  assert.ok(reads(60, 0).amps < 0.5 && reads(60, -4).amps < 0.5, "with no electric brake it falls to nothing");
});

test("the brake pipe falls to 3.5 bar at full service and to nothing in an emergency", () => {
  near(reads(60, 0).pipe, PIPE_BAR, 0.01);
  near(reads(60, -4).pipe, SERVICE_BAR, 0.01);
  near(reads(60, -2).pipe, (PIPE_BAR + SERVICE_BAR) / 2, 0.01);
  assert.ok(reads(60, -5).pipe < 0.01);
  assert.ok(reads(60, 0).cylinder < 0.01 && reads(60, -4).cylinder > 3.7 && reads(60, -5).cylinder > 3.7);
});

test("the main reservoir stays between the compressor's limits, however long the shift", () => {
  const read = createInstruments(profile);
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 60_000; i++) {
    const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 200) % 2 ? -4 : 2, atEnd: false }, 0.1);
    low = Math.min(low, reservoir); high = Math.max(high, reservoir);
  }
  assert.ok(low > 6 && high < 8.6, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
  assert.ok(high - low > 1, "and it does move");
});

test("the needles arrive alike at any frame rate", () => {
  const slow = reads(80, 3, 1, 1 / 20), fast = reads(80, 3, 1, 1 / 120);
  assert.ok(Math.abs(slow.amps - fast.amps) < 6 && Math.abs(slow.kmh - fast.kmh) < 1);
});

test("the scales run as photographed: 60 km/h, 5 and 3 bar at the top, and the red line level at 105", () => {
  const up = 1.5 * Math.PI, level = 2 * Math.PI;
  near(angleOf(SPEED, 60), up); near(angleOf(SPEED, 105), level);
  near(angleOf(TEN_BAR, 5), up); near(angleOf(SIX_BAR, 3), up);
  near(angleOf(AMPS, 500), up - level);
});
