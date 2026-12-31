// NEAR TRACK — the track plan of one stretch of a run, put together from the
// network's pieces: the driven path and every track, bridge, tunnel, platform,
// signal and level crossing near it. What tools/network_line.py works out for a
// whole line in advance, worked out here for a few kilometres at a time.
//
// Distances (`s`) are metres along the run's path, so every stretch agrees on them.
//
// Pure: pieces arrive through `load`, and no browser API is used.

import { unpack } from "../content/packed.ts";
import { Alignment } from "./alignment.ts";
import { findBores } from "./bores.ts";
import { inside } from "./platform-forms.ts";
import { PLAIN_BED } from "./track-bed.ts";

import type { ServiceRun } from "../content/timetabled-service.ts";
import type { NetworkPiece, RailwayNetwork } from "../../schemas/types.js";
import type { TrackPlan } from "./alignment.ts";
import type { Laid } from "./bores.ts";
import type { Bed } from "./track-bed.ts";
import type { Bore } from "./tunnels.ts";

type Points = number[];
type Span = [from: number, to: number];
type RawSection = NonNullable<NetworkPiece["sections"]>[number];

/** Track, platforms and the rest further than this from ours are left out (m). */
const NEAR_M = 75;
/** Platform edge from the track centre: clear of the UQE 2300's steps, 1.68 m; and by a metre-gauge track, of the 9630's sides, 1.31 m. */
const EDGE_M = 1.78, METRE_EDGE_M = 1.5;
/** A mapped platform edge this close to a track belongs beside it. */
const BESIDE_M = 4.3;
/** One this close is on the track itself, on whichever side of its middle: the platform is where most of it lies within so far. */
const ASTRAY_M = 0.6, HEREABOUTS_M = 30;
/** No platform reaches further than this beyond a track that runs through it (m). */
const ACROSS_M = 14;
/** Two platforms this close lie against each other. */
const GAP_M = 0.5;
/** Path kept on both sides of a stretch, so that what crosses its ends is known whole. */
const MARGIN_M = 600;
/** The longest a section can reach out of the square it is filed in (m): half the longest there is. */
const REACH_M = 1260;
const BROAD_MM = 1668;
const NO_ROWS: TrackPlan["ground"] = { rowM: 10, across: [], z: [] };

/** Heights of the land, once those of some stretch of the path are there. */
export interface Ground {
  at(x: number, y: number): number;
  near(line: Alignment, from: number, to: number): Promise<void>;
  /** The ground plans of roofs on posts that reach over a platform. */
  roofs?(platform: Points): Points[];
}

/** What a run says of its track, in the form that can be sent to a worker. */
export interface RunTrack {
  path: Points;
  pathZ: number[];
  railed: number[];
  /** Engine distance against distance along the path. */
  fit: number[][];
  /** Along the path, in order; negative where it is run from its end to its start. */
  sections: { id: number; from: number; to: number }[];
  /** Signals that somebody else puts up, by `signalKey`: the mapped ones that work. */
  working?: string[];
}
export const signalKey = ({ section, at, facing }: { section: number; at: number; facing: number }) => `${section} ${at} ${facing}`;

/** One track beside or under us. */
export type NearbyTrack = TrackPlan["tracks"][number] & { gaugeM: number; bed: Bed };

export interface Signal { x: number; y: number; z: number; s: number; heading: number; light: boolean }
export interface Crossing {
  x: number; y: number; z: number; s: number; off: number;
  /** Of the track it crosses. */
  heading: number;
  gaugeM: number;
  road: boolean;
  barrier: boolean;
  light: boolean;
}

/** A stretch of a run as the views draw it. */
export interface Stretch extends TrackPlan {
  from: number;
  to: number;
  line: Alignment;
  tracks: NearbyTrack[];
  gaugeM: number;
  /** What our track lies on. */
  bed: Bed;
  tunnels: Bore[];
  signals: Signal[];
  crossings: Crossing[];
  /** Every few metres of track: x, y and height, whether no tunnel is over it, and whether it lies on a bridge. */
  laid: { x: number; y: number; z: number; open: boolean; deck: boolean }[];
}

/** The longest track between two tunnels that is taken for part of them (m). */
const FORGOTTEN_M = 150;
interface Section {
  id: number; kind: RawSection["kind"]; joints: number[]; gaugeM: number;
  p: Points; z: number[]; s: number[];
  box: number[];
  bridges: Span[]; tunnels: Span[];
  wires: RawSection["wires"];
  /** Unknown for a track with no name, which is as those beside it. */
  bed: Bed | undefined;
}
interface Piece {
  sections: Section[];
  platforms: NonNullable<NetworkPiece["platforms"]>;
  signals: NonNullable<NetworkPiece["signals"]>;
  crossings: NonNullable<NetworkPiece["crossings"]>;
}
/** A track cut to what is near us, with what a tunnel or wire needs to know of it. */
interface Kept extends Laid { section: Section | null; first: number; edgeM: number }
interface Cluster { from: number; to: number; bores: Bore[] }

export function runTrack(run: Pick<ServiceRun, "track" | "sections">): RunTrack {
  const { path, pathZ, railed, fit } = run.track, nose = fit[0][1];
  return { path, pathZ, railed, fit, sections: run.sections.map(({ id, fromM, toM }) => ({ id, from: fromM + nose, to: toM + nose })) };
}

export class NearTrack {
  readonly line: Alignment;
  private readonly run: RunTrack;
  private readonly index: RailwayNetwork;
  private readonly fetchPiece: (id: string) => Promise<NetworkPiece>;
  private readonly known: Set<string>;
  private readonly names: (stop: string) => string;
  private readonly ground: Ground;
  private readonly working: Set<string>;
  private readonly pieces = new Map<string, Promise<Piece>>();
  private clusters: Cluster[] = [];

  constructor(run: RunTrack, index: RailwayNetwork, fetchPiece: (id: string) => Promise<NetworkPiece>, names: (stop: string) => string, ground: Ground) {
    this.run = run; this.index = index; this.fetchPiece = fetchPiece; this.names = names; this.ground = ground;
    this.known = new Set(index.pieces.map((p) => p.id));
    this.working = new Set(run.working);
    this.line = new Alignment({ ...run, ground: NO_ROWS });
  }

  /** The squares with anything near this much of the path. */
  squares(from: number, to: number): string[] {
    const { cellM } = this.index, found = new Set<string>(), p = this.line.points;
    for (let i = this.line.indexAt(from), end = this.line.indexAt(to) + 1; i <= end; i += 20) {
      const k = Math.min(i, p.length / 2 - 1);
      for (const a of [-REACH_M, 0, REACH_M]) for (const b of [-REACH_M, 0, REACH_M]) {
        found.add(`${Math.floor((p[2 * k] + a) / cellM)}_${Math.floor((p[2 * k + 1] + b) / cellM)}`);
      }
    }
    return [...found].filter((id) => this.known.has(id));
  }

  private load(from: number, to: number): Promise<Piece[]> {
    return Promise.all(this.squares(from, to).map((id) => {
      let piece = this.pieces.get(id);
      if (!piece) this.pieces.set(id, piece = this.fetchPiece(id).then(open));
      return piece;
    }));
  }

  /** Lets go of pieces and tunnels that no part of the path between these needs. */
  forget(from: number, to: number): void {
    const keep = new Set(this.squares(from, to));
    for (const id of this.pieces.keys()) if (!keep.has(id)) this.pieces.delete(id);
    this.clusters = this.clusters.filter((c) => c.to > from && c.from < to);
  }

  /** The track plan from one distance to another. */
  async stretch(from: number, to: number): Promise<Stretch> {
    const a = Math.max(0, from - MARGIN_M), b = Math.min(this.line.length, to + MARGIN_M);
    const tunnels = await this.bores(a, b), pieces = await this.load(a, b);
    await this.ground.near(this.line, a, b);
    const { line, tracks, spots, gaugeM, bed, wires } = this.cut(pieces, a, b), platforms = pieces.flatMap((piece) => piece.platforms);
    const [ours, ...others] = tracks;
    const inTunnel = (s: number, off: number, z: number) => tunnels.some((t) => s > t.from && s < t.to && off > at(t, "left", s) - 2.6 && off < at(t, "right", s) + 2.6 && Math.abs(z - at(t, "z", s)) < 1.5);
    const placed = <T extends { section: number; at: number }>(it: T) => {
      const on = spots.get(it.section);
      if (!on) return null;
      const { s, p, z, gaugeM } = on, i = Math.max(1, s.findIndex((v) => v >= it.at)), f = Math.max(0, Math.min(1, (it.at - s[i - 1]) / (s[i] - s[i - 1])));
      const x = p[2 * i - 2] + f * (p[2 * i] - p[2 * i - 2]), y = p[2 * i - 1] + f * (p[2 * i + 1] - p[2 * i - 1]);
      const where = line.locate(x, y);
      if (Math.abs(where.off) > NEAR_M || where.s < a + 5 || where.s > b - 5) return null;
      return { x, y, z: z[i - 1] + f * (z[i] - z[i - 1]), s: where.s, off: where.off, gaugeM, heading: Math.atan2(p[2 * i + 1] - p[2 * i - 1], p[2 * i] - p[2 * i - 2]) };
    };
    // A platform is as wide as its roof, but where a track runs under that.
    const roofed = new Set<string>(), mapped = platforms.flatMap((raw) => {
      const outline = mappedAs(raw), roofs = (this.ground.roofs?.(outline) ?? []).filter((r) => !roofed.has(r.slice(0, 2).join()) && !!roofed.add(r.slice(0, 2).join()));
      return [{ raw, outline }, ...roofs.filter((r) => !tracks.some((t) => pairs(t.p).some(([x, y]) => inside(x, y, r)))).map((r) => ({ raw, outline: [...r, r[0], r[1]] }))];
    });
    const slabs = mapped.flatMap((p) => this.platform(p.raw, p.outline, line, tracks, mapped.flatMap((q) => (q !== p && q.raw.stop === p.raw.stop ? [q.outline] : []))) ?? []);
    // Where the map has a siding under a platform, the platform was built over it.
    const free = others.flatMap((t) => (t.section!.kind === "running" ? [t] : outside(t, slabs.filter((p) => p.edges.length).map((p) => p.outline))));
    return {
      from, to, line, gaugeM, bed, tunnels,
      path: line.points, pathZ: line.heights, fit: [[0, 0], [1, 1]], ground: NO_ROWS,
      railed: [ours.first, ours.first + ours.z.length - 1],
      pathWires: wires,
      tracks: free.map(({ p, z, section, wiredAs }) => ({ main: section!.kind === "running", points: p, z, gaugeM: section!.gaugeM, bed: section!.bed ?? bed, ...(wiredAs?.length ? { wires: wiredAs } : {}) })),
      bridges: [ours, ...free].flatMap((t) => spans(t.bridge).map(([i, j]) => ({ points: t.p.slice(2 * i, 2 * j + 2), z: t.z.slice(i, j + 1) }))),
      platforms: slabs,
      signals: pieces.flatMap((piece) => piece.signals).flatMap(({ facing, shows, ...it }): Signal[] => {
        const on = this.working.has(signalKey({ ...it, facing })) ? null : placed(it);
        if (!on || inTunnel(on.s, on.off, on.z)) return [];
        return [{ ...on, heading: on.heading + (facing < 0 ? Math.PI : 0), light: !shows?.length || shows.some((v) => /main|distant|minor|shunting|wrong_road/.test(v)) }];
      }),
      crossings: pieces.flatMap((piece) => piece.crossings).flatMap(({ has = [], for: whose, ...it }): Crossing[] => {
        const on = placed(it);
        return on ? [{ ...on, road: whose === "road", barrier: has.includes("barrier"), light: has.includes("light") }] : [];
      }),
      laid: [ours, ...free].flatMap((t) => t.z.map((z, i) => ({ x: t.p[2 * i], y: t.p[2 * i + 1], z, open: !t.dark[i], deck: t.bridge[i] }))),
    };
  }

  /** Every track near a part of the path, ours first. */
  private cut(pieces: Piece[], a: number, b: number) {
    const { path, pathZ, railed } = this.run, i0 = this.line.indexAt(a), i1 = Math.min(path.length / 2 - 1, this.line.indexAt(b) + 1);
    const line = new Alignment({ path: path.slice(2 * i0, 2 * i1 + 2), pathZ: pathZ.slice(i0, i1 + 1), fit: [[0, 0], [1, 1]], ground: NO_ROWS }, this.line.along[i0], (x, y) => this.ground.at(x, y));
    const near = nearness(line.points, NEAR_M);
    const sections = new Map(pieces.flatMap((p) => p.sections).map((s) => [s.id, s])), own = new Set(this.run.sections.map((s) => Math.abs(s.id)));
    const ends = Map.groupBy([...sections.values()].flatMap((s) => s.joints.map((joint, i) => ({ joint, s, at: i ? s.s.at(-1)! : 0 }))), (e) => e.joint);
    /** Where a section is in tunnels. The map forgets it of short track between two switches in one. */
    const covered = (s: Section): Span[] => {
      const length = s.s.at(-1)!, shut = (joint: number) => (ends.get(joint) ?? []).some((e) => e.s !== s && e.s.tunnels.some(([u, v]) => e.at >= u - 0.5 && e.at <= v + 0.5));
      return s.tunnels.length || length > FORGOTTEN_M || s.joints.length < 2 || !s.joints.every(shut) ? s.tunnels : [[0, length]];
    };
    const wiring = (s: Section): [number, number, number][] => {
      const length = s.s.at(-1)!;
      if (s.kind !== "slip") return steps(s.wires ?? [], length);
      // A slip has no tags: it is wired if what it joins is.
      const volts = Math.max(-1, ...s.joints.flatMap((j) => ends.get(j) ?? []).flatMap((e) => (e.s.wires ?? []).map((w) => w[1])));
      return volts < 0 ? [] : [[0, length, volts]];
    };

    // Ours: the path itself, told what its sections know.
    const first = Math.max(0, railed[0] - i0), last = Math.min(line.heights.length - 1, railed[1] - i0);
    // Past the buffers the path runs on without rails, and a stretch can lie wholly there.
    const n = Math.max(0, last - first + 1);
    const s = Array.from(line.along.subarray(first, first + n)), dark = new Array<boolean>(n).fill(false), bridge = new Array<boolean>(n).fill(false);
    const wired: [number, number, number][] = [];
    let gaugeM = BROAD_MM / 1000, bed = PLAIN_BED;
    for (const { id, from, to } of this.run.sections) {
      if (to < a || from > b) continue;
      const on = sections.get(Math.abs(id));
      if (!on) throw new Error(`track ${Math.abs(id)} is not in the pieces near it`);
      const along = ([u, v]: Span): Span => (id > 0 ? [from + u, from + v] : [to - v, to - u]);
      if (from <= a || !(from >= s[0] + 1)) gaugeM = on.gaugeM;
      bed = on.bed ?? bed;
      mask(s, covered(on).map(along), dark); mask(s, on.bridges.map(along), bridge);
      for (const [u, v, volts] of wiring(on)) wired.push([...along([u, v]), volts]);
    }
    const ourWires = hold(wired, s);
    const tracks: Kept[] = [{
      p: line.points.slice(2 * first, 2 * (first + n)), z: line.heights.slice(first, first + n), dark, bridge, wired: covering(ourWires, n), wiredAs: ourWires, section: null, first, edgeM: edgeBy(gaugeM),
    }];
    const spots = new Map<number, Section>();
    const [x0, y0, x1, y1] = bounds(line.points);
    for (const t of sections.values()) {
      if (t.box[0] > x1 + NEAR_M || t.box[2] < x0 - NEAR_M || t.box[1] > y1 + NEAR_M || t.box[3] < y0 - NEAR_M) continue;
      const kept = t.z.map((_, i) => near(t.p[2 * i], t.p[2 * i + 1]));
      if (!kept.includes(true)) continue;
      spots.set(t.id, t);
      if (own.has(t.id)) continue;
      const cover = mask(t.s, covered(t), new Array<boolean>(kept.length).fill(false)), over = mask(t.s, t.bridges, new Array<boolean>(kept.length).fill(false)), volts = wiring(t);
      for (const [i, j] of spans(kept)) {
        const wiredAs = hold(volts, t.s.slice(i, j + 1));
        tracks.push({
          p: t.p.slice(2 * i, 2 * j + 2), z: t.z.slice(i, j + 1), dark: cover.slice(i, j + 1), bridge: over.slice(i, j + 1),
          wired: covering(wiredAs, j - i + 1), wiredAs, section: t, first: 0, edgeM: edgeBy(t.gaugeM),
        });
      }
    }
    return { line, tracks, spots, gaugeM, bed, wires: ourWires.map(([u, v, w]) => [u + first, v + first, w]) };
  }

  // ── Tunnels, each worked out whole, whichever stretch asks first ────────
  private async bores(a: number, b: number): Promise<Bore[]> {
    let lo = a, hi = b, dark: Span[] = [], pieces: Piece[], cut: ReturnType<NearTrack["cut"]>;
    for (;;) {
      pieces = await this.load(lo, hi);
      cut = this.cut(pieces, lo, hi);
      dark = merged(cut.tracks.flatMap((t) => (t.dark.includes(true) ? spans(t.dark, 0).map(([i, j]): Span => {
        const { s } = cut.line.trace(t.p.slice(2 * i, 2 * j + 2));
        return [Math.min(...s), Math.max(...s)];
      }) : [])), 60).filter(([from, to]) => to > a && from < b);
      const [least, most] = [Math.min(lo, ...dark.map((d) => d[0] - 100)), Math.max(hi, ...dark.map((d) => d[1] + 100))];
      if ((least >= lo || lo === 0) && (most <= hi || hi === this.line.length)) break;
      if (least < lo) lo = Math.max(0, least - 1000);
      if (most > hi) hi = Math.min(this.line.length, most + 1000);
    }
    for (const [from, to] of dark) {
      const known = () => this.clusters.some((c) => c.from < to && c.to > from);
      if (known()) continue;
      await this.ground.near(this.line, from - 60, to + 60);
      if (known()) continue;                          // another stretch asked meanwhile
      const platforms = pieces.flatMap((piece) => piece.platforms).flatMap((raw) => this.platform(raw, mappedAs(raw), cut.line, cut.tracks, []) ?? []);
      this.clusters.push({ from, to, bores: findBores(cut.line, cut.tracks, from - 60, to + 60, platforms) });
    }
    return this.clusters.filter((c) => c.to > a && c.from < b).flatMap((c) => c.bores).sort((p, q) => p.from - q.from || p.left[0] - q.left[0]);
  }

  // ── Platforms, brought to the track they serve ──────────────────────────
  private platform(raw: Piece["platforms"][number], outline: Points, line: Alignment, tracks: Kept[], others: Points[]): TrackPlan["platforms"] | null {
    const [x, y] = [0, 1].map((k) => outline.filter((_, i) => i % 2 === k)), n = x.length;
    const [mx, my] = [x.reduce((p, q) => p + q, 0) / n, y.reduce((p, q) => p + q, 0) / n], middle = line.locate(mx, my);
    if (Math.abs(middle.off) > NEAR_M || middle.s < line.start + 5 || middle.s > line.length - 5) return null;
    const by = tracks.flatMap((t) => {
      const beside = outline.some((_, i) => i % 2 === 0 && distance(outline[i], outline[i + 1], t.p) < 12);
      return beside ? [t] : [];
    });
    if (!by.length) return null;
    const closed = n > 3 && Math.hypot(x[0] - x[n - 1], y[0] - y[n - 1]) < 0.5;
    outline = closed ? outline.slice(0, -2) : widened(outline, by);
    const { corners, edges } = setBack(outline, by, others), served = by.filter((t) => edges.some((e) => ends(e).some(([u, v]) => distance(u, v, t.p) < t.edgeM + 0.1)));
    const top = (p: Points) => pairs(p).map(([u, v]) => (served.length ? served : by).map((t) => footOn(u, v, t)).reduce((k, q) => (q.d < k.d ? q : k)).z + raw.aboveRailM);
    return [{
      station: this.names(raw.stop), ref: raw.ref ?? "", outline: corners, z: top(corners), edges: edges.map((points) => ({ points, z: top(points) })),
    }];
  }
}

/**
 * What lines lie on, by photos on Wikimedia Commons. Timber where they have no wires: the Douro at Tua (2008, 2021), the
 * Valeira tunnel (2014) and Pocinho (2006), and the Vouga at kilometre 2 (2008) and Macinhata. Ballast browner than elsewhere:
 * the Vouga there, and the Cascais line at Parede and Cruz Quebrada (2009). ASSUMED: that this is so all along them, and on no other.
 */
const ON_TIMBER = /^Linha do (Douro|Vouga)/, BROWN = /^Linha (do Vouga|de Cascais)/;

function open(piece: NetworkPiece): Piece {
  return {
    sections: (piece.sections ?? []).map((raw) => {
      const x = unpack(raw.x), y = unpack(raw.y), p = x.flatMap((v, i) => [v, y[i]]);
      return {
        id: raw.id, kind: raw.kind, joints: raw.joints, gaugeM: (raw.gaugeMm ?? BROAD_MM) / 1000, p, z: unpack(raw.z), s: lengths(p), box: bounds(p),
        bridges: (raw.bridges ?? []) as Span[], tunnels: (raw.tunnels ?? []) as Span[], wires: raw.wires,
        bed: raw.line === undefined ? undefined : { timber: ON_TIMBER.test(piece.lines[raw.line]) && !raw.wires?.length, brown: BROWN.test(piece.lines[raw.line]) },
      };
    }),
    platforms: piece.platforms ?? [], signals: piece.signals ?? [], crossings: piece.crossings ?? [],
  };
}

/** The parts of a track that lie under no platform for more than a few metres. */
function outside(t: Kept, platforms: Points[]): Kept[] {
  const n = t.z.length, under = Array.from({ length: n }, (_, i) => platforms.some((o) => inside(t.p[2 * i], t.p[2 * i + 1], o)));
  if (under.filter(Boolean).length < 3) return [t];
  return spans(under.map((v) => !v)).filter(([i, j]) => j - i > 2).map(([i, j]) => {
    const wiredAs = (t.wiredAs ?? []).flatMap(([a, b, volts]): [number, number, number][] => (Math.min(b, j) > Math.max(a, i) ? [[Math.max(a, i) - i, Math.min(b, j) - i, volts]] : []));
    return { ...t, p: t.p.slice(2 * i, 2 * j + 2), z: t.z.slice(i, j + 1), dark: t.dark.slice(i, j + 1), bridge: t.bridge.slice(i, j + 1), wired: t.wired.slice(i, j + 1), wiredAs };
  });
}

// ── Lines on the ground, as [x0, y0, x1, y1, …] ─────────────────────────────
function lengths(p: Points): number[] {
  const s = [0];
  for (let i = 2; i < p.length; i += 2) s.push(s[s.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
  return s;
}

function bounds(p: Points): number[] {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) {
    box[0] = Math.min(box[0], p[i]); box[1] = Math.min(box[1], p[i + 1]);
    box[2] = Math.max(box[2], p[i]); box[3] = Math.max(box[3], p[i + 1]);
  }
  return box;
}

const pairs = (p: Points) => Array.from({ length: p.length / 2 }, (_, i): [number, number] => [p[2 * i], p[2 * i + 1]]);
const ends = (p: Points): [number, number][] => [[p[0], p[1]], [p[p.length - 2], p[p.length - 1]]];

/** The nearest place on a line: how far off, on which side (left is positive), and the way it runs there. */
function foot(x: number, y: number, p: Points): { d: number; left: number; x: number; y: number; ux: number; uy: number; i: number; f: number } {
  let best = Infinity, out = { d: Infinity, left: 1, x: 0, y: 0, ux: 1, uy: 0, i: 0, f: 0 };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l2 = dx * dx + dy * dy || 1e-9;
    const f = Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / l2)), fx = p[i] + f * dx, fy = p[i + 1] + f * dy, d2 = (x - fx) ** 2 + (y - fy) ** 2;
    if (d2 >= best) continue;
    const l = Math.sqrt(l2);
    best = d2;
    out = { d: Math.sqrt(d2), left: dx * (y - fy) - dy * (x - fx) >= 0 ? 1 : -1, x: fx, y: fy, ux: dx / l, uy: dy / l, i: i / 2, f };
  }
  return out;
}
const distance = (x: number, y: number, p: Points) => foot(x, y, p).d;
const footOn = (x: number, y: number, t: Laid) => { const { d, i, f } = foot(x, y, t.p); return { d, z: t.z[i] + f * (t.z[i + 1] - t.z[i]) }; };

const mappedAs = (p: { x: number[]; y: number[] }): Points => { const y = unpack(p.y); return unpack(p.x).flatMap((v, i) => [v, y[i]]); };

/** Tells quickly whether a place is within `reach` of a line whose points are a few metres apart. */
function nearness(p: Points, reach: number): (x: number, y: number) => boolean {
  const cells = new Map<number, number[]>(), key = (i: number, j: number) => i * 1e6 + j;
  for (let i = 0; i < p.length; i += 4) {
    const k = key(Math.floor(p[i] / reach), Math.floor(p[i + 1] / reach)), list = cells.get(k);
    if (list) list.push(i); else cells.set(k, [i]);
  }
  return (x, y) => {
    const u = Math.floor(x / reach), v = Math.floor(y / reach);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const i of cells.get(key(u + a, v + b)) ?? []) if ((p[i] - x) ** 2 + (p[i + 1] - y) ** 2 < reach * reach) return true;
    }
    return false;
  };
}

// ── What is known by the metre, given to points ─────────────────────────────
/** Marks the points inside any of these stretches. */
function mask(s: number[], stretches: Span[], into: boolean[]): boolean[] {
  for (const [a, b] of stretches) for (let i = 0; i < s.length; i++) if (s[i] >= a - 0.1 && s[i] <= b + 0.1) into[i] = true;
  return into;
}

/** Where a list is true, as [first, last]; only runs of more than `least` points past the first. */
function spans(on: boolean[], least = 1): Span[] {
  const out: Span[] = [];
  for (let i = 0, from = -1; i <= on.length; i++) {
    if (on[i] && from < 0) from = i;
    else if (!on[i] && from >= 0) { if (i - 1 - from >= least) out.push([from, i - 1]); from = -1; }
  }
  return out;
}

function merged(list: Span[], gap: number): Span[] {
  const out: Span[] = [];
  for (const [a, b] of list.sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && a - last[1] < gap) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

/** [m, volts] from each place on, as [from, to, volts] where there are wires. */
function steps(list: number[][], length: number): [number, number, number][] {
  return list.flatMap(([m, volts], i): [number, number, number][] => (volts < 0 ? [] : [[m, list[i + 1]?.[0] ?? length, volts]]));
}

/** Stretches in metres as [first, last, value] in points at `s`: neighbours share the point between them. */
function hold(stretches: [number, number, number][], s: number[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i + 1 < s.length; i++) {
    const middle = (s[i] + s[i + 1]) / 2, volts = stretches.findLast(([a, b]) => middle >= a && middle < b)?.[2] ?? -1, last = out[out.length - 1];
    if (volts < 0) continue;
    if (last?.[1] === i && last[2] === volts) last[1] = i + 1; else out.push([i, i + 1, volts]);
  }
  return out;
}

/** Whether the step after each point is wired. */
function covering(wires: number[][], n: number): boolean[] {
  const out = new Array<boolean>(n).fill(false);
  for (const [a, b] of wires) out.fill(true, a, b);
  return out;
}

function at(bore: Bore, what: "left" | "right" | "z", s: number): number {
  const v = bore[what], f = Math.max(0, Math.min(v.length - 1.001, ((s - bore.from) / (bore.to - bore.from)) * (v.length - 1))), i = Math.floor(f);
  return v[i] + (f - i) * (v[i + 1] - v[i]);
}

// ── Platform outlines ───────────────────────────────────────────────────────
/** A platform mapped only as its middle line, made as wide as it can be: its edge beside the track, and as far again on the other side. */
function widened(middle: Points, by: Kept[]): Points {
  const near: number[][] = [], far: number[][] = [];
  for (const [x, y] of pairs(middle)) {
    const f = nearest(x, y, by), half = Math.max(1, Math.min(4, f.d - f.edgeM));
    const [nx, ny] = [-f.uy * f.left, f.ux * f.left];                       // away from the track
    near.push([x - nx * half, y - ny * half]); far.push([x + nx * half, y + ny * half]);
  }
  return [...near, ...far.reverse()].flat();
}

/** Twice what an outline goes round, positive if that is to the left. */
const area = (p: Points) => p.reduce((sum, x, i) => (i % 2 ? sum : sum + x * p[(i + 3) % p.length] - p[(i + 2) % p.length] * p[i + 1]), 0);
const nearest = (x: number, y: number, by: Kept[]) => by.map((t) => ({ ...foot(x, y, t.p), edgeM: t.edgeM })).reduce((a, b) => (b.d < a.d ? b : a));
const edgeBy = (gaugeM: number) => (gaugeM < 1.2 ? METRE_EDGE_M : EDGE_M);

/**
 * Brings a platform's track-side edges to where the trains there want them: mapped outlines are a metre or so out either way.
 * An edge looks at its track, with none of the `others` between: the back of a narrow platform is as near to a track, but looks away,
 * and an island can be mapped as two halves that lie against each other.
 */
function setBack(outline: Points, by: Kept[], others: Points[]): { corners: Points; edges: Points[] } {
  const p: number[][] = [], on: boolean[] = [], corner = pairs(outline);
  corner.forEach(([x, y], k) => {
    const [u, v] = corner[(k + 1) % corner.length], n = Math.max(1, Math.round(Math.hypot(u - x, v - y) / 4));
    for (let i = 0; i < n; i++) p.push([x + ((u - x) * i) / n, y + ((v - y) * i) / n]);
  });
  const mapped = p.map((q) => [...q]), round = Math.sign(area(outline)) || 1, turns: boolean[] = [];             // whether the way to each place is round an end
  mapped.forEach(([x, y], i) => {
    const [a, b] = [mapped.at(i - 1)!, mapped[(i + 1) % mapped.length]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, out = [(round * (b[1] - a[1])) / l, (-round * (b[0] - a[0])) / l];
    const beside = by.map((t) => ({ ...foot(x, y, t.p), edgeM: t.edgeM })).filter((f) => f.d < BESIDE_M).sort((f, g) => f.d - g.d);
    /** The side of a track that the platform is on, if need be by where the rest of it lies. */
    const home = (f: typeof beside[number]) => (f.d > ASTRAY_M ? f.left : Math.sign(mapped.reduce((sum, [u, v]) => (Math.hypot(u - x, v - y) > HEREABOUTS_M ? sum : sum + Math.max(-4, Math.min(4, f.ux * (v - f.y) - f.uy * (u - f.x)))), 0)) || f.left);
    const faced = beside.find((f) => home(f) * (f.uy * out[0] - f.ux * out[1]) > 0.5), close = !!faced && !others.some((o) => inside(x + out[0] * GAP_M, y + out[1] * GAP_M, o));
    // What is no edge may not be in the way of a train either.
    const f = close ? faced : beside[0]?.d < beside[0]?.edgeM ? beside[0] : null;
    if (f) p[i] = [f.x - f.uy * home(f) * f.edgeM, f.y + f.ux * home(f) * f.edgeM];
    on.push(close);
    const [u, v] = mapped.at(i - 1)!;
    turns.push(!!f && Math.abs(f.ux * (x - u) + f.uy * (y - v)) < Math.hypot(x - u, y - v) / 2);
  });
  // Where the map draws it across a track that trains run on, it keeps to the side that most of it is on.
  for (const t of by) {
    if (t.section && t.section.kind !== "running") continue;
    const outer = p.flat();
    if (pairs(t.p).filter(([x, y]) => inside(x, y, outer)).length < 4) continue;
    const feet = p.map(([x, y]) => foot(x, y, t.p)), passed = feet.map((f) => (f.i > 0 || f.f > 0) && (f.i < t.p.length / 2 - 2 || f.f < 1) && f.d < ACROSS_M), home = Math.sign(feet.reduce((sum, f, i) => sum + (passed[i] ? f.left * Math.min(f.d, 4) : 0), 0));
    feet.forEach((f, i) => { if (passed[i] && f.left !== home) { p[i] = [f.x - f.uy * home * t.edgeM, f.y + f.ux * home * t.edgeM]; on[i] = false; } });
  }
  const n = p.length, first = Math.max(0, on.findIndex((edge, i) => !edge || turns[i])), edges: number[][][] = [[]];
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n;
    if ((!on[i] || turns[i]) && edges[edges.length - 1].length) edges.push([]);
    if (on[i]) edges[edges.length - 1].push(p[i]);
  }
  const bends = (i: number) => {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
    return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 0.02;
  };
  return { corners: p.filter((_, i) => i % 3 === 0 || bends(i)).flat(), edges: edges.filter((e) => e.length > 3).map((e) => e.flat()) };
}
