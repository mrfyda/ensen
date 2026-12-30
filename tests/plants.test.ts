// What grows beside the line: read from the land-use map, put where it has room, and drawn with shapes that fit.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";

import { Growth } from "../src/route/growth.ts";
import { LandUse, USES, USE_LIST } from "../src/route/land-use.ts";
import { mulberry } from "../src/route/land-things.ts";
import { kindOf, LOOKS, SHAPES } from "../src/route/plant-kinds.ts";
import { CARDS, PER_CORNER, shapeTable } from "../src/route/plant-shapes.ts";
import { landColour, seasonOf } from "../src/route/season.ts";

import type { Soil } from "../src/route/growth.ts";
import type { Use } from "../src/route/land-use.ts";
import type { Plant } from "../src/route/plant-kinds.ts";
import type { NetworkPlants } from "../schemas/types.js";

const index = JSON.parse(fs.readFileSync("network/plants.json", "utf8")) as NetworkPlants;

/** A level tile, all of one use, with a straight track along x at y = 0. */
const SOIL: Soil = {
  x: 0, y: -312, sizeM: 625, at: { x: 0, y: 0, z: 0 }, height: () => 0, cover: () => "wood", use: () => 0, row: () => null,
  far: (_, y) => Math.abs(y), apart: (_, y) => (Math.abs(y) < 20 ? Math.abs(y) : Infinity), into: () => -1e3, inTown: () => false, drowned: () => false, salt: false, sight: () => Infinity, byPlatform: () => false, byRoad: () => false, kept: () => false,
};
function grown(use: Use | "", more: Partial<Soil> = {}) {
  const growth = new Growth({ ...SOIL, use: () => USE_LIST.indexOf(use as Use) + 1, ...more }, mulberry(1));
  growth.sow();
  const all = growth.done();
  return Array.from({ length: (all?.places.length ?? 0) / 4 }, (_, i) => ({ x: all!.places[4 * i], y: -all!.places[4 * i + 2], high: all!.places[4 * i + 3], kind: kindOf(all!.looks[4 * i]) }));
}
const share = (of: { kind: Plant }[], kind: Plant) => of.filter((p) => p.kind === kind).length / of.filter((p) => !LOOKS[p.kind].low).length;

test("the game knows every letter of the land-use map, and no others", () => {
  assert.deepEqual(Object.keys(index.kinds).sort(), Object.keys(USES).sort());
});

test("a square of the map is read cell by cell, and what it leaves out is nothing", async () => {
  const cells = index.squareM / index.cellM, rows = Array(cells).fill("");
  rows[2] = "3,2vo1,e";
  const use = new LandUse({ ...index, squares: ["0_0"] }, async () => ({ id: "0_0", rows: rows.join("/"), wide: "" }));
  await use.near(0, 0, 100, 100);
  const row = (r: number) => Array.from({ length: 9 }, (_, c) => USE_LIST[use.at((c + 0.5) * index.cellM, (r + 0.5) * index.cellM) - 1] ?? "-").join("");
  assert.equal(row(2), "---vvo-e-");
  assert.equal(row(1), "---------");
  assert.equal(use.at(-5, 10), 0, "and a square there is no file of is nothing");
});

test("the outline of a wood is as large as its cells, and has a hole where another begins", async () => {
  const cells = index.squareM / index.cellM, rows = Array.from({ length: cells }, (_, r) => (r >= 4 && r < 14 ? (r >= 8 && r < 11 ? "4,4b3e3b" : "4,10b") : ""));
  const use = new LandUse({ ...index, squares: ["0_0"] }, async () => ({ id: "0_0", rows: rows.join("/"), wide: "" }));
  await use.near(0, 0, 500, 500);
  const area = (p: number[]) => p.reduce((sum, _, i) => (i % 2 ? sum : sum + p[i] * p[(i + 3) % p.length] - p[(i + 2) % p.length] * p[i + 1]), 0) / 2 / index.cellM ** 2;
  const pines = use.outlines(0, 0, 500).get("b")!.map(area).sort((a, b) => a - b);
  assert.equal(pines.length, 2);
  assert.ok(Math.abs(pines[0] + 9) < 1 && Math.abs(pines[1] - 100) < 2, pines.join());
});

test("each wood is of its own trees", () => {
  for (const [use, kind] of [["e", "eucalyptus"], ["b", "maritime"], ["u", "umbrella"], ["s", "cork"], ["H", "holm"], ["o", "olive"]] as const) assert.ok(share(grown(use), kind) > 0.75, `${use}: ${share(grown(use), kind)}`);
});

test("willows and poplars keep to the water's edge", () => {
  const all = grown("s", { into: (x) => Math.max(-12.7, 300 - x), far: () => 60, apart: () => Infinity }), wet = all.filter((p) => p.x > 288.5 && p.x < 300 && !LOOKS[p.kind].low), dry = all.filter((p) => p.x > 320 && !LOOKS[p.kind].low);
  assert.ok(wet.length > 20 && wet.every((p) => p.kind === "riverside" || p.kind === "poplar"), "at the river");
  assert.ok(dry.length > 200 && dry.every((p) => p.kind === "cork" || p.kind === "umbrella"), "and none on the hill");
});

test("no willows stand in salt water's reach", () => {
  const all = grown("l", { salt: true, into: (x) => Math.max(-12.7, 300 - x), far: () => 60, apart: () => Infinity }).filter((p) => !LOOKS[p.kind].low);
  assert.ok(all.length > 200 && all.every((p) => p.x < 288.6 || p.x > 311));
});

test("a wide river is seen from the track, but for groups of trees", () => {
  // Its bank is 40 m from the track and 3 m below it.
  const eye = 5.5, all = grown("l", { height: (_, y) => (y > 4 ? 0 : 3), sight: (_, y) => (y > 0 && y < 60 ? eye * (1 - Math.min(1, y / 45)) : Infinity) }), beside = all.filter((p) => p.y > 6 && p.y < 40), hidden = new Set(beside.filter((p) => p.high > eye * (1 - p.y / 45) + 0.01).map((p) => Math.floor(p.x / 5)));
  assert.ok(hidden.size > 8 && hidden.size < 0.45 * (625 / 5), `${hidden.size} of 125 pieces of 5 m are hidden`);
  assert.ok(beside.length > 100, "and low plants grow between them");
});

test("nothing grows on a platform, nor hangs over its edge", () => {
  const near = (x: number, y: number, m: number) => x > 100 - m && x < 300 + m && y > 5 - m && y < 12 + m, all = grown("t", { byPlatform: near }), low = all.filter((p) => LOOKS[p.kind].low);
  assert.ok(all.length > 500 && !all.some((p) => near(p.x, p.y, 0)));
  assert.ok(!low.some((p) => near(p.x, p.y, 0.4 * p.high * LOOKS[p.kind].crown[0])));
});

test("no shrub reaches over the edge of a road, no trunk stands on one, and shrubs leave a level crossing to be seen", () => {
  const near = (x: number, _: number, m: number) => x > 200 - m && x < 206 + m, all = grown("t", { byRoad: near, kept: (x, y) => Math.hypot(x - 203, y) < 20 });
  assert.ok(all.length > 500 && !all.some((p) => near(p.x, p.y, LOOKS[p.kind].low ? 0.4 * p.high * LOOKS[p.kind].crown[0] : 0.4)));
  assert.ok(!all.some((p) => LOOKS[p.kind].low && Math.hypot(p.x - 203, p.y) < 20));
});

test("oranges grow in the Algarve and apples in the north", () => {
  assert.ok(share(grown("f", { y: -280_000, far: () => 60, apart: () => Infinity }), "citrus") > 0.8);
  assert.ok(share(grown("f", { y: 100_000, far: () => 60, apart: () => Infinity }), "fruit") > 0.8);
});

test("no crown reaches over a track, and nothing grows on a road", () => {
  const all = grown("e", { cover: (x) => (x > 200 && x < 220 ? "bare" : "wood") });
  assert.ok(all.length > 3000);
  for (const { x, y, high, kind } of all) {
    assert.ok(Math.abs(y) - high * LOOKS[kind].crown[0] > 3.2, `${kind} ${high.toFixed(1)} m high at ${y.toFixed(1)}`);
    assert.ok(x <= 200 || x >= 220);
  }
});

test("a shape is a metre tall and as wide as its kind is said to be", () => {
  const { data, width, height, extents } = shapeTable("summer");
  assert.equal(height, SHAPES);
  for (let row = 0; row < height; row++) {
    const ys = Array.from({ length: 4 * CARDS }, (_, i) => data[4 * (row * width + PER_CORNER * i) + 1]), said = LOOKS[kindOf(row)].crown[0];
    assert.ok(Math.abs(Math.max(...ys) - 1) < 1e-5 && Math.min(...ys) > -0.25, `${kindOf(row)}: ${Math.min(...ys)}`);
    assert.ok(extents[row].reach < said * 1.9 && extents[row].reach > said * 0.6, `${kindOf(row)} reaches ${extents[row].reach.toFixed(2)}, said ${said}`);
  }
  assert.ok(extents.reduce((sum, e) => sum + e.views, 0) <= 256, "all pictures fit on their sheet");
});

test("the sheets of leaves have the cells that the shapes take from them", () => {
  const made = /^CELLS = \[(.*)\]/m.exec(fs.readFileSync("blender/plants/sprays.py", "utf8"))![1].split(", "), taken = /^const CELLS = \[(.*)\]/m.exec(fs.readFileSync("src/route/plant-shapes.ts", "utf8"))![1].split(", ").map((s) => s.replaceAll("\"", ""));
  const other: Record<string, string> = { barks: "bark", vines: "vine", vines2: "vine2", None: "" };
  assert.deepEqual(taken.map((name) => name.replace(/(?<!vine)2$/, "")), made.map((name) => other[name] ?? name));
});

test("the year has its seasons, and only the south is burnt in summer", () => {
  assert.deepEqual(["2026-12-28", "2027-04-10", "2027-08-10", "2027-11-08", undefined].map(seasonOf), ["winter", "spring", "summer", "autumn", "winter"]);
  const red = (y: number) => Number(/\d+/.exec(landColour("grass", "summer", 0, y))![0]);
  assert.ok(red(-150_000) > red(200_000) + 25);
});
