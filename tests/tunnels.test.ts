// What is inside a tunnel and how dark it is there, on small made-up track.

import * as THREE from "three";
import { test } from "vitest";
import assert from "node:assert/strict";

import { Alignment, straightTrack } from "../src/route/alignment.ts";
import { createOverheadLine } from "../src/route/overhead-line.ts";
import { frontOf } from "../src/route/tunnel-fronts.ts";
import { tileMesh } from "../src/route/land-mesh.ts";
import { TunnelBook } from "../src/route/tunnel-book.ts";
import { lampsGive, lineTunnel } from "../src/route/tunnel-lining.ts";
import { Tunnels } from "../src/route/tunnels.ts";
import type { Bore } from "../src/route/tunnels.ts";

const same = (v: number) => Array.from({ length: 11 }, () => v);
const bore = (from: number, to: number, over: Partial<Bore> = {}): Bore =>
  ({ kind: "arch", from, to, opens: [true, true], wired: true, left: same(0), right: same(0), z: same(0), roof: same(6.3), ...over });
const plan = { ...straightTrack(1000), pathWires: [[0, 499, 25000]] };
const line = new Alignment(plan), centre = { x: 0, y: 0, z: 0 };

test("it is dark deep inside, not at the mouths, and not beside or above", () => {
  const t = new Tunnels(line, [bore(200, 600)]);
  assert.deepEqual([t.dark(199, 0, 0), t.dark(200, 0, 0)], [0, 0]);
  assert.ok(t.dark(210, 0, 0) > 0.5 && t.dark(400, 0, 0) > 0.999);
  assert.deepEqual([t.dark(400, 5, 0), t.dark(400, 0, 7)], [0, 0]);
});

test("what reaches down into a tunnel is cut off at its roof, and the rest of it stays", () => {
  // A wall across the tunnel in one piece: 40 m wide, and from 3 m to 13 m over the rails. Our path starts at x = -500.
  const t = new Tunnels(line, [bore(200, 600, { kind: "box" })]), wall = new THREE.PlaneGeometry(40, 10).rotateY(Math.PI / 2).translate(-100, 8, 0), g = t.clear(wall, centre), p = g.getAttribute("position"), index = g.index!.array;
  let area = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, index[i + k]));
    area += b.sub(a).cross(c.sub(a)).length() / 2;
    for (const k of [0, 1, 2]) assert.ok(Math.abs(p.getZ(index[i + k])) > 2.59 || p.getY(index[i + k]) > 6.29, "nothing hangs in the tunnel");
  }
  assert.ok(area <= 400 - 5.2 * 3.3 + 0.01 && area > 400 - 6.8 * 4.1, `${area.toFixed(0)} m² of 400 are left`);
  assert.equal(g.getAttribute("uv").count, p.count);
});

test("a bore that runs into another has no mouth there, but the light of its own", () => {
  const main = bore(200, 600), side = bore(200, 300, { left: same(9), right: same(9), opens: [true, false] }), t = new Tunnels(line, [main, side]);
  assert.deepEqual(t.mouths.map((m) => [m.bore === main, m.s]), [[true, 200], [true, 600], [false, 200]]);
  assert.ok(t.dark(299, 9, 0) > 0.99 && t.dark(201, 9, 0) < 0.2);
});

test("a train and its wires fit inside", () => {
  for (const kind of ["arch", "box", "slab"] as const) {
    const t = new Tunnels(line, [bore(200, 600, { kind })]), a = t.across(t.bores[0], 400);
    for (const off of [-1.7, 0, 1.7]) assert.ok(Tunnels.ceiling(kind, a, off) > 4.3, `${kind} ${off}`);
    assert.ok(Tunnels.ceiling(kind, a, 0) > 5.5 + 0.35);
  }
});

test("lining and front stay inside the bore's length and leave no way in for the ground", () => {
  const t = new Tunnels(line, [bore(200, 600)]), look = { walls: "ashlar", vault: "ashlar", front: "stone" } as const, lining = lineTunnel(t, t.bores[0], look, centre, 2.6).linings.get("ashlar")!;
  lining.computeBoundingBox();
  assert.ok(Math.abs(lining.boundingBox!.min.x - (200 - 500)) < 0.1 && Math.abs(lining.boundingBox!.max.x - (600 - 500)) < 0.1);
  for (const m of t.mouths) {
    const front = frontOf(line, m, look, centre, { ground: () => 0, free: () => true }, t.mouths).wall.geometry()!;
    front.computeBoundingBox();
    const { min, max } = front.boundingBox!, { beside, top } = Tunnels.front(m);
    assert.ok(max.y >= top - 0.01 && max.z - min.z >= m.right - m.left + 2 * beside - 0.01);
    assert.ok(m.out < 0 ? min.x < m.s - 500 : max.x > m.s - 500, "stands out of the hill, not into it");
  }
});

test("in a tunnel the wires hang from the roof, and no mast stands", () => {
  const t = new Tunnels(line, [bore(200, 600)]), { rows, build } = createOverheadLine(line, plan, t, 5.4, 0);
  const inside = rows.filter((r) => r.s > 200 && r.s < 600);
  assert.ok(inside.length > 10 && inside.every((r) => r.met.every((m) => m.bore)));
  const { frame } = build(210, 590, centre), g = frame.geometry();
  g.computeBoundingBox();
  assert.ok(g.boundingBox!.min.y > 5 && g.boundingBox!.max.y <= 6.31, `${g.boundingBox!.min.y} to ${g.boundingBox!.max.y}`);
});

test("our track is under cover in a tunnel and near its mouths, but not beside another track's", () => {
  const over = (...b: Bore[]) => new Tunnels(line, b).underCover(190, 0, 40);
  assert.equal(new Tunnels(line, [bore(200, 600)]).underCover(400, 0, 40), 1);
  assert.equal(over(bore(200, 600)), 0.75);
  assert.equal(over(bore(200, 600, { left: same(12), right: same(12) })), 0);
});

test("where one tunnel goes on from another there is no mouth, and no daylight", () => {
  const t = new Tunnels(line, [bore(200, 400), bore(400, 600), bore(400, 600, { left: same(9), right: same(9), opens: [true, true] })]);
  assert.deepEqual(t.mouths.map((m) => [m.s, m.left < 1]), [[200, true], [600, true], [400, false], [600, false]]);
  assert.ok(t.dark(400, 0, 0) > 0.99 && t.dark(401, 9, 0) < 0.2);
  assert.ok(t.opens(t.bores[0], 0) && !t.opens(t.bores[0], 1));
});

test("a tunnel that goes on as a covered way has a mouth for the hill over it, but no daylight", () => {
  const t = new Tunnels(line, [bore(200, 400), bore(400, 460, { kind: "slab", opens: [false, true] })]);
  assert.deepEqual(t.mouths.map((m) => [m.s, m.day[0] < m.day[1]]), [[200, true], [400, false], [460, true]]);
  assert.ok(t.dark(400, 0, 0) > 0.99);
});

test("a tunnel has refuges in its walls, lamps where it is told to, and a face for every corner that looks into it", () => {
  const t = new Tunnels(line, [bore(200, 600)]), look = { walls: "ashlar", vault: "brick", front: "stone", lamps: "white" } as const, { linings, glass } = lineTunnel(t, t.bores[0], look, centre, 2.6);
  const walls = linings.get("ashlar")!, p = walls.getAttribute("position"), n = walls.getAttribute("normal"), dark = walls.getAttribute("dark"), index = walls.index!.array, deep = [3.4, -3.4].map((side) => Array.from({ length: p.count }, (_, i) => i).filter((i) => Math.abs(p.getZ(i) - side) < 0.01 && p.getY(i) > 0.5 && p.getY(i) < 2).length);
  assert.ok(deep.every((v) => v >= 6), `niches on both sides: ${deep}`);
  assert.equal(glass.length, 80);
  assert.ok(linings.get("brick")!.getAttribute("position").count > 500 && dark.count === p.count);
  for (let k = 0; k < index.length; k += 3) {
    const at = [0, 1, 2].map((j) => [p.getX(index[k + j]), p.getY(index[k + j]), p.getZ(index[k + j])]), [u, v] = [1, 2].map((j) => at[j].map((c, i) => c - at[0][i])), face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...face) > 1e-3) assert.ok(face[0] * n.getX(index[k]) + face[1] * n.getY(index[k]) + face[2] * n.getZ(index[k]) > 0, `a face at ${at[0]} is seen from behind`);
  }
  assert.ok(lampsGive(look, 5, 2.6, 2.6) > 0 && lampsGive({ ...look, lamps: "sodium" }, 5, 2.6, 2.6) < 0 && lampsGive({ ...look, lamps: undefined }, 5, 2.6, 2.6) === 0);
});

test("only a tunnel through a hill is taken for an old one, but what a photograph shows holds for all", () => {
  const looks = { walls: "ashlar", vault: "brick", front: "stone" } as const, book = new TunnelBook({ source: "", tunnels: [{ x: [0], y: [0], how: "assumed", ...looks }, { x: [500], y: [0], how: "photograph", ...looks }] });
  assert.deepEqual([["arch", 10], ["box", 10], ["box", 510], ["arch", 250]].map(([kind, x]) => book.at(kind as "arch", x as number, 0).walls), ["ashlar", "concrete", "ashlar", "concrete"]);
});

test("where the land drops away beside a tunnel none of it goes through the bore", () => {
  const track = new Alignment(straightTrack(700)), t = new Tunnels(track, [bore(700, 1000, { opens: [false, false] })]), half = 312.5;
  // Its rail lies in the middle of a tile; the hill ends just outside its right wall.
  const at = (_: number, y: number) => (y > -3.5 ? 7.4 : -1), near = [130, 215] as [number, number];
  const g = tileMesh({ at, square: () => null }, { x: 100, y: -half, z: 0 }, 625, { line: track, tunnels: t, ceiling: (_, y) => (y > -3.5 ? Infinity : -0.5), floor: () => -Infinity, apart: () => Infinity, points: near }), a = g.getAttribute("position").array, index = g.index!.array;
  let inside = 0;
  for (let k = 0; k < index.length; k += 3) for (const [f, h] of [[1 / 3, 1 / 3], [0.5, 0.25], [0.25, 0.5]]) {
    const v = [0, 1, 2].map((c) => a[3 * index[k] + c] * (1 - f - h) + a[3 * index[k + 1] + c] * f + a[3 * index[k + 2] + c] * h), { s, off } = track.locate(v[0] + 100, -v[2] - half);
    if (s > 702 && s < 998 && Math.abs(off) < 2.5 && v[1] > -0.6 && v[1] < Tunnels.ceiling("arch", t.across(t.bores[0], s), off) - 0.1) inside++;
  }
  assert.equal(inside, 0);
});
