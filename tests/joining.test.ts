// The parts of a car that are drawn as one. That they LOOK the same needs a browser; pinned here
// is what each corner is told, what is not joined, and how few draws a car takes.

import { beforeAll, test } from "vitest";
import assert from "node:assert/strict";
import * as THREE from "three";

import { UNIT_MODEL_IDS } from "../src/content/trains.ts";
import { join, joinCar } from "../src/unit-models/joining.ts";
import { addGlare } from "../src/unit-models/lamps.ts";
import { COATED, litSaloon } from "../src/unit-models/saloon.ts";
import { weather } from "../src/unit-models/weathering.ts";
import { modelOf, paintNothing } from "./helpers.ts";

import type { UnitCar } from "../src/content/trains.ts";

beforeAll(paintNothing);

const standard = (color: number, roughness: number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
const box = () => new THREE.BoxGeometry(1, 1, 1);
/** The table a joint's shader reads, row by row. */
function tableOf(m: THREE.Material): number[][] {
  const shader = { uniforms: {} as Record<string, { value: THREE.DataTexture }>, vertexShader: "", fragmentShader: "" };
  m.onBeforeCompile(shader as never, null as never);
  const { data, width, height } = shader.uniforms.skins.value.image as { data: Float32Array; width: number; height: number };
  return Array.from({ length: height }, (_, r) => [...data.subarray(4 * width * r, 4 * width * (r + 1))]);
}

test("every corner is told the colour and the finish of its own material", () => {
  const red = standard(0xff0000, 0.25, { metalness: 0.5 }), dusty = weather(standard(0x0000ff, 0.75), { soiling: new THREE.Texture(), lengthM: 20, low: 1, high: 4, grime: 0.5, dust: 0.25 });
  const built = join([red, dusty].map((material) => ({ geometry: box(), material })));
  assert.equal(built.length, 1);
  const [{ geometry, material }] = built, table = tableOf(material), skin = geometry.getAttribute("skin"), row = (i: number) => table[skin.getX(i)];
  assert.equal(skin.count, 48);
  assert.deepEqual(row(0).slice(0, 4), [1, 0, 0, 0.25]);
  assert.equal(row(0)[7], 0.5);
  assert.deepEqual(row(47).slice(0, 4), [0, 0, 1, 0.75]);
  assert.deepEqual([row(0)[15], row(47)[15]], [0, 1], "only the one has dirt on it");
  assert.deepEqual(row(47).slice(8, 15), [20, 1, 3, 0, 0.5, 0.25, 0]);
});

test("what a joint's table tells, its shader has nowhere else", () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.physical, shader = { uniforms: {}, vertexShader, fragmentShader };
  const [{ material }] = join([0.25, 0.75].map((roughness) => ({ geometry: box(), material: new THREE.MeshPhysicalMaterial({ roughness }) })));
  material.onBeforeCompile(shader as never, null as never);
  for (const name of ["diffuse", "emissive", "roughness", "metalness", "opacity", "specularIntensity"]) assert.match(shader.fragmentShader, new RegExp(`(?<!uniform )\\b(vec3|float) ${name};[^]*\\b${name} = told`), name);
});

test("what a shadow or the light tells apart stays apart", () => {
  const flat = standard(0xffffff, 0.5), kinds = [flat, standard(0x808080, 0.5, { side: THREE.DoubleSide }), standard(0x808080, 0.5, { transparent: true }), standard(0x808080, 0.5, { normalMap: new THREE.Texture() })];
  assert.equal(join(kinds.map((material) => ({ geometry: box(), material }))).length, kinds.length);
  const own = standard(0x808080, 0.5);
  own.onBeforeCompile = () => {};
  assert.equal(join([flat, own].map((material) => ({ geometry: box(), material }))).length, 2, "a shader that is not known");
});

test("no array is more than is sent to the graphics card in one frame", () => {
  const some = join(Array.from({ length: 5 }, (_, i) => ({ geometry: new THREE.PlaneGeometry(1, 1, 150, 150), material: standard(i, 0.5) })));
  assert.equal(some.length, 3);
  for (const { geometry } of some) for (const a of [...Object.values(geometry.attributes), geometry.index!]) assert.ok(a.array.byteLength < 700_000);
});

test("what moves is left alone, and what has been moved keeps its dirt", () => {
  const dusty = weather(standard(0xffffff, 0.5), { soiling: new THREE.Texture(), lengthM: 20, low: 1, high: 4 }), car = new THREE.Group(), leans = new THREE.Group(), lamp = new THREE.Group(), body = new THREE.Mesh(box(), dusty), ring = new THREE.Mesh(box(), dusty), door = new THREE.Mesh(box(), dusty), lone = new THREE.Mesh(box(), dusty);
  lamp.position.set(9, 2, 0); lamp.rotation.y = 1;
  car.add(body, lamp.add(ring), door, leans.add(lone));
  joinCar(car, (it) => it === leans || it === door);
  const [one] = car.children.filter((it): it is THREE.Mesh => it instanceof THREE.Mesh && it !== door), p = one.geometry.getAttribute("position"), own = one.geometry.getAttribute("ownPlace");
  assert.ok(door.parent === car && lone.parent === leans && !body.parent && !ring.parent);
  assert.equal(p.count, 48);
  assert.ok(p.getX(47) > 8);
  assert.ok(Math.abs(own.getX(47)) <= 0.5);
});

test("a car of any train takes few draws, and nothing of it is lost", () => {
  const count = (car: UnitCar) => {
    let draws = 0, corners = 0;
    car.object.traverse((it) => { if (it instanceof THREE.Mesh && !it.userData.lamps) { draws++; corners += (it.geometry.index ?? it.geometry.getAttribute("position")).count; } });
    car.object.updateMatrixWorld(true);
    return { draws, corners, box: new THREE.Box3().setFromObject(car.object) };
  };
  const all: Promise<void>[] = [...UNIT_MODEL_IDS].map(async (id) => {
    const model = await modelOf(id);
    for (const [k, car] of (model.build(0, 1, { origin: "Porto Campanhã", destination: "Aveiro", everyStation: true }) as UnitCar[]).entries()) {
      addGlare(car.object, car.leans);
      const before = count(car);
      joinCar(car.object, (it) => it === car.leans);
      const after = count(car);
      assert.equal(after.corners, before.corners, `${id}, car ${k}`);
      assert.ok(after.box.min.distanceTo(before.box.min) + after.box.max.distanceTo(before.box.max) < 1e-3, `${id}, car ${k}`);
      assert.ok(after.draws <= 13, `${id}, car ${k}: ${after.draws} draws`);
    }
  });
  return Promise.all(all);
}, 60_000);

test("panes that mirror more and less are drawn as one, and keep their coat", () => {
  const { glass } = litSaloon(0xffffff), pane = () => new THREE.PlaneGeometry(1, 1).toNonIndexed();
  const built = join([glass(0x030605, 0.9, { coat: COATED }), glass(0x04070a, 0.6, { coat: COATED, specularIntensity: 0.2 })].map((material) => ({ geometry: pane(), material })));
  assert.equal(built.length, 1);
  assert.ok("COATED" in built[0].material.defines!);
  assert.equal(join([glass(0x030605, 0.9, { coat: COATED }), glass(0x04070a, 0.6)].map((material) => ({ geometry: pane(), material }))).length, 2);
});
