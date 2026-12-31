// CAB RAYS — whether a way through a cab goes out at one of its windows: asked by every point of it for
// the sun, for lamps and for what it mirrors. A window is a flat opening with round corners; in the way
// stand level ledges that end at a line, screens, and rods such as levers and wipers. Edges are as soft
// as the light is broad and the edge far. All in the metres and axes of the cab's file.

import * as THREE from "three";

import { ALONG, LAMPS, OPENINGS } from "../route/cab-light.ts";
import { WINDOW_LIGHTS } from "../route/window-lights.ts";

import type { CabLight, Opening } from "../route/cab-light.ts";

interface Rect { at: THREE.Vector3Tuple; x: THREE.Vector3Tuple; y: THREE.Vector3Tuple }
/** What light comes in by, and what stands in its way (blender/lib/cab.py). */
export interface CabShape {
  eye: THREE.Vector3Tuple; windows: (Rect & { round: number })[]; screens: Rect[]; ledges: { y: number; line: [number, number][] }[];
  rods: { a: THREE.Vector3Tuple; b: THREE.Vector3Tuple; r: number; part?: string }[];
  /** Whose light it is where little of the window lights reaches a place: of the highest, which come in over a hood, or, left out, of all alike. */
  reach?: "highest";
  /** How much of the sun's light counts, for an eye that so much light of the sky has made used to more; left out, all. */
  sun?: number;
  /** How many times as bright as elsewhere what is outside is seen in polished paint and glass; left out, once. */
  gloss?: number;
  /** How much of its colour the sky loses in what is mirrored, from 0 to 1; left out, as elsewhere. */
  calm?: number;
  /** By which share of metal a varnished paint is told from others; left out, none is. */
  varnish?: number;
}
/** A face that lights what is round it: its middle, which way it looks, and how much it gives, by its size. */
export interface Emitter { at: THREE.Vector3; out: THREE.Vector3; color: THREE.Color }

const EMITTERS = 3, LINE_PX = 256;
/** The sun stands so far off (m): far enough for a cab, and near enough for a graphics card to count with. */
const SUN_M = 1000;
/** By eye: how much brighter than outside the eye takes what comes into a cab, which has got used to less light there. The sky has its own (cab-view.ts). */
const SUN_IN = 2.8, LAMPS_IN = 2.4, MIRRORED = 2.6;
/** By eye: how much of the sun's light varnished paint and brushed steel take, so that they keep their colour, and how much brighter still they mirror the windows. */
const SUN_ON_VARNISH = 0.45, VARNISH_SHINES = 8;
/** By eye: how much of the sun's light a print takes in a cab made in Blender, so that white labels, dials and paper can still be read in it. */
const SUN_ON_PRINTS = 0.5;
/** How much of its colour the sky loses to an eye that is used to it, as elsewhere (daylight.ts). */
const CALM = 0.6;

export const CAB_RAYS = `
  #define DULL 0.43
  uniform vec4 winAt[WINDOWS], winX[WINDOWS], winY[WINDOWS]; uniform vec4 winIn[WINDOWS]; uniform vec4 rodA[RODS]; uniform vec3 rodB[RODS];
  #if SCREENS > 0
  uniform vec4 shutAt[SCREENS], shutX[SCREENS], shutY[SCREENS];
  #endif
  uniform sampler2D ledgeLines, sunSeen; uniform vec2 ledgeY, ledgeX;
  uniform vec3 mirrorTop, mirrorLow, mirrorLand; uniform float sunOn;
  uniform int lightCount; uniform vec4 lightAt[${LAMPS + 1}]; uniform vec3 lightColor[${LAMPS + 1}];
  uniform vec3 emitAt[${EMITTERS}], emitOut[${EMITTERS}], emitLight[${EMITTERS}];

  /**
   * How much of a light that far off, \`soft\` broad as a tangent, is seen from p along w; and where the way goes out: from 0 to 1 across the
   * window and up it, and which. Nothing in a cab's walls stands out, so it goes out at the first wall it comes to, or not at all; of several
   * windows in one wall, at the one it comes nearest to.
   */
  float wayOut(vec3 p, vec3 w, float soft, float upTo, float fine, out vec3 where) {
    float far = upTo, by = -1.0, beside = 0.0;
    vec4 middle = vec4(0.0), along = middle, up = middle;
    for (int i = 0; i < WINDOWS; i++) {                      // counted, never looked up: a graphics card is slow to find what it could not foresee
      float down = dot(w, winIn[i].xyz), t = (winIn[i].w - dot(p, winIn[i].xyz)) / down;
      if (down >= -0.004 || t <= 0.0 || t > far + 0.001) continue;
      vec3 at = p + w * t - winAt[i].xyz;
      float past = max(abs(dot(at, winX[i].xyz)) - winX[i].w, abs(dot(at, winY[i].xyz)) - winY[i].w);
      if (t < far - 0.001 || past < beside) { far = t; by = float(i); beside = past; middle = winAt[i]; along = winX[i]; up = winY[i]; }
    }
    where = vec3(0.0);
    if (by < 0.0) return 0.0;
    vec3 out_ = p + w * far - middle.xyz;
    vec2 on = vec2(dot(out_, along.xyz), dot(out_, up.xyz)), size = vec2(along.w, up.w), e = abs(on) - size + middle.w;
    float edge = far * soft + fine, open = 1.0 - smoothstep(-edge, edge, length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - middle.w);
    if (open <= 0.0) return 0.0;
    where = vec3(on / size * 0.5 + 0.5, by);
    for (int k = 0; k < 2; k++) {
      float t = (ledgeY[k] - p.y) / w.y;
      if (abs(w.y) < 1e-3 || t < 0.004 || t > far) continue;
      vec2 on = p.xz + w.xz * t;
      float blur = t * soft + fine;
      open *= smoothstep(-blur, blur, on.y - textureLod(ledgeLines, vec2((on.x - ledgeX.x) / (ledgeX.y - ledgeX.x), (float(k) + 0.5) * 0.5), 0.0).r);
    }
    #if SCREENS > 0
    for (int i = 0; i < SCREENS; i++) {
      vec3 n = cross(shutX[i].xyz, shutY[i].xyz), off = shutAt[i].xyz - p;
      float t = dot(off, n) / dot(w, n);
      if (t < 0.075 || t > far) continue;
      vec3 q = w * t - off;
      vec2 e = abs(vec2(dot(q, shutX[i].xyz), dot(q, shutY[i].xyz))) - vec2(shutX[i].w, shutY[i].w);
      float blur = t * soft + fine;
      open *= smoothstep(-blur, blur, max(e.x, e.y));
    }
    #endif
    return open;
  }
  float pow5(float x) { float y = x * x; return y * y * x; }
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
    vec4 s = texture2D(sunSeen, vec2(clamp(where.x, ${(0.5 / ALONG).toFixed(4)}, ${(1 - 0.5 / ALONG).toFixed(4)}), (where.z + 0.5) / ${OPENINGS}.0));
    float v = clamp(where.y * 4.0 - 0.5, 0.0, 3.0);
    return v < 1.0 ? mix(s.x, s.y, v) : v < 2.0 ? mix(s.y, s.z, v - 1.0) : mix(s.z, s.w, v - 2.0);
  }`;

/** The window lights, first those that throw shadows, by the light of the sky here, as cab-view.ts has them in the cabs that are lit live. */
const HEIGHT = ([x, y, z]: readonly number[]) => y / Math.hypot(x, y, z), BEAMS = WINDOW_LIGHTS.filter(([, , z]) => z < 0.5).sort((a, b) => HEIGHT(b) - HEIGHT(a)), BEHIND = WINDOW_LIGHTS.filter(([, , z]) => z >= 0.5), BEAMS_WHOLE = BEAMS.reduce((sum, [, , , share]) => sum + share, 0), BEAMS_IN = 1.9 / 6.6;
const glintOf = ([x, y, z, share]: (typeof WINDOW_LIGHTS)[number]) => { const l = Math.hypot(x, y, z); return `
    way = vec3(${[x, y, z].map((v) => (v / l).toFixed(4)).join(", ")}); square = ${share.toFixed(2)} * max(dot(faces, way), 0.0); half_ = normalize(way + eyes);
    nh = max(dot(faces, half_), 0.0); lh = max(dot(way, half_), 0.0); d = nh * nh * (wide - 1.0) + 1.0;
    on += square; d = square * wide / (d * d * (0.4 + 4.0 * lh * lh * (material.roughness + 0.5)));${z < 0.5 ? `
    #ifdef HIGHEST
    d *= clamp(rest / max(square, 1e-4), 0.0, 1.0); rest = max(0.0, rest - square);
    #endif` : ""}
    gleam += d * vec2(1.0, pow5(1.0 - lh));`; };
/** For a material in which what is polished mirrors the room of bright windows that cab-view.ts makes up, and not what is outside, and has the glint of the window lights. */
export const SHINE = { ROOM: "", BEAM: "" };
/** What they give and their glint, all told: a few fixed terms, for they stand still. */
const GLINTS = `
  #ifdef BEAM
  {
    #ifdef AS_CODE
    float reach = beams();
    #else
    float reach = 0.55 * max(0.0, seen - 0.05);          // by eye, from how the two go together in the cabs that have both
    #endif
    reach *= ${BEAMS_WHOLE.toFixed(3)};
    float wide = a * a + 1e-4, square, nh, lh, d, on = 1e-4, rest = reach;
    vec3 way, half_; vec2 gleam = vec2(0.0);        // and how much of it is seen at a flat angle, where all shines${BEAMS.map(glintOf).join("")}
    #ifndef HIGHEST
    gleam *= reach / on;
    #endif
    on = 0.0;${BEHIND.map(glintOf).join("")}
    vec3 daylight = cabSky * (shines * ${BEAMS_IN.toFixed(4)});
    reflectedLight.directSpecular += daylight * (glint * gleam.x + (1.0 - glint) * gleam.y) * ${(1 / Math.PI).toFixed(4)};
    #ifdef AS_CODE
    reflectedLight.directDiffuse += daylight * (reach + on) * BRDF_Lambert(diffuseColor.rgb * (1.0 - metalnessFactor));
    #endif
  }
  #endif`;

/**
 * In place of three.js' own lights that move, and of what it mirrors. `vAt` is the place in the cab, `fell` the light of the sky there.
 * One loop for the sun and the lamps, and its own few lines of shading: a graphics card pays for code it does not run.
 */
export const CAB_LIT = `
  {
    vec3 faces = inverseTransformDirection(normal, viewMatrix), eyes = inverseTransformDirection(geometryViewDir, viewMatrix), where;
    float fine = 0.0008 + 0.0006 * length(vViewPosition), a = material.roughness * material.roughness, dullSoft = 0.012 + 0.9 * a;
    vec3 mirrored = reflect(-eyes, faces), glint = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor), shone = vec3(0.0), sparkled = vec3(0.0);
    #ifdef VARNISH
    bool varnished = abs(vFinish.y - VARNISH) < 0.01, brushed = vFinish.y > 0.3 && vFinish.y < 0.5;
    #endif
    float seen = dot(fell, vec3(0.333)), barred = seen;     // what is dull mirrors as much of the windows as shines on it
    // Where no light of the sky comes no window is to be seen, and nothing comes in there.
    int asked = seen < 0.0015 ? 0 : lightCount;
    for (int i = 0; i < ${LAMPS + 1}; i++) {
      if (i >= asked) break;
      vec3 way = lightAt[i].xyz - vAt;
      float far = length(way), soft = lightAt[i].w / far;
      way /= far;
      float square = dot(faces, way);
      if (square <= 0.0) continue;
      float open = wayOut(vAt, way, soft, far, fine, where);
      if (open <= 0.0) continue;
      if (i == 0 && sunOn > 0.0) open *= sunAtWindow(where);
      if (vAt.y < RODS_TOP) open *= pastRods(vAt, way, soft, fine);
      vec3 half_ = normalize(way + eyes), light = lightColor[i] * (open * square / (far * far));
      #ifdef VARNISH
      if ((varnished || brushed) && i == 0 && sunOn > 0.0) light *= ${SUN_ON_VARNISH.toFixed(2)};
      #endif
      #ifdef PRINTED
      if (i == 0 && sunOn > 0.0) light *= ${SUN_ON_PRINTS.toFixed(2)};
      #endif
      float nh = max(dot(faces, half_), 0.0), lh = max(dot(way, half_), 0.0), wide = a * a + 1e-4, d = nh * nh * (wide - 1.0) + 1.0;
      shone += light;
      sparkled += light * (wide / (d * d * (0.4 + 4.0 * lh * lh * (material.roughness + 0.5))));
    }
    #ifdef AS_CODE
    float shines = 1.0;
    #elif defined(ROOM)
    // Rims, toggles and small levers have a little metal in their paint, black housings and keys none.
    float shines = step(0.05, vFinish.y);
    #else
    const float shines = 0.0;
    #endif
    #ifdef VARNISH
    if (varnished || brushed) {
      // Seen in it are the windows, clear where it is clean and spread where it is rubbed or scratched, and less of them towards the skyline.
      vec2 spot = spotOn(vFace) * 2.3;
      float rubbed = textureLod(wearMap, spot, 4.0).b, scratched = clamp(6.0 * (texture2D(wearMap, spot).b - rubbed), 0.0, 1.0);
      float spread = wayOut(vAt, mirrored, 0.4, 60.0, fine, where), clear = brushed ? spread : wayOut(vAt, mirrored, 0.07, 60.0, fine, where);
      barred = mix(mix(0.85, 0.2, smoothstep(0.32, 0.56, rubbed)) * (clear - 0.5 * spread) + 0.5 * spread, 0.75 * spread, 0.5 * scratched);
      barred *= ${VARNISH_SHINES.toFixed(1)} * mix(0.3, 1.0, smoothstep(0.1, 0.9, mirrored.y));
    } else
    #endif
    #ifndef AS_CODE
    if (shines < 0.5 && vFinish.x < DULL && seen > 0.0015) barred = wayOut(vAt, mirrored, dullSoft, 60.0, fine, where);
    #endif
    reflectedLight.directDiffuse += shone * BRDF_Lambert(diffuseColor.rgb * (1.0 - metalnessFactor));
    reflectedLight.directSpecular += sparkled * glint * ${(1 / Math.PI).toFixed(4)};
    for (int i = 0; i < ${EMITTERS}; i++) {
      vec3 way = emitAt[i] - vAt;
      float far = dot(way, way) + 0.004;
      way *= inversesqrt(far);
      irradiance += emitLight[i] * (max(dot(faces, way), 0.0) * max(-dot(way, emitOut[i]), 0.0) / far);
    }
    ${GLINTS}
    #ifdef AS_CODE
    // What mirrors nothing (MATT in tools/cab-shapes.ts).
    if (abs(vFinish.z - 0.2) < 0.05) { shines = 0.0; reflectedLight.directSpecular = vec3(0.0); }
    #endif
    #ifdef ROOM
    if (shines > 0.5) radiance += getIBLRadiance(geometryViewDir, normal, material.roughness);
    #endif
    #ifndef AS_CODE
    float rim = 0.03 + dullSoft;
    vec3 beyond = mix(mirrorLand, mix(mirrorLow, mirrorTop, smoothstep(0.05, 0.9, mirrored.y)), smoothstep(-rim, rim, mirrored.y));
    #ifdef VARNISH
    beyond = mix(vec3(dot(beyond, vec3(0.2126, 0.7152, 0.0722))), beyond, 0.4);      // a blue sky would take the red out of the paint
    if (brushed) radiance += 0.35 * barred * beyond;
    if (varnished) reflectedLight.directSpecular += (0.04 + 0.96 * pow5(1.0 - max(dot(faces, eyes), 0.0))) * (beyond * barred + (cabSky * 0.05 + cabRest * 0.35) * (0.25 + 0.75 * smoothstep(0.0, 0.16, seen)));
    else
    #endif
    if (shines < 0.5) radiance += mix((cabSky * 0.05 + cabRest * 0.35) * (0.25 + 0.75 * smoothstep(0.0, 0.16, seen)), beyond, barred);
    #endif
  }`;

const pad = <T>(list: T[], size: number, blank: T): T[] => Array.from({ length: size }, (_, i) => list[i] ?? blank);

/** What the shader asks of a cab and of its light. `stand` tells how a moving part stands now. */
export class CabRays {
  readonly defines: Record<string, number | string>;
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
    if (!windows.length || windows.length > OPENINGS || ledges.length !== 2) throw new Error(`a baked cab has up to ${OPENINGS} windows, and two ledges`);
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
    this.defines = { WINDOWS: windows.length, SCREENS: screens.length, RODS: rods.length, RODS_TOP: ledges[0].y.toFixed(3), ...(shape.reach ? { HIGHEST: "" } : {}), ...(shape.varnish ? { VARNISH: shape.varnish.toFixed(3) } : {}) };
    const nothing = { at: new THREE.Vector3(), out: new THREE.Vector3(0, 1, 0), color: new THREE.Color(0) }, lit = pad(emitters, EMITTERS, nothing);
    this.uniforms = {
      winAt: { value: windows.map(({ at, round }) => new THREE.Vector4(...at, round)) }, winX: { value: windows.map(({ x }) => axis(x)) }, winY: { value: windows.map(({ y }) => axis(y)) }, winIn: { value: windows.map(({ at, x, y }) => { const n = v(x).cross(v(y)).normalize(); return new THREE.Vector4(n.x, n.y, n.z, n.dot(v(at))); }) },
      shutAt: { value: screens.map(({ at }) => new THREE.Vector4(...at, 0)) }, shutX: { value: screens.map(({ x }) => axis(x)) }, shutY: { value: screens.map(({ y }) => axis(y)) },
      rodA: { value: rods.map(({ a, r }) => new THREE.Vector4(...a, r)) }, rodB: { value: rods.map(({ b }) => v(b)) },
      ledgeLines: { value: half }, ledgeY: { value: new THREE.Vector2(ledges[0].y, ledges[1].y) }, ledgeX: { value: new THREE.Vector2(x0, x1) }, sunSeen: { value: this.seen },
      sunOn: { value: 0 },
      mirrorTop: { value: new THREE.Color() }, mirrorLow: { value: new THREE.Color() }, mirrorLand: { value: new THREE.Color() },
      lightCount: { value: 0 },
      lightAt: { value: Array.from({ length: LAMPS + 1 }, () => new THREE.Vector4()) }, lightColor: { value: Array.from({ length: LAMPS + 1 }, () => new THREE.Color()) },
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
      u.sunOn.value = 0; u.lightCount.value = 0;
      u.mirrorTop.value.copy(sky).multiplyScalar(0.3); u.mirrorLow.value.copy(sky).multiplyScalar(0.3); u.mirrorLand.value.copy(sky).multiplyScalar(0.12);
      return 0;
    }
    const { sun, seen, lamps, mirrors } = into;
    for (const [name, color] of [["mirrorTop", mirrors.top], ["mirrorLow", mirrors.low], ["mirrorLand", mirrors.land]] as const) {
      const grey = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
      u[name].value.setRGB(grey, grey, grey).lerp(color, 1 - (this.shape.calm ?? CALM)).multiplyScalar(MIRRORED * (this.shape.gloss ?? 1));
    }
    this.seen.image.data!.set(seen);
    this.seen.needsUpdate = true;
    const dimmed = this.shape.sun ?? 1, shines = sun.color.r > 0 && seen.some((v) => v > 2);
    let n = 0;
    const add = (at: THREE.Vector3, sizeM: number, color: THREE.Color, times: number) => {
      u.lightAt.value[n].set(at.x + this.eye.x, at.y + this.eye.y, at.z + this.eye.z, sizeM); u.lightColor.value[n++].copy(color).multiplyScalar(times);
    };
    if (shines) add(sun.way.clone().multiplyScalar(SUN_M), sun.softness * SUN_M, sun.color, SUN_IN * dimmed * SUN_M ** 2);
    for (const { at, color, sizeM } of lamps) add(at, sizeM, color, LAMPS_IN);
    u.sunOn.value = shines ? 1 : 0; u.lightCount.value = n;
    if (!shines) return 0;
    let enters = 0;
    this.openings.forEach(({ x, y }, row) => {
      let mean = 0;
      for (let i = 0; i < ALONG * 4; i++) mean += seen[row * ALONG * 4 + i] / (255 * ALONG * 4);
      enters += mean * 4 * Math.max(0, -new THREE.Vector3().crossVectors(x, y).dot(sun.way));
    });
    return enters * 0.0042 * SUN_IN * dimmed * (0.3 * sun.color.r + 0.6 * sun.color.g + 0.1 * sun.color.b);
  }
}
