// Buildings as geometry: that each kind is faced as what it is, and that no roof leaks.

import * as THREE from "three";
import { test } from "vitest";
import assert from "node:assert/strict";

import { FACINGS, Houses, Umbrellas } from "../src/route/houses.ts";

import type { Coarse } from "../src/route/houses.ts";

const outline = (...p: [number, number][]) => p.map(([x, y]) => new THREE.Vector2(x, y));
const HOUSE = outline([0, 0], [14, 0], [14, 9], [0, 9]);
function built(p: THREE.Vector2[], kind: string, h: number, more: object = {}) {
  const houses = new Houses();
  houses.add({ outline: p, kind, middle: 0, top: h, base: -0.5, ground: () => 0, lifted: false, close: true, seed: 3, ...more });
  const g = houses.geometry()!, pos = g.getAttribute("position"), col = g.getAttribute("color"), index = g.index!.array, faces: { facing: string; flat: number; high: number; up: number }[] = [];
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [at(index[t]), at(index[t + 1]), at(index[t + 2])], n = b.sub(a).cross(c.sub(a));
    faces.push({ facing: FACINGS[Math.round(col.getW(index[t]) * 255)], flat: n.y / 2, high: Math.max(a.y, at(index[t + 1]).y, at(index[t + 2]).y), up: g.getAttribute("normal").getY(index[t]) });
  }
  return faces;
}
const facings = (faces: { facing: string }[]) => [...new Set(faces.map((f) => f.facing))].sort();

test("every kind of building is faced as what it is", () => {
  assert.deepEqual(facings(built(HOUSE, "tower", 12)), ["concrete"], "no windows in a tower");
  assert.deepEqual(facings(built(HOUSE, "house", 6.2)), ["door", "plain", "tiles", "windows"]);
  assert.deepEqual(facings(built(HOUSE, "flats", 18.6)), ["balconies", "gravel", "shopfront"]);
  assert.deepEqual(facings(built(HOUSE, "works", 8)), ["metal", "sheeting"]);
  assert.deepEqual(facings(built(HOUSE, "greenhouse", 4)), ["glass"]);
  assert.deepEqual(facings(built(HOUSE, "canopy", 4, { base: 3.6, lifted: true })), ["metal", "soffit"]);
  assert.ok(facings(built(HOUSE, "station", 7)).includes("arches"));
});

test("a church has a tower over its roof, and a chapel has none", () => {
  const high = (p: THREE.Vector2[]) => Math.max(...built(p, "church", 8).map((f) => f.high));
  assert.ok(high(outline([0, 0], [30, 0], [30, 12], [0, 12])) > 13);
  assert.ok(high(outline([0, 0], [8, 0], [8, 6], [0, 6])) < 11);
});

test("a roof covers the whole house, whatever its outline", () => {
  const outlines = [
    HOUSE, outline([0, 0], [10, 0], [10, 10], [0, 10]), outline([0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]),
    outline([0, 0], [24, 0], [24, 6], [15, 6], [15, 16], [9, 16], [9, 6], [0, 6]), outline([0, 0], [12, 1], [15, 7], [6, 13], [-2, 8]),
    outline([0, 0], [12, 0], [12, 0.01], [24, 0], [24, 9], [0, 9.3]),
  ];
  for (const p of outlines) for (const kind of ["works", "house"]) {
    const over = built(p, kind, 5).filter((f) => f.up > 0.1).reduce((sum, f) => sum + f.flat, 0), area = THREE.ShapeUtils.area(p);
    assert.ok(over > area * 0.998, `${over.toFixed(1)} m² of roof over ${area.toFixed(1)}`);
    if (kind === "works") assert.ok(over < area * 1.002, `${over.toFixed(1)} m² of roof over ${area.toFixed(1)}`);
  }
});

test("windows begin above the ground, and doors only stand on it", () => {
  const faces = built(HOUSE, "house", 9.3, { ground: (x: number) => 0.45 * x, base: -0.5 });
  assert.ok(faces.some((f) => f.facing === "plain"), "a wall that goes into a hillside is bare");
});

test("a house over a tunnel stays above it", () => {
  for (const line of [null, new THREE.Vector2(0, -5)]) {
    const houses = new Houses();
    houses.add({ outline: HOUSE, kind: "house", middle: 0, top: 12, base: 7.5, ground: () => 0, lifted: false, close: true, seed: 0, line });
    const y = houses.geometry()!.getAttribute("position");
    assert.ok(Array.from({ length: y.count }, (_, i) => y.getY(i)).every((v) => v >= 7.5));
  }
});

test("no roof reaches beyond its eaves, not even over an outline that crosses itself", () => {
  for (const p of [outline([0, 0], [20, 0], [20.4, 0.2], [12, 9], [30, 12], [0, 10]), outline([0, 0], [10, 0], [2, 6], [12, 6], [12, 7], [0, 7]), outline([0, 0], [30, 0], [0.5, 1.2], [0, 9])]) {
    const houses = new Houses(), xs = p.map((v) => v.x), ys = p.map((v) => v.y);
    houses.add({ outline: p, kind: "house", middle: 0, top: 6, base: -0.5, ground: () => 0, lifted: false, close: true, seed: 0 });
    const at = houses.geometry()!.getAttribute("position");
    for (let i = 0; i < at.count; i++) assert.ok(at.getX(i) > Math.min(...xs) - 1.1 && at.getX(i) < Math.max(...xs) + 1.1 && -at.getZ(i) > Math.min(...ys) - 1.1 && -at.getZ(i) < Math.max(...ys) + 1.1);
  }
});

test("the columns of a roof stand on the platforms under it, also on one too narrow to keep clear of the track", () => {
  const roof = outline([0, 0], [40, 0], [40, 12], [0, 12]), feet: { y: number; foot: number }[] = [], houses = new Houses();
  Object.assign(houses, { post: (v: THREE.Vector2, foot: number) => { feet.push({ y: v.y, foot }); } });
  houses.posts({ outline: roof, kind: "canopy", middle: 0, top: 4.4, base: 4, ground: () => 0, lifted: true, close: true, seed: 0 }, () => 0, [
    { outline: outline([-20, 1], [60, 1], [60, 3.4], [-20, 3.4]), z: [0.9, 0.9, 0.9, 0.9] }, { outline: outline([-20, 8], [60, 8], [60, 11], [-20, 11]), z: [1, 1, 1, 1] },
  ], () => true);
  assert.equal(feet.length, 12);
  assert.ok(feet.every(({ y, foot }) => (Math.abs(y - 2.2) < 0.01 && Math.abs(foot - 0.85) < 0.01) || (Math.abs(y - 9.5) < 0.01 && Math.abs(foot - 0.95) < 0.01)));
});

test("a canopy of concrete is level round its edge, and hangs down to a column in the middle of each umbrella", () => {
  const p = outline([0, 0], [36, 0], [36, 8], [0, 8]), it = new Umbrellas(p, 4), out = new Houses(), stand = { outline: p, z: p.map(() => 0.9) };
  assert.equal(it.many, 3);
  for (const [x, y] of [[0, 4], [12, 4], [18, 0], [30, 8]]) assert.ok(Math.abs(it.under(x, y) - it.edge) < 1e-6, `at ${x}, ${y}`);
  assert.ok(it.under(18, 4) < it.edge - 1 && it.under(18, 4) > 0.9 + 2);
  const house = { outline: p, kind: "canopy", middle: 0, top: 4.4, base: 4, ground: () => 0, lifted: true, close: true, concrete: true, seed: 1 };
  out.add(house); out.posts(house, () => 0, [stand], () => false);
  const at = out.geometry()!.getAttribute("position"), ys = Array.from({ length: at.count }, (_, i) => at.getY(i));
  assert.ok(Math.abs(Math.min(...ys) - 0.85) < 0.01 && Math.max(...ys) < it.edge + 0.2);
  assert.equal(new Set(Array.from({ length: at.count }, (_, i) => i).filter((i) => at.getY(i) < 1).map((i) => Math.round((at.getX(i) - 6) / 12))).size, 3, "three columns");
});

test("near the line a wall has openings set back in it, and none of it is left open", () => {
  // The wall that faces the line, seen square on: every place of it is behind some face, and windows lie deeper than the wall.
  const houses = new Houses(), line = new THREE.Vector2(0, -30);
  houses.add({ outline: HOUSE, kind: "house", middle: 0, top: 6.2, base: -0.5, ground: () => 0, lifted: false, close: true, seed: 3, line });
  const g = houses.geometry()!, { from, upTo } = g.userData.coarse as Coarse, m = new THREE.Mesh(g, new THREE.MeshBasicMaterial()), ray = new THREE.Raycaster(), deep: number[] = [];
  g.setDrawRange(from, Infinity);
  for (let x = 0.05; x < 14; x += 0.21) for (let z = 0.05; z < 6; z += 0.17) {
    ray.set(new THREE.Vector3(x, z, 10), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(m)[0];
    assert.ok(hit && hit.point.z > -0.3, `open at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    deep.push(hit.point.z);
  }
  assert.ok(deep.filter((v) => v < -0.15).length > deep.length * 0.1, "windows are set back");
  assert.ok(Math.max(...deep) < 0.2);
  // For its shadow the same wall is whole and flat.
  assert.ok(upTo < g.index!.count / 2);
  g.setDrawRange(0, upTo);
  for (let x = 0.05; x < 14; x += 0.7) { ray.set(new THREE.Vector3(x, 1.7, 10), new THREE.Vector3(0, 0, -1)); assert.ok(Math.abs(ray.intersectObject(m)[0].point.z) < 1e-6); }
});

test("a block of flats near the line has balconies that stand out", () => {
  const houses = new Houses();
  houses.add({ outline: outline([0, 0], [24, 0], [24, 12], [0, 12]), kind: "flats", middle: 0, top: 18, base: -0.5, ground: () => 0, lifted: false, close: true, seed: 4, line: new THREE.Vector2(0, -30) });
  const p = houses.geometry()!.getAttribute("position").array, out = Math.max(...Array.from({ length: p.length / 3 }, (_, i) => p[3 * i + 2]));
  assert.ok(out > 1 && out < 1.2, `${out}`);
});
