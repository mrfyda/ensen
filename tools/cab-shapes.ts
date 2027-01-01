// ─────────────────────────────────────────────────────────────────────────
//  node tools/cab-shapes.ts <train id> <out folder> [<first station>]
//
//  Writes down the cab a train has in code, for Blender to work out the light in it
//  (blender/from_code.py): every triangle in metres from the Driver's eye, its paint, and what
//  turns, shifts, lights up or is written anew. That is found out by driving it through every
//  notch, speed and warning, so that no cab has to say so itself. Needs no browser.
//  A train may have several cabs, by where its trip begins: the name of the files then says which (`cabKind` in trains.ts).
//
//  <id>.json tells what is what, by the place of each object in the cab's tree; <id>.bin has for
//  every corner its place, its normal and its place on the picture it bears, as eight floats.
// ─────────────────────────────────────────────────────────────────────────

import fs from "node:fs";
import path from "node:path";

import * as THREE from "three";

import { WINDOW_LIGHTS } from "../src/route/window-lights.ts";
import { loadProfile, paintNothing } from "../tests/helpers.ts";

import type { CabModel, CabState, HudSkin } from "../src/content/trains.ts";

const [id, out, origin] = process.argv.slice(2);
if (!id || !out) throw new Error("node tools/cab-shapes.ts <train id> <out folder> [<first station>]");

/** What `wearMap` (cab-kit.ts) takes off a finish's roughness, on average. */
const WORN = 0.8;
/** How far a paint is grained and worn: moulded plastic with both, and what is only worn. The game takes it for the wear that the 3500's paints have. */
const GRAINED = 1, RUBBED = 0.4;
/** The same for a paint that bears a tiled picture, such as stains, which the game lays over it (baked-cab.ts): so much, and for each time that the picture lies twice as close on a shape, or half, `CLOSER` more or less. */
const STAINED = 0.8, CLOSER = 0.02;
/** The same for a paint that mirrors nothing, as of what is out in the open. */
const MATT = 0.2;
/** How bright what is seen through is from which on it is a box or a cover to be seen, and no pane that only shines. */
const TINTED = 0.1;
/** The most light of its own that a paint can have (GLOW in gltf.ts). */
const MOST_GLOW = 2;
const REST: CabState = { kmh: 0, notch: 0, atEnd: false, vigilance: false, doorsOpen: false };

paintNothing();
/** What each picture has cut out of it, as outlines in its own points: a lining is open where its windows are. */
const cuts = new Map<unknown, [number, number][][]>(), blank = document.createElement as unknown as () => HTMLCanvasElement;
document.createElement = (() => {
  const canvas = blank(), c = canvas.getContext("2d")!, holes: [number, number][][] = [];
  let line: [number, number][] = [];
  Object.assign(c, { beginPath: () => { line = []; }, lineTo: (x: number, y: number) => { line.push([x, y]); }, fill: () => { if (c.globalCompositeOperation === "destination-out" && line.length > 2) holes.push(line); } });
  cuts.set(canvas, holes);
  return canvas;
}) as unknown as typeof document.createElement;
const holesOf = ({ map, alphaTest }: THREE.MeshStandardMaterial) => {
  const image = map?.image as HTMLCanvasElement | undefined;
  return alphaTest && image ? cuts.get(image)?.map((line) => line.map(([x, y]) => [x / image.width, 1 - y / image.height])) : undefined;
};
const skin: HudSkin = (await import(`../src/hud-skins/${id}.ts`)).default(loadProfile(id)), trip = origin ? { origin, destination: "", everyStation: true } : undefined;
const cab: CabModel = await skin.cab!(trip), name = id + (await skin.cabKind?.(trip) ?? "");
const nodes: THREE.Object3D[] = [], told = new Set<string>();
cab.group.traverse((it) => nodes.push(it));
const paintsOf = (it: THREE.Object3D) => (it instanceof THREE.Mesh ? [it.material].flat() as THREE.MeshStandardMaterial[] : []);
const materials = new Set(nodes.flatMap(paintsOf));

// ── What moves and what changes ──────────────────────────────────────────
const stands = (it: THREE.Object3D) => { it.updateMatrix(); return it.matrix.elements.map((v) => v.toFixed(6)).join(); };
const looks = (m: THREE.MeshStandardMaterial) => [m.emissiveIntensity, m.opacity, m.color.getHex(), m.emissive?.getHex(), m.visible].join();
const run = (s: CabState, steps: number, each = () => {}) => { for (let i = 0; i < steps; i++) { cab.update(s, 0.05); each(); } };
const stood = nodes.map(stands), looked = new Map([...materials].map((m) => [m, looks(m)])), written = new Map([...materials].map((m) => [m, m.map?.version]));
const coloured = new Map(nodes.flatMap((it) => (it instanceof THREE.InstancedMesh ? [[it, it.instanceColor?.version] as const] : [])));
const moves = new Set<THREE.Object3D>(), changes = new Set<THREE.Material>(), rewritten = new Set<THREE.Material>();
const watch = () => {
  nodes.forEach((it, i) => { if (!moves.has(it) && stands(it) !== stood[i]) moves.add(it); });
  for (const m of materials) { if (looks(m) !== looked.get(m)) changes.add(m); if (m.map?.version !== written.get(m)) rewritten.add(m); }
  for (const [it, version] of coloured) if (it.instanceColor?.version !== version) told.add(`node ${nodes.indexOf(it)}: many of one shape that change their colours one by one stay as they are at rest`);
};
// What the first of them sets counts too, though it may stand still from then on.
run(REST, 400, watch);
for (let notch = -5; notch <= 4; notch++) for (const kmh of [0, 40, 90, 160]) for (const warned of [false, true]) run({ ...REST, kmh, notch, vigilance: warned, doorsOpen: warned && !kmh }, 24, watch);
run(REST, 400);
cab.group.updateMatrixWorld(true);

// ── Its triangles ────────────────────────────────────────────────────────
const partOf = (it: THREE.Object3D | null): THREE.Object3D | null => (!it ? null : moves.has(it) ? it : partOf(it.parent));
const shown = (it: THREE.Object3D | null): boolean => !it || (it.visible && shown(it.parent));
const parts = [...new Set(nodes.filter((it) => it instanceof THREE.Mesh).map(partOf))].filter((it) => it !== null);
const stained = [...materials].find((m) => m.map?.wrapS === THREE.RepeatWrapping)?.map;
const light = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/** Whether a shader of its own moves what a display shows, so that its picture is never painted anew. */
const drawsItself = (m: THREE.Material) => m instanceof THREE.MeshBasicMaterial && Object.hasOwn(m, "onBeforeCompile");
function kindOf(m: THREE.MeshStandardMaterial): "paper" | "screen" | "print" | "glass" | "solid" {
  if (m.map && m.map === cab.card?.sheet) return "paper";
  if (rewritten.has(m) || drawsItself(m)) return "screen";
  if (changes.has(m) || (m.map && m.map.wrapS !== THREE.RepeatWrapping)) return "print";
  if (m.transparent && light(m.color) > TINTED) return "print";
  if (m.map && m.map.image !== stained?.image) told.add("of several tiled pictures only the first is laid over its paints");
  return m.transparent ? "glass" : "solid";
}
function paintOf(m: THREE.MeshStandardMaterial): number[] {
  if (m instanceof THREE.MeshBasicMaterial) return [m.color.r / MOST_GLOW, m.color.g / MOST_GLOW, m.color.b / MOST_GLOW, 1, 0, MOST_GLOW, 0];
  const glow = (light(m.emissive) * m.emissiveIntensity) / Math.max(light(m.color), 1e-3), matt = (m as THREE.Material) instanceof THREE.MeshLambertMaterial;
  return [m.color.r, m.color.g, m.color.b, (m.roughness ?? 1) * (m.roughnessMap ? WORN : 1), m.metalness ?? 0, Math.min(MOST_GLOW, glow), matt ? MATT : m.map && m.map.image === stained?.image ? STAINED : m.bumpMap ? GRAINED : m.roughnessMap ? RUBBED : 0];
}

/** How many pictures lie on a metre of a shape, by how many the finish has on one of its own: a picture stretched over a whole wall is larger than one that is laid by the metre. As on the middle one of its faces, by their size: a wall's narrow edges have the whole picture too. */
function closeness(g: THREE.BufferGeometry, stand: THREE.Matrix4, start: number, count: number): number {
  const p = g.getAttribute("position"), uv = g.getAttribute("uv") as THREE.BufferAttribute, v = [0, 1, 2].map(() => new THREE.Vector3()), t = [0, 1, 2].map(() => new THREE.Vector2()), all: [close: number, area: number][] = [];
  for (let i = start; i < start + count; i += 3) {
    for (let k = 0; k < 3; k++) { const at = g.index ? g.index.getX(i + k) : i + k; v[k].fromBufferAttribute(p, at).applyMatrix4(stand); t[k].fromBufferAttribute(uv, at); }
    const area = v[1].sub(v[0]).cross(v[2].sub(v[0])).length();
    if (area > 1e-12) all.push([Math.sqrt(Math.abs(t[1].sub(t[0]).cross(t[2].sub(t[0]))) / area), area]);
  }
  all.sort(([one], [two]) => one - two);
  let half = all.reduce((sum, [, area]) => sum + area, 0) / 2;
  return all.find(([, area]) => (half -= area) <= 0)?.[0] || 1;
}

const corners: number[] = [], meshes: object[] = [], place = new THREE.Vector3(), way = new THREE.Vector3(), own = new THREE.Matrix4(), one = new THREE.Matrix4(), turn = new THREE.Matrix3();
const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
for (const [node, it] of nodes.entries()) {
  if (!(it instanceof THREE.Mesh) || !shown(it)) continue;
  const g: THREE.BufferGeometry = it.geometry, p = g.getAttribute("position"), n = g.getAttribute("normal"), uv = g.getAttribute("uv"), part = partOf(it), count = g.index?.count ?? p.count;
  own.copy(it.matrixWorld);
  if (part) own.premultiply(part.matrixWorld.clone().invert());
  const runs = Array.isArray(it.material) ? g.groups.map((some) => ({ start: some.start, count: some.count, paint: paintsOf(it)[some.materialIndex ?? 0] })) : [{ start: 0, count, paint: paintsOf(it)[0] }];
  for (const { start, count: long, paint } of runs) {
    const first = corners.length / 8;
    for (let k = 0; k < (it instanceof THREE.InstancedMesh ? it.count : 1); k++) {
      one.copy(own);
      if (it instanceof THREE.InstancedMesh) { it.getMatrixAt(k, one); one.premultiply(own); }
      turn.getNormalMatrix(one);
      const mirrored = one.determinant() < 0;
      for (let i = start; i < start + long; i += 3) {
        const at = (mirrored ? [i, i + 2, i + 1] : [i, i + 1, i + 2]).map((v) => (g.index ? g.index.getX(v) : v));
        if (paint.flatShading) { a.fromBufferAttribute(p, at[0]).applyMatrix4(one); b.fromBufferAttribute(p, at[1]).applyMatrix4(one).sub(a); c.fromBufferAttribute(p, at[2]).applyMatrix4(one).sub(a); b.cross(c).normalize(); }
        for (const v of at) {
          place.fromBufferAttribute(p, v).applyMatrix4(one);
          if (paint.flatShading) way.copy(b); else way.fromBufferAttribute(n, v).applyMatrix3(turn).normalize();
          corners.push(place.x, place.y, place.z, way.x, way.y, way.z, uv ? uv.getX(v) : 0, uv ? uv.getY(v) : 0);
        }
      }
    }
    const look = paintOf(paint);
    if (look[6] === STAINED) look[6] += CLOSER * THREE.MathUtils.clamp(Math.log2(closeness(g, own, start, long)), -2, 1);
    meshes.push({ node, kind: kindOf(paint), part: part ? parts.indexOf(part) : -1, paint: look.map((v) => +v.toFixed(4)), two: paint.side === THREE.DoubleSide, clear: paint.transparent, holes: holesOf(paint), first, count: corners.length / 8 - first });
  }
}

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, `${name}.bin`), Float32Array.from(corners));
fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({
  nodes: nodes.length, stains: stained?.repeat.x, lights: WINDOW_LIGHTS, lean: cab.card?.lean ?? null,
  parts: parts.map((it) => ({ node: nodes.indexOf(it), frame: [0, 4, 8, 12].flatMap((k) => it.matrixWorld.elements.slice(k, k + 3)) })),
  meshes,
}));
const kinds = (meshes as { kind: string; count: number }[]).reduce<Record<string, [number, number]>>((sum, m) => { const [k, t] = sum[m.kind] ?? [0, 0]; sum[m.kind] = [k + 1, t + m.count / 3]; return sum; }, {});
console.log(`${name}: ${Object.entries(kinds).map(([kind, [k, t]]) => `${k} ${kind} (${t} triangles)`).join(", ")}; ${parts.length} parts move, ${changes.size} finishes change`);
for (const what of told) console.log(`  ${what}`);
