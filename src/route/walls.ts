// WALLS — walls beside the line and in the fields, as geometry: a foot that follows the
// ground on both of its sides, a coping that stands out, and dirt where water leaves it.
//
// Where a wall is and what kind the map calls it is sourced. GENERIC: what it is built
// of, stone in the country and plaster or concrete in a town, and how thick it is.
//
// For a worker: geometry only.

import * as THREE from "three";

import type { Place } from "./ribbon.ts";

export type WallKind = "wall" | "retaining_wall" | "noise_barrier" | "city_wall";

/** What one stretch of a wall does: where it runs, and between which heights. */
export interface WallRun { points: number[]; foot: number[]; top: number[]; kind: WallKind; paint: number }

/** Half as thick (m), how far its coping stands out and how thick that is; and by how much it leans back for every metre of height. */
const BUILT: Record<WallKind, { half: number; out: number; cap: number; lean: number }> = {
  wall: { half: 0.14, out: 0.05, cap: 0.09, lean: 0 }, retaining_wall: { half: 0.24, out: 0.06, cap: 0.16, lean: 0.05 },
  noise_barrier: { half: 0.08, out: 0.02, cap: 0.06, lean: 0 }, city_wall: { half: 0.7, out: 0.08, cap: 0.2, lean: 0.03 },
};
/** How light a wall is at its foot, somewhat up, under its coping, and the coping itself. */
const SHADES = { foot: 0.5, up: 0.93, under: 0.72, cap: 1.08 }, SPLASH_M = 0.7;

export class Walls {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly col: number[] = [];
  private readonly index: number[] = [];
  private readonly at: Place;
  constructor(at: Place) { this.at = at; }

  add({ points: p, foot, top, kind, paint }: WallRun): void {
    const n = foot.length, { half, out, cap, lean } = BUILT[kind];
    if (n < 2) return;
    const run = [0], right = foot.map((_, i) => {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = p[2 * b] - p[2 * a], dy = p[2 * b + 1] - p[2 * a + 1], l = Math.hypot(dx, dy) || 1;
      return [dy / l, -dx / l];
    });
    for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]));
    /** One face along the whole of it, between two lines given by how far out and how high they are at each point. */
    const strip = (low: (i: number) => [number, number, number], high: (i: number) => [number, number, number], side: number, up: number, flat = false) => {
      const first = this.pos.length / 3;
      for (let i = 0; i < n; i++) {
        for (const [off, z, shade] of [low(i), high(i)]) this.corner(p[2 * i] + right[i][0] * off, p[2 * i + 1] + right[i][1] * off, z, right[i][0] * side, right[i][1] * side, up, run[i], flat ? off : z, shade * paint);
        if (i) this.quad(first + 2 * i - 2, first + 2 * i - 1, first + 2 * i, first + 2 * i + 1, side > 0);
      }
    };
    for (const side of [-1, 1]) {
      const face = (i: number, z: number) => side * (half + lean * (top[i] - cap - z)), rise = (i: number) => Math.min(foot[i] + SPLASH_M, (foot[i] + top[i] - cap) / 2);
      strip((i) => [face(i, foot[i]), foot[i], SHADES.foot], (i) => [face(i, rise(i)), rise(i), SHADES.up], side, 0);
      strip((i) => [face(i, rise(i)), rise(i), SHADES.up], (i) => [face(i, top[i] - cap), top[i] - cap, SHADES.under], side, 0);
      strip((i) => [side * half, top[i] - cap, 0.45], (i) => [side * (half + out), top[i] - cap + 0.001, 0.45], side, -0.9);
      strip((i) => [side * (half + out), top[i] - cap, SHADES.cap], (i) => [side * (half + out), top[i], SHADES.cap], side, 0);
    }
    strip((i) => [-half - out, top[i], SHADES.cap], (i) => [half + out, top[i], SHADES.cap], 0, 1, true);
    for (const [i, way] of [[0, -1], [n - 1, 1]]) {
      const [rx, ry] = right[i], first = this.pos.length / 3, w = half + out;
      for (const [off, z, shade] of [[-w, foot[i], SHADES.foot], [w, foot[i], SHADES.foot], [-w, top[i], SHADES.up], [w, top[i], SHADES.up]]) this.corner(p[2 * i] + rx * off, p[2 * i + 1] + ry * off, z, -ry * way, rx * way, 0, off, z, shade * paint);
      this.quad(first, first + 1, first + 2, first + 3, way > 0);
    }
  }

  private corner(x: number, y: number, z: number, nx: number, ny: number, up: number, u: number, v: number, shade: number): void {
    const l = Math.hypot(nx, ny, up) || 1;
    this.pos.push(x - this.at.x, z - this.at.z, -(y - this.at.y)); this.nor.push(nx / l, up / l, -ny / l); this.uv.push(u, v); this.col.push(shade, shade, shade);
  }

  /** Two corners and the two next to them. */
  private quad(a: number, b: number, c: number, d: number, turned: boolean): void { this.index.push(...(turned ? [a, c, b, b, c, d] : [a, b, c, b, d, c])); }

  geometry(): THREE.BufferGeometry | null {
    if (!this.index.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Uint8BufferAttribute(this.col.map((v) => Math.min(255, Math.round(170 * v))), 3, true));
    g.setIndex(this.index);
    return g;
  }
}
