// LAND USE — what grows where beside the railway, by Portugal's own map of it
// (network/plants/, tools/plants.py): vineyards, olive groves, cork oaks, pines.
//
// Pure: for a worker.

import type { NetworkPlants, NetworkPlantsSquare } from "../../schemas/types.js";

/** What the letters of the map stand for, with the kind of ground each is drawn as. */
export const USES = {
  c: "farmland", r: "marsh", v: "vineyard", f: "orchard", o: "olives", m: "farmland", p: "grass", S: "grass", H: "grass", Q: "grass", U: "grass",
  s: "wood", h: "wood", q: "wood", k: "wood", e: "wood", a: "wood", l: "wood", b: "pines", u: "pines", x: "pines", t: "scrub", d: "sand", g: "marsh", y: "grass",
} as const;
export type Use = keyof typeof USES;
/** In the order that rasters count them, from 1. */
export const USE_LIST = Object.keys(USES) as Use[];

/** A row of cells as it is written: a letter with a number before it for so many, and a number before a comma for cells of which nothing is said. */
function read(row: string, into: Uint8Array): void {
  let at = 0;
  for (const [, n, what] of row.matchAll(/(\d*)([a-zA-Z,])/g)) { const many = Number(n || 1); if (what !== ",") into.fill(USE_LIST.indexOf(what as Use) + 1, at, at + many); at += many; }
}

function cellsOf(rows: string, n: number): Uint8Array {
  const cells = new Uint8Array(n * n);
  rows.split("/").forEach((row, r) => read(row, cells.subarray(r * n, (r + 1) * n)));
  return cells;
}

export class LandUse {
  private readonly index: NetworkPlants;
  private readonly file: (id: string) => Promise<NetworkPlantsSquare>;
  private readonly known: Set<string>;
  private readonly asked = new Map<string, Promise<void>>();
  private readonly there = new Map<string, { near: Uint8Array; wide: Uint8Array }>();

  constructor(index: NetworkPlants, file: (id: string) => Promise<NetworkPlantsSquare>) {
    this.index = index; this.file = file; this.known = new Set(index.squares);
  }

  get cellM(): number { return this.index.cellM; }

  /** Has the squares at hand that a part of the land lies in. */
  async near(x0: number, y0: number, x1: number, y1: number): Promise<void> {
    const { squareM } = this.index, jobs: Promise<void>[] = [];
    for (let i = Math.floor(x0 / squareM); i <= Math.floor(x1 / squareM); i++) for (let j = Math.floor(y0 / squareM); j <= Math.floor(y1 / squareM); j++) {
      const id = `${i}_${j}`;
      if (!this.known.has(id)) continue;
      let asked = this.asked.get(id);
      if (!asked) this.asked.set(id, asked = this.file(id).then(({ rows, wide }) => { this.there.set(id, { near: cellsOf(rows, squareM / this.index.cellM), wide: cellsOf(wide, squareM / this.index.wideCellM) }); }));
      jobs.push(asked);
      for (const old of this.asked.keys()) if (this.asked.size > 16) { this.asked.delete(old); this.there.delete(old); }
    }
    await Promise.all(jobs);
  }

  /** Which of `USE_LIST` a place is, from 1; 0 where the map says nothing, or is not at hand. */
  at(x: number, y: number): number {
    const { squareM, cellM, wideCellM } = this.index, i = Math.floor(x / squareM), j = Math.floor(y / squareM), it = this.there.get(`${i}_${j}`), u = x - i * squareM, v = y - j * squareM;
    return it ? it.near[Math.floor(v / cellM) * (squareM / cellM) + Math.floor(u / cellM)] || it.wide[Math.floor(v / wideCellM) * (squareM / wideCellM) + Math.floor(u / wideCellM)] : 0;
  }

  /** The outlines of each use in a part of the land, a little beyond its edges: rings of x, y, those of holes as well. */
  outlines(x: number, y: number, sizeM: number): Map<Use, number[][]> {
    const { cellM } = this, i0 = Math.floor(x / cellM) - 2, j0 = Math.floor(y / cellM) - 2, n = Math.ceil(sizeM / cellM) + 4, cells = new Uint8Array((n + 2) * (n + 2)), out = new Map<Use, number[][]>();
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cells[(r + 1) * (n + 2) + c + 1] = this.at((i0 + c + 0.5) * cellM, (j0 + r + 0.5) * cellM);
    for (const kind of new Set(cells)) if (kind) {
      // Every side of a cell with another kind across it, from corner to corner with this kind on the left.
      const next = new Map<number, number[]>(), corner = (c: number, r: number) => r * (n + 3) + c, side = (a: number, b: number) => { const list = next.get(a); if (list) list.push(b); else next.set(a, [b]); };
      for (let r = 1; r <= n; r++) for (let c = 1; c <= n; c++) {
        const k = r * (n + 2) + c;
        if (cells[k] !== kind) continue;
        if (cells[k - n - 2] !== kind) side(corner(c, r), corner(c + 1, r));
        if (cells[k + 1] !== kind) side(corner(c + 1, r), corner(c + 1, r + 1));
        if (cells[k + n + 2] !== kind) side(corner(c + 1, r + 1), corner(c, r + 1));
        if (cells[k - 1] !== kind) side(corner(c, r + 1), corner(c, r));
      }
      const rings: number[][] = [];
      for (const [from] of next) while (next.get(from)?.length) {
        const path = [from];
        for (let at = next.get(from)!.pop()!; at !== from; at = next.get(at)!.pop()!) path.push(at);
        rings.push(rounded(path.flatMap((k) => [(i0 + (k % (n + 3)) - 1) * cellM, (j0 + Math.floor(k / (n + 3)) - 1) * cellM])));
      }
      out.set(USE_LIST[kind - 1], rings);
    }
    return out;
  }
}

/** A way along the sides of cells, made to go straight where that is a staircase, and round where it turns. */
function rounded(p: number[]): number[] {
  const half = p.flatMap((_, i) => { if (i % 2) return []; const j = (i + 2) % p.length; return [(p[i] + p[j]) / 2, (p[i + 1] + p[j + 1]) / 2]; });
  return half.flatMap((_, i) => { if (i % 2) return []; const j = (i + 2) % half.length; return [0.75 * half[i] + 0.25 * half[j], 0.75 * half[i + 1] + 0.25 * half[j + 1], 0.25 * half[i] + 0.75 * half[j], 0.25 * half[i + 1] + 0.75 * half[j + 1]]; });
}
