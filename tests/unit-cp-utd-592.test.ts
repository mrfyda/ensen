// CP UTD 592: its size against what is published and lettered on it, and its instruments.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { createInstruments, IDLE } from "../src/hud-skins/cp-utd-592.ts";
import * as UNIT from "../src/unit-models/cp-utd-592.ts";
import { HUD_SKIN_IDS, UNIT_MODEL_IDS } from "../src/content/trains.ts";
import { profileProblems } from "../src/content/content-invariants.ts";

const profile = parseYaml(fs.readFileSync("trains/cp-utd-592/profile.yaml", "utf8"));

test("the 592's three cars add up to its published length over couplers", () => {
  assert.ok(Math.abs(2 * UNIT.MOTOR_M + UNIT.TRAILER_M - 70.214) < 1e-9);
  assert.ok(Math.abs(UNIT.UNIT_M - profile.spec.lengthM) < 0.01, "and the profile says so");
});

test("the 592 is as long, wide and high as published, and as lettered on its own cars", () => {
  assert.deepEqual([UNIT.MOTOR_BODY_M, UNIT.TRAILER_BODY_M], [23.08, 22.62]);
  assert.deepEqual([2 * UNIT.HALF_WIDTH_M, UNIT.TOP_M], [2.86, 3.965]);
  assert.deepEqual([UNIT.MOTOR_M, UNIT.PIVOTS_M], [23.54, 16.74], "→16,74m← and ◂23,54m▸");
});

test("each body fits between its couplings, with room for a gangway", () => {
  const gangway = UNIT.TRAILER_M - UNIT.TRAILER_BODY_M;
  assert.ok(gangway > 0.4 && gangway < 0.6, `${gangway.toFixed(2)} m between two cars`);
  assert.ok(UNIT.MOTOR_M - UNIT.MOTOR_BODY_M > gangway / 2, "and the coupler stands out ahead of the nose");
});

test("the 592's profile names a cab and an exterior that are bundled", () => {
  assert.deepEqual([profile.hud, profile.model], ["cp-utd-592", "cp-utd-592"]);
  assert.deepEqual(profileProblems(profile, { id: "cp-utd-592", skins: HUD_SKIN_IDS, models: UNIT_MODEL_IDS }), []);
});

function reads(kmh: number, notch: number, seconds = 20, dt = 1 / 60) {
  const read = createInstruments(profile);
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("both speedometers read the speed up to the 592's limit", () => {
  for (const kmh of [0, 60, profile.physics.maxSpeed]) assert.ok(Math.abs(reads(kmh, 0).kmh - kmh) < 0.1, `${kmh} km/h`);
});

test("the engines idle at rest and when braking, and speed up notch by notch", () => {
  assert.ok(Math.abs(reads(0, 0).revs - IDLE) < 0.001);
  assert.ok(Math.abs(reads(80, -3).revs - IDLE) < 0.001);
  const steps = [0, 1, 2, 3, 4].map((notch) => reads(40, notch).revs);
  steps.slice(1).forEach((revs, i) => assert.ok(revs > steps[i] + 0.1));
  assert.ok(steps[4] < 1, "and stay on the dial");
});

test("the engines take seconds, not an instant, to answer the handle", () => {
  const soon = reads(0, 4, 0.2).revs, later = reads(0, 4, 5).revs;
  assert.ok(soon < IDLE + 0.3 * (later - IDLE));
});

test("braking fills the 592's cylinders and lowers its brake pipe, step by step", () => {
  const running = reads(60, 0), light = reads(60, -1), full = reads(60, -4);
  assert.ok(running.cylinderA < 0.01 && running.pipe > 4.99);
  assert.ok(light.cylinderA > 0.8 && light.cylinderA < full.cylinderA / 3);
  assert.ok(full.pipe < 3.6 && full.pipe > 3.4);
});

test("an emergency empties the 592's brake pipe and fills both bogies' cylinders", () => {
  const { pipe, cylinderA, cylinderB } = reads(60, -5);
  assert.ok(pipe < 0.05 && cylinderA > 3.7 && cylinderB > 3.5);
});

test("the 592's main reservoir stays within the compressor's limits through a shift of braking", () => {
  const read = createInstruments(profile);
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 40_000; i++) {
    const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 150) % 2 ? -4 : 2, atEnd: false }, 0.1);
    low = Math.min(low, reservoir); high = Math.max(high, reservoir);
  }
  assert.ok(low > 6.5 && high < 9.1, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
});

test("the 592's needles arrive alike at any frame rate", () => {
  const slow = reads(80, 3, 1, 1 / 20), fast = reads(80, 3, 1, 1 / 120);
  assert.ok(Math.abs(slow.revs - fast.revs) < 0.02 && Math.abs(slow.kmh - fast.kmh) < 1);
});
