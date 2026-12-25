// ALIGNMENT — where things are on the ground: the Route's own track as a curve you
// can ask for a position, height and heading, the lie of the land beside it, and
// the join from engine distance to both.
//
// Pure arithmetic, in metres east (x), north (y) and up (z). Headings are radians
// anticlockwise from east; pitch is positive uphill.

import type { RouteTrack } from "../../schemas/types.js";

export interface Pose { x: number; y: number; z: number; heading: number; pitch: number }

export type TrackPlan = Pick<RouteTrack, "path" | "pathZ" | "railed" | "fit" | "tracks" | "bridges" | "platforms" | "ground">;

/** Ground this far below the rail head is just clear of the ballast. */
export const BED_M = 0.85;

export class Alignment {
  readonly points: number[];
  /** Distance along the path at every point. */
  readonly along: Float64Array;
  private heights: number[];
  private fit: number[][];
  private ground: RouteTrack["ground"];

  constructor(track: Pick<TrackPlan, "path" | "pathZ" | "fit" | "ground">) {
    this.points = track.path;
    this.heights = track.pathZ;
    this.fit = track.fit;
    this.ground = track.ground;
    const n = track.path.length / 2;
    this.along = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      this.along[i] = this.along[i - 1]
        + Math.hypot(track.path[2 * i] - track.path[2 * i - 2], track.path[2 * i + 1] - track.path[2 * i - 1]);
    }
  }

  get length(): number { return this.along[this.along.length - 1]; }

  /** Path distance of an engine distance; past either end it runs on at the last rate. */
  fromEngine(posM: number): number {
    const f = this.fit;
    let i = 1;
    while (i < f.length - 1 && f[i][0] < posM) i++;
    const [a, b] = [f[i - 1], f[i]];
    return b[1] + ((posM - b[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  }

  /** Index of the last point at or before `s`. */
  indexAt(s: number): number {
    let lo = 0, hi = this.along.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.along[mid] <= s) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  private xyz(s: number): [number, number, number] {
    const i = this.indexAt(s), f = (s - this.along[i]) / (this.along[i + 1] - this.along[i]), p = this.points, z = this.heights;
    return [p[2 * i] + f * (p[2 * i + 2] - p[2 * i]), p[2 * i + 1] + f * (p[2 * i + 3] - p[2 * i + 1]), z[i] + f * (z[i + 1] - z[i])];
  }

  /** The pose of something standing on the track at `s`, on supports `half` metres either side. */
  at(s: number, half = 2.5): Pose {
    const [ax, ay, az] = this.xyz(s - half), [bx, by, bz] = this.xyz(s + half);
    return {
      x: (ax + bx) / 2, y: (ay + by) / 2, z: (az + bz) / 2,
      heading: Math.atan2(by - ay, bx - ax), pitch: Math.atan2(bz - az, 2 * half),
    };
  }

  /** Path distance of a point, and how far right of the path it is. Looks `reach` points either side of point `from`. */
  locate(x: number, y: number, from = 0, reach = Infinity): { s: number; off: number; index: number } {
    const p = this.points;
    let best = Infinity, found = { s: 0, off: 0, index: 0 };
    for (let i = Math.max(0, from - reach); i < Math.min(p.length / 2 - 1, from + reach); i++) {
      const dx = p[2 * i + 2] - p[2 * i], dy = p[2 * i + 3] - p[2 * i + 1], l = Math.hypot(dx, dy);
      const t = Math.max(0, Math.min(1, ((x - p[2 * i]) * dx + (y - p[2 * i + 1]) * dy) / (l * l)));
      const ex = x - p[2 * i] - t * dx, ey = y - p[2 * i + 1] - t * dy, d = Math.hypot(ex, ey);
      if (d < best) {
        best = d;
        found = { s: this.along[i] + t * l, off: ex * dy - ey * dx > 0 ? d : -d, index: i };
      }
    }
    return found;
  }

  /** Height of the ground at a path distance and a distance right of it. */
  groundAt(s: number, off: number): number {
    const { rowM, across, z } = this.ground, n = across.length, rows = z.length / n;
    const r = Math.max(0, Math.min(rows - 1.001, s / rowM)), i = Math.floor(r);
    let c = 0;
    while (c < n - 2 && across[c + 1] < off) c++;
    const u = Math.max(0, Math.min(1, (off - across[c]) / (across[c + 1] - across[c])));
    const row = (k: number) => z[k * n + c] + u * (z[k * n + c + 1] - z[k * n + c]);
    return row(i) + (r - i) * (row(i + 1) - row(i));
  }
}

/** Featureless straight, level track, for a Route with no plan of its own. */
export function straightTrack(lengthM: number): TrackPlan {
  const from = -500, path: number[] = [], z: number[] = [];
  for (let x = from; x < lengthM + 1000; x += 5) path.push(x, 0);
  for (let row = 0; row < path.length / 4; row++) z.push(-BED_M, -BED_M);
  return {
    path, pathZ: path.filter((_, i) => i % 2), railed: [0, path.length / 2 - 1], fit: [[0, -from], [lengthM, lengthM - from]],
    tracks: [], bridges: [], platforms: [], ground: { rowM: 10, across: [-480, 480], z },
  };
}
