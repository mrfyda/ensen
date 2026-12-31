// CAB LIGHT — what of the world's light finds its way to the windows of the cab: the sun, as
// far as no house, hill, roof or tunnel is in its way at each of them; the platform lamps and the
// lit windows of other trains that go by; and the sky and the land that polished things mirror.
//
// Whether the sun reaches a window is read off the shadow maps of the view outside, at a few points
// of each. The answer comes back a picture or two later, so that nobody waits for the graphics card.

import * as THREE from "three";

import { haze } from "./haze.ts";
import { skyLook } from "./skies.ts";
import { sunMaps, SUNLIGHT } from "./sun-shadows.ts";
import { lampLight } from "./tunnels.ts";

import type { Light } from "./light.ts";
import type { LitCar } from "./window-light.ts";

/** A flat opening: its middle, and from there to its right edge and its upper one, in metres from the Driver's eye: x right, y up, z back. */
export interface Opening { at: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3 }
/** A lamp as it stands from the Driver's eye, how large it is (m), and what it gives at a metre. */
export interface CabLamp { at: THREE.Vector3; color: THREE.Color; sizeM: number }
export interface CabLight {
  /** Towards the sun, and its light; black where there is none. `softness`: half its breadth as a tangent, wide behind a veil of cloud. */
  sun: { way: THREE.Vector3; color: THREE.Color; softness: number };
  /** Of each opening, a row: how much of the sun gets to it, `ALONG` places from its left to its right by four from its foot up. */
  seen: Uint8Array;
  lamps: CabLamp[];
  /** Of the sky overhead and at the horizon, and of the land. */
  mirrors: { top: THREE.Color; low: THREE.Color; land: THREE.Color };
}

/** `OPENINGS`: the most a cab may have. */
export const ALONG = 8, OPENINGS = 8, LAMPS = 4;
/** How far off a lamp still tells in the cab, and how far out from a window it is asked for the sun (m). */
const REACH_M = 20, OUT_M = 0.45;
/** Sizes of lamps: a tube under its glass, and a window of a saloon. */
const TUBE_M = 0.22, WINDOW_M = 0.55;
/** A saloon's windows: so far apart, off the middle of the car, and above the rail (m). By eye, between the types. */
const WINDOWS = { apartM: 2.6, sideM: 1.45, upM: 2.7 };
/** What a lamp gives a metre off, for one that gives a platform under it 4.2 m lower what `lampLight` says; and a window of a saloon, a square metre of 100 cd or so: a fifth of what the lamp gives, at a track's distance. ESTIMATES. */
const LAMP_POWER = 4.2 ** 2, SALOON = new THREE.Color(1.0, 0.93, 0.8).multiplyScalar(5.5);
const LOOK_AGAIN_S = 0.5;
/** Seconds to go over from one answer about the sun to the next, which come about twenty times a second. */
const EASE_S = 0.05;

const PROBE = {
  vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `
    precision highp sampler2DShadow;
    uniform sampler2DShadow sunMap; uniform mat4 stand; uniform vec3 openAt[${OPENINGS}], openX[${OPENINGS}], openY[${OPENINGS}];
    ${SUNLIGHT.replace("directionalShadowMap[0]", "sunMap").replace("NUM_DIR_LIGHT_SHADOWS > 0", "1 > 0")}
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      vec3 at = openAt[p.y], x = openX[p.y], y = openY[p.y], out_ = -normalize(cross(x, y)) * ${OUT_M.toFixed(2)};
      float along = (float(p.x) + 0.5) / ${ALONG / 2}.0 - 1.0;
      vec4 gets;
      for (int k = 0; k < 4; k++) gets[k] = sunlight((stand * vec4(at + x * along + y * (float(k) - 1.5) * 0.5 + out_, 1.0)).xyz, vec3(0.0));
      gl_FragColor = gets;
    }`,
};

export class CabLightWatch {
  readonly light: CabLight = {
    sun: { way: new THREE.Vector3(0, 1, 0), color: new THREE.Color(0), softness: 0.006 }, seen: new Uint8Array(ALONG * OPENINGS * 4), lamps: [],
    mirrors: { top: new THREE.Color(), low: new THREE.Color(), land: new THREE.Color() },
  };
  private readonly renderer: THREE.WebGLRenderer;
  private readonly sun: THREE.DirectionalLight;
  private readonly world: THREE.Object3D;
  private readonly lampglass: THREE.Material;
  private readonly target = new THREE.WebGLRenderTarget(ALONG, OPENINGS, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private readonly stand = new THREE.Matrix4();
  private readonly probe = new THREE.ShaderMaterial({
    ...PROBE, defines: { USE_SHADOWMAP: "" }, depthTest: false, depthWrite: false,
    uniforms: { ...sunMaps, sunMap: { value: null }, stand: { value: this.stand }, openAt: { value: [] }, openX: { value: [] }, openY: { value: [] } },
  });
  private readonly flat = new THREE.Scene();
  private readonly plain = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly answer = new Uint8Array(ALONG * OPENINGS * 4);
  private readonly glass = new Map<THREE.BufferGeometry, THREE.Vector3[]>();
  private readonly eased = new Float32Array(ALONG * OPENINGS * 4);
  private easedMs = 0;
  private near: THREE.Mesh[] = [];
  private lookedMs = -Infinity;
  private asked = false;

  constructor(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight, world: THREE.Object3D, lampglass: THREE.Material) {
    this.renderer = renderer; this.sun = sun; this.world = world; this.lampglass = lampglass;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.probe);
    sheet.frustumCulled = false;                             // its camera stands where the cab is
    this.flat.add(sheet);
  }

  /**
   * For the picture just taken: `stand` puts a place in the cab in the scene, `openings` are the cab's, `darkAt` says how far a place so many
   * metres behind the Driver's eye is inside a tunnel, and `cars` are the lit ones that are near.
   */
  follow(stand: THREE.Matrix4, openings: Opening[], light: Light, darkAt: (behindM: number) => number, cars: LitCar[]): void {
    const { sun, seen, mirrors } = this.light, back = stand.clone().invert(), here = darkAt(0);
    this.stand.copy(stand);
    sun.way.copy(light.sun).transformDirection(back);
    sun.color.copy(this.sun.color).multiplyScalar(light.sun.y > -0.02 ? this.sun.intensity : 0);
    sun.softness = skyLook.sunBare.value ? 0.006 : 0.09;
    mirrors.top.copy(skyLook.skyTop.value).multiplyScalar(1 - here); mirrors.low.copy(haze.hazeLow.value).multiplyScalar(1 - here); mirrors.land.copy(haze.landLight.value).multiplyScalar(1 - here);
    if (sun.color.r > 0) this.ask(openings);
    const now = performance.now(), k = 1 - Math.exp(-(now - this.easedMs) / 1000 / EASE_S);
    this.easedMs = now;
    for (const [row, { at }] of openings.entries()) {
      const open = 1 - darkAt(at.z);
      for (let i = row * ALONG * 4; i < (row + 1) * ALONG * 4; i++) seen[i] = (this.eased[i] += (this.answer[i] - this.eased[i]) * k) * open;
    }
    this.light.lamps = this.lampsNear(back, light.night, here, cars);
  }

  private ask(openings: Opening[]): void {
    const map = this.sun.shadow.map?.depthTexture;
    if (this.asked || !map) return;
    this.asked = true;
    const { renderer, probe: { uniforms }, target } = this, before = renderer.getRenderTarget(), { needsUpdate } = renderer.shadowMap;
    uniforms.sunMap.value = map;
    for (const [name, of] of [["openAt", "at"], ["openX", "x"], ["openY", "y"]] as const) uniforms[name].value = Array.from({ length: OPENINGS }, (_, i) => (openings[i] ?? openings[0])[of]);
    this.plain.position.setFromMatrixPosition(this.stand);
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(target);
    renderer.render(this.flat, this.plain);
    renderer.setRenderTarget(before);
    renderer.shadowMap.needsUpdate = needsUpdate;
    renderer.readRenderTargetPixelsAsync(target, 0, 0, ALONG, OPENINGS, this.answer).catch(() => {}).finally(() => { this.asked = false; });
  }

  /** The lamps that tell most in the cab. One that is hardly in reach gives hardly any light, so that none comes or goes at once. */
  private lampsNear(back: THREE.Matrix4, night: number, dark: number, cars: LitCar[]): CabLamp[] {
    const all: { lamp: CabLamp; tells: number }[] = [], at = new THREE.Vector3(), own = new THREE.Matrix4();
    const add = (color: THREE.Color, power: number, sizeM: number) => {
      const far = at.length(), fades = Math.max(0, 1 - (far / REACH_M) ** 2) ** 2, tells = (power * fades) / Math.max(1, far * far);
      if (tells > 1e-3) all.push({ lamp: { at: at.clone(), color: color.clone().multiplyScalar(power * fades), sizeM }, tells });
    };
    const lit = Math.max(night, dark);
    if (lit > 0.01) {
      this.look();
      const color = lampLight.outside.value.clone().lerp(lampLight.inside.value, dark);
      for (const mesh of this.near) {
        own.multiplyMatrices(back, mesh.matrixWorld);
        for (const middle of this.middles(mesh.geometry)) { at.copy(middle).applyMatrix4(own); add(color, LAMP_POWER, TUBE_M); }
      }
      for (const { car, print, eyes } of cars) {
        own.multiplyMatrices(back, car.matrixWorld);
        const half = Math.max(0, print.width * 0.3 / 2 - 9), eye = at.set(0, 0, 0).applyMatrix4(own.clone().invert()), side = Math.sign(eye.z) * WINDOWS.sideM, along = eye.x;
        for (let k = Math.ceil((along - 6 - print.middleM) / WINDOWS.apartM); print.middleM + k * WINDOWS.apartM < along + 6; k++) {
          const x = print.middleM + k * WINDOWS.apartM;
          if (Math.abs(x - print.middleM) > half) continue;
          at.set(x, WINDOWS.upM, side).applyMatrix4(own);
          add(SALOON, eyes, WINDOW_M);
        }
      }
    }
    return all.sort((a, b) => b.tells - a.tells).slice(0, LAMPS).map(({ lamp }) => lamp);
  }

  /** Finds the lamps of the platforms near by; they stand still, so now and then will do. */
  private look(): void {
    const now = performance.now();
    if (now - this.lookedMs < LOOK_AGAIN_S * 1000) return;
    this.lookedMs = now;
    this.near = [];
    this.world.traverse((it) => { if (it instanceof THREE.Mesh && it.material === this.lampglass) this.near.push(it); });
  }

  /** The middle of each lamp in a mesh of many, which are boxes of 24 corners. */
  private middles(g: THREE.BufferGeometry): THREE.Vector3[] {
    let all = this.glass.get(g);
    if (!all) {
      const p = g.getAttribute("position"), box = new THREE.Box3(), v = new THREE.Vector3();
      all = Array.from({ length: Math.floor(p.count / 24) }, (_, i) => { box.makeEmpty(); for (let k = 0; k < 24; k++) box.expandByPoint(v.fromBufferAttribute(p, 24 * i + k)); return box.getCenter(new THREE.Vector3()); });
      this.glass.set(g, all);
      g.addEventListener("dispose", () => this.glass.delete(g));
    }
    return all;
  }

  dispose(): void { this.target.dispose(); this.probe.dispose(); }
}
