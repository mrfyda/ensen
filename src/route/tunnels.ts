// TUNNELS — the bores our tracks run through: what is inside one, how dark it is
// there, and where its mouths are.
//
// Where a bore is, how wide and how high, comes with the plan (tools/network_tunnels.py).
// ASSUMED: every shape. An `arch` has straight walls and half an ellipse over them; a `box`
// and a `slab` have a flat roof. tunnel-lining.ts and tunnel-fronts.ts build them.

import * as THREE from "three";

import { HAZE, haze } from "./haze.ts";
import { SKYLIGHT, skyMaps } from "./sky-shade.ts";
import { SUNLIGHT, sunMaps } from "./sun-shadows.ts";
import { WINDOWLIGHT, WINDOWLIGHT_ON_TRAINS, windowMaps } from "./window-light.ts";

import type { RouteTrack } from "../../schemas/types.js";
import type { Alignment } from "./alignment.ts";
import type { Place } from "./ribbon.ts";

export type Bore = NonNullable<RouteTrack["tunnels"]>[number] & { /** From where to where along our path platforms lie in it. */ stop?: number[] };
/** Across a bore: its walls, in metres right of our path, its rails' height above the sea and its roof's above them. */
export interface Across { left: number; right: number; z: number; roof: number }
/** An end of a bore that opens to the air. `out` is 1 where our path leaves it there, and `day` between which places across it daylight comes in: not where another bore goes on. A tunnel that goes on as a covered way has a mouth with none: there the hill over it ends. */
export interface Mouth extends Across { bore: Bore; s: number; out: 1 | -1; day: [number, number] }

const SIDE_M = 2.6;                              // from an outer track's centre to the wall
const SPRING_M = 2.2, ROUND = 1.08;              // an arch begins to lean in this far above the rail at least, and is so much higher from there than half its width at most
export const FLOOR_M = -0.86;                    // a little under the foot of the ballast
const JOINED_M = 4;                              // a bore that begins no further on goes on from this one
/** What is partly in a tunnel is cut into pieces no longer than this (m). */
const FINE_M = 0.8;
const DAYLIGHT_M = 8;                            // daylight falls to a third in this far
const FRONT = { arch: { beside: 1.5, above: 1.35, thick: 0.6 }, box: { beside: 0.8, above: 0.9, thick: 0.4 }, slab: { beside: 0.35, above: 0.6, thick: 0.02 } };

export class Tunnels {
  readonly bores: Bore[];
  readonly mouths: Mouth[];
  private line: Alignment;

  constructor(line: Alignment, bores: Bore[] = []) {
    this.line = line;
    this.bores = bores;
    this.mouths = bores.flatMap((bore) => ([[bore.from, -1], [bore.to, 1]] as const)
      .flatMap(([s, out], end): Mouth[] => {
        const a = this.across(bore, s), day: [number, number] = [a.left, a.right];
        let covered = false;
        if (!bore.opens[end]) return [];
        for (const o of bores) {
          const on = s + out * JOINED_M;
          if (o === bore || on < o.from || on > o.to) continue;
          const b = this.across(o, on);
          if (Math.abs(b.z - a.z) > 1.5) continue;
          covered ||= o.kind === "slab" && bore.kind !== "slab";
          if (b.left < day[0] + 1) day[0] = Math.max(day[0], b.right);
          if (b.right > day[1] - 1) day[1] = Math.min(day[1], b.left);
        }
        if (day[1] - day[0] > 1) return [{ ...a, bore, s, out, day }];
        return covered ? [{ ...a, bore, s, out, day: [Infinity, -Infinity] }] : [];
      }));
  }
  /** Whether an end of a bore is open to the air. */
  opens(bore: Bore, end: 0 | 1): boolean { return this.mouths.some((m) => m.bore === bore && m.out === (end ? 1 : -1)); }

  across(bore: Bore, s: number): Across {
    const n = bore.z.length - 1, f = Math.max(0, Math.min(n, ((s - bore.from) / (bore.to - bore.from)) * n)), i = Math.min(n - 1, Math.floor(f));
    const mix = (v: number[]) => v[i] + (f - i) * (v[i + 1] - v[i]);
    return { left: mix(bore.left) - SIDE_M, right: mix(bore.right) + SIDE_M, z: mix(bore.z), roof: mix(bore.roof) };
  }

  /** Whether track at a place, with its rail at `z`, is in a bore. */
  private holds(bore: Bore, s: number, off: number, z: number): boolean {
    if (s < bore.from || s > bore.to) return false;
    const a = this.across(bore, s);
    return off > a.left && off < a.right && Math.abs(z - a.z) < 1.5;
  }
  at(s: number, off: number, z: number): Bore | undefined { return this.bores.find((b) => this.holds(b, s, off, z)); }
  /** Whether a platform is under the ground: its middle is in a bore that goes round it. */
  hall({ outline: p, z }: { outline: number[]; z: number[] }): boolean {
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, { s, off } = this.line.locate(mean(p.filter((_, i) => i % 2 === 0)), mean(p.filter((_, i) => i % 2 === 1)));
    return !!this.at(s, off, mean(z) - 1)?.stop;
  }

  /** How much of the daylight is gone at a place in a bore: 0 at its mouths and outside, 1 deep inside. */
  dark(s: number, off: number, z: number): number {
    if (!this.at(s, off, z)) return 0;
    let light = 0;
    for (const m of this.mouths) {
      const inward = (m.s - s) * m.out;                // a mouth lights what is behind it, in its own bore or one that runs into it
      if (inward >= 0 && off > m.day[0] - 3 && off < m.day[1] + 3 && Math.abs(z - m.z) < 5) light += Math.exp(-inward / DAYLIGHT_M);
    }
    return Math.max(0, 1 - light);
  }

  /** Whether our own track is in a bore at a place: 1 where it is, falling to 0 some way `before` its mouths. */
  underCover(s: number, z: number, before: number): number {
    let most = 0;
    for (const b of this.bores) {
      const gap = Math.max(b.from - s, s - b.to, 0);
      if (gap >= before || !this.holds(b, Math.max(b.from, Math.min(b.to, s)), 0, gap ? this.across(b, s).z : z)) continue;
      most = Math.max(most, 1 - gap / before);
    }
    return most;
  }

  /** Height of the lining above the rail over a place in a bore. */
  static ceiling(kind: Bore["kind"], a: Across, off: number): number {
    const x = Math.min(1, Math.abs((2 * off - a.left - a.right) / (a.right - a.left))), spring = Tunnels.spring(a);
    return kind === "arch" ? spring + (a.roof - spring) * Math.sqrt(1 - x * x) : a.roof;
  }
  /** Height at which an arch leaves its straight walls. */
  static spring({ left, right, roof }: Across): number { return Math.max(SPRING_M, roof - (ROUND * (right - left)) / 2); }

  /** How far a front reaches either side of its opening, how high above the rail, and how far out of the hill; the ground behind has a hole of this size. */
  static front({ bore, roof }: Mouth) { const { beside, above, thick } = FRONT[bore.kind]; return { beside, top: roof + above, thick }; }

  /** How high the vault is over a place that is inside a tunnel, both in metres above the sea, or null where that is not. Its way along our path is looked up near the point `i` of it. */
  vault(x: number, y: number, z: number, i: number, reach: number): number | null {
    const { s, off } = this.line.locate(x, y, i, reach);
    for (const b of this.bores) {
      if (s < b.from + 0.3 || s > b.to - 0.3) continue;
      const a = this.across(b, s), high = a.z + Tunnels.ceiling(b.kind, a, off);
      if (off > a.left && off < a.right && z > a.z + FLOOR_M && z < high) return high;
    }
    return null;
  }

  /** Leaves out what would be seen inside a tunnel of something built outside: columns, walls and banks reach down through its roof. What is partly inside is cut up for that. */
  clear<G extends THREE.BufferGeometry | null>(g: G, centre: Place): G {
    if (!g?.index || !this.bores.length) return g;
    const { line } = this, p = Array.from(g.getAttribute("position").array), all = g.index.array, kept: number[] = [], between: [number, number][] = [], known = p.length / 3;
    /** Where along the line each place near a tunnel is, by cells so wide. */
    const WIDE_M = 24, near = new Map<number, number>(), cell = (x: number, y: number) => Math.floor(x / WIDE_M) * 1e6 + Math.floor(y / WIDE_M);
    for (const b of this.bores) for (let i = line.indexAt(b.from), to = line.indexAt(b.to); i <= to; i++) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) near.set(cell(line.points[2 * i] + u * WIDE_M, line.points[2 * i + 1] + v * WIDE_M), i);
    /** Whether the middle of some corners is inside. */
    const inside = (...of: number[]) => {
      const [x, y, z] = [0, 1, 2].map((c) => of.reduce((sum, k) => sum + p[3 * k + c], 0) / of.length), i = near.get(cell(x + centre.x, centre.y - z));
      return i !== undefined && this.vault(x + centre.x, centre.y - z, y + centre.z, i, 14) !== null;
    };
    const cut = (a: number, b: number, c: number): void => {
      const long = [[a, b], [b, c], [c, a]].map(([i, j]) => Math.hypot(p[3 * i] - p[3 * j], p[3 * i + 1] - p[3 * j + 1], p[3 * i + 2] - p[3 * j + 2])), most = Math.max(...long), some = [inside(a, b, c), inside(a), inside(b), inside(c), inside(a, b), inside(b, c), inside(c, a)];
      if (!some.includes(true)) { kept.push(a, b, c); return; }
      if (most < FINE_M || !some.includes(false)) return;
      const [i, j, k] = most === long[0] ? [a, b, c] : most === long[1] ? [b, c, a] : [c, a, b], m = known + between.push([i, j]) - 1;
      for (let n = 0; n < 3; n++) p.push((p[3 * i + n] + p[3 * j + n]) / 2);
      cut(i, m, k); cut(m, j, k);
    };
    const coarse = g.userData.coarse as { from: number; upTo: number } | undefined, moved = { from: 0, upTo: 0 };
    for (let k = 0; k <= all.length; k += 3) {
      if (k === coarse?.from) moved.from = kept.length;
      if (k === coarse?.upTo) moved.upTo = kept.length;
      if (k < all.length) cut(all[k], all[k + 1], all[k + 2]);
    }
    if (kept.length === all.length && !between.length) return g;
    if (coarse) g.userData.coarse = moved;
    if (between.length) for (const [name, { array: from, itemSize: size, normalized }] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
      const to = new (from.constructor as Float32ArrayConstructor)((known + between.length) * size);
      to.set(from);
      between.forEach(([i, j], n) => { for (let c = 0; c < size; c++) to[(known + n) * size + c] = (to[i * size + c] + to[j * size + c]) / 2; });
      g.setAttribute(name, new THREE.BufferAttribute(to, size, normalized));
    }
    g.setIndex(kept);
    return g;
  }

  /** Places at a distance along our path: metres right of it, and above a rail at `z`, about `centre`. */
  placer(s: number, z: number, centre: Place) {
    const { x, y, heading } = this.line.at(s), sin = Math.sin(heading), cos = Math.cos(heading);
    return (off: number, up: number) => new THREE.Vector3(x + sin * off - centre.x, z + up - centre.z, -(y - cos * off - centre.y));
  }
}

/** Metres of open air from the eye to the nearest mouth: all the haze there is before what lies inside. */
export const openAirM = { value: 0 };

const TRAIN_STEPS = 16;
/** The same for the train itself, from its nose, which is where the scene has its origin, to its tail `lengthM` behind; and how much platform lamps light it. */
export const trainInDark = { along: { value: new Array<number>(TRAIN_STEPS + 1).fill(0) }, lamp: { value: new Array<number>(TRAIN_STEPS + 1).fill(0) }, lengthM: { value: 100 } };
/** The light of platform lamps outside. In a tunnel they are always lit. */
export const lampLight = { outside: { value: new THREE.Color(0, 0, 0) }, inside: { value: new THREE.Color(0, 0, 0) } };

/** How much larger a car is drawn deep in a tunnel: 3 cm on the longest. Nothing in it may have a size of its own. */
const CARRIED = 0.001;
/** The platform lamps where the Player's train is, which light the trains beside it as well: no other is asked where it stands. */
export const lampsHere = { value: 0 };
export const carryDark = (car: THREE.Object3D, dark: number) => { car.scale.setScalar(1 + CARRIED * dark); };

/** Of the light that the sky does not send into a corner, how much its walls throw back. */
const THROWN_BACK = "vec3(0.36, 0.31, 0.25)";
/** Light from the one sun that all shadows are of, whichever of the lights carries them. */
const SUN = `
  #if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
    getDirectionalLightInfo( directionalLights[ 0 ], directLight );
    directLight.color *= 1.0 - gone;
    if ( receiveShadow && directLight.color.r > 0.0 && dot( geometryNormal, directLight.direction ) > 0.0 ) directLight.color *= sunlight( vHere, inverseTransformDirection( nonPerturbedNormal, viewMatrix ) );
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  #endif

#if ( NUM_RECT_AREA_LIGHTS`;

/** What mirrors well mirrors what stands there; anything else, as much less as it sees of the sky. */
const MIRRORS = `
  float polish = 1.0 - smoothstep(0.2, 0.65, material.roughness);
  vec3 land = vec3(0.0), kept = dim;
  #ifdef COATED
    // Pale beside the track, and darker and greener whatever stands up further off.
    vec4 met = gone < 1.0 ? skyMet(vHere, reflect(normalize(vHere - cameraPosition), faces)) : vec4(vHere, 0.0);
    float metM = distance(met.xyz, vHere), wild = smoothstep(4.0, 14.0, metM) * smoothstep(-1.5, 1.5, met.y - vHere.y + 2.6 * skyPatches(met.xyz, 5.0) - 1.0);
    float light = sunlight(met.xyz + vec3(0.0, 0.3, 0.0), vec3(0.0, 1.0, 0.0)) * 1.6 + 0.4, uneven = 0.55 + 0.6 * skyPatches(met.xyz, 2.3) + 0.3 * mix(skyPatches(met.xyz, 0.5), 0.5, smoothstep(8.0, 40.0, metM));
    kept = vec3((1.0 - met.w) * (1.0 - gone));
    land = landLight * mix(vec3(1.2), vec3(0.65, 0.72, 0.6), wild) * (light * uneven * met.w * (1.0 - gone));
  #else
  if (polish > 0.0 && gone < 1.0) {
    float barred = skyBarred(vHere, normalize(reflect(normalize(vHere - cameraPosition), faces) + vec3(0.0, 0.02, 0.0)));
    kept = mix(dim, vec3((1.0 - barred) * (1.0 - gone)), polish);
    land = landLight * (mix(0.35, 1.0, open) * barred * (1.0 - gone) * polish);
  }
  #endif
  radiance = radiance * kept + land;
  #ifdef USE_CLEARCOAT
    clearcoatRadiance = clearcoatRadiance * kept + land;
  #endif`;

/**
 * Lights a material as the place each bit of it is in: with the sun where no shadow falls (sun-shadows.ts), and as
 * much of the sky as is seen from there (sky-shade.ts), through the air before it (haze.ts). Sun and sky are both shut
 * out of whatever a geometry's `dark` attribute says is inside a tunnel, so
 * that only lamps light it. A geometry without one reads as 0, out in the open.
 * "train" goes by the distance behind the nose instead. "ground" is dark from below,
 * where only a gap in a lining would show it, but not far off, where that is the back of
 * a ridge. What a geometry's `lamp` says is lit by platform lamps gets their light,
 * whatever becomes of the sun's; below 0 that is the light of sodium. "other" is for another train's cars, which share their
 * materials: each carries it in its size (`carryDark`). "leaves" let some light through, and are
 * lit by the way their normals say whichever side of them is seen.
 */
export function shutOut<M extends THREE.Material>(material: M, kind: "inside" | "train" | "ground" | "other" | "leaves" = "inside"): M {
  const train = kind === "train", other = kind === "other", std = material as unknown as THREE.MeshPhysicalMaterial, mirrors = train || other || std.roughness < 0.65 || !!std.roughnessMap || std.clearcoat > 0, { ShaderChunk } = THREE, before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { ...haze, ...skyMaps, ...sunMaps, ...windowMaps, openAirM, trainInDark: trainInDark.along, trainByLamp: trainInDark.lamp, trainM: trainInDark.lengthM, lampOutside: lampLight.outside, lampInside: lampLight.inside, lampsHere });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", train
      ? `#include <common>\nuniform float trainInDark[${TRAIN_STEPS + 1}];\nuniform float trainByLamp[${TRAIN_STEPS + 1}];\nuniform float trainM;\nvarying float vDark;\nvarying float vLamp;\nvarying vec3 vHere;`
      : `#include <common>${other ? "\nuniform float lampsHere;" : "\nattribute float dark;\nattribute float lamp;"}\nvarying float vDark;\nvarying float vLamp;\nvarying vec3 vHere;`)
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        vec4 here = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          here = instanceMatrix * here;
        #endif
        vHere = (modelMatrix * here).xyz;`);
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", train
      ? `#include <begin_vertex>
        float behind = min(length((modelMatrix * vec4(position, 1.0)).xz) / trainM, 0.999) * ${TRAIN_STEPS}.0;
        vDark = mix(trainInDark[int(behind)], trainInDark[int(behind) + 1], fract(behind));
        vLamp = mix(trainByLamp[int(behind)], trainByLamp[int(behind) + 1], fract(behind));`
      : other ? `#include <begin_vertex>\nvDark = clamp((length(modelMatrix[0].xyz) - 1.0) / ${CARRIED.toFixed(4)}, 0.0, 1.0);\nvLamp = lampsHere * (1.0 - smoothstep(60.0, 220.0, length((modelMatrix * vec4(position, 1.0)).xz)));`
        : "#include <begin_vertex>\nvDark = dark;\nvLamp = lamp;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vDark;\nvarying float vLamp;\nvarying vec3 vHere;\nuniform vec3 landLight;\nuniform float openAirM;\nuniform vec3 lampOutside;\nuniform vec3 lampInside;\n${SKYLIGHT}\n${HAZE}\n${train || other ? WINDOWLIGHT_ON_TRAINS : WINDOWLIGHT}`)
      .replace("#include <shadowmap_pars_fragment>", `#include <shadowmap_pars_fragment>\n${SUNLIGHT}`)
      .replace("void main() {", `void main() {\nfloat gone = ${kind === "ground" ? "gl_FrontFacing ? vDark : 1.0 - smoothstep(200.0, 300.0, vFogDepth)" : "vDark"};`)
      .replace("#include <lights_fragment_begin>", ShaderChunk.lights_fragment_begin.replace(/#if \( NUM_DIR_LIGHTS > 0 \)[^]*?#if \( NUM_RECT_AREA_LIGHTS/, kind === "leaves" ? SUN.replace(/sunlight\(.*\);/, "mix( 0.2, 1.0, sunlight( vHere, vec3( 0.0 ) ) );") : SUN))
      .replace("#include <normal_fragment_maps>", kind === "leaves" ? "#include <normal_fragment_maps>\nnormal *= faceDirection;" : "#include <normal_fragment_maps>")
      .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
        vec3 faces = ${kind === "leaves" ? "vec3(0.0)" : "inverseTransformDirection(normal, viewMatrix)"};
        float open = (1.0 - gone) * ${kind === "leaves" ? "mix(0.55, 1.0, skylight(vHere, faces))" : "skylight(vHere, faces)"};
        ${train || other ? "open *= mix(mix(0.25, 0.65, length(faces.xz)), 1.0, smoothstep(0.2, 1.3, skyOver(vHere)));          // under its floor" : ""}
        vec3 dim = open + (1.0 - gone - open) * ${THROWN_BACK};
        irradiance *= dim; iblIrradiance *= dim;
        ${mirrors ? MIRRORS : "radiance *= dim;"}
        // Lamps hang over what they light: walls get less of it, and what faces down only what the platform throws back.
        irradiance += abs(vLamp) * (vLamp < 0.0 ? vec3(2.2, 0.98, 0.17) : mix(lampOutside, lampInside, vDark)) * mix(${kind === "leaves" ? "0.6" : "0.5 + 0.5 * faces.y + 0.28 * length(faces.xz) + 0.16 * max(-faces.y, 0.0)"}, 1.0, 0.6 * vDark);
        if (windowOn > 0.0) irradiance += fromWindows(vHere, ${kind === "leaves" ? "vec3(0.0, 0.6, 0.0)" : "faces"});`)
      .replace("#include <tonemapping_fragment>", `#ifdef USE_FOG
        gl_FragColor.rgb = throughAir(gl_FragColor.rgb, normalize(vHere - cameraPosition), mix( vFogDepth, min( vFogDepth, openAirM ), gone ));
      #endif
      #include <tonemapping_fragment>`)
      .replace("#include <fog_fragment>", "");
  };
  material.customProgramCacheKey = () => `${key} shutOut ${kind} ${mirrors}`;
  return material;
}
