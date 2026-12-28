// PROTOTYPE — as many plants beside a track as can be drawn, for the test in docs/webgpu-test.md.
//
//   webgpu-plants.html?renderer=webgl|webgpu|webgpu-gl&way=chunks|compute&n=100000[&gpu][&still=metres]
//
// `chunks` is the best the present renderer can do: instances in squares, a square out of sight not drawn, and one
// far off drawn only in part. `compute` has the graphics card itself choose plant by plant, and draws what is left with one
// indirect call; it needs WebGPU. Both draw the same plants, and thin them out with distance by the same rule.

import * as THREE from "three/webgpu";

import { createLandSurfaces } from "../route/land-surfaces.ts";
import { make } from "../route/renderers.ts";
import { start } from "./start.ts";
import { timing } from "./timing.ts";
import { T } from "./tsl.ts";

import type { N } from "./tsl.ts";

const params = new URLSearchParams(location.search), way = params.get("way") ?? "chunks", count = Number(params.get("n") ?? 100_000);
/** The strip that has plants (m), beside the track and along it, and where they are too far to be drawn. */
const LONG = 1600, NEAR = 3, WIDE = 60, FAR = 400;
/** Every plant is drawn as far as this (m); beyond it ever fewer. */
const ALL_M = 40;
const keep = (d: number) => Math.min(1, (ALL_M / Math.max(d, 1)) ** 1.5);

await start(params);
const renderer = make.renderer({ antialias: true, powerPreference: "high-performance" });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.5, 2000), S = createLandSurfaces(1);
scene.background = new THREE.Color(0x9db7d6);
scene.fog = new THREE.Fog(0xb8c7d6, 100, 900);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.position.set(3, 4, 2);
scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x6a6450, 1.6), sun);
scene.add(new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5d6b3c, roughness: 1 })));
const bed = new THREE.Mesh(new THREE.BoxGeometry(LONG * 2, 0.4, 5), new THREE.MeshStandardMaterial({ color: 0x6f6a64, roughness: 1 }));
scene.add(bed);
for (const z of [-0.8, 0.8]) scene.add(new THREE.Mesh(new THREE.BoxGeometry(LONG * 2, 0.6, 0.07), new THREE.MeshStandardMaterial({ color: 0xb8b8bc, roughness: 0.3, metalness: 1 })).translateZ(z));

let seed = 11;
const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const place = () => { const z = NEAR + random() ** 1.6 * WIDE; return { x: random() * LONG, z: random() < 0.5 ? z : -z, size: 0.25 + random() ** 3 * 0.9, turn: random() * 6.283 }; };

/** What choosing took of the graphics card (ms). */
const choosing: number[] = [];
let asked = false, each: () => void = () => {}, compute: (() => void) | null = null;
if (way === "compute") {
  const card = renderer as unknown as THREE.WebGPURenderer, data = new Float32Array(4 * count);
  for (let i = 0; i < count; i++) { const p = place(); data.set([p.x, p.size, p.z, p.turn], 4 * i); }
  const places = T.instancedArray(data, "vec4"), seen = T.instancedArray(count, "uint");
  const shape = S.shapes.bush.clone(), args = new THREE.IndirectStorageBufferAttribute(new Uint32Array([shape.index!.count, 0, 0, 0, 0]), 5);
  shape.setIndirect(args);
  const drawn = T.storage(args, T.struct({ indexCount: "uint", instanceCount: { type: "uint", atomic: true }, firstIndex: "uint", baseVertex: "uint", firstInstance: "uint" }), 1);
  const view = T.uniform(new THREE.Matrix4()), eye = T.uniform(new THREE.Vector3());
  const clear = T.Fn(() => { T.atomicStore(drawn.get("instanceCount"), T.uint(0)); })().compute(1);
  const choose = T.Fn(() => {
    const p = places.element(T.instanceIndex).toVar(), at = view.mul(T.vec4(p.x, 0, p.z, 1)).toVar(), away = T.length(p.xz.sub(eye.xz)).toVar(), room = at.w.add(p.y.mul(3)).toVar();
    T.If(at.w.greaterThan(-1).and(away.lessThan(FAR)).and(at.x.abs().lessThan(room)).and(at.y.abs().lessThan(room)).and(T.hash(T.instanceIndex).lessThan(T.pow(T.float(ALL_M).div(away.max(1)), 1.5))), () => {
      seen.element(T.atomicAdd(drawn.get("instanceCount"), T.uint(1))).assign(T.instanceIndex);
    });
  })().compute(count);
  // The game's own plants, only that each finds its place in the list that was just made.
  S.plants.userData.nodes = (node: N) => {
    const mine = places.element(seen.element(T.instanceIndex)), c = T.cos(mine.w), s = T.sin(mine.w), turned = (v: N) => T.vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    node.positionNode = turned(T.positionLocal).mul(mine.y).add(T.vec3(mine.x, 0, mine.z));
    node.normalNode = T.normalize(T.varying(T.transformNormalToView(turned(T.normalLocal)))).mul(T.faceDirection);
  };
  const plants = new THREE.Mesh(shape, S.plants);
  plants.frustumCulled = false;
  scene.add(plants);
  compute = () => {
    camera.updateMatrixWorld();
    (view.value as THREE.Matrix4).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    (eye.value as THREE.Vector3).copy(camera.position);
    card.compute(clear);
    card.compute(choose);
    if (params.has("gpu") && !asked) { asked = true; void card.resolveTimestampsAsync("compute").then((ms) => { asked = false; if (ms) choosing.push(ms); }); }
  };
} else {
  const SIDE = 20, across = Math.ceil((2 * (NEAR + WIDE)) / SIDE), along = Math.ceil(LONG / SIDE), squares = Array.from({ length: across * along }, (): THREE.Matrix4[] => []);
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const p = place();
    squares[Math.floor(p.x / SIDE) * across + Math.floor((p.z + NEAR + WIDE) / SIDE)].push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.z), q.setFromAxisAngle(up, p.turn), new THREE.Vector3().setScalar(p.size)));
  }
  const meshes = squares.flatMap((all) => {
    if (!all.length) return [];
    const m = new THREE.InstancedMesh(S.shapes.bush, S.plants, all.length);
    all.forEach((at, i) => m.setMatrixAt(i, at));
    m.computeBoundingSphere();
    scene.add(m);
    return [{ m, all: all.length, at: m.boundingSphere!.center.clone() }];
  });
  each = () => {
    for (const { m, all, at } of meshes) {
      const away = Math.max(0, Math.hypot(at.x - camera.position.x, at.z - camera.position.z) - SIDE / 2);
      m.visible = away < FAR;
      m.count = Math.ceil(all * keep(away));
    }
  };
}

const still = params.get("still");
let s = 0, before = performance.now();
Object.assign(window, { __plants: { timing, renderer, way, count, choosing } });
function frame(now: number) {
  s = still ? Number(still) : (s + ((now - before) / 1000) * 40) % (LONG - FAR - 100);
  before = now;
  camera.position.set(s, 2.6, 1);
  camera.lookAt(s + 50, 0.4, -1);
  each();
  const from = performance.now();
  compute?.();
  const last = timing.frames[timing.frames.length - 1];
  if (last) last.cpu += performance.now() - from;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
