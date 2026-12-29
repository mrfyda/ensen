// Stones on the ballast: the same ones every time, and none where a wheel, a platform or a train is.

import { test } from "vitest";
import assert from "node:assert/strict";

import { PLAIN_BED } from "../src/route/track-bed.ts";
import { STONE_SHAPES, stones, stoneShape } from "../src/route/track-stones.ts";

import type { Piece } from "../src/route/track-bed.ts";

const X = Array.from({ length: 41 }, (_, i) => i * 5), RAIL = 50, CENTRE = { x: 90, y: 0, z: RAIL };
const track = (north: (x: number) => number, more: Partial<Piece> = {}): Piece => ({ points: X.flatMap((x) => [x, north(x)]), z: X.map(() => RAIL), along: 0, covered: false, gaugeM: 1.668, bed: PLAIN_BED, ...more });
/** How far a stone reaches from its middle, as a share of its size. */
const round = Math.max(...Array.from({ length: STONE_SHAPES }, (_, k) => { const g = stoneShape(k); g.computeBoundingSphere(); return g.boundingSphere!.center.length() + g.boundingSphere!.radius; }));

function lying(pieces: Piece[], from: number, to: number, more: Partial<Parameters<typeof stones>[0]> = {}) {
  const parts = stones({ pieces, sleeperSpacingM: 0.6, taken: () => false, onBridge: () => false, heightAt: () => RAIL - 0.85, ends: [{ x: from, y: 0, heading: 0 }, { x: to, y: 0, heading: 0 }], ...more }, CENTRE);
  return parts.flatMap(({ places, reach }) => Array.from({ length: reach!.length }, (_, i) => {
    const m = places!.subarray(16 * i, 16 * i + 16);
    return { x: m[12] + CENTRE.x, y: CENTRE.y - m[14], up: m[13], r: Math.hypot(m[0], m[1], m[2]) * round, reach: reach![i] };
  }));
}

test("a place has the same stones whichever length of the line it is made with", () => {
  const key = (s: { x: number; y: number }) => `${s.x.toFixed(4)} ${s.y.toFixed(4)}`, whole = lying([track(() => 0)], 80, 100).map(key).sort();
  assert.ok(whole.length > 5000);
  assert.deepEqual([...lying([track(() => 0)], 80, 87), ...lying([track(() => 0)], 87, 100)].map(key).sort(), whole);
});

test("no stone is on a rail or in the way of a flange, on any track of a switch and to either gauge", () => {
  for (const gaugeM of [1.668, 1]) {
    const ways = [(_: number) => 0, (x: number) => Math.max(0, x - 60) / 12], all = lying(ways.map((w) => track(w, { gaugeM })), 80, 100);
    assert.ok(all.length > 2000);
    for (const s of all) {
      assert.ok(s.up + s.r < -0.04, `${s.up + s.r} m from the top of the rail`);
      for (const w of ways) assert.ok(Math.abs(Math.abs(s.y - w(s.x)) - gaugeM / 2 - 0.036) > 0.07 + 0.01, "clear of the foot of a rail");
    }
  }
});

test("none is in a platform or outside the walls of a bridge, and the furthest seen come first", () => {
  const taken = (_x: number, y: number) => y > 1.7, all = lying([track(() => 0)], 80, 100, { taken });
  assert.ok(all.every((s) => s.y < 1.75));
  const bridge = lying([track(() => 0)], 80, 100, { onBridge: () => true });
  assert.ok(Math.max(...bridge.map((s) => Math.abs(s.y))) < 3.45);
  for (const { reach } of stones({ pieces: [track(() => 0)], sleeperSpacingM: 0.6, taken, onBridge: () => false, heightAt: () => 49, ends: [{ x: 80, y: 0, heading: 0 }, { x: 100, y: 0, heading: 0 }] }, CENTRE)) assert.ok(reach!.every((r, i) => !i || r <= reach![i - 1]));
});
