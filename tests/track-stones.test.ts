// Stones on the ballast: the same ones every time, and none where a wheel, a platform or a train is.

import { test } from "vitest";
import assert from "node:assert/strict";

import * as THREE from "three";

import { PLAIN_BED } from "../src/route/track-bed.ts";
import { STONE_SHAPES, stones, stoneShape } from "../src/route/track-stones.ts";
import { Mesher } from "../src/route/world-surfaces.ts";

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

test("none is in a platform or outside the walls of a bridge", () => {
  const taken = (_x: number, y: number) => y > 1.7, all = lying([track(() => 0)], 80, 100, { taken });
  assert.ok(all.every((s) => s.y < 1.75));
  const bridge = lying([track(() => 0)], 80, 100, { onBridge: () => true });
  assert.ok(Math.max(...bridge.map((s) => Math.abs(s.y))) < 3.45);
});

test("from wherever they are looked at, all that can be seen are drawn, and few others", () => {
  const h = 0.6, ends = [0, 20].map((m) => ({ x: 80 + m * Math.cos(h), y: m * Math.sin(h), heading: h })) as [{ x: number; y: number; heading: number }, { x: number; y: number; heading: number }];
  const parts = stones({ pieces: [{ ...track(() => 0), points: X.flatMap((x) => [80 + (x - 80) * Math.cos(h), (x - 80) * Math.sin(h)]) }], sleeperSpacingM: 0.6, taken: () => false, onBridge: () => false, heightAt: () => 49, ends }, CENTRE);
  for (const seen of [1, 0.25]) for (const on of [-60, -20, -5, 0, 7, 20, 33, 70]) for (const beside of [0, 9]) {
    const eye = new THREE.Vector3(80 + on * Math.cos(h) - beside * Math.sin(h) - CENTRE.x, 2.5, -(on * Math.sin(h) + beside * Math.cos(h)));
    const group = new THREE.Group();
    let drawn = 0, all = 0, can = 0;
    for (const p of parts) { const it = new THREE.InstancedMesh(undefined, undefined, p.reach!.length); it.userData = { order: p.order, from: p.from }; group.add(it); }
    Mesher.prototype.thin(group, eye, seen);
    parts.forEach(({ places: at, reach }, k) => reach!.forEach((r, i) => {
      const near = Math.hypot(at![16 * i + 12] - eye.x, at![16 * i + 13] - eye.y, at![16 * i + 14] - eye.z) < r * seen, is = i < (group.children[k] as THREE.InstancedMesh).count;
      assert.ok(is || !near, `one that is seen from ${on} m on is left out`);
      all++; drawn += Number(is); can += Number(near);
    }));
    if (on <= 0 && !beside && seen === 1) assert.ok(drawn < 1.2 * can + 0.02 * all, `${drawn} of ${all} drawn from ${on} m, where ${can} are seen`);
  }
});
