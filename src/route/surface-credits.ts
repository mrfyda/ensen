// Whose photographs the pictures of assets/surfaces/ and assets/skies/ were made from (tools/surfaces.py, tools/skies.py).

import CLOUDS from "../../assets/skies/credits.json";
import SURFACES from "../../assets/surfaces/credits.json";

/** Lennart Demes is L. Demes: the names in full are in credits.json, and this has to fit a line. */
const short = (name: string) => name.replace(/^(\S)\S*/, "$1.");
const all = (credits: typeof SURFACES) => [...Map.groupBy(credits, (c) => c.site)].map(([site, of]) => `${[...new Set(of.flatMap((c) => c.by))].map(short).join(", ")} (${site})`).join("; ");
export const SURFACE_CREDIT = `Track, platforms, houses and earth: ${all(SURFACES)}; clouds: ${all(CLOUDS)}, ${[...new Set([...SURFACES, ...CLOUDS].map((c) => c.licence))].join(", ")}`;
