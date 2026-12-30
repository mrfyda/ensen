// The filmed Routes by their corridors, as Cab rides lists them (lines.yaml): every Route has
// to be in it, and to say where it runs.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { validate } from "../tools/schema-validate.ts";
import { loadLines, loadMeta, ROOT } from "./helpers.ts";

const LINES = loadLines();

test("the catalogue validates against the schema", () => {
  assert.deepEqual(validate("lines", { lines: LINES }), []);
});

for (const id of LINES.flatMap((L) => L.services)) {
  test(`${id}: says its country and its lines, and where every station is`, () => {
    const { railway, stations } = loadMeta(id);
    assert.ok(railway.country);
    assert.ok(railway.lines.length >= 1);
    assert.ok(stations.length >= 2, "two points are the least for a line on the map");
    for (const { name, lat, lon } of stations) {
      assert.ok(lat != null && lat >= -90 && lat <= 90, `${name}: latitude ${lat}`);
      assert.ok(lon != null && lon >= -180 && lon <= 180, `${name}: longitude ${lon}`);
    }
  });
}

// One that is not is content nobody can play.
test("every Route package under routes/ is offered by some line", () => {
  const offered = new Set(LINES.flatMap((L) => L.services));
  const packages = fs.readdirSync(path.join(ROOT, "routes"), { withFileTypes: true })
    .filter((d) => d.isDirectory()).map((d) => d.name);
  assert.ok(packages.length >= 1, "there are Route packages on disk");
  for (const id of packages) {
    assert.ok(offered.has(id), `${id} is offered by a line`);
  }
});
