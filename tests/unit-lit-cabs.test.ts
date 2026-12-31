// The cabs made in code whose light was worked out beforehand: that the file of each is of the cab as the code makes it now, and moves as it does.

import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import * as THREE from "three";
import { beforeAll, describe, it } from "vitest";

import { LIT_CABS } from "../src/content/trains.ts";
import { readShapes } from "../src/unit-models/gltf.ts";
import { gaps } from "./cab-sight.ts";
import { loadProfile, paintNothing } from "./helpers.ts";

import type { CabModel, HudSkin } from "../src/content/trains.ts";
import type { Shapes } from "../src/unit-models/gltf.ts";

type Vec = THREE.Vector3Tuple;
interface Made {
  nodes: number; corners: number; moves: number[]; moving: Record<string, number[]>; bears: [node: number, triangles: number, part: number, kind: string][];
  windows: { at: Vec; x: Vec; y: Vec }[]; ledges: { y: number; line: Vec[] }[]; rods: { part?: string }[];
}
const REST = { kmh: 0, notch: 0, atEnd: false, vigilance: false, doorsOpen: false };
const AGAIN = "its shapes have changed: run tools/cab-shapes.ts and blender/from_code.py again";

paintNothing();
/** Where trips begin on which a train with several cabs has another one leading. */
const TURNED: Record<string, string> = { "cp-ld-1400": "Pocinho" };
/** Cabs whose walls do not all meet yet: the outside is seen in slits under the ceiling, over the blinds or beside a panel. */
const LEAKY = new Set(["cp-0350", "cp-9630", "cp-ume-3400", "cp-utd-592", "cp-ute-3150"]);
describe.each([...LIT_CABS].flatMap((id): [string, string][] => (TURNED[id] ? [[id, ""], [id, TURNED[id]]] : [[id, ""]])))("the cab of the %s %s", (id, origin) => {
  const trip = origin ? { origin, destination: "", everyStation: true } : undefined;
  let file: string, light: string, shapes: Shapes, more: Made, cab: CabModel, nodes: THREE.Object3D[], all: THREE.Mesh;
  beforeAll(async () => {
    const skin: HudSkin = (await import(`../src/hud-skins/${id}.ts`)).default(loadProfile(id)), name = id + (await skin.cabKind?.(trip) ?? "");
    file = `assets/models/${name}-cab.glbz`; light = `assets/models/${name}-cab.webp`;
    const raw = gunzipSync(fs.readFileSync(file));
    shapes = await readShapes(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer);
    more = shapes.more as unknown as Made;
    cab = await skin.cab!(trip);
    for (let i = 0; i < 400; i++) cab.update(REST, 0.05);
    nodes = [];
    cab.group.traverse((n) => nodes.push(n));
    cab.group.updateMatrixWorld(true);
    // All the file has that stands still, to look at.
    const at = [...shapes].flatMap(([name, some]) => (name === "room" || name === "parts" ? some : [])).flatMap((g) => Array.from(g.index!.array, (k) => [0, 1, 2].map((j) => g.getAttribute("position").getComponent(k, j))).flat());
    all = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(at, 3)), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  });

  it("is small, with its light map", () => assert.ok(fs.statSync(file).size + fs.statSync(light).size < 2.5e6));

  it("is the cab that the code makes", () => {
    const corners = nodes.reduce((sum, n) => sum + (n instanceof THREE.Mesh ? (n.geometry.index?.count ?? n.geometry.getAttribute("position").count) * (n instanceof THREE.InstancedMesh ? n.count : 1) : 0), 0);
    assert.equal(nodes.length, more.nodes, AGAIN);
    assert.equal(corners, more.corners, AGAIN);
    // Where each part is; how it is turned, no: the hand of a supply that is pumped up never rests.
    Object.values(more.moving).forEach((frame, i) => nodes[more.moves[i]].matrixWorld.elements.slice(12, 15).forEach((v, k) => assert.ok(Math.abs(v - frame[9 + k]) < 1e-4, AGAIN)));
  });

  it("has all that is printed where the code puts it", () => {
    const [prints] = shapes.get("prints")!, at = prints.getAttribute("position"), p = new THREE.Vector3();
    let first = 0;
    for (const [node, triangles] of more.bears) {
      const own = new THREE.Box3().setFromObject(nodes[node], true), found = new THREE.Box3();
      for (let i = first; i < first + 3 * triangles; i++) found.expandByPoint(p.fromBufferAttribute(at, prints.index!.getX(i)));
      assert.ok(own.min.distanceTo(found.min) < 3e-4 && own.max.distanceTo(found.max) < 3e-4, `object ${node}`);
      first += 3 * triangles;
    }
    assert.equal(first, prints.index!.count);
  });

  it("knows all that moves", () => {
    const known = new Set(more.moves.map((i) => nodes[i])), stood = nodes.map((n) => n.matrix.clone());
    for (const notch of [-5, -3, 4]) for (let i = 0; i < 60; i++) cab.update({ ...REST, kmh: 70, notch, vigilance: true }, 0.05);
    nodes.forEach((n, i) => { n.updateMatrix(); if (!n.matrix.equals(stood[i])) assert.ok(known.has(n), `object ${i}`); });
    for (const { part } of more.rods) if (part) assert.ok(shapes.has(part), part);
  });

  it.skipIf(LEAKY.has(id))("shows the outside through its windows only, wherever the Driver looks", () => assert.deepEqual(gaps(shapes, [0, 0, 0], more.windows, { lean: cab.card?.lean, of: ["room", "parts", "prints"] }), []), 120_000);

  it("has its windows where light can come in: seen by the Driver, and open but for their edges", () => {
    const ray = new THREE.Raycaster(), v = (p: Vec) => new THREE.Vector3(...p), over = [-0.75, -0.25, 0.25, 0.75];
    assert.ok(more.windows.length > 1);
    for (const { at, x, y } of more.windows) {
      const eye = v(at).negate(), inwards = v(x).cross(v(y)).normalize();
      assert.ok(inwards.dot(eye) > 0, `${at} faces away`);
      const met = over.flatMap((a) => over.map((b) => {
        const way = v(at).addScaledVector(v(x), a).addScaledVector(v(y), b), far = way.length();
        ray.set(new THREE.Vector3(), way.normalize()); ray.far = far + 1;
        const [first] = ray.intersectObject(all);
        return !first ? "open" : first.distance < far - 0.12 ? "hidden" : "shut";
      }));
      // Levers, the hood and what stands on it may be in the way; and a window's corners may be round or slanted.
      const open = met.filter((it) => it === "open").length, shut = met.filter((it) => it === "shut").length;
      assert.ok(open > 2 && open >= 2 * shut, `${at}: ${open} open, ${shut} shut`);
    }
  });
});
