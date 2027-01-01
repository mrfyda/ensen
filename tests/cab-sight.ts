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

// How the game lets a Driver look (src/route/cab-view.ts): radians beside straight ahead and over the level, sitting and bent over the paper; half the height of the picture, and how much wider than high the widest screen is.
const YAW = 1.25, UP = 0.45 - 0.227, DOWN = { sitting: -0.75 - 0.227, bent: -1.2 - 0.227 }, HALF = Math.tan((33 * Math.PI) / 180), WIDEST = 21 / 9;
/** How far the train throws the Driver's head ahead and back, in metres. */
const THROWN = 0.018;
/** The six ways round an eye, each a picture of `FINE` by `FINE` points: its right, its up and its middle. */
const FINE = 1024, NEAREST = 0.05, SIDES: [Vec, Vec, Vec][] = [[[1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0], [1, 0, 0]], [[-1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 0, -1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]]];

const wayTo = (point: number): Vec => {
  const [x, y, z] = SIDES[Math.floor(point / FINE ** 2)], a = (((point % FINE) + 0.5) * 2) / FINE - 1, b = ((Math.floor((point % FINE ** 2) / FINE) + 0.5) * 2) / FINE - 1, l = Math.hypot(a, b, 1);
  return [0, 1, 2].map((i) => (x[i] * a + y[i] * b + z[i]) / l) as Vec;
};
const pointOn = (way: Vec): number => {
  const ahead = SIDES.map(([, , z]) => dot(way, z)), side = ahead.indexOf(Math.max(...ahead)), [x, y] = SIDES[side], on = (v: Vec) => Math.max(0, Math.min(FINE - 1, Math.floor(((dot(way, v) / ahead[side] + 1) * FINE) / 2)));
  return side * FINE ** 2 + on(y) * FINE + on(x);
};
/** The points round one point, over the edge of its picture as well. */
function besides(point: number): number[] {
  const i = point % FINE, j = Math.floor((point % FINE ** 2) / FINE), inside = i > 0 && j > 0 && i < FINE - 1 && j < FINE - 1, some: number[] = [];
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    if (!a && !b) continue;
    if (inside) { some.push(point + b * FINE + a); continue; }
    const [x, y] = SIDES[Math.floor(point / FINE ** 2)], from = wayTo(point);
    some.push(pointOn(along(along(from, x, (a * 2) / FINE), y, (b * 2) / FINE)));
  }
  return some;
}

/** What the game would draw all round an eye: how far off the first face is that is seen from its front, and the first from behind, which it leaves out. */
function allRound({ at }: Skin, eye: Vec): { front: Float32Array; behind: Float32Array; tri: Int32Array } {
  const many = 6 * FINE ** 2, front = new Float32Array(many).fill(Infinity), behind = new Float32Array(many).fill(Infinity), tri = new Int32Array(many).fill(-1), v = new Float64Array(9);
  SIDES.forEach(([r, u, f], side) => {
    for (let t = 0; t < at.length / 9; t++) {
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let c = 0; c < 9; c += 3) {
        const x = at[9 * t + c] - eye[0], y = at[9 * t + c + 1] - eye[1], z = at[9 * t + c + 2] - eye[2];
        v[c] = x * r[0] + y * r[1] + z * r[2]; v[c + 1] = x * u[0] + y * u[1] + z * u[2]; v[c + 2] = x * f[0] + y * f[1] + z * f[2];
      }
      const spans = (x: number, y: number, z: number) => { x0 = Math.min(x0, x / z); x1 = Math.max(x1, x / z); y0 = Math.min(y0, y / z); y1 = Math.max(y1, y / z); };
      for (let a = 0; a < 9; a += 3) {
        const b = (a + 3) % 9;
        if (v[a + 2] >= NEAREST) spans(v[a], v[a + 1], v[a + 2]);
        if (v[a + 2] >= NEAREST === v[b + 2] >= NEAREST) continue;
        const k = (NEAREST - v[a + 2]) / (v[b + 2] - v[a + 2]);
        spans(v[a] + (v[b] - v[a]) * k, v[a + 1] + (v[b + 1] - v[a + 1]) * k, NEAREST);
      }
      const [i0, j0] = [x0, y0].map((q) => Math.max(0, Math.ceil(((q + 1) * FINE) / 2 - 0.5))), [i1, j1] = [x1, y1].map((q) => Math.min(FINE - 1, Math.floor(((q + 1) * FINE) / 2 - 0.5)));
      if (!(i0 <= i1 && j0 <= j1)) continue;
      const [a, b, c]: Vec[] = [[v[0], v[1], v[2]], [v[3], v[4], v[5]], [v[6], v[7], v[8]]], A = cross(b, c), B = cross(c, a), C = cross(a, b), whole = dot(a, A), s = Math.sign(whole);
      if (!s) continue;
      const near = s > 0 ? front : behind;
      for (let j = j0; j <= j1; j++) {
        const y = ((j + 0.5) * 2) / FINE - 1;
        // About where the row enters the triangle and leaves it.
        let lo = i0, hi = i1;
        for (const [ex, ey, ez] of [A, B, C]) {
          const per = ex * s, at = ((1 - (y * ey + ez) * s / per) * FINE) / 2 - 0.5;
          if (per > 0) { if (at - 1 > lo) lo = Math.floor(at - 1); } else if (per < 0 && at + 1 < hi) hi = Math.ceil(at + 1);
        }
        for (let i = lo; i <= hi; i++) {
          const x = ((i + 0.5) * 2) / FINE - 1, p = (x * A[0] + y * A[1] + A[2]) * s, q = (x * B[0] + y * B[1] + B[2]) * s, w = (x * C[0] + y * C[1] + C[2]) * s, k = side * FINE ** 2 + j * FINE + i;
          if (p < 0 || q < 0 || w < 0) continue;
          const far = Math.abs(whole) / (p + q + w);
          if (far < NEAREST || far >= near[k]) continue;
          near[k] = far;
          if (s < 0) tri[k] = t;
        }
      }
    }
  });
  return { front, behind, tri };
}

/** Whether the picture can hold what lies that way, for one of the ways the game lets the head turn. */
function inView(way: Vec, down: number): boolean {
  for (let a = 0; a <= 12; a++) for (let b = 0; b <= 12; b++) {
    const yaw = YAW * (a / 6 - 1), pitch = down + ((UP - down) * b) / 12, x = way[0] * Math.cos(yaw) - way[2] * Math.sin(yaw), out = -way[0] * Math.sin(yaw) - way[2] * Math.cos(yaw);
    const y = way[1] * Math.cos(pitch) - out * Math.sin(pitch), z = out * Math.cos(pitch) + way[1] * Math.sin(pitch);
    if (z > 0 && Math.abs(x) <= WIDEST * HALF * z && Math.abs(y) <= HALF * z) return true;
  }
  return false;
}

/** How many points a patch has that is some three degrees wide and high. */
const LARGE = 1000;
/**
 * Where the Driver sees the outside past everything, but not through a window: each such patch between faces has to have a window's middle in it, and no more of it than a window's own corners may lie where `open`, if given, says there is none.
 * And where a face is seen from behind, which the game does not draw, in patches of more than `LARGE` points. From wherever the head can be: sitting, thrown ahead or back, bent over the paper by `lean`, and half-way there.
 */
export function gaps(shapes: Shapes, eye: Vec, windows: Place[], { lean = [0, 0, 0], open, of = ["room", "parts", "beyond", "cloth"] }: { lean?: Vec; open?: (from: Vec, way: Vec) => boolean; of?: string[] } = {}): string[] {
  const skin = skinOf(shapes, (n) => of.includes(n)), found: string[] = [], bent = lean.some(Boolean);
  const heads: [string, Vec, number][] = [["sitting", [0, 0, 0], DOWN.sitting], ["thrown ahead", [0, 0, -THROWN], DOWN.sitting], ["thrown back", [0, 0, THROWN], DOWN.sitting], ...(bent ? [["bending", along([0, 0, 0], lean, 0.5), DOWN.bent], ["bent over", lean, DOWN.bent]] as [string, Vec, number][] : [])];
  const glass = windows.map(({ at, x, y }) => ({ at, x, y, out: outOf(x, y) }));
  for (const [head, by, down] of heads) {
    const from = along(eye, by, 1), { front, behind, tri } = allRound(skin, from), kind = new Uint8Array(front.length);
    for (let i = 0; i < kind.length; i++) kind[i] = front[i] === Infinity ? 1 : behind[i] < front[i] - 1e-4 ? 2 : 0;
    const byWindow = (way: Vec) => glass.some(({ at, x, y, out }) => { const t = dot(along(at, from, -1), out) / dot(way, out), on = along(along(from, way, t), at, -1); return t > 0 && Math.abs(dot(on, x)) / dot(x, x) < 1 + 0.02 / Math.hypot(...x) && Math.abs(dot(on, y)) / dot(y, y) < 1 + 0.02 / Math.hypot(...y); });
    const tell = (what: string, points: number[]) => {
      if (!points.some((p) => inView(wayTo(p), down))) return;
      const p = points[Math.floor(points.length / 2)], way = wayTo(p), [yaw, pitch] = [Math.atan2(-way[0], -way[2]), Math.asin(way[1])].map((a) => ((a * 180) / Math.PI).toFixed(0));
      found.push(`${head}, ${yaw}, ${pitch}: ${what}, ${points.length} points${tri[p] < 0 ? "" : ` of ${skin.names[skin.of[tri[p]]]} at ${along(from, way, (behind[p] * 1) / Math.max(...way.map(Math.abs))).map((v) => v.toFixed(2))}`}`);
    };
    for (let i = 0; i < kind.length; i++) {
      if (!kind[i]) continue;
      const what = kind[i], patch = [i];
      kind[i] = 0;
      for (let k = 0; k < patch.length; k++) for (const p of besides(patch[k])) if (kind[p] === what) { kind[p] = 0; patch.push(p); }
      if (what === 2) { if (patch.length > LARGE) tell("behind a face", patch); continue; }
      if (!patch.some((p) => byWindow(wayTo(p)))) tell("outside", patch);
      else if (open) { const past = patch.filter((p) => !open(from, wayTo(p))); if (past.length > LARGE) tell("outside past a window", past); }
    }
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
