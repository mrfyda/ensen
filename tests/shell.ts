// SHELL — whether a modelled car is closed and its lettering lies on it, worked out from its
// triangles: pictures of it from far away in one direction, a depth and a side for every point.

import type * as THREE from "three";
import type { Shapes } from "../src/unit-models/gltf.ts";

type Vec = [number, number, number];
/** Corners three by three, nine numbers a triangle; which mesh each triangle is of, and its paint as red, green and blue. */
export interface Skin { at: Float64Array; of: Uint16Array; names: string[]; paint: string[] }

export function skinOf(shapes: Shapes, take: (name: string) => boolean): Skin {
  const names = [...shapes.keys()].filter(take), all: number[][] = [], of: number[] = [], paint: string[] = [];
  names.forEach((name, n) => shapes.get(name)!.forEach((g: THREE.BufferGeometry) => {
    const p = g.getAttribute("position"), index = g.index!;
    const out: number[] = [];
    for (let i = 0; i < index.count; i++) { const k = index.getX(i); out.push(p.getX(k), p.getY(k), p.getZ(k)); if (i % 3) continue; of.push(n); const c = g.getAttribute("color"); paint.push(c ? [c.getX(k), c.getY(k), c.getZ(k)].map((v) => v.toFixed(3)).join() : ""); }
    all.push(out);
  }));
  const at = new Float64Array(all.reduce((n, a) => n + a.length, 0));
  let from = 0;
  for (const a of all) { at.set(a, from); from += a.length; }
  return { at, of: Uint16Array.from(of), names, paint };
}

/** From where a car is looked at: from all round, none of them along a face. */
export const WAYS: Record<string, Vec> = {
  right: [0.04, 0.03, 1], "right above": [0.05, 0.7, 1], "right below": [0.03, -0.35, 1], ahead: [1, 0.03, 0.05], "ahead above": [1, 0.6, 0.07], "ahead below": [1, -0.3, 0.06], above: [0.06, 1, 0.05],
  corner: [1, 0.25, 0.8], "corner above": [0.7, 1, 0.8], "corner below": [1, -0.25, 0.8], behind: [-1, 0.6, 0.07], "behind right": [-1, 0.25, 0.8], "behind above": [-0.7, 1, 0.8],
};

/** What is well inside a car of the 3500: metres from its inner end, above the rail, right of the middle. */
export function insideCar(car: "motor" | "trailer") {
  return (x: number, y: number, z: number): boolean => {
    const motor = car === "motor", roof = !motor ? 4.2 : x < 5.75 ? 3.85 : x < 24.7 ? 4.2 : 3.65, front = !motor ? 26.2 : y < 2.1 ? 26.4 : 26.4 - (y - 2.1) * 0.45;
    if (x < (motor ? 0.45 : 0.2) || x > front || y < 1.1 || y > roof || (motor && x > 25.4 && y < 1.65 && Math.abs(z) < 0.8)) return false;
    return Math.abs(z) < 1.463 * (y < 3.25 ? 1 : Math.sqrt(1 - ((y - 3.25) / 1.05) ** 2.2)) - 0.07;
  };
}

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

export interface View { wide: number; high: number; depth: Float32Array; tri: Int32Array; back: Uint8Array; from: Vec; place(px: number): Vec }

/** What is nearest at every point, seen from the way `from`, a point every `step` metres. */
export function look({ at }: Skin, from: Vec, step: number): View {
  const d = unit(from), u = unit(Math.abs(d[1]) > 0.9 ? cross([1, 0, 0], d) : cross([0, 1, 0], d)), v = cross(d, u), n = at.length / 9;
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  const on = new Float64Array(n * 9);
  for (let i = 0; i < n * 9; i += 3) {
    const x = at[i], y = at[i + 1], z = at[i + 2], a = x * u[0] + y * u[1] + z * u[2], b = x * v[0] + y * v[1] + z * v[2];
    on[i] = a; on[i + 1] = b; on[i + 2] = x * d[0] + y * d[1] + z * d[2];
    if (a < u0) u0 = a;
    if (a > u1) u1 = a;
    if (b < v0) v0 = b;
    if (b > v1) v1 = b;
  }
  u0 -= 2.37 * step; v0 -= 2.41 * step;
  const wide = Math.ceil((u1 - u0) / step) + 3, high = Math.ceil((v1 - v0) / step) + 3;
  const depth = new Float32Array(wide * high).fill(-Infinity), tri = new Int32Array(wide * high).fill(-1), back = new Uint8Array(wide * high);
  for (let t = 0; t < n; t++) {
    const k = 9 * t, ax = (on[k] - u0) / step, ay = (on[k + 1] - v0) / step, az = on[k + 2], bx = (on[k + 3] - u0) / step, by = (on[k + 4] - v0) / step, cx = (on[k + 6] - u0) / step, cy = (on[k + 7] - v0) / step;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay), j0 = Math.ceil(Math.min(ay, by, cy)), j1 = Math.floor(Math.max(ay, by, cy)), i0 = Math.ceil(Math.min(ax, bx, cx)), i1 = Math.floor(Math.max(ax, bx, cx));
    if (Math.abs(area) < 1e-8 || i0 > i1 || j0 > j1) continue;
    // Of a sheet with two sides the outer one counts, where both are as near.
    const front = area > 0, more = front ? -2e-4 : 2e-4, bz = on[k + 5] - az, cz = on[k + 8] - az, s1 = (cy - ay) / area, s2 = (cx - ax) / area, w1 = (bx - ax) / area, w2 = (by - ay) / area;
    for (let j = j0; j <= j1; j++) {
      const dj = j - ay;
      // About where the row enters the triangle and leaves it: most are long and thin, and lie across.
      let lo = i0, hi = i1;
      for (let e = 0; e < 3; e++) {
        const per = e === 0 ? s1 : e === 1 ? -w2 : w2 - s1, rest = e === 0 ? -dj * s2 : e === 1 ? dj * w1 : 1 - dj * (w1 - s2), at = ax - (rest + 1e-6) / per;
        if (per > 0) { if (at - 1 > lo) lo = Math.floor(at); } else if (per < 0 && at + 1 < hi) hi = Math.ceil(at);
      }
      for (let i = lo; i <= hi; i++) {
        const s = (i - ax) * s1 - dj * s2, w = dj * w1 - (i - ax) * w2;
        if (s < -1e-6 || w < -1e-6 || s + w > 1 + 1e-6) continue;
        const z = az + s * bz + w * cz, px = j * wide + i;
        if (z > depth[px] + more) { depth[px] = z; tri[px] = t; back[px] = front ? 0 : 1; }
      }
    }
  }
  const place = (px: number): Vec => { const a = u0 + (px % wide) * step, b = v0 + Math.floor(px / wide) * step, c = Number.isFinite(depth[px]) ? depth[px] : 0; return [0, 1, 2].map((j) => a * u[j] + b * v[j] + c * d[j]) as Vec; };
  return { wide, high, depth, tri, back, from: d, place };
}

export interface Hole { points: number; at: Vec; size: Vec; mesh: string }

/**
 * Where a view looks into the car from behind a face, or right through it, in patches of at least `least` points.
 * `solid` says what is well inside the body: a view past it, as between a handrail and the side, goes through nothing.
 */
export function holes(skin: Skin, view: View, least: number, solid: (x: number, y: number, z: number) => boolean): Hole[] {
  const { wide, high, back, tri } = view, bad = new Uint8Array(wide * high), out: Hole[] = [];
  // Nothing at all, and yet not beside the car: closed in on every side.
  const beside = new Uint8Array(wide * high), stack = [0];
  while (stack.length) {
    const p = stack.pop()!;
    if (beside[p] || tri[p] >= 0) continue;
    beside[p] = 1;
    const x = p % wide;
    if (x > 0) stack.push(p - 1);
    if (x < wide - 1) stack.push(p + 1);
    if (p >= wide) stack.push(p - wide);
    if (p < wide * (high - 1)) stack.push(p + wide);
  }
  // What is well inside is within the corners of it all, and past those nothing has to be tried.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], FROM = -32, STEP = 0.04;
  for (let i = 0; i < skin.at.length; i++) { lo[i % 3] = Math.min(lo[i % 3], skin.at[i]); hi[i % 3] = Math.max(hi[i % 3], skin.at[i]); }
  const through = (p: number) => {
    const w = view.place(p), { from: d } = view;
    let [a, b] = [FROM, -FROM];
    for (let j = 0; j < 3; j++) { const [s, t] = [(lo[j] - w[j]) / d[j], (hi[j] - w[j]) / d[j]]; a = Math.max(a, Math.min(s, t)); b = Math.min(b, Math.max(s, t)); }
    for (let n = Math.max(0, Math.ceil((a - FROM) / STEP)), t = FROM + n * STEP; t <= b; t = FROM + ++n * STEP) if (solid(w[0] + t * d[0], w[1] + t * d[1], w[2] + t * d[2])) return true;
    return false;
  };
  for (let p = 0; p < bad.length; p++) bad[p] = tri[p] >= 0 ? back[p] : beside[p] || !through(p) ? 0 : 1;
  for (let p = 0; p < bad.length; p++) {
    if (!bad[p]) continue;
    const lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity], patch = [p], names = new Map<string, number>();
    let points = 0;
    bad[p] = 0;
    while (patch.length) {
      const q = patch.pop()!, w = view.place(q), name = tri[q] >= 0 ? skin.names[skin.of[tri[q]]] : "nothing";
      points++;
      names.set(name, (names.get(name) ?? 0) + 1);
      for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], w[j]); hi[j] = Math.max(hi[j], w[j]); }
      for (const r of [q - 1, q + 1, q - wide, q + wide, q - wide - 1, q - wide + 1, q + wide - 1, q + wide + 1]) if (r >= 0 && r < bad.length && bad[r]) { bad[r] = 0; patch.push(r); }
    }
    if (points >= least) out.push({ points, at: lo.map((v, j) => +((v + hi[j]) / 2).toFixed(2)) as Vec, size: lo.map((v, j) => +(hi[j] - v).toFixed(2)) as Vec, mesh: [...names].sort((a, b) => b[1] - a[1])[0][0] });
  }
  return out.sort((a, b) => b.points - a.points);
}

/** What is seen first at three points of a view or more that should only be seen through a window: by its mesh, or by its paint. */
export function pokingOut(skin: Skin, { tri, place }: View, inner: (mesh: string, paint: string) => boolean): string[] {
  const found = new Map<string, number>(), known = new Map<number, boolean>();
  const isInner = (t: number) => { let is = known.get(t); if (is === undefined) known.set(t, is = inner(skin.names[skin.of[t]], skin.paint[t])); return is; };
  tri.forEach((t, px) => { if (t < 0 || !isInner(t)) return; const at = `${skin.names[skin.of[t]]} near ${place(px).map((v) => v.toFixed(1)).join()}`; found.set(at, (found.get(at) ?? 0) + 1); });
  return [...found].filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1]).map(([at, n]) => `${n} points of ${at}`);
}

/** How far under a piece of lettering what it stands on lies, at the least and the most (m), tried all over it and along its edge. Below nothing, something covers it. */
export function under(skin: Skin, geometry: THREE.BufferGeometry, step = 0.01): { least: number; most: number; at: Vec; size: Vec } {
  const p = geometry.getAttribute("position"), nn = geometry.getAttribute("normal"), index = geometry.index!, lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity], REACH = 0.3;
  for (let i = 0; i < p.count; i++) [p.getX(i), p.getY(i), p.getZ(i)].forEach((v, j) => { lo[j] = Math.min(lo[j], v); hi[j] = Math.max(hi[j], v); });
  const near: number[] = [], { at } = skin;
  for (let k = 0; k < at.length; k += 9) if ([0, 1, 2].every((j) => Math.min(at[k + j], at[k + 3 + j], at[k + 6 + j]) < hi[j] + REACH && Math.max(at[k + j], at[k + 3 + j], at[k + 6 + j]) > lo[j] - REACH)) near.push(k);
  let least = Infinity, most = -Infinity, worst: Vec = [0, 0, 0];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const v = index.getX(i + k); return { p: [p.getX(v), p.getY(v), p.getZ(v)] as Vec, n: [nn.getX(v), nn.getY(v), nn.getZ(v)] as Vec }; });
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(...a.p.map((v, j) => v - b.p[j])), Math.hypot(...a.p.map((v, j) => v - c.p[j]))) / step));
    for (let s = 0; s <= n; s++) for (let t = 0; t <= n - s; t++) {
      const mix = (k: "p" | "n") => [0, 1, 2].map((j) => a[k][j] + ((b[k][j] - a[k][j]) * s + (c[k][j] - a[k][j]) * t) / n) as Vec, q = mix("p"), out = unit(mix("n")), from = q.map((v, j) => v + out[j] * REACH) as Vec;
      let first = Infinity;
      // Written out, and not with cross(): it is done some hundred million times.
      const [dx, dy, dz] = [-out[0], -out[1], -out[2]];
      for (const k of near) {
        const Ax = at[k], Ay = at[k + 1], Az = at[k + 2], ex = at[k + 3] - Ax, ey = at[k + 4] - Ay, ez = at[k + 5] - Az, fx = at[k + 6] - Ax, fy = at[k + 7] - Ay, fz = at[k + 8] - Az;
        const hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx, det = ex * hx + ey * hy + ez * hz;
        if (Math.abs(det) < 1e-12) continue;
        const wx = from[0] - Ax, wy = from[1] - Ay, wz = from[2] - Az, u = (wx * hx + wy * hy + wz * hz) / det;
        if (u < -1e-7 || u > 1 + 1e-7) continue;
        const gx = wy * ez - wz * ey, gy = wz * ex - wx * ez, gz = wx * ey - wy * ex, v = (dx * gx + dy * gy + dz * gz) / det, d = (fx * gx + fy * gy + fz * gz) / det;
        if (v < -1e-7 || u + v > 1 + 1e-7 || d < 0) continue;
        if (d < first) first = d;
      }
      const gap = first - REACH;
      if (gap < least) { least = gap; worst = q; }
      most = Math.max(most, gap);
    }
  }
  return { least, most, at: worst, size: hi.map((v, j) => v - lo[j]) as Vec };
}
