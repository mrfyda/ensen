// BORES — which covered tracks share a tunnel, how big it is, and what lies over it.
// tools/network_tunnels.py, for the part of a line that is being driven.
//
// The map tags stretches of track. Those side by side on one level are one bore. What
// lies over it is judged from the land, which is the bare earth:
//   slab   up to 15 m long, or the land over it mostly lower than its roof would be: a
//          road or a building across a cutting
//   box    under the land, but nowhere deep, or wider than an arch is built
//   arch   anything else: a tunnel through a hill
// A bore may end in another, where tracks from two mouths come together. At a station it goes
// round the platforms. ASSUMED: every size.

import type { Alignment, TrackPlan } from "./alignment.ts";
import type { Bore } from "./tunnels.ts";

/** A track, and what is over each of its points: a tunnel, a bridge under it, and wires from each point to the next. */
export interface Laid {
  p: number[];
  z: number[];
  dark: boolean[];
  bridge: boolean[];
  wired: boolean[];
  /** The same wires as [first point, last point, volts]. */
  wiredAs?: number[][];
}

const STEP_M = 5;
const SHORT_M = 15, SHALLOW_M = 6.5, DEEP_M = 10;
/** Closer tracks share a bore, further ones never do; in between it takes a wall that lasts. */
const THIN_M = 8, WIDE_M = 10, LASTS_M = 80;
/** Closer than this to an open track no wall fits between: that one is in there too. */
const TIGHT_M = 4.9;
/** A higher track no further out than this from the last one inside lies on the roof; up to the second it stands beside the wall, which makes room for it. */
const OVER_M = 3.7, BY_WALL_M = 4.95;
/** From the first track to the last: more than an arch is built over. */
const SPAN_M = 16;
const LEVEL_M = 1.5;
/** So much closer to a track than usual a wall can stand; and further off than anything beside it. */
const NARROW_M = 0.5, FAR_M = 1e4;
/** A platform that reaches no further into a tunnel than a coach is long ends at its mouth. */
const REACHES_M = 25;
const SIDE_M = 2.6, SPRING_M = 2.2, WIRE_M = 5.5;
/** The most by which two of them reach into each other for that. */
const OVERLAP_M = 15;
/** Places either side over which a changing width is eased. */
const EVEN = 3;

interface Met { off: number; z: number; dark: boolean; wired: boolean }
interface Group { left: number; right: number; z: number; wired: boolean; up: number; least: number; most: number; stop?: boolean }
type Found = Map<number, Group>;
/** A platform across our path. */
interface Across { left: number; right: number; z: number }

/** The bores between two distances. */
export function findBores(line: Alignment, tracks: Laid[], from: number, to: number, platforms: Pick<TrackPlan["platforms"][number], "outline" | "z">[] = []): Bore[] {
  const rows = crossings(line, tracks, from, to);
  const met = new Map([...rows].flatMap(([k, row]): [number, Met[][]][] => (row.some((m) => m.dark) ? [[k, floors(row.filter((m) => m.dark))]] : [])));
  const places = [...met.keys()].sort((a, b) => a - b), stops = platformsAcross(line, platforms, met), walls = wallsBetween(met, places, stops), found: Found[] = [];
  const row = (k: number) => rows.get(k) ?? [];
  const mine = (k: number, g: Group) => row(k).filter((m) => m.dark && Math.abs(m.z - g.z) < LEVEL_M && g.left - 1 < m.off && m.off < g.right + 1);
  const outAt = (k: number, tracks: Met[]) => tracks.some((m) => row(k).some((o) => !o.dark && Math.abs(o.z - m.z) < LEVEL_M && Math.abs(o.off - m.off) < 1.5));

  let last: Found[] = [];
  for (const k of places) {
    const groups: Group[] = [];
    met.get(k)!.forEach((floor, n) => floor.forEach(({ off, z, wired }, i) => {
      const g = groups[groups.length - 1];
      if (i && !walls.has(`${k},${n},${i - 1}`)) { g.right = off; g.wired ||= wired; } else groups.push({ left: off, right: off, z, wired, up: Infinity, least: -Infinity, most: Infinity });
    }));
    for (const g of groups) {
      for (const { off, z, dark } of [...row(k), ...row(k).toReversed()]) {
        if (Math.abs(z - g.z) < LEVEL_M) {
          if (!dark && g.left - TIGHT_M < off && off < g.right + TIGHT_M) { g.left = Math.min(g.left, off); g.right = Math.max(g.right, off); }
        } else if (z > g.z && g.left - OVER_M < off && off < g.right + OVER_M) g.up = Math.min(g.up, z - g.z);
        else if (dark && Math.abs(z - g.z) < 9) { if (off < g.left - OVER_M) g.least = Math.max(g.least, (off + g.left) / 2 + SIDE_M); else if (off > g.right + OVER_M) g.most = Math.min(g.most, (off + g.right) / 2 - SIDE_M); }
        else if (z > g.z && z < g.z + 9) { if (off < g.left) g.least = Math.max(g.least, off + BY_WALL_M); else g.most = Math.min(g.most, off - BY_WALL_M); }
      }
      // Its walls stand behind the platforms.
      for (const p of stops.get(k) ?? []) if (besides(p, g)) { g.left = Math.min(g.left, p.left + SIDE_M); g.right = Math.max(g.right, p.right - SIDE_M); g.stop = true; }
    }
    /** Whether a track of `now` passes a mouth on the way to place `j`, where the bore is `was`. */
    const mouthBetween = (j: number, k: number, now: Group, was: Group) =>
      outAt(j, mine(k, now).filter((m) => !(was.left - TIGHT_M < m.off && m.off < was.right + TIGHT_M)));
    const pairs = groups.flatMap((g, i) => last.flatMap((b, j) => {
      const was = b.get(k - 1);
      return was && Math.abs(g.z - was.z) < LEVEL_M && g.left - SIDE_M < was.right + SIDE_M && was.left - SIDE_M < g.right + SIDE_M
        ? [{ apart: Math.abs(g.left + g.right - was.left - was.right), i, j, was }] : [];
    })).sort((a, b) => a.apart - b.apart || a.i - b.i || a.j - b.j);
    const on = new Map<number, Found>(), gone = new Set<number>();
    for (const { i, j, was } of pairs) {
      if (on.has(i) || gone.has(j) || mouthBetween(k - 1, k, groups[i], was) || mouthBetween(k, k - 1, was, groups[i])) continue;
      on.set(i, last[j]); gone.add(j);
    }
    groups.forEach((g, i) => {
      if (!on.has(i)) { const b: Found = new Map(); on.set(i, b); found.push(b); }
      on.get(i)!.set(k, g);
    });
    last = [...on.values()];
  }

  /** One or two places cut off the end of another bore by tags that do not start together. */
  const sliver = (b: Found) => {
    const at = [...b.keys()], a = Math.min(...at), z = Math.max(...at);
    return b.size < 3 && ([[a - 1, b.get(a)!], [z + 1, b.get(z)!]] as const).some(([n, g]) => found.some((c) => {
      const o = c.get(n);
      return o && c !== b && Math.abs(o.z - g.z) < LEVEL_M && o.left - SIDE_M < g.right && g.left < o.right + SIDE_M;
    }));
  };
  return meeting(found.filter((b) => !sliver(b)).map((b): Bore => {
    const at = [...b.keys()].sort((p, q) => p - q), a = at[0], z = at[at.length - 1], each = at.length > 1 ? at : [a, a];
    const g = each.map((k) => b.get(k)!), start = a * STEP_M - STEP_M / 2, end = z * STEP_M + STEP_M / 2;      // the ends lie anywhere between two places
    const over = g.map((v, i) => line.groundAt(start + ((end - start) * i) / (g.length - 1), (v.left + v.right) / 2) - v.z), wide = g.map((v) => v.right - v.left);
    const kind = end - start <= SHORT_M || median(over) < SHALLOW_M ? "slab" : Math.max(...over) < DEEP_M || median(wide) > SPAN_M ? "box" : "arch";
    const held = (v: number[], pick: (...v: number[]) => number) => (v.some(Number.isFinite) ? ease(v.map((n) => (Number.isFinite(n) ? n : n < 0 ? -FAR_M : FAR_M)), pick) : null), least = held(g.map((v) => v.least), Math.max), most = held(g.map((v) => v.most), Math.min);
    const left = ease(g.map((v) => v.left), Math.min).map((v, i) => Math.max(v, Math.min(least?.[i] ?? v, g[i].left + NARROW_M))), right = ease(g.map((v) => v.right), Math.max).map((v, i) => Math.min(v, Math.max(most?.[i] ?? v, g[i].right - NARROW_M))), wired = g.some((v) => v.wired);
    const low = ease(g.map((v) => (v.up < Infinity ? v.up - 1.1 : 99)), Math.min), stop = at.filter((k) => b.get(k)!.stop);
    return {
      kind, from: start, to: end, opens: [outAt(a - 1, mine(a, g[0])), outAt(z + 1, mine(z, g[g.length - 1]))], wired,
      left, right, z: g.map((v) => v.z), roof: left.map((v, i) => Math.min(roofOver(kind, (right[i] - v) / 2, wired), low[i])),
      ...(stop.length && { stop: [stop[0] * STEP_M, stop[stop.length - 1] * STEP_M] }),
    };
  })).sort((p, q) => p.from - q.from || p.left[0] - q.left[0]);
}

/** Tags of tracks side by side do not end together: a tunnel that goes on as a covered way ends where that begins, or a step in the hill over it would lie across the way. */
function meeting(bores: Bore[]): Bore[] {
  for (const b of bores) for (const o of bores) {
    if (b.kind === "slab" || o.kind !== "slab" || Math.abs(o.z[0] - b.z[b.z.length - 1]) > 2 * LEVEL_M || Math.min(...b.left) > Math.max(...o.right) || Math.max(...b.right) < Math.min(...o.left)) continue;
    const [from, to] = [o.from < b.from && o.to > b.from && o.to < b.from + OVERLAP_M ? o.to : b.from, o.to > b.to && o.from < b.to && o.from > b.to - OVERLAP_M ? o.from : b.to];
    if ((from === b.from && to === b.to) || to - from < 2 * OVERLAP_M) continue;
    const n = b.z.length - 1, rows = Math.max(1, Math.round((n * (to - from)) / (b.to - b.from))), cut = (v: number[]) => Array.from({ length: rows + 1 }, (_, i) => { const f = ((from + ((to - from) * i) / rows - b.from) / (b.to - b.from)) * n, k = Math.min(n - 1, Math.floor(f)); return v[k] + (f - k) * (v[k + 1] - v[k]); });
    Object.assign(b, { left: cut(b.left), right: cut(b.right), z: cut(b.z), roof: cut(b.roof), from, to });
  }
  return bores;
}

/** Where tracks cross each STEP_M of the line. */
function crossings(line: Alignment, tracks: Laid[], from: number, to: number): Map<number, Met[]> {
  const out = new Map<number, Met[]>();
  for (const t of tracks) {
    const { s, off } = line.trace(t.p);
    for (let i = 0; i + 1 < s.length; i++) {
      const a = Math.min(s[i], s[i + 1]) / STEP_M, b = Math.max(s[i], s[i + 1]) / STEP_M;
      if (b * STEP_M < from || a * STEP_M > to || b <= a) continue;
      for (let k = Math.ceil(a); k <= Math.floor(b); k++) {
        const f = (k * STEP_M - s[i]) / (s[i + 1] - s[i]), list = out.get(k), here: Met = { off: off[i] + f * (off[i + 1] - off[i]), z: t.z[i] + f * (t.z[i + 1] - t.z[i]), dark: t.dark[i] && t.dark[i + 1], wired: t.wired[i] };
        if (list) list.push(here); else out.set(k, [here]);
      }
    }
  }
  return out;
}

/** A row of tracks as rows on one level each, left to right. */
function floors(met: Met[]): Met[][] {
  const out: Met[][] = [];
  for (const m of [...met].sort((a, b) => a.z - b.z)) {
    const last = out[out.length - 1];
    if (last && m.z - last[last.length - 1].z < LEVEL_M) last.push(m); else out.push([m]);
  }
  return out.map((v) => v.sort((a, b) => a.off - b.off));
}

/** Whether a platform is where the wall beside these tracks would be. */
const besides = (p: Across, g: Across) => Math.abs(p.z - g.z) < LEVEL_M && p.left < g.right + SIDE_M && p.right > g.left - SIDE_M;

/** Where platforms beside covered tracks lie across each STEP_M of the line. */
function platformsAcross(line: Alignment, platforms: Pick<TrackPlan["platforms"][number], "outline" | "z">[], met: Map<number, Met[][]>): Map<number, Across[]> {
  const out = new Map<number, Across[]>();
  for (const { outline: p, z } of platforms) {
    const { s, off } = line.trace([...p, p[0], p[1]]), across = new Map<number, Across>();
    for (let i = 0; i + 1 < s.length; i++) for (let k = Math.ceil(Math.min(s[i], s[i + 1]) / STEP_M); k <= Math.floor(Math.max(s[i], s[i + 1]) / STEP_M); k++) {
      const at = off[i] + ((k * STEP_M - s[i]) / (s[i + 1] - s[i] || 1)) * (off[i + 1] - off[i]), was = across.get(k);
      across.set(k, { left: Math.min(at, was?.left ?? at), right: Math.max(at, was?.right ?? at), z: z[i] });
    }
    const covered = [...across].filter(([k, a]) => met.get(k)?.some((row) => row.some((m) => besides(a, { left: m.off, right: m.off, z: m.z }))));
    if (covered.length * STEP_M > REACHES_M) for (const [k, a] of covered) out.set(k, [...(out.get(k) ?? []), a]);
  }
  return out;
}

/** Which gaps between neighbours have a wall in them, as "place,floor,gap". Tracks that part to go round a platform have none until they meet again. */
function wallsBetween(met: Map<number, Met[][]>, places: number[], stops: Map<number, Across[]>): Set<string> {
  interface Chain { k: number; middle: number; z: number; at: { key: string; wide: boolean; round: boolean }[] }
  const chains: Chain[] = [];
  let last: Chain[] = [];
  for (const k of places) {
    const now: Chain[] = [];
    met.get(k)!.forEach((row, n) => row.slice(1).forEach((v, i) => {
      const u = row[i], gap = v.off - u.off, middle = (u.off + v.off) / 2, between = (stops.get(k) ?? []).filter((p) => Math.abs(p.z - u.z) < LEVEL_M && p.left > u.off && p.right < v.off);
      if (gap < THIN_M) return;
      let chain = last.find((c) => c.k === k - 1 && Math.abs(c.middle - middle) < 2 && Math.abs(c.z - u.z) < LEVEL_M && !now.includes(c));
      if (!chain) chains.push(chain = { k, middle, z: u.z, at: [] });
      Object.assign(chain, { k, middle, z: u.z });
      chain.at.push({ key: `${k},${n},${i}`, wide: gap >= WIDE_M, round: between.length > 0 && between.reduce((left, p) => left - (p.right - p.left), gap) < THIN_M });
      now.push(chain);
    }));
    last = now;
  }
  return new Set(chains.filter((c) => !c.at.some((a) => a.round)).flatMap((c) => c.at.filter((a) => a.wide || c.at.length * STEP_M >= LASTS_M).map((a) => a.key)));
}

/** Values that change no faster than they have to, and never the wrong side of the ones given. */
function ease(v: number[], pick: (...v: number[]) => number): number[] {
  const around = (list: number[], i: number) => Array.from({ length: 2 * EVEN + 1 }, (_, k) => list[Math.max(0, Math.min(list.length - 1, i + k - EVEN))]);
  const most = v.map((_, i) => pick(...around(v, i)));
  return most.map((_, i) => around(most, i).reduce((a, b) => a + b, 0) / (2 * EVEN + 1));
}

/** Height of a bore's middle above the rail: enough for the wires and the corners of a train on its outer track, `half` m from the middle. */
export function roofOver(kind: Bore["kind"], half: number, wired: boolean): number {
  if (kind !== "arch") return wired ? WIRE_M + 0.9 : 5.2;
  const wall = half + SIDE_M;
  return SPRING_M + Math.max(...[[half + 0.9, wired ? WIRE_M + 0.6 : 4.7], [half + 1.5, 4.4]].map(([off, high]) => (high - SPRING_M) / Math.sqrt(1 - (off / wall) ** 2)));
}

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b), i = s.length >> 1;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}
