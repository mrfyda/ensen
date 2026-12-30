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
  const south = (60_000 - y) / 150_000, inland = 0.75 * Math.min(1, Math.max(0, (x - 15_000) / 55_000));
  return Math.max(0, Math.min(1, Math.max(south, 0) + inland));
}

/** Of each kind of land, where it stays green and where it dries, before grass or stones are drawn into it. */
const COLOURS: Record<Season, Record<string, [string, string]>> = {
  winter: {
    open: ["#717a45", "#7c7d4a"], grass: ["#6b7a40", "#7a8046"], farmland: ["#777248", "#867651"], vineyard: ["#6f6d44", "#706649"], orchard: ["#6f7a42", "#7c7b48"], olives: ["#757a42", "#84804c"],
    scrub: ["#62633d", "#6d6546"], wood: ["#4f5234", "#605a3e"], pines: ["#5d5238", "#6b5c40"], marsh: ["#7c7449", "#80764c"],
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
