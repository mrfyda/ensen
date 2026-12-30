// What the railway's tunnels are lined with: network/tunnels.json, one record for each, however many tracks and pieces
// of map it has. Where they are comes from the network; what they look like, in this order, from network/tunnels.yaml
// (photographs, descriptions) or a rule by age, length and rock (ASSUMED).
//
//   node tools/tunnels.ts OSM [--list]     OSM: a saved Overpass reply with the ways of railway=rail|narrow_gauge that have
//                                          tunnel=*, with tags and geometry; asked for if the file is not there

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import YAML from "yaml";

import { unpack } from "../src/content/packed.ts";
import { project } from "./project.ts";

import type { TunnelLook } from "../src/route/tunnel-lining.ts";

const ROOT = path.join(import.meta.dirname, ".."), { values: { list }, positionals: [saved] } = parseArgs({ allowPositionals: true, options: { list: { type: "boolean" } } });
const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
type P = [x: number, y: number];

/** Shorter ones are roads and houses across a cutting, all taken for concrete (m). */
const LEAST_M = 25;
/** Tracks closer than this are in one tunnel, and places of it are kept so far apart (m). */
const SHARED_M = 11, APART_M = 50;

// ── The network's tunnels, by the piece of track ───────────────────────────
interface Bit { p: P[]; m: number; line: string; owner: number }
const bits: Bit[] = [];
for (const file of fs.readdirSync(path.join(ROOT, "network/pieces"))) {
  const piece = json(`network/pieces/${file}`);
  for (const s of piece.sections ?? []) {
    if (!s.tunnels) continue;
    const x = unpack(s.x), y = unpack(s.y), at = [0];
    for (let i = 1; i < x.length; i++) at.push(at[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
    for (const [u, v] of s.tunnels) {
      const on = at.flatMap((m, i) => (m >= u - 0.1 && m <= v + 0.1 ? [i] : []));
      if (on.length > 1) bits.push({ p: on.map((i): P => [x[i], y[i]]), m: v - u, line: piece.lines[s.line] ?? "", owner: bits.length });
    }
  }
}
const root = (i: number): number => (bits[i].owner === i ? i : (bits[i].owner = root(bits[i].owner)));
const near = (p: P, q: P[], m: number) => q.some(([x, y]) => Math.abs(x - p[0]) < m && Math.hypot(x - p[0], y - p[1]) < m);
for (let i = 0; i < bits.length; i++) for (let j = 0; j < i; j++) if (Math.abs(bits[i].p[0][0] - bits[j].p[0][0]) < 5000 && bits[i].p.some((p) => near(p, bits[j].p, SHARED_M))) bits[root(i)].owner = root(j);

// ── What is known of them ──────────────────────────────────────────────────
if (!fs.existsSync(saved)) {
  const query = `[out:json][timeout:170];area["ISO3166-1"="PT"][admin_level=2]->.pt;way(area.pt)[railway~"^(rail|narrow_gauge)$"][tunnel];out tags geom qt;`;
  const reply = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: query }), headers: { "User-Agent": "railway-geometry-script/1.0" } });
  if (!reply.ok) throw new Error(`the map answered ${reply.status}`);
  fs.writeFileSync(saved, await reply.text());
}
const mapped = JSON.parse(fs.readFileSync(saved, "utf8")).elements.filter((e: any) => e.tags?.railway && e.tags.tunnel && e.geometry)
  .map((e: any) => ({ tags: e.tags as Record<string, string>, at: e.geometry.map((g: any) => project(g.lat, g.lon)) as P[] })) as { tags: Record<string, string>; at: P[] }[];
const { cells, cellM } = json("network/rock.json"), rockAt = ([x, y]: P): string => cells[`${Math.floor(x / cellM)}_${Math.floor(y / cellM)}`] ?? "";

const told: (TunnelLook & { near: P; name: string; source: string })[] = YAML.parse(fs.readFileSync(path.join(ROOT, "network/tunnels.yaml"), "utf8")).tunnels;
/** Built since, a tunnel is of concrete. */
const NEW = 1930;

/** More pieces of track than a tunnel through a hill was ever driven for: a cutting that was covered. */
const MANY = 5;

function assumed(year: number, m: number, rock: string, tracks: number): TunnelLook {
  if (year >= NEW || tracks >= MANY) return { walls: "concrete", vault: "concrete", front: "concrete" };
  // Hard rock stands by itself in a short, narrow tunnel; granite is what is cut where there is any, and brick what is easier to vault with elsewhere.
  if (HARD.has(rock)) return m < 130 && tracks === 1 ? { walls: "rock", vault: "rock", front: "stone" } : { walls: "ashlar", vault: "ashlar", front: "stone" };
  return { walls: "ashlar", vault: "brick", front: "stone" };
}
const HARD = new Set(["granite", "schist"]);

const used = new Set<object>(), out = [...Map.groupBy(bits, (_, i) => root(i)).values()].map((all) => ({ all, m: Math.max(...all.map((b) => b.m)) })).filter(({ m }) => m >= LEAST_M).map(({ all, m }) => {
  const at: P[] = [];
  for (const b of all) for (const p of b.p) if (!near(p, at, APART_M)) at.push([Math.round(p[0]), Math.round(p[1])]);
  const tags = Object.assign({}, ...mapped.filter((w) => all.some((b) => { const p = b.p[b.p.length >> 1]; return w.at.some((q, i) => i > 0 && away(p, w.at[i - 1], q) < 4); })).map((w) => w.tags)) as Record<string, string>;
  const known = told.find((t) => near(t.near, all.flatMap((b) => b.p), 30)), year = Number((tags.start_date ?? "1885").slice(0, 4)), rock = rockAt(at[0]);
  if (known) used.add(known);
  const { walls, vault, front, slab, lamps, main } = known ?? assumed(year, m, rock, all.length);
  if (list) console.log([Math.round(m), year, rock, `${walls}/${vault}`, known ? "known" : "", all[0].line.replace(/ - Via.*/, ""), tags["tunnel:name"] ?? "", at[0].join()].join("|"));
  return { x: at.map((p) => p[0]), y: at.map((p) => p[1]), how: known ? "photograph" : "assumed", walls, vault, front, ...(slab && { slab }), ...(lamps && { lamps }), ...(main && { main }) };
});
for (const t of told) if (!used.has(t)) throw new Error(`no tunnel at ${t.near} for ${t.name}`);
fs.writeFileSync(path.join(ROOT, "network/tunnels.json"), `{"source":"network/tunnels.yaml (photographs and descriptions); start_date of © OpenStreetMap contributors, ODbL; the rest assumed by age, length and rock","tunnels":[\n${out.map((t) => JSON.stringify(t)).join(",\n")}\n]}\n`);
console.log(Object.entries(Object.groupBy(out, (t) => `${t.walls}/${t.vault} (${t.how})`)).map(([k, v]) => `${k} ${v!.length}`).join(", "));

/** From a place to a straight piece (m). */
function away([x, y]: P, [ax, ay]: P, [bx, by]: P): number {
  const dx = bx - ax, dy = by - ay, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + f * dx - x, ay + f * dy - y);
}
