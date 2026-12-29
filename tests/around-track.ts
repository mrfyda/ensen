// What stands too near any track that is there, not only the one being driven, what hangs with nothing
// under it, and masts that stand or reach wrongly. For world-all.ts: works on what a WorldBuilder made.

import { BridgeBook } from "../src/route/bridge-book.ts";
import { createOverheadLine, supports } from "../src/route/overhead-line.ts";

import type { BufferGeometry } from "three";
import type { NetworkBridges } from "../schemas/types.js";
import type { BridgePlan } from "../src/route/bridges.ts";
import type { Stretch } from "../src/route/near-track.ts";
import type { Part } from "../src/route/world-parts.ts";

export interface Laid { x: number; y: number; z: number; open: boolean; deck: boolean }
export interface Fault { x: number; y: number; what: string; note?: string }
interface Spot extends Laid { ux: number; uy: number; track: number }

/** What a train takes up beside the middle of its track and over its rails (m). */
const WIDE_M = 1.6, FROM_M = 0.3, TO_M = 4.2;
/** Two tracks at one height and no further apart have nothing between them but masts and signals (m). */
const TOGETHER_M = 7.5, LEVEL_M = 0.7;
const FINE_M = 0.5, CELL_M = 4;
/** The longest any span of a kind may be that is not known to be longer (m). */
const LONGEST_M: Record<string, number> = { slab: 24, beams: 46, box: 75, girder: 46, arches: 52, truss: 66, through: 90, double: 66 };

/** Every metre of the tracks near a stretch, to be found by place. */
export class Tracks {
  private readonly cells = new Map<number, Spot[]>();
  constructor(laid: Laid[]) {
    for (let i = 1, track = 0; i < laid.length; i++) {
      const [a, b] = [laid[i - 1], laid[i]], l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l > 8 || !l) { track++; continue; }
      for (let m = 0; m < l; m++) {
        const f = m / l, s: Spot = { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y), z: a.z + f * (b.z - a.z), open: a.open, deck: a.deck && b.deck, ux: (b.x - a.x) / l, uy: (b.y - a.y) / l, track }, key = Tracks.key(s.x, s.y), list = this.cells.get(key);
        if (list) list.push(s); else this.cells.set(key, [s]);
      }
    }
  }
  private static key(x: number, y: number) { return Math.floor(x / CELL_M) * 1e6 + Math.floor(y / CELL_M); }
  /** The tracks that pass a place: how far right of each it is, and how high over its rails. */
  passing(x: number, y: number, z: number, reachM = 7): { off: number; up: number; at: Spot }[] {
    const best = new Map<number, { off: number; up: number; at: Spot; along: number }>(), n = Math.ceil(reachM / CELL_M);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const at of this.cells.get(Tracks.key(x + a * CELL_M, y + b * CELL_M)) ?? []) {
      const dx = x - at.x, dy = y - at.y, along = Math.abs(dx * at.ux + dy * at.uy), off = dx * at.uy - dy * at.ux;
      if (along > 0.8 || Math.abs(off) > reachM) continue;
      const known = best.get(at.track);
      if (!known || along < known.along) best.set(at.track, { off, up: z - at.z, at, along });
    }
    return [...best.values()];
  }
}

/** Places all over every triangle. */
function each(g: BufferGeometry, at: { x: number; y: number; z: number }, see: (x: number, y: number, z: number) => void): void {
  const a = g.getAttribute("position").array, index = g.index?.array;
  if (!index) return;
  for (let t = 0; t < index.length; t += 3) {
    const [o, p, q] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]], u = [0, 1, 2].map((k) => a[p + k] - a[o + k]), v = [0, 1, 2].map((k) => a[q + k] - a[o + k]);
    const n = Math.min(60, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v)) / FINE_M));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) see(a[o] + (i / n) * u[0] + (j / n) * v[0] + at.x, at.y - (a[o + 2] + (i / n) * u[2] + (j / n) * v[2]), a[o + 1] + (i / n) * u[1] + (j / n) * v[1] + at.z);
  }
}

/** Whether something stands in the room of a train on any track, or like a fence between two tracks that belong together: one fault for every ten metres or so. */
export function tooNear(what: string, g: BufferGeometry | null, at: { x: number; y: number; z: number }, tracks: Tracks, fence: boolean): Fault[] {
  const found = new Map<string, Fault & { n: number }>(), add = (x: number, y: number, how: string, note: string) => { const key = `${how} ${Math.round(x / 10)} ${Math.round(y / 10)}`, known = found.get(key); if (known) known.n++; else found.set(key, { x, y, what: `${what} ${how}`, note, n: 1 }); };
  if (g) each(g, at, (x, y, z) => {
    const near = tracks.passing(x, y, z, fence ? 7 : 2.4);
    for (const { off, up } of near) if (Math.abs(off) < WIDE_M && up > FROM_M && up < TO_M) { add(x, y, "in the room of a train", `${off.toFixed(1)} m off, ${up.toFixed(1)} m up`); return; }
    if (!fence) return;
    const level = near.filter(({ up }) => up > FROM_M && up < 2.5);
    for (const a of level) for (const b of level) if (a.off * (a.at.ux * b.at.ux + a.at.uy * b.at.uy > 0 ? b.off : -b.off) < 0 && Math.abs(a.off) + Math.abs(b.off) < TOGETHER_M && Math.abs(a.at.z - b.at.z) < LEVEL_M) { add(x, y, "between two tracks", `${Math.abs(a.off).toFixed(1)} and ${Math.abs(b.off).toFixed(1)} m from them`); return; }
  });
  return [...found.values()].filter((f) => f.n > 3);
}

/** The parts of one length by what they are: steel of bridges comes before the masts, which the wires follow. */
export function named(parts: Part[]): [what: string, geometry: BufferGeometry, fence: boolean][] {
  const bed = parts.findIndex((p) => p.surface === "ballast");
  return parts.flatMap(({ surface, geometry }, i): [string, BufferGeometry, boolean][] => {
    if (!geometry) return [];
    if (surface === "mast") return parts[i + 1]?.surface === "wire" ? [["a mast", geometry, false]] : i < bed ? [["the steel of a bridge", geometry, true]] : [];
    return surface === "ashlar" || surface === "formwork" || surface === "deck" || surface === "concrete" ? [["the stone or concrete of a bridge", geometry, true]] : [];
  });
}

/** Feet of masts, which are blocks of concrete: in the air, or beside a low bridge instead of on it. */
export function feet(parts: Part[], at: { x: number; y: number; z: number }, tracks: Tracks, ground: (x: number, y: number) => number): Fault[] {
  const i = parts.findIndex((p, k) => p.surface === "mast" && parts[k + 1]?.surface === "wire"), g = parts[i]?.geometry, blocks = new Map<string, { x: number; y: number; z: number; n: number }>();
  if (!g) return [];
  const p = g.getAttribute("position").array, c = g.getAttribute("color");
  for (let k = 0; k < c.count; k++) if (c.getW(k) === 0 && c.getX(k) > 0.35 && c.getX(k) < 0.45) {
    const x = p[3 * k] + at.x, y = at.y - p[3 * k + 2], z = p[3 * k + 1] + at.z, key = `${Math.round(x / 1.5)} ${Math.round(y / 1.5)}`, b = blocks.get(key);
    if (b) { b.x += x; b.y += y; b.z = Math.min(b.z, z); b.n++; } else blocks.set(key, { x, y, z, n: 1 });
  }
  return [...blocks.values()].flatMap(({ x, y, z, n }): Fault[] => {
    x /= n; y /= n;
    const deck = tracks.passing(x, y, z, 4.4).filter((t) => t.at.deck).map((t) => ({ ...t, under: -t.up })).sort((a, b) => Math.abs(a.under) - Math.abs(b.under)), low = ground(x, y);
    if (deck.some((d) => d.under > 0.2 && d.under < 1.9)) return [];
    if (deck.some((d) => d.under >= 1.9 && d.at.z - low > 2.5 && Math.abs(d.off) < 3.6)) return [{ x, y, what: "a mast through the edge of a bridge", note: `foot ${deck[0].under.toFixed(1)} m under the rail` }];
    return z > low + 0.7 ? [{ x, y, what: "a mast in the air", note: `${(z - low).toFixed(1)} m over the ground` }] : [];
  });
}

/** Wires held from too far, from a mast of another height, or by nothing. */
export function arms(stretch: Stretch, tunnels: ConstructorParameters<typeof Object>[0], wireM: number, from: number, to: number): Fault[] {
  const over = createOverheadLine(stretch.line, stretch, tunnels as never, wireM, 0, [from, to]) as ReturnType<typeof createOverheadLine> & { held?(row: unknown): ReturnType<typeof supports>[] }, out: Fault[] = [];
  let before: number | null = null, passed: { off: number; z: number }[] = [];
  for (const row of over.rows) {
    if (row.s < from || row.s >= to) continue;
    const { met } = row, dc = met.some((m) => m.dc && m.wired), all = over.held?.(row) ?? [supports(met.map((m) => ({ off: m.off, wired: m.wired && !m.bore })), row.platforms, dc)];
    const held = new Set(all.flatMap((h) => [...h.arms.map((a) => a.track), ...h.hung.flatMap((v) => v.tracks), ...((h as { under?: { track: number }[] }).under ?? []).map((u) => u.track)]));
    for (const { arms: list } of all) for (const { mast, track } of list) {
      const m = met[track], beside = met.reduce((a, b) => (Math.abs(b.off - mast) < Math.abs(a.off - mast) ? b : a));
      // Half of the widest gap that one mast in an island platform serves.
      if (Math.abs(mast - m.off) > 6.8) out.push({ x: m.x, y: m.y, what: "an arm too long", note: `${Math.abs(mast - m.off).toFixed(1)} m` });
      else if (!over.held && Math.abs(beside.z - m.z) > 1.5) out.push({ x: m.x, y: m.y, what: "a mast that stands as high as another track", note: `${Math.abs(beside.z - m.z).toFixed(1)} m` });
    }
    // One row can pass a track by; two in turn leave its wire hanging.
    const loose = met.filter((m, i) => m.wired && !m.bore && !held.has(i));
    for (const m of loose) if (passed.some((q) => Math.abs(q.off - m.off) < 2 && Math.abs(q.z - m.z) < 1.5)) out.push({ x: m.x, y: m.y, what: "a wire that nothing holds" });
    passed = loose;
    if (met.some((m) => m.wired && Math.abs(m.off) < 0.5)) { if (before !== null && row.s - before > 75) out.push({ x: row.x, y: row.y, what: "a mast missing", note: `${(row.s - before).toFixed(0)} m without one` }); before = row.s; }
  }
  return out;
}

/** Spans longer than anything of their kind. */
export function unheld(plan: BridgePlan, what: string): Fault[] {
  // The great box over the Douro at Porto has longer ones.
  if (plan.kind === "suspension" || plan.haunch) return [];
  return plan.supports.slice(1).flatMap((to, i) => {
    const from = plan.supports[i], long = to - from, { x, y } = plan.body.placeAt((from + to) / 2, 0);
    return long > LONGEST_M[plan.kind] && plan.body.carries(from, to) ? [{ x, y, what: `${what} with nothing under it`, note: `${plan.kind}, ${long.toFixed(0)} m` }] : [];
  });
}

/** The railway's bridges of a stretch, as the world has them. */
export function railBridges(data: NetworkBridges, stretch: Stretch, ground: (x: number, y: number) => number, tracks: Tracks): BridgePlan[] {
  const low = (x: number, y: number, a: number, b: number) => !tracks.passing(x, y, 0, 3.4).some(({ at }) => a < at.z + 4.6 && b > at.z - 0.5);
  return new BridgeBook(data).under(stretch.bridges, { ground, free: low });
}
