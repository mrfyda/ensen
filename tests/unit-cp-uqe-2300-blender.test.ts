import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, it } from "vitest";

import { uicNumber } from "../src/unit-models/cp-uqe-2300-blender.ts";
import { MOTOR_M, TRAILER_M } from "../src/unit-models/cp-uqe-2300.ts";
import { readShapes } from "../src/unit-models/gltf.ts";
import { holes, look, pokingOut, skinOf, under, WAYS } from "./shell.ts";

import type { Shapes } from "../src/unit-models/gltf.ts";

const FILE = "assets/models/cp-uqe-2300.glbz", CARS = ["motor", "trailer"] as const, GAP_M = 0.65 / 2;
/** How far apart the points of a view are (m), and how many together count. The far form is seen from beyond 34 m. */
const FORMS = { body: { step: 0.0097, least: 4 }, "body-afar": { step: 0.0197, least: 8 } };
/** What the cab's walls are painted, as light. */
const CAB_WALL = ["#8d8f88", "#7b7e79"].map((c) => [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return ((v + 0.055) / 1.055) ** 2.4; }));

/** What is well inside a car: metres from its inner end, above the rail, right of the middle. The front leans back. */
const insideCar = (car: "motor" | "trailer") => (x: number, y: number, z: number): boolean => {
  const front = car === "trailer" ? 22.7 : y < 1.3 ? 22.5 : Math.min(23.1, 22.75 - 0.45 * (y - 2.4));
  return x > 0.2 && x < front && y > 1.15 && y < 3.7 && Math.abs(z) < (y < 3.4 ? 1.36 : 1.0);
};

describe("the 2300 made in Blender", () => {
  const packed = fs.readFileSync(FILE), file = gunzipSync(packed);
  let shapes: Shapes;
  beforeAll(async () => { shapes = await readShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer); });

  const box = (name: string) => {
    const all = shapes.get(name)!.map((g) => { g.computeBoundingBox(); return g.boundingBox!; });
    return all.slice(1).reduce((a, b) => a.union(b), all[0].clone());
  };
  /** A car as one form of it is shown, with its doors shut. */
  const whole = (car: string, form: string, more = /^$/) => skinOf(shapes, (n) => n.startsWith(`${car}.`) && !/mark|lens-/.test(n) && (n === `${car}.${form}` || /\.(door|screen|glass|mirror)/.test(n) || more.test(n)));

  it("is small enough to download and to keep", () => assert.ok(packed.length < 2.5e6, `${packed.length} bytes`));

  it("has every mesh the game looks for, each car's body in one piece", () => {
    const sides = ["right", "left"], doors = [0, 1, 2];
    for (const car of CARS) {
      for (const part of ["body", "body-afar", "glass", "lit", "lamp", ...sides.flatMap((s) => [`mark-tara-${s}`, ...["ahead", "behind"].flatMap((w) => [`door-${s}-${w}`, `door-${s}-${w}-glass`]), ...doors.flatMap((i) => [`mark-cp${i}-${s}`, `lens-door-${s}${i}`])])]) assert.ok(shapes.has(`${car}.${part}`), `${car}.${part}`);
      for (const form of ["body", "body-afar"]) assert.equal(shapes.get(`${car}.${form}`)!.length, 1, car);
    }
    for (const part of ["screen", "mark-number", "mark-logo", "mark-sign", "mark-plate", "mark-span-right", ...sides.flatMap((s) => [`mark-uic-${s}`, `mirror-${s}`, `lens-head-${s}`, `lens-tail-${s}`])]) assert.ok(shapes.has(`motor.${part}`), part);
  });

  it("is as long as the drawing says, as far as its couplers", () => {
    for (const form of Object.keys(FORMS)) {
      const motor = box(`motor.${form}`), trailer = box(`trailer.${form}`);
      // The cone of the coupler goes into the other's funnel, and its lever stands out.
      assert.ok(Math.abs(motor.max.x - (MOTOR_M - GAP_M + 0.21)) < 0.03 && Math.abs(motor.min.x + GAP_M) < 0.02, `${motor.min.x} to ${motor.max.x}`);
      assert.ok(Math.abs(trailer.max.x - (TRAILER_M - GAP_M)) < 0.02 && Math.abs(trailer.min.x + GAP_M) < 0.02, `${trailer.min.x} to ${trailer.max.x}`);
    }
  });

  it("has doors that go into the wall: no leaf shows there, or comes to a window", () => {
    for (const side of ["right", "left"]) for (const [way, s] of [["ahead", 1], ["behind", -1]] as const) {
      const leaf = box(`motor.door-${side}-${way}`), out = side === "right" ? leaf.max.z : -leaf.min.z;
      assert.ok(out < 1.49, `${side}: ${out}`);
      const [g] = shapes.get(`motor.door-${side}-${way}`)!, p = g.getAttribute("position");
      let far = 0;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - 11.47) < 2) far = Math.max(far, s * (p.getX(i) - 11.47));
      assert.ok(far + 0.66 < 13.426 - 0.394 - 11.47, `${far}`);
    }
  });

  for (const car of CARS) for (const [form, { step, least }] of Object.entries(FORMS)) it(`has no hole in the ${form} of its ${car}: from all round nothing is seen from behind, or through the car`, () => {
    // The gangway is open at the coupling plane, where the next car's begins.
    const skin = whole(car, form), gangway = (x: number) => x < 0.5 || (car === "trailer" && x > 22.4), found: string[] = [];
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1])
      for (const h of holes(skin, look(skin, [x, y, z * side], step), least, insideCar(car))) if (h.at[1] > 1 && !gangway(h.at[0])) found.push(`from ${way}${side < 0 ? ", left" : ""}: ${h.points} points at ${h.at.join()} (${h.mesh})`);
    assert.deepEqual(found.slice(0, 12), []);
  });

  for (const car of CARS) it(`shows nothing of the inside of its ${car} but through windows`, () => {
    const skin = whole(car, "body", /\.(lit|lamp)$/), wall = (paint: string) => CAB_WALL.some((w) => paint.split(",").every((v, i) => Math.abs(Number(v) - w[i]) < 0.004));
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1]) assert.deepEqual(pokingOut(skin, look(skin, [x, y, z * side], 0.0137), (mesh, paint) => /\.(lit|lamp)$/.test(mesh) || wall(paint)), [], `from ${way}`);
  });

  it("has all its lettering just before what it stands on, to its very edges", () => {
    for (const car of CARS) for (const form of Object.keys(FORMS)) {
      const skin = skinOf(shapes, (n) => n === `${car}.${form}`);
      // The coupler's cone and bolts stand before what is worn there.
      for (const [name, [geometry]] of shapes) if (name.startsWith(`${car}.mark`) && !name.includes("mark-plate")) {
        const { least, most, at } = under(skin, geometry, 0.02);
        assert.ok(least > 0.001 && most < 0.008, `${name} on ${form}: ${(least * 1000).toFixed(1)} to ${(most * 1000).toFixed(1)} mm, at ${at.map((v) => v.toFixed(2))}`);
      }
    }
  });

  it("numbers its motor cars as photographed", () => {
    assert.equal(uicNumber("2363").join(""), "90 94 9 222363-3");
    assert.equal(uicNumber("2365").join(""), "90 94 9 222365-8");
  });
});
