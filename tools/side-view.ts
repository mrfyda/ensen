// SIDE VIEW — the page's half of tools/depot-pictures.ts: a Unit's exterior by itself, from
// its left side, with no perspective, so that trains can be laid side by side to one scale.

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { loadTrain } from "../src/content/trains.ts";

/** The picture is so much longer than the train (m), so high, and drawn so many times finer than it is kept. */
const MARGIN_M = 1, HIGH_M = 5.6, FINER = 3;

/** As a webp in base64, `scale` points a metre. */
export async function sideView(id: string, scale: number, quality: number): Promise<string> {
  const model = await (await loadTrain(id)).model!(), wide = Math.round((model.lengthM + 2 * MARGIN_M) * scale), high = Math.round(HIGH_M * scale), finer = Math.min(FINER, Math.floor(16_000 / wide) || 1);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.6);
  sun.position.set(0.5, 1.1, -1.4);
  scene.add(sun);
  for (const { object, behind } of model.build(0, 1)) { object.position.x = -behind; scene.add(object); }
  // Glare is for whoever stands before it.
  scene.traverse((it) => { if (it instanceof THREE.Sprite || it instanceof THREE.Points) it.visible = false; });
  const whole = document.createElement("canvas"), into = whole.getContext("2d")!, camera = new THREE.OrthographicCamera(0, 0, HIGH_M, 0, 0.1, 60);
  [whole.width, whole.height] = [wide, high];
  into.imageSmoothingQuality = "high";
  // In parts: no canvas of the graphics card is as long as a train.
  const part = Math.floor(4096 / finer);
  for (let x = 0; x < wide; x += part) {
    const own = Math.min(part, wide - x);
    renderer.setSize(own * finer, high * finer, false);
    [camera.left, camera.right] = [x / scale - MARGIN_M, (x + own) / scale - MARGIN_M];
    camera.position.set(0, 0, -30);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    into.drawImage(renderer.domElement, x, 0, own, high);
  }
  renderer.dispose();
  return whole.toDataURL("image/webp", quality).split(",")[1];
}
