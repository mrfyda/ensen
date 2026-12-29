// TUNNELS — the bores our tracks run through: what is inside one, how dark it is
// there, and its lining and mouths.
//
// Where a bore is, how wide and how high, comes with the plan (tools/network_tunnels.py).
// ASSUMED: every shape. An `arch` has straight walls and half an ellipse over them, and a
// plain masonry front like Santinho's on the Douro; a `box` and a `slab` are flat concrete.

import * as THREE from "three";

import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { HAZE, haze } from "./haze.ts";
import { SKYLIGHT, skyMaps } from "./sky-shade.ts";
import { SUNLIGHT, sunMaps } from "./sun-shadows.ts";
import { WINDOWLIGHT, WINDOWLIGHT_ON_TRAINS, windowMaps } from "./window-light.ts";

import type { RouteTrack } from "../../schemas/types.js";
import type { Alignment } from "./alignment.ts";
import type { Place } from "./ribbon.ts";

export type Bore = NonNullable<RouteTrack["tunnels"]>[number];
/** Across a bore: its walls, in metres right of our path, its rails' height above the sea and its roof's above them. */
interface Across { left: number; right: number; z: number; roof: number }
/** An end of a bore that opens to the air. `out` is 1 where our path leaves it there. */
export interface Mouth extends Across { bore: Bore; s: number; out: 1 | -1 }

const SIDE_M = 2.6;                              // from an outer track's centre to the wall
const SPRING_M = 2.2;                            // where an arch begins to lean in, above the rail
const FLOOR_M = -0.86;                           // a little under the foot of the ballast
const DAYLIGHT_M = 8;                            // daylight falls to a third in this far
const ARC = 14;
const FRONT = { arch: { beside: 1.2, above: 1.3, thick: 0.6 }, box: { beside: 0.8, above: 0.9, thick: 0.4 }, slab: { beside: 0.35, above: 0.6, thick: 0.02 } };

/** What is built round a lining: less than the earth that lies on it (land-mesh.ts). */
const CASING = { beside: 0.5, above: 0.55 };

export class Tunnels {
  readonly bores: Bore[];
  readonly mouths: Mouth[];
  private line: Alignment;

  constructor(line: Alignment, bores: Bore[] = []) {
    this.line = line;
    this.bores = bores;
    this.mouths = bores.flatMap((bore) => ([[bore.from, -1], [bore.to, 1]] as const)
      .flatMap(([s, out], end) => (bore.opens[end] ? [{ ...this.across(bore, s), bore, s, out }] : [])));
  }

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

  /** How much of the daylight is gone at a place in a bore: 0 at its mouths and outside, 1 deep inside. */
  dark(s: number, off: number, z: number): number {
    if (!this.at(s, off, z)) return 0;
    let light = 0;
    for (const m of this.mouths) {
      const inward = (m.s - s) * m.out;                // a mouth lights what is behind it, in its own bore or one that runs into it
      if (inward >= 0 && off > m.left - 3 && off < m.right + 3 && Math.abs(z - m.z) < 5) light += Math.exp(-inward / DAYLIGHT_M);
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
  static ceiling(kind: Bore["kind"], { left, right, roof }: Across, off: number): number {
    const x = Math.min(1, Math.abs((2 * off - left - right) / (right - left)));
    return kind === "arch" ? SPRING_M + (roof - SPRING_M) * Math.sqrt(1 - x * x) : roof;
  }

  /** The wall from floor to floor, left to right, as [metres right, metres above the rail]. */
  private outline(kind: Bore["kind"], { left, right, roof }: Across): [number, number][] {
    if (kind !== "arch") return [[left, FLOOR_M], [left, roof], [right, roof], [right, FLOOR_M]];
    const middle = (left + right) / 2, half = (right - left) / 2;
    return [[left, FLOOR_M], ...Array.from({ length: ARC + 1 }, (_, i): [number, number] => {
      const a = Math.PI * (1 - i / ARC);
      return [middle + half * Math.cos(a), SPRING_M + (roof - SPRING_M) * Math.sin(a)];
    }), [right, FLOOR_M]];
  }

  /** Lining and floor, and for a slab its outside too, about `centre`. The floor's texture repeats every `tileM`. */
  bore(bore: Bore, centre: Place, tileM: number): { lining: THREE.BufferGeometry; floor: THREE.BufferGeometry } {
    const rows = Math.max(2, Math.round((bore.to - bore.from) / 5) + 1), wall = new Loft(), floor = new Loft(), outer = FRONT[bore.kind];
    const others = this.bores.filter((b) => b !== bore && b.from < bore.to && b.to > bore.from);
    let before: ((off: number, y: number) => THREE.Vector3) | null = null, last: Across | null = null, sBefore = 0;
    for (let r = 0; r < rows; r++) {
      const s = bore.from + ((bore.to - bore.from) * r) / (rows - 1), here = this.across(bore, s), place = this.placer(s, here.z, centre);
      if (before && last) {
        const dark = [sBefore, s].map((at) => this.dark(at, (here.left + here.right) / 2, here.z));
        // Where another bore comes in, its opening is left out of the wall.
        const opens = (off: number, y: number) => others.some((o) => {
          const mid = (s + sBefore) / 2, a = this.across(o, mid);
          return mid > o.from && mid < o.to && Math.abs(a.z - here.z) < 1.5 && off > a.left + 0.05 && off < a.right - 0.05 && y < Tunnels.ceiling(o.kind, a, off) - 0.05;
        });
        const shape = [last, here].map((a) => this.outline(bore.kind, a));
        let round = 0;
        for (let i = 0; i + 1 < shape[1].length; i++) {
          const [a, b] = [shape[1][i], shape[1][i + 1]], next = round + Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!opens((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) {
            wall.quad([before(...shape[0][i]), before(...shape[0][i + 1]), place(...a), place(...b)], [[sBefore, round], [sBefore, next], [s, round], [s, next]], [dark[0], dark[0], dark[1], dark[1]]);
          }
          round = next;
        }
        floor.quad([before(last.right, FLOOR_M), before(last.left, FLOOR_M), place(here.right, FLOOR_M), place(here.left, FLOOR_M)],
          [[sBefore, last.right], [sBefore, last.left], [s, here.right], [s, here.left]].map(([a, b]): [number, number] => [a / tileM, b / tileM]), [dark[0], dark[0], dark[1], dark[1]]);
        // Its outside, which shows where no ground lies over it; not where another bore runs beside it or into it.
        const { beside: thick, above } = bore.kind === "slab" ? outer : CASING, mid = (s + sBefore) / 2;
        if (bore.kind === "slab" || !others.some((o) => { const a = this.across(o, mid); return mid > o.from && mid < o.to && a.left < here.right + 2 && a.right > here.left - 2 && Math.abs(a.z - here.z) < 6; })) {
          const skin = [last, here].map(({ left, right, roof }): [number, number][] => [[right + thick, FLOOR_M], [right + thick, roof + above], [left - thick, roof + above], [left - thick, FLOOR_M]]);
          for (let i = 0; i < 3; i++) wall.quad([before(...skin[0][i]), before(...skin[0][i + 1]), place(...skin[1][i]), place(...skin[1][i + 1])], [[sBefore, i * 6], [sBefore, i * 6 + 6], [s, i * 6], [s, i * 6 + 6]], [0, 0, 0, 0]);
        }
      }
      before = place; last = here; sBefore = s;
    }
    // An end inside another bore is closed but for that one's own opening.
    for (const end of [0, 1]) {
      if (bore.opens[end]) continue;
      const s = end ? bore.to : bore.from, a = this.across(bore, s), place = this.placer(s, a.z, centre), CELL = 0.4;
      const next = this.bores.filter((b) => b !== bore && s > b.from - 6 && s < b.to + 6).map((b) => ({ kind: b.kind, ...this.across(b, s) })).filter((b) => Math.abs(b.z - a.z) < 1.5);
      for (let x = a.left; x < a.right; x += CELL) {
        for (let y = FLOOR_M; y < Tunnels.ceiling(bore.kind, a, x + CELL / 2); y += CELL) {
          if (next.some((b) => x + CELL / 2 > b.left && x + CELL / 2 < b.right && y + CELL / 2 < Tunnels.ceiling(b.kind, b, x + CELL / 2))) continue;
          const corners: [number, number][] = [[x, y], [x + CELL, y], [x, y + CELL], [x + CELL, y + CELL]];
          wall.quad(corners.map(([off, up]) => place(off, up)), corners, [1, 1, 1, 1]);
        }
      }
    }
    // Panels do not meet an opening exactly: a casing round both bores keeps the sky out of the chinks.
    if (!bore.opens.every(Boolean)) {
      let ring: THREE.Vector3[] | null = null;
      const [from, to] = [bore.opens[0] ? bore.from + 3 : bore.from, bore.opens[1] ? bore.to - 3 : bore.to], n = Math.max(1, Math.ceil((to - from) / 5));
      for (let i = 0; i <= n; i++) {
        const s = from + ((to - from) * i) / n, own = this.across(bore, s);
        const all = [own, ...others.filter((b) => s > b.from && s < b.to).map((b) => this.across(b, s)).filter((a) => Math.abs(a.z - own.z) < 1.5)];
        const [left, right, roof] = [Math.min(...all.map((a) => a.left)) - 0.5, Math.max(...all.map((a) => a.right)) + 0.5, Math.max(...all.map((a) => a.roof)) + 0.5];
        const place = this.placer(s, own.z, centre), next = [place(left, FLOOR_M - 0.5), place(left, roof), place(right, roof), place(right, FLOOR_M - 0.5)];
        if (ring) for (let k = 0; k < 4; k++) wall.quad([ring[k], ring[(k + 1) % 4], next[k], next[(k + 1) % 4]], [[0, 0], [0, 1], [1, 0], [1, 1]], [1, 1, 1, 1]);
        ring = next;
      }
    }
    return { lining: wall.geometry(), floor: floor.geometry() };
  }

  /** How far a front reaches either side of its opening, and how high above the rail; the ground behind has a hole of this size. */
  static front({ bore, roof }: Mouth) { return { beside: FRONT[bore.kind].beside, top: roof + FRONT[bore.kind].above }; }

  /** The wall around a mouth, standing out from the ground a little. */
  front(m: Mouth, centre: Place): THREE.BufferGeometry {
    const { beside, top } = Tunnels.front(m), { thick } = FRONT[m.bore.kind], foot = FLOOR_M - 1;
    const shape = new THREE.Shape([[m.left - beside, foot], [m.right + beside, foot], [m.right + beside, top], [m.left - beside, top]].map(([x, y]) => new THREE.Vector2(x, y)));
    const hole = this.outline(m.bore.kind, m).map(([x, y]) => new THREE.Vector2(x, y));
    hole[0].y = hole[hole.length - 1].y = FLOOR_M - 0.01;
    shape.holes.push(new THREE.Path(hole));
    const parts: THREE.BufferGeometry[] = [new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false })];
    if (m.bore.kind === "arch") {
      parts.push(new THREE.BoxGeometry(m.right - m.left + 2 * beside + 0.3, 0.35, thick + 0.35).translate((m.left + m.right) / 2, top - 0.1, thick / 2 + 0.1).toNonIndexed());
    }
    const { x, y, heading } = this.line.at(m.s), g = mergeGeometries(parts);
    // The shape is drawn as seen from outside on the way in: x right, y up, z back towards us.
    if (m.out > 0) g.translate(0, 0, -thick);
    return g.applyMatrix4(new THREE.Matrix4().makeRotationY(heading - Math.PI / 2).setPosition(x - centre.x, m.z - centre.z, -(y - centre.y)));
  }

  private placer(s: number, z: number, centre: Place) {
    const { x, y, heading } = this.line.at(s), sin = Math.sin(heading), cos = Math.cos(heading);
    return (off: number, up: number) => new THREE.Vector3(x + sin * off - centre.x, z + up - centre.z, -(y - cos * off - centre.y));
  }
}

/** Quads with flat faces, textured in metres, that know how dark they are. */
class Loft {
  private pos: number[] = [];
  private uv: number[] = [];
  private dark: number[] = [];
  private index: number[] = [];

  /** Corners a, b and the same two further on; the face is seen with b above a and the way on to its right, or either way round if drawn double-sided. */
  quad(corners: THREE.Vector3[], uv: [number, number][], dark: number[]) {
    const k = this.pos.length / 3;
    for (const c of corners) this.pos.push(c.x, c.y, c.z);
    for (const t of uv) this.uv.push(t[0], t[1]);
    this.dark.push(...dark);
    this.index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("dark", new THREE.Float32BufferAttribute(this.dark, 1));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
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
  if (polish > 0.0 && gone < 1.0) {
    float barred = skyBarred(vHere, normalize(reflect(normalize(vHere - cameraPosition), faces) + vec3(0.0, 0.02, 0.0)));
    kept = mix(dim, vec3((1.0 - barred) * (1.0 - gone)), polish);
    land = landLight * (mix(0.35, 1.0, open) * barred * (1.0 - gone) * polish);
  }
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
 * whatever becomes of the sun's. "other" is for another train's cars, which share their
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
        irradiance += vLamp * mix(lampOutside, lampInside, vDark) * mix(${kind === "leaves" ? "0.6" : "0.5 + 0.5 * faces.y + 0.28 * length(faces.xz) + 0.16 * max(-faces.y, 0.0)"}, 1.0, 0.6 * vDark);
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
