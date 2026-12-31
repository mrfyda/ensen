import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, it } from "vitest";

import { uicNumbers } from "../src/unit-models/cp-ume-3400-blender.ts";
import { END_M, MIDDLE_M } from "../src/unit-models/cp-ume-3400.ts";
import { readShapes } from "../src/unit-models/gltf.ts";
import { holes, look, pokingOut, skinOf, under, WAYS } from "./shell.ts";

import type { Hinge, Shapes } from "../src/unit-models/gltf.ts";

const FILE = "assets/models/cp-ume-3400.glbz", CARS = ["end", "pantograph", "plain"] as const;
/** How far apart the points of a view are (m), and how many together count. The far form is seen from beyond 32 m. */
const FORMS = { body: { step: 0.0097, least: 4 }, "body-afar": { step: 0.0197, least: 8 } };
/** What the cab's walls are painted, as light. */
const CAB_WALL = ["#a7aaa6", "#858a89"].map((c) => [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return ((v + 0.055) / 1.055) ** 2.4; }));

type Car = (typeof CARS)[number];
/** What is well inside a car: metres from its inner joint, above the rail, right of the middle. */
const insideCar = (car: Car) => (x: number, y: number, z: number): boolean => {
  const front = car !== "end" ? 15.0 : y < 1.5 ? 17.35 : y < 2.0 ? 17.3 : 17.55 - (y - 2) * 0.6;
  return x > 0.3 && x < front && y > 1.0 && y < 3.6 && Math.abs(z) < (x > 16.4 ? 1.2 : y < 3.2 ? 1.45 : 1.2);
};

describe("the 3400 made in Blender", () => {
  const packed = fs.readFileSync(FILE), file = gunzipSync(packed);
  let shapes: Shapes;
  beforeAll(async () => { shapes = await readShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer); });

  const box = (name: string) => {
    const all = shapes.get(name)!.map((g) => { g.computeBoundingBox(); return g.boundingBox!; });
    return all.slice(1).reduce((a, b) => a.union(b), all[0].clone());
  };
  /** A car as one form of it is shown, with its doors shut and its mirrors folded in. */
  const whole = (car: string, form: string, more = /^$/) => skinOf(shapes, (n) => n.startsWith(`${car}.`) && !/mark|lens-door/.test(n) && (n === `${car}.${form}` || /\.(door|lens|screen|glass|mirror|cover)/.test(n) || more.test(n)));

  it("is small enough to download and to keep", () => assert.ok(packed.length < 2.5e6, `${packed.length} bytes`));

  it("has every mesh the game looks for, and few enough corners for a body to be drawn at one go with all that stands on it", () => {
    for (const car of CARS) {
      for (const part of ["body", "body-afar", "glass", "lit", "lamp", ...["right", "left"].flatMap((s) => [`lens-door-${s}0`, `lens-door-${s}1`, ...["ahead", "behind"].flatMap((w) => [`door-${s}-${w}`, `door-${s}-${w}-glass`])])]) assert.ok(shapes.has(`${car}.${part}`), `${car}.${part}`);
      const corners = [...shapes].filter(([n]) => n.startsWith(`${car}.`) && /\.(body|door-\w+-(ahead|behind)|lens-(head|tail)-\w+|mirror-\w+)$/.test(n)).flatMap(([, all]) => all).reduce((n, g) => n + g.getAttribute("position").count, 0);
      assert.ok(corners < 65_000, `${car}: ${corners}`);
      if (car !== "end") for (const unit of ["3427", "3423"]) assert.ok(shapes.has(`${car}.number-${unit}`), unit);
    }
    for (const part of ["screen", "cover-glass", "mark-number", "mark-logo", "mark-sign", "mark-box0", "mark-box1", ...["right", "left"].flatMap((s) => [`mark-uic-${s}`, `mark-cp-${s}`, `mark-name-${s}`, `mark-signs-${s}`, `mark-tara-${s}`, `mirror-${s}`, `lens-head-${s}`, `lens-tail-${s}`])]) assert.ok(shapes.has(`end.${part}`), part);
  });

  it("is as long as the drawing says, from the middle of its joints to its coupler", () => {
    for (const form of Object.keys(FORMS)) {
      const end = box(`end.${form}`);
      // Of the bogie they share, half lies under the next car.
      assert.ok(Math.abs(end.max.x - (END_M + 0.13)) < 0.03 && end.min.x < -1.4 && end.min.x > -2.1, `${end.min.x} to ${end.max.x}`);
      for (const car of ["pantograph", "plain"]) assert.ok(Math.abs(box(`${car}.${form}`).max.x - MIDDLE_M) < 0.02, car);
      assert.ok(Math.abs(box(`plain.${form}`).min.x) < 0.02);
    }
  });

  it("carries the hinges of its mirrors, which turn out away from the side they lie against", () => {
    for (const [side, s] of [["right", 1], ["left", -1]] as const) {
      const [g] = shapes.get(`end.mirror-${side}`)!, { x, z, inDeg, outDeg }: Hinge = g.userData.hinge, p = g.getAttribute("position");
      assert.equal(inDeg, 0);
      const reach = (deg: number) => { const a = (deg * Math.PI) / 180; let most = 0; for (let i = 0; i < p.count; i++) most = Math.max(most, s * (z - (p.getX(i) - x) * Math.sin(a) + (p.getZ(i) - z) * Math.cos(a))); return most; };
      assert.ok(reach(inDeg) < 1.66 && reach(outDeg) > 1.80 && reach(outDeg) < 2.0, `${side}: ${reach(inDeg)}, ${reach(outDeg)}`);
    }
  });

  for (const car of CARS) for (const [form, { step, least }] of Object.entries(FORMS)) it(`has no hole in the ${form} of its ${car}: from all round nothing is seen from behind, or through the car`, () => {
    // The bellows are open in the middle of the joint, where the next car's begin.
    const skin = whole(car, form), gangway = (x: number) => x < 0.45 || (car !== "end" && x > MIDDLE_M - 0.45), found: string[] = [];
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
      const skin = skinOf(shapes, (n) => n === `${car}.${form}` || (/\.glass$/.test(n) && n.startsWith(car)));
      for (const [name, [geometry]] of shapes) if (name.startsWith(`${car}.`) && /mark|number/.test(name)) {
        const { least, most, at } = under(skin, geometry, 0.02);
        assert.ok(least > 0.001 && most < 0.008, `${name} on ${form}: ${(least * 1000).toFixed(1)} to ${(most * 1000).toFixed(1)} mm, at ${at.map((v) => v.toFixed(2))}`);
      }
    }
  });

  it("numbers its cars as photographed", () => {
    const said = (unit: string) => uicNumbers(unit).map((parts) => parts.join(""));
    assert.equal(said("3427")[0], "90 94 5 003477-4");
    assert.equal(said("3423")[0], "90 94 5 003473-3");
    assert.equal(said("3427")[1], "90 94 5 003427-9");
  });
});
