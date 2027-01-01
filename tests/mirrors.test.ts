// The mirrors that are out only at stations: on which trains, on which cab and side, and when.

import { beforeAll, describe, it } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import { parse as parseYaml } from "yaml";

import { joinCar } from "../src/unit-models/joining.ts";
import { PLATFORM } from "../src/unit-models/doors.ts";
import { foldMirrors, isMirror, TrainMirrors } from "../src/unit-models/mirrors.ts";
import { paintNothing } from "./helpers.ts";

import type { UnitCar } from "../src/content/trains.ts";

beforeAll(paintNothing);

/** A platform beside the track, on the left of it. */
const land = new THREE.Group().add(Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(300, 3).rotateX(-Math.PI / 2).translate(0, 0.9, -3.2)), { name: PLATFORM }));
const UNDER_WAY = { velMs: 25, stopM: 4000, doorsOpen: false }, COMING = { velMs: 12, stopM: 150, doorsOpen: false }, STANDING = { velMs: 0, stopM: 0, doorsOpen: true }, LEAVING = { velMs: 2, stopM: 1500, doorsOpen: false };

/** The cars of a train, joined as the game does it, and how far its front car reaches right and left of the track, about its mirrors. */
async function made(id: string) {
  const model = await (await import(`../src/unit-models/${id}.ts`)).default(parseYaml(fs.readFileSync(`trains/${id}/profile.yaml`, "utf8"))), cars: UnitCar[] = model.build(0, 1, { origin: "Porto Campanhã", destination: "Aveiro", everyStation: true });
  for (const [k, { object, leans }] of cars.entries()) joinCar(object, (it) => it === leans || (!k && isMirror(it)));
  foldMirrors(cars[0].object);
  const [{ object }] = cars, mirrors: THREE.Object3D[] = [], train = new TrainMirrors(land);
  object.traverse((it) => { if (isMirror(it)) mirrors.push(it); });
  train.on(object);
  const reach = () => {
    object.updateMatrixWorld(true);
    const boxes = mirrors.map((it) => new THREE.Box3().setFromObject(it, true));
    return { right: Math.max(...boxes.map((b) => b.max.z)), left: -Math.min(...boxes.map((b) => b.min.z)) };
  };
  const after = (seconds: number, does: typeof STANDING) => { for (let s = 0; s < seconds - 1e-9; s += 0.05) train.pass(0.05, does); return reach(); };
  /** In how many meshes its mirrors are drawn. */
  const drawn = () => { let n = 0; for (const name of ["mirrors-folded", "mirrors-out"]) object.getObjectByName(name)!.traverseVisible((it) => { n += Number(it instanceof THREE.Mesh); }); return n; };
  return { cars, mirrors, after, drawn };
}

describe("mirrors that fold", () => {
  for (const id of ["cp-ume-3400", "cp-cpa-4000", "cp-le-5600"]) it(`the ${id} has them out from before a stop until it is under way again`, async () => {
    const { cars, mirrors, after, drawn } = await made(id), shut = after(2, UNDER_WAY);
    assert.equal(drawn(), 1, "as one while they are in");
    assert.deepEqual(mirrors.map((m) => m.name).sort(), ["mirror-left", "mirror-right"]);
    for (const { object } of cars.slice(1)) object.traverse((m) => assert.ok(!isMirror(m), "those of the other cabs are part of their cars"));
    const soon = after(0.3, COMING), out = after(2, COMING);
    for (const side of ["right", "left"] as const) {
      assert.ok(shut[side] < soon[side] - 0.01 && soon[side] < out[side] - 0.05, `${side}: ${shut[side]}, ${soon[side]}, ${out[side]}`);
      assert.ok(out[side] > shut[side] + 0.12 && out[side] < 1.95, `${side}: ${out[side]}`);
    }
    assert.equal(drawn(), 2);
    assert.deepEqual(after(2, STANDING), out);
    assert.deepEqual(after(2, LEAVING), out);
    const again = after(2, UNDER_WAY);
    assert.equal(drawn(), 1);
    assert.ok(Math.abs(again.right - shut.right) < 1e-6 && Math.abs(again.left - shut.left) < 1e-6);
  });

  it("the 3150 has them out with its doors open, and only where the platform is", async () => {
    const { after } = await made("cp-ute-3150"), shut = after(2, UNDER_WAY);
    assert.deepEqual(after(2, COMING), shut);
    const out = after(2, STANDING);
    assert.equal(out.right, shut.right);
    assert.ok(out.left > shut.left + 0.15, `${shut.left} to ${out.left}`);
    const again = after(2, LEAVING);
    assert.ok(Math.abs(again.left - shut.left) < 1e-6);
  });

  it("a train that is first seen as it stands has them out at once", async () => {
    const { after } = await made("cp-ume-3400"), first = after(0.05, STANDING);
    assert.deepEqual(after(2, STANDING), first);
  });
});
