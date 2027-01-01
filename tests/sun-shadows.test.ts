// When which of the sun's shadow maps is drawn, and with what in it. How they look needs a browser.

import { test } from "vitest";
import assert from "node:assert/strict";
import * as THREE from "three";

import { ofOtherTrain, ofOwnTrain } from "../src/route/layers.ts";
import { HILLS, OFTEN, SunShadows } from "../src/route/sun-shadows.ts";

/** Maps whose renderer only writes down what it is asked for: the map, and of what stands (S), other trains (T) and the Player's own (O) what is drawn in it, after how many cars it was laid back where they were; and what is kept. */
function watched() {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), said: string[] = [], car = () => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(20, 4, 3)), { castShadow: true });
  const other = ofOtherTrain(car()), own = ofOwnTrain(car()), things = { S: new THREE.Object3D(), T: other, O: own };
  const renderer = {
    shadowMap: { autoUpdate: false }, initRenderTarget() {}, setRenderTarget() {}, copyTextureToTexture() { said.push("keep"); },
    render(_: THREE.Scene, blind: THREE.Camera) {
      const { shadow } = sun, { camera: { layers } } = shadow, sees = layers.mask & ~1 ? layers : blind.layers;              // as three.js has it
      assert.ok(sun.layers.test(blind.layers), "the sun is seen, or nothing has a shadow");
      // three.js works this out from the light and what it shines on.
      for (const it of [sun, sun.target]) it.updateMatrixWorld();
      shadow.updateMatrices(sun);
      const { x, y } = shadow.getViewport(0), laid = scene.children.filter((it): it is THREE.InstancedMesh => it instanceof THREE.InstancedMesh && it.visible && it.layers.test(sees)).reduce((n, { count }) => n + count, 0);
      said.push(`${laid ? `${laid}>` : ""}${x * 2 + y * 4}${Object.entries(things).filter(([, it]) => it.layers.test(sees)).map(([k]) => k).join("")}`);
    },
  };
  scene.add(other, own);
  const shadows = new SunShadows(renderer as unknown as THREE.WebGLRenderer, scene, sun, () => {}, (others) => (others ? [own, other] : [own])), way = new THREE.Vector3(0.4, 0.5, 0.3).normalize(), focus = new THREE.Vector3();
  sun.shadow.map = Object.assign(new THREE.WebGLRenderTarget(1, 1), { depthTexture: new THREE.DepthTexture(1, 1) });
  return { shadows, other, own, /** One picture, so far along. */ at(x: number, move: number, all = false): string { said.length = 0; shadows.follow({ x, y: 0, z: 0 }, focus, 16, 10, way, true, move, all); return said.join(" "); } };
}

test("while trains move only they are drawn, and what stands is laid back where they were", () => {
  const { at, own, other } = watched();
  assert.equal(at(0, 0, true), "0STO 1STO 2SO 3SO", "the first picture has every map whole");
  assert.equal(at(0, 0), "", "and where nothing moves they stay");
  assert.equal(at(0, OFTEN), "0S keep 0TO 1S keep 1TO", "what stands is kept when something begins to move");
  assert.equal(at(0.5, OFTEN), "2>0TO 2>1TO");
  assert.equal(at(0.5, OFTEN + 1), "2>0TO 2>1TO 2S keep 2O", "the third map has only the Player's own train");
  assert.equal(at(0.5, 0), "", "where they stop is in the maps already");
  assert.equal(at(0.5, OFTEN), "2>0TO 2>1TO", "and what stands is still there when they go on");
  other.position.x = 45;
  assert.equal(at(0.5, OFTEN), "2>0TO 2>1TO", "one that has left the first map is still taken out of it");
  assert.equal(at(0.5, OFTEN), "1>0TO 2>1TO");
  own.visible = other.visible = false;
  assert.equal(at(0.5, OFTEN), "1>0TO 2>1TO", "as is one that is not there any more");
  assert.equal(at(0.5, OFTEN), "", "a map with no train in it is not drawn");
});

test("what stands is drawn anew by the same rules whether something moves or not", () => {
  const { shadows, at } = watched();
  at(0, 0, true); at(0, OFTEN);
  assert.equal(at(5, OFTEN), "0S keep 0TO 2>1TO", "the eye has strayed from the first map");
  shadows.touch();
  for (const next of [`2>0TO 2>1TO ${HILLS}SO`, "2>0TO 2>1TO 2SO", "2>0TO 1S keep 1TO", "0S keep 0TO 2>1TO", "2>0TO 2>1TO"]) assert.equal(at(5, OFTEN), next, "one a picture when something was built");
  assert.equal(at(5000, OFTEN), "0S keep 0TO 1S keep 1TO 2SO", "none shows another place after a jump");
  at(5000, OFTEN);
  assert.equal(at(5005, 0), "0STO", "a map that is drawn whole has the trains that stand in it");
  assert.equal(at(5005, OFTEN), "0S keep 0TO 2>1TO", "and is not taken for what stands");
});
