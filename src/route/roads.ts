// ROADS — the roads near the railway, as tools/roads.ts lays them out: the ground made level under them, and
// carriageway, kerbs, pavements and verges as geometry, one mesh for all that is in a tile.
//
// Where they are, their kind and surface are the map's. ASSUMED: how wide a verge and a pavement are, how high a
// kerb, and which lines are painted on what kind of road. How it looks is road-look.ts's.
//
// For a worker: heights and geometry only.

import * as THREE from "three";

import { unstep } from "../content/packed.ts";
import { crossing, together } from "./level-crossings.ts";

import type { NetworkRoads, NetworkRoadsSquare } from "../../schemas/types.js";
import type { Gates } from "./level-crossings.ts";
import type { Place } from "./ribbon.ts";

/** What a surface is made of: the layers of its picture (road-look.ts), and what has none. */
export const LAYERS = ["asphalt", "sett", "paving", "gravel", "plain"] as const;
export type Layer = (typeof LAYERS)[number];
/** Lines and wear of a carriageway, as one number. */
export const LINES = { dashed: 1, solid: 2, left: 4, right: 8, lanes: 16, ragged: 32, ruts: 64, bays: 128 };

/** Kerbs, and what is beside the carriageway (m). */
const KERB_M = 0.12, KERB_WIDE_M = 0.14, PAVEMENT_M = 1.5, VERGE_M = 0.9, RIM_M = 0.35;
/** The ground lies so far under a road, and comes back to its own height over so much beside it (m). */
const UNDER_M = 0.08, BLEND_M = 6;
/** A road in pieces no longer than this (m), and looked at so closely where another meets it. */
const PIECE_M = 14, CLOSE_M = 1;
/** Either side of the middle of a track, what its own panels fill at a crossing; and how far what stands higher than the road keeps from it (m). */
const PANELS_M = 1.62, KERB_FROM_M = 1.8;
/** A pavement or a verge no longer than this is none (m). */
const SHORT_M = 1.6;
const CELL_M = 12;
/** Round a level crossing (m): its hut and its cabinet stand no further off. */
const KEPT_M = 20;
/** A road that lies as slanting as the track it crosses is level across again so far from it (m). */
const LEANS_M = 12;
/** Kinds with lines down the middle, and at the edges out of town. */
const LINED = new Set(["motorway", "trunk", "primary", "secondary", "tertiary"]), EDGED = new Set(["motorway", "trunk", "primary", "secondary"]);

export interface Way {
  x: Float64Array; y: Float64Array; z: Float64Array;
  /** Metres from its start at each point, and the way to its right there, longer where it bends. */
  run: number[]; rx: number[]; ry: number[];
  /** Where it crosses a track that climbs, how far it rises for every metre to its right. */
  lean?: number[];
  half: number; kind: string; surface: string; lanes: number; one: boolean;
  /** Pavements: 1 on the left, 2 on the right. */
  sides: number;
  /** How early it is drawn where two meet: less for a greater road. */
  rank: number;
  box: [number, number, number, number];
}
interface Segment { lean: number; turned: number; way: number; k: number; ax: number; ay: number; dx: number; dy: number; l2: number; za: number; dz: number; half: number; left: number; right: number; first: boolean; last: boolean }
export type RoadCrossing = NonNullable<NetworkRoadsSquare["crossings"]>[number];

/** A car park: its corners against the clock, the plane it lies in, and the ways through it. */
interface Lot { x: Float64Array; y: Float64Array; z(x: number, y: number): number; surface: string; aisles: { x: number[]; y: number[] }[]; box: [number, number, number, number] }
/** From the middle of a way through a car park to the cars on either side, how long they stand and how wide (m). */
const AISLE_M = 2.9, BAY_M = 4.7, BAY_WIDE_M = 2.4;

/** Beside the carriageway on one side, the ground is as low as the road for so much (m). */
const beside = (w: Pick<Way, "kind" | "sides">, right: boolean) => (w.sides & (right ? 2 : 1) ? KERB_WIDE_M + PAVEMENT_M + 0.2 : w.kind === "track" ? RIM_M : VERGE_M);
const ease = (t: number) => t * t * (3 - 2 * t);

/** The roads of one square of the network. */
export class RoadNet {
  readonly ways: Way[] = [];
  /** Of each track that a road crosses on the level: where, how high, which way track and road run (radians), and the map's tags. */
  readonly crossings: (Omit<RoadCrossing, "x" | "y" | "z" | "turn" | "rail" | "climb" | "w" | "surface"> & { x: number; y: number; z: number; turn: number; rail: number; climb: number; wideM: number; surface: string })[];
  readonly lots: Lot[] = [];
  readonly rails: { p: number[]; z: number[]; kind: string }[] = [];
  private readonly segments: Segment[] = [];
  private readonly lotCells = new Map<number, number[]>();
  private readonly cells = new Map<number, number[]>();

  constructor({ kinds, surfaces, rails: railKinds }: NetworkRoads, { id, roads: r, crossings = [], lots, rails }: NetworkRoadsSquare, cellM: number) {
    const [x0, y0] = id.split("_").map((v) => Number(v) * cellM), x = unstep(r.x).map((v) => v + x0), y = unstep(r.y).map((v) => v + y0), z = unstep(r.z).map((v) => v / 10);
    let from = 0;
    r.corners.forEach((n, i) => {
      const px = x.subarray(from, from + n), py = y.subarray(from, from + n), run = [0], rx: number[] = [], ry: number[] = [];
      for (let k = 1; k < n; k++) run.push(run[k - 1] + Math.hypot(px[k] - px[k - 1], py[k] - py[k - 1]));
      const square = (k: number) => { const l = Math.hypot(px[k + 1] - px[k], py[k + 1] - py[k]) || 1; return [(py[k + 1] - py[k]) / l, -(px[k + 1] - px[k]) / l]; };
      for (let k = 0; k < n; k++) {
        const a = square(Math.max(0, k - 1)), b = square(Math.min(n - 2, k)), u = a[0] + b[0], v = a[1] + b[1], l2 = u * u + v * v, grow = l2 > 1 ? 2 / l2 : 1;
        rx.push(l2 > 1 ? u * grow : b[0]); ry.push(l2 > 1 ? v * grow : b[1]);
      }
      const half = r.w[i] / 20;
      this.ways.push({ x: px, y: py, z: z.subarray(from, from + n), run, rx, ry, half, kind: kinds[r.kind[i]], surface: surfaces[r.surface[i]], lanes: r.lanes[i] >> 1, one: (r.lanes[i] & 1) === 1, sides: r.sides[i], rank: r.kind[i] * 1000 - r.w[i] + i / 1e5, box: [Math.min(...px), Math.min(...py), Math.max(...px), Math.max(...py)] });
      from += n;
    });
    this.crossings = crossings.map(({ x: u, y: v, z: h, turn, rail, climb = 0, w, surface, ...it }) => ({ ...it, x: x0 + u / 10, y: y0 + v / 10, z: h / 100, turn: (turn * Math.PI) / 1800, rail: (rail * Math.PI) / 1800, climb: climb / 1000, wideM: w / 10, surface: surfaces[surface] }));
    for (const w of this.ways) this.leans(w);
    if (lots) each(lots, x0, y0, (u, v, h, i) => {
      const aisles: Lot["aisles"] = [], a = lots.aisles[i], sums = (from: number, n: number, at: number) => { const out: number[] = []; let sum = 0; for (let k = from; k < from + n; k++) out.push(at + (sum += a[k]) / 10); return out; };
      for (let k = 0; k < a.length; k += 1 + 2 * a[k]) aisles.push({ x: sums(k + 1, a[k], x0), y: sums(k + 1 + a[k], a[k], y0) });
      const n = this.lots.push({ x: u, y: v, z: planeOf(u, v, h), surface: surfaces[lots.surface[i]], aisles, box: [Math.min(...u), Math.min(...v), Math.max(...u), Math.max(...v)] }) - 1, b = this.lots[n].box.map((m, k) => Math.floor((m + (k < 2 ? -BLEND_M : BLEND_M)) / CELL_M));
      for (let c = b[0]; c <= b[2]; c++) for (let d = b[1]; d <= b[3]; d++) { const key = c * 1e6 + d, list = this.lotCells.get(key); if (list) list.push(n); else this.lotCells.set(key, [n]); }
    });
    if (rails) each(rails, x0, y0, (u, v, h, i) => { this.rails.push({ p: Array.from(u).flatMap((m, k) => [m, v[k]]), z: [...h], kind: railKinds[rails.kind[i]] }); });
    this.ways.forEach((w, way) => {
      const left = beside(w, false), right = beside(w, true), reach = w.half + Math.max(left, right) + BLEND_M;
      for (let k = 0; k + 1 < w.x.length; k++) {
        const ax = w.x[k], ay = w.y[k], dx = w.x[k + 1] - ax, dy = w.y[k + 1] - ay, i = this.segments.push({ lean: w.lean?.[k] ?? 0, turned: w.lean ? w.lean[k + 1] - w.lean[k] : 0, way, k, ax, ay, dx, dy, l2: dx * dx + dy * dy || 1, za: w.z[k], dz: w.z[k + 1] - w.z[k], half: w.half, left, right, first: !k, last: k + 2 === w.x.length }) - 1;
        // Long ones are looked up along their line, not all over the box round it.
        const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / CELL_M)), known = new Set<number>();
        for (let j = 0; j < n; j++) {
          const [u0, v0, u1, v1] = [ax + (dx * j) / n, ay + (dy * j) / n, ax + (dx * (j + 1)) / n, ay + (dy * (j + 1)) / n];
          for (let a = Math.floor((Math.min(u0, u1) - reach) / CELL_M); a <= (Math.max(u0, u1) + reach) / CELL_M; a++) for (let b = Math.floor((Math.min(v0, v1) - reach) / CELL_M); b <= (Math.max(v0, v1) + reach) / CELL_M; b++) known.add(a * 1e6 + b);
        }
        for (const key of known) { const list = this.cells.get(key); if (list) list.push(i); else this.cells.set(key, [i]); }
      }
    });
  }

  /** Beside a track that climbs, a road is not level across, but lies as its rails do, and comes back from that. */
  private leans(w: Way): void {
    const [x0, y0, x1, y1] = w.box;
    for (const c of this.crossings) {
      if (!c.climb || c.foot || c.x < x0 - LEANS_M || c.x > x1 + LEANS_M || c.y < y0 - LEANS_M || c.y > y1 + LEANS_M) continue;
      const u = Math.cos(c.rail), v = Math.sin(c.rail);
      w.run.forEach((_, k) => {
        if (Math.hypot(w.x[k] - c.x, w.y[k] - c.y) > LEANS_M) return;
        const lean = c.climb * (w.rx[k] * u + w.ry[k] * v) * (1 - ease(Math.max(0, Math.min(1, (Math.abs((w.y[k] - c.y) * u - (w.x[k] - c.x) * v) - 2) / (LEANS_M - 2)))));
        w.lean ??= w.run.map(() => 0);
        if (Math.abs(lean) > Math.abs(w.lean[k])) w.lean[k] = lean;
      });
    }
  }

  private near(x: number, y: number): number[] | undefined { return this.cells.get(Math.floor(x / CELL_M) * 1e6 + Math.floor(y / CELL_M)); }

  /** The height of the ground at a place that has `own` without the roads. */
  settle(x: number, y: number, own: number): number {
    const near = this.near(x, y), lots = this.lotCells.get(Math.floor(x / CELL_M) * 1e6 + Math.floor(y / CELL_M));
    if (!near && !lots) return own;
    let sum = 0, weight = 0, least = BLEND_M;
    for (const i of lots ?? []) {
      const d = Math.max(0, away(this.lots[i], x, y));
      if (d >= BLEND_M) continue;
      const w = 1 / (d + 0.2) ** 3;
      sum += w * this.lots[i].z(x, y); weight += w; least = Math.min(least, d);
    }
    for (const i of near ?? []) {
      const s = this.segments[i], u = x - s.ax, v = y - s.ay, f = Math.max(0, Math.min(1, (u * s.dx + v * s.dy) / s.l2)), off = Math.hypot(u - f * s.dx, v - f * s.dy), d = Math.max(0, off - s.half - (u * s.dy - v * s.dx > 0 ? s.right : s.left));
      if (d >= BLEND_M) continue;
      const w = 1 / (d + 0.2) ** 3;
      const own = s.lean + f * s.turned, wide = own && s.half + Math.max(s.left, s.right);
      sum += w * (s.za + f * s.dz + (own && own * Math.max(-wide, Math.min(wide, (u * s.dy - v * s.dx) / Math.sqrt(s.l2))))); weight += w; least = Math.min(least, d);
    }
    if (!weight) return own;
    const z = sum / weight - UNDER_M;
    return z + (own - z) * ease(least / BLEND_M);
  }

  /** The height of the highest carriageway or pavement laid at a place, or null where there is none. */
  top(x: number, y: number): number | null {
    let top: number | null = null;
    for (const i of this.near(x, y) ?? []) {
      const s = this.segments[i], u = x - s.ax, v = y - s.ay, f = Math.max(0, Math.min(1, (u * s.dx + v * s.dy) / s.l2)), right = u * s.dy - v * s.dx > 0, past = Math.hypot(u - f * s.dx, v - f * s.dy) - s.half;
      const paved = past > 0 && !!(this.ways[s.way].sides & (right ? 2 : 1));
      if (past > (paved ? KERB_WIDE_M + PAVEMENT_M : 0)) continue;
      const wide = s.half + Math.max(s.left, s.right), z = s.za + f * s.dz + (s.lean + f * s.turned) * Math.max(-wide, Math.min(wide, (u * s.dy - v * s.dx) / Math.sqrt(s.l2))) + (paved ? KERB_M + 0.02 : 0);
      if (top === null || z > top) top = z;
    }
    return top;
  }

  /** How far a place is from the edge of the nearest road and what is beside it, up to some metres. */
  off(x: number, y: number): number {
    let least = Math.min(BLEND_M, ...(this.lotCells.get(Math.floor(x / CELL_M) * 1e6 + Math.floor(y / CELL_M)) ?? []).map((i) => away(this.lots[i], x, y)));
    for (const i of this.near(x, y) ?? []) { const s = this.segments[i], u = x - s.ax, v = y - s.ay, f = Math.max(0, Math.min(1, (u * s.dx + v * s.dy) / s.l2)); least = Math.min(least, Math.hypot(u - f * s.dx, v - f * s.dy) - s.half - (u * s.dy - v * s.dx > 0 ? s.right : s.left)); }
    return least;
  }

  /** Whether a square cell of the ground, `wide` across, would stick through a road at its edge if it were not split. */
  uneven(x: number, y: number, wide: number, ground: (x: number, y: number) => number): boolean {
    const near = this.near(x, y), corners = [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([a, b]) => [x + a * wide, y + b * wide]);
    for (const i of this.lotCells.get(Math.floor(x / CELL_M) * 1e6 + Math.floor(y / CELL_M)) ?? []) if (Math.abs(away(this.lots[i], x, y)) < wide * 0.75) return corners.some(([u, v]) => { const rise = ground(u, v) - this.lots[i].z(u, v); return rise > 0.03 || rise < -0.7; });
    if (!near) return false;
    let best: Segment | null = null, least = wide * 0.75, at = 0;
    for (const i of near) { const s = this.segments[i], u = x - s.ax, v = y - s.ay, f = Math.max(0, Math.min(1, (u * s.dx + v * s.dy) / s.l2)), d = Math.hypot(u - f * s.dx, v - f * s.dy) - s.half - (u * s.dy - v * s.dx > 0 ? s.right : s.left); if (d < least) { least = d; best = s; at = s.za + f * s.dz; } }
    if (!best) return false;
    const slope = [best.dx, best.dy].map((v) => (v * best!.dz) / best!.l2);
    return corners.some(([u, v]) => { const rise = ground(u, v) - (at + (u - x) * slope[0] + (v - y) * slope[1]); return rise > 0.03 || rise < -0.7; });
  }

  /** Whether a place lies on the carriageway of another road than one, `margin` inside its edge; with `rank`, of one that goes over it. */
  on(x: number, y: number, not: number, margin: number, rank = Infinity): boolean {
    for (const i of this.near(x, y) ?? []) {
      const s = this.segments[i];
      if (s.way === not || this.ways[s.way].rank >= rank) continue;
      const u = x - s.ax, v = y - s.ay, f = (u * s.dx + v * s.dy) / s.l2;
      // Where a road ends the next begins: it does not go round its end.
      if ((f < -0.001 && s.first) || (f > 1.001 && s.last)) continue;
      const g = Math.max(0, Math.min(1, f));
      if (Math.hypot(u - g * s.dx, v - g * s.dy) < s.half - margin) return true;
    }
    return false;
  }

  /** Where the road is that runs through a place some way, so far back the way one comes: a place of it, which way it runs there, and half its width. Past its end it goes straight on. */
  back(x: number, y: number, ux: number, uy: number, m: number): { x: number; y: number; ux: number; uy: number } {
    let best: Segment | null = null, least = 1.5, at = 0;
    for (const i of this.near(x, y) ?? []) { const s = this.segments[i], l = Math.sqrt(s.l2), f = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (y - s.ay) * s.dy) / s.l2)), d = Math.hypot(x - s.ax - f * s.dx, y - s.ay - f * s.dy); if (Math.abs(s.dx * ux + s.dy * uy) > 0.8 * l && d < least) { least = d; best = s; at = f; } }
    if (!best) return { x: x - ux * m, y: y - uy * m, ux, uy };
    const w = this.ways[best.way], way = best.dx * ux + best.dy * uy > 0 ? 1 : -1, s = w.run[best.k] + at * Math.sqrt(best.l2) - way * m, on = Math.max(0, Math.min(w.run[w.run.length - 1], s)), p = pointOn(w, on), l = Math.hypot(p.rx, p.ry), [vx, vy] = [(-p.ry / l) * way, (p.rx / l) * way];
    return { x: p.x + vx * way * (s - on), y: p.y + vy * way * (s - on), ux: vx, uy: vy };
  }

  /** Whether a place is so near a crossing that shrubs are cut there, for it to be seen. ASSUMED. */
  kept(x: number, y: number): boolean { return this.crossings.some((c) => !c.plain && Math.abs(c.x - x) < KEPT_M && Math.abs(c.y - y) < KEPT_M && Math.hypot(c.x - x, c.y - y) < KEPT_M); }

  /** The roads with any part in a box. */
  within(x0: number, y0: number, x1: number, y1: number): Way[] { return this.ways.filter(({ box: b }) => b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0); }

  /** All roads as far as they are in a tile, each piece in the tile that has its middle; and the level crossings, of which it returns what moves. `free`: whether nothing stands at a place, `apart`: how far from any track it is. */
  lay(into: RoadMesh, x: number, y: number, sizeM: number, ground: (x: number, y: number) => number, free: (x: number, y: number) => boolean, apart: (x: number, y: number) => number): Gates[] {
    const REACH = 20, here = (u: number, v: number) => u >= x && u < x + sizeM && v >= y && v < y + sizeM;
    this.sets ??= together(this.crossings);
    const gates = this.sets.flatMap((set) => (here(set[0].x, set[0].y) ? into.standing("thin", () => crossing(set, into, this, ground, free, apart)) ?? [] : []));
    for (const lot of this.lots) if (here(lot.x[0], lot.y[0])) into.lot(lot);
    for (const { p, z, kind } of this.rails) for (let i = 1; i < z.length; i++) {
      const [ax, ay, bx, by] = p.slice(2 * i - 2, 2 * i + 2), free = (f: number) => !this.on(ax + f * (bx - ax), ay + f * (by - ay), -1, 0);
      if (here((ax + bx) / 2, (ay + by) / 2) && free(0) && free(0.5) && free(1)) into.standing("thin", () => into.rail([ax, ay, z[i - 1]], [bx, by, z[i]], kind));
    }
    this.ways.forEach((w, own) => {
      if (w.box[0] > x + sizeM + REACH || w.box[2] < x - REACH || w.box[1] > y + sizeM + REACH || w.box[3] < y - REACH) return;
      const long = w.run[w.run.length - 1], at = (s: number) => pointOn(w, s), lines = linesOf(w), laid: { from: number; to: number; seen: number }[] = [];
      const cuts = this.crossings.filter((c) => !c.foot && c.x > w.box[0] - REACH && c.x < w.box[2] + REACH && c.y > w.box[1] - REACH && c.y < w.box[3] + REACH);
      /** Whether the track leaves no room for what is beside it on one side. */
      const cut = ({ x: u, y: v, rx, ry }: ReturnType<typeof at>, side: number) => cuts.some((c) => Math.hypot(c.x - u, c.y - v) < REACH && [w.half, w.half + KERB_WIDE_M + PAVEMENT_M].every((off) => Math.abs((v + ry * side * off - c.y) * Math.cos(c.rail) - (u + rx * side * off - c.x) * Math.sin(c.rail)) < KERB_FROM_M));
      /** What is to be seen of it there: 1 the carriageway, 2 and 4 what is beside it, 8 the line in the middle, 16 and 32 those at the edges. */
      const seen = (s: number): number => {
        const p = at(s), side = (off: number, margin: number, rank?: number) => this.on(p.x + p.rx * off, p.y + p.ry * off, own, margin, rank);
        const hidden = side(0, 0.3, w.rank) && side(-w.half, 0.3, w.rank) && side(w.half, 0.3, w.rank);
        return (hidden ? 0 : 1) + (side(-w.half - 0.1, 0) || cut(p, -1) ? 0 : 2) + (side(w.half + 0.1, 0) || cut(p, 1) ? 0 : 4) + (side(0, -1.6, w.rank) ? 0 : 8) + (side(-w.half + 0.1, 0) ? 0 : 16) + (side(w.half - 0.1, 0) ? 0 : 32);
      };
      let from = 0, is = seen(0.01), last = 0.01;
      const piece = (a: number, b: number, what: number) => {
        if (b - a > 0.02) laid.push({ from: a, to: b, seen: what });
      };
      const stops = [...w.run.slice(1, -1), long];
      for (const stop of stops) {
        const n = Math.max(1, Math.ceil((stop - from) / PIECE_M)), start = from;
        for (let k = 1; k <= n; k++) {
          const to = start + ((stop - start) * k) / n;
          for (let s = Math.min(to, last + CLOSE_M); ; s = Math.min(to, s + CLOSE_M)) {
            const now = seen(Math.min(s, long - 0.01));
            // More than one thing can change between two looks.
            for (let changes = 0; now !== is && changes < 6; changes++) {
              let [a, b] = [last, s];
              for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (seen(m) === is) a = m; else b = m; }
              if (b > from + 0.02) { piece(from, b, is); from = b; }
              is = seen(Math.min(b, long - 0.01)); last = b;
            }
            is = now;
            last = s;
            if (s >= to) break;
          }
          piece(from, to, is); from = to;
        }
      }
      for (const side of [2, 4]) for (let i = 0, j; i < laid.length; i = j + 1) {
        for (j = i; j < laid.length && laid[j].seen & side; j++);
        if (j > i && laid[j - 1].to - laid[i].from < SHORT_M) for (let k = i; k < j; k++) laid[k].seen -= side;
      }
      for (const { from, to, seen } of laid) { const m = at((from + to) / 2); if (here(m.x, m.y)) into.road(w, from, to, seen, lines, cuts); }
    });
    return gates;
  }
  private sets: RoadNet["crossings"][] | null = null;
}

/** Every shape of a list: its points and their heights. */
function each(d: { corners: number[]; x: number[]; y: number[]; z: number[] }, x0: number, y0: number, shape: (x: Float64Array, y: Float64Array, z: Float64Array, i: number) => void): void {
  const x = unstep(d.x).map((v) => v + x0), y = unstep(d.y).map((v) => v + y0), z = unstep(d.z).map((v) => v / 10);
  let from = 0;
  d.corners.forEach((n, i) => { shape(x.subarray(from, from + n), y.subarray(from, from + n), z.subarray(from, from + n), i); from += n; });
}

/** How far a place is outside a car park; less than 0 in it. */
function away({ x, y, box }: Pick<Lot, "x" | "y" | "box">, u: number, v: number): number {
  if (u < box[0] - BLEND_M || v < box[1] - BLEND_M || u > box[2] + BLEND_M || v > box[3] + BLEND_M) return BLEND_M;
  let least = Infinity, within = false;
  for (let i = 0, j = x.length - 1; i < x.length; j = i++) {
    const dx = x[i] - x[j], dy = y[i] - y[j], f = Math.max(0, Math.min(1, ((u - x[j]) * dx + (v - y[j]) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(x[j] + f * dx - u, y[j] + f * dy - v));
    if ((y[i] > v) !== (y[j] > v) && u < ((x[j] - x[i]) * (v - y[i])) / (y[j] - y[i]) + x[i]) within = !within;
  }
  return within ? -least : least;
}

/** The plane through some places that lie in one. */
function planeOf(x: ArrayLike<number>, y: ArrayLike<number>, z: ArrayLike<number>): Lot["z"] {
  const n = x.length, mean = (f: (i: number) => number) => { let sum = 0; for (let i = 0; i < n; i++) sum += f(i); return sum / n; }, mx = mean((i) => x[i]), my = mean((i) => y[i]), mz = mean((i) => z[i]);
  const xx = mean((i) => (x[i] - mx) ** 2), yy = mean((i) => (y[i] - my) ** 2), xy = mean((i) => (x[i] - mx) * (y[i] - my)), xz = mean((i) => (x[i] - mx) * (z[i] - mz)), yz = mean((i) => (y[i] - my) * (z[i] - mz)), det = xx * yy - xy * xy || Infinity;
  const a = (xz * yy - yz * xy) / det, b = (yz * xx - xz * xy) / det;
  return (u, v) => mz + a * (u - mx) + b * (v - my);
}

/** A place so far along a road, and the way to its right. */
function pointOn(w: Way, s: number): { x: number; y: number; z: number; rx: number; ry: number; lean: number } {
  let k = 0;
  while (k + 2 < w.run.length && w.run[k + 1] < s) k++;
  const f = Math.max(0, Math.min(1, (s - w.run[k]) / (w.run[k + 1] - w.run[k] || 1))), mix = (v: ArrayLike<number>) => v[k] + f * (v[k + 1] - v[k]);
  return { x: mix(w.x), y: mix(w.y), z: mix(w.z), rx: mix(w.rx), ry: mix(w.ry), lean: w.lean ? mix(w.lean) : 0 };
}

/** The lines on a kind of road, and how its edges are. */
function linesOf({ kind, surface, half, lanes, one, sides }: Pick<Way, "kind" | "surface" | "half" | "lanes" | "one" | "sides">): number {
  if (surface === "earth" || surface === "gravel") return LINES.ruts;
  if (surface !== "asphalt") return 0;
  const town = sides > 0, painted = LINED.has(kind) && half >= 2.9;
  if (one) return (lanes > 1 || half > 3.4 ? LINES.lanes : 0) + (EDGED.has(kind) && !town ? LINES.left + LINES.right : 0);
  if (!painted) return town ? 0 : LINES.ragged;
  return (lanes >= 4 ? LINES.solid + LINES.lanes : LINES.dashed) + (EDGED.has(kind) && !town ? LINES.left + LINES.right : 0) + (kind === "tertiary" && !town ? LINES.ragged : 0);
}

export type Corner = { x: number; y: number; z: number; a: number; s: number };
/** Which layer a road's own surface has, and its colour (1 is as pictured). */
const WORN: Record<string, [Layer, [number, number, number]]> = {
  asphalt: ["asphalt", [1, 1, 1]], sett: ["sett", [1, 1, 1]], paving: ["paving", [0.85, 0.83, 0.8]], concrete: ["asphalt", [1.9, 1.85, 1.72]], gravel: ["gravel", [1.05, 1, 0.92]], earth: ["gravel", [0.92, 0.76, 0.56]],
};
const ZINC = [0.4, 0.42, 0.43] as const, CONCRETE = [0.46, 0.44, 0.41] as const, WIRE = [0.2, 0.2, 0.2] as const;
const KERBSTONE = [0.42, 0.41, 0.38] as const, LIMESTONE = [1, 1, 1] as const, VERGE = [0.78, 0.7, 0.55] as const;

/** Posts, rails and boards, which are easily missed, or what hides something. */
type Upright = "thin" | "solid";

/** Surfaces of roads, and what stands on their edges, as one mesh: each corner has its colour and layer, its place across the road and along it, and what lines the road has. */
export class RoadMesh {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly tint: number[] = [];
  private readonly uv: number[] = [];
  private readonly way: number[] = [];
  private readonly index: number[] = [];
  private readonly stands: Record<Upright, number[]> = { thin: [], solid: [] };
  private as: Upright | null = null;
  private readonly at: Place;
  constructor(at: Place) { this.at = at; }
  get empty(): boolean { return !this.index.length; }

  /** What `draw` puts in stands up, so that the cameras outside keep out of it. */
  standing<T>(as: Upright, draw: () => T): T { const was = this.as; this.as = as; const made = draw(); this.as = was; return made; }
  upright(as: Upright): THREE.BufferGeometry | null { return this.stands[as].length ? new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)).setIndex(this.stands[as]) : null; }

  /** A flat shape, seen from the side it goes round against the clock on. */
  face(p: Corner[], layer: Layer, [r, g, b]: readonly [number, number, number], half = 0, lines = 0, lanes = 0): void {
    if (p.length < 3) return;
    const first = this.pos.length / 3, u = [p[1].x - p[0].x, p[1].y - p[0].y, p[1].z - p[0].z], v = [p[2].x - p[0].x, p[2].y - p[0].y, p[2].z - p[0].z], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    for (const c of p) {
      this.pos.push(c.x - this.at.x, c.z - this.at.z, this.at.y - c.y);
      this.nor.push((n[0] / l) * 127, (n[2] / l) * 127, (-n[1] / l) * 127, 0);
      this.tint.push(Math.min(255, r * 128), Math.min(255, g * 128), Math.min(255, b * 128), LAYERS.indexOf(layer));
      this.uv.push(c.a, c.s);
      this.way.push(Math.min(255, half * 10), lines, lanes, 0);
    }
    for (let i = 1; i + 1 < p.length; i++) for (const to of this.as ? [this.index, this.stands[this.as]] : [this.index]) to.push(first, first + i, first + i + 1);
  }

  /** A road from one place along it to another, with what is `seen` of it there (RoadNet.lay). */
  road(w: Way, from: number, to: number, seen: number, lines: number, crossings: { x: number; y: number; rail: number; foot?: true }[] = []): void {
    const [p, q] = [pointOn(w, from), pointOn(w, to)], corner = (e: typeof p, s: number, a: number, up: number): Corner => ({ x: e.x + e.rx * a, y: e.y + e.ry * a, z: e.z + e.lean * a + up, a, s });
    const cuts = crossings.filter((c) => !c.foot && Math.hypot(c.x - (p.x + q.x) / 2, c.y - (p.y + q.y) / 2) < PIECE_M + w.half), sink = -0.0012 * Math.min(12, w.rank / 1000);
    const strip = (a0: number, z0: number, a1: number, z1: number, layer: Layer, tint: readonly [number, number, number], half = 0, on = 0, lanes = 0) => {
      let shapes: Corner[][] = [[corner(p, from, a0, z0 + sink), corner(p, from, a1, z1 + sink), corner(q, to, a1, z1 + sink), corner(q, to, a0, z0 + sink)]];
      for (const c of cuts) {
        const free = half ? PANELS_M : KERB_FROM_M, off = (v: Corner) => (v.y - c.y) * Math.cos(c.rail) - (v.x - c.x) * Math.sin(c.rail);
        shapes = shapes.flatMap((v) => (v.every((k) => off(k) >= free) || v.every((k) => off(k) <= -free) ? [v] : [clipTo(v, (k) => off(k) - free), clipTo(v, (k) => -free - off(k))])).filter((v) => v.length > 2);
      }
      for (const v of shapes) this.face(v, layer, tint, half, on, lanes);
    };
    if (seen & 1) {
      const on = lines & ~((seen & 8 ? 0 : LINES.dashed + LINES.solid + LINES.lanes) + (seen & 16 ? 0 : LINES.left) + (seen & 32 ? 0 : LINES.right)), [layer, tint] = WORN[w.surface];
      strip(-w.half, 0, w.half, 0, layer, tint, w.half, on, w.lanes);
    }
    for (const side of [-1, 1]) {
      if (!(seen & (side < 0 ? 2 : 4))) continue;
      const h = side * w.half, across = (a0: number, z0: number, a1: number, z1: number, layer: Layer, tint: readonly [number, number, number]) => (side > 0 ? strip(h + a0, z0, h + a1, z1, layer, tint) : strip(h - a1, z1, h - a0, z0, layer, tint));
      if (w.sides & (side < 0 ? 1 : 2)) {
        across(0, 0, 0, KERB_M, "plain", KERBSTONE); across(0, KERB_M, KERB_WIDE_M, KERB_M, "plain", KERBSTONE);
        across(KERB_WIDE_M, KERB_M, KERB_WIDE_M + PAVEMENT_M, KERB_M + 0.02, "paving", LIMESTONE);
        across(KERB_WIDE_M + PAVEMENT_M, KERB_M + 0.02, KERB_WIDE_M + PAVEMENT_M + 0.06, -0.05, "plain", KERBSTONE); across(KERB_WIDE_M + PAVEMENT_M + 0.06, -0.05, KERB_WIDE_M + PAVEMENT_M + 1, -1.15, "gravel", VERGE);
      } else if (w.kind === "track") across(0, 0, RIM_M + 0.25, -0.25, "gravel", WORN[w.surface][1]);
      else { across(0, 0, VERGE_M, -0.07, "gravel", VERGE); across(VERGE_M, -0.07, VERGE_M + 1, -1.1, "gravel", VERGE); }
    }
  }

  /** A car park, with room for each car marked beside the ways through it, or if the map has none, along its longest side. */
  lot(lot: Lot): void {
    const { x, y, z } = lot, n = x.length, [layer, tint] = WORN[lot.surface], at = (u: number, v: number, up = 0, a = 0, s = 0): Corner => ({ x: u, y: v, z: z(u, v) + up, a, s });
    for (const t of THREE.ShapeUtils.triangulateShape(Array.from(x, (u, i) => new THREE.Vector2(u, y[i])), [])) this.face(t.map((i) => at(x[i], y[i])), layer, tint);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.face([at(x[i], y[i], -0.6), at(x[j], y[j], -0.6), at(x[j], y[j]), at(x[i], y[i])], "plain", KERBSTONE); }
    if (layer !== "asphalt") return;
    const longest = Array.from(x, (_, i) => i).reduce((a, b) => { const l = (i: number) => Math.hypot(x[(i + 1) % n] - x[i], y[(i + 1) % n] - y[i]); return l(b) > l(a) ? b : a; }, 0), edge = (longest + 1) % n;
    const rows = lot.aisles.length ? lot.aisles.flatMap((w) => [-1, 1].map((side) => ({ ...w, side, from: AISLE_M }))) : [{ x: [x[longest], x[edge]], y: [y[longest], y[edge]], side: -1, from: 0.2 }];
    for (const { x: u, y: v, side, from } of rows) for (let k = 1; k < u.length; k++) {
      const l = Math.hypot(u[k] - u[k - 1], v[k] - v[k - 1]), dx = (u[k] - u[k - 1]) / l, dy = (v[k] - v[k - 1]) / l, cars = Math.floor(l / BAY_WIDE_M);
      const place = (s: number, off: number): [number, number] => [u[k - 1] + dx * s + dy * side * off, v[k - 1] + dy * s - dx * side * off];
      const free = (s: number) => [from, from + BAY_M].every((off) => away(lot, ...place(s, off)) < (from < 1 ? 0.05 : -0.2)) && !lot.aisles.some((o) => o.x.some((_, i) => i > 0 && toLine(...place(s, from + BAY_M * 0.6), o.x[i - 1], o.y[i - 1], o.x[i], o.y[i]) < AISLE_M));
      for (let i = 0; i < cars; i++) {
        const s0 = i * BAY_WIDE_M, s1 = s0 + BAY_WIDE_M;
        if (!free(s0) || !free(s1)) continue;
        const p = [at(...place(s0, from), 0.012, 0, s0), at(...place(s0, from + BAY_M), 0.012, BAY_M, s0), at(...place(s1, from + BAY_M), 0.012, BAY_M, s1), at(...place(s1, from), 0.012, 0, s1)];
        this.face(side > 0 ? p : p.reverse(), layer, tint, 0, LINES.bays);
      }
    }
  }

  /** A length of a rail, a railing, a fence or a concrete barrier, from one place to another. */
  rail(a: [number, number, number], b: [number, number, number], kind: string): void {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / long, dy = (b[1] - a[1]) / long, on = (s: number, off: number, up: number): Corner => ({ x: a[0] + dx * s + dy * off, y: a[1] + dy * s - dx * off, z: a[2] + ((b[2] - a[2]) * s) / long + up, a: 0, s: 0 });
    /** What has a section, all along it; its points go round with the clock, seen the way it runs. */
    const bar = (section: [number, number][], tint: readonly [number, number, number], from = 0, to = long) => { for (let i = 1; i < section.length; i++) { const [p, q] = [section[i - 1], section[i]]; this.face([on(from, ...p), on(from, ...q), on(to, ...q), on(to, ...p)], "plain", tint); } };
    const posts = (every: number, wide: number, high: number, tint: readonly [number, number, number]) => { const n = Math.max(1, Math.round(long / every)); for (let i = 0; i < n; i++) { const s = ((i + 0.5) * long) / n, h = wide / 2, ring = [[-h, -h], [h, -h], [h, h], [-h, h]]; ring.forEach(([u, v], k) => { const [p, q] = ring[(k + 1) % 4]; this.face([on(s + u, v, -0.4), on(s + p, q, -0.4), on(s + p, q, high), on(s + u, v, high)].reverse(), "plain", tint); }); } };
    const tube = (h: number, r: number, tint: readonly [number, number, number]) => bar([[-r, h - r], [-r, h + r], [r, h + r], [r, h - r], [-r, h - r]], tint);
    if (kind === "guard_rail") { posts(4, 0.1, 0.72, ZINC); bar([[-0.02, 0.44], [-0.08, 0.52], [-0.03, 0.6], [-0.08, 0.68], [-0.02, 0.76], [0.02, 0.76], [0.08, 0.68], [0.03, 0.6], [0.08, 0.52], [0.02, 0.44]], ZINC); }
    else if (kind === "railing") { posts(2, 0.05, 1.02, ZINC); tube(1.02, 0.03, ZINC); tube(0.55, 0.02, ZINC); }
    else if (kind === "fence") { posts(3, 0.1, 1.75, CONCRETE); for (const h of [0.4, 0.85, 1.3, 1.7]) tube(h, 0.011, WIRE); }
    else if (kind === "jersey_barrier") bar([[-0.3, -0.2], [-0.3, 0.08], [-0.14, 0.32], [-0.08, 0.82], [0.08, 0.82], [0.14, 0.32], [0.3, 0.08], [0.3, -0.2]], CONCRETE);
  }

  /** A surface of one kind along a line: its section as places to the right and up. */
  sweep(p: number[], z: number[], section: [number, number][], layer: Layer, tint: readonly [number, number, number]): void {
    const n = z.length, side = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = p[2 * b] - p[2 * a], dy = p[2 * b + 1] - p[2 * a + 1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };
    let s = 0;
    for (let i = 1; i < n; i++) {
      const [u, v] = [side(i - 1), side(i)], long = Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
      for (let e = 1; e < section.length; e++) {
        const [[a0, h0], [a1, h1]] = [section[e - 1], section[e]], c = (k: number, w: number[], a: number, h: number): Corner => ({ x: p[2 * k] + w[0] * a, y: p[2 * k + 1] + w[1] * a, z: z[k] + h, a, s: s + (k === i ? long : 0) });
        this.face([c(i - 1, u, a0, h0), c(i - 1, u, a1, h1), c(i, v, a1, h1), c(i, v, a0, h0)], layer, tint);
      }
      s += long;
    }
  }

  /** The road on a bridge, by the points of its middle and their heights. */
  deck(p: number[], z: number[], from: number, it: Pick<Way, "kind" | "half" | "lanes" | "one">): void {
    const n = z.length, x = Float64Array.from({ length: n }, (_, i) => p[2 * i]), y = Float64Array.from({ length: n }, (_, i) => p[2 * i + 1]), run = [from], rx: number[] = [], ry: number[] = [];
    for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(x[b] - x[a], y[b] - y[a]) || 1; rx.push((y[b] - y[a]) / l); ry.push(-(x[b] - x[a]) / l); }
    const w: Way = { ...it, x, y, z: Float64Array.from(z, (v) => v + 0.02), run, rx, ry, surface: "asphalt", sides: 0, rank: 0, box: [0, 0, 0, 0] };
    for (let i = 1; i < n; i++) this.road(w, run[i - 1], run[i], 1 + 8 + 16 + 32, linesOf(w) & ~LINES.ragged);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(Int8Array.from(this.nor), 4, true));
    g.setAttribute("color", new THREE.BufferAttribute(Uint8Array.from(this.tint), 4, true));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("way", new THREE.BufferAttribute(Uint8Array.from(this.way), 4));
    g.setIndex(this.index);
    return g;
  }
}

/** Metres from a place to a straight piece. */
function toLine(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + f * dx - x, ay + f * dy - y);
}

/** The part of a flat, convex shape where `f` is not negative. */
export function clipTo(shape: Corner[], f: (v: Corner) => number): Corner[] {
  return shape.flatMap((v, i) => {
    const w = shape[(i + 1) % shape.length], a = f(v), b = f(w), k = a / (a - b), mix = (key: keyof Corner) => v[key] + k * (w[key] - v[key]);
    return [...(a >= 0 ? [v] : []), ...((a >= 0) !== (b >= 0) ? [{ x: mix("x"), y: mix("y"), z: mix("z"), a: mix("a"), s: mix("s") }] : [])];
  });
}
