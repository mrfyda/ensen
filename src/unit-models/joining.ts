// JOINING — the parts of a car that never move by themselves, in as few meshes as their looks
// allow. Materials that differ only in a number, a colour or a picture are drawn as one: each
// corner says in which row of a small table its own are, and what the shader would be told once
// for all it draws, it reads there. The sums stay the same, and so does the picture.
//
// Front-sided and two-sided stay apart: a map of shadows is drawn from the backs of the one.

import * as THREE from "three";

import { insideOf, ofSaloon, plain } from "./saloon.ts";
import { wearOf } from "./weathering.ts";

export type Built = { geometry: THREE.BufferGeometry; material: THREE.Material }[];
/** Geometry under a material. `shade` darkens a corner by its place, on materials that take vertex colours. */
export interface Piece { geometry: THREE.BufferGeometry; material: THREE.Material; shade?: (y: number, z: number, ny: number) => number; /** Where it stands among the others. */ at?: THREE.Matrix4 }

/** So many corners in one mesh, and no array of it is more than Firefox takes in a frame without a wait (train-forms.ts). */
const MOST = 58_000;
/** Pictures of its own colours, and of dirt, that one material can have: a shader reads 16 in all. */
const MAPS = 6, SOILINGS = 2;
/** Of what is joined again, no piece may have more corners than this: each train that is put together in another way has its own copy. */
const SMALL = 9000;
const SHADES = 65535;

/** A row: what one material has of its own. */
interface Skin { material: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial; map: THREE.Texture | null; from: THREE.Vector3 }
/** The rows of those that are several in one. */
const joints = new WeakMap<THREE.Material, Skin[]>();

/** What a row holds, in the order of `rowOf`, by what the shader calls it. */
const TOLD = {
  vec3: { diffuse: "told[0].rgb", emissive: "told[1].rgb", uSpan: "told[2].xyz", uWear: "told[3].xyz", uDirt: "told[4].rgb" },
  float: { roughness: "told[0].a", metalness: "told[1].a", worn: "min(told[3].w, 1.0)", opacity: "told[4].a", nightly: "told[5].x" },
  bool: { burns: "told[5].y > 0.5", twoSided: "told[5].z > 0.5" },
};
const WIDE = 7;
const NOTHING = new THREE.Color(0);

function rowOf({ material: m, map, from }: Skin, maps: THREE.Texture[], soilings: THREE.Texture[]): number[] {
  const std = m instanceof THREE.MeshStandardMaterial ? m : null, wear = wearOf(m), inside = insideOf(m);
  return [
    ...m.color.toArray(), std?.roughness ?? 1,
    ...(std ? NOTHING.clone().copy(std.emissive).multiplyScalar(std.emissiveIntensity) : NOTHING).toArray(), std?.metalness ?? 0,
    ...(wear?.uSpan.value.toArray() ?? [1, 0, 1]), map ? maps.indexOf(map) + 1 : 0,
    ...(wear?.uWear.value.toArray() ?? [0, 0, 0]), wear ? soilings.indexOf(wear.uSoiling.value) + 1 : 0,
    ...(wear?.uDirt.value ?? NOTHING).toArray(), m.opacity,
    inside?.nightly.value ?? 1, Number(inside?.burns.value ?? false), Number(inside?.twoSided.value ?? true), 0,
    ...from.toArray(), 0,
  ];
}

const OWN = new Set(["uuid", "name", "version", "userData", "color", "roughness", "metalness", "emissive", "emissiveIntensity", "opacity", "map", "vertexColors", "onBeforeCompile", "customProgramCacheKey"]);
const told = (v: unknown): unknown => (v instanceof THREE.Texture ? v.uuid : v && typeof v === "object" ? JSON.stringify(v) : v);
interface Seen { kin: string | null; patch: THREE.Material["onBeforeCompile"]; key: string }
const seen = new WeakMap<THREE.Material, Seen>();
/**
 * What a material was when it was first asked for, before the world put its own light into its shader. `kin` is all
 * that a table does not hold: materials that are the same in this can be one. Null for one with a shader that is not known here.
 */
function first(m: THREE.Material): Seen {
  let it = seen.get(m);
  if (!it) {
    const is = ofSaloon(m), other = !(m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial) || (Object.hasOwn(m, "onBeforeCompile") && !is && wearOf(m)?.patch !== m.onBeforeCompile);
    const kin = other ? null : JSON.stringify([is && is !== "glass" ? "inside" : is, m.userData.tint, m.userData.burning, ...Object.entries(m).filter(([k]) => !OWN.has(k)).map(([k, v]) => [k, told(v)])]);
    seen.set(m, it = { kin, patch: m.onBeforeCompile, key: m.customProgramCacheKey() });
  }
  return it;
}
const way = (t: THREE.Texture) => JSON.stringify([t.channel, t.offset, t.repeat, t.rotation, t.center]);
const picture = (m: Skin["material"]) => (m.map === plain ? null : m.map);
const skinsOf = (m: THREE.Material, from: THREE.Vector3): Skin[] => (joints.get(m) ?? [{ material: m as Skin["material"], map: picture(m as Skin["material"]), from: NOWHERE }]).map((s) => (from.lengthSq() ? { ...s, from: s.from.clone().add(from) } : s));
const NOWHERE = new THREE.Vector3();
const isSame = (a: Skin, b: Skin) => a.material === b.material && a.from.equals(b.from);

const pictures = (skins: Skin[]) => ({ maps: [...new Set(skins.flatMap((s) => s.map ?? []))], soilings: [...new Set(skins.flatMap((s) => wearOf(s.material)?.uSoiling.value ?? []))] });
function fits(skins: Skin[]): boolean {
  const { maps, soilings } = pictures(skins);
  return maps.length <= MAPS && soilings.length <= SOILINGS && new Set(maps.map(way)).size < 2;
}

const made = new WeakMap<THREE.Material, Map<string, THREE.Material>>();
/** One material for all of these rows, made after another. */
function jointOf(kin: string, skins: Skin[], after: number): THREE.Material {
  const like = skins[0].material, known = made.get(like) ?? new Map<string, THREE.Material>(), key = skins.map((s) => `${s.material.uuid} ${s.from.toArray()}`).join();
  made.set(like, known);
  if (!known.has(key) || drawn(known.get(key)!) < after) known.set(key, joint(kin, skins));
  return known.get(key)!;
}
function joint(kin: string, skins: Skin[]): THREE.Material {
  const like = skins[0].material, { maps, soilings } = pictures(skins), m = like.clone(), { patch, key } = first((skins.find((s) => wearOf(s.material)) ?? skins[0]).material);
  const table = new THREE.DataTexture(Float32Array.from(skins.flatMap((s) => rowOf(s, maps, soilings))), WIDE, skins.length, THREE.RGBAFormat, THREE.FloatType), moved = skins.some((s) => s.from.lengthSq());
  table.needsUpdate = true;
  // Those after the first are named here too, for whoever goes through the pictures of a material.
  Object.assign(m, { map: maps[0] ?? null, vertexColors: false }, Object.fromEntries(maps.slice(1).map((t, i) => [`map${i + 1}`, t])));
  if (ofSaloon(m) === "lamp") m.userData.saloon = "lit";
  m.onBeforeCompile = (shader, renderer) => {
    patch.call(like, shader, renderer);
    Object.assign(shader.uniforms, { skins: { value: table }, uSoiling1: { value: soilings[1] } }, Object.fromEntries(maps.slice(1).map((t, i) => [`map${i + 1}`, { value: t }])));
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 skin;\nvarying vec2 vSkin;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSkin = skin;");
    const mine: string[] = [];
    for (const [type, all] of Object.entries(TOLD)) for (const [name, at] of Object.entries(all)) {
      const before = shader.fragmentShader;
      shader.fragmentShader = before.replace(new RegExp(`(?:uniform|const) ${type} ${name}( = [^;]*)?;`), `${type} ${name};`);
      if (shader.fragmentShader !== before) mine.push(`${name} = ${at};`);
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vSkin;\nuniform highp sampler2D skins;\nvec4 told[${WIDE}];${maps.slice(1).map((_, i) => `\nuniform sampler2D map${i + 1};`).join("")}${soilings[1] ? "\nuniform sampler2D uSoiling1;" : ""}`)
      .replace("void main() {", `void main() {\nfor (int i = 0; i < ${WIDE}; i++) told[i] = texelFetch(skins, ivec2(i, int(vSkin.x + 0.5)), 0);\n${mine.join(" ")}`)
      .replace("#include <map_fragment>", maps.map((_, i) => `diffuseColor *= mix(vec4(1.0), texture2D(map${i || ""}, vMapUv), float(int(told[2].w + 0.5) == ${i + 1}));`).join("\n"))
      .replace("#include <color_fragment>", `diffuseColor.rgb *= vSkin.y / ${SHADES}.0;\n#include <color_fragment>`);
    if (soilings[1]) shader.fragmentShader = shader.fragmentShader.replace(/texture2D\(uSoiling, (.*)\)\.rg;/, "mix(texture2D(uSoiling, $1).rg, texture2D(uSoiling1, $1).rg, step(1.5, told[3].w));");
    if (moved) shader.fragmentShader = shader.fragmentShader.replaceAll("vCar.", "(vCar - told[6].xyz).");
  };
  m.customProgramCacheKey = () => `${key} joined ${maps.length} ${soilings.length} ${moved}`;
  joints.set(m, skins);
  seen.set(m, { kin, patch: m.onBeforeCompile, key: m.customProgramCacheKey() });
  return m;
}

/** Whether anything is drawn on it by the place it has on a picture. */
const pictured = (m: THREE.Material) => Object.values(m).some((v) => v instanceof THREE.Texture && v !== plain);

/** Writes geometries into one, with an index unless none of them has one: all that the first has, or for a joint what its shader reads. */
function written(some: { piece: Piece; rows: number[] | null }[], joint: THREE.Material | null): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(), all = some.map(({ piece }) => piece.geometry), corners = all.reduce((n, g) => n + g.getAttribute("position").count, 0), like = new Map<string, THREE.BufferAttribute>();
  for (const g of joint ? all : all.slice(0, 1)) for (const [name, a] of Object.entries(g.attributes)) if (!like.has(name)) like.set(name, a as THREE.BufferAttribute);
  if (joint) for (const name of like.keys()) if (!(["position", "normal", "lampY"].includes(name) || (name === "uv" && pictured(joint)))) like.delete(name);
  for (const [name, { array: from, itemSize, normalized }] of like) {
    const into = new (from.constructor as Float32ArrayConstructor)(corners * itemSize);
    let k = 0;
    for (const { piece: { geometry: g, at } } of some) {
      const a = g.getAttribute(name) as THREE.BufferAttribute | undefined, own = at && (name === "position" || name === "normal") ? (name === "position" ? a!.clone().applyMatrix4(at) : a!.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(at))) : a;
      if (own) into.set(own.array, k);
      k += g.getAttribute("position").count * itemSize;
    }
    out.setAttribute(name, new THREE.BufferAttribute(into, itemSize, normalized));
  }
  const shaded = !joint && some.some(({ piece }) => piece.shade), skin = joint ? new Uint16Array(corners * 2) : null, colour = shaded ? new Float32Array(corners * 3) : null;
  if (skin || colour) {
    let k = 0;
    for (const { piece: { geometry: g, shade, material }, rows } of some) {
      const p = g.getAttribute("position"), n = g.getAttribute("normal"), was = g.getAttribute("skin");
      const grey = material.vertexColors && !shade ? g.getAttribute("color") : null;
      for (let i = 0; i < p.count; i++, k++) {
        const dark = shade && material.vertexColors ? shade(p.getY(i), p.getZ(i), n.getY(i)) : grey?.getX(i) ?? 1;
        colour?.fill(dark, k * 3, k * 3 + 3);
        if (skin) { skin[2 * k] = rows![was ? was.getX(i) : 0]; skin[2 * k + 1] = was ? was.getY(i) : Math.round(dark * SHADES); }
      }
    }
    if (skin) out.setAttribute("skin", new THREE.BufferAttribute(skin, 2)); else out.setAttribute("color", new THREE.BufferAttribute(colour!, 3));
  }
  // Whoever works out what the windows light looks for the lamps.
  let from = 0;
  const lamps = some.flatMap(({ piece: { geometry: g, material } }): [number, number][] => { const count = g.getAttribute("position").count, start = from; from += count; return ofSaloon(material) === "lamp" ? [[start, count]] : (g.userData.lamps as [number, number][] | undefined ?? []).map(([a, n]) => [a + start, n]); });
  if (joint && lamps.length) out.userData.lamps = lamps;
  if (all.some((g) => g.index)) {
    const index = new (corners > 65535 ? Uint32Array : Uint16Array)(all.reduce((n, g) => n + (g.index ?? g.getAttribute("position")).count, 0));
    let k = 0, base = 0;
    for (const g of all) {
      const count = g.getAttribute("position").count, own = g.index?.array;
      if (own) for (let i = 0; i < own.length; i++) index[k++] = own[i] + base; else for (let i = 0; i < count; i++) index[k++] = i + base;
      base += count;
    }
    out.setIndex(new THREE.BufferAttribute(index, 1));
  }
  return out;
}

/** three.js draws what is as far off in the order its materials were made in. */
const drawn = (m: THREE.Material) => (m as unknown as { id: number }).id;

interface Group<P extends Piece> { kin: string | null; material: THREE.Material; skins: Skin[]; pieces: P[] }
const HERE = new THREE.Matrix4();
/** How far a piece was moved, if it matters to its shader. */
const shift = ({ material, at }: Piece) => (at && (wearOf(material) || joints.has(material)) ? new THREE.Vector3().setFromMatrixPosition(at) : NOWHERE);

/** Which pieces can be drawn as one, those on top of each other in the order they would be drawn in. */
function alike<P extends Piece>(pieces: P[]): Group<P>[] {
  const groups: Group<P>[] = [];
  for (const piece of [...pieces].sort((a, b) => drawn(a.material) - drawn(b.material))) {
    const { material } = piece, { kin } = first(material), own = kin === null ? [] : skinsOf(material, shift(piece));
    let group = groups.find((g) => (kin === null ? g.material === material : g.kin === kin && fits([...g.skins, ...own])));
    if (!group) groups.push(group = { kin, material, skins: [], pieces: [] });
    for (const s of own) if (!group.skins.some((o) => isSame(o, s))) group.skins.push(s);
    group.pieces.push(piece);
  }
  return groups;
}

/** `after`: the material it has to be drawn after, or null if one that needs no table can stay as it is. */
function asOne({ kin, material, skins, pieces }: Group<Piece>, after: number | null = null): Built {
  const same = pieces.every((p) => p.material === material && shift(p) === NOWHERE) && (after === null || kin === null || material.transparent || !(material instanceof THREE.MeshStandardMaterial)), it = same ? material : jointOf(kin!, skins, after ?? 0), parts: { piece: Piece; rows: number[] | null }[][] = [[]];
  let corners = 0;
  for (const piece of pieces) {
    const n = piece.geometry.getAttribute("position").count;
    if (corners && corners + n > MOST) { parts.push([]); corners = 0; }
    corners += n;
    parts.at(-1)!.push({ piece, rows: same ? null : skinsOf(piece.material, shift(piece)).map((s) => skins.findIndex((o) => isSame(o, s))) });
  }
  return parts.map((part) => ({ geometry: written(part, same ? null : it), material: it }));
}

/** Puts pieces together that can be drawn as one. */
export function join(pieces: Piece[]): Built {
  const groups = alike(pieces);
  let last = 0;
  if (groups.length < 2) return groups.flatMap((group) => asOne(group));
  return groups.flatMap((group) => { const built = asOne(group, last); last = Math.max(last, drawn(built[0].material)); return built; });
}

const again = new WeakMap<THREE.BufferGeometry, Map<string, Built>>();
/** The same, once for the same pieces. */
function joinedOnce(group: Group<Piece>): Built {
  const { pieces } = group, first = pieces[0].geometry, known = again.get(first) ?? new Map<string, Built>(), key = pieces.map(({ geometry, material, at }) => `${geometry.uuid} ${material.uuid} ${at?.elements ?? ""}`).join();
  again.set(first, known);
  if (!known.has(key)) known.set(key, asOne(group));
  return known.get(key)!;
}

/**
 * Joins what is still loose on a car: lenses and their rings, the ends of a coach, lettering. What `moves` by itself is
 * left alone, with all that is on it.
 */
export function joinCar(car: THREE.Object3D, moves: (it: THREE.Object3D) => boolean): void {
  const spaces: { on: THREE.Object3D; loose: (Piece & { it: THREE.Mesh })[] }[] = [];
  const walk = (on: THREE.Object3D, within?: (typeof spaces)[number]) => {
    const space = within ?? { on, loose: [] };
    if (!within) spaces.push(space);
    for (const it of on.children) {
      it.updateMatrix();
      const at = it.matrix.equals(HERE) ? undefined : it.matrix;
      if (!(it instanceof THREE.Mesh)) { walk(it, at || on instanceof THREE.LOD || moves(it) ? undefined : space); continue; }
      const material = it.material as THREE.Material, dirt = wearOf(material) || joints.has(material);
      // The dirt on a thing goes by where on it that is, and so does the light in a saloon.
      if (moves(it) || it.geometry.getAttribute("position").count > SMALL || (at && (ofSaloon(material) || (dirt && !isShift(at))))) continue;
      space.loose.push({ geometry: it.geometry, material, at, it });
    }
  };
  walk(car);
  for (const { on, loose } of spaces) for (const some of Map.groupBy(loose, ({ it, at, material }) => `${it.castShadow} ${it.receiveShadow} ${material.transparent && !!at}`).values()) for (const group of alike(some)) {
    if (group.pieces.length < 2) continue;
    const { it: { castShadow, receiveShadow }, material: { transparent }, at } = group.pieces[0], place = new THREE.Vector3();
    // What is seen through is drawn by how far off its place is.
    if (transparent && at) { place.setFromMatrixPosition(at); for (const p of group.pieces) p.at = p.at!.clone().premultiply(new THREE.Matrix4().makeTranslation(place.clone().negate())); }
    for (const { it } of group.pieces) it.removeFromParent();
    for (const { geometry, material } of joinedOnce(group)) {
      const mesh = Object.assign(new THREE.Mesh(geometry, material), { castShadow, receiveShadow });
      mesh.position.copy(place);
      on.add(mesh);
    }
  }
}
/** Whether something is only moved, not turned. */
const isShift = ({ elements: e }: THREE.Matrix4) => HERE.elements.every((v, i) => (i > 11 && i < 15) || e[i] === v);
