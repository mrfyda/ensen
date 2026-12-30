// What stands on the land, as geometry. How it looks needs a browser; how high it is does not.

import { test } from "vitest";
import assert from "node:assert/strict";

import { USE_LIST } from "../src/route/land-use.ts";
import { RASTER, RISES, SquareThings, useProof } from "../src/route/land-things.ts";
import { FIRST, ROW } from "../src/route/plant-kinds.ts";

import type { BufferGeometry } from "three";
import type { Scenery, SceneryThings } from "../schemas/types.js";

const KINDS = {
  cellM: 10_000, coverKinds: ["vineyard"], roadKinds: ["residential"], leafKinds: ["any"],
  buildingKinds: ["house", "flats", "tower", "canopy", "station"],
} as unknown as Scenery;
const NO_RAILS = { all: [], near: () => false, inTheWay: () => false, ceiling: () => Infinity, apart: () => Infinity, floor: () => -Infinity };
const AT = { x: 0, y: 0, z: 0 };
/** 10 m by 10 m, 100 m in from the corner of the square. */
const square = (kind: string, h: number, more: object = {}): SceneryThings => ({
  id: "0_0", buildings: { corners: [4], x: [1000, 100, 0, -100], y: [1000, 0, 100, 0], h: [h], kind: [KINDS.buildingKinds.indexOf(kind)], from: [0], ...more },
});
const heights = (g: BufferGeometry | null) => Array.from({ length: g!.getAttribute("position").count }, (_, i) => g!.getAttribute("position").getY(i));
const built = (things: SceneryThings, slope: number) => new SquareThings(KINDS, "0_0", null, things, 625).houses("0_0", AT, (x) => 20 + slope * (x - 105), NO_RAILS, () => true);

test("a house on a slope is as high as mapped over the ground under its middle", () => {
  const walls = heights(built(square("tower", 70), 0.4));
  assert.ok(Math.abs(Math.max(...walls) - 27) < 1e-4);
  assert.ok(Math.min(...walls) < 18, "and stands on the ground at its foot");
});

test("a house in a steep hillside is not buried on its uphill side", () => {
  assert.ok(Math.max(...heights(built(square("tower", 30), 1))) >= 26);
});

test("what does not stand on the ground is as thick as it says, from its underside up, and stands on columns", () => {
  const z = heights(built(square("tower", 40, { base: [[0, 500]] }), 0.4)), thing = z.filter((v) => v > 49.9);
  assert.deepEqual([Math.min(...thing), Math.max(...thing)], [50, 54]);
  assert.ok(Math.min(...z) < 21, `its columns end at ${Math.min(...z)}`);
});

test("a building that reaches over the edge of its square is drawn all the same", () => {
  // Its first corner is 5 m west of the square.
  const things = new SquareThings(KINDS, "0_0", null, square("station", 70, { x: [-50, 100, 0, -100] }), 625);
  assert.ok(things.houses("0_0", AT, () => 20, NO_RAILS, () => true));
});

const RAILS = { ...NO_RAILS, all: Array.from({ length: 41 }, (_, i) => ({ x: 5 * i, y: 130, z: 20, open: true, deck: false })) };

test("a station has its name on the side towards the track and on both ends, as the timetable spells it", () => {
  const boards = new SquareThings(KINDS, "0_0", null, { ...square("station", 70, { name: [[0, 0]] }), names: ["Tua"] }, 625).names("0_0", AT, () => 20, RAILS, (name) => name.toUpperCase());
  assert.deepEqual(boards.map((b) => [b.text, Math.round(b.x), Math.round(b.y)]).sort(), [["TUA", 100, 105], ["TUA", 105, 110], ["TUA", 110, 105]]);
  assert.ok(boards.every((b) => b.z > 26 && b.z < 27 && b.bandM! < 10));
});

test("a place under a platform's roof knows how high that is", () => {
  const things = new SquareThings(KINDS, "0_0", null, square("canopy", 5, { base: [[0, 245]] }), 625);
  assert.deepEqual([things.roofOver(105, 105), things.roofOver(120, 105)], [24.5, null]);
});

test("a roof over a platform is high enough to stand under, whatever the map says", () => {
  const things = new SquareThings(KINDS, "0_0", null, square("canopy", 5, { base: [[0, 245]] }), 625);
  things.overPlatforms([{ outline: [90, 101, 130, 101, 130, 104, 90, 104], z: [23, 23, 23, 23] }]);
  assert.ok(Math.abs(things.roofOver(105, 105)! - 25.9) < 1e-6);
});

test("vines stand in rows that keep level along a slope", () => {
  const raster = new Uint8ClampedArray(4 * RASTER * RASTER), slope = 0.4, rise = RISES.indexOf(0.8);
  for (let i = 0; i < raster.length; i += 4) raster.set([1, rise, 0, 255], i);
  const { places, looks } = new SquareThings(KINDS, "0_0", null, { id: "0_0" }, 625).plants(0, 0, 625, AT, (x) => slope * x, raster, () => 50, null, () => Infinity)!;
  const vines = Array.from({ length: places.length / 4 }, (_, i) => i).filter((i) => looks[4 * i] === FIRST.vine), rows = vines.filter((i) => looks[4 * i + 3] === ROW);
  assert.ok(vines.length > 10_000 && rows.length > 0.15 * vines.length && rows.length < 0.3 * vines.length, `${rows.length} of ${vines.length} are rows for whoever is far off`);
  for (const i of vines) {
    const level = (slope * places[4 * i]) / 0.8;
    assert.ok(Math.abs(level - Math.floor(level) - 0.5) < 1e-3, "in the middle between two terraces");
    assert.ok([64, 192].includes(looks[4 * i + 1]), "and along it, not up it");
  }
});

test("the edge between two kinds of ground is not taken for a third", () => {
  const raster = new Uint8ClampedArray([1, 0, 3, 255, 3, 0, 27, 255, 2, 0, 15, 255, 200, 0, 255, 255, 100, 0, 128, 255]);
  SquareThings.settle(raster);
  assert.deepEqual([0, 4, 8, 12, 16].map((i) => raster[i]), [1, 3, 0, 200, 0]);
  // Nor on the land-use map, however much of a pixel each of them has.
  const read = (red: number, blue: number) => { const it = new Uint8ClampedArray(4); SquareThings.addUse(it, new Uint8ClampedArray([red, 0, blue, 255]), 1); return it[2]; };
  for (let a = 0; a <= USE_LIST.length; a++) for (let b = 0; b < a; b++) for (let f = 0; f <= 1; f += 1 / 64) {
    const kind = read(...[10 * a, 10 * b].map((v, i) => [v, useProof([a, b][i])]).reduce((p, q) => p.map((v, k) => Math.round(v * (1 - f) + q[k] * f))) as [number, number]);
    assert.ok([0, a, b].includes(kind), `${f} of the way from ${a} to ${b} is read as ${kind}`);
  }
});

test("a town at the water has a quay, and a hillside has none", () => {
  const water = { corners: [4], x: [0, 1000, 0, -1000], y: [0, 0, 6000, 0], level: [0] };
  const row = (n: number) => ({ id: "0_0", buildings: { corners: Array(n).fill(4), x: Array.from({ length: n }, (_, i) => (i ? [0, 80, 0, -80] : [1200, 80, 0, -80])).flat(), y: Array.from({ length: n }, (_, i) => (i ? [-60, 0, 80, 0] : [1000, 0, 80, 0])).flat(), h: Array(n).fill(60), kind: Array(n).fill(0), from: Array(n).fill(0) } });
  const square = (n: number) => new SquareThings(KINDS, "0_0", { water } as never, row(n), 625), spans = (ground: (x: number) => number, n: number) => square(n).spans(0, 0, 625, AT, ground, NO_RAILS).roads;
  const flat = (x: number) => Math.max(-3, Math.min(2, x - 101)), quay = spans(flat, 90)!;
  assert.ok(Math.abs(Math.max(...heights(quay)) - 2.04) < 1e-4);
  assert.equal(spans(flat, 1), null, "one house is no town");
  assert.deepEqual([98, 102, 104, 106].map((x) => square(90).onQuay(x, 130, flat, NO_RAILS)), [true, true, true, false], "and nothing grows on it");
  assert.equal(spans((x) => 0.3 * (x - 100), 90), null);
});

test("a narrow strip of land in the sea is a pier of stone, and a wide one is land", () => {
  // The sea from 0 to 600 m either way, with land from 200 m on that is so wide and comes out of the north.
  const filled = (wideM: number) => {
    const w = 10 * wideM, water = { corners: [8], x: [0, 6000, 0, -4000 + w, 0, -w, 0, -2000], y: [0, 0, 6000, 0, -4000, 0, 4000, 0], level: [0], sea: [0] }, out: { style: string; at: number[][] }[] = [];
    let at: number[][] = [];
    const ctx = { canvas: { width: 625, height: 625 }, fillStyle: "", strokeStyle: "", lineWidth: 0, beginPath() { at = []; }, moveTo(x: number, y: number) { at.push([x, 625 - y]); }, lineTo(x: number, y: number) { at.push([x, 625 - y]); }, closePath() {}, stroke() {}, fill() { out.push({ style: this.fillStyle, at }); } };
    new SquareThings({ ...KINDS, coverKinds: ["vineyard", "rock"] } as Scenery, "0_0", { water } as never, { id: "0_0" }, 625).mark(ctx as never, 0, 0, 625, () => 2);
    return out.find((f) => f.style.startsWith("rgb(2,"))!.at;
  };
  const pier = filled(20);
  assert.ok(pier.length > 100 && pier.every(([x, y]) => x > 199 && x < 221 && y > 190), JSON.stringify(pier.slice(0, 6)));
  assert.ok(Math.min(...pier.map(([, y]) => y)) < 215 && Math.max(...pier.map(([, y]) => y)) > 590, "from its head to where it comes ashore");
  assert.equal(filled(100).length, 0);
});
