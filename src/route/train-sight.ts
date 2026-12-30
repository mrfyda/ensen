// TRAIN SIGHT — what a camera would see of the train from places it is not at yet: small
// pictures of how far off everything is, once the world and once the train by itself. Where
// the world is nearer, it hides the train.

import * as THREE from "three";

import { NOTHING } from "./camera-views.ts";

import type { UnitCar } from "../content/trains.ts";
import type { Sighting } from "./camera-views.ts";

/** So many points has a picture, and so many pictures are taken at a time. */
const POINTS = 5400, ACROSS = 4, AT_ONCE = 12;

const plain = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
/** Leaves, fences and the like hide only where there is something of them. */
const cut = new WeakMap<THREE.Material, THREE.Material>();
function cutOut(m: THREE.MeshStandardMaterial): THREE.Material {
  let own = cut.get(m);
  if (!own) cut.set(m, own = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map: m.map, alphaMap: m.alphaMap, alphaTest: 0.5 }));
  return own;
}
/** What tells how far off a thing is; null for glass, glare, sky and whatever else one sees through. */
function toldBy(it: THREE.Mesh): THREE.Material | null {
  const m = [it.material].flat()[0] as THREE.MeshStandardMaterial;
  if (it.customDepthMaterial) return it.customDepthMaterial;
  if (!it.geometry.attributes.position || !m.depthWrite) return null;
  return m.alphaTest || m.alphaToCoverage ? cutOut(m) : plain;
}

export class TrainSight {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cars: readonly UnitCar[];
  private readonly parts = [new THREE.Scene(), new THREE.Scene()];
  private readonly flat = new THREE.Scene();
  private readonly plane = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly far = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { world: { value: null }, train: { value: null }, near: { value: 0 }, end: { value: 0 } }, depthTest: false, depthWrite: false, vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `uniform highp sampler2D world, train;\nuniform float near, end;\nout highp vec4 told;
      vec2 off(float depth) { float dm = depth == 1.0 ? ${NOTHING}.0 : min(${NOTHING - 1}.0, floor(10.0 * near * end / (end - depth * (end - near)) + 0.5)); return vec2(mod(dm, 256.0), floor(dm / 256.0)) / 255.0; }
      void main() { ivec2 at = ivec2(gl_FragCoord.xy); told = vec4(off(texelFetch(world, at, 0).r), off(texelFetch(train, at, 0).r)); }`,
  });

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cars: readonly UnitCar[]) {
    this.renderer = renderer; this.scene = scene; this.cars = cars;
    this.flat.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.far));
  }

  /** Takes a picture from each of some places; `hold` puts the camera there. */
  take(camera: THREE.PerspectiveCamera, count: number, hold: (i: number) => void): Sighting[] {
    const { renderer, scene, cars, parts: [world, train] } = this, columns = Math.round(Math.sqrt(POINTS * camera.aspect)), rows = Math.round(POINTS / columns), all: Sighting[] = [];
    const own = cars.map(({ object }) => object as THREE.Object3D);
    [world.children, train.children] = [scene.children.filter((it) => !own.includes(it) && !(it as THREE.Light).isLight), own];
    const undo: (() => void)[] = [];
    scene.traverseVisible((it) => {
      if (it instanceof THREE.Mesh) {
        const { material } = it, by = toldBy(it);
        if (by) { it.material = Array.isArray(material) ? material.map(() => by) : by; undo.push(() => { it.material = material; }); return; }
      } else if (!(it instanceof THREE.Sprite || it instanceof THREE.Points || it instanceof THREE.Line)) return;
      const { mask } = it.layers;
      it.layers.mask = 0;
      undo.push(() => { it.layers.mask = mask; });
    });
    const size = [ACROSS * columns, Math.ceil(Math.min(count, AT_ONCE) / ACROSS) * rows] as const, target = renderer.getRenderTarget(), { autoClear } = renderer;
    const seen = [0, 1].map(() => new THREE.WebGLRenderTarget(...size, { depthTexture: new THREE.DepthTexture(...size, THREE.FloatType) })), told = new THREE.WebGLRenderTarget(...size, { depthBuffer: false });
    const { world: ofWorld, train: ofTrain, near, end } = this.far.uniforms;
    [ofWorld.value, ofTrain.value, near.value, end.value] = [seen[0].depthTexture, seen[1].depthTexture, camera.near, camera.far];
    renderer.autoClear = true;
    try {
      for (let from = 0; from < count; from += AT_ONCE) {
        const some = Math.min(AT_ONCE, count - from), at = (i: number) => [(i % ACROSS) * columns, Math.floor(i / ACROSS) * rows, columns, rows] as const;
        for (let i = 0; i < some; i++) {
          hold(from + i);
          for (const [k, into] of seen.entries()) {
            into.viewport.set(...at(i)); into.scissor.set(...at(i)); into.scissorTest = true;
            renderer.setRenderTarget(into);
            renderer.render(this.parts[k], camera);
          }
        }
        renderer.setRenderTarget(told);
        renderer.render(this.flat, this.plane);
        for (let i = 0; i < some; i++) {
          const bytes = new Uint8Array(4 * columns * rows);
          renderer.readRenderTargetPixels(told, ...at(i), bytes);
          all.push({ columns, rows, far: new Uint16Array(bytes.buffer) });
        }
      }
    } finally {
      for (const back of undo) back();
      Object.assign(renderer, { autoClear });
      renderer.setRenderTarget(target);
      for (const it of [...seen, told]) { it.depthTexture?.dispose(); it.dispose(); }
      for (const part of this.parts) part.children = [];
    }
    return all;
  }
}
