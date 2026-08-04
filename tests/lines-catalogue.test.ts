// ─────────────────────────────────────────────────────────────────────────
//  The Lines catalogue — the shell's IA, now data (ensen#9 D8).
//
//  lines.yaml authors four fields; everything else the shell shows about a
//  corridor is DERIVED from the mapFrom Route's meta.json. So the thing worth
//  testing is not the four fields (the schema has those) — it is that the
//  derivation lands: every line must actually be able to produce a country, a
//  region, its railway's line names and a drawable corridor, or the detail pane
//  paints "undefined" and the globe silently drops the line.
// ─────────────────────────────────────────────────────────────────────────

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { lineFacets, lineCoords } from "../src/content/lines-catalogue.ts";
import { validate } from "../tools/schema-validate.ts";
import { loadLines, loadMeta, ROOT } from "./helpers.ts";

const LINES = loadLines();

test("the catalogue validates against the schema", () => {
  assert.deepEqual(validate("lines", { lines: LINES }), []);
});

test("every line offers at least one service, and lists its superset first-class", () => {
  assert.ok(LINES.length >= 1, "the shell needs a line to list");
  for (const L of LINES) {
    assert.ok(L.services.length >= 1, `${L.id} offers a service`);
    assert.ok(L.services.includes(L.mapFrom), `${L.id}: mapFrom is one of its own services`);
  }
});

for (const L of LINES) {
  test(`${L.id}: country, region and line names derive from the superset Route`, () => {
    const { country, region, lineNames } = lineFacets(loadMeta(L.mapFrom));
    assert.ok(country, "a country to head the list entry with");
    assert.ok(region, "a region for the detail subtitle");
    assert.ok(lineNames.length >= 1, "at least one railway line name");
  });

  test(`${L.id}: the corridor is drawable from the superset Route's stop table`, () => {
    const coords = lineCoords(loadMeta(L.mapFrom));
    // Two points are the minimum for a traced line — below that the globe drops
    // the entry and the 2D map returns "". The join this replaced was by DISPLAY
    // NAME, which is exactly how a corridor lost stations without anyone noticing.
    assert.ok(coords.length >= 2, `${L.mapFrom} carries ${coords.length} station coordinates`);
    assert.equal(coords.length, loadMeta(L.mapFrom).stations.length,
      "every station on the superset Route carries lat/lon");
    for (const [lat, lon] of coords) {
      assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90, `latitude ${lat}`);
      assert.ok(Number.isFinite(lon) && lon >= -180 && lon <= 180, `longitude ${lon}`);
    }
  });
}

// Every Route package must be reachable from the shell, or it is content nobody
// can play: there is no other route into route.html than a service card.
test("every Route package under routes/ is offered by some line", () => {
  const offered = new Set(LINES.flatMap((L) => L.services));
  const packages = fs.readdirSync(path.join(ROOT, "routes"), { withFileTypes: true })
    .filter((d) => d.isDirectory()).map((d) => d.name);
  assert.ok(packages.length >= 1, "there are Route packages on disk");
  for (const id of packages) {
    assert.ok(offered.has(id), `${id} is offered by a line (else it is unreachable in the shell)`);
  }
});
