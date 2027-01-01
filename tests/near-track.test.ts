// The world made of the network's pieces while driving, on a small made-up railway:
// what must be the same whichever part of the line is asked for first, and what must
// not be in a train's way.
//
// Our track runs 6 km due east at 50 m, over two squares of the grid. A second one, wired
// like ours, runs 4 m to its left, and a metre-gauge one 9 m to its right. All three go
// through a hill from 2500 to 3100 m.

import { test } from "vitest";
import assert from "node:assert/strict";

import { Tunnels } from "../src/route/tunnels.ts";
import { createOverheadLine } from "../src/route/overhead-line.ts";
import { NearTrack } from "../src/route/near-track.ts";
import { Alignment } from "../src/route/alignment.ts";
import { inside, platformParts, roomFor, sideOf } from "../src/route/platform-forms.ts";
import { settledBy } from "../src/route/land-mesh.ts";
import { SquareThings } from "../src/route/land-things.ts";
import { boreId, railsIn, WorldBuilder } from "../src/route/world-builder.ts";

import type { NetworkPiece, RailwayNetwork } from "../schemas/types.js";

type Section = NonNullable<NetworkPiece["sections"]>[number];

function pack(metres: number[]): number[] {
  const mm = metres.map((v) => Math.round(v * 1000)), steps = mm.map((v, i) => (i ? v - mm[i - 1] : v));
  return steps.map((v, i) => (i > 1 ? v - steps[i - 1] : v));
}
const NORTH = 1000, RAIL = 50, CELL = 3000, HILL = [2500, 3100];
function track(id: number, from: number, to: number, north: number, more: Partial<Section> = {}): Section {
  const n = (to - from) / 5, x = Array.from({ length: n + 1 }, (_, i) => from + i * 5), dark = [Math.max(0, HILL[0] - from), Math.min(to, HILL[1]) - from];
  return { id, joints: [id * 10, id * 10 + 1], x: pack(x), y: pack(x.map(() => north)), z: pack(x.map(() => RAIL)), kind: "running", wires: [[0, 25000]], ...(dark[1] > dark[0] ? { tunnels: [dark] } : {}), ...more };
}
const box = (stop: string, from: number, to: number, south: number, north: number, section: number) => ({
  stop, x: pack([from, to, to, from, from]), y: pack([south, south, north, north, south]), z: pack([50.9, 50.9, 50.9, 50.9, 50.9]), aboveRailM: 0.9, edges: [{ section, from, to, side: "right" as const }],
});
const PIECES: Record<string, NetworkPiece> = {
  "0_0": {
    id: "0_0", lines: [], sections: [track(1, 0, 3000, NORTH), track(2, 0, 3000, NORTH + 4), track(3, 0, 3000, NORTH - 9, { gaugeMm: 1000, wires: undefined })],
    // Between ours and the metre-gauge track, mapped half a metre too near to both.
    platforms: [box("a", 400, 520, NORTH - 7.7, NORTH - 1.3, 1)],
    crossings: [{ section: 1, at: 1500, for: "road", has: ["barrier", "bell"] }], signals: [{ section: 1, at: 1000, facing: 1, shows: ["main"] }, { section: 1, at: 2700, facing: 1 }],
  },
  "1_0": { id: "1_0", lines: [], sections: [track(4, 3000, 6000, NORTH), track(5, 3000, 6000, NORTH + 4), track(6, 3000, 6000, NORTH - 9, { gaugeMm: 1000, wires: undefined })] },
};
const INDEX = {
  source: { data: "made up", licence: "", url: "", asOf: "", tool: "", heights: [{ credit: "", licence: "" }], timetable: "" }, grid: "EPSG:3763", cellM: CELL,
  pieces: [{ id: "0_0", first: 1, sections: 3 }, { id: "1_0", first: 4, sections: 3 }], stops: [{ id: "a", name: "Alfa" }],
} as RailwayNetwork;
const east = Array.from({ length: 1201 }, (_, i) => i * 5);
const RUN = { path: east.flatMap((x) => [x, NORTH]), pathZ: east.map(() => RAIL), railed: [0, 1200], fit: [[0, 0], [1000, 1000]], sections: [{ id: 1, from: 0, to: 3000 }, { id: 4, from: 3000, to: 6000 }] };
/** A hill 30 m high over the tunnel, and the plain at the foot of the ballast. */
const hill = (x: number) => (x > HILL[0] && x < HILL[1] ? RAIL + 30 : RAIL - 0.85);
const railway = () => new NearTrack(RUN, INDEX, async (id) => PIECES[id], (stop) => stop, { at: hill, near: async () => {} });

test("every track near ours is there, to its own gauge", async () => {
  const s = await railway().stretch(0, 2000);
  assert.equal(s.gaugeM, 1.668);
  assert.deepEqual(s.tracks.map((t) => [t.gaugeM, t.points[1] - NORTH, !!t.wires]).sort((a, b) => Number(a[0]) - Number(b[0])), [[1, -9, false], [1.668, 4, true]]);
});

test("a track lies on what photos of its line show, and one with no name on what ours does", async () => {
  const named = (line: number, more: Partial<Section>): NetworkPiece => ({ ...PIECES["0_0"], lines: ["Linha do Douro", "Linha de Cascais", "Linha do Norte"], sections: [track(1, 0, 3000, NORTH, { line, ...more }), track(2, 0, 3000, NORTH + 4), track(3, 0, 3000, NORTH - 9, { line: 2 })] });
  const beds = async (piece: NetworkPiece) => { const s = await new NearTrack(RUN, INDEX, async (id) => (id === "0_0" ? piece : PIECES[id]), (v) => v, { at: hill, near: async () => {} }).stretch(0, 1000); return [s.bed, ...s.tracks.map((t) => t.bed)].map((b) => `${b.timber ? "timber" : "concrete"}${b.brown ? ", brown" : ""}`); };
  assert.deepEqual(await beds(named(0, { wires: undefined })), ["timber", "timber", "concrete"], "the Douro without wires");
  assert.deepEqual(await beds(named(0, {})), ["concrete", "concrete", "concrete"], "and with them");
  assert.deepEqual(await beds(named(1, {})), ["concrete, brown", "concrete, brown", "concrete"]);
});

test("a platform is brought to where the trains of each track want its edge", async () => {
  const { platforms: [p] } = await railway().stretch(0, 2000), north = p.outline.filter((_, i) => i % 2).map((y) => y - NORTH);
  assert.equal(p.edges.length, 2);
  assert.ok(Math.abs(Math.max(...north) + 1.78) < 1e-6, "1.78 m from the middle of broad gauge");
  assert.ok(Math.abs(Math.min(...north) + 9 - 1.5) < 1e-6, "1.5 m from the middle of metre gauge");
  assert.ok(p.z.every((z) => Math.abs(z - RAIL - 0.9) < 1e-6));
});

test("an island mapped as two halves has its yellow strips on it, each beside its own track, and so has one with a stairwell", async () => {
  // Ours and a track 7.6 m to its left, with an island 4 m wide between them; its outline is 0.4 m out, as they are.
  const half = (south: number, north: number): NonNullable<NetworkPiece["platforms"]>[number] => ({ ...box("a", 400, 520, NORTH + south, NORTH + north, 1) });
  const well = { ...half(0, 0), x: pack([400, 520, 520, 480, 480, 440, 440, 400, 400]), y: pack([1.4, 1.4, 6.2, 6.2, 1.9, 1.9, 6.2, 6.2, 1.4].map((v) => NORTH + v)), z: pack(new Array(9).fill(50.9)) };
  for (const platforms of [[half(1.4, 3.8), half(3.8, 6.2)], [half(3.8, 6.2), half(1.4, 3.8)], [half(1.4, 6.2)], [well]]) {
    const piece = { ...PIECES["0_0"], platforms, sections: [track(1, 0, 3000, NORTH), track(2, 0, 3000, NORTH + 7.6)] }, near = new NearTrack(RUN, INDEX, async (id) => (id === "0_0" ? piece : PIECES[id]), (v) => v, { at: hill, near: async () => {} });
    const s = await near.stretch(0, 1000), strips: number[] = [];
    for (const p of s.platforms) for (const { points: e } of p.edges) {
      const right = sideOf(e, p.outline);
      for (const [from, to] of roomFor(e, right, 1.1, s.platforms.map((q) => q.outline))) for (let i = from; i < to; i++) strips.push(e[2 * i + 1] - NORTH - right * Math.sign(e[2 * i + 2] - e[2 * i]) * 0.82);
    }
    const beside = (north: number) => strips.filter((v) => Math.abs(v - north) < 0.01).length;
    assert.ok(beside(1.78 + 0.82) > 15, "beside ours");
    assert.ok(platforms[0] === well || beside(7.6 - 1.78 - 0.82) > 25, "beside the other");
    assert.ok(strips.every((v) => v > 2.5 && v < 5.1), `and nowhere else: ${[...new Set(strips.map((v) => v.toFixed(2)))]}`);
  }
});

test("a tunnel is the same whole tunnel from whichever side it is come upon", async () => {
  const one = railway(), two = railway(), before = (await one.stretch(0, 1000)).tunnels, after = (await two.stretch(5000, 6000)).tunnels;
  assert.deepEqual([before, after], [[], []], "neither end can see it");
  const from = (await one.stretch(1500, 2000)).tunnels, back = (await two.stretch(3400, 4000)).tunnels;          // each sees one mouth of it
  assert.deepEqual(from, back);
  assert.ok(from.every((b) => Math.abs(b.from - HILL[0]) <= 5 && Math.abs(b.to - HILL[1]) <= 5 && b.opens.every(Boolean)));
  assert.ok(from.some((b) => b.left[0] < 0.1 && b.right[0] > -0.1), "one of them is ours");
});

test("a tunnel that one worker comes upon is made by any other that is asked for it", async () => {
  const worker = () => new WorldBuilder({ index: INDEX, scenery: null, piece: async (id) => PIECES[id], ground: async () => null!, things: async () => null! }, { track: RUN, names: {}, sleeperSpacingM: 0.6, wireM: 5.5 }, null);
  const near = await worker().make({ what: "length", id: 11 });
  assert.ok(near.what === "length" && near.tunnels.length);
  for (const bore of near.tunnels) {
    const made = await worker().make({ what: "tunnel", id: boreId(bore) });
    assert.ok(made.what === "tunnel" && made.parts.some((p) => p.surface.endsWith("lining")));
  }
});

test("a tunnel goes round the platforms in it, and minds none that only reaches into its mouth", async () => {
  // Ours and a track 14 m to its left, each in a tunnel of its own where nothing else is.
  const stretch = (...platforms: NonNullable<NetworkPiece["platforms"]>) => {
    const pieces: Record<string, NetworkPiece> = { "0_0": { id: "0_0", lines: [], platforms, sections: [track(1, 0, 3000, NORTH), track(2, 0, 3000, NORTH + 14)] }, "1_0": { id: "1_0", lines: [], sections: [track(4, 3000, 6000, NORTH), track(5, 3000, 6000, NORTH + 14)] } };
    return new NearTrack(RUN, INDEX, async (id) => pieces[id], (v) => v, { at: hill, near: async () => {} }).stretch(2000, 4000);
  };
  const alone = (await stretch()).tunnels;
  assert.equal(alone.length, 2);

  const island = await stretch(box("a", 2700, 2850, NORTH + 1.4, NORTH + 12.6, 1)), [hall] = island.tunnels, t = new Tunnels(island.line, island.tunnels);
  assert.deepEqual([island.tunnels.length, hall.stop, hall.opens], [1, [2700, 2850], [true, true]]);
  assert.ok(Math.max(...hall.left) < -13.9 && Math.min(...hall.right) > -0.1, "over both tracks from end to end");
  assert.ok(t.hall(island.platforms[0]));

  const beside = await stretch(box("a", 2700, 2850, NORTH - 6, NORTH - 1.4, 1)), ours = beside.tunnels.find((b) => b.stop)!, a = new Tunnels(beside.line, [ours]).across(ours, 2775);
  assert.equal(beside.tunnels.length, 2, "the other track keeps its own");
  assert.ok(a.right > 5.99 && a.right < 6.1 && Math.abs(a.left + 2.6) < 0.1, `its wall is behind the platform: ${a.left} to ${a.right}`);

  const mouth = await stretch(box("a", 2380, 2520, NORTH + 1.4, NORTH + 12.6, 1));
  assert.deepEqual(mouth.tunnels, alone);
  assert.ok(!new Tunnels(mouth.line, mouth.tunnels).hall(mouth.platforms[0]));
});

test("wires go on over the seam between two stretches from the same masts", async () => {
  const net = railway(), rows = [];
  for (const [from, to] of [[0, 2000], [2000, 4000]]) {
    const s = await net.stretch(from, to), o = createOverheadLine(s.line, s, new Tunnels(s.line, s.tunnels), 5.5, 0, [from, to]);
    rows.push(o.rows.find((r) => Math.abs(r.s - 2000) < 0.01));
  }
  assert.ok(rows[0] && rows[1]);
  assert.equal(rows[0].stagger, rows[1].stagger);
  assert.deepEqual(rows[0].met.map((m) => m.off.toFixed(3)), rows[1].met.map((m) => m.off.toFixed(3)));
});

test("past the buffers there is still a world, with no rails of ours in it", async () => {
  const short = { ...RUN, railed: [0, 700], sections: [{ id: 1, from: 0, to: 3500 }] }, net = new NearTrack(short, INDEX, async (id) => PIECES[id], (stop) => stop, { at: hill, near: async () => {} });
  const s = await net.stretch(5000, 6000);
  assert.ok(s.railed[1] < s.railed[0] && !s.pathWires?.length);
  assert.equal(s.tracks.length, 3, "only the others, and what was ours is one of them no more");
});

test("signals and level crossings stand where they are mapped, and no post in a tunnel", async () => {
  const net = railway(), { signals, crossings } = await net.stretch(0, 2000);
  assert.deepEqual(signals.map((v) => [Math.round(v.s), v.light]), [[1000, true]]);
  assert.deepEqual(crossings.map((v) => [Math.round(v.s), v.road, v.barrier, v.light]), [[1500, true, true, false]]);
  assert.deepEqual((await net.stretch(2000, 4000)).signals, []);
});

test("no ground is in a train's way, through the hill and out again", async () => {
  // The survey as it comes: one square, a height every 12 m, that knows nothing of the tunnel.
  const n = 257, z: number[] = [], over = (x: number) => Math.round(hill(x) * 10), step = CELL / (n - 1), blocks: number[][] = [];
  const split = (depth: number, x: number, y: number, size: number) => {
    if (depth < 5) { const h = size / 2; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) split(depth + 1, x + i * h, y + j * h, h); return; }
    blocks.push(Array.from({ length: 81 }, (_, k) => over(x + (k % 9) * step)));
  };
  split(0, 0, 0, CELL);
  const at = (b: number[], r: number, c: number) => (r < 0 || c < 0 ? 0 : b[r * 9 + c]);
  blocks.forEach((b, i) => { for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) z.push(r || c ? at(b, r, c) - at(b, r, c - 1) - at(b, r - 1, c) + at(b, r - 1, c - 1) : b[0] - (i ? blocks[i - 1][0] : 0)); });
  const tree = (depth: number): string => (depth < 5 ? `1${tree(depth + 1).repeat(4)}` : "0");
  const builder = new WorldBuilder({
    index: INDEX, piece: async (id) => PIECES[id], ground: async (id) => ({ id, tree: tree(0), z }), things: async (id) => ({ id }),
    scenery: { cellM: CELL, coverKinds: [], buildingKinds: [], roadKinds: [], wallKinds: [], leafKinds: [], pieces: [{ id: "0_0", things: false }] } as never,
  }, { track: RUN, names: {}, sleeperSpacingM: 0.6, wireM: 5.5 }, null);
  for (const id of ["3_1", "4_1"]) {                                                      // 1875 to 3125 m, with both mouths
    const made = await builder.make({ what: "tile", id });
    assert.ok(made.what === "tile");
    const p = made.ground.getAttribute("position"), index = made.ground.index!;
    let covered = 0;
    for (let t = 0; t < index.count; t += 3) {
      const v: number[][] = [0, 1, 2].map((k) => { const i = index.getX(t + k); return [p.getX(i) + made.centre.x, made.centre.y - p.getZ(i) - NORTH, p.getY(i) + made.centre.z - RAIL]; });
      for (let i = 0; i <= 12; i++) for (let j = 0; i + j <= 12; j++) {
        const [x, off, high]: number[] = [0, 1, 2].map((k) => v[0][k] + (i / 12) * (v[1][k] - v[0][k]) + (j / 12) * (v[2][k] - v[0][k]));
        if (x > 3000 || Math.abs(off) > 1.6) continue;
        assert.ok(high < -0.2 || high > 4.3, `ground ${high.toFixed(1)} m above the rail at ${x.toFixed(0)} m`);
        if (high > 20) covered++;
      }
    }
    if (id === "4_1") assert.ok(covered > 100, "and the hill is over it");
  }
});

const only = (platforms: NonNullable<NetworkPiece["platforms"]>, sections: Section[], roofs?: number[][]) =>
  new NearTrack(RUN, INDEX, async (id) => (id === "0_0" ? { ...PIECES["0_0"], platforms, sections } : PIECES[id]), (v) => v, { at: hill, near: async () => {}, ...(roofs && { roofs: () => roofs }) }).stretch(0, 1000);

test("a platform mapped too far from the track that trains stop on comes up to it", async () => {
  const { platforms: [p] } = await only([box("a", 400, 520, NORTH + 3.4, NORTH + 7, 1)], [track(1, 0, 3000, NORTH)]);
  assert.equal(p.edges.length, 1);
  assert.ok(p.edges[0].points.every((v, i) => i % 2 === 0 || Math.abs(v - NORTH - 1.78) < 1e-6));
});

test("a platform mapped across our track keeps to the side that most of it is on, and one across a siding covers that", async () => {
  // It begins 2 m to the left of the track and ends up to 8 m to its right.
  const askew = { ...box("a", 400, 600, 0, 0, 1), x: pack([400, 600, 600, 400, 400]), y: pack([2, -1, -8, -4, 2].map((v) => NORTH + v)) }, ours = await only([askew], [track(1, 0, 3000, NORTH)]);
  assert.ok(ours.platforms[0].outline.every((v, i) => i % 2 === 0 || v < NORTH - 1.7), `${Math.max(...ours.platforms[0].outline.filter((_, i) => i % 2)) - NORTH}`);
  const built = await only([box("a", 400, 600, NORTH + 1.4, NORTH + 9, 1)], [track(1, 0, 3000, NORTH), track(2, 0, 3000, NORTH + 5.5, { kind: "siding" })]);
  assert.ok(built.laid.every(({ x, y }) => y < NORTH + 1 || x <= 400 || x >= 600));
  assert.equal(built.tracks.length, 2, "it goes on at both ends");
});

test("a platform is as wide as the roof over it", async () => {
  const roof = [440, NORTH + 1.5, 480, NORTH + 1.5, 480, NORTH + 6.5, 440, NORTH + 6.5], { platforms } = await only([box("a", 400, 520, NORTH + 1.4, NORTH + 3, 1)], [track(1, 0, 3000, NORTH)], [roof]);
  assert.equal(platforms.length, 2);
  assert.ok(Math.abs(Math.max(...platforms[1].outline.filter((_, i) => i % 2)) - NORTH - 6.5) < 1e-6);
  assert.ok(platforms[1].z.every((z) => Math.abs(z - RAIL - 0.9) < 1e-6));
});

test("track above ours has ground under it, held by a wall where that was dug away for ours", () => {
  // Ours at 50 m, and one 9 m to its left and 4 m higher, on land that is level with that one.
  const laid = [NORTH, NORTH + 9].flatMap((y, k) => Array.from({ length: 41 }, (_, i) => ({ x: 400 + 5 * i, y, z: RAIL + 4 * k, open: true, deck: false }))), rails = railsIn(laid), lies = (x: number, y: number) => settledBy(rails, x, y, RAIL + 3.15);
  assert.ok(Math.abs(lies(500, NORTH + 9) - (RAIL + 3.15)) < 1e-6, "under the one above");
  assert.ok(lies(500, NORTH + 1.5) < RAIL - 0.8, "and none in the way of ours");
  for (const y of [3, 4, 5]) assert.ok(lies(500, NORTH + y) < RAIL - 0.7, `and none heaped against the wall, ${y} m from ours`);
  const things = new SquareThings({ cellM: 10_000, coverKinds: [], roadKinds: [], leafKinds: [], buildingKinds: ["house"], wallKinds: [] } as never, "0_0", null, null, 625);
  const g = things.spans(0, 625, 625, { x: 0, y: 625, z: 0 }, lies, rails).stone!, p = g.getAttribute("position").array, north = Array.from({ length: p.length / 3 }, (_, i) => 625 - p[3 * i + 2] - NORTH), high = Array.from({ length: p.length / 3 }, (_, i) => p[3 * i + 1]);
  assert.ok(Math.min(...north) > 2 && Math.max(...north) < 7, `${Math.min(...north)} to ${Math.max(...north)}`);
  assert.ok(Math.max(...high) > RAIL + 3.15 && Math.min(...high) < RAIL);
});

test("under track on a bridge there is no bank", () => {
  const rails = railsIn(Array.from({ length: 41 }, (_, i) => ({ x: 400 + 5 * i, y: NORTH, z: RAIL, open: true, deck: true })));
  assert.equal(settledBy(rails, 500, NORTH, RAIL - 5), RAIL - 5);
});

test("a platform that goes round the end of a track on a curve is drawn where it is, and nowhere over the track", () => {
  // A curve of 250 m radius, and a place so far along it and to its right.
  const RADIUS_M = 250, on = (s: number, off: number) => [(RADIUS_M - off) * Math.sin(s / RADIUS_M), RADIUS_M - (RADIUS_M - off) * Math.cos(s / RADIUS_M)], along = (from: number, to: number, off: number) => Array.from({ length: Math.abs(to - from) / 4 + 1 }, (_, i) => on(from + 4 * i * Math.sign(to - from), off)).flat();
  const line = new Alignment({ path: along(0, 400, 0), pathZ: Array.from({ length: 101 }, () => 10), fit: [[0, 0], [1, 1]], ground: { rowM: 10, across: [], z: [] } });
  // And one side of it goes on as a fin: out and back on one line.
  const outline = [...along(100, 200, 6), ...along(200, 240, 1.82), ...along(240, 108, 1.8), ...along(108, 200, -1.8), ...along(200, 100, -6)], p = { station: "", ref: "", outline, z: Array.from({ length: outline.length / 2 }, () => 11), edges: [] }, centre = { x: outline[0], y: outline[1], z: 11 };
  const top = platformParts(p, [p], line, false, centre).filter(({ surface }) => surface === "cement").flatMap(({ geometry }) => Array.from(geometry!.getAttribute("position").array)), twice = (q: number[]) => Math.abs(q.reduce((sum, x, i) => (i % 2 ? sum : sum + x * q[(i + 3) % q.length] - q[(i + 2) % q.length] * q[i + 1]), 0));
  let drawn = 0;
  for (let i = 0; i < top.length; i += 9) {
    const c = [0, 3, 6].flatMap((k) => [centre.x + top[i + k], centre.y - top[i + k + 2]]), [x, y] = [0, 1].map((k) => (c[k] + c[k + 2] + c[k + 4]) / 3);
    drawn += twice(c);
    assert.ok(twice(c) < 1e-3 || inside(x, y, outline), `a piece of ${(twice(c) / 2).toFixed(2)} m² at ${line.locate(x, y).s.toFixed(0)} m, ${line.locate(x, y).off.toFixed(1)} m to the right`);
  }
  assert.ok(Math.abs(drawn / twice(outline) - 1) < 0.005, `${drawn / twice(outline)} of it`);
});
