// The world of a run as the page puts it together, from pieces that the test hands in where the workers would make them.

import { test, vi } from "vitest";
import assert from "node:assert/strict";
import * as THREE from "three";

import { straightTrack } from "../src/route/alignment.ts";
import { CHUNK_M } from "../src/route/world-parts.ts";
import { TILE_M } from "../src/route/world-builder.ts";
import { paintNothing } from "./helpers.ts";

import type { Wanted } from "../src/route/world-builder.ts";
import type { Maker } from "../src/route/world-makers.ts";
import type { Answer, PackedGeometry, Request } from "../src/route/world-worker.ts";

paintNothing();
vi.stubGlobal("ImageBitmap", class {});
vi.stubGlobal("fetch", () => new Promise(() => {}));              // no leaves
const { createNetworkWorld } = await import("../src/route/network-world.ts"), { Mesher } = await import("../src/route/world-surfaces.ts"), { LININGS } = await import("../src/route/tunnel-lining.ts");

type Sheet = [west: number, south: number, east: number, north: number];
/** Something flat, as a worker sends it. */
function packed([west, south, east, north]: Sheet): PackedGeometry {
  const places = new Float32Array([west, 0, -south, east, 0, -south, east, 0, -north, west, 0, -north]), g = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(places, 3));
  g.computeBoundingSphere();
  const { center: c, radius } = g.boundingSphere!;
  return { attributes: { position: [places, 3, false] }, index: new Uint16Array([0, 1, 2, 0, 2, 3]), sphere: [c.x, c.y, c.z, radius], coarse: null };
}

test("whoever is told that something was built is told of all the ground it covers", async () => {
  const track = straightTrack(3000), asked: Wanted[] = [], covered: Sheet[] = [], told: Sheet[] = [];
  const worker = { postMessage: (request: Request) => { if ("make" in request) asked.push(request.make); }, terminate() {} } as Worker, maker: Maker = { worker, squares: false, flying: 0 };
  const coming = createNetworkWorld({ track: { ...track, sections: [] }, names: {}, sleeperSpacingM: 0.6, wireM: 5.5 }, 10_000, [maker]);
  const answer = (data: unknown) => worker.onmessage!({ data: data as Answer } as MessageEvent);
  answer({ ready: null });
  const world = await coming;
  world.onBuilt = (x, y, radiusM) => told.push([x - radiusM, y - radiusM, x + radiusM, y + radiusM]);

  const built = (x: number, y: number, sheet: Sheet) => { covered.push([x + sheet[0], y + sheet[1], x + sheet[2], y + sheet[3]]); return packed(sheet); };
  const platform: Sheet = [-CHUNK_M / 2, 3, 2.2 * CHUNK_M, 9], house: Sheet = [TILE_M - 20, TILE_M - 30, TILE_M + 70, TILE_M + 40];
  world.keep(600, 700, true);
  let pieces = 0;
  for (let next = asked.shift(); next; next = asked.shift()) {
    if (next.what === "length" || next.what === "tile") pieces++;
    if (next.what === "length") {
      const { x, y, z } = world.line.at((next.id + 0.5) * CHUNK_M);
      answer({ missing: [], made: { what: "length", id: next.id, centre: { x, y, z }, parts: [{ surface: "paving", geometry: built(x, y, platform) }], boards: [], tunnels: [], lamps: [], roofed: [], heaps: [], beside: [], ground: { across: [], z: new Float32Array() } } });
    } else if (next.what === "tile") {
      const [x, y] = next.id.split("_").map((v) => Number(v) * TILE_M);
      answer({ missing: [], made: { what: "tile", id: next.id, centre: { x, y, z: 0 }, ground: built(x, y, [0, 0, TILE_M, TILE_M]), houses: built(x, y, house), picture: null, marks: null, rock: null, boards: [], roads: null, gates: [], walls: { stone: null, plaster: null, steel: null }, wet: [], lie: { low: new Float32Array(256), water: new Float32Array() }, shore: null, plants: null, heaps: [] } });
    } else answer({ failed: "", wanted: next });
  }
  for (let i = 0; i < 1000 && told.length < pieces; i++) world.keep(600, 700, false);         // a little of it is put in the scene each time

  assert.ok(pieces > 20 && told.length === pieces, `told of ${told.length} pieces of ${pieces}`);
  for (const [west, south, east, north] of covered) assert.ok(told.some((t) => t[0] <= west && t[1] <= south && t[2] >= east && t[3] >= north), `nobody is told of ${[west, south, east, north].map(Math.round)}`);
  world.dispose();
});

/** The pictures that a world's surfaces come with, but for those that are numbers made here: these stay when the card has had them. */
function pictures({ surfaces }: InstanceType<typeof Mesher>): Set<THREE.Texture> {
  const all = [...Object.values(surfaces), ...LININGS.map((of) => surfaces[`${of} lining`])].flatMap((m) => {
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: "", fragmentShader: "" };
    m.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, null!);
    return [...Object.values(m), ...Object.values(shader.uniforms).map(({ value }) => value)];
  });
  return new Set(all.filter((it): it is THREE.Texture => it instanceof THREE.Texture && !(it instanceof THREE.DataTexture)));
}

test("no world has a picture of one before it, which was let go of once it was on that one's card", () => {
  const first = pictures(new Mesher()), next = pictures(new Mesher());
  assert.ok(first.size > 30 && next.size === first.size, `${first.size} and ${next.size} pictures`);
  assert.deepEqual([...next].filter((t) => first.has(t)), []);
});
