// WINDOW LIGHT — what falls from the windows of trains on the ballast, the platforms and
// the walls beside them, and goes along with them.
//
// Each kind of car has a print: how much its windows light the ground round it, worked out
// once from its glass. The prints of all cars that are near are laid on one map from
// above, and whatever stands in the world looks itself up in that (tunnels.ts).

import * as THREE from "three";

import { ofSaloon } from "../unit-models/saloon.ts";

/** What a car's windows throw on the ground: a picture round its origin, so large (m), and its place on the sheet. */
export interface Print { data: Uint8Array; width: number; height: number; middleM: number; slot: number }
/** A car as it stands, and how far the eye is open for the dark there. */
export interface LitCar { car: THREE.Object3D; print: Print; eyes: number }

const MAP_PX = 512, MAP_M = 192;
/** How far light is followed from a car's side, and metres to a pixel of a print. */
const REACH_M = 8, TEXEL_M = 0.3;
/** Heights above the rail for which the light is known: ballast, and a platform. */
const LOW_M = -0.25, HIGH_M = 0.9;
const SIDE_M = 1.45;
/** Prints are kept so many times brighter than they are, for finer steps. */
const FINE = 3;

/** All prints lie on one sheet, in so many columns and rows of places so large (pixels): enough for every car there is, twice. */
const PLACE = { wide: 170, high: 64 }, SHEET = { wide: 512, high: 1024 }, COLUMNS = 3, ROWS = 16, MOST = 160;
const sheet = new THREE.DataTexture(new Uint8Array(SHEET.wide * SHEET.high * 4), SHEET.wide, SHEET.high);
sheet.minFilter = sheet.magFilter = THREE.LinearFilter;

const blank = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };
export const windowMaps = { windowMap: { value: blank() as THREE.Texture }, windowMid: { value: new THREE.Vector2() }, windowOn: { value: 0 } };

const prints = new Map<string, Print | null>();
let printed = 0;

/** The print of a car as its model has it: from the glass that has lamps behind it. Cars of the same glass share it. */
export function printOf(car: THREE.Object3D): Print | null {
  car.updateWorldMatrix(true, true);
  const back = car.matrixWorld.clone().invert(), found = { lamp: [] as THREE.Mesh[], glass: [] as THREE.Mesh[] };
  car.traverse((it) => { const is = it instanceof THREE.Mesh && (it.geometry.userData.lamps ? "lamp" : ofSaloon(it.material as THREE.Material)); if (is === "lamp" || is === "glass") found[is].push(it as THREE.Mesh); });
  if (!found.lamp.length) return null;
  const key = found.glass.map((it) => `${it.geometry.uuid} ${Math.sign(back.clone().multiply(it.matrixWorld).elements[0])}`).join();
  if (!prints.has(key)) prints.set(key, work(found, back));
  return prints.get(key)!;
}

function work(found: Record<"lamp" | "glass", THREE.Mesh[]>, back: THREE.Matrix4): Print | null {
  const own = new THREE.Matrix4(), [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  const each = (meshes: THREE.Mesh[], take: (x0: number, x1: number) => void) => meshes.forEach((it) => {
    const p = it.geometry.getAttribute("position");
    own.multiplyMatrices(back, it.matrixWorld);
    for (const [from, count] of (it.geometry.userData.lamps as [number, number][] | undefined) ?? [[0, p.count]]) for (let i = from; i < from + count; i += 3) { [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, i + k).applyMatrix4(own)); take(Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x)); }
  });
  const rows: [number, number][] = [], lit = new THREE.Box3();
  each(found.lamp, (x0, x1) => { rows.push([x0, x1]); lit.expandByPoint(a).expandByPoint(b).expandByPoint(c); });
  const from = lit.min.x - REACH_M, w = Math.ceil((lit.max.x - lit.min.x + 2 * REACH_M) / TEXEL_M), h = 2 * Math.ceil((SIDE_M + REACH_M) / TEXEL_M);
  // Square metres of glass to each piece of either side, and how high its middle is.
  const area = [new Float32Array(w), new Float32Array(w)], high = [0, 0], all = [0, 0];
  each(found.glass, (x0, x1) => {
    const size = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2, side = a.z + b.z + c.z > 0 ? 1 : 0, n = Math.ceil((x1 - x0) / TEXEL_M);
    for (let i = 0; i < n && size > 1e-4; i++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / n;
      if (!rows.some(([p, q]) => x > p && x < q)) continue;
      area[side][Math.floor((x - from) / TEXEL_M)] += size / n;
      high[side] += ((a.y + b.y + c.y) / 3) * (size / n); all[side] += size / n;
    }
  });
  if (!(all[0] + all[1])) return null;
  const data = new Uint8Array(w * h * 4), near = Math.ceil(REACH_M / TEXEL_M);
  for (let j = 0; j < h; j++) {
    const z = (j + 0.5) * TEXEL_M - (h * TEXEL_M) / 2, side = z > 0 ? 1 : 0, out = Math.abs(z) - SIDE_M, edge = THREE.MathUtils.smoothstep(REACH_M - out, 0, 3);
    if (out < 0 || !all[side]) continue;
    [LOW_M, HIGH_M].forEach((up, k) => {
      const over = high[side] / all[side] - up, share = Array.from({ length: near + 1 }, (_, i) => (out * over) / ((i * TEXEL_M) ** 2 + out * out + over * over) ** 2);
      for (let i = 0; i < w; i++) {
        let sum = 0;
        for (let p = Math.max(0, i - near); p <= Math.min(w - 1, i + near); p++) sum += area[side][p] * share[Math.abs(p - i)];
        const at = (j * w + i) * 4;
        data[at + k] = Math.min(255, FINE * 255 * sum * edge);
      }
    });
  }
  const slot = printed++;
  if (slot >= COLUMNS * ROWS || w > PLACE.wide || h > PLACE.high) { console.warn("no room for the light of another car's windows"); return null; }
  for (let j = 0; j < h; j++) sheet.image.data!.set(data.subarray(4 * j * w, 4 * (j + 1) * w), 4 * ((Math.floor(slot / COLUMNS) * PLACE.high + j) * SHEET.wide + (slot % COLUMNS) * PLACE.wide));
  sheet.needsUpdate = true;
  return { data, width: w, height: h, middleM: from + (w * TEXEL_M) / 2, slot };
}

const LAY = {
  vertexShader: `attribute vec4 place, size; varying vec2 vAt; varying float vRail, vEyes;
    void main() {
      vec4 at = instanceMatrix * vec4(position.x * size.x + size.z, 0.0, position.z * size.y, 1.0);
      vAt = place.xy + (position.xz + 0.5) * place.zw; vRail = at.y; vEyes = size.w;
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `uniform sampler2D sheet; varying vec2 vAt; varying float vRail, vEyes;
    void main() {
      // It fades out before the edge of the map.
      vec2 off = abs(gl_FragCoord.xy / ${MAP_PX.toFixed(1)} - 0.5), lit = texture2D(sheet, vAt).rg * vEyes * (1.0 - smoothstep(0.42, 0.49, max(off.x, off.y)));
      gl_FragColor = vec4(lit, 0.0, (lit.r + lit.g) * vRail);
    }`,
};

export class WindowLight {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly target = new THREE.WebGLRenderTarget(MAP_PX, MAP_PX, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly scene = new THREE.Scene();
  private readonly above = new THREE.OrthographicCamera(-MAP_M / 2, MAP_M / 2, -MAP_M / 2, MAP_M / 2, 0, 1000);
  private readonly laid: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // Where a print is on the sheet and how large, and how far the eye is open there.
    for (const name of ["place", "size"]) flat.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4));
    this.laid = new THREE.InstancedMesh(flat, new THREE.ShaderMaterial({ ...LAY, uniforms: { sheet: { value: sheet } }, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }), MOST);
    this.laid.frustumCulled = false;
    this.scene.add(this.laid);
    this.above.up.set(0, 0, -1);
    windowMaps.windowMap.value = this.target.texture;
  }

  /** Lays the light of these cars round what an eye sees that looks a way. */
  show(cars: LitCar[], eye: THREE.Vector3, ahead: THREE.Vector3): void {
    const texel = MAP_M / MAP_PX, [x, z] = [eye.x + ahead.x * MAP_M * 0.3, eye.z + ahead.z * MAP_M * 0.3].map((v) => Math.round(v / texel) * texel);
    const { laid } = this, place = laid.geometry.getAttribute("place") as THREE.InstancedBufferAttribute, size = laid.geometry.getAttribute("size") as THREE.InstancedBufferAttribute;
    let n = 0;
    for (const { car, print: { slot, width, height, middleM }, eyes } of cars) {
      if (n === MOST || eyes < 0.01 || Math.max(Math.abs(car.position.x - x), Math.abs(car.position.z - z)) > MAP_M / 2 + 20) continue;
      car.updateMatrix();
      laid.setMatrixAt(n, car.matrix);
      place.setXYZW(n, ((slot % COLUMNS) * PLACE.wide) / SHEET.wide, (Math.floor(slot / COLUMNS) * PLACE.high) / SHEET.high, width / SHEET.wide, height / SHEET.high);
      size.setXYZW(n++, width * TEXEL_M, height * TEXEL_M, middleM, eyes);
    }
    laid.count = n;
    laid.instanceMatrix.needsUpdate = place.needsUpdate = size.needsUpdate = true;
    windowMaps.windowOn.value = n ? 1 : 0;
    if (!n) return;
    windowMaps.windowMid.value.set(x, z);
    this.above.position.set(x, 500, z);
    this.above.lookAt(x, 0, z);
    const { renderer } = this, clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.above);
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
  }

  dispose(): void { this.target.dispose(); this.laid.geometry.dispose(); this.laid.material.dispose(); this.laid.dispose(); windowMaps.windowMap.value = blank(); windowMaps.windowOn.value = 0; }
}

/** How strongly it lights what stands closest, beside the lamps of a platform. By eye. */
const POWER = 6 / FINE;
const MAP = `uniform sampler2D windowMap; uniform vec2 windowMid; uniform float windowOn;
  const vec3 WINDOW_TINT = vec3(1.0, 0.85, 0.71);`;
// Every shader of the world has one of these two in it, and takes the longer to be made for it: they are kept short.
/** The light on what is somewhere and faces a way: `from` points to where more of it is. */
export const WINDOWLIGHT = `
  ${MAP}
  vec3 fromWindows(vec3 here, vec3 faces) {
    vec2 at = (here.xz - windowMid) / ${MAP_M.toFixed(1)} + 0.5;
    vec3 lit = textureLod(windowMap, at, 0.0).rga;
    float all = lit.r + lit.g + 1e-4, up = here.y - lit.b / all, side = length(faces.xz);
    vec2 more = vec2(textureLod(windowMap, at + vec2(${(1.5 / MAP_PX).toFixed(6)}, 0.0), 0.0).g, textureLod(windowMap, at + vec2(0.0, ${(1.5 / MAP_PX).toFixed(6)}), 0.0).g) - lit.g;
    vec3 from = vec3(more / (length(more) + 0.02 * all), 0.88).xzy;
    float level = mix(lit.r, lit.g, clamp((up - (${LOW_M})) / ${(HIGH_M - LOW_M).toFixed(2)}, 0.0, 1.0)) * exp(0.45 * min(up, 0.0)) * (1.0 - smoothstep(1.1 + 1.5 * side, 2.4 + 2.6 * side, up));
    return WINDOW_TINT * (${(POWER / 0.88).toFixed(2)} * level * max(0.0, dot(faces, from)));
  }`;
/** The same for the sides of trains, roughly. */
export const WINDOWLIGHT_ON_TRAINS = `
  ${MAP}
  vec3 fromWindows(vec3 here, vec3 faces) {
    vec4 lit = textureLod(windowMap, (here.xz - windowMid) / ${MAP_M.toFixed(1)} + 0.5, 0.0);
    return WINDOW_TINT * (${(POWER / 2).toFixed(2)} * lit.g * length(faces.xz) * (1.0 - smoothstep(2.6, 5.0, here.y - lit.a / (lit.r + lit.g + 1e-4))));
  }`;
