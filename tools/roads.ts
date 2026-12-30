// The roads near the railway: network/roads/<square>.json, for each square of the grid every road, lane and track within
// REACH_M of the rails, with its height worked out; the level crossings on them; car parks; and mapped guard rails.
//
//   node tools/roads.ts DIR [--say]      DIR: saved Overpass replies, as many as there are BANDS; asked for where they are not there
//
// Where they are, their kind, surface, lanes and pavements are the map's. ASSUMED where it does not say: how wide each is, by its
// kind and lanes; its surface, by its kind; and pavements in towns. Their heights are the survey's, evened out as a road is, level
// with the rails at a crossing and with the deck at a bridge, and the same for all that meet. A road that the map has nearer to a
// track than a train leaves room for is moved out. Reads network/ and scenery/, and has to run again after either changes.

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { unpack, unstep } from "../src/content/packed.ts";
import { BridgeBook } from "../src/route/bridge-book.ts";
import { ROAD_UP_M } from "../src/route/bridges.ts";
import { LandSquare } from "../src/route/land.ts";
import { SquareThings } from "../src/route/land-things.ts";
import { settledBy } from "../src/route/land-mesh.ts";
import { railsIn, TILE_M } from "../src/route/world-builder.ts";
import { project } from "./project.ts";

import type { Rails } from "../src/route/land-things.ts";
import type { Stretch } from "../src/route/near-track.ts";

const ROOT = path.join(import.meta.dirname, ".."), { values: { say }, positionals: [saved] } = parseArgs({ allowPositionals: true, options: { say: { type: "boolean" } } });
const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
type P = [x: number, y: number];
type Tags = Record<string, string>;

/** Roads are kept as far from the nearest rails as this; a square's file has what reaches this far into it from the next (m). */
const REACH_M = 75, OVER_M = 14;
/** Heights are worked out so far apart, and evened out over about so much (m). */
const STEP_M = 5, EVEN_M = 11;
/** ... and so far beside a level crossing. */
const FINE_M = 1.2;
/** From the middle of a track to where a road leaves it, as level as its rails are; and how far along it that can be at a slant (m). */
const SEAT_M = 1.75, ALONG_M = 9;
/** Ground beside a road that is as high as it is, before it falls to a track below (m). */
const SHOULDER_M = 0.9;
/** The roof of a tunnel: how far out from its track it reaches, and how high a road over it lies above the rail (m). */
const ROOF_M = 4, ROOF_UP_M = 7.4;
/** From the middle of a track to the edge of a road beside it, at least; how far a road is moved out for it at most; and how near a crossing it is not (m). */
const CLEAR_M = 3.7, MOVED_M = 3.5, BY_CROSSING_M = 16;
/** Points are left out where the line is as true as this without them: on the map, and in height (m). */
const TRUE_M = 0.2, LEVEL_M = 0.05;
/** A road bends through its points unless it turns by more than this has as its cosine. */
const SHARP = 0.64;
/** With so many houses this near for every 100 m a road is a street (m). */
const HOUSES = 2.5, HOUSES_M = 14;

// ── The map ────────────────────────────────────────────────────────────────
/** South, west, north, east: as much as the service answers at a time. */
const BANDS = [[36.9, -9.6, 37.6, -7.2], [37.6, -9.6, 38.35, -7], [38.35, -9.6, 38.75, -8.7], [38.35, -8.7, 38.95, -6.9], [38.75, -9.6, 39.3, -8.7], [38.95, -8.7, 39.7, -6.8], [39.3, -9.6, 40.05, -8.7], [39.7, -8.7, 40.4, -6.7], [40.05, -9, 40.7, -8.65], [40.4, -8.65, 40.95, -6.7], [40.7, -8.9, 41.2, -8.65], [40.95, -8.65, 41.35, -8.2], [40.95, -8.2, 41.5, -6.7], [41.2, -8.9, 42.2, -8.65], [41.35, -8.65, 42.2, -8]];
const elements = new Map<string, any>();
for (const [i, band] of BANDS.entries()) {
  const file = path.join(saved, `b${String(i).padStart(2, "0")}.json`);
  if (!fs.existsSync(file)) {
    const query = `[out:json][timeout:240][maxsize:900000000];way["railway"~"^(rail|narrow_gauge)$"](${band})->.r;(way(around.r:100)["highway"];node(around.r:25)["railway"~"^(level_crossing|crossing|signal_box|crossing_box)$"];way(around.r:120)["amenity"="parking"];way(around.r:60)["barrier"~"^(guard_rail|fence|jersey_barrier|hedge)$"];node(around.r:100)["highway"~"^(street_lamp|traffic_signals|crossing|stop|give_way)$"];node(around.r:60)["barrier"];node(around.r:40)["man_made"];);out tags geom qt;`;
    const reply = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: query }), headers: { "User-Agent": "railway-geometry-script/1.0" } });
    if (!reply.ok) throw new Error(`the map answered ${reply.status}`);
    fs.writeFileSync(file, await reply.text());
    await new Promise((on) => setTimeout(on, 12_000));
  }
  for (const e of JSON.parse(fs.readFileSync(file, "utf8")).elements) elements.set(`${e.type} ${e.id}`, e);
}
const asOf = JSON.parse(fs.readFileSync(path.join(saved, "b00.json"), "utf8")).osm3s.timestamp_osm_base as string;
/** A place of the map by its degrees, the same for all that share it. */
const nodeOf = (g: { lat: number; lon: number }) => `${g.lat} ${g.lon}`;

// ── The railway, and the ground as it leaves it ────────────────────────────
type Laid = Stretch["laid"][number];
interface Level { x: number; y: number; z: number; heading: number; climb: number; gaugeM: number; road: boolean; used?: true }
const { cellM } = json("network/index.json") as { cellM: number }, scenery = json("scenery/index.json"), hung = new BridgeBook(json("network/bridges.json"));
const idOf = (x: number, y: number) => `${Math.floor(x / cellM)}_${Math.floor(y / cellM)}`;
const laidIn = new Map<string, Laid[]>(), levels: Level[] = [];
for (const file of fs.readdirSync(path.join(ROOT, "network/pieces"))) {
  const piece = json(`network/pieces/${file}`), laid = new Map<number, Laid[]>(), known = new Map<number, { at: number[]; gaugeM: number }>();
  for (const s of piece.sections ?? []) {
    const x = unpack(s.x), y = unpack(s.y), z = unpack(s.z), at = [0], within = (spans: number[][] | undefined, m: number) => !!spans?.some(([u, v]) => m >= u - 0.1 && m <= v + 0.1);
    for (let i = 1; i < x.length; i++) at.push(at[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
    laid.set(s.id, x.map((v, i) => ({ x: v, y: y[i], z: z[i], open: !within(s.tunnels, at[i]), deck: within(s.bridges, at[i]) })));
    known.set(s.id, { at, gaugeM: (s.gaugeMm ?? 1668) / 1000 });
  }
  for (const list of laid.values()) {
    const squares = new Set(list.map((t) => idOf(t.x, t.y)));
    for (const t of list) for (const a of [-200, 200]) for (const b of [-200, 200]) squares.add(idOf(t.x + a, t.y + b));
    for (const id of squares) laidIn.set(id, [...(laidIn.get(id) ?? []), ...list]);
  }
  for (const c of piece.crossings ?? []) {
    const p = laid.get(c.section)!, { at, gaugeM } = known.get(c.section)!, i = Math.max(1, at.findIndex((m) => m >= c.at)), f = (c.at - at[i - 1]) / (at[i] - at[i - 1] || 1), a = p[i - 1], b = p[i], [u, v] = [Math.max(0, i - 2), Math.min(at.length - 1, i + 1)];
    levels.push({ x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y), z: a.z + f * (b.z - a.z), heading: Math.atan2(b.y - a.y, b.x - a.x), climb: (p[v].z - p[u].z) / (at[v] - at[u] || 1), gaugeM, road: c.for === "road" });
  }
}
/** Not for cars. */
const PATH = new Set(["track", "pedestrian", "cycleway", "service"]);
const KINDS = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service", "track", "pedestrian", "cycleway"];
const SURFACES = ["asphalt", "sett", "paving", "concrete", "gravel", "earth"];
const steps = (v: number[]) => v.map((n, i) => (i ? n - v[i - 1] : n)), dm = (v: number, from: number) => Math.round((v - from) * 10);
const listed = (all: { p: P[]; z?: number[] }[], x0: number, y0: number) => ({ corners: all.map((v) => v.p.length), x: steps(all.flatMap((v) => v.p.map((q) => dm(q[0], x0)))), y: steps(all.flatMap((v) => v.p.map((q) => dm(q[1], y0)))), ...(all[0].z && { z: steps(all.flatMap((v) => v.z!.map((z) => Math.round(z * 100)))) }) });

// ── Roads that leave the top of a railway bridge ───────────────────────────
interface Bridge { p: P[]; z: number[]; wideM: number; kind: string }
const goesOn: Bridge[] = [], ON_TOP_M = 5, FALLS = 0.05, OVER_TRACK_M = 8.2;
for (const b of json("network/bridges.json").bridges) if (b.kind === "double") {
  const ax = unstep(b.x), ay = unstep(b.y), laid = [...laidIn.values()].flat(), top = (p: P) => { for (let i = 1; i < ax.length; i++) { const dx = ax[i] - ax[i - 1], dy = ay[i] - ay[i - 1], f = ((p[0] - ax[i - 1]) * dx + (p[1] - ay[i - 1]) * dy) / (dx * dx + dy * dy); if (f >= -0.001 && f <= 1.001 && Math.hypot(ax[i - 1] + f * dx - p[0], ay[i - 1] + f * dy - p[1]) < ON_TOP_M) return true; } return false; };
  for (const e of elements.values()) {
    if (e.type !== "way" || !e.tags?.highway || (e.tags.bridge ?? "no") === "no" || !e.geometry) continue;
    const line = e.geometry.map((g: any) => project(g.lat, g.lon)) as P[], fine = line.flatMap((q, k): P[] => (k ? Array.from({ length: Math.ceil(Math.hypot(q[0] - line[k - 1][0], q[1] - line[k - 1][1])) }, (_, j, all = Math.ceil(Math.hypot(q[0] - line[k - 1][0], q[1] - line[k - 1][1]))): P => [line[k - 1][0] + ((q[0] - line[k - 1][0]) * (j + 1)) / all, line[k - 1][1] + ((q[1] - line[k - 1][1]) * (j + 1)) / all]) : [q])), on = fine.map(top);
    if (on.filter(Boolean).length < 60) continue;
    for (const part of [fine.slice(on.lastIndexOf(true)), fine.slice(0, on.indexOf(true) + 1).reverse()]) {
      if (part.length < 8) continue;
      const near = laid.reduce((a, t) => (Math.hypot(t.x - part[0][0], t.y - part[0][1]) < Math.hypot(a.x - part[0][0], a.y - part[0][1]) ? t : a)), p = part.filter((_, k) => k % 12 === 0 || k === part.length - 1), kind = e.tags.highway.replace(/_link$/, ""), beside = part.findIndex((q) => !laid.some((t) => Math.abs(t.x - q[0]) < OVER_TRACK_M && Math.abs(t.y - q[1]) < OVER_TRACK_M && Math.hypot(t.x - q[0], t.y - q[1]) < OVER_TRACK_M));
      // It stays as high as it is until it has left the track below.
      goesOn.push({ p, z: p.map((_, k) => near.z + ROAD_UP_M - FALLS * Math.max(0, Math.min(k * 12, part.length - 1) - (beside < 0 ? Infinity : beside))), wideM: 7.4, kind });
    }
  }
}
const goesOnIn = (id: string) => goesOn.filter((b) => idOf(...b.p[b.p.length >> 1]) === id);
const bridgesAs = (id: string) => { const own = goesOnIn(id), [x0, y0] = id.split("_").map((v) => Number(v) * cellM); return { ...listed(own, x0, y0), w: own.map((b) => Math.round(b.wideM * 10)), kind: own.map((b) => KINDS.indexOf(b.kind)) }; };

interface Square { land: LandSquare; things: SquareThings; rails: Rails }
const squares = new Map<string, Square | null>();
function squareAt(x: number, y: number): Square | null {
  const id = idOf(x, y);
  let it = squares.get(id);
  if (it !== undefined) return it;
  const read = (what: string) => (fs.existsSync(path.join(ROOT, `scenery/${what}/${id}.json`)) ? json(`scenery/${what}/${id}.json`) : null), ground = read("ground");
  it = ground && { land: new LandSquare(ground, cellM), things: new SquareThings(scenery, id, ground, read("things"), TILE_M), rails: railsIn(laidIn.get(id) ?? []) };
  if (goesOnIn(id).length) { const all = bridgesAs(id); it?.things.addBridges({ ...all, z: all.z!, kind: all.kind.map((k) => KINDS[k]) }); }
  it?.things.climb((u, v) => it!.land.at(u, v), (u, v) => hung.hungRoad(u, v));
  squares.set(id, it!);
  return it!;
}
/** The ground with the banks of bridges on it, dug and filled for the track. */
const groundAt = (x: number, y: number) => { const s = squareAt(x, y); return s ? settledBy(s.rails, x, y, Math.max(s.land.at(x, y), s.things.bank(x, y))) : NaN; };

/** Whether houses stand along a road as they do in a town. */
function built(at: P[]): boolean {
  let long = 0; const seen = new Set<string>();
  for (let k = 1; k < at.length; k++) {
    const [ax, ay] = at[k - 1], [bx, by] = at[k], l = Math.hypot(bx - ax, by - ay), s = squareAt((ax + bx) / 2, (ay + by) / 2); long += l;
    if (s) for (const i of housesNear(s, Math.min(ax, bx) - HOUSES_M, Math.min(ay, by) - HOUSES_M, Math.max(ax, bx) + HOUSES_M, Math.max(ay, by) + HOUSES_M, ax, ay, bx, by)) seen.add(`${idOf(ax, ay)} ${i}`);
  }
  return seen.size >= 2 && (seen.size * 100) / Math.max(40, long) > HOUSES;
}
const houseCells = new WeakMap<Square, Map<number, Set<number>>>();
function housesNear(s: Square, x0: number, y0: number, x1: number, y1: number, ax: number, ay: number, bx: number, by: number): number[] {
  const b = (s.things as any).buildings, W = 25, out = new Set<number>(), dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  if (!b) return [];
  let cells = houseCells.get(s);
  if (!cells) { houseCells.set(s, cells = new Map()); for (let i = 0; i + 1 < b.start.length; i++) for (let k = b.start[i]; k < b.start[i + 1]; k++) { const key = Math.floor(b.x[k] / W) * 1e6 + Math.floor(b.y[k] / W), set = cells.get(key); if (set) set.add(i); else cells.set(key, new Set([i])); } }
  for (let u = Math.floor(x0 / W); u <= x1 / W; u++) for (let v = Math.floor(y0 / W); v <= y1 / W; v++) for (const i of cells.get(u * 1e6 + v) ?? []) for (let k = b.start[i]; k < b.start[i + 1] && !out.has(i); k++) { const f = Math.max(0, Math.min(1, ((b.x[k] - ax) * dx + (b.y[k] - ay) * dy) / l2)); if (Math.hypot(ax + f * dx - b.x[k], ay + f * dy - b.y[k]) < HOUSES_M) out.add(i); }
  return [...out];
}

/** Cells of so many metres that are within reach of rails. */
const MASK_M = 15, mask = new Set<number>(), cell = (x: number, y: number) => Math.floor(x / MASK_M) * 1e6 + Math.floor(y / MASK_M);
{
  const own = new Map<number, Laid>(), n = Math.ceil(REACH_M / MASK_M);
  for (const list of laidIn.values()) for (const t of list) own.set(cell(t.x, t.y), t);
  for (const t of own.values()) for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) if (a * a + b * b <= (REACH_M / MASK_M) ** 2) mask.add(cell(t.x + a * MASK_M, t.y + b * MASK_M));
}

// ── What each road is ──────────────────────────────────────────────────────
const SURFACE: Record<string, string> = {
  asphalt: "asphalt", paved: "asphalt", chipseal: "asphalt", sett: "sett", cobblestone: "sett", unhewn_cobblestone: "sett", "cobblestone:flattened": "sett", paving_stones: "paving", bricks: "paving", concrete: "concrete", "concrete:plates": "concrete", "concrete:lanes": "concrete",
  compacted: "gravel", fine_gravel: "gravel", gravel: "gravel", pebblestone: "gravel", unpaved: "earth", ground: "earth", dirt: "earth", earth: "earth", grass: "earth", sand: "earth", mud: "earth",
};
const WIDE: Record<string, number> = { motorway: 10.5, trunk: 8, primary: 7.4, secondary: 7, tertiary: 6.5, unclassified: 5.6, residential: 6, living_street: 5, service: 4, track: 2.8, pedestrian: 4, cycleway: 2.4 };
const LANE: Record<string, number> = { motorway: 3.75, trunk: 3.6, primary: 3.5, secondary: 3.4 };
const number = (v: string | undefined) => { const n = Number.parseFloat((v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
function widthOf(t: Tags, kind: string): number {
  const told = number(t.width), lanes = number(t.lanes), one = t.oneway === "yes" || kind === "motorway";
  if (told && told > 1.5 && told < 40) return told;
  if (kind === "service") return t.service === "parking_aisle" ? 5.5 : t.service === "driveway" ? 3 : WIDE.service;
  if (lanes && lanes < 9) return lanes === 1 ? (LANE[kind] ? 4.6 : 3.6) : Math.max(WIDE[kind] ?? 6, lanes * (LANE[kind] ?? 3.1) + (LANE[kind] ? 0.6 : 0));
  return t.highway.endsWith("_link") ? 5 : one ? (LANE[kind] ? 2 * LANE[kind] + 0.6 : 4.4) : WIDE[kind];
}
/** Pavements the map has on the left and right, or that a town is taken to have. */
function sidesOf(t: Tags, kind: string, town: boolean): number {
  const says = t.sidewalk ?? t["sidewalk:both"], left = t["sidewalk:left"], right = t["sidewalk:right"], no = (v: string | undefined) => v === "no" || v === "none";
  if (says === "both" || says === "yes") return 3;
  if (says === "left") return 1;
  if (says === "right") return 2;
  if (no(says) || (says && says !== "separate")) return 0;
  if (left || right) return Number(!!left && !no(left)) + 2 * Number(!!right && !no(right));
  return town && ["trunk", "primary", "secondary", "tertiary", "unclassified", "residential"].includes(kind) && !t.highway.endsWith("_link") ? 3 : 0;
}

/** A place on the way from one point of a road to the next, which bends as a road does, but not where it turns a corner. */
function between(p: P[], k: number, f: number): P {
  const [a, b] = [p[k - 1], p[k]], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, to = (q: P, r: P): P => { const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [(r[0] - q[0]) / l, (r[1] - q[1]) / l]; }, on = to(a, b);
  /** Which way it runs through a point that it comes to by one straight and leaves by the next. */
  const through = (u: P, v: P, near: number): P => { const turn = u[0] * v[0] + u[1] * v[1], w: P = [u[0] + v[0], u[1] + v[1]], l = Math.hypot(...w) || 1; return turn < SHARP ? on : [(w[0] / l) * Math.min(1, near / long), (w[1] / l) * Math.min(1, near / long)]; };
  const before = p[k - 2], after = p[k + 1], u = before ? through(to(before, a), on, 3 * Math.hypot(a[0] - before[0], a[1] - before[1])) : on, v = after ? through(on, to(b, after), 3 * Math.hypot(b[0] - after[0], b[1] - after[1])) : on;
  const h = [2 * f ** 3 - 3 * f ** 2 + 1, f ** 3 - 2 * f ** 2 + f, -2 * f ** 3 + 3 * f ** 2, f ** 3 - f ** 2];
  return [0, 1].map((i) => h[0] * a[i] + h[1] * long * u[i] + h[2] * b[i] + h[3] * long * v[i]) as P;
}

interface Way { kind: string; surface: string; wideM: number; lanes: number; one: boolean; sides: number; at: number[]; told: boolean }
// Every point of a road, once for all that meet there.
const X: number[] = [], Y: number[] = [], joint = new Map<string, number>(), next: number[][] = [], ways: Way[] = [], half: number[] = [], out: number[] = [], shared: number[] = [];
const point = (x: number, y: number) => { X.push(x); Y.push(y); next.push([]); half.push(0); out.push(0); shared.push(0); return X.length - 1; };
const link = (a: number, b: number) => { next[a].push(b); next[b].push(a); };
const crossed = new Map<string, Tags>(), bridgeEnds = new Set<string>();
for (const e of elements.values()) if (e.type === "node" && /crossing/.test(e.tags?.railway ?? "")) crossed.set(nodeOf(e), e.tags);
const onGround = (t: Tags) => (t.bridge ?? "no") === "no" && (t.tunnel ?? "no") === "no" && (t.covered ?? "no") === "no" && !(Number(t.layer ?? 0) < 0) && t.area !== "yes" && !/^(elevator|corridor)$/.test(t.highway);
for (const e of elements.values()) if (e.type === "way" && e.tags?.highway && e.geometry && (e.tags.bridge ?? "no") !== "no") for (const g of [e.geometry[0], e.geometry.at(-1)]) bridgeEnds.add(nodeOf(g));

// Car parks on the ground, as a plane that is nearest to it, and no nearer to the track than a road.
interface Lot { p: P[]; z: number[]; surface: string; aisles: P[][] }
const lots: Lot[] = [], LEAST_M2 = 150, STEEPEST = 0.07;
const inside = ([x, y]: P, p: P[]) => { let odd = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) odd = !odd; return odd; };
for (const e of elements.values()) {
  const t = e.tags as Tags;
  if (e.type !== "way" || t?.amenity !== "parking" || !e.geometry || !["surface", undefined].includes(t.parking) || Number(t.layer ?? 0)) continue;
  const p = (e.geometry.slice(0, -1) as { lat: number; lon: number }[]).map((g) => project(g.lat, g.lon)) as P[], area = p.reduce((sum, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return sum + x * v - u * y; }, 0) / 2;
  if (p.length < 3 || Math.abs(area) < LEAST_M2 || !p.every(([x, y]) => mask.has(cell(x, y)))) continue;
  if (area < 0) p.reverse();
  for (const v of p) { const s = squareAt(...v), d = s?.rails.apart(...v) ?? Infinity; if (d < CLEAR_M && d > 0.3) { const g = [s!.rails.apart(v[0] + 0.4, v[1]) - s!.rails.apart(v[0] - 0.4, v[1]), s!.rails.apart(v[0], v[1] + 0.4) - s!.rails.apart(v[0], v[1] - 0.4)], l = Math.hypot(...g) || 1; v[0] += (g[0] / l) * (CLEAR_M - d); v[1] += (g[1] / l) * (CLEAR_M - d); } }
  const [x0, y0, x1, y1] = [Math.min(...p.map((v) => v[0])), Math.min(...p.map((v) => v[1])), Math.max(...p.map((v) => v[0])), Math.max(...p.map((v) => v[1]))], at: [number, number, number][] = [], [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2], every = Math.max(3, Math.sqrt(Math.abs(area)) / 12);
  for (let x = x0 + every / 2; x < x1; x += every) for (let y = y0 + every / 2; y < y1; y += every) if (inside([x, y], p)) { const z = groundAt(x, y); if (Number.isFinite(z)) at.push([x - cx, y - cy, z]); }
  if (at.length < 4 || at.some(([x, y]) => (squareAt(x + cx, y + cy)?.rails.apart(x + cx, y + cy) ?? 9) < 2)) continue;
  const mean = (f: (v: [number, number, number]) => number) => at.reduce((sum, v) => sum + f(v), 0) / at.length, [mx, my, mz] = [mean((v) => v[0]), mean((v) => v[1]), mean((v) => v[2])];
  const xx = mean((v) => (v[0] - mx) ** 2) + 1, yy = mean((v) => (v[1] - my) ** 2) + 1, xy = mean((v) => (v[0] - mx) * (v[1] - my)), xz = mean((v) => (v[0] - mx) * (v[2] - mz)), yz = mean((v) => (v[1] - my) * (v[2] - mz)), det = xx * yy - xy * xy;
  let [a, b] = [(xz * yy - yz * xy) / det, (yz * xx - xz * xy) / det]; const steep = Math.hypot(a, b); if (steep > STEEPEST) { a *= STEEPEST / steep; b *= STEEPEST / steep; }
  lots.push({ p, z: p.map(([x, y]) => mz + a * (x - cx - mx) + b * (y - cy - my)), surface: SURFACE[t.surface] ?? "asphalt", aisles: [] });
}
const lotAt = ([x, y]: P) => lots.find((l) => Math.abs(l.p[0][0] - x) < 400 && Math.abs(l.p[0][1] - y) < 400 && inside([x, y], l.p));

for (const e of elements.values()) {
  const t = e.tags as Tags;
  if (e.type !== "way" || !t?.highway || !e.geometry || !onGround(t)) continue;
  const kind = t.highway.replace(/_link$/, "");
  if (!KINDS.includes(kind) || t.access === "no" && kind === "service") continue;
  const at = e.geometry.map((g: any) => project(g.lat, g.lon)) as P[], [mx, my] = at[at.length >> 1], town = built(at) || ((squareAt(mx, my)?.things as any)?.inTown(mx, my) ?? false);
  // What runs in a car park is its surface, and says where the cars stand.
  if (kind === "service") { const lot = lotAt(at[at.length >> 1]); if (lot && at.filter((p) => inside(p, lot.p)).length >= at.length - 1) { lot.aisles.push(at); continue; } }
  const wideM = widthOf(t, kind), base = { kind, surface: SURFACE[t.surface] ?? (kind === "track" ? "earth" : kind === "pedestrian" ? "sett" : "asphalt"), wideM, lanes: number(t.lanes) ?? 0, one: t.oneway === "yes" || kind === "motorway" || t.junction === "roundabout", sides: ["earth", "gravel"].includes(SURFACE[t.surface]) ? 0 : sidesOf(t, kind, town), told: number(t.width) !== null };
  let run: number[] = [];
  const done = () => { if (run.length > 1) ways.push({ ...base, at: run }); run = []; };
  /** A point on it, at a place of the map or between two. */
  const go = (x: number, y: number, node: string | null) => {
    if (!mask.has(cell(x, y))) { done(); return; }
    let i = node === null ? undefined : joint.get(node);
    if (i === undefined) { i = point(x, y); if (node !== null) joint.set(node, i); }
    half[i] = Math.max(half[i], wideM / 2); out[i] = Math.max(out[i], base.sides ? 1.84 : kind === "track" ? 0.4 : 0.9); shared[i]++;
    if (run.length) { if (run[run.length - 1] === i) return; link(run[run.length - 1], i); }
    run.push(i);
  };
  at.forEach(([x, y], k) => {
    if (k) { const fine = [k - 1, k].some((i) => crossed.has(nodeOf(e.geometry[i]))), n = Math.ceil(Math.hypot(x - at[k - 1][0], y - at[k - 1][1]) / (fine ? FINE_M : STEP_M)); for (let j = 1; j < n; j++) go(...between(at, k, j / n), null); }
    go(x, y, nodeOf(e.geometry[k]));
  });
  done();
}
console.log(`${ways.length} roads, ${X.length} points`);

// ── Where they cross the track, and where they are too near it ─────────────
const pinned: number[] = X.map(() => NaN), byRails: number[] = X.map(() => 0);
interface Over { x: number; y: number; z: number; heading: number; wideM: number; surface: string; tags: Tags; gaugeM: number; rail: number; climb: number; foot?: true }
const overs: Over[] = [], wayAt = new Map<number, Way[]>();
for (const w of ways) for (const i of w.at) { const list = wayAt.get(i); if (list) list.push(w); else wayAt.set(i, [w]); }
const levelNear = (x: number, y: number) => levels.reduce<Level | null>((best, l) => (Math.abs(l.x - x) < 5 && Math.abs(l.y - y) < 5 && Math.hypot(l.x - x, l.y - y) < (best ? Math.hypot(best.x - x, best.y - y) : 5) ? l : best), null);
/** Along the roads from a point, as far as `on` says. */
function spread(from: number, on: (i: number, m: number) => boolean): void {
  const far = new Map([[from, 0]]), queue = [from];
  for (let i; (i = queue.shift()) !== undefined;) for (const j of next[i]) { const m = far.get(i)! + Math.hypot(X[i] - X[j], Y[i] - Y[j]); if (m < (far.get(j) ?? Infinity) && on(j, m)) { far.set(j, m); queue.push(j); } }
}
/** Has the road near a crossing leave the rails there. */
function level(i: number, l: Level): void {
  const nx = -Math.sin(l.heading), ny = Math.cos(l.heading);
  byRails[i] = 1;
  let least = Math.abs((X[i] - l.x) * nx + (Y[i] - l.y) * ny), at = i;
  spread(i, (j, m) => { byRails[j] = 1; const off = Math.abs((X[j] - l.x) * nx + (Y[j] - l.y) * ny); if (off < least) { least = off; at = j; } return m < BY_CROSSING_M; });
  // The track runs a little beside where the map has it: it is crossed where the road meets it.
  const along = (X[at] - l.x) * ny - (Y[at] - l.y) * nx;
  l.x += along * ny; l.y -= along * nx; l.z += along * l.climb;
}
/** Has the roads over a track be as high as its rails, from where they come to it to where they leave it. */
function seat(l: Level): void {
  const [ux, uy] = [Math.cos(l.heading), Math.sin(l.heading)], off = (i: number) => (Y[i] - l.y) * ux - (X[i] - l.x) * uy, along = (i: number) => (X[i] - l.x) * ux + (Y[i] - l.y) * uy, near = new Set<Way>();
  for (let i = 0; i < X.length; i++) if (Math.abs(X[i] - l.x) < 2 * ALONG_M && Math.abs(Y[i] - l.y) < 2 * ALONG_M) for (const w of wayAt.get(i) ?? []) near.add(w);
  for (const w of near) for (let k = 1; k < w.at.length; k++) for (const at of [-SEAT_M, SEAT_M]) {
    const [a, b] = [w.at[k - 1], w.at[k]], f = (at - off(a)) / (off(b) - off(a));
    if (!(f > 1e-6 && f < 1 - 1e-6) || Math.abs(along(a) + f * (along(b) - along(a))) > ALONG_M) continue;
    const i = point(X[a] + f * (X[b] - X[a]), Y[a] + f * (Y[b] - Y[a]));
    half[i] = Math.max(half[a], half[b]); out[i] = Math.max(out[a], out[b]); shared[i] = 2; pinned.push(NaN); byRails.push(1);
    next[a].splice(next[a].indexOf(b), 1, i); next[b].splice(next[b].indexOf(a), 1, i); next[i].push(a, b);
    w.at.splice(k--, 0, i); wayAt.set(i, [w]);
    break;
  }
  for (const w of near) for (const i of w.at) if (Math.abs(off(i)) < SEAT_M + 0.01 && Math.abs(along(i)) < ALONG_M) { pinned[i] = l.z + along(i) * l.climb; byRails[i] = 1; }
}
let bare = 0;
const heading = (i: number, w: Way) => { const k = w.at.indexOf(i), a = w.at[Math.max(0, k - 1)], b = w.at[Math.min(w.at.length - 1, k + 1)]; return Math.atan2(Y[b] - Y[a], X[b] - X[a]); };
for (const [node, tags] of crossed) {
  const i = joint.get(node), l = i === undefined ? null : levelNear(X[i], Y[i]);
  if (i === undefined || !l) continue;
  // The points of a track are 5 m apart, and the places either side of it are too far off to be level with it by themselves.
  level(i, l); l.used = true; seat(l);
  const w = wayAt.get(i)!.reduce((a, b) => (b.wideM > a.wideM ? b : a));
  overs.push({ x: l.x, y: l.y, z: l.z, heading: heading(i, w), wideM: w.wideM, surface: w.surface, tags, gaugeM: l.gaugeM, rail: l.heading, climb: l.climb });
}
// Roads that the map has over open track without a crossing.
for (const w of ways) for (let k = 1; k < w.at.length; k++) {
  const [a, b] = [w.at[k - 1], w.at[k]];
  const s = squareAt(X[a], Y[a]);
  if (!s || s.rails.apart((X[a] + X[b]) / 2, (Y[a] + Y[b]) / 2) > 4) continue;
  const all = s.rails.all;
  for (let t = 1; t < all.length; t++) {
    const p = all[t - 1], q = all[t];
    if (Math.abs(p.x - X[a]) > 12 || Math.abs(p.y - Y[a]) > 12 || Math.hypot(q.x - p.x, q.y - p.y) > 8 || !p.open || p.deck) continue;
    const dx = X[b] - X[a], dy = Y[b] - Y[a], ex = q.x - p.x, ey = q.y - p.y, det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-6) continue;
    const f = ((p.x - X[a]) * ey - (p.y - Y[a]) * ex) / det, g = ((p.x - X[a]) * dy - (p.y - Y[a]) * dx) / det;
    if (f < 0 || f > 1 || g < 0 || g > 1) continue;
    const l: Level = { x: X[a] + f * dx, y: Y[a] + f * dy, z: p.z + g * (q.z - p.z), heading: Math.atan2(ey, ex), climb: (q.z - p.z) / Math.hypot(ex, ey), gaugeM: 1.668, road: true };
    if (overs.some((o) => Math.abs(o.x - l.x) < ALONG_M && Math.abs(o.y - l.y) < ALONG_M && Math.abs((o.y - l.y) * ex - (o.x - l.x) * ey) < SEAT_M * Math.hypot(ex, ey))) continue;
    const heading = Math.atan2(dy, dx);
    level(f < 0.5 ? a : b, l); bare++;
    if (Math.abs(Math.sin(heading - l.heading)) > 0.3) { seat(l); overs.push({ x: l.x, y: l.y, z: l.z, heading, wideM: w.wideM, surface: w.surface, tags: {}, gaugeM: 1.668, rail: l.heading, climb: l.climb }); } else pinned[a] = pinned[b] = l.z;
    break;
  }
}
console.log(`${overs.length} crossings of them with a track, ${bare} without a mark on the map`);
// Footpaths, and roads that the map has only the crossing of.
const paths = new Map<string, number>(), FOOT_M = 2.4;
for (const e of elements.values()) if (e.type === "way" && e.tags?.highway && e.geometry) e.geometry.forEach((g: any, k: number) => { const node = nodeOf(g); if (!crossed.has(node)) return; const [a, b] = [e.geometry[Math.max(0, k - 1)], e.geometry[Math.min(e.geometry.length - 1, k + 1)]].map((v: any) => project(v.lat, v.lon)); paths.set(node, Math.atan2(b[1] - a[1], b[0] - a[0])); });
/** Whether a path is mapped along the track more than across it, or not at all. */
const slanting = (path: number | undefined, rail: number) => path === undefined || Math.abs(Math.sin(path - rail)) < 0.6;
for (const [node, tags] of crossed) {
  const [x, y] = project(...(node.split(" ").map(Number) as P)), l = levelNear(x, y);
  if (!l || l.used) continue;
  l.used = true;
  overs.push({ x: l.x, y: l.y, z: l.z, heading: slanting(paths.get(node), l.heading) ? l.heading + Math.PI / 2 : paths.get(node)!, wideM: l.road ? 4 : FOOT_M, surface: "asphalt", tags, gaugeM: l.gaugeM, rail: l.heading, climb: l.climb, ...(!l.road && { foot: true }) });
}
console.log(`${overs.filter((o) => o.foot).length} for those on foot`);

const DX = new Float64Array(X.length), DY = new Float64Array(X.length), NX = new Float64Array(X.length), NY = new Float64Array(X.length);
let moved = 0; const how: number[] = [];
for (let i = 0; i < X.length; i++) {
  if (byRails[i]) continue;
  const s = squareAt(X[i], Y[i]);
  if (!s) continue;
  // Over a road, a railway leaves it room.
  if (s.rails.all.length === 0) continue;
  const d = s.rails.apart(X[i], Y[i]), need = half[i] + Math.max(CLEAR_M, 3.1 + out[i]);
  if (d >= need) continue;
  let deck = false; for (const t of s.rails.all) if (t.deck && Math.abs(t.x - X[i]) < 9 && Math.abs(t.y - Y[i]) < 9) { deck = true; break; }
  if (deck) continue;
  const e = 0.4, gx = s.rails.apart(X[i] + e, Y[i]) - s.rails.apart(X[i] - e, Y[i]), gy = s.rails.apart(X[i], Y[i] + e) - s.rails.apart(X[i], Y[i] - e), l = Math.hypot(gx, gy);
  if (l < 1e-6) continue;
  const m = Math.min(MOVED_M, need - d); moved++; how.push(need - d);
  NX[i] = (gx / l) * m; NY[i] = (gy / l) * m;
}
for (let round = 0; round < 40; round++) for (let i = 0; i < X.length; i++) {
  if (byRails[i] || !next[i].length) continue;
  let [x, y] = [0, 0]; for (const j of next[i]) { x += DX[j]; y += DY[j]; }
  x *= 0.96 / next[i].length; y *= 0.96 / next[i].length;
  if (Math.hypot(x, y) < Math.hypot(NX[i], NY[i])) { x = NX[i]; y = NY[i]; }
  DX[i] = x; DY[i] = y;
}
for (let i = 0; i < X.length; i++) { X[i] += DX[i]; Y[i] += DY[i]; }
how.sort((a, b) => a - b);
console.log(`${moved} points moved out from the track: ${[0.5, 0.75, 0.9, 0.97].map((q) => how[Math.floor(q * how.length)]?.toFixed(1)).join(" ")} m`);

// ── How high they are ──────────────────────────────────────────────────────
const Z = new Float64Array(X.length), G = new Float64Array(X.length), low = new Float64Array(X.length).fill(-Infinity), high = new Float64Array(X.length).fill(Infinity);
function lies(i: number): void {
  const j = next[i][0] ?? i, k = next[i][1] ?? i, l = Math.hypot(X[j] - X[k], Y[j] - Y[k]) || 1, rx = (Y[j] - Y[k]) / l, ry = -(X[j] - X[k]) / l, s = squareAt(X[i], Y[i]), at = [-1, -0.5, 0, 0.5, 1].map((f): P => [X[i] + rx * f * half[i], Y[i] + ry * f * half[i]]);
  const own = at.map(([x, y]) => groundAt(x, y)).filter(Number.isFinite);
  G[i] = own.length ? own.reduce((a, b) => a + b, 0) / own.length : NaN;
  if (s && !byRails[i]) {
    const all = [-1, 1].flatMap((f): P[] => [[X[i] + rx * f * (half[i] + out[i] + SHOULDER_M), Y[i] + ry * f * (half[i] + out[i] + SHOULDER_M)], [X[i] + rx * f * half[i], Y[i] + ry * f * half[i]]]);
    let roofed = false;
    high[i] = Math.min(...all.map(([x, y]) => s.rails.ceiling(x, y))) + 0.05; low[i] = Math.min(high[i], Math.max(...all.map(([x, y]) => s.rails.floor(x, y))));
    // Over a tunnel it lies on its roof, whatever the survey has there.
    for (const t of s.rails.all) if (!t.open && Math.abs(t.x - X[i]) < half[i] + ROOF_M && Math.abs(t.y - Y[i]) < half[i] + ROOF_M && Math.hypot(t.x - X[i], t.y - Y[i]) < half[i] + ROOF_M) { low[i] = Math.max(roofed ? low[i] : -Infinity, t.z + ROOF_UP_M); roofed = true; }
    if (roofed) high[i] = Infinity;
  }
}
for (let i = 0; i < X.length; i++) lies(i);
/** How high the end of a bridge is that comes to a place. */
const deckAt = (x: number, y: number): number => {
  let least = 4, z = NaN;
  for (const [a, b] of [[0, 0], [-300, 0], [300, 0], [0, -300], [0, 300]]) {
    const g = (squareAt(x + a, y + b)?.things as any)?.bridges;
    if (g) for (let i = 0; i + 1 < g.start.length; i++) for (const k of [g.start[i], g.start[i + 1] - 1]) { const d = Math.hypot(g.x[k] - x, g.y[k] - y); if (d < least) { least = d; z = g.z[k]; } }
  }
  return z;
};
const decks: number[] = [];
for (const node of bridgeEnds) { const i = joint.get(node); if (i === undefined || !Number.isNaN(pinned[i])) continue; const z = deckAt(X[i] - DX[i], Y[i] - DY[i]); pinned[i] = Number.isNaN(z) ? G[i] : z; if (!Number.isNaN(z)) decks.push(i); }
// From a deck a road comes down no steeper than this for every metre. Where the track leaves no room for a bank to carry it, the bridge goes on.
const STEEP = 0.09, LONGEST_M = 75;
const longer: number[] = [];
for (const i of decks) for (const w of wayAt.get(i) ?? []) {
  const way = w.at[0] === i ? w.at : w.at[w.at.length - 1] === i ? w.at.toReversed() : null;
  if (!way || PATH.has(w.kind)) continue;
  let m = 0, end = 0, long = 0;
  for (let k = 1; k < way.length && m < LONGEST_M; k++) { m += Math.hypot(X[way[k]] - X[way[k - 1]], Y[way[k]] - Y[way[k - 1]]); if (byRails[way[k]]) break; if (high[way[k]] < pinned[i] - STEEP * m - 0.3) { end = k + 1; long = m; } }
  if (!end || end >= way.length || long > LONGEST_M - STEP_M) { if (end) longer.push(-Math.round(long)); continue; }
  const on = way.slice(0, end + 1); let run = 0;
  goesOn.push({ p: on.map((j): P => [X[j], Y[j]]), z: on.map((j, k) => { run += k ? Math.hypot(X[j] - X[on[k - 1]], Y[j] - Y[on[k - 1]]) : 0; return pinned[i] - (STEEP / 2) * run; }), wideM: w.wideM, kind: w.kind });
  longer.push(Math.round(run)); pinned[on[end]] = goesOn[goesOn.length - 1].z[end];
  const rest = way.slice(end); w.at.splice(0, w.at.length, ...(w.at[0] === i ? rest : rest.toReversed()));
}
console.log(`bridges that go on: ${longer.join(" ")}`);
// The ground has their banks now.
for (const b of goesOn) for (const q of b.p) squares.delete(idOf(...q));
for (const b of goesOn) for (let i = 0; i < X.length; i++) if (Math.abs(X[i] - b.p[0][0]) < 260 && Math.abs(Y[i] - b.p[0][1]) < 260) lies(i);
for (const i of decks) spread(i, (j, m) => { const least = pinned[i] - STEEP * m; if (least < G[j]) return false; if (!byRails[j]) low[j] = Math.max(low[j], least); return true; });
// Where the map or a square of it ends, the ground is what the next one has.
for (let i = 0; i < X.length; i++) { if (next[i].length === 1 && shared[i] === 1 && Number.isNaN(pinned[i])) pinned[i] = G[i]; Z[i] = Number.isNaN(pinned[i]) ? G[i] : pinned[i]; }
for (let round = 0; round < 400; round++) for (let i = 0; i < X.length; i++) {
  if (!Number.isNaN(pinned[i]) || Number.isNaN(G[i])) continue;
  let sum = 0, w = 0, long = 0;
  for (const j of next[i]) { const h = Math.max(0.5, Math.hypot(X[i] - X[j], Y[i] - Y[j])); if (Number.isNaN(Z[j])) continue; sum += (Z[j] * EVEN_M ** 2) / h; w += EVEN_M ** 2 / h; long += h / 2; }
  const z = (sum + G[i] * long) / (w + long || 1);
  Z[i] = Math.min(high[i], Math.max(low[i], Z[i] + 1.5 * (z - Z[i])));
}

// ── Rails, railings and fences ─────────────────────────────────────────────
interface Rail { p: P[]; z: number[]; kind: number }
const RAILS = ["guard_rail", "railing", "fence", "jersey_barrier", "hedge"], rails: Rail[] = [];
/** A road whose side is this near the track has a rail there; so far from another a wall or a mapped fence is between; and no track further below or above it counts (m). */
const RAILED_M = 7, WALLED_M = 4.5, LOWER_M = 9, HIGHER_M = 1.4, SHORT_M = 14, FENCE_M = 30;
const stands = new Set<number>(), standing = (x: number, y: number) => Math.floor(x / WALLED_M) * 1e6 + Math.floor(y / WALLED_M);
const alongIt = (p: P[], each: (x: number, y: number) => void) => p.forEach(([x, y], k) => { if (!k) return; const [ax, ay] = p[k - 1], n = Math.ceil(Math.hypot(x - ax, y - ay) / 2) || 1; for (let j = 0; j <= n; j++) each(ax + ((x - ax) * j) / n, ay + ((y - ay) * j) / n); });
for (const s of squares.values()) { const w = (s?.things as any)?.walls; if (w) for (let i = 0; i + 1 < w.start.length; i++) alongIt(Array.from({ length: w.start[i + 1] - w.start[i] }, (_, k): P => [w.x[w.start[i] + k], w.y[w.start[i] + k]]), (x, y) => stands.add(standing(x, y))); }
for (const e of elements.values()) {
  const kind = RAILS.indexOf(e.tags?.barrier);
  if (e.type !== "way" || kind < 0 || !e.geometry) continue;
  let run: P[] = [];
  const free = (a: P, b: P) => { const m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let j = 0; j <= m; j++) if ((squareAt(...a)?.rails.apart(a[0] + ((b[0] - a[0]) * j) / (m || 1), a[1] + ((b[1] - a[1]) * j) / (m || 1)) ?? 9) < 2.8) return false; return true; };
  const done = () => { if (run.length > 1) { rails.push({ p: run, z: run.map(([x, y]) => groundAt(x, y)), kind }); alongIt(run, (x, y) => stands.add(standing(x, y))); } run = []; }, line = e.geometry.map((g: any) => project(g.lat, g.lon)) as P[];
  line.forEach((v, k) => {
    const n = k ? Math.max(1, Math.ceil(Math.hypot(v[0] - line[k - 1][0], v[1] - line[k - 1][1]) / 12)) : 1;
    for (let j = 1; j <= n; j++) {
      const q: P = k ? [line[k - 1][0] + ((v[0] - line[k - 1][0]) * j) / n, line[k - 1][1] + ((v[1] - line[k - 1][1]) * j) / n] : v, s = squareAt(...q), far = s ? Math.min(...s.rails.all.filter((r) => Math.abs(r.x - q[0]) < FENCE_M && Math.abs(r.y - q[1]) < FENCE_M).map((r) => Math.hypot(r.x - q[0], r.y - q[1]))) : Infinity;
      if (far > FENCE_M || far < 3 || !Number.isFinite(groundAt(...q))) done(); else { if (run.length && !free(run[run.length - 1], q)) done(); run.push(q); }
    }
  });
  done();
}
for (const w of ways) {
  if (["service", "track", "pedestrian", "cycleway", "living_street"].includes(w.kind) || w.surface === "earth") continue;
  for (const side of [-1, 1]) {
    let run: P[] = [], z: number[] = [];
    const done = () => { if (run.length > 2 && run.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - run[i][0], q[1] - run[i][1]), 0) > SHORT_M) rails.push({ p: run, z, kind: w.sides & (side > 0 ? 2 : 1) ? 1 : 0 }); run = []; z = []; };
    w.at.forEach((i, k) => {
      const a = w.at[Math.max(0, k - 1)], b = w.at[Math.min(w.at.length - 1, k + 1)], l = Math.hypot(X[b] - X[a], Y[b] - Y[a]) || 1, rx = ((Y[b] - Y[a]) / l) * side, ry = (-(X[b] - X[a]) / l) * side, off = w.wideM / 2 + (w.sides & (side > 0 ? 2 : 1) ? 1.72 : 0.6), q: P = [X[i] + rx * off, Y[i] + ry * off], s = squareAt(...q);
      const d = s?.rails.apart(...q) ?? Infinity, on = s && d < RAILED_M && d > 2.7 && !byRails[i] && s.rails.apart(q[0] + rx, q[1] + ry) < d - 0.8 && !stands.has(standing(q[0] + rx * 1.5, q[1] + ry * 1.5)) && s.rails.all.some((t) => Math.abs(t.x - q[0]) < 10 && Math.abs(t.y - q[1]) < 10 && t.open && !t.deck && t.z - Z[i] < HIGHER_M && Z[i] - t.z < LOWER_M);
      if (on) { run.push(q); z.push(Z[i] + (w.sides & (side > 0 ? 2 : 1) ? 0.13 : -0.05)); } else done();
    });
    done();
  }
}

// ── Written square by square ───────────────────────────────────────────────
/** Which points of a line are needed. */
function kept(at: number[]): number[] {
  const out = [at[0]];
  const part = (a: number, b: number): void => {
    let most = 1, m = -1;
    const [p, q] = [at[a], at[b]], dx = X[q] - X[p], dy = Y[q] - Y[p], l2 = dx * dx + dy * dy || 1;
    for (let k = a + 1; k < b; k++) {
      const i = at[k], f = Math.max(0, Math.min(1, ((X[i] - X[p]) * dx + (Y[i] - Y[p]) * dy) / l2)), off = Math.max(Math.hypot(X[p] + f * dx - X[i], Y[p] + f * dy - Y[i]) / TRUE_M, Math.abs(Z[p] + f * (Z[q] - Z[p]) - Z[i]) / LEVEL_M, shared[i] > 1 ? 2 : 0);
      if (off > most) { most = off; m = k; }
    }
    if (m < 0) { out.push(at[b]); return; }
    part(a, m); part(m, b);
  };
  part(0, at.length - 1);
  return out;
}
interface File { lots: Lot[]; rails: Rail[]; roads: { corners: number[]; x: number[]; y: number[]; z: number[]; w: number[]; kind: number[]; surface: number[]; lanes: number[]; sides: number[] } }
const files = new Map<string, File>();
let metres = 0, points = 0;
for (const w of ways) {
  const at = w.at.filter((i) => Number.isFinite(Z[i]));
  if (at.length < 2) continue;
  const line = kept(at), ids = new Set(line.flatMap((i) => [-OVER_M, OVER_M].flatMap((a) => [-OVER_M, OVER_M].map((b) => idOf(X[i] + a, Y[i] + b)))));
  for (const id of ids) {
    const [x0, y0] = id.split("_").map((v) => Number(v) * cellM), inside = (i: number) => X[i] > x0 - OVER_M && X[i] < x0 + cellM + OVER_M && Y[i] > y0 - OVER_M && Y[i] < y0 + cellM + OVER_M;
    let f = files.get(id); if (!f) files.set(id, f = { lots: [], rails: [], roads: { corners: [], x: [], y: [], z: [], w: [], kind: [], surface: [], lanes: [], sides: [] } });
    const r = f.roads;
    for (let k = 0; k < line.length; k++) {
      if (!inside(line[k])) continue;
      const from = Math.max(0, k - 1); while (k + 1 < line.length && inside(line[k + 1])) k++;
      const piece = line.slice(from, Math.min(line.length, k + 2));
      if (piece.length < 2) continue;
      r.corners.push(piece.length); r.x.push(...piece.map((i) => dm(X[i], x0))); r.y.push(...piece.map((i) => dm(Y[i], y0))); r.z.push(...piece.map((i) => Math.round(Z[i] * 100)));
      r.w.push(Math.round(w.wideM * 10)); r.kind.push(KINDS.indexOf(w.kind)); r.surface.push(SURFACES.indexOf(w.surface)); r.lanes.push(w.lanes * 2 + Number(w.one)); r.sides.push(w.sides);
      points += piece.length;
    }
  }
  for (let k = 1; k < line.length; k++) metres += Math.hypot(X[line[k]] - X[line[k - 1]], Y[line[k]] - Y[line[k - 1]]);
}
/** A line or an outline, whole in the square of its middle. */
const whole = (p: P[]) => files.get(idOf(...p[p.length >> 1]));
/** Points of a rail that are as good as on the line between their neighbours. */
const thinned = ({ p, z, kind }: Rail): Rail => { const on = p.map((_, i) => i).filter((i) => !i || i === p.length - 1 || i % 3 === 0 || Math.abs((p[i][0] - p[i - 1][0]) * (p[i + 1][1] - p[i][1]) - (p[i][1] - p[i - 1][1]) * (p[i + 1][0] - p[i][0])) > 0.6); return { p: on.map((i) => p[i]), z: on.map((i) => z[i]), kind }; };
for (const l of lots) whole(l.p)?.lots.push(l);
for (const r of rails) whole(r.p)?.rails.push(thinned(r));
const HALF: Record<string, number> = { half: 1, yes: 1, full: 2, double_half: 3 }, folder = path.join(ROOT, "network/roads"), yes = (v: string | undefined) => !!v && v !== "no";
fs.rmSync(folder, { recursive: true, force: true }); fs.mkdirSync(folder, { recursive: true });
let bytes = 0;
for (const [id, { roads: r, lots: l, rails: g }] of files) {
  const [x0, y0] = id.split("_").map((v) => Number(v) * cellM), here = overs.filter((o) => idOf(o.x, o.y) === id);
  const crossings = here.map((o) => ({
    x: dm(o.x, x0), y: dm(o.y, y0), z: Math.round(o.z * 100), turn: Math.round((o.heading * 1800) / Math.PI), rail: Math.round((o.rail * 1800) / Math.PI), gaugeMm: Math.round(o.gaugeM * 1000), w: Math.round(o.wideM * 10), surface: SURFACES.indexOf(o.surface), ...(Math.abs(o.climb) >= 0.0005 && { climb: Math.round(o.climb * 1000) }), ...(o.foot && { foot: true }),
    ...(HALF[o.tags["crossing:barrier"]] && { barrier: HALF[o.tags["crossing:barrier"]] }), ...(yes(o.tags["crossing:light"]) && { light: true }), ...(yes(o.tags["crossing:bell"]) && { bell: true }), ...(yes(o.tags.supervised) && { guard: true }), ...(!o.tags.railway && { plain: true }),
  }));
  const text = JSON.stringify({ id, roads: { ...r, x: steps(r.x), y: steps(r.y), z: steps(r.z) }, ...(crossings.length && { crossings }), ...(goesOnIn(id).length > 0 && { bridges: bridgesAs(id) }), ...(l.length > 0 && { lots: { ...listed(l, x0, y0), surface: l.map((v) => SURFACES.indexOf(v.surface)), aisles: l.map((v) => v.aisles.flatMap((a) => [a.length, ...steps(a.map((q) => dm(q[0], x0))), ...steps(a.map((q) => dm(q[1], y0)))])) } }), ...(g.length > 0 && { rails: { ...listed(g, x0, y0), kind: g.map((v) => v.kind) } }) });
  fs.writeFileSync(path.join(folder, `${id}.json`), text + "\n"); bytes += text.length;
}
fs.writeFileSync(path.join(ROOT, "network/roads.json"), `${JSON.stringify({ source: `© OpenStreetMap contributors, ODbL 1.0, as of ${asOf}; heights by scenery/; made by tools/roads.ts`, kinds: KINDS, surfaces: SURFACES, rails: RAILS, squares: [...files.keys()].sort() })}\n`);
console.log(`${lots.length} car parks, ${rails.length} rails and fences, of which ${rails.filter((r) => r.kind < 2).length} beside roads`);
console.log(`${files.size} squares, ${Math.round(metres / 1000)} km, ${points} points, ${Math.round(bytes / 1024)} kB`);
if (say) console.log(Object.entries(Object.groupBy(ways, (w) => `${w.kind}/${w.surface}`)).sort((a, b) => b[1]!.length - a[1]!.length).map(([k, v]) => `${k} ${v!.length}`).join(", "));
