// What the railway's bridges are built of: network/bridges.json, one record for each, however many tracks and
// pieces of map it has. Where they are and how long comes from the network; what they are from, in this order,
// network/bridges.yaml (photographs), the map's bridge:structure, or a rule by age, length and height (ASSUMED).
//
//   node tools/bridges.ts OSM [--list M]     OSM: a saved Overpass reply with the ways of railway=rail|narrow_gauge that have
//                                            bridge=*, with tags and geometry; asked for if the file is not there. --list prints those from M metres on
//
// Reads scenery/ for the heights under them.

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import YAML from "yaml";

import { unpack } from "../src/content/packed.ts";
import { LandSquare } from "../src/route/land.ts";

import type { BridgeKind, BridgePaint } from "../src/route/bridges.ts";

const ROOT = path.join(import.meta.dirname, ".."), { values: { list }, positionals: [saved] } = parseArgs({ allowPositionals: true, options: { list: { type: "string" } } });
const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
type P = [x: number, y: number];
interface Run { p: P[]; z: number[]; line: string; owner: number }
interface Seen { at: P[]; tags: Record<string, string> }

/** ETRS89 / PT-TM06, as tools/network.py has it. */
function project(lat: number, lon: number): P {
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), n = f / (2 - f), rad = Math.PI / 180, A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const alpha = [n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16, (13 * n ** 2) / 48 - (3 * n ** 3) / 5, (61 * n ** 3) / 240], e = Math.sqrt(e2);
  const tm = (la: number, lo: number): P => {
    const s = Math.sin(la), t = Math.sinh(Math.atanh(s) - e * Math.atanh(e * s)), xi = Math.atan2(t, Math.cos(lo)), eta = Math.asinh(Math.sin(lo) / Math.hypot(t, Math.cos(lo)));
    return [A * (eta + alpha.reduce((v, k, i) => v + k * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta), 0)), A * (xi + alpha.reduce((v, k, i) => v + k * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta), 0))];
  };
  const [x, y] = tm(lat * rad, (lon + (8 + 7 / 60 + 59.19 / 3600)) * rad);
  return [x, y - tm((39 + 40 / 60 + 5.73 / 3600) * rad, 0)[1]];
}

const away = ([x, y]: P, p: P[]) => { let least = Infinity; for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], dx = p[i][0] - ax, dy = p[i][1] - ay, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); least = Math.min(least, Math.hypot(ax + f * dx - x, ay + f * dy - y)); } return least; };
const long = (p: P[]) => p.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - p[i][0], y - p[i][1]), 0);
const way = (p: P[]) => { const [a, b] = [p[0], p[p.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

// ── The network's bridges, by the piece of track ───────────────────────────
const runs: Run[] = [];
for (const file of fs.readdirSync(path.join(ROOT, "network/pieces"))) {
  const piece = json(`network/pieces/${file}`);
  for (const s of piece.sections ?? []) {
    if (!s.bridges) continue;
    const x = unpack(s.x), y = unpack(s.y), z = unpack(s.z), at = [0];
    for (let i = 1; i < x.length; i++) at.push(at[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
    for (const [u, v] of s.bridges) {
      const on = at.flatMap((m, i) => (m >= u - 0.1 && m <= v + 0.1 ? [i] : []));
      if (on.length > 1) runs.push({ p: on.map((i): P => [x[i], y[i]]), z: on.map((i) => z[i]), line: piece.lines[s.line] ?? "", owner: runs.length });
    }
  }
}
const root = (i: number): number => (runs[i].owner === i ? i : (runs[i].owner = root(runs[i].owner)));
/** Side by side no further apart than this, on one level, tracks share a bridge (m). */
const SHARED_M = 8.5, LEVEL_M = 1.2;
for (let i = 0; i < runs.length; i++) for (let j = 0; j < i; j++) {
  const [a, b] = [runs[i], runs[j]];
  if (Math.abs(a.p[0][0] - b.p[0][0]) > 5000 || Math.abs(a.p[0][1] - b.p[0][1]) > 5000) continue;
  const [u, v] = [way(a.p), way(b.p)], along = Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.96;
  const ends = [a.p[0], a.p[a.p.length - 1]].some((p) => [b.p[0], b.p[b.p.length - 1]].some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 6));
  const beside = () => a.p.some((p, k) => { const d = away(p, b.p); return d < SHARED_M && Math.abs(a.z[k] - b.z[b.p.reduce((m, q, n) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(b.p[m][0] - p[0], b.p[m][1] - p[1]) ? n : m), 0)]) < LEVEL_M; });
  if ((ends || along) && (ends || beside())) runs[root(i)].owner = root(j);
}

// ── What is known of them ──────────────────────────────────────────────────
if (!fs.existsSync(saved)) {
  const query = `[out:json][timeout:170];area["ISO3166-1"="PT"][admin_level=2]->.pt;way(area.pt)[railway~"^(rail|narrow_gauge)$"][bridge];out tags geom qt;`;
  const reply = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: query }), headers: { "User-Agent": "railway-geometry-script/1.0" } });
  if (!reply.ok) throw new Error(`the map answered ${reply.status}`);
  fs.writeFileSync(saved, await reply.text());
}
const mapped: Seen[] = JSON.parse(fs.readFileSync(saved, "utf8")).elements.filter((e: any) => e.tags?.railway && e.tags.bridge && e.geometry).map((e: any) => ({ tags: e.tags, at: e.geometry.map((g: any) => project(g.lat, g.lon)) }));
const squares = new Map<string, LandSquare | null>(), { cellM } = json("network/index.json");
const ground = (x: number, y: number) => {
  const id = `${Math.floor(x / cellM)}_${Math.floor(y / cellM)}`, file = path.join(ROOT, "scenery/ground", `${id}.json`);
  if (!squares.has(id)) squares.set(id, fs.existsSync(file) ? new LandSquare(JSON.parse(fs.readFileSync(file, "utf8")), cellM) : null);
  return squares.get(id)?.at(x, y) ?? NaN;
};

const bridges = [...Map.groupBy(runs, (_, i) => root(i)).values()].map((all) => {
  // The axis: the longest row of pieces that join end to end, made longer where another track is on the bridge sooner.
  const left = [...all].sort((a, b) => long(b.p) - long(a.p)), axis = [...left.shift()!.p];
  for (let grew = true; grew;) {
    grew = false;
    for (const r of left) for (const p of [r.p, r.p.toReversed()]) {
      const [head, tail] = [axis[0], axis[axis.length - 1]], joins = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 6, on = way(p);
      if (joins(tail, p[0]) && on[0] * way(axis.slice(-4))[0] + on[1] * way(axis.slice(-4))[1] > 0.9) axis.push(...p.slice(1));
      else if (joins(head, p[p.length - 1]) && on[0] * way(axis.slice(0, 4))[0] + on[1] * way(axis.slice(0, 4))[1] > 0.9) axis.unshift(...p.slice(0, -1));
      else continue;
      left.splice(left.indexOf(r), 1); grew = true;
      break;
    }
  }
  for (const end of [0, 1]) {
    const tip = end ? axis[axis.length - 1] : axis[0], [dx, dy] = way(end ? axis.slice(-3) : axis.slice(0, 3)).map((v) => (end ? v : -v));
    const more = Math.max(0, ...left.flatMap((r) => r.p.map(([x, y]) => (Math.abs((x - tip[0]) * dy - (y - tip[1]) * dx) < 40 ? (x - tip[0]) * dx + (y - tip[1]) * dy : 0))));
    if (more > 0.5) { const p: P = [tip[0] + dx * more, tip[1] + dy * more]; if (end) axis.push(p); else axis.unshift(p); }
  }
  const tags = Object.assign({}, ...mapped.filter((m) => all.some((r) => { const mid = r.p[r.p.length >> 1]; return Math.abs(mid[0] - m.at[0][0]) < 5000 && away(mid, m.at) < 4; })).map((m) => m.tags)) as Record<string, string>;
  const high = Math.max(0, ...all.flatMap((r) => r.p.map(([x, y], i) => r.z[i] - ground(x, y))).filter(Number.isFinite));
  return { all, axis, tags, high, lengthM: long(axis), line: all[0].line, tracks: Math.max(...axis.map((q) => all.filter((r) => away(q, r.p) < SHARED_M).length)) };
}).sort((a, b) => b.lengthM - a.lengthM);

if (list) for (const b of bridges) if (b.lengthM >= Number(list)) console.log([Math.round(b.lengthM), Math.round(b.high), b.tracks, ...b.axis[b.axis.length >> 1].map(Math.round), b.line.replace(/ - Via.*/, ""), b.tags["bridge:name"] ?? "", b.tags["bridge:structure"] ?? "", (b.tags.start_date ?? "").slice(0, 4), b.tags.wikidata ?? ""].join("|"));
console.log(`${bridges.length} bridges of ${runs.length} pieces`);

// ── Of which kind each is ──────────────────────────────────────────────────
interface Built { kind: BridgeKind; spans?: number[]; haunch?: number; depth?: number; paint?: BridgePaint; arched?: boolean; towers?: number[] }
interface Told extends Built { near: P; name: string; parts?: (Built & { m: number })[]; source: string }
const told: Told[] = YAML.parse(fs.readFileSync(path.join(ROOT, "network/bridges.yaml"), "utf8")).bridges;
/** Built since, a bridge is of concrete; and so is one that was made anew for a second track or for the wires, as most of the older ones on such lines were. */
const NEW = 1940;

function assumed({ lengthM: m, high, tracks, tags }: (typeof bridges)[number]): BridgeKind {
  const old = Number((tags.start_date ?? "1890").slice(0, 4)) < NEW && tracks === 1;
  if (tags["bridge:structure"] === "truss") return "truss";
  if (tags["bridge:structure"] === "arch") return "arches";
  // A great truss that is none is seen at once, a plain girder is not: only where little else would have reached.
  if (old) return m <= 16 ? (high >= 4.5 ? "arches" : "girder") : m >= 60 && high >= 20 ? "truss" : "girder";
  return m <= 16 ? "slab" : m < 70 || high < 14 ? "beams" : "box";
}

/** Fewer points for a line: none further from it than this (m). */
const TRUE_M = 0.12;
function simple(p: P[]): P[] {
  if (p.length < 3) return p;
  const far = p.slice(1, -1).map((q) => away(q, [p[0], p[p.length - 1]])), most = Math.max(...far), i = far.indexOf(most) + 1;
  return most < TRUE_M ? [p[0], p[p.length - 1]] : [...simple(p.slice(0, i + 1)), ...simple(p.slice(i)).slice(1)];
}
const packed = (v: number[]) => { const dm = v.map((n) => Math.round(n * 10)); return dm.map((n, i) => (i ? n - dm[i - 1] : n)); };

/** A line from one distance along it to another. */
function cut(p: P[], from: number, to: number): P[] {
  const at = (m: number): P => { let run = 0; for (let i = 1; ; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (run + l >= m || i === p.length - 1) { const f = (m - run) / l; return [p[i - 1][0] + f * (p[i][0] - p[i - 1][0]), p[i - 1][1] + f * (p[i][1] - p[i - 1][1])]; } run += l; } };
  let run = 0;
  return [at(from), ...p.filter((q, i) => { run += i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0; return run > from + 1 && run < to - 1; }), at(to)];
}

/** For one that hangs from cables: down the middle of its tracks, and how high these lie. */
function hung(p: P[], all: Run[]) {
  const on = p.map(([x, y], i) => {
    const [dx, dy] = way(p.slice(Math.max(0, i - 1), i + 2)), met = all.flatMap((r) => r.p.map((q, k) => ({ along: Math.abs((q[0] - x) * dx + (q[1] - y) * dy), off: (q[0] - x) * dy - (q[1] - y) * dx, z: r.z[k] }))).filter((m) => m.along < 6 && Math.abs(m.off) < 12), offs = met.map((m) => m.off), mid = met.length ? (Math.min(...offs) + Math.max(...offs)) / 2 : 0;
    return { at: [x + dy * mid, y - dx * mid] as P, z: met.length ? met.reduce((sum, m) => sum + m.z, 0) / met.length : NaN };
  }).filter((q) => Number.isFinite(q.z));
  return { line: on.map((q) => q.at), z: on.map((q) => q.z) };
}

const used = new Set<Told>(), out = bridges.flatMap((b) => {
  const known = told.find((t) => away(t.near, b.axis) < 25), how = known ? "photograph" : b.tags["bridge:structure"] ? "map" : "assumed";
  if (known) used.add(known);
  const parts = known?.parts ?? [{ ...(known ?? { kind: assumed(b) }), m: b.lengthM }], whole = parts.reduce((sum, q) => sum + q.m, 0);
  let from = 0;
  return parts.map(({ m, kind, spans, haunch, depth, paint, arched, towers }, i) => {
    const to = from + (m * b.lengthM) / whole, piece = cut(b.axis, from, to), { line, z } = kind === "suspension" ? hung(piece.flatMap((q, k) => (k ? [[(q[0] + piece[k - 1][0]) / 2, (q[1] + piece[k - 1][1]) / 2] as P, q] : [q])), b.all) : { line: simple(piece), z: null };
    from = to;
    return {
      x: packed(line.map((q) => q[0])), y: packed(line.map((q) => q[1])), ...(z && { z: packed(z) }), high: Math.round(b.high), kind, how, ...(i && { after: true }), ...(i + 1 < parts.length && { before: true }),
      ...(spans && { spans }), ...(haunch && { haunch }), ...(depth && { depth }), ...(paint && { paint }), ...(arched && { arched }), ...(towers && { towers }),
    };
  });
});
for (const t of told) if (!used.has(t)) throw new Error(`no bridge at ${t.near} for ${t.name}`);
fs.writeFileSync(path.join(ROOT, "network/bridges.json"), `{"source":"network/bridges.yaml (photographs); bridge:structure and start_date of © OpenStreetMap contributors, ODbL; the rest assumed by age, length and height","bridges":[\n${out.map((b) => JSON.stringify(b)).join(",\n")}\n]}\n`);
console.log(Object.entries(Object.groupBy(out, (b) => `${b.kind} (${b.how})`)).map(([k, v]) => `${k} ${v!.length}`).join(", "));
