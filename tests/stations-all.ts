// ─────────────────────────────────────────────────────────────────────────
//  pnpm stations:all — looks at every station where a train of CP's timetable stops, on
//  every track that one stops at, for what cannot be so: a train with no platform at its
//  doors or one on another side than the doors and the walk to the cab look for it, a platform
//  in the way of a train, at the wrong height or drawn beside its outline, a roof over it with no
//  columns or with some that stand beside it, furniture off it, and track that hangs in the air.
//
//    pnpm stations:all [name …]      every station, or those whose name has this in it
//    --list                          every fault, not only how many there are of each kind
//    --plans                         the corners of every platform and roof, in metres along the line and to its right
//    --root DIR                      of another copy of the game, to compare two versions
//
//  Needs scenery/ and timetable/. No browser: what it looks like is not looked at.
// ─────────────────────────────────────────────────────────────────────────

import { fork } from "node:child_process";
import fs from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { Group, Mesh, Object3D } from "three";
import YAML from "yaml";

import { pathsInUse } from "./sources.ts";

import type { Vector2 } from "three";

const { values: o, positionals: only } = parseArgs({ allowPositionals: true, options: { list: { type: "boolean", default: false }, plans: { type: "boolean", default: false }, root: { type: "string", default: path.join(import.meta.dirname, "..") } } });
const load = (file: string) => import(path.join(o.root, "src", file)), readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(o.root, file), "utf8"));
/** How far either side of a stop is looked at (m). */
const ROUND_M = 260, TILE_M = 625;
interface Stop { path: string; call: number; name: string }
interface Fault { station: string; kind: string; where: string }

type P2 = [number, number];
const pairs = (p: number[]) => Array.from({ length: p.length / 2 }, (_, i): P2 => [p[2 * i], p[2 * i + 1]]);
function holds(p: P2[], [x, y]: P2): boolean {
  let within = false;
  p.forEach(([ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within; });
  return within;
}
/** Metres from a place to a line, and which part of it is nearest. */
function toLine([x, y]: P2, p: P2[]): { d: number; i: number } {
  let best = { d: Infinity, i: 0 };
  for (let i = 0; i + 1 < p.length; i++) {
    const [[ax, ay], [bx, by]] = [p[i], p[i + 1]], dx = bx - ax, dy = by - ay, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + f * dx - x, ay + f * dy - y);
    if (d < best.d) best = { d, i };
  }
  return best;
}
const nearRing = (q: P2, p: P2[]) => (holds(p, q) ? 0 : toLine(q, [...p, p[0]]).d);

/** Everything about one stop, on the track that a path stops at. */
async function look(stop: Stop, kit: any): Promise<Fault[]> {
  const { builder: b, run, nose } = await kit.along(stop.path), call = run.calls[stop.call], end = call.posM + nose, faults: Fault[] = [], line = b.line;
  const say = (kind: string, where: string) => { faults.push({ station: stop.name, kind, where }); };
  const from = Math.max(5, end - ROUND_M), to = Math.min(line.length - 5, end + 60), parts = await Promise.all([...new Set([from, end, to].map((s) => Math.floor(s / 2000)))].map((k) => b.stretch(k)));
  await b.land.along(line, from, to);
  const here = line.at(end - 40), close = (x: number, y: number) => Math.hypot(x - here.x, y - here.y) < ROUND_M;
  const platforms = [...new Map(parts.flatMap((p: any) => p.stretch.platforms).map((p: any) => [p.outline.join(), p])).values()].filter((p: any) => pairs(p.outline).some(([x, y]) => close(x, y))) as { outline: number[]; z: number[]; edges: { points: number[]; z: number[] }[] }[];
  const rings = platforms.map((p) => pairs(p.outline)), tracks: { p: P2[]; z: number[]; main: boolean; own: boolean }[] = parts.flatMap(({ stretch }: any) => {
    const own = { own: true, main: true, points: line.points.slice(2 * line.indexAt(from), 2 * line.indexAt(to) + 2), z: line.heights.slice(line.indexAt(from), line.indexAt(to) + 1) };
    return [own, ...stretch.tracks].map(({ points, z, main, own }: any) => ({ p: pairs(points), z, main, own: !!own })).filter((t) => t.p.length > 1 && t.p.some(([x, y]: P2) => close(x, y)));
  });

  // At the doors of the train, every ten metres of it.
  let doors = 0, without = 0;
  for (let s = end - 4; s > Math.max(6, end - Math.min(150, kit.lengthOf(stop.path))); s -= 10) { const p = line.at(s); doors++; if (!platforms.some((q) => q.edges.some((e) => toLine([p.x, p.y], pairs(e.points)).d < 1.95))) without++; }
  if (without > 0.7 * doors) say("no platform at the doors of a train", `${without} of ${doors} places, nearest ${Math.min(...rings.map((r) => nearRing([line.at(end - 30).x, line.at(end - 30).y], r))).toFixed(1)} m`);

  for (const [k, { outline, z, edges }] of platforms.entries()) {
    // As it is drawn: every triangle of what one walks on has to lie in its outline.
    const centre = { x: outline[0], y: outline[1], z: z[0] }, drawn = kit.platformParts(platforms[k], platforms, line, false, centre).filter((p: any) => p.surface === "cement").flatMap((p: any) => Array.from(p.geometry.getAttribute("position").array as Float32Array));
    let astray = 0;
    for (let i = 0; i < drawn.length; i += 9) { const [x, y] = [0, 2].map((a) => (drawn[i + a] + drawn[i + 3 + a] + drawn[i + 6 + a]) / 3), wide = Math.max(...[0, 3, 6].map((a) => Math.hypot(drawn[i + a] - drawn[i + ((a + 3) % 9)], drawn[i + a + 2] - drawn[i + ((a + 3) % 9) + 2]))); if (wide > 1 && nearRing([centre.x + x, centre.y - y], rings[k]) > 0.5) astray++; }
    if (astray) say("a piece of platform drawn beside its outline", `${astray} triangles`);
    const at = pairs(outline).map(([x, y]) => line.locate(x, y)).reduce((m, a, _, all) => m + a.s / all.length, 0) - nose;
    // Past its buffers a track may end under the platform that goes round them.
    const [through, on] = tracks.map((t): [number, string] => [t.p.reduce((m, q, i) => m + (i && close(...q) && holds(rings[k], q) && z.some((v) => Math.abs(v - t.z[i]) < 2) ? Math.hypot(q[0] - t.p[i - 1][0], q[1] - t.p[i - 1][1]) : 0), 0), t.own ? "of ours" : t.main ? "of a main track" : "of a siding"]).reduce((a, b) => (b[0] > a[0] ? b : a), [0, ""]);
    if (through > 12) say("a track runs through a platform", `${at.toFixed(0)} m, ${through.toFixed(0)} m ${on}`);
    const wrong = edges.filter((e) => { const m = e.points.length >> 2, q: P2 = [e.points[2 * m], e.points[2 * m + 1]], by = tracks.map((t) => ({ t, ...toLine(q, t.p) })).sort((a, c) => a.d - c.d)[0], up = by ? e.z[m] - by.t.z[by.i] : 0.6; return by && by.d < 2.2 && (up < 0.2 || up > 1.3); });
    if (wrong.length) say("a platform at the wrong height", `${at.toFixed(0)} m`);
    for (const [j, other] of rings.entries()) if (j !== k) { const within = edges.flatMap((e) => pairs(e.points)).filter((q) => holds(other, q) && toLine(q, [...other, other[0]]).d > 0.5).length; if (within > 2) say("the edge of a platform inside another", `${at.toFixed(0)} m, ${4 * within} m of it`); }
  }

  // The tiles as they are built, and what is put up in them.
  const tiles = new Set<string>();
  for (const r of rings) for (const [x, y] of r) if (close(x, y)) tiles.add(`${Math.floor(x / TILE_M)}_${Math.floor(y / TILE_M)}`);
  const roofs: { outline: P2[]; base: number; columns: { x: number; y: number; foot: number }[]; onPosts: boolean; kind: string }[] = [];
  const ground = new Group(), put = (at: { x: number; y: number; z: number }, all: any[]) => { for (const g of all) if (g) { const it = Object.assign(new Mesh(g), { name: kit.PLATFORM }); it.position.set(at.x - here.x, at.z - here.z, here.y - at.y); ground.add(it); } };
  for (const id of tiles) { kit.seen.length = 0; const made = await b.make({ what: "tile", id }); for (const h of kit.seen) roofs.push({ ...h, outline: h.outline.map((v: Vector2): P2 => [v.x + made.centre.x, v.y + made.centre.y]), base: h.base + made.centre.z, columns: h.columns.map((c: any) => ({ x: c.x + made.centre.x, y: c.y + made.centre.y, foot: c.foot + made.centre.z })) }); }
  // What the doors and the walk to the cab take for a platform, by what is drawn there.
  const trainM = Math.min(end - 6, kit.lengthOf(stop.path)), cars = Array.from({ length: Math.ceil(trainM / 20) }, (_, i) => { const p = line.at(end - ((i + 0.5) * trainM) / Math.ceil(trainM / 20)), on = new Object3D(); on.position.set(p.x - here.x, p.z - here.z, here.y - p.y); on.rotation.y = p.heading; return { p, on, x: 0 }; });
  // A platform is filed where its outline begins.
  for (let id = Math.max(0, Math.floor((end - trainM) / kit.CHUNK_M) - 2); id <= Math.floor(Math.min(line.length - 1, end) / kit.CHUNK_M) + 2; id++) { const made = await b.make({ what: "length", id }); put(made.centre, made.parts.filter((p: any) => ["paving", "cement", "edge"].includes(p.surface)).map((p: any) => p.geometry)); }
  const beside = (side: 1 | -1) => cars.filter(({ p }) => rings.some((r) => nearRing([p.x + side * 2.1 * Math.sin(p.heading), p.y - side * 2.1 * Math.cos(p.heading)], r) < 0.05)).length;
  const drawn = { right: beside(1), left: beside(-1) }, taken: typeof drawn = kit.platformsBeside(cars, ground);
  if ((taken.right && !drawn.right) || (taken.left && !drawn.left) || (!taken.right && !taken.left && drawn.right + drawn.left)) say("a platform that is not where it is looked for", `taken for ${taken.right ? "right" : ""} ${taken.left ? "left" : ""}, drawn by ${drawn.right} of ${cars.length} places on the right and ${drawn.left} on the left`);
  if (o.plans) {
    const say = (q: P2[]) => q.map(([x, y]) => { const at = line.locate(x, y); return `${(at.s - nose).toFixed(0)}/${at.off.toFixed(1)}`; }).join(" ").slice(0, 160);
    for (const r of roofs) if (r.onPosts) console.log("roof", r.base.toFixed(1), say(r.outline), "| columns", say(r.columns.map((c): P2 => [c.x, c.y])));
    for (const [k, r] of rings.entries()) console.log("platform", platforms[k].z[0].toFixed(1), say(r.filter((_, i) => i % 4 === 0)));
  }
  const top_ = (k: number) => (k < 0 ? Infinity : platforms[k].z[0]);
  for (const r of roofs) {
    const middle = r.outline.reduce(([x, y], q): P2 => [x + q[0] / r.outline.length, y + q[1] / r.outline.length], [0, 0] as P2), on = rings.findIndex((ring) => r.outline.some((q) => nearRing(q, ring) < 0.5) || holds(ring, middle) || holds(r.outline, ring[0])), where = `${(line.locate(...middle).s - nose).toFixed(0)} m, ${line.locate(...middle).off.toFixed(0)} m to the right`;
    if (!close(...middle)) continue;
    if (!r.onPosts) { const inside = platforms.flatMap((p) => p.edges).reduce((n, e) => n + pairs(e.points).filter((q) => holds(r.outline, q)).length, 0); if (inside > 1 && r.base < top_(on) + 2) say("a building stands on the edge of a platform", `${where}, ${4 * inside} m`); continue; }
    if (on < 0) continue;
    if (!r.columns.length) say("a roof with no columns", where);
    const topAt = (k: number, q: P2) => platforms[k].z[rings[k].reduce((best, v, i) => (Math.hypot(v[0] - q[0], v[1] - q[1]) < Math.hypot(rings[k][best][0] - q[0], rings[k][best][1] - q[1]) ? i : best), 0)], top = topAt(on, middle), off = r.columns.filter((c) => !rings.some((ring) => nearRing([c.x, c.y], ring) < 0.05)).length, short = r.columns.filter((c) => { const at = rings.flatMap((ring, k) => (holds(ring, [c.x, c.y]) ? [topAt(k, [c.x, c.y])] : [])); return at.length && c.foot > Math.max(...at) + 0.1; }).length;
    if (r.columns.length && off === r.columns.length) say("a roof whose columns all stand beside the platform", where);
    if (short) say("a column that ends above the platform", where);
    if (r.base < top + 2.1 && r.kind !== "station") say("a roof too low to stand under", `${where}, ${(r.base - top).toFixed(1)} m`);
  }
  // Under track in the open that lies on no bridge.
  let hangs = 0;
  for (const { stretch } of parts) {
    const rails = kit.railsIn ? kit.railsIn(stretch.laid) : null, decks = stretch.bridges.flatMap((d: any) => pairs(d.points));
    for (const t of stretch.laid) if (t.open && close(t.x, t.y) && !decks.some(([x, y]: P2) => Math.hypot(x - t.x, y - t.y) < 9)) {
      const own = b.land.at(t.x, t.y), ground = kit.settledBy ? kit.settledBy(rails, t.x, t.y, own) : Math.min(own, kit.ceiling(stretch.laid, t.x, t.y));
      if (ground < t.z - 0.85 - 1.2) hangs++;
    }
  }
  if (hangs > 3) say("track that hangs in the air", `${5 * hangs} m`);
  return faults;
}

async function process_(): Promise<void> {
  const [{ timetabledService }, { runTrack }, { WorldBuilder, ...world }, { Houses, onPosts }, { settledBy }, { platformParts }, { platformsBeside, PLATFORM }, { CHUNK_M }] = await Promise.all([load("content/timetabled-service.ts"), load("route/near-track.ts"), load("route/world-builder.ts"), load("route/houses.ts"), load("route/land-mesh.ts"), load("route/platform-forms.ts"), load("unit-models/doors.ts"), load("route/world-parts.ts")]);
  const files = new Map<string, unknown>(), square = async (file: string) => { let d = files.get(file); if (!d) { files.set(file, d = readJson(file)); for (const old of files.keys()) if (files.size > 12) files.delete(old); } return d; };
  const sources = { timetable: readJson("timetable/timetable.json"), index: readJson("network/index.json"), paths: readJson("network/paths.json"), piece: async (id: string) => readJson(`network/pieces/${id}.json`), unit: async (id: string) => YAML.parse(fs.readFileSync(path.join(o.root, "trains", id, "profile.yaml"), "utf8")) };
  const seen: any[] = [], { add, posts, post } = Houses.prototype;
  Houses.prototype.add = function (h: any) { seen.push({ outline: h.outline, base: h.lifted ? h.base : h.base, kind: h.kind, onPosts: onPosts(h), columns: [] }); return add.call(this, h); };
  Houses.prototype.posts = function (h: any, ...more: any[]) { this.__of = seen.findLast((v) => v.outline === h.outline); return posts.call(this, h, ...more); };
  Houses.prototype.post = function (at: Vector2, low: number, high: number, ...more: any[]) { this.__of?.columns.push({ x: at.x, y: at.y, foot: low }); return post.call(this, at, low, high, ...more); };
  const lengths = new Map<string, number>(), known = new Map<string, Promise<unknown>>();
  const along = (id: string) => {
    let it = known.get(id);
    if (!it) known.set(id, it = (async () => {
      const tt = sources.timetable, stops = sources.paths.paths.find((p: any) => p.id === id).runs.flatMap((r: any, i: number) => r.calls.slice(i && 1)).map((c: any) => c.stop).join();
      const pattern = tt.patterns.findIndex((p: any) => p.stations.map((s: number) => tt.stations[s].id).join() === stops), trip = tt.trips.find((t: any) => tt.timings[t.timing].pattern === pattern);
      const service = await timetabledService(sources, trip.number, new Date(Date.parse(tt.feed.from) + tt.calendars[trip.calendar].indexOf("1") * 86_400_000).toISOString().slice(0, 10)), run = service.runs[0];
      lengths.set(id, service.lengthM);
      return { run, nose: run.track.fit[0][1], builder: new WorldBuilder({ index: sources.index, piece: sources.piece, scenery: readJson("scenery/index.json"), ground: (q: string) => square(`scenery/ground/${q}.json`), things: (q: string) => square(`scenery/things/${q}.json`) }, { track: runTrack(run), names: {}, sleeperSpacingM: 0.6, wireM: 5.5 }, null) };
    })());
    return it;
  };
  const ceiling = (laid: any[], x: number, y: number) => laid.reduce((m, t) => (t.open && Math.abs(t.x - x) < 24 && Math.abs(t.y - y) < 24 ? Math.min(m, t.z - 0.85 + Math.max(0, Math.sqrt(Math.max(0, (t.x - x) ** 2 + (t.y - y) ** 2 - 6)) - 5.5) * 1.5) : m), Infinity);
  const kit = { along, seen, ceiling, railsIn: world.railsIn, settledBy, platformParts, platformsBeside, PLATFORM, CHUNK_M, lengthOf: (id: string) => lengths.get(id)! };
  process.on("message", async (stop: Stop) => { process.send!(await look(stop, kit).catch((e: Error) => [{ station: stop.name, kind: "cannot be looked at", where: e.message.slice(0, 120) }])); });
  process.send!(null);
}

if (process.send) await process_();
else {
  const paths = pathsInUse(readJson("network/paths.json"), readJson("timetable/timetable.json")), names = new Map(readJson("network/index.json").stops.map((s: any) => [s.id, s.name])), seen = new Set<string>(), stops: Stop[] = [], length = (p: any) => p.runs[0].lengthM;
  for (const p of [...paths].sort((a, b) => length(b) - length(a))) p.runs[0].calls.forEach((c: any, call: number) => {
    const name = String(names.get(c.stop)), key = `${c.stop} ${c.ref ?? ""}`;
    if (seen.has(key) || (only.length && !only.some((v) => name.toLowerCase().includes(v.toLowerCase())))) return;
    seen.add(key); stops.push({ path: p.id, call, name });
  });
  const all = stops.length, faults: Fault[] = [], began = performance.now();
  let done = 0;
  const telling = setInterval(() => { console.log(`${Math.round((performance.now() - began) / 1000)} s, ${done} of ${all} stops`); }, 15_000);
  await Promise.all(Array.from({ length: Math.min(all, Math.max(1, availableParallelism() - 3)) }, () => new Promise<void>((ended, broken) => {
    const child = fork(import.meta.filename, process.argv.slice(2));
    child.on("message", (f: Fault[] | null) => { if (f) { done++; faults.push(...f); } const next = stops.shift(); if (next) child.send(next); else child.disconnect(); });
    child.on("exit", (code) => (code ? broken(new Error(`a process ended with code ${code}`)) : ended()));
  })));
  clearInterval(telling);
  if (o.list) for (const f of faults.sort((a, b) => a.kind.localeCompare(b.kind) || a.station.localeCompare(b.station))) console.log(`${f.kind}: ${f.station}, ${f.where}`);
  console.log(`${all} stops looked at in ${Math.round((performance.now() - began) / 1000)} s`);
  for (const [kind, of] of Map.groupBy(faults, (f) => f.kind)) console.log(`${String(of.length).padStart(5)} ${kind}, at ${new Set(of.map((f) => f.station)).size} stations`);
  process.exitCode = faults.length ? 1 : 0;
}
