// LAND THINGS — what stands and grows on the land in one square: houses, woods,
// fields, roads, road bridges, walls and water, as tools/scenery.py found them.
//
// Where they are is real. What they look like is generic, and where the scenery says
// that a height or width is a guess, so is what is drawn here. GUESSED besides: colours,
// and how thick plants stand. What a building looks like is houses.ts's.
//
// For a worker: geometry and pixels, no meshes.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { unstep } from "../content/packed.ts";
import { BED_M } from "./alignment.ts";
import { Growth } from "./growth.ts";
import { Houses, onPosts, Umbrellas } from "./houses.ts";
import { SQUARE_PARTS } from "./land.ts";
import { USE_LIST, USES } from "./land-use.ts";
import { fieldAt, fieldColour, landColour, PLOT_M, plotColour, sownIn } from "./season.ts";
import { REACH_M, Shore } from "./shores.ts";
import { inside as within } from "./platform-forms.ts";
import { masses, roomUnder } from "./bridges.ts";
import { bankAt, build, planOf, rampTo } from "./road-bridges.ts";
import { RoadMesh } from "./roads.ts";
import { Walls } from "./walls.ts";

import type { Scenery, SceneryGround, SceneryThings } from "../../schemas/types.js";
import type { Below } from "./bridges.ts";
import type { Grown } from "./growth.ts";
import type { House, Stand } from "./houses.ts";
import type { LandUse, Use } from "./land-use.ts";
import type { Gates } from "./level-crossings.ts";
import type { Place } from "./ribbon.ts";
import type { Ramp, RoadLine } from "./road-bridges.ts";
import type { RoadNet, Way } from "./roads.ts";
import type { Season } from "./season.ts";
import type { WallKind } from "./walls.ts";
import type { Board } from "./world-parts.ts";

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

const ROW_APART_M = 8;
/** Reeds stand in patches this long, along so much of the edge of a river or a lake without a tide, and are seen from so far (m). GUESSED. */
const REEDS_M = 17, REEDY = 0.34, REEDS_SEEN_M = 140;

const PAVED = "#a09a8e", EARTH = "#8f8268", SHORE = "#7f7860", ROAD_FAR = "rgba(120, 118, 112, 0.6)";
const PATHS = new Set(["footway", "steps", "path"]), MAIN = new Set(["motorway", "trunk", "primary", "secondary"]);
/** Houses with so many others near stand in a street, on paving; and a place with so many within some hundred metres is in a town. */
const STREET = 10, TOWN = 60, TOWN_M = 250;
/** How wide a quay is, behind its wall, and the colours of both. */
const QUAY_M = 4, QUAY_IN_M = QUAY_M + 2, QUAY_WALL = [0.23, 0.22, 0.2] as const, QUAY_TOP = [0.72, 0.7, 0.66] as const;
/**
 * Rows of vines keep level: from one to the next the ground climbs by one of these heights (m), so that
 * they are 2 to 3 m apart on any slope. The first is for level ground, where they run straight.
 * GUESSED, as is that they do: the map has the vineyards but not their rows.
 */
export const RISES = [0, 0.18, 0.3, 0.5, 0.8, 1.3, 2.1], VINES_APART_M = 2.5, WIDEST_M = 5;
/** Bars stand in the railings of bridges this near the track; roads climb to one from no further off than this; and banks are looked up by cells of so many metres. */
const UNDER_M = 6.5, DECK_REACH_M = 5.8, HUNG_RAMP_M = 500, FINE_M = 90, LONGEST_RAMP_M = 160, RAMPS_IN_M = 100;
/** The map can have a road so much nearer to a track than it is laid (m). */
const MOVED_M = 7;
/** What `marks` says of a place: how far inside the edge of a road it is, up to this (m) either way. */
export const EDGE_M = 2.4;
/** Metres from the middle of a track that marks tell. */
export const BY_TRACK_M = 16;
/** What the raster of a tile says of a place, besides the kinds of cover from 1 on. */
export const BARE = 200, RASTER = 256;

/** How much a kind of water is stirred: a river, one with a tide, and the sea. A river this low has a tide (dm above the sea). */
export const STIR = { river: 0.22, tidal: 0.55, sea: 1 };
const TIDAL_DM = 25;
/** Of a house that must show above the ground on its uphill side, and the thickness of a roof on posts. */
const LEAST_M = 1.5, SHEET_M = 0.4;
/** From the rails of a tunnel to a building over it. */
const OVER_M = 7.5;

/** The track near a tile: every few metres of it, and what a place is near. */
export interface Rails {
  all: { x: number; y: number; z: number; open: boolean; deck: boolean }[];
  /** Whether a place is so near a track that nothing may stand there. */
  near(x: number, y: number): boolean;
  /** Whether something that stands there from one height to another would be hit by a train. */
  inTheWay(x: number, y: number, low: number, high: number): boolean;
  /** The highest the ground can be beside track with no tunnel over it: under the ballast of all there is, and rising from there as a cutting does. */
  ceiling(x: number, y: number): number;
  /** The lowest the ground can be for a track above it, that lies on it and on no bridge: a bank under it, or what a wall beside it holds. */
  floor(x: number, y: number): number;
  /** Metres to the nearest track out in the open, or Infinity where that is far. */
  apart(x: number, y: number): number;
  /** Where a wall holds up track above other track near a place: a point of it, the way it faces, and how high the ground is behind it (m above the sea). */
  step?(x: number, y: number): { x: number; y: number; nx: number; ny: number; z: number } | null;
  /** The top of a tunnel under a place (m above the sea); -Infinity where there is none. */
  roof?(x: number, y: number): number;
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

/** What is known of a platform: its corners and how high each is (m above the sea). */
export interface PlatformTop { outline: number[]; z: number[] }
/** Walls end this far from where a track goes into a tunnel. */
const BY_MOUTH_M = 12;
/** From the middle of a track to a balcony, at least. */
const STANDS_OUT_M = 3.2;
/** From the middle of a track to a column on a platform, at least. */
const COLUMN_M = 2.05;
/** Room under a roof over a platform. */
const HEADROOM_M = 2.9;
/** From the middle of open track to the corner of a house, at least: the map is a metre or two out at times. */
const HOUSE_M = 3.1;
/** How far, and which way, a corner of a house has to move to leave a train room. */
function outOfRoom(x: number, y: number, rails: Rails): THREE.Vector2 | null {
  const d = rails.apart(x, y);
  if (d >= HOUSE_M || d < 0.5) return null;
  const e = 0.3, way = new THREE.Vector2(rails.apart(x + e, y) - rails.apart(x - e, y), rails.apart(x, y + e) - rails.apart(x, y - e));
  return way.lengthSq() > 1e-6 ? way.setLength(HOUSE_M - d) : null;
}
/** Land that a wall holds back is this far from level on either side of it (m). */
const SLOPES_M = 2.2;
/** Metres from a place to an outline. */
const edgeAway = (x: number, y: number, p: number[]) => { let least = Infinity; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], f = Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1))); least = Math.min(least, Math.hypot(p[i] + f * dx - x, p[i + 1] + f * dy - y)); } return least; };

export class SquareThings {
  private readonly kinds: Scenery;
  private readonly x0: number;
  private readonly y0: number;
  private readonly tileM: number;
  private readonly buildings: (Shapes & { h: number[]; kind: number[]; base: Map<number, number> }) | null;
  private readonly byTile = new Map<string, number[]>();
  /** Stations by their building: of several of one name, the largest. */
  private readonly named = new Map<number, string>();
  /** Whether each building stands in a street, and the rise from row to row of each vineyard asked for. */
  private readonly inStreet: Uint8Array;
  private inTown: (x: number, y: number) => boolean = () => false;
  private readonly rises = new Map<number, number>();
  /** Undersides of the roofs over platforms (m above the sea), high enough to stand under. */
  private readonly raised = new Map<number, number>();
  /** Canopies of concrete. */
  private readonly concrete = new Set<number>();
  private readonly trees: { x: Float64Array; y: Float64Array; h: number[]; leaf: number[] } | null;
  private readonly rows: (Shapes & { h: number[]; leaf: number[] }) | null;
  private readonly cover: (Shapes & { kind: number[]; seen: Set<number> }) | null;
  private readonly use: LandUse | null;
  private readonly roads: (Shapes & { w: number[]; kind: number[] }) | null;
  private bridges: (Shapes & { w: number[]; kind: number[]; z: Float64Array }) | null;
  /** Bridges from this one on begin at the end of another that is not among them. */
  private goesOn = Infinity;
  private readonly walls: (Shapes & { h: number[]; kind: number[] }) | null;
  /** The roads near track, which are laid and not painted. */
  near: RoadNet | null = null;
  private readonly water: (Shapes & { level: number[]; sea: Set<number> }) | null;

  constructor(kinds: Scenery, id: string, ground: SceneryGround | null, things: SceneryThings | null, tileM: number, use: LandUse | null = null) {
    [this.x0, this.y0] = id.split("_").map((v) => Number(v) * kinds.cellM);
    this.kinds = kinds; this.tileM = tileM; this.use = use;
    const { x0, y0 } = this, t = things ?? { id };
    this.buildings = t.buildings ? { ...shapes(t.buildings, x0, y0), h: t.buildings.h, kind: t.buildings.kind, base: new Map((t.buildings.base ?? []).map(([i, z]) => [i, z / 10])) } : null;
    this.trees = t.trees ? { x: unstep(t.trees.x).map((v) => v + x0), y: unstep(t.trees.y).map((v) => v + y0), h: t.trees.h, leaf: t.trees.leaf } : null;
    this.rows = t.rows ? { ...shapes(t.rows, x0, y0), h: t.rows.h, leaf: t.rows.leaf } : null;
    this.cover = t.cover ? { ...shapes(t.cover, x0, y0), kind: t.cover.kind, seen: new Set(t.cover.satellite) } : null;
    this.roads = t.roads ? { ...shapes(t.roads, x0, y0), w: t.roads.w, kind: t.roads.kind } : null;
    this.bridges = t.bridges ? { ...shapes(t.bridges, x0, y0), w: t.bridges.w, kind: t.bridges.kind, z: unstep(t.bridges.z) } : null;
    this.walls = t.walls ? { ...shapes(t.walls, x0, y0), h: t.walls.h, kind: t.walls.kind } : null;
    this.water = ground?.water ? { ...shapes(ground.water, x0, y0), level: ground.water.level, sea: new Set(ground.water.sea) } : null;
    const b = this.buildings;
    if (b) for (let i = 0; i < count(b); i++) {
      // One that reaches over the square's edge belongs to a tile of the square that has it.
      const [u, v] = [b.x[b.start[i]] - x0, b.y[b.start[i]] - y0].map((m) => Math.max(0, Math.min(kinds.cellM - 0.01, m))), key = this.tileOf(x0 + u, y0 + v), list = this.byTile.get(key);
      if (list) list.push(i); else this.byTile.set(key, [i]);
    }
    const largest = new Map<number, number>(), size = (i: number) => (b!.box[4 * i + 2] - b!.box[4 * i]) * (b!.box[4 * i + 3] - b!.box[4 * i + 1]);
    for (const [i, name] of t.buildings?.name ?? []) { const now = largest.get(name); if (now === undefined || size(i) > size(now)) largest.set(name, i); }
    for (const [name, i] of largest) this.named.set(i, t.names![name]);
    this.inStreet = new Uint8Array(b ? count(b) : 0);
    if (b) {
      const near = this.crowd(50), wide = this.crowd(TOWN_M);
      for (let i = 0; i < count(b); i++) this.inStreet[i] = Number(near(b.box[4 * i], b.box[4 * i + 1]) > STREET);
      this.inTown = (x, y) => wide(x, y) > TOWN;
    }
  }

  /** Counts the buildings in the cell of this size that a place is in, and in the eight around it. */
  private crowd(cellM: number): (x: number, y: number) => number {
    const b = this.buildings!, cells = new Map<number, number>(), key = (x: number, y: number, a = 0, c = 0) => (Math.floor(x / cellM) + a) * 1e6 + Math.floor(y / cellM) + c;
    for (let i = 0; i < count(b); i++) { const k = key(b.box[4 * i], b.box[4 * i + 1]); cells.set(k, (cells.get(k) ?? 0) + 1); }
    return (x, y) => { let n = 0; for (const a of [-1, 0, 1]) for (const c of [-1, 0, 1]) n += cells.get(key(x, y, a, c)) ?? 0; return n; };
  }

  private tileOf(x: number, y: number): string { return `${Math.floor(x / this.tileM)}_${Math.floor(y / this.tileM)}`; }

  // ── On the map ───────────────────────────────────────────────────────────
  /** Draws the land's colours on a canvas that covers `sizeM` from a south-west corner. Roads and rows of vines are `marks`'s. */
  paint(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number, far: boolean, season: Season): void {
    const { px, trace, outline } = this.canvas(ctx, x, y, sizeM), c = this.cover;
    // What the map has lies over what the land-use map says, and that over what a satellite saw.
    for (const seen of [true, false]) {
      if (c) for (let i = 0; i < count(c); i++) {
        if (c.seen.has(i) !== seen || !meets(c, i, x, y, x + sizeM, y + sizeM)) continue;
        const kind = this.kinds.coverKinds[c.kind[i]], [u, v] = [(c.box[4 * i] + c.box[4 * i + 2]) / 2, (c.box[4 * i + 1] + c.box[4 * i + 3]) / 2];
        ctx.fillStyle = kind === "farmland" ? fieldColour(c.box[4 * i] + c.box[4 * i + 1], season, u, v) : landColour(kind, season, u, v);
        trace(c, i, true);
        ctx.fill("evenodd");
      }
      if (seen) { ctx.fillStyle = landColour("rock", season, x, y); this.moles(ctx, x, y, sizeM); }
      if (seen) this.uses(x, y, sizeM, far, ctx, (use, u, v) => (!far ? landColour(USES[use], season, u, v) : FIELDS.has(use) ? fieldColour(fieldAt(u, v).seed, season, u, v) : use === "v" ? plotColour(season, u, v) : landColour(USES[use], season, u, v)));
      if (seen && !far) {
        this.fields(ctx, x, y, sizeM, season);
        this.blocks(ctx, x, y, sizeM, null, (_, u, v) => this.uses(x, y, sizeM, false, ctx, (use) => (use === "v" ? plotColour(season, u, v) : null)));
      }
    }
    ctx.lineJoin = "round";
    // The foot of a bank, wet and trodden.
    const w = this.water;
    if (w && !far) { ctx.strokeStyle = SHORE; ctx.lineWidth = 5 * px; for (let i = 0; i < count(w); i++) if (meets(w, i, x - 10, y - 10, x + sizeM + 10, y + sizeM + 10)) { trace(w, i, true); ctx.stroke(); } }
    // Towns pave the ground around their houses. The map says little about it.
    const b = this.buildings;
    if (b) for (const street of [false, true]) {
      ctx.strokeStyle = ctx.fillStyle = street ? PAVED : EARTH;
      ctx.lineWidth = Math.max(far && street ? 1 : 0, (street ? 9 : 2.5) * px);
      // Chrome goes through all of a path again for each outline begun in it, so every house has one of its own first.
      const all = new Path2D();
      for (let i = 0; i < count(b); i++) if (!b.base.has(i) && this.inStreet[i] === Number(street) && meets(b, i, x - 10, y - 10, x + sizeM + 10, y + sizeM + 10)) { const one = new Path2D(); outline(one, b, i, true); all.addPath(one); }
      ctx.stroke(all); ctx.fill(all);
    }
    // From afar the marks are not there to show a road.
    const r = this.roads;
    if (r && far) { ctx.strokeStyle = ROAD_FAR; for (let i = 0; i < count(r); i++) if (MAIN.has(this.kinds.roadKinds[r.kind[i]])) { ctx.lineWidth = Math.max(0.6, (r.w[i] / 10) * px); trace(r, i, false); ctx.stroke(); } }
  }

  /** Fills narrow land with the sea on both sides, where neither map says what it is: a pier or a breakwater. ASSUMED. */
  private moles(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number): void {
    const px = ctx.canvas.width / sizeM, high = ctx.canvas.height, c = this.cover;
    this.narrow ??= this.water ? narrowLand(this.water, (i) => this.water!.sea.has(i) || this.water!.level[i] <= 3, this.x0, this.y0, this.kinds.cellM) : [];
    ctx.beginPath();
    for (const q of this.narrow) {
      const u = (q[0] + q[4]) / 2, v = (q[1] + q[5]) / 2;
      if (u < x - MOLE_M || v < y - MOLE_M || u > x + sizeM + MOLE_M || v > y + sizeM + MOLE_M || this.use?.at(u, v)) continue;
      let mapped = false;
      if (c) for (let i = 0; i < count(c) && !mapped; i++) mapped = meets(c, i, u, v, u, v) && !c.seen.has(i) && holds(c, i, u, v);
      if (mapped) continue;
      for (let i = 0; i < 8; i += 2) ctx[i ? "lineTo" : "moveTo"]((q[i] - x) * px, high - (q[i + 1] - y) * px);
      ctx.closePath();
    }
    ctx.fill();
  }
  private narrow: number[][] | null = null;

  /** Fills each kind of the land-use map, which is told where it is; as rounded outlines, or from afar cell by cell. */
  private uses(x: number, y: number, sizeM: number, far: boolean, ctx: OffscreenCanvasRenderingContext2D, colour: (use: Use, x: number, y: number) => string | null): void {
    const { use } = this, px = ctx.canvas.width / sizeM, high = ctx.canvas.height;
    if (!use) return;
    if (far) {
      const m = use.cellM;
      for (let v = y; v < y + sizeM; v += m) for (let u = x, from = x, kind = use.at(x + m / 2, v + m / 2); u <= x + sizeM; u += m) {
        const next = u < x + sizeM ? use.at(u + m / 2, v + m / 2) : -1;
        // Fields and plots of vines are told apart from each other.
        if (next === kind && !(PLOTTED.has(USE_LIST[kind - 1]) && (u - x) % PLOT_M === 0)) continue;
        const fill = kind ? colour(USE_LIST[kind - 1], u, v) : null;
        if (fill) { ctx.fillStyle = fill; ctx.fillRect((from - x) * px, high - (v + m - y) * px, (u - from) * px + 0.3, m * px + 0.3); }
        from = u; kind = next;
      }
      return;
    }
    for (const [kind, rings] of use.outlines(x, y, sizeM)) {
      const fill = colour(kind, x, y);
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.beginPath();
      for (const p of rings) { for (let i = 0; i < p.length; i += 2) ctx[i ? "lineTo" : "moveTo"]((p[i] - x) * px, high - (p[i + 1] - y) * px); ctx.closePath(); }
      ctx.fill("evenodd");
    }
  }

  /** The fields of a part of the land that the land-use map only has as fields. */
  private fields(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number, season: Season): void {
    const rings = [...this.use?.outlines(x, y, sizeM) ?? []].flatMap(([use, r]) => (FIELDS.has(use) ? r : [])), px = ctx.canvas.width / sizeM, high = ctx.canvas.height;
    if (!rings.length) return;
    const n = 256, own = new OffscreenCanvas(n, n), on = own.getContext("2d")!, image = on.createImageData(n, n), known = new Map<number, number[]>();
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const u = x + ((c + 0.5) * sizeM) / n, v = y + (1 - (r + 0.5) / n) * sizeM, { seed } = fieldAt(u, v);
      let colour = known.get(seed);
      if (!colour) known.set(seed, colour = fieldColour(seed, season, u, v).match(/\d+/g)!.map(Number));
      image.data.set([colour[0], colour[1], colour[2], 255], 4 * (r * n + c));
    }
    on.putImageData(image, 0, 0);
    ctx.save();
    ctx.beginPath();
    for (const p of rings) { for (let i = 0; i < p.length; i += 2) ctx[i ? "lineTo" : "moveTo"]((p[i] - x) * px, high - (p[i + 1] - y) * px); ctx.closePath(); }
    ctx.clip("evenodd");
    ctx.drawImage(own, 0, 0, ctx.canvas.width, high);
    ctx.restore();
  }

  /** Does something for each block of a part of the land within its bounds: vineyards that only the land-use map has are planted block by block. */
  private blocks(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number, ground: GroundAt | null, draw: (rise: number, x: number, y: number) => void): void {
    const px = ctx.canvas.width / sizeM, high = ctx.canvas.height;
    if (!this.use) return;
    for (let v = y; v < y + sizeM; v += PLOT_M) for (let u = x; u < x + sizeM; u += PLOT_M) {
      let any = false;
      for (let a = 0; a <= PLOT_M && !any; a += this.use.cellM) for (let b = 0; b <= PLOT_M && !any; b += this.use.cellM) any = USE_LIST[this.use.at(u + a, v + b) - 1] === "v";
      if (!any) continue;
      const steep = [0.2, 0.5, 0.8].flatMap((f) => [0.2, 0.5, 0.8].map((g) => (ground ? climbs(u + f * PLOT_M, v + g * PLOT_M, ground) : 0))).sort((a, b) => a - b);
      ctx.save();
      ctx.beginPath(); ctx.rect((u - x) * px, high - (v + PLOT_M - y) * px, PLOT_M * px, PLOT_M * px); ctx.clip();
      draw(riseFor(steep[4]), u + PLOT_M / 2, v + PLOT_M / 2);
      ctx.restore();
    }
  }

  /**
   * Marks where the ground needs sharper lines than its picture has. Red: how far inside a road's edge, half of
   * it at the edge itself. Green: none for a path, half for a street, full for a main road. Blue: rows of vines, by `RISES`.
   */
  marks(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number, ground: GroundAt): void {
    const { px, trace } = this.canvas(ctx, x, y, sizeM), r = this.roads, c = this.cover, STEP = 0.4;
    ctx.globalCompositeOperation = "lighten";
    ctx.lineCap = ctx.lineJoin = "round";
    this.blocks(ctx, x, y, sizeM, ground, (rise) => this.uses(x, y, sizeM, false, ctx, (use) => (use === "v" ? `rgb(0,0,${40 + 30 * rise})` : null)));
    if (c) for (let i = 0; i < count(c); i++) if (this.kinds.coverKinds[c.kind[i]] === "vineyard" && meets(c, i, x, y, x + sizeM, y + sizeM)) {
      ctx.fillStyle = `rgb(0,0,${40 + 30 * this.rise(i, ground)})`;
      trace(c, i, true);
      ctx.fill("evenodd");
    }
    if (r) {
      const here = Array.from({ length: count(r) }, (_, i) => i).filter((i) => meets(r, i, x - 25, y - 25, x + sizeM + 25, y + sizeM + 25)), kind = (i: number) => this.kinds.roadKinds[r.kind[i]];
      for (const i of here) if (!PATHS.has(kind(i))) { ctx.strokeStyle = `rgb(0,${MAIN.has(kind(i)) ? 255 : 128},0)`; ctx.lineWidth = (r.w[i] / 10 + 2 * EDGE_M) * px; trace(r, i, false); ctx.stroke(); }
      for (let d = -EDGE_M + STEP / 2; d < EDGE_M; d += STEP) for (const i of here) {
        const wide = r.w[i] / 10 - 2 * d;
        if (wide <= 0) continue;
        ctx.strokeStyle = `rgb(${Math.round(127.5 * (1 + (d + STEP / 2) / EDGE_M))},0,0)`; ctx.lineWidth = wide * px; trace(r, i, false); ctx.stroke();
      }
    }
    // Near track they are laid, not always just where the map has them: what shows of the ground beside those is bare earth.
    const laid = this.near?.within(x - 25, y - 25, x + sizeM + 25, y + sizeM + 25) ?? [], stroke = (wideM: number, colour: string) => (w: Way) => { if (2 * w.half + wideM <= 0) return; ctx.strokeStyle = colour; ctx.lineWidth = (2 * w.half + wideM) * px; ctx.beginPath(); w.x.forEach((u, k) => { ctx[k ? "lineTo" : "moveTo"]((u - x) * px, ctx.canvas.height - (w.y[k] - y) * px); }); ctx.stroke(); };
    ctx.globalCompositeOperation = "source-over";
    laid.forEach(stroke(2 * EDGE_M + MOVED_M, "#000"));
    ctx.globalCompositeOperation = "lighten";
    laid.filter((w) => w.surface !== "earth" && w.surface !== "gravel").forEach(stroke(2 * EDGE_M, "rgb(0,255,0)"));
    for (let d = -EDGE_M + STEP / 2; d < EDGE_M; d += STEP) laid.forEach(stroke(-2 * d, `rgb(${Math.round(127.5 * (1 + (d + STEP / 2) / EDGE_M))},0,0)`));
    ctx.globalCompositeOperation = "source-over";
  }

  /** Which of `RISES` suits a vineyard, by how steep it is. */
  private rise(i: number, ground: GroundAt): number {
    let known = this.rises.get(i);
    if (known !== undefined) return known;
    const c = this.cover!, [from, to] = [c.start[c.ring[i]], c.start[c.ring[i] + 1]], every = Math.max(1, Math.floor((to - from) / 10)), [mx, my] = [(c.box[4 * i] + c.box[4 * i + 2]) / 2, (c.box[4 * i + 1] + c.box[4 * i + 3]) / 2];
    const steep: number[] = [];
    for (let k = from; k < to; k += every) for (const f of [0.15, 0.6]) steep.push(climbs(c.x[k] + f * (mx - c.x[k]), c.y[k] + f * (my - c.y[k]), ground));
    known = riseFor(steep.sort((a, b) => a - b)[steep.length >> 1]);
    this.rises.set(i, known);
    return known;
  }

  /** Marks on a small raster what each place is covered with, so that plants can be put there or kept away. Read it as its red channel; green is a vineyard's place in `RISES`, or what is in a field (`sownIn`). */
  mark(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number, ground: GroundAt, season: Season = "winter"): void {
    const { px, trace } = this.canvas(ctx, x, y, sizeM), red = (v: number, green = 0) => `rgb(${v},${green},${proof(v)})`;
    const each = (s: Shapes | null, draw: (i: number) => void) => { if (s) for (let i = 0; i < count(s); i++) if (meets(s, i, x - 20, y - 20, x + sizeM + 20, y + sizeM + 20)) draw(i); };
    each(this.cover, (i) => { const c = this.cover!, kind = this.kinds.coverKinds[c.kind[i]]; ctx.fillStyle = red(1 + c.kind[i], kind === "vineyard" ? this.rise(i, ground) : kind === "farmland" ? sownIn(c.box[4 * i] + c.box[4 * i + 1], season) : c.seen.has(i) ? 0 : MAPPED); trace(this.cover!, i, true); ctx.fill("evenodd"); });
    ctx.fillStyle = red(1 + this.kinds.coverKinds.indexOf("rock"), MAPPED);
    this.moles(ctx, x, y, sizeM);
    ctx.fillStyle = ctx.strokeStyle = red(BARE);
    each(this.water, (i) => { ctx.lineWidth = 4 * px; trace(this.water!, i, true); ctx.fill("evenodd"); ctx.stroke(); });
    each(this.roads, (i) => { ctx.lineWidth = (this.roads!.w[i] / 10 + 1.5) * px; trace(this.roads!, i, false); ctx.stroke(); });
    // Under a road bridge it is dry and dark, and no tree grows up through one.
    each(this.bridges, (i) => { ctx.lineWidth = (this.bridges!.w[i] / 10 + 3) * px; trace(this.bridges!, i, false); ctx.stroke(); });
    for (const w of this.near?.within(x - 20, y - 20, x + sizeM + 20, y + sizeM + 20) ?? []) { ctx.lineWidth = (2 * w.half + (w.sides ? 3.6 : 1.8)) * px; ctx.beginPath(); w.x.forEach((u, k) => { ctx[k ? "lineTo" : "moveTo"]((u - x) * px, ctx.canvas.height - (w.y[k] - y) * px); }); ctx.stroke(); }
    for (const l of this.near?.lots ?? []) if (l.box[0] < x + sizeM && l.box[2] > x && l.box[1] < y + sizeM && l.box[3] > y) { ctx.beginPath(); l.x.forEach((u, k) => { ctx[k ? "lineTo" : "moveTo"]((u - x) * px, ctx.canvas.height - (l.y[k] - y) * px); }); ctx.fill(); }
    each(this.buildings, (i) => { if (this.buildings!.base.has(i)) return; ctx.lineWidth = 5 * px; trace(this.buildings!, i, true); ctx.fill(); ctx.stroke(); });
  }

  /** The same for the land-use map: red is ten times a use's place in `USE_LIST`, and green a vineyard's in `RISES`. */
  markUse(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number, ground: GroundAt): void {
    const red = (use: Use, rise = 0) => { const k = USE_LIST.indexOf(use) + 1; return `rgb(${10 * k},${rise},${useProof(k)})`; };
    this.uses(x, y, sizeM, false, ctx, (use) => (use === "v" ? null : red(use)));
    this.blocks(ctx, x, y, sizeM, ground, (rise) => this.uses(x, y, sizeM, false, ctx, (use) => (use === "v" ? red(use, rise) : null)));
  }

  /** Adds what `markUse` drew to a raster that is settled: blue is the use, green the rise of vineyards on either map or what is in a field, and alpha whether the map itself has what it says. */
  static addUse(raster: Uint8ClampedArray, uses: Uint8ClampedArray, vineyard: number, farmland = 0, field: (pixel: number) => number = () => 0): void {
    for (let i = 0; i < raster.length; i += 4) {
      raster[i + 3] = Number(raster[i] === vineyard || raster[i] === farmland || raster[i + 1] === MAPPED);
      const k = uses[i] / 10, is = Number.isInteger(k) && uses[i + 2] === useProof(k);
      raster[i + 2] = is ? k : 0;
      if (raster[i] !== vineyard && raster[i] !== farmland) raster[i + 1] = !is ? 0 : FIELDS.has(USE_LIST[k - 1]) ? field(i / 4) : uses[i + 1];
    }
  }

  /** What the ground is at a pixel of the finished raster, by the names that `landColour` has for it, and what is in it if it is a field. */
  groundOf(raster: Uint8ClampedArray, i: number): { kind: string; field: number } {
    if (raster[i] === BARE) return { kind: "bare", field: 0 };
    const cover = this.kinds.coverKinds[raster[i] - 1], use = USE_LIST[raster[i + 2] - 1], field = raster[i + 1];
    if (use && !(cover && raster[i + 3])) return { kind: USES[use], field: FIELDS.has(use) ? field : 0 };
    return { kind: cover ?? "open", field: cover === "farmland" ? field : 0 };
  }

  /** Clears what `mark` drew of places on the edge between two kinds, which would read as a third. */
  static settle(raster: Uint8ClampedArray): void { for (let i = 0; i < raster.length; i += 4) if (raster[i + 2] !== proof(raster[i])) raster[i] = 0; }

  private canvas(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, sizeM: number) {
    const px = ctx.canvas.width / sizeM, high = ctx.canvas.height;
    const outline = (into: CanvasPath, s: Shapes, i: number, closed: boolean) => {
      for (let r = s.ring[i]; r < s.ring[i + 1]; r++) {
        for (let k = s.start[r]; k < s.start[r + 1]; k++) {
          const u = (s.x[k] - x) * px, v = high - (s.y[k] - y) * px;
          if (k === s.start[r]) into.moveTo(u, v); else into.lineTo(u, v);
        }
        if (closed) into.closePath();
      }
    };
    const trace = (s: Shapes, i: number, closed: boolean) => { ctx.beginPath(); outline(ctx, s, i, closed); };
    return { px, trace, outline };
  }

  // ── Houses ───────────────────────────────────────────────────────────────
  /** The buildings in one tile, but for any that the survey or the map has standing on open track. `close` is whether a place is near the path. */
  houses(tile: string, at: Place, ground: GroundAt, rails: Rails, close: (x: number, y: number) => boolean, platforms: PlatformTop[] = [], stone: House["stone"] = null): THREE.BufferGeometry | null {
    this.overPlatforms(platforms);
    const tops = platforms.map(({ outline: p, z }): Stand => ({ outline: Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector2(p[2 * i] - at.x, p[2 * i + 1] - at.y)), z: z.map((v) => v - at.z) }));
    const least = new Map<number, number>();
    return this.build((this.byTile.get(tile) ?? []).filter((i) => {
      if (this.isHung(i)) return false;
      const floor = this.floorOver(i, rails, ground);
      if (floor > -Infinity) least.set(i, floor);
      return floor < Infinity;
    }), at, ground, { near: rails.near, apart: rails.apart, close, tops, stone, off: (x, y) => outOfRoom(x, y, rails), within: (x, y, m) => rails.all.some((t) => Math.abs(t.x - x) < m && Math.abs(t.y - y) < m && Math.hypot(t.x - x, t.y - y) < m), line: (outline) => nearestTrack(outline, at, rails) }, least);
  }

  /** How high a building must begin to stand clear of what runs under it: Infinity on open track, -Infinity if there is nothing. */
  private floorOver(i: number, { all, roof }: Rails, ground: GroundAt): number {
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
    // A covered way that rises out of the ground carries what is over it, and leaves no room for what only reaches into it.
    if (roof && all.length) {
      let on = 0, n = 0, top = -Infinity;
      walk(b, i, 4, (x, y) => { const v = roof(x, y); n++; if (v > ground(x, y) + 0.3) { on++; top = Math.max(top, v); } });
      if (on) floor = Math.max(floor, on > 0.6 * n ? top : Infinity);
    }
    return floor;
  }

  /** Every building of the square but the smallest, as seen from afar. */
  town(at: Place, ground: GroundAt): THREE.BufferGeometry[] {
    const b = this.buildings, { x0, y0, kinds: { cellM } } = this, part = (v: number) => Math.max(0, Math.min(SQUARE_PARTS - 1, Math.floor((v / cellM) * SQUARE_PARTS)));
    if (!b) return [];
    const all = Array.from({ length: count(b) }, (_, i) => i).filter((i) => !b.base.has(i) && !this.isHung(i) && (b.box[4 * i + 2] - b.box[4 * i]) * (b.box[4 * i + 3] - b.box[4 * i + 1]) > 90);
    return [...Map.groupBy(all, (i) => part(b.box[4 * i] - x0) * SQUARE_PARTS + part(b.box[4 * i + 1] - y0)).values()].map((some) => this.build(some, at, ground, null)).filter((g) => g !== null);
  }

  private build(which: number[], at: Place, ground: GroundAt, seen: { near(x: number, y: number): boolean; apart(x: number, y: number): number; close(x: number, y: number): boolean; tops: Stand[]; off(x: number, y: number): THREE.Vector2 | null; within(x: number, y: number, m: number): boolean; stone: House["stone"]; line(outline: THREE.Vector2[]): THREE.Vector2 | null } | null, least?: Map<number, number>): THREE.BufferGeometry | null {
    const out = new Houses(), here = (x: number, y: number) => ground(x + at.x, y + at.y) - at.z;
    for (const i of which) {
      const it = this.stand(i, at, here, seen, least?.get(i));
      if (!it) continue;
      if (seen) Object.assign(it, { line: seen.line(it.outline), tight: (x: number, y: number) => seen.apart(x + at.x, y + at.y) < STANDS_OUT_M, deep: (x: number, y: number) => seen.within(x + at.x, y + at.y, DEEP_M), stone: seen.stone, town: this.inTown(this.buildings!.x[this.buildings!.start[i]], this.buildings!.y[this.buildings!.start[i]]) });
      out.add(it);
      if (seen && (it.lifted || onPosts(it))) out.posts(it, here, seen.tops, (x, y) => seen.near(x + at.x, y + at.y), (x, y) => seen.apart(x + at.x, y + at.y) < COLUMN_M);
    }
    return out.geometry();
  }

  /** One building where it stands, on ground in the heights of its tile. */
  private stand(i: number, at: Place, here: GroundAt, seen: { close(x: number, y: number): boolean; off(x: number, y: number): THREE.Vector2 | null } | null, least = -Infinity): House | null {
    const b = this.buildings!, outline: THREE.Vector2[] = [];
    for (let k = b.start[i]; k < b.start[i + 1]; k++) outline.push(new THREE.Vector2(b.x[k] - at.x, b.y[k] - at.y));
    if (outline.length < 3) return null;
    if (THREE.ShapeUtils.isClockWise(outline)) outline.reverse();
    if (seen && !b.base.has(i) && !this.raised.has(i) && !["canopy", "roof"].includes(this.kinds.buildingKinds[b.kind[i]])) for (const v of outline) { const off = seen.off(v.x + at.x, v.y + at.y); if (off) v.add(off); }
    const kind = this.kinds.buildingKinds[b.kind[i]], c = middleOf(outline), middle = here(c.x, c.y), heights = seen ? outline.map((v) => here(v.x, v.y)) : [];
    const raised = this.raised.get(i), under = raised ?? b.base.get(i), lifted = under !== undefined, low = Math.min(middle, ...heights), high = Math.max(middle, ...heights), h = b.h[i] / 10, thin = kind === "canopy" || kind === "roof", floor = least - at.z;
    // Uphill a house is lower than it is in the middle, but not buried.
    const top = lifted ? under - at.z + (raised !== undefined && !b.base.has(i) ? SHEET_M : Math.max(0.3, h)) : thin ? Math.max(middle + h, high + 2.4) : Math.max(middle + h, high + LEAST_M, floor + 1);
    const base = lifted ? under - at.z : thin ? top - SHEET_M : Math.max(low - 0.5, floor), close = seen?.close(c.x + at.x, c.y + at.y) ?? false;
    return { outline, kind, middle, top, base, ground: seen && here, lifted, close, concrete: this.concrete.has(i), seed: Math.abs(i * 7 + Math.round(b.x[b.start[i]])) % 97 };
  }

  /** The names on the station buildings of a tile: on the side towards the track and on both ends, where one who comes by train sees them. */
  names(tile: string, at: Place, ground: GroundAt, rails: Rails, nameOf: (name: string) => string): Board[] {
    const out: Board[] = [], { all } = rails, here = (x: number, y: number) => ground(x + at.x, y + at.y) - at.z;
    for (const i of this.byTile.get(tile) ?? []) {
      const name = this.named.get(i), it = name === undefined || this.floorOver(i, rails, ground) > -Infinity ? null : this.stand(i, at, here, { close: () => true, off: () => null });
      if (!it || it.lifted || !all.length) continue;
      const text = nameOf(name!), c = middleOf(it.outline), rail = all.reduce((a, b) => (Math.hypot(b.x - at.x - c.x, b.y - at.y - c.y) < Math.hypot(a.x - at.x - c.x, a.y - at.y - c.y) ? b : a)), way = new THREE.Vector2(rail.x - at.x - c.x, rail.y - at.y - c.y);
      if (way.length() > 60) continue;
      way.normalize();
      const sides = it.outline.map((a, k) => { const b = it.outline[(k + 1) % it.outline.length], l = a.distanceTo(b), n = new THREE.Vector2(b.y - a.y, a.x - b.x).divideScalar(l || 1); return { a, b, l, n, m: a.clone().add(b).multiplyScalar(0.5).sub(c) }; }).filter((v) => v.l > 3);
      const along = new THREE.Vector2(-way.y, way.x), front = sides.filter((v) => v.n.dot(way) > 0.8).sort((p, q) => q.l - p.l)[0], ends = [1, -1].map((s) => sides.filter((v) => v.n.dot(along) * s > 0.8).sort((p, q) => (q.m.dot(along) - p.m.dot(along)) * s)[0]);
      const wide = Math.max(1.6, 0.26 * text.length + 0.7);
      for (const v of new Set([front, ...ends])) if (v) out.push({
        text, x: c.x + v.m.x + v.n.x * 0.05 + at.x, y: c.y + v.m.y + v.n.y * 0.05 + at.y, z: it.top - 0.42 + at.z, turn: Math.atan2(v.n.y, v.n.x) + Math.PI / 2, lamp: 1, bandM: Math.min(wide, v.l - 0.4),
      });
    }
    return out;
  }

  /** Whatever canopy is over a place is of concrete. */
  castConcrete(x: number, y: number): void {
    const b = this.buildings;
    if (b) for (const i of b.base.keys()) if (this.kinds.buildingKinds[b.kind[i]] === "canopy" && meets(b, i, x, y, x, y) && holds(b, i, x, y)) this.concrete.add(i);
  }

  /** The underside of a roof on posts over a place, m above the sea; null if there is none. */
  roofOver(x: number, y: number): number | null {
    const b = this.buildings;
    if (b) for (const [i, z] of [...this.raised, ...b.base]) if (onPosts({ kind: this.kinds.buildingKinds[b.kind[i]], lifted: true }) && meets(b, i, x, y, x, y) && holds(b, i, x, y)) return this.concrete.has(i) ? new Umbrellas(Array.from({ length: b.start[i + 1] - b.start[i] }, (_, k) => new THREE.Vector2(b.x[b.start[i] + k], b.y[b.start[i] + k])), z).under(x, y) : z;
    return null;
  }

  /** The roofs on posts in a tile: ground plan and underside (m above the sea). */
  roofs(x: number, y: number, sizeM: number): { outline: number[]; z: number }[] {
    const b = this.buildings;
    return b ? [...new Map([...b.base, ...this.raised])].filter(([i]) => onPosts({ kind: this.kinds.buildingKinds[b.kind[i]], lifted: true }) && meets(b, i, x, y, x + sizeM, y + sizeM))
      .map(([i, z]) => ({ outline: Array.from({ length: 2 * (b.start[i + 1] - b.start[i]) }, (_, k) => (k % 2 ? b.y : b.x)[b.start[i] + (k >> 1)]), z })) : [];
  }

  /** The ground plans of roofs that are partly over a platform: whoever stands under one stands on the platform. */
  roofsBy(platform: number[]): number[][] {
    const b = this.buildings, out: number[][] = [];
    if (b) for (const i of this.over(platform)) {
      const outline = Array.from({ length: b.start[i + 1] - b.start[i] }, (_, k) => [b.x[b.start[i] + k], b.y[b.start[i] + k]]);
      if (outline.length > 2 && !outline.every(([x, y]) => within(x, y, platform))) out.push(outline.flat());
    }
    return out;
  }

  /** Which of the roofs on posts have some of a platform under them, or right beside them. */
  private over(p: number[]): number[] {
    const b = this.buildings, key = `${p.length} ${p.slice(0, 4).join()}`, known = this.overIt.get(key);
    if (!b || known) return known ?? [];
    this.onPosts ??= Array.from({ length: count(b) }, (_, i) => i).filter((i) => onPosts({ kind: this.kinds.buildingKinds[b.kind[i]], lifted: b.base.has(i) }));
    const [x, y] = [0, 1].map((k) => p.filter((_, j) => j % 2 === k)), [x0, y0, x1, y1] = [Math.min(...x) - 1, Math.min(...y) - 1, Math.max(...x) + 1, Math.max(...y) + 1], by = (px: number, py: number) => px > x0 && px < x1 && py > y0 && py < y1 && (within(px, py, p) || edgeAway(px, py, p) < 0.6);
    /** Places along its outline, every other metre or so. */
    const around = (i: number) => Array.from({ length: b.start[i + 1] - b.start[i] }, (_, k) => [b.start[i] + k, b.start[i] + ((k + 1) % (b.start[i + 1] - b.start[i]))]).flatMap(([k, l]) => {
      const n = Math.max(1, Math.ceil(Math.hypot(b.x[l] - b.x[k], b.y[l] - b.y[k]) / 2));
      return Array.from({ length: n }, (_, m): [number, number] => [b.x[k] + ((b.x[l] - b.x[k]) * m) / n, b.y[k] + ((b.y[l] - b.y[k]) * m) / n]);
    });
    const found = this.onPosts.filter((i) => meets(b, i, x0, y0, x1, y1) && (x.some((_, k) => holds(b, i, x[k], y[k])) || around(i).some(([u, v]) => by(u, v))
      || within((b.box[4 * i] + b.box[4 * i + 2]) / 2, (b.box[4 * i + 1] + b.box[4 * i + 3]) / 2, p)));
    this.overIt.set(key, found);
    return found;
  }
  private onPosts: number[] | null = null;
  private readonly overIt = new Map<string, number[]>();

  /** Has every roof over one of these platforms clear the heads of those who stand on it, whatever height the map gives it. */
  overPlatforms(platforms: PlatformTop[]): void {
    const b = this.buildings;
    if (b) for (const { outline: p, z } of platforms) for (const i of this.over(p)) {
      this.raised.set(i, Math.max(this.raised.get(i) ?? -Infinity, b.base.get(i) ?? -Infinity, Math.max(...z) + HEADROOM_M));
    }
  }

  // ── What grows ───────────────────────────────────────────────────────────
  /** Every plant in a tile. `raster` is what `mark` and `markUse` drew; `far` how far a place is from the path, `rail` how high that is there, and `apart` how far the nearest track. */
  plants(x: number, y: number, sizeM: number, at: Place, ground: GroundAt, raster: Uint8ClampedArray, far: (x: number, y: number) => number, shore: Shore | null = null, apart: Rails["apart"] = far, rail: (x: number, y: number) => number = () => Infinity, platforms: PlatformTop[] = [], rails: Rails | null = null, surveyed = ground): Grown | null {
    const rnd = mulberry(Math.round(x) * 31 + Math.round(y)), { coverKinds, leafKinds } = this.kinds, [level = -Infinity] = this.levels(x, y, sizeM);
    const cellAt = (px: number, py: number) => 4 * (Math.max(0, Math.min(RASTER - 1, Math.floor((1 - (py - y) / sizeM) * RASTER))) * RASTER + Math.max(0, Math.min(RASTER - 1, Math.floor(((px - x) / sizeM) * RASTER))));
    const waters = new Set<number>(), cell = (px: number, py: number) => Math.floor(px / 20) * 1e6 + Math.floor(py / 20);
    for (const [ax, ay, bx, by] of shore?.edges ?? []) {
      const l = Math.hypot(bx - ax, by - ay), mx = (ax + bx) / 2, my = (ay + by) / 2;
      if (this.isWater(mx - (WIDE_WATER_M * (by - ay)) / l, my + (WIDE_WATER_M * (bx - ax)) / l)) for (const a of [-2, -1, 0, 1, 2]) for (const b of [-2, -1, 0, 1, 2]) waters.add(cell(mx + 20 * a, my + 20 * b));
    }
    const slabs = platforms.map(({ outline: p }) => { const [u, v] = [0, 1].map((k) => p.filter((_, i) => i % 2 === k)); return { p, box: [Math.min(...u), Math.min(...v), Math.max(...u), Math.max(...v)] }; });
    const growth = new Growth({
      x, y, sizeM, at, far, apart, height: ground, inTown: this.inTown,
      cover: (px, py) => { const k = raster[cellAt(px, py)]; return k === BARE ? "bare" : coverKinds[k - 1] ?? ""; },
      use: (px, py) => raster[cellAt(px, py) + 2],
      row: (px, py) => inRow(px, py, RISES[raster[cellAt(px, py) + 1]] ?? 0, ground),
      drowned: (z) => z < level - 0.05 && z > level - DEEP_WATER_M,
      sight: (px, py) => { if (!waters.has(cell(px, py))) return Infinity; const eye = rail(px, py) + EYE_M; return eye - (eye - level) * Math.min(1, far(px, py) / WIDE_WATER_M); },
      byPlatform: (px, py, m) => slabs.some(({ p, box }) => px > box[0] - m && py > box[1] - m && px < box[2] + m && py < box[3] + m && (within(px, py, p) || edgeAway(px, py, p) < m)),
      built: (px, py, m) => (!!this.near && this.near.off(px, py) < m) || (rails?.roof?.(px, py) ?? -Infinity) > ground(px, py) + 0.3 || (!!rails && this.onQuay(px, py, surveyed, rails)), kept: (px, py) => !!this.near?.kept(px, py),
      into: (px, py) => (shore ? shore.into(px, py) : -1e3), salt: [...this.water?.sea ?? []].some((i) => meets(this.water!, i, x, y, x + sizeM, y + sizeM)),
    }, rnd);
    growth.sow();
    const t = this.trees, r = this.rows;
    if (t) for (let i = 0; i < t.h.length; i++) growth.put(growth.single(leafKinds[t.leaf[i]], t.x[i], t.y[i]), t.x[i], t.y[i], 1, t.h[i] / 10);
    if (r) for (let i = 0; i < count(r); i++) {
      if (!meets(r, i, x, y, x + sizeM, y + sizeM)) continue;
      const kind = growth.single(leafKinds[r.leaf[i]], r.x[r.start[i]], r.y[r.start[i]]);
      walk(r, i, ROW_APART_M, (px, py) => { growth.put(kind, px, py, 1, (r.h[i] / 10) * (0.8 + 0.4 * rnd())); });
    }
    for (const [ax, ay, bx, by, level] of shore?.edges ?? []) {
      const l = Math.hypot(bx - ax, by - ay);
      if (level * 10 <= TIDAL_DM) continue;
      for (let d = rnd(); d < l; d += 0.3 + 0.8 * rnd()) {
        const out = -2.2 + 2.6 * rnd(), px = ax + ((bx - ax) * d + (by - ay) * out) / l, py = ay + ((by - ay) * d - (bx - ax) * out) / l;
        if (mulberry(Math.floor(px / REEDS_M) * 7919 + Math.floor(py / REEDS_M))() > REEDY) continue;
        const away = far(px, py);
        if (away > 9 && away < REEDS_SEEN_M) growth.put("reed", px, py, 1, 0.8 + 1.7 * rnd() * rnd() + 0.5 * rnd());
      }
    }
    return growth.done();
  }

  // ── Built across the land ────────────────────────────────────────────────
  /** Road bridges, walls and quays, as far as they are in a tile: each step belongs to the one it begins in. */
  spans(x: number, y: number, sizeM: number, at: Place, ground: GroundAt, rails: Rails, surveyed = ground, stony = false, free = (_x: number, _y: number) => true): { roads: THREE.BufferGeometry | null; upright: { thin: THREE.BufferGeometry | null; solid: THREE.BufferGeometry | null }; gates: Gates[]; stone: THREE.BufferGeometry | null; plaster: THREE.BufferGeometry | null; steel: THREE.BufferGeometry | null } {
    const road = new RoadMesh(at), here = (px: number, py: number) => px >= x && px < x + sizeM && py >= y && py < y + sizeM, g = this.bridges, w = this.walls, stone = new Walls(at), plaster = new Walls(at), mouths = rails.all.filter((t, i) => !t.open && (rails.all[i - 1]?.open || rails.all[i + 1]?.open));
    const into = masses(), below = this.below(ground, rails, [x - 60, y - 60, x + sizeM + 60, y + sizeM + 60]);
    if (g) for (let i = 0; i < count(g); i++) {
      if (!meets(g, i, x, y, x + sizeM, y + sizeM)) continue;
      for (const line of this.besideHung(this.roadLine(i))) {
        const plan = planOf(line, below, stony && !this.inTown(line.x[0], line.y[0]));
        // Some come down between the tracks as the map has it, and through a train.
        const struck = (u: number) => { const pz = plan.body.topAt(u), a = plan.body.leftAt(u) - 1, wide = plan.body.rightAt(u) + 1 - a, m = Math.ceil(wide / 2); return Array.from({ length: m + 1 }, (_, k) => plan.body.placeAt(u, a + (wide * k) / m)).some(({ x: px, y: py }) => rails.inTheWay(px, py, pz - 1.1, pz + 1)); };
        const open = (from: number, to: number) => { for (let u = from; u <= to; u += 2) if (struck(u)) return false; return true; };
        plan.roomM = roomUnder(plan.body, rails.all);
        plan.fine = [0, 0.25, 0.5, 0.75, 1].some((f) => { const { x: px, y: py } = plan.body.placeAt(f * plan.body.lengthM, 0); return rails.apart(px, py) < FINE_M; });
        build(plan, (px, py) => here(px, py), below, into, at, open);
        if (line.road === "foot") continue;
        let p: number[] = [], z: number[] = [], was = false, from = 0;
        const lay = () => { if (z.length > 1) road.standing("solid", () => road.deck(p, z, from, { kind: this.kinds.roadKinds[g.kind[i]], half: line.wideM / 2, lanes: 0, one: false })); p = []; z = []; }, n = Math.max(1, Math.ceil(plan.body.lengthM / 4));
        for (let k = 0; k <= n; k++) {
          const u = (plan.body.lengthM * k) / n, { x: px, y: py } = plan.body.placeAt(u, 0), pz = plan.body.topAt(u), own = here(px, py);
          if (struck(u)) lay(); else if (own || was) { if (!z.length) from = u; p.push(px, py); z.push(pz); }
          if (!own) lay();
          was = own;
        }
        lay();
      }
    }
    if (w) for (let i = 0; i < count(w); i++) {
      if (!meets(w, i, x - 1, y - 1, x + sizeM + 1, y + sizeM + 1)) continue;
      const h = w.h[i] / 10, kind = this.kinds.wallKinds[w.kind[i]] as WallKind, town = this.inTown(w.x[w.start[i]], w.y[w.start[i]]), light = mulberry(Math.round(w.x[w.start[i]] * 3 + w.y[w.start[i]]))();
      let points: number[] = [], foot: number[] = [], top: number[] = [];
      const lay = () => { (kind === "noise_barrier" || (town && kind !== "city_wall") ? plaster : stone).add({ points, foot, top, kind, paint: town && kind === "wall" ? 1.05 + 0.4 * light : 0.9 + 0.2 * light }); points = []; foot = []; top = []; };
      const way: [number, number][] = [];
      walk(w, i, 3, (px, py) => { way.push([px, py]); });
      way.forEach(([mx, my], k) => {
        const own = here(mx, my);
        if (!own && !(k && here(...way[k - 1]))) return;
        const [ax, ay] = way[Math.max(0, k - 1)], [bx, by] = way[Math.min(way.length - 1, k + 1)], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
        // The land slopes down where the wall should stand: it stands at the foot of that, and hides it.
        const drop = ground(mx - (dy / l) * SLOPES_M, my + (dx / l) * SLOPES_M) - ground(mx + (dy / l) * SLOPES_M, my - (dx / l) * SLOPES_M), out = Math.abs(drop) > 1.2 ? [1, 0.6, 0.3].find((m) => rails.apart(mx + (dy / l) * m * Math.sign(drop), my - (dx / l) * m * Math.sign(drop)) > 2.9) ?? 0 : 0;
        const [px, py] = [mx + (dy / l) * out * Math.sign(drop), my - (dx / l) * out * Math.sign(drop)], beside = [-1.1, 0, 1.1].map((m) => ground(px + (dy / l) * m, py - (dx / l) * m));
        // One that holds land back is as high as that; the others stand on it.
        const low = Math.min(...beside), held = Math.max(...beside, surveyed(px, py)), high = Math.min(low + 9, kind === "retaining_wall" ? Math.max(held + 0.3, low + 1.1) : held + h);
        // Where the ground's height jumps, so does a wall; and at a tunnel's mouth stands its own.
        const barred = rails.near(px, py) || (rails.roof?.(px, py) ?? -Infinity) > low || mouths.some((t) => Math.abs(t.x - px) < BY_MOUTH_M && Math.abs(t.y - py) < BY_MOUTH_M && low < t.z + BY_MOUTH_M);
        if (barred || (top.length && Math.abs(high - top[top.length - 1]) > (kind === "retaining_wall" ? 6 : 2.5))) lay();
        if (!barred) { points.push(px, py); foot.push(low - 0.6); top.push(high); }
        if (!own) lay();
      });
      lay();
    }
    if (rails.all.length) holdUp(stone, rails, x, y, sizeM, ground);
    this.quays(road, x, y, sizeM, surveyed, rails);
    const gates = this.near?.lay(road, x, y, sizeM, ground, free, rails.apart) ?? [];
    const both = (...of: (THREE.BufferGeometry | null)[]) => { const all = of.filter((v) => v !== null); return all.length > 1 ? mergeGeometries(all) : all[0] ?? null; };
    const built = { stone: both(stone.geometry(), into.stone.geometry()), plaster: both(plaster.geometry(), into.concrete.geometry()), steel: into.steel.empty ? null : into.steel.geometry() };
    return { roads: road.empty ? null : road.geometry(), upright: { thin: road.upright("thin"), solid: road.upright("solid") }, gates, ...built };
  }

  /** Road bridges the scenery has not: those that go on from a road on top of a railway bridge, where each begins. Before `climb`. */
  addBridges({ corners, x, y, z, w, kind }: { corners: number[]; x: number[]; y: number[]; z: number[]; w: number[]; kind: string[] }): void {
    const more = shapes({ corners, x, y }, this.x0, this.y0), g = this.bridges, both = (a: ArrayLike<number>, b: ArrayLike<number>) => Float64Array.from([...Array.from(a), ...Array.from(b)]), heights = unstep(z).map((v) => v / 10), of = kind.map((k) => this.kinds.roadKinds.indexOf(k)), points = g?.x.length ?? 0, n = g ? count(g) : 0;
    this.goesOn = Math.min(this.goesOn, n);
    this.bridges = g ? { x: both(g.x, more.x), y: both(g.y, more.y), z: both(g.z, heights), box: both(g.box, more.box), start: Uint32Array.from([...g.start, ...Array.from(more.start).slice(1).map((v) => v + points)]), ring: Uint32Array.from({ length: n + corners.length + 1 }, (_, i) => i), w: [...g.w, ...w], kind: [...g.kind, ...of] } : { ...more, z: heights, w, kind: of };
  }

  /** One road bridge as a line of its own. */
  private roadLine(i: number): RoadLine {
    const g = this.bridges!, [a, b] = [g.start[i], g.start[i + 1]], kind = this.kinds.roadKinds[g.kind[i]];
    return { x: [...g.x.subarray(a, b)], y: [...g.y.subarray(a, b)], z: [...g.z.subarray(a, b)], wideM: g.w[i] / 10, ...(i >= this.goesOn && { after: true }), road: PATHS.has(kind) || kind === "cycleway" || kind === "pedestrian" ? "foot" : MAIN.has(kind) ? "main" : "street" };
  }

  /** The parts of a road that are not on a bridge hung from cables, cut where that begins. */
  private besideHung(line: RoadLine): RoadLine[] {
    const on = line.x.map((x, k) => this.hung(x, line.y[k]));
    if (!on.includes(true)) return [line];
    const out: RoadLine[] = [];
    let now: RoadLine | null = null;
    const point = (k: number, f: number): [number, number, number] => [line.x[k] + f * ((line.x[k + 1] ?? line.x[k]) - line.x[k]), line.y[k] + f * ((line.y[k + 1] ?? line.y[k]) - line.y[k]), line.z[k] + f * ((line.z[k + 1] ?? line.z[k]) - line.z[k])];
    const add = (to: RoadLine, [x, y, z]: [number, number, number]) => { to.x.push(x); to.y.push(y); to.z.push(z); };
    /** Where the hung bridge begins or ends between two points. */
    const edge = (k: number) => { let [a, b] = [0, 1]; for (let n = 0; n < 12; n++) { const f = (a + b) / 2, [x, y] = point(k, f); if (this.hung(x, y) === on[k]) a = f; else b = f; } return (a + b) / 2; };
    for (let k = 0; k < on.length; k++) {
      if (!on[k]) { now ??= { ...line, x: [], y: [], z: [] }; add(now, point(k, 0)); }
      if (k + 1 === on.length || on[k] === on[k + 1]) continue;
      if (on[k]) { now = { ...line, x: [], y: [], z: [], after: true }; add(now, point(k, edge(k))); } else if (now) { add(now, point(k, edge(k))); now.before = true; out.push(now); now = null; }
    }
    if (now) out.push(now);
    return out.filter((l) => l.x.length > 1);
  }

  /** What a bridge in part of the square is built over: its piers stand clear of tracks and roads. */
  private below(ground: GroundAt, rails: Rails, [x0, y0, x1, y1]: number[]): Below {
    const r = this.roads, near = r ? Array.from({ length: count(r) }, (_, i) => i).filter((i) => !PATHS.has(this.kinds.roadKinds[r.kind[i]]) && meets(r, i, x0, y0, x1, y1)) : [];
    const onRoad = (x: number, y: number) => near.some((i) => {
      const reach = r!.w[i] / 20 + 0.8;
      if (!meets(r!, i, x - reach, y - reach, x + reach, y + reach)) return false;
      for (let k = r!.start[i]; k + 1 < r!.start[i + 1]; k++) { const ax = r!.x[k], ay = r!.y[k], dx = r!.x[k + 1] - ax, dy = r!.y[k + 1] - ay, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(ax + f * dx - x, ay + f * dy - y) < reach) return true; }
      return false;
    });
    const noTrain = (x: number, y: number, low: number, high: number) => ![[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([a, b]) => rails.inTheWay(x + a, y + b, low, high));
    return { ground, noTrain, roof: (x, y) => { let top = -Infinity; for (const t of rails.all) if (!t.open && Math.abs(t.x - x) < UNDER_M && Math.abs(t.y - y) < UNDER_M && Math.hypot(t.x - x, t.y - y) < UNDER_M) top = Math.max(top, t.z + OVER_M); return top; }, free: (x, y, low, high) => noTrain(x, y, low, high) && !onRoad(x, y) && !rails.all.some((t) => t.deck && low < t.z && high > t.z && Math.abs(t.x - x) < DECK_REACH_M && Math.abs(t.y - y) < DECK_REACH_M && Math.hypot(t.x - x, t.y - y) < DECK_REACH_M) };
  }

  /** Whether a place is on a bridge that hung-bridge.ts builds, with its road and its towers. */
  private hungRoad: (x: number, y: number) => number | null = () => null;
  private hung(x: number, y: number): boolean { return this.hungRoad(x, y) !== null; }
  private isHung(i: number): boolean { const b = this.buildings!; return this.kinds.buildingKinds[b.kind[i]] === "tower" && this.hung((b.box[4 * i] + b.box[4 * i + 2]) / 2, (b.box[4 * i + 1] + b.box[4 * i + 3]) / 2); }

  /** Finds the banks by which roads climb to the bridges of the square, given its ground without them. */
  climb(ground: GroundAt, hungRoad = this.hungRoad): void {
    this.hungRoad = hungRoad;
    const g = this.bridges, r = this.roads;
    if (!g) return;
    type P = [number, number];
    const key = (x: number, y: number) => `${Math.round(x / 4)}_${Math.round(y / 4)}`, about = (x: number, y: number) => [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => key(x + 4 * a, y + 4 * b)));
    const goesOn = new Map<string, P[][]>(), apart = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const ends = Array.from({ length: count(g) }, (_, i) => [g.start[i], g.start[i + 1] - 1].map((k) => ({ i, k, at: [g.x[k], g.y[k]] as P }))).flat(), byPlace = Map.groupBy(ends, ({ at }) => key(...at));
    const others = (i: number, end: P) => about(...end).flatMap((k) => byPlace.get(k) ?? []).filter((e) => e.i !== i && apart(e.at, end) < 3.5);
    // The map cuts some bridges in pieces, each of which the scenery takes down to the ground at its ends: they meet as high as the highest of them.
    for (const { i, k, at } of ends) {
      const more = Math.max(g.z[k], ...others(i, at).map((e) => g.z[e.k])) - g.z[k], [a, b] = [g.start[i], g.start[i + 1] - 1], long = apart([g.x[a], g.y[a]], [g.x[b], g.y[b]]) || 1;
      if (more > 0.1) for (let n = a; n <= b; n++) g.z[n] += more * Math.max(0, 1 - apart([g.x[n], g.y[n]], at) / long);
    }
    // A road that goes on over a hung bridge comes to it at that one's height.
    for (let i = 0; i < count(g); i++) {
      const [a, b] = [g.start[i], g.start[i + 1]], on = Array.from({ length: b - a }, (_, k) => this.hungRoad(g.x[a + k], g.y[a + k]));
      if (on.every((z) => z === null)) continue;
      for (let k = a; k < b; k++) {
        if (on[k - a] !== null) { g.z[k] = on[k - a]!; continue; }
        let run = 0, best = Infinity, z = g.z[k];
        for (const way of [1, -1]) { run = 0; for (let n = k + way; n >= a && n < b; n += way) { run += Math.hypot(g.x[n] - g.x[n - way], g.y[n] - g.y[n - way]); if (on[n - a] !== null) { if (run < best) { best = run; z = on[n - a]!; } break; } } }
        if (best < HUNG_RAMP_M) { const f = best / HUNG_RAMP_M; g.z[k] = z + (g.z[k] - z) * f * f * (3 - 2 * f); }
      }
    }
    if (r) for (let i = 0; i < count(r); i++) {
      if (PATHS.has(this.kinds.roadKinds[r.kind[i]])) continue;
      const p = Array.from({ length: r.start[i + 1] - r.start[i] }, (_, k): P => [r.x[r.start[i] + k], r.y[r.start[i] + k]]);
      for (const way of [p, p.toReversed()]) { const at = key(...way[0]), list = goesOn.get(at); if (list) list.push(way); else goesOn.set(at, [way]); }
    }
    /** The road that goes on from a place the way one has come, and what goes on from that. */
    const onward = (from: P, dx: number, dy: number, left: number): P[] => {
      let best: P[] | null = null, most = 0.35;
      for (const way of about(...from).flatMap((k) => goesOn.get(k) ?? [])) {
        if (apart(way[0], from) > 3.5) continue;
        const l = apart(way[1], from) || 1, ahead = ((way[1][0] - from[0]) * dx + (way[1][1] - from[1]) * dy) / l;
        if (ahead > most) { most = ahead; best = way; }
      }
      if (!best) return [];
      const long = best.slice(1).reduce((sum, q, i) => sum + apart(q, best![i]), 0), last = best[best.length - 1], before = best[best.length - 2], l = apart(last, before) || 1;
      return [...best.slice(1), ...(long < left ? onward(last, (last[0] - before[0]) / l, (last[1] - before[1]) / l, left - long) : [])];
    };
    for (let i = 0; i < count(g); i++) {
      const { x, y, z, wideM, road } = this.roadLine(i), n = x.length;
      if (road === "foot") continue;
      for (const [a, b] of [[0, 1], [n - 1, n - 2]]) {
        // Where another bridge goes on there is no bank.
        if (others(i, [x[a], y[a]]).length || (!a && i >= this.goesOn)) continue;
        const l = Math.hypot(x[a] - x[b], y[a] - y[b]) || 1, dx = (x[a] - x[b]) / l, dy = (y[a] - y[b]) / l, end: P = [x[a], y[a]], on = onward(end, dx, dy, LONGEST_RAMP_M);
        const ramp = rampTo(z[a], [end, ...(on.length ? on : [[x[a] + dx * LONGEST_RAMP_M, y[a] + dy * LONGEST_RAMP_M] as P])], wideM / 2, ground);
        if (!ramp) continue;
        for (let c = Math.floor(ramp.box[0] / RAMPS_IN_M); c <= ramp.box[2] / RAMPS_IN_M; c++) for (let d = Math.floor(ramp.box[1] / RAMPS_IN_M); d <= ramp.box[3] / RAMPS_IN_M; d++) { const k = c * 1e6 + d, list = this.ramps.get(k); if (list) list.push(ramp); else this.ramps.set(k, [ramp]); }
      }
    }
  }
  private readonly ramps = new Map<number, Ramp[]>();
  /** How high the bank of a road stands at a place; -Infinity where there is none. */
  bank(x: number, y: number): number {
    const near = this.ramps.get(Math.floor(x / RAMPS_IN_M) * 1e6 + Math.floor(y / RAMPS_IN_M));
    return near ? Math.max(...near.map((r) => bankAt(r, x, y))) : -Infinity;
  }

  private onSand(x: number, y: number): boolean {
    const c = this.cover;
    if (c) for (let i = 0; i < count(c); i++) if (this.kinds.coverKinds[c.kind[i]] === "sand" && meets(c, i, x, y, x, y) && holds(c, i, x, y)) return true;
    return false;
  }

  /**
   * Walls along the water in towns. GUESSED: the map has hardly any, but where the ground a few metres in is level and
   * well above the water, the bank is built. The ground's cells are too wide to show that.
   */
  private quays(out: RoadMesh, x: number, y: number, sizeM: number, ground: GroundAt, rails: Rails): void {
    const w = this.water;
    let p: number[] = [], z: number[] = [];
    const lay = () => { if (z.length > 1) out.standing("solid", () => { out.sweep(p, z, [[-1.5, -9], [-1.5, 0]], "plain", QUAY_WALL); out.sweep(p, z, [[-1.5, 0], [QUAY_M, 0]], "paving", QUAY_TOP); }); p = []; z = []; };
    if (w) for (let i = 0; i < count(w); i++) {
      if (!meets(w, i, x, y, x + sizeM, y + sizeM)) continue;
      const level = w.level[i] / 10;
      for (let r = w.ring[i]; r < w.ring[i + 1]; r++) {
        for (let k = w.start[r]; k < w.start[r + 1]; k++) {
          const next = k + 1 < w.start[r + 1] ? k + 1 : w.start[r], dx = w.x[next] - w.x[k], dy = w.y[next] - w.y[k], l = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(l / 8));
          if (l < 0.1) continue;
          for (let j = z.length ? 1 : 0; j <= n; j++) {
            // The water is on the left of its outline, and the land on the right.
            const px = w.x[k] + (dx * j) / n, py = w.y[k] + (dy * j) / n;
            if (!(px >= x && px < x + sizeM && py >= y && py < y + sizeM && this.isQuay(px, py, dy / l, -dx / l, level, ground, rails))) { lay(); continue; }
            const top = ground(px + (dy / l) * QUAY_IN_M, py - (dx / l) * QUAY_IN_M);
            if (z.length && Math.abs(top - z[z.length - 1]) > 1.5) lay();
            p.push(px, py); z.push(top + 0.04);
          }
        }
        lay();
      }
    }
  }

  private edges: Map<number, [water: number, point: number, next: number][]> | null = null;
  /** Whether a place is on top of a quay, where nothing grows. */
  onQuay(x: number, y: number, ground: GroundAt, rails: Rails): boolean {
    const w = this.water, CELL = 12, key = (u: number, v: number) => Math.floor(u / CELL) * 1e6 + Math.floor(v / CELL);
    if (!w) return false;
    if (!this.edges) {
      this.edges = new Map();
      for (let i = 0; i < count(w); i++) for (let r = w.ring[i]; r < w.ring[i + 1]; r++) for (let k = w.start[r]; k < w.start[r + 1]; k++) {
        const next = k + 1 < w.start[r + 1] ? k + 1 : w.start[r], dx = w.x[next] - w.x[k], dy = w.y[next] - w.y[k], n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / CELL)), cells = new Set<number>();
        for (let j = 0; j <= n; j++) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) cells.add(key(w.x[k] + (dx * j) / n + a * CELL, w.y[k] + (dy * j) / n + b * CELL));
        for (const c of cells) { const list = this.edges.get(c); if (list) list.push([i, k, next]); else this.edges.set(c, [[i, k, next]]); }
      }
    }
    return !!this.edges.get(key(x, y))?.some(([i, k, next]) => {
      const dx = w.x[next] - w.x[k], dy = w.y[next] - w.y[k], l = Math.hypot(dx, dy) || 1, u = x - w.x[k], v = y - w.y[k], f = Math.max(0, Math.min(1, (u * dx + v * dy) / (l * l))), px = w.x[k] + f * dx, py = w.y[k] + f * dy;
      return Math.hypot(x - px, y - py) < QUAY_M + 0.3 && this.isQuay(px, py, dy / l, -dx / l, w.level[i] / 10, ground, rails);
    });
  }

  /** Whether the edge of water is built at a place, from where land is that way. */
  private isQuay(x: number, y: number, dx: number, dy: number, level: number, ground: GroundAt, rails: Rails): boolean {
    const inland = (m: number): [number, number] => [x + dx * m, y + dy * m], top = ground(...inland(QUAY_IN_M));
    return top > level + 0.9 && top < level + 7 && Math.abs(ground(...inland(20)) - top) < 1.2 && this.inTown(x, y) && [0, 2, QUAY_M].every((m) => !rails.near(...inland(m))) && !this.onSand(...inland(4));
  }

  /** Where land slopes into water in a part of the square, and round it; null where there is no water. */
  shore(x: number, y: number, sizeM: number, ground: GroundAt, rails: Rails): Shore | null {
    const w = this.water, [x0, y0, x1, y1] = [x - REACH_M - 2, y - REACH_M - 2, x + sizeM + REACH_M + 2, y + sizeM + REACH_M + 2];
    const near = w ? Array.from({ length: count(w) }, (_, i) => i).filter((i) => meets(w, i, x0, y0, x1, y1)) : [];
    if (!w || !near.length) return null;
    const { x0: west, y0: south } = this, { cellM } = this.kinds, out = new Shore(x, y, sizeM, west, south, cellM), cut = (a: number, b: number, end: number) => Math.min(Math.abs(a - end), Math.abs(a - end - cellM)) < 0.3 && Math.abs(a - b) < 0.3;
    const sides = (i: number, each: (ax: number, ay: number, bx: number, by: number) => void) => {
      for (let r = w.ring[i]; r < w.ring[i + 1]; r++) for (let k = w.start[r], j = w.start[r + 1] - 1; k < w.start[r + 1]; j = k++) each(w.x[j], w.y[j], w.x[k], w.y[k]);
    };
    for (const i of near) out.fill((each) => sides(i, each));
    for (const i of near) {
      const level = w.sea.has(i) ? 0 : w.level[i] / 10;
      sides(i, (ax, ay, bx, by) => {
        const l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(l / 8));
        // Where the square ends the water does not.
        if (l < 0.01 || cut(ax, bx, west) || cut(ay, by, south) || Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) return;
        for (let j = 0; j < n; j++) {
          const at = (f: number): [number, number] => [ax + (bx - ax) * f, ay + (by - ay) * f], [mx, my] = at((j + 0.5) / n), dx = (by - ay) / l, dy = (ax - bx) / l;
          // Two pieces of one river meet where there is no land.
          if (!out.isWet(mx + 1.6 * dx, my + 1.6 * dy) && !this.isQuay(mx, my, dx, dy, level, ground, rails)) out.edge(...at(j / n), ...at((j + 1) / n), level);
        }
      });
    }
    return out;
  }

  /** How high water stands in a part of the square, m above the sea, wherever there is any. */
  levels(x: number, y: number, sizeM: number): number[] {
    const w = this.water, out = new Set<number>(), STEPS = 7;
    if (w) for (let i = 0; i < count(w); i++) {
      if (!meets(w, i, x, y, x + sizeM, y + sizeM)) continue;
      const level = w.sea.has(i) ? 0 : w.level[i] / 10;
      for (let k = 0; k < STEPS * STEPS && !out.has(level); k++) if (this.wet(i, x + ((k % STEPS) + 0.5) * (sizeM / STEPS), y + (Math.floor(k / STEPS) + 0.5) * (sizeM / STEPS))) out.add(level);
    }
    return [...out].sort((a, b) => a - b);
  }
  /** Of `n` by `n` cells of such a part, row by row from the south-west, those that have water in them, each with how high it stands. */
  waterIn(x: number, y: number, sizeM: number, n: number): [cell: number, level: number][] {
    const w = this.water, out = new Map<string, [number, number]>(), cell = sizeM / n;
    if (w) for (let i = 0; i < count(w); i++) {
      if (!meets(w, i, x, y, x + sizeM, y + sizeM)) continue;
      const level = w.sea.has(i) ? 0 : w.level[i] / 10, rows: number[][] = Array.from({ length: n }, () => []);
      const put = (c: number, r: number) => { if (c >= 0 && r >= 0 && c < n && r < n) out.set(`${r * n + c} ${level}`, [r * n + c, level]); };
      for (let r = w.ring[i]; r < w.ring[i + 1]; r++) for (let k = w.start[r], j = w.start[r + 1] - 1; k < w.start[r + 1]; j = k++) {
        const [ax, ay, bx, by] = [(w.x[j] - x) / cell, (w.y[j] - y) / cell, (w.x[k] - x) / cell, (w.y[k] - y) / cell], steps = Math.ceil(2 * Math.hypot(bx - ax, by - ay)) + 1;
        for (let s = 0; s <= steps; s++) put(Math.floor(ax + ((bx - ax) * s) / steps), Math.floor(ay + ((by - ay) * s) / steps));
        for (let row = Math.max(0, Math.ceil(Math.min(ay, by) - 0.5)); row < Math.min(n, Math.max(ay, by) - 0.5); row++) rows[row].push(ax + ((bx - ax) * (row + 0.5 - ay)) / (by - ay));
      }
      rows.forEach((at, r) => { at.sort((a, b) => a - b); for (let k = 0; k + 1 < at.length; k += 2) for (let c = Math.max(0, Math.ceil(at[k] - 0.5)); c < Math.min(n, at[k + 1] - 0.5); c++) put(c, r); });
    }
    return [...out.values()];
  }
  /** Whether there is water at a place, or it is out of the square. */
  private isWater(x: number, y: number): boolean {
    const w = this.water!, { x0, y0, kinds: { cellM } } = this;
    return x < x0 || y < y0 || x > x0 + cellM || y > y0 + cellM || Array.from({ length: count(w) }, (_, i) => i).some((i) => meets(w, i, x, y, x, y) && this.wet(i, x, y));
  }
  private wet(i: number, x: number, y: number): boolean {
    const w = this.water!;
    let odd = false;
    for (let r = w.ring[i]; r < w.ring[i + 1]; r++) for (let k = w.start[r], j = w.start[r + 1] - 1; k < w.start[r + 1]; j = k++) if (w.y[k] > y !== w.y[j] > y && x < ((w.x[j] - w.x[k]) * (y - w.y[k])) / (w.y[j] - w.y[k]) + w.x[k]) odd = !odd;
    return odd;
  }

  /** The surface of every river, lake and reservoir in the square. The sea is one sheet, drawn once. */
  waters(at: Place): THREE.BufferGeometry | null {
    const w = this.water, pos: number[] = [], index: number[] = [], stir: number[] = [];
    if (w) for (let i = 0; i < count(w); i++) {
      if (w.sea.has(i)) continue;
      const rings = Array.from({ length: w.ring[i + 1] - w.ring[i] }, (_, r) => {
        const pts: THREE.Vector2[] = [];
        for (let k = w.start[w.ring[i] + r]; k < w.start[w.ring[i] + r + 1]; k++) pts.push(new THREE.Vector2(w.x[k] - at.x, w.y[k] - at.y));
        return pts;
      });
      const first = pos.length / 3;
      for (const v of rings.flat()) { pos.push(v.x, w.level[i] / 10 - at.z, -v.y); stir.push(w.level[i] <= TIDAL_DM ? STIR.tidal : STIR.river); }
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) index.push(first + a, first + b, first + c);
    }
    if (!index.length) return null;
    const g = new THREE.BufferGeometry(), n = pos.length / 3;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(Int8Array.from({ length: 4 * n }, (_, i) => (i % 4 === 1 ? 127 : 0)), 4, true));
    g.setAttribute("stir", new THREE.BufferAttribute(new Float32Array(stir), 1));
    g.setIndex(index);
    return g;
  }
}

/** Where part of a vineyard is flatter than the rest, how often the climb from row to row is halved to keep them near. */
const between = (apartM: number) => Math.max(0, Math.min(4, Math.floor(Math.log2(apartM / WIDEST_M) + 1)));

/** How far ground rises at a place for every metre along. */
const climbs = (x: number, y: number, ground: GroundAt) => Math.hypot(ground(x + 10, y) - ground(x - 10, y), ground(x, y + 10) - ground(x, y - 10)) / 20;
/** Which of `RISES` suits vines on such a slope. */
const riseFor = (slope: number) => (slope < 0.05 ? 0 : RISES.reduce((best, h, k) => (k && Math.abs(Math.log(h / (slope * VINES_APART_M))) < Math.abs(Math.log(RISES[best] / (slope * VINES_APART_M))) ? k : best), 1));
/** Uses of which one piece looks unlike the next. */
const PLOTTED = new Set<Use>(["c", "m", "v"]);
/** In green on the raster for whatever the map has that is neither a vineyard nor a field. */
const MAPPED = 9;
/** Uses that are fields, of which the land-use map has no edges. */
const FIELDS = new Set<Use>(["c", "m"]);
/** Ground this far under water (m) is no bed of it, but land below a dam. */
const DEEP_WATER_M = 4;
/** Water still there so far from its edge (m) is worth a view of it; and an eye over the rails. */
const WIDE_WATER_M = 45, EYE_M = 2.5;

/** The same for uses. */
export const useProof = (k: number) => (29 * k * k) % 251;
/** What a kind of ground has in blue on the raster of a tile. No mixture of two kinds has what is right for its red. */
const proof = (kind: number) => (kind === BARE ? 255 : 3 * kind * kind);

/** No vines stand on ground that rises more than this for every metre along; and where it rises less than this their rows run straight, whatever the slope beside it. */
export const STEEPEST = 1.05, LEVEL = 0.05;
/** The place in a row of vines nearest to another, and the way that row runs: level along the slope, or north to south. */
function inRow(x: number, y: number, rise: number, ground: GroundAt): { x: number; y: number; turn: number } | null {
  const E = 4, dx = (ground(x + E, y) - ground(x - E, y)) / (2 * E), dy = (ground(x, y + E) - ground(x, y - E)) / (2 * E), slope = Math.hypot(dx, dy), z = ground(x, y);
  if (!rise || slope < LEVEL) return { x: (Math.floor(x / VINES_APART_M) + 0.5) * VINES_APART_M, y, turn: Math.PI / 2 };
  if (slope > STEEPEST) return null;
  rise /= 2 ** between(rise / slope);
  const by = ((Math.floor(z / rise) + 0.5) * rise - z) / (slope * slope);
  return Math.abs(by * slope) > 4 ? null : { x: x + by * dx, y: y + by * dy, turn: Math.atan2(dx, -dy) };
}

/** Land no wider than this between two waters is a pier or a breakwater (m). */
const MOLE_M = 55;
/** Land with water on both sides, in pieces of four corners each: from every side of the right waters to the one across from it. */
function narrowLand(w: Shapes, right: (i: number) => boolean, west: number, south: number, cellM: number): number[][] {
  const sides: { ax: number; ay: number; bx: number; by: number; nx: number; ny: number }[] = [], cells = new Map<number, number[]>(), key = (x: number, y: number) => Math.floor(x / MOLE_M) * 1e6 + Math.floor(y / MOLE_M);
  const cut = (a: number, b: number, end: number) => Math.min(Math.abs(a - end), Math.abs(a - end - cellM)) < 0.3 && Math.abs(a - b) < 0.3;
  for (let i = 0; i < count(w); i++) if (right(i)) for (let r = w.ring[i]; r < w.ring[i + 1]; r++) for (let k = w.start[r], j = w.start[r + 1] - 1; k < w.start[r + 1]; j = k++) {
    const dx = w.x[k] - w.x[j], dy = w.y[k] - w.y[j], l = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(l / 8));
    if (l < 0.01 || cut(w.x[j], w.x[k], west) || cut(w.y[j], w.y[k], south)) continue;
    for (let m = 0; m < n; m++) {
      const [ax, ay, bx, by] = [m / n, m / n, (m + 1) / n, (m + 1) / n].map((f, q) => (q % 2 ? w.y[j] + f * dy : w.x[j] + f * dx)), at = key((ax + bx) / 2, (ay + by) / 2), list = cells.get(at);
      if (list) list.push(sides.length); else cells.set(at, [sides.length]);
      // The water is on the left of its outline, and the land on the right.
      sides.push({ ax, ay, bx, by, nx: dy / l, ny: -dx / l });
    }
  }
  return sides.flatMap(({ ax, ay, bx, by, nx, ny }) => {
    const x = (ax + bx) / 2, y = (ay + by) / 2;
    let across = MOLE_M;
    for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const i of cells.get(key(x + a * MOLE_M, y + b * MOLE_M)) ?? []) {
      const s = sides[i], u = (s.ax + s.bx) / 2 - x, v = (s.ay + s.by) / 2 - y, out = u * nx + v * ny;
      if (out > 1 && out < across && Math.abs(u * ny - v * nx) < 9 && s.nx * nx + s.ny * ny < -0.5) across = out;
    }
    return across < MOLE_M ? [[ax, ay, bx, by, bx + nx * across, by + ny * across, ax + nx * across, ay + ny * across]] : [];
  });
}

/** Whether a place is inside the outline of a thing. */
function holds(s: Shapes, i: number, x: number, y: number): boolean {
  let within = false;
  for (let from = s.start[s.ring[i]], k = from, j = s.start[s.ring[i] + 1] - 1, end = j; k <= end; j = k++) if ((s.y[k] > y) !== (s.y[j] > y) && x < ((s.x[j] - s.x[k]) * (y - s.y[k])) / (s.y[j] - s.y[k]) + s.x[k]) within = !within;
  return within;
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

/** So near a track (m) openings in walls must have depth. */
const DEEP_M = 55;
/** Where the nearest track is from the middle of a house that is near one; null if it is not. */
function nearestTrack(outline: THREE.Vector2[], at: Place, { all }: Rails): THREE.Vector2 | null {
  const c = middleOf(outline), wide = Math.max(...outline.map((v) => v.distanceTo(c)));
  let least = Infinity, way: THREE.Vector2 | null = null;
  for (const t of all) {
    const x = t.x - at.x - c.x, y = t.y - at.y - c.y, d = Math.hypot(x, y);
    if (d - wide < DEEP_M && d < least) { least = d; way = new THREE.Vector2(x, y); }
  }
  return way;
}

/** How far from the middle of a track the wall stands that holds it up above another (m), and how far that one keeps clear of walls. */
export const HOLDS_AT_M = 3.15, CLEAR_M = 2.3, LOWER_M = 0.9;
const FALLS_M = 1;
/** Walls beside track whose ground was dug away for a lower one. */
function holdUp(walls: Walls, rails: Rails, x: number, y: number, sizeM: number, ground: GroundAt): void {
  const all = rails.all.filter((t) => t.x > x - 25 && t.x < x + sizeM + 25 && t.y > y - 25 && t.y < y + sizeM + 25), seen = new Set<string>();
  for (const side of [-1, 1]) {
    let points: number[] = [], foot: number[] = [], top: number[] = [];
    const lay = () => { walls.add({ points, foot, top, kind: "retaining_wall", paint: 0.95 }); points = []; foot = []; top = []; };
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1], b = all[i], l = Math.hypot(b.x - a.x, b.y - a.y), key = `${side} ${Math.round(b.x)} ${Math.round(b.y)}`;
      if (!l || l > 8 || !b.open || b.deck || b.x < x || b.y < y || b.x >= x + sizeM || b.y >= y + sizeM || seen.has(key)) { lay(); continue; }
      seen.add(key);
      const nx = (side * (b.y - a.y)) / l, ny = (-side * (b.x - a.x)) / l, near = all.filter((t) => t.open && t.z < b.z - LOWER_M && Math.abs(t.x - b.x) < 14 && Math.abs(t.y - b.y) < 14).map((t) => (t.x - b.x) * nx + (t.y - b.y) * ny).filter((d) => d > 0);
      const off = Math.min(HOLDS_AT_M, Math.min(...near) - CLEAR_M), px = b.x + nx * off, py = b.y + ny * off, bed = b.z - BED_M, low = Math.min(ground(px + nx * 1.2, py + ny * 1.2), ground(px, py));
      const inTheWay = all.some((t, k) => k > 0 && t.open && t.z < bed + 0.35 && t.z + 4.6 > low && Math.abs(t.x - px) < 9 && Math.abs(t.y - py) < 9 && Math.hypot(t.x - all[k - 1].x, t.y - all[k - 1].y) < 8 && edgeAway(px, py, [all[k - 1].x, all[k - 1].y, t.x, t.y]) < CLEAR_M - 0.3);
      if (!near.length || off < 1.6 || bed - low < FALLS_M || inTheWay) { lay(); continue; }
      points.push(px, py); foot.push(low - 0.6); top.push(bed + 0.35);
    }
    lay();
  }
}

export function mulberry(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
