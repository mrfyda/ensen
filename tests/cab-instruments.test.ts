// The desk's needles, shared by the flat HUD skin and the 3D cab.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import { createInstruments } from "../src/hud-skins/cp-uqe-2300.ts";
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
