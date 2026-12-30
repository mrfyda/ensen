// PLANT KINDS — the trees and shrubs that can be told apart from a train in Portugal: how
// tall each grows, how wide, and which shapes (plant-shapes.ts) it is drawn with.
//
// ASSUMED: their sizes. Pure.

export const PLANTS = [
  "eucalyptus", "maritime", "umbrella", "cork", "holm", "olive", "citrus", "fruit", "broadleaf", "riverside", "poplar", "acacia", "cypress", "palm",
  "cane", "broom", "heath", "bramble", "evergreen", "stalks", "reed", "vine",
  "grass", "straw", "herbs",
] as const;
export type Plant = (typeof PLANTS)[number];

interface Look {
  /** So many shapes. */
  shapes: number;
  /** Metres, least and most. */
  high: [number, number];
  /** From its trunk to the edge of its crown, and up to where that is widest, as shares of its height. */
  crown: [number, number];
  /** Low: drawn with fewer leaves, and its real shape only quite near. */
  low?: true;
}

export const LOOKS: Record<Plant, Look> = {
  eucalyptus: { shapes: 3, high: [13, 25], crown: [0.22, 0.7] },
  maritime: { shapes: 3, high: [10, 19], crown: [0.24, 0.8] },
  umbrella: { shapes: 2, high: [7, 13], crown: [0.55, 0.8] },
  cork: { shapes: 3, high: [6, 10.5], crown: [0.52, 0.68] },
  holm: { shapes: 2, high: [5, 8], crown: [0.5, 0.6] },
  olive: { shapes: 3, high: [3.2, 5.6], crown: [0.52, 0.62] },
  citrus: { shapes: 1, high: [2.4, 3.5], crown: [0.48, 0.5] },
  fruit: { shapes: 1, high: [2.6, 4], crown: [0.5, 0.65] },
  broadleaf: { shapes: 2, high: [7, 14], crown: [0.4, 0.62] },
  riverside: { shapes: 2, high: [5, 11], crown: [0.36, 0.6] },
  poplar: { shapes: 1, high: [13, 22], crown: [0.13, 0.55] },
  acacia: { shapes: 1, high: [5, 9], crown: [0.42, 0.65] },
  cypress: { shapes: 1, high: [7, 13], crown: [0.13, 0.4] },
  palm: { shapes: 1, high: [6, 12], crown: [0.32, 0.88] },
  cane: { shapes: 1, high: [2.6, 4.6], crown: [0.45, 0.6], low: true },
  broom: { shapes: 2, high: [0.9, 2.3], crown: [0.6, 0.5], low: true },
  heath: { shapes: 1, high: [0.5, 1.3], crown: [0.75, 0.5], low: true },
  bramble: { shapes: 2, high: [0.7, 1.9], crown: [0.95, 0.4], low: true },
  evergreen: { shapes: 2, high: [0.9, 3], crown: [0.6, 0.5], low: true },
  stalks: { shapes: 1, high: [0.8, 1.9], crown: [0.35, 0.5], low: true },
  reed: { shapes: 1, high: [0.9, 2.2], crown: [0.45, 0.5], low: true },
  grass: { shapes: 2, high: [0.14, 0.42], crown: [0.8, 0.5], low: true },
  straw: { shapes: 1, high: [0.25, 0.7], crown: [0.8, 0.5], low: true },
  herbs: { shapes: 1, high: [0.1, 0.32], crown: [0.8, 0.5], low: true },
  vine: { shapes: 2, high: [1.15, 1.4], crown: [0.9, 0.7], low: true },
};

/** The first shape of each kind, and how many there are of all. */
export const FIRST = {} as Record<Plant, number>;
export let SHAPES = 0;
for (const kind of PLANTS) { FIRST[kind] = SHAPES; SHAPES += LOOKS[kind].shapes; }

/** Which plant a shape is one of. */
export const kindOf = (shape: number): Plant => PLANTS.findLast((kind) => FIRST[kind] <= shape)!;

/** Vines come length by length, and for whoever is further off than this (m) as so many lengths in one, which have this for their width below. */
export const ROWS_FROM_M = 95, ROW_OF = 4, ROW = 255;

/** How each plant is told to the graphics card, a byte each: its shape, its heading, how light and how wide it is. */
export const TURN = (heading: number) => Math.round((heading / (2 * Math.PI)) * 256) & 255;
