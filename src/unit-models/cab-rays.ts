// CAB RAYS — whether a way through a cab goes out at one of its windows: asked by every point of it for
// the sun, for lamps and for what it mirrors. A window is a flat opening with round corners; in the way
// stand level ledges that end at a line, screens, and rods such as levers and wipers. Edges are as soft
// as the light is broad and the edge far. All in the metres and axes of the cab's file.

import * as THREE from "three";

import { ALONG, LAMPS, OPENINGS } from "../route/cab-light.ts";

import type { CabLight, Opening } from "../route/cab-light.ts";

interface Rect { at: THREE.Vector3Tuple; x: THREE.Vector3Tuple; y: THREE.Vector3Tuple }
/** What light comes in by, and what stands in its way (blender/lib/cab.py). */
export interface CabShape {
  eye: THREE.Vector3Tuple; windows: (Rect & { round: number })[]; screens: Rect[]; ledges: { y: number; line: [number, number][] }[];
  rods: { a: THREE.Vector3Tuple; b: THREE.Vector3Tuple; r: number; part?: string }[];
}
/** A face that lights what is round it: its middle, which way it looks, and how much it gives, by its size. */
export interface Emitter { at: THREE.Vector3; out: THREE.Vector3; color: THREE.Color }

const EMITTERS = 4, LINE_PX = 256;
/** By eye: how much brighter than outside the eye takes what comes into a cab, which has got used to less light there. The sky has its own (cab-view.ts). */
const SUN_IN = 3.2, LAMPS_IN = 2.4, MIRRORED = 2.6;
/** How much of its colour the sky loses to an eye that is used to it, as elsewhere (daylight.ts). */
const CALM = 0.6;

export const CAB_RAYS = `
  #define WINDOWS ${OPENINGS}
  uniform vec4 winAt[WINDOWS], winX[WINDOWS], winY[WINDOWS], shutAt[SCREENS], shutX[SCREENS], shutY[SCREENS], rodA[RODS]; uniform vec3 rodB[RODS];
  uniform sampler2D ledgeLines, sunSeen; uniform vec2 ledgeY, ledgeX;
  uniform vec3 cabSun, sunWay, mirrorTop, mirrorLow, mirrorLand; uniform float sunSoft;
  uniform int lampCount; uniform vec4 lampAt[${LAMPS}]; uniform vec3 lampColor[${LAMPS}];
  uniform vec3 emitAt[${EMITTERS}], emitOut[${EMITTERS}], emitLight[${EMITTERS}];

  /** How much of a light that far off, \`soft\` broad as a tangent, is seen from p along w; and where the way goes out: from 0 to 1 across the window and up it, and which. */
  float wayOut(vec3 p, vec3 w, float soft, float upTo, float fine, out vec3 where) {
    float open = 0.0, far = upTo;
    where = vec3(0.0);
    for (int i = 0; i < WINDOWS; i++) {
      vec3 n = cross(winX[i].xyz, winY[i].xyz), off = winAt[i].xyz - p;
      float down = dot(w, n), t = dot(off, n) / down;
      if (down > -0.004 || t <= 0.0 || t > upTo) continue;
      vec3 q = w * t - off;
      vec2 on = vec2(dot(q, winX[i].xyz), dot(q, winY[i].xyz)), size = vec2(winX[i].w, winY[i].w), e = abs(on) - size + winAt[i].w;
      float past = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - winAt[i].w, blur = t * soft + fine, one = 1.0 - smoothstep(-blur, blur, past);
      if (one > open) { open = one; far = t; where = vec3(on / size * 0.5 + 0.5, float(i)); }
    }
    if (open <= 0.0) return 0.0;
    for (int k = 0; k < 2; k++) {
      float t = (ledgeY[k] - p.y) / w.y;
      if (abs(w.y) < 1e-3 || t < 0.004 || t > far) continue;
      vec2 on = p.xz + w.xz * t;
      float blur = t * soft + fine;
      open *= smoothstep(-blur, blur, on.y - textureLod(ledgeLines, vec2((on.x - ledgeX.x) / (ledgeX.y - ledgeX.x), (float(k) + 0.5) * 0.5), 0.0).r);
    }
    for (int i = 0; i < SCREENS; i++) {
      vec3 n = cross(shutX[i].xyz, shutY[i].xyz), off = shutAt[i].xyz - p;
      float t = dot(off, n) / dot(w, n);
      if (t < 0.075 || t > far) continue;
      vec3 q = w * t - off;
      vec2 e = abs(vec2(dot(q, shutX[i].xyz), dot(q, shutY[i].xyz))) - vec2(shutX[i].w, shutY[i].w);
      float blur = t * soft + fine;
      open *= smoothstep(-blur, blur, max(e.x, e.y));
    }
    return open;
  }
  /** How much of it is left by levers and the like. */
  float pastRods(vec3 p, vec3 w, float soft, float fine) {
    float open = 1.0;
    for (int i = 0; i < RODS; i++) {
      vec3 ab = rodB[i] - rodA[i].xyz, off = p - rodA[i].xyz;
      float b = dot(w, ab), d = dot(w, off), s = clamp((dot(ab, off) - b * d) / max(dot(ab, ab) - b * b, 1e-7), 0.0, 1.0), t = b * s - d, r = rodA[i].w;
      if (t < 2.2 * r + 0.003) continue;
      float blur = t * soft + fine;
      open *= smoothstep(-blur, blur, length(off + w * t - ab * s) - r);
    }
    return open;
  }
  /** How much of the sun gets to that place of a window. */
  float sunAtWindow(vec3 where) {
    vec4 s = texture2D(sunSeen, vec2(clamp(where.x, ${(0.5 / ALONG).toFixed(4)}, ${(1 - 0.5 / ALONG).toFixed(4)}), (where.z + 0.5) / float(WINDOWS)));
    float v = clamp(where.y * 4.0 - 0.5, 0.0, 3.0);
    return v < 1.0 ? mix(s.x, s.y, v) : v < 2.0 ? mix(s.y, s.z, v - 1.0) : mix(s.z, s.w, v - 2.0);
  }`;

/** In place of three.js' own lights that move, and of what it mirrors. \`vAt\` is the place in the cab, \`fell\` the light of the sky there. */
export const CAB_LIT = `
  vec3 faces = inverseTransformDirection(normal, viewMatrix), where;
  float fine = 0.0008 + 0.0006 * length(vViewPosition);
  if (cabSun.r > 0.0 && dot(faces, sunWay) > 0.0) {
    float open = wayOut(vAt, sunWay, sunSoft, 60.0, fine, where);
    if (open > 0.0) open *= sunAtWindow(where);
    if (open > 0.0) {
      directLight.direction = normalize((viewMatrix * vec4(sunWay, 0.0)).xyz);
      directLight.color = cabSun * open * pastRods(vAt, sunWay, sunSoft, fine);
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }
  for (int i = 0; i < lampCount; i++) {
    vec3 way = lampAt[i].xyz - vAt;
    float far = length(way), soft = lampAt[i].w / far;
    way /= far;
    if (dot(faces, way) <= 0.0) continue;
    float open = wayOut(vAt, way, soft, far, fine, where);
    if (open <= 0.0) continue;
    directLight.direction = normalize((viewMatrix * vec4(way, 0.0)).xyz);
    directLight.color = lampColor[i] * open * pastRods(vAt, way, soft, fine) / (far * far);
    RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }
  for (int i = 0; i < ${EMITTERS}; i++) {
    vec3 way = emitAt[i] - vAt;
    float far = dot(way, way) + 0.004;
    way *= inversesqrt(far);
    irradiance += emitLight[i] * (max(dot(faces, way), 0.0) * max(-dot(way, emitOut[i]), 0.0) / far);
  }
  {
    vec3 way = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
    float soft = 0.012 + 0.9 * material.roughness * material.roughness, open = wayOut(vAt, way, soft, 60.0, fine, where), rim = 0.03 + soft;
    vec3 out_ = mix(mirrorLand, mix(mirrorLow, mirrorTop, smoothstep(0.05, 0.9, way.y)), smoothstep(-rim, rim, way.y));
    radiance += mix((cabSky * 0.05 + cabRest * 0.35) * (0.25 + 0.75 * smoothstep(0.0, 0.16, dot(fell, vec3(0.333)))), out_, open);
  }`;

const pad = <T>(list: T[], size: number, blank: T): T[] => Array.from({ length: size }, (_, i) => list[i] ?? blank);

/** What the shader asks of a cab and of its light. `stand` tells how a moving part stands now. */
export class CabRays {
  readonly defines: Record<string, number>;
  readonly uniforms: Record<string, THREE.IUniform>;
  readonly openings: Opening[];
  private readonly shape: CabShape;
  private readonly eye: THREE.Vector3;
  private readonly seen = new THREE.DataTexture(new Uint8Array(ALONG * OPENINGS * 4), ALONG, OPENINGS);
  private readonly moving: { i: number; part: string; a: THREE.Vector3; b: THREE.Vector3 }[];

  constructor(shape: CabShape, emitters: Emitter[]) {
    this.shape = shape;
    this.eye = new THREE.Vector3().fromArray(shape.eye);
    const v = (p: THREE.Vector3Tuple) => new THREE.Vector3(...p), axis = (p: THREE.Vector3Tuple) => { const a = v(p), long = a.length(); return new THREE.Vector4(a.x / long, a.y / long, a.z / long, long); };
    const { windows, screens, ledges, rods } = shape, [x0, x1] = [ledges[0].line[0][0], ledges[0].line.at(-1)![0]];
    if (windows.length !== OPENINGS || ledges.length !== 2) throw new Error("a baked cab has five windows and two ledges");
    const lines = new Float32Array(LINE_PX * 2);
    ledges.forEach(({ line }, k) => {
      for (let i = 0; i < LINE_PX; i++) {
        const x = x0 + ((i + 0.5) / LINE_PX) * (x1 - x0), n = Math.max(1, line.findIndex(([at]) => at >= x)), [[xa, za], [xb, zb]] = [line[n - 1], line[n]];
        lines[k * LINE_PX + i] = za + ((x - xa) / (xb - xa)) * (zb - za);
      }
    });
    const half = new THREE.DataTexture(Uint16Array.from(lines, THREE.DataUtils.toHalfFloat), LINE_PX, 2, THREE.RedFormat, THREE.HalfFloatType);
    for (const t of [half, this.seen]) { t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; }
    this.openings = windows.map(({ at, x, y }) => ({ at: v(at).sub(this.eye), x: v(x), y: v(y) }));
    this.moving = rods.flatMap(({ a, b, part }, i) => (part ? [{ i, part, a: v(a), b: v(b) }] : []));
    this.defines = { SCREENS: screens.length, RODS: rods.length };
    const nothing = { at: new THREE.Vector3(), out: new THREE.Vector3(0, 1, 0), color: new THREE.Color(0) }, lit = pad(emitters, EMITTERS, nothing);
    this.uniforms = {
      winAt: { value: windows.map(({ at, round }) => new THREE.Vector4(...at, round)) }, winX: { value: windows.map(({ x }) => axis(x)) }, winY: { value: windows.map(({ y }) => axis(y)) },
      shutAt: { value: screens.map(({ at }) => new THREE.Vector4(...at, 0)) }, shutX: { value: screens.map(({ x }) => axis(x)) }, shutY: { value: screens.map(({ y }) => axis(y)) },
      rodA: { value: rods.map(({ a, r }) => new THREE.Vector4(...a, r)) }, rodB: { value: rods.map(({ b }) => v(b)) },
      ledgeLines: { value: half }, ledgeY: { value: new THREE.Vector2(ledges[0].y, ledges[1].y) }, ledgeX: { value: new THREE.Vector2(x0, x1) }, sunSeen: { value: this.seen },
      cabSun: { value: new THREE.Color(0) }, sunWay: { value: new THREE.Vector3(0, 1, 0) }, sunSoft: { value: 0.006 },
      mirrorTop: { value: new THREE.Color() }, mirrorLow: { value: new THREE.Color() }, mirrorLand: { value: new THREE.Color() },
      lampCount: { value: 0 }, lampAt: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, lampColor: { value: Array.from({ length: LAMPS }, () => new THREE.Color()) },
      emitAt: { value: lit.map((e) => e.at) }, emitOut: { value: lit.map((e) => e.out) }, emitLight: { value: lit.map((e) => e.color) },
    };
  }

  /** Rods that belong to a part go with it. */
  follow(standOf: (part: string) => THREE.Matrix4): void {
    const { rodA, rodB } = this.uniforms, at = new THREE.Vector3();
    for (const { i, part, a, b } of this.moving) {
      const m = standOf(part);
      at.copy(a).applyMatrix4(m); (rodA.value[i] as THREE.Vector4).set(at.x, at.y, at.z, this.shape.rods[i].r);
      (rodB.value[i] as THREE.Vector3).copy(b).applyMatrix4(m);
    }
  }

  /** Takes in what is outside, or with nothing known of it only the light of the sky. Returns how much of the sun's light is thrown back about the cab. */
  take(sky: THREE.Color, into: CabLight | null): number {
    const u = this.uniforms;
    if (!into) {
      u.cabSun.value.setScalar(0); u.lampCount.value = 0;
      u.mirrorTop.value.copy(sky).multiplyScalar(0.3); u.mirrorLow.value.copy(sky).multiplyScalar(0.3); u.mirrorLand.value.copy(sky).multiplyScalar(0.12);
      return 0;
    }
    const { sun, seen, lamps, mirrors } = into;
    u.cabSun.value.copy(sun.color).multiplyScalar(SUN_IN); u.sunWay.value.copy(sun.way); u.sunSoft.value = sun.softness;
    for (const [name, color] of [["mirrorTop", mirrors.top], ["mirrorLow", mirrors.low], ["mirrorLand", mirrors.land]] as const) {
      const grey = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
      u[name].value.setRGB(grey, grey, grey).lerp(color, 1 - CALM).multiplyScalar(MIRRORED);
    }
    this.seen.image.data!.set(seen);
    this.seen.needsUpdate = true;
    u.lampCount.value = lamps.length;
    lamps.forEach(({ at, color, sizeM }, i) => { u.lampAt.value[i].set(at.x + this.eye.x, at.y + this.eye.y, at.z + this.eye.z, sizeM); u.lampColor.value[i].copy(color).multiplyScalar(LAMPS_IN); });
    if (!sun.color.r) return 0;
    let enters = 0;
    this.openings.forEach(({ x, y }, row) => {
      let mean = 0;
      for (let i = 0; i < ALONG * 4; i++) mean += seen[row * ALONG * 4 + i] / (255 * ALONG * 4);
      enters += mean * 4 * Math.max(0, -new THREE.Vector3().crossVectors(x, y).dot(sun.way));
    });
    return enters * 0.0042 * SUN_IN * (0.3 * sun.color.r + 0.6 * sun.color.g + 0.1 * sun.color.b);
  }
}
