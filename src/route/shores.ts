// SHORES — where the land goes into the water, in one tile: how far every place is from
// the edge that the map has, and the bank and the bed on either side of it.
//
// The edge is the map's. GUESSED: how the ground falls to it, which the survey's cells are
// too wide to show, and that it does everywhere but at a quay (land-things.ts).
//
// Pure: outlines in, distances and heights out. How it looks is shore-look.ts's.

/** Distances are known this far from an edge (m). */
export const REACH_M = 12.7;
/** Pixels to a tile, and how many more on every side of its picture, so that two tiles meet. */
export const SHORE_PX = 640, RIM_PX = 1;
/** More on every side for whoever asks about a place just outside. */
const PAD = 16, WIDE = SHORE_PX + 2 * PAD;
/** From where the ground is as surveyed again (m), and how wide its cells are up to there. */
const AS_SURVEYED_M = 9;
export const SHORE_CELL_M = 2.5;
/** The land goes under a little before the edge, so that what is seen as the edge is up to the water. */
const BEFORE_M = 2.5, AT_EDGE_M = 0.14;
/** The bed is no deeper than this up to there (m): from behind a shore one looks under its water, and would see a dark wall. */
const SHALLOW_M = 2;

const smooth = (lo: number, hi: number, v: number) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

export class Shore {
  private readonly x: number;
  private readonly y: number;
  private readonly px: number;
  private readonly away = new Float32Array(WIDE * WIDE).fill(REACH_M);
  private readonly wet = new Uint8Array(WIDE * WIDE);
  private readonly level = new Float32Array(WIDE * WIDE);

  /** Every piece of edge there is: its ends, and how high the water stands. */
  readonly edges: [number, number, number, number, number][] = [];
  /** The columns and rows that the map is known for. Beyond them it goes on as it ends. */
  private readonly ends: [number, number, number, number];

  /** For a part of a square of the map that is `wholeM` wide and has its corner at `x0`, `y0`. */
  constructor(x: number, y: number, sizeM: number, x0 = x, y0 = y, wholeM = sizeM) {
    this.px = sizeM / SHORE_PX; this.x = x - PAD * this.px; this.y = y - PAD * this.px;
    this.ends = [[x0, this.x], [y0, this.y], [x0 + wholeM, this.x], [y0 + wholeM, this.y]].map(([end, from], i) => Math.max(0, Math.min(WIDE - 1, Math.round((end - from) / this.px) - (i > 1 ? 1 : 0)))) as Shore["ends"];
  }

  /** Water inside some rings, given as the ends of their sides one after the other. */
  fill(sides: (each: (ax: number, ay: number, bx: number, by: number) => void) => void): void {
    const rows: number[][] = [], { px } = this;
    sides((ax, ay, bx, by) => {
      const lo = Math.max(0, Math.ceil((Math.min(ay, by) - this.y) / px - 0.5)), hi = Math.min(WIDE - 1, Math.ceil((Math.max(ay, by) - this.y) / px - 0.5) - 1);
      for (let r = lo; r <= hi; r++) (rows[r] ??= []).push((ax + ((bx - ax) * (this.y + (r + 0.5) * px - ay)) / (by - ay) - this.x) / px - 0.5);
    });
    rows.forEach((at, r) => {
      at.sort((a, b) => a - b);
      for (let k = 0; k + 1 < at.length; k += 2) this.wet.fill(1, r * WIDE + Math.max(0, Math.min(WIDE, Math.ceil(at[k]))), r * WIDE + Math.max(0, Math.min(WIDE, Math.ceil(at[k + 1]))));
    });
  }

  isWet(x: number, y: number): boolean {
    const c = Math.floor((x - this.x) / this.px), r = Math.floor((y - this.y) / this.px);
    return c >= 0 && r >= 0 && c < WIDE && r < WIDE && this.wet[r * WIDE + c] === 1;
  }

  /** A piece of an edge where the land slopes into water that stands at a level. */
  edge(ax: number, ay: number, bx: number, by: number, level: number): void {
    this.edges.push([ax, ay, bx, by, level]);
    const { px } = this, [c0, r0, c1, r1] = [(Math.min(ax, bx) - REACH_M - this.x) / px, (Math.min(ay, by) - REACH_M - this.y) / px, (Math.max(ax, bx) + REACH_M - this.x) / px, (Math.max(ay, by) + REACH_M - this.y) / px];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    for (let r = Math.max(0, Math.floor(r0)); r <= Math.min(WIDE - 1, r1); r++) for (let c = Math.max(0, Math.floor(c0)); c <= Math.min(WIDE - 1, c1); c++) {
      const u = this.x + (c + 0.5) * px - ax, v = this.y + (r + 0.5) * px - ay, f = Math.max(0, Math.min(1, (u * dx + v * dy) / l2)), d = Math.hypot(u - f * dx, v - f * dy), k = r * WIDE + c;
      if (d < this.away[k]) { this.away[k] = d; this.level[k] = level; }
    }
  }

  private known(r: number, c: number): number {
    const [c0, r0, c1, r1] = this.ends, k = Math.max(r0, Math.min(r1, r)) * WIDE + Math.max(c0, Math.min(c1, c));
    return this.wet[k] ? this.away[k] : -this.away[k];
  }

  /** How far a place is into the water; less than 0 on land. */
  into(x: number, y: number): number {
    const u = Math.max(0, Math.min(WIDE - 1.001, (x - this.x) / this.px - 0.5)), v = Math.max(0, Math.min(WIDE - 1.001, (y - this.y) / this.px - 0.5)), c = Math.floor(u), r = Math.floor(v), f = u - c, g = v - r;
    const a = this.known(r, c), b = this.known(r, c + 1), d = this.known(r + 1, c), e = this.known(r + 1, c + 1);
    // At a quay land and water meet far from any edge that slopes, and there is nothing between the two.
    if (Math.max(a, b, d, e) - Math.min(a, b, d, e) > 4) return g < 0.5 ? (f < 0.5 ? a : b) : f < 0.5 ? d : e;
    return (a * (1 - f) + b * f) * (1 - g) + (d * (1 - f) + e * f) * g;
  }

  /** Whether the ground in a square is not all as surveyed. */
  touches(x: number, y: number, sizeM: number): boolean {
    const n = Math.max(1, Math.ceil(sizeM / 5));
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) if (Math.abs(this.into(x + (c * sizeM) / n, y + (r * sizeM) / n)) < REACH_M - 0.1) return true;
    return false;
  }

  /** The height of the ground at a place, where the survey has `own`. */
  settle(x: number, y: number, own: number): number {
    const s = this.into(x, y);
    if (Math.abs(s) >= AS_SURVEYED_M) return own;
    const c = Math.round((x - this.x) / this.px - 0.5), r = Math.round((y - this.y) / this.px - 0.5), level = this.level[Math.max(0, Math.min(WIDE - 1, r)) * WIDE + Math.max(0, Math.min(WIDE - 1, c))];
    if (s > -BEFORE_M) {
      const bed = level + (s < 0 ? -AT_EDGE_M * (1 + s / BEFORE_M) : -AT_EDGE_M - 0.05 * s - 0.012 * s * s);
      return bed + (Math.max(own, level - SHALLOW_M) - bed) * smooth(4, AS_SURVEYED_M, s);
    }
    const bank = level + 0.05 * (-s - BEFORE_M);
    return bank + (own - bank) * smooth(BEFORE_M, AS_SURVEYED_M, -s);
  }

  /** The distances in the tile and a pixel round it, from south to north: 0.1 m each about 128. */
  picture(): Uint8Array<ArrayBuffer> {
    const n = SHORE_PX + 2 * RIM_PX, out = new Uint8Array(n * n);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) out[r * n + c] = Math.max(1, Math.min(255, Math.round(128 + 10 * this.known(r + PAD - RIM_PX, c + PAD - RIM_PX))));
    return out;
  }
}
