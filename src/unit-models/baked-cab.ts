// BAKED CAB — a driving cab made in Blender (blender/lib/daylight.py), drawn in a handful of calls: how the
// light of the sky falls on everything through its windows was worked out there. For the sun and for lamps, which
// move, every point asks for itself whether the way to them goes out at a window, past what stands in the cab, so
// there are no shadow maps; and what is polished asks the same for the way it mirrors.
//
// `room` has that light in a picture, all else at its corners; `prints` are drawn on one sheet; what turns or
// tips is one mesh, each corner knowing which of its parts it belongs to.
//
// A cab whose shapes are made in code can be drawn that way too (`litCab`): the file has its shapes and their light,
// and the cab itself is made as ever but not drawn. It goes on moving its parts, lighting its lamps and writing on its displays.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { LAMPLIT_GLOW, painted, PAPER_GLOW, pieceSender, undrawn } from "./cab-kit.ts";
import { CAB_LIT, CAB_RAYS, CabRays, SHINE } from "./cab-rays.ts";
import { GLOW, loadShapes } from "./gltf.ts";

import type { CabCard, CabModel, CabState, CardForm } from "../content/trains.ts";
import type { CabLight, Opening } from "../route/cab-light.ts";
import type { Paint, PieceOf } from "./cab-kit.ts";
import type { CabShape, Emitter } from "./cab-rays.ts";

/** A printed face: how it is drawn, how many points wide and high, how much of its light it gives itself, and how much of what falls on it. */
export interface Print { wide: number; high: number; paint: Paint; glow: number; matt?: number; rough?: number; /** What it gives in the dark, on average, where that lights what is round it. */ lights?: THREE.Vector3Tuple; /** Has a sheet of its own, on which `redraw` paints it anew. */ live?: true }
/** Where a print is: its middle, and from there to its right-hand and its upper edge; and the light at its corners. */
interface Placed { at: THREE.Vector3Tuple; x: THREE.Vector3Tuple; y: THREE.Vector3Tuple; round?: true; light: [number, number, number, number] }
/** Paper for the timetable, and how far the Driver bends over it. */
export interface Paper extends Placed { form: CardForm; lean: THREE.Vector3Tuple }
interface More extends CabShape { prints: Record<string, Placed>; moving: Record<string, number[]> }
/** What the file of a cab made in code tells of it (blender/from_code.py), by the place of each object in its tree. */
interface Made extends CabShape {
  /** How many objects and corners it had, to tell whether it is still the same. */
  nodes: number; corners: number;
  /** The parts that move, in the order of `moving`, and how each stood. */
  moves: number[]; frames: number[][];
  /** What bears a picture or changes its looks: the object, how many triangles of `prints` are its, the part it moves with or -1, and what it is. */
  bears: [node: number, triangles: number, part: number, kind: "print" | "screen" | "paper"][];
  /** How many times a metre the picture is laid that some of its paints have, such as stains (`STAINED` in tools/cab-shapes.ts). */
  stains?: number;
}

export interface BakedCab {
  group: THREE.Group;
  eye: THREE.Vector3Tuple;
  /** Turns a moving part about an axis of its own, from how it stands in the file. */
  turn(part: string, axis: "x" | "z", angle: number): void;
  /** How much of its light a print gives itself from now on: a lamp behind it. */
  shine(print: string, glow: number): void;
  /** Paints a piece of a live print again. */
  redraw(print: string, piece: PieceOf): void;
  /** Where a print is, from the Driver's eye. */
  place(print: string): Pick<Placed, "at" | "x" | "y">;
  /** What the sky sends in at the windows, what little light there is besides, and what else there is outside. */
  light(sky: THREE.Color, rest: number, into: CabLight | null): void;
  openings: Opening[];
  card?: CabCard;
}

const SHEET_W = 2048, GAP = 8;
/** How white the timetable's paper is where so much of the sky's light falls on it: with the sun on it anything whiter drowns the print. In a darker place it is whiter. By eye. */
const PAPER_MATT = 0.6, PAPER_FALLS = 0.11, WHITEST = 0.9;

/** Fine grain as two slants, blotches and scratches, and where paint has come off: a tile for every surface. */
function wearTile(): THREE.Texture {
  const N = 512, field = (cells: number) => {
    const at = Array.from({ length: cells * cells }, Math.random), out = new Float32Array(N * N), s = (t: number) => t * t * (3 - 2 * t);
    const near = Uint16Array.from({ length: N }, (_, x) => Math.floor((x / N) * cells)), past = Float64Array.from(near, (i, x) => s((x / N) * cells - i));
    for (let y = 0, k = 0; y < N; y++) {
      const row = near[y] * cells, next = ((near[y] + 1) % cells) * cells, b = past[y];
      for (let x = 0; x < N; x++, k++) {
        const i = near[x], j = (i + 1) % cells, a = past[x];
        out[k] = (at[row + i] * (1 - a) + at[row + j] * a) * (1 - b) + (at[next + i] * (1 - a) + at[next + j] * a) * b;
      }
    }
    return out;
  };
  const [fine, finer, broad, wide, flake, flakes, edge] = [128, 256, 6, 14, 24, 52, 128].map(field), height = fine.map((v, i) => v + 0.6 * finer[i]);
  return painted(N, N, (c) => {
    c.fillStyle = "#000"; c.fillRect(0, 0, N, N);
    c.strokeStyle = "#fff";
    for (let i = 0; i < 230; i++) {
      const x = Math.random() * N, y = Math.random() * N, a = Math.random() * 7, l = 8 + Math.random() ** 3 * 150;
      c.globalAlpha = 0.08 + Math.random() * 0.3; c.lineWidth = 0.5 + Math.random() * 0.7;
      for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { c.beginPath(); c.moveTo(x + dx, y + dy); c.lineTo(x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l); c.stroke(); }
    }
    const d = c.getImageData(0, 0, N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, h = height[i], sx = height[y * N + ((x + 1) % N)] - h, sy = height[((y + 1) % N) * N + x] - h;
      const scratch = d.data[4 * i] / 255, blotch = 0.55 * broad[i] + 0.45 * wide[i], off = 0.42 * flake[i] + 0.36 * flakes[i] + 0.22 * edge[i];
      // Alpha stays full: a canvas keeps colours only as well as their alpha is high.
      d.data.set([127 + sx * 200, 127 + sy * 200, 255 * Math.min(1, blotch * 0.75 + scratch * 0.5), 255], 4 * i);
      spots[i] = off;
    }
    c.putImageData(d, 0, 0);
  }, false);
}
const spots = new Float32Array(512 * 512);
/** How dirty a paint is said to be that bears the cab's tiled picture, and how much more for one that bears it twice as close (tools/cab-shapes.ts). */
const STAINED = 0.8, CLOSER = 0.02;

/** Where paint is off, as a picture of its own. */
function chipTile(): THREE.Texture {
  const d = new Uint8Array(spots.length);
  spots.forEach((v, i) => { d[i] = Math.round(255 * Math.min(1, Math.max(0, (v - 0.2) / 0.6))); });
  return new THREE.DataTexture(d, 512, 512, THREE.RedFormat);
}

const FRAGMENT = `
varying vec4 vFinish; varying vec3 vSpot; varying vec3 vFace; varying vec3 vAt;
uniform sampler2D wearMap, chipMap; uniform vec3 cabSky; uniform float cabRest;
#ifdef STAINS
uniform sampler2D stainMap;
#endif
#ifdef LIGHT_MAP
varying vec2 vLit; uniform sampler2D lightPicture;
#else
varying float vFalls;
#endif
#ifdef AS_CODE
varying float vBeam;
#endif
vec3 falls() {
#if defined(LIGHT_MAP) && defined(AS_CODE)
  float f = texture2D(lightPicture, vec2(vLit.x * 0.5, vLit.y)).r;
  return vec3(f * f);
#elif defined(LIGHT_MAP)
  return texture2D(lightPicture, vLit).rgb;
#else
  return vec3(vFalls * vFalls);
#endif
}
#ifdef AS_CODE
/** How much of the window lights reaches a place, with how squarely they fall on it. */
float beams() {
#ifdef LIGHT_MAP
  float f = texture2D(lightPicture, vec2(vLit.x * 0.5 + 0.5, vLit.y)).r;
#else
  float f = vBeam;
#endif
  return f * f;
}
#endif
${CAB_RAYS}
vec2 spotOn(vec3 n) { n = abs(n); return n.y > max(n.x, n.z) ? vSpot.xz : n.x > n.z ? vSpot.zy : vSpot.xy; }`;

/** Teaches a material the light, the paint and the wear that a cab's meshes bring. */
function cabMaterial(kind: "room" | "corners" | "moving" | "cloth" | "prints" | "glass", rays: Record<string, number | string>, uniforms: Record<string, THREE.IUniform>, parts = 0, more: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...more });
  m.defines = { ...m.defines, ...rays };
  if (kind === "room") m.defines = { ...m.defines, LIGHT_MAP: "" };
  if (parts) m.defines = { ...m.defines, PARTS: parts };
  const wears = kind !== "prints" && kind !== "glass";
  if (!wears) delete m.defines!.VARNISH;
  if (kind === "prints" && !("AS_CODE" in rays)) m.defines.PRINTED = "";
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const moving = parts > 0;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec4 finish; varying vec4 vFinish; varying vec3 vSpot; varying vec3 vFace; varying vec3 vAt;
        #ifdef LIGHT_MAP
        attribute vec2 lit; varying vec2 vLit;
        #else
        attribute float falls; varying float vFalls;
        #endif
        #ifdef AS_CODE
        attribute float beam; varying float vBeam;
        #endif
        ${moving ? "attribute float part; uniform mat4 parts[PARTS];" : ""}`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\nvFace = objectNormal;\n${moving ? "objectNormal = mat3(parts[int(part)]) * objectNormal;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvSpot = position; vFinish = finish;
        #ifdef LIGHT_MAP
        vLit = lit;
        #else
        vFalls = falls;
        #endif
        #ifdef AS_CODE
        vBeam = beam;
        #endif
        ${moving ? "transformed = (parts[int(part)] * vec4(transformed, 1.0)).xyz;" : ""}
        vAt = transformed;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 fell = falls();
        ${kind === "cloth" ? `{
          // Black and white wool, woven in twos: hound's-tooth.
          vec2 p = spotOn(vFace) / 0.0105, c = fract(p) * 4.0;
          float up = step(2.0, c.y), over = step(2.0, c.x), twill = step(2.0, mod(floor(c.x) + floor(c.y), 4.0));
          float woven = mix(mix(over, up, twill), 0.45, smoothstep(0.25, 0.9, fwidth(p.x) + fwidth(p.y)));
          diffuseColor.rgb *= mix(0.10, 1.0, woven);
        }` : ""}
        ${wears ? `
        vec2 spot = spotOn(vFace);
        // Bare metal shows every scratch, and is duller where hands have been.
        float bare = smoothstep(0.3, 0.8, vFinish.y);
        #ifdef AS_CODE
        // As the paints of a cab made in code are worn by themselves (wearMap in cab-kit.ts): in broad patches, only some of them, and hardly on metal. None is chipped.
        vec4 worn = texture2D(wearMap, spot * 1.7);
        worn.b = mix(0.5, worn.b, 0.75 * min(1.0, 2.0 * vFinish.z) * (1.0 - 0.8 * bare));
        float chip = 0.0;
        #ifdef STAINS
        diffuseColor.rgb *= mix(vec3(1.0), texture2D(stainMap, spot * STAINS * exp2((vFinish.z - ${STAINED}) * ${(1 / CLOSER).toFixed(1)})).rgb, step(abs(vFinish.z - ${STAINED}), 0.05));
        #endif
        #else
        vec4 worn = texture2D(wearMap, spot * 3.1);
        float chip = smoothstep(1.06 - 0.62 * vFinish.z, 1.09 - 0.62 * vFinish.z, texture2D(chipMap, spot * 5.3).r) * step(0.05, vFinish.z);
        #endif
        diffuseColor.rgb *= mix(0.93 + 0.12 * worn.b, 0.66 + 0.48 * worn.b, bare);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + vec3(0.20), chip * 0.85);` : ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor = ${kind === "glass" ? "0.05" : "vFinish.x"}${wears ? " * mix(0.80 + 0.42 * worn.b, 0.55 + 1.15 * worn.b, bare)" : ""};`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\nmetalnessFactor = ${kind === "glass" ? "0.0" : "vFinish.y"};
        #ifdef VARNISH
        if (abs(vFinish.y - VARNISH) < 0.01) metalnessFactor = 0.0;
        #endif`)
      .replace("#include <emissivemap_fragment>", `totalEmissiveRadiance += diffuseColor.rgb * vFinish.w * ${kind === "prints" ? "1.0" : GLOW.toFixed(1)};\n#include <emissivemap_fragment>`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        ${wears ? `{
          #ifdef AS_CODE
          vec2 g = (texture2D(wearMap, spot * 7.0).rg - 0.498) * 0.05 * step(0.7, vFinish.z);
          #else
          vec2 g = (texture2D(wearMap, spot * 5.0).rg - 0.498) * 0.03;
          #endif
          vec3 n = abs(vFace), t = n.y > max(n.x, n.z) ? vec3(g.x, 0.0, g.y) : n.x > n.z ? vec3(0.0, g.y, g.x) : vec3(g, 0.0);
          normal = normalize(normal - normalMatrix_ * t);
        }` : ""}`)
      .replace("#include <lights_fragment_maps>", `
        // An eye that has got used to a cab sees more in its dark corners than there is.
        #ifdef AS_CODE
        irradiance = PI * (cabSky * 0.72 * pow(fell, vec3(0.55)) + cabRest * sqrt(fell));
        #else
        irradiance = PI * (cabSky * pow(fell, vec3(0.72)) + cabRest * sqrt(fell));
        #endif
        ${CAB_LIT}`)
      .replace("void main() {", "uniform mat3 normalMatrix_;\nvoid main() {");
  };
  m.customProgramCacheKey = () => `cab ${kind} ${parts}`;
  return m;
}

/** The light at each corner, which the file has in its colours' alpha, on its own. */
function apart(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const c = g.getAttribute("color"), falls = new Uint16Array(c.count), rgb = new Uint16Array(c.count * 3);
  for (let i = 0; i < c.count; i++) {
    falls[i] = Math.round(c.getW(i) * 65535);
    rgb.set([c.getX(i), c.getY(i), c.getZ(i)].map((v) => Math.round(v * 65535)), 3 * i);
  }
  g.setAttribute("color", new THREE.BufferAttribute(rgb, 3, true));
  g.setAttribute("falls", new THREE.BufferAttribute(falls, 1, true));
  return g;
}
const numbered = (g: THREE.BufferGeometry, i: number) => g.setAttribute("part", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(i), 1));
const joined = (all: THREE.BufferGeometry[]) => (all.length > 1 ? mergeGeometries(all.map((g) => { for (const name of Object.keys(g.attributes)) if (name === "uv") g.deleteAttribute(name); return g; })) : all[0]);

/** Draws every print on one sheet, and lays that over the places they have in the cab. */
function printed(prints: Record<string, Print>, places: Record<string, Placed>, sheetW = SHEET_W): { sheet: THREE.Texture; geometry: THREE.BufferGeometry; corners: Map<string, [from: number, to: number]> } {
  const names = Object.keys(places).filter((n) => prints[n]).sort((a, b) => prints[b].high - prints[a].high), at = new Map<string, [number, number]>(), cornersOf = new Map<string, [number, number]>();
  let x = 0, y = 0, row = 0;
  for (const n of names) {
    const { wide, high } = prints[n];
    if (x + wide > sheetW) { x = 0; y += row + GAP; row = 0; }
    at.set(n, [x, y]);
    x += wide + GAP; row = Math.max(row, high);
  }
  const tall = 2 ** Math.ceil(Math.log2(y + row)), sheet = painted(sheetW, tall, (c) => {
    for (const n of names) { const own = painted(prints[n].wide, prints[n].high, prints[n].paint); c.drawImage(own.image as HTMLCanvasElement, ...at.get(n)!); own.dispose(); }
  });
  const position: number[] = [], normal: number[] = [], uv: number[] = [], color: number[] = [], finish: number[] = [], falls: number[] = [], index: number[] = [];
  const [o, right, up, p] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const n of names) {
    const { wide, high, glow, matt = 1, rough = 0.5 } = prints[n], place = places[n], [px, py] = at.get(n)!, first = position.length / 3;
    o.fromArray(place.at); right.fromArray(place.x); up.fromArray(place.y);
    const out = right.clone().cross(up).normalize();
    const corners = place.round ? Array.from({ length: 48 }, (_, i) => [Math.cos((i / 24) * Math.PI), Math.sin((i / 24) * Math.PI)]) : [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of corners) {
      p.copy(o).addScaledVector(right, a).addScaledVector(up, b);
      position.push(...p.toArray()); normal.push(...out.toArray());
      uv.push((px + (0.5 + a / 2) * wide) / sheetW, 1 - (py + (0.5 - b / 2) * high) / tall);
      const [l0, l1, l2, l3] = place.light, s = 0.5 + a / 2, t = 0.5 + b / 2;
      falls.push(Math.sqrt(Math.max(0, (l0 * (1 - s) + l1 * s) * (1 - t) + (l3 * (1 - s) + l2 * s) * t)));
      color.push(matt, matt, matt); finish.push(rough, 0, 0, glow / matt);
    }
    for (let i = 1; i < corners.length - 1; i++) index.push(first, first + i, first + i + 1);
    cornersOf.set(n, [first, first + corners.length]);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, list, size] of [["position", position, 3], ["normal", normal, 3], ["uv", uv, 2], ["color", color, 3], ["finish", finish, 4], ["falls", falls, 1]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  geometry.setIndex(index);
  return { sheet, geometry, corners: cornersOf };
}

/** For prints that lie closer to what they are on than a graphics card can tell. */
const SHEET: THREE.MeshStandardMaterialParameters = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
/** How a part stands: its axes, x, y and z, and its place. */
const standing = (twelve: number[]) => new THREE.Matrix4().fromArray(twelve.flatMap((v, i) => (i % 3 === 2 ? [v, i === 11 ? 1 : 0] : [v])));

/** Loads the file and its light map, and builds all of the cab but what is drawn by the game. `asCode`: to look as those lit live, which shine all over; else only small things do. */
async function shapesOf<M extends CabShape & Pick<More, "moving"> & Pick<Made, "stains">>(file: string, lightMap: string, asCode: boolean, emittersOf: (more: M) => Emitter[] = () => []) {
  const [shapes, light] = await Promise.all([loadShapes(file), new THREE.TextureLoader().loadAsync(lightMap)]);
  const more = shapes.more as unknown as M, { eye, moving } = more, group = new THREE.Group(), root = new THREE.Group(), names = Object.keys(moving);
  root.position.fromArray(eye).negate();
  group.add(root);
  light.flipY = false; light.generateMipmaps = false; light.minFilter = THREE.LinearFilter;
  // Two lights without colour side by side, or one with it.
  if (asCode) light.format = THREE.RedFormat; else light.colorSpace = THREE.SRGBColorSpace;
  const wear = wearTile(), chips = chipTile();
  for (const t of [wear, chips]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; }
  // After the parts one more, which never moves.
  const rest = names.map((n) => standing(moving[n])), stand = [...rest.map((m) => m.clone()), new THREE.Matrix4()], sky = new THREE.Color(), cabRest = { value: 0 }, straight = new THREE.Matrix3();
  const rays = new CabRays(more, emittersOf(more)), code = { ...SHINE, AS_CODE: "", ...(more.stains ? { STAINS: more.stains.toFixed(2) } : {}) }, stainMap = { value: null as THREE.Texture | null };
  const large = asCode ? { ...rays.defines, ...code } : rays.defines, small = asCode ? large : { ...rays.defines, ...SHINE };
  const uniforms: Record<string, THREE.IUniform> = { ...rays.uniforms, wearMap: { value: wear }, chipMap: { value: chips }, lightPicture: { value: light }, stainMap, cabSky: { value: sky }, cabRest, parts: { value: stand }, normalMatrix_: { value: straight } };

  const add = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, order = 0) => {
    const it = new THREE.Mesh(geometry, material);
    it.name = name; it.renderOrder = order;
    root.add(it);
    return it;
  };
  const once = (name: string) => (shapes.get(name) ?? []).map((g) => g.clone());
  const some = (name: string, all: THREE.BufferGeometry[], material: () => THREE.Material, order = 0) => (all.length ? add(name, joined(all), material(), order) : null);
  const room = once("room").map((it) => { it.setAttribute("lit", it.getAttribute("uv")); it.deleteAttribute("uv"); return it; });
  const roomPaint = cabMaterial("room", large, uniforms);
  const all = room.map((g) => add("room", g, roomPaint, 0.5));      // after the small things that stand before it
  some("parts", [...once("parts"), ...once("beyond")].map(apart), () => cabMaterial("corners", small, uniforms));
  some("cloth", once("cloth").map(apart), () => cabMaterial("cloth", large, uniforms));
  const pieces = names.flatMap((n, i) => once(n).map((g) => numbered(apart(g), i)));
  if (pieces.length) add("moving", joined(pieces), cabMaterial("moving", small, uniforms, stand.length)).frustumCulled = false;
  some("glass", once("glass").map(apart), () => cabMaterial("glass", large, uniforms, 0, {
    color: 0x000000, transparent: true, opacity: 0.05, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }), 2);
  // The grain leans the way the view does.
  all[0].onBeforeRender = (_r, _s, camera) => { straight.getNormalMatrix(root.matrixWorld.clone().premultiply(camera.matrixWorldInverse)); };

  return {
    more, group, names, rest, stand, once, add, stainMap, openings: rays.openings,
    /** For what is drawn by the game. `parts`: whether some of it moves. */
    sheet: (map: THREE.Texture, o: THREE.MeshStandardMaterialParameters, parts = false) => cabMaterial("prints", large, uniforms, parts ? stand.length : 0, { map, ...o }),
    light(open: THREE.Color, little: number, into: CabLight | null) {
      sky.copy(open);
      cabRest.value = little + rays.take(open, into);
      rays.follow((part) => stand[names.indexOf(part)]);
    },
  };
}

/** How much light a sheet of paper so white gives itself. */
function shine(geometry: THREE.BufferGeometry, on: boolean, matt = PAPER_MATT): void {
  const finish = geometry.getAttribute("finish") as THREE.BufferAttribute;
  for (let i = 0; i < finish.count; i++) finish.setW(i, (on ? LAMPLIT_GLOW : PAPER_GLOW) / matt);
  finish.needsUpdate = true;
}

/** A cab made in Blender, with its prints, and its paper if it has a place for one. */
export async function bakedCab(file: string, lightMap: string, prints: Record<string, Print>, paper?: Paper): Promise<BakedCab> {
  const cab = await shapesOf<More>(file, lightMap, false, ({ prints: places }) => Object.entries(prints).flatMap(([name, { lights }]) => {
    const place = places[name];
    if (!lights || !place) return [];
    const x = new THREE.Vector3(...place.x), y = new THREE.Vector3(...place.y), area = 4 * x.length() * y.length() * (place.round ? Math.PI / 4 : 1);
    return [{ at: new THREE.Vector3(...place.at), out: x.cross(y).normalize(), color: new THREE.Color(...lights).multiplyScalar(area) }];
  }));
  const { more: { eye, prints: places }, group, names, rest, stand } = cab;
  const print = (name: string, { sheet, geometry }: Pick<ReturnType<typeof printed>, "sheet" | "geometry">) => cab.add(name, geometry, cab.sheet(sheet, SHEET), 1);
  const some = (live: boolean) => Object.fromEntries(Object.entries(prints).filter(([, p]) => Boolean(p.live) === live)), all = printed(some(false), places);
  print("prints", all);
  const sendPiece = pieceSender(), live = new Map(Object.entries(some(true)).map(([name, p]) => {
    const own = printed({ [name]: p }, places, p.wide), due = new Set<PieceOf>();
    print(name, own).onBeforeRender = (renderer) => { for (const piece of due) sendPiece(renderer, own.sheet, piece); due.clear(); };
    return [name, { sheet: own.sheet, due }];
  }));
  let card: CabCard | undefined;
  if (paper) {
    const { form, lean, at, x, y } = paper, { sheet, geometry } = printed({ card: { ...form, paint: () => {}, glow: PAPER_GLOW, matt: PAPER_MATT, rough: 0.95 } }, { card: paper }, form.wide);
    print("card", { sheet, geometry });
    card = { form, sheet, lean, at: [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]], right: x, up: y, lamp: (on) => shine(geometry, on) };
  }
  const turned = new THREE.Matrix4();
  return {
    group, eye, card, openings: cab.openings, light: cab.light,
    turn(part, axis, angle) {
      const i = names.indexOf(part);
      stand[i].copy(rest[i]).multiply(axis === "x" ? turned.makeRotationX(angle) : turned.makeRotationZ(angle));
    },
    shine(name, glow) {
      const [from, to] = all.corners.get(name)!, finish = all.geometry.getAttribute("finish") as THREE.BufferAttribute, own = Math.fround(glow / (prints[name].matt ?? 1));
      if (finish.getW(from) === own) return;
      for (let i = from; i < to; i++) finish.setW(i, own);
      finish.needsUpdate = true;
    },
    redraw(name, piece) {
      const { sheet, due } = live.get(name)!, c = (sheet.image as HTMLCanvasElement).getContext("2d")!, { x, y, w, h } = piece;
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); prints[name].paint(c); c.restore();
      due.add(piece);
    },
    place(name) {
      const { at, x, y } = places[name];
      return { at: [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]], x, y };
    },
  };
}

// ── Cabs made in code ────────────────────────────────────────────────────

/** Points of a print to a metre of it, a metre from the eye: as many as the largest zoom shows on a screen of 2160 lines. */
const SHARP = 4500;
/** How white what is printed is: as white as in the code the scales of the meters drown by day. By eye. A picture whose finish says `paint` in its `userData` is none, but paint. */
const PRINT_MATT = 0.62;
/** How far a picture is drawn out over its edges, so that no other shows there. */
const OVER = 3;
/** What light does not change, only shines: hardly any of it is thrown back. */
const SHINES_MATT = 0.02;
type Finish = THREE.MeshStandardMaterial;
const looksOf = (m: Finish) => `${m.emissiveIntensity} ${m.opacity} ${m.color.getHex()} ${m.emissive?.getHex()}`;
/** Whether a finish has a tiled picture as its paint, and no lettering. */
const isStained = (m: Finish) => m.map?.wrapS === THREE.RepeatWrapping;

/** Lays pictures out on one sheet: where each is, in shares of the sheet, from its lower left corner. Without a picture it is a white spot. */
function onOneSheet(all: Map<THREE.Texture | null, number>): { sheet: THREE.Texture; at: Map<THREE.Texture | null, [x: number, y: number, w: number, h: number]> } {
  const sizes = [...all].map(([map, long]) => {
    const { width = 8, height = 8 } = (map?.image ?? {}) as { width?: number; height?: number }, scale = Math.min(1, long / Math.max(width, height));
    return { map, w: Math.max(4, Math.round(width * scale)), h: Math.max(4, Math.round(height * scale)), x: 0, y: 0 };
  }).sort((a, b) => b.h - a.h);
  let x = GAP, y = GAP, row = 0;
  for (const it of sizes) {
    if (x + it.w + GAP > SHEET_W) { x = GAP; y += row + GAP; row = 0; }
    Object.assign(it, { x, y });
    x += it.w + GAP; row = Math.max(row, it.h);
  }
  const tall = 2 ** Math.ceil(Math.log2(y + row + GAP));
  const sheet = painted(SHEET_W, tall, (c) => {
    c.imageSmoothingQuality = "high"; c.fillStyle = "#fff";
    for (const it of sizes) {
      if (!it.map) { c.fillRect(it.x - OVER, it.y - OVER, it.w + 2 * OVER, it.h + 2 * OVER); continue; }
      const image = it.map.image as HTMLCanvasElement;
      c.drawImage(image, it.x - OVER, it.y - OVER, it.w + 2 * OVER, it.h + 2 * OVER);
      c.clearRect(it.x, it.y, it.w, it.h);
      c.drawImage(image, it.x, it.y, it.w, it.h);
    }
  });
  return { sheet, at: new Map(sizes.map(({ map, x, y, w, h }) => [map, [x / SHEET_W, 1 - (y + h) / tall, w / SHEET_W, h / tall]])) };
}

/** A cab made in code as the file has it with its light: assets/models/<id>-cab.glbz. Where that does not come, or is of another cab, as `make` makes it. */
export async function litCab(id: string, make: () => Promise<CabModel>): Promise<CabModel> {
  const coming = shapesOf<Made & Pick<More, "moving">>(`assets/models/${id}-cab.glbz`, `assets/models/${id}-cab.webp`, true).catch((err: unknown) => { console.warn(`${id}: the light of its cab did not come`, err); return null; });
  const made = await undrawn(make).catch(make), cab = await coming;
  if (!cab) return make();
  const nodes: THREE.Object3D[] = [], { more, group, rest, stand } = cab;
  made.group.traverse((it) => nodes.push(it));
  if (nodes.length !== more.nodes) { console.warn(`${id}: its cab is no longer the one its light was worked out for (tools/cab-shapes.ts)`); return make(); }
  made.group.updateMatrixWorld(true);

  // What bears a picture: one mesh in the file, triangle after triangle in the order of `bears`.
  const all = cab.once("prints"), whole = all.length > 1 ? mergeGeometries(all) : all[0], index = whole.index!, own = (node: number) => (nodes[node] as THREE.Mesh).material as Finish;
  const pieces = more.bears.map(([node, triangles, part, kind], i) => {
    const start = 3 * more.bears.slice(0, i).reduce((sum, [, n]) => sum + n, 0), corners = [...new Set(Array.from({ length: 3 * triangles }, (_, k) => index.getX(start + k)))];
    return { material: own(node), part, kind, start, count: 3 * triangles, corners, looks: "" };
  });
  const at = whole.getAttribute("position") as THREE.BufferAttribute, uv = whole.getAttribute("uv"), way = whole.getAttribute("normal") as THREE.BufferAttribute, p = new THREE.Vector3();
  const count = at.count, color = new THREE.BufferAttribute(new Float32Array(count * 4), 4), finish = new THREE.BufferAttribute(new Float32Array(count * 4), 4), falls = new Float32Array(count), of = new Float32Array(count).fill(rest.length), on = new Float32Array(count * 2);
  const wanted = new Map<THREE.Texture | null, number>();
  for (const { material: { map }, corners, kind } of pieces) {
    if (kind !== "print") continue;
    const box = new THREE.Box3().setFromPoints(corners.map((i) => new THREE.Vector3().fromBufferAttribute(at, i)));
    wanted.set(map, Math.max(wanted.get(map) ?? 0, map ? (Math.hypot(...box.getSize(p).toArray()) / Math.max(0.3, box.distanceToPoint(new THREE.Vector3()))) * SHARP : 8));
  }
  const { sheet, at: places } = onOneSheet(wanted), light = whole.getAttribute("color");
  const back = more.frames.map((f) => standing(f).invert()), straight = back.map((m) => new THREE.Matrix3().getNormalMatrix(m));
  for (const { material, part, kind, corners } of pieces) {
    const [x, y, w, h] = (kind === "print" && places.get(material.map)) || [0, 0, 1, 1];
    for (const i of corners) {
      falls[i] = light.getW(i);
      on.set([x + uv.getX(i) * w, y + (1 - uv.getY(i)) * h], 2 * i);      // glTF counts from the top
      if (part < 0) continue;
      of[i] = part;
      at.setXYZ(i, ...p.fromBufferAttribute(at, i).applyMatrix4(back[part]).toArray());
      way.setXYZ(i, ...p.fromBufferAttribute(way, i).applyMatrix3(straight[part]).normalize().toArray());
    }
  }
  whole.setAttribute("uv", new THREE.BufferAttribute(on, 2)); whole.setAttribute("color", color); whole.setAttribute("finish", finish);
  whole.setAttribute("falls", new THREE.BufferAttribute(falls, 1)); whole.setAttribute("part", new THREE.BufferAttribute(of, 1));
  /** Gives the corners of what bears a picture the looks its finish has now. */
  const look = () => {
    let fresh = false;
    for (const it of pieces) {
      const m = it.material;
      if (it.kind === "paper" || it.looks === (it.looks = looksOf(m))) continue;
      fresh = true;
      const shines = m instanceof THREE.MeshBasicMaterial, matt = shines ? SHINES_MATT : m.map && !m.userData.paint ? PRINT_MATT : 1, paint = m.color.clone().multiplyScalar(matt), grey = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, thrown = Math.max(1e-3, grey(paint));
      const own = shines ? 1 : m.emissiveIntensity * grey(m.emissive), glow = shines ? 1 / matt : own / thrown;
      // A lamp may shine in another colour than its glass has.
      if (!shines && own > 0) paint.lerp(m.emissive.clone().multiplyScalar(thrown / grey(m.emissive)), own / (own + thrown));
      const [r, g, b] = paint.toArray();
      for (const i of it.corners) { color.setXYZW(i, r, g, b, m.opacity); finish.setXYZW(i, m.roughness ?? 1, m.metalness ?? 0, 0, glow); }
    }
    if (fresh) color.needsUpdate = finish.needsUpdate = true;
  };
  look();

  /** Those of one kind, or one of them, as a mesh of its own over the same corners. */
  const only = (some: typeof pieces) => {
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(whole.attributes)) g.setAttribute(name, a);
    return g.setIndex(some.flatMap(({ start, count: n }) => Array.from({ length: n }, (_, k) => index.getX(start + k))));
  };
  const prints = pieces.filter(({ kind }) => kind === "print");
  if (prints.length) cab.add("prints", only(prints), cab.sheet(sheet, { transparent: true, alphaTest: 0.02 }, true), 1).frustumCulled = false;
  for (const it of pieces.filter(({ kind }) => kind === "screen")) cab.add("screen", only([it]), it.material instanceof THREE.MeshBasicMaterial ? it.material : cab.sheet(it.material.map!, {}, true), 1).frustumCulled = false;
  let card = made.card;
  for (const it of pieces.filter(({ kind }) => kind === "paper")) {
    const geometry = only([it]).toNonIndexed(), corners = geometry.getAttribute("position").count, lit = it.corners.reduce((sum, i) => sum + falls[i] ** 2, 0) / it.corners.length, matt = THREE.MathUtils.clamp((PAPER_MATT * PAPER_FALLS) / lit, PAPER_MATT, WHITEST);
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(3 * corners).fill(matt), 3));
    geometry.setAttribute("finish", new THREE.BufferAttribute(Float32Array.from({ length: 4 * corners }, (_, i) => (i % 4 ? 0 : 0.95)), 4));
    shine(geometry, false, matt);
    const { sheet: blank, form: { wide, high } } = made.card!, c = (blank.image as HTMLCanvasElement).getContext("2d")!;
    c.fillStyle = "#efeadd"; c.fillRect(0, 0, wide, high);      // until somebody writes on it
    cab.add("card", geometry, cab.sheet(blank, {}), 1);
    card = { ...made.card!, lamp: (on) => shine(geometry, on, matt) };
  }

  // From here on it only moves and writes: what it would have been drawn with is let go.
  const paints = nodes.flatMap((it) => (it instanceof THREE.Mesh ? [it.material].flat() as Finish[] : []));
  if (more.stains) cab.stainMap.value = paints.find(isStained)!.map;
  const none = new THREE.BufferGeometry(), kept = new Set([...pieces.filter(({ kind }) => kind !== "print").map(({ material }) => material), ...paints.filter(isStained)]);
  for (const it of nodes) {
    if (!(it instanceof THREE.Mesh)) continue;
    it.geometry = none;
    for (const m of [it.material].flat() as Finish[]) if (!kept.has(m)) for (const t of [m.map, m.bumpMap, m.roughnessMap]) if (t) (t.image as HTMLCanvasElement).width = 0;
  }
  const movers = more.moves.map((node) => nodes[node]);
  return {
    group, seat: made.seat, openings: cab.openings, light: cab.light, card, convel: made.convel,
    update(s: CabState, dt: number) {
      const moving = made.update(s, dt);
      movers.forEach((it, i) => { it.updateWorldMatrix(true, false); stand[i].copy(it.matrixWorld); });
      look();
      return moving;
    },
  };
}
