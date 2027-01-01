// WATER SIGHT — whether any water can be seen from a place over the land between the two. Only
// then is there a picture for it to mirror (water.ts), which has most of the land in it once more.
//
// When in doubt it can: land counts as low as it is anywhere near, and what stands on it hides
// nothing. So the picture is there before the water is.
//
// Pure: heights in, yes or no out.

import type { Frustum, Vector3 } from "three";

import type { Place } from "./ribbon.ts";

/** Water this much higher or lower than that which the picture was taken for mirrors nothing of it (m). */
export const MIRRORS_M = 2.6;
/** A piece of land in cells, row by row from its south-west corner: the lowest ground in each and round it, and where the middle of each is that has water, and how high that stands. */
export interface Lie { low: Float32Array; water: Float32Array }
/** Cells to each side of a tile, and of a square of 10 km. */
export const LIE_CELLS = { tile: 16, square: 64 } as const;
/** Heights are asked for so many times along a cell, and so many times beyond it: a ray to anywhere in a cell of water passes no further than that from the one to its middle. */
const ASKED = 4, BEYOND = 3;
/** The ground that is drawn can be this much lower than that (m). */
const LOWER_M = 1.5;
/** Within so much of a place (m), and so nearly the same way (the cosine of half a degree), no more is seen than from there: both are well within what is allowed for round a ray. */
const SAME_M = 4, SAME_WAY = 0.99996;

/** `water`: the cells with water in them, and how high it stands. */
export function lieOf(x: number, y: number, sizeM: number, n: number, water: [cell: number, level: number][], ground: (x: number, y: number) => number): Lie {
  const step = sizeM / n / ASKED, wide = n * ASKED + 2 * BEYOND, z = new Float32Array(wide * wide), low = new Float32Array(n * n).fill(Infinity);
  for (let r = 0; r < wide; r++) for (let c = 0; c < wide; c++) z[r * wide + c] = ground(x + (c - BEYOND + 0.5) * step, y + (r - BEYOND + 0.5) * step);
  for (let k = 0; k < n * n; k++) {
    const r = Math.floor(k / n), c = k % n;
    for (let j = 0; j < ASKED + 2 * BEYOND; j++) for (let i = 0; i < ASKED + 2 * BEYOND; i++) low[k] = Math.min(low[k], z[(r * ASKED + j) * wide + c * ASKED + i] - LOWER_M);
  }
  return { low, water: Float32Array.from(water.flatMap(([k, level]) => [x + (((k % n) + 0.5) * sizeM) / n, y + ((Math.floor(k / n) + 0.5) * sizeM) / n, level])) };
}

interface Piece extends Lie { what: "tile" | "square"; x: number; y: number; sizeM: number; n: number; cellM: number }

export class WaterSight {
  private readonly of = { tile: new Map<number, Piece>(), square: new Map<number, Piece>() };
  private readonly sizeM: { tile: number; square: number };
  /** Where water was seen last, which is looked at first. */
  private last: { piece: Piece; k: number } | null = null;
  /** From where nothing was seen last, at what height, and two sides of that view. */
  private blind: { from: Place; level: number; sides: Vector3[] } | null = null;

  constructor(tileM: number, squareM: number) { this.sizeM = { tile: tileM, square: squareM }; }

  private find(what: "tile" | "square", x: number, y: number): Piece | undefined { return this.of[what].get(this.key(what, x, y)); }
  private key(what: "tile" | "square", x: number, y: number): number { const m = this.sizeM[what]; return Math.floor(x / m) * 65536 + Math.floor(y / m); }

  /** The land of a piece that has its corner at a place, or null when it is no longer there. */
  set(what: "tile" | "square", x: number, y: number, lie: Lie | null): void {
    const key = this.key(what, x + 1, y + 1), sizeM = this.sizeM[what], n = LIE_CELLS[what];
    if (lie) this.of[what].set(key, { ...lie, what, x, y, sizeM, n, cellM: sizeM / n }); else this.of[what].delete(key);
    this.last = this.blind = this.on = null;
  }

  /** Whether a camera sees any about as high as `high`, whose place in the scene is `eye` and whose view is `inView`, with the scene's origin at `nose`. */
  seen(high: number, eye: Vector3, inView: Frustum, nose: Place): boolean {
    const from = { x: nose.x + eye.x, y: nose.y - eye.z, z: nose.z + eye.y }, level = high + nose.z, { last, blind } = this, sides = [inView.planes[0].normal, inView.planes[2].normal];
    if (blind && Math.abs(level - blind.level) < 0.01 && Math.hypot(from.x - blind.from.x, from.y - blind.from.y) < SAME_M && Math.abs(from.z - blind.from.z) < SAME_M / 4 && sides.every((n, i) => n.dot(blind.sides[i]) > SAME_WAY)) return false;
    const near = (x: number, y: number, z: number, radius: number) => inView.planes.every(({ normal: n, constant }) => n.x * (x - nose.x) + n.y * (z - nose.z) + n.z * (nose.y - y) + constant > -radius);
    const sees = (piece: Piece, k: number) => {
      const { water, cellM, what } = piece, [x, y, z] = [water[k], water[k + 1], water[k + 2]];
      if (Math.abs(z - level) > MIRRORS_M || !near(x, y, z, cellM * 0.75) || (what === "square" && this.find("tile", x, y)) || !this.open(from, x, y, z)) return false;
      this.last = { piece, k };
      return true;
    };
    // Under ground, as in a tunnel, nothing is known of what is before the eye.
    if (this.lowAt(from.x, from.y) > from.z || (last && sees(last.piece, last.k))) return true;
    for (const all of [this.of.tile, this.of.square]) for (const piece of all.values()) {
      const { x, y, sizeM, water } = piece;
      if (!water.length || !near(x + sizeM / 2, y + sizeM / 2, level, sizeM * 0.75)) continue;
      for (let k = 0; k < water.length; k += 3) if (sees(piece, k)) return true;
    }
    this.blind = { from, level, sides: sides.map((n) => n.clone()) };
    return false;
  }

  /** The piece that was asked last. */
  private on: Piece | null = null;
  /** The lowest that the ground can be at a place. Where nothing is known of it, it hides nothing. */
  private lowAt(x: number, y: number): number {
    let { on } = this;
    if (!on || x < on.x || y < on.y || x >= on.x + on.sizeM || y >= on.y + on.sizeM) this.on = on = this.find("tile", x, y) ?? this.find("square", x, y) ?? null;
    return on ? on.low[Math.floor((y - on.y) / on.cellM) * on.n + Math.floor((x - on.x) / on.cellM)] : -Infinity;
  }

  private open(from: Place, x: number, y: number, z: number): boolean {
    const dx = x - from.x, dy = y - from.y, long = Math.hypot(dx, dy);
    this.on = null;
    for (let m = 10; m < long; m += (this.on as Piece | null)?.cellM ?? 40) if (this.lowAt(from.x + (dx * m) / long, from.y + (dy * m) / long) > from.z + ((z - from.z) * m) / long) return false;
    return true;
  }
}
