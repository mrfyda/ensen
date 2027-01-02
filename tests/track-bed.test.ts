// Track and platforms as geometry: what must agree where two of them meet, and what must
// not be seen of them.

import { test } from "vitest";
import assert from "node:assert/strict";

import { Alignment } from "../src/route/alignment.ts";
import { platformParts } from "../src/route/platform-forms.ts";
import { beds, PLAIN_BED, sleeperShape, sleepers } from "../src/route/track-bed.ts";

import { blurAt } from "../src/route/world-surfaces.ts";

import type { Piece } from "../src/route/track-bed.ts";
import type { Part } from "../src/route/world-parts.ts";

const CENTRE = { x: 100, y: 0, z: 50 }, X = Array.from({ length: 41 }, (_, i) => i * 5);
const line = new Alignment({ path: X.flatMap((x) => [x, 0]), pathZ: X.map(() => 50), fit: [[0, 0], [1, 1]], ground: { rowM: 5, across: [], z: [] } });
const track = (north: (x: number) => number, more: Partial<Piece> = {}): Piece => ({ points: X.flatMap((x) => [x, north(x)]), z: X.map(() => 50), along: 0, covered: false, gaugeM: 1.668, bed: PLAIN_BED, ...more });
const of = (parts: Part[], surface: string) => parts.filter((p) => p.surface === surface).map((p) => p.geometry!);

test("where the beds of two tracks lie over each other they are as dirty as each other", () => {
  const ours = track(() => 0), theirs = track((x) => x / 50), all = [ours, theirs], colours = new Map<string, number[]>();
  let met = 0;
  // Sampled along ours where the other's bed has points of its own.
  for (const laid of all) for (const bed of of(beds([laid], all, () => false, CENTRE), "ballast")) {
    const at = bed.getAttribute("position"), tint = bed.getAttribute("color");
    for (let i = 0; i < at.count; i++) {
      if (at.getY(i) < -0.3) continue;
      const key = `${at.getX(i).toFixed(0)} ${(at.getZ(i) * 10).toFixed(0)}`, colour = [tint.getX(i), tint.getY(i), tint.getZ(i)], other = colours.get(key);
      if (!other) { colours.set(key, colour); continue; }
      met++;
      assert.ok(colour.every((v, k) => Math.abs(v - other[k]) < 0.12), `${key}: ${colour.map((v) => v.toFixed(2))} and ${other.map((v) => v.toFixed(2))}`);
    }
  }
  assert.ok(met > 50, `${met} places compared`);
});

test("track that is let into concrete has rails and no stones", () => {
  const laid = [track(() => 0, { slab: true })], parts = beds(laid, laid, () => false, CENTRE);
  assert.deepEqual(parts.map((p) => p.surface), ["rust", "polished"]);
});

test("no stones stick out through the walls of a bridge", () => {
  const reach = (onBridge: boolean) => {
    const [foot] = of(beds([track(() => 0)], [track(() => 0)], () => onBridge, CENTRE), "scatter"), at = foot.getAttribute("position"), tint = foot.getAttribute("color");
    let most = 0;
    for (let i = 0; i < at.count; i++) if (tint.getW(i) > 0.48) most = Math.max(most, Math.abs(at.getZ(i)));
    return most;
  };
  assert.ok(reach(false) > 3.9);
  assert.ok(reach(true) < 3.6);
});

test("sleepers stand at their spacing from one length of a track to the next", () => {
  const places = [track(() => 0), track(() => 0, { along: 200 })].flatMap((p, k) => sleepers([p], 0.6, k, { x: 0, y: 0, z: 50 }).flatMap((s) => Array.from({ length: s.places!.length / 5 }, (_, i) => s.places![5 * i] + 200 * k))).sort((a, b) => a - b);
  assert.ok(places.length > 660);
  for (let i = 1; i < places.length; i++) assert.ok(Math.abs(places[i] - places[i - 1] - 0.6) < 0.03, `${places[i - 1]} and ${places[i]}`);
});

test("a sleeper fits its gauge, and faces up, near and far off", () => {
  for (const far of [false, true]) for (const gauge of [1.668, 1]) for (const top of [0, 7]) {
    const shape = sleeperShape(gauge, top, 0, far), at = shape.getAttribute("position"), up = shape.getAttribute("normal"), v = shape.getAttribute("uv");
    shape.computeBoundingBox();
    assert.ok(Math.abs(shape.boundingBox!.max.z - (1.3 - (1.668 - gauge) / 2)) < 1e-6);
    assert.equal(at.count / 3, far ? 10 : 72);
    for (let i = 0; i < at.count; i++) {
      assert.ok(up.getY(i) > -1e-6, "nothing of it faces down");
      assert.ok(v.getY(i) > 1 - (top + 1) / 8 && v.getY(i) < 1 - top / 8, "and it wears one top only");
    }
  }
});

test("the faster it goes the softer a sleeper is, and it is never gone", () => {
  for (const fps of [60, 120]) for (let kmh = 0, before = 1; kmh <= 220; kmh += 10) {
    const shape = sleeperShape(1.668, 0, blurAt(kmh / 3.6, 1 / fps, 0.6)), at = shape.getAttribute("position"), tint = shape.getAttribute("color"), profile = new Map<number, number>();
    for (let i = 0; i < at.count; i++) if (Math.abs(at.getZ(i) - 0.7) < 1e-6 && at.getY(i) < 0.07) profile.set(at.getX(i), tint.getW(i));
    const x = [...profile].sort((a, b) => a[0] - b[0]), most = Math.max(...profile.values()), sum = x.slice(1).reduce((all, [u, a], i) => all + (u - x[i][0]) * (a + x[i][1]) / 2, 0);
    assert.ok(most <= before && most > 0.5 && before - most < 0.25, `${kmh} km/h: ${most} of it at its middle`);
    if (kmh >= 30) assert.ok(Math.abs(sum - 0.23) < 0.012, `${kmh} km/h: as much of it as there is of a sleeper, ${sum}`);
    before = most;
  }
});

test("a platform is closed all round, and its walls face out", () => {
  const p = { station: "Alfa", outline: [20, -1.8, 120, -1.8, 120, -6, 20, -6], z: [50.9, 50.9, 50.9, 50.9], edges: [{ points: X.slice(4, 25).flatMap((x) => [x, -1.8]), z: X.slice(4, 25).map(() => 50.9) }] };
  for (const outline of [p.outline, [20, -6, 120, -6, 120, -1.8, 20, -1.8]]) for (const rebuilt of [true, false]) {
    const whole = { ...p, outline } as Parameters<typeof platformParts>[0], parts = platformParts(whole, [whole], line, rebuilt, CENTRE), [top] = of(parts, rebuilt ? "paving" : "cement"), [wall] = of(parts, "edge"), area = (g: typeof top) => {
      const at = g.getAttribute("position"); let sum = 0;
      for (let i = 0; i < at.count; i += 3) { const [ax, ay, az, bx, by, bz] = [1, 2].flatMap((k) => [at.getX(i + k) - at.getX(i), at.getY(i + k) - at.getY(i), at.getZ(i + k) - at.getZ(i)]); sum += Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2; }
      return sum;
    };
    assert.ok(Math.abs(area(top) - 100 * 4.2) < 0.5, `${area(top)} m2 to walk on`);
    assert.ok(Math.abs(area(wall) - 3 * 2 * 104.2) < 1, `${area(wall)} m2 of wall`);
    const at = wall.getAttribute("position"), out = wall.getAttribute("normal"), middle = { x: 70 - CENTRE.x, z: 3.9 };
    for (let i = 0; i < at.count; i += 3) {
      // By the way its corners go round, as it is drawn, and by the normal it is lit by.
      const [ux, uy, uz, vx, vy, vz] = [1, 2].flatMap((k) => [at.getX(i + k) - at.getX(i), at.getY(i + k) - at.getY(i), at.getZ(i + k) - at.getZ(i)]), nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
      const x = (at.getX(i) + at.getX(i + 1) + at.getX(i + 2)) / 3 - middle.x, z = (at.getZ(i) + at.getZ(i + 1) + at.getZ(i + 2)) / 3 - middle.z;
      if (Math.abs(out.getZ(i)) > 0.5) { assert.ok(nz * z > 0 && out.getZ(i) * z > 0); } else { assert.ok(nx * x > 0 && out.getX(i) * x > 0); }
    }
  }
});
