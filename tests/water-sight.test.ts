// Whether water can be seen: over flat land, behind a hill, and out of the view.

import { test } from "vitest";
import assert from "node:assert/strict";
import * as THREE from "three";

import { SquareThings } from "../src/route/land-things.ts";
import { LIE_CELLS, lieOf, WaterSight } from "../src/route/water-sight.ts";

import type { Scenery } from "../schemas/types.js";

const KINDS = { cellM: 10_000, coverKinds: [], roadKinds: [], leafKinds: [], buildingKinds: ["house"] } as unknown as Scenery, TILE_M = 625, LEVEL_M = 40;
/** A river from south to north, 30 m wide, 500 m east of the corner of its tile. */
const river = new SquareThings(KINDS, "0_0", { water: { corners: [4], level: [LEVEL_M * 10], x: [5000, 300, 0, -300], y: [0, 0, 20_000, 0] } } as never, null, TILE_M);
const waterIn = (x: number) => river.waterIn(x, 0, TILE_M, LIE_CELLS.tile);

/** A camera 3 m over the ground at 50 m east, turned from the east to the left by some degrees. */
function view(turn: number, x = 50): [THREE.Vector3, THREE.Frustum] {
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 1, 14_000);
  camera.position.set(x, 53, -300); camera.rotation.set(0, THREE.MathUtils.degToRad(turn - 90), 0); camera.updateMatrixWorld();
  return [camera.position, new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))];
}
const NOSE = { x: 0, y: 0, z: 0 }, sightOver = (ground: (x: number, y: number) => number) => {
  const sight = new WaterSight(TILE_M, 10_000);
  sight.set("tile", 0, 0, lieOf(0, 0, TILE_M, LIE_CELLS.tile, waterIn(0), ground));
  return sight;
};
const flat = (x: number) => (x > 495 && x < 535 ? 38 : 50);

test("the cells of a tile that a river runs through are known, and how high it stands", () => {
  const cells = waterIn(0), n = LIE_CELLS.tile;
  assert.deepEqual([...new Set(cells.map(([k]) => k % n))].sort(), [12, 13]);
  assert.equal(cells.length, 2 * n);
  assert.ok(cells.every(([, level]) => level === LEVEL_M));
  assert.deepEqual(waterIn(TILE_M), []);
});

test("a river is seen from a bank over it, not behind a hill, and not by who looks away", () => {
  const slope = (x: number) => Math.min(50, 50 - (x - 100) * 0.03);
  assert.ok(sightOver((x) => Math.min(slope(x), flat(x))).seen(LEVEL_M, ...view(0), NOSE));
  assert.ok(!sightOver((x) => (x > 200 && x < 350 ? 90 : flat(x))).seen(LEVEL_M, ...view(0), NOSE));
  assert.ok(!sightOver((x) => Math.min(slope(x), flat(x))).seen(LEVEL_M, ...view(180), NOSE));
});

test("what was not seen from one place is looked for again from another, and with another height nothing is", () => {
  const sight = sightOver((x) => (x > 200 && x < 350 ? 90 : flat(x)));
  assert.ok(!sight.seen(LEVEL_M, ...view(0), NOSE));
  assert.ok(sight.seen(LEVEL_M, ...view(0, 480), NOSE));
  assert.ok(!sight.seen(LEVEL_M + 10, ...view(0, 480), NOSE));
});

test("a hill narrower than what a ray is allowed for hides nothing, nor does land that is not known", () => {
  assert.ok(sightOver((x) => (x > 200 && x < 215 ? 90 : 39)).seen(LEVEL_M, ...view(0), NOSE));
  const sight = new WaterSight(TILE_M, 10_000);
  sight.set("square", 0, 0, lieOf(0, 0, 10_000, LIE_CELLS.square, river.waterIn(0, 0, 10_000, LIE_CELLS.square), () => 30));
  assert.ok(sight.seen(LEVEL_M, ...view(0), NOSE));
  sight.set("square", 0, 0, null);
  assert.ok(!sight.seen(LEVEL_M, ...view(0), NOSE));
});
