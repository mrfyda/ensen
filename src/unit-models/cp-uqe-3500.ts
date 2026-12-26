// UNIT MODEL — CP UQE 3500, exterior: the double-deck four-car Unit (motor car,
// two trailers, motor car), in metres.
//
// Sourced: car lengths, bogie spacing, width, height, coupler and floor heights, as
// written on the dimensioned drawing (trainlogistic.com, eg-3500). Doors, upper
// windows, louvres, floor line and nose profile are SCALED off its elevation (±0.05 m).
// The lower windows, door sills, front, cab door, vents and livery were MEASURED off
// photos of 3575 and 3576 whose cameras were solved from the drawing (±0.05 m): as
// refitted, the lower windows and sills are 0.1 m off where the drawing has them.
// Bogie, coupler and roof details are ESTIMATED off photos of 3519, 3521 and 3529.
//
// Car-local axes: x from the inner end towards the cab, y up from the rail head,
// z to the right of travel.

import * as THREE from "three";

import {
  box, canvasTexture, cpMark, flank, lerpTable, merge, noseLoft, pantograph, rod, roundRect, surface, toGroup,
} from "./shapes.ts";
import { perText, SMALL, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

export const MOTOR_M = 26.9, TRAILER_M = 26.4;       // over the coupling planes
export const HALF_WIDTH_M = 2.926 / 2, ROOF_TOP_M = 4.3;
const BOGIE_IN = { motor: 3.45, trailer: 3.2 };       // coupling plane to bogie centre
const TRAILER_AXLES_M = 2.4;
const NOSE_BACK = MOTOR_M - 1.43;                     // where the moulded front begins
const CONTACT_WIRE_M = 5.5;

// Heights of the horizontal breaks in the body side.
const LOW = 0.26, SOLE = 0.97, FLAT = 3.25, CANT = 3.39, DECK = 3.93;
const UPPER: Pair = [2.96, 3.68], WALL_TOP = 2.9;

type Car = "motor" | "trailer";
interface Plan {
  length: number; ends: Pair; doors: number[]; doorHalf: number; doorSill: number;
  glass: Pair; lower: Pair; panes: number[]; floor: Pair[];
}
const trailerEnds = (half: Pair[]): Pair[] => [...half, ...half.map(([x, y]): Pair => [TRAILER_M - x, y]).reverse()];
const PLAN: Record<Car, Plan> = {
  motor: {
    length: MOTOR_M, ends: [0.39, NOSE_BACK], doors: [6.58, 19.95], doorHalf: 0.795, doorSill: 0.96,
    glass: [8.76, 17.65], lower: [1.2, 1.97], panes: [9.95, 11.73, 13.22, 14.72, 16.22],
    floor: [[0.39, 0.51], [1.0, 0.51], [1.45, 0.95], [4.9, 0.95], [5.2, 0.51], [8.06, 0.51], [8.37, LOW], [18.18, LOW], [18.55, 0.51], [21.6, 0.51], [21.88, 0.93], [24.98, 0.93], [25.06, 0.66], [NOSE_BACK, 0.66]],
  },
  trailer: {
    length: TRAILER_M, ends: [0.14, TRAILER_M - 0.14], doors: [3.2, 23.2], doorHalf: 1.05, doorSill: 0.96,
    glass: [5.6, 20.8], lower: [1.2, 1.97], panes: [7.11, 8.6, 10.1, 11.6, 13.09, 14.59, 16.08, 17.58, 19.29],
    floor: trailerEnds([[0.14, 0.98], [0.67, 0.64], [4.96, 0.64], [5.5, LOW]]),
  },
};
const HOPPER_M = 1.0;                                  // the framed end panes, and the vents over them
const LOUVRES: Pair[] = [[1.32, 3.4], [21.9, 24.0]], REAR_WINDOW: Pair = [3.76, 5.2];
const CAB_WINDOW: Pair = [24.92, 25.34], CAB_DOOR_GLASS = [24.87, 2.13, 25.31, 3.14, 0.11] as const;

/** Half-width of the body at a height: upright to above the doors, then the roof's arch. */
function halfWidth(y: number): number {
  if (y <= FLAT) return lerpTable([[0.1, 1.4], [0.55, HALF_WIDTH_M]], y);
  return HALF_WIDTH_M * Math.sqrt(Math.max(0, 1 - Math.min(1, (y - FLAT) / (ROOF_TOP_M - FLAT)) ** 2.2));
}
const { onSide, rim } = flank(halfWidth);
const smooth = THREE.MathUtils.smoothstep;

// The front in side view: [y, metres behind the coupler face].
const NOSE: Pair[] = [
  [0.62, 0.36], [0.8, 0.29], [1.9, 0.28], [2.2, 0.31], [2.7, 0.41], [3.2, 0.54], [3.55, 0.66], [3.9, 0.84], [4.05, 0.95], [4.15, 1.06], [4.25, 1.24], [ROOF_TOP_M, 1.42],
];
const NOSE_ROUNDNESS = 3.7, NOSE_LOW = 0.62;
const noseX = (y: number) => MOTOR_M - [-0.05, -0.025, 0, 0.025, 0.05].reduce((a, d) => a + lerpTable(NOSE, y + d), 0) / 5;
const SEAM = 1.13, LAMP_Y = 1.69, LAMP_Z = 0.7, SCREEN: Pair = [2.29, 3.19], SCREEN_HALF = 1.1, POCKET_HALF = 0.69, POCKET_TOP = 1.46;

/** Where the nose surface is at (y, z), for hanging lamps and wipers on it. */
function noseSurfaceX(y: number, z: number): number {
  const k = (1 - Math.min(1, Math.abs(z) / halfWidth(y)) ** NOSE_ROUNDNESS) ** (1 / NOSE_ROUNDNESS);
  return NOSE_BACK + (noseX(y) - NOSE_BACK) * k;
}

/** Windscreen, lamp clusters and the deep coupler pocket are let into the moulding. */
function noseInset(y: number, z: number): number {
  const az = Math.abs(z);
  const screen = Math.min(SCREEN_HALF - az, y - SCREEN[0], SCREEN[1] - y);
  const lamp = Math.min(0.355 - Math.abs(az - LAMP_Z), 0.155 - Math.abs(y - LAMP_Y));
  const pocket = Math.min(POCKET_HALF - az, POCKET_TOP - y);
  return 0.018 * smooth(screen, 0, 0.02) + 0.03 * smooth(lamp, 0, 0.03) + 0.62 * smooth(pocket, 0, 0.05);
}

// ── Painted surfaces ─────────────────────────────────────────────────────

type Layer = "colour" | "finish" | "glow";
const RED = "#c4161c", GREY = "#5c5f5e";
/** The sign on 3578, and the short form of the other name a 2300 was photographed with. */
const AS_PHOTOGRAPHED = { "Alcântara - Terra": "ALCANTARA-TERRA", "Castanheira do Ribatejo": "CAST.DO RIBATEJO" };
const FRONT_W = 5.2, FRONT_H = ROOF_TOP_M - NOSE_LOW;  // the front unrolled: across it, then back along each cheek

function paintFront(ctx: CanvasRenderingContext2D, layer: Layer, number: string, sign: string) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / FRONT_W, 0, 0, height / FRONT_H, width / 2, 0);
  const Y = (y: number) => ROOF_TOP_M - y;
  // Finish: green is roughness and blue is metalness, as three.js samples them.
  const pick = (colour: string, finish: string) => (layer === "colour" ? colour : layer === "finish" ? finish : "#000");
  const PAINT = "rgb(0,88,0)", GLASS = "rgb(0,10,80)", MATT = "rgb(0,125,30)";
  const rect = (fill: string, x0: number, y0: number, x1: number, y1: number, r = 0) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x0, Y(y1), x1 - x0, y1 - y0, r);
    ctx.fill();
  };
  /** The unrolled cheek starts at the sloping front, so an upright edge has to be drawn leaning. */
  const rake = (y: number) => lerpTable(NOSE, y) - lerpTable(NOSE, 2.72);
  const shape = (fill: string, draw: () => void) => { ctx.fillStyle = fill; ctx.beginPath(); draw(); ctx.fill(); };
  ctx.fillStyle = pick(RED, PAINT);
  ctx.fillRect(-FRONT_W / 2, 0, FRONT_W, FRONT_H);

  // White smile, then the grey mask above it, running up over the brow.
  shape(pick("#d9dad7", PAINT), () => { ctx.moveTo(-1.12, Y(2.09)); ctx.bezierCurveTo(-0.85, Y(1.8), 0.85, Y(1.8), 1.12, Y(2.09)); });
  shape(pick(GREY, MATT), () => {
    ctx.moveTo(-1.12, Y(2.09)); ctx.bezierCurveTo(-1.02, Y(2.0), 1.02, Y(2.0), 1.12, Y(2.09));
    ctx.lineTo(1.12, Y(3.9)); ctx.lineTo(1.12, 0); ctx.lineTo(-1.12, 0); ctx.lineTo(-1.12, Y(3.9));
  });
  for (const s of [-1, 1]) {
    // Each red cheek ends in a rounded shoulder below the grey roof.
    shape(pick(GREY, MATT), () => { ctx.moveTo(s * 1.1, 0); ctx.lineTo(s * 1.1, Y(3.95)); ctx.bezierCurveTo(s * 1.5, Y(3.95), s * 1.75, Y(3.72), s * 2.03, Y(CANT)); ctx.lineTo(s * 2.6, Y(CANT)); ctx.lineTo(s * 2.6, 0); });
    rect(pick("#120d0d", MATT), s * SEAM - 0.009, NOSE_LOW, s * SEAM + 0.009, 3.95);
    ctx.strokeStyle = pick("#120d0d", MATT);
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    ctx.moveTo(s * SEAM, Y(CANT)); ctx.lineTo(s * (2.165 - rake(CANT)), Y(CANT));
    for (let y = CANT; y > NOSE_LOW; y -= 0.1) ctx.lineTo(s * (2.165 - rake(y)), Y(y));
    ctx.stroke();
    // The mirror's cover, with CP's arrow pointing back along the train.
    ctx.strokeStyle = pick("#7c1013", PAINT);
    ctx.lineWidth = 0.014;
    ctx.beginPath();
    for (const [x, y] of [[1.555, 2.89], [2.09, 2.89], [2.09, 2.41], [1.555, 2.41]]) ctx.lineTo(s * (x - rake(y)), Y(y));
    ctx.closePath(); ctx.stroke();
    shape(pick("#dcdcd8", PAINT), () => { for (const [x, y] of [[1.57, 2.875], [2.08, 2.65], [1.57, 2.425]]) ctx.lineTo(s * (x - rake(y)), Y(y)); });
    for (const [x, r] of [[1.72, 0.12], [2.05, 0.095]]) {
      shape(pick("#6f0f12", MATT), () => ctx.arc(s * x, Y(1.01), r, 0, 7));
      shape(pick("#a51519", PAINT), () => ctx.arc(s * x, Y(0.995), r * 0.8, 0, 7));
      shape(pick("#3a0a0b", MATT), () => ctx.arc(s * x, Y(1.0), r * 0.4, 0, 7));
    }
    rect(pick("#585d5e", MATT), s * LAMP_Z - 0.365, LAMP_Y - 0.168, s * LAMP_Z + 0.365, LAMP_Y + 0.168, 0.075);
    rect(pick("#24282a", GLASS), s * LAMP_Z - 0.325, LAMP_Y - 0.128, s * LAMP_Z + 0.325, LAMP_Y + 0.128, 0.05);
  }
  // Under the brow of the roof: number panel, destination window and windscreen.
  shape(pick("#1a1c1d", MATT), () => { ctx.moveTo(-1.115, Y(3.725)); ctx.quadraticCurveTo(0, Y(3.86), 1.115, Y(3.725)); ctx.lineTo(1.115, Y(3.715)); ctx.quadraticCurveTo(0, Y(3.79), -1.115, Y(3.715)); });
  rect(pick("#2b2f31", MATT), -0.87, 3.215, 0.87, 3.45);
  rect(pick("#0a0b0c", GLASS), -0.83, 3.235, 0.83, 3.43, 0.015);
  rect(pick("#17191a", MATT), -SCREEN_HALF - 0.03, SCREEN[0] - 0.03, SCREEN_HALF + 0.03, SCREEN[1] + 0.02, 0.05);
  rect(pick("#1d262b", GLASS), -SCREEN_HALF + 0.01, SCREEN[0] + 0.01, SCREEN_HALF - 0.01, SCREEN[1] - 0.01, 0.05);
  rect(pick("#39434a", GLASS), -SCREEN_HALF + 0.03, 2.93, SCREEN_HALF - 0.03, SCREEN[1] - 0.03, 0.03);
  rect(pick("#1c1e1f", MATT), -POCKET_HALF, NOSE_LOW, POCKET_HALF, POCKET_TOP);

  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (layer !== "finish") {
    ctx.fillStyle = "#ff4a35";
    writeDots(ctx, sign, SMALL, 0, Y(3.333), [0.0165, 0.0195], 0.7);
  }
  if (layer !== "colour") return;
  cpMark(ctx, -0.8, Y(3.595), 0.42);
  ctx.fillStyle = "#f4f4f2";
  ctx.font = "italic 700 0.205px Helvetica, Arial, sans-serif";
  ctx.fillText(number, 0.77, Y(3.585));
}

/** One car side in metres: grey, with red ends joined by a band between the decks. */
function paintSide(ctx: CanvasRenderingContext2D, car: Car) {
  const { length, glass, lower } = PLAN[car], { width, height } = ctx.canvas;
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / length, 0, 0, height / (ROOF_TOP_M - LOW), 0, 0);
  const Y = (y: number) => ROOF_TOP_M - y, [a, b] = [glass[0] - 0.06, glass[1] + 0.06], band = lower[1] + 0.05;
  ctx.fillStyle = RED;
  ctx.beginPath();
  for (const [x, y] of [[0, CANT], [a - 0.65, CANT], [a, WALL_TOP], [b, WALL_TOP], [b + 0.8, CANT], [length, CANT], [length, SOLE], [b + 1.0, SOLE], [b + 0.18, band], [a, band], [a - 0.45, SOLE], [0, SOLE]]) ctx.lineTo(x, Y(y));
  ctx.fill();
  if (car === "motor") ctx.fillRect(24.9, Y(SOLE + 0.01), 3, 0.5);
}

/** Where a car gets dirty, painted in metres from the floor to the roof; green marks panel joints. */
function paintSoiling(ctx: CanvasRenderingContext2D, car: Car) {
  const { length, doors, doorHalf, glass, lower } = PLAN[car], { width, height } = ctx.canvas;
  ctx.fillStyle = "rgb(20,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / length, 0, 0, height / (ROOF_TOP_M - LOW), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_TOP_M - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, length, LOW, 1.25, 0.55);
  fade(0, length, ROOF_TOP_M, 3.4, 0.34);
  for (let i = 0; i < 220; i++) fade(rnd(0, length), rnd(0.01, 0.05), CANT, rnd(1.8, 3.2), rnd(0.04, 0.18));
  for (let i = 0; i < 160; i++) fade(rnd(glass[0], glass[1]), rnd(0.01, 0.06), lower[0], rnd(0.4, 1.0), rnd(0.08, 0.3));
  for (const d of doors) {
    for (const s of [-1, 1]) fade(d + s * (doorHalf + 0.04) - 0.04, 0.08, 3.2, 1.2, 0.26);
    fade(d - doorHalf, doorHalf * 2, SOLE, 1.4, 0.3);
  }
  for (const b of [BOGIE_IN[car], length - BOGIE_IN[car]]) for (let i = 0; i < 30; i++) fade(b + rnd(-2, 2), rnd(0.05, 0.4), 0.7, rnd(1.0, 1.7), rnd(0.08, 0.3));
  ctx.fillStyle = "rgba(0,255,0,0.6)";
  const joint = (x0: number, y0: number, x1: number, y1: number) => { ctx.fillRect(x0, Y(y1), Math.max(0.007, x1 - x0), Math.max(0.007, y1 - y0)); };
  joint(0, SOLE, length, SOLE); joint(0, CANT, length, CANT);
  for (const d of doors) for (const s of [-1, 1]) joint(d + s * (doorHalf + 0.2), SOLE, d + s * (doorHalf + 0.2), CANT);
  if (car === "motor") for (const [a, b] of LOUVRES) { joint(a - 0.05, 1.22, b + 0.05, 1.22); joint(a - 0.05, 1.22, a - 0.05, 3.25); joint(b + 0.05, 1.22, b + 0.05, 3.25); }
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (Math.abs(z) > 1.42 || y > SOLE) return 0.72 + 0.28 * smooth(y, 0.3, 1.5);
  return (0.24 + 0.76 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

const wheelProfile = (r: number) => [
  [0.09, -0.02], [r - 0.06, 0], [r - 0.01, 0.01], [r, 0.1], [r + 0.03, 0.115], [r + 0.03, 0.14], [r - 0.03, 0.145], [r - 0.06, 0.1], [0.16, 0.08], [0.09, 0.12],
].map(([a, b]) => new THREE.Vector2(a, b));

export default (P: TrainProfile): UnitModel => {
  if (!P.bogie || !P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads bogie and spec.gaugeMm, which the profile does not carry`);
  const { axleGapM } = P.bogie, gaugeM = P.spec.gaugeMm / 1000;

  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const shaded = { vertexColors: true };
  const soiling = (car: Car) => ({ soiling: canvasTexture(4096, 512, (c) => paintSoiling(c, car), false), lengthM: PLAN[car].length, low: LOW, high: ROOF_TOP_M });
  const dirtOn = { motor: soiling("motor"), trailer: soiling("trailer") };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4d443a) =>
    weather(m, { ...dirtOn.motor, grime, dust, wave, dirt });
  const skin = (car: Car) => {
    const map = canvasTexture(4096, 1024, (c) => paintSide(c, car), true);
    map.repeat.set(1 / PLAN[car].length, 1 / (ROOF_TOP_M - LOW));
    map.offset.set(0, -LOW / (ROOF_TOP_M - LOW));
    return weather(new THREE.MeshStandardMaterial({ map, roughness: 0.42, vertexColors: true }), { ...dirtOn[car], grime: 0.75, dust: 0.35, wave: 0.045 });
  };
  const lit = (color: number) => new THREE.MeshBasicMaterial({ color });
  const M = {
    skin: { motor: skin("motor"), trailer: skin("trailer") },
    red: worn(standard(0xb5161b, 0.45, 0, { side: THREE.DoubleSide }), 0.5, 0.3),
    leaf: worn(standard(0xc9cbc8, 0.42, 0.1), 0.45, 0.25, 0.03),
    frame: worn(standard(0x5a5d5c, 0.5, 0.4, { side: THREE.DoubleSide }), 0.5, 0.4),
    roof: worn(standard(0x636664, 0.62, 0.1, shaded), 0.35, 0.45, 0.03, 0x3a3632),
    pod: worn(standard(0x4b4d4c, 0.7, 0.2, { side: THREE.DoubleSide }), 0.5, 0.6, 0, 0x2f2b28),
    rubber: standard(0x111214, 0.85, 0, { side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x030405, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.84, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    plough: worn(standard(0x6a7073, 0.6, 0.15, { side: THREE.DoubleSide }), 0.8, 0.6),
    under: worn(standard(0x3a332c, 0.85, 0.2, shaded), 0.85, 0.6, 0, 0x4a3c2e),
    wheel: worn(standard(0x5a4b3f, 0.6, 0.5, shaded), 0.6, 0.4, 0, 0x4a3a2c),
    steel: worn(standard(0x8d8f8e, 0.35, 0.85), 0.4, 0.3),
    dark: standard(0x101112, 0.95, 0, { side: THREE.DoubleSide }),
    insulator: standard(0x54281c, 0.28),
    pan: standard(0x3a3c3e, 0.5, 0.6),
    // The saloons are lit by their own tubes, not by the sun.
    wall: lit(0x8f8f88), ceiling: new THREE.MeshBasicMaterial({ color: 0x96948a, side: THREE.DoubleSide }), floor: lit(0x4b5156), seat: standard(0x3f4a5a, 0.95, 0, { emissive: 0x3a4454, emissiveIntensity: 0.5 }),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3da).multiplyScalar(2.2) }),
    mark: new THREE.MeshStandardMaterial({
      map: canvasTexture(1536, 256, (c) => {
        c.scale(1536 / 2.7, 1536 / 2.7);
        cpMark(c, 0.35, 0.225, 0.68);
        c.fillStyle = "#f4f4f2"; c.textBaseline = "middle"; c.font = "600 0.185px Helvetica, Arial, sans-serif";
        c.fillText("COMBOIOS DE PORTUGAL", 0.8, 0.235, 1.8);
      }, true),
      transparent: true, roughness: 0.5,
    }),
  };
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
  const into = (parts: Parts): Put => (m, ...g) => add(parts, m, ...g);

  /** A run of the side between two heights, following its curve. */
  const strip = (parts: Parts, m: THREE.Material, side: Side, x0: number, x1: number, y0: number, y1: number, proud = 0, rows = 2) =>
    add(parts, m, surface(rows, 2, (r, c) => {
      const y = y0 + (y1 - y0) * (r / (rows - 1)), x = c ? x1 : x0;
      return [x, y, side * (halfWidth(y) + proud), x, y];
    }, side < 0));

  /** A flush window in the upright part of the side; returns the hole it needs. */
  function glaze(parts: Parts, side: Side, x0: number, x1: number, y0: number, y1: number, r: number, base = 0, border = 0.04, edge: THREE.Material = M.rubber) {
    const hole = roundRect(x0, y0, x1, y1, r), outer = roundRect(x0 - border, y0 - border, x1 + border, y1 + border, r + border), trim = outer.clone();
    trim.holes.push(hole);
    add(parts, edge, onSide(trim, side, base + 0.008), rim(hole, side, base + 0.008, base - 0.03));
    add(parts, M.glass, onSide(hole, side, base - 0.012));
    return hole;
  }
  /** A framed opening light: the end pane of each run, and the vents over the lower ones. */
  const hopper = (parts: Parts, side: Side, x0: number, x1: number, y0: number, y1: number) => {
    const ring = roundRect(x0, y0, x1, y1, 0.02);
    ring.holes.push(roundRect(x0 + 0.045, y0 + 0.045, x1 - 0.045, y1 - 0.045, 0.01));
    add(parts, M.frame, onSide(ring, side, 0.012), rim(ring, side, 0.012, -0.01));
  };
  /** Pressed vertical ribs over a recess: the equipment-room louvres. */
  function louvre(parts: Parts, m: THREE.Material, side: Side, x0: number, x1: number, y0: number, y1: number, pitch = 0.052) {
    const z = side * HALF_WIDTH_M;
    add(parts, m, box(x0, x1, y0, y1, z - side * 0.02, z + side * 0.012), box(x0, x1, y1, y1 + 0.03, z, z + side * 0.05), box(x0, x1, y0 - 0.02, y0, z, z + side * 0.035));
    for (let x = x0 + 0.03; x < x1 - 0.02; x += pitch) add(parts, m, box(x, x + pitch * 0.55, y0 + 0.01, y1 - 0.01, z + side * 0.01, z + side * 0.036));
  }

  function bodySide(parts: Parts, car: Car, side: Side) {
    const { ends: [from, to], doors, doorHalf, doorSill, glass, lower, panes, floor } = PLAN[car], body = M.skin[car];
    const [g0, g1] = [glass[0] - 0.05, glass[1] + 0.05];

    // The upright side in one piece, its foot following the drawing's floor line.
    const wall = new THREE.Shape(floor.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const [x, y] of [[to, FLAT], [g1, FLAT], [g1, WALL_TOP], [g0, WALL_TOP], [g0, FLAT], [from, FLAT]]) wall.lineTo(x, y);
    wall.holes.push(glaze(parts, side, ...glass, ...lower, 0.03, 0, 0.05, M.frame));
    for (const d of doors) wall.holes.push(roundRect(d - doorHalf, doorSill, d + doorHalf, 3.19, 0.01));
    if (car === "motor") {
      wall.holes.push(glaze(parts, side, ...REAR_WINDOW, 2.16, 2.88, 0.03, 0, 0.05, M.frame));
      hopper(parts, side, REAR_WINDOW[0] + 0.24, REAR_WINDOW[1] - 0.24, 2.58, 2.86);
      wall.holes.push(side < 0 ? glaze(parts, side, ...CAB_WINDOW, 2.12, 3.1, 0.13) : roundRect(...CAB_DOOR_GLASS));
    } else if (side > 0) {
      wall.holes.push(glaze(parts, side, 24.75, 25.55, 2.16, 2.88, 0.03, 0, 0.05, M.frame));
    }
    add(parts, body, onSide(wall, side, 0));

    // The upper deck's glass runs up into the curve of the roof.
    strip(parts, body, side, from, g0, FLAT, DECK, 0, 14);
    strip(parts, body, side, g1, to, FLAT, DECK, 0, 14);
    strip(parts, body, side, g0, g1, UPPER[1] + 0.05, DECK, 0, 6);
    strip(parts, M.glass, side, ...glass, ...UPPER, -0.012, 12);
    for (const [x0, x1, y0, y1] of [[g0, g1, WALL_TOP, UPPER[0]], [g0, g1, UPPER[1], UPPER[1] + 0.05], [g0, glass[0], ...UPPER], [glass[1], g1, ...UPPER]]) strip(parts, M.frame, side, x0, x1, y0, y1, 0.008, 8);
    for (const x of panes) {
      strip(parts, M.rubber, side, x - 0.012, x + 0.012, ...UPPER, -0.008, 8);
      strip(parts, M.rubber, side, x - 0.012, x + 0.012, ...lower, -0.008);
    }
    for (const [x0, x1] of [[glass[0] + 0.1, glass[0] + 0.1 + HOPPER_M], [glass[1] - 0.1 - HOPPER_M, glass[1] - 0.1]]) {
      hopper(parts, side, x0, x1, lower[1] - 0.34, lower[1] - 0.04);
      for (const [a, b, c, d] of [[x0, x1, 3.36, 3.4], [x0, x1, 3.6, 3.64], [x0, x0 + 0.04, 3.36, 3.64], [x1 - 0.04, x1, 3.36, 3.64]]) strip(parts, M.frame, side, a, b, c, d, 0.006, 3);
      // Vents added over the lower windows when the Units were refitted; not on the drawing.
      const z = side * HALF_WIDTH_M, y = lower[1] + 0.055;
      const mid = (x0 + x1) / 2, ring = roundRect(mid - 0.6, y, mid + 0.6, y + 0.27, 0.02), pane = roundRect(mid - 0.53, y + 0.055, mid + 0.53, y + 0.215, 0.01);
      ring.holes.push(pane);
      add(parts, M.frame, onSide(ring, side, 0.03), rim(ring, side, 0.03, 0));
      add(parts, M.dark, box(mid - 0.55, mid + 0.55, y + 0.05, y + 0.22, z, z + side * 0.008));
    }

    for (const d of doors) {
      const opening = roundRect(d - doorHalf, doorSill, d + doorHalf, 3.19, 0.01), edge = roundRect(d - doorHalf - 0.035, doorSill - 0.02, d + doorHalf + 0.035, 3.225, 0.02);
      edge.holes.push(opening);
      add(parts, M.rubber, onSide(edge, side, 0.006), rim(opening, side, 0.006, -0.04));
      for (const s of [-1, 1]) {
        const a = s < 0 ? d - doorHalf + 0.012 : d + 0.022, b = s < 0 ? d - 0.022 : d + doorHalf - 0.012, mid = (a + b) / 2 - s * 0.03;
        const leaf = roundRect(a, doorSill + 0.01, b, 3.175, 0.02);
        leaf.holes.push(glaze(parts, side, mid - 0.165, mid + 0.165, 1.95, 2.89, 0.15, -0.015, 0.02));
        add(parts, M.leaf, onSide(leaf, side, -0.015));
        add(parts, M.dark, box(d + s * 0.1 - 0.03, d + s * 0.1 + 0.03, 1.98, 2.06, side * 1.44, side * 1.458));
      }
      add(parts, M.rubber, onSide(roundRect(d - 0.022, doorSill, d + 0.022, 3.18, 0.001), side, -0.01));
      const z = side * HALF_WIDTH_M;
      add(parts, M.frame, box(d - doorHalf - 0.02, d + doorHalf + 0.02, 0.63, doorSill - 0.03, z - side * 0.2, z + side * 0.1));
      add(parts, M.dark, box(d - 0.07, d + 0.07, 3.245, 3.315, z - side * 0.03, z + side * 0.03));
    }

    // Air conditioning on each shoulder: a slatted intake under two hatches.
    for (const [a, b] of car === "motor" ? [[19.28, 21.59]] : [[2.05, 4.35], [TRAILER_M - 4.35, TRAILER_M - 2.05]]) {
      strip(parts, M.dark, side, a, b, 3.59, 3.75, 0.006, 6);
      for (let x = a + 0.06; x < b; x += 0.115) strip(parts, M.pod, side, x, x + 0.03, 3.6, 3.74, 0.022, 5);
      strip(parts, M.pod, side, a, b, 3.75, 3.79, 0.02, 3);
      for (const [p, q, slats] of [[a + 0.12, (a + b) / 2 - 0.05, false], [(a + b) / 2 + 0.05, b - 0.12, true]] as const) {
        strip(parts, M.pod, side, p, q, 3.81, 4.1, 0.02, 9);
        strip(parts, M.dark, side, p + 0.09, q - 0.09, 3.84, 4.06, 0.024, 7);
        if (slats) for (let i = 0; i < 5; i++) strip(parts, M.pod, side, p + 0.09, q - 0.09, 3.85 + i * 0.043, 3.868 + i * 0.043, 0.034, 2);
      }
    }
    // A bead where the side meets the roof.
    strip(parts, M.frame, side, from, g0, CANT, CANT + 0.02, 0.012);
    strip(parts, M.frame, side, g1, to, CANT, CANT + 0.02, 0.012);

    // The roof itself, up to the centre line; the motor car's stops at its pantograph.
    const roofFrom = car === "motor" ? 5.7 : from;
    add(parts, M.roof, surface(18, 2, (r, c) => {
      const y = DECK + (ROOF_TOP_M - DECK) * Math.sin((Math.PI / 2) * (r / 17)), x = c ? to : roofFrom;
      return [x, y, side * halfWidth(y), x, y];
    }, side < 0));

    add(parts, M.mark, new THREE.PlaneGeometry(2.7, 0.45).rotateY(side > 0 ? 0 : Math.PI).translate((glass[0] + glass[1]) / 2 - 0.1, 2.5, side * (HALF_WIDTH_M + 0.006)));
  }

  /** Two decks between the stairs, and the entrances at bogie height. */
  function saloon(parts: Parts, car: Car) {
    const { ends, glass } = PLAN[car], HALF = 1.36, room = (x0: number, x1: number, y0: number, y1: number, openings: Pair) => {
      for (const side of [1, -1] as const) {
        // Faces inwards, so the near wall drops out of its own window.
        const wall = (lo: number, hi: number) => add(parts, M.wall, surface(6, 2, (r, c) => { const y = lo + (hi - lo) * (r / 5); return [c ? x1 : x0, y, side * Math.min(HALF, halfWidth(y) - 0.05), 0, 0]; }, side > 0));
        wall(y0, openings[0]); wall(openings[1], y1);
        add(parts, M.tubes, box(x0, x1, y1 - 0.07, y1 - 0.03, side * 0.42, side * 0.5));
      }
      const across = (y: number) => Math.min(HALF, halfWidth(y) - 0.05);
      add(parts, M.ceiling, box(x0, x1, y1, y1 + 0.02, -across(y1 + 0.02), across(y1 + 0.02)));
      for (const x of [x0, x1]) add(parts, M.ceiling, surface(10, 2, (r, c) => { const y = y0 + (y1 - y0) * (r / 9); return [x, y, (c ? 1 : -1) * across(y), 0, 0]; }, x === x0));
      add(parts, M.floor, box(x0, x1, y0 - 0.03, y0, -HALF, HALF));
    };
    room(glass[0] - 0.1, glass[1] + 0.1, 0.39, 2.24, [PLAN[car].lower[0], PLAN[car].lower[1]]);
    room(glass[0] - 0.1, glass[1] + 0.1, 2.32, 4.08, UPPER);
    room(ends[0] + 0.1, glass[0] - 0.2, 1.06, 3.34, [1.9, 2.9]);
    room(glass[1] + 0.2, car === "motor" ? 21.6 : ends[1] - 0.1, 1.06, 3.34, [1.9, 2.9]);
    for (const deck of [0.39, 2.32]) for (let x = glass[0] + 0.35; x < glass[1] - 0.6; x += 0.77) for (const z of [-1.08, -0.6, 0.6, 1.08]) {
      add(parts, M.seat, box(x, x + 0.1, deck + 0.42, deck + 1.18, z - 0.21, z + 0.21), box(x, x + 0.45, deck + 0.36, deck + 0.48, z - 0.21, z + 0.21));
    }
  }

  /** The bogie as photographed under 35xx: a swan-necked frame hung on air springs, with a yaw damper to the body. */
  function running(parts: Parts, centre: number, car: Car, inward: Side) {
    const half = (car === "motor" ? axleGapM : TRAILER_AXLES_M) / 2, wheelR = car === "motor" ? 0.46 : 0.425, reach = half + 0.32;
    const [track, frameZ] = [gaugeM / 2 + 0.1, 1.13];
    for (const s of [-1, 1] as const) {
      const outline: Pair[] = [[0, 0.3], [0.62, 0.3], [0.86, 0.5], [0.98, 0.6], [reach, 0.62], [reach, 0.8], [half - 0.2, 0.82], [0.72, 0.68], [0.5, 0.56], [0, 0.56]];
      const frame = new THREE.Shape([...outline, ...outline.slice(1, -1).reverse().map(([x, y]): Pair => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
      const z = s * frameZ, at = (dx: number, y: number, dz: number): Vec => [centre + dx, y, z + s * dz];
      add(parts, M.under, new THREE.ExtrudeGeometry(frame, { depth: 0.13, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).translate(centre, 0, z - 0.065),
        rod(at(0, 0.6, -0.04), at(0, 0.78, -0.04), 0.3, 28), rod(at(0, 0.78, -0.04), at(0, 0.86, -0.04), 0.34, 28), rod(at(0, 0.565, -0.04), at(0, 0.61, -0.04), 0.36, 28));
      for (const e of [-1, 1]) {
        const dx = e * half;
        add(parts, M.wheel, new THREE.LatheGeometry(wheelProfile(wheelR), 48).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(centre + dx, wheelR, s * track));
        add(parts, M.under, rod(at(dx, wheelR, -0.08), at(dx, wheelR, 0.14), 0.15, 20), rod(at(dx, wheelR, 0.14), at(dx, wheelR, 0.18), 0.1, 20),
          rod(at(dx - 0.2, 0.55, 0.02), at(dx - 0.2, 0.68, 0.02), 0.085, 14), rod(at(dx + 0.2, 0.55, 0.02), at(dx + 0.2, 0.68, 0.02), 0.085, 14),
          box(centre + dx - 0.29, centre + dx + 0.29, wheelR - 0.06, wheelR + 0.1, z - 0.06, z + 0.06),
          rod(at(e * (reach - 0.03), 0.36, 0.09), at(e * (reach - 0.03), 0.84, 0.09), 0.05, 12), rod(at(e * 0.45, 0.35, 0.08), at(e * 0.36, 0.86, 0.08), 0.028),
          box(centre + e * (half - wheelR - 0.13), centre + e * (half - wheelR - 0.05), wheelR - 0.16, wheelR + 0.12, s * (track - 0.08), s * (track + 0.08)));
      }
      if (car === "motor") {
        add(parts, M.under, rod(at(inward * 0.12, 0.44, 0.27), at(inward * 0.78, 0.48, 0.27), 0.055, 16), rod(at(inward * 0.02, 0.44, 0.27), at(inward * 1.0, 0.49, 0.27), 0.026),
          box(centre + inward * 0.9, centre + inward * 1.12, 0.42, 0.96, s * 1.36, s * 1.52), rod(at(-0.12, 0.26, 0.12), at(0.2, 0.26, 0.12), 0.075, 14));
        add(parts, M.red, box(centre + inward * 0.68, centre + inward * 1.12, 0.95, 1.13, s * 1.4, s * 1.63));
        // Traction motor and gear case, just visible between the wheels.
        add(parts, M.under, rod([centre + s * 0.55, 0.52, -0.55], [centre + s * 0.55, 0.52, 0.55], 0.28, 20));
      }
    }
    for (const e of [-1, 1]) add(parts, M.wheel, rod([centre + e * half, wheelR, -track], [centre + e * half, wheelR, track], 0.09, 16));
    add(parts, M.under, box(centre - 0.42, centre + 0.42, 0.4, 0.72, -1.05, 1.05));
  }

  function carBody(car: Car): Parts {
    const parts: Parts = new Map(), { ends: [from, to], length, } = PLAN[car];
    bodySide(parts, car, 1);
    bodySide(parts, car, -1);
    saloon(parts, car);
    for (const x of car === "motor" ? [from] : [from, to]) {
      const out = x < length / 2 ? -1 : 1, plane = x < length / 2 ? 0 : length;
      add(parts, M.dark, surface(32, 2, (r, c) => { const y = SOLE + (ROOF_TOP_M - 0.004 - SOLE) * (r / 31); return [x, y, (c ? 1 : -1) * halfWidth(y), 0, 0]; }));
      // The portal round the gangway, and its bellows to the coupling plane.
      for (const s of [-1, 1] as const) strip(parts, M.pod, s, Math.min(x, x - out * 0.16), Math.max(x, x - out * 0.16), 1.1, ROOF_TOP_M - 0.001, 0.016, 48);
      for (let i = 0, n = Math.max(2, Math.round(Math.abs(plane - x) / 0.05)); i < n; i++) {
        const at = x + ((plane - x) * (i + 0.5)) / n;
        add(parts, M.rubber, box(at - 0.014, at + 0.014, 1.05, 3.45, -0.78 + (i % 2) * 0.05, 0.78 - (i % 2) * 0.05));
      }
      for (const z of [-1.0, 1.0]) for (const y of [1.15, 3.5]) add(parts, M.dark, rod([x, y, z], [plane, y, z], 0.06, 12));
    }
    running(parts, BOGIE_IN[car], car, 1);
    running(parts, length - BOGIE_IN[car], car, -1);
    // Floors: low between the bogies, high over them.
    const [w0, w1] = PLAN[car].floor.filter(([, y]) => y === LOW).map(([x]) => x);
    add(parts, M.under, box(w0, w1, LOW + 0.01, LOW + 0.06, -1.4, 1.4), box(from, w0 + 0.05, 0.96, 1.02, -1.42, 1.42), box(w1 - 0.05, to, 0.96, 1.02, -1.42, 1.42), box(w0, w0 + 0.04, LOW + 0.01, 1.0, -1.4, 1.4), box(w1 - 0.04, w1, LOW + 0.01, 1.0, -1.4, 1.4));
    for (const b of [BOGIE_IN[car], length - BOGIE_IN[car]]) add(parts, M.dark, box(b - 1.6, b + 1.6, 0.74, 0.97, -0.95, 0.95));
    return parts;
  }

  function motorCar(): Built {
    const parts = carBody("motor"), put = into(parts);

    // ── Both sides differ at the cab: a door on the right, a fixed window on the left ──
    louvre(parts, M.red, -1, LOUVRES[1][0], LOUVRES[1][1], 2.18, 3.11);
    for (const side of [1, -1] as const) louvre(parts, M.red, side, LOUVRES[0][0], LOUVRES[0][1], 2.18, 3.11);
    louvre(parts, M.red, 1, 23.05, 23.85, 2.29, 3.14, 0.045);
    louvre(parts, M.red, 1, 20.83, 21.66, 2.7, 3.18, 0.045);
    for (const x of [22.92, 23.34]) louvre(parts, M.red, 1, x, x + 0.23, 1.4, 1.95, 0.042);
    const flankZ = HALF_WIDTH_M, lid = roundRect(22.64, 1.27, 24.04, 2.06, 0.03);
    lid.holes.push(roundRect(22.67, 1.3, 24.01, 2.03, 0.02));
    add(parts, M.red, onSide(lid, 1, 0.02), rim(lid, 1, 0.02, 0));
    for (let i = 0; i < 4; i++) add(parts, M.dark, box(23.05, 23.9, 2.1 + i * 0.042, 2.12 + i * 0.042, flankZ, flankZ + 0.012));
    const [d0, d1] = [24.78, 25.4], door = roundRect(d0, 1.24, d1, 3.2, 0.05);
    const [gx0, gy0, gx1, gy1, gr] = CAB_DOOR_GLASS, pane = glaze(parts, 1, gx0, gx1, gy0, gy1, gr, 0.002), slot = roundRect(d0 - 0.015, 1.225, d1 + 0.015, 3.215, 0.06);
    slot.holes.push(door);
    door.holes.push(pane);
    add(parts, M.rubber, onSide(slot, 1, 0.006));
    add(parts, M.red, onSide(door, 1, 0.004));
    for (const x of [24.52, 25.38]) {
      const z = flankZ + 0.06;
      add(parts, M.steel, rod([x, 1.28, z], [x, 2.44, z], 0.016), rod([x, 1.28, z], [x, 1.24, flankZ], 0.016), rod([x, 2.44, z], [x, 2.48, flankZ], 0.016));
    }
    add(parts, M.steel, box(d0 + 0.05, d0 + 0.19, 1.6, 1.64, flankZ, flankZ + 0.04), box(d0, d1, 1.19, 1.22, flankZ - 0.02, flankZ + 0.03));
    for (const y of [0.42, 0.76]) add(parts, M.steel, box(d0 + 0.16, d0 + 0.42, y, y + 0.025, 1.3, 1.5));
    for (const x of [d0 + 0.16, d0 + 0.42]) add(parts, M.pan, rod([x, 0.42, 1.44], [x, 0.84, 1.44], 0.012));

    // ── Under the front: plough, coupler and its hoses ──
    add(parts, M.plough, ...([1, -1] as const).map((s) => surface(5, 2, (r, c) => {
      const k = r / 4, tilt = 0.06 * Math.sin(k * Math.PI);
      return [MOTOR_M - (c ? 0.7 : 0.4) - tilt, 0.08 + (c ? 0.28 : 0.44) * k, s * (c ? 1.04 : 0), 0, 0];
    }, s < 0)));
    for (const z of [-0.75, 0.75]) add(parts, M.under, box(MOTOR_M - 0.95, MOTOR_M - 0.6, 0.35, 0.75, z - 0.05, z + 0.05));
    add(parts, M.dark, box(NOSE_BACK - 0.05, NOSE_BACK, 0.62, 1.6, -1.35, 1.35), box(NOSE_BACK, MOTOR_M - 0.98, 0.6, 0.64, -1.2, 1.2));
    // The coupler's doors, folded back into the pocket.
    for (const s of [-1, 1]) add(parts, M.plough, surface(2, 2, (r, c) => [MOTOR_M - (c ? 0.62 : 0.34), r ? 1.42 : 0.72, s * (c ? 0.46 : 0.68), 0, 0], s > 0));
    const cy = 1.05;
    add(parts, M.pan, box(MOTOR_M - 0.9, MOTOR_M - 0.2, cy - 0.09, cy + 0.09, -0.1, 0.1), box(MOTOR_M - 0.24, MOTOR_M - 0.02, cy - 0.17, cy + 0.16, -0.24, 0.24),
      box(MOTOR_M - 0.3, MOTOR_M - 0.03, cy + 0.2, cy + 0.31, -0.26, 0.26), rod([MOTOR_M - 0.06, cy + 0.27, -0.26], [MOTOR_M - 0.06, cy + 0.27, 0.26], 0.055, 14),
      rod([MOTOR_M - 0.02, cy, 0.11], [MOTOR_M + 0.09, cy, 0.11], 0.095, 20, 0.05), rod([MOTOR_M - 0.02, cy, -0.12], [MOTOR_M - 0.004, cy, -0.12], 0.115, 20),
      rod([MOTOR_M - 0.05, cy - 0.17, -0.02], [MOTOR_M + 0.1, cy - 0.34, -0.08], 0.018));
    add(parts, M.dark, rod([MOTOR_M - 0.01, cy, -0.12], [MOTOR_M + 0.001, cy, -0.12], 0.095, 20));
    for (const z of [-0.4, 0.36]) add(parts, M.rubber, rod([MOTOR_M - 0.75, 1.2, z], [MOTOR_M - 0.5, 0.72, z * 1.1], 0.022), rod([MOTOR_M - 0.5, 0.72, z * 1.1], [MOTOR_M - 0.3, 0.86, z * 0.75], 0.022));

    // Wipers, parked low as photographed.
    for (const z of [-0.08, 0.735]) {
      const p = (y: number, at: number): Vec => [noseSurfaceX(y, at) + 0.012, y, at];
      add(parts, M.dark, rod(p(2.19, z - 0.6), p(2.35, z - 0.18), 0.012), rod(p(2.37, z - 0.32), p(2.37, z + 0.32), 0.009));
    }

    // ── The well for the pantograph, behind the upper deck ──
    const [ramp0, ramp1] = [5.7, 5.33], deck = 3.95;
    add(parts, M.roof, surface(12, 2, (r, c) => { const y = deck + (ROOF_TOP_M - deck) * (r / 11); return [ramp1 + (ramp0 - ramp1) * (r / 11), y, (c ? -1 : 1) * halfWidth(y), 0, y]; }));
    for (const side of [1, -1] as const) strip(parts, M.roof, side, 0.55, ramp1 + 0.1, DECK, 4.02, 0, 3);
    add(parts, M.roof, box(0.55, ramp0, deck - 0.03, deck, -1.14, 1.14));
    for (const side of [1, -1] as const) for (const [a, b] of [[0.62, 2.9], [2.96, 5.2]]) strip(parts, M.pod, side, a, b, 3.72, 4.0, 0.014, 6);
    add(parts, M.pod, box(0.62, 1.85, deck, 4.17, -0.55, 0.55), box(4.6, 5.0, deck, 4.12, -0.3, 0.3));
    // The shared pantograph has its knee behind it; this one's points at the cab.
    const at = 3.0, turned: Put = (m, ...g) => put(m, ...g.map((it) => it.rotateY(Math.PI).translate(2 * at, 0, 0)));
    pantograph(turned, M, at, CONTACT_WIRE_M, deck);
    return merge(parts, occlusion);
  }

  const mask = noseLoft({
    low: NOSE_LOW, high: ROOF_TOP_M, rows: 190, cols: 241, roundness: NOSE_ROUNDNESS,
    back: () => NOSE_BACK - 0.04, front: noseX, half: (y) => halfWidth(y) + 0.004, inset: noseInset, v: (y) => (y - NOSE_LOW) / FRONT_H,
  });
  // Past its seams the front is unrolled along the car, so that the cheeks are painted true.
  const p = mask.getAttribute("position"), uv = mask.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i), along = Math.abs(z) > SEAM ? Math.max(0, noseSurfaceX(y, SEAM) - p.getX(i)) : 0;
    uv.setX(i, 0.5 - (z + Math.sign(z) * along) / FRONT_W);
  }
  const shared = { motor: motorCar(), trailer: merge(carBody("trailer"), occlusion) };

  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = { white: glowing(0xfff0d2, 4), red: glowing(0xff1408, 1.5), offWhite: standard(0x9aa1a6, 0.12, 0.5), offRed: standard(0x5a1416, 0.15) };
  const halo = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,240,210,0.9)"); g.addColorStop(0.18, "rgba(255,228,186,0.3)"); g.addColorStop(1, "rgba(255,214,160,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const front = (l: Layer, w: number, number = "", sign = "") => canvasTexture(w, Math.round((w * FRONT_H) / FRONT_W), (c) => paintFront(c, l, number, sign), l !== "finish");
  const finish = front("finish", 1024), glow = perText((sign) => front("glow", 2048, "", sign));

  function cab(number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const car = toGroup(shared.motor), sign = state === "head" ? says : "";      // dark at the tail, as on 3519
    const face = new THREE.Mesh(mask, worn(new THREE.MeshPhysicalMaterial({
      map: front("colour", 3072, number, sign), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1,
      emissive: 0xffffff, emissiveMap: glow(sign), emissiveIntensity: state === "head" ? 1.5 : 0,
    }), 0.3, 0.3, 0.015));
    face.castShadow = face.receiveShadow = true;
    car.add(face);
    const disc = (z: number, r: number, m: THREE.Material) => {
      const x = noseSurfaceX(LAMP_Y, z) - 0.022, lens = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateY(Math.PI / 2), m);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 32).rotateY(Math.PI / 2), M.steel);
      for (const it of [lens, ring]) {
        it.position.set(x, LAMP_Y, z);
        it.rotation.y = Math.atan((noseSurfaceX(LAMP_Y, z + r) - noseSurfaceX(LAMP_Y, z - r)) / (2 * r));
      }
      car.add(lens, ring);
    };
    for (const s of [-1, 1]) {
      // From the outside in: headlamp, tail lamp, marker.
      disc(s * (LAMP_Z + 0.2), 0.088, state === "head" ? LENS.white : LENS.offWhite);
      disc(s * LAMP_Z, 0.08, state === "tail" ? LENS.red : LENS.offRed);
      disc(s * (LAMP_Z - 0.2), 0.088, LENS.offWhite);
      if (state === "head") {
        const g = new THREE.Sprite(halo);
        g.scale.setScalar(1.0);
        g.position.set(MOTOR_M + 0.05, LAMP_Y, s * (LAMP_Z + 0.2));
        car.add(g);
      }
    }
    return car;
  }

  // Numbers off photographed Units; the car at the other end is numbered fifty higher.
  const NUMBERS = [3525, 3529];
  return {
    lengthM: 2 * (MOTOR_M + TRAILER_M),
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = NUMBERS[index % NUMBERS.length], sign = trip ? stationSign(trip.destination, 98, SMALL, AS_PHOTOGRAPHED) : "ALCANTARA-TERRA";
      // Hang each car from the middle of its bogies, which is what the track steers.
      const hang = (body: THREE.Group, length: number, ahead: number, turned: boolean) => {
        body.position.x = turned ? length / 2 : -length / 2;
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind: ahead + length / 2, pivot: length / 2 - BOGIE_IN[length === MOTOR_M ? "motor" : "trailer"], lengthM: length - 0.5 };
      };
      return [
        hang(cab(String(number), index === 0 ? "head" : null, sign), MOTOR_M, 0, false),
        hang(toGroup(shared.trailer), TRAILER_M, MOTOR_M, false),
        hang(toGroup(shared.trailer), TRAILER_M, MOTOR_M + TRAILER_M, true),
        hang(cab(String(number + 50), index === count - 1 ? "tail" : null, sign), MOTOR_M, MOTOR_M + 2 * TRAILER_M, true),
      ];
    },
  };
};
