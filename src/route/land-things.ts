// LAND THINGS — what stands and grows on the land in one square: houses, woods,
// fields, roads, road bridges, walls and water, as tools/scenery.py found them.
//
// Where they are is real. What they look like is generic, and where the scenery says
// that a height or width is a guess, so is what is drawn here. GUESSED besides: colours,
// the pitch of roofs, and how thick plants stand.
//
// For a worker: geometry and pixels, no meshes.

import * as THREE from "three";

import { unstep } from "../content/packed.ts";
import { Ribbon } from "./ribbon.ts";

import type { Scenery, SceneryGround, SceneryThings } from "../../schemas/types.js";
import type { Place, Section } from "./ribbon.ts";

/** Shapes stored as lists: the corners of all of them end to end. */
interface Shapes {
  x: Float64Array;
  y: Float64Array;
  /** Where each ring starts, and one past the last. */
  start: Uint32Array;
  /** The first ring of each thing, and one past the last. */
  ring: Uint32Array;
  /** Of each thing: west, south, east, north. */
  box: Float64Array;
}

export type Species = "leafy" | "needles" | "palm" | "bush" | "vine";

/** m² of ground for each plant, its height and how much that varies, and how far from the track there are any (m). */
const PLANTS: Record<string, { species: Species; each: number; high: number; more: number; reach: number }> = {
  wood: { species: "leafy", each: 60, high: 6, more: 6, reach: 500 },
  scrub: { species: "bush", each: 70, high: 0.9, more: 1.8, reach: 260 },
  orchard: { species: "leafy", each: 36, high: 2.6, more: 1.6, reach: 260 },
  vineyard: { species: "vine", each: 9, high: 0.9, more: 0.4, reach: 130 },
};
const LEAF: Record<string, Species> = { needles: "needles", palm: "palm" };
const ROW_APART_M = 8;

/** The land's colour under each kind of cover, before grass or stones are drawn into it. */
const COLOUR: Record<string, string> = {
  farmland: "#8d8459", grass: "#727d4c", vineyard: "#7d7152", orchard: "#747650", scrub: "#666a47", wood: "#4a5334", sand: "#cbbb95", rock: "#8f897c",
};
/** Of land the map says nothing about. */
export const OPEN_LAND = "#757650";
const PAVED = "#a09a8e", TAR = "#6d6b69", EARTH = "#9b8f78";
const PATHS = new Set(["footway", "steps", "path", "pedestrian", "cycleway"]);
/** What the raster of a tile says of a place, besides the kinds of cover from 1 on. */
export const BARE = 200, RASTER = 256;

const PLASTER = [0xd8cfbf, 0xe3ded3, 0xd9bfa0, 0xcfa98f, 0xc9ccc9, 0xe0d3ae, 0xb9b4ab, 0xd3c4c0, 0xe6e4de, 0xe9e6dd].map((c) => new THREE.Color(c).multiplyScalar(0.82));
const TILED = [0x9a5b41, 0xa5664a, 0x8c5340].map((c) => new THREE.Color(c)), FLAT = new THREE.Color(0x85817a), METAL = new THREE.Color(0x9a9c9b);
const FLOOR_M = 3.1, WINDOW_M = 3;
/** Of a house that must show above the ground on its uphill side. */
const LEAST_M = 1.5;
/** From the rails of a tunnel to a building over it. */
const OVER_M = 7.5;

/** The track near a tile: every few metres of it, and what a place is near. */
export interface Rails {
  all: { x: number; y: number; z: number; open: boolean }[];
  /** Whether a place is so near a track that nothing may stand there. */
  near(x: number, y: number): boolean;
  /** Whether something that stands there from one height to another would be hit by a train. */
  inTheWay(x: number, y: number, low: number, high: number): boolean;
  /** The highest the ground can be beside track with no tunnel over it: under the ballast of all there is, and rising from there as a cutting does. */
  ceiling(x: number, y: number): number;
}

/** Where things stand on, in the scene of one tile. */
type GroundAt = (x: number, y: number) => number;

function shapes(d: { corners?: number[]; rings?: number[]; x: number[]; y: number[] }, x0: number, y0: number): Shapes {
  const x = unstep(d.x).map((v) => v + x0), y = unstep(d.y).map((v) => v + y0), counts = d.corners ?? x.length > 0 ? d.corners ?? Array.from(x, () => 1) : [];
  const sums = (v: ArrayLike<number>) => { const out = new Uint32Array(v.length + 1); for (let i = 0; i < v.length; i++) out[i + 1] = out[i] + v[i]; return out; };
  const start = sums(counts), ring = d.rings ? sums(d.rings) : Uint32Array.from({ length: counts.length + 1 }, (_, i) => i), n = ring.length - 1, box = new Float64Array(4 * n);
  for (let i = 0; i < n; i++) {
    let [a, b, c, e] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = start[ring[i]]; k < start[ring[i] + 1]; k++) { a = Math.min(a, x[k]); b = Math.min(b, y[k]); c = Math.max(c, x[k]); e = Math.max(e, y[k]); }
    box.set([a, b, c, e], 4 * i);
  }
  return { x, y, start, ring, box };
}
const count = (s: Shapes) => s.ring.length - 1;
const meets = ({ box }: Shapes, i: number, x0: number, y0: number, x1: number, y1: number) => box[4 * i] < x1 && box[4 * i + 2] > x0 && box[4 * i + 1] < y1 && box[4 * i + 3] > y0;

function buffer(d: { pos: number[]; nor: number[]; col?: number[]; uv?: number[]; index: number[] }): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), n = d.pos.length / 3;
  const four = <T extends Int8Array | Uint8Array>(out: T, v: number[], k: number, last: number) => { for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) out[4 * i + j] = Math.round(v[3 * i + j] * k); out[4 * i + 3] = last; } return out; };
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(d.pos), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(four(new Int8Array(4 * n), d.nor, 127, 0), 4, true));
  if (d.col) g.setAttribute("color", new THREE.BufferAttribute(four(new Uint8Array(4 * n), d.col, 255, 255), 4, true));
  if (d.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(d.uv), 2));
  g.setIndex(d.index);
  return g;
}

export class SquareThings {
  private readonly kinds: Scenery;
  private readonly x0: number;
  private readonly y0: number;
  private readonly tileM: number;
  private readonly buildings: (Shapes & { h: number[]; kind: number[]; base: Map<number, number> }) | null;
  private readonly byTile = new Map<string, number[]>();
  private readonly trees: { x: Float64Array; y: Float64Array; h: number[]; leaf: number[] } | null;
  private readonly rows: (Shapes & { h: number[]; leaf: number[] }) | null;
  private readonly cover: (Shapes & { kind: number[]; leaf?: number[] }) | null;
  private readonly roads: (Shapes & { w: number[]; kind: number[] }) | null;
  private readonly bridges: (Shapes & { w: number[]; z: Float64Array }) | null;
  private readonly walls: (Shapes & { h: number[] }) | null;
  private readonly water: (Shapes & { level: number[]; sea: Set<number> }) | null;

  constructor(kinds: Scenery, id: string, ground: SceneryGround | null, things: SceneryThings | null, tileM: number) {
    [this.x0, this.y0] = id.split("_").map((v) => Number(v) * kinds.cellM);
    this.kinds = kinds; this.tileM = tileM;
    const { x0, y0 } = this, t = things ?? { id };
    this.buildings = t.buildings ? { ...shapes(t.buildings, x0, y0), h: t.buildings.h, kind: t.buildings.kind, base: new Map((t.buildings.base ?? []).map(([i, z]) => [i, z / 10])) } : null;
    this.trees = t.trees ? { x: unstep(t.trees.x).map((v) => v + x0), y: unstep(t.trees.y).map((v) => v + y0), h: t.trees.h, leaf: t.trees.leaf } : null;
    this.rows = t.rows ? { ...shapes(t.rows, x0, y0), h: t.rows.h, leaf: t.rows.leaf } : null;
    this.cover = t.cover ? { ...shapes(t.cover, x0, y0), kind: t.cover.kind, leaf: t.cover.leaf } : null;
    this.roads = t.roads ? { ...shapes(t.roads, x0, y0), w: t.roads.w, kind: t.roads.kind } : null;
    this.bridges = t.bridges ? { ...shapes(t.bridges, x0, y0), w: t.bridges.w, z: unstep(t.bridges.z) } : null;
    this.walls = t.walls ? { ...shapes(t.walls, x0, y0), h: t.walls.h } : null;
    this.water = ground?.water ? { ...shapes(ground.water, x0, y0), level: ground.water.level, sea: new Set(ground.water.sea) } : null;
    const b = this.buildings;
    if (b) for (let i = 0; i < count(b); i++) {
      const key = this.tileOf(b.x[b.start[i]], b.y[b.start[i]]), list = this.byTile.get(key);
      if (list) list.push(i); else this.byTile.set(key, [i]);
    }
  }

  private tileOf(x: number, y: number): string { return `${Math.floor(x / this.tileM)}_${Math.floor(y / this.tileM)}`; }

  // ── On the map ───────────────────────────────────────────────────────────
  /** Draws the land's colours on a canvas that covers `sizeM` from a south-west corner. Seen from afar roads are left out. */
  paint(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number, far: boolean): void {
    const { px, trace } = this.canvas(ctx, x, y, sizeM), c = this.cover;
    if (c) for (let i = 0; i < count(c); i++) {
      if (!meets(c, i, x, y, x + sizeM, y + sizeM)) continue;
      const kind = this.kinds.coverKinds[c.kind[i]];
      ctx.fillStyle = kind === "farmland" ? field(c.box[4 * i] + c.box[4 * i + 1]) : COLOUR[kind] ?? OPEN_LAND;
      trace(c, i, true);
      ctx.fill("evenodd");
    }
    // Towns pave the ground around their houses. The map says little about it.
    const b = this.buildings;
    ctx.lineJoin = "round";
    if (b) {
      ctx.strokeStyle = ctx.fillStyle = PAVED;
      ctx.lineWidth = Math.max(far ? 1 : 0, 9 * px);
      ctx.beginPath();
      for (let i = 0; i < count(b); i++) if (!b.base.has(i) && meets(b, i, x - 10, y - 10, x + sizeM + 10, y + sizeM + 10)) trace(b, i, true, false);
      ctx.stroke(); ctx.fill();
    }
    const r = this.roads;
    if (r && !far) for (const pass of [0, 1]) for (let i = 0; i < count(r); i++) {
      if (!meets(r, i, x - 20, y - 20, x + sizeM + 20, y + sizeM + 20)) continue;
      const path = PATHS.has(this.kinds.roadKinds[r.kind[i]]);
      ctx.strokeStyle = pass ? (path ? EARTH : TAR) : path ? EARTH : PAVED;
      ctx.lineWidth = (r.w[i] / 10 + (pass || path ? 0 : 2.4)) * px;
      ctx.lineCap = "round";
      trace(r, i, false);
      ctx.stroke();
    }
  }

  /** Marks on a small raster what each place is covered with, so that plants can be put there or kept away. Read it as its red channel. */
  mark(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number): void {
    const { px, trace } = this.canvas(ctx, x, y, sizeM), red = (v: number) => `rgb(${v},0,0)`;
    const each = (s: Shapes | null, draw: (i: number) => void) => { if (s) for (let i = 0; i < count(s); i++) if (meets(s, i, x - 20, y - 20, x + sizeM + 20, y + sizeM + 20)) draw(i); };
    each(this.cover, (i) => { ctx.fillStyle = red(1 + this.cover!.kind[i]); trace(this.cover!, i, true); ctx.fill("evenodd"); });
    ctx.fillStyle = ctx.strokeStyle = red(BARE);
    each(this.water, (i) => { ctx.lineWidth = 4 * px; trace(this.water!, i, true); ctx.fill("evenodd"); ctx.stroke(); });
    each(this.roads, (i) => { ctx.lineWidth = (this.roads!.w[i] / 10 + 1.5) * px; trace(this.roads!, i, false); ctx.stroke(); });
    each(this.buildings, (i) => { if (this.buildings!.base.has(i)) return; ctx.lineWidth = 5 * px; trace(this.buildings!, i, true); ctx.fill(); ctx.stroke(); });
  }

  private canvas(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number) {
    const px = ctx.canvas.width / sizeM, high = ctx.canvas.height;
    const trace = (s: Shapes, i: number, closed: boolean, begin = true) => {
      if (begin) ctx.beginPath();
      for (let r = s.ring[i]; r < s.ring[i + 1]; r++) {
        for (let k = s.start[r]; k < s.start[r + 1]; k++) {
          const u = (s.x[k] - x) * px, v = high - (s.y[k] - y) * px;
          if (k === s.start[r]) ctx.moveTo(u, v); else ctx.lineTo(u, v);
        }
        if (closed) ctx.closePath();
      }
    };
    return { px, trace };
  }

  // ── Houses ───────────────────────────────────────────────────────────────
  /** Walls and roofs of the buildings in one tile, but for any that the survey or the map has standing on open track. */
  houses(tile: string, at: Place, ground: GroundAt, rails: Rails): { walls: THREE.BufferGeometry | null; roofs: THREE.BufferGeometry | null } {
    const least = new Map<number, number>();
    return this.build((this.byTile.get(tile) ?? []).filter((i) => {
      const floor = this.floorOver(i, rails);
      if (floor > -Infinity) least.set(i, floor);
      return floor < Infinity;
    }), at, ground, rails.near, least);
  }

  /** How high a building must begin to stand clear of what runs under it: Infinity on open track, -Infinity if there is nothing. */
  private floorOver(i: number, { all }: Rails): number {
    const b = this.buildings!, [x0, y0, x1, y1] = b.box.subarray(4 * i, 4 * i + 4);
    if (b.base.has(i)) return -Infinity;
    let floor = -Infinity;
    for (const t of all) {
      if (t.x < x0 - 1.7 || t.x > x1 + 1.7 || t.y < y0 - 1.7 || t.y > y1 + 1.7) continue;
      let within = false, least = Infinity;
      for (let k = b.start[i], j = b.start[i + 1] - 1; k < b.start[i + 1]; j = k++) {
        const ax = b.x[j], ay = b.y[j], dx = b.x[k] - ax, dy = b.y[k] - ay, f = Math.max(0, Math.min(1, ((t.x - ax) * dx + (t.y - ay) * dy) / (dx * dx + dy * dy || 1)));
        if ((b.y[k] > t.y) !== (ay > t.y) && t.x < (dx * (t.y - ay)) / dy + ax) within = !within;
        least = Math.min(least, Math.hypot(ax + f * dx - t.x, ay + f * dy - t.y));
      }
      if (within || least < 1.7) floor = Math.max(floor, t.open ? Infinity : t.z + OVER_M);
    }
    return floor;
  }

  /** Every building of the square but the smallest, as seen from afar. */
  town(at: Place, ground: GroundAt): { walls: THREE.BufferGeometry | null; roofs: THREE.BufferGeometry | null } {
    const b = this.buildings;
    return b ? this.build(Array.from({ length: count(b) }, (_, i) => i).filter((i) => !b.base.has(i) && (b.box[4 * i + 2] - b.box[4 * i]) * (b.box[4 * i + 3] - b.box[4 * i + 1]) > 90), at, ground, null) : { walls: null, roofs: null };
  }

  private build(which: number[], at: Place, ground: GroundAt, near: ((x: number, y: number) => boolean) | null, least?: Map<number, number>) {
    const b = this.buildings!, wall = { pos: [] as number[], nor: [] as number[], uv: [] as number[], col: [] as number[], index: [] as number[] }, roof = { pos: [] as number[], nor: [] as number[], col: [] as number[], index: [] as number[] };
    const names = this.kinds.buildingKinds;
    for (const i of which) {
      const pts: THREE.Vector2[] = [];
      for (let k = b.start[i]; k < b.start[i + 1]; k++) pts.push(new THREE.Vector2(b.x[k] - at.x, b.y[k] - at.y));
      if (pts.length < 3) continue;
      if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
      const kind = names[b.kind[i]], c = middleOf(pts), middle = ground(c.x + at.x, c.y + at.y), heights = near ? pts.map((v) => ground(v.x + at.x, v.y + at.y)) : [middle];
      const lifted = b.base.get(i), low = Math.min(...heights), high = Math.max(...heights), h = b.h[i] / 10, thin = kind === "canopy" || kind === "roof";
      // Uphill a house is lower than it is in the middle, but not buried.
      const top = (lifted !== undefined ? lifted + Math.max(0.3, h) : thin ? Math.max(middle + h, high + 2.4) : Math.max(middle + h, high + LEAST_M, (least?.get(i) ?? -Infinity) + 1)) - at.z;
      const base = lifted !== undefined ? lifted - at.z : thin ? top - 0.4 : Math.max(low - 0.5, least?.get(i) ?? -Infinity) - at.z;
      const seed = Math.abs(i * 7 + Math.round(b.x[b.start[i]])) % 97, area = Math.abs(THREE.ShapeUtils.area(pts)), works = kind === "works" || kind === "shed" || kind === "greenhouse";
      const paint = works || thin ? METAL : PLASTER[seed % PLASTER.length];
      pts.forEach((v, k) => {
        const w = pts[(k + 1) % pts.length], l = v.distanceTo(w), nx = (w.y - v.y) / l, ny = -(w.x - v.x) / l;
        if (l < 0.05) return;
        const first = wall.pos.length / 3;
        wall.pos.push(v.x, base, -v.y, w.x, base, -w.y, w.x, top, -w.y, v.x, top, -v.y);
        // Whole windows only: a wall too short for one, or a mere roof, shows plain plaster.
        const n = thin || works || l < 2.5 ? 0 : Math.max(1, Math.round(l / WINDOW_M)) / 4, floors = Math.max(1, Math.round((top - base) / FLOOR_M)) / 4, shift = (seed % 4) / 4;
        for (const [u, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { wall.uv.push(n ? shift + u * n : 0.02, n ? t * floors : 0.3); wall.nor.push(nx, 0, -ny); wall.col.push(paint.r, paint.g, paint.b); }
        wall.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
      });
      const pitched = !thin && !works && area < 260, cap = pitched ? TILED[seed % 3] : works || thin ? METAL : FLAT;
      if (pitched && pts.length === 4) hip(pts, top, cap); else {
        const first = roof.pos.length / 3;
        for (const v of pts) { roof.pos.push(v.x, top, -v.y); roof.nor.push(0, 1, 0); roof.col.push(cap.r, cap.g, cap.b); }
        for (const [p, q, r] of THREE.ShapeUtils.triangulateShape(pts, [])) roof.index.push(first + p, first + q, first + r);
      }
      if (near && thin) for (const v of pts) this.post(wall, v, low - at.z, base, pts, (x, y) => near(x + at.x, y + at.y));
    }
    return { walls: wall.index.length ? buffer(wall) : null, roofs: roof.index.length ? buffer(roof) : null };

    /** Four slopes up from a four-cornered house to a ridge along its longer side. */
    function hip(p: THREE.Vector2[], top: number, c: THREE.Color) {
      const long = p[0].distanceTo(p[1]) + p[2].distanceTo(p[3]) >= p[1].distanceTo(p[2]) + p[3].distanceTo(p[0]) ? 0 : 1, q = [0, 1, 2, 3].map((i) => p[(i + long) % 4]);
      const wide = Math.min(q[1].distanceTo(q[2]), q[3].distanceTo(q[0])), length = Math.min(q[0].distanceTo(q[1]), q[2].distanceTo(q[3])), rise = 0.2 * wide;
      const middle = (a: THREE.Vector2, b: THREE.Vector2) => a.clone().add(b).multiplyScalar(0.5), west = middle(q[3], q[0]), east = middle(q[1], q[2]), f = Math.min(0.5, (0.5 * wide) / Math.max(length, 0.1));
      const r0 = west.clone().lerp(east, f), r1 = east.clone().lerp(west, f);
      const face = (...v: [THREE.Vector2, number][]) => {
        const at = v.map(([w, z]) => new THREE.Vector3(w.x, z, -w.y)), n = at[1].clone().sub(at[0]).cross(at[2].clone().sub(at[0])).normalize(), first = roof.pos.length / 3;
        for (const w of at) { roof.pos.push(w.x, w.y, w.z); roof.nor.push(n.x, n.y, n.z); roof.col.push(c.r, c.g, c.b); }
        for (let i = 1; i + 1 < at.length; i++) roof.index.push(first, first + i, first + i + 1);
      };
      face([q[0], top], [q[1], top], [r1, top + rise], [r0, top + rise]);
      face([q[1], top], [q[2], top], [r1, top + rise]);
      face([q[2], top], [q[3], top], [r0, top + rise], [r1, top + rise]);
      face([q[3], top], [q[0], top], [r0, top + rise]);
    }
  }

  /** A post under a roof's corner, a little in from it, and further in if that is on a track. */
  private post(wall: { pos: number[]; nor: number[]; uv: number[]; col: number[]; index: number[] }, v: THREE.Vector2, low: number, high: number, all: THREE.Vector2[], onTrack: (x: number, y: number) => boolean): void {
    const middle = all.reduce((a, b) => a.add(b), new THREE.Vector2()).divideScalar(all.length), R = 0.09;
    const p = [0.6, 2, 3.5].map((m) => v.clone().lerp(middle, Math.min(0.6, m / Math.max(0.6, v.distanceTo(middle))))).find((q) => !onTrack(q.x, q.y));
    if (!p || high - low < 1) return;
    [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([nx, ny]) => {
      const first = wall.pos.length / 3, [ax, ay, bx, by] = [p.x + (nx + ny) * R, p.y + (ny - nx) * R, p.x + (nx - ny) * R, p.y + (ny + nx) * R];
      wall.pos.push(ax, low, -ay, bx, low, -by, bx, high, -by, ax, high, -ay);
      for (let k = 0; k < 4; k++) { wall.nor.push(nx, 0, -ny); wall.uv.push(0.02, 0.3); wall.col.push(METAL.r, METAL.g, METAL.b); }
      wall.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    });
  }

  // ── What grows ───────────────────────────────────────────────────────────
  /** Every plant in a tile, by species, as x, y, z, heading and height for each. `raster` is what `mark` drew; `far` how far a place is from the track. */
  plants(x: number, y: number, sizeM: number, at: Place, ground: GroundAt, raster: Uint8ClampedArray, far: (x: number, y: number) => number): Map<Species, number[]> {
    const out = new Map<Species, number[]>(), rnd = mulberry(Math.round(x) * 31 + Math.round(y));
    const put = (species: Species, px: number, py: number, h: number) => {
      let list = out.get(species);
      if (!list) out.set(species, list = []);
      list.push(px - at.x, ground(px, py) - at.z - 0.1, -(py - at.y), rnd() * Math.PI, h);
    };
    const kindAt = (px: number, py: number) => raster[4 * (Math.min(RASTER - 1, Math.floor((1 - (py - y) / sizeM) * RASTER)) * RASTER + Math.min(RASTER - 1, Math.floor(((px - x) / sizeM) * RASTER)))];
    const kinds = new Set<number>();
    for (let i = 0; i < raster.length; i += 4) kinds.add(raster[i]);
    for (const k of kinds) {
      const name = this.kinds.coverKinds[k - 1], plant = PLANTS[name];
      if (!plant) continue;
      const step = Math.sqrt(plant.each), n = Math.floor(sizeM / step), leaf = name === "wood" ? this.leafNear(x, y, sizeM, k - 1) : "leafy";
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const loose = name === "vineyard" ? 0.2 : name === "orchard" ? 0.3 : 1, px = x + (c + 0.5 + (rnd() - 0.5) * loose) * step, py = y + (r + 0.5 + (rnd() - 0.5) * loose) * step;
        if (kindAt(px, py) !== k) continue;
        const d = far(px, py);
        // Further off fewer stand for many: a wood is seen by its edge and its top.
        if (d < 9 || d > plant.reach || (d > 160 && rnd() > (name === "wood" ? 0.42 : 0.5))) continue;
        const grown = d > 160 && name === "wood" ? 1.25 : 1, clear = d < 16 ? 0.6 : 1;
        put(plant.species === "leafy" ? leaf : plant.species, px, py, (plant.high + rnd() * plant.more) * grown * clear);
      }
    }
    const t = this.trees, tall = this.kinds.leafKinds;
    /** Trees by the track are kept cut back from it. */
    const single = (species: Species, px: number, py: number, h: number) => { const d = far(px, py); if (d > 5) put(species, px, py, Math.min(h, 1.1 * d)); };
    if (t) for (let i = 0; i < t.h.length; i++) if (t.x[i] >= x && t.x[i] < x + sizeM && t.y[i] >= y && t.y[i] < y + sizeM) single(LEAF[tall[t.leaf[i]]] ?? "leafy", t.x[i], t.y[i], t.h[i] / 10);
    const r = this.rows;
    if (r) for (let i = 0; i < count(r); i++) {
      if (!meets(r, i, x, y, x + sizeM, y + sizeM)) continue;
      walk(r, i, ROW_APART_M, (px, py) => { if (px >= x && px < x + sizeM && py >= y && py < y + sizeM) single(LEAF[tall[r.leaf[i]]] ?? "leafy", px, py, (r.h[i] / 10) * (0.8 + 0.4 * rnd())); });
    }
    return out;
  }

  private leafNear(x: number, y: number, sizeM: number, kind: number): Species {
    const c = this.cover;
    if (c?.leaf) for (let i = 0; i < count(c); i++) if (c.kind[i] === kind && meets(c, i, x, y, x + sizeM, y + sizeM)) { const s = LEAF[this.kinds.leafKinds[c.leaf[i]]]; if (s) return s; }
    return "leafy";
  }

  // ── Built across the land ────────────────────────────────────────────────
  /** Road bridges whose first corner is in a tile, and the walls in it. */
  spans(x: number, y: number, sizeM: number, at: Place, ground: GroundAt, rails: Rails): THREE.BufferGeometry | null {
    const deck = new Ribbon(at), here = (px: number, py: number) => px >= x && px < x + sizeM && py >= y && py < y + sizeM, g = this.bridges, w = this.walls;
    let any = false;
    if (g) for (let i = 0; i < count(g); i++) {
      const [a, b] = [g.start[i], g.start[i + 1]];
      if (!here(g.x[a], g.y[a])) continue;
      const h = g.w[i] / 20;
      const box: Section = [[-h - 0.4, -1.1], [-h - 0.4, 1], [-h - 0.15, 1], [-h - 0.15, 0], [h + 0.15, 0], [h + 0.15, 1], [h + 0.4, 1], [h + 0.4, -1.1], [-h - 0.4, -1.1]];
      let p: number[] = [], z: number[] = [];
      const lay = () => { if (z.length > 1) { deck.lay(p, z, box); any = true; } p = []; z = []; };
      for (let k = a; k < b; k++) {
        const n = k > a ? Math.max(1, Math.ceil(Math.hypot(g.x[k] - g.x[k - 1], g.y[k] - g.y[k - 1]) / 4)) : 1;
        for (let j = 1; j <= n; j++) {
          const f = k > a ? j / n : 0, from = Math.max(a, k - 1), px = g.x[from] + f * (g.x[k] - g.x[from]), py = g.y[from] + f * (g.y[k] - g.y[from]), pz = g.z[from] + f * (g.z[k] - g.z[from]);
          // Some come down between the tracks as the map has it, and through a train.
          if (rails.inTheWay(px, py, pz - 1.1, pz + 1)) lay(); else { p.push(px, py); z.push(pz); }
        }
      }
      lay();
    }
    if (w) for (let i = 0; i < count(w); i++) {
      if (!here(w.x[w.start[i]], w.y[w.start[i]])) continue;
      const h = w.h[i] / 10, lay = () => { if (z.length > 1) { deck.lay(p, z, [[-0.12, -1.5], [-0.12, h], [0.12, h], [0.12, -1.5]]); any = true; } p = []; z = []; };
      let p: number[] = [], z: number[] = [];
      walk(w, i, 4, (px, py) => {
        const level = ground(px, py);
        // At the edge of a cutting the ground's height jumps, and a wall there would hang across it.
        if (rails.near(px, py) || (z.length && Math.abs(level - z[z.length - 1]) > 2.5)) lay();
        if (!rails.near(px, py)) { p.push(px, py); z.push(level); }
      });
      lay();
    }
    return any ? deck.geometry(4) : null;
  }

  /** The surface of every river, lake and reservoir in the square. The sea is one sheet, drawn once. */
  waters(at: Place): THREE.BufferGeometry | null {
    const w = this.water, d = { pos: [] as number[], nor: [] as number[], index: [] as number[] };
    if (w) for (let i = 0; i < count(w); i++) {
      if (w.sea.has(i)) continue;
      const rings = Array.from({ length: w.ring[i + 1] - w.ring[i] }, (_, r) => {
        const pts: THREE.Vector2[] = [];
        for (let k = w.start[w.ring[i] + r]; k < w.start[w.ring[i] + r + 1]; k++) pts.push(new THREE.Vector2(w.x[k] - at.x, w.y[k] - at.y));
        return pts;
      });
      const first = d.pos.length / 3;
      for (const v of rings.flat()) { d.pos.push(v.x, w.level[i] / 10 - at.z, -v.y); d.nor.push(0, 1, 0); }
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) d.index.push(first + a, first + b, first + c);
    }
    return d.index.length ? buffer(d) : null;
  }
}

/** The middle of an outline, by its area: where the scenery measures a building's height from. */
function middleOf(p: THREE.Vector2[]): THREE.Vector2 {
  let area = 0, x = 0, y = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], w = (a.x - p[0].x) * (b.y - p[0].y) - (b.x - p[0].x) * (a.y - p[0].y);
    area += w; x += w * (a.x + b.x - 2 * p[0].x); y += w * (a.y + b.y - 2 * p[0].y);
  });
  return Math.abs(area) < 0.01 ? p[0].clone() : new THREE.Vector2(p[0].x + x / (3 * area), p[0].y + y / (3 * area));
}

/** Places along a line, first and last included. */
function walk(s: Shapes, i: number, stepM: number, at: (x: number, y: number) => void): void {
  for (let k = s.start[i]; k + 1 < s.start[i + 1]; k++) {
    const n = Math.max(1, Math.ceil(Math.hypot(s.x[k + 1] - s.x[k], s.y[k + 1] - s.y[k]) / stepM));
    for (let j = k === s.start[i] ? 0 : 1; j <= n; j++) at(s.x[k] + ((s.x[k + 1] - s.x[k]) * j) / n, s.y[k] + ((s.y[k + 1] - s.y[k]) * j) / n);
  }
}

/** No two fields are quite the same colour, and one is always the same. */
function field(seed: number): string {
  const f = mulberry(Math.round(seed * 10))(), g = mulberry(Math.round(seed * 7))();
  return `hsl(${46 + f * 22} ${20 + g * 14}% ${38 + f * 12}%)`;
}

function mulberry(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
