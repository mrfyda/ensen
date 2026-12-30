// BAKED CAB — a driving cab made in Blender (blender/lib/daylight.py), drawn in a handful of calls: how the
// light of the sky falls on everything through its windows was worked out there. For the sun and for lamps, which
// move, every point asks for itself whether the way to them goes out at a window, past what stands in the cab, so
// there are no shadow maps; and what is polished asks the same for the way it mirrors.
//
// `room` has that light in a picture, all else at its corners; `prints` are drawn on one sheet; what turns or
// tips is one mesh, each corner knowing which of its parts it belongs to.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { LAMPLIT_GLOW, painted, PAPER_GLOW } from "./cab-kit.ts";
import { CAB_LIT, CAB_RAYS, CabRays } from "./cab-rays.ts";
import { GLOW, loadShapes } from "./gltf.ts";

import type { CabCard, CardForm } from "../content/trains.ts";
import type { CabLight, Opening } from "../route/cab-light.ts";
import type { Paint } from "./cab-kit.ts";
import type { CabShape } from "./cab-rays.ts";

/** A printed face: how it is drawn, how many points wide and high, how much of its light it gives itself, and how much of what falls on it. */
export interface Print { wide: number; high: number; paint: Paint; glow: number; matt?: number; rough?: number; /** What it gives in the dark, on average, where that lights what is round it. */ lights?: THREE.Vector3Tuple }
/** Where a print is: its middle, and from there to its right-hand and its upper edge; and the light at its corners. */
interface Placed { at: THREE.Vector3Tuple; x: THREE.Vector3Tuple; y: THREE.Vector3Tuple; round?: true; light: [number, number, number, number] }
/** Paper for the timetable, and how far the Driver bends over it. */
export interface Paper extends Placed { form: CardForm; lean: THREE.Vector3Tuple }
interface More extends CabShape { prints: Record<string, Placed>; moving: Record<string, number[]> }

export interface BakedCab {
  group: THREE.Group;
  eye: THREE.Vector3Tuple;
  /** Turns a moving part about an axis of its own, from how it stands in the file. */
  turn(part: string, axis: "x" | "z", angle: number): void;
  /** What the sky sends in at the windows, what little light there is besides, and what else there is outside. */
  light(sky: THREE.Color, rest: number, into: CabLight | null): void;
  openings: Opening[];
  card?: CabCard;
}

const SHEET_W = 2048, GAP = 8;
/** How white the timetable's paper is: with the sun on it anything whiter drowns the print. By eye. */
const PAPER_MATT = 0.6;

/** Fine grain as two slants, blotches and scratches, and where paint has come off: a tile for every surface. */
function wearTile(): THREE.Texture {
  const N = 512, field = (cells: number) => {
    const at = Array.from({ length: cells * cells }, Math.random);
    return (x: number, y: number) => {
      const u = (x / N) * cells, v = (y / N) * cells, i = Math.floor(u), j = Math.floor(v), s = (t: number) => t * t * (3 - 2 * t), [a, b] = [s(u - i), s(v - j)];
      const p = (m: number, n: number) => at[(n % cells) * cells + (m % cells)];
      return (p(i, j) * (1 - a) + p(i + 1, j) * a) * (1 - b) + (p(i, j + 1) * (1 - a) + p(i + 1, j + 1) * a) * b;
    };
  };
  const [fine, finer, broad, wide, flake, flakes, edge] = [128, 256, 6, 14, 24, 52, 128].map(field), height = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) height[y * N + x] = fine(x, y) + 0.6 * finer(x, y);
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
      const scratch = d.data[4 * i] / 255, blotch = 0.55 * broad(x, y) + 0.45 * wide(x, y), off = 0.42 * flake(x, y) + 0.36 * flakes(x, y) + 0.22 * edge(x, y);
      // Alpha stays full: a canvas keeps colours only as well as their alpha is high.
      d.data.set([127 + sx * 200, 127 + sy * 200, 255 * Math.min(1, blotch * 0.75 + scratch * 0.5), 255], 4 * i);
      spots[i] = off;
    }
    c.putImageData(d, 0, 0);
  }, false);
}
const spots = new Float32Array(512 * 512);

/** Where paint is off, as a picture of its own. */
function chipTile(): THREE.Texture {
  const d = new Uint8Array(spots.length);
  spots.forEach((v, i) => { d[i] = Math.round(255 * Math.min(1, Math.max(0, (v - 0.2) / 0.6))); });
  return new THREE.DataTexture(d, 512, 512, THREE.RedFormat);
}

const FRAGMENT = `
varying vec4 vFinish; varying vec3 vSpot; varying vec3 vFace; varying vec3 vAt;
uniform sampler2D wearMap, chipMap; uniform vec3 cabSky; uniform float cabRest;
#ifdef LIGHT_MAP
varying vec2 vLit; uniform sampler2D lightPicture;
#else
varying float vFalls;
#endif
vec3 falls() {
#ifdef LIGHT_MAP
  return texture2D(lightPicture, vLit).rgb;
#else
  return vec3(vFalls * vFalls);
#endif
}
${CAB_RAYS}
vec2 spotOn(vec3 n) { n = abs(n); return n.y > max(n.x, n.z) ? vSpot.xz : n.x > n.z ? vSpot.zy : vSpot.xy; }`;

/** Teaches a material the light, the paint and the wear that a cab's meshes bring. */
function cabMaterial(kind: "room" | "corners" | "moving" | "cloth" | "prints" | "glass", rays: Record<string, number | string>, uniforms: Record<string, THREE.IUniform>, parts = 0, more: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...more });
  m.defines = { ...m.defines, ...rays };
  if (kind === "room") m.defines = { ...m.defines, LIGHT_MAP: "" };
  if (kind === "moving") m.defines = { ...m.defines, PARTS: parts };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const moving = kind === "moving";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec4 finish; varying vec4 vFinish; varying vec3 vSpot; varying vec3 vFace; varying vec3 vAt;
        #ifdef LIGHT_MAP
        attribute vec2 lit; varying vec2 vLit;
        #else
        attribute float falls; varying float vFalls;
        #endif
        ${moving ? "attribute float part; uniform mat4 parts[PARTS];" : ""}`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\nvFace = objectNormal;\n${moving ? "objectNormal = mat3(parts[int(part)]) * objectNormal;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvSpot = position; vFinish = finish;
        #ifdef LIGHT_MAP
        vLit = lit;
        #else
        vFalls = falls;
        #endif
        ${moving ? "transformed = (parts[int(part)] * vec4(transformed, 1.0)).xyz;" : ""}
        vAt = transformed;`);
    const wears = kind !== "prints" && kind !== "glass";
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
        vec4 worn = texture2D(wearMap, spot * 3.1);
        float chip = smoothstep(1.06 - 0.62 * vFinish.z, 1.09 - 0.62 * vFinish.z, texture2D(chipMap, spot * 5.3).r) * step(0.05, vFinish.z);
        // Bare metal shows every scratch, and is duller where hands have been.
        float bare = smoothstep(0.3, 0.8, vFinish.y);
        diffuseColor.rgb *= mix(0.93 + 0.12 * worn.b, 0.66 + 0.48 * worn.b, bare);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + vec3(0.20), chip * 0.85);` : ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor = ${kind === "glass" ? "0.05" : "vFinish.x"}${wears ? " * mix(0.80 + 0.42 * worn.b, 0.55 + 1.15 * worn.b, bare)" : ""};`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\nmetalnessFactor = ${kind === "glass" ? "0.0" : "vFinish.y"};`)
      .replace("#include <emissivemap_fragment>", `totalEmissiveRadiance += diffuseColor.rgb * vFinish.w * ${kind === "prints" ? "1.0" : GLOW.toFixed(1)};\n#include <emissivemap_fragment>`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        ${wears ? `{
          vec2 g = (texture2D(wearMap, spot * 5.0).rg - 0.498) * 0.03;
          vec3 n = abs(vFace), t = n.y > max(n.x, n.z) ? vec3(g.x, 0.0, g.y) : n.x > n.z ? vec3(0.0, g.y, g.x) : vec3(g, 0.0);
          normal = normalize(normal - normalMatrix_ * t);
        }` : ""}`)
      .replace("#include <lights_fragment_maps>", `
        // An eye that has got used to a cab sees more in its dark corners than there is.
        irradiance = PI * (cabSky * pow(fell, vec3(0.72)) + cabRest * sqrt(fell));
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
const joined = (all: THREE.BufferGeometry[]) => (all.length > 1 ? mergeGeometries(all.map((g) => { for (const name of Object.keys(g.attributes)) if (name === "uv") g.deleteAttribute(name); return g; })) : all[0]);

/** Draws every print on one sheet, and lays that over the places they have in the cab. */
function printed(prints: Record<string, Print>, places: Record<string, Placed>, sheetW = SHEET_W): { sheet: THREE.Texture; geometry: THREE.BufferGeometry } {
  const names = Object.keys(places).filter((n) => prints[n]).sort((a, b) => prints[b].high - prints[a].high), at = new Map<string, [number, number]>();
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
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, list, size] of [["position", position, 3], ["normal", normal, 3], ["uv", uv, 2], ["color", color, 3], ["finish", finish, 4], ["falls", falls, 1]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  geometry.setIndex(index);
  return { sheet, geometry };
}

/** Loads the file and its light map, and builds the cab. */
export async function bakedCab(file: string, lightMap: string, prints: Record<string, Print>, paper?: Paper): Promise<BakedCab> {
  const [shapes, light] = await Promise.all([loadShapes(file), new THREE.TextureLoader().loadAsync(lightMap)]);
  const { eye, prints: places, moving } = shapes.more as unknown as More, group = new THREE.Group(), root = new THREE.Group(), names = Object.keys(moving);
  root.position.fromArray(eye).negate();
  group.add(root);
  light.flipY = false; light.colorSpace = THREE.SRGBColorSpace; light.generateMipmaps = false; light.minFilter = THREE.LinearFilter;
  const wear = wearTile(), chips = chipTile();
  for (const t of [wear, chips]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; }
  const rest = names.map((n) => new THREE.Matrix4().fromArray(moving[n].flatMap((v, i) => (i % 3 === 2 ? [v, i === 11 ? 1 : 0] : [v]))));
  const stand = rest.map((m) => m.clone()), sky = new THREE.Color(), cabRest = { value: 0 }, straight = new THREE.Matrix3();
  const emitters = Object.entries(prints).flatMap(([name, { lights }]) => {
    const place = places[name];
    if (!lights || !place) return [];
    const x = new THREE.Vector3(...place.x), y = new THREE.Vector3(...place.y), area = 4 * x.length() * y.length() * (place.round ? Math.PI / 4 : 1);
    return [{ at: new THREE.Vector3(...place.at), out: x.cross(y).normalize(), color: new THREE.Color(...lights).multiplyScalar(area) }];
  });
  const rays = new CabRays(shapes.more as unknown as More, emitters);
  const uniforms: Record<string, THREE.IUniform> = { ...rays.uniforms, wearMap: { value: wear }, chipMap: { value: chips }, lightPicture: { value: light }, cabSky: { value: sky }, cabRest, parts: { value: stand }, normalMatrix_: { value: straight } };

  const add = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, order = 0) => {
    const it = new THREE.Mesh(geometry, material);
    it.name = name; it.renderOrder = order;
    root.add(it);
    return it;
  };
  const once = (name: string) => shapes.get(name)!.map((g) => g.clone());
  const room = shapes.get("room")!.map((g) => { const it = g.clone(); it.setAttribute("lit", it.getAttribute("uv")); it.deleteAttribute("uv"); return it; });
  const roomPaint = cabMaterial("room", rays.defines, uniforms);
  const all = room.map((g) => add("room", g, roomPaint, 0.5));      // after the small things that stand before it
  add("parts", joined([...once("parts"), ...once("beyond")].map(apart)), cabMaterial("corners", rays.defines, uniforms));
  add("cloth", joined(once("cloth").map(apart)), cabMaterial("cloth", rays.defines, uniforms));
  const pieces = names.flatMap((n, i) => once(n).map((g) => apart(g).setAttribute("part", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(i), 1))));
  add("moving", joined(pieces), cabMaterial("moving", rays.defines, uniforms, names.length)).frustumCulled = false;
  const print = (name: string, { sheet: map, geometry }: ReturnType<typeof printed>) => add(name, geometry, cabMaterial("prints", rays.defines, uniforms, 0, { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 1);
  print("prints", printed(prints, places));
  let card: CabCard | undefined;
  if (paper) {
    const { form, lean, at, x, y } = paper, { sheet, geometry } = printed({ card: { ...form, paint: () => {}, glow: PAPER_GLOW, matt: PAPER_MATT, rough: 0.95 } }, { card: paper }, form.wide), finish = geometry.getAttribute("finish");
    print("card", { sheet, geometry });
    card = {
      form, sheet, lean, at: [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]], right: x, up: y,
      lamp(on) {
        for (let i = 0; i < finish.count; i++) finish.setW(i, (on ? LAMPLIT_GLOW : PAPER_GLOW) / PAPER_MATT);
        finish.needsUpdate = true;
      },
    };
  }
  add("glass", joined(once("glass").map(apart)), cabMaterial("glass", rays.defines, uniforms, 0, {
    color: 0x000000, transparent: true, opacity: 0.05, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }), 2);
  // The grain leans the way the view does.
  all[0].onBeforeRender = (_r, _s, camera) => { straight.getNormalMatrix(root.matrixWorld.clone().premultiply(camera.matrixWorldInverse)); };

  const turned = new THREE.Matrix4();
  return {
    group, eye, card,
    turn(part, axis, angle) {
      const i = names.indexOf(part);
      stand[i].copy(rest[i]).multiply(axis === "x" ? turned.makeRotationX(angle) : turned.makeRotationZ(angle));
    },
    openings: rays.openings,
    light(open, little, into) {
      sky.copy(open);
      cabRest.value = little + rays.take(open, into);
      rays.follow((part) => stand[names.indexOf(part)]);
    },
  };
}
