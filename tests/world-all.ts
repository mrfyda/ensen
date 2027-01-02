// ─────────────────────────────────────────────────────────────────────────
//  pnpm world:all — builds the world along every train path in CP's timetable, and
//  looks for anything in a train's way: ground over the rails, a house, a wall, the end
//  of a bridge; for holes in the ground; and round every other track that is there as well
//  for what stands in it or like a fence between two, masts that stand or reach wrongly,
//  and decks with nothing under them (around-track.ts). Also finds whatever cannot be built at all.
//
//    pnpm world:all                      every path, on all but three cores
//    pnpm world:all beja-evora ...       only these paths, by their id in network/paths.json
//    --country japan                     another country's
//
//  Track that two paths share is looked at once. Says every quarter of a minute how far it is. Needs scenery/ and
//  timetable/, neither of which is committed. No browser: colours, plants and light are
//  not looked at.
// ─────────────────────────────────────────────────────────────────────────

import { fork } from "node:child_process";
import fs from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import YAML from "yaml";

import { countryOf } from "../src/content/countries.ts";
import { timetabledService } from "../src/content/timetabled-service.ts";
import { runTrack } from "../src/route/near-track.ts";
import { boreId, railsIn, TILE_M, WorldBuilder } from "../src/route/world-builder.ts";
import { CHUNK_M } from "../src/route/world-parts.ts";

import { arms, feet, named, railBridges, tooNear, Tracks, unheld } from "./around-track.ts";
import { planOf } from "../src/route/road-bridges.ts";
import { pathsInUse } from "./sources.ts";

import type { BufferGeometry } from "three";
import type { Alignment } from "../src/route/alignment.ts";
import type { ServiceRun, ServiceSources } from "../src/content/timetabled-service.ts";
import type { Stretch } from "../src/route/near-track.ts";
import { Tunnels } from "../src/route/tunnels.ts";
import type { Made, Wanted } from "../src/route/world-builder.ts";
import type { TrainProfile } from "../schemas/types.js";

const ROOT = path.join(import.meta.dirname, "..");
/** Three cores are left for whoever uses this computer meanwhile. */
const PROCESSES = Math.max(1, availableParallelism() - 3);
/** The way is told apart by cells this wide (m), and so many new ones in a tile are other track. */
const CELL_M = 25, OTHER_CELLS = 5;
/** Track is planned this much at a time (world-builder.ts). */
const STRETCH_M = 10 * CHUNK_M;
/** What the builder keeps to itself. */
interface Inside { stretch(n: number): Promise<{ stretch: Stretch; tunnels: Tunnels }>; land: { at(x: number, y: number): number; things(x: number, y: number): any } }
const inside = (builder: WorldBuilder) => builder as unknown as Inside;
/** Things a process is given to build at a time. */
const AT_ONCE = 24;
/** What a train takes up: metres either side of the middle of its track, and from just over the rail to under the wires. */
const HALF_WIDE = 1.65, FROM = -0.15, TO = 4.3;
/** A road and its pavements cross the rails no higher than this over them. */
const CROSSES = 0.25;
/** How closely a surface is looked at (m), and how many places have to be in the way before it counts: fewer is a corner. */
const FINE = 1.2, SOME = 10;

const { values: { country }, positionals: only } = parseArgs({ allowPositionals: true, options: { country: { type: "string", default: "portugal" } } });
const HOME = path.join(ROOT, countryOf(country).folder);
const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(HOME, file), "utf8"));
/** What a country may not have. */
const book = (name: string) => (fs.existsSync(path.join(HOME, `network/${name}.json`)) ? readJson(`network/${name}.json`) : undefined);

const BRIDGES = book("bridges");

interface Found { path: string; posM: number; what: string; at?: [number, number]; note?: string }
/** One thing to build and look at, on the way along one run of a path, and the places on the way there, in cells of CELL_M. */
interface Look { what: "length" | "tile"; id: string; s: number; cells: [number, number][] }
interface Way { path: string; run: number }
type Job = Way & { looks?: Look[] };
type Done = Way & { looks?: Look[]; runs?: number; found?: Found[] };

const files = new Map<string, unknown>();
/** A few of the scenery's squares at a time: they are large. */
function square(file: string): never {
  let data = files.get(file);
  if (!data) {
    files.set(file, data = readJson(file));
    for (const old of files.keys()) if (files.size > 24) files.delete(old);
  }
  return data as never;
}

/** The runs of a path as the first train of that pattern drives them, with a builder for each: for the last few asked for. */
const paths = new Map<string, Promise<{ run: ServiceRun; builder: WorldBuilder }[]>>();
function along(sources: ServiceSources<TrainProfile>, id: string) {
  let known = paths.get(id);
  if (!known) {
    paths.set(id, known = assemble(sources, id));
    for (const old of paths.keys()) if (paths.size > 2) paths.delete(old);
  }
  return known;
}

async function assemble(sources: ServiceSources<TrainProfile>, id: string): Promise<{ run: ServiceRun; builder: WorldBuilder }[]> {
  const tt = sources.timetable, stops = sources.paths.paths.find((p) => p.id === id)!.runs.flatMap((r, i) => r.calls.slice(i && 1)).map((c) => c.stop).join();
  const pattern = tt.patterns.findIndex((p) => p.stations.map((s) => tt.stations[s].id).join() === stops), trip = tt.trips.find((t) => tt.timings[t.timing].pattern === pattern)!;
  const date = new Date(Date.parse(tt.feed.from) + tt.calendars[trip.calendar].indexOf("1") * 86_400_000).toISOString().slice(0, 10);
  return (await timetabledService(sources, trip.number, date))!.runs.map((run) => ({ run, builder: new WorldBuilder({
    index: sources.index, piece: sources.piece, scenery: readJson("scenery/index.json"), ground: async (q) => square(`scenery/ground/${q}.json`), things: async (q) => square(`scenery/things/${q}.json`),
    rock: book("rock"), bridges: BRIDGES, tunnels: book("tunnels"), canopies: book("canopies"), roads: book("roads") && { index: book("roads"), square: async (id: string) => readJson(`network/roads/${id}.json`) },
  }, { track: runTrack(run), names: {}, sleeperSpacingM: 0.6, wireM: 5.5 }, null) }));
}

/** Everything that is to be built along a run. */
function wanted({ run, builder }: { run: ServiceRun; builder: WorldBuilder }): Look[] {
  const nose = run.track.fit[0][1], end = run.calls.at(-1)!.posM + nose, { line } = builder, looks = new Map<string, Look>();
  for (let s = Math.max(0, nose - 100); s < end + 200; s += CELL_M) {
    const { x, y } = line.at(s), n = Math.floor(s / CHUNK_M), middle = line.at((n + 0.5) * CHUNK_M), tile = `${Math.floor(x / TILE_M)}_${Math.floor(y / TILE_M)}`;
    if (!looks.has(`length ${n}`)) looks.set(`length ${n}`, { what: "length", id: String(n), s, cells: [[Math.round(middle.x / 100), Math.round(middle.y / 100)]] });
    const cell: [number, number] = [Math.floor(x / CELL_M), Math.floor(y / CELL_M)], known = looks.get(tile);
    if (known) known.cells.push(cell); else looks.set(tile, { what: "tile", id: tile, s, cells: [cell] });
  }
  return [...looks.values()];
}

async function look({ run, builder }: { run: ServiceRun; builder: WorldBuilder }, looks: Look[], path: string): Promise<Found[]> {
  const nose = run.track.fit[0][1], end = run.calls.at(-1)!.posM + nose, { line } = builder, { points: p, heights: z } = line, found: Found[] = [];
  const make = async (wanted: Wanted, s: number): Promise<Made | null> => {
    try { return await builder.make(wanted); } catch (err) {
      found.push({ path, posM: s - nose, what: `${wanted.what} ${wanted.id} cannot be built: ${err instanceof Error ? err.message : err}` });
      return null;
    }
  };
  const told = (faults: { x: number; y: number; what: string; note?: string }[]) => { for (const f of faults) found.push({ path, posM: line.locate(f.x, f.y, line.indexAt(faultsBy), 200).s - nose, what: f.what, at: [f.x, f.y], note: f.note }); };
  let faultsBy = 0;
  for (const { what, id, s } of looks) {
    faultsBy = s;
    if (what === "length") {
      const n = Number(id), made = await make({ what, id: n }, s);
      if (made?.what === "length") {
        const { stretch, tunnels } = await inside(builder).stretch(Math.floor((n * CHUNK_M) / STRETCH_M)), tracks = new Tracks(stretch.laid), from = n * CHUNK_M, near = stretch.line.indexAt(s), ground = (x: number, y: number) => inside(builder).land.at(x, y), stoodOn = (x: number, y: number, z: number) => (tunnels.vault(x, y, z - 1.6, near, 60) === null ? ground(x, y) : z);
        for (const [what, g, fence] of named(made.parts)) told(tooNear(what, g, made.centre, tracks, fence));
        told([...feet(made.parts, made.centre, tracks, stoodOn), ...arms(stretch, tunnels, 5.5, from, from + CHUNK_M)]);
        for (const plan of railBridges(BRIDGES, stretch, ground, tracks)) told(unheld(plan, "a railway bridge").filter((f) => { const at = line.locate(f.x, f.y, line.indexAt(from), 120).s; return at >= from && at < from + CHUNK_M; }));
      }
      if (made?.what === "length") for (const bore of made.tunnels) if (bore.from >= n * CHUNK_M && bore.from < (n + 1) * CHUNK_M) await make({ what: "tunnel", id: boreId(bore) }, s);
      continue;
    }
    const made = await make({ what, id }, s);
    if (made?.what !== "tile") continue;

    // Ground is left out under our own track and where the way into a tunnel is, and nowhere else.
    const bare = holes(made.ground).map(([c, r]) => ({ x: made.centre.x + c, y: made.centre.y + r })).filter(({ x, y }) => Math.abs(line.locate(x, y).off) > 6), mouths: { x: number; y: number }[] = [];
    if (bare.length > 4) for (let n = Math.floor(s / CHUNK_M) - 3; n <= Math.floor(s / CHUNK_M) + 4; n++) {
      const length = n >= 0 && n * CHUNK_M < line.length ? await builder.make({ what: "length", id: n }) : null;
      if (length?.what === "length") for (const t of length.tunnels) for (const [at, left, right] of [[t.from, t.left[0], t.right[0]], [t.to, t.left.at(-1)!, t.right.at(-1)!]]) { const p = line.at(at), off = (left + right) / 2; mouths.push({ x: p.x + Math.sin(p.heading) * off, y: p.y - Math.cos(p.heading) * off }); }
    }
    const open = bare.filter(({ x, y }) => !mouths.some((m) => Math.hypot(m.x - x, m.y - y) < 60));
    if (open.length > 4) found.push({ path, posM: line.locate(open[0].x, open[0].y).s - nose, what: `there is no ground on ${open.length} m2, ${line.locate(open[0].x, open[0].y).off.toFixed(0)} m to the right` });

    // Round every track there is.
    const [tx, ty] = id.split("_").map(Number), here = [...new Set(builder.pathNear(id).map((i) => Math.floor(line.along[i] / STRETCH_M)))].slice(0, 4), stretches = await Promise.all(here.map((n) => inside(builder).stretch(n))), laid = stretches.flatMap((v) => v.stretch.laid), tracks = new Tracks(laid);
    const bores = [...new Map(stretches.flatMap((v) => v.stretch.tunnels).map((b) => [boreId(b), b])).values()];
    // Ground seen from behind is black: that is meant for whoever looks up through a gap, not for a face beside a tunnel's mouth. What the walls of one hide does not count.
    const turned = backwards(made.ground).map(({ x, y, m2 }) => ({ m2, ...line.locate(made.centre.x + x, made.centre.y + y) })).filter(({ s, off }) => Math.abs(off) < 60 && !bores.some((b) => s > b.from && s < b.to)), m2 = turned.reduce((sum, t) => sum + t.m2, 0);
    if (m2 > 5) found.push({ path, posM: turned.reduce((a, b) => (b.m2 > a.m2 ? b : a)).s - nose, what: `${m2.toFixed(0)} m2 of ground show their black back` });
    // Through a crack in the ground one sees the sky. Where it is cut for a tunnel there are walls.
    const split = cracks(made.ground).map(({ x, y, m }) => ({ m, ...line.locate(made.centre.x + x, made.centre.y + y) })).filter(({ s, off }) => Math.abs(off) < 40 && s > nose - 60 && s < end && !bores.some((b) => s > b.from - 30 && s < b.to + 30)), widest = split.reduce((a, b) => (b.m > a.m ? b : a), { m: 0, s: 0, off: 0 });
    if (split.length > 2) found.push({ path, posM: widest.s - nose, what: `the ground is cracked in ${split.length} places, by up to ${widest.m.toFixed(1)} m`, note: `${widest.off.toFixed(0)} m to the right` });
    if (bores.length) for (const [what, g] of [["ground", made.ground], ["a building", made.houses], ["a wall of stone", made.walls.stone], ["a wall or bridge of concrete", made.walls.plaster]] as const) if (g) {
      const it = within(g, made.centre, line, new Tunnels(line, bores), builder.pathNear(id));
      if (it.places > SOME) found.push({ path, posM: it.s - nose, what: `${what} comes into a tunnel in ${it.places} places`, note: it.note });
    }
    if (laid.length) {
      for (const [what, g, fence] of [["a building", made.houses, false], ["a wall of stone", made.walls.stone, true], ["a wall or bridge of concrete", made.walls.plaster, true], ["steel of a road bridge", made.walls.steel, true]] as const) told(tooNear(what, g, made.centre, tracks, fence));
      const things = inside(builder).land.things((tx + 0.5) * TILE_M, (ty + 0.5) * TILE_M), rails = railsIn(laid), ground = (x: number, y: number) => inside(builder).land.at(x, y);
      if (things?.bridges) for (let i = 0; i < things.bridges.w.length; i++) {
        for (const road of things.besideHung?.(things.roadLine(i)) ?? [things.roadLine(i)]) {
          const plan = planOf(road, things.below(ground, rails, [tx * TILE_M - 60, ty * TILE_M - 60, (tx + 1) * TILE_M + 60, (ty + 1) * TILE_M + 60]), false);
          told(unheld(plan, "a road bridge").filter((f) => Math.floor(f.x / TILE_M) === tx && Math.floor(f.y / TILE_M) === ty && tracks.passing(f.x, f.y, 0, 40).length > 0));
        }
      }
    }

    // Our track in this tile, every metre, by cells of two.
    const rails = new Map<number, number>(), cell = (u: number, v: number) => Math.floor(u / 2) * 1e6 + Math.floor(v / 2);
    for (const i of builder.pathNear(id)) {
      if (line.along[i] < nose - 60 || line.along[i] > end) continue;
      const long = line.along[i + 1] - line.along[i];
      for (let m = 0; m < long; m++) rails.set(cell(p[2 * i] + (m / long) * (p[2 * i + 2] - p[2 * i]), p[2 * i + 1] + (m / long) * (p[2 * i + 3] - p[2 * i + 1])), i + m / long);
    }
    for (const [what, g] of Object.entries({ ground: made.ground, "a building": made.houses, "a road": made.roads, "a wall of stone": made.walls.stone, "a wall or bridge of concrete": made.walls.plaster, "steel of a bridge": made.walls.steel })) {
      let places = 0, high = -Infinity, at = 0;
      if (g) each(g, (gx, gy, gz) => {
        const u = gx + made.centre.x, v = made.centre.y - gz, on = rails.get(cell(u, v));
        if (on === undefined) return;
        const i = Math.floor(on), dx = p[2 * i + 2] - p[2 * i], dy = p[2 * i + 3] - p[2 * i + 1];
        if (Math.abs(((u - p[2 * i]) * dy - (v - p[2 * i + 1]) * dx) / Math.hypot(dx, dy)) > HALF_WIDE) return;
        const above = gy + made.centre.z - (z[i] + (on - i) * (z[i + 1] - z[i]));
        if (above < (what === "a road" ? CROSSES : FROM) || above > TO) return;
        places++; at = line.along[i]; high = Math.max(high, above);
      });
      if (places > SOME) found.push({ path, posM: at - nose, what: `${what} is in the way, up to ${high.toFixed(1)} m above the rail` });
    }
  }
  return found;
}

/**
 * Triangles of ground that show the black they have behind: those that look down, and upright ones that look into the higher
 * ground beside them. Where each is, and how large. A tile's skirts are left out, which only close it to its neighbours.
 */
function backwards(g: BufferGeometry): { x: number; y: number; m2: number }[] {
  const a = g.getAttribute("position").array, index = g.index!.array, out: { x: number; y: number; m2: number }[] = [], top = new Float32Array(TILE_M * TILE_M).fill(NaN), upright: [n: number[], m: number[], m2: number][] = [];
  for (let k = 0; k < index.length; k += 3) {
    const at = [0, 1, 2].map((j) => 3 * index[k + j]), [o, p, q] = at, [ux, uy, uz, vx, vy, vz] = [a[p] - a[o], a[p + 1] - a[o + 1], a[p + 2] - a[o + 2], a[q] - a[o], a[q + 1] - a[o + 1], a[q + 2] - a[o + 2]];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n), middle = [0, 1, 2].map((c) => at.reduce((sum, i) => sum + a[i + c], 0) / 3);
    if (l < 1e-3 || [0, 2].some((c) => at.every((i) => Math.abs(a[i + c]) < 0.05 || Math.abs(Math.abs(a[i + c]) - TILE_M) < 0.05))) continue;
    if (Math.abs(n[1]) < 0.05 * l) { upright.push([n.map((v) => v / l), middle, l / 2]); continue; }
    if (n[1] < 0) out.push({ x: middle[0], y: -middle[2], m2: l / 2 });
    // How high the ground is, metre by metre.
    const [c0, c1] = [Math.min(a[o], a[p], a[q]), Math.max(a[o], a[p], a[q])], [r0, r1] = [Math.min(-a[o + 2], -a[p + 2], -a[q + 2]), Math.max(-a[o + 2], -a[p + 2], -a[q + 2])];
    for (let r = Math.max(0, Math.ceil(r0 - 0.5)); r < Math.min(TILE_M, r1 + 0.5); r++) for (let c = Math.max(0, Math.ceil(c0 - 0.5)); c < Math.min(TILE_M, c1 + 0.5); c++) {
      const dx = c + 0.5 - a[o], dz = -(r + 0.5) - a[o + 2], d = ux * vz - uz * vx, f = (dx * vz - dz * vx) / d, h = (ux * dz - uz * dx) / d;
      if (f >= -1e-3 && h >= -1e-3 && f + h <= 1.001) top[r * TILE_M + c] = Math.max(Number.isNaN(top[r * TILE_M + c]) ? -Infinity : top[r * TILE_M + c], a[o + 1] + f * uy + h * vy);
    }
  }
  const high = (x: number, y: number) => top[Math.floor(y) * TILE_M + Math.floor(x)];
  for (const [n, m, m2] of upright) { const before = high(m[0] + 1.3 * n[0], -(m[2] + 1.3 * n[2])), behind = high(m[0] - 1.3 * n[0], -(m[2] - 1.3 * n[2])); if (before > behind + 0.6) out.push({ x: m[0], y: -m[2], m2 }); }
  return out;
}

/** Corners of ground that lie on the edge of another piece of it, but higher or lower: where, and by how much (m). */
function cracks(g: BufferGeometry): { x: number; y: number; m: number }[] {
  const a = g.getAttribute("position").array, index = g.index!.array, edges = new Map<string, { n: number; p: number; q: number }>(), key = (k: number) => [0, 1, 2].map((c) => Math.round(a[k + c] * 50)).join(" "), cells = new Map<string, Set<number>>(), WIDE_M = 5, cell = (v: number) => Math.floor(v / WIDE_M);
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) { const p = 3 * index[i + k], q = 3 * index[i + ((k + 1) % 3)], id = [key(p), key(q)].sort().join("|"), e = edges.get(id); if (e) e.n++; else edges.set(id, { n: 1, p, q }); }
  // A face that stands upright there closes it.
  const upright = new Set<string>(), plan = (k: number) => `${Math.round(a[k] * 20)} ${Math.round(a[k + 2] * 20)}`;
  for (let i = 0; i < index.length; i += 3) { const [o, p, q] = [3 * index[i], 3 * index[i + 1], 3 * index[i + 2]]; if (Math.abs((a[p] - a[o]) * (a[q + 2] - a[o + 2]) - (a[q] - a[o]) * (a[p + 2] - a[o + 2])) < 0.01 && Math.max(a[o + 1], a[p + 1], a[q + 1]) - Math.min(a[o + 1], a[p + 1], a[q + 1]) > 0.25) for (const k of [o, p, q]) upright.add(plan(k)); }
  const rim = (k: number) => [a[k], a[k + 2]].some((v) => Math.abs(v) < 0.05 || Math.abs(Math.abs(v) - TILE_M) < 0.05), free = [...edges.values()].filter(({ n, p, q }) => n === 1 && Math.hypot(a[p] - a[q], a[p + 2] - a[q + 2]) > 0.05), out: { x: number; y: number; m: number }[] = [];
  for (const { p, q } of free) for (const k of [p, q]) if (!rim(k) && !upright.has(plan(k))) { const id = `${cell(a[k])} ${cell(a[k + 2])}`; if (!cells.has(id)) cells.set(id, new Set()); cells.get(id)!.add(k); }
  for (const { p, q } of free) for (let i = cell(Math.min(a[p], a[q])); i <= cell(Math.max(a[p], a[q])); i++) for (let j = cell(Math.min(a[p + 2], a[q + 2])); j <= cell(Math.max(a[p + 2], a[q + 2])); j++) for (const k of cells.get(`${i} ${j}`) ?? []) {
    const [dx, dz] = [a[q] - a[p], a[q + 2] - a[p + 2]], f = ((a[k] - a[p]) * dx + (a[k + 2] - a[p + 2]) * dz) / (dx * dx + dz * dz), m = Math.abs(a[k + 1] - a[p + 1] - f * (a[q + 1] - a[p + 1]));
    if (f > 0.02 && f < 0.98 && m > 0.25 && m < 4 && Math.hypot(a[p] + f * dx - a[k], a[p + 2] + f * dz - a[k + 2]) < 0.02) out.push({ x: a[k], y: -a[k + 2], m });
  }
  return out;
}

/** Places in a tile, a metre apart, with no ground over or under them. */
function holes(g: BufferGeometry): [x: number, y: number][] {
  const a = g.getAttribute("position").array, index = g.index!.array, covered = new Uint8Array(TILE_M * TILE_M), out: [number, number][] = [];
  for (let k = 0; k < index.length; k += 3) {
    const [x0, y0, x1, y1, x2, y2] = [0, 1, 2].flatMap((j) => [a[3 * index[k + j]], -a[3 * index[k + j] + 2]]), twice = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(twice) < 1e-3) continue;
    const [c0, r0] = [Math.min(x0, x1, x2), Math.min(y0, y1, y2)].map((v) => Math.max(0, Math.floor(v - 0.5))), [c1, r1] = [Math.max(x0, x1, x2), Math.max(y0, y1, y2)].map((v) => Math.min(TILE_M, v + 0.5));
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
      const x = c + 0.5 - x0, y = r + 0.5 - y0, u = (x * (y2 - y0) - (x2 - x0) * y) / twice, v = ((x1 - x0) * y - x * (y1 - y0)) / twice;
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) covered[r * TILE_M + c] = 1;
    }
  }
  for (let r = 1; r < TILE_M - 1; r++) for (let c = 1; c < TILE_M - 1; c++) if (!covered[r * TILE_M + c]) out.push([c + 0.5, r + 0.5]);
  return out;
}

/** Of a surface, what is inside a tunnel, from its floor to its vault: how many places, and where the furthest in is. */
function within(g: BufferGeometry, centre: { x: number; y: number; z: number }, line: Alignment, tunnels: Tunnels, near: number[]): { places: number; s: number; note: string } {
  const WIDE_M = 20, cells = new Map<string, number>(), key = (x: number, y: number) => `${Math.floor(x / WIDE_M)} ${Math.floor(y / WIDE_M)}`, { points: p } = line;
  for (const i of near) for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) if (tunnels.bores.some((b) => line.along[i] > b.from - 20 && line.along[i] < b.to + 20)) cells.set(key(p[2 * i] + u * WIDE_M, p[2 * i + 1] + v * WIDE_M), i);
  let places = 0, most = 0, at = 0, note = "";
  each(g, (gx, gy, gz) => {
    const x = gx + centre.x, y = centre.y - gz, i = cells.get(key(x, y));
    if (i === undefined) return;
    const { s, off } = line.locate(x, y, i, 14);
    for (const b of tunnels.bores) {
      if (s < b.from + 0.5 || s > b.to - 0.5) continue;
      const a = tunnels.across(b, s), up = gy + centre.z - a.z, room = Math.min(off - a.left, a.right - off, up + 0.7, Tunnels.ceiling(b.kind, a, off) - up);
      if (room < 0.2) continue;
      places++;
      if (room > most) { most = room; at = s; note = `${b.kind} from ${b.from.toFixed(0)}, ${off.toFixed(1)} m to the right, ${up.toFixed(1)} m up`; }
    }
  });
  return { places, s: at, note };
}

/** Places all over every triangle, FINE or closer. */
function each(g: BufferGeometry, see: (x: number, y: number, z: number) => void): void {
  const a = g.getAttribute("position").array, index = g.index!.array;
  for (let t = 0; t < index.length; t += 3) {
    const [o, p, q] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]];
    const [ux, uy, uz, vx, vy, vz] = [a[p] - a[o], a[p + 1] - a[o + 1], a[p + 2] - a[o + 2], a[q] - a[o], a[q + 1] - a[o + 1], a[q + 2] - a[o + 2]];
    const n = Math.min(40, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / FINE));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) see(a[o] + (i / n) * ux + (j / n) * vx, a[o + 1] + (i / n) * uy + (j / n) * vy, a[o + 2] + (i / n) * uz + (j / n) * vz);
  }
}

if (process.send) {
  const sources: ServiceSources<TrainProfile> = {
    timetable: readJson("timetable/timetable.json"), index: readJson("network/index.json"), paths: readJson("network/paths.json"),
    piece: async (id) => readJson(`network/pieces/${id}.json`), unit: async (id) => YAML.parse(fs.readFileSync(path.join(ROOT, "trains", id, "profile.yaml"), "utf8")),
  };
  process.on("message", async ({ path, run, looks }: Job) => {
    const runs = await along(sources, path);
    process.send!((looks ? { path, run, found: await look(runs[run], looks, path) } : { path, run, runs: runs.length, looks: wanted(runs[run]) }) satisfies Done);
  });
} else {
  for (const needed of ["scenery/index.json", "timetable/timetable.json"]) if (!fs.existsSync(path.join(HOME, needed))) throw new Error(`no ${needed}: see README.md`);
  const all = pathsInUse(readJson("network/paths.json"), readJson("timetable/timetable.json")), length = (id: string) => all.find((p) => p.id === id)!.runs.reduce((n, r) => n + r.lengthM, 0);
  const ids = (only.length ? only : all.map((p) => p.id)).sort((a, b) => length(b) - length(a)), began = performance.now();
  const children = Array.from({ length: PROCESSES }, () => fork(import.meta.filename, process.argv.slice(2)));
  /** Hands the jobs out, the first ones first, to whichever process is free. */
  const share = (jobs: Job[], done: (it: Done, job: Job) => Job[] | void) => Promise.all(children.map((child) => new Promise<void>((ended, broken) => {
    const next = () => {
      const job = jobs.shift();
      if (!job) { child.removeAllListeners(); ended(); return; }
      child.once("message", (it: Done) => { jobs.unshift(...(done(it, job) ?? [])); next(); });
      child.send(job);
    };
    child.once("exit", (code) => broken(new Error(`a process ended with code ${code}`)));
    next();
  })));

  const ways = new Map<string, Look[]>(), name = ({ path, run }: Way) => `${path} ${run}`;
  console.log(`finding what there is to build along ${ids.length} paths, on ${PROCESSES} processes`);
  await share(ids.map((path) => ({ path, run: 0 })), ({ path, run, runs, looks }) => {
    ways.set(name({ path, run }), looks!);
    return run + 1 < runs! ? [{ path, run: run + 1 }] : [];
  });
  // What two paths share is looked at once, on the longer of them: a tile again only for other track through it, some way from what was looked at.
  const seen = new Set<string>(), jobs: Job[] = [], count = { length: 0, tile: 0 };
  for (const path of ids) for (let run = 0; ways.has(name({ path, run })); run++) {
    const looks = ways.get(name({ path, run }))!.filter(({ what, id, cells }) => {
      const name = ([i, j]: [number, number]) => (what === "length" ? `${i} ${j}` : `${id} ${i} ${j}`), beside = what === "length" ? [0] : [-1, 0, 1], fresh = cells.filter((c) => !seen.has(name(c))).length >= Math.min(what === "length" ? 1 : OTHER_CELLS, cells.length);
      if (!fresh) return false;
      for (const [i, j] of cells) for (const a of beside) for (const b of beside) seen.add(name([i + a, j + b]));
      count[what]++;
      return true;
    });
    for (let i = 0; i < looks.length; i += AT_ONCE) jobs.push({ path, run, looks: looks.slice(i, i + AT_ONCE) });
  }
  const total = count.length + count.tile, found: Found[] = [], places = new Set<string>(), kinds = new Map<string, number>(), kindOf = (what: string) => what.replace(/[\d.-]+/g, "n"), minutes = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
  let made = 0;
  const tell = () => { const took = performance.now() - began; console.log(`${minutes(took)}  ${Math.floor((100 * made) / total)} %, ${made} of ${total} built${made ? `, about ${minutes((took / made) * (total - made))} to go` : ""}`); };
  tell();
  const telling = setInterval(tell, 15_000);
  await share(jobs, (it, job) => {
    made += job.looks!.length;
    for (const f of it.found!) {
      // Two paths can pass one place on tracks of their own.
      const place = f.at && `${f.what} ${Math.round(f.at[0] / 12)} ${Math.round(f.at[1] / 12)}`;
      if (place && places.has(place)) continue;
      if (place) places.add(place);
      found.push(f); kinds.set(kindOf(f.what), (kinds.get(kindOf(f.what)) ?? 0) + 1);
      console.log(`${f.path}, ${(f.posM / 1000).toFixed(2)} km: ${f.what}${f.note ? `, ${f.note}` : ""}${f.at ? `, at ${f.at.map(Math.round).join()}` : ""}`);
    }
  });
  clearInterval(telling);
  for (const child of children) child.disconnect();
  console.log(`${ids.length} paths, ${count.length} lengths of ${CHUNK_M} m and ${count.tile} tiles built in ${minutes(performance.now() - began)}: ${found.length ? `${found.length} things found` : "nothing in the way"}`);
  for (const [what, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(6)}  ${what}`);
  process.exitCode = found.length ? 1 : 0;
}
