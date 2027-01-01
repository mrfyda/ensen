import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeAll, describe, it } from "vitest";

import { PAPER } from "../src/unit-models/cp-uqe-3500-cab.ts";
import { amiss, gaps, meets, readCab, sizeOf, windowsOpen } from "./cab-sight.ts";
import { skinOf } from "./shell.ts";

import type { Shapes } from "../src/unit-models/gltf.ts";
import type { More, Vec } from "./cab-sight.ts";

const FILE = "assets/models/cp-uqe-3500-cab.glbz", LIGHT = "assets/models/cp-uqe-3500-cab.webp";

/** Whether a line of sight leaves by one of the windows: the windscreen, one in each cheek, one in each door. */
function byWindow([x, y, z]: Vec, [a, b, c]: Vec): boolean {
  const where = (t: number): Vec => [x + a * t, y + b * t, z + c * t];
  const [wx, wy] = where((-0.898 + 0.2333 * (y - 0.12) - z) / (c - 0.2333 * b));
  if (c < 0 && wx > -0.88 && wx < 1.37 && wy > 0.08 && wy < 1.06) return true;
  const side = a < 0 ? -1.12 : 1.61, [, dy, dz] = where((side - x) / a);
  if (dy > -0.09 && dy < 1.0 && (a < 0 ? dz > 0.32 && dz < 0.84 : dz > 0.35 && dz < 0.87)) return true;
  // The cheeks run inwards, 0.2 m in 0.66.
  const lean = a < 0 ? -0.303 : 0.303, t = (side - lean * (z + 0.06) - x) / (a + lean * c), [, cy, cz] = where(t);
  return t > 0 && cy > 0.28 && cy < 0.71 && cz < -0.06 && cz > -0.80;
}

describe("the 3500's cab made in Blender", () => {
  let shapes: Shapes, more: More;
  beforeAll(async () => { ({ shapes, more } = await readCab(fs.readFileSync(FILE))); });

  it("is small, with its light map", () => assert.ok(sizeOf(FILE, LIGHT) < 2.5e6));

  it("has every mesh, hand and lamp the game looks for", () => {
    for (const name of ["room", "parts", "beyond", "cloth", "glass"]) assert.ok(shapes.has(name), name);
    for (const part of ["hand-speed-0", "hand-effort-0", "hand-volts-0", "hand-blind-0", "hand-cylinders-0", "hand-cylinders-1", "hand-supply-0", "hand-supply-1", "lever-brake", "lever-traction"]) {
      assert.ok(shapes.has(part), part);
      assert.equal(more.moving[part].length, 12, part);
    }
    for (const g of shapes.get("room")!) assert.ok(g.hasAttribute("uv"));
    for (const lamp of ["lamp-vigilance", "lamp-open", "lamp-shut"]) assert.ok(more.prints[lamp], lamp);
  });

  it("shows no hole, wherever the Driver looks", () => assert.deepEqual(gaps(shapes, more.eye, more.windows, { lean: PAPER.lean, open: byWindow }).slice(0, 8), []), 120_000);

  it("has everything printed just before what it stands on, and nothing over it but the radio's keys", () => assert.deepEqual(amiss(shapes, more.prints, ["radio"]), []));

  it("has its windows where light can come in: open right through, and facing the Driver", () => {
    assert.equal(more.windows.length, 5);
    windowsOpen(shapes, more);
  });

  it("has its ledges where the hood and the desk end", () => {
    const skin = skinOf(shapes, (n) => n === "room" || n === "mid");
    for (const { y, line } of more.ledges) for (const [i, [x, z]] of line.entries()) {
      if (!i || i > line.length - 4) continue;
      const [px, pz] = line[i - 1], mid = [(x + px) / 2, (z + pz) / 2], long = Math.hypot(x - px, z - pz), away: Vec = [-(z - pz) / long, 0, (x - px) / long];
      const from: Vec = [mid[0] + away[0] * 0.05, y, mid[1] + away[2] * 0.05], hit = meets(skin, from, away.map((v) => -v) as Vec, 0.2);
      assert.ok(hit && Math.abs(hit.t - 0.05) < 0.02, `at ${mid.map((v) => v.toFixed(2))}, ${y}: ${hit?.t}`);
    }
  });
});
