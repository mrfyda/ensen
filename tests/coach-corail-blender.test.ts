import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, it } from "vitest";

import { BUFFER_Y, COACH_AXLE_GAP_M, COACH_BOGIE_GAP_M, COACH_HALF_WIDTH, COACH_M, COACH_ROOF_TOP, COACH_WHEEL_R } from "../src/unit-models/coach-corail.ts";
import { readShapes } from "../src/unit-models/gltf.ts";
import { holes, look, pokingOut, skinOf, under, WAYS } from "./shell.ts";

import type { Hinge, Shapes } from "../src/unit-models/gltf.ts";

const FILE = "assets/models/cp-corail.glbz", SHELLS = ["second", "bar"] as const, ENDS = ["ahead", "behind"] as const, SIDES = ["right", "left"] as const;
/** How far apart the points of a view are (m), and how many together count. The far form is seen from beyond 42 m. */
const FORMS = { body: { step: 0.0097, least: 4 }, "body-afar": { step: 0.0197, least: 8 } };

/** What is well inside a coach: metres from its middle, above the rail, right of the middle. */
const insideCoach = (x: number, y: number, z: number): boolean => Math.abs(x) < 12.85 && y > 1.2 && y < 3.75 && Math.abs(z) < (y < 3.1 ? 1.33 : 1.0);

describe("the Corail coaches made in Blender", () => {
  const packed = fs.readFileSync(FILE), file = gunzipSync(packed);
  let shapes: Shapes;
  beforeAll(async () => { shapes = await readShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer); });

  const box = (name: string) => {
    const all = shapes.get(name)!.map((g) => { g.computeBoundingBox(); return g.boundingBox!; });
    return all.slice(1).reduce((a, b) => a.union(b), all[0].clone());
  };
  /** A coach as one form of it is shown in the middle of a train, with its doors shut. */
  const whole = (shell: string, form: string, more = /^$/) => skinOf(shapes, (n) => n.startsWith(`${shell}.`) && !/mark|\.(free|coupled)/.test(n) && (n === `${shell}.${form}` || /\.(door|lens|glass)/.test(n) || more.test(n)));

  it("is small enough to download and to keep", () => assert.ok(packed.length < 2.5e6, `${packed.length} bytes`));

  it("has every mesh the game looks for", () => {
    for (const shell of SHELLS) {
      const parts = ["body", "body-afar", "glass", "lit", "lamp", ...ENDS.flatMap((e) => [`free-${e}`, `held-${e}`, `coupled-${e}`, `mark-brakes-${e}`]),
        ...SIDES.flatMap((s) => ["uic", "route", "speed", "notes", "brake", "label", ...(shell === "bar" ? ["logo", "bar"] : ["seats-behind"])].map((m) => `mark-${m}-${s}`)),
        ...ENDS.flatMap((e) => SIDES.flatMap((s) => [`door-${s}-${e}-thin`, `door-${s}-${e}-wide`, `door-${s}-${e}-wide-glass`, `lens-tail-${e}-${s}`, `mark-class-${e}-${s}`, `mark-under-${e}-${s}`, `mark-card-${e}-${s}`, `mark-lift-${e}-${s}`, `mark-water-${e}-${s}`]))];
      for (const part of parts) assert.ok(shapes.has(`${shell}.${part}`), `${shell}.${part}`);
    }
    for (const part of ["first.lit", "first.lamp"]) assert.ok(shapes.has(part), part);
  });

  it("is as long, wide and high as the drawings say", () => {
    for (const shell of SHELLS) for (const form of Object.keys(FORMS)) {
      const { min, max } = box(`${shell}.${form}`);
      assert.ok(Math.abs(max.x - COACH_M / 2) < 0.03 && Math.abs(min.x + COACH_M / 2) < 0.03, `${min.x} to ${max.x}`);
      // Over the ribs of the roof, but for the aerial and the hatch on it.
      assert.ok(max.y > COACH_ROOF_TOP && max.y < COACH_ROOF_TOP + 0.07, `${max.y}`);
      assert.ok(Math.abs(max.z - 1.505) < 0.01, `the steps reach ${max.z}`);
    }
    assert.ok(COACH_HALF_WIDTH < 1.45 && BUFFER_Y > 1);
  });

  it("stands on the rails, on its axles", () => {
    const [g] = shapes.get("second.body")!, p = g.getAttribute("position");
    for (const bogie of [-1, 1]) for (const axle of [-1, 1]) {
      const x = (bogie * COACH_BOGIE_GAP_M + axle * COACH_AXLE_GAP_M) / 2;
      let low = 9;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 0.08 && Math.abs(Math.abs(p.getZ(i)) - 0.93) < 0.06) low = Math.min(low, p.getY(i));
      assert.ok(Math.abs(low) < 0.012, `the wheels at ${x} m come down to ${low} m, being ${2 * COACH_WHEEL_R} m across`);
    }
  });

  it("carries the pins of its doors: open, the wide leaf stands square to the side and mostly inside", () => {
    for (const e of ENDS) for (const s of SIDES) {
      const out = s === "right" ? 1 : -1, along = e === "ahead" ? 1 : -1, [thin, wide] = ["thin", "wide"].map((leaf) => shapes.get(`second.door-${s}-${e}-${leaf}`)![0]);
      const jamb: Hinge = thin.userData.hinge, fold: Hinge & { onX: number; onZ: number } = wide.userData.hinge;
      assert.deepEqual([fold.onX, fold.onZ], [jamb.x, jamb.z]);
      assert.equal(fold.outDeg, -jamb.outDeg);
      const turned = ({ x, z }: { x: number; z: number }, deg: number, [px, pz]: number[]) => { const a = (deg * Math.PI) / 180; return [(px - x) * Math.cos(a) + (pz - z) * Math.sin(a), -(px - x) * Math.sin(a) + (pz - z) * Math.cos(a)]; };
      const pin = turned(jamb, jamb.outDeg, [fold.x, fold.z]).map((v, i) => v + [jamb.x, jamb.z][i]), edge = turned(fold, fold.outDeg, [along * 11.377, out * 1.25]).map((v, i) => v + pin[i]);
      assert.ok(Math.abs(pin[0] - jamb.x) < 0.01 && out * pin[1] < 1, "the hinge between the leaves goes in");
      assert.ok(Math.abs(edge[0] - jamb.x) < 0.01 && out * edge[1] > 1.5 && out * edge[1] < 1.6, `the edge comes out to ${edge[1]} m, as at Porto in 2022`);
    }
  });

  for (const shell of SHELLS) for (const [form, { step, least }] of Object.entries(FORMS)) it(`has no hole in the ${form} of ${shell}: from all round nothing is seen from behind, or through the coach`, () => {
    const skin = whole(shell, form), found: string[] = [];
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1])
      for (const h of holes(skin, look(skin, [x, y, z * side], step), least, insideCoach)) if (h.at[1] > 1) found.push(`from ${way}${side < 0 ? ", left" : ""}: ${h.points} points at ${h.at.join()} (${h.mesh})`);
    assert.deepEqual(found.slice(0, 12), []);
  });

  for (const shell of SHELLS) it(`shows nothing of the inside of ${shell} but through windows`, () => {
    const skin = whole(shell, "body", /\.(lit|lamp)$/);
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1]) assert.deepEqual(pokingOut(skin, look(skin, [x, y, z * side], 0.0137), (mesh) => /\.(lit|lamp)$/.test(mesh)), [], `from ${way}`);
  });

  it("has all its lettering just before what it stands on, to its very edges", () => {
    for (const shell of SHELLS) for (const form of Object.keys(FORMS)) {
      const skin = skinOf(shapes, (n) => n === `${shell}.${form}`);
      for (const [name, [geometry]] of shapes) if (name.startsWith(`${shell}.mark`)) {
        const { least, most, at } = under(skin, geometry, 0.02);
        assert.ok(least > 0.001 && most < 0.008, `${name} on ${form}: ${(least * 1000).toFixed(1)} to ${(most * 1000).toFixed(1)} mm, at ${at.map((v) => v.toFixed(2))}`);
      }
    }
  });
});
