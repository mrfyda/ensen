import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, it } from "vitest";

import { uicNumber } from "../src/unit-models/cp-uqe-3500-blender.ts";
import { readShapes } from "../src/unit-models/gltf.ts";
import { holes, insideCar, look, pokingOut, skinOf, under, WAYS } from "./shell.ts";

import type { Shapes } from "../src/unit-models/gltf.ts";

const FILE = "assets/models/cp-uqe-3500.glbz", CARS = ["motor", "trailer"] as const;
/** How far apart the points of a view are (m), and how many together count: a thin line of them is a slit of a few millimetres. The far form is seen from beyond 34 m. */
const FORMS = { body: { step: 0.0097, least: 4 }, "body-afar": { step: 0.0197, least: 8 } };
/** What the cab's walls are painted, as light. */
const CAB_WALL = ["#a9a89f", "#8f8f88"].map((c) => [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return ((v + 0.055) / 1.055) ** 2.4; }));

describe("the 3500 made in Blender", () => {
  const packed = fs.readFileSync(FILE), file = gunzipSync(packed);
  let shapes: Shapes;
  beforeAll(async () => { shapes = await readShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer); });

  const span = (name: string) => {
    const all = shapes.get(name)!.map((g) => { g.computeBoundingBox(); return g.boundingBox!; });
    return Math.max(...all.map((b) => b.max.x)) - Math.min(...all.map((b) => b.min.x));
  };
  /** A car as one form of it is shown, with its doors shut. */
  const whole = (car: string, form: string, more = /^$/) => skinOf(shapes, (n) => n.startsWith(`${car}.`) && (n === `${car}.${form}` || /\.(door|lens|mirror|screen|glass)/.test(n) || more.test(n)));

  it("is small enough to download and to keep", () => assert.ok(packed.length < 4e6, `${packed.length} bytes`));

  it("has every mesh the game looks for", () => {
    for (const car of CARS) for (const part of ["body", "body-afar", "glass", "lit", "lamp", "mark-name-right", "mark-name-left", ...["right", "left"].flatMap((s) => ["ahead", "behind"].flatMap((w) => [`door-${s}-${w}`, `door-${s}-${w}-glass`]))])
      assert.ok(shapes.has(`${car}.${part}`), `${car}.${part}`);
    for (const part of ["mirror-right", "mirror-left", "screen", "mark-number", "mark-logo", "mark-sign", "mark-uic-right", "mark-uic-left", ...["head", "tail"].flatMap((l) => [`lens-${l}-left`, `lens-${l}-right`])]) assert.ok(shapes.has(`motor.${part}`), part);
  });

  it("is as long as the drawing says", () => {
    for (const form of Object.keys(FORMS)) {
      assert.ok(Math.abs(span(`motor.${form}`) - 26.9) < 0.3, `${span(`motor.${form}`)}`);
      assert.ok(Math.abs(span(`trailer.${form}`) - 26.4) < 0.1, `${span(`trailer.${form}`)}`);
    }
  });

  for (const car of CARS) for (const [form, { step, least }] of Object.entries(FORMS)) it(`has no hole in the ${form} of its ${car}: from all round nothing is seen from behind, or through the car`, () => {
    // The gangway is open at the coupling plane, where the next car's begins.
    const skin = whole(car, form), gangway = (x: number) => x < 0.5 || (car === "trailer" && x > 25.9), found: string[] = [];
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1])
      for (const h of holes(skin, look(skin, [x, y, z * side], step), least, insideCar(car))) if (h.at[1] > 1 && !gangway(h.at[0])) found.push(`from ${way}${side < 0 ? ", left" : ""}: ${h.points} points at ${h.at.join()} (${h.mesh})`);
    assert.deepEqual(found.slice(0, 6), []);
  });

  for (const car of CARS) it(`shows nothing of the inside of its ${car} but through windows`, () => {
    const skin = whole(car, "body", /\.(lit|lamp)$/), wall = (paint: string) => CAB_WALL.some((w) => paint.split(",").every((v, i) => Math.abs(Number(v) - w[i]) < 0.004));
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1]) assert.deepEqual(pokingOut(skin, look(skin, [x, y, z * side], 0.0137), (mesh, paint) => /\.(lit|lamp)$/.test(mesh) || wall(paint)), [], `from ${way}`);
  });

  it("has all its lettering just before what it stands on, to its very edges", () => {
    for (const car of CARS) for (const form of Object.keys(FORMS)) {
      const skin = skinOf(shapes, (n) => n === `${car}.${form}`);
      for (const [name, [geometry]] of shapes) if (name.startsWith(`${car}.mark-`)) {
        const { least, most, at } = under(skin, geometry, 0.02);
        assert.ok(least > 0.001 && most < 0.008, `${name} on ${form}: ${(least * 1000).toFixed(1)} to ${(most * 1000).toFixed(1)} mm, at ${at.map((v) => v.toFixed(2))}`);
      }
    }
  });

  it("numbers its units as photographed", () => assert.equal(uicNumber("3521"), "90 94 9 473521-2"));
});
