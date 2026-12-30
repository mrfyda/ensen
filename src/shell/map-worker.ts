// MAP WORKER — draws the menu's map on a thread of its own, so that no key waits for it: the
// globe, the land, the network, the stations and the way of the train that is chosen. It
// draws only while something on it changes.

import "./decoding.ts";
import * as THREE from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";

import zen500 from "../../assets/fonts/zen-latin-500.woff2?url";
import zen700 from "../../assets/fonts/zen-latin-700.woff2?url";
import { eased } from "../route/camera-views.ts";
import { glideAt } from "../route/glide.ts";
import { FOV, flown, framing, northAt, eastAt, onGround, R, RAD, sum, sunFrom, upAt } from "./earth.ts";
import { fileOf, linesOn, makeGlobe, makeLand, sun } from "./map-land.ts";
import { Names } from "./map-names.ts";
import { from, Ways } from "./ways.ts";

import type { NetworkPaths } from "../../schemas/types.js";
import type { Glide } from "../route/glide.ts";
import type { Aim, Place, Vec } from "./earth.ts";
import type { Land } from "./map-land.ts";
import type { Mark, Placed } from "./map-names.ts";
import type { Track } from "./ways.ts";

export interface MapStation extends Place { id: string; name: string; /** How much of a main station it is. */ weight: number }
/** `covered`: how much of the window the words take, at its left and at its foot (px). */
export interface MapSize { width: number; height: number; ratio: number; covered: [left: number, foot: number] }
/** The calls of a train, by their stations' ids, and the one it is taken up at. */
export interface Chosen { calls: string[]; at: number }
export type ToMap =
  | { open: OffscreenCanvas; names: OffscreenCanvas; paths: string; stations: MapStation[]; size: MapSize; still: boolean; shift: number }
  | { size: MapSize }
  | { choose: Chosen | null; here: string }
  | { drag: [dx: number, dy: number]; turning: boolean }
  | { zoom: number }
  /** Where the pointer is, or null where it is not on the map. */
  | { over: [x: number, y: number] | null }
  | { pick: [x: number, y: number] }
  | { rest: boolean }
  /** Down to where the train is taken up, as far as the drive has come with loading. */
  | { enter: Glide };
export type FromMap = { ready: true } | { over: string | null } | { picked: string } | { failed: string };

const post = (message: FromMap) => (self as unknown as Worker).postMessage(message);
const PICTURE_MS = 15, FLIGHT_MS = 1300, SUN_MS = 30_000, FINEST = 1.5;
/** The land is looked at from no nearer and no further (km), and how near a pointer has to be to a station (px). */
const NEAREST_KM = 12, FURTHEST_KM = 17_000, TO_POINT_PX = 20;
/** On the way into a cab it comes as near as the pictures of the land are sharp (km). */
const ENTER_KM = 26;
/** The whole country, and how a line is looked at: from the south, and from so near at most (km). */
const COUNTRY: Aim = { lat: 39.55, lon: -8.25, range: 990, tilt: 28, turn: 0 }, TILT = 36, NEAR_KM = 34;
/** So many of the main stations are named from afar, and more from nearer (km). */
const NAMED: [number, number][] = [[14, Infinity], [50, 330], [150, 130], [Infinity, 60]];

let renderer: THREE.WebGLRenderer, names: Names, size: MapSize, still = false, shift = 0, resting = false, looping = false, until = 0, last = 0;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 1, 50_000);
let stations: (MapStation & { at: THREE.Vector3 })[] = [], byId = new Map<string, number>(), ways: Ways | null = null, country: Land | null = null;
const lands: Land[] = [], lines: LineMaterial[] = [];
let net: LineMaterial | null = null, way: LineSegments2 | null = null, marks: (Mark & { station: number })[] = [], chosen: Chosen | null = null, here = "";
let aim: Aim = { ...COUNTRY, range: 1500 }, flight: { a: Aim; b: Aim; began: number; ms: number } | null = null, entering: { glide: Glide; since: number; from: Aim; to: Aim } | null = null, gone = 0, seen: Placed[] = [], over: string | null = null;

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

/** Something has changed: draws, for so long. */
function poke(ms = 60) {
  until = Math.max(until, performance.now() + ms);
  if (!looping && !resting && country) { looping = true; requestAnimationFrame(loop); }
}

async function open({ open: canvas, names: over, paths, ...o }: Extract<ToMap, { open: OffscreenCanvas }>) {
  ({ size, still, shift } = o);
  names = new Names(over);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x04060a);
  fit(size);
  stations = o.stations.map((s) => ({ ...s, at: new THREE.Vector3() }));
  byId = new Map(stations.map((s, i) => [s.id, i]));
  for (const [weight, url] of [["500", zen500], ["700", zen700]]) {
    void new FontFace("Zen", `url(${url})`, { weight }).load().then((face) => { (self as unknown as { fonts: FontFaceSet }).fonts.add(face); names.forget(); poke(); });
  }
  const [land, network, track] = await Promise.all([makeLand("portugal", 3), fetch(paths).then((r) => r.json() as Promise<NetworkPaths>), fileOf("track.json").then((r) => r.json() as Promise<Track>)]);
  ways = new Ways(network, track);
  country = land;
  add(land);
  for (const s of stations) s.at.set(...onGround(land.heights, s.lat, s.lon, 0.07));
  net = line(linesOn(land, ways.all()), land.about, "#ffe9c9", 1.2, 0.55, 5).material;
  choose(true);
  draw();
  post({ ready: true });
  poke();
  // What lies round it, each when the one before is there.
  add(await makeLand("iberia", 2));
  scene.add(...await makeGlobe());
  poke();
}
function add(land: Land) { lands.push(land); scene.add(land.mesh); poke(); }

function fit(to: MapSize) {
  size = to;
  const { width, height, ratio } = size;
  renderer.setPixelRatio(Math.min(FINEST, ratio));
  renderer.setSize(width, height, false);
  names.fit(width, height, Math.min(2, ratio));
  for (const m of lines) m.resolution.set(width, height);
  poke();
}

function fly(b: Aim, ms = FLIGHT_MS) {
  flight = { a: { ...aim }, b, began: performance.now(), ms: still ? 1 : ms };
  poke(ms + 60);
}

/** Lights the way of the chosen train, names its calls, and brings it into the picture. */
function choose(atOnce = false) {
  if (!country || !ways) return;
  if (way) {
    scene.remove(way);
    way.geometry.dispose();
    lines.splice(lines.indexOf(way.material), 1);
    way.material.dispose();
    way = null;
  }
  const calls = chosen?.calls.slice(chosen.at) ?? [], along = chosen && ways.of(chosen.calls), called = new Set(calls), ends = [calls[0] ?? here, calls.at(-1)];
  if (along) way = line(linesOn(country, [from(along, along.at[chosen!.at])]), country.about, "#ffffff", 3, 0.96, 6);
  marks = stations.map((s, station) => {
    const end = ends.includes(s.id), call = called.has(s.id);
    return { station, id: s.id, name: s.name, rank: end ? Infinity : call ? s.weight + 1e9 : s.weight, sure: end, bold: end, ring: end ? 11 : call ? 8 : 4, type: end ? 17 : call || !calls.length ? 13.5 : 0 };
  }).sort((a, b) => b.rank - a.rank);
  const places = calls.length ? calls.map((id) => stations[byId.get(id)!]) : [];
  const to = places.length ? { ...framing(places, size.width / size.height, room(), NEAR_KM), tilt: TILT, turn: 0 } : COUNTRY;
  if (atOnce) aim = to; else fly(to);
  poke();
}
/** What the words leave of the window, less a margin. */
const room = (): [number, number] => [0.8 * (1 - size.covered[0] / size.width), 0.72 * (1 - size.covered[1] / size.height)];

function place() {
  // On the way in the words are gone, and the station comes to the middle.
  const { lat, lon, range, tilt, turn } = aim, { width: w, height: h } = size, [left, foot] = size.covered.map((px) => px * (1 - gone)), at = onGround(country!.heights, lat, lon);
  const up = upAt(lat, lon), ahead = sum([northAt(lat, lon), Math.cos(turn * RAD)], [eastAt(lon), Math.sin(turn * RAD)]), c = Math.cos(tilt * RAD), s = Math.sin(tilt * RAD);
  camera.position.set(...sum([at, 1], [up, range * c], [ahead, -range * s]));
  camera.up.set(...sum([ahead, c], [up, s]));
  camera.lookAt(...at);
  const high = camera.position.length() - R;
  camera.near = Math.max(0.05, Math.min(range, high) * 0.2);
  camera.far = range * 3 + Math.sqrt(2 * R * high + high * high) * 1.6 + 300;
  camera.aspect = w / h;
  camera.setViewOffset(w, h, -left / 2, foot / 2, w, h);
  camera.updateMatrixWorld();
}

function draw() {
  const t = performance.now();
  if (entering) {
    gone = eased(glideAt(entering.glide, t - entering.since));
    aim = flown(entering.from, entering.to, gone);
  }
  else if (flight) {
    const f = Math.min(1, (t - flight.began) / flight.ms);
    aim = flown(flight.a, flight.b, eased(f));
    if (f === 1) flight = null;
  }
  sun.value.set(...sunFrom(Date.now() + shift));
  place();
  const sky = THREE.MathUtils.smoothstep(aim.tilt, 25, 60) * (1 - THREE.MathUtils.smoothstep(aim.range, 300, 1200)), close = 1 - THREE.MathUtils.smoothstep(aim.range, 30, 220);
  for (const { uniforms } of lands) [uniforms.sky.value, uniforms.far.value, uniforms.dim.value, uniforms.close.value] = [sky, aim.range, chosen ? 0.45 : 0.2, close];
  if (net) net.linewidth = THREE.MathUtils.clamp(1.9 - Math.log10(aim.range / 30) * 0.75, 0.8, 2.4);
  renderer.render(scene, camera);
  seen = look();
  names.draw(seen);
}

const at = new THREE.Vector3();
/** The stations in the picture, and where. */
function look(): Placed[] {
  const { width: w, height: h } = size, near = THREE.MathUtils.clamp(1.25 - Math.log10(aim.range / 60) * 0.62, 0.42, 1.25), out: Placed[] = [];
  let nth = 0;
  for (const mark of marks) {
    const s = stations[mark.station];
    nth++;
    // The other side of the earth is not seen.
    if (s.at.dot(camera.position) < R * R && aim.range > 500) continue;
    at.copy(s.at).project(camera);
    const x = ((at.x + 1) / 2) * w, y = ((1 - at.y) / 2) * h;
    if (at.z > 1 || x < -200 || x > w || y < -20 || y > h + 20) continue;
    const pointed = mark.id === over, named = chosen || mark.sure || aim.range < NAMED.find(([most]) => nth <= most)![1];
    const it = { x, y, mark: { ...mark, sure: mark.sure || pointed, ring: pointed ? 11 : mark.ring * (mark.sure ? 1 : near), type: pointed ? 17 : named ? mark.type : 0 } };
    if (pointed) out.unshift(it); else out.push(it);
  }
  return out;
}

function nearest([px, py]: [number, number]): string | null {
  let best: string | null = null, least = TO_POINT_PX;
  for (const { mark, x, y } of seen) {
    const away = Math.hypot(x - px, y - py) - Math.min(6, stations[byId.get(mark.id)!].weight / 2000);
    if (away < least) [best, least] = [mark.id, away];
  }
  return best;
}

function loop(t: number) {
  if (resting || (!flight && !entering && performance.now() > until)) { looping = false; return; }
  requestAnimationFrame(loop);
  if (t - last < PICTURE_MS) return;
  last = t;
  draw();
}
setInterval(() => poke(), SUN_MS);

function drag([dx, dy]: [number, number], turning: boolean) {
  flight = null;
  if (turning) aim = { ...aim, turn: aim.turn + dx * 0.3, tilt: Math.max(0, Math.min(72, aim.tilt - dy * 0.25)) };
  else {
    const km = (2 * aim.range * Math.tan((FOV / 2) * RAD)) / size.height, c = Math.cos(aim.turn * RAD), s = Math.sin(aim.turn * RAD), up = dy / Math.max(0.35, Math.cos(aim.tilt * RAD));
    aim = { ...aim, lat: Math.max(-80, Math.min(80, aim.lat + ((up * c + dx * s) * km) / 111)), lon: aim.lon + ((-dx * c + up * s) * km) / (111 * Math.cos(aim.lat * RAD)) };
  }
  poke();
}

function enter(glide: Glide) {
  if (!country || still) return;
  const { lat, lon } = stations[byId.get(chosen?.calls[chosen.at] ?? here) ?? 0];
  entering = { glide, since: performance.now(), from: entering?.from ?? { ...aim }, to: entering?.to ?? { lat, lon, range: ENTER_KM, tilt: 58, turn: aim.turn } };
  poke();
}

const failed = (err: unknown) => post({ failed: err instanceof Error ? err.stack ?? err.message : String(err) });
self.addEventListener("unhandledrejection", (e) => failed(e.reason));
self.onmessage = ({ data }: MessageEvent<ToMap>) => {
  if ("open" in data) void open(data).catch(failed);
  else if ("size" in data) fit(data.size);
  else if ("choose" in data) { ({ choose: chosen, here } = data); choose(); }
  else if ("drag" in data) drag(data.drag, data.turning);
  else if ("zoom" in data) { flight = null; aim = { ...aim, range: Math.max(NEAREST_KM, Math.min(FURTHEST_KM, aim.range * data.zoom)) }; poke(); }
  else if ("pick" in data) { const id = nearest(data.pick); if (id) post({ picked: id }); }
  else if ("over" in data) { const id = data.over && nearest(data.over); if (id !== over) { post({ over: over = id }); poke(); } }
  else if ("enter" in data) enter(data.enter);
  else { resting = data.rest; poke(); }
};
