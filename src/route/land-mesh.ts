// LAND MESH — the ground as geometry: in tiles near the train, cut open where a
// tunnel goes into it, and in whole squares, coarser, as far as the horizon.
//
// Pure geometry, for a worker.

import * as THREE from "three";

import { BED_M } from "./alignment.ts";
import { LandSquare, SIDE, SQUARE_PARTS } from "./land.ts";
import { SHORE_CELL_M } from "./shores.ts";
import { Tunnels } from "./tunnels.ts";

import type { Alignment } from "./alignment.ts";
import type { Place } from "./ribbon.ts";
import type { Shore } from "./shores.ts";
import type { Bore } from "./tunnels.ts";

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
/** How far into a tunnel its bore is kept free of ground. Further in, the ground lies over its roof. */
const FREE_IN_M = 22, MOUTH_M = 12;
/** Either side of our own track that steep ground may not come nearer than. */
const ROOM_M = 2.9;
/** From the inside of a tunnel's wall to where ground beside it begins: a little less than the wall is thick. */
const WALL_M = 0.45;
/** Each piece of ground sees a bent wall as straight, and as a little elsewhere than the next one does (m). */
const ON_LINE_M = 0.12;
/** Lower steps than this from its roof to the land beside it are left as slopes (m). */
const SHELF_M = 1.2;

/** Ground heights by place, wherever they come from. */
export interface Heights {
  at(x: number, y: number): number;
  /** The square a place is in, if it is loaded and surveyed. */
  square(x: number, y: number): LandSquare | null;
  /** The roads laid on it: whether a cell `wide` across, by its middle, is too coarse for one that runs there, and how far a place is from the edge of the nearest. */
  roads?: { uneven(x: number, y: number, wide: number): boolean; off(x: number, y: number): number };
}

/** What the railway does to the ground of one tile. */
export interface Digging {
  line: Alignment;
  tunnels: Tunnels;
  /** The highest the ground can be at a place for the track out in the open near it; Infinity where there is none. */
  ceiling(x: number, y: number): number;
  /** The lowest it can be, for track that lies on it. */
  floor(x: number, y: number): number;
  /** Metres to the nearest track out in the open; Infinity far from any. */
  apart(x: number, y: number): number;
  /** Where a wall holds up track above other track near a place: a point of it, the way it faces, and how high the ground is behind it (m above the sea). */
  step?(x: number, y: number): { x: number; y: number; nx: number; ny: number; z: number } | null;
  /** Where our track begins and ends along the line, if it does. */
  railed?: [number, number];
  /** Part of the path that is near the tile, as first and last point. */
  points: [number, number];
}

/** Steep ground this near track is made of cells this fine (m), as rough as earth and rock are that were dug or slid, but not against the ballast. */
const ROUGH_WITHIN_M = 14, ROUGH_CELL_M = 1.7, FROM_BED_M = 4.2;

/** Smooth noise about 0, by cells of a metre. */
function lumps(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const at = (a: number, b: number) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v - 0.5;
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
function slopeAt(land: Pick<Heights, "at">, x: number, y: number, e: number): number[] {
  const dx = (land.at(x + e, y) - land.at(x - e, y)) / (2 * e), dy = (land.at(x, y + e) - land.at(x, y - e)) / (2 * e), l = Math.hypot(dx, dy, 1);
  return [-dx / l, 1 / l, dy / l];
}

/** The ground of one tile, `sizeM` wide, about its south-west corner `at`. */
export function tileMesh(land: Heights, at: Place, sizeM: number, dig: Digging | null, shore: Shore | null = null): THREE.BufferGeometry {
  const soup = new Soup(), square = land.square(at.x + 1, at.y + 1), near = dig && digging(dig);
  const settledAt = new Map<number, number>();
  /** The ground as the railway leaves it. Asked for again and again at the same places. */
  const settled = (x: number, y: number): number => {
    if (!near) return land.at(x, y);
    const key = Math.round((x - at.x + 64) * 32) * 65536 + Math.round((y - at.y + 64) * 32);
    let z = settledAt.get(key);
    if (z === undefined) settledAt.set(key, z = near.settle(x, y, land.at(x, y)));
    return z;
  };
  const climb = (x: number, y: number, e: number) => Math.hypot(settled(x + e, y) - settled(x - e, y), settled(x, y + e) - settled(x, y - e)) / (2 * e);
  const ease = (v: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  /** How far up or down a place on a steep face by the track stands out. */
  const rough = (x: number, y: number, e: number): number => {
    const d = dig!.apart(x, y);
    if (d < FROM_BED_M || d > ROUGH_WITHIN_M) return 0;
    const steep = ease(climb(x, y, e), 0.4, 0.95) * ease(land.roads?.off(x, y) ?? 3, 0, 2.5) * ease(d, FROM_BED_M, FROM_BED_M + 2.5) * ease(d, ROUGH_WITHIN_M, ROUGH_WITHIN_M - 3);
    return steep && steep * (1.3 * lumps(x / 4.3, y / 4.3) + 0.8 * lumps(x / 1.9 + 7, y / 1.9));
  };
  /** Height on the edge between two corners of a larger cell: as straight as that, but where it drops from a tunnel's roof or at a wall. */
  const along = (x: number, y: number, a: [number, number], b: [number, number], f: number): number => {
    return between(x, y, [...a, settled(...a)], [...b, settled(...b)], f);
  };
  const between = (x: number, y: number, a: [number, number, number], b: [number, number, number], f: number): number => (Math.abs(b[2] - a[2]) > SHELF_M && near?.drops(a, b) ? settled(x, y) : a[2] + f * (b[2] - a[2]));
  const patch = (x0: number, y0: number, step: number, n: number) => {
    // By a tunnel the ground is worked on, and has to be fine enough for it.
    const worked = near?.touches(x0, y0, step * n) ?? false;
    if (worked) { const finer = Math.ceil(step / 5); step /= finer; n *= finer; }
    /** The ground at a corner. On the edge of a block of larger cells that is a place on the side of one of them. */
    const placed = (x: number, y: number): number => {
      const [west, east, south, north] = [x - x0, x0 + n * step - x, y - y0, y0 + n * step - y].map((m) => m < 0.01);
      if (square && land.roads) for (const [on, dx, dy] of [[west, -0.5, 0], [east, 0.5, 0], [south, 0, -0.5], [north, 0, 0.5]] as const) {
        const [u, v] = [x + dx, y + dy];
        if (!on || u < square.x || v < square.y || u >= square.x + square.cellM || v >= square.y + square.cellM) continue;
        const b = square.blocks[square.blockAt(u, v)], wide = square.stepM(b);
        if (wide < 1.5 * step) continue;
        const at = dx ? y - square.y : x - square.x, from = Math.floor(at / wide + 1e-6) * wide, f = (at - from) / wide;
        if (f > 1e-3) return dx ? along(x, y, [x, square.y + from], [x, square.y + from + wide], f) : along(x, y, [square.x + from, y], [square.x + from + wide, y], f);
      }
      return settled(x, y);
    };
    const sheet = (x0: number, y0: number, step: number, n: number, leftOut?: (x: number, y: number) => boolean, coarser?: (across: number, up: number) => boolean, bank = false) => {
      const ids: number[] = [], places: number[][] = [], surface: Pick<Heights, "at"> = bank ? { at: (x, y) => settled(x, y) + rough(x, y, step) } : land;
      for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
        const x = x0 + c * step, y = y0 + r * step, a = Math.sign(c) - Math.sign(n - c), b = Math.sign(r) - Math.sign(n - r);
        let z = bank ? surface.at(x, y) : placed(x, y);
        // Where it meets ground of larger cells it is as straight as their edge.
        if (coarser && a && b) { if (coarser(a, 0) || coarser(0, b) || coarser(a, b)) z = placed(x, y); }
        else if (coarser && a && coarser(a, 0)) z = between(x, y, [x, y0, placed(x, y0)], [x, y0 + n * step, placed(x, y0 + n * step)], r / n);
        else if (coarser && b && coarser(0, b)) z = between(x, y, [x0, y, placed(x0, y)], [x0 + n * step, y, placed(x0 + n * step, y)], c / n);
        ids.push(soup.add(x - at.x, z - at.z, -(y - at.y), slopeAt(surface, x, y, step)));
        places.push([x, y, z]);
      }
      const corner = (i: number) => ({ id: ids[i], x: places[i][0], y: places[i][1], z: places[i][2] });
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (leftOut?.(x0 + c * step, y0 + r * step)) continue;
        const k = r * (n + 1) + c, quad = [[k, k + 1, k + n + 1], [k + 1, k + n + 2, k + n + 1]];
        for (const t of quad) if (!near?.parts(t.map(corner), soup, at)) soup.index.push(ids[t[0]], ids[t[1]], ids[t[2]]);
      }
      return { ids, places };
    };
    // Where land goes into water a cell is split. It is as surveyed again before its edge, so that it meets the next.
    const finer = Math.ceil(step / SHORE_CELL_M), byWater = finer > 1 && shore?.touches(x0, y0, step * n) ? (x: number, y: number) => shore.touches(x, y, step) : undefined;
    // So is a cell beside track where the ground is steep, or steep next to it, and every one by a mouth, or they would part apart.
    // Over our own track the ground is cut away by whole cells.
    const closer = Math.ceil(step / ROUGH_CELL_M), banks = new Set<number>();
    if (near && closer > 1) for (let r = -1; r <= n; r++) for (let c = -1; c <= n; c++) {
      const x = x0 + (c + 0.5) * step, y = y0 + (r + 0.5) * step;
      if (near.byMouth(x, y, step)) banks.add(r * 1000 + c);
      else if (land.roads?.uneven(x, y, step)) { if (!near.onTrack(x, y, step)) banks.add(r * 1000 + c); }
      else if (dig.apart(x, y) < ROUGH_WITHIN_M + step && climb(x, y, step / 2) > 0.36) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (!near.onTrack(x + b * step, y + a * step, step)) banks.add((r + a) * 1000 + c + b);
    }
    const cellOf = (x: number, y: number) => Math.round((y - y0) / step) * 1000 + Math.round((x - x0) / step), split = byWater || banks.size ? (x: number, y: number) => banks.has(cellOf(x, y)) || !!byWater?.(x, y) : undefined;
    const { ids, places } = sheet(x0, y0, step, n, split);
    if (split) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const x = x0 + c * step, y = y0 + r * step;
      // One by the water that is a bank as well is split as a bank.
      const bank = banks.has(cellOf(x, y)), beside = (across: number, up: number) => { const a = r + up, b = c + across; return a < 0 || b < 0 || a >= n || b >= n || banks.has(a * 1000 + b) !== bank || (!bank && !byWater!(x + across * step, y + up * step)); };
      if (bank) sheet(x, y, step / closer, closer, undefined, beside, true); else if (byWater?.(x, y)) sheet(x, y, step / finer, finer, undefined, beside);
    }
    if (worked) return;
    // Down from the tile's own edge, but not into a tunnel.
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

/** Banks higher than this have a bridge that the map forgot (m). */
const MOST_FILL_M = 7;
/** The height of the ground that was surveyed at `z`: dug away for track below it, and filled up under track above it. */
export function settledBy({ ceiling, floor }: Pick<Digging, "ceiling" | "floor">, x: number, y: number, z: number): number {
  const dug = Math.min(z, ceiling(x, y)), least = floor(x, y);
  return least - dug < MOST_FILL_M ? Math.max(dug, least) : dug;
}

/** What tunnels do to the ground: their roofs are covered, their covered ways dug out, and at a mouth it is parted. */
function digging({ line, tunnels, ceiling, floor, apart, step, railed: [first, last] = [-Infinity, Infinity], points: [i0, i1] }: Digging) {
  const { points: p } = line, from = line.along[i0] - 30, to = line.along[i1] + 30;
  const bores = tunnels.bores.filter((b) => b.to > from && b.from < to), mouths = tunnels.mouths.filter((m) => m.bore.kind !== "slab" && m.s > from && m.s < to);
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = i0; i <= i1; i++) box = [Math.min(box[0], p[2 * i]), Math.min(box[1], p[2 * i + 1]), Math.max(box[2], p[2 * i]), Math.max(box[3], p[2 * i + 1])];
  const locate = (x: number, y: number) => {
    if (x < box[0] - 60 || y < box[1] - 60 || x > box[2] + 60 || y > box[3] + 60) return null;
    const at = line.locate(x, y, (i0 + i1) >> 1, ((i1 - i0) >> 1) + 3);
    return Math.abs(at.off) < 60 ? at : null;
  };

  /** Whether part of a tunnel lies in a square. */
  function touches(x: number, y: number, sizeM: number): boolean {
    for (let i = i0; i <= i1; i++) {
      if (p[2 * i] < x - 14 || p[2 * i] > x + sizeM + 14 || p[2 * i + 1] < y - 14 || p[2 * i + 1] > y + sizeM + 14) continue;
      if (bores.some((b) => line.along[i] > b.from - 25 && line.along[i] < b.to + 25)) return true;
    }
    return false;
  }

  /** The outside of a tunnel's walls, or of the walls of the next one where that is nearer: metres right of our path. */
  function sides(b: Bore, s: number, a = tunnels.across(b, s)): [number, number] {
    let [left, right] = [a.left - WALL_M, a.right + WALL_M];
    for (const o of bores) if (o !== b && s > o.from && s < o.to) { const n = tunnels.across(o, s); if (n.left > a.left + 2) right = Math.min(right, Math.max(a.right, n.left - 0.03)); if (n.right < a.right - 2) left = Math.max(left, Math.min(a.left, n.right + 0.03)); }
    return [left, right];
  }
  /** Whether a tunnel through earth has its roof over a place. */
  function roofs(b: Bore, { s, off }: { s: number; off: number }): boolean {
    if (b.kind === "slab" || s < b.from || s > b.to) return false;
    const [left, right] = sides(b, s);
    return off > left && off < right;
  }
  /** Whether one of two places is over a tunnel and the other beside it, or one behind a wall and the other before it. */
  function drops([x0, y0, z0]: [number, number, number], [x1, y1, z1]: [number, number, number]): boolean {
    if (breakOf({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z1 })) return true;
    const [a, b] = bores.length ? [locate(x0, y0), locate(x1, y1)] : [];
    return !!a && !!b && bores.some((v) => roofs(v, a) !== roofs(v, b));
  }

  function settle(x: number, y: number, z: number): number {
    // Whatever the survey made of it.
    const most = ceiling(x, y);
    z = settledBy({ ceiling: () => most, floor }, x, y, z);
    const at = bores.length ? locate(x, y) : null;
    if (!at) return z;
    for (const b of bores) {
      if (at.s < b.from - 6 || at.s > b.to + 6) continue;
      const a = tunnels.across(b, Math.max(b.from, Math.min(b.to, at.s)));
      if (b.kind === "slab") {
        if (bores.some((o) => roofs(o, at))) continue;                        // of a tunnel beside it, or of the one it goes on from
        const beside = Math.max(0, a.left + 2.6 - at.off, at.off - a.right + 2.6);
        z = Math.min(z, a.z - BED_M + Math.max(beside - 6, 0) / 1.5);
        continue;
      }
      // Wide enough that no triangle dips into the bore; but by a mouth no wider than its front wall hides.
      const deep = Math.min(tunnels.opens(b, 0) ? at.s - b.from : Infinity, tunnels.opens(b, 1) ? b.to - at.s : Infinity) > MOUTH_M ? 5.5 : 1;
      if (at.s < b.from || at.s > b.to || at.off < a.left - deep || at.off > a.right + deep) continue;
      const cover = a.z + a.roof + COVER_M, within = roofs(b, at);
      // Open track beside or over the tunnel stays open; but a piece of it inside, as low as the tunnel's own, is only track the map forgot to say is covered.
      // Beside a track over it that is as good as level the hill stands all the same.
      const own = most < a.z + Math.min(a.roof - 0.3, 0.6 + 1.5 * Math.max(0, (a.right - a.left) / 2 - 5.5)), beside = most < a.z + a.roof && apart(x, y) > 1.2;
      z = Math.max(z, within && (own || beside) ? cover : Math.min(cover, most));
    }
    return z;
  }

  interface Corner { id: number; x: number; y: number; z: number }
  type Point = Pick<Corner, "x" | "y" | "z">;
  /** Each mouth in its own axes, and how far from a place it is along the track and beyond its front wall. */
  const near = mouths.map((m) => {
    const pose = line.at(m.s), ux = Math.cos(pose.heading), uy = Math.sin(pose.heading), { beside, top } = Tunnels.front(m), lo = m.left - beside, hi = m.right + beside;
    const ahead = (v: Pick<Point, "x" | "y">) => (v.x - pose.x) * ux + (v.y - pose.y) * uy, right = (v: Pick<Point, "x" | "y">) => (v.x - pose.x) * uy - (v.y - pose.y) * ux;
    // What must be free of ground: the way in, and the bore behind it. Positive inside.
    const free = [
      (v: Point) => right(v) - m.left + 0.2, (v: Point) => m.right + 0.2 - right(v), (v: Point) => v.z - m.z + BED_M - 0.07, (v: Point) => m.z + m.roof + 0.3 - v.z,
      (v: Point) => ahead(v) * m.out + FREE_IN_M, (v: Point) => PART_M - ahead(v) * m.out,
    ];
    return { m, pose, ux, uy, top, lo, hi, ahead, right, free, past: (off: number) => Math.max(0, lo - off, off - hi) };
  });

  /**
   * Parts a triangle that lies across a mouth. The ground does not slope from the track
   * up to the hill over it: it stops at the mouth, level on both sides, and a wall stands
   * between, with a hole for the way in. True if it has been dealt with.
   */
  function parts(t: Corner[], soup: Soup, at: Place): boolean {
    const heights = t.map((v) => v.z), low = Math.min(...heights), high = Math.max(...heights), middle = { x: (t[0].x + t[1].x + t[2].x) / 3, y: (t[0].y + t[1].y + t[2].y) / 3 };
    const close = near.filter((n) => {
      const d = t.map(n.ahead), off = t.map(n.right);
      return Math.min(...d) < FREE_IN_M && Math.max(...d) > -FREE_IN_M && Math.min(...off) < n.hi + FADE_M && Math.max(...off) > n.lo - FADE_M;
    });
    const beside = high - low > 1.5 ? open(middle, low, high) : null;
    if (!close.length && !beside && !(high - low > SHELF_M && (bores.length || step))) return false;
    const across = close.filter((n) => {
      const d = t.map(n.ahead);
      return Math.min(...d) <= 0 && Math.max(...d) > 0 && t.some((v) => n.past(n.right(v)) < FADE_M);
    }).sort((a, b) => a.past(a.right(middle)) - b.past(b.right(middle)))[0];
    let polygons: Point[][] = [t];
    const shelf = !across && high - low > SHELF_M ? shelved(t, middle, low, soup, at) ?? stepped(t, soup, at) : null;
    if (across) polygons = part(t, across, close, soup, at); else if (shelf) polygons = shelf;
    // Whatever still hangs in a way in is taken out.
    let cleared = close.reduce((list, n) => list.flatMap((p) => without(p, n.free)), polygons);
    if (beside) {
      cleared = cleared.flatMap((p) => without(p, beside.free));
      // The bank that is left stands up straight beside the track.
      for (const p of cleared) p.forEach((v, i) => {
        const w = p[(i + 1) % p.length];
        if (!beside.onEdge(v) || !beside.onEdge(w) || Math.max(v.z, w.z) < beside.foot + 0.1) return;
        // The shapes go round against the clock: what was taken out is on the right.
        const l = Math.hypot(w.x - v.x, w.y - v.y) || 1, face = [(w.y - v.y) / l, 0.2, (w.x - v.x) / l];
        const k = [v, w].flatMap((e) => [soup.add(e.x - at.x, e.z - at.z, -(e.y - at.y), face), soup.add(e.x - at.x, beside.foot - at.z, -(e.y - at.y), face)]);
        soup.index.push(k[0], k[1], k[2], k[2], k[1], k[3]);
      });
    }
    if (cleared.length === 1 && cleared[0] === t) return false;
    const nor = soup.nor.slice(3 * t[0].id, 3 * t[0].id + 3);
    for (const p of cleared) {
      const up = across || shelf ? facing(p) : nor;
      const ids = p.map((v) => soup.add(v.x - at.x, v.z - at.z, -(v.y - at.y), up));
      for (let i = 1; i + 1 < ids.length; i++) soup.index.push(ids[0], ids[i], ids[i + 1]);
    }
    return true;
  }

  /** Where the land drops away beside a tunnel it does so at once, along the outside of its wall, and not through it. */
  function shelved(t: Corner[], middle: Pick<Point, "x" | "y">, low: number, soup: Soup, at: Place): Point[][] | null {
    const on = locate(middle.x, middle.y);
    if (!on) return null;
    const pose = line.at(on.s), sin = Math.sin(pose.heading), cos = Math.cos(pose.heading), right = (v: Pick<Point, "x" | "y">) => (v.x - pose.x) * sin - (v.y - pose.y) * cos;
    let shapes: Point[][] = [t];
    for (const b of bores) {
      if (b.kind === "slab" || on.s < b.from || on.s > b.to) continue;
      const a = tunnels.across(b, on.s), top = a.z + a.roof;
      if (low > top + 0.2) continue;
      for (const [i, edge] of sides(b, on.s, a).entries()) {
        const side = i ? 1 : -1;
        shapes = shapes.flatMap((p) => split(p, (v) => (right(v) - edge) * side, [sin * side, -cos * side], top, top, top + 0.3, soup, at) ?? [p]);
      }
    }
    return shapes.length > 1 ? shapes : null;
  }

  /** Where the land between two places breaks off at a wall that holds up track, with its height at both of them. */
  function breakOf(a: Point, b: Point) {
    const [top, foot] = a.z > b.z ? [a, b] : [b, a], it = top.z - foot.z > SHELF_M ? step?.((a.x + b.x) / 2, (a.y + b.y) / 2) : null;
    if (!it || top.z < it.z - 0.4 || foot.z > it.z - 1) return null;
    const [u, v] = [top, foot].map((c) => (c.x - it.x) * it.nx + (c.y - it.y) * it.ny), f = u / (u - v);
    return u < 0 && v > 0 ? { x: top.x + f * (foot.x - top.x), y: top.y + f * (foot.y - top.y), z: [a.z, b.z], it } : null;
  }

  /** So it does beside track that a wall holds up above another (land-things.ts). Each edge says for itself where it breaks, and is the same for the pieces on both sides of it. */
  function stepped(t: Corner[], soup: Soup, at: Place): Point[][] | null {
    const cuts = [0, 1, 2].map((i) => breakOf(t[i], t[(i + 1) % 3])), broken = cuts.flatMap((c, i) => (c ? [i] : []));
    if (!broken.length) return null;
    /** The two ends of a break, in the order in which one comes to them. */
    const ends = (i: number): Point[] => cuts[i]!.z.map((z) => ({ x: cuts[i]!.x, y: cuts[i]!.y, z }));
    if (broken.length === 1) {
      const [i] = broken, far = t[(i + 2) % 3], [u, v] = ends(i);
      return [[far, t[i], u], [far, u, v], [far, v, t[(i + 1) % 3]]];
    }
    // The corner that both start from is on one side, the others beyond the break.
    const lone = [0, 1, 2].find((i) => broken.includes(i) && broken.includes((i + 2) % 3))!, [out, back] = [ends(lone), ends((lone + 2) % 3)], own: Point[] = [t[lone], out[0], back[1]], rest: Point[] = [out[1], t[(lone + 1) % 3], t[(lone + 2) % 3], back[0]];
    if (broken.length === 3 || (t[lone].z > t[(lone + 1) % 3].z) !== (t[lone].z > t[(lone + 2) % 3].z)) return null;
    const { nx, ny } = cuts[lone]!.it, wall = [out[0], out[1], back[1], back[0]].map((v) => soup.add(v.x - at.x, v.z - at.z, -(v.y - at.y), [nx, 0, -ny]));
    soup.index.push(wall[0], wall[1], wall[2], wall[2], wall[1], wall[3]);
    return [own, rest];
  }

  /** A shape in two along a line, if it goes from above `high` on one side to under `low` `beyond` it, with a face between that looks the way `n` on the map. What is left above ends at `crest` at least. */
  function split(p: Point[], beyond: (v: Point) => number, [nx, ny]: [number, number], high: number, low: number, crest: number, soup: Soup, at: Place): Point[][] | null {
    // Of a corner right on the line its height tells on which side it is.
    const off = p.map((v) => { const d = beyond(v); return Math.abs(d) > ON_LINE_M ? d : v.z >= high ? -1e-4 : v.z <= low ? 1e-4 : d; }), over = off.map((v) => v < 0), above = p.filter((_, i) => over[i]).map((v) => v.z), beside = p.filter((_, i) => !over[i]).map((v) => v.z);
    if (!above.length || !beside.length || Math.max(...above) < high || Math.min(...beside) > low) return null;
    const cut = p.flatMap((v, i) => {
      const j = (i + 1) % p.length, w = p[j], f = off[i] / (off[i] - off[j]), [inner, outer] = over[i] ? [v, w] : [w, v];
      return over[i] === over[j] ? [] : [{ i, x: v.x + f * (w.x - v.x), y: v.y + f * (w.y - v.y), high: Math.max(inner.z, crest), low: Math.min(inner.z, outer.z) }];
    });
    if (cut.length !== 2) return null;
    const wall = cut.flatMap((c) => { const before = Math.max(0, beyond({ ...c, z: 0 })); return [c.high, c.low].map((z) => soup.add(c.x - nx * before - at.x, z - at.z, -(c.y - ny * before - at.y), [nx, 0, -ny])); });
    // Seen from beyond the wall.
    const onward = (cut[1].y - cut[0].y) * nx - (cut[1].x - cut[0].x) * ny;
    soup.index.push(...(onward > 0 ? [wall[0], wall[1], wall[2], wall[2], wall[1], wall[3]] : [wall[0], wall[2], wall[1], wall[2], wall[3], wall[1]]));
    return [true, false].map((inside) => p.flatMap((v, i): Point[] => { const c = cut.find((k) => k.i === i); return [...(over[i] === inside ? [v] : []), ...(c ? [{ x: c.x, y: c.y, z: inside ? c.high : c.low }] : [])]; }));
  }

  /** Whether a cell is where a mouth parts the ground, or right beside that. */
  const byMouth = (x: number, y: number, wide: number) => near.some((n) => Math.abs(n.ahead({ x, y })) < FREE_IN_M + wide && n.past(n.right({ x, y })) < FADE_M + wide);
  /** Whether our own track, open or not, runs through a cell. */
  const onTrack = (x: number, y: number, wide: number) => { const on = locate(x, y); return !!on && Math.abs(on.off) < ROOM_M + 0.71 * wide; };

  /** Our own open track by a steep piece of ground: the room a train needs along it. */
  function open(middle: Pick<Point, "x" | "y">, low: number, high: number) {
    const on = locate(middle.x, middle.y);
    if (!on || Math.abs(on.off) > 12 || on.s < first - 3 || on.s > last + 3) return null;
    const pose = line.at(on.s), foot = pose.z - BED_M + 0.07;
    if (high < foot || low > pose.z + 5.2 || tunnels.at(on.s, 0, pose.z)) return null;
    const sin = Math.sin(pose.heading), cos = Math.cos(pose.heading), right = (v: Point) => (v.x - pose.x) * sin - (v.y - pose.y) * cos;
    const free = [(v: Point) => right(v) + ROOM_M, (v: Point) => ROOM_M - right(v), (v: Point) => v.z - foot, (v: Point) => pose.z + 5.2 - v.z];
    return { free, foot, onEdge: (v: Point) => Math.abs(Math.abs(right(v)) - ROOM_M) < 1e-3 };
  }

  function part(t: Corner[], n: (typeof near)[number], close: typeof near, soup: Soup, at: Place): Point[][] {
    const d = t.map(n.ahead);
    // The two edges that cross the plane of the mouth.
    const cut = [0, 1, 2].flatMap((i) => {
      const j = (i + 1) % 3;
      if ((d[i] > 0) === (d[j] > 0)) return [];
      const f = d[i] / (d[i] - d[j]), a = t[i], b = t[j], x = a.x + f * (b.x - a.x), y = a.y + f * (b.y - a.y), plain = a.z + f * (b.z - a.z), off = n.right({ x, y }), w = 1 - Math.min(1, n.past(off) / FADE_M);
      const [front, back] = d[i] > 0 ? [a, b] : [b, a];                       // ahead of the plane, and behind it
      // Beside the front wall the land does not step down into the hill.
      const step = front.z < back.z || n.past(off) === 0 ? w : 0;
      return [{ i, x, y, off, front: plain + step * (front.z - plain), back: plain + step * (back.z - plain) }];
    });
    if (cut.length !== 2) return [t];
    const sides = [true, false].map((ahead) => [0, 1, 2].flatMap((i): Point[] => {
      const c = cut.find((v) => v.i === i);
      return [...((d[i] > 0) === ahead ? [t[i]] : []), ...(c ? [{ x: c.x, y: c.y, z: ahead ? c.front : c.back }] : [])];
    }));
    // The face between, but for the places of the front walls: those are tunnels.ts's.
    const [a, b] = cut[0].off < cut[1].off ? cut : [cut[1], cut[0]], looks = a.back + b.back < a.front + b.front ? -1 : 1, face = [n.ux * looks, 0, -n.uy * looks];
    const holes = close.filter((o) => o.m.out === n.m.out && Math.abs(o.m.s - n.m.s) < 12).map((o) => ({ from: o.lo + 0.1, to: o.hi - 0.1, over: o.m.z + o.top - 0.1 }));
    const stops = [a.off, ...holes.flatMap((h) => [h.from, h.to]).filter((v) => v > a.off && v < b.off).sort((p, q) => p - q), b.off];
    for (let i = 0; i + 1 < stops.length; i++) {
      const mid = (stops[i] + stops[i + 1]) / 2, over = Math.max(-Infinity, ...holes.filter((h) => mid > h.from && mid < h.to).map((h) => h.over));
      const ends = [stops[i], stops[i + 1]].map((v) => {
        const f = (v - a.off) / (b.off - a.off || 1), one = a.front + f * (b.front - a.front), two = a.back + f * (b.back - a.back), foot = Math.max(Math.min(one, two), over);
        return { x: n.pose.x + n.uy * v, y: n.pose.y - n.ux * v, foot, head: Math.max(one, two, foot) };
      });
      const k = ends.flatMap((e) => [soup.add(e.x - at.x, e.foot - at.z, -(e.y - at.y), face), soup.add(e.x - at.x, e.head - at.z, -(e.y - at.y), face)]);
      // It looks from the higher ground over the lower, along the line or against it.
      soup.index.push(...(looks < 0 ? [k[0], k[2], k[1], k[1], k[2], k[3]] : [k[0], k[1], k[2], k[1], k[3], k[2]]));
    }
    return sides;
  }
  return { settle, parts, touches, onTrack, byMouth, drops };
}

/** Which way a flat piece of ground faces, in the scene. */
function facing([a, b, c]: { x: number; y: number; z: number }[]): number[] {
  const u = [b.x - a.x, b.y - a.y, b.z - a.z], v = [c.x - a.x, c.y - a.y, c.z - a.z], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) * (n[2] < 0 ? -1 : 1);
  return Math.abs(l) > 1e-6 ? [n[0] / l, n[2] / l, -n[1] / l] : [0, 1, 0];
}

/** What is left of a flat, convex shape when what lies inside all of these bounds is taken away. */
function without<P extends { x: number; y: number; z: number }>(shape: P[], bounds: ((v: P) => number)[]): P[][] {
  if (bounds.some((f) => shape.every((v) => f(v) <= 0))) return [shape];
  const kept: P[][] = [];
  let rest = shape;
  for (const f of bounds) {
    const side = (sign: number) => rest.flatMap((v, i) => {
      const w = rest[(i + 1) % rest.length], a = f(v) * sign, b = f(w) * sign, k = a / (a - b);
      return [...(a >= 0 ? [v] : []), ...((a >= 0) !== (b >= 0) ? [{ x: v.x + k * (w.x - v.x), y: v.y + k * (w.y - v.y), z: v.z + k * (w.z - v.z) } as P] : [])];
    });
    const outside = side(-1);
    if (outside.length > 2) kept.push(outside);
    rest = side(1);
    if (rest.length < 3) return kept;
  }
  return kept;
}

/** Lowered a little, so that the finer ground lies over it, but never under the sea. */
const sunk = (z: number) => z - Math.min(1.2, 0.3 * Math.max(0, z));

/** The ground of a whole square as seen from afar, about its south-west corner. */
export function squareMesh(square: LandSquare): THREE.BufferGeometry[] {
  const soups = new Map<number, Soup>(), land: Heights = { at: (x, y) => square.at(x, y), square: () => square }, done = new Set<string>(), part = (m: number) => Math.floor((m / square.cellM) * SQUARE_PARTS);
  for (const b of square.blocks) {
    const up = Math.max(0, b.depth - FAR_DEPTH), depth = b.depth - up, row = b.row >> up, col = b.col >> up, key = `${depth} ${row} ${col}`;
    if (done.has(key)) continue;
    done.add(key);
    const step = square.cellM / (SIDE << depth), x0 = col * SIDE * step, y0 = row * SIDE * step, own = part(x0) * SQUARE_PARTS + part(y0);
    if (!soups.has(own)) soups.set(own, new Soup());
    const soup = soups.get(own)!, first = soup.pos.length / 3;
    for (let r = 0; r <= SIDE; r++) for (let c = 0; c <= SIDE; c++) {
      const x = square.x + x0 + c * step, y = square.y + y0 + r * step;
      soup.add(x0 + c * step, sunk(square.at(x, y)), -(y0 + r * step), slopeAt(land, x, y, step));
    }
    for (let r = 0; r < SIDE; r++) for (let c = 0; c < SIDE; c++) {
      const k = first + r * (SIDE + 1) + c, n = SIDE + 1;
      soup.index.push(k, k + 1, k + n, k + 1, k + n + 1, k + n);
    }
  }
  return [...soups.values()].map((soup) => soup.geometry());
}

