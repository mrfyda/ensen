// The roads near the track (roads.ts).

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { test } from "vitest";

import { unpack } from "../src/content/packed.ts";
import { RoadMesh, RoadNet } from "../src/route/roads.ts";

import type { BufferGeometry } from "three";
import type { NetworkRoads, NetworkRoadsSquare } from "../schemas/types.js";

const INDEX: NetworkRoads = { source: "", kinds: ["primary", "residential", "track"], surfaces: ["asphalt", "sett", "earth"], rails: ["guard_rail"], squares: ["0_0"] };
/** Roads as straight lines: from and to in metres, height, width, kind and pavements. */
const net = (lines: [number, number, number, number, number, number, number, number][]) => {
  const steps = (v: number[]) => v.map((n, i) => (i ? n - v[i - 1] : n)), at = (k: number) => steps(lines.flatMap((l) => [l[k] * 10, l[k + 2] * 10]));
  return new RoadNet(INDEX, { id: "0_0", roads: { corners: lines.map(() => 2), x: at(0), y: at(1), z: steps(lines.flatMap((l) => [l[4] * 100, l[4] * 100])), w: lines.map((l) => l[5] * 10), kind: lines.map((l) => l[6]), surface: lines.map(() => 0), lanes: lines.map(() => 0), sides: lines.map((l) => l[7]) } }, 10_000);
};
const AT = { x: 0, y: 0, z: 0 };
const laid = (n: RoadNet) => { const mesh = new RoadMesh(AT); n.lay(mesh, 0, 0, 625); return { g: mesh.geometry() }; };
/** Corners of a mesh as east, north and up. */
const corners = (g: BufferGeometry) => { const p = g.getAttribute("position"); return Array.from({ length: p.count }, (_, i) => [p.getX(i), -p.getZ(i), p.getY(i)]); };

test("the ground is level under a road on a slope, and its own again beside it", () => {
  const n = net([[100, 0, 100, 200, 10, 6, 1, 3]]), slope = (x: number) => 10 + (x - 100) * 0.4;
  for (const x of [96, 98, 100, 102, 104]) assert.ok(Math.abs(n.settle(x, 100, slope(x)) - 9.92) < 1e-6, `at ${x}`);
  for (const x of [80, 111, 130]) assert.equal(n.settle(x, 100, slope(x)), slope(x));
  assert.ok(n.uneven(104.5, 100, 4.9, (x, y) => n.settle(x, y, slope(x))));
  assert.ok(!net([[100, 0, 100, 200, 10, 6, 1, 3]]).uneven(104.5, 100, 4.9, (x, y) => n.settle(x, y, 10)), "level land needs no finer cells");
});

test("where a street ends at another road, neither has a kerb across the other", () => {
  const { g } = laid(net([[100, 0, 100, 200, 0, 8, 0, 3], [100, 100, 200, 100, 0, 6, 1, 3]])), high = corners(g).filter(([, , z]) => z > 0.1);
  assert.ok(high.length > 50);
  assert.equal(high.filter(([x, y]) => x > 104.1 && x < 190 && Math.abs(y - 100) < 2.9).length, 0, "on the street");
  assert.equal(high.filter(([x]) => Math.abs(x - 100) < 3.9).length, 0, "on the greater road");
  assert.ok(high.some(([x, y]) => Math.abs(x - 104) < 0.3 && Math.abs(y - 103) < 0.3), "the kerb goes up to the corner");
});

const ROOT = path.join(import.meta.dirname, ".."), json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
test("roads are as high as the rails where they cross them, in the network's own data", () => {
  const index: NetworkRoads = json("network/roads.json"), id = "-4_14";
  const roads: NetworkRoadsSquare = json(`network/roads/${id}.json`), n = new RoadNet(index, roads, 10_000), rails = json(`network/pieces/${id}.json`).sections.flatMap((s: { x: number[]; y: number[]; z: number[] }) => { const x = unpack(s.x), y = unpack(s.y), z = unpack(s.z); return x.map((v, i) => [v, y[i], z[i]]); }) as number[][];
  let seen = 0;
  for (const c of n.crossings) if (!c.foot && n.off(c.x, c.y) < 0) {
    const near = rails.reduce((a, b) => (Math.hypot(b[0] - c.x, b[1] - c.y) < Math.hypot(a[0] - c.x, a[1] - c.y) ? b : a));
    assert.ok(Math.abs(near[2] - c.z) < 0.15, `rails at ${near[2]}, the crossing at ${c.z}`);
    assert.ok(Math.abs(n.settle(c.x, c.y, -99) - c.z + 0.08) < 0.2, `the road at ${n.settle(c.x, c.y, -99)}, the crossing at ${c.z}`);
    seen++;
  }
  assert.ok(seen > 3);
});
