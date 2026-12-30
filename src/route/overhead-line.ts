// OVERHEAD LINE — where the masts stand and the wires run, over every electrified
// track near ours, and how they are drawn.
//
// Masts stand in rows square to our path. The layout is that of the design for the
// Douro line (APA, AIA 3412, opinion of September 2021): 3.2 m from track to mast,
// 2.9 at the least and more on platforms; 50, 40 or 30 m apart, 20 on bridges; on
// the left of single track, on both sides in stations. Double track has a mast
// outside each track, as OpenStreetMap maps them. Three tracks or more between masts
// hang from ropes across them, as photographs show at Campanhã, Ermesinde and Algés.
// In a tunnel wires hang from the roof.
// On the 1500 V Cascais line masts are lattices, and two tracks share a beam, as at
// Parede. ASSUMED: which curve gets which spacing, and every size not given above.

import { Frame, Ribbon } from "./ribbon.ts";
import { TRAIN_M, trainRoom } from "./train-room.ts";
import { Tunnels } from "./tunnels.ts";

import type { Alignment, TrackPlan } from "./alignment.ts";
import type { Place, Tint, Vec } from "./ribbon.ts";
import type { Bore } from "./tunnels.ts";

const SETBACK_M = 3.2, CLOSEST_M = 2.9;
const PLATFORM_SETBACK_M = 3.8, EDGE_M = 1.5;    // from the track, and from the edge, on a platform
const SHARED_M = 13;                             // a wider gap between tracks has a mast for each
const STAGGER_M = 0.2;                           // the wire runs from side to side, to wear the pantograph evenly
const CARRIER_M = 1.2, LOW_CARRIER_M = 0.35;     // of the carrying wire above the contact wire, at a mast and in a tunnel
const SPANS_M = [50, 40, 30, 20];
/** A track that runs further from our way than this (as a cosine) has rows of masts square to itself, so far apart (m). */
const CROSSES = 0.82, CROSS_SPAN_M = 40;
const SHARED_REACH_M = 14, LONGEST_ARM_M = 6.8, OVER_ANOTHER_M = 9.5, PAST_END_M = 9;
const LONG_BRIDGE_M = 40;
/** Up to here beyond the end of a bridge, and from so far before it, a mast keeps so far from its track, beside the abutment (m); and on a deck it stands on the ground where that is no further under the rail. */
const BRIDGE_END_M = 3, ABUTMENT_M = 1.5, ABUTS_M = 4, BY_END_M = 3.7, LOW_BRIDGE_M = 2;
/** From a track on a bridge to the edge a mast can stand on; and what lies on the deck there, under the rail (m). */
const ON_DECK_M = 3.3, DECK_M = 0.95;
/** Tracks further apart in height than this have masts of their own; so near the middle of another one no mast passes it, and nearer still to one on a bridge (m). */
const LEVEL_M = 2, PASSES_M = 2.6, PASSES_DECK_M = 4.7, DECK_THICK_M = 2.2;
const TUNNEL_SPAN_M = 30;
/** From the middle of any track to a mast, whatever way it runs, at least (m); and how far one is moved at a time, and how often, to stand clear. */
const ROOM_M = 2.1, SHIFT_M = 0.6, SHIFTS = 6;
/** The roof of a tunnel is so thick, no mast on one is shorter than this, and the block under a mast reaches so far to each side (m). */
const ROOF_M = 0.6, SHORTEST_M = 2, BLOCK_M = 0.35;
const APART_M = 12;                              // the closest two rows may stand
const JOIN_M = 1.2;
const DC_VOLTS = 3000;                           // below this it is the Cascais kind

// ── Placing ──────────────────────────────────────────────────────────────

/** Distances are metres right of our path. */
export interface Crossing { off: number; wired: boolean; /** Whether it lies on a bridge there, or just beyond the end of one. */ deck?: boolean; end?: boolean }
export interface Across { from: number; to: number }
export interface Supports {
  masts: number[];
  /** Tracks held by an arm from one mast; `track` is a place in the list given. */
  arms: { mast: number; track: number }[];
  /** Tracks hung between two masts. */
  hung: { from: number; to: number; tracks: number[] }[];
}

/**
 * What holds up the wires of one row of tracks, given from left to right. `beams`: two tracks hang from one beam, not from an arm each.
 * No mast stands in what is `taken`, and none further out from a track on a bridge than its deck reaches.
 */
export function supports(tracks: Crossing[], platforms: Across[] = [], beams = false, taken: Across[] = []): Supports {
  const n = tracks.length, out: Supports = { masts: [], arms: [], hung: [] };
  if (!tracks.some((t) => t.wired)) return out;

  /** Where a mast may stand between track g - 1 and track g. */
  const room = (g: number, onDeck = true): Across[] => {
    const lo = g ? tracks[g - 1].off + CLOSEST_M : tracks[0].off - (onDeck && tracks[0].deck ? ON_DECK_M : 12), hi = g < n ? tracks[g].off - CLOSEST_M : tracks[n - 1].off + (onDeck && tracks[n - 1].deck ? ON_DECK_M : 12);
    let free = lo <= hi ? [{ from: lo, to: hi }] : [];
    for (const { from, to } of platforms) {
      const edge = (at: number) => (tracks.some((t) => Math.abs(t.off - at) < 2.6) ? EDGE_M : 0.2);
      for (const [a, b] of [[from - 0.3, from + edge(from)], [to - edge(to), to + 0.3]]) {
        free = free.flatMap((f) => [{ from: f.from, to: Math.min(f.to, a) }, { from: Math.max(f.from, b), to: f.to }].filter((k) => k.to >= k.from));
      }
    }
    // A platform can take all of a deck's edge.
    return free.length || !onDeck || (g && g < n) ? free : room(g, false);
  };
  /** The same, clear of tracks at other heights: there may be none. */
  const clear = (g: number): Across[] => taken.reduce((free, { from, to }) => free.flatMap((f) => [{ from: f.from, to: Math.min(f.to, from) }, { from: Math.max(f.from, to), to: f.to }].filter((k) => k.to >= k.from)), room(g));
  const rooms = Array.from({ length: n + 1 }, (_, g) => clear(g));
  const spot = (g: number, want: number): number | null => (rooms[g].length ? rooms[g]
    .map(({ from, to }) => Math.max(from, Math.min(to, want)))
    .reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a)) : null);


  // Tracks with no room for a mast between them go together.
  const groups: [first: number, last: number][] = [];
  for (let i = 0; i < n; i++) {
    if (!i || rooms[i].length) groups.push([i, i]); else groups[groups.length - 1][1] = i;
  }
  const wanted = new Map<number, number[]>();        // gap -> tracks with a mast in it
  const want = (g: number, track: number) => wanted.set(g, [...(wanted.get(g) ?? []), track]);
  const lone: number[] = [];
  const ropes: { left: number; right: number; tracks: number[] }[] = [];
  for (const [a, b] of groups) {
    const wired = tracks.flatMap((t, i) => (t.wired && i >= a && i <= b ? [i] : []));
    if (!wired.length) continue;
    if (a === b) lone.push(a);
    else if (wired.every((i) => i === a || i === b) && !(beams && wired.length > 1)) for (const i of wired) want(i === a ? a : b + 1, i);
    else { want(a, a); want(b + 1, b); ropes.push({ left: a, right: b + 1, tracks: wired }); }
  }
  for (const i of lone) {
    const outer = i === 0 ? 0 : i === n - 1 ? n : -1;
    const side = outer >= 0 ? outer : wanted.has(i + 1) && !wanted.has(i) ? i + 1 : i;
    // On its other side where another track leaves no room on this one.
    want(rooms[side].length || !rooms[2 * i + 1 - side].length ? side : 2 * i + 1 - side, i);
  }

  const place = (g: number, track: number) => {
    const held = wanted.get(g)!, side = track < g ? 1 : -1, off = tracks[track].off;
    if (g > 0 && g < n && held.includes(g - 1) && held.includes(g) && tracks[g].off - tracks[g - 1].off <= SHARED_M) {
      return spot(g, (tracks[g - 1].off + tracks[g].off) / 2);
    }
    const beside = platforms.some((p) => p.from < off + side * 2.5 + 0.8 && p.to > off + side * 2.5 - 0.8);
    return spot(g, off + side * (beside ? PLATFORM_SETBACK_M : SETBACK_M));
  };
  const roped = new Set(ropes.flatMap((r) => r.tracks));
  for (const [g, held] of wanted) {
    for (const track of held) { const mast = roped.has(track) || !tracks[track].wired ? null : place(g, track); if (mast !== null) out.arms.push({ mast, track }); }
  }
  for (const { left, right, tracks: hung } of ropes) { const [from, to] = [place(left, left), place(right, right - 1)]; if (from !== null && to !== null) out.hung.push({ from, to, tracks: hung }); }
  out.masts = [...new Set([...out.arms.map((a) => a.mast), ...out.hung.flatMap((h) => [h.from, h.to])])].sort((a, b) => a - b);
  return out;
}

/** The furthest apart masts may stand: on a curve the straight wire must stay within its stagger either side of the track. */
export function longestSpan(radiusM: number, bridge: boolean): number {
  const reach = bridge ? 20 : Math.sqrt(8 * radiusM * 2 * STAGGER_M);
  return SPANS_M.find((l) => l <= reach) ?? SPANS_M[SPANS_M.length - 1];
}

/** Rows from the first fixed place to the last, evenly between each two, none further apart than `longest` allows. */
export function rowPlaces(fixed: number[], longest: (s: number) => number): number[] {
  const kept: number[] = [];
  for (const s of [...fixed].sort((a, b) => a - b)) if (!kept.length || s - kept[kept.length - 1] >= APART_M) kept.push(s);
  const out = kept.slice(0, 1);
  for (let i = 1; i < kept.length; i++) {
    const from = kept[i - 1], to = kept[i], steps = [from];
    while (steps[steps.length - 1] < to) steps.push(steps[steps.length - 1] + longest(steps[steps.length - 1]));
    const squeeze = (to - from) / (steps[steps.length - 1] - from);
    out.push(...steps.slice(1).map((s) => from + (s - from) * squeeze));
  }
  return out;
}

// ── The line as a whole ──────────────────────────────────────────────────

/** A stretch of wired track, first point to last. `ends` says what each end meets: null where the wire stops. */
interface Run { points: number[]; z: number[]; s: number[]; off: number[]; dc: boolean; ours: boolean; ends: [Joint | null, Joint | null] }
interface Joint { run: Run; end?: 0 | 1 }
interface Node { x: number; y: number; z: number; s: number; row: number; up: number; dark: number }
interface Met extends Crossing { x: number; y: number; z: number; dc: boolean; bore?: Bore }
export interface Row { s: number; x: number; y: number; heading: number; stagger: number; met: Met[]; platforms: Across[] }

const STEEL: Tint = [0.36, 0.36, 0.345], PAINTED: Tint = [0.47, 0.47, 0.45, 0.4], CONCRETE: Tint = [0.4, 0.38, 0.34, 0], GLAZE: Tint = [0.085, 0.035, 0.022, 0], ROPE: Tint = [0.05, 0.045, 0.04, 0.5];
export interface Held extends Supports { /** Its tracks' places in the row. */ tracks: number[]; under: { track: number; roof: number }[] }
/** A number on every mast, black on white. */
const PLATE: Tint = [0.7, 0.7, 0.66, 0], INK: Tint = [0.03, 0.03, 0.03, 0];

export interface OverheadLine {
  readonly rows: readonly Row[];
  /** What holds the wires of a row, for its tracks on each height. `under` are those with a bridge so low over them that they hang from it. */
  held(row: Row): Held[];
  /** The masts and wires of one length of our path. */
  build(from: number, to: number, centre: Place): { frame: Frame; wire: Ribbon };
}

/**
 * `volts` is what to assume where the plan knows nothing of wires. `part` is what the
 * plan covers of a longer line, [from, to]: a row stands at both ends of it, so that
 * the next part goes on from the same masts. Other rows are moved along a little where a mast would stand `onRoad`,
 * and platforms between tracks that are `roofed` have none if their tracks can hang from ropes instead.
 */
export function createOverheadLine(line: Alignment, plan: TrackPlan, tunnels: Tunnels, wireY: number, volts: number, part: number[] = [], onRoad?: (x: number, y: number) => boolean, roofed?: (x: number, y: number) => boolean): OverheadLine {
  const [railFrom, railTo] = plan.railed;
  const tracks = [
    { points: line.points.slice(2 * railFrom, 2 * railTo + 2), z: plan.pathZ.slice(railFrom, railTo + 1), wires: plan.pathWires?.map(([a, b, v]) => [a - railFrom, b - railFrom, v]) },
    ...plan.tracks,
  ].map((t) => ({ ...t, ...line.trace(t.points), wires: plan.pathWires ? t.wires ?? [] : [[0, t.z.length - 1, volts]] }));

  const runs = tracks.flatMap((t, i) => t.wires.map(([a, b, v]): Run => ({
    points: t.points.slice(2 * a, 2 * b + 2), z: t.z.slice(a, b + 1), s: t.s.slice(a, b + 1), off: t.off.slice(a, b + 1), dc: v > 0 && v < DC_VOLTS, ours: i === 0, ends: [null, null],
  })));
  join(runs);

  // A row where each wire stops, the first and last included, and rows between.
  const stops = runs.flatMap((r) => r.ends.flatMap((met, e) => {
    const i = e ? r.s.length - 1 : 0, inward = Math.sign(r.s[e ? i - 1 : 1] - r.s[i]);
    return met || Math.abs(r.off[i]) > 65 ? [] : [{ s: r.s[i] + 0.3 * inward, ours: r.ours }];
  })).sort((a, b) => Number(b.ours) - Number(a.ours));
  const all = runs.flatMap((r) => [r.s[0], r.s[r.s.length - 1]]), fixed = runs.length ? [...part] : [];
  for (const { s } of stops) if (fixed.every((f) => Math.abs(f - s) >= APART_M)) fixed.push(s);
  for (const { from, to, wired } of tunnels.bores) if (wired) for (const s of [from + 1.5, to - 1.5]) if (fixed.every((f) => Math.abs(f - s) >= APART_M)) fixed.push(s);
  if (runs.length) for (const s of [all.reduce((a, b) => Math.min(a, b)), all.reduce((a, b) => Math.max(a, b))]) if (fixed.every((f) => Math.abs(f - s) >= APART_M)) fixed.push(s);

  const bend = (s: number) => {
    const turn = line.at(s + 20, 10).heading - line.at(s - 20, 10).heading;
    return Math.atan2(Math.sin(turn), Math.cos(turn)) / 40;
  };
  const inside = (s: number) => Math.max(line.start + 40, Math.min(line.length - 40, s));
  const decks = plan.bridges.flatMap(({ points }) => {
    const { s, off } = line.trace(points), from = Math.min(...s), to = Math.max(...s);
    return to - from > LONG_BRIDGE_M && Math.abs(off[off.length >> 1]) < 8 ? [{ from, to }] : [];
  });
  const longest = (s: number) => {
    const tightest = Math.max(...[0, 15, 30, 45].map((d) => Math.abs(bend(inside(s + d)))));
    const span = longestSpan(1 / Math.max(tightest, 1e-6), decks.some((d) => s + 20 > d.from && s < d.to));
    return tunnels.bores.some((b) => b.wired && s + 1 > b.from && s < b.to) ? Math.min(span, TUNNEL_SPAN_M) : span;
  };
  /** How many of the masts there would stand on a road, by the wired tracks beside ours. */
  const onRoads = (s: number) => {
    const offs = tracks.flatMap((t) => { const i = t.wires.length ? t.s.findIndex((v) => Math.abs(v - s) < 6) : -1; return i >= 0 && Math.abs(t.off[i]) < SHARED_M ? [t.off[i]] : []; }), { x, y, heading } = line.at(s);
    return !offs.length ? 0 : [Math.min(...offs) - SETBACK_M, ...(offs.length > 1 ? [Math.max(...offs) + SETBACK_M] : [])].filter((off) => onRoad!(x + Math.sin(heading) * off, y - Math.cos(heading) * off)).length;
  };
  const offRoad = (s: number) => (!onRoad || fixed.includes(s) ? s : [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10].map((m) => ({ s: s + m, on: onRoads(s + m) })).reduce((a, b) => (b.on < a.on ? b : a)).s);
  const rows: Row[] = rowPlaces(fixed, longest).map(offRoad).map((s, k) => {
    const { x, y, heading } = line.at(Math.max(line.start + 3, Math.min(line.length - 3, s))), k0 = bend(inside(s)), odd = part.includes(s) ? 1 : k % 2;
    return { s, x, y, heading, stagger: STAGGER_M * (Math.abs(k0) > 1 / 1200 ? Math.sign(k0) : odd ? 1 : -1), met: [], platforms: [] };
  });
  const rowAfter = (s: number) => {
    let lo = 0, hi = rows.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid].s < s) lo = mid + 1; else hi = mid; }
    return lo;
  };
  /** Every place a line crosses a row: the row, and how far past point i. */
  const crossings = (s: number[], found: (row: number, i: number, f: number) => void) => {
    for (let i = 0; i + 1 < s.length; i++) {
      const a = Math.min(s[i], s[i + 1]), b = Math.max(s[i], s[i + 1]);
      const from = rowAfter(a), to = rowAfter(b);
      for (let q = 0; q < to - from; q++) { const k = s[i] < s[i + 1] ? from + q : to - 1 - q; found(k, i, (rows[k].s - s[i]) / (s[i + 1] - s[i])); }
    }
  };
  const mix = (v: number[], i: number, f: number, step = 1, at = 0) => v[step * i + at] + f * (v[step * i + step + at] - v[step * i + at]);

  const steep = (p: number[], i: number, heading: number) => { const dx = p[2 * i + 2] - p[2 * i], dy = p[2 * i + 3] - p[2 * i + 1]; return Math.abs(dx * Math.cos(heading) + dy * Math.sin(heading)) < CROSSES * Math.hypot(dx, dy); };
  const bridged = trainRoom(plan.bridges), byDeck = (x: number, y: number, z: number, m: number) => bridged(x, y, z + TRAIN_M - 1, z + 1, m), onDeck = (x: number, y: number, z: number, heading: number) => { const deck = [-ABUTMENT_M, ABUTMENT_M].every((m) => byDeck(x + m * Math.cos(heading), y + m * Math.sin(heading), z, 0.4)); return { deck: byDeck(x, y, z, 0.1), end: !deck && byDeck(x, y, z, BRIDGE_END_M) }; };
  for (const t of tracks) {
    crossings(t.s, (k, i, f) => {
      const on = t.wires.find(([a, b]) => i >= a && i < b), off = mix(t.off, i, f), same = rows[k].met.find((m) => Math.abs(m.off - off) < 0.3);
      if (same) same.wired ||= !!on;
      else { const [x, y, z] = [mix(t.points, i, f, 2), mix(t.points, i, f, 2, 1), mix(t.z, i, f)]; rows[k].met.push({ off, wired: !!on && !steep(t.points, i, rows[k].heading), ...onDeck(x, y, z, rows[k].heading), bore: tunnels.at(rows[k].s, off, z), x, y, z, dc: !!on && on[2] > 0 && on[2] < DC_VOLTS }); }
    });
  }
  // A track that begins or ends just beside a row is in the way of its masts as well.
  for (const t of tracks) for (const i of [0, t.s.length - 1]) for (let k = rowAfter(t.s[i] - PAST_END_M); k < rows.length && rows[k].s < t.s[i] + PAST_END_M; k++) {
    if (Math.abs(t.off[i]) < 65 && !rows[k].met.some((m) => Math.abs(m.off - t.off[i]) < 1.2)) rows[k].met.push({ off: t.off[i], wired: false, x: t.points[2 * i], y: t.points[2 * i + 1], z: t.z[i], dc: false });
  }
  for (const row of rows) row.met.sort((a, b) => a.off - b.off);
  for (const p of plan.platforms) {
    const { s, off } = line.trace([...p.outline, p.outline[0], p.outline[1]]), cuts = new Map<number, number[]>();
    crossings(s, (k, i, f) => { cuts.set(k, [...(cuts.get(k) ?? []), mix(off, i, f)]); });
    for (const [k, at] of cuts) {
      at.sort((a, b) => a - b);
      for (let i = 0; i + 1 < at.length; i += 2) rows[k].platforms.push({ from: at[i], to: at[i + 1] });
    }
  }

  /** Wires of lines that cross ours. */
  const slanting: { a: Node; b: Node; dc: boolean }[] = [], crossed = new Set<string>();

  // ── The wires, from row to row. Real ones hang straight between supports, on curves too ──
  const beside = (row: Row, x: number, y: number): [number, number] => [x + Math.sin(row.heading) * row.stagger, y - Math.cos(row.heading) * row.stagger];
  const nodes = new Map(runs.map((r) => {
    const found: Node[] = [];
    crossings(r.s, (k, i, f) => {
      if (steep(r.points, i, rows[k].heading)) return;
      const [x, y] = beside(rows[k], mix(r.points, i, f, 2), mix(r.points, i, f, 2, 1));
      const z = mix(r.z, i, f), off = mix(r.off, i, f), at = rows[k].s;
      found.push({ x, y, z, s: at, row: k, up: tunnels.at(at, off, z) ? LOW_CARRIER_M : CARRIER_M, dark: tunnels.dark(at, off, z) });
    });
    return [r, found];
  }));
  /** Height of the carrying wire above the contact wire, some way from one row to the next. */
  const sagging = (a: Node, b: Node, f: number) => {
    const up = a.up + f * (b.up - a.up);
    return up - Math.min(0.8 * (Math.abs(b.s - a.s) / 50) ** 2, 0.7 * Math.min(a.up, b.up)) * 4 * f * (1 - f);
  };
  /** The wire where run `r` ends on another: on that one's wire. */
  const meeting = (r: Run, e: 0 | 1): Node => {
    const i = e ? r.s.length - 1 : 0, s = r.s[i], k = rowAfter(s);
    const own: Node = { x: r.points[2 * i], y: r.points[2 * i + 1], z: r.z[i], s, row: -1, up: CARRIER_M, dark: 0 };
    const host = nodes.get(r.ends[e]!.run)!;
    const [a, b] = [k - 1, k].map((row) => host.filter((h) => h.row === row).sort((p, q) => Math.hypot(p.x - own.x, p.y - own.y) - Math.hypot(q.x - own.x, q.y - own.y))[0]);
    if (!a || !b) return own;
    const f = (s - a.s) / (b.s - a.s);
    return { ...own, x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y), up: sagging(a, b, f), dark: Math.min(a.dark, b.dark) };
  };
  const spans = runs.flatMap((r) => {
    const n = [...nodes.get(r)!];
    // A plain join of two runs is passed over from one side only.
    const link = (e: 0 | 1): Node[] => {
      const met = r.ends[e];
      if (!met) return [];
      if (met.end === undefined) return [meeting(r, e)];
      const next = nodes.get(met.run)!;
      if (!next.length || !n.length) return [meeting(r, e)];
      return runs.indexOf(met.run) > runs.indexOf(r) ? [met.end ? next[next.length - 1] : next[0]] : [];
    };
    const path = [...link(0), ...n, ...link(1)];
    return path.slice(1).map((b, i) => ({ a: path[i], b, dc: r.dc }));
  }).filter(({ a, b }) => Math.abs(a.s - b.s) < 90 && Math.hypot(a.x - b.x, a.y - b.y) > 0.5);

  // ── Lines that cross ours, or leave it at a slant ──
  const across: Row[] = [];
  for (const t of tracks) for (const [from, to] of t.wires) {
    const slants = Array.from({ length: to - from }, (_, k) => steep(t.points, from + k, line.at(Math.max(line.start + 3, Math.min(line.length - 3, t.s[from + k]))).heading));
    for (let a = 0; a < slants.length; a++) {
      if (!slants[a]) continue;
      let b = a;
      while (slants[b + 1]) b++;
      const p = t.points, [i0, i1] = [from + a, from + b + 1], ux = p[2 * i1] - p[2 * i0], uy = p[2 * i1 + 1] - p[2 * i0 + 1], l = Math.hypot(ux, uy) || 1, along = (i: number) => (p[2 * i] * ux + p[2 * i + 1] * uy) / l;
      let last: Row | null = null;
      // By their place on the map, so that the same masts stand there whichever part of our way is planned.
      for (let i = i0; i < i1; i++) for (let n = Math.ceil(along(i) / CROSS_SPAN_M); n * CROSS_SPAN_M < along(i + 1); n++) {
        const f = (n * CROSS_SPAN_M - along(i)) / (along(i + 1) - along(i)), x = mix(p, i, f, 2), y = mix(p, i, f, 2, 1), z = mix(t.z, i, f), heading = Math.atan2(uy, ux), stagger = STAGGER_M * (n % 2 ? 1 : -1);
        const met = tracks.flatMap((q): Met[] => {
          for (let k = 0; k + 1 < q.z.length; k++) {
            const [ax, ay, bx, by] = [q.points[2 * k] - x, q.points[2 * k + 1] - y, q.points[2 * k + 2] - x, q.points[2 * k + 3] - y], da = (ax * ux + ay * uy) / l, db = (bx * ux + by * uy) / l;
            if (Math.abs(da) > 12 || da > 0 === db > 0 || steep(q.points, k, heading)) continue;
            const g = da / (da - db), off = ((ax + g * (bx - ax)) * uy - (ay + g * (by - ay)) * ux) / l;
            if (Math.abs(off) > SHARED_REACH_M) continue;
            const on = q.wires.find(([u, v]) => k >= u && k < v), h = mix(q.z, k, g), s = mix(q.s, k, g), side = mix(q.off, k, g);
            return [{ off, wired: !!on, ...onDeck(x + (uy / l) * off, y - (ux / l) * off, h, heading), bore: tunnels.at(s, side, h), x: x + (uy / l) * off, y: y - (ux / l) * off, z: h, dc: !!on && on[2] > 0 && on[2] < DC_VOLTS }];
          }
          return [];
        }).sort((v, w) => v.off - w.off);
        // Not under a bridge, and once for tracks side by side.
        const covered = tracks.some((q) => q.z.some((h, k) => h > z + 3 && h < z + wireY + 5 && Math.hypot(q.points[2 * k] - x, q.points[2 * k + 1] - y) < 7));
        if (covered || met.every((m) => m.bore)) continue;
        const row: Row = { s: line.locate(x, y).s, x, y, heading, stagger, met, platforms: [] }, known = across.find((r) => Math.hypot(r.x - x, r.y - y) < SHARED_REACH_M + 2);
        if (!known) across.push(row);
        const own = known ?? row;
        if (last && last !== own) for (const m of own.met) {
          const from = last.met.filter((q) => q.wired && m.wired && Math.abs(q.off - m.off) < 2.5).sort((v, w) => Math.abs(v.off - m.off) - Math.abs(w.off - m.off))[0];
          if (from && !crossed.has(`${from.x} ${m.x}`)) { crossed.add(`${from.x} ${m.x}`); const at = (q: Met, r: Row): Node => ({ x: q.x + (uy / l) * r.stagger, y: q.y - (ux / l) * r.stagger, z: q.z, s: r.s, row: -1, up: CARRIER_M, dark: 0 }); slanting.push({ a: at(from, last), b: at(m, own), dc: m.dc }); }
        }
        last = own;
      }
      a = b;
    }
  }

  /** A row knows only the tracks that it meets. */
  const inRoom = trainRoom(tracks);

  function held(row: Row): Held[] {
    const { met, platforms } = row, levels: number[][] = [];
    for (const i of met.map((_, i) => i).sort((a, b) => met[a].z - met[b].z)) {
      const last = levels[levels.length - 1];
      if (last && met[i].z - met[last[last.length - 1]].z < LEVEL_M) last.push(i); else levels.push([i]);
    }
    // Two tracks with one of another height between them, no higher than their masts, have nothing across it in common.
    const apart = levels.flatMap((level) => {
      const out: number[][] = [], top = Math.max(...level.map((i) => met[i].z)) + wireY + CARRIER_M + DECK_THICK_M;
      for (const i of level.sort((a, b) => met[a].off - met[b].off)) {
        const last = out[out.length - 1], before = last && met[last[last.length - 1]];
        if (before && !met.some((m, k) => !level.includes(k) && m.off > before.off && m.off < met[i].off && m.z > before.z && m.z < top)) last.push(i); else out.push([i]);
      }
      return out;
    });
    return apart.map((tracks) => {
      const low = Math.min(...tracks.map((i) => met[i].z)), high = low + wireY + CARRIER_M + 0.9;
      const others = met.filter((m, i) => !tracks.includes(i) && !m.bore), above = (i: number) => others.filter((m) => m.deck && m.z > met[i].z && Math.abs(m.off - met[i].off) < PASSES_DECK_M && m.z - DECK_THICK_M < met[i].z + wireY + CARRIER_M + 1).sort((a, b) => a.z - b.z)[0];
      const under = tracks.flatMap((i) => { const m = met[i].wired && !met[i].bore ? above(i) : undefined; return m ? [{ track: i, roof: Math.max(m.z - DECK_THICK_M, met[i].z + wireY + 0.5) }] : []; }), hangs = new Set(under.map((u) => u.track));
      // A mast of this height goes past the tracks of the others that lie between its foot and its head.
      const taken = others.filter((m) => m.z > low - 12 && m.z < high + DECK_THICK_M).map((m) => { const r = m.deck ? PASSES_DECK_M : PASSES_M; return { from: m.off - r, to: m.off + r }; });
      /** By an abutment, unless the ground is too far down for a mast to stand on it. */
      const byEnd = (i: number) => !!met[i].end && (!met[i].deck || [-BY_END_M, BY_END_M].every((d) => groundBy(row, met[i].off + d) > met[i].z - ABUTS_M));
      for (const i of tracks) if (byEnd(i)) taken.push({ from: met[i].off - BY_END_M, to: met[i].off + BY_END_M });
      const free = () => supports(tracks.map((i) => ({ off: met[i].off, deck: met[i].deck && !byEnd(i), wired: met[i].wired && !met[i].bore && !hangs.has(i) })), platforms, tracks.some((i) => met[i].dc && met[i].wired), taken);
      const struck = (m: number) => {
        const foot = onRoof(row, m, platforms.some((q) => q.from <= m && q.to >= m) ? low + 0.5 : Math.min(low - 0.85, groundBy(row, m)));
        return foot > high - SHORTEST_M || inRoom(row.x + Math.sin(row.heading) * m, row.y - Math.cos(row.heading) * m, foot - 0.4, high, ROOM_M);
      };
      /** Whether what reaches from one place to another at the height of a track's wires passes through the trains of a higher or a lower one. */
      const through = (a: number, b: number, z: number) => others.some((o) => (o.off - a) * (o.off - b) < 0 && o.z < z + wireY + CARRIER_M && o.z + TRAIN_M > z + wireY);
      const holds = ({ arms, hung }: Supports) => ({
        arms: arms.filter((a) => Math.abs(a.mast - met[tracks[a.track]].off) <= LONGEST_ARM_M && !through(a.mast, met[tracks[a.track]].off, met[tracks[a.track]].z)), hung: hung.filter((h) => !through(h.from, h.to, met[tracks[h.tracks[0]]].z)),
      });
      let all = free();
      const sheltered = roofed ? platforms.filter(({ from, to }) => met.some((v) => v.wired && v.off < from) && met.some((v) => v.wired && v.off > to) && [0.25, 0.5, 0.75].some((f) => { const m = from + f * (to - from); return roofed(row.x + Math.sin(row.heading) * m, row.y - Math.cos(row.heading) * m); })) : [];
      if (sheltered.length) {
        const count = (it: Supports) => { const { arms, hung } = holds(it); return arms.length + hung.reduce((sum, h) => sum + h.tracks.length, 0); }, was = taken.length;
        taken.push(...sheltered);
        const roped = free();
        if (count(roped) >= count(all)) all = roped; else taken.length = was;
      }
      for (let k = 0; k < SHIFTS && all.masts.some(struck); k++) { taken.push(...all.masts.filter(struck).map((m) => ({ from: m - SHIFT_M, to: m + SHIFT_M }))); all = free(); }
      all = { masts: all.masts.filter((m) => !struck(m)), arms: all.arms.filter((a) => !struck(a.mast)), hung: all.hung.filter((h) => !struck(h.from) && !struck(h.to)) };
      // Rather none here than an arm across another track: the rows before and after hold the wire.
      const { arms, hung: ropes } = holds(all);
      // One with no room beside it is held from the mast of the track next to it, over that one.
      const hung = new Set(ropes.flatMap((h) => h.tracks));
      for (let track = 0; track < tracks.length; track++) if (met[tracks[track]].wired && !met[tracks[track]].bore && !hangs.has(tracks[track]) && !hung.has(track) && !arms.some((a) => a.track === track)) { const off = met[tracks[track]].off, mast = [...arms.map((a) => a.mast), ...ropes.flatMap((h) => [h.from, h.to])].filter((m) => Math.abs(m - off) < OVER_ANOTHER_M && !through(m, off, met[tracks[track]].z)).sort((a, b) => Math.abs(a - off) - Math.abs(b - off))[0]; if (mast !== undefined) arms.push({ mast, track }); }
      const used = new Set([...arms.map((a) => a.mast), ...ropes.flatMap((h) => [h.from, h.to])]);
      return { tracks, under, masts: all.masts.filter((m) => used.has(m)), arms: arms.map((a) => ({ ...a, track: tracks[a.track] })), hung: ropes.map((h) => ({ ...h, tracks: h.tracks.map((i) => tracks[i]) })) };
    });
  }

  return {
    rows, held,
    build(from, to, centre) {
      const frame = new Frame(), wire = new Ribbon(centre);
      for (let k = rowAfter(from); k < rows.length && rows[k].s < to; k++) stand(rows[k], frame, centre);
      for (const row of across) if (row.s >= from && row.s < to) stand(row, frame, centre);
      for (const { a, b, dc } of [...spans, ...slanting]) {
        const middle = Math.min(a.s, b.s);
        if (middle < from || middle >= to) continue;
        frame.dark = Math.min(a.dark, b.dark);
        const l = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.round(l / 7)), points: number[] = [], low: number[] = [], high: number[] = [];
        for (let i = 0; i <= n; i++) {
          const f = i / n, z = a.z + f * (b.z - a.z) + wireY, up = sagging(a, b, f);
          points.push(a.x + f * (b.x - a.x), a.y + f * (b.y - a.y)); low.push(z); high.push(z + up);
          if (i && i < n) frame.bar(at(centre, points[2 * i], points[2 * i + 1], z), at(centre, points[2 * i], points[2 * i + 1], z + up), 0.005, ROPE, 3);
        }
        // The Cascais line carries its heavier current in a pair of wires.
        for (const side of dc ? [-0.04, 0.04] : [0]) wire.lay(points, low, [[side - 0.007, 0], [side + 0.007, 0.014]]);
        wire.lay(points, high, [[-0.007, 0], [0.007, 0.014]]);
      }
      return { frame, wire };
    },
  };

  /** The ground so far to the right in a row. */
  function groundBy(row: Row, off: number): number {
    const { s, off: beside } = line.locate(row.x + Math.sin(row.heading) * off, row.y - Math.cos(row.heading) * off, line.indexAt(Math.max(line.start, row.s)), 60);
    return line.groundAt(s, beside);
  }

  /** The foot of a mast that would stand in a shallow tunnel is on its roof. */
  function onRoof(row: Row, m: number, foot: number): number {
    const vaults = [m - BLOCK_M, m, m + BLOCK_M].map((off) => tunnels.vault(row.x + Math.sin(row.heading) * off, row.y - Math.cos(row.heading) * off, foot + 0.4, line.indexAt(Math.max(line.start, row.s)), 60) ?? -Infinity);
    return Math.max(...vaults) > -Infinity ? Math.max(...vaults) + ROOF_M : foot;
  }

  function stand(row: Row, frame: Frame, centre: Place) {
    for (const level of held(row)) standing(row, level, frame, centre);
  }

  function standing(row: Row, { masts, arms, hung, tracks: level, under }: Held, frame: Frame, centre: Place) {
    const { met } = row, dc = level.some((i) => met[i].dc && met[i].wired);
    const [ax, ay] = [Math.cos(row.heading), Math.sin(row.heading)];
    /** A place in the row: metres right of our path and metres up, and along it. */
    const p = (off: number, z: number, along = 0): Vec => at(centre, row.x + ay * off + ax * along, row.y - ax * off + ay * along, z);
    const along = (d: number): Vec => [ax * d, 0, -ay * d], across = (d: number): Vec => [ay * d, 0, ax * d];
    const beside = (off: number) => level.map((i) => met[i]).reduce((a, b) => (Math.abs(b.off - off) < Math.abs(a.off - off) ? b : a));
    const top = new Map(masts.map((m) => [m, beside(m).z + wireY + CARRIER_M + 0.9]));
    for (const h of hung) if (!(dc && h.tracks.length < 3)) for (const m of [h.from, h.to]) top.set(m, Math.max(top.get(m)!, hangs(h).top + 0.3));

    for (const m of masts) {
      const track = beside(m), rail = track.z, fall = groundBy(row, m) - rail, platform = row.platforms.some((q) => q.from <= m && q.to >= m), deck = track.deck && Math.abs(track.off - m) < ON_DECK_M + 0.3 && fall < -LOW_BRIDGE_M;
      const foot = onRoof(row, m, rail + (platform ? 0.5 : deck ? -DECK_M : Math.min(fall, -0.85))), high = top.get(m)!;
      if (dc) lattice(m, foot, high); else {
        frame.beam(p(m, foot), p(m, high), along(0.008), across(0.1), STEEL);
        for (const s of [-0.1, 0.1]) frame.beam(p(m + s, foot), p(m + s, high), along(0.1), across(0.01), STEEL);
      }
      // Bolted through a plate to a block of concrete that comes up out of the ground.
      if (!platform) { frame.beam(p(m, foot - 0.4), p(m, foot + 0.22), along(0.34), across(0.34), CONCRETE); lid(m, foot + 0.22, 0.34, CONCRETE); }
      const sole = foot + (platform ? 0 : 0.22);
      frame.beam(p(m, sole), p(m, sole + 0.03), along(0.21), across(0.21), STEEL); lid(m, sole + 0.03, 0.21, STEEL);
      for (const [a, b] of [[-0.16, -0.16], [-0.16, 0.16], [0.16, -0.16], [0.16, 0.16]]) frame.bar(p(m + a, sole, b), p(m + a, sole + 0.09, b), 0.018, STEEL, 4);
      const side = Math.sign(beside(m).off - m) || 1, face = m + side * (dc ? 0.2 : 0.112), plateZ = Math.max(rail + 2.1, foot + 1.2);
      frame.beam(p(face, plateZ), p(face, plateZ + 0.16), along(0.13), across(0.004), PLATE);
      for (const k of [-0.07, 0, 0.07]) frame.beam(p(face + side * 0.005, plateZ + 0.04, k), p(face + side * 0.005, plateZ + 0.12, k), along(0.018), across(0.002), INK);
    }
    frame.dark = 0;
    // In a tunnel wires hang from its roof, and close under a bridge from that.
    for (const i of level) {
      const { off, z, wired, bore } = met[i], over = under.find((u) => u.track === i);
      if (!wired || (!bore && !over)) continue;
      frame.dark = tunnels.dark(row.s, off, z);
      const wire = off + row.stagger, y = z + wireY, roof = Math.max(y + LOW_CARRIER_M + 0.4, over ? over.roof : z + Tunnels.ceiling(bore!.kind, tunnels.across(bore!, row.s), wire));
      frame.bar(p(wire, roof), p(wire, y + LOW_CARRIER_M + 0.25), 0.03, STEEL);
      insulator(p(wire, y + LOW_CARRIER_M + 0.25), p(wire, y + LOW_CARRIER_M));
      frame.bar(p(wire, y + LOW_CARRIER_M + 0.3), p(wire + 0.7, y + 0.25), 0.02, STEEL, 4);
      frame.bar(p(wire + 0.7, y + 0.25), p(wire, y), 0.012, STEEL, 4);
    }
    frame.dark = 0;
    for (const { mast, track } of arms) {
      const t = met[track], wire = t.off + row.stagger, side = Math.sign(mast - t.off), z = t.z + wireY;
      if (dc) {
        boom(mast, wire - side * 0.4, z);
        hanger(wire, z);
      } else {
        // Two tubes to the carrying wire, each through an insulator, and one that holds the contact wire to its side.
        const reach = (h: number, f: number): [number, number] => [mast + f * (wire - mast), z + h + f * (CARRIER_M - h)];
        for (const h of [0.1, CARRIER_M + 0.1]) {
          const f = Math.min(0.4, 0.5 / Math.abs(mast - wire));
          insulator(p(...reach(h, 0)), p(...reach(h, f)));
          frame.bar(p(...reach(h, f)), p(...reach(h, 1)), h < 1 ? 0.03 : 0.02, STEEL);
        }
        const [ro, rz] = reach(0.1, 0.62);
        frame.bar(p(ro, rz), p(wire - side * 0.5, z + 0.3), 0.018, STEEL, 4);
        frame.bar(p(wire - side * 0.45, z + 0.3), p(wire, z), 0.012, STEEL, 4);
      }
    }
    for (const h of hung) {
      const { from, to, tracks: on } = h, tz = Math.max(...on.map((i) => met[i].z)) + wireY;
      if (dc && on.length < 3) {
        boom(from, to, tz);
        for (const i of on) hanger(met[i].off + row.stagger, met[i].z + wireY);
        continue;
      }
      const { rope } = hangs(h), STEPS = 10;
      for (let i = 0; i < STEPS; i++) {
        const [a, b] = [i / STEPS, (i + 1) / STEPS].map((f) => from + f * (to - from));
        frame.bar(p(a, rope(a)), p(b, rope(b)), 0.014, ROPE, 3);
      }
      for (const y of [0.35, CARRIER_M + 0.05]) frame.bar(p(from, tz + y), p(to, tz + y), 0.01, ROPE, 3);
      for (const i of on) {
        const wire = met[i].off + row.stagger, z = met[i].z + wireY;
        frame.bar(p(wire, rope(wire)), p(wire, z + CARRIER_M), 0.01, ROPE, 3);
        for (const y of [0.35, CARRIER_M + 0.05]) for (const s of [-1, 1]) insulator(p(wire + s * 0.7, tz + y), p(wire + s * 1.15, tz + y));
        frame.bar(p(wire + 0.6, tz + 0.35), p(wire, z), 0.012, STEEL, 4);
      }
    }

    /** Heights of the rope a row of tracks hangs from. */
    function hangs({ from, to, tracks: on }: Supports["hung"][number]) {
      const sag = Math.min(3.5, Math.max(0.8, (to - from) / 10)), low = Math.max(...on.map((i) => met[i].z)) + wireY + CARRIER_M + 0.6;
      return { top: low + sag, rope: (off: number) => { const f = (off - from) / (to - from); return low + sag * (1 - 4 * f * (1 - f)); } };
    }
    /** A level face that closes a beam from above. */
    function lid(m: number, z: number, half: number, c: Tint) { frame.beam(p(m - half, z - 0.003), p(m + half, z - 0.003), along(half), [0, 0.003, 0], c); }
    /** Sheds of glazed china on a rod. */
    function insulator(a: Vec, b: Vec) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(3, Math.round(l / 0.075)), on = (f: number): Vec => [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])];
      frame.bar(a, b, 0.032, GLAZE, 5);
      for (let i = 0; i < n; i++) { frame.bar(on((i + 0.25) / n), on((i + 0.5) / n), 0.036, GLAZE, 7, 0.082); frame.bar(on((i + 0.5) / n), on((i + 0.62) / n), 0.082, GLAZE, 7, 0.034); }
    }
    function boom(from: number, to: number, z: number) {
      for (const y of [CARRIER_M + 0.45, CARRIER_M - 0.4]) frame.bar(p(from, z + y), p(to, z + y), 0.05, STEEL, 6);
    }
    function hanger(off: number, z: number) {
      insulator(p(off, z + CARRIER_M + 0.45), p(off, z + CARRIER_M));
      frame.bar(p(off + 0.7, z + CARRIER_M - 0.4), p(off + 0.5, z + 0.3), 0.02, STEEL, 4);
      frame.bar(p(off + 0.5, z + 0.3), p(off, z), 0.012, STEEL, 4);
    }
    function lattice(m: number, foot: number, high: number) {
      const wide = (z: number) => 0.18 - 0.07 * ((z - foot) / (high - foot)), n = Math.ceil((high - foot) / 0.55);
      for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        frame.beam(p(m + b * wide(foot), foot, a * wide(foot)), p(m + b * wide(high), high, a * wide(high)), along(0.02), across(0.02), PAINTED);
      }
      for (let i = 0; i < n; i++) {
        const [z0, z1] = [foot + ((high - foot) * i) / n, foot + ((high - foot) * (i + 1)) / n], w0 = wide(z0), w1 = wide(z1), s = i % 2 ? 1 : -1;
        for (const side of [-1, 1]) {
          frame.bar(p(m - s * w0, z0, side * w0), p(m + s * w1, z1, side * w1), 0.011, PAINTED, 3);
          frame.bar(p(m + side * w0, z0, -s * w0), p(m + side * w1, z1, s * w1), 0.011, PAINTED, 3);
        }
      }
    }
  }
}

function at(centre: Place, x: number, y: number, z: number): Vec {
  return [x - centre.x, z - centre.z, -(y - centre.y)];
}

/** Finds what each end of each run meets: the straightest pair of ends go on as one wire, and the rest end on whatever they touch. */
function join(runs: Run[]) {
  interface End { run: Run; e: 0 | 1; x: number; y: number; out: number }
  const CELL = 4, cells = new Map<string, End[]>(), key = (x: number, y: number) => `${Math.round(x / CELL)},${Math.round(y / CELL)}`;
  const ends = runs.flatMap((run) => ([0, 1] as const).map((e): End => {
    const p = run.points, i = e ? p.length - 2 : 0, j = e ? Math.max(0, i - 4) : Math.min(p.length - 2, 4);
    return { run, e, x: p[i], y: p[i + 1], out: Math.atan2(p[i + 1] - p[j + 1], p[i] - p[j]) };
  }));
  const near = <T>(m: Map<string, T[]>, x: number, y: number) => [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => m.get(key(x + a * CELL, y + b * CELL)) ?? []));
  for (const end of ends) { const k = key(end.x, end.y); cells.set(k, [...(cells.get(k) ?? []), end]); }
  const pairs = ends.flatMap((a) => near(cells, a.x, a.y).flatMap((b) => {
    if (a.run === b.run || Math.hypot(a.x - b.x, a.y - b.y) > JOIN_M) return [];
    const turn = Math.abs(Math.PI - Math.abs(Math.atan2(Math.sin(a.out - b.out), Math.cos(a.out - b.out))));
    return turn < 0.26 ? [{ a, b, turn }] : [];
  })).sort((p, q) => p.turn - q.turn);
  for (const { a, b } of pairs) {
    if (a.run.ends[a.e] || b.run.ends[b.e]) continue;
    a.run.ends[a.e] = { run: b.run, end: b.e };
    b.run.ends[b.e] = { run: a.run, end: a.e };
  }
  const left = ends.filter(({ run, e }) => !run.ends[e]);
  if (!left.length) return;
  const points = new Map<string, { run: Run; i: number }[]>();
  for (const run of runs) for (let i = 0; i + 2 < run.points.length; i += 2) {
    const k = key((run.points[i] + run.points[i + 2]) / 2, (run.points[i + 1] + run.points[i + 3]) / 2);
    const list = points.get(k);
    if (list) list.push({ run, i }); else points.set(k, [{ run, i }]);
  }
  for (const { run, e, x, y } of left) {
    let best = JOIN_M;
    for (const { run: other, i } of near(points, x, y)) {
      if (other === run) continue;
      const p = other.points, dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(p[i] + t * dx - x, p[i + 1] + t * dy - y);
      if (d < best) { best = d; run.ends[e] = { run: other }; }
    }
  }
}
