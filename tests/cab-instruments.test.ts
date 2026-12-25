// The desk's needles, shared by the flat HUD skin and the 3D cab.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { createInstruments } from "../src/hud-skins/cp-uqe-2300.ts";
import { createInstruments as make2240Instruments } from "../src/hud-skins/cp-ute-2240.ts";
import { createInstruments as makeUteInstruments } from "../src/hud-skins/cp-ute-3150.ts";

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
