// WORLD PARTS — the railway near the train as geometry, one short length at a time:
// ballast, rails and sleepers, bridges, platforms, wires, tunnels, crossings, signals.
//
// Given a track plan, whichever way that was come by. Only geometry is made here, no
// materials and no meshes, so that it can be done in a worker as well as on the page.
// Every part names the surface it is made of; world-surfaces.ts knows what those are.
//
// The tracks, switches, platforms and crossings are real; what they look like is generic.
// ASSUMED, as the map does not say: lamps and seats on platforms, and the pattern of barriers.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { BED_M } from "./alignment.ts";
import { BridgeBook } from "./bridge-book.ts";
import { masses, ON_STEEL, raise, roomUnder, spansOf } from "./bridges.ts";
import { Faces } from "./faces.ts";
import { Frame } from "./ribbon.ts";
import { inside, lyingIn, platformParts, sideOf } from "./platform-forms.ts";
import { stones } from "./track-stones.ts";
import { BALLAST_TILE_M, beds, patches, PLAIN_BED, sleepers, soiledFloor } from "./track-bed.ts";
import { TunnelBook } from "./tunnel-book.ts";
import { frontOf } from "./tunnel-fronts.ts";
import { lampsGive, lineTunnel } from "./tunnel-lining.ts";
import { trainRoom, tracksOf } from "./train-room.ts";
import { Tunnels } from "./tunnels.ts";

import type { Alignment, TrackPlan } from "./alignment.ts";
import type { Below, BridgePlan, Masses, Span } from "./bridges.ts";
import type { Crossing, NearbyTrack, Signal } from "./near-track.ts";
import type { OverheadLine } from "./overhead-line.ts";
import type { Place, Tint, Vec } from "./ribbon.ts";
import type { Bed, Piece } from "./track-bed.ts";
import type { Lining, TunnelLook } from "./tunnel-lining.ts";
import type { Bore, Mouth } from "./tunnels.ts";

/** The world is built and dropped in lengths of this. */
export const CHUNK_M = 200;
const GROUND_TILE_M = 16, GROUND_Y = -BED_M;
/** How near the middle of a track no pier stands, and how high over its rail one must end to stand on something else (m). */
const BY_TRACK_M = 3.4, CLEAR_M = 4.6;
const TUFTS = 13_000;
/** Of ground whose colour is not known. */
const MEADOW = [0.16, 0.165, 0.085] as const;
/** How far a platform's lamps reach, and how far apart they stand. */
const LAMP_REACH_M = 14, LAMP_APART_M = 24, LAMP_HIGH_M = 4.2, LAMP_BACK_M = 2.2;
const BENCH_M = 1.8, BENCH_APART_M = 36;
/** Under the ground lamps hang in a row along each edge, so far in from it and so high over the platform; and columns hold the roof along the middle of a platform that is wide enough (m). ASSUMED, after photos of Espinho. */
const ROW_IN_M = 1.6, ROW_HIGH_M = 3.1, COLUMN = { apartM: 16, thickM: 1.1, wideM: 7 };
/** What one lamp of such a row gives, as a share of what one on a post does. */
const ROW_GIVES = 0.3;
/** Nothing stands on a platform nearer than this to the middle of a track (m). */
const STANDS_M = 2.3;

export type Surface =
  | "ballast" | "scatter" | "smear" | "stones" | "rust" | "polished" | "sleeper" | "concrete" | "paving" | "cement" | "edge" | "steel" | "mast" | "wire" | "deck" | "ground" | "ashlar" | "formwork" | "dressed" | "grass"
  | "painted" | "lampglass" | Inner;
/** A tunnel's lining, by what it is made of. */
export type Inner = `${Lining} lining`;

export interface Part {
  surface: Surface;
  /** Null for the shapes that every length shares: a sleeper, a tuft. */
  geometry: THREE.BufferGeometry | null;
  /** Where the shared shape stands: x, y, z, heading and size for each; or its matrix, if `placed`. */
  places?: Float32Array;
  placed?: boolean;
  /** For each place, how dark a tunnel makes it, and how much a lamp lights it. */
  dark?: Float32Array;
  lamp?: Float32Array;
  /** The colour of each, as linear red, green and blue out of 255. */
  tint?: Uint8Array;
  /** Of the track that sleepers lie under, and which of their pictures they wear. */
  gaugeM?: number;
  top?: number;
  /** Which of the stones' shapes, and from how far each is seen (m). */
  shape?: number;
  reach?: Float32Array;
  /** That, less how far on each lies from the near end of its length: the largest first. And where that end is, the way on from it, and how long the length is (m). */
  order?: Float32Array;
  from?: { x: number; z: number; dx: number; dz: number; longM: number };
}
/** A station's name: on two posts, or as a band this wide on the wall of its building. */
export interface Board { text: string; x: number; y: number; z: number; turn: number; lamp: number; bandM?: number }
export interface Built { parts: Part[]; boards: Board[] }

type Platform = TrackPlan["platforms"][number];

interface PartsOpts {
  line: Alignment;
  plan: TrackPlan & { signals?: Signal[]; crossings?: Crossing[]; tracks: (TrackPlan["tracks"][number] & Partial<Pick<NearbyTrack, "gaugeM" | "bed">>)[] };
  tunnels: Tunnels;
  overhead: OverheadLine;
  gaugeM: number;
  /** What our track lies on. */
  bed?: Bed;
  sleeperSpacingM: number;
  /** Roads and level crossings are somebody else's (roads.ts), who tells where a road lies. */
  onRoad?: (x: number, y: number) => boolean;
  /** Grass is somebody else's (growth.ts). */
  sward?: boolean;
  /** True for ground that no grass grows on. */
  paved?: () => ((x: number, y: number) => boolean) | null;
  /** The colour of the ground at a place, which grass there shares: linear red, green and blue. */
  groundTint?(x: number, y: number): readonly [number, number, number];
  /** Whether the plan has rows of ground of its own to draw. */
  ownGround: boolean;
  /** Whether platforms have lamps, and seats. */
  lamps: boolean;
  /** The ground at a place as the railway leaves it, dug and filled; without it, as surveyed. */
  lies?(x: number, y: number): number;
  /** What the railway's bridges are built of. */
  bridges?: BridgeBook;
  /** What the railway's tunnels are lined with. */
  linings?: TunnelBook;
  /** The underside of a roof over a place, as a height above the sea; null where there is none. */
  roofOver?(x: number, y: number): number | null;
}

export function tuftShape(): THREE.BufferGeometry {
  const blade = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  // Lit like the ground they stand on, or crossed blades go black by turns.
  const facing = blade.getAttribute("normal");
  for (let i = 0; i < facing.count; i++) facing.setXYZ(i, 0, 1, 0);
  return mergeGeometries([0, 1, 2, 3].map((i) => blade.clone().rotateY(i * Math.PI / 2)));
}

/** How much a platform's lamps light a place: 1 on it, falling to 0 some way off. */
export function lampLight(x: number, y: number, platforms: Pick<Platform, "outline">[]): number {
  let least = LAMP_REACH_M ** 2;
  for (const { outline: p } of platforms) {
    if (Math.abs(p[0] - x) > 700 || Math.abs(p[1] - y) > 700) continue;
    if (inside(x, y, p)) return 1;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], t = Math.max(0, Math.min(1, ((x - p[j]) * dx + (y - p[j + 1]) * dy) / (dx * dx + dy * dy || 1)));
      least = Math.min(least, (p[j] + t * dx - x) ** 2 + (p[j + 1] + t * dy - y) ** 2);
    }
  }
  return (1 - Math.sqrt(least) / LAMP_REACH_M) ** 1.5;
}

export interface PartsBuilder {
  /** The middle of a length, which its parts are placed about. */
  centre(key: number): Place;
  /** The jobs that make up one length of world, small enough to do one a frame. */
  jobs(key: number, centre: Place): (() => Built)[];
  /** The stones on the ballast from one distance along the line to another. */
  stones(from: number, to: number, centre: Place): Part[];
  /** Whether anything can grow at a place beside a length of the line, told where that is along it and to its side: not on a track, a platform or a tunnel. */
  grows(key: number): (x: number, y: number, s: number, off: number) => boolean;
  /** How much the lamps of a tunnel light our train at a distance along the line. */
  tunnelLamps(s: number): number;
  /** A tunnel whole, however long, or its far end would let in the sky. */
  hollow(bore: Bore, centre: Place): Part[];
}

/** What was built of stone, concrete and steel, as parts of the world. */
function builtOf({ stone, concrete, steel }: Masses): Part[] {
  const [ashlar, formwork] = [stone.geometry(), concrete.geometry()];
  return [...(ashlar ? [{ surface: "ashlar" as const, geometry: ashlar }] : []), ...(formwork ? [{ surface: "formwork" as const, geometry: formwork }] : []), ...(steel.empty ? [] : [{ surface: "mast" as const, geometry: steel.geometry() }])];
}

export function createPartsBuilder(o: PartsOpts): PartsBuilder {
  const { line, plan, tunnels, overhead } = o;
  const none = (): Built => ({ parts: [], boards: [] }), inRoom = trainRoom(tracksOf(plan, line.points));

  // ── Which piece of which track belongs to which length of the line ─────
  const pieces = new Map<number, Piece[]>(), platformsIn = new Map<number, Platform[]>();
  const spansIn = new Map<number, { bridge: BridgePlan; span: Span }[]>(), onSteel = new Set<string>();
  const push = <T>(map: Map<number, T[]>, key: number, value: T) => {
    const list = map.get(key);
    if (list) list.push(value); else map.set(key, [value]);
  };
  const lit = (x: number, y: number) => (o.lamps ? lampLight(x, y, plan.platforms) * pool(x, y) : 0);
  /** Lamps stand apart, and it is lighter under each: about 1 over the length between them. */
  let lampsAt: { x: number; y: number; gives?: number }[] | null = null;
  function pool(x: number, y: number): number {
    lampsAt ??= plan.platforms.flatMap((p) => (tunnels.hall(p) ? rowsOver(p) : along(p, LAMP_APART_M, LAMP_BACK_M)));
    let near = 0;
    for (const l of lampsAt) { const d = (l.x - x) ** 2 + (l.y - y) ** 2; if (d < 900) near += (l.gives ?? 1) * (1 + d / LAMP_HIGH_M ** 2) ** -1.5; }
    return Math.min(1.5, 0.45 + 1.25 * near);
  }
  const looks = new Map<Bore, TunnelLook>(), linings = o.linings ?? new TunnelBook();
  function lookOf(bore: Bore): TunnelLook {
    let look = looks.get(bore);
    if (!look) { const s = (bore.from + bore.to) / 2, a = tunnels.across(bore, s), { x, y, heading } = line.at(s), off = (a.left + a.right) / 2; looks.set(bore, look = linings.at(bore.kind, x + Math.sin(heading) * off, y - Math.cos(heading) * off)); }
    return look;
  }
  function share(points: number[], z: number[], gaugeM: number, bed = PLAIN_BED) {
    if (z.length < 2) return;
    const { s, off } = line.trace(points);
    let key = NaN, piece: Piece | null = null, along = 0, covered = false, embedded = false;
    for (let k = 0; k < z.length; k++) {
      const x = points[2 * k], y = points[2 * k + 1], bare = onSteel.has(`${x} ${y}`);
      if (k) along += Math.hypot(x - points[2 * k - 2], y - points[2 * k - 1]);
      const here = Math.floor(s[k] / CHUNK_M), bore = tunnels.at(s[k], off[k], z[k]), hidden = bore !== undefined, look = bore && lookOf(bore), across = bore && tunnels.across(bore, s[k]), slab = !!look?.slab;
      const lamp = lit(x, y) || (look && across ? lampsGive(look, s[k] - bore.from, off[k] - across.left, across.right - off[k]) : 0), dark = hidden ? tunnels.dark(s[k], off[k], z[k]) : 0;
      piece?.points.push(x, y);                       // the seam belongs to both
      piece?.z.push(z[k]);
      piece?.dark?.push(dark);
      piece?.lamp?.push(lamp);
      piece?.bare?.push(bare);
      if (here !== key || hidden !== covered || slab !== embedded) {
        key = here;
        covered = hidden;
        embedded = slab;
        piece = { points: [x, y], z: [z[k]], along, covered, gaugeM, bed, lamp: [lamp], bare: [bare], ...(slab && { slab }), ...(hidden ? { dark: [dark] } : {}) };
        push(pieces, key, piece);
      }
    }
  }
  const [railFrom, railTo] = plan.railed;
  const ours = { points: line.points.slice(2 * railFrom, 2 * railTo + 2), z: plan.pathZ.slice(railFrom, railTo + 1) };
  const below: Below = {
    ground: (x, y) => { const { s, off } = line.locate(x, y); return line.groundAt(s, off); },
    free: (x, y, low, high) => ![ours, ...plan.tracks].some(({ points: p, z }) => z.some((h, i) => low < h + CLEAR_M && high > h - 0.5 && Math.hypot(p[2 * i] - x, p[2 * i + 1] - y) < BY_TRACK_M)),
  };
  let places: { x: number; y: number; z: number }[] | null = null;
  const trackPlaces = () => (places ??= [ours, ...plan.tracks].flatMap(({ points: p, z }) => z.map((h, i) => ({ x: p[2 * i], y: p[2 * i + 1], z: h }))));
  for (const bridge of (o.bridges ?? new BridgeBook()).under(plan.bridges, below, [ours, ...plan.tracks])) {
    if (ON_STEEL.has(bridge.kind)) for (const { points: p } of bridge.tracks) for (let i = 0; i < p.length; i += 2) onSteel.add(`${p[i]} ${p[i + 1]}`);
    bridge.roomM = roomUnder(bridge.body, trackPlaces());
    if (bridge.kind === "suspension") continue;                    // hung-bridge.ts builds it whole
    // Each span belongs to the length its middle is in, whichever others it reaches into.
    for (const span of spansOf(bridge)) {
      const middle = (span.from + span.to) / 2, { x, y } = bridge.body.placeAt(middle, 0);
      if (bridge.body.carries(middle, middle)) push(spansIn, Math.floor(line.locate(x, y).s / CHUNK_M), { bridge, span });
    }
  }
  share(ours.points, ours.z, o.gaugeM, o.bed);
  for (const t of plan.tracks) share(t.points, t.z, t.gaugeM ?? o.gaugeM, t.bed);
  const bridged = new Set(plan.bridges.flatMap(({ points: p }) => p.flatMap((x, i) => (i % 2 ? [] : [`${x} ${p[i + 1]}`]))));
  for (const p of plan.platforms) push(platformsIn, Math.floor(line.locate(p.outline[0], p.outline[1]).s / CHUNK_M), p);

  // ── The ground of a plan that has rows of its own ────────────────────────
  /** The ground of one length, sharing its first and last rows with its neighbours. */
  function land(key: number, centre: Place): THREE.BufferGeometry {
    const { rowM, across, z } = plan.ground, n = across.length, rows = z.length / n, paved = o.paved?.();
    const first = Math.round((key * CHUNK_M) / rowM), last = Math.min(rows - 1, Math.round(((key + 1) * CHUNK_M) / rowM));
    const poses = Array.from({ length: last - first + 3 }, (_, i) => line.at(Math.max(0, Math.min(rows - 1, first - 1 + i)) * rowM));
    const vertex = (r: number, c: number) => {
      const row = Math.max(0, Math.min(rows - 1, r)), col = Math.max(0, Math.min(n - 1, c));
      const { x, y, heading } = poses[r - first + 1];
      return new THREE.Vector3(
        x + Math.sin(heading) * across[col] - centre.x, z[row * n + col] - centre.z, -(y - Math.cos(heading) * across[col] - centre.y));
    };
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], tint: number[] = [], dark: number[] = [], index: number[] = [];
    const [ox, oy] = [centre.x % GROUND_TILE_M, centre.y % GROUND_TILE_M];
    const cut = Map.groupBy(tunnels.mouths.filter((m) => m.bore.kind !== "slab"), (m) => Math.floor(m.s / rowM));
    const covers = tunnels.bores.filter((b) => b.kind === "slab" && b.from < (last + 1) * rowM && b.to > (first - 1) * rowM);
    for (let r = first; r <= last; r++) {
      for (let c = 0; c < n; c++) {
        const v = vertex(r, c), up = vertex(r + 1, c).sub(vertex(r - 1, c)).cross(vertex(r, c + 1).sub(vertex(r, c - 1))).normalize();
        if (up.y < 0) up.negate();
        pos.push(v.x, v.y, v.z);
        nor.push(up.x, up.y, up.z);
        uv.push((v.x + ox) / GROUND_TILE_M, (oy - v.z) / GROUND_TILE_M);
        tint.push(...(paved?.(v.x + centre.x, centre.y - v.z) ? [2.3, 2.0, 2.6] : [1, 1, 1]));
        dark.push(Math.max(0, ...covers.map((b) => tunnels.dark(r * rowM, across[c], tunnels.across(b, r * rowM).z))));
        if (r < last && c < n - 1 && !cut.has(r)) {
          const k = (r - first) * n + c;
          index.push(k, k + 1, k + n, k + 1, k + n + 1, k + n);
        }
      }
    }
    for (const [r, mouths] of cut) if (r >= first && r < last) breakGround(r, mouths);

    /** Between two rows with a tunnel mouth between them the ground does not slope: it stops at the mouth, with a hole for it. */
    function breakGround(r: number, mouths: Mouth[]) {
      const at = across.map((x) => mouths.reduce((a, b) => (Math.abs(b.left + b.right - 2 * x) < Math.abs(a.left + a.right - 2 * x) ? b : a)));
      const point = (s: number, off: number, h: number) => {
        const { x, y, heading } = line.at(s);
        return new THREE.Vector3(x + Math.sin(heading) * off - centre.x, h - centre.z, -(y - Math.cos(heading) * off - centre.y));
      };
      const quad = (corners: THREE.Vector3[], on: [number, number][], up = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0])).normalize()) => {
        const k = pos.length / 3;
        corners.forEach((v, i) => { pos.push(v.x, v.y, v.z); nor.push(up.x, up.y, up.z); uv.push(on[i][0] / GROUND_TILE_M, on[i][1] / GROUND_TILE_M); tint.push(1, 1, 1); dark.push(0); });
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      };
      const flat = (v: THREE.Vector3): [number, number] => [v.x + ox, oy - v.z];
      for (let c = 0; c + 1 < n; c++) {
        const [x0, x1] = [across[c], across[c + 1]], [a0, a1, b0, b1] = [z[r * n + c], z[r * n + c + 1], z[(r + 1) * n + c], z[(r + 1) * n + c + 1]];
        const near = [point(r * rowM, x0, a0), point(r * rowM, x1, a1), point(at[c].s, x0, a0), point(at[c + 1].s, x1, a1)];
        const far = [point(at[c].s, x0, b0), point(at[c + 1].s, x1, b1), point((r + 1) * rowM, x0, b0), point((r + 1) * rowM, x1, b1)];
        for (const q of [near, far]) quad(q, q.map(flat));                   // like the rest, these face up
        const m = at[c], way = line.at(m.s).heading, { beside, top } = Tunnels.front(m), hole = [m.left - beside + 0.1, m.right + beside - 0.1];
        const stops = [x0, ...hole.filter((x) => x > x0 && x < x1), x1];
        for (let i = 0; i + 1 < stops.length; i++) {
          const [u, v] = [stops[i], stops[i + 1]], open = (u + v) / 2 > hole[0] && (u + v) / 2 < hole[1];
          const ends = [u, v].map((x) => {
            const f = (x - x0) / (x1 - x0), a = a0 + f * (a1 - a0), b = b0 + f * (b1 - b0), foot = open ? Math.max(Math.min(a, b), m.z + top - 0.1) : Math.min(a, b);
            return { x, s: at[c].s + f * (at[c + 1].s - at[c].s), foot, head: Math.max(a, b, foot) };
          });
          if (m.out > 0) ends.reverse();                                       // to face the way out
          quad([...ends.map((e) => point(e.s, e.x, e.foot)), ...ends.map((e) => point(e.s, e.x, e.head))], [...ends.map((e): [number, number] => [e.x, e.foot]), ...ends.map((e): [number, number] => [e.x, e.head])], new THREE.Vector3(Math.cos(way) * m.out, 0, -Math.sin(way) * m.out));
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    if (covers.length) g.setAttribute("dark", new THREE.Float32BufferAttribute(dark, 1));
    g.setIndex(index);
    return g;
  }

  /** Tells a geometry in one length of the line how dark it is, where a tunnel is near, and that lamps light all of it. */
  function shade(g: THREE.BufferGeometry, key: number, centre: Place): THREE.BufferGeometry {
    const from = (key - 1) * CHUNK_M, to = (key + 2) * CHUNK_M, at = g.getAttribute("position");
    if (o.lamps) g.setAttribute("lamp", new THREE.BufferAttribute(Float32Array.from({ length: at.count }, (_, k) => pool(at.getX(k) + centre.x, centre.y - at.getZ(k))), 1));
    if (!tunnels.bores.some((b) => b.from < to && b.to > from)) return g;
    const dark = new Float32Array(at.count), i = line.indexAt(Math.max(line.start, (key + 0.5) * CHUNK_M));
    for (let k = 0; k < at.count; k++) {
      const { s, off } = line.locate(at.getX(k) + centre.x, centre.y - at.getZ(k), i, 60);
      dark[k] = tunnels.dark(s, off, line.at(s).z);
    }
    return g.setAttribute("dark", new THREE.BufferAttribute(dark, 1));
  }

  /** Whether a place is inside a tunnel that lies lower or higher than a rail there. */
  function inOther(key: number): ((x: number, y: number, z: number) => boolean) | undefined {
    const near = tunnels.bores.filter((b) => b.from < (key + 1) * CHUNK_M + 20 && b.to > key * CHUNK_M - 20), i = line.indexAt((key + 0.5) * CHUNK_M);
    if (!near.length) return undefined;
    return (x, y, z) => {
      const { s, off } = line.locate(x, y, i, 40);
      return near.some((b) => { if (s < b.from || s > b.to) return false; const a = tunnels.across(b, s); return Math.abs(a.z - z) > 1.5 && z - BED_M > a.z - 6 && z - BED_M < a.z + a.roof && off > a.left - 0.3 && off < a.right + 0.3; });
    };
  }

  function grows(key: number): (x: number, y: number, s: number, off: number) => boolean {
    // Neighbours too, so nothing sprouts on a track just over the seam.
    const near = [key - 1, key, key + 1], around = near.flatMap((k) => pieces.get(k) ?? []).filter((p) => !p.covered), slabs = near.flatMap((k) => platformsIn.get(k) ?? []), mouths = tunnels.mouths.filter((m) => m.s > (key - 1) * CHUNK_M && m.s < (key + 2) * CHUNK_M);
    const clearance = (x: number, y: number, enough: number) => {
      let least = Infinity;
      for (const { points: p } of around) {
        for (let i = 0; i + 3 < p.length; i += 2) {
          const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / l));
          least = Math.min(least, (p[i] + t * dx - x) ** 2 + (p[i + 1] + t * dy - y) ** 2);
          if (least < enough * enough) return Math.sqrt(least);
        }
      }
      return Math.sqrt(least);
    };
    return (x, y, s, off) => !mouths.some((m) => Math.abs(s - m.s) < 11 && off > m.left - 9 && off < m.right + 9)
      && !tunnels.bores.some((b) => s > b.from - 1 && s < b.to + 1 && off > tunnels.across(b, s).left - 1 && off < tunnels.across(b, s).right + 1)
      && clearance(x, y, 3.6) >= 3.6 && !slabs.some((p) => inside(x, y, p.outline)) && lit(x, y) <= 0.05;
  }

  // ── One length ───────────────────────────────────────────────────────────
  function jobs(key: number, centre: Place): (() => Built)[] {
    const mine = pieces.get(key) ?? [], stops = platformsIn.get(key) ?? [];
    const beside = [key - 1, key, key + 1].flatMap((k) => pieces.get(k) ?? []);
    const slabs = [key - 1, key, key + 1].flatMap((k) => platformsIn.get(k) ?? []);
    const made = (...parts: Part[]): Built => ({ parts, boards: [] });

    const work: (() => Built)[] = [
      () => {
        const into = masses();
        for (const { bridge, span } of spansIn.get(key) ?? []) raise(bridge, span, below, into, centre);
        return made(...builtOf(into));
      },
      () => made(...beds(mine, beside, (x, y) => bridged.has(`${x} ${y}`), centre, inOther(key))),
      () => made(...[...Map.groupBy(mine.filter((p) => !p.slab), (p) => `${p.gaugeM} ${p.bed.timber} ${p.bed.brown}`).values()].flatMap((laid) => sleepers(laid, o.sleeperSpacingM, key, centre))),
      () => {
        const out = none();
        for (const p of stops) {
          for (const it of platformParts(p, slabs, line, rebuilt(p), centre)) out.parts.push({ ...it, geometry: it.geometry && shade(it.geometry, key, centre) });
          out.boards.push(...nameBoards(p));
          if (o.lamps && tunnels.hall(p)) out.parts.push(...hall(p, key, centre));
          if (o.lamps) for (const it of [...lampPosts(p, centre), ...benches(p, centre)]) out.parts.push({ ...it, geometry: it.geometry && shade(it.geometry, key, centre) });
        }
        return out;
      },
      () => {
        const { frame, wire } = overhead.build(key * CHUNK_M, (key + 1) * CHUNK_M, centre);
        return made(...(frame.empty ? [] : [{ surface: "mast" as const, geometry: frame.geometry() }]), { surface: "wire", geometry: wire.geometry(1) });
      },
      ...(o.sward ? [] : [() => {
        const places: number[] = [], tint: number[] = [], clump = patches(7), free = grows(key), paved = o.paved?.();
        for (let i = 0; i < TUFTS; i++) {
          const s = THREE.MathUtils.clamp((key + Math.random()) * CHUNK_M, line.start + 5, line.length - 5), { x, y, heading } = line.at(s);
          const off = (Math.random() < 0.5 ? -1 : 1) * (3.7 + Math.random() ** 2.6 * 62);
          const gx = x + Math.sin(heading) * off, gy = y - Math.cos(heading) * off;
          if (clump(gx, gy) < 0.25 + 0.4 * Math.random() || paved?.(gx, gy) || !free(gx, gy, s, off)) continue;
          places.push(gx - centre.x, (o.lies?.(gx, gy) ?? line.groundAt(s, off)) - centre.z - 0.02, -(gy - centre.y), Math.random() * 3, 0.08 + Math.random() ** 2 * 0.3);
          const light = 1.05 + 0.4 * Math.random(), dry = 0.9 + 0.25 * Math.random();
          (o.groundTint?.(gx, gy) ?? MEADOW).forEach((v, k) => tint.push(Math.min(255, 255 * v * light * [dry, 1.03, 0.95][k])));
        }
        return made({ surface: "grass", geometry: null, places: new Float32Array(places), tint: new Uint8Array(tint) });
      }]),
    ];
    if (o.ownGround) work.unshift(() => made({ surface: "ground", geometry: land(key, centre) }));
    const mineIn = <T extends { s: number }>(list: T[] = []) => list.filter((v) => Math.floor(v.s / CHUNK_M) === key);
    const crossed = o.onRoad ? [] : mineIn(plan.crossings);
    if (mineIn(plan.signals).length || crossed.length) work.push(() => made(...signalPosts(mineIn(plan.signals), centre), ...levelCrossings(crossed, centre)));
    return work;
  }

  /** Places along a platform's longest edge, set back from it, `apartM` between them, the first `onM` further along than is usual. */
  function along(p: Platform, apartM: number, backM: number, onM = 0): { x: number; y: number; z: number; turn: number }[] {
    if (!p.edges.length) return [];
    const { points: e, z } = p.edges.reduce((a, b) => (b.z.length > a.z.length ? b : a)), every = Math.round(apartM / 4) * 2, out = [];      // its points are 4 m apart
    const start = (e.length > 17 ? 8 : Math.floor(e.length / 4) * 2) + Math.round(onM / 4) * 2;
    for (let k = start; k === start || k + 9 < e.length; k += every) {
      const dx = e[k + 2] - e[k], dy = e[k + 3] - e[k + 1], l = Math.hypot(dx, dy) || 1;
      for (const s of [1, -1]) {
        const x = e[k] + (dy / l) * backM * s, y = e[k + 1] - (dx / l) * backM * s;
        if (!inside(x, y, p.outline) || inRoom(x, y, z[k / 2], z[k / 2] + 2, STANDS_M)) continue;
        out.push({ x, y, z: z[k / 2], turn: Math.atan2(dy, dx) });
        break;
      }
    }
    return out;
  }

  /** ASSUMED: a station was rebuilt when its line got its wires. */
  function rebuilt(p: Platform): boolean {
    const at = plan.pathWires && line.indexAt(line.locate(p.outline[0], p.outline[1]).s);
    return at === undefined || plan.pathWires!.some(([from, to]) => at >= from - 5 && at <= to + 5) || plan.tracks.some((t) => t.wires?.length);
  }

  const nameBoards = (p: Platform): Board[] => along(p, 56, 2.6).map((at) => ({ text: p.station, ...at, lamp: o.lamps ? 1 : 0 }));

  /** The lamps over an underground platform, one to each step of its edges. */
  function rowsOver(p: Platform): { x: number; y: number; z: number; turn: number; long: number; gives: number }[] {
    return p.edges.flatMap(({ points: e, z }) => {
      const right = sideOf(e, p.outline);
      return z.slice(1).map((h, i) => { const [x, y, u, v] = e.slice(2 * i, 2 * i + 4), long = Math.hypot(u - x, v - y) || 1; return { x: (x + u) / 2 + (right * ROW_IN_M * (v - y)) / long, y: (y + v) / 2 - (right * ROW_IN_M * (u - x)) / long, z: (z[i] + h) / 2, turn: Math.atan2(v - y, u - x), long, gives: ROW_GIVES }; });
    });
  }

  /** What hangs from the roof of an underground station, and what holds it up. */
  function hall(p: Platform, key: number, centre: Place): Part[] {
    const rods = new Frame(), glass: THREE.BufferGeometry[] = [], columns = new Faces(), STEEL: Tint = [0.3, 0.3, 0.29];
    const roof = (x: number, y: number, z: number) => tunnels.vault(x, y, z + 1, line.indexAt(line.locate(x, y).s), 12) ?? z + ROW_HIGH_M;
    for (const { x, y, z, turn, long } of rowsOver(p)) {
      const [px, py, pz] = [x - centre.x, z + ROW_HIGH_M - centre.z, -(y - centre.y)], [ux, uz] = [Math.cos(turn), -Math.sin(turn)], half = long / 2 - 0.12;
      glass.push(new THREE.BoxGeometry(2 * half, 0.07, 0.16).rotateY(turn).translate(px, py, pz));
      rods.beam([px - ux * half, py + 0.07, pz - uz * half], [px + ux * half, py + 0.07, pz + uz * half], [-uz * 0.11, 0, ux * 0.11], [0, 0.035, 0], STEEL);
      rods.bar([px, py + 0.1, pz], [px, roof(x, y, z) - centre.z, pz], 0.012, STEEL, 4);
    }
    for (const { x, y, z, turn } of along(p, COLUMN.apartM, 1)) {
      const way = inside(x + Math.sin(turn) * 1.5, y - Math.cos(turn) * 1.5, p.outline) ? 1 : -1, on = (d: number): [number, number] => [x + Math.sin(turn) * way * d, y - Math.cos(turn) * way * d];
      let wide = 0;
      while (wide < 40 && inside(...on(wide), p.outline)) wide += 0.25;
      if (wide + 1 < COLUMN.wideM) continue;
      const [u, v] = on((wide - 1) / 2), [foot, head] = [z, roof(u, v, z)].map((h) => Array.from({ length: 24 }, (_, i): Vec => [u - centre.x + (COLUMN.thickM / 2) * Math.cos((i * Math.PI) / 12), h - centre.z, centre.y - v + (COLUMN.thickM / 2) * Math.sin((i * Math.PI) / 12)]));
      columns.prism(foot, head, [1, 1]);
    }
    return [{ surface: "mast", geometry: shade(rods.geometry(), key, centre) }, { surface: "lampglass", geometry: alight(mergeGeometries(glass)) }, ...(columns.empty ? [] : [{ surface: "formwork" as const, geometry: shade(columns.geometry()!, key, centre) }])];
  }

  function lampPosts(p: Platform, centre: Place): Part[] {
    const posts = new Frame(), glass: THREE.BufferGeometry[] = [], STEEL: Tint = [0.3, 0.3, 0.29], PLINTH: Tint = [0.4, 0.38, 0.34, 0];
    for (const { x, y, z, turn } of along(p, LAMP_APART_M, LAMP_BACK_M)) {
      const { s, off } = line.locate(x, y);
      if (tunnels.at(s, off, z - 1)) continue;                  // there its lamps are in the roof
      const [px, py, pz] = [x - centre.x, z - centre.z, -(y - centre.y)], roof = o.roofOver?.(x, y) ?? null;
      if (roof === null) {
        posts.bar([px, py, pz], [px, py + 0.9, pz], 0.075, STEEL, 8); posts.bar([px, py + 0.9, pz], [px, py + 1, pz], 0.075, STEEL, 8, 0.045); posts.bar([px, py + 1, pz], [px, py + LAMP_HIGH_M, pz], 0.045, STEEL, 8);
        posts.bar([px, py, pz], [px, py + 0.06, pz], 0.17, PLINTH, 8, 0.15); posts.bar([px, py + 0.06, pz], [px, py + 0.061, pz], 0.15, PLINTH, 8, 0.01);
        posts.beam([px - Math.cos(turn) * 0.4, py + LAMP_HIGH_M + 0.07, pz + Math.sin(turn) * 0.4], [px + Math.cos(turn) * 0.4, py + LAMP_HIGH_M + 0.07, pz - Math.sin(turn) * 0.4], [Math.sin(turn) * 0.14, 0, Math.cos(turn) * 0.14], [0, 0.03, 0], STEEL);
      }
      glass.push(new THREE.BoxGeometry(0.7, 0.08, 0.22).rotateY(turn).translate(px, roof === null ? py + LAMP_HIGH_M : roof - centre.z - 0.06, pz));
    }
    return [...(posts.empty ? [] : [{ surface: "mast" as const, geometry: posts.geometry() }]), ...(glass.length ? [{ surface: "lampglass" as const, geometry: mergeGeometries(glass) }] : [])];
  }

  /** Seats with a back, facing the track. */
  function benches(p: Platform, centre: Place): Part[] {
    const f = new Frame(), SLATS: Tint = [0.2, 0.205, 0.2, 0.3], LEGS: Tint = [0.05, 0.052, 0.055, 0.3], half = BENCH_M / 2;
    for (const { x, y, z, turn } of along(p, BENCH_APART_M, 3.1, 12)) {
      const { s, off } = line.locate(x, y), side = Math.sign(off - line.locate(x + Math.sin(turn), y - Math.cos(turn)).off) || 1, bore = tunnels.at(s, off, z - 1);
      if (bore && !bore.stop) continue;
      // `a` along the platform, `b` away from the track.
      const at = (a: number, b: number, h: number): Vec => [x - centre.x + Math.cos(turn) * a + Math.sin(turn) * b * side, z - centre.z + h, -(y - centre.y) - Math.sin(turn) * a + Math.cos(turn) * b * side], back: Vec = [Math.sin(turn) * side, 0, Math.cos(turn) * side];
      const by = (v: Vec, d: number): Vec => [v[0] * d, v[1] * d, v[2] * d];
      for (const b of [-0.18, -0.06, 0.06, 0.18]) f.beam(at(-half, b, 0.45), at(half, b, 0.45), by(back, 0.045), [0, 0.018, 0], SLATS);
      for (const [b, h] of [[0.245, 0.62], [0.265, 0.74], [0.285, 0.86]]) f.beam(at(-half, b, h), at(half, b, h), by(back, 0.014), [0, 0.042, 0], SLATS);
      for (const a of [-half, 0, half]) { f.beam(at(a, -0.2, 0.64), at(a, 0.24, 0.64), [Math.cos(turn) * 0.02, 0, -Math.sin(turn) * 0.02], [0, 0.012, 0], LEGS); f.beam(at(a, -0.18, 0.44), at(a, -0.18, 0.64), by(back, 0.014), [Math.cos(turn) * 0.014, 0, -Math.sin(turn) * 0.014], LEGS); f.beam(at(a, 0.23, 0.4), at(a, 0.3, 0.92), by(back, 0.014), [Math.cos(turn) * 0.02, 0, -Math.sin(turn) * 0.02], LEGS); }
      for (const a of [-half + 0.25, half - 0.25]) f.beam(at(a, 0.05, 0), at(a, 0.05, 0.45), by(back, 0.18), [Math.cos(turn) * 0.03, 0, -Math.sin(turn) * 0.03], LEGS);
    }
    return f.empty ? [] : [{ surface: "mast", geometry: f.geometry() }];
  }

  /** A post on the left of the track, where trains of this railway look for one, and a dark head if it is a light signal. */
  function signalPosts(signals: Signal[], centre: Place): Part[] {
    const f = new Frame(), POST: Tint = [0.5, 0.52, 0.53], BLACK: Tint = [0.03, 0.03, 0.035], LENS: Tint = [0.1, 0.11, 0.12];
    for (const { x, y, z, heading, light } of signals) {
      const ahead: Vec = [Math.cos(heading), 0, -Math.sin(heading)], left: Vec = [-Math.sin(heading), 0, -Math.cos(heading)];
      const at = (a: number, l: number, h: number): Vec => [x - centre.x + ahead[0] * a + left[0] * l, z - centre.z + h, -(y - centre.y) + ahead[2] * a + left[2] * l];
      const by = (v: Vec, d: number): Vec => [v[0] * d, 0, v[2] * d], OFF = 2.2;
      f.bar(at(0, OFF, GROUND_Y), at(0, OFF, light ? 4.5 : 2.4), 0.07, POST, 8);
      if (light) {
        f.beam(at(-0.12, OFF, 3.3), at(-0.12, OFF, 4.55), by(ahead, 0.06), by(left, 0.25), BLACK);
        f.beam(at(-0.18, OFF, 3.3), at(-0.18, OFF, 4.55), by(ahead, 0.004), by(left, 0.25), BLACK);
        for (const h of [4.25, 3.9, 3.55]) f.bar(at(-0.19, OFF, h), at(-0.21, OFF, h), 0.1, LENS, 12, 0.001);
      } else f.beam(at(-0.09, OFF, 1.9), at(-0.09, OFF, 2.4), by(ahead, 0.015), by(left, 0.25), POST);
    }
    return f.empty ? [] : [{ surface: "painted", geometry: f.geometry() }];
  }

  /** Panels between the rails of every track, and beside the outermost what the map says stands there. */
  function levelCrossings(list: Crossing[], centre: Place): Part[] {
    const f = new Frame(), panels: THREE.BufferGeometry[] = [], WHITE: Tint = [0.75, 0.75, 0.73], RED: Tint = [0.5, 0.03, 0.03], GREY: Tint = [0.3, 0.31, 0.32];
    const left = [...list];
    while (left.length) {
      const first = left.shift()!, group = [first, ...left.filter((c) => Math.hypot(c.x - first.x, c.y - first.y) < 25 && c.road === first.road)];
      for (const c of group) if (left.includes(c)) left.splice(left.indexOf(c), 1);
      const wide = first.road ? 6 : 2.4;
      for (const c of group) {
        for (const [off, across] of [[0, c.gaugeM - 0.16], [-(c.gaugeM / 2 + 0.75), 1.3], [c.gaugeM / 2 + 0.75, 1.3]]) {
          panels.push(new THREE.BoxGeometry(wide, 0.16, across).rotateY(c.heading)
            .translate(c.x - centre.x + Math.sin(c.heading) * off, c.z - centre.z - 0.09, -(c.y - centre.y) + Math.cos(c.heading) * off));
        }
      }
      if (!first.barrier && !first.light) continue;
      const pose = line.at(first.s), base = { x: pose.x, y: pose.y, z: first.z };
      for (const side of [-1, 1]) {
        const off = side * (Math.max(...group.map((c) => c.off * side)) + 3.6);
        // Seen from the road, its half of the way is on the right.
        const at = (a: number, h: number): Vec => [base.x + Math.sin(pose.heading) * off + Math.cos(pose.heading) * a - centre.x, base.z - centre.z + h,
          -(base.y - Math.cos(pose.heading) * off + Math.sin(pose.heading) * a - centre.y)];
        const post = side * (wide / 2 + 0.8);
        f.bar(at(post, GROUND_Y), at(post, first.light ? 2.6 : 1.1), 0.06, GREY, 6);
        if (first.light) for (const [a, h] of [[-0.2, 2.2], [0.2, 2.2]]) f.beam(at(post + a, h - 0.14), at(post + a, h + 0.14), [0.13, 0, 0], [0, 0, 0.13], [0.04, 0.04, 0.045]);
        // Down only while a train passes, and that is when we are here to see it.
        if (first.barrier) for (let i = 0; i < 8; i++) f.bar(at(post - (side * (wide + 1.2) * i) / 8, 1), at(post - (side * (wide + 1.2) * (i + 1)) / 8, 1), 0.045, i % 2 ? WHITE : RED, 6);
      }
    }
    return [...(panels.length ? [{ surface: "deck" as const, geometry: mergeGeometries(panels) }] : []), ...(f.empty ? [] : [{ surface: "painted" as const, geometry: f.geometry() }])];
  }

  function loose(from: number, to: number, centre: Place): Part[] {
    const keys = [Math.floor(from / CHUNK_M) - 1, Math.floor(from / CHUNK_M), Math.floor(from / CHUNK_M) + 1], here = line.at((from + to) / 2);
    const slabs = plan.platforms.map((p) => p.outline).filter((p) => [here.x, here.y].every((v, k) => { const all = p.filter((_, i) => i % 2 === k); return Math.min(...all) < v + 30 && Math.max(...all) > v - 30; }));
    const crossings = (plan.crossings ?? []).filter((c) => c.s > from - 20 && c.s < to + 20), near = line.indexAt(from), bored = tunnels.bores.some((b) => b.from < to + 20 && b.to > from - 20), covered = lyingIn(slabs, here, 30, 0.08);
    return stones({
      pieces: keys.flatMap((k) => pieces.get(k) ?? []).filter((p) => !p.covered), sleeperSpacingM: o.sleeperSpacingM, ends: [line.at(from), line.at(to)],
      taken: (x, y, rail) => covered(x, y) || !!o.onRoad?.(x, y) || (bored && tunnels.vault(x, y, rail - 0.4, near, 60) !== null) || crossings.some((c) => {
        const along = (x - c.x) * Math.cos(c.heading) + (y - c.y) * Math.sin(c.heading), across = (x - c.x) * Math.sin(c.heading) - (y - c.y) * Math.cos(c.heading);
        return Math.abs(along) < (c.road ? 3.1 : 1.3) && Math.abs(across) < c.gaugeM / 2 + 1.5;
      }),
      onBridge: (x, y) => bridged.has(`${x} ${y}`),
      heightAt: (x, y) => { const { s, off } = line.locate(x, y, near, 60); return line.groundAt(s, off); },
    }, centre);
  }

  /** Glass that shines by day too: 1 white, 2 the yellow of sodium. */
  function alight(g: THREE.BufferGeometry, { lamps }: Pick<TunnelLook, "lamps"> = {}): THREE.BufferGeometry {
    const n = g.getAttribute("position").count;
    return g.setAttribute("lamp", new THREE.BufferAttribute(new Float32Array(n).fill(lamps === "sodium" ? 2 : 1), 1)).setAttribute("dark", new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  }

  /** The lamps over its platforms light a tunnel's walls and roof as well. */
  function lighten(g: THREE.BufferGeometry, bore: Bore, centre: Place): THREE.BufferGeometry {
    if (!bore.stop) return g;
    const [from, to] = bore.stop, at = g.getAttribute("position"), first = line.indexAt(bore.from), reach = line.indexAt(bore.to) - first + 2;
    return g.setAttribute("lamp", new THREE.BufferAttribute(Float32Array.from({ length: at.count }, (_, k) => { const { s } = line.locate(at.getX(k) + centre.x, centre.y - at.getZ(k), first, reach); return Math.max(0, 1 - Math.max(from - s, s - to, 0) / LAMP_REACH_M) ** 1.5; }), 1));
  }

  function hollow(bore: Bore, centre: Place): Part[] {
    const look = lookOf(bore), { linings: made, floor, glass } = lineTunnel(tunnels, bore, look, centre, look.slab ? 1 : BALLAST_TILE_M);
    const outside = { ground: below.ground, free: below.free };
    return [
      ...[...made].map(([of, geometry]): Part => ({ surface: `${of} lining`, geometry: lighten(geometry, bore, centre) })), look.slab ? { surface: "concrete lining", geometry: lighten(floor, bore, centre) } : { surface: "ballast", geometry: lighten(soiledFloor(floor), bore, centre) },
      ...(glass.length ? [{ surface: "lampglass" as const, geometry: alight(mergeGeometries(glass), look) }] : []),
      ...tunnels.mouths.filter((m) => m.bore === bore).flatMap((m): Part[] => { const { wall, trim } = frontOf(line, m, look, centre, outside, tunnels.mouths); return [{ surface: look.front === "stone" ? "ashlar" : "formwork", geometry: wall.geometry() }, ...(trim.empty ? [] : [{ surface: "dressed" as const, geometry: trim.geometry() }])]; }),
    ];
  }

  return {
    grows,
    centre: (key) => {
      const { x, y, z } = line.at(THREE.MathUtils.clamp((key + 0.5) * CHUNK_M, line.start + 5, line.length - 5));
      return { x, y, z };
    },
    tunnelLamps: (s) => { const bore = tunnels.at(s, 0, line.at(s).z), a = bore && tunnels.across(bore, s); return bore && a ? Math.abs(lampsGive(lookOf(bore), s - bore.from, -a.left, a.right)) : 0; },
    jobs, hollow, stones: loose,
  };
}
