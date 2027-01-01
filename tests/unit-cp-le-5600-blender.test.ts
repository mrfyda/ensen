import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, it } from "vitest";

import { bodyForms, bodyOf } from "../src/unit-models/blender-unit.ts";
import { LOCO_M } from "../src/unit-models/cp-le-5600.ts";
import { fold } from "../src/unit-models/doors.ts";
import { readShapes } from "../src/unit-models/gltf.ts";
import { holes, look, pokingOut, skinOf, under, WAYS } from "./shell.ts";

import * as THREE from "three";
import type { Shapes } from "../src/unit-models/gltf.ts";

const FILE = "assets/models/cp-le-5600.glbz", SIDES = ["right", "left"] as const;
/** How far apart the points of a view are (m), and how many together count. The far form is seen from beyond 34 m. */
const FORMS = { body: { step: 0.0097, least: 4 }, "body-afar": { step: 0.0197, least: 8 } };
/** What the cab's walls are painted, as light. */
const CAB_WALL = [0x4f, 0x50, 0x4a].map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4);

/** What is well inside it: metres from its middle, above the rail, right of the middle. */
const insideLoco = (x: number, y: number, z: number): boolean => Math.abs(x) < 9.2 && y > 1.1 && y < 3.75 && Math.abs(z) < (y < 3.2 ? 1.3 : 0.95) && !(Math.abs(x) > 7 && y > 1.5);

describe("the LE 5600 made in Blender", () => {
  const packed = fs.readFileSync(FILE), file = gunzipSync(packed);
  let shapes: Shapes;
  beforeAll(async () => { shapes = await readShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer); });

  /** One form of it as it leads a train, with its mirrors in. */
  const whole = (form: string) => skinOf(shapes, (n) => !/mark|cover|\.(free|held-ahead)/.test(n) && (n === `loco.${form}` || /\.(lens|screen|glass|mirror)/.test(n)));

  it("is small enough to download and to keep", () => assert.ok(packed.length < 2.5e6, `${packed.length} bytes`));

  it("can be drawn in one go: all that is painted has corners that short indices reach", () => {
    const corners = [...shapes].filter(([name]) => /^loco\.(body|lens-.+|mirror-.+|free|held-(ahead|behind))$/.test(name)).flatMap(([, all]) => all).reduce((n, g) => n + g.getAttribute("position").count, 0);
    assert.ok(corners < 65_536, `${corners}`);
  });

  it("has every mesh the game looks for", () => {
    const parts = ["body", "body-afar", "glass", "screen", "cover-glass", "free", "held-ahead", "held-behind", "mark-number", "mark-number-behind", "mark-cp", "mark-makers", "mark-weights", "mark-rates",
      ...SIDES.flatMap((s) => [`mark-uic-${s}`, `mark-cab-${s}`, `mark-cab-${s}-behind`, `lens-head-${s}`, `lens-head-top-${s}`, `mirror-${s}`, `mirror-arm-${s}`])];
    for (const part of parts) assert.ok(shapes.has(`loco.${part}`), part);
  });

  it("is as long as the drawing says, over its buffers", () => {
    for (const form of Object.keys(FORMS)) {
      const [g] = shapes.get(`loco.${form}`)!;
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      assert.ok(Math.abs(max.x - LOCO_M / 2) < 0.02 && Math.abs(min.x + LOCO_M / 2) < 0.02, `${min.x} to ${max.x}`);
    }
  });

  for (const [form, { step, least }] of Object.entries(FORMS)) it(`has no hole in its ${form}: from all round nothing is seen from behind, or through it`, () => {
    const skin = whole(form), found: string[] = [];
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1])
      for (const h of holes(skin, look(skin, [x, y, z * side], step), least, insideLoco)) if (h.at[1] > 1) found.push(`from ${way}${side < 0 ? ", left" : ""}: ${h.points} points at ${h.at.join()} (${h.mesh})`);
    assert.deepEqual(found.slice(0, 12), []);
  });

  it("shows nothing of the inside of its cabs but through windows", () => {
    const skin = whole("body"), wall = (_: string, paint: string) => paint.split(",").every((v, i) => Math.abs(Number(v) - CAB_WALL[i]) < 0.004);
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1]) assert.deepEqual(pokingOut(skin, look(skin, [x, y, z * side], 0.0137), wall), [], `from ${way}`);
  });

  it("has all its lettering just before what it stands on, to its very edges", () => {
    for (const form of Object.keys(FORMS)) {
      const skin = skinOf(shapes, (n) => n === `loco.${form}`);
      for (const [name, [geometry]] of shapes) if (name.startsWith("loco.mark")) {
        const { least, most, at } = under(skin, geometry, 0.02);
        assert.ok(least > 0.001 && most < 0.008, `${name} on ${form}: ${(least * 1000).toFixed(1)} to ${(most * 1000).toFixed(1)} mm, at ${at.map((v) => v.toFixed(2))}`);
      }
    }
  });

  it("stays hidden from who sits in it, near by and further off", () => {
    const body = bodyOf(bodyForms(shapes, "loco", /^$/), () => false, new THREE.MeshStandardMaterial(), 34), meshes: THREE.Object3D[] = [], camera = new THREE.PerspectiveCamera();
    body.traverse((it) => { if (it instanceof THREE.Mesh) { it.visible = false; meshes.push(it); } });
    for (const x of [1, 100]) {
      camera.position.x = x; camera.updateMatrixWorld(); body.update(camera);
      assert.deepEqual(meshes.map((it) => it.visible), [false, false]);
    }
  });

  it("has its mirrors out where 5611, 5605 and 5603 were photographed with them, each still on its arm", () => {
    for (const side of SIDES) {
      const s = side === "right" ? 1 : -1, placed = (part: string, by: number) => { const [g] = shapes.get(`loco.${part}-${side}`)!, it = new THREE.Object3D(); fold(it, g.userData.hinge, by); it.updateMatrix(); return { it, hinge: g.userData.hinge }; };
      const cover = placed("mirror", 1), corner = new THREE.Vector3(8.976, 2.752, s * 1.388).applyMatrix4(cover.it.matrix), outer = new THREE.Vector3(8.766, 2.813, s * 1.395).applyMatrix4(cover.it.matrix);
      assert.ok(Math.hypot(corner.x - 8.70, corner.z - s * 1.505) < 0.02, `its lower corner ahead comes to ${corner.x}, ${corner.z}`);
      assert.ok(Math.hypot(outer.x - 8.55, outer.z - s * 1.655) < 0.02, `its outer edge comes to ${outer.x}, ${outer.z}`);
      for (const by of [0, 0.3, 0.7, 1]) {
        const [a, b] = [placed("mirror", by), placed("mirror-arm", by)], pin = new THREE.Vector3(a.hinge.x, 3, a.hinge.z);
        assert.ok(pin.clone().applyMatrix4(a.it.matrix).distanceTo(pin.applyMatrix4(b.it.matrix)) < 1e-6, `${side} at ${by}`);
      }
    }
  });
});
