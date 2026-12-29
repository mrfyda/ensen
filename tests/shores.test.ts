// The edge of water: where the map has it, and how the ground goes under it.

import { test } from "vitest";
import assert from "node:assert/strict";

import { SquareThings } from "../src/route/land-things.ts";
import { tileMesh } from "../src/route/land-mesh.ts";
import { REACH_M, SHORE_PX, Shore } from "../src/route/shores.ts";

import type { Scenery } from "../schemas/types.js";

const KINDS = { cellM: 10_000, coverKinds: [], roadKinds: [], leafKinds: [], buildingKinds: ["house"] } as unknown as Scenery, TILE_M = 625, LEVEL_M = 40;
const NO_RAILS = { all: [], near: () => false, inTheWay: () => false, ceiling: () => Infinity, apart: () => Infinity, floor: () => -Infinity };
/** A river from north to south, 100 m wide, in as many pieces as there are heights. Each ends where the next begins. */
const river = (west: number, ends: number[]) => ({
  corners: Array(ends.length - 1).fill(4), level: Array(ends.length - 1).fill(LEVEL_M * 10),
  x: ends.slice(1).flatMap((_, i) => (i ? [0, 1000, 0, -1000] : [west * 10, 1000, 0, -1000])),
  y: ends.slice(1).flatMap((to, i) => { const high = (to - ends[i]) * 10; return [i ? 0 : ends[0] * 10, 0, high, 0]; }),
});
/** The survey's cells are wider than any bank: the ground falls 6 m in 5. */
const surveyed = (x: number) => (x < 295 ? 45 : x > 300 && x < 400 ? 39 : x < 300 ? 45 - 1.2 * (x - 295) : 45);
const shoreOf = (water: object, x = 0, y = 0) => new SquareThings(KINDS, "0_0", { water } as never, null, TILE_M).shore(x, y, TILE_M, surveyed, NO_RAILS)!;

test("the edge of water is where the map has it", () => {
  const shore = shoreOf(river(300, [0, 2000]));
  for (const [x, into] of [[300, 0], [304, 4], [292, -8], [396, 4], [350, REACH_M], [200, -REACH_M]]) assert.ok(Math.abs(shore.into(x, 300) - into) < 0.6, `${x}: ${shore.into(x, 300)}`);
});

test("a river in two pieces has no edge between them", () => {
  const shore = shoreOf(river(300, [0, 250, 2000]));
  for (const y of [240, 249, 250.5, 260]) assert.ok(shore.into(350, y) > REACH_M - 0.1, `${y}`);
});

test("a river goes on where the map's square ends", () => {
  const shore = shoreOf(river(300, [0, 2000]));
  for (const y of [-1, 0, 0.3, 2]) assert.ok(shore.into(350, y) > REACH_M - 0.1, `${y}`);
});

test("ground goes under at the edge, slowly, and is as surveyed further off", () => {
  const shore = shoreOf(river(300, [0, 2000])), at = (x: number) => shore.settle(x, 300, surveyed(x));
  assert.ok(at(299) < LEVEL_M + 0.1 && at(301) < LEVEL_M && at(301) > LEVEL_M - 0.4);
  assert.deepEqual([at(290), at(350)], [45, 39]);
  for (let x = 288; x < 312; x += 0.5) assert.ok(at(x) - at(x + 0.5) < 0.9, `a step of ${at(x) - at(x + 0.5)} m at ${x}`);
});

test("two tiles agree about the ground where they meet", () => {
  const water = river(610, [0, 2000]), [west, east] = [shoreOf(water), shoreOf(water, TILE_M)];
  for (let y = 5; y < 620; y += 37) assert.ok(Math.abs(west.settle(TILE_M, y, 41) - east.settle(TILE_M, y, 41)) < 0.02);
});

test("a quay has no slope before it", () => {
  const n = 90, houses = { id: "0_0", buildings: { corners: Array(n).fill(4), x: Array.from({ length: n }, (_, i) => (i ? [0, 80, 0, -80] : [4200, 80, 0, -80])).flat(), y: Array.from({ length: n }, (_, i) => (i ? [-40, 0, 80, 0] : [0, 0, 80, 0])).flat(), h: Array(n).fill(60), kind: Array(n).fill(0), from: Array(n).fill(0) } };
  const town = (x: number) => (x > 300 && x < 400 ? 39 : 42), shore = new SquareThings(KINDS, "0_0", { water: river(300, [0, 2000]) } as never, houses as never, TILE_M).shore(0, 0, TILE_M, town, NO_RAILS)!;
  assert.equal(shore.settle(402, 200, town(402)), 42);
  assert.ok(shore.into(398, 200) > REACH_M - 0.1);
});

test("the ground of a tile with water has no gap where its cells are split", () => {
  const land = { at: (x: number, y: number) => shore.settle(x, y, surveyed(x)), square: () => null }, shore = shoreOf(river(300, [0, 2000]));
  const g = tileMesh(land, { x: 0, y: 0, z: 0 }, TILE_M, null, shore), p = g.getAttribute("position"), index = g.getIndex()!;
  let area = 0;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k));
    area += ((p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getX(c) - p.getX(a)) * (p.getZ(b) - p.getZ(a))) / 2;
  }
  assert.ok(Math.abs(Math.abs(area) - TILE_M * TILE_M) < 1, `${area}`);
});

test("the picture of a tile takes in a pixel of the next on every side", () => {
  const shore = new Shore(0, 0, TILE_M), n = SHORE_PX + 2;
  shore.fill((each) => { for (const [a, b] of [[[0, 0], [300, 0]], [[300, 0], [300, 700]], [[300, 700], [0, 700]], [[0, 700], [0, 0]]]) each(a[0], a[1], b[0], b[1]); });
  shore.edge(300, 0, 300, 700, 0);
  const picture = shore.picture(), at = (x: number) => (picture[300 * n + 1 + Math.floor((x / TILE_M) * SHORE_PX)] - 128) / 10;
  assert.equal(picture.length, n * n);
  assert.ok(Math.abs(at(297) - 3) < 0.6 && Math.abs(at(303) + 3) < 0.6);
});
