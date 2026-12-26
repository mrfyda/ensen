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
const heights = (...of: (BufferGeometry | null)[]) => of.flatMap((g) => (g ? Array.from({ length: g.getAttribute("position").count }, (_, i) => g.getAttribute("position").getY(i)) : []));
const built = (things: SceneryThings, slope: number) => new SquareThings(KINDS, "0_0", null, things, 625).houses("0_0", AT, (x) => 20 + slope * (x - 105), NO_RAILS);

test("a house on a slope is as high as mapped over the ground under its middle", () => {
  const { walls } = built(square("house", 70), 0.4);
  assert.ok(Math.abs(Math.max(...heights(walls)) - 27) < 1e-4);
  assert.ok(Math.min(...heights(walls)) < 18, "and stands on the ground at its foot");
});

test("a house in a steep hillside is not buried on its uphill side", () => {
  assert.ok(Math.max(...heights(built(square("house", 30), 1).walls)) >= 26);
});

test("what does not stand on the ground is as thick as it says, from its underside up", () => {
  const { walls } = built(square("tower", 40, { base: [[0, 500]] }), 0.4);
  assert.deepEqual([Math.min(...heights(walls)), Math.max(...heights(walls))], [50, 54]);
});
