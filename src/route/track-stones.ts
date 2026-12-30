// TRACK STONES — single stones that lie on the ballast near the eye, where a picture of
// stones is seen to be flat: in the bed, over the ends of sleepers, and loose at its foot.
//
// Where one lies, and which it is, comes from its place on the ground alone, so that a place
// always has the same stones. Each is there for an eye within its own reach, and most reaches
// are short: they thin out with distance, one by one.

import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import * as THREE from "three";

import { bedHeight, dirt, EARTH, relief, STONE } from "./track-bed.ts";

import type { Place } from "./ribbon.ts";
import type { Piece } from "./track-bed.ts";
import type { Part } from "./world-parts.ts";

/** How far they lie to the sides of the line. */
const BESIDE_M = 10;
/** How far apart they lie at most, how far away half of e of them are still seen, and none is (m). */
const APART_M = 0.078, REACH_M = 12, LAST_M = 90;
export const STONE_SHAPES = 4;
/** No stone comes nearer to the middle of a rail than this, nor higher than this under its top: wheels run there. */
const CLEAR_M = 0.135, UNDER_RAIL_M = 0.1;
const BROAD_M = 1.668;

/** Anything between 0 and 1, always the same for the same three numbers. */
function chance(i: number, j: number, k: number): number {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Broken stone, about 2 across: the hull of a few points, longer than it is wide and flatter still. It is lit as if its edges were
 * a little worn, and is dark below, where it lies among others.
 */
export function stoneShape(k: number): THREE.BufferGeometry {
  const points = Array.from({ length: 12 }, (_, i) => {
    const up = 1 - (2 * (i + 0.5)) / 12, round = i * 2.4 + chance(k, i, 1) * 1.8, r = Math.sqrt(1 - up * up), far = 0.78 + 0.4 * chance(k, i, 2);
    return new THREE.Vector3(r * Math.cos(round) * (1.05 + 0.1 * k), up * (0.6 + 0.07 * k), r * Math.sin(round) * 0.86).multiplyScalar(far);
  });
  const g = new ConvexGeometry(points), at = g.getAttribute("position"), out = g.getAttribute("normal"), v = new THREE.Vector3(), n = new THREE.Vector3(), uv: number[] = [], shade: number[] = [];
  for (let i = 0; i < at.count; i++) {
    n.fromBufferAttribute(out, i); v.fromBufferAttribute(at, i);
    // The grain is laid on each face from the side that it looks to most.
    const [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], [p, q] = x > y && x > z ? [v.y, v.z] : y > z ? [v.x, v.z] : [v.x, v.y];
    uv.push(p * 0.21 + 0.27 * k, q * 0.21 + 0.13 * k);
    const s = 0.22 + 0.78 * THREE.MathUtils.smoothstep(v.y, -0.55, 0.35);
    shade.push(s, s, s);
    n.addScaledVector(v.normalize(), 0.25).normalize();
    out.setXYZ(i, n.x, n.y, n.z);
  }
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(shade, 3));
  return g;
}

interface Ground {
  /** Every length of track near, in the open. */
  pieces: Piece[];
  sleeperSpacingM: number;
  /** Whether something stands there that no stone lies in or on: a platform, a level crossing. */
  taken(x: number, y: number, rail: number): boolean;
  onBridge(x: number, y: number): boolean;
  heightAt(x: number, y: number): number;
  /** Two places on the line, and the ways it runs there: the stones between them are wanted. */
  ends: readonly [Pose, Pose];
}
interface Pose { x: number; y: number; heading: number }

export function stones({ pieces, sleeperSpacingM, taken, onBridge, heightAt, ends: [a, b] }: Ground, centre: Place): Part[] {
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, long = Math.hypot(b.x - a.x, b.y - a.y), reach = BESIDE_M + long;
  const ways = pieces.flatMap(({ points: p, z, along, lamp, bare, gaugeM, bed: { brown } }) => {
    const found: { x: number; y: number; dx: number; dy: number; l: number; z: number; rise: number; run: number; lamp: number; gaugeM: number; brown: boolean; bridge: boolean }[] = [];
    let run = along;
    for (let i = 0; i + 1 < z.length; i++) {
      const [x, y, u, v] = p.slice(2 * i, 2 * i + 4), l = Math.hypot(u - x, v - y) || 1e-9;
      if (!(bare?.[i] && bare[i + 1]) && Math.hypot((x + u) / 2 - middle.x, (y + v) / 2 - middle.y) < reach + l / 2) found.push({ x, y, dx: (u - x) / l, dy: (v - y) / l, l, z: z[i], rise: (z[i + 1] - z[i]) / l, run, lamp: lamp?.[i] ?? 0, gaugeM, brown, bridge: onBridge(x, y) });
      run += l;
    }
    return found;
  });
  if (!ways.length) return [];
  const [fromX, fromY, toX, toY] = [Math.cos(a.heading), Math.sin(a.heading), Math.cos(b.heading), Math.sin(b.heading)], half = Math.hypot(long / 2, BESIDE_M) + 1;
  const made = Array.from({ length: STONE_SHAPES }, () => [] as { reach: number; order: number; at: number[]; tint: number[]; lamp: number }[]);
  const turn = new THREE.Quaternion(), tilt = new THREE.Euler(), matrix = new THREE.Matrix4(), size = new THREE.Vector3(), at = new THREE.Vector3();

  for (let i = Math.floor((middle.x - half) / APART_M); i <= (middle.x + half) / APART_M; i++) for (let j = Math.floor((middle.y - half) / APART_M); j <= (middle.y + half) / APART_M; j++) {
    const x = (i + chance(i, j, 1)) * APART_M, y = (j + chance(i, j, 2)) * APART_M;
    if ((x - a.x) * fromX + (y - a.y) * fromY < 0 || (x - b.x) * toX + (y - b.y) * toY >= 0) continue;
    if (Math.abs((y - middle.y) * fromX - (x - middle.x) * fromY) > BESIDE_M) continue;
    let off = Infinity, on: typeof ways[number] | null = null, along = 0, sleeper = false, clear = true;
    for (const w of ways) {
      const t = (x - w.x) * w.dx + (y - w.y) * w.dy;
      if (t < -0.2 || t > w.l + 0.2) continue;
      const d = Math.abs((y - w.y) * w.dx - (x - w.x) * w.dy);
      if (d > 4.4) continue;
      if (Math.abs(d - w.gaugeM / 2 - 0.036) < CLEAR_M) { clear = false; break; }
      const past = (((w.run + t) / sleeperSpacingM + 0.5) % 1) - 0.5;
      sleeper ||= Math.abs(past) * sleeperSpacingM < 0.15 && d < 1.32 - Math.max(0, BROAD_M - w.gaugeM) / 2;
      if (d < off) { off = d; on = w; along = t; }
    }
    if (!clear || !on) continue;
    const o = off + Math.max(0, BROAD_M - on.gaugeM) / 2, loose = o > 3.1;
    // Few lie on sleepers, and those near the ends; those beside the bed get fewer the further they rolled.
    const share = sleeper ? (o > 1.05 ? 0.16 : 0.015) : loose ? 0.5 * Math.max(0, 1 - (o - 3.1) / 1.2) ** 2 + 0.02 : o < 0.7 ? 0.7 : 1;
    if (chance(i, j, 3) > share || (on.bridge && o > 3.3) || taken(x, y, on.z + on.rise * along)) continue;
    const seen = Math.min(LAST_M, -REACH_M * Math.log(1 - chance(i, j, 4)) * (o > 1.9 ? 1.8 : 1)), r = 0.02 + 0.017 * chance(i, j, 5) ** 1.5;
    if (seen < 3) continue;
    const [out, lift] = relief(x, y, off, on.gaugeM), rail = on.z + on.rise * along, crib = !sleeper && o > 0.9 && o < 2 ? 0.02 * Math.cos((Math.PI * (on.run + along)) / sleeperSpacingM + Math.PI / 2) ** 2 : 0;
    const bed = o > 3.2 ? -Infinity : rail + (sleeper ? -0.168 : bedHeight(off - (on.bridge ? 0 : out), on.gaugeM) + lift + crib), lies = Math.max(bed, loose ? heightAt(x, y) : -Infinity);
    at.set(x - centre.x, Math.min(lies + r * (0.7 * chance(i, j, 6) - 0.05), rail - UNDER_RAIL_M - r) - centre.z, centre.y - y);
    matrix.compose(at, turn.setFromEuler(tilt.set((chance(i, j, 7) - 0.5) * 1.1, chance(i, j, 8) * 6.283, (chance(i, j, 9) - 0.5) * 1.1, "XZY")), size.setScalar(r));
    const light = 0.75 + 0.85 * chance(i, j, 10), warm = chance(i, j, 11) - 0.5, soil = dirt(x, y, off, on.gaugeM, on.brown, on.lamp), earth = Math.min(1, Math.max(0, o - 2.4) / 0.8);
    made[Math.floor(chance(i, j, 12) * STONE_SHAPES)].push({ reach: seen, order: seen - ((x - a.x) * fromX + (y - a.y) * fromY), at: [...matrix.elements], lamp: on.lamp, tint: STONE.map((k, n) => Math.min(255, 255 * k * light * (1 + [0.16, 0, -0.22][n] * warm) * soil[n] * (1 - earth * (1 - EARTH[n])))) });
  }
  // Those come first that are seen furthest from the near end, so that from there only the first of them need be drawn.
  const from = { x: a.x - centre.x, z: centre.y - a.y, dx: fromX, dz: -fromY, longM: long + 1 };
  return made.flatMap((list, shape): Part[] => (list.length ? [{
    surface: "stones", geometry: null, placed: true, shape, from, places: new Float32Array(list.sort((p, q) => q.order - p.order).flatMap((it) => it.at)), order: Float32Array.from(list, (it) => it.order),
    tint: new Uint8Array(list.flatMap((it) => it.tint)), reach: Float32Array.from(list, (it) => it.reach), ...(list.some((it) => it.lamp > 0) ? { lamp: Float32Array.from(list, (it) => it.lamp) } : {}),
  }] : []));
}
