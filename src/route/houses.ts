// HOUSES — buildings as geometry: walls and roofs that say what they are faced with.
//
// Which building is a house, a hall or a church is the map's. What that looks like is
// generic, and the same everywhere: GUESSED are how steep roofs are, where windows and
// doors go, the colour of a wall, and that a church has a tower.
//
// Everything is one mesh for one material: a corner's colour carries the paint, and in
// its fourth part the layer of the facings' texture (facings.ts).
//
// For a worker: geometry only.

import * as THREE from "three";

import { front } from "./fronts.ts";

import type { Corner, Look, Rgb } from "./fronts.ts";

/** What a surface can be faced with, in the order of the texture's layers. */
export const FACINGS = ["plain", "windows", "door", "balconies", "shopfront", "sheeting", "offices", "tall", "arches", "church", "glass", "concrete", "tiles", "metal", "soffit", "gravel",
  "oldtiles", "azulejo", "rubble", "ashlar", "panes", "doors", "glazing"] as const;
export type Facing = (typeof FACINGS)[number];
/** A texture shows so many bays across, and floors up. */
export const BAYS = 4;
/** Metres that a texture of a roof, or of anything without windows, covers. */
const SPREAD_M = 4;
export const FLOOR_M = 3.1;

interface Style {
  front: Facing;
  /** Of the floor at the ground. */
  ground?: Facing;
  bayM: number;
  /** From one floor to the next, if not FLOOR_M. */
  floorM?: number;
  /** Its front is drawn once from the ground to the eaves, not once a floor. */
  whole?: boolean;
  roof: Facing;
  /** Rise of the roof for every metre in from the eaves, and the most it rises (m). */
  slope: number;
  most: number;
  paints: THREE.Color[];
}

const colours = (...c: number[]) => c.map((v) => new THREE.Color(v).multiplyScalar(0.84));
const PLASTER = colours(0xeceae4, 0xf0ede6, 0xe6e4de, 0xe9e2d2, 0xd9d6cf, 0xe8d9b8, 0xe2cdb4, 0xdcc7bd, 0xf0ede6, 0xcfd2d0);
const BLOCKS = colours(0xe6e4de, 0xdedbd3, 0xe3dccb, 0xcfccc5, 0xd8c8b2, 0xe9e6df, 0xc9c5bd, 0xd9bfa6);
const SHEETS = colours(0xc4c7c6, 0xd6d6d1, 0xb4bcc0, 0xcdc6b6, 0xa9adad), WHITE = colours(0xf2f0ea), STONE = colours(0xa9a59b), PANES = colours(0xdfe6e2);
export const STEEL = new THREE.Color(0x74766f);
const EDGE_PAINT = new THREE.Color(0xa7a89f), FOOT = new THREE.Color(0x9d978b);
const PLAIN = new THREE.Color(1, 1, 1);

const HOUSE: Style = { front: "windows", ground: "door", bayM: 3, roof: "tiles", slope: 0.42, most: 3.4, paints: PLASTER };
const BLOCK: Style = { front: "balconies", ground: "shopfront", bayM: 3.4, roof: "gravel", slope: 0, most: 0, paints: BLOCKS };
const STYLES: Record<string, Style> = {
  house: HOUSE, residential: HOUSE, other: HOUSE, flats: BLOCK,
  works: { front: "sheeting", bayM: 5, whole: true, roof: "metal", slope: 0.12, most: 2.2, paints: SHEETS },
  shop: { front: "offices", ground: "shopfront", bayM: 3, roof: "gravel", slope: 0, most: 0, paints: BLOCKS },
  public: { front: "tall", ground: "tall", bayM: 3.2, floorM: 4, roof: "tiles", slope: 0.36, most: 3, paints: PLASTER },
  church: { front: "church", bayM: 5, whole: true, roof: "tiles", slope: 0.6, most: 6, paints: WHITE },
  shed: { front: "plain", bayM: 4, roof: "tiles", slope: 0.3, most: 1.6, paints: PLASTER },
  greenhouse: { front: "glass", bayM: 4, whole: true, roof: "glass", slope: 0.4, most: 1.4, paints: PANES },
  tower: { front: "concrete", bayM: 4, roof: "concrete", slope: 0, most: 0, paints: STONE },
  belfry: { front: "church", bayM: 3, whole: true, roof: "tiles", slope: 0.9, most: 4, paints: WHITE },
  station: { front: "windows", ground: "arches", bayM: 3.4, floorM: 4, roof: "tiles", slope: 0.42, most: 3.4, paints: WHITE },
  // Sheets on posts: over a platform, a petrol station, a bus stop.
  canopy: { front: "metal", bayM: 4, roof: "metal", slope: 0.09, most: 0.4, paints: SHEETS },
};
STYLES.roof = STYLES.canopy;
/** From here on up, houses are blocks (m), and roofs flat. */
const TALL_M = 11, WIDE_M2 = 1100;
const EAVES_M = 0.35, POST_APART_M = 8;
/** From a floor to its windows: the ground can come so high before they are left out. */
const SILL_M = 0.9;
/** One umbrella of a canopy of concrete, how much higher its edge is than other canopies, how far its middle hangs below that, and how thick it is (m). */
const UMBRELLA_M = 12, EDGE_UP_M = 0.25, HANGS_M = 1.2, SHELL_M = 0.13, CAST = new THREE.Color(0x8d877b), PALE = new THREE.Color(0xc9c5bb);
/** What the tiles over a ridge are like, which are plain. */
const CLAY = new THREE.Color(0xa8705a), OLD_CLAY = new THREE.Color(0x86695c);
/** Tiles are redder or greyer with age. */
const TINTS = [0xffffff, 0xe9ded6, 0xd2c4bb, 0xf4e6da, 0xffeade, 0xdcd6cc].map((v) => new THREE.Color(v));
/** Fronts whose openings are given depth near the line, and as what (fronts.ts). */
const DEEP: Partial<Record<Facing, Look["kind"]>> = { windows: "house", balconies: "flats", tall: "tall", offices: "offices" };
/** Bands at the foot of a wall, cut stone, and the glaze of tiled fronts. */
const PLINTHS = colours(0x9c978c, 0xa59d8f, 0x8c8f92, 0x6f86a4, 0xc7a55a, 0x8a5a4a, 0x9c978c), FRAMES = colours(0xcfc7b8, 0xc4bdb0, 0xdbd4c6, 0xb9b2a5), GLAZES = colours(0xcfe0f0, 0xffffff, 0xd6e6cc, 0xf0dcae, 0xe8e2d6);
const rgb = (c: THREE.Color): Rgb => [c.r, c.g, c.b];

function styleOf(kind: string, h: number, area: number): Style {
  const tall = h > TALL_M, style = (kind === "residential" || kind === "other") && tall ? BLOCK : STYLES[kind] ?? HOUSE;
  if (style.roof === "tiles" && kind !== "church" && (h > TALL_M + 3 || area > WIDE_M2)) return { ...style, roof: "gravel", slope: 0, most: 0 };
  // A low block of flats has tiles like any house.
  return kind === "flats" && !tall && area < 500 ? { ...style, roof: "tiles", slope: 0.36, most: 3 } : style;
}

export interface House {
  /** Its corners about the tile's place, anticlockwise. */
  outline: THREE.Vector2[];
  kind: string;
  /** Heights in the scene of the tile: the ground under its middle, its eaves, and the underside or, where it stands on the ground, a little below that. */
  middle: number;
  top: number;
  base: number;
  /** The ground around it, in the same heights; null for one seen from afar. */
  ground: ((x: number, y: number) => number) | null;
  /** Does not stand on the ground. */
  lifted: boolean;
  /** Near enough to be worth doors and eaves. */
  close: boolean;
  /** Where the line is from here, if it is near. */
  line?: THREE.Vector2 | null;
  /** Whether openings must have depth at a place. */
  deep?(x: number, y: number): boolean;
  /** Whether a place is too near a track for anything to stand out there. */
  tight?(x: number, y: number): boolean;
  /** Stands in a town. */
  town?: boolean;
  /** Of what stone old houses here are built, if they show it. */
  stone?: "rubble" | "ashlar" | null;
  /** A canopy that is umbrellas of concrete. */
  concrete?: boolean;
  /** Which of the paints and bays it has. */
  seed: number;
}

/** Which part of an index is drawn for the eye, all of it from `from` on, and which where little is to be seen of it: all of it up to `upTo`. */
export interface Coarse { from: number; upTo: number }

/** A platform that things stand on: its corners, and how high each is. */
export interface Stand { outline: THREE.Vector2[]; z: number[] }

/** A sheet on posts, not a building with walls: platform roofs, shelters, and halls over the tracks. */
export const onPosts = ({ kind, lifted }: Pick<House, "kind" | "lifted">) => kind === "canopy" || kind === "roof" || (lifted && kind === "station");

/** Umbrellas of concrete in a row, level all round their edges and lowest in the middle, where each stands on its column. */
export class Umbrellas {
  readonly u: THREE.Vector2;
  readonly n: THREE.Vector2;
  /** How long each is, half its width, and where the middle of the first is along the row and across it (m). */
  readonly long: number;
  readonly half: number;
  readonly first: number;
  readonly middle: number;
  readonly many: number;
  readonly edge: number;

  constructor(outline: THREE.Vector2[], base: number) {
    const { u, lo, hi } = along(outline), [[from, to] = [0, 0]] = across(outline, u, (lo + hi) / 2);
    this.u = u; this.n = new THREE.Vector2(-u.y, u.x);
    this.many = Math.max(1, Math.round((hi - lo) / UMBRELLA_M)); this.long = (hi - lo) / this.many;
    this.half = (to - from) / 2; this.first = lo + this.long / 2; this.middle = (from + to) / 2; this.edge = base + EDGE_UP_M;
  }

  /** The underside, so far from the middle of an umbrella along the row and across it, each from 0 to 1. */
  at(a: number, b: number): number { return this.edge - HANGS_M * (1 - a) * (1 - b); }
  under(x: number, y: number): number {
    const t = (x * this.u.x + y * this.u.y - this.first) / this.long, off = Math.abs(x * this.n.x + y * this.n.y - this.middle) / this.half;
    return this.at(Math.min(1, 2 * Math.abs(t - Math.round(t))), Math.min(1, off));
  }
}

export class Houses {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private readonly index: number[] = [];
  /** Walls whose openings have depth, and the same with openings painted on, for shadows and what water mirrors. */
  private readonly deep: number[] = [];
  private readonly painted: number[] = [];
  private into = this.index;

  /** A flat, convex face, its corners anticlockwise as seen from outside: x, y (north) and z, and their places on the texture. */
  private face(facing: Facing, c: THREE.Color | Rgb, n: [number, number, number], corners: Corner[]): void {
    const first = this.pos.length / 3, layer = FACINGS.indexOf(facing) / 255;
    const [r, g, b] = c instanceof THREE.Color ? [c.r, c.g, c.b] : c;
    for (const [x, y, z, u, v, shade = 1] of corners) { this.pos.push(x, z, -y); this.nor.push(n[0], n[2], -n[1]); this.uv.push(u, v); this.col.push(r * shade, g * shade, b * shade, layer); }
    for (let i = 1; i + 1 < corners.length; i++) this.into.push(first, first + i, first + i + 1);
  }

  /** A level face over a whole outline, looking up or down. */
  private level(facing: Facing, c: THREE.Color, p: THREE.Vector2[], z: number, up: boolean): void {
    const first = this.pos.length / 3, layer = FACINGS.indexOf(facing) / 255;
    for (const v of p) { this.pos.push(v.x, z, -v.y); this.nor.push(0, up ? 1 : -1, 0); this.uv.push(v.x / SPREAD_M, v.y / SPREAD_M); this.col.push(c.r, c.g, c.b, layer); }
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(p, [])) this.index.push(first + i, first + (up ? j : k), first + (up ? k : j));
  }

  add(it: House): void {
    if (it.concrete) return;          // built with its columns
    const { outline: p, kind, middle, top, base, ground, lifted, close, seed, line, town, stone } = it, area = Math.abs(THREE.ShapeUtils.area(p)), h = top - middle, thin = onPosts(it);
    const style = thin ? STYLES.canopy : styleOf(kind, lifted ? top - base : h, area), paint = style.paints[seed % style.paints.length];
    const floors = Math.max(1, Math.round((lifted ? top - base : h) / (style.floorM ?? FLOOR_M))), floor = (lifted ? top - base : h) / floors, from = lifted ? base : middle, shift = seed % BAYS;
    // Old houses of bare stone, and in towns fronts of glazed tiles.
    const plainStyle = style === HOUSE || kind === "shed", bare = stone && plainStyle && !town && seed % 5 === 0 ? stone : null, glazed = !!town && style === HOUSE && seed % 7 === 3;
    const look: Look | null = line && DEEP[style.front] ? {
      kind: kind === "station" ? "station" : DEEP[style.front]!, wall: bare ?? (glazed ? "azulejo" : "plain"), paint: rgb(bare ? PLAIN : glazed ? GLAZES[seed % GLAZES.length] : paint), plinth: rgb(PLINTHS[(seed >> 1) % PLINTHS.length]),
      stone: style.roof === "gravel" ? null : rgb(FRAMES[seed % FRAMES.length]), seed,
    } : null;
    const blank = thin || (lifted && top - base < 2.4);
    const side = (a: THREE.Vector2, b: THREE.Vector2, first: number, ends: [boolean, boolean]) => {
      const l = a.distanceTo(b);
      if (l < 0.05) return;
      const n: [number, number, number] = [(b.y - a.y) / l, -(b.x - a.x) / l, 0], bays = Math.max(1, Math.round(l / style.bayM));
      const wall = (facing: Facing, lo: number, hi: number, v0: number, v1: number, u0 = (shift + first) / BAYS, u1 = (shift + first + bays) / BAYS) => {
        if (hi - lo > 0.01) this.face(facing, paint, n, [[a.x, a.y, lo, u0, v0], [b.x, b.y, lo, u1, v0], [b.x, b.y, hi, u1, v1], [a.x, a.y, hi, u0, v1]]);
      };
      const plain = (lo: number, hi: number, facing: Facing = thin ? "metal" : style.front === "concrete" ? "concrete" : bare ?? "plain") => wall(facing, lo, hi, lo / SPREAD_M, hi / SPREAD_M, 0, l / SPREAD_M);
      if (blank || l < 0.7 * style.bayM || style.front === "plain" || style.front === "concrete") { plain(base, top); return; }
      // The lowest floor that is clear of the ground all along the wall; under it there is only plaster.
      const foot = lifted || !ground ? from : Math.max(ground(a.x, a.y), ground((a.x + b.x) / 2, (a.y + b.y) / 2), ground(b.x, b.y));
      if (style.whole) {
        if (top - foot < 2) { plain(base, top); return; }
        if (foot - base > 0.7) plain(base, foot);
        wall(style.front, foot - base > 0.7 ? foot : base, top, 0, 1);
        return;
      }
      const row = Math.ceil((foot - from - SILL_M) / floor), start = from + row * floor;
      if (start > top - 0.5 * floor) { plain(base, top); return; }
      // A house over a tunnel begins higher than its lowest floor.
      const door = close && style.ground && foot - start < 0.45 && !it.tight?.((a.x + b.x) / 2 + n[0], (a.y + b.y) / 2 + n[1]), sink = start - base < 0.7 ? base : start, upper = door ? Math.max(sink, start + floor) : sink;
      if (look && it.deep?.((a.x + b.x) / 2, (a.y + b.y) / 2) !== false && n[0] * line!.x + n[1] * line!.y > -0.15 * line!.length()) {
        this.into = this.deep;
        front((...of) => this.face(...of), (...of) => { this.into = this.painted; this.face(...of); this.into = this.deep; }, look, { a, b, from: Math.max(start, base), to: top, floorM: floor, bays, doors: !!door, base, first, ends, tight: it.tight });
        this.into = this.painted;
      }
      if (sink > base) plain(base, start);
      const v = (z: number) => ((z - from) / floor + (seed % 3)) / BAYS;
      if (door) wall(style.ground!, sink, Math.min(top, upper), v(sink), v(Math.min(top, upper)));
      wall(style.front, upper, top, v(upper), v(top));
    };
    p.forEach((a, k) => {
      const b = p[(k + 1) % p.length], bays = Math.round(a.distanceTo(b) / style.bayM);
      // Where the ground climbs along a long wall, its windows begin higher bit by bit.
      const parts = ground && !blank && bays > 5 && Math.abs(ground(a.x, a.y) - ground(b.x, b.y)) + Math.abs(ground(a.x, a.y) - ground((a.x + b.x) / 2, (a.y + b.y) / 2)) > SILL_M ? Math.ceil(bays / 3) : look && bays > 8 ? Math.ceil(bays / 6) : 1, each = parts > 1 ? bays / parts : 0;
      for (let i = 0; i < parts; i++) { const [f, g] = [i, i + 1].map((v) => Math.min(bays, Math.round(v * each)) / bays); side(parts > 1 ? a.clone().lerp(b, f) : a, parts > 1 ? a.clone().lerp(b, g) : b, Math.round(f * bays), [i === 0, i === parts - 1]); this.into = this.index; }
    });

    // A platform's lamps hang under its roof.
    if (lifted || thin) this.level(thin ? (lifted ? "soffit" : "metal") : "plain", paint, p, base, false);
    const old = style.roof === "tiles" && seed % 5 < 2, tint = style.roof === "tiles" ? TINTS[seed % TINTS.length] : style.roof === "gravel" ? PLAIN : paint;
    // Far off, only a plain house is worth the slopes of its roof.
    if (!style.slope || (!close && p.length > 4 && !thin)) { this.level(style.roof, tint, p, top, true); return; }
    this.roof(p, top, old ? { ...style, roof: "oldtiles" } : style, tint, close && style.roof === "tiles" ? EAVES_M : 0, !!line);
    if (line && !lifted && style.roof === "tiles" && kind !== "church" && kind !== "shed" && area > 45 && seed % 4) this.chimney(p, top, style, seed);
    if (kind === "church" && area > 110 && !lifted) this.belfry(p, base, top + 0.6 * h);
  }

  /** Slopes up from every side of an outline until they meet, or as far as they rise. An outline that would fall apart on the way ends level there. */
  private roof(outline: THREE.Vector2[], z: number, { slope, most, roof }: Style, c: THREE.Color, eaves: number, near: boolean): void {
    let ring = tidy(outline);
    if (ring.length < 3) return;
    const flat = 1 / Math.hypot(1, slope), long = Math.hypot(1, slope) / SPREAD_M;
    if (eaves) {
      const out = ways(ring)?.map((v, i) => ring[i].clone().addScaledVector(v, -eaves));
      if (out && out.every((v, i) => v.distanceTo(ring[i]) < 3 * eaves)) {
        out.forEach((v, i) => { const j = (i + 1) % out.length, w = out[j]; this.face("plain", WHITE[0], [0, 0, -1], [[ring[i].x, ring[i].y, z, 0, 0], [v.x, v.y, z, 0, 0.1], [w.x, w.y, z, 0.1, 0.1], [ring[j].x, ring[j].y, z, 0.1, 0]].reverse() as [number, number, number, number, number][]); });
        ring = out;
        // The ends of the lowest course.
        if (near) out.forEach((v, i) => { const w = out[(i + 1) % out.length], l = v.distanceTo(w) || 1; this.face(roof, c, [(w.y - v.y) / l, -(w.x - v.x) / l, 0], [[v.x, v.y, z - 0.05, 0, 0, 0.45], [w.x, w.y, z - 0.05, l / SPREAD_M, 0, 0.45], [w.x, w.y, z + 0.05, l / SPREAD_M, 0.02, 0.8], [v.x, v.y, z + 0.05, 0, 0.02, 0.8]]); });
      }
    }
    const all = ring;
    let inset = 0;
    for (let step = 0; step < 40 && ring.length > 2 && inset < most / slope - 0.01; step++) {
      const way = ways(ring);
      if (!way) break;
      const on = Math.min(most / slope - inset, untilChange(ring, way)), next = ring.map((v, i) => v.clone().addScaledVector(way[i], on));
      // From an outline that crosses itself a corner can fly off.
      if (on > 0.001 && !next.every((v) => holds(all, v))) break;
      if (on > 0.001) ring.forEach((a, i) => {
        const j = (i + 1) % ring.length, b = ring[j], d = b.clone().sub(a).normalize(), at = (v: THREE.Vector2, on: number): [number, number, number, number, number] => [v.x, v.y, z + on * slope, (v.x * d.x + v.y * d.y) / SPREAD_M, on * long];
        const corners = [at(a, inset), at(b, inset), at(next[j], inset + on), at(next[i], inset + on)];
        this.face(roof, c, [d.y * slope * flat, -d.x * slope * flat, flat], next[i].distanceTo(next[j]) < 0.02 ? corners.slice(0, 3) : corners);
      });
      if (near && on > 0.001) ring.forEach((a, i) => this.cap(a, next[i], z + inset * slope, z + (inset + on) * slope, roof, c));
      inset += on;
      ring = tidy(next);
      if (on <= 0.001 && ring.length === next.length) break;
    }
    if (ring.length > 2 && Math.abs(THREE.ShapeUtils.area(ring)) > 0.2) this.level(roof, c, ring, z + inset * slope, true);
  }

  /** Half-round tiles over the line where two slopes meet. */
  private cap(a: THREE.Vector2, b: THREE.Vector2, low: number, high: number, roof: Facing, c: THREE.Color): void {
    const l = a.distanceTo(b);
    if (l < 0.4) return;
    const nx = (b.y - a.y) / l, ny = -(b.x - a.x) / l, W = 0.15, H = 0.12, long = l / SPREAD_M;
    const clay = (roof === "oldtiles" ? OLD_CLAY : CLAY).clone().multiply(c);
    for (const s of [1, -1]) {
      const p: Corner[] = [[a.x + nx * W * s, a.y + ny * W * s, low - 0.03, 0, 0, 0.62], [b.x + nx * W * s, b.y + ny * W * s, high - 0.03, 0, long, 0.62], [b.x, b.y, high + H, 0.05, long, 1.05], [a.x, a.y, low + H, 0.05, 0, 1.05]];
      this.face("plain", clay, [nx * s * 0.6, ny * s * 0.6, 0.8], s > 0 ? p : p.reverse());
    }
  }

  private chimney(p: THREE.Vector2[], top: number, { slope, most }: Style, seed: number): void {
    const { u, lo, hi } = along(p), t = lo + (hi - lo) * (0.25 + 0.5 * ((seed * 13) % 17) / 17), cut = across(p, u, t)[0];
    if (!cut || cut[1] - cut[0] < 4) return;
    const n = new THREE.Vector2(-u.y, u.x), wide = cut[1] - cut[0], inset = wide * 0.32, c = u.clone().multiplyScalar(t).addScaledVector(n, cut[0] + inset), high = top + Math.min(most, inset * slope) + 1.1;
    for (const [half, deep, z0, z1, shade] of [[0.45, 0.28, top, high, 1], [0.52, 0.35, high, high + 0.1, 0.9]]) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => c.clone().addScaledVector(u, a * half).addScaledVector(n, b * deep));
      q.forEach((a, i) => { const b = q[(i + 1) % 4], l = a.distanceTo(b); this.face("plain", WHITE[0], [(b.y - a.y) / l, -(b.x - a.x) / l, 0], [[a.x, a.y, z0, 0, 0, shade], [b.x, b.y, z0, l / SPREAD_M, 0, shade], [b.x, b.y, z1, l / SPREAD_M, (z1 - z0) / SPREAD_M, 0.6 * shade], [a.x, a.y, z1, 0, (z1 - z0) / SPREAD_M, 0.6 * shade]]); });
      this.face("plain", WHITE[0], [0, 0, 1], q.map((v): Corner => [v.x, v.y, z1, v.x / SPREAD_M, v.y / SPREAD_M, 0.45]));
    }
  }

  /** A square tower at the western end, where most of them have it. */
  private belfry(p: THREE.Vector2[], base: number, top: number): void {
    const { u, lo, hi } = along(p), west = u.x < 0 ? 1 : -1, area = Math.abs(THREE.ShapeUtils.area(p)), wide = THREE.MathUtils.clamp(0.22 * Math.sqrt(area), 2.6, 5) / 2;
    const cut = across(p, u, west > 0 ? hi - wide - 0.1 : lo + wide + 0.1)[0];
    if (!cut || cut[1] - cut[0] < 2 * wide) return;
    const n = new THREE.Vector2(-u.y, u.x), t = west > 0 ? hi - wide : lo + wide, c = u.clone().multiplyScalar(t).addScaledVector(n, (cut[0] + cut[1]) / 2);
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => c.clone().addScaledVector(u, a * wide * 1.02).addScaledVector(n, b * wide * 1.02));
    this.add({ outline: q, kind: "belfry", middle: base, top, base, ground: null, lifted: false, close: false, seed: 0 });
  }

  /** What holds up a roof on posts, seen from under it: a beam over each row of posts, purlins from one to the next, and a board round its edge. */
  private frame(rows: { t: number; from: number; to: number }[], u: THREE.Vector2, n: THREE.Vector2, z: number, outline: THREE.Vector2[]): void {
    const at = (t: number, r: number) => u.clone().multiplyScalar(t).addScaledVector(n, r);
    rows.forEach(({ t, from, to }, i) => {
      this.beam(at(t, from + 0.08), at(t, to - 0.08), z - 0.3, z, 0.07);
      const next = rows[i + 1], many = next && Math.max(2, Math.round((to - from) / 1.5));
      if (next && next.t - t < 2 * POST_APART_M) for (let k = 0; k <= many; k++) { const f = (k + 0.12) / (many + 0.24); this.beam(at(t, from + f * (to - from)), at(next.t, next.from + f * (next.to - next.from)), z - 0.13, z, 0.035); }
    });
    outline.forEach((a, k) => {
      const b = outline[(k + 1) % outline.length], l = a.distanceTo(b);
      if (l < 0.05) return;
      const [nx, ny] = [(b.y - a.y) / l, -(b.x - a.x) / l], c = EDGE_PAINT;
      for (const [side, off] of [[1, 0.03], [-1, -0.02]]) {
        const [p, q] = side > 0 ? [a, b] : [b, a];
        this.face("plain", c, [nx * side, ny * side, 0], [[p.x + nx * off, p.y + ny * off, z - 0.16, 0, 0], [q.x + nx * off, q.y + ny * off, z - 0.16, l / SPREAD_M, 0], [q.x + nx * off, q.y + ny * off, z + 0.12, l / SPREAD_M, 0.07], [p.x + nx * off, p.y + ny * off, z + 0.12, 0, 0.07]]);
      }
      this.face("plain", c, [0, 0, -1], [[a.x + nx * 0.03, a.y + ny * 0.03, z - 0.16, 0, 0], [a.x - nx * 0.02, a.y - ny * 0.02, z - 0.16, 0, 0.01], [b.x - nx * 0.02, b.y - ny * 0.02, z - 0.16, 1, 0.01], [b.x + nx * 0.03, b.y + ny * 0.03, z - 0.16, 1, 0]]);
    });
  }

  /** A level beam from one place to another, so high and so wide to each side. */
  private beam(a: THREE.Vector2, b: THREE.Vector2, low: number, high: number, half: number): void { this.brace([a.x, a.y, low], [b.x, b.y, low], half, high - low); }

  /** The same between two heights: its underside runs from `a` to `b`. */
  private brace(a: [number, number, number], b: [number, number, number], half: number, tall: number): void {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, [nx, ny] = [((b[1] - a[1]) / l) * half, (-(b[0] - a[0]) / l) * half], long = Math.hypot(l, b[2] - a[2]) / SPREAD_M;
    const corner = (p: number[], s: number, up: number, u: number, v: number): [number, number, number, number, number] => [p[0] + nx * s, p[1] + ny * s, p[2] + up, u, v];
    for (const s of [1, -1]) {
      const [p, q] = s > 0 ? [a, b] : [b, a];
      this.face("plain", STEEL, [(nx / half) * s, (ny / half) * s, 0], [corner(p, s, 0, 0, 0), corner(q, s, 0, long, 0), corner(q, s, tall, long, tall / SPREAD_M), corner(p, s, tall, 0, tall / SPREAD_M)]);
    }
    this.face("plain", STEEL, [0, 0, -1], [corner(a, 1, 0, 0, 0), corner(a, -1, 0, 0, 0.03), corner(b, -1, 0, long, 0.03), corner(b, 1, 0, long, 0)]);
  }

  /**
   * Posts under a roof, and what they carry. Where it is over platforms they stand in the middle of each, or in two rows on a wide one;
   * elsewhere on the ground, where that is not `blocked`, in one row along its middle or two if it is wide.
   * None is where it would be `tight` for a train.
   */
  posts({ outline: p, base, close, concrete }: House, ground: (x: number, y: number) => number, platforms: Stand[], blocked: (x: number, y: number) => boolean, tight = (_x: number, _y: number) => false): void {
    if (concrete) { this.umbrellas(new Umbrellas(p, base), p, (v) => { const on = platforms.find(({ outline: q }) => holds(q, v)); return on ? on.z[nearest(on.outline, v)] : ground(v.x, v.y); }); return; }
    const { u, lo, hi } = along(p), n = new THREE.Vector2(-u.y, u.x), long = hi - lo, each = Math.max(1, Math.round((long - 3) / POST_APART_M)), end = Math.min(1.5, long / 4);
    const beams: { t: number; from: number; to: number }[] = [], under = platforms.filter(({ outline: q }) => q.some((v) => holds(p, v)) || p.some((v) => holds(q, v)) || Array.from({ length: each + 1 }, (_, i) => lo + end + ((long - 2 * end) * i) / each).some((t) => shared(p, q, u, t).length));
    for (let i = 0; i <= each; i++) {
      const t = lo + end + ((long - 2 * end) * i) / each, spans = across(p, u, t);
      if (spans.length === 1 && spans[0][1] - spans[0][0] > 1) beams.push({ t, from: spans[0][0], to: spans[0][1] });
      const on = under.flatMap(({ outline: q, z }) => shared(p, q, u, t).filter(([a, b]) => b - a > 0.6).map((part) => ({ q, z, part })));
      if (on.length) for (const { q, z, part: [a, b] } of on) {
        for (const r of b - a < 7 ? [(a + b) / 2] : [a + 2, b - 2]) { const at = [0, 0.25, -0.25].map((f) => u.clone().multiplyScalar(t).addScaledVector(n, r + f * (b - a))).find((v) => !tight(v.x, v.y)); if (at) this.column(at, z[nearest(q, at)] - 0.05, base, n, close, spans); }
      } else for (const [a, b] of spans) {
        const wide = b - a, rows = wide < 1 ? [] : wide < 8 ? [(a + b) / 2] : wide < 20 ? [a + 1.8, b - 1.8] : Array.from({ length: Math.ceil(wide / 14) + 1 }, (_, k, m = Math.ceil(wide / 14)) => a + 1.8 + ((wide - 3.6) * k) / m);
        for (const r of rows) {
          // Beside a track rather than on it.
          const at = [0, 1.4, -1.4, 2.6, -2.6].map((s) => u.clone().multiplyScalar(t).addScaledVector(n, r + s)).find((q) => !blocked(q.x, q.y));
          if (at) this.column(at, ground(at.x, at.y) - 0.3, base, n, close, spans);
        }
      }
    }
    if (close) this.frame(beams, u, n, base, p);
  }

  private umbrellas(it: Umbrellas, p: THREE.Vector2[], floor: (v: THREE.Vector2) => number): void {
    const { u, n, half, long } = it, N = 4, layer = FACINGS.indexOf("concrete") / 255, wide = (z: number, at: THREE.Vector2, a: number, b: number): [number, number, number][] => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, r]) => [at.x + u.x * a * s + n.x * b * r, at.y + u.y * a * s + n.y * b * r, z]);
    for (let i = 0; i < it.many; i++) {
      const at = u.clone().multiplyScalar(it.first + i * long).addScaledVector(n, it.middle);
      for (const s of [1, -1]) for (const r of [1, -1]) for (const up of [1, -1]) {
        const first = this.pos.length / 3;
        for (let k = 0; k <= N; k++) for (let m = 0; m <= N; m++) {
          const a = k / N, b = m / N, [along, over] = [(-HANGS_M * (1 - b) * 2 * s) / long, (-HANGS_M * (1 - a) * r) / half], l = Math.hypot(along, over, 1) * up, x = at.x + (u.x * s * a * long) / 2 + n.x * r * b * half, y = at.y + (u.y * s * a * long) / 2 + n.y * r * b * half;
          this.pos.push(x, it.at(a, b) + (up > 0 ? SHELL_M : 0), -y); this.nor.push((u.x * along + n.x * over) / l, 1 / l, -(u.y * along + n.y * over) / l);
          this.uv.push((s * a * long) / 2 / SPREAD_M, (r * b * half) / SPREAD_M); this.col.push(CAST.r, CAST.g, CAST.b, layer);
        }
        for (let k = 0; k < N; k++) for (let m = 0; m < N; m++) { const [a, b, c, d] = [first + k * (N + 1) + m, first + (k + 1) * (N + 1) + m, first + (k + 1) * (N + 1) + m + 1, first + k * (N + 1) + m + 1]; this.index.push(...(s * r * up > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c])); }
      }
      // The column is widest where it takes the roof.
      const top = it.at(0, 0) + SHELL_M / 2, rings = [[floor(at) - 0.05, 0.46, 0.38], [top - 0.95, 0.36, 0.3], [top, 0.64, 0.54]].map(([z, a, b]) => wide(z, at, a, b));
      for (let k = 1; k < rings.length; k++) for (let q = 0; q < 4; q++) {
        const [a, b, c, d] = [rings[k - 1][(q + 3) % 4], rings[k - 1][q], rings[k][q], rings[k][(q + 3) % 4]], high = (c[2] - b[2]) / SPREAD_M, [f, g] = [b, c].map((v) => new THREE.Vector3(...v).sub(new THREE.Vector3(...a))), out = f.cross(g).normalize();
        this.face("plain", PALE, [out.x, out.y, out.z], [[...a, 0, 0], [...b, 0.2, 0], [...c, 0.2, high], [...d, 0, high]]);
      }
    }
    p.forEach((a, k) => { const b = p[(k + 1) % p.length], l = a.distanceTo(b); if (l > 0.05) this.face("concrete", PALE, [(b.y - a.y) / l, -(b.x - a.x) / l, 0], [[a.x, a.y, it.edge, 0, 0], [b.x, b.y, it.edge, l / SPREAD_M, 0], [b.x, b.y, it.edge + SHELL_M, l / SPREAD_M, 0.03], [a.x, a.y, it.edge + SHELL_M, 0, 0.03]]); });
  }

  /** A post with its two braces. */
  private column(at: THREE.Vector2, low: number, base: number, n: THREE.Vector2, close: boolean, spans: [number, number][]): void {
    this.post(at, low, base);
    const r = at.dot(n);
    if (close && base - low > 2.6) for (const s of [-0.95, 0.95]) if (spans.some(([a, b]) => r + s > a && r + s < b)) { const out = at.clone().addScaledVector(n, s); this.brace([at.x, at.y, base - 1.05], [out.x, out.y, base - 0.32], 0.04, 0.1); }
  }

  /** A round column on a foot of concrete. */
  private post(at: THREE.Vector2, low: number, high: number): void {
    if (high - low < 1) return;
    const SIDES = 8, ring = (r: number, k: number): [number, number] => [at.x + Math.cos((k * 2 * Math.PI) / SIDES) * r, at.y + Math.sin((k * 2 * Math.PI) / SIDES) * r];
    for (let k = 0; k < SIDES; k++) for (const [facing, c, r0, r1, z0, z1] of [["plain", STEEL, 0.1, 0.1, low, high], ["concrete", FOOT, 0.24, 0.2, low, low + 0.5]] as const) {
      const [a, b, d, e] = [ring(r0, k), ring(r0, k + 1), ring(r1, k + 1), ring(r1, k)], m = ((k + 0.5) * 2 * Math.PI) / SIDES;
      this.face(facing, c, [Math.cos(m), Math.sin(m), 0], [[...a, z0, 0, 0], [...b, z0, 0.02, 0], [...d, z1, 0.02, (z1 - z0) / SPREAD_M], [...e, z1, 0, (z1 - z0) / SPREAD_M]]);
      if (facing === "concrete") this.face(facing, c, [0, 0, 1], [[...e, z1, 0, 0], [...d, z1, 0.02, 0], [at.x, at.y, z1 + 0.02, 0.01, 0.02]]);
    }
  }

  geometry(): THREE.BufferGeometry | null {
    const { painted, index, deep } = this;
    if (!painted.length && !index.length) return null;
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3, nor = new Int8Array(4 * n), col = new Uint8Array(4 * n);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) nor[4 * i + k] = Math.round(this.nor[3 * i + k] * 127);
      for (let k = 0; k < 4; k++) col[4 * i + k] = Math.round(this.col[4 * i + k] * 255);
    }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute("color", new THREE.BufferAttribute(col, 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(painted.concat(index, deep));
    if (deep.length) g.userData.coarse = { from: painted.length, upTo: painted.length + index.length } satisfies Coarse;
    return g;
  }
}

/** Without corners that are none: doubled, on a straight, or at the tip of a sliver. */
function tidy(p: THREE.Vector2[]): THREE.Vector2[] {
  const out = p.slice();
  for (let i = 0; i < out.length && out.length > 2;) {
    const a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length], [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y], l = Math.hypot(ux, uy), m = Math.hypot(vx, vy);
    if (l < 0.03 || m < 0.03 || Math.abs(ux * vy - uy * vx) < 0.015 * Math.max(l, m)) { out.splice(i, 1); i = Math.max(0, i - 2); } else i++;
  }
  return out;
}

/** Where each corner goes as all sides move in by a metre; null for an outline with a corner too sharp for that. */
function ways(p: THREE.Vector2[]): THREE.Vector2[] | null {
  const inward = p.map((a, i) => { const b = p[(i + 1) % p.length], l = a.distanceTo(b); return new THREE.Vector2(-(b.y - a.y) / l, (b.x - a.x) / l); });
  const out = p.map((_, i) => { const m = inward[(i + p.length - 1) % p.length], n = inward[i]; return m.clone().add(n).divideScalar(1 + m.dot(n)); });
  return out.every((v) => v.length() < 8) ? out : null;
}

/** Whether a place is inside an outline. */
function holds(p: THREE.Vector2[], v: THREE.Vector2): boolean {
  let within = false;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if (a.y > v.y !== b.y > v.y && v.x < ((b.x - a.x) * (v.y - a.y)) / (b.y - a.y) + a.x) within = !within; });
  return within;
}

/** The parts of a line square to `u` that lie in both of two outlines. */
function shared(p: THREE.Vector2[], q: THREE.Vector2[], u: THREE.Vector2, t: number): [number, number][] {
  const other = across(q, u, t);
  return across(p, u, t).flatMap(([a, b]) => other.map(([c, d]): [number, number] => [Math.max(a, c), Math.min(b, d)]).filter(([c, d]) => d > c));
}
const nearest = (p: THREE.Vector2[], v: THREE.Vector2) => p.reduce((best, w, i) => (w.distanceToSquared(v) < p[best].distanceToSquared(v) ? i : best), 0);

/** How far all sides can move in before one is gone, or a corner runs into the side across from it. */
function untilChange(p: THREE.Vector2[], way: THREE.Vector2[]): number {
  let least = Infinity;
  const n = p.length;
  for (let j = 0; j < n; j++) {
    const a = p[j], b = p[(j + 1) % n], l = a.distanceTo(b), d = b.clone().sub(a).divideScalar(l), va = way[j], vb = way[(j + 1) % n], closing = va.clone().sub(vb).dot(d);
    if (closing > 1e-6) least = Math.min(least, l / closing);
    for (let i = 0; i < n; i++) {
      if (i === j || i === (j + 1) % n) continue;
      const before = p[(i + n - 1) % n], after = p[(i + 1) % n], v = p[i];
      if ((v.x - before.x) * (after.y - v.y) - (v.y - before.y) * (after.x - v.x) >= 0) continue;         // only a corner that points in can
      const off = -(v.x - a.x) * d.y + (v.y - a.y) * d.x, rate = 1 - (-way[i].x * d.y + way[i].y * d.x);
      if (off <= 0 || rate <= 1e-6) continue;
      const t = off / rate, at = v.clone().addScaledVector(way[i], t).sub(a).dot(d);
      if (at > va.dot(d) * t - 0.01 && at < l + vb.dot(d) * t + 0.01) least = Math.min(least, t);
    }
  }
  return least;
}

/** The way an outline runs, by its longest side, and how far it reaches along that. */
export function along(p: THREE.Vector2[]): { u: THREE.Vector2; lo: number; hi: number } {
  let u = new THREE.Vector2(1, 0), most = 0;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = a.distanceTo(b); if (l > most) { most = l; u = b.clone().sub(a).divideScalar(l); } });
  const t = p.map((v) => v.dot(u));
  return { u, lo: Math.min(...t), hi: Math.max(...t) };
}

/** The parts of a line square to `u`, `t` along it, that lie inside an outline. */
export function across(p: THREE.Vector2[], u: THREE.Vector2, t: number): [number, number][] {
  const n = new THREE.Vector2(-u.y, u.x), hits = p.flatMap((a, i) => { const b = p[(i + 1) % p.length], s = a.dot(u) - t, e = b.dot(u) - t; return s > 0 === e > 0 ? [] : [a.dot(n) + (s / (s - e)) * (b.dot(n) - a.dot(n))]; }).sort((a, b) => a - b);
  return Array.from({ length: hits.length >> 1 }, (_, i) => [hits[2 * i], hits[2 * i + 1]]);
}
