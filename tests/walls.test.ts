// Walls, and the ground they hold: feet that reach the ground on both sides, and banks without gaps.

import { test } from "vitest";
import assert from "node:assert/strict";

import { tileMesh } from "../src/route/land-mesh.ts";
import { SquareThings } from "../src/route/land-things.ts";
import { Tunnels } from "../src/route/tunnels.ts";
import { Walls } from "../src/route/walls.ts";

import type { BufferGeometry } from "three";
import type { Scenery } from "../schemas/types.js";
import type { Alignment } from "../src/route/alignment.ts";

const AT = { x: 0, y: 0, z: 0 }, KINDS = { cellM: 10_000, coverKinds: [], roadKinds: [], leafKinds: [], buildingKinds: ["house"], wallKinds: ["wall", "retaining_wall"] } as unknown as Scenery;
const NO_RAILS = { all: [], near: () => false, inTheWay: () => false, ceiling: () => Infinity, apart: () => Infinity, floor: () => -Infinity };
const heights = (g: BufferGeometry) => { const a = g.getAttribute("position").array; return Array.from({ length: a.length / 3 }, (_, i) => a[3 * i + 1]); };

test("a wall's faces look outwards", () => {
  const walls = new Walls(AT);
  walls.add({ points: [0, 0, 10, 0], foot: [0, 0], top: [2, 2], kind: "wall", paint: 1 });
  const g = walls.geometry()!, p = g.getAttribute("position"), n = g.getAttribute("normal"), index = g.index!.array;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]], u = [0, 1, 2].map((k) => p.getComponent(b, k) - p.getComponent(a, k)), v = [0, 1, 2].map((k) => p.getComponent(c, k) - p.getComponent(a, k));
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    assert.ok(face[0] * n.getX(a) + face[1] * n.getY(a) + face[2] * n.getZ(a) > 0, `triangle ${i / 3}`);
  }
});

test("a wall that holds land back is as high as that land, and any other stands on it", () => {
  const step = (x: number) => (x < 100 ? 0 : 4), wall = (kind: number) => {
    const things = new SquareThings(KINDS, "0_0", null, { id: "0_0", walls: { corners: [2], x: [1000, 0], y: [1000, 500], h: [20], kind: [kind] } } as never, 625), { stone } = things.spans(0, 0, 625, AT, step, NO_RAILS);
    return heights(stone!);
  };
  assert.ok(Math.abs(Math.max(...wall(1)) - 4.3) < 0.01, `${Math.max(...wall(1))}`);
  assert.ok(Math.abs(Math.max(...wall(0)) - 6) < 0.01);
  for (const kind of [0, 1]) assert.ok(Math.min(...wall(kind)) < 0, "its foot is under the lower ground");
});

test("a bank by the track is rough, and joins the smoother ground round it", () => {
  // Track along the middle of a tile, and a slope of 1 in 1.2 beside it.
  const at = (_: number, y: number) => Math.max(0, Math.min(20, (y - 318) / 1.2)), rails = 312.5, line = { along: [0, 625], points: [0, rails, 625, rails], locate: () => ({ off: 99 }) } as unknown as Alignment;
  const dig = { line, tunnels: new Tunnels(line, []), ceiling: () => Infinity, floor: () => -Infinity, apart: (_: number, y: number) => Math.abs(y - rails), points: [0, 1] as [number, number] };
  const g = tileMesh({ at, square: () => null }, AT, 625, dig), p = g.getAttribute("position").array, index = g.index!.array, edges = new Map<string, number>();
  const name = (i: number) => [0, 1, 2].map((k) => p[3 * i + k].toFixed(3)).join();
  let rough = 0;
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 1] - at(p[i], -p[i + 2])) > 0.2 && p[i + 1] > -5) rough++;
  assert.ok(rough > 200, `${rough} places stand out`);
  for (let t = 0; t < index.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const key = [name(index[t + a]), name(index[t + b])].sort().join(" "); edges.set(key, (edges.get(key) ?? 0) + 1); }
  // An edge with ground on one side only lies on that of a larger cell: as straight as it.
  const open = [...edges].filter(([, n]) => n === 1).map(([k]) => k.split(" ").map((v) => v.split(",").map(Number))).filter(([a, b]) => [a, b].every(([x, z, y]) => x > 1 && x < 624 && -y > 1 && -y < 624 && z > -5));
  const wide = 625 / 32, off = open.flatMap((e) => e).filter(([x, z, y]) => {
    const u = x / wide, v = -y / wide, onX = Math.abs(u - Math.round(u)) < 1e-3, [i, j] = [Math.floor(u + 1e-6), Math.floor(v + 1e-6)];
    const along = onX ? at(0, j * wide) + (v - j) * (at(0, (j + 1) * wide) - at(0, j * wide)) : at(0, Math.round(v) * wide);
    return Math.abs(along - z) > 0.01 && i >= 0;
  });
  assert.ok(open.length > 0);
  assert.equal(off.length, 0, `${off.length} corners stand off the ground beside them`);
});

test("a wall ends before a tunnel's mouth", () => {
  const rails = { ...NO_RAILS, all: Array.from({ length: 41 }, (_, i) => ({ x: 105, y: 50 + 5 * i, z: 0, open: i < 20, deck: false })) };
  const things = new SquareThings(KINDS, "0_0", null, { id: "0_0", walls: { corners: [2], x: [1100, 0], y: [1000, 500], h: [20], kind: [0] } } as never, 625), p = things.spans(0, 0, 625, AT, () => 0, rails).stone!.getAttribute("position").array;
  assert.ok(Array.from({ length: p.length / 3 }, (_, i) => -p[3 * i + 2]).every((y) => y < 139));
});

test("a wall through two tiles is built in both, each to where the other goes on", () => {
  const things = new SquareThings(KINDS, "0_0", null, { id: "0_0", walls: { corners: [2], x: [5000, 2500], y: [1000, 0], h: [20], kind: [0] } } as never, 625), east = (x: number) => { const p = things.spans(x, 0, 625, AT, () => 0, NO_RAILS).stone!.getAttribute("position").array; return Array.from({ length: p.length / 3 }, (_, i) => p[3 * i]); };
  const [a, b] = [east(0), east(625)];
  assert.ok(Math.abs(Math.min(...a) - 500) < 0.1 && Math.abs(Math.max(...b) - 750) < 0.1);
  assert.ok(Math.max(...a) >= Math.min(...b) - 0.1 && Math.max(...a) < 629, `${Math.max(...a)} and ${Math.min(...b)}`);
});
