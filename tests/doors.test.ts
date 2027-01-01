// The doors of a car, and the lamps beside them.

import { it } from "vitest";
import assert from "node:assert/strict";
import * as THREE from "three";

import { doorLamps, isLeaf, opensAs, PLATFORM, platformsBeside, TrainDoors } from "../src/unit-models/doors.ts";
import { joinCar } from "../src/unit-models/joining.ts";
import { addGlare, burning } from "../src/unit-models/lamps.ts";

/** A platform so high from one place along the track to another, on its right, or with a negative `z` on its left. */
const slab = (fromX: number, toX: number, z: number, high = 0.9) => Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(toX - fromX, 3).rotateX(-Math.PI / 2).translate((fromX + toX) / 2, high, z)), { name: PLATFORM });

it("the lamps beside the doors burn while those are open, on the side of the platform only", () => {
  const lens = burning(0xff7a12, 3), car = new THREE.Group(), mesh = (name: string, material: THREE.Material) => Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), material), { name });
  Object.assign(car.userData, { leafM: 1.1, middleM: 0 });
  car.add(...["right", "left"].map((side) => mesh(`door-${side}-behind`, new THREE.MeshStandardMaterial())), doorLamps("right", [mesh("lens-door-right0", lens)]), doorLamps("left", [mesh("lens-door-left0", lens)]));
  addGlare(car);
  joinCar(car, (it) => it.name.startsWith("door-"));
  const land = new THREE.Group().add(slab(-20, 20, -3.2));
  const doors = new TrainDoors([{ object: car }], land), after = (seconds: number) => { for (let s = 0; s < seconds; s += 0.05) doors.pass(0.05); return ["right", "left"].map((side) => car.getObjectByName(`door-${side}-lamps`)!.visible); };
  assert.deepEqual(after(1), [false, false]);
  doors.set(true);
  assert.deepEqual(after(1), [false, true]);
  assert.deepEqual(after(3), [false, true]);
  doors.set(false);
  assert.deepEqual(after(1), [false, true], "still closing");
  assert.deepEqual(after(3), [false, false]);
});

it("a train stands at the platform that more of its cars are beside, whether its doors open or not, and with as many on either side at both", () => {
  const cars = [0, -20, -40].map((x) => { const on = new THREE.Group(); on.position.x = x; return { on, x: -2 }; });
  const at = (...slabs: THREE.Mesh[]) => platformsBeside(cars, new THREE.Group().add(...slabs));
  assert.deepEqual(at(slab(-60, 10, 3.2)), { right: true, left: false });
  assert.deepEqual(at(slab(-60, 10, -3.2), slab(-60, -30, 3.2)), { right: false, left: true });
  assert.deepEqual(at(slab(-60, 10, -3.2), slab(-60, 10, 3.2)), { right: true, left: true });
  assert.deepEqual(at(slab(-60, 10, 3.2, 0)), { right: false, left: false }, "too low");
  assert.deepEqual(at(slab(-60, 10, 3.2), Object.assign(slab(-60, 10, -3.2), { name: "" })), { right: true, left: false }, "the ballast of a higher track is none");
});

it("a body with its shut doors in it gives way to the one without them as long as a leaf is out, and is not written out for a copy", () => {
  const car = new THREE.Group(), mesh = (name: string) => Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), new THREE.MeshStandardMaterial()), { name });
  const shut = new THREE.Group().add(mesh("body")), ajar = new THREE.Group().add(mesh("body"), mesh("door-left-ahead"), mesh("door-left-behind"));
  Object.assign(car.userData, { leafM: 0.7, outM: 0, middleM: 0 });
  car.add(opensAs(shut, ajar));
  assert.ok(isLeaf(shut));
  assert.ok(JSON.stringify(car.userData).length < 100);
  joinCar(car, isLeaf);
  const land = new THREE.Group().add(slab(-20, 20, -3.2));
  const doors = new TrainDoors([{ object: car }], land), after = (seconds: number) => { for (let s = 0; s < seconds; s += 0.05) doors.pass(0.05); return [shut.visible, ajar.visible]; };
  assert.deepEqual(after(1), [true, false]);
  doors.set(true);
  assert.deepEqual(after(3), [false, true]);
  assert.deepEqual(["ahead", "behind"].map((way) => ajar.getObjectByName(`door-left-${way}`)!.position.toArray().map((v) => Number(v.toFixed(3)) + 0)), [[0.7, 0, 0], [-0.7, 0, 0]]);
  doors.set(false);
  assert.deepEqual(after(3), [true, false]);
});
