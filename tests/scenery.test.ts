// The scenery's builder is Python (tools/scenery*.py); this puts its own tests in the suite, and
// checks what the content rules catch that a schema cannot.
//
// It needs shapely, which not every python3 has: name one that does in SCENERY_PYTHON.

import { spawnSync } from "node:child_process";
import path from "node:path";

import { test } from "vitest";
import assert from "node:assert/strict";

import { sceneryGroundProblems, sceneryThingsProblems } from "../src/content/content-invariants.ts";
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
