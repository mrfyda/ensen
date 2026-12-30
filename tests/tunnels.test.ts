// What is inside a tunnel and how dark it is there, on small made-up track.

import { test } from "vitest";
import assert from "node:assert/strict";

import { Alignment, straightTrack } from "../src/route/alignment.ts";
import { createOverheadLine } from "../src/route/overhead-line.ts";
import { frontOf } from "../src/route/tunnel-fronts.ts";
import { lineTunnel } from "../src/route/tunnel-lining.ts";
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
