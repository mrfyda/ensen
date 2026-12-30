// The scenery's builder is Python (tools/scenery*.py); this puts its own tests in the suite, and
// checks what the content rules catch that a schema cannot.
//
// It needs shapely, which not every python3 has: name one that does in SCENERY_PYTHON.

import { spawnSync } from "node:child_process";
import path from "node:path";

import { test } from "vitest";
import assert from "node:assert/strict";

import { sceneryGroundProblems, sceneryThingsProblems } from "../src/content/content-invariants.ts";
import { LandSquare, SIDE } from "../src/route/land.ts";
import { validate } from "../tools/schema-validate.ts";

const ROOT = path.join(import.meta.dirname, "..");
const python = process.env.SCENERY_PYTHON ?? "python3";
const ready = spawnSync(python, ["-c", "import numpy, shapely"]).status === 0;

test.skipIf(!ready)("the scenery builder works on made-up land", () => {
  const r = spawnSync(python, ["-m", "unittest", "tests/test_scenery.py"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}, 60_000);

test("a piece of ground is as many blocks as its tree says", () => {
  const z = Array(4 * 81).fill(0);
  assert.deepEqual(validate("scenery-ground", { id: "0_0", tree: "10000", z }, { id: "0_0" }), []);
  assert.match(sceneryGroundProblems({ id: "0_0", tree: "10000", z: z.slice(1) }).join(), /do not go into 4 blocks/);
  assert.match(sceneryGroundProblems({ id: "0_0", tree: "0", z: z.slice(0, 81), coarse: [1] }).join(), /past the last/);
  assert.match(sceneryGroundProblems({ id: "0_0", tree: "0", z: [] }, { id: "1_0" }).join(), /does not match its file/);
});

test("the lists of a square's things are of one length", () => {
  const house = { corners: [3], x: [0, 90, 0], y: [0, 0, 90], h: [70], kind: [0], from: [2] };
  assert.deepEqual(validate("scenery-things", { id: "0_0", buildings: house }, { id: "0_0" }), []);
  assert.match(sceneryThingsProblems({ id: "0_0", buildings: { ...house, h: [70, 80] } } as never).join(), /2 for 1 things/);
  assert.match(sceneryThingsProblems({ id: "0_0", buildings: { ...house, x: [0, 90] } } as never).join(), /2 places for 3 corners/);
  assert.match(sceneryThingsProblems({ id: "0_0", buildings: { ...house, name: [[0, 0]] } } as never).join(), /name that is not there/);
  assert.match(sceneryThingsProblems({ id: "0_0", cover: { corners: [3], rings: [2], x: [0, 90, 0], y: [0, 0, 90], kind: [0] } }).join(), /1 outlines for 2 rings/);
});

test("two blocks of ground agree on the edge between them, however finely each is cut", () => {
  // One quarter is cut in four again, and its heights are of an uneven slope, to the nearest 0.1 m.
  const quarter = [[0, 0], [0, 1], [1, 0], [1, 1]], blocks = [...quarter.map(([r, c]) => ({ x: 25 * c, y: 25 * r, step: 25 / SIDE })), ...quarter.slice(1).map(([r, c]) => ({ x: 50 * c, y: 50 * r, step: 50 / SIDE }))], z: number[] = [];
  let before = 0;
  for (const { x, y, step } of blocks) {
    const tenths = Array.from({ length: (SIDE + 1) ** 2 }, (_, k) => Math.round(1.37 * (x + (k % (SIDE + 1)) * step) + 2.71 * (y + Math.floor(k / (SIDE + 1)) * step)));
    tenths.forEach((v, k) => { const west = k % (SIDE + 1) ? tenths[k - 1] : 0, south = k > SIDE ? tenths[k - SIDE - 1] : 0, both = k % (SIDE + 1) && k > SIDE ? tenths[k - SIDE - 2] : 0; z.push(v - (k ? west + south - both : before)); });
    before = tenths[0];
  }
  const land = new LandSquare({ id: "0_0", tree: "110000000", z }, 100);
  assert.equal(land.blocks.length, 7);
  for (let k = 0; k < 16; k++) {
    const along = (k * 50) / 16, coarse = (a: (v: number) => number) => { const lo = Math.floor(k / 2) * 2, at = (n: number) => a((n * 50) / 16); return at(lo) + ((k - lo) / 2) * (at(lo + 2) - at(lo)); };
    assert.ok(Math.abs(land.at(50, along) - coarse((v) => land.at(50, v))) < 1e-5, `at ${along} m up`);
    assert.ok(Math.abs(land.at(along, 50) - coarse((v) => land.at(v, 50))) < 1e-5, `at ${along} m across`);
  }
});
