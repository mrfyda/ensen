// JOINING — the parts of a car that never move by themselves, in as few meshes as their looks
// allow. Materials that differ only in a number, a colour or a picture are drawn as one: each
// corner says in which row of a small table its own are, and what a shader would be told once
// for all it draws, it reads there. The sums stay the same, and so does the picture.
//
// Front-sided and two-sided stay apart: a map of shadows is drawn from the backs of the one.

import * as THREE from "three";

import { lampsOf } from "./lamps.ts";
import { insideOf, ofSaloon, plain } from "./saloon.ts";
import { wearOf } from "./weathering.ts";

export type Built = { geometry: THREE.BufferGeometry; material: THREE.Material }[];
/** Geometry under a material. `shade` darkens a corner by its place, on materials that take vertex colours; `at` is where it stands among the others. */
export interface Piece { geometry: THREE.BufferGeometry; material: THREE.Material; shade?: (y: number, z: number, ny: number) => number; at?: THREE.Matrix4 }

/** So many corners in one mesh, and no array of it is more than Firefox takes in a frame without a wait (train-forms.ts). */
const MOST = 58_000;
/** Pictures of its own colours, and of dirt, that one material can have. One with more than one reads as many as it could: fewer shaders have to be made. */
const MAPS = 3, SOILINGS = 2;
/** What has more corners than this is not joined again: trains put together in different ways would each have a copy of it. */
const SMALL = 15_000;
const SHADES = 65535;

type Skin = THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
/** The materials that are the rows of one. */
const joints = new WeakMap<THREE.Material, Skin[]>();
const skinsOf = (m: THREE.Material): Skin[] => joints.get(m) ?? [m as Skin];
const pictureOf = (m: Skin) => (m.map === plain ? null : m.map);

/** What a row holds, in the order of `rowOf`, by what the shaders call it. */
const TOLD = {
  vec3: { diffuse: "told[0].rgb", emissive: "told[1].rgb", uSpan: "told[2].xyz", uWear: "told[3].xyz", uDirt: "told[4].rgb" },
  float: { roughness: "told[0].a", metalness: "told[1].a", worn: "min(told[3].w, 1.0)", opacity: "told[4].a", nightly: "told[5].x" },
  bool: { burns: "told[5].y > 0.5", twoSided: "told[5].z > 0.5" },
};
/** The same, of those materials only whose shader has them. */
const PHYSICAL = { float: { specularIntensity: "told[5].w" } };
const WIDE = 6;

function rowOf(m: Skin, maps: THREE.Texture[], soilings: THREE.Texture[]): number[] {
  const std = m instanceof THREE.MeshStandardMaterial ? m : null, wear = wearOf(m), inside = insideOf(m), map = pictureOf(m), black = [0, 0, 0];
  return [
    ...m.color.toArray(), std?.roughness ?? 1,
    ...(std?.emissive.clone().multiplyScalar(std.emissiveIntensity).toArray() ?? black), std?.metalness ?? 0,
    ...(wear?.uSpan.value.toArray() ?? [1, 0, 1]), map ? maps.indexOf(map) + 1 : 0,
    ...(wear?.uWear.value.toArray() ?? black), wear ? soilings.indexOf(wear.uSoiling.value) + 1 : 0,
    ...(wear?.uDirt.value.toArray() ?? black), m.opacity,
    inside?.nightly.value ?? 1, Number(inside?.burns.value ?? false), Number(inside?.twoSided.value ?? true), m instanceof THREE.MeshPhysicalMaterial ? m.specularIntensity : 1,
  ];
}

const OWN = new Set(["uuid", "name", "version", "userData", "color", "roughness", "metalness", "emissive", "emissiveIntensity", "specularIntensity", "opacity", "map", "vertexColors", "onBeforeCompile", "customProgramCacheKey"]);
interface Seen { kin: string | null; patch: THREE.Material["onBeforeCompile"]; key: string }
const seen = new WeakMap<THREE.Material, Seen>();
/**
 * What a material was when it was first asked for, before the world put its own light into its shader. `kin` is all
 * that a table does not hold: materials that are the same in this can be one. Null for one with a shader that is not known here.
 */
function first(m: THREE.Material): Seen {
  let it = seen.get(m);
  if (!it) {
    const is = ofSaloon(m), known = (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial) && (!Object.hasOwn(m, "onBeforeCompile") || is || wearOf(m)?.patch === m.onBeforeCompile);
    const rest = Object.entries(m).filter(([k]) => !OWN.has(k)).map(([k, v]) => [k, v instanceof THREE.Texture ? v.uuid : v]);
    seen.set(m, it = { kin: known ? JSON.stringify([is === "lamp" ? "lit" : is, m.userData.tint, m.userData.burning, rest]) : null, patch: m.onBeforeCompile, key: m.customProgramCacheKey() });
  }
  return it;
}

const laid = (t: THREE.Texture) => JSON.stringify([t.channel, t.offset, t.repeat, t.rotation, t.center]);
const picturesOf = (skins: Skin[]) => ({ maps: [...new Set(skins.flatMap((m) => pictureOf(m) ?? []))], soilings: [...new Set(skins.flatMap((m) => wearOf(m)?.uSoiling.value ?? []))] });
function fits(skins: Skin[]): boolean {
  const { maps, soilings } = picturesOf(skins);
  return maps.length <= MAPS && soilings.length <= SOILINGS && new Set(maps.map(laid)).size < 2;
}

/** three.js draws what is as far off in the order its materials were made in. */
const drawn = (m: THREE.Material) => (m as unknown as { id: number }).id;

/** Of pieces that are one: whether the dirt on some goes by where it is on a part that has been moved, and whether some are coloured corner by corner. */
interface Has { moved: boolean; coloured: boolean }
const made = new WeakMap<THREE.Material, Map<string, THREE.Material>>();
/** One material with all of these for its rows, drawn after another. */
function jointOf(kin: string, skins: Skin[], has: Has, after: number): THREE.Material {
  const known = made.get(skins[0]) ?? new Map<string, THREE.Material>(), key = [has.moved, has.coloured, ...skins.map((m) => m.uuid)].join();
  made.set(skins[0], known);
  if (!known.has(key) || drawn(known.get(key)!) < after) known.set(key, joint(kin, skins, has));
  return known.get(key)!;
}
function joint(kin: string, skins: Skin[], { moved, coloured }: Has): THREE.Material {
  const [like] = skins, m = like.clone(), { maps, soilings } = picturesOf(skins), { patch, key } = first(skins.find(wearOf) ?? like);
  const table = new THREE.DataTexture(Float32Array.from(skins.flatMap((s) => rowOf(s, maps, soilings))), WIDE, skins.length, THREE.RGBAFormat, THREE.FloatType);
  table.needsUpdate = true;
  // The others are named on it too, for whoever goes through the pictures of a material.
  const own = Object.fromEntries(Array.from({ length: maps.length > 1 ? MAPS : maps.length }, (_, i) => [`map${i || ""}`, maps[i] ?? maps[0]])), names = Object.keys(own);
  // A copy of a material goes without what was added to its defines.
  Object.assign(m, { map: null, vertexColors: coloured, defines: like.defines }, own);
  if (ofSaloon(m) === "lamp") m.userData.saloon = "lit";
  m.onBeforeCompile = (shader, renderer) => {
    patch.call(like, shader, renderer);
    Object.assign(shader.uniforms, { skins: { value: table }, uSoiling1: { value: soilings[1] ?? soilings[0] } }, Object.fromEntries(names.map((name) => [name, { value: own[name] }])));
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec2 skin;\nvarying vec2 vSkin;${moved ? "\nattribute vec3 ownPlace;\nattribute vec3 ownNormal;" : ""}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSkin = skin;");
    if (moved) shader.vertexShader = shader.vertexShader.replace("vCar = position;", "vCar = ownPlace;").replace("vCarNormal = normal;", "vCarNormal = ownNormal;");
    const read: string[] = [];
    for (const [type, all] of [...Object.entries(TOLD), ...(m instanceof THREE.MeshPhysicalMaterial ? Object.entries(PHYSICAL) : [])]) for (const [name, at] of Object.entries(all)) shader.fragmentShader = shader.fragmentShader.replace(new RegExp(`(?:uniform|const) ${type} ${name}( = [^;]*)?;`), () => { read.push(`${name} = ${at};`); return `${type} ${name};`; });
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vSkin;\nuniform highp sampler2D skins;\nvec4 told[${WIDE}];${names.slice(1).map((name) => `\nuniform sampler2D ${name};`).join("")}${soilings.length ? "\nuniform sampler2D uSoiling1;" : ""}`)
      .replace("void main() {", `void main() {\nfor (int i = 0; i < ${WIDE}; i++) told[i] = texelFetch(skins, ivec2(i, int(vSkin.x + 0.5)), 0);\n${read.join(" ")}`)
      .replace("#include <map_fragment>", names.map((name, i) => `diffuseColor *= mix(vec4(1.0), texture2D(${name}, vMapUv), float(int(told[2].w + 0.5) == ${i + 1}));`).join("\n"))
      .replace("#include <color_fragment>", `diffuseColor.rgb *= vSkin.y / ${SHADES}.0;\n#include <color_fragment>`)
      .replace(/texture2D\(uSoiling, (.*)\)\.rg;/, "mix(texture2D(uSoiling, $1).rg, texture2D(uSoiling1, $1).rg, step(1.5, told[3].w));");
  };
  m.customProgramCacheKey = () => `${key} joined ${names.length} ${moved}`;
  joints.set(m, skins);
  seen.set(m, { kin, patch: m.onBeforeCompile, key: m.customProgramCacheKey() });
  return m;
}

/** Whether anything is drawn on it by the place it has on a picture. */
const pictured = (m: THREE.Material) => Object.values(m).some((v) => v instanceof THREE.Texture && v !== plain);
const cornersOf = (g: THREE.BufferGeometry) => g.getAttribute("position").count;
const isPainted = ({ geometry, material }: Piece) => material.vertexColors && geometry.getAttribute("color")?.itemSize === 4;

/** Writes the geometry of pieces into one, with an index unless none of them has one: for a `joint` what its shader reads, or else all that the first has. */
function written(pieces: Piece[], joint: { material: THREE.Material; skins: Skin[]; has: Has } | null): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(), all = pieces.map((p) => p.geometry), corners = all.reduce((n, g) => n + cornersOf(g), 0), names = new Map<string, THREE.BufferAttribute>();
  const reads = (name: string) => !joint || ["position", "normal", "lampY"].includes(name) || (name === "uv" && pictured(joint.material)) || (name === "color" && joint.has.coloured);
  for (const g of joint ? all : [all[0]]) for (const [name, a] of Object.entries(g.attributes)) if (reads(name) && !names.has(name)) names.set(name, a as THREE.BufferAttribute);
  /** One array of all of theirs; what a piece has none of is nought, or white. */
  const write = (name: string, { array: { constructor: Kind }, itemSize, normalized }: THREE.BufferAttribute, of: (p: Piece) => THREE.BufferAttribute | undefined) => {
    const into = new (Kind as Float32ArrayConstructor)(corners * itemSize);
    let k = 0;
    for (const p of pieces) {
      const a = of(p), to = k + cornersOf(p.geometry) * itemSize;
      if (a) into.set(a.array, k); else if (name === "color") into.fill(SHADES, k, to);
      k = to;
    }
    out.setAttribute(name, new THREE.BufferAttribute(into, itemSize, normalized));
  };
  for (const [name, like] of names) write(name, like, ({ geometry, material, at }) => {
    const a = geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (at && name === "position") return a!.clone().applyMatrix4(at);
    if (at && name === "normal") return a!.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(at));
    return joint && name === "color" && !material.vertexColors ? undefined : a;
  });
  if (joint?.has.moved) for (const [name, of] of [["ownPlace", "position"], ["ownNormal", "normal"]]) write(name, names.get(of)!, (p) => p.geometry.getAttribute(of) as THREE.BufferAttribute);

  const skin = joint && new Uint16Array(corners * 2), shades = !joint && pieces[0].shade && pieces[0].material.vertexColors ? new Float32Array(corners * 3) : null, lamps: [from: number, count: number][] = [];
  let k = 0;
  for (const piece of pieces) {
    const { geometry: g, material, shade } = piece, p = g.getAttribute("position"), n = g.getAttribute("normal"), was = g.getAttribute("skin"), grey = material.vertexColors && !shade && !isPainted(piece) ? g.getAttribute("color") : null, rows = joint && skinsOf(material).map((m) => joint.skins.indexOf(m));
    // Whoever works out what the windows light looks for them.
    if (ofSaloon(material) === "lamp") lamps.push([k, p.count]);
    for (const [from, count] of (g.userData.lamps as typeof lamps | undefined) ?? []) lamps.push([k + from, count]);
    if (skin || shades) for (let i = 0; i < p.count; i++, k++) {
      const light = shade && material.vertexColors ? shade(p.getY(i), p.getZ(i), n.getY(i)) : grey?.getX(i) ?? 1;
      shades?.fill(light, k * 3, k * 3 + 3);
      if (skin) { skin[2 * k] = rows![was ? was.getX(i) : 0]; skin[2 * k + 1] = was ? was.getY(i) : Math.round(light * SHADES); }
    }
  }
  if (skin) out.setAttribute("skin", new THREE.BufferAttribute(skin, 2));
  if (shades) out.setAttribute("color", new THREE.BufferAttribute(shades, 3));
  if (joint && lamps.length) out.userData.lamps = lamps;

  if (all.some((g) => g.index)) {
    const index = new (corners > 65535 ? Uint32Array : Uint16Array)(all.reduce((sum, g) => sum + (g.index?.count ?? cornersOf(g)), 0));
    let at = 0, base = 0;
    for (const g of all) {
      const own = g.index?.array, count = own?.length ?? cornersOf(g);
      for (let i = 0; i < count; i++) index[at++] = (own ? own[i] : i) + base;
      base += cornersOf(g);
    }
    out.setIndex(new THREE.BufferAttribute(index, 1));
  }
  return out;
}

interface Group<P extends Piece> { kin: string | null; material: THREE.Material; skins: Skin[]; pieces: P[] }
/** Which pieces can be drawn as one, those on top of each other in the order they would be drawn in. */
function alike<P extends Piece>(pieces: P[]): Group<P>[] {
  const groups: Group<P>[] = [];
  for (const piece of [...pieces].sort((a, b) => drawn(a.material) - drawn(b.material))) {
    const { material } = piece, { kin } = first(material), own = kin === null ? [] : skinsOf(material);
    let group = groups.find((g) => (kin === null ? g.material === material : g.kin === kin && fits([...g.skins, ...own])));
    if (!group) groups.push(group = { kin, material, skins: [], pieces: [] });
    group.skins = [...new Set([...group.skins, ...own])];
    group.pieces.push(piece);
  }
  return groups;
}

/** `after`: the material it has to be drawn after, or null if one that needs no table can stay as it is. */
function asOne({ kin, material, skins, pieces }: Group<Piece>, after: number | null = null): Built {
  const has = { moved: pieces.some((p) => p.at && skinsOf(p.material).some(wearOf)), coloured: pieces.some(isPainted) };
  const stays = kin === null || (pieces.every((p) => p.material === material) && !has.moved && (after === null || material.transparent || !(material instanceof THREE.MeshStandardMaterial)));
  const joint = stays ? null : { material: jointOf(kin, skins, has, after ?? 0), skins, has }, parts: Piece[][] = [[]];
  let corners = 0;
  for (const piece of pieces) {
    const n = cornersOf(piece.geometry);
    if (corners && corners + n > MOST) { parts.push([]); corners = 0; }
    corners += n;
    parts.at(-1)!.push(piece);
  }
  return parts.map((some) => ({ geometry: written(some, joint), material: joint?.material ?? material }));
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
  const { pieces } = group, { geometry } = pieces[0], known = again.get(geometry) ?? new Map<string, Built>(), key = pieces.map((p) => `${p.geometry.uuid} ${p.material.uuid} ${p.at?.elements ?? ""}`).join();
  again.set(geometry, known);
  if (!known.has(key)) known.set(key, asOne(group));
  return known.get(key)!;
}

const HERE = new THREE.Matrix4();
/** The light in a saloon goes by where in it that is, and the dents in a panel by which way it faces. */
const canBeMoved = (m: THREE.Material, { elements: e }: THREE.Matrix4) => first(m).kin !== null && !ofSaloon(m) && (HERE.elements.every((v, i) => (i > 11 && i < 15) || e[i] === v) || !skinsOf(m).some((s) => wearOf(s)?.uWear.value.z));

/** A part of a car whose pieces keep their places in it. */
interface Space { on: THREE.Object3D; loose: (Piece & { it: THREE.Mesh })[]; /** What it stands on, and where, if it always does. */ up: Space | null; at: THREE.Matrix4; solid: boolean }

/**
 * Joins what is still loose on a car: lenses and their rings, the ends of a coach, lettering. What `moves` by itself is
 * left alone, with all that is on it, and so is what is not shown.
 */
export function joinCar(car: THREE.Object3D, moves: (it: THREE.Object3D) => boolean): void {
  const spaces: Space[] = [];
  const walk = (on: THREE.Object3D, space: Space) => {
    for (const it of on.children) {
      if (!it.visible) continue;
      it.updateMatrix();
      const still = it.matrix.equals(HERE), at = it.matrix;
      if (!(it instanceof THREE.Mesh)) {
        const free = on instanceof THREE.LOD || moves(it);
        walk(it, still && !free ? space : open(it, free ? null : space, at));
        continue;
      }
      if (lampsOf(it)) continue;
      const material = it.material as THREE.Material;
      space.solid = true;
      if (!moves(it) && cornersOf(it.geometry) <= SMALL && (still || canBeMoved(material, at))) space.loose.push({ geometry: it.geometry, material, at: still ? undefined : at, it });
    }
  };
  const open = (on: THREE.Object3D, up: Space | null, at: THREE.Matrix4): Space => { const space = { on, loose: [], up, at, solid: false }; spaces.push(space); return space; };
  walk(car, open(car, null, HERE));
  for (const space of spaces.toReversed()) if (space.up?.solid) space.loose = space.loose.filter((piece) => {
    const at = space.at.clone().multiply(piece.at ?? HERE), stays = piece.material.transparent || !canBeMoved(piece.material, at);
    if (!stays) space.up!.loose.push({ ...piece, at });
    return stays;
  });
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
