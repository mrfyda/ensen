// LAND MESH — the ground as geometry: in tiles near the train, cut open where a
// tunnel goes into it, and in whole squares, coarser, as far as the horizon.
//
// Pure geometry, for a worker.

import * as THREE from "three";

import { BED_M } from "./alignment.ts";
import { LandSquare, SIDE } from "./land.ts";
import { Tunnels } from "./tunnels.ts";

import type { Alignment } from "./alignment.ts";
import type { Place } from "./ribbon.ts";

/** A square is this many tiles wide. */
export const TILES = 16;
/** Blocks of a square seen from afar are split no further than this. */
const FAR_DEPTH = 5;
/** Of a tile with no survey under it: cells along a side. */
const PLAIN = 32;
const COVER_M = 1;                // of ground at least over a tunnel's roof
const SKIRT_M = 6;                // a tile's edge goes this far down, to close the gap to coarser ground
/** Around a mouth: how far along the track ground is parted, and how far beside the bore that fades out. */
const PART_M = 16, FADE_M = 8;

/** Ground heights by place, wherever they come from. */
export interface Heights {
  at(x: number, y: number): number;
  /** The square a place is in, if it is loaded and surveyed. */
  square(x: number, y: number): LandSquare | null;
}

/** What the railway does to the ground of one tile. */
export interface Digging {
  line: Alignment;
  tunnels: Tunnels;
  /** Whether a place is right by a track that is out in the open. */
  byOpenTrack(x: number, y: number): boolean;
  /** Part of the path that is near the tile, as first and last point. */
  points: [number, number];
}

class Soup {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly index: number[] = [];

  add(x: number, y: number, z: number, n: number[]): number {
    this.pos.push(x, y, z); this.nor.push(n[0], n[1], n[2]);
    return this.pos.length / 3 - 1;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), nor = new Int8Array((this.nor.length / 3) * 4);
    for (let i = 0; i < this.nor.length / 3; i++) for (let k = 0; k < 3; k++) nor[4 * i + k] = Math.round(this.nor[3 * i + k] * 127);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
    g.setIndex(this.index);
    return g;
  }
}

/** The ground's upward direction at a place, in the scene's axes. */
function slopeAt(land: Heights, x: number, y: number, e: number): number[] {
  const dx = (land.at(x + e, y) - land.at(x - e, y)) / (2 * e), dy = (land.at(x, y + e) - land.at(x, y - e)) / (2 * e), l = Math.hypot(dx, dy, 1);
  return [-dx / l, 1 / l, dy / l];
}

/** The ground of one tile, `sizeM` wide, about its south-west corner `at`. */
export function tileMesh(land: Heights, at: Place, sizeM: number, dig: Digging | null): THREE.BufferGeometry {
  const soup = new Soup(), square = land.square(at.x + 1, at.y + 1), near = dig && digging(dig);
  const patch = (x0: number, y0: number, step: number, n: number) => {
    const ids: number[] = [], places: number[][] = [];
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
      const x = x0 + c * step, y = y0 + r * step, own = land.at(x, y), z = near ? near.settle(x, y, own) : own;
      ids.push(soup.add(x - at.x, z - at.z, -(y - at.y), slopeAt(land, x, y, step)));
      places.push([x, y, z]);
    }
    const corner = (i: number) => ({ id: ids[i], x: places[i][0], y: places[i][1], z: places[i][2] });
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const k = r * (n + 1) + c, quad = [[k, k + 1, k + n + 1], [k + 1, k + n + 2, k + n + 1]];
      for (const t of quad) if (!near?.parts(t.map(corner), soup, at)) soup.index.push(ids[t[0]], ids[t[1]], ids[t[2]]);
    }
    // Down from the tile's own edge.
    const rim = (on: boolean, from: number, stride: number, flip: boolean) => {
      if (!on) return;
      for (let i = 0; i < n; i++) {
        const [a, b] = [from + i * stride, from + (i + 1) * stride], low = [a, b].map((k) => soup.add(places[k][0] - at.x, places[k][2] - at.z - SKIRT_M, -(places[k][1] - at.y), soup.nor.slice(3 * ids[k], 3 * ids[k] + 3)));
        soup.index.push(...(flip ? [ids[a], ids[b], low[0], ids[b], low[1], low[0]] : [ids[a], low[0], ids[b], ids[b], low[0], low[1]]));
      }
    };
    const is = (v: number, w: number) => Math.abs(v - w) < 0.01, end = n * (n + 1);
    rim(is(y0, at.y), 0, 1, true);
    rim(is(y0 + n * step, at.y + sizeM), end, 1, false);
    rim(is(x0, at.x), 0, n + 1, false);
    rim(is(x0 + n * step, at.x + sizeM), n, n + 1, true);
  };

  if (!square) patch(at.x, at.y, sizeM / PLAIN, PLAIN);
  else {
    const over = square.blocks[square.blockAt(at.x + sizeM / 2, at.y + sizeM / 2)];
    if (square.cellM / (1 << over.depth) >= sizeM) {
      const n = Math.max(1, Math.round(sizeM / square.stepM(over)));
      patch(at.x, at.y, sizeM / n, n);
    } else {
      for (const b of square.blocks) {
        const wide = square.cellM / (1 << b.depth), x = square.x + b.col * wide, y = square.y + b.row * wide;
        if (x > at.x - 0.01 && x < at.x + sizeM - 0.01 && y > at.y - 0.01 && y < at.y + sizeM - 0.01) patch(x, y, wide / SIDE, SIDE);
      }
    }
  }
  return soup.geometry();
}

/** What tunnels do to the ground: their roofs are covered, their covered ways dug out, and at a mouth it is parted. */
function digging({ line, tunnels, byOpenTrack, points: [i0, i1] }: Digging) {
  const { points: p } = line, from = line.along[i0] - 30, to = line.along[i1] + 30;
  const bores = tunnels.bores.filter((b) => b.to > from && b.from < to), mouths = tunnels.mouths.filter((m) => m.bore.kind !== "slab" && m.s > from && m.s < to);
  if (!bores.length) return null;
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = i0; i <= i1; i++) box = [Math.min(box[0], p[2 * i]), Math.min(box[1], p[2 * i + 1]), Math.max(box[2], p[2 * i]), Math.max(box[3], p[2 * i + 1])];
  const locate = (x: number, y: number) => {
    if (x < box[0] - 60 || y < box[1] - 60 || x > box[2] + 60 || y > box[3] + 60) return null;
    const at = line.locate(x, y, (i0 + i1) >> 1, (i1 - i0) / 2 + 2);
    return Math.abs(at.off) < 60 ? at : null;
  };

  function settle(x: number, y: number, z: number): number {
    const at = locate(x, y);
    if (!at) return z;
    for (const b of bores) {
      if (at.s < b.from - 6 || at.s > b.to + 6) continue;
      const a = tunnels.across(b, Math.max(b.from, Math.min(b.to, at.s)));
      if (b.kind === "slab") {
        const beside = Math.max(0, a.left + 2.6 - at.off, at.off - a.right + 2.6);
        z = Math.min(z, a.z - BED_M + Math.max(beside - 6, 0) / 1.5);
      } else if (at.s > b.from && at.s < b.to && at.off > a.left - 4 && at.off < a.right + 4 && z < a.z + a.roof + COVER_M && !byOpenTrack(x, y)) z = a.z + a.roof + COVER_M;
    }
    return z;
  }

  interface Corner { id: number; x: number; y: number; z: number }
  /**
   * Parts a triangle that lies across a mouth. The ground does not slope from the track
   * up to the hill over it: it stops at the mouth, level on both sides, and a wall stands
   * between, with a hole for the way in. True if it has been dealt with.
   */
  function parts(t: Corner[], soup: Soup, at: Place): boolean {
    for (const m of mouths) {
      const pose = line.at(m.s), ux = Math.cos(pose.heading), uy = Math.sin(pose.heading);
      const ahead = (v: { x: number; y: number }) => (v.x - pose.x) * ux + (v.y - pose.y) * uy, right = (v: { x: number; y: number }) => (v.x - pose.x) * uy - (v.y - pose.y) * ux;
      const d = t.map(ahead), off = t.map(right);
      if (Math.min(...d) > 0 || Math.max(...d) <= 0 || d.some((v) => Math.abs(v) > PART_M)) continue;
      const { beside, top } = Tunnels.front(m), lo = m.left - beside, hi = m.right + beside;
      const past = (v: number) => Math.max(0, lo - v, v - hi);
      if (Math.min(...off.map(past)) > FADE_M) continue;
      // The two edges that cross the plane of the mouth.
      const cut = [0, 1, 2].flatMap((i) => {
        const j = (i + 1) % 3;
        if ((d[i] > 0) === (d[j] > 0)) return [];
        const f = d[i] / (d[i] - d[j]), a = t[i], b = t[j], x = a.x + f * (b.x - a.x), y = a.y + f * (b.y - a.y), plain = a.z + f * (b.z - a.z), w = 1 - Math.min(1, past(right({ x, y })) / FADE_M);
        const [front, back] = d[i] > 0 ? [a, b] : [b, a];                       // ahead of the plane, and behind it
        return [{ i, x, y, off: right({ x, y }), front: plain + w * (front.z - plain), back: plain + w * (back.z - plain) }];
      });
      if (cut.length !== 2) continue;
      const flat = [0, 1, 0], put = (x: number, y: number, z: number) => soup.add(x - at.x, z - at.z, -(y - at.y), flat);
      for (const ahead_ of [true, false]) {
        const poly: number[] = [];
        for (let i = 0; i < 3; i++) {
          if (d[i] > 0 === ahead_) poly.push(t[i].id);
          const c = cut.find((v) => v.i === i);
          if (c) poly.push(put(c.x, c.y, ahead_ ? c.front : c.back));
        }
        for (let i = 1; i + 1 < poly.length; i++) soup.index.push(poly[0], poly[i], poly[i + 1]);
      }
      // The face between, but for the front wall's place: that wall is tunnels.ts's.
      const [a, b] = cut[0].off < cut[1].off ? cut : [cut[1], cut[0]], n = [ux * m.out, 0, -uy * m.out];
      const stops = [a.off, ...[lo + 0.1, hi - 0.1].filter((v) => v > a.off && v < b.off), b.off];
      for (let i = 0; i + 1 < stops.length; i++) {
        const open = (stops[i] + stops[i + 1]) / 2 > lo + 0.1 && (stops[i] + stops[i + 1]) / 2 < hi - 0.1;
        const ends = [stops[i], stops[i + 1]].map((v) => {
          const f = (v - a.off) / (b.off - a.off || 1), one = a.front + f * (b.front - a.front), two = a.back + f * (b.back - a.back), low = Math.min(one, two), foot = open ? Math.max(low, m.z + top - 0.1) : low;
          return { x: pose.x + uy * v, y: pose.y - ux * v, foot, head: Math.max(one, two, foot) };
        });
        const k = ends.flatMap((e) => [soup.add(e.x - at.x, e.foot - at.z, -(e.y - at.y), n), soup.add(e.x - at.x, e.head - at.z, -(e.y - at.y), n)]);
        soup.index.push(k[0], k[2], k[1], k[1], k[2], k[3]);
      }
      return true;
    }
    return false;
  }
  return { settle, parts };
}

/** Lowered a little, so that the finer ground lies over it, but never under the sea. */
const sunk = (z: number) => z - Math.min(1.2, 0.3 * Math.max(0, z));

/** The ground of a whole square as seen from afar, about its south-west corner. */
export function squareMesh(square: LandSquare): THREE.BufferGeometry {
  const soup = new Soup(), land: Heights = { at: (x, y) => square.at(x, y), square: () => square }, done = new Set<string>();
  for (const b of square.blocks) {
    const up = Math.max(0, b.depth - FAR_DEPTH), depth = b.depth - up, row = b.row >> up, col = b.col >> up, key = `${depth} ${row} ${col}`;
    if (done.has(key)) continue;
    done.add(key);
    const step = square.cellM / (SIDE << depth), x0 = col * SIDE * step, y0 = row * SIDE * step, first = soup.pos.length / 3;
    for (let r = 0; r <= SIDE; r++) for (let c = 0; c <= SIDE; c++) {
      const x = square.x + x0 + c * step, y = square.y + y0 + r * step;
      soup.add(x0 + c * step, sunk(square.at(x, y)), -(y0 + r * step), slopeAt(land, x, y, step));
    }
    for (let r = 0; r < SIDE; r++) for (let c = 0; c < SIDE; c++) {
      const k = first + r * (SIDE + 1) + c, n = SIDE + 1;
      soup.index.push(k, k + 1, k + n, k + 1, k + n + 1, k + n);
    }
  }
  return soup.geometry();
}

