// Whose photographs the pictures of assets/surfaces/ were made from (tools/surfaces.py).

import CREDITS from "../../assets/surfaces/credits.json";

/** Lennart Demes is L. Demes: the names in full are in credits.json, and this has to fit a line. */
const short = (name: string) => name.replace(/^(\S)\S*/, "$1.");
const sites = [...Map.groupBy(CREDITS, (c) => c.site)].map(([site, all]) => `${[...new Set(all.flatMap((c) => c.by))].map(short).join(", ")} (${site})`);
export const SURFACE_CREDIT = `Track and platforms: ${sites.join("; ")}, ${[...new Set(CREDITS.map((c) => c.licence))].join(", ")}`;
