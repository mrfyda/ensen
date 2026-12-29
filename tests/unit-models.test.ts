// What holds for every modelled train, whichever way it runs: how its cars join up, what
// closes it, and which way about the trains with a locomotive stand.

import { beforeAll, test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import { parse as parseYaml } from "yaml";

import { UNIT_MODEL_IDS } from "../src/content/trains.ts";
import { CAB_MID, LOCO_M, longHoodLeads } from "../src/unit-models/cp-ld-1400.ts";
import make1400Cab from "../src/unit-models/cp-ld-1400-cab.ts";
import { addGlare } from "../src/unit-models/lamps.ts";
import { printOf } from "../src/route/window-light.ts";
import { paintNothing } from "./helpers.ts";

import type { Trip, UnitCar, UnitModel } from "../src/content/trains.ts";

const profileOf = (id: string) => parseYaml(fs.readFileSync(`trains/${id}/profile.yaml`, "utf8"));
const trip = (origin: string, destination: string): Trip => ({ origin, destination, everyStation: false });
/** A journey each way for the three trains that turn about, and one for the others. */
const TRIPS: Record<string, Trip[]> = {
  "cp-ld-1400": [trip("Porto São Bento", "Pocinho"), trip("Pocinho", "Régua")],
  "cp-le-2600": [trip("Valença", "Porto Campanhã"), trip("Porto São Bento", "Valença")],
  "cp-le-5600": [trip("Lisboa Santa Apolónia", "Guarda"), trip("Faro", "Lisboa Oriente")],
};
const models = new Map<string, UnitModel>();
beforeAll(async () => {
  paintNothing();
  for (const id of UNIT_MODEL_IDS) models.set(id, (await import(`../src/unit-models/${id}.ts`)).default(profileOf(id)));
}, 60_000);
const eachTrain = (check: (cars: UnitCar[], id: string, model: UnitModel) => void) => {
  for (const [id, model] of models) for (const t of TRIPS[id] ?? [trip("Lisboa Rossio", "Sintra")]) check(model.build(0, 1, t), `${id} to ${t.destination}`, model);
};

function bounds(car: UnitCar): THREE.Box3 {
  const box = new THREE.Box3();
  car.object.updateMatrixWorld(true);
  car.object.traverse((it) => { if (it instanceof THREE.Mesh) box.expandByObject(it); });
  return box;
}

test("the shade of a car is no longer than the car, and never lies under its neighbour", () => {
  eachTrain((cars, id, model) => {
    let clear = 0;
    for (const car of cars) {
      const { lengthM = 0, centreM = 0 } = car, front = car.behind - centreM - lengthM / 2, { min, max } = bounds(car);
      assert.ok(lengthM > 10 && lengthM <= max.x - min.x + 0.01, `${id}: ${lengthM} m of a car of ${(max.x - min.x).toFixed(2)}`);
      assert.ok(front > clear - 0.01, `${id}: begins ${front.toFixed(2)} m back, ${clear.toFixed(2)} are taken`);
      clear = front + lengthM;
    }
    assert.ok(clear <= model.lengthM, id);
  });
});

/** Lenses that shine red, by whether they face backwards. */
const redLamps = (car: UnitCar) => {
  const lit: number[] = [];
  car.object.updateMatrixWorld(true);
  car.object.traverse((it) => {
    if (it instanceof THREE.Mesh && it.material instanceof THREE.MeshBasicMaterial && it.material.color.r > 0.8 && it.material.color.g < 0.2 && it.material.color.b < 0.2) lit.push(it.getWorldPosition(new THREE.Vector3()).x);
  });
  return lit;
};
test("a train with a locomotive shows its tail lamps on the last coach's free end, whichever way it runs", () => {
  eachTrain((cars, id) => {
    if (!/1400|2600|5600/.test(id)) return;
    const lamps = cars.map(redLamps);
    assert.deepEqual(lamps.map((l) => l.length), cars.map((_, i) => (i === cars.length - 1 ? 2 : 0)), id);
    assert.ok(lamps.at(-1)!.every((x) => x < -10), id);
  });
});

test("the coaches run in the other order on the way back", () => {
  const lengths = (t: Trip) => models.get("cp-ld-1400")!.build(0, 1, t).map((c) => c.lengthM!.toFixed(1)), [away, back] = TRIPS["cp-ld-1400"].map(lengths);
  assert.deepEqual(away, ["11.6", "25.5", "22.3", "22.3", "22.3"], "towards Pocinho the Sorefame is next to the locomotive");
  assert.deepEqual(back, [away[0], ...away.slice(1).reverse()]);
});

test("towards Porto the 1400's Driver sits at the other desk, as far left, with the long hood ahead", () => {
  const [short, long] = TRIPS["cp-ld-1400"].map((t) => make1400Cab(profileOf("cp-ld-1400"), t).seat);
  assert.deepEqual(TRIPS["cp-ld-1400"].map(longHoodLeads), [false, true]);
  assert.equal(longHoodLeads(), false);
  assert.deepEqual([long.up, long.right], [short.up, short.right]);
  // Half a turn about the middle of the cab takes one seat to the other.
  assert.ok(Math.abs((LOCO_M - long.behind + short.behind) / 2 - CAB_MID) < 1e-9);
  assert.ok(long.behind - short.behind > 6);
});

test("every train shows white lamps ahead and red ones behind, however many Units are coupled, with their glare that way", () => {
  for (const [id, model] of models) for (const count of [1, 2]) {
    const cars = Array.from({ length: count }, (_, i) => model.build(i, count, (TRIPS[id] ?? [trip("Lisboa Rossio", "Sintra")])[0])).flat(), way = new THREE.Vector3();
    cars.forEach(({ object }, k) => {
      const lamps: Record<string, boolean[]> = { white: [], red: [] };
      addGlare(object);
      object.updateMatrixWorld(true);
      object.traverse((it) => { if (it instanceof THREE.Sprite) lamps[it.name].push(way.setFromMatrixColumn(it.matrixWorld, 0).normalize().x > 0.7); });
      assert.ok(lamps.white.every((ahead) => ahead) && (lamps.white.length > 1) === !k, `${id}: white lamps on car ${k} of ${count} coupled`);
      assert.ok(!lamps.red.some((ahead) => ahead) && (lamps.red.length > 1) === (k === cars.length - 1), `${id}: red lamps on car ${k} of ${count} coupled`);
    });
  }
});

test("the windows of every car that carries people light the ground on both sides of it, and those of no locomotive", () => {
  eachTrain((cars, id) => cars.forEach(({ object, lengthM = 0 }, k) => {
    const print = printOf(object), what = `${id}, car ${k}`;
    if (!k && /1400|2600|5600/.test(id)) { assert.equal(print, null, what); return; }
    assert.ok(print, what);
    const { data, width, height } = print.picture.image as { data: Uint8Array; width: number; height: number }, most = [0, 0];
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) most[j < height / 2 ? 0 : 1] = Math.max(most[j < height / 2 ? 0 : 1], data[4 * (j * width + i)]);
    assert.ok(Math.min(...most) > 40 && Math.max(...most) < 255, `${what}: ${most}`);
    assert.ok(print.longM > lengthM * 0.6 && print.longM < lengthM + 20, what);
    assert.equal(data[4 * ((height / 2) * width + Math.round(width / 2))], 0, `${what}: under it`);
  }));
});
