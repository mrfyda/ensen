// Whose photographs the pictures of assets/surfaces/ were made from (tools/surfaces.py).

import CREDITS from "../../assets/surfaces/credits.json";

const list = new Intl.ListFormat("en-GB");
export const SURFACE_CREDIT = `Track and platforms: made from photographs by ${list.format([...Map.groupBy(CREDITS, (c) => c.site)].map(([site, all]) => `${[...new Set(all.flatMap((c) => c.by))].join(", ")} (${site})`))}, ${[...new Set(CREDITS.map((c) => c.licence))].join(", ")}`;
