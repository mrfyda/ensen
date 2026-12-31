// The national network's builder is Python (tools/network*.py); this puts its own tests in the suite.

import { spawnSync } from "node:child_process";
import path from "node:path";

import { test } from "vitest";
import assert from "node:assert/strict";

const ROOT = path.join(import.meta.dirname, "..");
const ready = spawnSync("python3", ["-c", "import numpy"]).status === 0;

test.skipIf(!ready)("a track that passes over another leaves room for a train, and no way is too steep for it", () => {
  const r = spawnSync("python3", ["tools/network_clearance.py", "check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout.slice(0, 500) + r.stderr);
}, 60_000);

test.skipIf(!ready)("the network builder works on made-up track", () => {
  const r = spawnSync("python3", ["-m", "unittest", "tests/test_network.py"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});

test.skipIf(!ready)("Japan's survey is read right, and its map made ready", () => {
  const r = spawnSync("python3", ["-m", "unittest", "tests/test_japan.py"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});
