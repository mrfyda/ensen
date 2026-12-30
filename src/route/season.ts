// SEASON — what the time of year makes of the land: which season a day is in, how dry a
// part of the country gets, and the colours of bare ground, grass and fields.
//
// ASSUMED, all of it: a season begins with a month, and every year is like any other.

export type Season = "winter" | "spring" | "summer" | "autumn";

const BY_MONTH: Season[] = ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "summer", "autumn", "autumn", "winter"];
/** Of a day as 2026-12-28. */
export const seasonOf = (day: string | undefined): Season => BY_MONTH[Number(day?.slice(5, 7) ?? 1) - 1] ?? "winter";

/** How parched land gets in summer, by its place on the network's grid (m): 0 on the coast of the Minho, 1 in the Alentejo, and the upper Douro in between. */
export function dryness(x: number, y: number): number {
  const south = (60_000 - y) / 150_000, inland = 0.92 * Math.min(1, Math.max(0, (x - 8_000) / 42_000));
  return Math.max(0, Math.min(1, Math.max(south, 0) + inland));
}

/** Of each kind of land, where it stays green and where it dries, before grass or stones are drawn into it. */
const COLOURS: Record<Season, Record<string, [string, string]>> = {
  winter: {
    open: ["#717a45", "#7c7d4a"], grass: ["#6b7a40", "#7a8046"], farmland: ["#777248", "#867651"], vineyard: ["#7a744c", "#807553"], orchard: ["#6f7a42", "#7c7b48"], olives: ["#757a42", "#84804c"],
    scrub: ["#5a5d3a", "#626040"], wood: ["#4f5234", "#605a3e"], pines: ["#5c543c", "#675c44"], marsh: ["#7c7449", "#80764c"],
  },
  spring: {
    open: ["#71803e", "#7f8644"], grass: ["#6b8238", "#7c8a3e"], farmland: ["#6f7e3b", "#848641"], vineyard: ["#76793e", "#82774b"], orchard: ["#6f803a", "#808440"], olives: ["#77803b", "#898646"],
    scrub: ["#64703b", "#6f6d42"], wood: ["#4e5a33", "#615f3c"], pines: ["#5a5637", "#69603f"], marsh: ["#6c7a3e", "#768044"],
  },
  summer: {
    open: ["#7c7c48", "#9c8957"], grass: ["#787c44", "#a08c58"], farmland: ["#807c48", "#a8925b"], vineyard: ["#7d7646", "#937f59"], orchard: ["#777c45", "#947f51"], olives: ["#847d4c", "#9a8355"],
    scrub: ["#646740", "#7a6c49"], wood: ["#505330", "#746849"], pines: ["#605539", "#7a6849"], marsh: ["#6d7a40", "#7c7c4a"],
  },
  autumn: {
    open: ["#777843", "#968557"], grass: ["#727840", "#978756"], farmland: ["#7c7048", "#957f59"], vineyard: ["#7f7043", "#8a7350"], orchard: ["#75773f", "#8d7f52"], olives: ["#7e7a45", "#958557"],
    scrub: ["#63623d", "#736747"], wood: ["#594f33", "#6b5f42"], pines: ["#5f5238", "#735f43"], marsh: ["#7c7547", "#85794d"],
  },
};
const ALWAYS: Record<string, string> = { sand: "#cbbb95", rock: "#8f897c" };

/** The land's colour at a place under a kind of cover, or of land that the map says nothing about. */
export function landColour(kind: string, season: Season, x: number, y: number): string {
  if (ALWAYS[kind]) return ALWAYS[kind];
  const [green, dry] = COLOURS[season][kind] ?? COLOURS[season].open, f = dryness(x, y), at = (c: string, k: number) => parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16);
  return `rgb(${[0, 1, 2].map((k) => Math.round(at(green, k) * (1 - f) + at(dry, k) * f)).join()})`;
}

/** What is in the fields at each time of the year: shoots, straw or stubble, and ploughed earth, as shares. */
const SOWN: Record<Season, [number, number]> = { winter: [0.45, 0.6], spring: [0.72, 0.8], summer: [0.22, 0.95], autumn: [0.2, 0.55] };
/** Always the same number from 0 to 1 for the same two. */
function chance(a: number, b: number): number {
  let h = Math.imul(Math.round(a), 374761393) ^ Math.imul(b, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** What is in a field: 1 for shoots, 2 for straw or stubble, 3 where it is ploughed. */
export function sownIn(seed: number, season: Season): 1 | 2 | 3 { const [shoots, straw] = SOWN[season], h = chance(seed, 3); return h < shoots ? 1 : h > straw ? 3 : 2; }

const hsl = (h: number, s: number, l: number) => `rgb(${[0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(2.55 * (l - (s * Math.min(l, 100 - l) / 100) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }).join()})`;
/** No two fields are quite the same colour, and one is always the same. */
export function fieldColour(seed: number, season: Season, x: number, y: number): string {
  const [f, g] = [chance(seed, 10), chance(seed, 7)], sown = sownIn(seed, season);
  if (sown === 1) return hsl(66 + f * 13, 21 + g * 9, 35 + f * 7);
  if (sown === 3) return hsl(28 + f * 8, 20 + g * 9, 35 + g * 8);
  return season === "summer" ? hsl(42 + f * 5, 28 + g * 11, 46 + f * 8) : landColour("farmland", season, x, y);
}

/** How wide a plot of vines is that only the land-use map has (m): a whole number of them in a tile. ASSUMED. */
export const PLOT_M = 125;
/** A plot of vines, each a little lighter or darker than the next. */
export function plotColour(season: Season, x: number, y: number): string {
  const k = Math.floor(x / PLOT_M) * 7919 + Math.floor(y / PLOT_M), light = 0.84 + 0.34 * chance(k, 4), warm = 0.08 * (chance(k, 5) - 0.5);
  return `rgb(${landColour("vineyard", season, x, y).match(/\d+/g)!.map((v, i) => Math.round(Number(v) * light * (1 + [warm, 0, -warm][i]))).join()})`;
}

/** How wide fields are where nobody has mapped them (m), along and across the way that most of them run there. ASSUMED. */
const FIELD_M = [150, 78];
/** The field that a place is in: the nearest of points thrown over the land, as fields run there. */
export function fieldAt(x: number, y: number): { seed: number } {
  const u = (x + 0.45 * y) / FIELD_M[0], v = (y - 0.45 * x) / FIELD_M[1], i = Math.floor(u), j = Math.floor(v);
  let least = Infinity, seed = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const k = (i + a) * 7919 + j + b, d = (i + a + 0.5 + 0.8 * (chance(k, 1) - 0.5) - u) ** 2 + (j + b + 0.5 + 0.8 * (chance(k, 2) - 0.5) - v) ** 2;
    if (d < least) { least = d; seed = k; }
  }
  return { seed };
}
