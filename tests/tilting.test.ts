// How far the Alfa Pendular leans, and which way.

import { test } from "vitest";
import assert from "node:assert/strict";

import { leanAt, leanOver } from "../src/route/tilting.ts";

const ALFA = { upToDeg: 8, fromKmh: 65 }, deg = (rad: number) => (rad * 180) / Math.PI;
/** A straight that turns into a curve of this radius at 0, to the left if positive. */
const track = (radiusM: number) => ({ at: (s: number) => ({ x: 0, y: 0, z: 0, pitch: 0, heading: Math.max(0, s) / radiusM }) });
const lean = (radiusM: number, kmh: number, s = 500) => deg(leanAt(track(radiusM), s, kmh / 3.6, ALFA));

test("it leans into the curve: to the left in one to the left", () => {
  assert.ok(lean(1000, 160) < -4, `${lean(1000, 160)}`);
  assert.equal(lean(-1000, 160), -lean(1000, 160));
  assert.equal(Math.abs(deg(leanAt(track(1000), -500, 44, ALFA))), 0, "and not at all on the straight");
});

test("it stands upright up to 65 km/h, and never leans more than 8 degrees", () => {
  assert.equal(lean(200, 65), 0);
  assert.equal(lean(200, 0), 0);
  for (const kmh of [80, 120, 160, 220]) for (const radius of [150, 400, 900, 3000]) assert.ok(Math.abs(lean(radius, kmh)) <= 8 + 1e-9, `${radius} m at ${kmh} km/h`);
  assert.ok(Math.abs(lean(400, 160)) > 7.9);
});

test("it goes over gently, however sudden the curve, and all the way in the end", () => {
  const full = (8 * Math.PI) / 180;
  let at = 0, frames = 0;
  for (; at < full && frames < 600; frames++) {
    const next = leanOver(at, full, 1 / 60);
    assert.ok(deg(next - at) * 60 < 4.01);
    at = next;
  }
  assert.equal(at, full);
  assert.ok(frames >= 119 && frames <= 121, `${frames} frames`);
  assert.equal(leanOver(0.1, -0.1, Infinity), -0.1, "put down elsewhere on the line, it stands at once as it should there");
});

test("the way a heading is counted does not matter", () => {
  const over = { at: (s: number) => ({ x: 0, y: 0, z: 0, pitch: 0, heading: Math.atan2(Math.sin(Math.PI + s / 1000), Math.cos(Math.PI + s / 1000)) }) };
  assert.ok(Math.abs(deg(leanAt(over, 0, 160 / 3.6, ALFA)) - lean(1000, 160)) < 1e-6);
});
