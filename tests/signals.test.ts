// The signals of the national network: the Python that places them, and the file it wrote.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { test } from "vitest";
import assert from "node:assert/strict";

import type { NetworkPaths, NetworkSignals } from "../schemas/types.js";

const ROOT = path.join(import.meta.dirname, "..");
const python = (...args: string[]) => spawnSync("python3", args, { cwd: ROOT, encoding: "utf8" });
const ready = python("-c", "import numpy").status === 0;
const read = (file: string) => fs.readFileSync(path.join(ROOT, "network", file), "utf8");

test.skipIf(!ready)("the signals are placed by the rules on a made-up line", () => {
  const r = python("-m", "unittest", "tests/test_signals.py");
  assert.equal(r.status, 0, r.stderr);
});

test.skipIf(!ready)("network/signals.json is what tools/signals.py makes of the network", { timeout: 60_000 }, () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "signals-")), r = python("tools/signals.py", "--out", out);
  assert.equal(r.status, 0, r.stderr);
  for (const file of ["signals.json", "signals.txt"]) assert.ok(fs.readFileSync(path.join(out, file), "utf8") === read(file), `${file} is out of date`);
  fs.rmSync(out, { recursive: true });
});

test("every path runs over track the signals file knows, and meets a signal", () => {
  const { sections, signals }: NetworkSignals = JSON.parse(read("signals.json")), { paths }: NetworkPaths = JSON.parse(read("paths.json"));
  const known = new Set(sections.map((s) => s.id)), facing = new Set(signals.map((g) => g.section * g.facing));
  for (const p of paths) for (const r of p.runs) {
    assert.deepEqual(r.sections.filter((i) => !known.has(Math.abs(i))), [], p.id);
    assert.ok(r.sections.some((i) => facing.has(i)), p.id);
  }
});
