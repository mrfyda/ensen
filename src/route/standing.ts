// STANDING — how high whatever stands beside the line is: for every cell of ground the lowest
// and the highest of it. Taken off the geometry as the world is built, and asked by the
// cameras outside (camera-rig.ts), which must not stand in a house, nor behind one.

import { inside } from "./platform-forms.ts";

import type * as THREE from "three";
import type { Alignment } from "./alignment.ts";
import type { Place } from "./ribbon.ts";
import type { Part, Surface } from "./world-parts.ts";

/** How far from the path anything is told of, the size of a cell, and how far apart a face is looked at (m). */
const BESIDE_M = 70, CELL_M = 1.25, STEP_M = 0.9;
/** Heights are in decimetres above the sea. What stands on the ground begins below everything. */
const NONE = -32768, GROUND = -32767;
/** A roof on posts is no thicker than this (m). */
const ROOF_M = 4;
/** Rows across the path that tell of other tracks, and how much higher or lower those are at most (m). */
export const TRACKS_ROW_M = 10;
const LEVEL_M = 3;

export type Box = [west: number, south: number, east: number, north: number];
/** `thin`: of masts and the like, which are easily missed. */
export interface Heap { x: number; y: number; columns: number; thin: boolean; low: Int16Array; high: Int16Array }

/** The ground beside some points of a path. */
export function besidePath(points: number[], from: number, to: number): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = from; i <= to; i++) {
    const x = points[2 * i], y = points[2 * i + 1];
    box[0] = Math.min(box[0], x - BESIDE_M); box[1] = Math.min(box[1], y - BESIDE_M);
    box[2] = Math.max(box[2], x + BESIDE_M); box[3] = Math.max(box[3], y + BESIDE_M);
  }
  return box;
}

export class Heaper {
  private readonly heap: Heap;
  private any = false;

  constructor([x0, y0, x1, y1]: Box, thin = false) {
    const columns = Math.max(1, Math.ceil((x1 - x0) / CELL_M)), cells = columns * Math.max(1, Math.ceil((y1 - y0) / CELL_M));
    this.heap = { x: x0, y: y0, columns, thin, low: new Int16Array(cells).fill(32767), high: new Int16Array(cells).fill(NONE) };
  }

  /** `low` and `high` in metres above the sea; without `low` it stands on the ground. */
  put(x: number, y: number, low: number | null, high: number): void {
    const { heap } = this, c = Math.floor((x - heap.x) / CELL_M), k = Math.floor((y - heap.y) / CELL_M) * heap.columns + c;
    if (c < 0 || c >= heap.columns || k < 0 || k >= heap.high.length) return;
    this.any = true;
    heap.low[k] = Math.min(heap.low[k], low === null ? GROUND : Math.round(low * 10));
    heap.high[k] = Math.max(heap.high[k], Math.round(high * 10));
  }

  disc(x: number, y: number, r: number, low: number | null, high: number): void {
    for (let a = -r; a <= r; a += STEP_M) for (let b = -r; b <= r; b += STEP_M) if (a * a + b * b <= r * r) this.put(x + a, y + b, low, high);
  }

  /** Every face of a geometry about `centre`, in the axes of the scene. */
  faces(g: THREE.BufferGeometry, centre: Place, onGround = false): void {
    const p = g.getAttribute("position").array, { index } = g, n = (g.userData.coarse as { upTo: number } | undefined)?.upTo ?? index?.count ?? p.length / 3, { heap } = this;
    const east = heap.x + heap.columns * CELL_M, north = heap.y + (heap.high.length / heap.columns) * CELL_M, x = [0, 0, 0], y = [0, 0, 0], z = [0, 0, 0];
    for (let i = 0; i + 2 < n; i += 3) {
      for (let k = 0; k < 3; k++) { const j = 3 * (index ? index.getX(i + k) : i + k); x[k] = centre.x + p[j]; y[k] = centre.y - p[j + 2]; z[k] = centre.z + p[j + 1]; }
      if (Math.max(...x) < heap.x || Math.min(...x) > east || Math.max(...y) < heap.y || Math.min(...y) > north) continue;
      // From the corner across from the shortest side, so that a sliver takes few steps.
      const sides = [0, 1, 2].map((k) => Math.hypot(x[(k + 1) % 3] - x[(k + 2) % 3], y[(k + 1) % 3] - y[(k + 2) % 3])), a = sides.indexOf(Math.min(...sides)), b = (a + 1) % 3, c = (a + 2) % 3;
      const rows = Math.max(1, Math.ceil(Math.max(sides[b], sides[c]) / STEP_M));
      for (let r = 0; r <= rows; r++) {
        const v = r / rows, across = Math.max(1, Math.ceil((sides[a] * v) / STEP_M));
        for (let q = 0; q <= across; q++) {
          const w = (v * q) / across, u = v - w, h = z[a] + (z[b] - z[a]) * u + (z[c] - z[a]) * w;
          this.put(x[a] + (x[b] - x[a]) * u + (x[c] - x[a]) * w, y[a] + (y[b] - y[a]) * u + (y[c] - y[a]) * w, onGround ? null : h, h);
        }
      }
    }
  }

  /** There is room under a roof, whose underside is at `z`, and under its eaves. */
  under(outline: number[], z: number): void {
    const { heap } = this, [x, y] = [0, 1].map((k) => outline.filter((_, i) => i % 2 === k));
    for (let v = Math.min(...y); v <= Math.max(...y); v += CELL_M) for (let u = Math.min(...x); u <= Math.max(...x); u += CELL_M) {
      if (!inside(u, v, outline)) continue;
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) {
        const c = Math.floor((u - heap.x) / CELL_M) + a, k = (Math.floor((v - heap.y) / CELL_M) + b) * heap.columns + c;
        if (c >= 0 && c < heap.columns && heap.low[k] === GROUND && heap.high[k] < 10 * (z + ROOF_M)) heap.low[k] = Math.round(z * 10);
      }
    }
  }

  done(): Heap[] { return this.any ? [this.heap] : []; }
}

const SOLID = new Set<Surface>(["concrete", "paving", "cement", "edge", "deck", "ashlar", "formwork", "dressed"]), THIN = new Set<Surface>(["mast", "painted"]);

/** What of the railway's own parts stands there. */
export function heapsOf(parts: Part[], centre: Place, box: Box): Heap[] {
  return [SOLID, THIN].flatMap((kinds) => {
    const these = parts.flatMap((p) => (p.geometry && kinds.has(p.surface) ? [p.geometry] : []));
    if (!these.length) return [];
    const heaper = new Heaper(box, kinds === THIN);
    for (const g of these) heaper.faces(g, centre);
    return heaper.done();
  });
}

/** How far right of the path other tracks are, by rows across it. */
export function tracksBeside(line: Alignment, tracks: { points: number[]; z: number[] }[]): Map<number, number[]> {
  const rows = new Map<number, number[]>();
  for (const { points, z } of tracks) {
    if (z.length < 2) continue;
    const { s, off } = line.trace(points);
    s.forEach((at, i) => {
      if (Math.abs(off[i]) > BESIDE_M || Math.abs(z[i] - line.at(at).z) > LEVEL_M) return;
      const row = Math.round(at / TRACKS_ROW_M), list = rows.get(row);
      if (list) list.push(off[i]); else rows.set(row, [off[i]]);
    });
  }
  return rows;
}

export class Standing {
  private readonly heaps = new Set<Heap>();
  add(heap: Heap): void { this.heaps.add(heap); }
  drop(heap: Heap): void { this.heaps.delete(heap); }

  /** The top of what a place comes within `clearM` of, or -Infinity where nothing is in the way. */
  topAt(x: number, y: number, z: number, clearM = 0, thin = true): number {
    let top = -Infinity;
    for (const h of this.heaps) {
      const c = Math.floor((x - h.x) / CELL_M), r = Math.floor((y - h.y) / CELL_M), k = r * h.columns + c;
      if (c < 0 || r < 0 || c >= h.columns || k >= h.high.length || (h.thin && !thin)) continue;
      if (h.high[k] / 10 > z - clearM && h.low[k] / 10 < z + clearM) top = Math.max(top, h.high[k] / 10);
    }
    return top;
  }
}
