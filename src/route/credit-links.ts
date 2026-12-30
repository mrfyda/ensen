// CREDIT LINKS: whose data is seen, on the page, with links to the terms.

import type { RouteMeta } from "../../schemas/types.js";

const TERMS: Record<string, string> = {
  "OpenStreetMap contributors": "https://www.openstreetmap.org/copyright", "ODbL 1.0": "https://opendatacommons.org/licenses/odbl/1-0/", "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC0 1.0": "https://creativecommons.org/publicdomain/zero/1.0/", "ambientCG": "https://ambientcg.com/", "Poly Haven": "https://polyhaven.com/",
};

export const linked = (text: string): (Node | string)[] => text.split(new RegExp(`(${Object.keys(TERMS).join("|")})`)).map((part) => (TERMS[part] ? Object.assign(document.createElement("a"), { href: TERMS[part], target: "_blank", rel: "noopener", textContent: part }) : part));

/** One line in the corner that leads to all of them is enough: https://osmfoundation.org/wiki/Licence/Attribution_Guidelines */
export const inShort = (credits: string[]) => (credits.some((c) => c.includes("OpenStreetMap")) ? "© OpenStreetMap and others" : "Credits");

/** What follows the name is ours, about its permission. */
export const filmCredit = ({ source }: RouteMeta) => `Film: ${source.attribution.split(" — ")[0]}`;
