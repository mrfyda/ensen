import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import * as THREE from "three";
import { beforeAll, describe, it } from "vitest";

import { TrainDoors } from "../src/unit-models/doors.ts";
import { readShapes } from "../src/unit-models/gltf.ts";
import { BODY_M, signFor, UNIT_M } from "../src/unit-models/jrw-kiha120-blender.ts";
import { holes, look, pokingOut, skinOf, under, WAYS } from "./shell.ts";

import type { Shapes } from "../src/unit-models/gltf.ts";

const FILE = "assets/models/jrw-kiha120.glbz";
/** How far apart the points of a view are (m), and how many together count. The far form is seen from beyond 34 m. */
const FORMS = { body: { step: 0.0097, least: 4 }, "body-afar": { step: 0.0197, least: 8 } };
/** What the walls and the desk in its cabs are painted, as light. */
const IN_CAB = ["#64736a", "#3b433f", "#5b6164", "#2a7468"].map((c) => [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return ((v + 0.055) / 1.055) ** 2.4; }));

/** What is well inside the car: metres ahead of its middle, above the rail, right of the middle. */
const inside = (x: number, y: number, z: number): boolean => Math.abs(x) < (y < 2.1 ? 7.6 : 7.4) && y > 1.17 && y < 3.55 && Math.abs(z) < (y < 3.3 ? 1.27 : 0.9);

describe("the KiHa 120 made in Blender", () => {
  const packed = fs.readFileSync(FILE), file = gunzipSync(packed);
  let shapes: Shapes;
  beforeAll(async () => { shapes = await readShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer); });

  const box = (name: string) => {
    const all = shapes.get(name)!.map((g) => { g.computeBoundingBox(); return g.boundingBox!; });
    return all.slice(1).reduce((a, b) => a.union(b), all[0].clone());
  };
  /** The car as one form of it is shown, with its doors shut. */
  const whole = (form: string, more = /^$/) => skinOf(shapes, (n) => !/mark|lens-door/.test(n) && (n === `car.${form}` || /\.(door|lens|screen|glass)/.test(n) || more.test(n)));

  it("is small enough to download and to keep", () => assert.ok(packed.length < 2e6, `${packed.length} bytes`));

  it("has every mesh the game looks for", () => {
    const both = <T>(all: readonly T[], name: (it: T) => string[]) => all.flatMap(name);
    for (const part of ["body", "body-afar", "glass", "screen", "lit", "lamp", "mark-worn", "mark-valves",
      ...both(["right", "left"], (s) => [...["number", "depot", "s", "seats", "board0", "board1"].map((m) => `mark-${m}-${s}`), ...["0", "1"].flatMap((k) => [`lens-door-${s}${k}`, `door-${s}-ahead${k}`, `door-${s}-behind${k}`, `door-${s}-ahead${k}-glass`, `door-${s}-behind${k}-glass`, `door-${s}-behind${k}-mark`])]),
      ...both(["1", "2"], (n) => [`mark-end-${n}`, `mark-way-${n}`, `mark-alone-${n}`, ...["head", "fog", "tail"].flatMap((l) => [`lens-${l}-${n}-left`, `lens-${l}-${n}-right`])])]) assert.ok(shapes.has(`car.${part}`), part);
    assert.ok(shapes.get("car.body")!.length <= 2);
  });

  it("is as long as published, over its couplers and its body", () => {
    for (const form of Object.keys(FORMS)) {
      const { min, max } = box(`car.${form}`);
      assert.ok(Math.abs(max.x - UNIT_M / 2) < 0.04 && Math.abs(min.x + UNIT_M / 2) < 0.04, `${min.x} to ${max.x}`);
    }
    const lamps = box("car.lens-head-2-right");
    assert.ok(Math.abs(lamps.max.x - BODY_M / 2) < 0.03, `${lamps.max.x}`);
  });

  for (const [form, { step, least }] of Object.entries(FORMS)) it(`has no hole in its ${form}: from all round nothing is seen from behind, or through the car`, () => {
    const skin = whole(form), found: string[] = [];
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1])
      for (const h of holes(skin, look(skin, [x, y, z * side], step), least, inside)) if (h.at[1] > 1) found.push(`from ${way}${side < 0 ? ", left" : ""}: ${h.points} points at ${h.at.join()} (${h.mesh})`);
    assert.deepEqual(found.slice(0, 12), []);
  });

  it("shows nothing of its inside but through windows", () => {
    const skin = whole("body", /\.(lit|lamp)$/), cab = (paint: string) => IN_CAB.some((w) => paint.split(",").every((v, i) => Math.abs(Number(v) - w[i]) < 0.004));
    for (const [way, [x, y, z]] of Object.entries(WAYS)) for (const side of [1, -1]) assert.deepEqual(pokingOut(skin, look(skin, [x, y, z * side], 0.0137), (mesh, paint) => /\.(lit|lamp)$/.test(mesh) || cab(paint)), [], `from ${way}`);
  });

  it("has all its lettering just before what it stands on, to its very edges", () => {
    for (const form of Object.keys(FORMS)) {
      const skin = skinOf(shapes, (n) => n === `car.${form}` || /\.(door-\w+-[a-z]+\d(-glass)?|glass)$/.test(n));
      for (const [name, [geometry]] of shapes) if (name.includes("mark")) {
        const { least, most, at } = under(skin, geometry, 0.02);
        assert.ok(least > 0.001 && most < 0.008, `${name} on ${form}: ${(least * 1000).toFixed(1)} to ${(most * 1000).toFixed(1)} mm, at ${at.map((v) => v.toFixed(2))}`);
      }
    }
  });

  it("folds its doors inwards against the end of the car, clear of the way in", () => {
    const car = new THREE.Group(), ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2).translate(0, 0.9, 0));
    Object.assign(car.userData, { leafM: 1, middleM: 0 });
    for (const [name, [g]] of shapes) if (/door-(right|left)-[a-z]+\d$/.test(name)) { g.computeBoundingBox(); car.add(Object.assign(new THREE.Mesh(g), { name: name.slice(4) })); }
    const doors = new TrainDoors([{ object: car }], ground);
    doors.set(true);
    for (let i = 0; i < 200; i++) doors.pass(0.05);
    car.updateMatrixWorld(true);
    for (const [side, s] of [["right", 1], ["left", -1]] as const) for (const [k, wayIn] of [[0, 5.49], [1, -6.308]] as const) for (const leaf of ["ahead", "behind"]) {
      const it = car.getObjectByName(`door-${side}-${leaf}${k}`)!, { min, max } = new THREE.Box3().setFromObject(it), m = -s;
      const [near, far] = [min.x * m, max.x * m].sort((a, b) => a - b), deep = s > 0 ? min.z : -max.z;
      // The jamb nearest the end is at 6.354 ahead and at -7.187 behind.
      if (k === 0) assert.ok(near > wayIn + 0.62 && far < 6.36, `${side} ${leaf}${k}: ${near.toFixed(2)} to ${far.toFixed(2)}`);
      else assert.ok(far < wayIn - 0.62 && near > -7.2, `${side} ${leaf}${k}: ${near.toFixed(2)} to ${far.toFixed(2)}`);
      assert.ok(deep > 0.88 && deep < 1.0, `${side} ${leaf}${k} reaches in to ${deep.toFixed(2)}`);
    }
  });

  it("names the two stations between which a train runs, Itoigawa first", () => {
    const trip = (origin: string, destination: string) => ({ origin, destination, everyStation: true });
    assert.equal(signFor(trip("Minami-Otari", "Itoigawa")), "Itoigawa Minami-Otari");
    assert.equal(signFor(trip("Itoigawa", "Hiraiwa")), "Itoigawa Hiraiwa");
    assert.equal(signFor(trip("Hiraiwa", "Minami-Otari")), "Hiraiwa Minami-Otari");
    assert.equal(signFor(), "Itoigawa Minami-Otari");
  });
});
