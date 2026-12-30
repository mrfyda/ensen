// BRIDGES — what carries a track or a road over what is below it, as geometry: arches of
// cut stone, plate girders and trusses of steel on stone piers, beams, slabs and boxes of concrete.
//
// Where a bridge is, how long and how high, comes with its body (bridge-body.ts); of which kind it is
// from network/bridges.json for the railway's own. GENERIC: how each kind is made, after photographs
// of Portuguese ones: spans, depths, the shape of piers, railings.
//
// For a worker: geometry only. A bridge is built span by span, so that each can belong to another part of the world.

import { Faces } from "./faces.ts";
import { Frame } from "./ribbon.ts";

import type { BridgeBody } from "./bridge-body.ts";
import type { Place, Tint, Vec } from "./ribbon.ts";

/**
 * arches: of cut stone. girder: steel plates under the track, on stone. truss: the same with lattices. through: lattices beside the
 * track and over it. double: those with a road on top. slab, beams, box: concrete, the last for long spans. suspension: hung from cables.
 */
export type BridgeKind = "arches" | "girder" | "truss" | "through" | "double" | "slab" | "beams" | "box" | "suspension";
export type BridgePaint = "red" | "green" | "grey" | "white";
/** Kinds whose track lies on steel, with no ballast. */
export const ON_STEEL = new Set<BridgeKind>(["girder", "truss", "through", "double", "suspension"]);

/** What a bridge is made into: cut stone, concrete, and steel. */
export interface Masses { stone: Faces; concrete: Faces; steel: Frame }
export const masses = (): Masses => ({ stone: new Faces(), concrete: new Faces(), steel: new Frame() });

/** What is built over: heights of the ground, and whether a pier can stand at a place, from one height to another. */
export interface Below {
  ground(x: number, y: number): number;
  free(x: number, y: number, low: number, high: number): boolean;
  /** The top of whatever runs underground there, which no foot reaches into (m above the sea). */
  roof?(x: number, y: number): number;
  /** The same for trains alone, where something may stand on a road for want of a better place. */
  noTrain?(x: number, y: number, low: number, high: number): boolean;
}

export interface Span { from: number; to: number; first: boolean; last: boolean }

/** The deck across, on its right side: metres out from the outermost track (or the road's edge) and up from the rail. Drawn on the left the other way round. */
interface Deck { rim: [out: number, up: number][]; under: number; floor: number; rail: { out: number; up: number; high: number; bars: boolean } | null }
const STONE_RIM: Deck = { rim: [[3.2, -0.88], [3.2, -0.22], [3.62, -0.22], [3.62, -0.72], [3.86, -0.76], [3.86, -1.02], [3.62, -1.12]], under: -1.12, floor: -0.88, rail: { out: 3.42, up: -0.22, high: 0.95, bars: false } };
const CONCRETE_RIM: Deck = { rim: [[3.2, -0.88], [3.2, -0.42], [3.36, -0.42], [3.36, -0.5], [4.3, -0.5], [4.3, -1.0], [4.05, -1.04], [3.1, -1.3]], under: -1.3, floor: -0.88, rail: { out: 4.18, up: -0.5, high: 1.1, bars: false } };
/** Of a road: with a kerb and a pavement, and a solid parapet where it is a main one. */
const ROAD_RIM: Deck = { rim: [[0, 0.02], [0, 0.15], [0.95, 0.15], [0.95, -0.35], [0.75, -0.45], [0.75, -0.62]], under: -0.62, floor: 0, rail: { out: 0.85, up: 0.15, high: 1.0, bars: true } };
const MAIN_RIM: Deck = { rim: [[0, 0.02], [0.18, 0.3], [0.28, 0.85], [0.48, 0.85], [0.48, 0.05], [0.9, 0.05], [0.9, -0.5], [0.7, -0.6]], under: -0.6, floor: 0, rail: { out: 0.82, up: 0.05, high: 1.0, bars: true } };
/** Of steel: a floor of plates under the sleepers, and a walkway beside them. */
const FOOT_SIDE = [-0.3, 1.2] as const;
const PLATE_UP = -0.4, WALK_M = 2.75, TRUSS_OUT_M = 3.05;
/** The road on top of a double one: how far out from the track it reaches, and how high it lies. */
export const ROAD_UP_M = 7.35;
const ROAD_OUT_M = 4.1, ASPHALT: Tint = [0.09, 0.09, 0.095, 0];

/** Paint and rust: the greys and greens of steel bridges, as linear light; which is a bridge's own chance. The last number keeps it from shining like bare metal. */
const PAINTS: Tint[] = [[0.27, 0.29, 0.28, 0.55], [0.2, 0.25, 0.22, 0.55], [0.33, 0.33, 0.31, 0.5], [0.24, 0.27, 0.3, 0.55]];
const PAINTED: Record<BridgePaint, Tint> = { red: [0.3, 0.075, 0.045, 0.45], green: [0.05, 0.145, 0.1, 0.4], grey: [0.38, 0.4, 0.41, 0.5], white: [0.62, 0.62, 0.6, 0.2] };
const FLOOR: Tint = [0.1, 0.1, 0.095, 0.6], GALVANISED: Tint = [0.36, 0.37, 0.37, 0.7], RAILS: Tint = [0.12, 0.08, 0.06, 0.6];

/** How long the spans of each kind are, about (m), and between which bounds a stone arch is. */
const SPAN_M: Record<BridgeKind, number> = { arches: 11, girder: 20, truss: 38, through: 42, double: 58, slab: 13, beams: 21, box: 38, suspension: 1013 };

export interface BridgePlan { body: BridgeBody; kind: BridgeKind; road?: "main" | "street" | "foot"; paint?: BridgePaint; arched?: boolean; /** Whether it goes on from another part of the same bridge, and into another. */ after?: boolean; before?: boolean; seed: number; supports: number[]; /** Where no pier can stand for the tracks below: the places across of the columns of a frame that carries the deck there. */ frames?: Map<number, number[]>; haunch?: number; depth?: number; /** Whether it is seen from so near that railings need their bars. */ fine?: boolean; /** How far all that carries it may reach under the road, so that trains have room (m). */ roomM?: number }

/** Whether something as wide as the bridge, and so much wider, can stand under it at a place, up to a height above the sea. A track can pass it at any slant. */
function clearAcross(body: BridgeBody, u: number, more: number, top: number, { ground, free }: Pick<Below, "ground" | "free">): boolean {
  const a = body.leftAt(u) - more, wide = body.rightAt(u) + more - a, n = Math.ceil(wide / 1.5);
  for (let k = 0; k <= n; k++) { const { x, y } = body.placeAt(u, a + (wide * k) / n); if (!free(x, y, Math.min(top, ground(x, y)) - 1, top)) return false; }
  return true;
}

/** How far beside its deck a frame may stand, and the most between two of its columns (m). */
const FRAME_OUT_M = 9, FRAME_WIDE_M = 34, ONE_ARM_M = 4.5;
/** Places across for the columns of a frame over tracks: one on each side of the middle, as near under the deck's edges as is free. Null where there are none. */
export function columnsAt(body: BridgeBody, u: number, { ground, free }: Below): number[] | null {
  const a = body.leftAt(u), b = body.rightAt(u), m = (a + b) / 2, top = body.topAt(u) - 1.4;
  const clear = (off: number) => { const { x, y } = body.placeAt(u, off), low = ground(x, y) - 1; return low < top - 2 && free(x, y, low, top); };
  const from = (edge: number, side: number) => { for (let d = 0; d <= FRAME_OUT_M + (b - a) / 2; d += 0.5) for (const off of [edge + side * d, edge - side * d]) if ((off - m) * side > 0.5 && (off - edge) * side <= FRAME_OUT_M && clear(off)) return off; return null; };
  const [left, right] = [from(a, -1), from(b, 1)];
  if (left !== null && right !== null && right - left < FRAME_WIDE_M) return [left, right];
  // With tracks on one side only, one column reaches over them.
  const one = [left, right].filter((v) => v !== null).sort((p, q) => Math.abs(p - m) - Math.abs(q - m))[0];
  return one !== undefined && Math.abs(one - m) < (b - a) / 2 + ONE_ARM_M ? [one] : null;
}

/** Where the piers of a bridge stand, its two ends among them: as given, or evenly, moved off what runs underneath. */
export function supportsOf(body: BridgeBody, kind: BridgeKind, highest: number, below: Below, given?: number[], frames = new Map<number, number[]>()): number[] {
  const L = body.lengthM;
  if (given?.length) { const all = given.reduce((a, b) => a + b, 0); let at = 0; return [0, ...given.map((v) => (at += (v * L) / all))]; }
  // Tall piers cost more than long spans.
  const want = kind === "arches" ? (highest > 48 ? 25 : Math.max(5, Math.min(15, 4 + highest * 0.55))) : kind === "slab" ? SPAN_M.slab : SPAN_M[kind] * (highest > 25 ? 1.35 : highest < 7 ? 0.75 : 1);
  const n = Math.max(1, Math.round(L / want)), out = [0];
  for (let k = 1; k < n; k++) {
    const even = (k * L) / n, places = [0, 1, -1, 2, -2, 3, -3, 4, -4].map((d) => even + (d * L) / n / 10).filter((u) => u - out[out.length - 1] > (0.3 * L) / n);
    const solid = places.find((u) => clearAcross(body, u, 1, body.topAt(u) - 1.4, below));
    if (solid !== undefined) { out.push(solid); continue; }
    if (kind === "arches") continue;
    for (const u of places) { const columns = columnsAt(body, u, below); if (columns) { frames.set(u, columns); out.push(u); break; } }
  }
  return [...out, L];
}

/** From the rail to the lowest of what is built over it: clear of the wires, and what holds them there. */
const ROOM_M = 5.65;
/** How much room there is under what a bridge carries for all that holds that up, over the highest track that runs below; Infinity where none does. */
export function roomUnder(body: BridgeBody, tracks: Iterable<{ x: number; y: number; z: number }>): number {
  const seen = [...tracks], n = Math.ceil(body.lengthM / 3);
  let least = Infinity;
  for (let k = 0; k <= n; k++) {
    const u = (body.lengthM * k) / n, middle = (body.leftAt(u) + body.rightAt(u)) / 2, { x, y } = body.placeAt(u, middle), reach = (body.rightAt(u) - body.leftAt(u)) / 2 + 5, top = body.topAt(u);
    for (const t of seen) if (Math.abs(t.x - x) < reach && Math.abs(t.y - y) < reach && t.z < top - 3) least = Math.min(least, top - t.z);
  }
  return least - ROOM_M;
}

export const spansOf = ({ supports }: BridgePlan): Span[] => supports.slice(1).map((to, i) => ({ from: supports[i], to, first: i === 0, last: i + 2 === supports.length }));

/** Builds one span with its deck and what holds it up at its beginning; the last one what is at its end as well. */
export function raise(plan: BridgePlan, span: Span, below: Below, into: Masses, centre: Place): void { new Raising(plan, span, below, into, centre).all(); }

class Raising {
  private readonly body: BridgeBody;
  private readonly tint: Tint;
  private readonly plan: BridgePlan;
  private readonly span: Span;
  private readonly below: Below;
  private readonly into: Masses;
  private readonly centre: Place;
  private readonly steps: number[];
  constructor(plan: BridgePlan, span: Span, below: Below, into: Masses, centre: Place) {
    this.plan = plan; this.span = span; this.below = below; this.into = into; this.centre = centre; this.body = plan.body;
    this.tint = plan.paint ? PAINTED[plan.paint] : PAINTS[plan.seed % PAINTS.length];
    const n = Math.max(1, Math.ceil((span.to - span.from) / 5));
    this.steps = Array.from({ length: n + 1 }, (_, i) => span.from + ((span.to - span.from) * i) / n);
    into.stone.paint = 0.9 + 0.2 * ((plan.seed * 0.37) % 1); into.concrete.paint = plan.paint === "white" ? 1.4 : 0.92 + 0.2 * ((plan.seed * 0.61) % 1);
  }

  all(): void {
    const { kind } = this.plan;
    if (kind === "arches") this.arch();
    else if (kind === "slab" || kind === "beams" || kind === "box") this.concrete();
    else this.steelwork();
    const { first, last, from, to } = this.span;
    // At the end of another part stands its pier, but none in the way of a track.
    if (first && !this.plan.after) this.abutment(from, -1); else if (!first || !this.plan.road || this.plan.frames?.has(from)) this.pier(from);
    if (last && !this.plan.before) this.abutment(to, 1); else if (last && this.plan.frames?.has(to)) this.pier(to);
  }

  // ── Places ───────────────────────────────────────────────────────────────
  /** Beside the bridge: `side` -1 for its left, 1 for its right, so far out from the outermost track there and so far up from its rail. */
  private edge(u: number, side: number, out: number, up: number): Vec {
    const { body } = this, to = Math.min(out, body.reach(u, side));
    return body.at(u, side < 0 ? body.leftAt(u) - to : body.rightAt(u) + to, body.topAt(u, side) + up, this.centre);
  }
  private over(u: number, off: number, z: number): Vec { return this.body.at(u, off, z, this.centre); }
  /** The lowest of the ground across the bridge at a place, up to so far out from its outermost tracks, as a height in the scene. */
  private foot(u: number, out: number): number {
    const { body } = this, a = body.leftAt(u) - out, b = body.rightAt(u) + out;
    return Math.min(...[a, (a + b) / 2, b].map((off) => { const { x, y } = body.placeAt(u, off); return this.below.ground(x, y); })) - this.centre.z;
  }
  /** Out of the bridge on one side, and along it. */
  private outward(u: number, side: number): Vec { const [x, , z] = this.body.way(u); return [side * -z, 0, side * x]; }

  /** Whether another track runs beside the bridge there, so that its edge is no edge. */
  private shut(u: number, side: number): boolean { return this.body.halfway(u, side) < 5; }

  /** Sweeps one side of the deck along the span, or all of it, between two distances. */
  private rim(faces: Faces, { rim }: Deck, steps: number[]): void {
    const widest = Math.max(...rim.map(([out]) => out));
    for (const side of [-1, 1]) {
      let round = 0;
      for (let k = 0; k + 1 < rim.length; k++) {
        const [[o0, h0], [o1, h1]] = [rim[k], rim[k + 1]], l = Math.hypot(o1 - o0, h1 - h0), up = o1 - o0, out = h0 - h1, down = h1 < rim[0][1] - 0.3 && o1 < o0 ? 0.62 : 1;
        for (let i = 0; i + 1 < steps.length; i++) {
          const [a, b] = [steps[i], steps[i + 1]], [ox, , oz] = this.outward(a, side);
          if (this.shut(a, side) || this.shut(b, side)) {
            // Level to where the next deck or the next track's bed begins, above and below.
            const to = (u: number) => (this.shut(u, side) ? 9 : widest);
            if (!k) for (const [h, looks] of [[rim[0][1], 1], [rim[rim.length - 1][1], -1]]) faces.quad([this.edge(a, side, Math.min(o0, 2), h), this.edge(a, side, to(a), h), this.edge(b, side, Math.min(o0, 2), h), this.edge(b, side, to(b), h)], [[a, 0], [a, 3], [b, 0], [b, 3]], [looks > 0 ? 0.8 : 0.5], [0, looks, 0]);
            continue;
          }
          faces.quad([this.edge(a, side, o0, h0), this.edge(a, side, o1, h1), this.edge(b, side, o0, h0), this.edge(b, side, o1, h1)], [[a, round], [a, round + l], [b, round], [b, round + l]], [down], [ox * out, up, oz * out]);
        }
        round += l;
      }
    }
  }
  /** A flat face from side to side, looking up or down. */
  private across(faces: Faces, out: number, up: number, looks: 1 | -1, shade: number, steps = this.steps): void {
    for (let i = 0; i + 1 < steps.length; i++) {
      const [a, b] = [steps[i], steps[i + 1]], corners: [Vec, Vec, Vec, Vec] = [this.edge(a, -1, out, up), this.edge(a, 1, out, up), this.edge(b, -1, out, up), this.edge(b, 1, out, up)];
      const w = (u: number, side: number) => side * out + (side < 0 ? this.body.leftAt(u) : this.body.rightAt(u));
      faces.quad(corners, [[a, w(a, -1)], [a, w(a, 1)], [b, w(b, -1)], [b, w(b, 1)]], [shade], [0, looks, 0]);
    }
  }

  /** Posts and rails, and bars between them where people pass. */
  private railing({ rail }: Deck, tint: Tint, from: number, to: number): void {
    if (!rail) return;
    const { steel } = this.into, n = Math.max(1, Math.round((to - from) / 2)), { out, up, high } = rail, bars = rail.bars && this.plan.fine;
    for (const side of [-1, 1]) {
      for (let i = 0; i <= n; i++) {
        const u = from + ((to - from) * i) / n;
        if (this.shut(u, side)) continue;
        const [wx, , wz] = this.body.way(u), across = this.outward(u, side), foot = this.edge(u, side, out, up), head = this.edge(u, side, out, up + high);
        steel.beam(foot, head, [wx * 0.025, 0, wz * 0.025], [across[0] * 0.025, 0, across[2] * 0.025], tint);
        if (i === n) break;
        const v = u + (to - from) / n;
        if (this.shut(u, side) || this.shut(v, side)) continue;
        for (const h of bars ? [0.1, high] : [high / 3, (2 * high) / 3, high]) steel.bar(this.edge(u, side, out, up + h), this.edge(v, side, out, up + h), h === high ? 0.028 : 0.02, tint, 4);
        if (bars) for (let k = 1; k < 13; k++) { const w = u + ((v - u) * k) / 13; steel.bar(this.edge(w, side, out, up + 0.1), this.edge(w, side, out, up + high), 0.011, tint, 3); }
      }
    }
  }

  // ── Cut stone ────────────────────────────────────────────────────────────
  /** A foot so deep, but in no tunnel under it. */
  private deep(u: number, out: number, foot: number): number {
    const { body, below: { roof } } = this, a = body.leftAt(u) - out, b = body.rightAt(u) + out, n = Math.ceil((b - a) / 2);
    return roof ? Math.max(foot, ...Array.from({ length: n + 1 }, (_, k) => { const { x, y } = body.placeAt(u, a + ((b - a) * k) / n); return roof(x, y) - this.centre.z; })) : foot;
  }
  private pierThick(u: number): number { return Math.max(1.3, Math.min(4.2, 1 + 0.075 * (this.body.topAt(u) - this.centre.z - this.foot(u, 0)))); }

  private arch(): void {
    const { body, into: { stone } } = this, { from, to, first, last } = this.span, deck = this.deck(), mid = (from + to) / 2, ends = [first ? 0.5 : this.pierThick(from) / 2, last ? 0.5 : this.pierThick(to) / 2];
    const a = from + ends[0], b = to - ends[1], half = (b - a) / 2, c = (a + b) / 2, crown = body.topAt(mid) + deck.under - 0.55 - this.centre.z, ground = this.foot(mid, 0);
    const rise = Math.max(0.6, Math.min(half, (crown - ground) * 0.8)), spring = crown - rise, N = Math.max(8, Math.min(18, Math.round(half * 2)));
    const face = deck.rim[deck.rim.length - 1][0], arc = Array.from({ length: N + 1 }, (_, i) => { const t = Math.PI * (1 - i / N); return { u: c + half * Math.cos(t), z: spring + rise * Math.sin(t), nu: Math.cos(t) / half, nz: Math.sin(t) / rise }; });
    const point = (u: number, side: number, out: number, z: number): Vec => { const v = this.edge(u, side, out, 0); return [v[0], z, v[2]]; }, brow = (u: number, side: number) => this.edge(u, side, 0, deck.under)[1], RING = 0.62;
    const outer = arc.map(({ u, z, nu, nz }) => { const l = Math.hypot(nu, nz) || 1; return { u: Math.max(from, Math.min(to, u + (nu / l) * RING)), z: z + (nz / l) * RING }; });
    for (const side of [-1, 1]) {
      const looks = this.outward(mid, side);
      // The wall over the arch, and beside it over the piers.
      for (let i = 0; i < N; i++) {
        const [p, q] = [arc[i], arc[i + 1]], [tp, tq] = [brow(p.u, side), brow(q.u, side)];
        stone.quad([point(p.u, side, face, p.z), point(p.u, side, face, tp), point(q.u, side, face, q.z), point(q.u, side, face, tq)], [[p.u, p.z], [p.u, tp], [q.u, q.z], [q.u, tq]], [0.9, 0.78, 0.9, 0.78], looks);
        const [op, oq] = [outer[i], outer[i + 1]], run = (half + rise) * 0.8;
        stone.quad([point(p.u, side, face + 0.07, p.z), point(op.u, side, face + 0.07, op.z), point(q.u, side, face + 0.07, q.z), point(oq.u, side, face + 0.07, oq.z)], [[0, (run * i) / N], [RING, (run * i) / N], [0, (run * (i + 1)) / N], [RING, (run * (i + 1)) / N]], [1.12], looks);
        stone.quad([point(op.u, side, face, op.z), point(op.u, side, face + 0.07, op.z), point(oq.u, side, face, oq.z), point(oq.u, side, face + 0.07, oq.z)], [[0, 0], [0.07, 0], [0, 1], [0.07, 1]], [1.1], [0, 1, 0]);
      }
      for (const [u, v] of [[from, a], [b, to]]) if (v - u > 0.05) stone.quad([point(u, side, face, spring - 0.5), point(u, side, face, brow(u, side)), point(v, side, face, spring - 0.5), point(v, side, face, brow(v, side))], [[u, spring], [u, brow(u, side)], [v, spring], [v, brow(v, side)]], [0.88, 0.78, 0.88, 0.78], looks);
    }
    let run = 0;
    for (let i = 0; i < N; i++) {
      const [p, q] = [arc[i], arc[i + 1]], l = Math.hypot(q.u - p.u, q.z - p.z), wide = body.rightAt(mid) - body.leftAt(mid) + 2 * face;
      stone.quad([point(p.u, -1, face + 0.07, p.z), point(p.u, 1, face + 0.07, p.z), point(q.u, -1, face + 0.07, q.z), point(q.u, 1, face + 0.07, q.z)], [[0, run], [wide, run], [0, run + l], [wide, run + l]], [0.62 + 0.2 * Math.abs(1 - (2 * i) / N)], [-(p.nu + q.nu) * this.body.way(mid)[0], -(p.nz + q.nz), -(p.nu + q.nu) * this.body.way(mid)[2]]);
      run += l;
    }
    this.finish(stone, deck);
    this.springs = spring;
  }
  private springs = -Infinity;

  /** The deck's edges and its floor, and its railing. */
  private finish(faces: Faces, deck: Deck): void {
    this.rim(faces, deck, this.steps);
    if (!this.plan.road) this.across(faces, deck.rim[0][0], deck.floor, 1, 0.8);
    this.railing(deck, this.plan.road ? this.tint : GALVANISED, this.span.from, this.span.to);
  }

  private deck(): Deck {
    const { road, kind } = this.plan;
    if (road) return road === "main" ? MAIN_RIM : ROAD_RIM;
    return kind === "arches" ? STONE_RIM : CONCRETE_RIM;
  }

  // ── Concrete ─────────────────────────────────────────────────────────────
  /** How deep what carries the deck is, under it, some way along the span (m). */
  private depth(u: number): number {
    const { kind, haunch = 0, depth, road } = this.plan, { from, to, first, last } = this.span, long = to - from, f = (u - from) / long;
    const own = depth ?? (kind === "slab" ? Math.max(0.35, Math.min(1.1, long / 22 - 0.2)) : kind === "beams" ? Math.max(0.8, Math.min(2.1, long / (road ? 18 : 14))) : Math.max(1.8, Math.min(4.5, long / 15)));
    // Deepest over a pier, where there is one.
    const room = (this.plan.roomM ?? Infinity) + this.deck().under;
    const toPier = f < 0.5 ? (first ? 0 : 1 - 2 * f) : last ? 0 : 2 * f - 1;
    return Math.max(0.25, Math.min(room, own + haunch * toPier ** 2));
  }

  private concrete(): void {
    const { body, into: { concrete } } = this, { from, to } = this.span, deck = this.deck(), { kind, road } = this.plan, inner = deck.rim[deck.rim.length - 1][0];
    this.finish(concrete, deck);
    this.across(concrete, inner, deck.under, -1, 0.5);
    const wide = (u: number) => body.rightAt(u) - body.leftAt(u) + 2 * inner;
    /** One beam as three faces, `half` as wide, or narrower at its foot. */
    const beam = (offAt: (u: number) => number, half: number, foot = half) => {
      for (let i = 0; i + 1 < this.steps.length; i++) {
        const [a, b] = [this.steps[i], this.steps[i + 1]], top = (u: number) => body.topAt(u) + deck.under + 0.02, low = (u: number) => top(u) - this.depth(u), [wx, , wz] = this.outward(a, 1);
        for (const side of [-1, 1]) concrete.quad([this.over(a, offAt(a) + side * foot, low(a)), this.over(a, offAt(a) + side * half, top(a)), this.over(b, offAt(b) + side * foot, low(b)), this.over(b, offAt(b) + side * half, top(b))], [[a, 0], [a, this.depth(a)], [b, 0], [b, this.depth(b)]], [0.86, 0.55, 0.86, 0.55], [side * wx, 0, side * wz]);
        concrete.quad([this.over(a, offAt(a) - foot, low(a)), this.over(a, offAt(a) + foot, low(a)), this.over(b, offAt(b) - foot, low(b)), this.over(b, offAt(b) + foot, low(b))], [[a, 0], [a, 2 * foot], [b, 0], [b, 2 * foot]], [0.66], [0, -1, 0]);
      }
    };
    const middle = (u: number) => (body.leftAt(u) + body.rightAt(u)) / 2;
    if (kind === "slab") beam(middle, wide(from) / 2 - 0.5);
    else if (kind === "box") for (const s of wide(from) > 16 ? [-0.25, 0.25] : [0]) beam((u) => middle(u) + s * wide(u), Math.min(4.6, wide(from) * (s ? 0.2 : 0.4)), Math.min(3.4, wide(from) * (s ? 0.14 : 0.29)));
    else { const n = Math.max(2, Math.round(wide(from) / (road ? 2.6 : 2.1)) + 1); for (let k = 0; k < n; k++) beam((u) => middle(u) + ((k + 0.5) / n - 0.5) * (wide(u) - 0.3), 0.26); }
    // Where beams meet on a pier a cross-beam ties them.
    if (kind === "beams") for (const u of [from + 0.3, to - 0.3]) this.block(concrete, u, 0.25, inner - 0.15, deck.under, -this.depth(u) * 0.8);
  }

  /** A box square across the bridge: half as long, out from the outermost tracks, from one height above the rail to another lower one. */
  private block(faces: Faces, u: number, half: number, out: number, top: number, more: number, shade: [number, number] = [0.7, 0.7]): void {
    const { body } = this, a = body.leftAt(u) - Math.min(out, body.reach(u, -1)), b = body.rightAt(u) + Math.min(out, body.reach(u, 1)), z = body.topAt(u) + top, ring = (h: number) => ([[-half, a], [half, a], [half, b], [-half, b]] as const).map(([d, off]) => this.over(u + d, off, h));
    faces.prism(ring(z + more), ring(z), shade, shade[0]);
  }

  // ── Steel ────────────────────────────────────────────────────────────────
  private steelwork(): void {
    const { body, tint, into: { steel }, plan: { kind, road } } = this, { from, to } = this.span, long = to - from, middle = (u: number) => (body.leftAt(u) + body.rightAt(u)) / 2;
    const [wx, , wz] = body.way((from + to) / 2), across: Vec = this.outward((from + to) / 2, 1), high = (h: number): Vec => [0, h, 0], along = (m: number): Vec => [wx * m, 0, wz * m], out = (m: number): Vec => [across[0] * m, 0, across[2] * m];
    const over = kind === "through" || kind === "double", tall = 6.7, low = road ? -1 : -1.35, roadUp = road ? 0 : PLATE_UP, wide = road ? 0.1 : 2.05, walk = road ? 0.1 : WALK_M;
    const edge = (u: number, side: number, o: number, up: number) => this.edge(u, side, o, up);
    /** Where the trusses are arched they are no higher than a train at the ends of a span. */
    const headAt = (f: number, h: number) => (this.plan.arched && over ? 5.6 + (Math.max(h, long * 0.13) - 5.6) * 4 * f * (1 - f) : h);
    /** A lattice in one upright plane: chords, posts and crossed bars. */
    const lattice = (side: number, o: number, low: number, top: number, n: number, heavy: number) => {
      const p = (i: number, h: number) => edge(from + (long * i) / n, side, o, h === top ? headAt(i / n, h) : h);
      for (const h of [low, top]) for (let i = 0; i < n; i += 2) steel.beam(p(i, h), p(Math.min(n, i + 2), h), high(0.15 * heavy), out(0.19 * heavy), tint);
      if (kind === "double") {
        // A net of bars, each across three fields.
        for (let i = -2; i < n; i++) for (const [a, b] of [[low, top], [top, low]]) {
          const [u, v] = [Math.max(0, i), Math.min(n, i + 3)], cutAt = (j: number) => a + ((b - a) * (j - i)) / 3;
          steel.beam(edge(from + (long * u) / n, side, o, cutAt(u)), edge(from + (long * v) / n, side, o, cutAt(v)), along(0.075 * heavy), out(0.03 + 0.03 * Number(a < b)), tint);
        }
        for (const i of [0, n]) steel.beam(p(i, low), p(i, top), along(0.3 * heavy), out(0.16 * heavy), tint);
        return;
      }
      for (let i = 0; i <= n; i++) steel.beam(p(i, low), p(i, top), along((i % n ? 0.09 : 0.2) * heavy), out(0.12 * heavy), tint);
      for (let i = 0; i < n; i++) for (const [a, b] of [[low, top], [top, low]]) steel.beam(p(i, a), p(i + 1, b), along(0.085 * heavy), out(0.03 + 0.03 * Number(a < b)), tint);
    };
    /** Crossed bars that lie flat between the two sides. */
    const laid = (o: number, h: number, n: number, m: number) => {
      const p = (i: number, side: number) => edge(from + (long * i) / n, side, o, h);
      for (let i = 0; i < n; i++) for (const side of [-1, 1]) steel.beam(p(i, side), p(i + 1, -side), along(m), high(m * 0.6), tint);
    };
    const panels = Math.max(2, Math.round(long / (kind === "double" ? 2.9 : over ? 5.4 : kind === "truss" ? Math.max(3.4, long / 11) : 4)));
    // The floor: plates with a seam at every beam, the beams under it, and those along it under the rails.
    const floors = Math.max(1, Math.round(long / 3));
    for (let i = 0; i < floors; i++) {
      const [a, b] = [from + (long * i) / floors, from + (long * (i + 1)) / floors], o = this.body.rightAt(a) - this.body.leftAt(a) + 2 * walk;
      steel.beam(this.over(a, middle(a), body.topAt(a) + roadUp - 0.03), this.over(b, middle(b), body.topAt(b) + roadUp - 0.03), out(o / 2), high(0.03), FLOOR);
      steel.beam(edge(a, -1, over ? TRUSS_OUT_M : wide, roadUp - (road ? 0.16 : 0.3)), edge(a, 1, over ? TRUSS_OUT_M : wide, roadUp - (road ? 0.16 : 0.3)), along(0.09), high(road ? 0.1 : 0.24), tint);
    }
    if (road === "foot") {
      // Its sides are what carries it, and its railing.
      for (const side of [-1, 1]) lattice(side, 0.12, FOOT_SIDE[0], FOOT_SIDE[1], Math.max(3, Math.round(long / 1.7)), 0.42);
      this.railing({ rim: [], under: 0, floor: 0, rail: { out: 0.02, up: 0, high: 1.05, bars: true } }, tint, from, to);
    } else if (over) {
      for (const side of [-1, 1]) lattice(side, TRUSS_OUT_M, low, tall, panels, 1.25);
      laid(TRUSS_OUT_M, low, panels, 0.07);
      const head = (i: number, side: number, less = 0) => edge(from + (long * i) / panels, side, TRUSS_OUT_M, headAt(i / panels, tall) - less);
      for (let i = 0; i <= panels; i++) {
        steel.beam(head(i, -1), head(i, 1), along(0.09), high(0.16), tint);
        if (i < panels) for (const side of [-1, 1]) steel.beam(head(i, side), head(i + 1, -side), along(0.07), high(0.042), tint);
        if (i === 0 || i === panels) steel.beam(head(i, -1, 0.75), head(i, 1, 0.75), along(0.06), high(0.1), tint);
      }
      this.railing({ rim: [], under: 0, floor: 0, rail: { out: 2.72, up: PLATE_UP, high: 1.1, bars: false } }, tint, from, to);
      if (kind === "double") {
        for (let i = 0; i < floors; i++) {
          const [a, b] = [from + (long * i) / floors, from + (long * (i + 1)) / floors], o = (body.rightAt(a) - body.leftAt(a)) / 2 + ROAD_OUT_M;
          steel.beam(this.over(a, middle(a), body.topAt(a) + ROAD_UP_M), this.over(b, middle(b), body.topAt(b) + ROAD_UP_M), out(o), high(0.16), ASPHALT);
          steel.beam(edge(a, -1, ROAD_OUT_M, ROAD_UP_M - 0.3), edge(a, 1, ROAD_OUT_M, ROAD_UP_M - 0.3), along(0.08), high(0.18), tint);
        }
        this.railing({ rim: [], under: 0, floor: 0, rail: { out: ROAD_OUT_M - 0.06, up: ROAD_UP_M + 0.16, high: 1.05, bars: true } }, tint, from, to);
      }
    } else {
      const deep = kind === "truss" ? Math.max(2, Math.min(6.5, long / 8.5)) : this.girderDeep(long), top = roadUp - 0.56, o = 1.15;
      if (kind === "truss") {
        for (const side of [-1, 1]) lattice(side, o + 0.6, top - deep, top, panels, 1);
        laid(o + 0.6, top - deep, panels, 0.055);
        for (let i = 0; i <= panels; i++) { const u = from + (long * i) / panels; for (const [g, h] of [[top, top - deep], [top - deep, top]]) steel.beam(edge(u, -1, o + 0.6, g), edge(u, 1, o + 0.6, h), along(0.05), high(0.05), tint); }
      } else for (const side of [-1, 1]) {
        // A web between two flanges, with ribs.
        steel.beam(edge(from, side, o, top - deep / 2), edge(to, side, o, top - deep / 2), high(deep / 2), out(0.012), tint);
        for (const h of [top, top - deep]) steel.beam(edge(from, side, o, h), edge(to, side, o, h), high(0.025), out(0.2), tint);
        const ribs = Math.max(2, Math.round(long / 1.4));
        for (let i = 0; i <= ribs; i++) { const u = from + (long * i) / ribs; steel.beam(edge(u, side, o, top - deep), edge(u, side, o, top), along(0.012), out(0.12), tint); }
      }
      this.railing({ rim: [], under: 0, floor: 0, rail: { out: WALK_M - 0.05, up: roadUp, high: 1.05, bars: false } }, tint, from, to);
    }
    if (!road) {
      // Rails beside the rails keep a train that has left them on the bridge.
      for (const side of body.rightAt(from) - body.leftAt(from) > 1 ? [-1, 1] : [1]) for (const g of [-0.52, 0.52]) steel.beam(edge(from, side, g, -0.1), edge(to, side, g, -0.1), high(0.07), out(0.03), RAILS);
      // The walkway's brackets.
      if (!over) for (let i = 0; i < floors; i += 1) { const u = from + (long * (i + 0.5)) / floors; for (const side of [-1, 1]) steel.beam(edge(u, side, 1.2, roadUp - 0.75), edge(u, side, walk, roadUp - 0.1), along(0.03), high(0.05), tint); }
    }
  }

  private girderDeep(long: number): number { return Math.max(0.35, Math.min(2.3, long / 11, (this.plan.roomM ?? Infinity) + PLATE_UP - 0.6)); }

  // ── What holds it up ─────────────────────────────────────────────────────
  /** How far under the rail a pier's head is, and how far it reaches past the outermost tracks. */
  private seat(u: number): { up: number; out: number } {
    const { kind, road } = this.plan, long = this.span.to - this.span.from;
    if (road === "foot") return { up: FOOT_SIDE[0], out: 0.2 };
    if (kind === "arches") return { up: this.springs + this.centre.z - this.body.topAt(u), out: road ? 0.75 : 3.62 };
    if (kind === "slab" || kind === "beams" || kind === "box") return { up: this.deck().under - this.depth(u), out: road ? 0.4 : 2.6 };
    const over = kind === "through" || kind === "double", deep = kind === "truss" ? Math.max(2, Math.min(6.5, long / 8.5)) : this.girderDeep(long);
    return over ? { up: -1.75, out: 3.7 } : { up: PLATE_UP - 0.6 - deep, out: 2.6 };
  }

  /** Columns on either side of what runs below, and a beam over them. */
  private frame(u: number, columns: number[]): void {
    const { body, into: { concrete } } = this, under = body.topAt(u) + this.seat(u).up, deep = Math.max(0.35, Math.min(1.5, (this.plan.roomM ?? Infinity) + this.seat(u).up)), [a, b] = [Math.min(columns[0] - 0.9, body.leftAt(u)), Math.max(columns[columns.length - 1] + 0.9, body.rightAt(u))];
    const ring = (half: number, l: number, r: number, z: number): Vec[] => ([[-half, l], [half, l], [half, r], [-half, r]] as const).map(([d, off]) => { const v = this.over(u + d, off, 0); return [v[0], z - this.centre.z, v[2]]; });
    concrete.prism(ring(0.8, a, b, under - deep), ring(0.8, a, b, under), [0.75, 0.85], 0.6);
    for (const off of columns) { const { x, y } = body.placeAt(u, off), foot = Math.max(this.below.ground(x, y) - 2, this.below.roof?.(x, y) ?? -Infinity); concrete.prism(ring(0.75, off - 0.75, off + 0.75, foot), ring(0.65, off - 0.65, off + 0.65, under - deep), [0.7, 0.92]); }
  }

  private pier(u: number): void {
    const columns = this.plan.frames?.get(u);
    if (columns) { this.frame(u, columns); return; }
    if (this.plan.road === "foot" && this.plan.kind !== "arches") { this.post(u); return; }
    const { body, plan: { kind }, into: { stone, concrete } } = this, { up, out } = this.seat(u), head = body.topAt(u) + up - this.centre.z, foot = this.deep(u, out, this.foot(u, out) - 3), tall = head - foot;
    if (tall < 0.4) return;
    const a = body.leftAt(u) - Math.min(out, body.reach(u, -1)), b = body.rightAt(u) + Math.min(out, body.reach(u, 1));
    const ring = (half: number, more: number, z: number, blunt = 0): Vec[] => (blunt ? [[0, a - more - blunt], [half, a - more], [half, b + more], [0, b + more + blunt], [-half, b + more], [-half, a - more]] : [[-half, a - more], [half, a - more], [half, b + more], [-half, b + more]]).map(([d, off]) => { const v = this.over(u + d, off, 0); return [v[0], z, v[2]]; });
    if (kind === "beams" || kind === "box" || (kind === "slab" && tall > 5)) {
      const wide = b - a;
      if (kind === "box" || wide < 4) {
        // One slab of a pier, with its corners cut.
        const great = this.plan.haunch ? 1.9 : 1, w = Math.max(1.2, wide * (kind === "box" ? 0.27 : 0.36) * (great > 1 ? 1.25 : 1)), half = Math.max(0.5, Math.min(2.2, tall * 0.035 + 0.35)) * great, m = (a + b) / 2, eight = (z: number, k: number): Vec[] => ([[-half, -w * 0.72], [-half * 0.5, -w], [half * 0.5, -w], [half, -w * 0.72], [half, w * 0.72], [half * 0.5, w], [-half * 0.5, w], [-half, w * 0.72]] as const).map(([d, off]) => { const v = this.over(u + d * k, m + off * k, 0); return [v[0], z, v[2]]; });
        concrete.prism(eight(foot, 1.12), eight(head - 0.35, 1), [0.7, 0.92]);
        concrete.prism(eight(head - 0.35, 1), eight(head, 1.12), [0.92, 0.7], 0.8);
        return;
      }
      concrete.prism(ring(0.62, -0.1, head - 1), ring(0.62, -0.1, head), [0.85, 0.7], 0.6);
      const n = Math.max(2, Math.round(wide / 5) + 1), r = Math.min(0.8, 0.4 + tall * 0.02);
      for (let k = 0; k < n; k++) {
        const m = a + 0.9 + ((wide - 1.8) * k) / (n - 1), round = (z: number): Vec[] => Array.from({ length: 12 }, (_, i) => { const t = (i / 12) * 2 * Math.PI, v = this.over(u + r * Math.cos(t), m + r * Math.sin(t), 0); return [v[0], z, v[2]]; });
        concrete.prism(round(foot), round(head - 1), [0.72, 0.9]);
      }
      return;
    }
    // Of cut stone, wider towards its foot, with a course that stands out under what lies on it.
    const half = this.pierThick(u) / 2, lean = 0.022 * tall, cap = Math.min(0.5, tall / 3), tight = kind === "arches" ? 0 : -0.35, blunt = kind === "arches" ? 0 : half * 0.8;
    stone.prism(ring(half + lean, tight + lean * 0.6, foot, blunt), ring(half, tight, head - cap, blunt), [0.68, 0.95]);
    stone.prism(ring(half + 0.14, tight + 0.14, head - cap, blunt), ring(half + 0.14, tight + 0.14, head, blunt), [1.06, 1.06], 0.75);
  }

  /** Two posts under a crossbar. */
  private post(at: number): void {
    const u = [0, 1.5, -1.5, 3, -3, 4.5, -4.5].map((d) => at + d).find((v) => clearAcross(this.body, v, 0.4, this.body.topAt(v) - 0.5, this.below));
    if (u === undefined) return;
    const { body, tint, into: { steel } } = this, [wx, , wz] = body.way(u), across = this.outward(u, 1), top = this.seat(u).up, foot = this.foot(u, 0.5) - 1;
    for (const side of [-1, 1]) { const head = this.edge(u, side, -0.3, top); steel.beam([head[0], foot, head[2]], head, [wx * 0.13, 0, wz * 0.13], [across[0] * 0.13, 0, across[2] * 0.13], tint); }
    steel.beam(this.edge(u, -1, 0.1, top - 0.12), this.edge(u, 1, 0.1, top - 0.12), [wx * 0.13, 0, wz * 0.13], [0, 0.12, 0], tint);
  }

  /** The end of the bridge: a wall across it that holds the bank, and one along either side of that. */
  private abutment(u: number, way: 1 | -1): void {
    // Up to a footbridge there are stairs, and a pier stands at their head.
    if (this.plan.road === "foot" && this.plan.kind !== "arches" && this.body.topAt(u) - this.centre.z - this.foot(u, 0.5) > 1.2) { this.post(u); return; }
    const { body, plan: { kind, road }, into } = this, faces = kind === "slab" || kind === "beams" || kind === "box" ? into.concrete : into.stone, { up } = this.seat(u), out = road ? 0.75 : ON_STEEL.has(kind) ? 2.9 : 3.62;
    // Where the map ends a bridge on a track, its wall stands behind that. On the road that goes on from there it stands always.
    const { free, noTrain = free } = this.below, footAt = (v: number) => Math.min(this.foot(v - way * 1.2, out), this.foot(v, out)) - 1.2;
    const back = [0, 1.5, 3, 4.5, 6].find((d) => { const v = u + way * d, low = footAt(v) + this.centre.z; return clearAcross(body, v, 0.5, body.topAt(u) - 0.5, { ground: () => low, free: noTrain }); });
    if (back === undefined) return;
    if (back && road) {
      // The deck goes on to its wall.
      const deck = this.deck(), steps = way > 0 ? [u, u + back] : [u - back, u], inner = deck.rim[deck.rim.length - 1][0];
      this.rim(into.concrete, deck, steps); this.across(into.concrete, deck.rim[0][0], 0.02, 1, 0.45, steps); this.across(into.concrete, inner, deck.under, -1, 0.5, steps);
      this.railing(deck, this.tint, steps[0], steps[1]);
    }
    u += way * back;
    const seat = body.topAt(u) - this.centre.z + up, a = body.leftAt(u) - Math.min(out, body.reach(u, -1)), b = body.rightAt(u) + Math.min(out, body.reach(u, 1)), foot = this.deep(u, out, footAt(u)), floor = body.topAt(u) - this.centre.z + (road ? -0.1 : ON_STEEL.has(kind) ? PLATE_UP - 0.12 : -0.9);
    const box = (near: number, far: number, low: number, top: number, shade: [number, number]) => { const ring = (z: number): Vec[] => ([[near, a], [far, a], [far, b], [near, b]] as const).map(([d, off]) => { const v = this.over(u + way * d, off, 0); return [v[0], z, v[2]]; }); if (top - low > 0.05) faces.prism(ring(low), ring(top), shade, 0.8); };
    // It carries the girders on a shelf before the wall that stands as high as the track's bed.
    box(-0.9, 0.5, foot, Math.min(seat, floor), [0.6, 0.95]);
    box(0.12, 1.1, foot, floor, [0.6, 0.9]);
    for (const side of [-1, 1]) {
      if ([0, 2, 5].some((d) => this.shut(u + way * d, side)) || [2, 5].some((d) => this.shut(u - way * d, side))) continue;
      // The wing falls with the bank behind it.
      const long = Math.max(2.5, Math.min(9, (floor - foot) * 0.9)), n = 4, at = (k: number) => u + way * (0.6 + (long * k) / n), topAt = (k: number) => this.edge(at(k), side, 0, 0)[1] + (road ? 0.1 : ON_STEEL.has(kind) ? -0.55 : -0.22) - 0.62 * long * Math.max(0, k / n - 0.25);
      for (let k = 0; k < n; k++) {
        const clear = (u: number) => { const { x, y } = body.placeAt(u, side < 0 ? a : b); return noTrain(x, y, foot + this.centre.z, topAt(k) + this.centre.z); };
        if (![at(k), (at(k) + at(k + 1)) / 2, at(k + 1)].every(clear)) break;
        const corner = (j: number, o: number, z: number): Vec => { const v = this.edge(at(j), side, o, 0); return [v[0], z, v[2]]; }, [t0, t1] = [topAt(k), topAt(k + 1)];
        // Down to the ground wherever that falls away beside it, as over a cutting.
        const under = Math.max(-Infinity, ...[at(k), at(k + 1)].map((u) => { const { x, y } = body.placeAt(u, side < 0 ? a : b); return (this.below.roof?.(x, y) ?? -Infinity) - this.centre.z; }));
        const low = Math.max(under, Math.min(foot, t1 - 1, ...[at(k), at(k + 1)].flatMap((u) => [0, 1.5].map((d) => { const { x, y } = body.placeAt(u, side < 0 ? a - d : b + d); return this.below.ground(x, y) - this.centre.z - 1; }))));
        for (const [o, s] of [[out, 1], [out - 0.45, -1]]) { const [ox, , oz] = this.outward(u, side); faces.quad([corner(k, o, low), corner(k, o, t0), corner(k + 1, o, low), corner(k + 1, o, t1)], [[at(k), low], [at(k), t0], [at(k + 1), low], [at(k + 1), t1]], [0.6, 0.95, 0.6, 0.95], [s * ox, 0, s * oz]); }
        faces.quad([corner(k, out - 0.5, t0), corner(k, out + 0.06, t0), corner(k + 1, out - 0.5, t1), corner(k + 1, out + 0.06, t1)], [[at(k), 0], [at(k), 0.56], [at(k + 1), 0], [at(k + 1), 0.56]], [1.1], [0, 1, 0]);
      }
    }
  }
}
