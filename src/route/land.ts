// LAND — the lie of the land around the network, square by square, as
// tools/scenery.py packs it: each square of the grid split into four again and
// again, so that it is fine at the track and coarse at the horizon.
//
// Pure: heights in, heights out. Drawing it is land-mesh.ts's.

import type { SceneryGround } from "../../schemas/types.js";

/** What is in a whole square is drawn in so many parts each way, so that those out of the picture can be left out. */
export const SQUARE_PARTS = 3;
/** Cells along a block, and how often a block can be split in four. */
export const SIDE = 8, DEPTH = 8;
const ROW = SIDE + 1, UNITS = 1 << DEPTH;
/** Nearer to the edge of a block than this (m) is on it. */
const EDGE_M = 0.001;

export interface Block { depth: number; row: number; col: number }

export class LandSquare {
  readonly x: number;
  readonly y: number;
  readonly cellM: number;
  readonly blocks: Block[] = [];
  /** ROW × ROW heights for each block, from its south-west corner, west to east, then north. */
  readonly z: Float32Array;
  /** Which block lies over each of the finest places for one. */
  private readonly over = new Uint32Array(UNITS * UNITS);

  constructor({ id, tree, z }: Pick<SceneryGround, "id" | "tree" | "z">, cellM: number) {
    [this.x, this.y] = id.split("_").map((v) => Number(v) * cellM);
    this.cellM = cellM;
    let at = 0;
    const walk = (depth: number, row: number, col: number) => {
      if (depth < DEPTH && tree.charCodeAt(at++) === 49) {
        for (const [i, j] of [[0, 0], [0, 1], [1, 0], [1, 1]]) walk(depth + 1, 2 * row + i, 2 * col + j);
        return;
      }
      const size = UNITS >> depth, n = this.blocks.push({ depth, row, col }) - 1;
      for (let r = row * size; r < (row + 1) * size; r++) this.over.fill(n, r * UNITS + col * size, r * UNITS + (col + 1) * size);
    };
    walk(0, 0, 0);

    const tenths = new Int32Array(z.length);
    for (let b = 0; b < z.length; b += ROW * ROW) {
      for (let k = 0; k < ROW * ROW; k++) {
        const i = b + k, west = k % ROW ? tenths[i - 1] : 0, south = k >= ROW ? tenths[i - ROW] : 0, both = k % ROW && k >= ROW ? tenths[i - ROW - 1] : 0;
        tenths[i] = z[i] + (k ? west + south - both : b ? tenths[b - ROW * ROW] : 0);
      }
    }
    this.z = Float32Array.from(tenths, (v) => v / 10);
  }

  /** Metres from one height to the next in a block. */
  stepM({ depth }: Block): number { return this.cellM / (SIDE << depth); }

  blockAt(x: number, y: number): number {
    const unit = this.cellM / UNITS, c = Math.max(0, Math.min(UNITS - 1, Math.floor((x - this.x) / unit))), r = Math.max(0, Math.min(UNITS - 1, Math.floor((y - this.y) / unit)));
    return this.over[r * UNITS + c];
  }

  /** On the edge of two blocks the coarser says how high it is: the finer has places there between that one's, whose heights are rounded. */
  private coarsest(x: number, y: number): number {
    let n = this.blockAt(x, y);
    const { depth, row, col } = this.blocks[n], wide = this.cellM / (1 << depth), here = (m: number) => { if (this.blocks[m].depth < this.blocks[n].depth) n = m; };
    if (x - this.x - col * wide < EDGE_M) here(this.blockAt(x - EDGE_M, y));
    if (y - this.y - row * wide < EDGE_M) here(this.blockAt(x, y - EDGE_M));
    return n;
  }

  at(x: number, y: number): number {
    const n = this.coarsest(x, y), b = this.blocks[n], step = this.stepM(b);
    const u = (x - this.x) / step - b.col * SIDE, v = (y - this.y) / step - b.row * SIDE;
    const c = Math.max(0, Math.min(SIDE - 1, Math.floor(u))), r = Math.max(0, Math.min(SIDE - 1, Math.floor(v))), f = u - c, g = v - r;
    const i = n * ROW * ROW + r * ROW + c, { z } = this;
    return (z[i] * (1 - f) + z[i + 1] * f) * (1 - g) + (z[i + ROW] * (1 - f) + z[i + ROW + 1] * f) * g;
  }
}
