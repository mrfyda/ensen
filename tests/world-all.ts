// ─────────────────────────────────────────────────────────────────────────
//  pnpm world:all — builds the world along every train path in CP's timetable, and
//  looks for anything in a train's way: ground over the rails, a house, a wall, the end
//  of a bridge. Also finds whatever cannot be built at all.
//
//    pnpm world:all                      every path, on 3 processes
//    pnpm world:all beja-evora ...       only these paths, by their id in network/paths.json
//
//  Track that two paths share is looked at once by each process. Needs scenery/ and
//  timetable/, neither of which is committed. No browser: colours, plants and light are
//  not looked at.
// ─────────────────────────────────────────────────────────────────────────

import { fork } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { timetabledService } from "../src/content/timetabled-service.ts";
import { runTrack } from "../src/route/near-track.ts";
import { boreId, TILE_M, WorldBuilder } from "../src/route/world-builder.ts";
import { CHUNK_M } from "../src/route/world-parts.ts";

import type { BufferGeometry } from "three";
import type { ServiceRun, ServiceSources } from "../src/content/timetabled-service.ts";
import type { Made, Wanted } from "../src/route/world-builder.ts";
import type { TrainProfile } from "../schemas/types.js";

const ROOT = path.join(import.meta.dirname, "..");
const PROCESSES = 3;
/** What a train takes up: metres either side of the middle of its track, and from just over the rail to under the wires. */
const HALF_WIDE = 1.65, FROM = -0.15, TO = 4.3;
/** How closely a surface is looked at (m), and how many places have to be in the way before it counts: fewer is a corner. */
const FINE = 1.2, SOME = 10;

const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));

interface Found { path: string; posM: number; what: string }
interface Result { path: string; found: Found[]; lengths: number; tiles: number }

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

const seen = new Set<string>();

async function look(sources: ServiceSources<TrainProfile>, id: string): Promise<Result> {
  const tt = sources.timetable, stops = sources.paths.paths.find((p) => p.id === id)!.runs.flatMap((r, i) => r.calls.slice(i && 1)).map((c) => c.stop).join();
  const pattern = tt.patterns.findIndex((p) => p.stations.map((s) => tt.stations[s].id).join() === stops), trip = tt.trips.find((t) => tt.timings[t.timing].pattern === pattern)!;
  const date = new Date(Date.parse(tt.feed.from) + tt.calendars[trip.calendar].indexOf("1") * 86_400_000).toISOString().slice(0, 10), result: Result = { path: id, found: [], lengths: 0, tiles: 0 };
  for (const run of (await timetabledService(sources, trip.number, date))!.runs) await lookAlong(sources, run, result);
  return result;
}

async function lookAlong(sources: ServiceSources<TrainProfile>, run: ServiceRun, result: Result): Promise<void> {
  const track = runTrack(run), nose = track.fit[0][1], end = run.calls.at(-1)!.posM + nose;
  const builder = new WorldBuilder({
    index: sources.index, piece: sources.piece, scenery: readJson("scenery/index.json"), ground: async (q) => square(`scenery/ground/${q}.json`), things: async (q) => square(`scenery/things/${q}.json`),
  }, { track, names: {}, sleeperSpacingM: 0.6, wireM: 5.5 }, null), { line } = builder, { points: p, heights: z } = line;
  const once = (key: string) => !seen.has(key) && !!seen.add(key);
  const make = async (wanted: Wanted, s: number): Promise<Made | null> => {
    try { return await builder.make(wanted); } catch (err) {
      result.found.push({ path: result.path, posM: s - nose, what: `${wanted.what} ${wanted.id} cannot be built: ${err instanceof Error ? err.message : err}` });
      return null;
    }
  };
  for (let s = Math.max(0, nose - 100); s < end + 200; s += 50) {
    const { x, y } = line.at(s), n = Math.floor(s / CHUNK_M), middle = line.at((n + 0.5) * CHUNK_M);
    if (once(`length ${Math.round(middle.x / 100)} ${Math.round(middle.y / 100)}`)) {
      const made = await make({ what: "length", id: n }, s);
      result.lengths++;
      if (made?.what === "length") for (const bore of made.tunnels) if (bore.from >= n * CHUNK_M && bore.from < (n + 1) * CHUNK_M) await make({ what: "tunnel", id: boreId(bore) }, s);
    }
    const id = `${Math.floor(x / TILE_M)}_${Math.floor(y / TILE_M)}`;
    if (!once(`tile ${id}`)) continue;
    const made = await make({ what: "tile", id }, s);
    result.tiles++;
    if (made?.what !== "tile") continue;

    // Our track in this tile, every metre, by cells of two.
    const rails = new Map<number, number>(), cell = (u: number, v: number) => Math.floor(u / 2) * 1e6 + Math.floor(v / 2);
    for (const i of builder.pathNear(id)) {
      if (line.along[i] < nose - 60 || line.along[i] > end) continue;
      const long = line.along[i + 1] - line.along[i];
      for (let m = 0; m < long; m++) rails.set(cell(p[2 * i] + (m / long) * (p[2 * i + 2] - p[2 * i]), p[2 * i + 1] + (m / long) * (p[2 * i + 3] - p[2 * i + 1])), i + m / long);
    }
    for (const [what, g] of Object.entries({ ground: made.ground, "a building": made.walls, "a roof": made.roofs, "a wall or a road bridge": made.spans })) {
      let places = 0, high = -Infinity, at = 0;
      if (g) each(g, (gx, gy, gz) => {
        const u = gx + made.centre.x, v = made.centre.y - gz, on = rails.get(cell(u, v));
        if (on === undefined) return;
        const i = Math.floor(on), dx = p[2 * i + 2] - p[2 * i], dy = p[2 * i + 3] - p[2 * i + 1];
        if (Math.abs(((u - p[2 * i]) * dy - (v - p[2 * i + 1]) * dx) / Math.hypot(dx, dy)) > HALF_WIDE) return;
        const above = gy + made.centre.z - (z[i] + (on - i) * (z[i + 1] - z[i]));
        if (above < FROM || above > TO) return;
        places++; at = line.along[i]; high = Math.max(high, above);
      });
      if (places > SOME) result.found.push({ path: result.path, posM: at - nose, what: `${what} is in the way, up to ${high.toFixed(1)} m above the rail` });
    }
  }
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
  process.on("message", async (id: string) => process.send!(await look(sources, id)));
  process.send(null);
} else {
  for (const needed of ["scenery/index.json", "timetable/timetable.json"]) if (!fs.existsSync(path.join(ROOT, needed))) throw new Error(`no ${needed}: see README.md for how it is made`);
  const { paths } = readJson("network/paths.json") as ServiceSources<TrainProfile>["paths"], only = process.argv.slice(2), length = (id: string) => paths.find((p) => p.id === id)!.runs.reduce((n, r) => n + r.lengthM, 0);
  const queue = (only.length ? only : paths.map((p) => p.id)).sort((a, b) => length(b) - length(a)), of = queue.length, results: Result[] = [];
  await Promise.all(Array.from({ length: Math.min(PROCESSES, of) }, () => new Promise<void>((done, broken) => {
    const child = fork(import.meta.filename);
    child.on("message", (r: Result | null) => {
      if (r) {
        results.push(r);
        for (const f of r.found) console.log(`${f.path}, ${(f.posM / 1000).toFixed(2)} km: ${f.what}`);
      }
      const next = queue.shift();
      if (next) child.send(next); else child.disconnect();
    });
    child.on("exit", (code) => (code ? broken(new Error(`a process ended with code ${code}`)) : done()));
  })));
  const bad = results.flatMap((r) => r.found);
  console.log(`${of} paths, ${results.reduce((n, r) => n + r.lengths, 0)} lengths of ${CHUNK_M} m and ${results.reduce((n, r) => n + r.tiles, 0)} tiles built: ${bad.length ? `${bad.length} places to look at` : "nothing in the way of a train"}`);
  process.exitCode = bad.length ? 1 : 0;
}
