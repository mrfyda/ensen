// MAP WORKER — draws the menu's map on a thread of its own, so that no key waits for it: the
// globe, the land, the network and its stations, the way of the train that is chosen, the
// trains that are on their way by the clock, and the lines of the films. It draws only while
// something on it changes.

import "./decoding.ts";
import * as THREE from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";

import zen500 from "../../assets/fonts/zen-latin-500.woff2?url";
import zen700 from "../../assets/fonts/zen-latin-700.woff2?url";
import ext500 from "../../assets/fonts/zen-latin-ext-500.woff2?url&no-inline";
import ext700 from "../../assets/fonts/zen-latin-ext-700.woff2?url&no-inline";
import { eased, mix, RAD } from "../route/camera-views.ts";
import { goneAt } from "../route/glide.ts";
import { eastAt, FOV, flown, framing, grown, hourAt, northAt, onGround, R, raisedAt, inBox, sum, sunFrom, upAt, whole } from "./earth.ts";
import { fileOf, landsOf, linesOn, makeGlobe, makeLand, sun } from "./map-land.ts";
import { BESIDE, Names } from "./map-names.ts";
import { Near } from "./map-near.ts";
import { Trains } from "./map-trains.ts";
import { cut, from, unstepped, Ways } from "./ways.ts";

import type { NetworkPaths } from "../../schemas/types.js";
import type { Aim, Line, Place, Vec } from "./earth.ts";
import type { Frame } from "./looks.ts";
import type { Land, LandName } from "./map-land.ts";
import type { Dot, Mark, Placed } from "./map-names.ts";
import type { Moving } from "./map-trains.ts";
import type { Track } from "./ways.ts";

export interface MapStation extends Place { id: string; name: string; /** As it is written there, if that is otherwise. */ local?: string; /** How much of a main station it is. */ weight: number }
/** The window (px), what of it is free of words, and where those stand (px). */
export interface MapSize { width: number; height: number; ratio: number; free: Frame["free"]; words: [left: number, top: number, right: number, bottom: number][] }
/** The calls of a train, by their stations' ids, the one it is taken up at, and the one where one gets off, if not the last. */
export interface Chosen { calls: string[]; at: number; to?: number; /** PROTOTYPE: its end can be dragged, and the map stands still for that. */ grips?: boolean }
/** What the map is there for. */
export type Shows =
  /** The stations, the one that is asked from, and the way of a train from there. */
  | { country: string; drive: Chosen | null; here: string }
  /** The trains of the country, by their keys the one that is chosen, and whether one goes along with that from close by. */
  | { country: string; train: string | null; along: boolean }
  /** The whole earth with these places on it, turned to one of them. */
  | { places: (Place & { id: string; name: string })[]; on: string }
  /** The line of a filmed Route and the stations of it; and the first and the last of a stretch that is being chosen. */
  | { film: string; stops: (Place & { name: string; end: boolean })[]; part?: [at: number, to: number]; /** PROTOTYPE: both ends can be dragged. */ grips?: number[] };
export type ToMap =
  /** Comes first, with where the ways over Portugal's network are. Nothing is fetched of the land before it is told what to show. */
  | { open: OffscreenCanvas; paths: string; size: MapSize; /** Goes nowhere by a flight. */ calm: boolean; shift: number }
  | { size: MapSize }
  /** A country that can be shown, and where the ways over its network are. */
  | { country: string; paths: string; stations: MapStation[] }
  | { shows: Shows }
  /** All that run in a country on the days about the one that is looked at. */
  | { trains: Moving[]; of: string }
  /** How far the menu's clock is from the real one (ms). */
  | { shift: number }
  | { drag: [dx: number, dy: number]; turning: boolean }
  | { zoom: number }
  /** PROTOTYPE: an end of the way is dragged, or let go of. */
  | { grip: "at" | "to" | null; x: number; y: number }
  /** Where the pointer is, or null where it is not on the map. */
  | { over: [x: number, y: number] | null }
  | { pick: [x: number, y: number] }
  | { rest: boolean }
  /** Down to where the drive begins, which usually takes so long to load (ms); or to the train that one goes along with, and then the words stay. */
  | { enter: number; beside: boolean };
/** `picked`: a station, a train or a place, whichever the map shows. */
export type FromMap = { ready: true } | { moves: boolean } | { over: string | null } | { picked: string } | { grip: "at" | "to"; call: number } | { failed: string };

const post = (message: FromMap) => (self as unknown as Worker).postMessage(message);
/** Not every picture of a fast screen: a large window takes longer than 8 ms, and the eye sees an uneven pace more than a slower one (ms). */
const PICTURE_MS = 15;
const FLIGHT_MS = 1300, FAR_FLIGHT_MS = 2600, SUN_MS = 30_000, FADES_MS = 500, FINEST = 2, LAND_WAITS_MS = 3000;
/** The land is looked at from no nearer and no further (km), and how near a pointer has to be to what it means (px). */
const NEAREST_KM = 12, FURTHEST_KM = 40_000, TO_POINT_PX = 20;
/** On the way into a cab it comes as near as the pictures of the land are sharp, and to a train beside it nearer, for it begins there from near by (km). */
const ENTER_KM = 26, BESIDE_KM = 15;
/** The whole of Portugal, and how a line is looked at: from the south, and from so near at most (km). Of another country it is seen as far as its stations go. */
const HOME = "portugal", COUNTRY = { lat: 39.5, lon: -8.25, tilt: 28, turn: 0, wideKm: 300, tallKm: 450 }, TILT = 36, NEAR_KM = 34;
/** Beside a train: from how near and how far, and from how low; and so for the line of a film. */
const ALONG = { range: [34, 70], tilt: 52 }, FILM = { tilt: 54, further: 1.12, nearest: 40, hour: 11 };
/** So many of the main stations are named from afar, and more from nearer (km). */
const NAMED: [number, number][] = [[14, Infinity], [50, 330], [150, 130], [Infinity, 60]];
/** From so near there is room for a station's other name as well (km). */
const BOTH_KM = 140;
/** The type of the names that are not in Latin letters, by country, and which letters that with the long marks has. */
const OWN_TYPE = import.meta.glob<string>("../../assets/fonts/zen-*.ttf", { query: "?url&no-inline", import: "default", eager: true }), LONG_MARKS = "U+0100-02FF";
/** A train goes on by no more than this from one picture to the next (px), nor does it wait longer for one (ms). */
const STEP_PX = 0.25, MOST_WAIT_MS = 500, TRAIL_PX = 30;

interface Spot { mark: Mark; at: THREE.Vector3; /** Named from no further than this (km). */ within: number; /** How much larger it is to a pointer (px). */ eases: number }
type Piece = LandName | "globe";
/** A country: the pieces of the earth that have all its stations, the smallest first; and once it has been shown its ways and the line of all its track. */
interface Own { id: string; paths: string; stations: MapStation[]; lands: LandName[]; asked: boolean; ways: Ways | null; net: LineMaterial | null }

let renderer: THREE.WebGLRenderer, names: Names, nears: Map<string, Near>, size: MapSize, calm = false, shift = 0, resting = false, looping = false, until = 0, last = 0, due = 0;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 1, 50_000);
const countries = new Map<string, Own>(), byId = new Map<string, MapStation>();
let moving: Moving[] = [], movesIn = HOME, trains: Trains | null = null, films: Record<string, [lon: number[], lat: number[]]> | null = null;
const pieces = new Map<Piece, Land | null>(), since = new Map<Land, number>(), lines: LineMaterial[] = [];
let ways: LineSegments2[] = [], spots: Spot[] = [], shows: Shows = { country: HOME, drive: null, here: "" }, seen: Placed[] = [], over: string | null = null, ready = false, bringing = false;
let aim: Aim = { ...COUNTRY, range: 1500 }, level = 0, flight: { a: Aim; b: Aim; levelA: number; sunA: THREE.Vector3; began: number; ms: number } | null = null, looksAt = "";
/** Whether the camera is on its way, and what waits until it is not. */
let onTheMove = false, waiting: (() => void)[] = [];
let entering: { usualMs: number; since: number; from: Aim; to: Aim; level: number; beside: boolean } | null = null, gone = 0, fastest = 0, moved = false;

const now = () => Date.now() + shift;
/** The country that is shown, and the ground of it. */
const own = () => countries.get("country" in shows ? shows.country : HOME)!;
const landOf = ({ lands }: Own) => pieces.get(lands[0]) ?? null, country = () => landOf(own());
/** The ground of a place, in the finest piece of country there is. */
const groundOf = (p: Place): Land | null => {
  let best: Land | null = null;
  for (const land of pieces.values()) if (land && inBox(land.heights.box, p) && (!best || land.heights.box[2] - land.heights.box[0] < best.heights.box[2] - best.heights.box[0])) best = land;
  return best;
};
const levelAt = (p: Place) => raisedAt(groundOf(p)?.heights ?? null, p.lat, p.lon);

function line(points: Float32Array, about: Vec, colour: string, width: number, opacity: number, order: number): LineSegments2 {
  const material = new LineMaterial({ color: colour, linewidth: width, transparent: true, opacity, depthTest: false, depthWrite: false }), it = new LineSegments2(new LineSegmentsGeometry().setPositions(points), material);
  it.position.set(...about);
  it.renderOrder = order;
  it.frustumCulled = false;
  material.resolution.set(size.width, size.height);
  lines.push(material);
  scene.add(it);
  return it;
}

/** The camera goes somewhere, or has come to a stand. */
function moves(now: boolean) {
  if (now !== onTheMove) post({ moves: onTheMove = now });
  if (!now) for (const go of waiting.splice(0)) go();
}
/** Nothing is on the move any more: the names go to whole pixels. */
function stand() {
  if (!onTheMove) return;
  moves(false);
  if (!resting) draw();
}
/** What holds the graphics up is done while nothing moves, or pictures would be late: Firefox draws for all of a page's canvases one after the other. `atMost`: waits no longer than this (ms). */
const still = (atMost?: number) => new Promise<void>((go) => {
  if (!onTheMove) return go();
  waiting.push(go);
  if (atMost) setTimeout(go, atMost);
});

/** Something has changed: draws, for so long. */
function poke(ms = 60) {
  until = Math.max(until, performance.now() + ms);
  if (!looping && !resting && ready) { looping = true; requestAnimationFrame(loop); }
}

function open({ open: canvas, paths, ...o }: Extract<ToMap, { open: OffscreenCanvas }>) {
  ({ size, calm, shift } = o);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x04060a);
  names = new Names(renderer);
  scene.add(names.mesh);
  nears = new Map(Near.all.map((of) => [of, new Near(of, renderer, still, poke)]));
  fit(size);
  type("500", zen500);
  type("700", zen700);
  countries.set(HOME, { id: HOME, paths, stations: [], lands: ["portugal", "iberia"], asked: false, ways: null, net: null });
  ask(own());
  void fileOf("films.json").then((r) => r.json()).then((lines) => { films = lines; arrived(); }).catch(failed);
}
function type(weight: string, url: string, unicodeRange?: string) {
  void new FontFace("Zen", `url(${url})`, { weight, ...(unicodeRange && { unicodeRange }) }).load().then((face) => { (self as unknown as { fonts: FontFaceSet }).fonts.add(face); names.forget(); poke(); });
}
/** Has the network of a country fetched, and the letters of its names, when it is first shown. */
function ask(it: Own) {
  if (it.asked) return;
  it.asked = true;
  const letters = [...new Set(it.stations.flatMap(({ local }) => [...local ?? ""]))].map((c) => `U+${c.codePointAt(0)!.toString(16)}`).join();
  if (letters) for (const [weight, ext] of [["500", ext500], ["700", ext700]]) { type(weight, ext, LONG_MARKS); type(weight, OWN_TYPE[`../../assets/fonts/zen-${it.id}-${weight}.ttf`], letters); }
  void openNetwork(it).catch(failed);
}
async function openNetwork(it: Own) {
  const [network, track] = await Promise.all([fetch(it.paths).then((r) => r.json() as Promise<NetworkPaths>), fileOf(it.id === HOME ? "track.json" : `track-${it.id}.json`).then((r) => r.json() as Promise<Track>)]);
  it.ways = new Ways(network, track);
  setOut();
  arrived();
  // A train of it could not be found before.
  if (it === own() && !moved) { looksAt = ""; go(); }
}
/** The trains go by the ways of their country, once those are there. */
function setOut() { const ways = countries.get(movesIn)?.ways; trains = ways ? new Trains(moving, ways) : null; }

const lineOf = (film: string): Line | null => (films?.[film] ? { lon: unstepped(films[film][0], 1e-5), lat: unstepped(films[film][1], 1e-5) } : null);
const endsOf = (stops: Place[], [at, to]: [number, number]): [Place, Place] => [stops[at], stops[to]];
const placesOf = ({ lon, lat }: Line): Place[] => Array.from(lon, (v, i) => ({ lon: v, lat: lat[i] }));
/** What of the earth is wanted to show something, the most needed first. */
function wanted(): Piece[] {
  if ("film" in shows) return [...landsOf(shows.stops), "globe"];
  if ("places" in shows) { const { places, on } = shows; return ["globe", ...landsOf(places.filter(({ id }) => id === on)).reverse()]; }
  return [...own().lands, "globe"];
}
async function bring() {
  if (bringing) return;
  bringing = true;
  try {
    for (let name; (name = wanted().find((it) => !pieces.has(it)));) {
      if (name === "globe") { scene.add(...await makeGlobe()); pieces.set(name, null); }
      else {
        await still(LAND_WAITS_MS);
        const land = await makeLand(name, nears.get(name));
        await still(LAND_WAITS_MS);
        pieces.set(name, land);
        since.set(land, ready ? performance.now() : -Infinity);
        scene.add(land.mesh);
      }
      arrived();
    }
  } finally { bringing = false; }
}

/** Something that was on its way is there. */
function arrived() {
  for (const it of countries.values()) { const land = landOf(it); if (!it.net && it.ways && land) it.net = line(linesOn(land, it.ways.all()), land.about, "#ffe9c9", 1.2, 0.55, 5).material; }
  light();
  if (!ready && canBeSeen()) {
    ready = true;
    go(true);
    draw();
    post({ ready: true });
  }
  poke();
}
function canBeSeen(): boolean {
  if ("film" in shows) return films !== null && wanted().slice(0, -1).every((name) => pieces.has(name));
  return "places" in shows ? pieces.has("globe") : own().ways !== null && country() !== null && own().stations.length > 0;
}

function fit(to: MapSize) {
  const other = !size || to.free.some((share, i) => share !== size.free[i]) || to.width !== size.width || to.height !== size.height;
  size = to;
  const { width, height } = size, ratio = Math.min(FINEST, size.ratio);
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height, false);
  names.fit(ratio);
  for (const m of lines) m.resolution.set(width, height);
  if (other && ready && !moved) { looksAt = ""; go(); }
  poke();
}

/** The train that is chosen among all, or whose way is lit. */
const chosen = () => ("train" in shows ? shows.train : null);
const along = () => "train" in shows && shows.along && shows.train !== null;

/** Lights the way that is chosen, and puts up the names that go with it. */
function light() {
  for (const way of ways.splice(0)) {
    scene.remove(way);
    way.geometry.dispose();
    lines.splice(lines.indexOf(way.material), 1);
    way.material.dispose();
  }
  const lit = (land: Land, it: Line) => { ways.push(line(linesOn(land, [it]), land.about, "#ffffff", 3, 0.96, 6)); };
  /** The rest of a way, of which a stretch is chosen. */
  const faint = (land: Land, rest: Line[]) => { ways.push(line(linesOn(land, rest), land.about, "#ffffff", 2, 0.34, 5)); };
  const spot = (mark: Mark, p: Place, within = Infinity, eases = 0): Spot => ({ mark, at: new THREE.Vector3(...onGround(groundOf(p)?.heights ?? null, p.lat, p.lon, 0.07)), within, eases });
  if ("places" in shows) {
    const { on } = shows;
    spots = shows.places.map((p) => spot({ id: p.id, name: p.name, rank: p.id === on ? 1 : 0, sure: p.id === on, bold: p.id === on, ring: p.id === on ? 13 : 9, type: p.id === on ? 20 : 15 }, p, Infinity, 6)).sort((a, b) => b.mark.rank - a.mark.rank);
  } else if ("film" in shows) {
    const it = lineOf(shows.film), land = groundOf(shows.stops[0]);
    if (it && land) {
      const [before, between, after] = shows.part ? cut(it, ...endsOf(shows.stops, shows.part)) : [null, it, null];
      lit(land, between);
      if (before && after) faint(land, [before, after]);
    }
    spots = shows.stops.map((p, i) => spot({ id: String(i), name: p.name, rank: p.end ? 1 : 0, sure: p.end, bold: p.end, ring: p.end ? 11 : 8, type: p.end ? 17 : 13.5 }, p)).sort((a, b) => b.mark.rank - a.mark.rank);
  } else {
    const here = own(), ground = country();
    if (!ground || !here.ways) return;
    const stops = "drive" in shows ? shows.drive?.calls.slice(shows.drive.at) ?? [] : moving.find(({ key }) => key === chosen())?.stops.split(",") ?? [];
    const whole = "drive" in shows ? shows.drive && here.ways.of(shows.drive.calls) : trains?.way(chosen() ?? "");
    const to = "drive" in shows ? shows.drive?.to : undefined;
    if (whole) lit(ground, from(whole, "drive" in shows ? whole.at[shows.drive!.at] : 0, to === undefined ? Infinity : whole.at[to]));
    if (whole && to !== undefined) faint(ground, [from(whole, whole.at[to])]);
    const called = new Set(stops), ends = [stops[0] ?? ("drive" in shows ? shows.here : ""), "drive" in shows && to !== undefined ? shows.drive!.calls[to] : stops.at(-1)], plain = "drive" in shows ? 4 : 2.6;
    const marked = (it: Own) => it.stations.map((s) => {
      const end = ends.includes(s.id), call = called.has(s.id);
      // Of the two ends of a stretch the one that is being chosen is named first.
      return { s, mark: { id: s.id, name: s.name, local: s.local, rank: end ? (to !== undefined && s.id === stops[0] ? Number.MAX_VALUE : Infinity) : call ? s.weight + it.stations.length * 1e9 : s.weight, sure: end, bold: end, ring: end ? 11 : call ? 8 : plain, type: end ? 17 : call || !stops.length || it !== here ? 13.5 : along() ? 12.5 : 0 }, call };
    }).sort((a, b) => b.mark.rank - a.mark.rank).map(({ s, mark, call }, nth) => spot(mark, s, call || mark.sure ? Infinity : NAMED.find(([most]) => nth < most)![1], Math.min(6, s.weight / 2000)));
    // To drive from there one may point at a station of any country.
    spots = [here, ...("drive" in shows ? [...countries.values()].filter((it) => it !== here) : [])].flatMap(marked);
  }
  poke();
}

// ── PROTOTYPE: the ends of the way as handles ──
interface Rail { key: string; points: THREE.Vector3[]; /** How far along it each point is, and each call. */ m: number[]; calls: number[] }
let rail: Rail | null = null, free: { end: "at" | "to"; point: THREE.Vector3 } | null = null;
/** The ends that can be dragged now, by the calls they are at. */
function gripsNow(): { at?: number; to: number } | null {
  if ("drive" in shows) return shows.drive?.grips ? { to: shows.drive.to ?? shows.drive.calls.length - 1 } : null;
  return "film" in shows && shows.grips && shows.part ? { at: shows.part[0], to: shows.part[1] } : null;
}
/** `part` of a film counts all its stations; only at `grips` it stops. */
function railNow(): Rail | null {
  const key = "drive" in shows ? shows.drive?.calls.join() : "film" in shows ? shows.film : undefined;
  if (!key) return null;
  if (rail?.key === key) return rail;
  let line: Line, m: number[] = [0], calls: number[];
  if ("drive" in shows) {
    const way = own().ways?.of(shows.drive!.calls);
    if (!way) return null;
    [line, m, calls] = [way, way.m, way.at];
  } else if ("film" in shows) {
    const rough = lineOf(shows.film);
    if (!rough) return null;
    const lon: number[] = [], lat: number[] = [], STEPS = 12;
    for (let i = 1; i < rough.lon.length; i++) for (let k = 0; k < STEPS; k++) { lon.push(mix(rough.lon[i - 1], rough.lon[i], k / STEPS)); lat.push(mix(rough.lat[i - 1], rough.lat[i], k / STEPS)); }
    line = { lon, lat };
    m = lon.map((_, i) => i);
    calls = shows.stops.map((p) => m.reduce((best, i) => (Math.hypot(lon[i] - p.lon, lat[i] - p.lat) < Math.hypot(lon[best] - p.lon, lat[best] - p.lat) ? i : best), 0));
  } else return null;
  const points = placesOf(line).map((p) => new THREE.Vector3(...onGround(groundOf(p)?.heights ?? null, p.lat, p.lon, 0.07)));
  return rail = { key, points, m: Array.from(m), calls };
}
function grip(end: "at" | "to" | null, x: number, y: number) {
  const ends = gripsNow(), it = railNow();
  if (!end || !ends || !it) { free = null; poke(); return; }
  const allowed = it.calls.map((_, i) => i).filter((i) => ("drive" in shows ? i > shows.drive!.at : "film" in shows && shows.grips!.includes(i) && (end === "at" ? i < ends.to : i > ends.at!)));
  const [low, high] = [it.calls[allowed[0]], it.calls[allowed.at(-1)!]];
  let best = -1, least = Infinity;
  it.points.forEach((p, i) => {
    if (it.m[i] < low || it.m[i] > high) return;
    const at = shown(p), away = at ? Math.hypot(at[0] - x, at[1] - y) : Infinity;
    if (away < least) [least, best] = [away, i];
  });
  if (best < 0) return;
  free = { end, point: it.points[best] };
  const call = allowed.reduce((a, b) => (Math.abs(it.calls[b] - it.m[best]) < Math.abs(it.calls[a] - it.m[best]) ? b : a));
  if (call !== ends[end]) post({ grip: end, call });
  poke();
}
/** The handles in the picture. */
function handles(): Placed[] {
  const ends = gripsNow();
  if (!ends) return [];
  return (["at", "to"] as const).flatMap((end) => {
    const call = ends[end], p = call === undefined ? null : "drive" in shows ? byId.get(shows.drive!.calls[call]) : "film" in shows ? shows.stops[call] : null, at = free?.end === end ? shown(free.point) : p && shown(new THREE.Vector3(...onGround(groundOf(p)?.heights ?? null, p.lat, p.lon, 0.07)));
    return at ? [{ x: at[0], y: at[1], eases: 8, mark: { id: `grip:${end}`, name: "", rank: Infinity, ring: 0, type: 0, grip: over === `grip:${end}` || free?.end === end ? "over" as const : "still" as const } }] : [];
  });
}

/** What the words leave of the window, across and up; and what of that is to be filled. */
const left = (): [number, number] => { const [from, top, to, foot] = size.free; return [to - from, foot - top]; }, FILLS = 0.8;
const room = () => left().map((share) => FILLS * share) as [number, number];
const placeOf = (key: string | null): Place | null => (key && trains?.one(key, now())?.at) || null;

/** From where what is shown is seen best. */
function best(): Aim {
  const aspect = size.width / size.height;
  if ("places" in shows) { const { places, on } = shows; return whole(places.find((p) => p.id === on) ?? COUNTRY, aspect, left()); }
  if ("film" in shows) {
    const it = lineOf(shows.film), { range, ...at } = framing(!it ? shows.stops : placesOf(shows.part && !shows.grips ? cut(it, ...endsOf(shows.stops, shows.part))[1] : it), aspect, room(), FILM.nearest);
    return { ...at, range: range * FILM.further, tilt: FILM.tilt, turn: 0 };
  }
  const at = along() && placeOf(chosen());
  if (at) return { ...at, range: Math.min(ALONG.range[1], Math.max(ALONG.range[0], (trains!.way(chosen()!)!.at.at(-1)! / 4000))) / Math.min(1, aspect), tilt: ALONG.tilt, turn: 0 };
  const calls = "drive" in shows && shows.drive ? shows.drive.calls.slice(shows.drive.at, (shows.drive.grips ? Infinity : shows.drive.to ?? Infinity) + 1) : [];
  if (calls.length) return { ...framing(calls.map((id) => byId.get(id)!), aspect, room(), NEAR_KM), tilt: TILT, turn: 0 };
  if (own().id !== HOME) return { ...framing(own().stations, aspect, room(), NEAR_KM), tilt: COUNTRY.tilt, turn: 0 };
  const [wide, high] = room(), one = 2 * Math.tan((FOV / 2) * RAD);
  return { ...COUNTRY, range: Math.max(COUNTRY.tallKm / one / high, COUNTRY.wideKm / one / aspect / wide) };
}

/** So far to the east or west it is another country (degrees). */
const ABROAD_DEG = 30;
/** Brings what is shown into the picture, unless the camera is there for the same already and has perhaps been moved. */
function go(atOnce = false) {
  const looks = "drive" in shows ? JSON.stringify(shows.drive?.grips ? { ...shows, drive: { ...shows.drive, to: 0 } } : shows) : "places" in shows ? `earth ${shows.on}` : "film" in shows ? [shows.film, ...(shows.grips ? ["grips"] : shows.part ?? [])].join(" ") : along() ? shows.train! : `country ${shows.country}`;
  if ((looks === looksAt && !atOnce) || !ready) return;
  looksAt = looks;
  moved = false;
  nearing = null;
  const b = best(), far = Math.abs(Math.log(b.range / aim.range)) > 1.5 || ("country" in shows && Math.abs(b.lon - aim.lon) > ABROAD_DEG);
  if (atOnce || calm) { aim = b; flight = null; } else flight = { a: { ...aim }, b, levelA: level, sunA: sun.value.clone(), began: performance.now(), ms: far ? FAR_FLIGHT_MS : FLIGHT_MS };
  if (flight) moves(true);
  poke(flight ? flight.ms + 60 : 60);
}

function place() {
  // On the way in the words are gone, and what is looked at comes to the middle.
  const { lat, lon, range, tilt, turn } = aim, { width: w, height: h } = size, [from, top, to, foot] = size.free, aside = [(1 - from - to) / 2, (1 - top - foot) / 2].map((share) => share * (1 - gone));
  const up = upAt(lat, lon), at = sum([up, R + level]), ahead = sum([northAt(lat, lon), Math.cos(turn * RAD)], [eastAt(lon), Math.sin(turn * RAD)]), c = Math.cos(tilt * RAD), s = Math.sin(tilt * RAD);
  camera.position.set(...sum([at, 1], [up, range * c], [ahead, -range * s]));
  camera.up.set(...sum([ahead, c], [up, s]));
  camera.lookAt(...at);
  const high = camera.position.length() - R;
  camera.near = Math.max(0.05, Math.min(range, high) * 0.2);
  camera.far = range * 3 + Math.sqrt(2 * R * high + high * high) * 1.6 + 300;
  camera.aspect = w / h;
  camera.setViewOffset(w, h, aside[0] * w, aside[1] * h, w, h);
  camera.updateMatrixWorld();
}

/** Where the sun is: a film was taken by day, and all else is seen as it is now. */
const sunny = (into: THREE.Vector3) => into.set(...sunFrom("film" in shows ? hourAt(now(), shows.stops[0].lon, FILM.hour) : now()));
const goal = new THREE.Vector3();

/** `t`: when the screen shows it, by whose beat all moves evenly. */
function draw(t = performance.now()) {
  const goes = along() ? placeOf(chosen()) : null;
  sunny(goal);
  if (entering) {
    const f = goneAt(t - entering.since, entering.usualMs);
    if (goes) Object.assign(entering.to, goes);
    aim = flown(entering.from, entering.to, f, grown(entering.from, entering.to, f));
    level = mix(entering.level, levelAt(entering.to), f);
    if (!entering.beside) gone = f;
    sun.value.copy(goal);
  } else if (flight) {
    const f = THREE.MathUtils.clamp((t - flight.began) / flight.ms, 0, 1), e = eased(f);
    if (goes) Object.assign(flight.b, goes);
    aim = flown(flight.a, flight.b, e);
    level = mix(flight.levelA, levelAt(flight.b), e);
    sun.value.copy(flight.sunA).lerp(goal, e).normalize();
    if (f === 1) flight = null;
  } else {
    if (nearing) {
      aim = { ...aim, range: nearing.to * (aim.range / nearing.to) ** Math.exp(Math.min(0, nearing.at - t) / NEARS_MS) };
      nearing.at = Math.max(nearing.at, t);
      if (Math.abs(Math.log(aim.range / nearing.to)) < 0.002) nearing = null; else poke();
    }
    if (goes) Object.assign(aim, goes);
    level = levelAt(aim);
    sun.value.copy(goal);
  }
  place();
  for (const [of, near] of nears) {
    if (!entering && pieces.has(of as LandName)) near.want(flight ? flight.b : aim);
    if (near.tick(t, !onTheMove)) poke();
  }
  const sky = THREE.MathUtils.smoothstep(aim.tilt, 25, 60) * (1 - THREE.MathUtils.smoothstep(aim.range, 300, 1200)), close = 1 - THREE.MathUtils.smoothstep(aim.range, 30, 220);
  const dim = "places" in shows || "film" in shows ? 0 : ways.length ? 0.45 : "train" in shows ? 0.3 : 0.2;
  for (const [land, began] of since) {
    const { sky: s, far, dim: d, close: c, there, white } = land.uniforms;
    [s.value, far.value, d.value, c.value, there.value, white.value] = [sky, aim.range, dim, close, Math.min(1, (t - began) / FADES_MS), land.snow && dim ? 0 : 1];
    if (there.value < 1) poke();
  }
  for (const { net } of countries.values()) if (net) net.linewidth = THREE.MathUtils.clamp(1.9 - Math.log10(aim.range / 30) * 0.75, 0.8, 2.4);
  const dots = "train" in shows ? going() : [];
  seen = look(dots);
  if (names.draw(seen, dots, onTheMove, t)) poke();
  renderer.render(scene, camera);
}

const v = new THREE.Vector3();
/** Where in the picture a place is, or null where it is not in it. */
function shown(p: THREE.Vector3): [number, number] | null {
  // The other side of the earth is not seen.
  if (p.dot(camera.position) < R * R && aim.range > 500) return null;
  v.copy(p).project(camera);
  const x = ((v.x + 1) / 2) * size.width, y = ((1 - v.y) / 2) * size.height;
  return v.z > 1 || x < -200 || x > size.width || y < -20 || y > size.height + 20 ? null : [x, y];
}

/** The trains in the picture; and how fast the fastest goes over it. */
function going(): Dot[] {
  const land = country(), kmPx = (2 * aim.range * Math.tan((FOV / 2) * RAD)) / size.height, on = chosen();
  fastest = 0;
  if (!trains || !land) return [];
  const at = (p: Place) => shown(new THREE.Vector3(...onGround(land.heights, p.lat, p.lon, 0.08)));
  return trains.out(now(), TRAIL_PX * kmPx * 1000, on).flatMap(({ train: { key, says, colour }, at: p, vel, trail }) => {
    const here = at(p);
    if (!here) return [];
    fastest = Math.max(fastest, vel / 1000 / kmPx);
    return { key, says, colour, x: here[0], y: here[1], trail: trail.flatMap((q) => { const to = at(q); return to ? [to] : []; }), on: key === on };
  });
}

/** A name there would run through the words of the page. */
const underWords = (x: number, y: number) => size.words.some(([left, top, right, bottom]) => x > left && x + BESIDE.x < right && Math.abs(y + BESIDE.y - (top + bottom) / 2) < (bottom - top + LINE_PX) / 2), LINE_PX = 20;

/** What is named or ringed in the picture, the first of it before the rest. */
function look(dots: Dot[]): Placed[] {
  const near = THREE.MathUtils.clamp(1.25 - Math.log10(aim.range / 60) * 0.62, 0.42, 1.25), out: Placed[] = [];
  for (const { mark, at, within, eases } of spots) {
    const to = shown(at);
    if (!to) continue;
    const [x, y] = to, pointed = mark.id === over, fixed = mark.sure || !byId.size || "places" in shows || "film" in shows;
    const it = { x, y, eases, mark: { ...mark, name: mark.local && (fixed || pointed || aim.range < BOTH_KM) ? `${mark.name} ${mark.local}` : mark.name, sure: pointed, ring: pointed ? Math.max(11, mark.ring) : mark.ring * (fixed ? 1 : near), type: pointed ? Math.max(17, mark.type) : aim.range < within && !underWords(x, y) ? mark.type : 0 } };
    if (pointed) out.unshift(it); else out.push(it);
  }
  out.unshift(...handles());
  for (const { key, says, x, y, on } of dots) if (key === over || (on && !along() && !underWords(x, y))) out.unshift({ x, y, eases: 0, mark: { id: key, name: says, rank: Infinity, ring: 0, type: 16, bold: true, sure: true } });
  return out;
}

function nearest([px, py]: [number, number]): string | null {
  if ("film" in shows && !shows.part) return null;
  let best: string | null = null, least = TO_POINT_PX;
  const all = "train" in shows ? going().map(({ key, x, y }) => ({ id: key, x, y, eases: 0 })) : seen.map(({ mark: { id }, x, y, eases }) => ({ id, x, y, eases }));
  for (const { id, x, y, eases } of all) {
    const away = Math.hypot(x - px, y - py) - eases;
    if (away < least) [best, least] = [id, away];
  }
  return best;
}

/** The time of a picture. Firefox tells it in whole milliseconds, more or less, and by that the camera would go now further and now less far: it goes on by what one takes on the whole. */
function evenly(t: number): number {
  const since = t - last;
  if (since > 2 * PICTURE_MS + 10) return beat = t;
  if (since < 1.4 * takes) takes += (since - takes) * 0.05;
  const steps = Math.max(1, Math.round(since / takes));
  beat += steps * takes;
  return beat += (t - beat) * (Math.abs(t - beat) > takes ? 1 : 0.05);
}
/** What a picture takes of late, and when the last one was, by an even clock (ms). */
let takes = 1000 / 60, beat = 0;

function loop(t: number) {
  if (resting || (!flight && !entering && performance.now() > until)) { looping = false; stand(); wait(); return; }
  requestAnimationFrame(loop);
  if (t - last < PICTURE_MS) return;
  draw(evenly(t));
  last = t;
}
/** The trains go on: the next picture is due when that can be seen. */
function wait() {
  clearTimeout(due);
  if (resting || !("train" in shows)) return;
  due = self.setTimeout(() => requestAnimationFrame(() => { if (!looping && !resting) { draw(); wait(); } }), Math.min(MOST_WAIT_MS, (STEP_PX / fastest) * 1000));
}
setInterval(() => poke(), SUN_MS);

function drag([dx, dy]: [number, number], turning: boolean) {
  // Beside a train one goes round it, and it stays where it is.
  if (turning || along()) aim = { ...aim, turn: aim.turn + dx * 0.3, tilt: Math.max(0, Math.min(72, aim.tilt - dy * 0.25)) };
  else {
    const km = (2 * aim.range * Math.tan((FOV / 2) * RAD)) / size.height, c = Math.cos(aim.turn * RAD), s = Math.sin(aim.turn * RAD), up = dy / Math.max(0.35, Math.cos(aim.tilt * RAD));
    aim = { ...aim, lat: Math.max(-80, Math.min(80, aim.lat + ((up * c + dx * s) * km) / 111)), lon: aim.lon + ((-dx * c + up * s) * km) / (111 * Math.cos(aim.lat * RAD)) };
  }
  byHand();
}
/** A wheel turns in steps, and the map glides after it (ms). */
const NEARS_MS = 70;
let nearing: { to: number; at: number } | null = null;
function zoom(by: number) {
  const to = Math.max(NEAREST_KM, Math.min(FURTHEST_KM, (nearing?.to ?? aim.range) * by));
  byHand();
  nearing = { to, at: nearing?.at ?? performance.now() };
}
/** It is moved by the hand, and stands when that has done nothing for so long (ms). */
const BY_HAND_MS = 200;
function byHand() {
  flight = null;
  moved = true;
  moves(true);
  poke(BY_HAND_MS);
}

/** Where a drive that is started now begins. */
function start(): Place {
  if ("drive" in shows) return byId.get(shows.drive?.calls[shows.drive.at] ?? shows.here) ?? COUNTRY;
  return "film" in shows ? shows.stops[shows.part?.[0] ?? 0] : placeOf(chosen()) ?? aim;
}
function enter(usualMs: number, beside: boolean) {
  if (!ready || calm || entering) return;
  const { lat, lon } = start();
  // From here on all that is fetched is for the drive, or for the world beside the train.
  for (const near of nears.values()) near.stop();
  entering = { usualMs, since: performance.now(), from: { ...aim }, to: { lat, lon, range: beside ? BESIDE_KM : ENTER_KM, tilt: 58, turn: aim.turn }, level, beside };
  moves(true);
  poke();
}

const failed = (err: unknown) => post({ failed: err instanceof Error ? err.stack ?? err.message : String(err) });
self.addEventListener("unhandledrejection", (e) => failed(e.reason));
self.onmessage = ({ data }: MessageEvent<ToMap>) => {
  if ("open" in data) open(data);
  else if ("size" in data) fit(data.size);
  else if ("stations" in data) {
    const { country: id, paths, stations } = data, lands = landsOf(stations);
    countries.set(id, Object.assign(countries.get(id) ?? { id, asked: false, ways: null, net: null }, { paths, stations, lands }));
    for (const s of stations) byId.set(s.id, s);
    arrived();
  }
  else if ("trains" in data) { moving = data.trains; movesIn = data.of; setOut(); light(); }
  else if ("shift" in data) { shift = data.shift; poke(); }
  else if ("shows" in data) {
    shows = data.shows;
    // Up again from a train that was gone along with.
    if (entering?.beside) { entering = null; looksAt = ""; }
    if ("country" in shows) ask(own());
    if (over) post({ over: over = null }); arrived(); go(); void bring().catch(failed);
  }
  else if ("drag" in data) drag(data.drag, data.turning);
  else if ("zoom" in data) zoom(data.zoom);
  else if ("grip" in data) grip(data.grip, data.x, data.y);
  else if ("pick" in data) { const id = nearest(data.pick); if (id) post({ picked: id }); }
  else if ("over" in data) { const id = data.over && nearest(data.over); if (id !== over) { post({ over: over = id }); poke(); } }
  else if ("enter" in data) enter(data.enter, data.beside);
  else { resting = data.rest; poke(); }
};
