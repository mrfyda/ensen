// ─────────────────────────────────────────────────────────────────────────
//  LINES CATALOGUE — the shell's IA, loaded as data (ensen#9 D8).
//
//  lines.yaml carries four fields per line: id, name, services, mapFrom.
//  Everything else the shell shows about a corridor is DERIVED here from the
//  `mapFrom` Route's own meta.json. That asymmetry is the design: a line's NAME
//  is the only thing that is not a property of some Route, so it is the only
//  thing authored twice-over. The table this replaced duplicated the country,
//  the region and the railway's line names — and had drifted on two of the three
//  lines it described. A derived field cannot drift.
// ─────────────────────────────────────────────────────────────────────────

import { parse as parseYaml } from "yaml";

import { assertContent, linesProblems } from "./content-invariants.ts";

import type { LinesCatalogue, RouteMeta } from "../../schemas/types.js";

export type Line = LinesCatalogue["lines"][number];

/** The derived half of a line — every field a property of the mapFrom Route. */
export interface LineFacets {
  country: string;
  region: string;
  lineNames: string[];
}

const CATALOGUE = "lines.yaml";

export async function loadLines(): Promise<Line[]> {
  const resp = await fetch(CATALOGUE);
  if (!resp.ok) throw new Error(`lines catalogue: ${CATALOGUE} → HTTP ${resp.status}`);
  const data = parseYaml(await resp.text());
  assertContent(CATALOGUE, linesProblems(data));
  return data.lines;
}

// The derived half. `meta` is the mapFrom Route's meta.json — the superset
// service, whose station table also draws the corridor.
export function lineFacets(meta: RouteMeta): LineFacets {
  return {
    country: meta.railway.country,
    region: meta.railway.region,
    lineNames: meta.railway.lines ?? [],
  };
}

// The corridor itself: the mapFrom Route's stop table, in route order. The
// coordinates live on the stations now, so this is a plain read — it used to be
// a join on DISPLAY NAME against a table in shell.ts, which silently dropped any
// station whose name was spelled differently in the two places.
export function lineCoords(meta: RouteMeta): [number, number][] {
  return (meta.stations ?? [])
    .filter((s): s is typeof s & { lat: number; lon: number } => s.lat != null && s.lon != null)
    .map((s) => [s.lat, s.lon]);
}
