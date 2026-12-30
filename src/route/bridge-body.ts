// BRIDGE BODY — a bridge as a line on the map with a width: where a place on it is, how
// far its deck reaches to either side, and how high what it carries lies there.

import type { Place, Vec } from "./ribbon.ts";

/** Metres between the places a body is known at. */
const STEP_M = 2.5;
/** A track no further from the next than the first lies on one deck with it; up to the second their decks meet; and no more apart in height than the third (m). */
/** Half a train and some room; the least a deck reaches out from its track; and how far under it a train is in its way (m). */
const TRAIN_M = 1.95, LEAST_OUT_M = 1.65, PASSES_UNDER_M = 6;
const JOINED_M = 3.4, BESIDE_M = 9.5, LEVEL_M = 1.2;

/** Something the bridge carries: a track, or a whole road. */
export interface Carried { points: number[]; z: number[] }

export class BridgeBody {
  readonly lengthM: number;
  private readonly xy: number[] = [];
  private readonly turn: number[] = [];
  /** At each step: the middle of what is furthest left and right on it, and their heights. */
  private readonly left: number[] = [];
  private readonly right: number[] = [];
  private readonly low: number[] = [];
  private readonly high: number[] = [];
  /** Whether anything is known to lie there. */
  private readonly known: boolean[] = [];
  private readonly n: number;

  /** `reachM`: how far from the axis something still lies on this bridge; `halfM`: how far what it carries reaches from its own middle. */
  constructor(axis: ArrayLike<number>, carried: Carried[], reachM: number, halfM = 0) {
    const run = [0], m = axis.length / 2;
    for (let i = 1; i < m; i++) run.push(run[i - 1] + Math.hypot(axis[2 * i] - axis[2 * i - 2], axis[2 * i + 1] - axis[2 * i - 1]));
    this.lengthM = run[m - 1];
    this.n = Math.max(1, Math.round(this.lengthM / STEP_M));
    for (let k = 0, i = 0; k <= this.n; k++) {
      const u = (this.lengthM * k) / this.n;
      while (i + 2 < m && run[i + 1] < u) i++;
      const f = (u - run[i]) / (run[i + 1] - run[i] || 1);
      this.xy.push(axis[2 * i] + f * (axis[2 * i + 2] - axis[2 * i]), axis[2 * i + 1] + f * (axis[2 * i + 3] - axis[2 * i + 1]));
    }
    for (let k = 0; k <= this.n; k++) {
      const a = Math.max(0, k - 2), b = Math.min(this.n, k + 2);
      this.turn.push(Math.atan2(this.xy[2 * b + 1] - this.xy[2 * a + 1], this.xy[2 * b] - this.xy[2 * a]));
      this.left.push(Infinity); this.right.push(-Infinity); this.low.push(NaN); this.high.push(NaN); this.known.push(false);
    }
    for (const { points: p, z } of carried) this.carry(p, z, reachM);
    this.fill();
    for (let k = 0; k <= this.n; k++) { this.left[k] -= halfM; this.right[k] += halfM; }
  }

  /** From the outermost track on either side to the next one beside the bridge, at each step; Infinity where there is none near. */
  private readonly nextLeft: number[] = [];
  private readonly nextRight: number[] = [];
  /** How far out from the outermost track the deck may reach there, for a train on a lower or higher track beside it. */
  private readonly capLeft: number[] = [];
  private readonly capRight: number[] = [];
  /**
   * Tells the bridge of every other track there is. One that leaves it by a switch still lies on its deck; one further off, but
   * beside it at the same height, has the deck go on to it; and beside a lower or higher one it is so narrow that a train passes there.
   */
  among(tracks: Carried[]): void {
    const met: number[][] = Array.from({ length: this.n + 1 }, () => []), other: number[][] = Array.from({ length: this.n + 1 }, () => []), box = [0, 1].flatMap((c) => { const v = this.xy.filter((_, i) => i % 2 === c); return [Math.min(...v) - BESIDE_M - 12, Math.max(...v) + BESIDE_M + 12]; });
    for (const { points: p, z } of tracks) {
      let from = -1;
      for (let i = 0; i <= z.length; i++) {
        const near = i < z.length && p[2 * i] > box[0] && p[2 * i] < box[1] && p[2 * i + 1] > box[2] && p[2 * i + 1] < box[3];
        if (near && from < 0) from = i; else if (!near && from >= 0) { this.cross(p.slice(2 * from, 2 * i), z.slice(from, i), (k, off, h) => { const up = Math.min(Math.abs(h - this.low[k]), Math.abs(h - this.high[k])); if (up < LEVEL_M) { if (this.known[k]) met[k].push(off); } else if (h < this.high[k] + 1.5 && h > this.low[k] - PASSES_UNDER_M) other[k].push(off); }); from = -1; }
      }
    }
    for (let k = 0; k <= this.n; k++) {
      const next = (edge: number, side: 1 | -1): [number, number] => {
        for (const off of met[k].filter((v) => (v - edge) * side > 0.05).sort((a, b) => (a - b) * side)) { const gap = (off - edge) * side; if (gap < JOINED_M) edge = off; else return [edge, gap < BESIDE_M ? gap : Infinity]; }
        return [edge, Infinity];
      };
      [this.left[k], this.nextLeft[k]] = next(this.left[k], -1); [this.right[k], this.nextRight[k]] = next(this.right[k], 1);
      const cap = (edge: number, side: number) => Math.max(LEAST_OUT_M, Math.min(Infinity, ...other[k].map((off) => (off - edge) * side).filter((d) => d > 1.5)) - TRAIN_M);
      this.capLeft[k] = cap(this.left[k], -1); this.capRight[k] = cap(this.right[k], 1);
    }
  }
  /** How far out from the outermost track the deck may reach on a side before it is halfway to the next one; Infinity where it ends there. */
  halfway(u: number, side: number): number {
    const t = Math.max(0, Math.min(this.n, (u / this.lengthM) * this.n)), list = side < 0 ? this.nextLeft : this.nextRight;
    // A slanting bridge has ends where not all of its tracks are known.
    return Math.min(...[-1, 0, 1, 2].map((d) => list[Math.floor(t) + d] ?? Infinity)) / 2;
  }
  /** How far out from the outermost track the deck may reach on a side for whatever runs beside it. */
  reach(u: number, side: number): number {
    const t = Math.max(0, Math.min(this.n, (u / this.lengthM) * this.n)), list = side < 0 ? this.capLeft : this.capRight;
    return Math.min(this.halfway(u, side), list[Math.floor(t)] ?? Infinity, list[Math.ceil(t)] ?? Infinity);
  }

  /** Takes in where one track or road crosses each step. */
  private carry(p: number[], z: number[], reachM: number): void {
    this.cross(p, z, (k, off, h) => {
      if (Math.abs(off) > reachM) return;
      if (off < this.left[k]) { this.left[k] = off; this.low[k] = h; }
      if (off > this.right[k]) { this.right[k] = off; this.high[k] = h; }
      this.known[k] = true;
    });
  }
  /** Where a line crosses each step: how far right of the axis, and how high. */
  private cross(p: number[], z: number[], see: (k: number, off: number, h: number) => void): void {
    for (let i = 0; i + 1 < z.length; i++) {
      const [ax, ay, bx, by] = p.slice(2 * i, 2 * i + 4), k0 = this.nearest((ax + bx) / 2, (ay + by) / 2), wide = Math.ceil(Math.hypot(bx - ax, by - ay) / STEP_M) + 1;
      if (k0 < 0) continue;
      for (let k = Math.max(0, k0 - wide); k <= Math.min(this.n, k0 + wide); k++) {
        const cos = Math.cos(this.turn[k]), sin = Math.sin(this.turn[k]), [cx, cy] = [this.xy[2 * k], this.xy[2 * k + 1]];
        const u0 = (ax - cx) * cos + (ay - cy) * sin, u1 = (bx - cx) * cos + (by - cy) * sin, f = u0 / (u0 - u1);
        if (!(f >= -0.05 && f <= 1.05)) continue;
        const off = (ax + f * (bx - ax) - cx) * sin - (ay + f * (by - ay) - cy) * cos, h = z[i] + f * (z[i + 1] - z[i]);
        see(k, off, h);
      }
    }
  }
  private nearest(x: number, y: number): number {
    let best = -1, least = 900;
    for (let k = 0; k <= this.n; k++) { const d = (this.xy[2 * k] - x) ** 2 + (this.xy[2 * k + 1] - y) ** 2; if (d < least) { least = d; best = k; } }
    return best;
  }
  /** Steps nothing was seen at are as the nearest one where something was. */
  private fill(): void {
    let last = -1;
    const copy = (to: number, from: number) => { for (const list of [this.left, this.right, this.low, this.high]) list[to] = list[from]; };
    for (let k = 0; k <= this.n; k++) if (this.known[k]) { for (let j = last + 1; j < k; j++) copy(j, last >= 0 && j - last < k - j ? last : k); last = k; }
    for (let j = last + 1; last >= 0 && j <= this.n; j++) copy(j, last);
  }

  /** Whether anything lies on the bridge between two distances along it. */
  carries(from: number, to: number): boolean {
    const [a, b] = [from, to].map((u) => Math.max(0, Math.min(this.n, Math.round((u / this.lengthM) * this.n))));
    for (let k = a; k <= b; k++) if (this.known[k]) return true;
    return false;
  }

  private mix(list: number[], u: number): number {
    const t = Math.max(0, Math.min(this.n, (u / this.lengthM) * this.n)), i = Math.min(this.n - 1, Math.floor(t));
    return list[i] + (t - i) * (list[i + 1] - list[i]);
  }
  leftAt(u: number): number { return this.mix(this.left, u); }
  rightAt(u: number): number { return this.mix(this.right, u); }
  /** Height of what the bridge carries, on its left or right side or between them. */
  topAt(u: number, side = 0): number { const a = this.mix(this.low, u), b = this.mix(this.high, u); return side < 0 ? a : side > 0 ? b : Math.min(a, b); }

  /** On the map, so far along and so far right of the axis. Before its start and past its end the line goes straight on. */
  placeAt(u: number, off: number): { x: number; y: number } {
    const t = (u / this.lengthM) * this.n, i = Math.max(0, Math.min(this.n - 1, Math.floor(t))), f = t - i;
    const x = this.xy[2 * i] + f * (this.xy[2 * i + 2] - this.xy[2 * i]), y = this.xy[2 * i + 1] + f * (this.xy[2 * i + 3] - this.xy[2 * i + 1]);
    const da = Math.atan2(Math.sin(this.turn[i + 1] - this.turn[i]), Math.cos(this.turn[i + 1] - this.turn[i])), a = this.turn[i] + Math.max(0, Math.min(1, f)) * da;
    return { x: x + Math.sin(a) * off, y: y - Math.cos(a) * off };
  }

  /** The same in the scene about `centre`, at a height above the sea. */
  at(u: number, off: number, z: number, centre: Place): Vec {
    const { x, y } = this.placeAt(u, off);
    return [x - centre.x, z - centre.z, -(y - centre.y)];
  }

  /** Which way the line runs at a place, as a direction in the scene. */
  way(u: number): Vec { const a = this.turn[Math.max(0, Math.min(this.n, Math.round((u / this.lengthM) * this.n)))]; return [Math.cos(a), 0, -Math.sin(a)]; }
}
