// COSTS — what each cab, each train, 200 m of some kinds of line and some tiles of land take to draw, to fetch and to
// keep in memory. They are built as the game builds them, and held against what was agreed (costs.txt).

import { afterAll, test, vi } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import YAML from "yaml";

import { filmedTrack } from "../src/content/timetabled-service.ts";
import { step } from "../src/engine/train-physics.ts";
import { loadTrain, UNIT_MODEL_IDS } from "../src/content/trains.ts";
import { RASTER } from "../src/route/land-things.ts";
import { runTrack } from "../src/route/near-track.ts";
import { boreId, STONES_M, TILE_M } from "../src/route/world-builder.ts";
import { CHUNK_M } from "../src/route/world-parts.ts";
import { convelDisplays } from "../src/unit-models/convel-displays.ts";
import { PLATFORM, TrainDoors } from "../src/unit-models/doors.ts";
import { TrainMirrors } from "../src/unit-models/mirrors.ts";
import { readyCar } from "../src/unit-models/ready-car.ts";
import { blankCanvas, paintNothing, readRepo, ROOT } from "./helpers.ts";

import type { CabModel, Trip } from "../src/content/trains.ts";
import type { Wanted } from "../src/route/world-builder.ts";
import type { Answer, Request } from "../src/route/world-worker.ts";
import type { NetworkPaths, RailwayNetwork, Scenery, TrainProfile } from "../schemas/types.js";

// ── What was agreed ─────────────────────────────────────────────────────────
/** Growth by more than this fails. */
const MORE = 1.05;
const FILE = path.join(import.meta.dirname, "costs.txt"), WRITES = process.env.COSTS === "write";
interface Kind { title: string; columns: string[]; rows: Map<string, { numbers: number[]; why: string }> }
/** Of each kind a line with its columns, and then one for each thing. What follows its numbers is why it may be over its limit. */
const [ABOUT, ...KINDS] = fs.readFileSync(FILE, "utf8").trim().split("\n\n"), agreed = new Map(KINDS.map((lines): [string, Kind] => {
  const [[title, ...columns], ...rows] = lines.split("\n").map((line) => line.trim().split(/ {2,}/));
  return [title.split(",")[0], { title, columns, rows: new Map(rows.map(([name, ...cells]) => [name, { numbers: cells.slice(0, columns.length).map(Number), why: cells[columns.length] ?? "" }])) }];
}));

/** Holds what things take today against what was agreed. `limit`: the most draws for one of them, in the first so many columns. */
function hold(kind: string, today: Map<string, number[]>, limit?: { most(name: string): number; columns: number }): void {
  const { columns, rows } = agreed.get(kind)!, wrong = [...rows.keys()].filter((name) => !today.has(name)).map((name) => `${name} is no longer there`), less: string[] = [], unsaid: string[] = [];
  for (const [name, numbers] of today) {
    const { numbers: before, why } = rows.get(name) ?? { numbers: [], why: "" }, most = limit?.most(name) ?? Infinity, over = Math.max(...numbers.slice(0, limit?.columns)) > most;
    numbers.forEach((n, i) => {
      if (!(n <= before[i] * MORE)) wrong.push(`${name}: ${n} ${columns[i]}, agreed ${before[i] ?? "nothing"}`);
      if (n * MORE < before[i]) less.push(`${name}: ${n} ${columns[i]}, agreed ${before[i]}`);
    });
    if (WRITES) rows.set(name, { numbers, why: over ? why : "" });
    if (over && !why) unsaid.push(`${name} takes more than ${most} draws`);
  }
  if (WRITES) for (const name of rows.keys()) if (!today.has(name)) rows.delete(name);
  assert.deepEqual(unsaid, [], "over the limit. If that has to be, say why at the end of the line in tests/costs.txt");
  if (WRITES) return;
  // Written past vitest, which keeps what a test says to itself where that test passes.
  if (less.length) process.stdout.write(`\nCheaper than agreed: \`pnpm costs\` lowers the numbers in tests/costs.txt.\n  ${less.join("\n  ")}\n`);
  assert.deepEqual(wrong, [], "dearer than agreed in tests/costs.txt. If it is worth that, `pnpm costs` writes the numbers of today: commit them with the change");
}
afterAll(() => {
  if (!WRITES) return;
  const tables = [...agreed.values()].map(({ title, columns, rows }) => {
    const lines = [[title, ...columns], ...[...rows].map(([name, { numbers, why }]) => [name, ...numbers.map(String), why])], wide = [title, ...columns].map((_, i) => Math.max(...lines.map((line) => line[i].length)));
    return lines.map((line) => line.map((cell, i) => (i ? cell.padStart(wide[i] ?? 0) : cell.padEnd(wide[0]))).join("  ").trimEnd()).join("\n");
  });
  fs.writeFileSync(FILE, `${[ABOUT, ...tables].join("\n\n")}\n`);
});

// ── What a page has and node has not ────────────────────────────────────────
const HOME = pathToFileURL(`${ROOT}/`).href, json = <T>(file: string) => JSON.parse(readRepo(file)) as T;
class Picture { width = 0; height = 0; close() {} }
const pictured = (width: number, height = width) => Object.assign(new Picture(), { width, height });

/** Fills and strokes as a canvas does, but with hard edges. */
function painter(px: number) {
  type Style = Record<"fillStyle" | "strokeStyle", string> & { lineWidth: number };
  const data = new Uint8ClampedArray(4 * px * px), upTo = (v: number) => Math.max(0, Math.min(px, Math.ceil(v - 0.5)));
  const put = (x: number, y: number, colour: string) => data.set([...colour.match(/\d+/g)!.slice(0, 3).map(Number), 255], 4 * (y * px + x));
  let rings: number[][][] = [];
  return {
    beginPath() { rings = []; },
    moveTo(x: number, y: number) { rings.push([[x, y]]); },
    lineTo(x: number, y: number) { rings.at(-1)!.push([x, y]); },
    closePath() { rings.at(-1)!.push(rings.at(-1)![0]); },
    fill(this: Style) {
      for (let y = 0; y < px; y++) {
        const at = y + 0.5, met = rings.flatMap((p) => p.flatMap(([x0, y0], i) => { const [x1, y1] = p[(i + 1) % p.length]; return y0 > at === y1 > at ? [] : [x0 + ((at - y0) / (y1 - y0)) * (x1 - x0)]; })).sort((a, b) => a - b);
        for (let k = 0; k < met.length; k += 2) for (let x = upTo(met[k]); x < upTo(met[k + 1]); x++) put(x, y, this.fillStyle);
      }
    },
    stroke(this: Style) {
      const r = this.lineWidth / 2;
      for (const p of rings) for (let i = 1; i < p.length; i++) {
        const [[x0, y0], [x1, y1]] = [p[i - 1], p[i]], dx = x1 - x0, dy = y1 - y0;
        for (let y = upTo(Math.min(y0, y1) - r); y < upTo(Math.max(y0, y1) + r); y++) for (let x = upTo(Math.min(x0, x1) - r); x < upTo(Math.max(x0, x1) + r); x++) {
          const u = x + 0.5 - x0, v = y + 0.5 - y0, t = Math.max(0, Math.min(1, (u * dx + v * dy) / (dx * dx + dy * dy || 1)));
          if (Math.hypot(u - t * dx, v - t * dy) < r) put(x, y, this.strokeStyle);
        }
      }
    },
    getImageData: () => ({ data }),
  };
}
/** Only what covers the land is painted: by that plants are put, and nothing else is read again. */
class Canvas { constructor(px: number) { return Object.assign(blankCanvas(px === RASTER ? painter(px) : {}), { width: px, height: px, transferToImageBitmap: () => pictured(px) }); } }

/** Bytes that came of what is in assets/, and whether there is scenery to be had. */
let fetched = 0, scenic = false;
paintNothing();
Object.assign(document, { baseURI: HOME, fonts: new Set() });
vi.stubGlobal("fetch", async (url: string) => {
  // Leaves and surfaces, which all of the world shares.
  if (url.startsWith("/")) return new Promise(() => {});
  const file = url.replace(HOME, ""), at = path.join(ROOT, file);
  if ((file.startsWith("scenery/") && !scenic) || !fs.existsSync(at)) return new Response(null, { status: 404 });
  const data = fs.readFileSync(at);
  if (file.startsWith("assets/")) fetched += data.length;
  return new Response(data);
});
vi.stubGlobal("FontFace", class { async load() { return this; } });
vi.stubGlobal("ImageBitmap", Picture);
vi.stubGlobal("createImageBitmap", async ({ data }: ImageData) => pictured(Math.sqrt(data.length / 4)));
vi.stubGlobal("OffscreenCanvas", Canvas);
vi.stubGlobal("DOMMatrix", class {});
vi.stubGlobal("Path2D", class { moveTo() {} lineTo() {} closePath() {} addPath() {} });
vi.spyOn(THREE.TextureLoader.prototype, "loadAsync").mockImplementation(async (file) => {
  const webp = Buffer.from(await (await fetch(file)).arrayBuffer());
  return new THREE.Texture(pictured(webp.readUIntLE(24, 3) + 1, webp.readUIntLE(27, 3) + 1)) as never;
});

// ── Counting ────────────────────────────────────────────────────────────────
/** What an eye sees: the world, and other trains (layers.ts). */
const EYES = 1 | (1 << 3);
/** A page of 1280 by 720 as the world is drawn on a screen of two points to one of it. */
const SCREEN = { getDrawingBufferSize: (size: THREE.Vector2) => size.set(1920, 1080) };
/** What three.js draws of things as they are shown, whichever way the camera looks: so many times, and so many triangles. `eye`: for a camera there, of what has other forms far off. */
function drawn(all: THREE.Object3D[], eye?: THREE.Camera): [draws: number, triangles: number] {
  let draws = 0, triangles = 0;
  for (const root of all) root.traverseVisible((it) => {
    if (!(it instanceof THREE.Mesh) || !(it.layers.mask & EYES)) return;
    if (eye) it.onBeforeRender(SCREEN as never, null as never, eye, null as never, null as never, null as never);
    const { geometry, material } = it as THREE.Mesh, { start, count } = geometry.drawRange, corners = (geometry.index ?? geometry.getAttribute("position"))?.count ?? 0;
    const times = it instanceof THREE.InstancedMesh ? it.count : geometry instanceof THREE.InstancedBufferGeometry ? geometry.instanceCount : 1;
    for (const { start: from, count: n, materialIndex = 0 } of Array.isArray(material) ? geometry.groups : [{ start: 0, count: Infinity }]) {
      const m = [material].flat()[materialIndex], these = Math.min(from + n, start + count, corners) - Math.max(from, start);
      if (!m?.visible || these <= 0 || !times) continue;
      // What is seen through is drawn from behind and then from in front.
      const passes = m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass ? 2 : 1;
      draws += passes; triangles += (passes * times * these) / 3;
    }
    if (eye) it.onAfterRender(SCREEN as never, null as never, eye, null as never, null as never, null as never);
  });
  return [draws, triangles];
}

const pixelsOf = ({ image }: THREE.Texture) => { const { width = 0, height = 0 } = (image ?? {}) as Partial<Picture>; return width * height; };
/** The pictures of a material, and those that only its shader has. */
function picturesOf(m: THREE.Material): THREE.Texture[] {
  const shader = { ...THREE.ShaderLib.physical, uniforms: {} as Record<string, THREE.IUniform> };
  m.onBeforeCompile(shader as never, null as never);
  return [...Object.values(m), ...Object.values(shader.uniforms).map(({ value }) => value)].filter((t) => t instanceof THREE.Texture);
}

/** The arrays and pictures of things, shown or not, in kB. `own`: which pictures are theirs alone. */
function kept(all: THREE.Object3D[], own = (_: THREE.Texture) => true): number {
  const bytes = new Map<unknown, number>();
  for (const root of all) root.traverse((it) => {
    if (!(it instanceof THREE.Mesh)) return;
    const { geometry: { attributes, index }, material } = it as THREE.Mesh, { instanceMatrix, instanceColor } = it as THREE.InstancedMesh;
    for (const a of [...Object.values(attributes), index, instanceMatrix, instanceColor]) if (a) bytes.set(a.array.buffer, a.array.byteLength);
    for (const t of [material].flat().flatMap(picturesOf)) if (own(t)) {
      bytes.set(t.source, pixelsOf(t) * (t.format === THREE.RedFormat ? 1 : 4) * (t.type === THREE.FloatType ? 4 : 1) * (t.generateMipmaps ? 4 / 3 : 1));
    }
  });
  return kB([...bytes.values()].reduce((sum, n) => sum + n, 0));
}
const kB = (bytes: number) => Math.round(bytes / 1000);

// ── Cabs ────────────────────────────────────────────────────────────────────
const trip = (origin: string, destination: string): Trip => ({ origin, destination, everyStation: false });
const STANDS = { kmh: 0, notch: 0, atEnd: false, vigilance: false, doorsOpen: false };

async function costOfCab(id: string, trip?: Trip): Promise<number[]> {
  fetched = 0;
  const cab = await (await loadTrain(id)).hud!.cab!(trip), displays = cab.convel && convelDisplays(cab.convel), file = kB(fetched);
  assert.ok(cab.light, `the cab of the ${id} needs maps of shadows`);
  if (displays) cab.group.add(displays.mesh);
  cab.update(STANDS, 0.05);
  const [dark, triangles] = drawn([cab.group]);
  cab.update({ ...STANDS, vigilance: true }, 0.05);
  displays?.show({ main: "100", next: "80", over: true, fast: false, brakesTo: null }, 0.05);
  return [dark, drawn([cab.group])[0], triangles, file, kept([cab.group]), await sentBy(id, cab, displays)];
}

/** Seconds from a stand to the next at so many pictures of the cab a second: pulling away, rolling and braking. */
const RIDE = [[4, 30], [0, 10], [-2, 20]] as const, PICTURES = 40;
/** kB that a cab sends to the card anew on such a ride: its pictures and its arrays that have changed since the picture before. */
async function sentBy(id: string, cab: CabModel, displays: ReturnType<typeof convelDisplays> | undefined): Promise<number> {
  const { physics } = YAML.parse(readRepo(`trains/${id}/profile.yaml`)) as TrainProfile, things = new Map<{ version: number }, [bytes: number, version: number]>();
  cab.group.traverse((it) => {
    if (!(it instanceof THREE.Mesh)) return;
    for (const a of [...Object.values(it.geometry.attributes), it.geometry.index] as (THREE.BufferAttribute | null)[]) if (a) things.set(a, [a.array.byteLength, a.version]);
    for (const t of [it.material].flat().flatMap(picturesOf)) things.set(t, [4 * pixelsOf(t), t.version]);
  });
  let bytes = 0, motion = { pos: 0, vel: 0 };
  // Some send a piece of a picture as it is drawn.
  const eye = new THREE.PerspectiveCamera(), card = { copyTextureToTexture: (piece: THREE.Texture) => { bytes += 4 * pixelsOf(piece); } };
  for (const [notch, seconds] of RIDE) for (let i = 0; i < seconds * PICTURES; i++) {
    motion = step(physics, motion, { dt: 1 / PICTURES, notch, gradient: 0, totalM: 1e5 });
    const kmh = motion.vel * 3.6;
    cab.update({ ...STANDS, kmh, notch }, 1 / PICTURES);
    displays?.show({ main: String(Math.round(kmh / 10) * 10), next: "80", over: false, fast: false, brakesTo: null }, 1 / PICTURES);
    cab.group.traverse((it) => it.onBeforeRender(card as never, null as never, eye, null as never, null as never, null as never));
    for (const [it, was] of things) if (it.version !== was[1]) { bytes += was[0]; was[1] = it.version; }
  }
  return kB(bytes);
}

test("no cab takes more than was agreed, nor more than 10 draws or a map of shadows", async () => {
  const today = new Map<string, number[]>();
  for (const id of UNIT_MODEL_IDS) today.set(id, await costOfCab(id));
  today.set("cp-ld-1400, turned", await costOfCab("cp-ld-1400", trip("Pocinho", "Régua")));
  hold("cabs", today, { most: () => 10, columns: 2 });
});

// ── Trains ──────────────────────────────────────────────────────────────────
/** Those with a locomotive, which are put together by where they go. */
const HAULED: Record<string, Trip> = { "cp-ld-1400": trip("Porto São Bento", "Pocinho"), "cp-le-2600": trip("Valença", "Porto Campanhã"), "cp-le-5600": trip("Lisboa Santa Apolónia", "Guarda") };

async function costOfTrain(id: string): Promise<number[]> {
  fetched = 0;
  const model = await (await loadTrain(id)).model!(), file = kB(fetched), eye = new THREE.PerspectiveCamera();
  /** One whose doors open is the Player's. */
  const built = (opens: boolean) => {
    const cars = model.build(0, 1, HAULED[id] ?? trip("Lisboa Rossio", "Sintra")), train = new THREE.Group();
    for (const car of cars) { readyCar(car, car === cars[0], opens); car.object.position.x = -car.behind; train.add(car.object); }
    return { cars, train };
  };
  /** Each car in the form that it has for an eye at a place, or for one beside every car. */
  const seen = (train: THREE.Group, from?: THREE.Vector3Tuple) => {
    train.updateMatrixWorld(true);
    train.traverse((it) => {
      if (!(it instanceof THREE.LOD)) return;
      if (from) eye.position.set(...from); else it.getWorldPosition(eye.position);
      eye.updateMatrixWorld();
      it.update(eye);
    });
    return drawn([train]);
  };
  const other = built(false).train, near = seen(other), far = seen(other, [0, 0, 1000]);
  const { cars, train } = built(true), platform = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1000, 4).rotateX(-Math.PI / 2).translate(0, 0.9, 3.6)), { name: PLATFORM }), doors = new TrainDoors(cars, platform), mirrors = new TrainMirrors(platform);
  mirrors.on(cars[0].object);
  const shut = seen(train);
  doors.set(true);
  for (let i = 0; i < 50; i++) { doors.pass(0.1); mirrors.pass(0.1, { velMs: 0, stopM: 0, doorsOpen: true }); }
  const stands = seen(train, [-model.lengthM / 2, 2.6, 4]);
  return [near[0], far[0], shut[0], stands[0], near[1], far[1], stands[1], file, kept([train])];
}

test("no train takes more than was agreed, nor more than 20 draws as it goes by, or 40 with a locomotive", async () => {
  const today = new Map<string, number[]>();
  for (const id of UNIT_MODEL_IDS) today.set(id, await costOfTrain(id));
  hold("trains", today, { most: (id) => (HAULED[id] ? 40 : 20), columns: 1 });
});

// ── Line and land ───────────────────────────────────────────────────────────
/** By a path in network/paths.json, and metres along it. */
type Places = Record<string, [path: string, atM: number]>;
const LINE: Places = {
  "open line": ["porto-sao-bento-valenca", 60_000], "station (Cascais)": ["cais-do-sodre-cascais-2", 25_181], "tunnel": ["regua-pocinho", 6015],
  "bridge (Durrães)": ["porto-sao-bento-valenca", 66_340], "double track in a town": ["cais-do-sodre-cascais-2", 13_000],
}, LAND: Places = {
  "town": ["cais-do-sodre-cascais-2", 13_000], "station with canopy": ["cais-do-sodre-cascais-2", 25_181], "wood": ["lisboa-santa-apolonia-guarda", 250_000],
  "coast": ["cais-do-sodre-cascais-2", 9000], "fields": ["lisboa-santa-apolonia-guarda", 50_000],
};

const thread: { onmessage?(e: { data: Request }): void; postMessage?(data: Answer): void } = {};
vi.stubGlobal("self", thread);
/** What the workers make of a place and the page puts in the scene, for an eye in the cab: the 200 m of line that it is in, or the tile of land. */
async function costOfPlace([id, atM]: [path: string, atM: number], tile: boolean): Promise<number[]> {
  const { createNetworkWorld } = await import("../src/route/network-world.ts"), index = json<RailwayNetwork>("network/index.json");
  await import("../src/route/world-worker.ts");
  const { sections, lengthM } = json<NetworkPaths>("network/paths.json").paths.find((p) => p.id === id)!.runs[0];
  const run = await filmedTrack({ index, piece: async (piece) => json(`network/pieces/${piece}.json`) }, { route: "", sections: sections.map((section) => [section, 0]), at: [] }, [[0, 0], [lengthM, lengthM]]);

  let length = NaN, land = "", bores: string[] = [], asked = 0, failed = "";
  const isOurs = ({ what, id }: Wanted) => (tile ? what === "tile" && id === land : what === "length" ? id === length : what === "stones" ? Math.floor((id * STONES_M) / CHUNK_M) === length : bores.includes(String(id)));
  const worker = {
    postMessage(data: Request) {
      if ("make" in data && !isOurs(data.make)) { queueMicrotask(() => answer({ failed: "", wanted: data.make })); return; }
      if ("make" in data) asked++;
      thread.onmessage!({ data });
    },
    terminate() {},
  } as Worker;
  const answer = thread.postMessage = (data) => { if ("made" in data) asked--; if ("failed" in data) failed ||= data.failed; worker.onmessage!({ data } as MessageEvent<Answer>); };
  // Of the line itself all is in network/.
  scenic = tile;
  thread.onmessage!({ data: { open: HOME } });
  const world = await createNetworkWorld({ track: runTrack(run), names: {}, sleeperSpacingM: 0.6, wireM: 5.5, day: "2026-12-28" }, index.cellM, [{ worker, squares: false, flying: 0 }]);
  world.onTrouble = () => {};

  const { line } = world, { x, y } = line.at(line.fromEngine(atM));
  length = Math.floor(line.fromEngine(atM) / CHUNK_M); land = `${Math.floor(x / TILE_M)}_${Math.floor(y / TILE_M)}`;
  // Stones are made from 80 m behind the train to 120 m before it.
  const s = tile ? line.fromEngine(atM) : length * CHUNK_M + 80, from = length * CHUNK_M, to = from + CHUNK_M;
  world.keep(s, 0, true);
  // A little of what has come is put in the scene each time.
  for (let idle = 0; idle < 100 && !failed; idle = asked ? 0 : idle + 1) {
    await new Promise((next) => setImmediate(next));
    bores = world.tunnels.bores.filter((b) => b.from < to && b.to > from).map(boreId);
    world.keep(s, 0, false);
  }
  assert.equal(failed, "");
  world.place(line.at(s), 0);
  world.stand!(s, new THREE.Vector3(0, 2.5, 0));
  const [plants, ...made] = world.root.children.filter((it) => it instanceof THREE.Group);
  plants.visible = tile;
  const eye = new THREE.PerspectiveCamera(58, 16 / 9), seen = (upM: number) => { eye.position.y = upM; eye.updateMatrixWorld(); return drawn([plants, ...made], eye); };
  world.root.updateMatrixWorld(true);
  const cost = [...seen(2.5), ...(tile ? [] : [seen(500)[1]]), kept(made, (t) => t.image instanceof Picture)];
  world.dispose();
  return cost;
}
async function costOf(places: Places, tile: boolean): Promise<Map<string, number[]>> {
  const today = new Map<string, number[]>();
  for (const [name, place] of Object.entries(places)) today.set(name, await costOfPlace(place, tile));
  return today;
}

test("no line takes more than was agreed", async () => {
  hold("line", await costOf(LINE, false));
});

const MAP = "scenery/index.json";
test.skipIf(!fs.existsSync(path.join(ROOT, MAP)))("no land takes more than was agreed", async ({ skip }) => {
  const title = `land, mapped ${json<Scenery>(MAP).source.asOf}`, land = agreed.get("land")!;
  if (WRITES) land.title = title;
  skip(land.title !== title, `scenery/ here is another than in tests/costs.txt: ${title}`);
  hold("land", await costOf(LAND, true));
});
