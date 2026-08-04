// ─────────────────────────────────────────────────────────────────────────
//  Telemetry provenance — can this series be reproduced from its input?
//
//  telemetry.json is GENERATED and never hand-edited (ensen#9 D3), which is only
//  a safe rule if regenerating it is a command rather than folklore. So each
//  Route's `source` block states its own recipe, and tools/telemetry_emit.py
//  replays it: the acceptance gate is that the replay reproduces the committed
//  bytes EXACTLY, so a changed emitter is a test failure instead of a silent
//  distance shift under the ADR-0009 scoring.
//
//  Two of the four Routes cannot meet that, and say so in their own data rather
//  than being papered over with a manufactured input (ensen#9 acceptance 8,
//  scoped 2026-08-04): campolide-alverca's series was hand re-anchored ×0.93872
//  AFTER the CV pipeline ran, and minami-otari-itoigawa's OCR input was never
//  committed. What this asserts for those two is that they are honest about it —
//  and the writer refuses them, so nobody regenerates a different series by
//  accident.
// ─────────────────────────────────────────────────────────────────────────

import { test } from "vitest";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { loadTelemetry, must, ROOT } from "./helpers.ts";

const ROUTE_IDS = fs.readdirSync(path.join(ROOT, "routes"), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => d.name).sort();

const VENV_PY = path.join(ROOT, "venv/bin/python");
const hasVenv = fs.existsSync(VENV_PY);

for (const id of ROUTE_IDS) {
  test(`${id}: the generated series says how it was produced`, () => {
    const src = loadTelemetry(id).source;
    assert.ok(src, "telemetry.json carries a source block");
    if (src.regenerable) {
      const name = must(src.csv, "the CSV a regenerable Route is built from");
      const column = must(src.column, "the speed column");
      const csv = path.join(ROOT, "routes", id, name);
      assert.ok(fs.existsSync(csv), `${name} is committed next to it`);
      const header = fs.readFileSync(csv, "utf8").split("\n", 1)[0].split(",");
      assert.ok(header.includes(column), `the CSV has a ${column} column`);
      assert.ok(header.includes("t_s"), "the CSV carries source time");
    } else {
      // A frozen series must name what is missing. "not regenerable" on its own
      // is the same as saying nothing.
      assert.match(src.note, /NOT regenerable/,
        "a frozen series states plainly that it cannot be regenerated");
      assert.ok(src.note.length > 120, "and says what is missing, not just that something is");
    }
  });
}

test.skipIf(!hasVenv)("every regenerable Route reproduces its committed telemetry byte-for-byte", () => {
  // The writer is Python because the measurement tools are (they need OpenCV and
  // Tesseract), so this shells out rather than reimplementing the transform —
  // a second implementation here would pass while the real writer drifted, which
  // is the exact failure ensen#9 step 1 deleted from the suite.
  const out = execFileSync(VENV_PY, ["tools/telemetry_emit.py", "check"], {
    cwd: ROOT, encoding: "utf8",
  });
  assert.match(out, /0 differ$/m, out);
  const reproduced = [...out.matchAll(/^ok\s+(\S+)/gm)].map((m) => m[1]);
  const frozen = [...out.matchAll(/^frozen\s+(\S+)/gm)].map((m) => m[1]);
  assert.deepEqual([...reproduced, ...frozen].sort(), ROUTE_IDS,
    "every Route is either reproduced or explicitly frozen — none silently skipped");

  // Pin the scope so it cannot quietly shrink: if a Route drops off the
  // reproduced list, that is a regression even though `check` would still say
  // "0 differ" by skipping it as frozen.
  assert.deepEqual(reproduced, ["alcantara-castanheira", "st-moritz-tirano"]);
});

test.skipIf(!hasVenv)("the writer refuses a Route whose input is not in the repo", () => {
  let refused = null;
  try {
    execFileSync(VENV_PY, ["tools/telemetry_emit.py", "write", "campolide-alverca"], {
      cwd: ROOT, encoding: "utf8", stdio: "pipe",
    });
  } catch (e) {
    const failure = e as { stdout?: string; stderr?: string };
    refused = `${failure.stdout ?? ""}${failure.stderr ?? ""}`;
  }
  assert.ok(refused, "writing a frozen Route exits non-zero");
  assert.match(refused, /refusing to write campolide-alverca/);
});
