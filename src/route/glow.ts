// GLOW — the lamps of signals and trains, which are seen from much further than their
// size would let them: a disc of their own size near by, and never less than a few
// pixels as far as they can be told.

import * as THREE from "three";

import { make } from "./renderers.ts";

/** A lamp, in metres about the place its group is hung at. It shines the way (dx, dz), and is not seen from behind. */
export interface Lamp { x: number; y: number; z: number; dx: number; dz: number; color: THREE.ColorRepresentation; sizeM: number; shape?: "round" | "level" | "upright" }

/** The least a lamp is drawn as (pixels of a page 1080 high), and where it has faded away (m). */
const LEAST_PX = 5, FADES_M = 2600;
const SHAPES = { round: 0, level: 1, upright: 2 };

const SHADER = {
  vertexShader: `
    attribute vec3 tint; attribute vec2 way; attribute vec2 kind;
    uniform float pixels, least, fades;
    varying vec3 vTint; varying float vSeen, vShape, vCore;
    void main() {
      vec4 eye = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * eye;
      float away = max(0.1, -eye.z), own = kind.x * pixels / away;
      vec3 to = normalize(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz);
      vSeen = smoothstep(0.05, 0.6, dot(vec2(to.x, to.z), way)) * (1.0 - smoothstep(fades * 0.6, fades, away));
      vTint = tint; vShape = kind.y;
      float core = max(own, least);
      vCore = 1.0 / mix(1.6, 3.0, smoothstep(2.0, 1.0, own / least));
      gl_PointSize = core / vCore;
    }`,
  fragmentShader: `
    varying vec3 vTint; varying float vSeen, vShape, vCore;
    uniform float night;
    void main() {
      vec2 p = (gl_PointCoord - 0.5) * 2.0 / vCore;
      if (vShape > 1.5) p.x *= 3.2; else if (vShape > 0.5) p.y *= 3.2;
      float r = vShape > 0.5 ? max(abs(p.x), abs(p.y)) : length(p);
      float disc = 1.0 - smoothstep(0.85, 1.05, r), halo = exp(-1.7 * max(0.0, r - 0.8)) * mix(0.22, 0.6, night) * (1.0 - smoothstep(1.2, 1.0 / vCore, r));
      float a = max(disc, halo) * vSeen;
      if (a < 0.01) discard;
      gl_FragColor = vec4(mix(vTint, vec3(1.0), disc * 0.35 * (1.0 - smoothstep(0.0, 0.7, r))), a);
    }`,
};

export class Glow {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly color = new THREE.Color();
  private room = 0;

  constructor() {
    this.points = make.lamps(new THREE.ShaderMaterial({
      ...SHADER, uniforms: { pixels: { value: 600 }, least: { value: LEAST_PX }, fades: { value: FADES_M }, night: { value: 0 } }, transparent: true, depthWrite: false,
    }));
    this.points.frustumCulled = false;
    this.show([]);
  }

  /** The lamps there are now. */
  show(lamps: Lamp[]): void {
    const g = this.points.geometry;
    if (lamps.length > this.room || !this.room) {
      this.room = Math.max(64, lamps.length * 2);
      g.dispose();
      for (const [name, size] of [["position", 3], ["tint", 3], ["way", 2], ["kind", 2]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(this.room * size), size));
    }
    const at = (name: string) => g.getAttribute(name) as THREE.BufferAttribute, position = at("position"), tint = at("tint"), way = at("way"), kind = at("kind");
    lamps.forEach(({ x, y, z, dx, dz, color, sizeM, shape = "round" }, i) => {
      position.setXYZ(i, x, y, z);
      this.color.set(color).convertLinearToSRGB();               // the shader writes to the page as it is
      tint.setXYZ(i, this.color.r, this.color.g, this.color.b);
      way.setXY(i, dx, dz);
      kind.setXY(i, sizeM, SHAPES[shape]);
    });
    for (const a of [position, tint, way, kind]) a.needsUpdate = true;
    g.setDrawRange(0, lamps.length);
  }

  /** Suits their size to a camera, on a page so many pixels high. */
  see(camera: THREE.PerspectiveCamera, heightPx: number, night: number): void {
    const { pixels, least, night: dark } = this.points.material.uniforms;
    pixels.value = (camera.projectionMatrix.elements[5] * heightPx) / 2;
    least.value = (LEAST_PX * heightPx) / 1080;
    dark.value = night;
  }

  dispose(): void { this.points.geometry.dispose(); this.points.material.dispose(); }
}
