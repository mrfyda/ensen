// NETWORK WORLD — the world of a run over the national network, which can be 600 km
// long: made by a worker ahead of the train, put in the scene a little a frame, and
// dropped behind.
//
// Three sizes of it at once. The railway itself in lengths of 200 m; the land and what
// stands on it in tiles of 625 m, near the train; and whole squares of 10 km as far as
// the horizon, coarse, which leave out the tiles that are there in full.

import * as THREE from "three";

import { Alignment } from "./alignment.ts";
import { gateLook, GatesMesh } from "./gates.ts";
import { createLandSurfaces, thinAtSpeed, thinOut } from "./land-surfaces.ts";
import { matte } from "./masonry-look.ts";
import { PlantLook } from "./plant-look.ts";
import { seasonOf } from "./season.ts";
import { coarser, coversSky, mirrored, throwsShadow } from "./layers.ts";
import { Standing, TRACKS_ROW_M } from "./standing.ts";
import { told } from "./start-steps.ts";
import { HILLS } from "./sun-shadows.ts";
import { Tunnels } from "./tunnels.ts";
import { boreId, ROW_M, STONES_M, TILE_M, TILES, tilesNear } from "./world-builder.ts";
import { openMakers } from "./world-makers.ts";
import { CHUNK_M } from "./world-parts.ts";
import { ShoreLook } from "./shore-look.ts";
import { WaterSight } from "./water-sight.ts";
import { seaSheet } from "./water.ts";
import { GRASS_M, isGrass } from "./world.ts";
import { Mesher } from "./world-surfaces.ts";

import type { Pixels } from "./exact-pictures.ts";
import type { Grown } from "./growth.ts";
import type { Bore } from "./tunnels.ts";
import type { Made, Wanted, WorldRun } from "./world-builder.ts";
import type { Board, Part } from "./world-parts.ts";
import type { Answer, Packed, PackedGeometry, Request } from "./world-worker.ts";
import type { Chunk, World } from "./world.ts";
import type { Scenery } from "../../schemas/types.js";

export interface NetworkWorld extends World {
  /** Whose data the scenery is, or null where there is none. */
  readonly scenery: Scenery["source"] | null;
  /** Something of the world could not be had. */
  onTrouble: (message: string) => void;
}

const AHEAD_M = 1600, BEHIND_M = 500;
/** Tiles to the sides, and along the path ahead. */
const TILE_REACH_M = 1500, TILE_AHEAD_M = 2600, TILE_BESIDE_M = 700;
/** Squares to the horizon; and dropped once this much further away. */
const SQUARE_REACH_M = 11_000, SLACK = 1.25;
/** Lengths of stones kept behind the eye and before it, and how many more until one is dropped. */
const STONES_BEHIND = 4, STONES_AHEAD = 5, STONES_SPARE = 2;
/** Requests under way at once: the next is ready when one comes back, and a jump does not wait for a queue. After one the page is too busy to ask often. */
const AT_ONCE = 2, AT_ONCE_FIRST = 5;
/** Lengths of stones behind the train and before it that a cut to somewhere new waits for. */
const STONES_FIRST = [1, 4] as const;
/** For putting what was made in the scene: milliseconds a frame, and about how many bytes, which go to the graphics card with the picture. More than ten packets of 100 kB hold up Firefox: https://bugzilla.mozilla.org/show_bug.cgi?id=1902867 */
const BUDGET_MS = 2.5, HURRY_MS = 25, BYTES = 700_000;
const SEA_M = 0;
/** Water takes the longest to draw: after all else, only what is seen of it is. */
const WATER_LAST = 900;
/** Before it what is by the track, then houses, then the ground near and far: what is hidden behind something drawn already costs nothing. */
const HOUSES_AFTER = 5, GROUND_AFTER = { tile: 10, square: 20 };
/** How near a tile with water must be for the land round it to be mirrored in it, wholly and at all. The sea is too rough for more. */
const WATER_M = [700, 950], SEA_NEAR_M = [250, 450];

interface Item extends Chunk { wanted: Wanted; done: boolean; length?: Made & { what: "length" }; own: (() => void)[]; wet: number[]; shore: Uint8Array | null; grown: Grown | null; sward: Grown | null; gates?: GatesMesh }
type Length = Extract<Made, { what: "length" }>;

export function createNetworkWorld(run: WorldRun, cellM: number, makers = openMakers()): Promise<NetworkWorld> {
  for (const { worker } of makers) worker.postMessage({ start: run } satisfies Request);
  const line = new Alignment({ ...run.track, ground: { rowM: ROW_M, across: [], z: [] } });
  const root = new THREE.Group(), mesher = new Mesher(), S = createLandSurfaces(cellM, mesher.masonry), items = new Map<string, Item>();
  let tunnels = new Tunnels(line, []), source: Scenery["source"] | null = null, queue: Wanted[] = [], settling = true;
  let uploads: { item: Item; bytes: number; run: () => void }[] = [], planned = NaN, stood = NaN, seen = 1, clock = 0;
  const at = { s: 0, x: 0, y: 0, nose: { x: 0, y: 0, z: 0 } };
  const houses = S.houses(null), plants = new PlantLook(seasonOf(run.day));
  let planted = 0;
  mesher.share(plants.shared);
  root.add(plants.near);
  matte(mesher.surfaces.grass); thinOut(mesher.surfaces.stones);
  const standing = new Standing();
  const gone = new Map<string, THREE.DataTexture>();             // of each square: which of its tiles are there in full

  const sheet = new THREE.Mesh(seaSheet(), S.sea);
  sheet.renderOrder = WATER_LAST + 1;
  const shores = new ShoreLook(), sight = new WaterSight(TILE_M, cellM);

  // ── What is wanted ───────────────────────────────────────────────────────
  const name = (w: Wanted) => `${w.what} ${w.id}`;
  /** Those next ahead first. */
  const early = (off: number) => (off < 0 ? -4 * off : off);
  const stonesAround = (cell: number): Wanted[] => Array.from({ length: STONES_BEHIND + STONES_AHEAD + 1 }, (_, i) => cell - STONES_BEHIND + i)
    .filter((id) => id >= 0 && (id + 1) * STONES_M < line.length).sort((a, b) => early(a - cell) - early(b - cell)).map((id) => ({ what: "stones", id }));
  function plan(s: number): Wanted[] {
    const { x, y } = line.at(s), first = Math.floor((s - BEHIND_M) / CHUNK_M), last = Math.min(Math.floor((s + AHEAD_M) / CHUNK_M), Math.floor((line.length - 1) / CHUNK_M));
    const lengths: Wanted[] = [];
    for (let id = Math.max(0, first); id <= last; id++) lengths.push({ what: "length", id });
    lengths.sort((a, b) => Math.abs((Number(a.id) + 0.5) * CHUNK_M - s) - Math.abs((Number(b.id) + 0.5) * CHUNK_M - s));
    const near = tunnels.bores.filter((b) => b.to > s - BEHIND_M - CHUNK_M && b.from < s + AHEAD_M + CHUNK_M).map((b): Wanted => ({ what: "tunnel", id: boreId(b) }));
    const tiles = new Set(tilesNear(x, y, TILE_REACH_M)), squares = new Map<string, number>();
    for (let m = TILE_M / 2; m <= TILE_AHEAD_M; m += TILE_M / 2) { const p = line.at(Math.min(line.length - 5, s + m)); for (const t of tilesNear(p.x, p.y, TILE_BESIDE_M)) tiles.add(t); }
    if (source) {
      const [i0, i1, j0, j1] = [x - SQUARE_REACH_M, x + SQUARE_REACH_M, y - SQUARE_REACH_M, y + SQUARE_REACH_M].map((v) => Math.floor(v / cellM));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const d = Math.hypot(Math.max(i * cellM - x, 0, x - (i + 1) * cellM), Math.max(j * cellM - y, 0, y - (j + 1) * cellM));
        if (d < SQUARE_REACH_M) squares.set(`${i}_${j}`, d);
      }
    }
    const ordered = [...tiles].map((id): Wanted => ({ what: "tile", id }));
    // What is under the wheels first, then the ground there, the horizon, and the rest.
    return [...lengths.slice(0, 4), ...near, ...ordered.slice(0, 5), ...lengths.slice(4, 7), ...stonesAround(Number.isNaN(stood) ? Math.floor(s / STONES_M) : stood), ...lengths.slice(7), ...[...squares].sort((a, b) => a[1] - b[1]).map(([id]): Wanted => ({ what: "square", id })), ...ordered.slice(5)];
  }

  function away(w: Wanted, s: number, x: number, y: number): boolean {
    if (w.what === "length") return (w.id + 1) * CHUNK_M < s - BEHIND_M * SLACK || w.id * CHUNK_M > s + AHEAD_M * SLACK;
    if (w.what === "stones") return w.id < stood - STONES_BEHIND - STONES_SPARE || w.id > stood + STONES_AHEAD + STONES_SPARE;
    if (w.what === "tunnel") { const b = tunnels.bores.find((v) => boreId(v) === w.id); return !b || b.to < s - BEHIND_M * 2 || b.from > s + AHEAD_M * 1.5; }
    const size = w.what === "tile" ? TILE_M : cellM, [i, j] = w.id.split("_").map(Number), d = Math.hypot((i + 0.5) * size - x, (j + 0.5) * size - y);
    return d > (w.what === "tile" ? TILE_AHEAD_M + TILE_M : SQUARE_REACH_M + cellM * 0.71) * SLACK;
  }

  // ── From the worker to the scene ─────────────────────────────────────────
  const fresh = (p: PackedGeometry): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    for (const [k, [array, size, normalized]] of Object.entries(p.attributes)) g.setAttribute(k, new THREE.BufferAttribute(array, size, normalized));
    if (p.index) g.setIndex(new THREE.BufferAttribute(p.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(p.sphere[0], p.sphere[1], p.sphere[2]), p.sphere[3]);
    return g;
  };

  /** Puts one mesh in an item. It is drawn once wherever it is, so that its arrays go to the graphics card now and not when it is first seen. */
  function hang(item: Item, it: THREE.Mesh | null): void {
    if (!it) return;
    if (it.frustumCulled) { it.frustumCulled = false; it.onAfterRender = () => { it.frustumCulled = true; it.onAfterRender = () => {}; }; }
    item.group.add(it);
  }
  /** How much there is of an array, a picture, or a thing with such in it. */
  const bytesOf = (v: unknown): number => (v instanceof ImageBitmap ? 4 * v.width * v.height : ArrayBuffer.isView(v) ? v.byteLength : v && typeof v === "object" ? Object.values(v).reduce((sum: number, it) => sum + bytesOf(it), 0) : 0);
  const plain = (item: Item, g: PackedGeometry | null, material: () => THREE.Material, own: boolean, order = 0, pictures = 0) => {
    if (!g?.index) return;
    uploads.push({ item, bytes: bytesOf(g) + pictures, run: () => {
      const m = material(), it = new THREE.Mesh(fresh(g), m);
      it.receiveShadow = true;
      it.renderOrder = order;
      if (item.wanted.what === "tile" && m !== S.roads) coversSky(it);
      if (m === S.water) it.renderOrder = WATER_LAST; else throwsShadow(m === S.roads ? it : mirrored(it));
      if (g.coarse) coarser(it, g.coarse);
      if (own) item.own.push(() => m.dispose());
      hang(item, it);
    } });
  };
  /** Round all that hangs in a group. The platforms of a length go on past its ends, and houses over the edge of their tile. */
  const reachOf = (group: THREE.Group): THREE.Sphere => group.children.reduce((all, it) => {
    const own = it instanceof THREE.InstancedMesh ? it.boundingSphere : it instanceof THREE.Mesh ? it.geometry.boundingSphere : null;
    return own ? all.union(own) : all;
  }, new THREE.Sphere());
  const nameBoards = (item: Item, boards: Board[]) => { for (const b of boards) uploads.push({ item, bytes: 0, run: () => { item.group.add(mesher.board(b, item)); } }); };
  /** A picture of the land, on the card and off the page's hands. */
  const picture = (item: Item, made: ImageBitmap | Packed<Pixels> | null, colours = true): THREE.Texture | null => {
    if (!made) return null;
    const t = "pixels" in made ? new THREE.DataTexture(made.pixels, made.width, made.height) : new THREE.Texture(made);
    Object.assign(t, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    if (colours) t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = 8;
    t.needsUpdate = true;
    t.onUpdate = () => { if (location.search.includes("bench=")) return; if ("pixels" in made) t.image = { data: null, width: made.width, height: made.height }; else made.close(); };
    item.own.push(() => t.dispose());
    return t;
  };
  const maskOf = (square: string): THREE.DataTexture => {
    let t = gone.get(square);
    if (!t) { gone.set(square, t = new THREE.DataTexture(new Uint8Array(TILES * TILES), TILES, TILES, THREE.RedFormat)); t.needsUpdate = true; }
    return t;
  };
  function leaveOut(tile: string, on: boolean): void {
    const [i, j] = tile.split("_").map(Number), square = `${Math.floor(i / TILES)}_${Math.floor(j / TILES)}`, mask = maskOf(square);
    mask.image.data![(j - Math.floor(j / TILES) * TILES) * TILES + i - Math.floor(i / TILES) * TILES] = on ? 255 : 0;
    mask.needsUpdate = true;
  }

  function received(made: Packed<Made>): void {
    const item = items.get(name(made as Wanted));
    if (!item) { for (const p of ["picture" in made && made.picture, "marks" in made && made.marks]) if (p && "close" in p) p.close(); return; }                     // left behind meanwhile
    Object.assign(item, made.centre);
    if ("heaps" in made) for (const heap of made.heaps) { standing.add(heap); item.own.push(() => standing.drop(heap)); }
    const finish = () => uploads.push({ item, bytes: 0, run: () => {
      item.done = true;
      if (made.what === "tile") leaveOut(made.id, true);
      if (made.what === "tile" || made.what === "square") sight.set(made.what, made.centre.x, made.centre.y, made.lie);
      if (made.what === "stones" || made.what === "square") return;
      const { center, radius } = reachOf(item.group);
      world.onBuilt?.(made.centre.x + center.x, made.centre.y - center.z, radius);
    } });
    if (made.what === "length" || made.what === "tunnel" || made.what === "stones") {
      for (const p of made.parts) uploads.push({ item, bytes: bytesOf(p), run: () => hang(item, mesher.mesh({ ...p, geometry: p.geometry && fresh(p.geometry) } as Part)) });
      if (made.what === "stones") { item.sward = made.sward as Grown | null; planted++; }
      if (made.what === "length") {
        const known = new Map(tunnels.bores.map((b) => [boreId(b), b]));
        if (made.tunnels.some((b) => !known.has(boreId(b)))) {
          for (const b of made.tunnels) known.set(boreId(b), b as Bore);
          tunnels = new Tunnels(line, [...known.values()].filter((b) => b.to > at.s - 6000 && b.from < at.s + 6000));
          planned = NaN;                                                                      // there is a tunnel to ask for
        }
        item.length = made as unknown as Length;
        nameBoards(item, made.boards);
      }
    } else if (made.what === "tile") {
      item.wet = made.wet;
      item.shore = made.shore;
      const map = picture(item, made.picture), marks = picture(item, made.marks, false);
      plain(item, made.ground, () => S.ground(map, TILE_M, null, marks, made.centre.z, made.rock), true, GROUND_AFTER.tile, bytesOf(made.picture) + bytesOf(made.marks));
      plain(item, made.houses, () => houses, false, HOUSES_AFTER);
      plain(item, made.roads, () => S.roads, false);
      if (made.gates.length) uploads.push({ item, bytes: 0, run: () => { const gates = item.gates = new GatesMesh(made.gates, made.centre); gates.follow(at.s, 0, 0); item.own.push(() => gates.dispose()); hang(item, gates.mesh); } });
      plain(item, made.walls.stone, () => S.walls[made.rock === "schist" ? "rubble" : "ashlar"], false);
      plain(item, made.walls.plaster, () => S.walls.plaster, false);
      plain(item, made.walls.steel, () => mesher.surfaces.mast, false);
      nameBoards(item, made.boards);
      const grown = made.plants as Grown | null;
      if (grown) uploads.push({ item, bytes: bytesOf(grown), run: () => {
        const it = plants.tile(grown);
        item.grown = grown;
        planted++;
        if (it.crowns) item.group.add(it.crowns);
        hang(item, it.plants);
      } });
    } else {
      const mask = maskOf(made.id), land = S.ground(picture(item, made.picture), cellM, mask), town = S.houses(mask);
      item.own.push(() => land.dispose(), () => town.dispose());
      for (const g of made.ground) plain(item, g, () => land, false, GROUND_AFTER.square, g === made.ground[0] ? bytesOf(made.picture) : 0);
      for (const g of made.houses) plain(item, g, () => town, false, GROUND_AFTER.tile);
      plain(item, made.water, () => S.water, false);
      plain(item, made.hung, () => mesher.surfaces.mast, false);
    }
    finish();
  }

  function drop(key: string, item: Item): void {
    root.remove(item.group);
    mesher.drop(item.group);
    for (const free of item.own) free();
    if (item.wanted.what === "tile" && item.done) leaveOut(item.wanted.id, false);
    if (item.wanted.what === "tile" || item.wanted.what === "square") sight.set(item.wanted.what, item.x, item.y, null);
    if (item.wanted.what === "square") { gone.get(item.wanted.id)?.dispose(); gone.delete(item.wanted.id); }
    if (item.grown || item.sward) planted++;
    items.delete(key);
    uploads = uploads.filter((u) => u.item !== item);
  }

  function send(): void {
    for (const maker of makers) while (maker.flying < (settling ? AT_ONCE_FIRST : AT_ONCE)) {
      const next = queue.findIndex((w) => (w.what === "square") === maker.squares);
      if (next < 0) break;
      const [wanted] = queue.splice(next, 1), key = name(wanted);
      if (items.has(key)) continue;
      const item: Item = { wanted, group: new THREE.Group(), x: 0, y: 0, z: 0, done: false, own: [], wet: [], shore: null, grown: null, sward: null };
      items.set(key, item);
      root.add(item.group);
      maker.flying++;
      maker.worker.postMessage({ make: wanted } satisfies Request);
    }
  }

  const inPlace = (s: number, around: number) => {
    for (let k = Math.max(0, Math.floor((s - around) / CHUNK_M)); k <= Math.min((line.length - 1) / CHUNK_M, (s + around) / CHUNK_M); k++) if (!items.get(`length ${k}`)?.done) return false;
    const { x, y } = line.at(s);
    return tilesNear(x, y, TILE_M * 0.9).every((id) => items.get(`tile ${id}`)?.done);
  };
  /** What there has to be for all that is seen from a place, but for the furthest tiles, whose squares stand in for them. */
  function first(s: number): string[] {
    // Stones lie round the eye, which can be beside another part of the train.
    const here = Number.isNaN(stood) ? Math.floor(s / STONES_M) : stood, { x, y } = line.at(s), [k0, k1] = [Math.max(0, Math.floor((s - 400) / CHUNK_M)), Math.min((line.length - 1) / CHUNK_M, (s + 400) / CHUNK_M)];
    return [
      ...Array.from({ length: Math.floor(k1) - k0 + 1 }, (_, i) => `length ${k0 + i}`), ...tilesNear(x, y, TILE_M * 0.9).map((id) => `tile ${id}`),
      ...stonesAround(here).filter((w) => Number(w.id) >= here - STONES_FIRST[0] && Number(w.id) <= here + STONES_FIRST[1]).map(name),
      ...[...queue, ...[...items.values()].map((it) => it.wanted)].filter((w) => w.what === "square").map(name),
    ];
  }
  const inView = new THREE.Frustum(), looks = new THREE.Matrix4(), round = new THREE.Sphere(new THREE.Vector3(), TILE_M * 0.75);
  /** What is known of each row across the path, at a distance along it. */
  function rowOf(s: number, what: "lamps" | "roofed"): number {
    const l = items.get(`length ${Math.floor(s / CHUNK_M)}`)?.length;
    return l ? l[what][Math.round((s - l.id * CHUNK_M) / ROW_M)] ?? 0 : 0;
  }
  const said = new Set<string>();

  const world: NetworkWorld = {
    line, root, mesher, standing, shades: true,
    get tunnels() { return tunnels; },
    get horizon() { return source !== null; },
    get scenery() { return source; },
    onTrouble: (message) => console.warn(message),
    groundAt(s, off) {
      const l = items.get(`length ${Math.floor(s / CHUNK_M)}`)?.length;
      if (!l) return -Infinity;
      const { across, z } = l.ground, n = across.length, r = Math.min(z.length / n - 1.001, (s - l.id * CHUNK_M) / ROW_M), i = Math.floor(r);
      let c = 0;
      while (c < n - 2 && across[c + 1] < off) c++;
      const u = Math.max(0, Math.min(1, (off - across[c]) / (across[c + 1] - across[c]))), row = (k: number) => z[k * n + c] + u * (z[k * n + c + 1] - z[k * n + c]);
      return row(i) + (r - i) * (row(i + 1) - row(i));
    },
    tracksAt(s) {
      const l = items.get(`length ${Math.floor(s / CHUNK_M)}`)?.length;
      return l?.beside[Math.round((s - l.id * CHUNK_M) / TRACKS_ROW_M)] ?? [];
    },
    lampsAt: (s) => rowOf(s, "lamps"),
    roofedAt: (s) => rowOf(s, "roofed"),
    keep(s, _ahead, jumped) {
      const { x, y } = line.at(s);
      Object.assign(at, { s, x, y });
      if (jumped || !(Math.abs(s - planned) < 60)) {
        planned = s;
        settling ||= jumped;
        for (const [key, item] of [...items]) if (away(item.wanted, s, x, y)) drop(key, item);
        queue = plan(s).filter((w) => !items.has(name(w)));
        send();
      }
      // A cut to somewhere new is waited for; driving, a little is done each frame.
      if (settling) {
        const all = first(s), done = all.filter((key) => items.get(key)?.done).length;
        settling = done < all.length;
        told("world", done, all.length);
      }
      for (let end = performance.now() + (settling ? HURRY_MS : BUDGET_MS), sent = 0; uploads.length && performance.now() < end && (!sent || settling || sent + uploads[0].bytes < BYTES);) {
        const { bytes, run } = uploads.shift()!;
        run();
        sent += bytes;
      }
    },
    place(nose, velMs) {
      for (const { group, x, y, z, wanted } of items.values()) {
        group.position.set(x - nose.x, z - nose.z, -(y - nose.y));
        if (wanted.what === "length") for (const it of group.children) if (it instanceof THREE.Mesh && isGrass(it, mesher)) it.visible = !it.frustumCulled || Math.hypot(x - nose.x, y - nose.y) < GRASS_M;
      }
      plants.place(nose);
      at.nose = nose;
      sheet.position.y = SEA_M - nose.z;
      shores.follow(nose, (tile) => { const it = items.get(`tile ${tile}`); return it?.done ? it.shore : null; });
      seen = thinAtSpeed(mesher.blur(velMs, run.sleeperSpacingM));
    },
    stand(s, eye) {
      const now = performance.now() / 1000, since = Math.min(0.1, now - clock);
      clock = now;
      for (const { gates } of items.values()) gates?.follow(at.s, now, since);
      plants.gather({ x: at.nose.x + eye.x, y: at.nose.y - eye.z, z: at.nose.z }, [...items.values()].flatMap(({ x, y, z, grown }) => (grown ? [{ x, y, z, grown }] : [])), [...items.values()].flatMap(({ x, y, z, sward: grown }) => (grown ? [{ x, y, z, grown }] : [])), planted);
      plants.place(at.nose);
      const here = Math.floor(s / STONES_M);
      if (here !== stood) {
        stood = here;
        for (const [key, item] of [...items]) if (item.wanted.what === "stones" && away(item.wanted, s, 0, 0)) drop(key, item);
        const wanted = stonesAround(here).filter((w) => !items.has(name(w))), rest = queue.filter((w) => w.what !== "stones"), after = settling ? 12 : 0;
        queue = [...rest.slice(0, after), ...wanted, ...rest.slice(after)];
        send();
      }
      for (const { group, wanted } of items.values()) {
        if (wanted.what !== "stones") continue;
        mesher.thin(group, eye, seen);
      }
    },
    readyAt: (s) => !settling && inPlace(s, 100),
    async prepare(scene, compile, renderer) {
      const all = new THREE.Group(), shape = new THREE.BoxGeometry(0.01, 0.01, 0.01), mask = maskOf("none"), one = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      // A surface whose colours have no alpha is another program than one whose colours do.
      const plain = shape.clone(), { ballast, smear, sleeper, stones, ashlar, formwork, dressed } = mesher.surfaces, noAlpha = new Set<THREE.Material>([ballast, smear, stones, ashlar, formwork, dressed, S.walls.rubble]);
      for (const [it, size] of [[shape, 4], [plain, 3]] as const) it.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(size * shape.getAttribute("position").count).fill(255), size, true));
      const mats: THREE.Material[] = [...Object.values(mesher.surfaces), S.ground(null, 1, null), S.ground(null, 1, null, mask), S.ground(null, 1, mask), houses, S.houses(mask), S.roads, S.walls.rubble, S.water];
      const worn = (m: THREE.Material) => (noAlpha.has(m) ? plain : shape);
      for (const m of mats) all.add(new THREE.Mesh(worn(m), m));
      for (const m of [sleeper, stones, mesher.surfaces.grass, gateLook()]) {
        const it = mesher.placed(worn(m), m, one);
        it.instanceColor = new THREE.InstancedBufferAttribute(new Uint8Array(3), 3, true);          // each sleeper and tuft of grass has its own
        all.add(it);
      }
      for (const it of all.children) { (it as THREE.Mesh).receiveShadow = true; it.frustumCulled = false; }
      await plants.prepare(renderer, all);
      for (const it of all.children) it.frustumCulled = false;
      scene.add(all);
      await compile();
      scene.remove(all);
      shape.dispose(); plain.dispose();
    },
    casts(map) {
      for (const { group, wanted } of items.values()) {
        const casts = wanted.what === "square" ? map === HILLS : wanted.what === "stones" ? map === 0 : null;
        if (wanted.what === "tile") for (const it of group.children) if ((it as THREE.Mesh).material === S.roads) it.castShadow = map === 0;          // kerbs and rails throw short ones
        if (casts !== null) for (const it of group.children) it.castShadow = casts && (it as THREE.Mesh).material !== S.water;
      }
    },
    waterSeen(camera) {
      let least = Infinity, seen: { high: number; clear: number } | null = null;
      inView.setFromProjectionMatrix(looks.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const { wet, group, wanted, z } of items.values()) {
        if (!wet.length || wanted.what !== "tile") continue;
        round.center.set(group.position.x + TILE_M / 2, group.position.y, group.position.z - TILE_M / 2);
        const away = Math.hypot(round.center.x - camera.position.x, round.center.z - camera.position.z);
        if (away > least || !inView.intersectsSphere(round)) continue;
        const level = wet[wet.length >> 1], [all, none] = level ? WATER_M : SEA_NEAR_M, clear = 1 - THREE.MathUtils.smoothstep(away, all, none);
        if (clear) { least = away; seen = { high: level - z + group.position.y, clear }; }
      }
      return seen && sight.seen(seen.high, camera.position, inView, at.nose) ? seen : null;
    },
    setNight(v) { S.windows.value = 0.9 * v; mesher.glow = 0.55 * v; },
    dispose() { for (const { worker } of makers) worker.terminate(); plants.dispose(); for (const [key, item] of [...items]) drop(key, item); },
  };

  return new Promise((ready, broken) => {
    for (const maker of makers) maker.worker.onerror = (e) => broken(new Error(`the world could not be built: ${e.message}`));
    for (const maker of makers) maker.worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ("ready" in data) {
        if (maker !== makers[0]) return;
        source = data.ready;
        if (source) root.add(sheet);
        ready(world);
        return;
      }
      if ("failed" in data) {
        if (!data.wanted) { broken(new Error(data.failed)); return; }
        maker.flying--;
        const item = items.get(name(data.wanted));
        if (item) item.done = true;                          // it will not come: do not wait for it
        if (!said.has(data.failed)) { said.add(data.failed); world.onTrouble(data.failed); }
      } else {
        maker.flying--;
        for (const m of data.missing) if (!said.has(m)) { said.add(m); world.onTrouble(m); }
        received(data.made);
      }
      send();
    };
  });
}
