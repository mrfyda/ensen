import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeAll, describe, it } from "vitest";

import { reading } from "../src/route/cab-view.ts";
import { PAPER } from "../src/unit-models/cp-ute-2240-cab-blender.ts";
import { BARS, PRINTS } from "../src/unit-models/cp-ute-2240-faces.ts";
import { along, amiss, byWindows, cross, dot, gaps, meets, readCab, sizeOf, windowsOpen } from "./cab-sight.ts";
import { skinOf } from "./shell.ts";

import type { Shapes } from "../src/unit-models/gltf.ts";
import type { More, Vec } from "./cab-sight.ts";

const FILE = "assets/models/cp-ute-2240-cab.glbz", LIGHT = "assets/models/cp-ute-2240-cab.webp";

describe("the 2240's cab made in Blender", () => {
  let shapes: Shapes, more: More;
  beforeAll(async () => { ({ shapes, more } = await readCab(fs.readFileSync(FILE))); });

  it("is small, with its light map", () => assert.ok(sizeOf(FILE, LIGHT) < 1.5e6));

  it("has every mesh and hand the game looks for", () => {
    for (const name of ["room", "parts", "beyond", "cloth", "glass"]) assert.ok(shapes.has(name), name);
    for (const part of ["hand-speed-0", "hand-pipes-0", "hand-pipes-1", "hand-cylinder-0", "lever-controller"]) {
      assert.ok(shapes.has(part), part);
      assert.equal(more.moving[part].length, 12, part);
    }
    for (const g of shapes.get("room")!) assert.ok(g.hasAttribute("uv"));
  });

  it("has a place for everything that is drawn, and draws whatever it has a place for", () => {
    assert.deepEqual(Object.keys(more.prints).sort(), Object.keys(PRINTS).sort());
    for (const [name, n] of Object.entries(BARS)) assert.ok(more.prints[`bar-${name}-${n - 1}`], name);
  });

  it("shows no hole, wherever the Driver looks", () => assert.deepEqual(gaps(shapes, more.eye, more.windows, { lean: PAPER.lean, open: byWindows(more.windows) }).slice(0, 8), []), 120_000);

  it("has everything printed just before what it stands on, and nothing over it but the switch amid its three pictures", () => assert.deepEqual(amiss(shapes, more.prints, ["sign-pantograph"]), []));

  it("has its windows where light can come in: open right through, and facing the Driver", () => {
    assert.equal(more.windows.length, 7);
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

  it("stands in its train where the windows do, seen from outside", () => {
    // Of the pane before the Driver: from 0.451 to 1.077 m left of the middle, its foot at 2.158 m (blender/cp-ute-2240/front.py).
    const { at, x, y } = more.windows.find(({ at: [a, , c] }) => a < 0.6 && c < -0.3)!, [left, right, foot] = [at[0] - x[0] - 1.04, at[0] + x[0] - 1.04, at[1] - y[1] + 2.077];
    assert.ok(Math.abs(left + 1.077) < 0.03 && Math.abs(right + 0.451) < 0.03 && Math.abs(foot - 2.158) < 0.03, `${left}, ${right}, ${foot}`);
    assert.ok(along(at, y, 1)[1] + 2.077 < 2.95);
  });

  it("has its timetable lie on the plate under the clip, where the Driver can read it", () => {
    const { at, x, y, form, lean } = PAPER, out = cross(x, y), long = Math.hypot(...out), seat = more.eye.map((v, i) => v + lean[i] - at[i]) as Vec;
    const { fov } = reading({ at: at.map((v, i) => v - more.eye[i]) as Vec, right: x, up: y, lean });
    assert.ok(Math.abs(Math.hypot(...x) / Math.hypot(...y) - form.wide / form.high) < 0.01);
    assert.ok(dot(out, seat) / long / Math.hypot(...seat) > 0.7 && fov > 12 && fov < 60);
    const skin = skinOf(shapes, (n) => ["room", "parts"].includes(n)), down = out.map((v) => -v / long) as Vec;
    for (const [a, b] of [[0.95, 0.75], [-0.95, 0.75], [0.95, -0.95], [-0.95, -0.95], [0, 0]]) {
      const under = meets(skin, along(along(at, x, a), y, b), down, 0.02);
      assert.ok(under && under.t < 0.003, `${a}, ${b}: ${under?.t}`);
    }
  });
});
