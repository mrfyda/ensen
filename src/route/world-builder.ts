// WORLD BUILDER — makes the world of a run piece by piece, as it is asked to: a
// length of the railway, a tunnel, a tile of the land near the train, or a whole
// square of it as seen from afar. Runs in a worker (world-worker.ts).
//
// The railway comes from network/, the land and what stands on it from scenery/. Where
// there is no scenery the ground is level with the track and bare: a stand-in.
//
// Pure but for the canvases it paints maps on: files arrive through `sources`.

import * as THREE from "three";

import { MissingFile } from "../content/fetch-json.ts";
import { BED_M } from "./alignment.ts";
import { BridgeBook } from "./bridge-book.ts";
import { hungBridge } from "./hung-bridge.ts";
import { LandSquare } from "./land.ts";
import { settledBy, squareMesh, tileMesh, TILES } from "./land-mesh.ts";
import { GREEN_M, sward } from "./growth.ts";
import { BARE, BY_TRACK_M, CLEAR_M, HOLDS_AT_M, LOWER_M, mulberry, RASTER, SquareThings } from "./land-things.ts";
import { LandUse } from "./land-use.ts";
import { NearTrack } from "./near-track.ts";
import { RoadNet } from "./roads.ts";
import { createOverheadLine } from "./overhead-line.ts";
import { FIRST, kindOf, LOOKS } from "./plant-kinds.ts";
import { fieldAt, landColour, seasonOf, sownIn } from "./season.ts";
import { besidePath, Heaper, heapsOf, TRACKS_ROW_M, tracksBeside } from "./standing.ts";
import { TunnelBook } from "./tunnel-book.ts";
import { Tunnels } from "./tunnels.ts";
import { LIE_CELLS, lieOf } from "./water-sight.ts";
import { CHUNK_M, createPartsBuilder, lampLight } from "./world-parts.ts";

import type { Alignment, TrackPlan } from "./alignment.ts";
import type { Rock } from "./earth-look.ts";
import type { Digging, Heights } from "./land-mesh.ts";
import type { Grown } from "./growth.ts";
import type { Gates } from "./level-crossings.ts";
import type { Rails } from "./land-things.ts";
import type { Ground, RunTrack, Stretch } from "./near-track.ts";
import type { Place } from "./ribbon.ts";
import type { Box, Heap } from "./standing.ts";
import type { Bore } from "./tunnels.ts";
import type { Lie } from "./water-sight.ts";
import type { Board, Part, PartsBuilder } from "./world-parts.ts";
import type { NetworkBridges, NetworkCanopies, NetworkPiece, NetworkPlants, NetworkPlantsSquare, NetworkRoads, NetworkRoadsSquare, NetworkRock, NetworkTunnels, RailwayNetwork, Scenery, SceneryGround, SceneryThings } from "../../schemas/types.js";

export interface WorldSources {
  index: RailwayNetwork;
  piece(id: string): Promise<NetworkPiece>;
  /** Null where this copy of the game has none. */
  scenery: Scenery | null;
  /** Left out, no rock is shown. */
  rock?: NetworkRock;
  /** Left out, all bridges are of concrete. */
  bridges?: NetworkBridges;
  tunnels?: NetworkTunnels;
  /** Left out, all canopies are of steel. */
  canopies?: NetworkCanopies;
  /** Left out, roads are only painted on the ground. */
  roads?: { index: NetworkRoads; square(id: string): Promise<NetworkRoadsSquare> };
  /** Left out, what grows is what is usual in the region. */
  plants?: { index: NetworkPlants; square(id: string): Promise<NetworkPlantsSquare> };
  ground(id: string): Promise<SceneryGround>;
  things(id: string): Promise<SceneryThings>;
}

export interface WorldRun {
  track: RunTrack;
  /** Names of stations by their id, where the timetable spells them otherwise than the map. */
  names: Record<string, string>;
  sleeperSpacingM: number;
  /** Height of the contact wire above the rail (m). */
  wireM: number;
  /** The date of the drive, as 2026-12-28. Left out, it is winter. */
  day?: string;
}

/** Something to build. A length by its number, a tile and a square by their place, a tunnel by its name. */
/** Stones are made in lengths of this. */
export const STONES_M = 20;

export type Wanted = { what: "length"; id: number } | { what: "stones"; id: number } | { what: "tunnel" | "tile" | "square"; id: string };

/** A picture of the land, or in a browser without the means to paint one, none. */
type Picture = ImageBitmap | null;

export type Made = { centre: Place } & (
  | {
    what: "stones"; id: number; parts: Part[]; sward: Grown | null;
  }
  | {
    what: "length"; id: number; parts: Part[]; boards: Board[];
    tunnels: Bore[];
    /** Heights of the ground in rows across the path, how much platform lamps light the path at each, and how much there is roofed over. */
    ground: { across: number[]; z: Float32Array };
    lamps: number[];
    roofed: number[];
    /** How high it all stands, and where other tracks are, by rows across the path (standing.ts). */
    heaps: Heap[];
    beside: number[][];
  }
  | { what: "tunnel"; id: string; parts: Part[] }
  | { what: "tile"; id: string; ground: THREE.BufferGeometry; picture: Picture; marks: Picture; rock: Rock | null; houses: THREE.BufferGeometry | null; boards: Board[]; roads: THREE.BufferGeometry | null; gates: (Gates & { s: number | null })[]; walls: { stone: THREE.BufferGeometry | null; plaster: THREE.BufferGeometry | null; steel: THREE.BufferGeometry | null }; wet: number[]; lie: Lie; shore: Uint8Array<ArrayBuffer> | null; plants: Grown | null; heaps: Heap[] }
  | { what: "square"; id: string; ground: THREE.BufferGeometry[]; picture: Picture; houses: THREE.BufferGeometry[]; water: THREE.BufferGeometry | null; lie: Lie | null; hung: THREE.BufferGeometry | null }
);

/** What old houses are built of on some rocks. */
const STONE_OF: Partial<Record<Rock, "rubble" | "ashlar">> = { schist: "rubble", granite: "ashlar" };
/** Track is planned this much at a time. */
const STRETCH_M = 10 * CHUNK_M;
const STRETCHES_KEPT = 4;
/** Squares of land kept in memory: enough for the tiles round a train where four meet, and what is ahead. */
const SQUARES_KEPT = 9;
/** Rows of ground for the camera to keep above, every ROW_M. */
export const ROW_M = 10;
const ACROSS = [-160, -120, -90, -65, -48, -36, -27, -20, -14, -9, -5, 0, 5, 9, 14, 20, 27, 36, 48, 65, 90, 120, 160];
/** Where it is looked beside the path for roofs that keep the sky from a cab. */
const ROOFED_M = [-7, -4.5, -2.5, 0, 2.5, 4.5, 7];
/** What the ground is made of, for its shader (land-surfaces.ts): a meadow at 0, leaves and needles about 0.6, and soil from 0.8 on. */
const SURFACES: Record<string, number> = { open: 0.06, grass: 0, orchard: 0.1, olives: 0.2, vineyard: 0.24, scrub: 0.34, wood: 0.58, pines: 0.64, marsh: 0.1, sand: 0.8, rock: 0.8, bare: 0.44 }, IN_FIELD = [0, 0.16, 0.3, 1];
const NEAR_PX = 1024, TILE_PX = 512, SQUARE_PX = 512;
/** Metres after which the land's patches of drier and greener ground repeat: small ones, and large. */
const PATCHES_M = [1250, 10_000];
/** Metres of path left out of a tile's own business. */
const BY_TILE_M = 110;
export const TILE_M = 625;
/** How far out of its tile a thing can reach: a platform's roof is this long. */
const LONG_M = 320;
/** Lower plants than this (m) hide nothing. */
const HIDES_M = 1;
/** How far from the track houses have their doors and eaves. */
const CLOSE_M = 220;
/** So near the track the ground is fine enough along roads to end at their edges. */
const ROADS_FINE_M = 75;
/** A level crossing over several tracks has its middle this near the path at most (m). */
const BESIDE_PATH_M = 14;

export const boreId = (b: Bore) => `${Math.round(b.from)}:${b.left[0].toFixed(1)}`;

/** The ground as surveyed, with the banks of roads that climb to a bridge on it, and level under the roads near track. */
const onBanks = ({ land, things, roads }: Square, x: number, y: number) => { const z = Math.max(land.at(x, y), things?.bank(x, y) ?? -Infinity); return roads ? roads.settle(x, y, z) : z; };

interface Square { land: LandSquare; ground: SceneryGround; things: SquareThings | null; roads: RoadNet | null }

export class WorldBuilder {
  private readonly sources: WorldSources;
  private readonly run: WorldRun;
  private readonly track: NearTrack;
  private readonly land: Land;
  private readonly stretches = new Map<number, Promise<{ stretch: Stretch; tunnels: Tunnels; parts: PartsBuilder; rails: Rails; beside: Map<number, number[]> }>>();
  /** Points of the path in each tile. */
  private readonly along = new Map<string, number[]>();
  private readonly bridges: BridgeBook;
  private readonly linings: TunnelBook;
  private readonly rasters = new Map<string, Uint8ClampedArray>();
  private readonly canvas: ((px: number) => OffscreenCanvas) | null;
  private readonly patches: OffscreenCanvas[] = [];
  private readonly use: LandUse | null;
  private readonly season;
  private readonly tints = new Map<string, readonly [number, number, number]>();

  constructor(sources: WorldSources, run: WorldRun, canvas: ((px: number) => OffscreenCanvas) | null) {
    this.sources = sources; this.run = run; this.canvas = canvas; this.bridges = new BridgeBook(sources.bridges); this.linings = new TunnelBook(sources.tunnels);
    this.use = sources.plants ? new LandUse(sources.plants.index, sources.plants.square) : null; this.season = seasonOf(run.day);
    const names = new Map(sources.index.stops.map((s) => [s.id, s.name]));
    this.track = new NearTrack(run.track, sources.index, (id) => sources.piece(id), (stop) => run.names[stop] ?? names.get(stop) ?? stop, {
      at: (x, y) => this.land.at(x, y), near: (line, from, to) => this.land.along(line, from, to),
      roofs: (outline) => [...new Set(outline.flatMap((x, i) => (i % 2 ? [] : [this.land.things(x, outline[i + 1])])))].flatMap((things) => things?.roofsBy(outline) ?? []),
    } satisfies Ground);
    this.land = new Land(sources, this.track.line, (x, y) => this.bridges.hungRoad(x, y), this.use);
    const { points: p } = this.track.line;
    for (let i = 0; i < p.length / 2; i++) {
      const key = tileId(p[2 * i], p[2 * i + 1]), list = this.along.get(key);
      if (list) list.push(i); else this.along.set(key, [i]);
    }
  }

  /** A station's name as the timetable spells it, in Latin letters. */
  private nameOf(name: string): string {
    const stop = this.sources.index.stops.find((s) => s.name === name);
    return (stop && this.run.names[stop.id]?.split("\n").at(-1)) ?? name;
  }

  /** The driven path, from end to end. */
  get line(): Alignment { return this.track.line; }

  /** Points of the path in or right beside a tile. */
  pathNear(tile: string): number[] {
    const [tx, ty] = tile.split("_").map(Number);
    return this.pathIn(tx, ty);
  }

  /** Squares that ought to be there and are not. */
  get missing(): string[] { return this.land.missing; }

  async make(wanted: Wanted): Promise<Made> {
    if (wanted.what === "length") return this.length(wanted.id);
    if (wanted.what === "stones") return this.stones(wanted.id);
    if (wanted.what === "tile") return this.tile(wanted.id);
    if (wanted.what === "square") return this.square(wanted.id);
    return this.tunnel(wanted.id);
  }

  // ── The railway ──────────────────────────────────────────────────────────
  private stretch(n: number) {
    let made = this.stretches.get(n);
    if (!made) {
      made = this.plan(n);
      this.stretches.set(n, made);
      for (const old of this.stretches.keys()) if (this.stretches.size > STRETCHES_KEPT) this.stretches.delete(old);
      this.track.forget((n - 3) * STRETCH_M, (n + 4) * STRETCH_M);
    }
    return made;
  }

  private async plan(n: number) {
    const from = n * STRETCH_M, to = from + STRETCH_M, stretch = await this.track.stretch(from, to), { line } = stretch;
    const tunnels = new Tunnels(line, stretch.tunnels), overhead = createOverheadLine(line, stretch, tunnels, this.run.wireM, 0, [from, to], this.sources.roads && ((x, y) => this.land.onRoad(x, y)), (x, y) => (this.land.things(x, y)?.roofOver(x, y) ?? null) !== null);
    for (const p of stretch.platforms) for (let i = 0; i < p.outline.length; i += 2) this.land.things(p.outline[i], p.outline[i + 1])?.overPlatforms([p]);
    const rails = railsIn(stretch.laid), parts = createPartsBuilder({
      line, plan: stretch, tunnels, overhead, gaugeM: stretch.gaugeM, bed: stretch.bed, sleeperSpacingM: this.run.sleeperSpacingM, ownGround: false, lamps: true, sward: true, onRoad: this.sources.roads && ((x, y) => this.land.onRoad(x, y)), bridges: this.bridges, linings: this.linings,
      paved: () => (x, y) => this.bare(x, y),
      groundTint: (x, y) => this.tint(x, y),
      lies: (x, y) => settledBy(rails, x, y, this.land.at(x, y)),
      roofOver: (x, y) => this.land.things(x, y)?.roofOver(x, y) ?? null,
    });
    return { stretch, tunnels, parts, rails, beside: tracksBeside(line, stretch.tracks) };
  }

  private async length(key: number): Promise<Made> {
    const from = key * CHUNK_M, { stretch, parts: builder, beside } = await this.stretch(Math.floor(from / STRETCH_M)), { line } = stretch, centre = builder.centre(key);
    await this.land.along(line, from - 50, from + CHUNK_M + 50);
    await this.rasterNear(line, from, from + CHUNK_M);
    const parts: Part[] = [], boards: Board[] = [];
    for (const job of builder.jobs(key, centre)) { const made = job(); parts.push(...made.parts); boards.push(...made.boards); }
    const rows = CHUNK_M / ROW_M + 1, z = new Float32Array(rows * ACROSS.length), lamps: number[] = [], roofed: number[] = [];
    for (let r = 0; r < rows; r++) {
      const s = Math.max(line.start + 3, Math.min(line.length - 3, from + r * ROW_M)), { x, y, heading } = line.at(s), roof = (off: number) => { const u = x + Math.sin(heading) * off, v = y - Math.cos(heading) * off; return this.land.things(u, v)?.roofOver(u, v) ?? null; };
      lamps.push(lampLight(x, y, stretch.platforms) || builder.tunnelLamps(s));
      roofed.push(ROOFED_M.filter((off) => roof(off) !== null).length / ROOFED_M.length);
      ACROSS.forEach((off, c) => { z[r * ACROSS.length + c] = line.groundAt(s, off); });
    }
    const heaps = heapsOf(parts, centre, besidePath(line.points, line.indexAt(from), line.indexAt(from + CHUNK_M) + 1)), row = Math.round(from / TRACKS_ROW_M);
    return {
      what: "length", id: key, centre, parts: parts.map(settled), boards, tunnels: stretch.tunnels, ground: { across: ACROSS, z }, lamps, roofed,
      heaps, beside: Array.from({ length: CHUNK_M / TRACKS_ROW_M + 1 }, (_, r) => beside.get(row + r) ?? []),
    };
  }

  private async stones(id: number): Promise<Made> {
    const from = id * STONES_M, { stretch: { line }, parts, rails } = await this.stretch(Math.floor(from / STRETCH_M)), to = Math.min(line.length - 3, from + STONES_M), { x, y, z } = line.at((from + to) / 2), centre = { x, y, z };
    await this.land.along(line, from - 20, to + 20);
    await this.rasterNear(line, from, to);
    const beside = parts.grows(Math.floor(from / CHUNK_M)), grass = this.canvas && sward({
      from, to, at: centre, season: this.season, grows: (u, v, s, off) => !this.land.onRoad(u, v) && beside(u, v, s, off) && !this.land.things(u, v)?.onQuay(u, v, (a, b) => this.land.at(a, b), rails), into: () => -1e3, ground: (u, v) => this.groundAt(u, v), height: (u, v) => settledBy(rails, u, v, this.land.at(u, v)),
      place: (s, off) => { const p = line.at(Math.max(line.start + 1, s)); return { x: p.x + Math.sin(p.heading) * off, y: p.y - Math.cos(p.heading) * off }; },
    }, mulberry(id));
    return { what: "stones", id, centre, parts: parts.stones(from, to, centre), sward: grass };
  }

  private async tunnel(id: string): Promise<Made> {
    // Another worker may have come upon it: whoever is asked plans the track that its name says it begins in.
    const { stretch, parts } = await this.stretch(Math.max(0, Math.floor(parseInt(id) / STRETCH_M))), bore = stretch.tunnels.find((b) => boreId(b) === id);
    if (!bore) throw new Error(`no tunnel ${id} near the train`);
    const { line } = this.track, whole = new Tunnels(line, stretch.tunnels), { x, y, z } = line.at((bore.from + bore.to) / 2), centre = { x, y, z };
    for (const s of [bore.from, bore.to]) await this.land.along(line, s - 20, s + 20);
    return { what: "tunnel", id, centre, parts: (bore.from > stretch.line.start && bore.to < stretch.line.length ? parts : builderFor(line, stretch, whole, this.linings)).hollow(bore, centre).map(settled) };
  }

  // ── The land near the train ──────────────────────────────────────────────
  private async tile(id: string): Promise<Made> {
    const [tx, ty] = id.split("_").map(Number), x = tx * TILE_M, y = ty * TILE_M, square = await this.land.load(x + 1, y + 1);
    await this.land.near(x - 60, y - 60, x + TILE_M + 60, y + TILE_M + 60);
    const centre: Place = { x, y, z: Math.round(this.land.at(x + TILE_M / 2, y + TILE_M / 2)) }, ours = this.pathIn(tx, ty);
    let dig: Digging | null = null, platforms: TrackPlan["platforms"] = [], rails: Rails = NO_RAILS;
    if (ours.length) {
      const { line } = this.track, first = Math.floor(line.along[ours[0]] / STRETCH_M), last = Math.floor(line.along[ours[ours.length - 1]] / STRETCH_M);
      const near = await Promise.all([...new Set(ours.map((i) => Math.floor(line.along[i] / STRETCH_M)))].slice(0, last - first > 3 ? 2 : 4).map((n) => this.stretch(n)));
      platforms = [...new Map(near.flatMap((n) => n.stretch.platforms.filter((p) => !n.tunnels.hall(p))).map((p) => [p.outline.slice(0, 2).join(), p])).values()];
      const bores = [...new Map(near.flatMap((n) => n.stretch.tunnels).map((b) => [boreId(b), b])).values()];
      const tunnels = new Tunnels(line, bores);
      rails = railsIn(near.flatMap((n) => n.stretch.laid).filter((t) => t.x > x - LONG_M && t.x < x + TILE_M + LONG_M && t.y > y - LONG_M && t.y < y + TILE_M + LONG_M));
      if (bores.length) rails.roof = (u, v) => {
        const at = line.locate(u, v, (ours[0] + ours[ours.length - 1]) >> 1, ((ours[ours.length - 1] - ours[0]) >> 1) + 40);
        return Math.max(-Infinity, ...bores.map((b) => { const a = tunnels.across(b, at.s); return at.s > b.from && at.s < b.to && at.off > a.left - 0.5 && at.off < a.right + 0.5 ? a.z + a.roof + 0.7 : -Infinity; }));
      };
      const [r0, r1] = this.run.track.railed;
      dig = { line, railed: [line.along[r0], line.along[r1]], tunnels, ceiling: rails.ceiling, floor: rails.floor, apart: rails.apart, step: rails.step, points: [ours[0], ours[ours.length - 1]] };
    }
    const things = square?.things ?? null, surveyed = (u: number, v: number) => this.land.at(u, v), shore = things?.shore(x, y, TILE_M, surveyed, rails) ?? null, at = shore ? (u: number, v: number) => shore.settle(u, v, surveyed(u, v)) : surveyed;
    const { far, rail } = this.farFromPath(x, y);
    /** As the railway leaves it, for all that stands on it. */
    const lies = (u: number, v: number) => settledBy(rails, u, v, at(u, v));
    const heights: Heights = { at, square: () => square?.land ?? null, roads: square?.roads && far ? { uneven: (u, v, wide) => far(u, v) < ROADS_FINE_M && square.roads!.uneven(u, v, wide, lies), off: (u, v) => square.roads!.off(u, v) } : undefined }, ground = tileMesh(heights, centre, TILE_M, dig, shore);
    lampsOn(ground, centre, platforms.filter((p) => p.outline.some((_, i) => i % 2 === 0 && p.outline[i] > x - 20 && p.outline[i] < x + TILE_M + 20 && p.outline[i + 1] > y - 20 && p.outline[i + 1] < y + TILE_M + 20)));
    const raster = await this.raster(tx, ty), spans = things?.spans(x, y, TILE_M, centre, lies, rails, surveyed, !!STONE_OF[this.rockAt(x + TILE_M / 2, y + TILE_M / 2) ?? "earth"], (u, v) => this.coverAt(u, v) !== BARE && rails.apart(u, v) > 3.5);
    const plants = things && raster && far ? things.plants(x, y, TILE_M, centre, lies, raster, far, shore, rails.apart, rail, platforms, rails, surveyed) : null;
    const clear = (g: THREE.BufferGeometry | null) => (dig ? dig.tunnels.clear(g, centre) : g);
    const houses = clear(things?.houses(id, centre, lies, rails, (u, v) => far !== null && far(u, v) < CLOSE_M, platforms, STONE_OF[this.rockAt(x + TILE_M / 2, y + TILE_M / 2) ?? "earth"] ?? null) ?? null);
    const [stone, plaster, steel] = [spans?.stone, spans?.plaster, spans?.steel].map((g) => clear(g ?? null));
    const heaps = ours.length ? this.heaps(id, centre, ours, houses, [spans?.upright.solid, stone, plaster, steel], spans?.upright.thin ?? null, spans?.gates ?? [], plants, things) : [];
    return {
      what: "tile", id, centre, heaps, wet: things?.levels(x, y, TILE_M) ?? [], lie: lieOf(x, y, TILE_M, LIE_CELLS.tile, things?.waterIn(x, y, TILE_M, LIE_CELLS.tile) ?? [], lies), shore: shore?.picture() ?? null, ground: bounded(ground), picture: await this.picture(TILE_PX, x, y, TILE_M, square, false, raster), marks: await this.marks(ours.length ? NEAR_PX : TILE_PX, x, y, square, rails), rock: this.rockAt(x + TILE_M / 2, y + TILE_M / 2),
      houses: nullable(houses), boards: things?.names(id, centre, lies, rails, (name) => this.nameOf(name)) ?? [], roads: nullable(clear(spans?.roads ?? null)), gates: (spans?.gates ?? []).map((g) => ({ ...g, s: this.alongPath(g.x, g.y, ours) })), walls: { stone: nullable(stone), plaster: nullable(plaster), steel: nullable(steel) }, plants,
    };
  }

  /** How high what is in a tile stands, near the path. */
  private heaps(id: string, centre: Place, ours: number[], houses: THREE.BufferGeometry | null, built: (THREE.BufferGeometry | null | undefined)[], thin: THREE.BufferGeometry | null, gates: Gates[], plants: Grown | null, things: SquareThings | null): Heap[] {
    const [tx, ty] = id.split("_").map(Number), beside = besidePath(this.track.line.points, ours[0], ours[ours.length - 1]);
    const box: Box = [Math.max(beside[0], tx * TILE_M), Math.max(beside[1], ty * TILE_M), Math.min(beside[2], (tx + 1) * TILE_M), Math.min(beside[3], (ty + 1) * TILE_M)], heaper = new Heaper(box), trunks = new Heaper(box, true);
    if (houses) heaper.faces(houses, centre, true);
    for (const { outline, z } of things?.roofs(tx * TILE_M, ty * TILE_M, TILE_M) ?? []) heaper.under(outline, z);
    for (const g of built) if (g) heaper.faces(g, centre);
    if (thin) trunks.faces(thin, centre);
    // An arm is in the way both up and down.
    for (const { arms } of gates) for (const a of arms) { trunks.put(a.x, a.y, a.z, a.z + a.long); for (let m = 0; m < a.long; m++) trunks.put(a.x + m * Math.cos(a.turn), a.y + m * Math.sin(a.turn), a.z, a.z); }
    if (plants) for (let i = 0, { places: p, looks } = plants; i < p.length; i += 4) {
      const { crown: [wide, widest], low } = LOOKS[kindOf(looks[i])], high = p[i + 3], z = centre.z + p[i + 1];
      // A crown is as high above where it is widest as it hangs below that.
      if (high < HIDES_M || looks[i] >= FIRST.vine) continue;
      const from = z + (low ? 0 : Math.max(0, 2 * widest - 1) * high), x = centre.x + p[i], y = centre.y - p[i + 2];
      heaper.disc(x, y, wide * high, from, z + high);
      if (!low) trunks.put(x, y, null, from);
    }
    return [...heaper.done(), ...trunks.done()];
  }

  private async square(id: string): Promise<Made> {
    const { cellM } = this.sources.index, [x, y] = id.split("_").map((v) => Number(v) * cellM), square = await this.land.glance(id), centre = { x, y, z: 0 };
    if (!square) return { what: "square", id, centre, ground: [], picture: null, houses: [], water: null, lie: null, hung: null };
    await this.use?.near(x, y, x + cellM, y + cellM);
    const { land, things } = square, waters = new SquareThings(this.sources.scenery!, id, square.ground, null, TILE_M);
    return {
      what: "square", id, centre, ground: squareMesh(land).map(bounded), picture: await this.picture(SQUARE_PX, x, y, cellM, square, true),
      houses: (things?.town(centre, (u, v) => land.at(u, v)) ?? []).map(bounded), water: nullable(waters.waters(centre)), lie: lieOf(x, y, cellM, LIE_CELLS.square, waters.waterIn(x, y, cellM, LIE_CELLS.square), (u, v) => land.at(u, v)), hung: nullable(this.hung(x, y, cellM, centre)),
    };
  }

  /** The bridges of a square that are hung from cables. */
  private hung(x: number, y: number, sizeM: number, centre: Place): THREE.BufferGeometry | null {
    const [it] = this.bridges.hungIn(x, y, sizeM);
    return it ? hungBridge(it.body, it.towers, centre).geometry() : null;
  }

  /** How far along the path a place is that it runs through, or null if it does not. */
  private alongPath(x: number, y: number, near: number[]): number | null {
    if (!near.length) return null;
    const { s, off } = this.track.line.locate(x, y, (near[0] + near[near.length - 1]) >> 1, ((near[near.length - 1] - near[0]) >> 1) + 3);
    return Math.abs(off) < BESIDE_PATH_M ? s : null;
  }

  private pathIn(tx: number, ty: number): number[] {
    const { points: p } = this.track.line, x = tx * TILE_M, y = ty * TILE_M;
    return [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => this.along.get(`${tx + a}_${ty + b}`) ?? []))
      .filter((i) => p[2 * i] > x - BY_TILE_M && p[2 * i] < x + TILE_M + BY_TILE_M && p[2 * i + 1] > y - BY_TILE_M && p[2 * i + 1] < y + TILE_M + BY_TILE_M).sort((a, b) => a - b);
  }

  /** How far places in a tile are from the path, to the nearest few metres, or null where all of them are too far for plants; and how high the path is where it is nearest. */
  private farFromPath(x: number, y: number): { far: ((x: number, y: number) => number) | null; rail: (x: number, y: number) => number } {
    const { points: p, heights } = this.track.line, CELL = 625 / 40, n = 40, near: number[] = [], [tx, ty] = [Math.round(x / TILE_M), Math.round(y / TILE_M)];
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const i of this.along.get(`${tx + a}_${ty + b}`) ?? []) if (i % 2 === 0) near.push(p[2 * i], p[2 * i + 1], heights[i]);
    const grid = new Float32Array((n + 1) ** 2), high = new Float32Array((n + 1) ** 2), rail = (u: number, v: number) => high[Math.max(0, Math.min(n, Math.round((v - y) / CELL))) * (n + 1) + Math.max(0, Math.min(n, Math.round((u - x) / CELL)))];
    if (!near.length) return { far: null, rail };
    let least = Infinity;
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
      let d2 = Infinity;
      for (let i = 0; i < near.length; i += 3) { const own = (near[i] - x - c * CELL) ** 2 + (near[i + 1] - y - r * CELL) ** 2; if (own < d2) { d2 = own; high[r * (n + 1) + c] = near[i + 2]; } }
      least = Math.min(least, grid[r * (n + 1) + c] = Math.sqrt(d2));
    }
    return { rail, far: least > GREEN_M ? null : (u, v) => {
      const a = Math.max(0, Math.min(n - 0.001, (u - x) / CELL)), b = Math.max(0, Math.min(n - 0.001, (v - y) / CELL)), c = Math.floor(a), r = Math.floor(b), f = a - c, g = b - r, k = r * (n + 1) + c;
      return (grid[k] * (1 - f) + grid[k + 1] * f) * (1 - g) + (grid[k + n + 1] * (1 - f) + grid[k + n + 2] * f) * g;
    } };
  }

  // ── Pictures of the land ─────────────────────────────────────────────────
  /** With a `raster`, its alpha says what grass, litter or soil the ground has (`SURFACES`). */
  private async picture(px: number, x: number, y: number, sizeM: number, square: Square | null, far: boolean, raster: Uint8ClampedArray | null = null): Promise<Picture> {
    if (!this.canvas || !square) return null;
    const canvas = this.canvas(px), ctx = canvas.getContext("2d", { willReadFrequently: !!raster })!;
    ctx.fillStyle = landColour("open", this.season, x + sizeM / 2, y + sizeM / 2);
    ctx.fillRect(0, 0, px, px);
    square.things?.paint(ctx, x, y, sizeM, far, this.season);
    // No land is of one colour. The same patches near and far, so that nothing shows where one ends.
    ctx.globalCompositeOperation = "soft-light";
    for (const [k, wideM] of PATCHES_M.entries()) {
      const patches = ctx.createPattern(this.patches[k] ??= patchwork(this.canvas(256), k), "repeat")!, scale = (wideM * px) / sizeM / 256;
      patches.setTransform(new DOMMatrix([scale, 0, 0, scale, (-(x % wideM) * px) / sizeM, ((y % wideM) * px) / sizeM + px]));
      ctx.fillStyle = patches;
      ctx.fillRect(0, 0, px, px);
    }
    ctx.globalCompositeOperation = "source-over";
    if (!raster || !square.things) return canvas.transferToImageBitmap();
    const image = ctx.getImageData(0, 0, px, px), { data } = image, k = RASTER / px;
    for (let r = 0; r < px; r++) for (let c = 0; c < px; c++) {
      const { kind, field } = square.things.groundOf(raster, 4 * (Math.floor(r * k) * RASTER + Math.floor(c * k)));
      data[4 * (r * px + c) + 3] = Math.round(255 * (field ? IN_FIELD[field] : SURFACES[kind] ?? 0.1));
    }
    return createImageBitmap(image, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  }

  /** Where the roads and rows of vines of a tile are, and how near the track is. */
  private async marks(px: number, x: number, y: number, square: Square | null, rails: Rails): Promise<Picture> {
    if (!this.canvas || !square?.things) return null;
    // Painted by the processor, which is exact about how much of a pixel a line covers; a graphics card rounds it.
    const canvas = this.canvas(px), ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, px, px);
    square.things.marks(ctx, x, y, TILE_M, (u, v) => square.land.at(u, v));
    const image = ctx.getImageData(0, 0, px, px);
    byTrack(image.data, px, x, y, rails.all);
    return createImageBitmap(image, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  }

  private rockAt(x: number, y: number): Rock | null {
    const { rock } = this.sources;
    return rock?.cells[`${Math.floor(x / rock.cellM)}_${Math.floor(y / rock.cellM)}`] ?? null;
  }

  /** What covers each place of a tile, as a small picture of kinds. */
  private async raster(tx: number, ty: number): Promise<Uint8ClampedArray | null> {
    const id = `${tx}_${ty}`;
    let made = this.rasters.get(id);
    if (made) return made;
    const x = tx * TILE_M, y = ty * TILE_M, square = await this.land.load(x + 1, y + 1);
    if (!this.canvas || !square?.things) return null;
    await this.use?.near(x - 100, y - 100, x + TILE_M + 100, y + TILE_M + 100);
    const { canvas } = this, { things, land } = square, drawn = (draw: "mark" | "markUse") => {
      const ctx = canvas(RASTER).getContext("2d", { willReadFrequently: true })!;
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, RASTER, RASTER);
      things[draw](ctx, x, y, TILE_M, (u, v) => land.at(u, v), this.season);
      return ctx.getImageData(0, 0, RASTER, RASTER).data;
    };
    made = drawn("mark");
    SquareThings.settle(made);
    const { coverKinds } = this.sources.scenery!, M = TILE_M / RASTER;
    SquareThings.addUse(made, drawn("markUse"), 1 + coverKinds.indexOf("vineyard"), 1 + coverKinds.indexOf("farmland"), (i) => sownIn(fieldAt(x + ((i % RASTER) + 0.5) * M, y + (RASTER - Math.floor(i / RASTER) - 0.5) * M).seed, this.season));
    this.rasters.set(id, made);
    for (const old of this.rasters.keys()) if (this.rasters.size > 40) this.rasters.delete(old);
    return made;
  }

  private async rasterNear(line: Alignment, from: number, to: number): Promise<void> {
    const tiles = new Set<string>();
    for (let s = from; s <= to; s += 40) { const { x, y } = line.at(Math.max(line.start + 3, Math.min(line.length - 3, s))); for (const a of [-66, 0, 66]) for (const b of [-66, 0, 66]) tiles.add(tileId(x + a, y + b)); }
    await Promise.all([...tiles].map((id) => { const [tx, ty] = id.split("_").map(Number); return this.raster(tx, ty); }));
  }

  /** What covers a place: 0 for what the map says nothing of, BARE, or a kind of cover, counted from 1. */
  private coverAt(x: number, y: number): number {
    const tx = Math.floor(x / TILE_M), ty = Math.floor(y / TILE_M), r = this.rasters.get(`${tx}_${ty}`);
    if (!r) return 0;
    const c = Math.floor((x / TILE_M - tx) * RASTER), v = RASTER - 1 - Math.floor((y / TILE_M - ty) * RASTER);
    return r[4 * (v * RASTER + c)];
  }

  private groundAt(x: number, y: number): { kind: string; field: number } {
    const tx = Math.floor(x / TILE_M), ty = Math.floor(y / TILE_M), r = this.rasters.get(`${tx}_${ty}`), things = this.land.things(x, y);
    return r && things ? things.groundOf(r, 4 * ((RASTER - 1 - Math.floor((y / TILE_M - ty) * RASTER)) * RASTER + Math.floor((x / TILE_M - tx) * RASTER))) : { kind: "bare", field: 0 };
  }

  private bare(x: number, y: number): boolean {
    const cover = this.coverAt(x, y), kind = this.sources.scenery?.coverKinds[cover - 1];
    return cover === BARE || kind === "farmland" || kind === "sand" || kind === "vineyard";
  }

  private tint(x: number, y: number): readonly [number, number, number] {
    const kind = this.sources.scenery?.coverKinds[this.coverAt(x, y) - 1] ?? "open", key = `${kind} ${Math.round(x / 5000)} ${Math.round(y / 5000)}`;
    let tint = this.tints.get(key);
    if (!tint) { const c = new THREE.Color(landColour(kind, this.season, x, y)); this.tints.set(key, tint = [c.r, c.g, c.b]); }
    return tint;
  }
}

/** Smooth patches, drier and greener than the middle, that join up at the edges. */
function patchwork(canvas: OffscreenCanvas, seed: number): OffscreenCanvas {
  const n = canvas.width, ctx = canvas.getContext("2d")!, image = ctx.createImageData(n, n), random = mulberry(91 + seed);
  const layers = [8, 16, 32, 64].map((cells) => ({ cells, v: Array.from({ length: cells * cells }, random), w: Array.from({ length: cells * cells }, random) }));
  const at = (v: number[], cells: number, x: number, y: number) => {
    const u = (x / n) * cells, t = (y / n) * cells, i = Math.floor(u), j = Math.floor(t), ease = (f: number) => f * f * (3 - 2 * f), f = ease(u - i), g = ease(t - j), k = (a: number, b: number) => v[((j + b) % cells) * cells + ((i + a) % cells)];
    return (k(0, 0) * (1 - f) + k(1, 0) * f) * (1 - g) + (k(0, 1) * (1 - f) + k(1, 1) * f) * g - 0.5;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let light = 0, dry = 0;
    layers.forEach(({ cells, v, w }, i) => { light += at(v, cells, x, y) * 0.62 ** i; dry += at(w, cells, x, y) * 0.62 ** i; });
    image.data.set([128 + 62 * light + 34 * dry, 128 + 62 * light + 8 * dry, 128 + 62 * light - 22 * dry, 255], 4 * (y * n + x));
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

type Laid = Stretch["laid"][number];
const NO_RAILS: Rails = { apart: () => Infinity, floor: () => -Infinity, all: [], near: () => false, ceiling: () => Infinity, inTheWay: () => false };
/** Either side of a track the ground is level with its bed; from there a cutting rises, this much per metre. */
const LEVEL_M = 5.5, CUTTING = 1.5;
/** The ground before a wall lies so much over the bed of the track there; before one higher than the second there is a bank (m). */
const FOOT_UP_M = 0.1, HIGH_WALL_M = 5;

/** Half of what lies level under a track, how much a bank falls for every metre out from there, and how much of it stays where the ground beside was dug for a lower track. */
const SHELF_M = 3, BANK = 1 / 1.5, HELD_M = 1.4;
/** Two tracks no further apart in height than the first are on the same ground, and side by side no further than the second (m). */
const LEVEL_WITH_M = 0.15, STEP_M = 1.2, BESIDE_M = 4.6;

/** Finds the track near a place, by cells of a few metres. */
export function railsIn(all: Laid[]): Rails {
  const CELL = 12, cells = new Map<number, Laid[]>(), key = (i: number, j: number) => i * 1e6 + j;
  for (const t of all) {
    const k = key(Math.floor(t.x / CELL), Math.floor(t.y / CELL)), list = cells.get(k);
    if (list) list.push(t); else cells.set(k, [t]);
  }
  const after = new Map(all.flatMap((t, i): [Laid, Laid][] => (i && Math.hypot(t.x - all[i - 1].x, t.y - all[i - 1].y) < 8 ? [[all[i - 1], t]] : [])));
  const each = (x: number, y: number, see: (t: Laid, d: number) => void) => {
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
    // Its points are 5 m apart, so a track can pass nearer than any of them.
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of cells.get(key(i + a, j + b)) ?? []) see(t, Math.sqrt(Math.max(0, (t.x - x) ** 2 + (t.y - y) ** 2 - 6)));
  };
  /** `foot` is how high the ground lies before the wall, up to `free` metres from it: as level as the bed of the track there. */
  type Held = NonNullable<ReturnType<NonNullable<Rails["step"]>>> & { foot: number; free: number };
  let held: Map<number, Held[]> | null = null;
  /** Along every track that a wall holds up above another: where the ground stops (land-things.ts builds the wall). */
  function holding(): Map<number, Held[]> {
    const out = new Map<number, Held[]>();
    for (const [t, u] of after) {
      if (!t.open || t.deck) continue;
      const l = Math.hypot(u.x - t.x, u.y - t.y) || 1, lower = [Infinity, Infinity], beds = [0, 0], nx = (u.y - t.y) / l, ny = (t.x - u.x) / l;
      each(t.x, t.y, (o) => { const at = (o.x - t.x) * nx + (o.y - t.y) * ny; if (o.open && o.z < t.z - LOWER_M && Math.abs(o.x - t.x) < 14 && Math.abs(o.y - t.y) < 14) { const k = at > 0 ? 1 : 0; if (Math.abs(at) < lower[k]) { lower[k] = Math.abs(at); beds[k] = o.z - BED_M; } } });
      for (const k of [0, 1]) {
        const off = Math.min(HOLDS_AT_M, lower[k] - CLEAR_M) - 0.12, side = k ? 1 : -1;
        if (lower[k] === Infinity || off < 1.45) continue;
        const it = { x: t.x + nx * side * off, y: t.y + ny * side * off, nx: nx * side, ny: ny * side, z: t.z - BED_M, foot: beds[k] + FOOT_UP_M, free: lower[k] - off }, id = key(Math.floor(it.x / CELL), Math.floor(it.y / CELL)), list = out.get(id);
        if (list) list.push(it); else out.set(id, [it]);
      }
    }
    return out;
  }
  /** Every wall near a place that holds up a track: how far out before it that is, and how far along it from the point that is known. */
  const walls = (x: number, y: number, see: (h: Held, out: number, along: number) => void) => {
    held ??= holding();
    if (held.size) for (let i = Math.floor(x / CELL) - 1, to = i + 2; i <= to; i++) for (let j = Math.floor(y / CELL) - 1, up = j + 2; j <= up; j++) for (const h of held.get(key(i, j)) ?? []) { const along = Math.abs((x - h.x) * h.ny - (y - h.y) * h.nx); if (along < 7) see(h, (x - h.x) * h.nx + (y - h.y) * h.ny, along); }
  };
  /** No earth lies against the foot of a wall that holds up another track; past its end it rises as in a cutting. */
  const footAt = (x: number, y: number) => { let foot = Infinity; walls(x, y, (h, out, along) => { if (out > 0 && out < h.free && h.z - h.foot < HIGH_WALL_M) foot = Math.min(foot, h.foot + Math.max(0, along - 2.6) * CUTTING); }); return foot; };
  return {
    all,
    floor(x, y) {
      let bank = -Infinity, dug = Infinity, held = -Infinity, low = Infinity;
      each(x, y, (t, d) => {
        if (!t.open) return;
        dug = Math.min(dug, t.z - BED_M + Math.max(0, d - LEVEL_M) * CUTTING);
        if (t.deck) return;
        bank = Math.max(bank, t.z - BED_M - Math.max(0, d - SHELF_M) * BANK);
        if (d < HELD_M && t.z > held) { held = t.z; low = d; }
      });
      if (held > -Infinity) each(x, y, (t, d) => { if (t.open && t.z < held - LEVEL_WITH_M && (d < low + 1 || (t.z > held - STEP_M && d < BESIDE_M))) held = -Infinity; });
      return Math.max(bank > -Infinity ? Math.min(bank, dug, footAt(x, y)) : bank, held - BED_M);
    },
    apart(x, y) {
      let least = Infinity;
      each(x, y, (t) => {
        const u = after.get(t) ?? t, dx = u.x - t.x, dy = u.y - t.y, f = Math.max(0, Math.min(1, ((x - t.x) * dx + (y - t.y) * dy) / (dx * dx + dy * dy || 1)));
        if (t.open) least = Math.min(least, Math.hypot(t.x + f * dx - x, t.y + f * dy - y));
      });
      return least;
    },
    step(x, y) {
      let best: Held | null = null, least = 4;
      walls(x, y, (h, out, along) => { if (along < 4 && Math.abs(out) < least) { least = Math.abs(out); best = h; } });
      return best;
    },
    near(x, y) { let is = false; each(x, y, (_, d) => { is ||= d < 3; }); return is; },
    inTheWay(x, y, low, high) { let is = false; each(x, y, (t, d) => { is ||= d < 2 && low < t.z + 4.8 && high > t.z - 0.4; }); return is; },
    ceiling(x, y) { let most = Infinity; each(x, y, (t, d) => { if (t.open) most = Math.min(most, t.z - BED_M + Math.max(0, d - LEVEL_M) * CUTTING); }); return most < Infinity ? Math.min(most, footAt(x, y)) : most; },
  };
}

/** Writes into the fourth part of a picture of a tile, north up, how near each place is to track in the open: 255 on it, and 0 from BY_TRACK_M on. */
function byTrack(data: Uint8ClampedArray, px: number, x: number, y: number, all: Laid[]): void {
  const scale = px / TILE_M, reach = BY_TRACK_M;
  for (let i = 3; i < data.length; i += 4) data[i] = 0;
  for (let k = 1; k < all.length; k++) {
    const a = all[k - 1], b = all[k], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    if (!a.open || !b.open || l2 > 64 || !l2) continue;
    const [c0, c1] = [Math.min(a.x, b.x) - reach - x, Math.max(a.x, b.x) + reach - x].map((v) => Math.max(0, Math.min(px, Math.round(v * scale))));
    const [r0, r1] = [y + TILE_M - Math.max(a.y, b.y) - reach, y + TILE_M - Math.min(a.y, b.y) + reach].map((v) => Math.max(0, Math.min(px, Math.round(v * scale))));
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
      const u = x + (c + 0.5) / scale, v = y + TILE_M - (r + 0.5) / scale, t = Math.max(0, Math.min(1, ((u - a.x) * dx + (v - a.y) * dy) / l2)), d = Math.hypot(a.x + t * dx - u, a.y + t * dy - v), at = 4 * (r * px + c) + 3;
      if (d < reach) data[at] = Math.max(data[at], 255 * (1 - d / reach));
    }
  }
}

const tileId = (x: number, y: number) => `${Math.floor(x / TILE_M)}_${Math.floor(y / TILE_M)}`;

/** A builder that can hollow out a tunnel longer than the stretch it was found in. */
function builderFor(line: Alignment, stretch: Stretch, tunnels: Tunnels, linings: TunnelBook): PartsBuilder {
  const none: TrackPlan = { ...stretch, path: line.points, pathZ: line.heights, railed: [0, 1], tracks: [], bridges: [], platforms: [], tunnels: [], pathWires: [] };
  return createPartsBuilder({ line, plan: none, tunnels, overhead: { rows: [], held: () => [], build: () => { throw new Error("no wires here"); } }, gaugeM: stretch.gaugeM, sleeperSpacingM: 1, ownGround: false, lamps: false, linings });
}

// ── The land's heights ──────────────────────────────────────────────────────
class Land {
  readonly missing: string[] = [];
  private readonly sources: WorldSources;
  private readonly cellM: number;
  private readonly known: Map<string, boolean>;
  private readonly asked = new Map<string, Promise<Square | null>>();
  private readonly there = new Map<string, Square>();
  private last: Square | null = null;
  private readonly standIn: (x: number, y: number) => number;

  private readonly hung: (x: number, y: number) => number | null;

  private readonly use: LandUse | null;

  constructor(sources: WorldSources, line: Alignment, hung: (x: number, y: number) => number | null, use: LandUse | null) {
    this.sources = sources; this.hung = hung; this.use = use;
    this.cellM = sources.index.cellM;
    this.known = new Map(sources.scenery?.pieces.map((p) => [p.id, p.things]));
    this.standIn = levelWith(line);
  }

  at(x: number, y: number): number {
    const { cellM } = this;
    if (this.last && x >= this.last.land.x && y >= this.last.land.y && x < this.last.land.x + cellM && y < this.last.land.y + cellM) return onBanks(this.last, x, y);
    const square = this.there.get(`${Math.floor(x / cellM)}_${Math.floor(y / cellM)}`);
    if (!square) return this.standIn(x, y);
    this.last = square;
    return onBanks(square, x, y);
  }

  /** Whether a road lies at a place, or right beside it. */
  onRoad(x: number, y: number): boolean { return (this.there.get(`${Math.floor(x / this.cellM)}_${Math.floor(y / this.cellM)}`)?.roads?.off(x, y) ?? 1) < 0; }

  /** What stands in the square of a place, if that is loaded. */
  things(x: number, y: number): SquareThings | null { return this.there.get(`${Math.floor(x / this.cellM)}_${Math.floor(y / this.cellM)}`)?.things ?? null; }

  async load(x: number, y: number): Promise<Square | null> {
    const id = `${Math.floor(x / this.cellM)}_${Math.floor(y / this.cellM)}`;
    if (!this.known.has(id)) return null;
    let asked = this.asked.get(id);
    if (asked) { this.asked.delete(id); this.asked.set(id, asked); return asked; }        // now the one used last
    asked = this.fetch(id);
    this.asked.set(id, asked);
    for (const old of this.asked.keys()) if (this.asked.size > SQUARES_KEPT) { this.asked.delete(old); this.there.delete(old); }
    return asked;
  }

  /** A square that is only wanted once: it takes no other's place in memory. */
  glance(id: string): Promise<Square | null> {
    return this.asked.get(id) ?? (this.known.has(id) ? this.fetch(id, false) : Promise.resolve(null));
  }

  private async fetch(id: string, near = true): Promise<Square | null> {
    const { scenery, roads } = this.sources, or = async <T>(what: string, file: Promise<T>): Promise<T | null> => {
      try { return await file; } catch (err) {
        if (!(err instanceof MissingFile)) throw err;
        this.missing.push(`${what} is missing: ${err.message}`);
        return null;
      }
    };
    const [ground, things, ways] = await Promise.all([or("The land here", this.sources.ground(id)), this.known.get(id) ? or("What stands on the land here", this.sources.things(id)) : null, near && roads?.index.squares.includes(id) ? or("The roads here", roads.square(id)) : null]);
    if (!ground) return null;
    const square = { land: new LandSquare(ground, this.cellM), ground, things: things && new SquareThings(scenery!, id, ground, things, TILE_M, this.use), roads: ways && new RoadNet(roads!.index, ways, this.cellM) };
    if (square.things) square.things.near = square.roads;
    for (const { near: [x, y] } of this.sources.canopies?.concrete ?? []) square.things?.castConcrete(x, y);
    if (ways?.bridges) square.things?.addBridges({ ...ways.bridges, kind: ways.bridges.kind.map((k) => roads!.index.kinds[k]) });
    square.things?.climb((x, y) => square.land.at(x, y), this.hung);
    if (this.asked.has(id)) this.there.set(id, square);
    return square;
  }

  async near(x0: number, y0: number, x1: number, y1: number): Promise<void> {
    const jobs: Promise<unknown>[] = [];
    for (let i = Math.floor(x0 / this.cellM); i <= Math.floor(x1 / this.cellM); i++) for (let j = Math.floor(y0 / this.cellM); j <= Math.floor(y1 / this.cellM); j++) jobs.push(this.load((i + 0.5) * this.cellM, (j + 0.5) * this.cellM));
    await Promise.all(jobs);
  }

  /** The land under a stretch of the path, and a little to its sides. */
  async along(line: Alignment, from: number, to: number): Promise<void> {
    const p = line.points, squares = new Set<string>(), i1 = line.indexAt(to) + 1;
    for (let i = line.indexAt(from); i <= i1; i += 10) {
      const k = 2 * Math.min(i, p.length / 2 - 1);
      for (const a of [-170, 170]) for (const b of [-170, 170]) squares.add(`${Math.floor((p[k] + a) / this.cellM)}_${Math.floor((p[k + 1] + b) / this.cellM)}`);
    }
    await Promise.all([...squares].map((id) => { const [i, j] = id.split("_").map(Number); return this.load((i + 0.5) * this.cellM, (j + 0.5) * this.cellM); }));
  }
}

/** Ground level with the nearest part of the path, less the ballast, for want of a survey. */
function levelWith(line: Alignment): (x: number, y: number) => number {
  const CELL = 500, cells = new Map<string, number[]>(), p = line.points;
  for (let i = 0; i < p.length / 2; i += 4) {
    const key = `${Math.floor(p[2 * i] / CELL)}_${Math.floor(p[2 * i + 1] / CELL)}`, list = cells.get(key);
    if (list) list.push(i); else cells.set(key, [i]);
  }
  return (x, y) => {
    const u = Math.floor(x / CELL), v = Math.floor(y / CELL);
    let best = Infinity, z = line.heights[0];
    for (let ring = 0; ring < 24 && best > ((ring - 1) * CELL) ** 2; ring++) {
      for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== ring) continue;
        for (const i of cells.get(`${u + a}_${v + b}`) ?? []) {
          const d = (p[2 * i] - x) ** 2 + (p[2 * i + 1] - y) ** 2;
          if (d < best) { best = d; z = line.heights[i]; }
        }
      }
    }
    return z - BED_M;
  };
}

// ── Made ready to be drawn, so that the page has nothing left to work out ──────
function bounded(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeBoundingSphere();
  g.boundingBox = null;
  return g;
}
const nullable = (g: THREE.BufferGeometry | null) => g && bounded(g);

function settled(p: Part): Part {
  if (p.geometry) { bounded(p.geometry); return p; }
  return { ...p, places: p.places && matrices(p.places, p.surface === "grass" ? 1.7 : 1), placed: true };
}

/** Places given as x, y, z, heading and size, as the matrices the graphics card wants. */
function matrices(places: ArrayLike<number>, wide: number): Float32Array {
  const n = places.length / 5, out = new Float32Array(16 * n);
  for (let i = 0; i < n; i++) {
    const h = places[5 * i + 3], k = places[5 * i + 4], c = Math.cos(h) * k * wide, s = Math.sin(h) * k * wide;
    out.set([c, 0, -s, 0, 0, k, 0, 0, s, 0, c, 0, places[5 * i], places[5 * i + 1], places[5 * i + 2], 1], 16 * i);
  }
  return out;
}

/** Tells the ground how much platform lamps light it. */
function lampsOn(g: THREE.BufferGeometry, centre: Place, platforms: TrackPlan["platforms"]): void {
  if (!platforms.length) return;
  const at = g.getAttribute("position"), lamp = new Float32Array(at.count);
  for (let i = 0; i < at.count; i++) lamp[i] = lampLight(at.getX(i) + centre.x, centre.y - at.getZ(i), platforms);
  g.setAttribute("lamp", new THREE.BufferAttribute(lamp, 1));
}

/** Tiles near a place, nearest first: `reach` metres to their middle. */
export function tilesNear(x: number, y: number, reach: number): string[] {
  const out: { id: string; d: number }[] = [], n = Math.ceil(reach / TILE_M), tx = Math.floor(x / TILE_M), ty = Math.floor(y / TILE_M);
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
    const d = Math.hypot((tx + a + 0.5) * TILE_M - x, (ty + b + 0.5) * TILE_M - y);
    if (d < reach) out.push({ id: `${tx + a}_${ty + b}`, d });
  }
  return out.sort((a, b) => a.d - b.d).map((t) => t.id);
}

export { TILES };
