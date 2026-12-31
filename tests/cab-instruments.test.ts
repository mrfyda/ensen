// The desk's needles, shared by the flat HUD skin and the 3D cab.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { BRAKE_KN as UME_BRAKE_KN, createInstruments as makeUmeInstruments, electricBrake } from "../src/hud-skins/cp-ume-3400.ts";
import { createInstruments } from "../src/hud-skins/cp-uqe-2300.ts";
import { BRAKE_KN, createInstruments as makeUqe3500Instruments, MOTOR_BOGIES } from "../src/hud-skins/cp-uqe-3500.ts";
import { createInstruments as make2240Instruments } from "../src/hud-skins/cp-ute-2240.ts";
import { createInstruments as makeUteInstruments } from "../src/hud-skins/cp-ute-3150.ts";
import { createInstruments as makeKihaInstruments, FULL_REDUCTION_KPA, PIPE_KPA } from "../src/hud-skins/jrw-kiha120.ts";

const profile = parseYaml(fs.readFileSync("trains/cp-uqe-2300/profile.yaml", "utf8"));

function settle(kmh: number, notch: number) {
  const read = createInstruments(profile);
  for (let i = 0; i < 400; i++) read({ kmh, notch, atEnd: false });
  return { ...read({ kmh, notch, atEnd: false }) };
}

test("the effort needle goes right under power, left under braking, and centres at rest", () => {
  assert.ok(Math.abs(settle(0, 4).kn - 150) < 0.5, "full power from rest fills the dial");
  assert.ok(settle(100, 4).kn < settle(20, 4).kn, "and tapers with the tractive-effort curve");
  assert.ok(settle(60, -4).kn < -140);
  assert.ok(Math.abs(settle(60, 0).kn) < 0.1);
});

test("braking fills the cylinder and drops the pipe", () => {
  const running = settle(60, 0), braking = settle(60, -4);
  assert.ok(braking.cf > running.cf + 3);
  assert.ok(braking.cg < running.cg - 1);
});

// ── CP UTE 3150: a centre-zero ammeter, braking to the left ───────────────
const ute = parseYaml(fs.readFileSync("trains/cp-ute-3150/profile.yaml", "utf8"));
const settled = (s: { kmh: number; notch: number }) => {
  const read = makeUteInstruments(ute);
  let r = read({ ...s, atEnd: false });
  for (let i = 0; i < 400; i++) r = read({ ...s, atEnd: false });
  return r;
};

test("the 3150's ammeter stays within its motors' limits, traction right and braking left", () => {
  assert.ok(Math.abs(settled({ kmh: 0, notch: 4 }).amps - 320) < 1, "320 A a bogie, starting at full power");
  assert.ok(Math.abs(settled({ kmh: 60, notch: -4 }).amps + 300) < 1, "300 A back, at full service brake");
  assert.ok(settled({ kmh: 85, notch: 4 }).amps < 100, "little is left near the top speed");
});

test("the 3150's electric brake lets go below 5 km/h and the air brake takes over", () => {
  const slow = settled({ kmh: 3, notch: -3 }), fast = settled({ kmh: 60, notch: -3 });
  assert.ok(Math.abs(slow.amps) < 1);
  assert.ok(slow.cylinder > fast.cylinder * 2);
});

// ── CP UQE 3500: effort for one motor bogie, electric braking before air ──
const doubleDeck = parseYaml(fs.readFileSync("trains/cp-uqe-3500/profile.yaml", "utf8"));
function reads(kmh: number, notch: number, seconds = 8, dt = 1 / 60) {
  const read = makeUqe3500Instruments(doubleDeck);
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("the 3500's effort dial stops at its red marks: a quarter of the datasheet's two efforts", () => {
  assert.ok(Math.abs(reads(0, 4).effort - doubleDeck.spec.startingTE_kN / MOTOR_BOGIES) < 0.1);
  assert.ok(Math.abs(reads(140, 4).effort - 52.97 / MOTOR_BOGIES) < 0.1);
  assert.ok(Math.abs(reads(60, -4).effort + BRAKE_KN / MOTOR_BOGIES) < 0.1);
  assert.ok(Math.abs(reads(60, 2).effort - reads(60, 4).effort / 2) < 0.1, "half the notches, half the pull");
  assert.ok(Math.abs(reads(60, 0).effort) < 0.01);
});

test("the 3500 brakes electrically from 95 down to 10 km/h, and on air for the rest", () => {
  for (const kmh of [95, 60, 10]) assert.ok(Math.abs(reads(kmh, -4).effort + BRAKE_KN / MOTOR_BOGIES) < 0.1, `full at ${kmh} km/h`);
  assert.ok(reads(140, -4).effort > -0.75 * (BRAKE_KN / MOTOR_BOGIES), "limited by power above");
  const rolling = reads(60, -4), stopping = reads(2, -4), standing = reads(0, -4);
  assert.ok(stopping.effort > rolling.effort / 4, "fading below");
  assert.ok(standing.cylinderA > stopping.cylinderA && stopping.cylinderA > rolling.cylinderA * 2);
});

test("an emergency empties the 3500's brake pipe, fills its cylinders and lets the motors go", () => {
  const service = reads(60, -4), emergency = reads(60, -5), running = reads(60, 0);
  assert.ok(running.pipe > 4.9 && running.cylinderA < 0.01);
  assert.ok(service.pipe < 3.6 && service.pipe > 3.4);
  assert.ok(emergency.pipe < 0.05 && emergency.cylinderA > 3.7 && emergency.cylinderB > 3.5);
  assert.ok(Math.abs(emergency.effort) < 0.01);
});

test("the 3500's line voltage dips as it pulls and rises as it brakes, within the dial", () => {
  const pulling = reads(60, 4).kilovolts, coasting = reads(60, 0).kilovolts, braking = reads(60, -4).kilovolts;
  assert.ok(pulling < coasting && coasting < braking);
  assert.ok(Math.abs(coasting - 25) < 0.01 && pulling > 22 && braking < 27.5);
});

test("the 3500's main reservoir stays between its compressors' limits, however long the shift", () => {
  const read = makeUqe3500Instruments(doubleDeck);
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 40_000; i++) {
    const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 100) % 2 ? -5 : 2, atEnd: false }, 0.1);
    low = Math.min(low, reservoir); high = Math.max(high, reservoir);
  }
  assert.ok(low > 7.5 && high < 10.1, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
  assert.ok(high - low > 1.5, "and it does move");
});

test("the 3500's needles arrive alike at any frame rate", () => {
  const slow = reads(80, 3, 1, 1 / 20), fast = reads(80, 3, 1, 1 / 120);
  assert.ok(Math.abs(slow.effort - fast.effort) < 1.5 && Math.abs(slow.kmh - fast.kmh) < 1);
});

// ── CP UTE 2240: effort in kN, braking to the left; limits off its datasheet ─
const regional = parseYaml(fs.readFileSync("trains/cp-ute-2240/profile.yaml", "utf8"));
const settled2240 = (kmh: number, notch: number) => {
  const read = make2240Instruments(regional);
  let r = read({ kmh, notch, atEnd: false });
  for (let i = 0; i < 400; i++) r = read({ kmh, notch, atEnd: false });
  return r;
};

test("the 2240 pulls with 106 kN from rest and 23 kN at its top speed", () => {
  assert.ok(Math.abs(settled2240(0, 4).kn - 106) < 0.5);
  assert.ok(Math.abs(settled2240(120, 4).kn - 23) < 0.5);
  assert.ok(Math.abs(settled2240(0, 2).kn - 53) < 0.5, "half the handle asks for half the effort");
});

test("the 2240's electric brake gives 75 kN between 10 and 90 km/h and 50 kN at 120", () => {
  for (const kmh of [10, 50, 90]) assert.ok(Math.abs(settled2240(kmh, -4).kn + 75) < 0.5, `at ${kmh} km/h`);
  assert.ok(Math.abs(settled2240(120, -4).kn + 50) < 0.5);
});

test("air makes up what the 2240's electric brake does not give", () => {
  const slow = settled2240(2, -4), fast = settled2240(60, -4);
  assert.ok(Math.abs(slow.kn) < 16);
  assert.ok(slow.cylinder > fast.cylinder * 2);
  assert.ok(settled2240(60, 0).cylinder < 0.05, "and lets go when coasting");
});

test("an emergency brake on the 2240 empties the pipe and is air alone", () => {
  const emergency = settled2240(60, -5);
  assert.ok(emergency.pipe < 0.1);
  assert.ok(Math.abs(emergency.kn) < 0.1);
  assert.ok(emergency.cylinder >= settled2240(60, -4).cylinder);
});

test("the 2240's line voltage sags as it pulls and rises as it brakes", () => {
  const coasting = settled2240(60, 0).kv;
  assert.ok(Math.abs(coasting - 25) < 0.01);
  assert.ok(settled2240(60, 4).kv < coasting && settled2240(60, -4).kv > coasting);
});

// ── CP UME 3400: brake gauges only; the motors brake first and air makes up the rest ──
function umeReads(kmh: number, notch: number, seconds = 8, dt = 1 / 60) {
  const read = makeUmeInstruments();
  let r = read({ kmh, notch, atEnd: false }, dt);
  for (let t = 0; t < seconds; t += dt) r = read({ kmh, notch, atEnd: false }, dt);
  return { ...r };
}

test("the 3400's electric brake follows its datasheet: 160 kN from 42.8 to 10 km/h, 48.9 at 140", () => {
  for (const kmh of [42.8, 25, 10]) assert.equal(electricBrake(kmh), UME_BRAKE_KN, `full at ${kmh} km/h`);
  assert.ok(Math.abs(electricBrake(140) - 48.9) < 0.1);
  assert.ok(electricBrake(3) < UME_BRAKE_KN / 3 && electricBrake(0) === 0, "and it lets go as the train stops");
});

test("the 3400's cylinders fill only for what its motors cannot brake", () => {
  assert.ok(umeReads(30, -4).cylinder < 0.01, "all electric at suburban speeds");
  const fast = umeReads(120, -4), slow = umeReads(2, -4), standing = umeReads(0, -4);
  assert.ok(fast.cylinder > 1.5 && fast.cylinder < standing.cylinder);
  assert.ok(slow.cylinder > 2 && standing.cylinder > 3.7);
  assert.ok(umeReads(120, -1).cylinder < 0.01, "a light touch is all electric, even at speed");
  assert.ok(umeReads(60, 4).cylinder < 0.01);
});

test("an emergency empties the 3400's brake pipe and fills its cylinders at any speed", () => {
  const emergency = umeReads(30, -5), service = umeReads(30, -4), running = umeReads(30, 0);
  assert.ok(running.pipe > 4.9);
  assert.ok(service.pipe > 3.4 && service.pipe < 3.6);
  assert.ok(emergency.pipe < 0.05 && emergency.cylinder > 3.7);
});

test("the 3400's main reservoir stays on its gauge, however long the shift", () => {
  const read = makeUmeInstruments();
  let [low, high] = [Infinity, 0];
  for (let i = 0; i < 40_000; i++) {
    const { reservoir } = read({ kmh: 40, notch: Math.floor(i / 100) % 2 ? -5 : 2, atEnd: false }, 0.1);
    low = Math.min(low, reservoir); high = Math.max(high, reservoir);
  }
  assert.ok(low > 7.5 && high < 9.6, `${low.toFixed(1)} to ${high.toFixed(1)} bar`);
  assert.ok(high - low > 1, "and it does move");
});

// ── JR West KiHa 120: an automatic air brake, whose handle is laid over again when the pipe is where it is wanted ──
const kiha = parseYaml(fs.readFileSync("trains/jrw-kiha120/profile.yaml", "utf8"));
/** Plays notches one after the other, each for so many seconds, and says what is read at the end and where the handle was laid. */
function plays(notches: [notch: number, seconds: number][], kmh = 50) {
  const read = makeKihaInstruments(kiha), laid: string[] = [];
  let r = read({ kmh, notch: 0, atEnd: false });
  for (const [notch, seconds] of notches) for (let i = 0; i < seconds * 60; i++) { r = read({ kmh, notch, atEnd: false }); if (laid.at(-1) !== r.valve) laid.push(r.valve); }
  return { ...r, laid };
}

test("the KiHa 120 brakes by letting air out of its pipe: service, lap, and release again", () => {
  const full = plays([[-4, 8]]), eased = plays([[-4, 8], [-2, 8]]), off = plays([[-4, 8], [0, 12]]);
  assert.deepEqual(full.laid, ["service", "lap"]);
  assert.ok(Math.abs(full.pipe - (PIPE_KPA - FULL_REDUCTION_KPA)) < 5 && Math.abs(full.cylinder - 350) < 10);
  assert.deepEqual(eased.laid, ["service", "lap", "hold", "lap"]);
  assert.ok(eased.cylinder > 100 && eased.cylinder < full.cylinder - 100);
  assert.equal(off.valve, "release");
  assert.ok(off.cylinder < 5 && off.pipe > PIPE_KPA - 3);
  assert.ok(off.reservoir < full.reservoir, "filling the pipe takes its air from the reservoir");
});

test("the KiHa 120's emergency brake empties the pipe", () => {
  const { valve, pipe, cylinder } = plays([[-5, 6]]);
  assert.deepEqual([valve, Math.round(pipe)], ["emergency", 0]);
  assert.ok(cylinder > 430);
});

test("the KiHa 120's gearbox is in its converter when it starts, and in direct drive when it runs", () => {
  assert.deepEqual([plays([[2, 1]], 5).stage, plays([[2, 1]], 45).stage, plays([[0, 1]], 45).stage], ["converter", "direct", "neutral"]);
});
