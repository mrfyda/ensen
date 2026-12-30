// GROWTH — which plants stand where in one tile: trees by the land-use map (land-use.ts),
// or by the region where that says nothing, what grows between them, and the shrubs that
// come up beside a railway.
//
// What kind of wood or grove a place is, is the map's. GUESSED: where in it each plant
// stands, how far they are apart, and what grows on the verge.
//
// Pure: for a worker.

import { FIRST, LOOKS, TURN } from "./plant-kinds.ts";
import { dryness } from "./season.ts";
import { USE_LIST } from "./land-use.ts";

import type { Use } from "./land-use.ts";
import type { Plant } from "./plant-kinds.ts";
import type { Place } from "./ribbon.ts";

/** Many plants: x, y, z and height of each, and a byte each for its shape, heading, light and width. */
export interface Grown { places: Float32Array<ArrayBuffer>; looks: Uint8Array<ArrayBuffer>; crowns: Float32Array<ArrayBuffer> }

/** The ground a tile's plants are to stand on. Places are in metres on the network's grid. */
export interface Soil {
  x: number; y: number; sizeM: number; at: Place;
  height(x: number, y: number): number;
  /** What covers a place on the map: a kind of cover, "" where nothing is known, "bare" where nothing can grow. */
  cover(x: number, y: number): string;
  /** Its place in `USE_LIST`, from 1; 0 where the land-use map says nothing. */
  use(x: number, y: number): number;
  /** The place in the row of vines nearest to another, and the way that runs. */
  row(x: number, y: number): { x: number; y: number; turn: number } | null;
  /** Metres to the driven path, roughly; to the nearest track in the open, where that is near; and into the water, less than 0 on land. */
  far(x: number, y: number): number;
  apart(x: number, y: number): number;
  into(x: number, y: number): number;
  inTown(x: number, y: number): boolean;
}

type Mix = [Plant, number][];
interface Stand {
  of: Mix;
  /** m² of ground for each, and how much of that there is where the satellite saw no trees, and where it did. */
  each: number; open: number; treed: number;
  /** Planted in straight rows. */
  rows?: true;
}

const wood = (each: number, ...of: Mix): Stand => ({ of, each, open: 0.16, treed: 1 });
const spread = (each: number, ...of: Mix): Stand => ({ of, each, open: 0.8, treed: 1 });
const grove = (each: number, ...of: Mix): Stand => ({ of, each, open: 0.93, treed: 0.95, rows: true });
const under = (each: number, ...of: Mix): Stand => ({ of, each, open: 1, treed: 0.7 });

/** South of here (m) oranges ripen and carobs grow; north of the second is the green north. */
const ALGARVE = -255_000, NORTH = 40_000;

/** What grows wild on dry, open ground: by region. */
function wild(x: number, y: number): Mix {
  const dry = dryness(x, y);
  if (y < ALGARVE) return [["evergreen", 5], ["heath", 3], ["broom", 0.7], ["stalks", 1.6]];
  if (y > NORTH) return dry > 0.45 ? [["broom", 5], ["heath", 3], ["evergreen", 1.4], ["bramble", 0.8], ["stalks", 1.4]] : [["bramble", 4], ["broom", 4], ["heath", 1.4], ["evergreen", 0.8], ["stalks", 1]];
  return dry > 0.75 ? [["heath", 5], ["broom", 1.5], ["evergreen", 1.6], ["bramble", 0.5], ["stalks", 1.8]] : [["broom", 3], ["heath", 3], ["bramble", 2], ["evergreen", 1.6], ["stalks", 1.4]];
}
/** Trees of a region where no map tells which. */
function native(x: number, y: number): Mix {
  if (y < ALGARVE) return [["holm", 3], ["olive", 3], ["umbrella", 1.5], ["cork", 1]];
  if (y > NORTH) return dryness(x, y) > 0.45 ? [["cork", 2], ["holm", 1.4], ["broadleaf", 2], ["maritime", 1.5], ["olive", 1]] : [["broadleaf", 3], ["maritime", 2], ["eucalyptus", 2], ["riverside", 1]];
  return dryness(x, y) > 0.75 ? [["cork", 4], ["holm", 3], ["olive", 1]] : [["maritime", 2], ["cork", 2], ["broadleaf", 2], ["eucalyptus", 1.5], ["umbrella", 1]];
}
/** In gardens and streets. */
const garden = (x: number, y: number): Mix => [["broadleaf", 4], ["citrus", 1.6], ["fruit", 1.2], ["olive", 1.2], ["umbrella", 1], ["cypress", 0.8], ["riverside", 1], ["palm", y < NORTH || dryness(x, y) < 0.05 ? 1 : 0.4]];
/** By fresh water. */
const wet = (x: number, y: number): Mix => (y < ALGARVE ? [["cane", 5], ["riverside", 1.2]] : [["riverside", 6], ["poplar", 0.6], ["cane", dryness(x, y) > 0.3 ? 1.6 : 0.8], ["bramble", 1.4]]);

/** Between fields: of the region, and in the green north what likes it wet. */
const hedges = (x: number, y: number): Mix => [...native(x, y), ...(dryness(x, y) < 0.35 ? [["riverside", 3], ["poplar", 0.5]] as Mix : [])];

/** What stands on each kind of land. */
function standsOn(use: Use | "", cover: string, x: number, y: number): Stand[] {
  const w = wild(x, y), n = native(x, y);
  switch (use) {
    case "e": return [wood(26, ["eucalyptus", 1]), under(60, ...w)];
    case "b": return [wood(34, ["maritime", 12], ["cork", 0.5]), under(38, ...w)];
    case "u": return [wood(62, ["umbrella", 14], ["cork", 1]), under(110, ...w)];
    case "s": return [wood(78, ["cork", 9], ["umbrella", 0.4]), under(75, ...w)];
    case "h": return [wood(80, ["holm", 9], ["cork", 0.7]), under(85, ...w)];
    case "q": case "k": return [wood(46, ["broadleaf", 8], ["cork", y < NORTH ? 2 : 0.4], ["maritime", 0.5]), under(60, ...w)];
    case "a": return [wood(24, ["acacia", 9], ["eucalyptus", 0.6]), under(80, ...w)];
    case "l": return [wood(40, ["riverside", 5], ["broadleaf", 4], ["poplar", 0.35]), under(50, ["bramble", 3], ...w)];
    case "x": return [wood(36, ["cypress", 3], ["maritime", 3]), under(80, ...w)];
    case "S": return [spread(330, ["cork", 1]), under(700, ...w)];
    case "H": return [spread(360, ["holm", 9], ["cork", 0.8]), under(800, ...w)];
    case "Q": return [spread(340, ["broadleaf", 1]), under(500, ...w)];
    case "U": return [spread(300, ["umbrella", 1]), under(600, ...w)];
    case "o": return [grove(74, ["olive", 1])];
    case "f": return [y < ALGARVE ? grove(24, ["citrus", 1]) : grove(22, ["fruit", 9], ["citrus", y < -90_000 ? 3 : 0.4])];
    case "v": return [];
    case "t": return [{ of: n, each: 210, open: 0.12, treed: 1 }, under(17, ...w)];
    case "d": return [under(60, ["heath", 3], ["evergreen", 1])];
    case "g": case "r": return [{ of: [["reed", 1]], each: 14, open: use === "g" ? 0.7 : 0.05, treed: 1 }];
    case "m": return [{ of: [...garden(x, y).filter(([k]) => k !== "palm" && k !== "umbrella"), ["poplar", 0.15]], each: 260, open: 0.42, treed: 1 }, under(900, ...w)];
    case "y": return [{ of: garden(x, y), each: 130, open: 0.35, treed: 1 }];
    case "p": return [{ of: hedges(x, y), each: 150, open: 0.035, treed: 1 }, under(900, ...w)];
    case "c": return [{ of: hedges(x, y), each: 120, open: 0.004, treed: 1 }];
    default:
      if (cover === "orchard") return [y < ALGARVE ? grove(24, ["citrus", 1]) : dryness(x, y) > 0.4 ? grove(60, ["olive", 1]) : grove(24, ["fruit", 1])];
      if (cover === "scrub") return [under(26, ...w)];
      return [{ of: garden(x, y), each: 90, open: 0.03, treed: 1 }, { of: w, each: 160, open: 0.12, treed: 1 }];
  }
}

/** Metres from the path to which trees and shrubs are drawn at all, and rows of vines; and from where on fewer stand for all. */
export const GREEN_M = 900;
const LOW_M = 230, VINES_M = 210, THINNED_M = 170;
/** m² for each length of a row of vines. */
const VINE_EACH = 4.4;
/** Room that a crown leaves beside a track for a train and its wires, and a low plant, from the middle of it (m). */
const CLEAR_M = 4.8, LOW_CLEAR_M = 3.3;
/** Up to here from a track that runs along a river its trees are kept few and low (m): from most of those lines the water is seen. */
const CUT_M = 34;
/** How wide the strip beside a track is that nobody farms, and m² for each shrub on it. */
const VERGE_M = [4.2, 15], VERGE_EACH = 2.4;
/** Of what comes up there, so much is young trees, this high (m). */
const YOUNG = 0.07, YOUNG_M = [1.1, 3.2];

/** Smooth noise from 0 to 1 over cells of a metre, the same whoever asks. */
function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const at = (a: number, b: number) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

export class Growth {
  private readonly places: number[] = [];
  private readonly looks: number[] = [];
  private readonly crowns: number[] = [];
  private readonly soil: Soil;
  private readonly rnd: () => number;

  constructor(soil: Soil, rnd: () => number) { this.soil = soil; this.rnd = rnd; }

  private pick(of: Mix): Plant {
    let left = this.rnd() * of.reduce((sum, [, n]) => sum + n, 0);
    for (const [kind, n] of of) if ((left -= n) < 0) return kind;
    return of[0][0];
  }

  /** Puts a plant in, unless something is in its way. `size` is of the height its kind has, or metres if it is said how high it is. */
  put(kind: Plant, x: number, y: number, size: number, highM = 0, turn = this.rnd() * 2 * Math.PI): boolean {
    const { soil, rnd } = this, { shapes, high: [least, most], crown: [wide, at], low } = LOOKS[kind];
    if (x < soil.x || y < soil.y || x >= soil.x + soil.sizeM || y >= soil.y + soil.sizeM) return false;
    const d = soil.far(x, y) < 45 ? Math.min(soil.apart(x, y), 1e3) : 1e3;
    let h = highM || (least + rnd() * (most - least)) * size;
    if (d < 1e3) {
      const room = (d - (low ? LOW_CLEAR_M : CLEAR_M)) / wide;
      if (room < h) h = room;
      // Trees by the track are cut back, or felled.
      if (h < (highM ? 0.5 * highM : least * (low ? 0.45 : 0.62))) return false;
      if (!low) {
        const e = 1.5, climb = Math.hypot(soil.height(x + e, y) - soil.height(x - e, y), soil.height(x, y + e) - soil.height(x, y - e)) / (2 * e);
        if (climb > 0.95) return false;
      }
    }
    const z = soil.height(x, y) - soil.at.z - (low ? 0.06 : 0.15);
    this.places.push(x - soil.at.x, z, soil.at.y - y, h);
    this.looks.push(FIRST[kind] + Math.floor(rnd() * shapes), TURN(turn), 256 * rnd(), 256 * rnd());
    if (!low && soil.far(x, y) < 190) { const r = h * wide * 0.86; this.crowns.push(r, 0, 0, 0, 0, 1, 0, 0, 0, 0, r, 0, x - soil.at.x, z + h * at, soil.at.y - y, 1); }
    return true;
  }

  /** What the maps have growing in the tile, and what comes up beside the track. */
  sow(): void {
    const { soil } = this, { x: x0, y: y0, sizeM } = soil, STEP = 12.5, kinds = new Map<string, { use: Use | ""; cover: string; x: number; y: number }>();
    for (let v = STEP / 2; v < sizeM; v += STEP) for (let u = STEP / 2; u < sizeM; u += STEP) {
      const use = (USE_LIST[soil.use(x0 + u, y0 + v) - 1] ?? "") as Use | "", cover = soil.cover(x0 + u, y0 + v), key = use || `-${cover}`;
      if (cover !== "bare" && !kinds.has(key)) kinds.set(key, { use, cover, x: x0 + u, y: y0 + v });
    }
    for (const { use, cover, x, y } of kinds.values()) {
      const same = (u: number, v: number, here: string) => (use ? USE_LIST[soil.use(u, v) - 1] === use : !soil.use(u, v) && here === cover);
      if (use === "v" || (!use && cover === "vineyard")) this.vines((u, v) => same(u, v, soil.cover(u, v)));
      for (const stand of standsOn(use, cover, x, y)) this.stand(stand, same);
    }
    // Mapped as vineyard, whatever the other map has there.
    if (kinds.size) this.vines((u, v) => soil.cover(u, v) === "vineyard" && USE_LIST[soil.use(u, v) - 1] !== "v" && soil.use(u, v) > 0);
    this.verge();
  }

  private stand({ of, each, open, treed, rows }: Stand, same: (x: number, y: number, cover: string) => boolean): void {
    const { soil, rnd } = this, { x: x0, y: y0, sizeM } = soil, step = Math.sqrt(each), low = of.every(([k]) => LOOKS[k].low), loose = rows ? 0.22 : 0.95, most = low ? LOW_M : GREEN_M;
    for (let j = Math.floor(y0 / step); j <= (y0 + sizeM) / step; j++) for (let i = Math.floor(x0 / step); i <= (x0 + sizeM) / step; i++) {
      const x = (i + 0.5 + (rnd() - 0.5) * loose) * step, y = (j + 0.5 + (rnd() - 0.5) * loose) * step;
      if (x < x0 || y < y0 || x >= x0 + sizeM || y >= y0 + sizeM) continue;
      const d = soil.far(x, y);
      if (d > most) continue;
      const cover = soil.cover(x, y);
      if (cover === "bare" || !same(x, y, cover) || (cover === "vineyard" && !low)) continue;
      // Clearings and thickets.
      const share = (cover === "wood" ? treed : cover === "scrub" ? (open + treed) / 2 : open) * (rows ? 1 : 0.55 + 0.9 * noise(x / 33, y / 33));
      const kept = d < THINNED_M ? 1 : low ? 1 - (d - THINNED_M) / (LOW_M - THINNED_M) : Math.max(0.16, 1 - (d - THINNED_M) / 380);
      if (rnd() > share * kept) continue;
      const bank = soil.into(x, y) > -14 && !rows, cut = bank && d < CUT_M;
      if (cut && rnd() > 0.4) continue;
      this.put(this.pick(bank ? wet(x, y) : of), x, y, (cut ? 0.7 : 1 + 0.25 * (1 - kept)) * (0.82 + 0.36 * noise(x / 60 + 40, y / 60)));
    }
  }

  private vines(here: (x: number, y: number) => boolean): void {
    const { soil, rnd } = this, step = Math.sqrt(VINE_EACH), n = Math.floor(soil.sizeM / step);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const x = soil.x + (c + 0.5 + (rnd() - 0.5) * 0.2) * step, y = soil.y + (r + 0.5 + (rnd() - 0.5) * 0.2) * step, d = soil.far(x, y);
      if (d > VINES_M || (d > 130 && rnd() > 0.6) || !here(x, y) || soil.cover(x, y) === "bare") continue;
      const row = soil.row(x, y);
      if (row && here(row.x, row.y) && (d > 45 || soil.apart(row.x, row.y) > 6.5)) this.put("vine", row.x, row.y, 1, 0, row.turn + (rnd() < 0.5 ? Math.PI : 0));
    }
  }

  /** Shrubs beside the track, in thickets that are high in the middle and have grass between them. */
  private verge(): void {
    const { soil, rnd } = this, step = Math.sqrt(VERGE_EACH), n = Math.floor(soil.sizeM / step);
    const of = wild(soil.x, soil.y), trees = native(soil.x, soil.y), damp: Mix = [["bramble", 4], ["cane", 1.6], ["riverside", 0.25]];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const x = soil.x + (c + rnd()) * step, y = soil.y + (r + rnd()) * step;
      if (soil.far(x, y) > 32) continue;
      const d = soil.apart(x, y);
      if (d < VERGE_M[0] || d > VERGE_M[1] || soil.cover(x, y) === "bare") continue;
      const thick = noise(x / 27, y / 27) * 0.65 + noise(x / 8, y / 8) * 0.35, town = soil.inTown(x, y);
      const deep = (thick - (town ? 0.68 : 0.575)) / 0.2;
      if (deep < 0 || rnd() > 0.16 + 0.75 * deep) continue;
      const wetter = noise(x / 150 + 9, y / 150) > 0.8 || soil.into(x, y) > -10;
      if (rnd() < YOUNG) this.put(this.pick(trees), x, y, 1, YOUNG_M[0] + rnd() * (YOUNG_M[1] - YOUNG_M[0]));
      else this.put(this.pick(wetter ? damp : of), x, y, (0.42 + 0.62 * Math.min(1, deep)) * (0.7 + 0.6 * rnd()));
    }
  }

  done(): Grown | null {
    return this.places.length ? { places: new Float32Array(this.places), looks: new Uint8Array(this.looks), crowns: new Float32Array(this.crowns) } : null;
  }

  /** The kind that a single tree on the map is, by what is known of its leaves. */
  single(leaf: string, x: number, y: number): Plant {
    if (leaf === "palm") return "palm";
    if (leaf === "needles") return this.pick(this.soil.y > NORTH ? [["maritime", 2], ["cypress", 1], ["umbrella", 1]] : [["umbrella", 3], ["cypress", 1.4], ["maritime", 0.6]]);
    return this.pick(this.soil.inTown(x, y) ? garden(x, y).filter(([k]) => k !== "palm") : native(x, y));
  }
}
