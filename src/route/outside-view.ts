// OUTSIDE VIEW — the Unit seen from the lineside, on the Route's own track.
//
// Tracks, switches, platforms and the lie of the land are real (OpenStreetMap and
// a laser survey, via the Route's track.json); the train takes its place on them
// from the engine's own position. What stands on the ground is generic: grass,
// masts, and the look of a bridge.
//
// Everything is drawn relative to the nose of the train, which stays at the scene
// origin. The line is 25 km long, and at that distance single-precision vertices
// would visibly shake. World axes: x east, y up, z south.
//
// Reached by dynamic import only, to keep three.js out of drives with no 3D.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { Alignment, BED_M } from "./alignment.ts";

import { createOverheadLine } from "./overhead-line.ts";
import { Ribbon } from "./ribbon.ts";
import { openAirM, shutOut, trainInDark, Tunnels } from "./tunnels.ts";

import type { CabModel, UnitCar, UnitModel } from "../content/trains.ts";
import type { TrackPlan } from "./alignment.ts";
import type { Place, Section } from "./ribbon.ts";
import type { Bore, Mouth } from "./tunnels.ts";
import type { View3D } from "./view-3d.ts";

export interface OutsideView extends View3D {
  render(posM: number, velMs: number, dt: number): void;
  /** PROTOTYPE (windscreen-prototype.ts): the same world, seen from the Driver's seat. */
  proto: {
    line: Alignment;
    trainM: number;
    /** How much daylight a tunnel shuts out of the cab: 0 in the open, 1 deep inside. */
    dark(posM: number): number;
    dress(build: (key: number, chunk: Chunk) => void, paved: (x: number, y: number) => boolean): void;
    inCab(on: boolean): void;
    renderFrom(posM: number, velMs: number, eye: Eye): void;
  };
}
export interface Eye { position: THREE.Vector3; yaw: number; pitch: number; fov: number; seat: CabModel["seat"] }
export interface Chunk extends Place { group: THREE.Group }

interface OutsideViewOpts {
  /** The canvas on top, which is the one the pointer reaches. */
  surface: HTMLCanvasElement;
  /** Null leaves the track empty: the world is still there to be seen from the cab. */
  model: UnitModel | null;
  coupledUnits: number;
  gaugeM: number;
  sleeperSpacingM: number;
  track: TrackPlan;
  /** What the Unit runs on: the overhead line's kind where the plan does not say. 0 is unknown. */
  volts: number;
}

// Something to carry the Driver's eye where no exterior is modelled. The length is an estimate.
const UNSEEN: UnitModel = {
  lengthM: 100, contactWireM: 5.5,
  build: () => [{ object: new THREE.Group(), behind: 12, pivot: 8 }],
};

const HAZE = "#9d9490";
const SKY_DIM = 0.62;              // the HUD's bare text has to read against it
const CHUNK_M = 200;               // the world is built and dropped in lengths of this
let viewM = 700;
const PIER_M = 20;
const GROUND_TILE_M = 16;
const BALLAST_TILE_M = 2.6;
const BALLAST_Y = -0.2;
const GROUND_Y = -BED_M;
const SLICE_M = 10;
const CLEAR_OF_TRAIN_M = 7;        // the least between its end and a camera in a tunnel
const PLATFORM_DEPTH_M = 3;        // deep enough to reach the ground on a slope
// Lisbon's summer sunrise, east-north-east, a little way up.
const SUN_AZIMUTH = THREE.MathUtils.degToRad(68), SUN_HEIGHT = THREE.MathUtils.degToRad(19);
const SUN = new THREE.Vector3(
  Math.sin(SUN_AZIMUTH) * Math.cos(SUN_HEIGHT), Math.sin(SUN_HEIGHT), -Math.cos(SUN_AZIMUTH) * Math.cos(SUN_HEIGHT));

/**
 * How visible individual sleepers are at a speed. Once they pass at a good
 * fraction of their pitch per displayed frame they alias, and the track appears
 * to stand still or run backwards — so they blur into the ballast before that.
 */
export function sleeperVisibility(velMs: number, spacingM: number, fps = 60): number {
  const pitchPerFrame = velMs / fps / spacingM;
  return 1 - THREE.MathUtils.smoothstep(pitchPerFrame, 0.12, 0.4);
}

function painted(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("outside view: no 2D context to paint the surroundings with");
  paint(ctx);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Draw at (x, y) and at every wrapped copy that also touches the tile. */
function tiled(size: number, x: number, y: number, r: number, draw: (x: number, y: number) => void) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      if (x + dx > -r && x + dx < size + r && y + dy > -r && y + dy < size + r) draw(x + dx, y + dy);
    }
  }
}

function ballastTextures() {
  const S = 1024;
  const stones = Array.from({ length: 5200 }, () => ({
    x: rnd(0, S), y: rnd(0, S), r: rnd(6, 15), v: rnd(0.35, 1), warm: rnd(-7, 9),
    pts: Array.from({ length: 5 }, (_, i) => [(i / 5) * Math.PI * 2 + rnd(-0.45, 0.45), rnd(0.75, 1.25)]),
  }));
  const paint = (relief: boolean) => (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = relief ? "#000" : "#393836";
    ctx.fillRect(0, 0, S, S);
    for (const s of stones) {
      tiled(S, s.x, s.y, s.r * 1.2, (x, y) => {
        const v = relief ? 90 + s.v * 160 : 88 + s.v * 82;
        const g = ctx.createRadialGradient(x - s.r * 0.3, y - s.r * 0.3, 0, x, y, s.r * 1.1);
        const tone = (k: number) => (relief
          ? `rgb(${v * k},${v * k},${v * k})`
          : `rgb(${v * k + s.warm},${v * k + s.warm * 0.4},${v * k - s.warm * 0.4})`);
        g.addColorStop(0, tone(1));
        g.addColorStop(1, tone(relief ? 0.45 : 0.72));
        ctx.fillStyle = g;
        ctx.beginPath();
        for (const [a, k] of s.pts) ctx.lineTo(x + Math.cos(a) * s.r * k, y + Math.sin(a) * s.r * k);
        ctx.fill();
      });
    }
  };
  return { map: painted(S, S, paint(false)), relief: painted(S, S, paint(true), false) };
}

function groundTexture() {
  const S = 1024;
  return painted(S, S, (ctx) => {
    ctx.fillStyle = "#565c45";
    ctx.fillRect(0, 0, S, S);
    // Broad patches under fine blades: the patches are what still reads at speed.
    for (let i = 0; i < 240; i++) {
      const r = rnd(30, 130), dry = Math.random();
      tiled(S, rnd(0, S), rnd(0, S), r, (x, y) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const c = dry > 0.6 ? "112,108,84" : "58,70,46";
        g.addColorStop(0, `rgba(${c},0.32)`);
        g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      });
    }
    for (let i = 0; i < 42000; i++) {
      const x = rnd(0, S), y = rnd(0, S), v = rnd(-28, 34);
      ctx.strokeStyle = `rgba(${88 + v},${97 + v},${68 + v * 0.7},0.55)`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rnd(-4, 4), y + rnd(-5, 5));
      ctx.stroke();
    }
  });
}

function tuftTexture() {
  return painted(256, 256, (ctx) => {
    for (let i = 0; i < 150; i++) {
      const x = rnd(70, 186), lean = (x - 128) * rnd(0.3, 1.3), h = rnd(80, 235), v = rnd(-22, 30);
      ctx.strokeStyle = `rgb(${90 + v},${99 + v},${66 + v * 0.6})`;
      ctx.lineWidth = rnd(1.5, 4);
      ctx.beginPath();
      ctx.moveTo(x, 256);
      ctx.quadraticCurveTo(x + lean * 0.2, 256 - h * 0.6, x + lean, 256 - h);
      ctx.stroke();
    }
  });
}

function concreteTexture() {
  const t = painted(512, 512, (ctx) => {
    ctx.fillStyle = "#8f8b81";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const v = rnd(-22, 22);
      ctx.fillStyle = `rgba(${143 + v},${139 + v},${129 + v},0.5)`;
      ctx.fillRect(rnd(0, 512), rnd(0, 512), rnd(1, 4), rnd(1, 4));
    }
    ctx.strokeStyle = "rgba(60,56,50,0.5)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 128) { ctx.strokeRect(i, -2, 0, 520); ctx.strokeRect(-2, i, 520, 0); }
  });
  t.repeat.set(0.4, 0.4);
  return t;
}

/** Courses of cut stone, a tile of them three metres wide and high. */
function stoneTexture() {
  const t = painted(768, 768, (ctx) => {
    ctx.fillStyle = "#3b3934";
    ctx.fillRect(0, 0, 768, 768);
    for (let row = 0; row < 8; row++) {
      for (let x = row % 2 ? -80 : 0; x < 768; x += 160) {
        const v = rnd(-16, 16);
        for (const at of x < 0 ? [x, x + 768] : [x]) {
          ctx.fillStyle = `rgb(${126 + v},${120 + v},${108 + v})`;
          ctx.fillRect(at + 2, row * 96 + 2, 156, 92);
        }
      }
    }
    for (let i = 0; i < 14000; i++) {
      const v = rnd(-30, 26);
      ctx.fillStyle = `rgba(${118 + v},${112 + v},${100 + v},0.35)`;
      ctx.fillRect(rnd(0, 768), rnd(0, 768), rnd(1, 5), rnd(1, 4));
    }
  });
  t.repeat.set(1 / 3, 1 / 3);
  return t;
}

function skyTexture(glow = false) {
  const W = 4096, H = 2048;
  // SphereGeometry's own mapping: u runs from -x round through +z.
  const sunU = Math.atan2(SUN.z, -SUN.x) / (Math.PI * 2);
  const sx = sunU * W, sy = (0.5 - Math.asin(SUN.y) / Math.PI) * H;
  return painted(W, H, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    for (const [at, c] of glow ? [
      [0, "#4d6f9c"], [0.3, "#7d9cc0"], [0.4, "#b3bccb"], [0.455, "#e6cdb8"], [0.49, "#f7bd8c"], [0.51, "#f0b283"], [0.54, "#706f69"], [1, "#5a5a55"],
    ] as const : [
      [0, "#233750"], [0.25, "#3f587a"], [0.38, "#6b8099"], [0.45, "#93969d"], [0.485, HAZE], [0.51, HAZE],
      [0.54, "#706f69"], [1, "#5a5a55"],
    ] as const) g.addColorStop(at, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H * 0.502);
    ctx.clip();
    for (const [r, c] of [[1240, "255,190,134,0.36"], [480, "255,214,164,0.5"], [90, "255,240,214,0.95"]] as const) {
      const s = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      s.addColorStop(0, `rgba(${c})`);
      s.addColorStop(1, `rgba(${c.slice(0, c.lastIndexOf(","))},0)`);
      ctx.fillStyle = s;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    ctx.filter = "blur(12px)";
    for (let i = 0; i < 90; i++) {
      const x = rnd(0, W), y = rnd(H * 0.24, H * 0.46), near = Math.max(0, 1 - Math.abs(x - sx) / 1400);
      ctx.fillStyle = `rgba(${196 + near * 59},${178 + near * 34},${170 + near * 4},${rnd(0.05, 0.16)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rnd(120, 520), rnd(5, 22), rnd(-0.04, 0.04), 0, 7);
      ctx.fill();
    }
    ctx.restore();
    // Distant trees: a horizon for the eye, and a dark line for the steel to mirror.
    for (const [base, lift, c] of [[0.5025, 17, "#77756f"], [0.504, 11, "#555a4d"]] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.512);
      for (let x = 0; x <= W; x += 3) {
        const a = (x / W) * Math.PI * 2;
        const crown = 0.55 + 0.25 * Math.sin(a * 9 + lift) + 0.2 * Math.sin(a * 23 + 1) + 0.35 * Math.random() ** 2;
        ctx.lineTo(x, H * base - lift * crown);
      }
      ctx.lineTo(W, H * 0.512);
      ctx.fill();
    }
  });
}

export function createOutsideView(o: OutsideViewOpts): OutsideView {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Only the train casts, and it never moves: redrawn per shot, not per frame.
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(HAZE).multiplyScalar(SKY_DIM), 110, 460);

  const skyMaterial = new THREE.MeshBasicMaterial({
    map: skyTexture(), side: THREE.BackSide, fog: false, dithering: true, depthTest: false, depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1300, 48, 32), skyMaterial);
  // The brushed steel is mostly reflection, so it needs a sky to reflect.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyOnly = new THREE.Scene().add(sky);
  scene.environment = pmrem.fromScene(skyOnly, 0, 1, 2000).texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();
  skyMaterial.color.setScalar(SKY_DIM);
  sky.renderOrder = -1;                      // behind land further off than its own radius
  scene.add(sky);

  const model = o.model ?? UNSEEN;
  const trainM = model.lengthM * o.coupledUnits;
  const line = new Alignment(o.track);
  const tunnels = new Tunnels(line, o.track.tunnels);
  const overhead = createOverheadLine(line, o.track, tunnels, model.contactWireM, o.volts);

  const sun = new THREE.DirectionalLight(0xffeada, 3.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 2.5;
  sun.position.copy(SUN);
  scene.add(sun, sun.target);

  // ── The train, each car on its own two bogies ──────────────────────────
  const cars: UnitCar[] = [];
  for (let i = 0; i < o.coupledUnits; i++) {
    for (const car of model.build(i, o.coupledUnits)) cars.push({ ...car, behind: car.behind + i * model.lengthM });
  }
  // Sky light cannot reach the track bed under a train; the sun's shadow map only
  // accounts for the sun.
  const underneath = new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, depthWrite: false, opacity: 0.8,
    alphaMap: painted(4, 128, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#000"); g.addColorStop(0.3, "#ccc"); g.addColorStop(0.7, "#ccc"); g.addColorStop(1, "#000");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 128);
    }, false),
  });
  for (const { object } of cars) {
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(23.4, 4.4).rotateX(-Math.PI / 2), underneath);
    dark.position.y = -0.155;
    dark.renderOrder = 1;
    object.add(dark);
    scene.add(object);
  }
  const skins = new Set<THREE.Material>();
  for (const { object } of cars) object.traverse((it) => { if (it instanceof THREE.Mesh) for (const m of [it.material].flat()) if (m instanceof THREE.MeshStandardMaterial) skins.add(m); });
  if (o.track.tunnels?.length) for (const m of skins) shutOut(m, "train");
  trainInDark.lengthM.value = trainM;
  const BEAM = { power: 260, angle: 0.34 }, IN_DARK = { power: 130, angle: 0.85 };      // in a tunnel its faint edges are seen too
  const beam = new THREE.SpotLight(0xffe9c4, BEAM.power, 90, BEAM.angle, 0.9, 1.4);
  beam.position.set(cars[0].behind + 0.3, 1.7, 0);
  beam.target.position.set(cars[0].behind + 24, -0.6, 0);
  cars[0].object.add(beam, beam.target);

  // ── Materials the world is made of ─────────────────────────────────────
  const ground = groundTexture();
  // Under everything: open water at sea level where the land is known to the
  // horizon, or plain colour below the edge of the known ground, out in the haze.
  const { far } = o.track.ground, SEA_M = 0.3;
  const beyond = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), far
    ? new THREE.MeshStandardMaterial({ color: 0x55676d, roughness: 0.22, metalness: 0.1 })
    : new THREE.MeshBasicMaterial({ color: 0x565c45 }));
  scene.add(beyond);

  const ballast = ballastTextures(), concrete = concreteTexture();
  const M = {
    ballast: shutOut(new THREE.MeshStandardMaterial({ map: ballast.map, bumpMap: ballast.relief, bumpScale: 5, roughness: 0.95 })),
    rust: shutOut(new THREE.MeshStandardMaterial({ color: 0x49352a, roughness: 0.85, metalness: 0.2 })),
    polished: shutOut(new THREE.MeshStandardMaterial({ color: 0xc9c6c0, roughness: 0.22, metalness: 0.95 })),
    sleeper: shutOut(new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: 0.92, transparent: true })),
    concrete: shutOut(new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.9 })),
    tactile: shutOut(new THREE.MeshStandardMaterial({ color: 0xb98f2c, roughness: 0.85 })),
    coping: shutOut(new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.8 })),
    steel: new THREE.MeshStandardMaterial({ color: 0x8d9396, roughness: 0.5, metalness: 0.6 }),
    mast: shutOut(new THREE.MeshStandardMaterial({ color: 0x8d9396, roughness: 0.5, metalness: 0.6, vertexColors: true })),
    wire: new THREE.MeshBasicMaterial({ color: 0x1d1a18, side: THREE.DoubleSide }),
    deck: new THREE.MeshStandardMaterial({ map: concrete, color: 0xb5b0a6, roughness: 0.9, side: THREE.DoubleSide }),
    ground: shutOut(new THREE.MeshStandardMaterial({ map: ground, roughness: 1, side: THREE.DoubleSide, vertexColors: true }), "ground"),
    stone: shutOut(new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.95, side: THREE.DoubleSide })),
    lining: shutOut(new THREE.MeshStandardMaterial({ map: concrete, color: 0xb5b0a6, roughness: 0.9, side: THREE.DoubleSide })),
    grass: new THREE.MeshStandardMaterial({ map: tuftTexture(), alphaTest: 0.35, alphaToCoverage: true, roughness: 1 }),
  };
  const clips = [-1, 1].flatMap((s) => [-0.12, 0.12].map((dz) =>
    new THREE.BoxGeometry(0.1, 0.05, 0.07).translate(0, 0.085, s * (o.gaugeM / 2 + 0.036) + dz)));
  const sleeper = mergeGeometries([new THREE.BoxGeometry(0.27, 0.12, 2.6), ...clips]);
  const blade = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  // Lit like the ground they stand on, or crossed blades go black by turns.
  const facing = blade.getAttribute("normal");
  for (let i = 0; i < facing.count; i++) facing.setXYZ(i, 0, 1, 0);
  const tuft = mergeGeometries([0, 1, 2, 3].map((i) => blade.clone().rotateY(i * Math.PI / 2)));

  // Cross-sections, [metres right of the centre line, height], drawn left to right.
  const RAIL: Section = [[-0.07, -0.17], [-0.07, -0.155], [-0.012, -0.13], [-0.012, -0.045], [-0.036, -0.035], [-0.036, -0.004],
    [0.036, -0.004], [0.036, -0.035], [0.012, -0.045], [0.012, -0.13], [0.07, -0.155], [0.07, -0.17]];
  const HEAD: Section = [[-0.034, -0.004], [-0.027, 0], [0.027, 0], [0.034, -0.004]];
  const BED: Section = [[-3.5, GROUND_Y], [-2.2, BALLAST_Y], [2.2, BALLAST_Y], [3.5, GROUND_Y]];
  const DECK: Section = [[-3.7, -2.1], [-3.7, -0.5], [-3.45, -0.5], [-3.45, -0.88], [3.45, -0.88], [3.45, -0.5], [3.7, -0.5], [3.7, -2.1], [-3.7, -2.1]];
  const shifted = (section: Section, by: number): Section => section.map(([x, y]) => [x + by, y]);
  const railAt = [-1, 1].map((s) => s * (o.gaugeM / 2 + 0.036));

  // ── Which piece of which track belongs to which length of the line ─────
  interface Piece { points: number[]; z: number[]; along: number; covered: boolean; dark?: number[] }
  type Platform = TrackPlan["platforms"][number];
  const pieces = new Map<number, Piece[]>(), decksIn = new Map<number, Piece[]>();
  const platformsIn = new Map<number, Platform[]>();
  const push = <T>(map: Map<number, T[]>, key: number, value: T) => {
    const list = map.get(key);
    if (list) list.push(value); else map.set(key, [value]);
  };
  function share(into: Map<number, Piece[]>, points: number[], z: number[]) {
    const { s, off } = line.trace(points);
    let key = NaN, piece: Piece | null = null, along = 0, covered = false;
    for (let k = 0; k < z.length; k++) {
      const x = points[2 * k], y = points[2 * k + 1];
      if (k) along += Math.hypot(x - points[2 * k - 2], y - points[2 * k - 1]);
      const here = Math.floor(s[k] / CHUNK_M), hidden = tunnels.at(s[k], off[k], z[k]) !== undefined, dark = hidden ? tunnels.dark(s[k], off[k], z[k]) : 0;
      piece?.points.push(x, y);                       // the seam belongs to both
      piece?.z.push(z[k]);
      piece?.dark?.push(dark);
      if (here !== key || hidden !== covered) {
        key = here;
        covered = hidden;
        piece = { points: [x, y], z: [z[k]], along, covered, ...(hidden ? { dark: [dark] } : {}) };
        push(into, key, piece);
      }
    }
  }
  const [railFrom, railTo] = o.track.railed;
  share(pieces, line.points.slice(2 * railFrom, 2 * railTo + 2), o.track.pathZ.slice(railFrom, railTo + 1));
  for (const t of o.track.tracks) share(pieces, t.points, t.z);
  for (const b of o.track.bridges) share(decksIn, b.points, b.z);
  for (const p of o.track.platforms) {
    push(platformsIn, Math.floor(line.locate(p.outline[0], p.outline[1]).s / CHUNK_M), p);
  }

  // ── The land to the horizon ────────────────────────────────────────────
  const horizon = far ? new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x5c6248, roughness: 1 })) : null;
  if (far && horizon) {
    const n = far.columns, pos = new Float32Array(far.z.length * 3), index: number[] = [], hidden = new Set(far.hidden);
    far.z.forEach((z, i) => pos.set([far.x + (i % n) * far.stepM, z, -(far.y + Math.floor(i / n) * far.stepM)], i * 3));
    for (let i = 0; i + n < far.z.length; i++) {
      if (i % n === n - 1 || [i, i + 1, i + n, i + n + 1].some((k) => hidden.has(k)) || Math.max(far.z[i], far.z[i + 1], far.z[i + n], far.z[i + n + 1]) < 0) continue;
      index.push(i, i + 1, i + n, i + 1, i + n + 1, i + n);
    }
    horizon.geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    horizon.geometry.setIndex(index);
    horizon.geometry.computeVertexNormals();
    horizon.frustumCulled = false;
    scene.add(horizon);
  }

  // ── Building one length ────────────────────────────────────────────────
  /** The ground of one length, sharing its first and last rows with its neighbours. */
  function land(key: number, centre: Place): THREE.BufferGeometry {
    const { rowM, across, z } = o.track.ground, n = across.length, rows = z.length / n;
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

  /** Tells a geometry in one length of the line how dark it is, where a tunnel is near. */
  function shade(g: THREE.BufferGeometry, key: number, centre: Place): THREE.BufferGeometry {
    const from = (key - 1) * CHUNK_M, to = (key + 2) * CHUNK_M;
    if (!tunnels.bores.some((b) => b.from < to && b.to > from)) return g;
    const at = g.getAttribute("position"), dark = new Float32Array(at.count), i = line.indexAt(Math.max(0, (key + 0.5) * CHUNK_M));
    for (let k = 0; k < at.count; k++) {
      const { s, off } = line.locate(at.getX(k) + centre.x, centre.y - at.getZ(k), i, 60);
      dark[k] = tunnels.dark(s, off, line.at(s).z);
    }
    return g.setAttribute("dark", new THREE.BufferAttribute(dark, 1));
  }

  const dummy = new THREE.Object3D();
  function instances(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, places: number[][]) {
    if (!places.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach(([x, y, z, heading, size], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, heading, 0);
      dummy.scale.set(size * (material === M.grass ? 1.7 : 1), size, size * (material === M.grass ? 1.7 : 1));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
  }

  /** The jobs that make up one length of world, small enough to do one a frame. */
  function plan(key: number): { chunk: Chunk; jobs: (() => void)[] } {
    const mid = line.at(THREE.MathUtils.clamp((key + 0.5) * CHUNK_M, 5, line.length - 5));
    const chunk: Chunk = { group: new THREE.Group(), x: mid.x, y: mid.y, z: mid.z };
    const mine = pieces.get(key) ?? [], stops = platformsIn.get(key) ?? [];
    // Neighbours too, so nothing sprouts on a track just over the seam.
    const around = [key - 1, key, key + 1].flatMap((k) => pieces.get(k) ?? []).filter((p) => !p.covered);
    const slabs = [key - 1, key, key + 1].flatMap((k) => platformsIn.get(k) ?? []);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const it = new THREE.Mesh(g, m);
      it.receiveShadow = true;
      chunk.group.add(it);
    };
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
    const inside = (x: number, y: number, p: number[]) => {
      let within = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) within = !within;
      }
      return within;
    };

    const jobs = [
      () => mesh(land(key, chunk), M.ground),
      () => {
        const deck = new Ribbon(chunk), piers: THREE.BufferGeometry[] = [];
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
            const onTrack = around.some(({ points: q, z: h }) => h.some((v, k) => v < z[i] - 3 && Math.hypot(q[2 * k] - x, q[2 * k + 1] - y) < 5));
            if (tall < 3.5 || onTrack) continue;
            piers.push(new THREE.BoxGeometry(1.1, tall, 4.6)
              .rotateY(Math.atan2(p[2 * i + 1] - p[2 * i - 1], p[2 * i] - p[2 * i - 2])).translate(x - chunk.x, top - tall / 2 - chunk.z, -(y - chunk.y)));
          }
        }
        mesh(deck.geometry(2), M.deck);
        if (piers.length) mesh(mergeGeometries(piers), M.concrete);
      },
      () => {
        const bed = new Ribbon(chunk), rust = new Ribbon(chunk), head = new Ribbon(chunk);
        for (const { points, z, dark } of mine) {
          bed.lay(points, z, BED, dark);
          for (const at of railAt) { rust.lay(points, z, shifted(RAIL, at), dark); head.lay(points, z, shifted(HEAD, at), dark); }
        }
        mesh(bed.geometry(BALLAST_TILE_M), M.ballast);
        mesh(rust.geometry(1), M.rust);
        mesh(head.geometry(1), M.polished);
      },
      () => {
        const places: number[][] = [], shade: number[] = [];
        for (const { points: p, z, along, dark } of mine) {
          let run = along;
          for (let i = 0; i + 3 < p.length; i += 2) {
            const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l = Math.hypot(dx, dy), turn = Math.atan2(dy, dx);
            for (let at = Math.ceil(run / o.sleeperSpacingM) * o.sleeperSpacingM - run; at < l; at += o.sleeperSpacingM) {
              const h = z[i / 2] + ((z[i / 2 + 1] - z[i / 2]) * at) / l - chunk.z;
              places.push([p[i] + (dx * at) / l - chunk.x, h - 0.225, -(p[i + 1] + (dy * at) / l - chunk.y), turn, 1]);
              shade.push(dark ? dark[i / 2] + ((dark[i / 2 + 1] - dark[i / 2]) * at) / l : 0);
            }
            run += l;
          }
        }
        const shaded = shade.some((d) => d > 0);
        const geometry = shaded ? sleeper.clone().setAttribute("dark", new THREE.InstancedBufferAttribute(new Float32Array(shade), 1)) : sleeper;
        instances(chunk.group, geometry, M.sleeper, places);
      },
      () => {
        for (const p of stops) {
          const slices = slabs3d(p, chunk);
          if (slices.length) mesh(shade(mergeGeometries(slices), key, chunk), M.concrete);
          const coping = new Ribbon(chunk), tactile = new Ribbon(chunk);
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
          mesh(shade(coping.geometry(1), key, chunk), M.coping);
          mesh(shade(tactile.geometry(1), key, chunk), M.tactile);
          nameBoards(chunk, p);
        }
      },
      () => {
        const { frame, wire } = overhead.build(key * CHUNK_M, (key + 1) * CHUNK_M, chunk);
        if (!frame.empty) mesh(frame.geometry(), M.mast);
        mesh(wire.geometry(1), M.wire);
      },
      () => {
        const places: number[][] = [], mouths = tunnels.mouths.filter((m) => m.s > (key - 1) * CHUNK_M && m.s < (key + 2) * CHUNK_M);
        for (let i = 0; i < 9500; i++) {
          const s = THREE.MathUtils.clamp((key + Math.random()) * CHUNK_M, 5, line.length - 5), { x, y, heading } = line.at(s);
          const off = (Math.random() < 0.5 ? -1 : 1) * (3.7 + Math.random() ** 1.7 * 62);
          const gx = x + Math.sin(heading) * off, gy = y - Math.cos(heading) * off;
          if (mouths.some((m) => Math.abs(s - m.s) < 11 && off > m.left - 9 && off < m.right + 9)) continue;
          if (paved?.(gx, gy) || clearance(gx, gy, 3.6) < 3.6 || slabs.some((p) => inside(gx, gy, p.outline))) continue;
          places.push([gx - chunk.x, line.groundAt(s, off) - chunk.z - 0.02, -(gy - chunk.y), Math.random() * 3, 0.14 + Math.random() ** 2.5 * 0.5]);
        }
        instances(chunk.group, tuft, M.grass, places);
      },
    ];
    return { chunk, jobs };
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
        const c = part.find((v) => Math.abs(v.x - at.getX(i)) + Math.abs(v.y + at.getZ(i)) < 0.002)!;
        at.setY(i, at.getY(i) + c.z - PLATFORM_DEPTH_M);
      }
      slices.push(g);
    }
    return slices;
  }

  const boards = new Map<string, THREE.Material>();
  function nameBoards(chunk: Chunk, p: Platform) {
    const face = boards.get(p.station) ?? new THREE.MeshStandardMaterial({
      map: painted(1024, 192, (ctx) => {
        ctx.fillStyle = "#1c2a4a"; ctx.fillRect(0, 0, 1024, 192);
        ctx.fillStyle = "#f2f2ee"; ctx.font = "600 118px Helvetica, Arial, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(p.station, 512, 102, 960);
      }), roughness: 0.5,
    });
    boards.set(p.station, face);
    if (!p.edges.length) return;
    const { points: e, z } = p.edges.reduce((a, b) => (b.z.length > a.z.length ? b : a));
    for (let i = 8; i + 9 < e.length; i += 28) {          // one every 55 m or so
      const k = i - (i % 2), dx = e[k + 2] - e[k], dy = e[k + 3] - e[k + 1], l = Math.hypot(dx, dy) || 1;
      for (const s of [1, -1]) {
        const x = e[k] + (dy / l) * 2.6 * s, y = e[k + 1] - (dx / l) * 2.6 * s;
        const probe = p.outline;
        let within = false;
        for (let a = 0, b = probe.length - 2; a < probe.length; b = a, a += 2) {
          if ((probe[a + 1] > y) !== (probe[b + 1] > y) && x < ((probe[b] - probe[a]) * (y - probe[a + 1])) / (probe[b + 1] - probe[a + 1]) + probe[a]) within = !within;
        }
        if (!within) continue;
        const board = new THREE.Group();
        const plate = new THREE.PlaneGeometry(3.2, 0.6);
        for (const turn of [0, Math.PI]) {
          const it = new THREE.Mesh(plate, face);
          it.rotation.y = turn;
          it.position.set(0, 2.5, turn ? -0.03 : 0.03);
          board.add(it);
        }
        for (const px of [-1.4, 1.4]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.8, 0.05), M.steel);
          post.position.set(px, 1.4, 0);
          board.add(post);
        }
        board.position.set(x - chunk.x, z[k / 2] - chunk.z, -(y - chunk.y));
        board.rotation.y = Math.atan2(dy, dx);
        chunk.group.add(board);
        break;
      }
    }
  }

  /** A tunnel whole, however long, or its far end would let in the sky. */
  function hollow(bore: Bore, chunk: Chunk) {
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const it = new THREE.Mesh(g, m);
      it.receiveShadow = true;
      chunk.group.add(it);
    };
    const { lining, floor } = tunnels.bore(bore, chunk, BALLAST_TILE_M);
    const masonry = bore.kind === "arch" ? M.stone : M.lining;
    add(lining, masonry);
    add(floor, M.ballast);
    for (const m of tunnels.mouths) if (m.bore === bore) add(tunnels.front(m, chunk), masonry);
  }

  const shared = new Set<THREE.BufferGeometry>([sleeper, tuft]);
  const chunks = new Map<number | Bore, Chunk>();
  let jobs: { key: number | Bore; run: () => void }[] = [];
  let dressing: ((key: number, chunk: Chunk) => void) | null = null;
  let paved: ((x: number, y: number) => boolean) | null = null;
  function keepWorld(s: number, all: boolean) {
    const first = Math.floor((s - trainM - 250) / CHUNK_M), last = Math.floor((s + viewM) / CHUNK_M);
    const near = (b: Bore) => b.to > first * CHUNK_M && b.from < (last + 1) * CHUNK_M;
    for (const [key, { group }] of chunks) {
      if (typeof key === "number" ? key >= first && key <= last : near(key)) continue;
      scene.remove(group);
      group.traverse((it) => {
        if (it instanceof THREE.InstancedMesh) it.dispose();
        if (it instanceof THREE.Mesh && !shared.has(it.geometry)) it.geometry.dispose();
      });
      chunks.delete(key);
      jobs = jobs.filter((j) => j.key !== key);
    }
    for (let key = Math.max(0, first); key <= last && key * CHUNK_M < line.length; key++) {
      if (chunks.has(key)) continue;
      const { chunk, jobs: steps } = plan(key);
      chunks.set(key, chunk);
      scene.add(chunk.group);
      jobs.push(...steps.map((run) => ({ key, run })));
      if (dressing) jobs.push({ key, run: () => dressing!(key, chunk) });
    }
    for (const bore of tunnels.bores) {
      if (chunks.has(bore) || !near(bore)) continue;
      const { x, y, z } = line.at((bore.from + bore.to) / 2), chunk: Chunk = { group: new THREE.Group(), x, y, z };
      chunks.set(bore, chunk);
      scene.add(chunk.group);
      jobs.push({ key: bore, run: () => hollow(bore, chunk) });
    }
    // A cut to somewhere new is built at once; driving, one job a frame.
    for (let n = all ? jobs.length : 1; n > 0 && jobs.length; n--) jobs.shift()!.run();
  }

  // ── Camera ─────────────────────────────────────────────────────────────
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.2, 1700);
  const controls = new OrbitControls(camera, o.surface);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minDistance = 5;
  controls.maxDistance = 140;
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.enabled = false;

  /**
   * `at` is a point on the train, metres behind the nose; `from` is the camera from
   * there, [ahead, up, right]; `reach` is how much the shadow map has to cover.
   */
  const SHOTS: { behind: number; up: number; from: THREE.Vector3Tuple; reach: number }[] = [
    { behind: 4.5, up: 2.0, from: [14, 0.3, 7.8], reach: 34 },
    { behind: 10, up: 2.3, from: [0, 0.3, 25], reach: 34 },
    { behind: trainM - 5, up: 2.0, from: [-14.5, 1.2, 8.5], reach: 34 },
    { behind: 36, up: 0, from: [68, 13, 36], reach: 120 },
  ];
  let shot = 0, turning = 0, heading: number | null = null, shadowedAt = NaN, nose: Place = { x: 0, y: 0, z: 0 }, inside = 0;
  const up = new THREE.Vector3(0, 1, 0), arm = new THREE.Vector3(), target = new THREE.Vector3(), moved = new THREE.Vector3(), left = new THREE.Vector3();

  function frameShot() {
    const { from: [ahead, high, right], reach } = SHOTS[shot], h = heading ?? 0;
    camera.position.copy(target).add(arm.set(
      Math.cos(h) * ahead + Math.sin(h) * right, high, -Math.sin(h) * ahead + Math.cos(h) * right));
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 340 });
    sun.shadow.camera.updateProjectionMatrix();
    shadowedAt = NaN;
  }

  /**
   * Where a tunnel would hide the train the camera rides in it with the train instead:
   * on the line's axis, as far ahead or behind as it was, looking the same way.
   * Returns how far it has gone over to that, eased in on the way to the mouth.
   */
  function rideInside(s: number, behind: number, h: number): number {
    const c = camera.position, ahead = (c.x - target.x) * Math.cos(h) - (c.z - target.z) * Math.sin(h);
    const dir = ahead < -1 ? -1 : 1, clear = CLEAR_OF_TRAIN_M + (dir > 0 ? behind : trainM - behind);
    const at = s - behind + dir * Math.max(clear, Math.hypot(c.x - target.x, c.z - target.z)), p = line.at(at);
    const under = THREE.MathUtils.smoothstep(tunnels.underCover(at, p.z, 40), 0, 1);
    if (!under) return 0;
    const bore = tunnels.at(at, 0, p.z), wall = bore && tunnels.across(bore, at);
    const off = wall && wall.right - wall.left > 7 ? (wall.left + wall.right) / 2 : 0;       // between two tracks; on the only one
    arm.set(p.x + Math.sin(p.heading) * off - nose.x, p.z - nose.z + 2.6, -(p.y - Math.cos(p.heading) * off - nose.y));
    c.lerp(arm, under);
    camera.lookAt(controls.target);
    return under;
  }

  function placeCamera(s: number, dt: number) {
    const { behind, up: high } = SHOTS[shot], p = line.at(s - behind, 8);
    target.set(p.x - nose.x, p.z - nose.z + high, -(p.y - nose.y));
    camera.position.sub(moved);                       // back to where the user left it
    if (heading === null) {
      heading = p.heading;
      frameShot();
    } else {
      // Ride round the curve with the train.
      arm.copy(camera.position).sub(controls.target).applyAxisAngle(up, p.heading - heading + turning * 1.1 * dt);
      camera.position.copy(target).add(arm);
      heading = p.heading;
    }
    controls.target.copy(target);
    controls.update();

    // The shadow turns with the train; between turns there is nothing to redraw.
    if (!(Math.abs(p.heading - shadowedAt) < 0.007)) {
      shadowedAt = p.heading;
      sun.target.position.copy(target);
      sun.position.copy(SUN).multiplyScalar(170).add(target);
      renderer.shadowMap.needsUpdate = true;
    }

    left.copy(camera.position);
    inside = rideInside(s, behind, p.heading);

    // Keep out of the ground, and pass over the train instead of through it.
    const c = camera.position, wx = c.x + nose.x, wy = nose.y - c.z;
    const { s: beside, off: right } = line.locate(wx, wy, line.indexAt(s), 80);
    let off = Infinity;
    for (let i = line.indexAt(Math.max(0, s - trainM - 2)); i <= line.indexAt(s + 2); i++) {
      off = Math.min(off, Math.hypot(line.points[2 * i] - wx, line.points[2 * i + 1] - wy));
    }
    const over = 1 - THREE.MathUtils.smoothstep(off, 2.6, 4.2);
    const floor = Math.max(line.groundAt(beside, right) + 0.45, over ? line.at(beside).z - 0.4 + 6.4 * over : -Infinity) - nose.z;
    if (c.y < floor && inside < 1) {
      c.y = floor;
      camera.lookAt(controls.target);
    }
    moved.copy(c).sub(left);
  }

  let width = 0, height = 0, ratio = 0;
  function fit() {
    const w = o.surface.clientWidth, h = o.surface.clientHeight, r = Math.min(viewM > 1000 ? 1.5 : 2, devicePixelRatio);
    if (w === width && h === height && r === ratio) return;
    [width, height, ratio] = [w, h, r];
    renderer.setPixelRatio(r);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /** What an eye at `s` makes of the headlight, and of haze, from out in the open (`dark` is 0) to deep in a tunnel (1). */
  function eyeAt(s: number, dark: number) {
    openAirM.value = (1 - dark) * tunnels.mouths.reduce((least, m) => Math.min(least, Math.abs(m.s - s)), 1e4);
    beam.intensity = THREE.MathUtils.lerp(BEAM.power, IN_DARK.power, dark);
    beam.angle = THREE.MathUtils.lerp(BEAM.angle, IN_DARK.angle, dark);
  }

  let lastS = NaN;
  function placeWorld(posM: number, velMs: number): number {
    const s = line.fromEngine(posM);
    nose = line.at(s);
    keepWorld(s, !(Math.abs(s - lastS) < 100));
    lastS = s;
    for (const { object, behind, pivot } of cars) {
      const p = line.at(s - behind, pivot);
      object.position.set(p.x - nose.x, p.z - nose.z, -(p.y - nose.y));
      object.rotation.set(0, p.heading, p.pitch, "YZX");
    }
    for (const { group, x, y, z } of chunks.values()) {
      group.position.set(x - nose.x, z - nose.z, -(y - nose.y));
      for (const it of group.children) if (it instanceof THREE.Mesh && it.material === M.grass) it.visible = Math.hypot(x - nose.x, y - nose.y) < 450;
    }
    trainInDark.along.value.forEach((_, i, along) => { const at = s - (i / (along.length - 1)) * trainM; along[i] = tunnels.dark(at, 0, line.at(at).z); });
    beyond.position.y = far ? SEA_M - nose.z : -nose.z - 20;
    horizon?.position.set(-nose.x, -nose.z, nose.y);
    M.sleeper.opacity = sleeperVisibility(velMs, o.sleeperSpacingM);
    M.sleeper.visible = M.sleeper.opacity > 0.01;
    return s;
  }

  let dawn: THREE.Texture | null = null;
  const plain = skyMaterial.map;
  const eyeCamera = new THREE.PerspectiveCamera(58, 16 / 9, 0.4, 9000);
  eyeCamera.rotation.order = "YXZ";
  return {
    proto: {
      line, trainM,
      dark: (posM) => { const s = line.fromEngine(posM); return tunnels.dark(s, 0, line.at(s).z); },
      dress(build, isPaved) { dressing = build; paved = isPaved; },
      inCab(on) {
        viewM = on ? 1300 : 700;
        Object.assign(scene.fog!, on ? { near: 150, far: far ? 5200 : 1250 } : { near: 110, far: 460 });
        // From the cab nothing has to be legible over the sky, and the Recording's dawn is brighter than its track.
        skyMaterial.map = on ? (dawn ??= skyTexture(true)) : plain;
        skyMaterial.color.setScalar(on ? 1 : SKY_DIM);
        (scene.fog as THREE.Fog).color.set(on ? 0xd9b293 : HAZE).multiplyScalar(on ? 0.85 : SKY_DIM);
        M.polished.envMapIntensity = on ? 2.6 : 1;
        M.polished.color.set(on ? 0xffffff : 0xc9c6c0);
        scene.environmentIntensity = on ? 0.95 : 0.85;
        sun.intensity = on ? 2.6 : 3.7;
        sun.color.set(on ? 0xffdcb4 : 0xffeada);
        M.sleeper.color.set(on ? 0x5d544a : 0x9a948a);
        M.ballast.color.set(on ? 0x8b8783 : 0xffffff);
        M.ground.color.set(on ? 0xb4b09c : 0xffffff);
        M.concrete.color.set(on ? 0xa39c92 : 0xffffff);
        for (const { object } of cars) object.traverse((it) => { if (it instanceof THREE.Mesh || it instanceof THREE.Sprite) it.visible = !on; });
        controls.enabled = !on;
        heading = null;
        renderer.shadowMap.needsUpdate = true;       // or the materials sample a map that was never drawn
      },
      renderFrom(posM, velMs, eye) {
        fit();
        placeWorld(posM, velMs);
        const car = cars[0].object;
        car.updateMatrixWorld();
        eyeCamera.position.set(cars[0].behind - eye.seat.behind - eye.position.z, eye.seat.up + eye.position.y, eye.seat.right + eye.position.x).applyMatrix4(car.matrixWorld);
        eyeCamera.rotation.set(car.rotation.z + eye.pitch, car.rotation.y - Math.PI / 2 + eye.yaw, 0);
        eyeCamera.fov = eye.fov;
        eyeCamera.aspect = camera.aspect;
        eyeCamera.updateProjectionMatrix();
        const s = line.fromEngine(posM);
        eyeAt(s, tunnels.dark(s, 0, line.at(s).z));
        renderer.render(scene, eyeCamera);
      },
    },
    canvas: renderer.domElement,
    setActive(on) {
      renderer.domElement.style.display = on ? "block" : "none";
      controls.enabled = on;
      turning = 0;
    },
    nextShot() {
      shot = (shot + 1) % SHOTS.length;
      heading = null;
    },
    turn(direction) { turning = direction; },
    zoom(factor) {
      arm.copy(camera.position).sub(controls.target)
        .multiplyScalar(factor).clampLength(controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target).add(arm);
    },
    render(posM, velMs, dt) {
      fit();
      placeCamera(placeWorld(posM, velMs), dt);
      const { s } = line.locate(camera.position.x + nose.x, nose.y - camera.position.z, line.indexAt(line.fromEngine(posM)), 80);
      eyeAt(s, inside * tunnels.dark(s, 0, line.at(s).z));
      renderer.render(scene, camera);
    },
  };
}
