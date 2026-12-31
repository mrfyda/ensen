// CAB SIGHT — what a Driver sees from their seat of a cab made in Blender, worked out from its triangles: whether it is closed, and whether what is
// printed in it lies on something and is not covered.

import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";

import { readShapes } from "../src/unit-models/gltf.ts";
import { skinOf } from "./shell.ts";

import type { Shapes } from "../src/unit-models/gltf.ts";
import type { Skin } from "./shell.ts";

export type Vec = [number, number, number];
export interface Place { at: Vec; x: Vec; y: Vec }
export interface More { eye: Vec; prints: Record<string, Place & { light: number[] }>; moving: Record<string, number[]>; windows: Place[]; ledges: { y: number; line: [number, number][] }[] }

export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const along = (from: Vec, way: Vec, by: number): Vec => [from[0] + way[0] * by, from[1] + way[1] * by, from[2] + way[2] * by];
const outOf = (x: Vec, y: Vec): Vec => { const n = cross(x, y), l = Math.hypot(...n); return [n[0] / l, n[1] / l, n[2] / l]; };
const back = (v: Vec): Vec => [-v[0], -v[1], -v[2]];

/** The shapes in a packed file, and what else its maker wrote into it. */
export async function readCab(packed: Buffer): Promise<{ shapes: Shapes; more: More }> {
  const file = gunzipSync(packed), shapes = await readShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
  return { shapes, more: shapes.more as unknown as More };
}
export const sizeOf = (...files: string[]) => files.reduce((sum, f) => sum + fs.statSync(f).size, 0);

/** The first face a line of sight meets, how far off it is, and whether it is seen from behind. */
export function meets({ at }: Skin, from: Vec, way: Vec, within = Infinity): { t: number; tri: number; back: boolean } | null {
  let best = within, tri = -1, behind = false;
  for (let i = 0; i < at.length; i += 9) {
    const e1: Vec = [at[i + 3] - at[i], at[i + 4] - at[i + 1], at[i + 5] - at[i + 2]], e2: Vec = [at[i + 6] - at[i], at[i + 7] - at[i + 1], at[i + 8] - at[i + 2]];
    const p = cross(way, e2), d = dot(e1, p);
    if (Math.abs(d) < 1e-14) continue;
    const s: Vec = [from[0] - at[i], from[1] - at[i + 1], from[2] - at[i + 2]], u = dot(s, p) / d;
    if (u < -1e-6 || u > 1 + 1e-6) continue;
    const q = cross(s, e1), v = dot(way, q) / d;
    if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const t = dot(e2, q) / d;
    if (t > 1e-5 && t < best) { best = t; tri = i / 9; behind = d < 0; }
  }
  return tri < 0 ? null : { t: best, tri, back: behind };
}

/** Where the Driver, looking all round, sees a face from behind, or nothing where `open` says there is no window. */
export function gaps(shapes: Shapes, eye: Vec, open: (from: Vec, way: Vec) => boolean): string[] {
  const skin = skinOf(shapes, (n) => ["room", "parts", "beyond", "cloth"].includes(n)), found: string[] = [];
  for (let yaw = -119; yaw <= 119; yaw += 3.5) for (let pitch = -84; pitch <= 44; pitch += 3.5) {
    const [a, b] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180], way: Vec = [-Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)], hit = meets(skin, eye, way);
    if (hit ? hit.back : !open(eye, way)) found.push(`${yaw}, ${pitch}: ${hit ? `behind ${skin.names[skin.of[hit.tri]]} at ${along(eye, way, hit.t).map((v) => v.toFixed(2))}` : "nothing"}`);
  }
  return found;
}

/** Whether a line of sight leaves by one of the windows that the file tells of, or by its very edge. */
export const byWindows = (windows: Place[]) => (from: Vec, way: Vec): boolean => windows.some(({ at, x, y }) => {
  const n = outOf(x, y), t = dot(along(at, from, -1), n) / dot(way, n), on = along(along(from, way, t), at, -1);
  return t > 0 && Math.abs(dot(on, x)) / dot(x, x) < 1 + 0.04 / Math.hypot(...x) && Math.abs(dot(on, y)) / dot(y, y) < 1 + 0.04 / Math.hypot(...y);
});

/** What is wrong with the prints: in the dark, further than 8 mm above what they stand on, or covered, but for those named. */
export function amiss(shapes: Shapes, prints: More["prints"], mayBeCovered: string[] = []): string[] {
  const wrong: string[] = [], skin = skinOf(shapes, (n) => ["room", "parts"].includes(n));
  for (const [name, { at, x, y, light }] of Object.entries(prints)) {
    const n = outOf(x, y);
    if (light.some((v) => v <= 0)) wrong.push(`${name} is in the dark: ${light.join()}`);
    for (const [a, b] of [[0, 0.45], [0.5, 0.5], [-0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]]) {
      const spot = along(along(at, x, a), y, b), under = meets(skin, spot, back(n), 0.02), over = meets(skin, spot, n, 0.03);
      if (!under || under.t > 0.008) wrong.push(`${name} floats: ${under?.t}`);
      if (over && !mayBeCovered.includes(name)) wrong.push(`${name} is covered at ${a}, ${b} by ${skin.names[skin.of[over.tri]]}, ${over.t.toFixed(4)}`);
    }
  }
  return wrong;
}

/** The windows have to be open right through, less what a hand's breadth of blind and wall covers, and to face the Driver. */
export function windowsOpen(shapes: Shapes, { windows, eye }: More, edges: [number, number][] = [[0, 0], [0.96, 0], [-0.96, 0], [0, 0.96], [0, -0.96]]): void {
  const skin = skinOf(shapes, (n) => ["room", "parts"].includes(n));
  for (const { at, x, y } of windows) {
    const inwards = outOf(x, y);
    assert.ok(dot(inwards, eye) > dot(inwards, at), `${at} faces away`);
    for (const [a, b] of edges) assert.equal(meets(skin, along(along(along(at, x, a), y, b), inwards, 0.03), back(inwards), 1), null, `${at} is shut at ${a}, ${b}`);
  }
}
