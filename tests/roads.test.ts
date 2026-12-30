// The roads near the track (roads.ts) and what stands where they cross it (level-crossings.ts).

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
const net = (lines: [number, number, number, number, number, number, number, number][], more: Partial<NetworkRoadsSquare> = {}) => {
  const steps = (v: number[]) => v.map((n, i) => (i ? n - v[i - 1] : n)), at = (k: number) => steps(lines.flatMap((l) => [l[k] * 10, l[k + 2] * 10]));
  return new RoadNet(INDEX, { id: "0_0", roads: { corners: lines.map(() => 2), x: at(0), y: at(1), z: steps(lines.flatMap((l) => [l[4] * 100, l[4] * 100])), w: lines.map((l) => l[5] * 10), kind: lines.map((l) => l[6]), surface: lines.map(() => 0), lanes: lines.map(() => 0), sides: lines.map((l) => l[7]) }, ...more }, 10_000);
};
const AT = { x: 0, y: 0, z: 0 }, flat = () => 0;
const laid = (n: RoadNet) => { const mesh = new RoadMesh(AT), gates = n.lay(mesh, 0, 0, 625, flat, () => true, (_, y) => Math.abs(y - 100)); return { g: mesh.geometry(), gates }; };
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

test("a crossing leaves the rails free, has its arms beside the road, and only half of it is barred by half barriers", () => {
  const n = net([[100, 0, 100, 200, 5, 6, 1, 0]], { crossings: [{ x: 1000, y: 1000, z: 500, turn: 900, rail: 0, gaugeMm: 1668, w: 60, surface: 0, barrier: 1, light: true }] }), { g, gates } = laid(n);
  // The track runs east; between and beside its rails lies only what is no higher than they are.
  for (const [x, y, z] of corners(g)) if (Math.abs(y - 100) < 1.6 && Math.abs(x - 100) < 20) assert.ok(z < 5.01, `${x} ${y} ${z}`);
  assert.equal(gates.length, 1);
  const [{ arms, lamps }] = gates;
  assert.equal(arms.length, 2); assert.equal(lamps.length, 4);
  for (const a of arms) {
    const end = a.x + Math.cos(a.turn) * a.long;
    assert.ok(Math.abs(a.x - 100) > 3.2 && Math.abs(a.y - 100) > 3, "stands off the road and the track");
    assert.ok(Math.abs(end - 100) < 0.5, "reaches its middle");
    // Who comes from the south keeps to the right, which is east.
    assert.ok((a.y < 100) === (a.x > 100));
  }
});

test("a barrier stands on the pavement and not on the ground under it", () => {
  const n = net([[100, 0, 100, 200, 5, 6, 1, 3]], { crossings: [{ x: 1000, y: 1000, z: 500, turn: 900, rail: 0, gaugeMm: 1668, w: 60, surface: 0, barrier: 1, light: true }] });
  assert.equal(n.top(100, 50), 5); assert.ok(Math.abs(n.top(104, 50)! - 5.14) < 1e-9); assert.equal(n.top(106, 50), null);
  for (const a of laid(n).gates[0].arms) assert.ok(Math.abs(a.z - 6.08) < 1e-6, `${a.z}`);
});

test("where the track climbs, the road that crosses it leans as it does, and is level across again further off", () => {
  const n = net([[100, 80, 100, 100, 5, 6, 1, 0], [100, 100, 100, 200, 5, 6, 1, 0]], { crossings: [{ x: 1000, y: 1000, z: 500, turn: 900, rail: 0, climb: 20, gaugeMm: 1668, w: 60, surface: 0 }] });
  for (const x of [97.2, 100, 102.8]) assert.ok(Math.abs(n.settle(x, 100, 0) + 0.08 - (5 + (x - 100) * 0.02)) < 0.005, `at ${x}: ${n.settle(x, 100, 0)}`);
  assert.ok(Math.abs(n.settle(102.8, 170, 0) - 4.92) < 0.02);
  for (const [x, y, z] of corners(laid(n).g)) if (Math.abs(y - 100) < 1.7 && Math.abs(x - 100) < 3 && z > 4.8) assert.ok(Math.abs(z - (5 + (x - 100) * 0.02)) < 0.05, `${x} ${y} ${z}`);
});

test("no scrap of a kerb is left between a track and a street that ends beside it", () => {
  const { g } = laid(net([[100, 0, 100, 200, 5, 6, 1, 3], [102.9, 106, 200, 106, 5, 6, 0, 0]], { crossings: [{ x: 1000, y: 1000, z: 500, turn: 900, rail: 0, gaugeMm: 1668, w: 60, surface: 0 }] }));
  const high = corners(g).filter(([x, , z]) => x > 103 && x < 104.7 && z > 5.1 && z < 5.2);
  assert.ok(high.some(([, y]) => y < 98) && high.some(([, y]) => y > 109), "it goes on beyond both");
  assert.equal(high.filter(([, y]) => y > 101 && y < 103).length, 0);
});

test("a crossing that the map has nothing at has a cross, and no arms", () => {
  const { g, gates } = laid(net([[100, 0, 100, 200, 5, 3, 1, 0]], { crossings: [{ x: 1000, y: 1000, z: 500, turn: 900, rail: 0, gaugeMm: 1668, w: 30, surface: 0 }] }));
  assert.equal(gates.length, 0);
  assert.ok(corners(g).some(([, , z]) => z > 2), "its cross");
});

/** The height of the middle of the road that is nearest to a place. */
const heightAt = (n: RoadNet, x: number, y: number) => n.within(x - 1, y - 1, x + 1, y + 1).flatMap((w) => Array.from(w.x).slice(1).map((_, k) => {
  const dx = w.x[k + 1] - w.x[k], dy = w.y[k + 1] - w.y[k], f = Math.max(0, Math.min(1, ((x - w.x[k]) * dx + (y - w.y[k]) * dy) / (dx * dx + dy * dy)));
  return { off: Math.hypot(w.x[k] + f * dx - x, w.y[k] + f * dy - y), z: w.z[k] + f * (w.z[k + 1] - w.z[k]) };
})).reduce((a, b) => (b.off < a.off ? b : a)).z;
const ROOT = path.join(import.meta.dirname, ".."), json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
test("roads are as high as the rails where they cross them, in the network's own data", () => {
  const index: NetworkRoads = json("network/roads.json"), id = "-4_14";
  const roads: NetworkRoadsSquare = json(`network/roads/${id}.json`), n = new RoadNet(index, roads, 10_000), rails = json(`network/pieces/${id}.json`).sections.flatMap((s: { x: number[]; y: number[]; z: number[] }) => { const x = unpack(s.x), y = unpack(s.y), z = unpack(s.z); return x.map((v, i) => [v, y[i], z[i]]); }) as number[][];
  let seen = 0;
  for (const c of n.crossings) if (!c.foot && n.on(c.x, c.y, -1, 1)) {
    const near = rails.reduce((a, b) => (Math.hypot(b[0] - c.x, b[1] - c.y) < Math.hypot(a[0] - c.x, a[1] - c.y) ? b : a)), along = (near[0] - c.x) * Math.cos(c.rail) + (near[1] - c.y) * Math.sin(c.rail);
    assert.ok(Math.abs(near[2] - c.z - along * c.climb) < 0.03, `rails at ${near[2]}, the crossing at ${c.z}`);
    for (const m of [-1.6, 0, 1.6]) { const z = heightAt(n, c.x + m * Math.cos(c.turn), c.y + m * Math.sin(c.turn)), rail = c.z + m * Math.cos(c.turn - c.rail) * c.climb; assert.ok(Math.abs(z - rail) < 0.04, `${m} m from the middle the road is at ${z}, the rails at ${rail}`); }
    seen++;
  }
  assert.ok(seen > 3);
});
