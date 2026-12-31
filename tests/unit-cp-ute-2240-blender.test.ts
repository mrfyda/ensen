import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, it } from "vitest";

import { uicNumbers } from "../src/unit-models/cp-ute-2240-blender.ts";
import { BODY_M } from "../src/unit-models/cp-ute-2240.ts";
import { readShapes } from "../src/unit-models/gltf.ts";
import { holes, look, pokingOut, skinOf, under, WAYS } from "./shell.ts";

import type { Hinge, Shapes } from "../src/unit-models/gltf.ts";

const FILE = "assets/models/cp-ute-2240.glbz", CARS = ["cab", "motor"] as const;
/** How far apart the points of a view are (m), and how many together count. The far form is seen from beyond 34 m. */
const FORMS = { body: { step: 0.0097, least: 4 }, "body-afar": { step: 0.0197, least: 8 } };
/** What the cab's walls are painted, as light. */
const CAB_WALL = ["#5c666b", "#4d565b"].map((c) => [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return ((v + 0.055) / 1.055) ** 2.4; }));

/** What is well inside a car: metres from its inner end, above the rail, right of the middle. */
const insideCar = (car: "cab" | "motor") => (x: number, y: number, z: number): boolean => {
  const front = car === "motor" ? 22.4 : y < 1.3 ? 22.5 : 22.7;
  return x > 0.2 && x < front && y > 1.15 && y < 3.7 && Math.abs(z) < (y < 3.45 ? 1.5 : 1.1);
};

describe("the 2240 made in Blender", () => {
  const packed = fs.readFileSync(FILE), file = gunzipSync(packed);
  let shapes: Shapes;
  beforeAll(async () => { shapes = await readShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer); });

  const box = (name: string) => {
    const all = shapes.get(name)!.map((g) => { g.computeBoundingBox(); return g.boundingBox!; });
    return all.slice(1).reduce((a, b) => a.union(b), all[0].clone());
  };
  /** A car as one form of it is shown, with its doors shut and its mirrors folded in. */
  const whole = (car: string, form: string, more = /^$/) => skinOf(shapes, (n) => n.startsWith(`${car}.`) && !/mark|lens-door/.test(n) && (n === `${car}.${form}` || /\.(door|lens|screen|glass|mirror)/.test(n) || more.test(n)));

  it("is small enough to download and to keep", () => assert.ok(packed.length < 2.5e6, `${packed.length} bytes`));

  it("has every mesh the game looks for, each car's body in one piece", () => {
    for (const car of CARS) {
      for (const part of ["body", "body-afar", "glass", "lit", "lamp", "mark-uic-right", "mark-uic-left", ...["right", "left"].flatMap((s) => [`door-${s}-behind`, `door-${s}-behind-glass`, `door-${s}-behind-mark0`, `lens-door-${s}0`])]) assert.ok(shapes.has(`${car}.${part}`), `${car}.${part}`);
      assert.equal(shapes.get(`${car}.body`)!.length, 1, car);
    }
    for (const part of ["screen", "mark-number", "mark-logo", "mark-sign", "mark-air-left", "mark-signs-right", "mark-signs-left", "mark-steel-right", "mark-steel-left", "mark-plate", "mark-hood", "mark-box0", "mark-box1", "door-right-behind-mark1", "mirror-right", "mirror-left", ...["head", "tail"].flatMap((l) => [`lens-${l}-left`, `lens-${l}-right`])]) assert.ok(shapes.has(`cab.${part}`), part);
  });

  it("is as long as the drawing says, as far as its couplers", () => {
    for (const form of Object.keys(FORMS)) {
      const cab = box(`cab.${form}`), motor = box(`motor.${form}`);
      assert.ok(Math.abs(cab.max.x - (BODY_M.cab + 0.796)) < 0.08 && Math.abs(cab.min.x + 0.265) < 0.02, `${cab.min.x} to ${cab.max.x}`);
      assert.ok(Math.abs(motor.max.x - (BODY_M.motor + 0.265)) < 0.02 && Math.abs(motor.min.x + 0.265) < 0.02, `${motor.min.x} to ${motor.max.x}`);
    }
  });

  it("carries the hinges of its mirrors, which turn out away from the side they lie against", () => {
    for (const [side, s] of [["right", 1], ["left", -1]] as const) {
      const [g] = shapes.get(`cab.mirror-${side}`)!, { x, z, inDeg, outDeg, withDoors }: Hinge & { withDoors?: boolean } = g.userData.hinge, p = g.getAttribute("position");
      assert.equal(inDeg, 0);
      assert.ok(withDoors, "out only with the doors open, as on 2279");
      const reach = (deg: number) => { const a = (deg * Math.PI) / 180; let most = 0; for (let i = 0; i < p.count; i++) most = Math.max(most, s * (z - (p.getX(i) - x) * Math.sin(a) + (p.getZ(i) - z) * Math.cos(a))); return most; };
      assert.ok(reach(inDeg) < 1.76 && reach(outDeg) > 1.88 && reach(outDeg) < 1.95, `${side}: ${reach(inDeg)}, ${reach(outDeg)}`);
    }
  });

  for (const car of CARS) for (const [form, { step, least }] of Object.entries(FORMS)) it(`has no hole in the ${form} of its ${car}: from all round nothing is seen from behind, or through the car`, () => {
    // The gangway is open at the coupling plane, where the next car's begins.
    const skin = whole(car, form), gangway = (x: number) => x < 0.5 || (car === "motor" && x > 22.1), found: string[] = [];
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
      const skin = skinOf(shapes, (n) => n === `${car}.${form}` || (/\.door-\w+-behind$/.test(n) && n.startsWith(car)));
      // The coupler and its bolts stand before what is worn there.
      for (const [name, [geometry]] of shapes) if (name.startsWith(`${car}.`) && name.includes("mark") && !/mark-(plate|steel)/.test(name)) {
        const { least, most, at } = under(skin, geometry, 0.02);
        assert.ok(least > 0.001 && most < 0.008, `${name} on ${form}: ${(least * 1000).toFixed(1)} to ${(most * 1000).toFixed(1)} mm, at ${at.map((v) => v.toFixed(2))}`);
      }
    }
  });

  it("numbers its cars as photographed", () => {
    const said = (unit: string) => uicNumbers(unit).map((parts) => parts.join(""));
    assert.equal(said("2253")[0], "90 94 5 002253-0");
    assert.equal(said("2250")[0], "90 94 5 002250-6");
    assert.equal(said("2286")[1], "90 94 9 172286-6");
    assert.equal(said("2288")[2], "90 94 5 882288-1");
  });
});
