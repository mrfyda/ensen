// What stands on the land, as geometry. How it looks needs a browser; how high it is does not.

import { test } from "vitest";
import assert from "node:assert/strict";

import { SquareThings } from "../src/route/land-things.ts";

import type { BufferGeometry } from "three";
import type { Scenery, SceneryThings } from "../schemas/types.js";

const KINDS = {
  cellM: 10_000, coverKinds: ["vineyard"], roadKinds: ["residential"], leafKinds: ["any"],
  buildingKinds: ["house", "flats", "tower", "canopy", "station"],
} as unknown as Scenery;
const NO_RAILS = { all: [], near: () => false, inTheWay: () => false, ceiling: () => Infinity };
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

test("what does not stand on the ground is as thick as it says, from its underside up", () => {
  const z = heights(built(square("tower", 40, { base: [[0, 500]] }), 0.4));
  assert.deepEqual([Math.min(...z), Math.max(...z)], [50, 54]);
});

const RAILS = { ...NO_RAILS, all: Array.from({ length: 41 }, (_, i) => ({ x: 5 * i, y: 130, z: 20, open: true })) };

test("a station has its name on the side towards the track and on both ends, as the timetable spells it", () => {
  const boards = new SquareThings(KINDS, "0_0", null, { ...square("station", 70, { name: [[0, 0]] }), names: ["Tua"] }, 625).names("0_0", AT, () => 20, RAILS, (name) => name.toUpperCase());
  assert.deepEqual(boards.map((b) => [b.text, Math.round(b.x), Math.round(b.y)]).sort(), [["TUA", 100, 105], ["TUA", 105, 110], ["TUA", 110, 105]]);
  assert.ok(boards.every((b) => b.z > 26 && b.z < 27 && b.bandM! < 10));
});

test("a place under a platform's roof knows how high that is", () => {
  const things = new SquareThings(KINDS, "0_0", null, square("canopy", 5, { base: [[0, 245]] }), 625);
  assert.deepEqual([things.roofOver(105, 105), things.roofOver(120, 105)], [24.5, null]);
});
