import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeAll, describe, it } from "vitest";

import { reading } from "../src/route/cab-view.ts";
import { PAPER } from "../src/unit-models/cp-uqe-2300-cab-blender.ts";
import { PRINTS } from "../src/unit-models/cp-uqe-2300-faces.ts";
import { along, amiss, byWindows, cross, dot, gaps, meets, readCab, sizeOf, windowsOpen } from "./cab-sight.ts";
import { skinOf } from "./shell.ts";

import type { Shapes } from "../src/unit-models/gltf.ts";
import type { More, Vec } from "./cab-sight.ts";

const FILE = "assets/models/cp-uqe-2300-blender-cab.glbz", LIGHT = "assets/models/cp-uqe-2300-blender-cab.webp";

describe("the 2300's cab made in Blender", () => {
  let shapes: Shapes, more: More;
  beforeAll(async () => { ({ shapes, more } = await readCab(fs.readFileSync(FILE))); });

  it("is small, with its light map", () => assert.ok(sizeOf(FILE, LIGHT) < 1.5e6));

  it("has every mesh and hand the game looks for", () => {
    for (const name of ["room", "parts", "beyond", "glass"]) assert.ok(shapes.has(name), name);
    for (const part of ["hand-speed-0", "hand-effort-0", "hand-volts-0", "hand-cylinder-0", "hand-cylinder-1", "hand-pipe-0", "hand-pipe-1", "lever-brake", "lever-traction", "lever-reverser"]) {
      assert.ok(shapes.has(part), part);
      assert.equal(more.moving[part].length, 12, part);
    }
    for (const g of shapes.get("room")!) assert.ok(g.hasAttribute("uv"));
  });

  it("has a place for everything that is drawn, and draws whatever it has a place for", () => assert.deepEqual(Object.keys(more.prints).sort(), Object.keys(PRINTS).sort()));

  it("shows no hole, wherever the Driver looks", () => {
    // The small windows before the doors are triangles, and the light has them as the rectangle in their middle.
    const small = (from: Vec, way: Vec) => { const [, up, back] = along(from, way, ((way[0] < 0 ? -0.87 : 2.05) - from[0]) / way[0]); return -back > 0.36 && up > 0.1 && -back + up / 2 < 0.63; };
    assert.deepEqual(gaps(shapes, more.eye, more.windows, { lean: PAPER.lean, open: (from, way) => byWindows(more.windows)(from, way) || small(from, way) }).slice(0, 8), []);
  }, 120_000);

  it("has everything printed just before what it stands on, and nothing over it but the switches and the handles amid their pictures", () => {
    const amid = Object.keys(PRINTS).filter((n) => n.startsWith("switch-"));
    assert.deepEqual(amiss(shapes, more.prints, [...amid, "sign-reverser", "sign-traction", "strip"]), []);      // the hood overhangs the last
  });

  it("has its windows where light can come in: open right through, and facing the Driver", () => {
    assert.equal(more.windows.length, 6);
    windowsOpen(shapes, more);
  });

  it("has its ledges where the hood and the desk end", () => {
    const skin = skinOf(shapes, (n) => n === "room" || n === "mid");
    for (const { y, line } of more.ledges) for (const [i, [x, z]] of line.entries()) {
      if (i < 2 || i > line.length - 4) continue;
      const [px, pz] = line[i - 1], mid = [(x + px) / 2, (z + pz) / 2], long = Math.hypot(x - px, z - pz), away: Vec = [-(z - pz) / long, 0, (x - px) / long];
      const from: Vec = [mid[0] + away[0] * 0.05, y, mid[1] + away[2] * 0.05], hit = meets(skin, from, away.map((v) => -v) as Vec, 0.2);
      assert.ok(hit && Math.abs(hit.t - 0.05) < 0.02, `at ${mid.map((v) => v.toFixed(2))}, ${y}: ${hit?.t}`);
    }
  });

  it("stands in its train where the windows do, seen from outside", () => {
    // Of the pane before the Driver: from 0.08 to 1.06 m left of the middle at its foot, 2.5 m over the rail, and to 0.97 at its head (src/unit-models/cp-uqe-2300.ts); the desk is 2.24 m over it.
    const { at, x, y } = more.windows.find(({ at: [a, , c] }) => a < 0.59 && c < -0.8)!, [left, right, foot] = [at[0] - x[0] - 0.59, at[0] + x[0] - 0.59, at[1] - y[1] + 2.24];
    assert.ok(Math.abs(left + 1.015) < 0.05 && Math.abs(right + 0.08) < 0.03 && Math.abs(foot - 2.5) < 0.05, `${left}, ${right}, ${foot}`);
    assert.ok(along(at, y, 1)[1] + 2.24 < 3.3);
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
