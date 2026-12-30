import assert from "node:assert/strict";
import { describe, it } from "vitest";

import { BridgeBook } from "../src/route/bridge-book.ts";
import { masses, raise, spansOf, supportsOf } from "../src/route/bridges.ts";
import { SquareThings } from "../src/route/land-things.ts";
import { bankAt, build, planOf, rampTo } from "../src/route/road-bridges.ts";

import type { NetworkBridges } from "../schemas/types.js";
import type { Below, BridgeKind, Masses } from "../src/route/bridges.ts";

const RAIL = 60, GROUND = 40, AT = { x: 0, y: 0, z: 0 };
const VALLEY: Below = { ground: () => GROUND, free: () => true };
const track = (y: number, from = 0, to = 120) => { const n = (to - from) / 5 + 1; return { points: Array.from({ length: n }, (_, i) => [from + 5 * i, y]).flat(), z: new Array<number>(n).fill(RAIL) }; };
const bookOf = (kind: BridgeKind, more: object = {}, lengthM = 120) => new BridgeBook({ source: "", bridges: [{ x: [0, lengthM * 10], y: [0, 0], high: 20, kind, how: "photograph", ...more }] } as NetworkBridges);
/** Every corner of what was built, as [along, across, up]. */
const corners = ({ stone, concrete, steel }: Masses) => [stone.geometry(), concrete.geometry(), steel.empty ? null : steel.geometry()].flatMap((g) => { const p = g?.getAttribute("position").array ?? [], out: [number, number, number][] = []; for (let i = 0; i < p.length; i += 3) out.push([p[i], p[i + 2], p[i + 1]]); return out; });
const built = (kind: BridgeKind, tracks = [track(0)], more = {}) => { const [plan] = bookOf(kind, more).under(tracks, VALLEY), into = masses(); for (const span of spansOf(plan)) raise(plan, span, VALLEY, into, AT); return corners(into); };
const KINDS: BridgeKind[] = ["arches", "girder", "truss", "through", "double", "slab", "beams", "box"];

describe("the railway's bridges", () => {
  it("leave room for a train, whatever they are built of", () => {
    for (const kind of KINDS) for (const tracks of [[track(0)], [track(0), track(4.2)]]) {
      const hit = built(kind, tracks).filter(([x, across, up]) => x > 1 && x < 119 && tracks.some((t) => Math.abs(-across - t.points[1]) < 1.75) && up > RAIL + 0.05 && up < RAIL + 4.8);
      assert.equal(hit.length, 0, `${kind} on ${tracks.length} tracks reaches into a train at ${hit[0]}`);
    }
  });

  it("stand on the ground at both ends and between them", () => {
    for (const kind of KINDS) {
      const all = built(kind);
      for (const [from, to] of [[-6, 6], [20, 100], [114, 126]]) assert.ok(all.some(([x, , up]) => x > from && x < to && up < GROUND), `${kind} has nothing on the ground from ${from} to ${to} m`);
    }
  });

  it("carry tracks side by side on one deck", () => {
    const plans = bookOf("beams").under([track(0), track(4.2, 0, 60), track(4.2, 60, 120)], VALLEY);
    assert.equal(plans.length, 1);
    assert.ok(Math.abs(plans[0].body.rightAt(60) - plans[0].body.leftAt(60) - 4.2) < 0.01);
  });

  it("reach no further out where a track beside them begins or ends than anywhere else", () => {
    // The second track is there for half of the bridge only, on a deck of the map's own making.
    const own = track(0), beside = track(-6, 60, 120), [plan] = bookOf("beams").under([own], VALLEY, [own, beside]), into = masses();
    for (const span of spansOf(plan)) raise(plan, span, VALLEY, into, AT);
    const out = Math.max(...corners(into).map(([, across]) => Math.abs(across)));
    assert.ok(out < 4.7, `something reaches ${out} m out`);
    const fence = corners(into).filter(([x, across, up]) => x > 70 && x < 110 && across > 1 && up > RAIL + 0.2);
    assert.equal(fence.length, 0, "and no fence stands between the two");
  });

  it("go on from one part to the next, with a pier and no wall between them", () => {
    const book = new BridgeBook({ source: "", bridges: [{ x: [0, 600], y: [0, 0], high: 20, kind: "box", how: "photograph", before: true }, { x: [600, 600], y: [0, 0], high: 20, kind: "truss", how: "photograph", after: true }] } as NetworkBridges);
    const plans = book.under([track(0)], VALLEY), into = masses();
    assert.deepEqual(plans.map((p) => p.kind), ["box", "truss"]);
    for (const plan of plans) for (const span of spansOf(plan)) raise(plan, span, VALLEY, into, AT);
    // A wall that holds a bank is as wide as the deck at its foot; a pier there is not.
    assert.ok(!corners(into).some(([x, across, up]) => Math.abs(x - 60) < 4 && Math.abs(across) > 3.5 && up < GROUND));
  });

  it("have no pier on a track that runs under them", () => {
    const [plan] = bookOf("beams").under([track(0)], VALLEY), was = plan.supports[2], on = (x: number) => Math.abs(x - was) < 3.4;
    const moved = supportsOf(plan.body, "beams", 20, { ground: () => GROUND, free: (x) => !on(x) });
    assert.ok(moved.length > 2 && !moved.some(on), `piers at ${moved.map(Math.round)}`);
  });
});

describe("road bridges", () => {
  const flat = () => 50, road = { x: [0, 30], y: [0, 0], z: [56, 56], wideM: 7.4, road: "street" as const };

  it("are reached on a bank that is as high as the deck and comes down to the ground along the road", () => {
    const ramp = rampTo(56, [[30, 0], [60, 0], [60, 200]], 3.7, flat)!;
    assert.ok(Math.abs(bankAt(ramp, 30, 0) - 56) < 0.01 && Math.abs(bankAt(ramp, 32, 3) - 55.9) < 0.1);
    assert.ok(bankAt(ramp, 60, 40) < 53 && bankAt(ramp, 60, 40) > 51, "it follows the road round a corner");
    assert.ok(bankAt(ramp, 60, 150) < 50 && bankAt(ramp, 30, 20) < 50, "and ends");
    assert.equal(bankAt(ramp, 28, 0), -Infinity, "the bridge's wall holds it back");
    assert.equal(rampTo(50.2, [[30, 0], [60, 0]], 3.7, flat), null);
  });

  it("are no arch where a train would run into its foot", () => {
    const stone = { ...road, x: [0, 14], z: [58, 58] }, train = (at: number): Below => ({ ground: flat, free: (x, _y, low, high) => !(Math.abs(x - at) < 1.8 && low < 50.9 + 4.8 && high > 50.5) });
    assert.equal(planOf(stone, train(7), true).kind, "arches");
    assert.equal(planOf(stone, train(1.5), true).kind, "slab");
  });

  it("end in a wall on the road that goes on from them, but on no track", () => {
    const ends = (noTrain: Below["free"]) => { const below: Below = { ground: flat, free: () => false, noTrain }, into = masses(); build(planOf(road, below, false), () => true, below, into, AT); return corners(into).filter(([x, , up]) => x > 28 && up < 50); };
    assert.ok(ends(() => true).length > 0, "a wall reaches the ground at the end");
    assert.ok(ends((x) => x < 29 || x > 32.5).every(([x]) => x > 31), "it stands behind a track there");
  });

  it("that the map has in pieces meet at one height", () => {
    // Two pieces end to end, of 30 m each: one stays up, the other comes down to the ground where they meet.
    const bridges = { corners: [2, 2], x: [1000, 300, 0, 300], y: [1000, 0, 0, 0], z: [570, 0, -70, 20], w: [74, 74], kind: [0, 0] };
    const things = new SquareThings({ cellM: 10_000, roadKinds: ["residential"], buildingKinds: [], coverKinds: [], wallKinds: [], leafKinds: [] } as never, "0_0", null, { id: "0_0", bridges } as never, 625);
    things.climb(flat);
    assert.ok(things.bank(125, 100) === -Infinity, "with no bank where they meet");
    const { plaster } = things.spans(0, 0, 625, AT, flat, { all: [], near: () => false, inTheWay: () => false, ceiling: () => Infinity, floor: () => -Infinity, apart: () => Infinity }), p = plaster!.getAttribute("position").array;
    const over = (from: number, to: number) => { let top = -Infinity; for (let i = 0; i < p.length; i += 3) if (p[i] > from && p[i] < to) top = Math.max(top, p[i + 1]); return top; };
    assert.ok(Math.abs(over(128, 132.5) - 57) < 0.8, `the second begins at ${over(128, 132.5)}`);
  });

  it("lead footpaths down by stairs that end on the ground", () => {
    const below: Below = { ground: flat, free: () => true }, into = masses();
    build(planOf({ ...road, wideM: 3, road: "foot" }, below, false), () => true, below, into, AT);
    const steps = corners(into).filter(([x]) => x > 32);
    assert.ok(Math.max(...steps.map((c) => c[2])) > 56 && Math.min(...steps.map((c) => c[2])) < 50.2);
    const down = steps.filter(([, , up]) => up < 50.6).map(([x]) => x);
    assert.ok(Math.max(...down) > 40, `the last step lies at ${Math.max(...down)}`);
  });
});
