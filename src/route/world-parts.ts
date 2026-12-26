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
import { Frame, Ribbon } from "./ribbon.ts";
import { Tunnels } from "./tunnels.ts";

import type { Alignment, TrackPlan } from "./alignment.ts";
import type { Crossing, NearbyTrack, Signal } from "./near-track.ts";
import type { OverheadLine } from "./overhead-line.ts";
import type { Place, Section, Tint, Vec } from "./ribbon.ts";
import type { Bore, Mouth } from "./tunnels.ts";

/** The world is built and dropped in lengths of this. */
export const CHUNK_M = 200;
const GROUND_TILE_M = 16, BALLAST_TILE_M = 2.6;

const BALLAST_Y = -0.2, GROUND_Y = -BED_M;
const PIER_M = 20;
/** Under a deck higher than this piers stand further apart. */
const HIGH_M = 18, WIDE_PIER_M = 60;
const SLICE_M = 10;
const PLATFORM_DEPTH_M = 3;        // deep enough to reach the ground on a slope
const TUFTS = 13_000;
/** Of ground whose colour is not known. */
const MEADOW = [0.16, 0.165, 0.085] as const;
/** How far a platform's lamps reach, and how far apart they stand. */
const LAMP_REACH_M = 14, LAMP_APART_M = 24, LAMP_HIGH_M = 4.2;
const BENCH_M = 1.8, BENCH_APART_M = 36;
const BROAD_M = 1.668;

export type Surface =
  | "ballast" | "rust" | "polished" | "sleeper" | "concrete" | "tactile" | "coping" | "steel" | "mast" | "wire" | "deck" | "ground" | "stone" | "lining" | "grass"
  | "painted" | "lampglass";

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
  /** Of the track that sleepers lie under. */
  gaugeM?: number;
}
/** A station's name: on two posts, or as a band this wide on the wall of its building. */
export interface Board { text: string; x: number; y: number; z: number; turn: number; lamp: number; bandM?: number }
export interface Built { parts: Part[]; boards: Board[] }

type Platform = TrackPlan["platforms"][number];
interface Piece { points: number[]; z: number[]; along: number; covered: boolean; dark?: number[]; lamp?: number[]; gaugeM: number }

interface PartsOpts {
  line: Alignment;
  plan: TrackPlan & { signals?: Signal[]; crossings?: Crossing[]; tracks: (TrackPlan["tracks"][number] & Partial<Pick<NearbyTrack, "gaugeM">>)[] };
  tunnels: Tunnels;
  overhead: OverheadLine;
  gaugeM: number;
  sleeperSpacingM: number;
  /** True for ground that no grass grows on. */
  paved?: () => ((x: number, y: number) => boolean) | null;
  /** The colour of the ground at a place, which grass there shares: linear red, green and blue. */
  groundTint?(x: number, y: number): readonly [number, number, number];
  /** Whether the plan has rows of ground of its own to draw. */
  ownGround: boolean;
  /** Whether platforms have lamps, and seats. */
  lamps: boolean;
  /** The underside of a roof over a place, as a height above the sea; null where there is none. */
  roofOver?(x: number, y: number): number | null;
}

// Cross-sections, [metres right of the centre line, height], drawn left to right.
const RAIL: Section = [[-0.07, -0.17], [-0.07, -0.155], [-0.012, -0.13], [-0.012, -0.045], [-0.036, -0.035], [-0.036, -0.004],
  [0.036, -0.004], [0.036, -0.035], [0.012, -0.045], [0.012, -0.13], [0.07, -0.155], [0.07, -0.17]];
const HEAD: Section = [[-0.034, -0.004], [-0.027, 0], [0.027, 0], [0.034, -0.004]];
const BED: Section = [[-3.5, GROUND_Y], [-2.2, BALLAST_Y], [2.2, BALLAST_Y], [3.5, GROUND_Y]];
const DECK: Section = [[-3.7, -2.1], [-3.7, -0.5], [-3.45, -0.5], [-3.45, -0.88], [3.45, -0.88], [3.45, -0.5], [3.7, -0.5], [3.7, -2.1], [-3.7, -2.1]];
const shifted = (section: Section, by: number): Section => section.map(([x, y]) => [x + by, y]);
/** The bed of a narrower gauge is narrower by as much. */
const narrowed = (section: Section, gaugeM: number): Section => section.map(([x, y]) => [x - (Math.sign(x) * Math.max(0, BROAD_M - gaugeM)) / 2, y]);

export function sleeperShape(gaugeM: number): THREE.BufferGeometry {
  const clips = [-1, 1].flatMap((s) => [-0.12, 0.12].map((dz) =>
    new THREE.BoxGeometry(0.1, 0.05, 0.07).translate(0, 0.085, s * (gaugeM / 2 + 0.036) + dz)));
  return mergeGeometries([new THREE.BoxGeometry(0.27, 0.12, 2.6 - Math.max(0, BROAD_M - gaugeM)), ...clips]);
}

export function tuftShape(): THREE.BufferGeometry {
  const blade = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  // Lit like the ground they stand on, or crossed blades go black by turns.
  const facing = blade.getAttribute("normal");
  for (let i = 0; i < facing.count; i++) facing.setXYZ(i, 0, 1, 0);
  return mergeGeometries([0, 1, 2, 3].map((i) => blade.clone().rotateY(i * Math.PI / 2)));
}

/** Where grass grows thick, from 0 to 1: in patches of some metres, always the same. */
function clumps(): (x: number, y: number) => number {
  const M = 7, corner = (i: number, j: number) => { const h = Math.imul(i, 374761393) + Math.imul(j, 668265263), k = Math.imul(h ^ (h >>> 13), 1274126177); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
  return (x, y) => {
    const i = Math.floor(x / M), j = Math.floor(y / M), f = x / M - i, g = y / M - j;
    return (corner(i, j) * (1 - f) + corner(i + 1, j) * f) * (1 - g) + (corner(i, j + 1) * (1 - f) + corner(i + 1, j + 1) * f) * g;
  };
}

export function inside(x: number, y: number, p: number[]): boolean {
  let within = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) within = !within;
  }
  return within;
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
  /** A tunnel whole, however long, or its far end would let in the sky. */
  hollow(bore: Bore, centre: Place): Part[];
}

export function createPartsBuilder(o: PartsOpts): PartsBuilder {
  const { line, plan, tunnels, overhead } = o, railAt = (gaugeM: number) => [-1, 1].map((s) => s * (gaugeM / 2 + 0.036));
  const none = (): Built => ({ parts: [], boards: [] });

  // ── Which piece of which track belongs to which length of the line ─────
  const pieces = new Map<number, Piece[]>(), decksIn = new Map<number, Piece[]>(), platformsIn = new Map<number, Platform[]>();
  const push = <T>(map: Map<number, T[]>, key: number, value: T) => {
    const list = map.get(key);
    if (list) list.push(value); else map.set(key, [value]);
  };
  const lit = (x: number, y: number) => (o.lamps ? lampLight(x, y, plan.platforms) : 0);
  function share(into: Map<number, Piece[]>, points: number[], z: number[], gaugeM: number) {
    if (z.length < 2) return;
    const { s, off } = line.trace(points);
    let key = NaN, piece: Piece | null = null, along = 0, covered = false;
    for (let k = 0; k < z.length; k++) {
      const x = points[2 * k], y = points[2 * k + 1], lamp = lit(x, y);
      if (k) along += Math.hypot(x - points[2 * k - 2], y - points[2 * k - 1]);
      const here = Math.floor(s[k] / CHUNK_M), hidden = tunnels.at(s[k], off[k], z[k]) !== undefined, dark = hidden ? tunnels.dark(s[k], off[k], z[k]) : 0;
      piece?.points.push(x, y);                       // the seam belongs to both
      piece?.z.push(z[k]);
      piece?.dark?.push(dark);
      piece?.lamp?.push(lamp);
      if (here !== key || hidden !== covered) {
        key = here;
        covered = hidden;
        piece = { points: [x, y], z: [z[k]], along, covered, gaugeM, lamp: [lamp], ...(hidden ? { dark: [dark] } : {}) };
        push(into, key, piece);
      }
    }
  }
  const [railFrom, railTo] = plan.railed;
  share(pieces, line.points.slice(2 * railFrom, 2 * railTo + 2), plan.pathZ.slice(railFrom, railTo + 1), o.gaugeM);
  for (const t of plan.tracks) share(pieces, t.points, t.z, t.gaugeM ?? o.gaugeM);
  for (const b of plan.bridges) share(decksIn, b.points, b.z, o.gaugeM);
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
    if (o.lamps) g.setAttribute("lamp", new THREE.BufferAttribute(new Float32Array(at.count).fill(1), 1));
    if (!tunnels.bores.some((b) => b.from < to && b.to > from)) return g;
    const dark = new Float32Array(at.count), i = line.indexAt(Math.max(line.start, (key + 0.5) * CHUNK_M));
    for (let k = 0; k < at.count; k++) {
      const { s, off } = line.locate(at.getX(k) + centre.x, centre.y - at.getZ(k), i, 60);
      dark[k] = tunnels.dark(s, off, line.at(s).z);
    }
    return g.setAttribute("dark", new THREE.BufferAttribute(dark, 1));
  }

  // ── One length ───────────────────────────────────────────────────────────
  function jobs(key: number, centre: Place): (() => Built)[] {
    const mine = pieces.get(key) ?? [], stops = platformsIn.get(key) ?? [];
    // Neighbours too, so nothing sprouts on a track just over the seam.
    const around = [key - 1, key, key + 1].flatMap((k) => pieces.get(k) ?? []).filter((p) => !p.covered);
    const slabs = [key - 1, key, key + 1].flatMap((k) => platformsIn.get(k) ?? []);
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
    const made = (...parts: Part[]): Built => ({ parts, boards: [] });

    const work: (() => Built)[] = [
      () => {
        const deck = new Ribbon(centre), piers: THREE.BufferGeometry[] = [];
        for (const { points: p, z } of decksIn.get(key) ?? []) {
          deck.lay(p, z, DECK);
          let before = line.locate(p[0], p[1]);
          for (let i = 1; i < z.length; i++) {
            const here = line.locate(p[2 * i], p[2 * i + 1], before.index, 12), last = before;
            before = here;
            // Piers stand at set distances along the line, so those of parallel tracks make one row.
            const s = Math.floor(Math.max(here.s, last.s) / PIER_M) * PIER_M, t = (s - last.s) / (here.s - last.s);
            if (!(t > 0 && t <= 1)) continue;
            const x = p[2 * i - 2] + t * (p[2 * i] - p[2 * i - 2]), y = p[2 * i - 1] + t * (p[2 * i + 1] - p[2 * i - 1]);
            const top = z[i] - 2.05, tall = top - line.groundAt(s, here.off) + 1;
            if (!o.ownGround && tall > HIGH_M && s % WIDE_PIER_M) continue;
            const onTrack = around.some(({ points: q, z: h }) => h.some((v, k) => v < z[i] - 3 && Math.hypot(q[2 * k] - x, q[2 * k + 1] - y) < 5));
            if (tall < 3.5 || onTrack) continue;
            const thick = !o.ownGround && tall > HIGH_M ? 2.6 : 1.1;
            piers.push(new THREE.BoxGeometry(thick, tall, 4.6)
              .rotateY(Math.atan2(p[2 * i + 1] - p[2 * i - 1], p[2 * i] - p[2 * i - 2])).translate(x - centre.x, top - tall / 2 - centre.z, -(y - centre.y)));
          }
        }
        return made({ surface: "deck", geometry: deck.geometry(2) }, ...(piers.length ? [{ surface: "concrete" as const, geometry: mergeGeometries(piers) }] : []));
      },
      () => {
        const bed = new Ribbon(centre), rust = new Ribbon(centre), head = new Ribbon(centre);
        for (const { points, z, dark, lamp, gaugeM } of mine) {
          bed.lay(points, z, narrowed(BED, gaugeM), dark, lamp);
          for (const at of railAt(gaugeM)) { rust.lay(points, z, shifted(RAIL, at), dark, lamp); head.lay(points, z, shifted(HEAD, at), dark, lamp); }
        }
        return made({ surface: "ballast", geometry: bed.geometry(BALLAST_TILE_M) }, { surface: "rust", geometry: rust.geometry(1) }, { surface: "polished", geometry: head.geometry(1) });
      },
      () => made(...[...Map.groupBy(mine, (p) => p.gaugeM)].flatMap(([gaugeM, laid]) => sleepers(laid, gaugeM, centre))),
      () => {
        const out = none();
        for (const p of stops) {
          const slices = slabs3d(p, centre);
          if (slices.length) out.parts.push({ surface: "concrete", geometry: shade(mergeGeometries(slices), key, centre) });
          const coping = new Ribbon(centre), tactile = new Ribbon(centre);
          for (const { points: e, z } of p.edges) {
            // The platform lies to one side of its edge; find out which.
            const i = Math.floor(e.length / 4) * 2, j = Math.min(i + 2, e.length - 2), k = j - 2;
            const l = Math.hypot(e[j] - e[k], e[j + 1] - e[k + 1]) || 1;
            const right = inside(e[k] + (e[j + 1] - e[k + 1]) / l, e[k + 1] - (e[j] - e[k]) / l, p.outline) ? 1 : -1;
            const band = (from: number, to: number, y: number): Section =>
              (right > 0 ? [[from, y], [to, y]] : [[-to, y], [-from, y]]);
            coping.lay(e, z, band(-0.04, 0.34, 0.03));
            tactile.lay(e, z, band(0.62, 1.02, 0.025));
          }
          out.parts.push({ surface: "coping", geometry: shade(coping.geometry(1), key, centre) }, { surface: "tactile", geometry: shade(tactile.geometry(1), key, centre) });
          out.boards.push(...nameBoards(p));
          if (o.lamps) for (const it of [...lampPosts(p, centre), ...benches(p, centre)]) out.parts.push({ ...it, geometry: it.geometry && shade(it.geometry, key, centre) });
        }
        return out;
      },
      () => {
        const { frame, wire } = overhead.build(key * CHUNK_M, (key + 1) * CHUNK_M, centre);
        return made(...(frame.empty ? [] : [{ surface: "mast" as const, geometry: frame.geometry() }]), { surface: "wire", geometry: wire.geometry(1) });
      },
      () => {
        const places: number[] = [], tint: number[] = [], clump = clumps(), mouths = tunnels.mouths.filter((m) => m.s > (key - 1) * CHUNK_M && m.s < (key + 2) * CHUNK_M), paved = o.paved?.();
        for (let i = 0; i < TUFTS; i++) {
          const s = THREE.MathUtils.clamp((key + Math.random()) * CHUNK_M, line.start + 5, line.length - 5), { x, y, heading } = line.at(s);
          const off = (Math.random() < 0.5 ? -1 : 1) * (3.7 + Math.random() ** 2.6 * 62);
          const gx = x + Math.sin(heading) * off, gy = y - Math.cos(heading) * off;
          if (mouths.some((m) => Math.abs(s - m.s) < 11 && off > m.left - 9 && off < m.right + 9)) continue;
          if (clump(gx, gy) < 0.25 + 0.4 * Math.random() || paved?.(gx, gy) || clearance(gx, gy, 3.6) < 3.6 || slabs.some((p) => inside(gx, gy, p.outline)) || lit(gx, gy) > 0.05) continue;
          places.push(gx - centre.x, line.groundAt(s, off) - centre.z - 0.02, -(gy - centre.y), Math.random() * 3, 0.08 + Math.random() ** 2 * 0.3);
          const light = 1.05 + 0.4 * Math.random(), dry = 0.9 + 0.25 * Math.random();
          (o.groundTint?.(gx, gy) ?? MEADOW).forEach((v, k) => tint.push(Math.min(255, 255 * v * light * [dry, 1.03, 0.95][k])));
        }
        return made({ surface: "grass", geometry: null, places: new Float32Array(places), tint: new Uint8Array(tint) });
      },
    ];
    if (o.ownGround) work.unshift(() => made({ surface: "ground", geometry: land(key, centre) }));
    const mineIn = <T extends { s: number }>(list: T[] = []) => list.filter((v) => Math.floor(v.s / CHUNK_M) === key);
    if (mineIn(plan.signals).length || mineIn(plan.crossings).length) work.push(() => made(...signalPosts(mineIn(plan.signals), centre), ...levelCrossings(mineIn(plan.crossings), centre)));
    return work;
  }

  function sleepers(laid: Piece[], gaugeM: number, centre: Place): Part[] {
    const places: number[] = [], dark: number[] = [], lamp: number[] = [];
    for (const { points: p, z, along, dark: shut, lamp: on } of laid) {
      let run = along;
      const between = (v: number[] | undefined, i: number, f: number) => (v ? v[i] + (v[i + 1] - v[i]) * f : 0);
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l = Math.hypot(dx, dy), turn = Math.atan2(dy, dx);
        for (let at = Math.ceil(run / o.sleeperSpacingM) * o.sleeperSpacingM - run; at < l; at += o.sleeperSpacingM) {
          places.push(p[i] + (dx * at) / l - centre.x, between(z, i / 2, at / l) - centre.z - 0.225, -(p[i + 1] + (dy * at) / l - centre.y), turn, 1);
          dark.push(between(shut, i / 2, at / l));
          lamp.push(between(on, i / 2, at / l));
        }
        run += l;
      }
    }
    if (!places.length) return [];
    const some = (v: number[]) => (v.some((d) => d > 0) ? new Float32Array(v) : undefined);
    return [{ surface: "sleeper", geometry: null, places: new Float32Array(places), dark: some(dark), lamp: some(lamp), gaugeM }];
  }

  /** A platform in slices along the track, each corner at its own height, so that it keeps to the grade. */
  function slabs3d(p: Platform, centre: Place): THREE.BufferGeometry[] {
    interface Corner { x: number; y: number; z: number; s: number }
    let index = line.locate(p.outline[0], p.outline[1]).index;
    const corners = p.z.map((z, i): Corner => {
      const at = line.locate(p.outline[2 * i], p.outline[2 * i + 1], index, 12);
      index = at.index;
      return { x: p.outline[2 * i] - centre.x, y: p.outline[2 * i + 1] - centre.y, z: z - centre.z, s: at.s };
    });
    /** The part of a polygon on one side of a distance along the line. */
    const cut = (poly: Corner[], at: number, side: number) => poly.flatMap((b, i) => {
      const a = poly.at(i - 1)!, inA = (a.s - at) * side >= 0, inB = (b.s - at) * side >= 0, t = (at - a.s) / (b.s - a.s);
      const edge = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z), s: at };
      return inA === inB ? (inB ? [b] : []) : inB ? [edge, b] : [edge];
    });
    const all = corners.map((c) => c.s), end = Math.max(...all) + 0.01, slices: THREE.BufferGeometry[] = [];
    for (let s = Math.min(...all); s < end; s += SLICE_M) {
      const part = cut(cut(corners, s, 1), s + SLICE_M, -1);
      if (part.length < 3) continue;
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(part.map((c) => new THREE.Vector2(c.x, c.y))), { depth: PLATFORM_DEPTH_M, bevelEnabled: false })
        .rotateX(-Math.PI / 2);
      const at = g.getAttribute("position");
      for (let i = 0; i < at.count; i++) {
        const c = part.reduce((a, b) => (Math.abs(b.x - at.getX(i)) + Math.abs(b.y + at.getZ(i)) < Math.abs(a.x - at.getX(i)) + Math.abs(a.y + at.getZ(i)) ? b : a));
        at.setY(i, at.getY(i) + c.z - PLATFORM_DEPTH_M);
      }
      slices.push(g);
    }
    return slices;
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
        if (!inside(x, y, p.outline)) continue;
        out.push({ x, y, z: z[k / 2], turn: Math.atan2(dy, dx) });
        break;
      }
    }
    return out;
  }

  const nameBoards = (p: Platform): Board[] => along(p, 56, 2.6).map((at) => ({ text: p.station, ...at, lamp: o.lamps ? 1 : 0 }));

  function lampPosts(p: Platform, centre: Place): Part[] {
    const posts = new Frame(), glass: THREE.BufferGeometry[] = [], STEEL: Tint = [0.55, 0.57, 0.58];
    for (const { x, y, z, turn } of along(p, LAMP_APART_M, 2.2)) {
      const { s, off } = line.locate(x, y);
      if (tunnels.at(s, off, z - 1)) continue;                  // there its lamps are in the roof
      const [px, py, pz] = [x - centre.x, z - centre.z, -(y - centre.y)], roof = o.roofOver?.(x, y) ?? null;
      if (roof === null) posts.bar([px, py, pz], [px, py + LAMP_HIGH_M, pz], 0.05, STEEL, 6);
      glass.push(new THREE.BoxGeometry(0.7, 0.08, 0.22).rotateY(turn).translate(px, roof === null ? py + LAMP_HIGH_M : roof - centre.z - 0.06, pz));
    }
    return [...(posts.empty ? [] : [{ surface: "mast" as const, geometry: posts.geometry() }]), ...(glass.length ? [{ surface: "lampglass" as const, geometry: mergeGeometries(glass) }] : [])];
  }

  /** Seats with a back, facing the track. */
  function benches(p: Platform, centre: Place): Part[] {
    const f = new Frame(), SLATS: Tint = [0.46, 0.48, 0.49], LEGS: Tint = [0.2, 0.21, 0.22], half = BENCH_M / 2;
    for (const { x, y, z, turn } of along(p, BENCH_APART_M, 3.1, 12)) {
      const { s, off } = line.locate(x, y), side = Math.sign(off - line.locate(x + Math.sin(turn), y - Math.cos(turn)).off) || 1;
      if (tunnels.at(s, off, z - 1)) continue;
      // `a` along the platform, `b` away from the track.
      const at = (a: number, b: number, h: number): Vec => [x - centre.x + Math.cos(turn) * a + Math.sin(turn) * b * side, z - centre.z + h, -(y - centre.y) - Math.sin(turn) * a + Math.cos(turn) * b * side], back: Vec = [Math.sin(turn) * side, 0, Math.cos(turn) * side];
      const by = (v: Vec, d: number): Vec => [v[0] * d, v[1] * d, v[2] * d];
      f.beam(at(-half, 0, 0.45), at(half, 0, 0.45), by(back, 0.22), [0, 0.025, 0], SLATS);
      f.beam(at(-half, 0.26, 0.72), at(half, 0.26, 0.72), by(back, 0.02), [0, 0.18, 0], SLATS);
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

  function hollow(bore: Bore, centre: Place): Part[] {
    const { lining, floor } = tunnels.bore(bore, centre, BALLAST_TILE_M), masonry = bore.kind === "arch" ? "stone" : "lining";
    return [{ surface: masonry, geometry: lining }, { surface: "ballast", geometry: floor },
      ...tunnels.mouths.filter((m) => m.bore === bore).map((m): Part => ({ surface: masonry, geometry: tunnels.front(m, centre) }))];
  }

  return {
    centre: (key) => {
      const { x, y, z } = line.at(THREE.MathUtils.clamp((key + 0.5) * CHUNK_M, line.start + 5, line.length - 5));
      return { x, y, z };
    },
    jobs, hollow,
  };
}
