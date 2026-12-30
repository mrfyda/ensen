// ─────────────────────────────────────────────────────────────────────────
//  LINES CATALOGUE — the filmed Routes, by the corridor they run on (lines.yaml), in the
//  order Cab rides shows them.
// ─────────────────────────────────────────────────────────────────────────

import { parse as parseYaml } from "yaml";

import { assertContent, linesProblems } from "./content-invariants.ts";

import type { LinesCatalogue } from "../../schemas/types.js";

export type Line = LinesCatalogue["lines"][number];

const CATALOGUE = "lines.yaml";

export async function loadLines(): Promise<Line[]> {
  const resp = await fetch(CATALOGUE);
  if (!resp.ok) throw new Error(`lines catalogue: ${CATALOGUE} → HTTP ${resp.status}`);
  const data = parseYaml(await resp.text());
  assertContent(CATALOGUE, linesProblems(data));
  return data.lines;
}
