import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeAll, describe, it } from "vitest";

import { PAPER } from "../src/unit-models/jrw-kiha120-cab-blender.ts";
import { PRINTS } from "../src/unit-models/jrw-kiha120-faces.ts";
import { amiss, byWindows, gaps, readCab, sizeOf, windowsOpen } from "./cab-sight.ts";

import type { Shapes } from "../src/unit-models/gltf.ts";
import type { More } from "./cab-sight.ts";

const FILE = "assets/models/jrw-kiha120-cab.glbz", LIGHT = "assets/models/jrw-kiha120-cab.webp";

describe("the KiHa 120's cab made in Blender", () => {
  let shapes: Shapes, more: More;
  beforeAll(async () => { ({ shapes, more } = await readCab(fs.readFileSync(FILE))); });

  it("is small, with its light map", () => assert.ok(sizeOf(FILE, LIGHT) < 1.6e6));

  it("has every mesh and hand the game looks for, and draws every print the file has a place for", () => {
    for (const name of ["room", "parts", "beyond", "glass"]) assert.ok(shapes.has(name), name);
    assert.deepEqual(Object.keys(more.moving).sort(), ["hand-brake-0", "hand-brake-1", "hand-speed-0", "hand-supply-0", "hand-supply-1", "hand-watch-0", "hand-watch-1", "hand-watch-2", "lever-brake", "lever-power"]);
    assert.deepEqual(Object.keys(PRINTS).sort(), Object.keys(more.prints).sort());
  });

  it("draws every print in the shape of its place", () => {
    for (const [name, { x, y }] of Object.entries(more.prints)) {
      const { wide, high } = PRINTS[name], shape = Math.hypot(...x) / Math.hypot(...y);
      assert.ok(Math.abs(wide / high / shape - 1) < 0.03, `${name}: ${wide} x ${high} on a place of ${shape.toFixed(3)}`);
    }
  });

  it("shows no hole, wherever the Driver looks", () => assert.deepEqual(gaps(shapes, more.eye, more.windows, { lean: PAPER.lean, open: byWindows(more.windows) }).slice(0, 8), []), 120_000);

  // Knobs stand on some faces, and cords hang before two signs, as in the photographs.
  it("has everything printed just before what it stands on, and nothing over it but knobs and cords", () => assert.deepEqual(amiss(shapes, more.prints, ["cab-change", "way", "gears", "lamps-switch", "door-way", "speakers", "radio", "spare-brake", "keypad", "ats-switch", "breaker-0", "breaker-1", "interphone", "heater", "contact", "for-the-lock"]), []));

  it("has its windows where light can come in: open through, and facing the Driver", () => {
    assert.equal(more.windows.length, 6);
    windowsOpen(shapes, more, [[0, 0], [0.9, 0], [-0.9, 0], [0, -0.96]]);
  });

  it("has its paper in the case, on nothing and behind nothing", () => {
    const { light, ...place } = PAPER;
    assert.deepEqual(amiss(shapes, { paper: { ...place, light } }), []);
  });
});
