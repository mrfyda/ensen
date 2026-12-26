// UNIT MODEL — CP UME 3400, exterior: Porto's articulated suburban Unit, four cars on
// five bogies, in metres. Neighbouring cars meet over a shared bogie.
//
// Sourced: car, bogie, axle and door spacing, width, height, floor and coupler heights, as
// written on the dimensioned drawing (trainlogistic.com, eg-3400). Windows, panel joints,
// skirts, roof casings and nose profile are SCALED off its elevation (±0.03 m).
// The front, cab windows, door leaves, circles and lettering were MEASURED off photos of 3408,
// 3426, 3427 and 3402, four of their cameras solved together with the front's own points
// (±0.03 m). The photos also overrule the drawing on the tall window: seen from outside it is
// the third from the left on every car, where the drawing mirrors two of the cars.
// Bogies, roof gear, coupler and the body's curve below 1.4 m and above 2.9 m are ESTIMATED
// off photos, and so is the saloon behind the glass.
//
// Car-local axes: x from the inner joint towards the cab, y up from the rail head,
// z to the right of travel.

import * as THREE from "three";

import {
  acUnit, box, canvasTexture, equipment, flank, lerpTable, merge, noseLoft, rod, roundRect, surface, toGroup,
} from "./shapes.ts";
import { BIG, perText, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

/** Joint to coupler face, and joint to joint. */
export const END_M = 18.08, MIDDLE_M = 15.32;
/** Between bogie centres under an end car; a middle car's are its own two joints. */
export const END_BOGIES_M = 15.06;
export const HALF_WIDTH_M = 3.122 / 2, ROOF_TOP_M = 3.946;
/** Each car by the middle of its two bogies: metres behind the coupler, and from there to either bogie. */
export const PLACES = [
  { behind: END_M - END_BOGIES_M / 2, pivot: END_BOGIES_M / 2 },
  { behind: END_M + MIDDLE_M / 2, pivot: MIDDLE_M / 2 },
  { behind: END_M + MIDDLE_M * 1.5, pivot: MIDDLE_M / 2 },
  { behind: END_M + 2 * MIDDLE_M + END_BOGIES_M / 2, pivot: END_BOGIES_M / 2 },
];
const SHARED_AXLES_M = 2.8, WHEEL_R = 0.425;
const CONTACT_WIRE_M = 5.5;

// Heights of the horizontal breaks in the body side.
const LOW = 0.565, SOLE = 0.876, BAND: Pair = [1.838, 2.896], DOOR: Pair = [1.055, 3.155], CANT = 3.694, TRANSOM = 3.21, DECK = 3.74;
const GAP = 0.2;                                       // from a joint to the car's end wall
const SHELL_X = 15.15;                                 // where the cab's moulded shell begins
const DOORS = [3.185, 12.135], DOOR_HALF = 0.797;      // the same in every car
const JOINTS = [6.004, 7.655, 9.304], ROOF_JOINTS = [5.155, 10.154], CASING: Pair = [5.77, 9.525];
const HOPPERS: Pair[] = [[4.563, 5.795], [9.517, 10.74]], INNER: Pair[] = [[6.22, 7.443], [7.862, 9.091]], OUTER: Pair[] = [[0.568, 1.796], [13.518, 14.741]];

type Car = "end" | "middle";
const bodyTo = (car: Car) => (car === "end" ? SHELL_X : MIDDLE_M - GAP);

/** Half-width of the body at a height: upright beside the windows, curving in above and below. */
const HALF: Pair[] = [
  [0.5, 1.38], [0.6, 1.44], [0.87, 1.5], [1.05, 1.54], [1.3, 1.556], [1.5, HALF_WIDTH_M], [2.9, HALF_WIDTH_M], [3.1, 1.544], [3.3, 1.506], [3.45, 1.458], [3.58, 1.4], [CANT, 1.33],
];
const halfWidth = (y: number) => lerpTable(HALF, y);
const { onSide, rim } = flank(halfWidth);
/** Door leaves are flat, so they stand back from the bulge of the side. */
const door = flank(() => 1.532);
const smooth = THREE.MathUtils.smoothstep;

// ── The cab's shell: a moulded front, then a stretch that widens into the body ──
const SHELL_BACK = 1.592;                              // metres behind the coupler
const LOFT_LOW = 0.32, LOFT_HIGH = 3.705;
/** The front in side view: [y, metres behind the coupler face]. */
const NOSE: Pair[] = [
  [0.32, 0.45], [0.42, 0.37], [0.6, 0.315], [0.86, 0.285], [0.9, 0.25], [1.4, 0.25], [1.48, 0.285], [1.75, 0.32], [1.86, 0.36], [1.95, 0.405], [2.05, 0.455], [2.24, 0.545], [2.56, 0.7], [2.9, 0.85], [3.2, 0.99], [3.44, 1.13], [3.56, 1.25], [3.64, 1.38], [LOFT_HIGH, SHELL_BACK], [3.75, 1.739],
];
const SHELL_HALF: Pair[] = [
  [0.32, 1.37], [0.5, 1.425], [0.7, 1.465], [0.86, 1.475], [0.9, 1.515], [1.15, 1.54], [1.42, 1.545], [1.54, 1.51], [2.1, 1.503], [2.5, 1.496], [2.9, 1.483], [3.1, 1.466], [3.29, 1.435], [3.44, 1.393], [3.58, 1.335], [3.66, 1.28], [LOFT_HIGH, 1.2],
];
const mean = (table: Pair[], y: number) => [-0.03, -0.015, 0, 0.015, 0.03].reduce((sum, d) => sum + lerpTable(table, y + d), 0) / 5;
const noseX = (y: number) => END_M - mean(NOSE, y);
const shellHalf = (y: number) => mean(SHELL_HALF, y);
const LOFT_ROUNDNESS = 4.6, LOFT_X = END_M - SHELL_BACK;
/** The bumper turns its corners tighter than the windscreen does. */
const roundness = (y: number) => 4.6 + 2.2 * (1 - smooth(y, 1.3, 1.6));
const loft = (y: number, z: number, n: number) => LOFT_X + (noseX(y) - LOFT_X) * (1 - Math.min(1, Math.abs(z) / shellHalf(y)) ** n) ** (1 / n);
/** Where the front's surface is at (y, z), for hanging lamps and wipers on it. */
const noseSurfaceX = (y: number, z: number) => loft(y, z, roundness(y));

const LAMP = { head: [1.628, 1.086], amber: [1.779, 1.207], tail: [1.638, 0.642] } as const;     // y, z
const SCREEN: Pair = [2.248, 3.198], POCKET: Pair = [0.51, 1.42], GRILLE = [0.77, 1.225, 0.9, 1.228] as const;
/** Half-width of the coupler's pocket, its upper corners cut across. */
const pocketHalf = (y: number) => lerpTable([[0.5, 0.6], [0.58, 0.67], [1.23, 0.685], [1.36, 0.64], [1.42, 0.55]], y);
/** The lamp clusters' inner edge, an arc from the outer top corner down. */
const clusterInner = (y: number) => 1.385 - 0.49 * Math.sqrt(Math.max(0, 1 - ((y - 1.46) / 0.5) ** 2));

/** Windscreen, lamp clusters, grilles and coupler pocket are let into the moulding. */
function noseInset(y: number, z: number): number {
  const az = Math.abs(z), n = roundness(y);
  const screen = Math.min(lerpTable([[SCREEN[0], 1.02], [SCREEN[1], 1.15]], y) - az, y - SCREEN[0], SCREEN[1] - y);
  const cluster = Math.min(az - clusterInner(y), 1.385 - az, y - 1.46, 1.96 - y);
  const grille = Math.min(az - GRILLE[0], GRILLE[1] - az, y - GRILLE[2], GRILLE[3] - y);
  const pocket = 0.014 + Math.min(pocketHalf(y) - az, y - POCKET[0], POCKET[1] - y);
  return loft(y, z, LOFT_ROUNDNESS) - loft(y, z, n)
    + 0.014 * smooth(screen, 0, 0.015) + 0.016 * smooth(cluster, 0, 0.02) + 0.05 * smooth(grille, 0, 0.02) + 0.7 * smooth(pocket, 0, 0.05);
}

/** Half-width of the shell behind the moulded front, `b` metres behind the coupler. */
const shellAt = (b: number, y: number) => {
  const k = smooth(b, SHELL_BACK - 0.2, END_M - SHELL_X), front = y > 3.6 ? THREE.MathUtils.lerp(shellHalf(3.6), 1.27, (y - 3.6) / (CANT - 3.6)) : shellHalf(y);
  return front + (halfWidth(y) - front) * k;
};

// ── Painted surfaces ─────────────────────────────────────────────────────

type Layer = "colour" | "finish" | "glow";
const YELLOW = "#e4981b", RED = "#861d2e", NAVY = "#171d2b", SILVER = "#b3b4b1", SLATE = "#2b3037", INK = "#22262b", SKIRT = "#4a535e";
/** What its sign was photographed saying, on 3426 and others; on one, "Pára em todas" stood under "Ovar" in small letters, which is left out. */
const AS_PHOTOGRAPHED = { "Porto São Bento": "P. S. Bento", "Porto Campanhã": "P. Campanha" };
/** The front unrolled: across it to the seams, then back along each cheek from `CHEEK` metres behind the coupler. */
const SEAM = 1.42, CHEEK = 0.45, FRONT_W = 2 * (SEAM + END_M - SHELL_X - CHEEK), FRONT_H = CANT + 0.03 - LOFT_LOW;

/** The black panel round the cab's side window, in metres behind the coupler. */
const SIDE_PANEL: Pair[] = [
  [1.047, 2.2], [1.043, 2.5], [1.07, 2.633], [1.158, 2.8], [1.227, 2.919], [1.33, 3.07], [1.4, 3.13], [1.48, 3.172], [1.58, 3.19], [2.46, 3.19], [2.51, 3.17], [2.53, 3.12], [2.53, 2.45], [2.505, 2.4], [2.14, 2.145], [2.06, 2.12], [1.1, 2.12], [1.055, 2.145],
];

/** CP's mark as it stands on these Units, `w` wide with its bowls centred on the origin. */
function mark(ctx: CanvasRenderingContext2D, w: number, colour: string) {
  ctx.save();
  ctx.scale(w, w);
  ctx.translate(-0.5, -0.207);
  ctx.strokeStyle = colour; ctx.lineWidth = 0.116; ctx.lineJoin = "bevel";
  ctx.beginPath();
  ctx.moveTo(0.42, 0.058); ctx.lineTo(0.207, 0.058); ctx.bezierCurveTo(0.008, 0.058, 0.008, 0.356, 0.207, 0.356);
  ctx.lineTo(0.41, 0.356); ctx.lineTo(0.59, 0.058); ctx.lineTo(0.793, 0.058); ctx.bezierCurveTo(0.992, 0.058, 0.992, 0.356, 0.793, 0.356);
  ctx.lineTo(0.64, 0.356); ctx.lineTo(0.545, 0.518);
  ctx.stroke();
  ctx.restore();
}

function paintFront(ctx: CanvasRenderingContext2D, layer: Layer, number: string, sign: string) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / FRONT_W, 0, 0, height / FRONT_H, width / 2, 0);
  const Y = (y: number) => LOFT_LOW + FRONT_H - y;
  // Finish: green is roughness and blue is metalness, as three.js samples them.
  const pick = (colour: string, finish: string) => (layer === "colour" ? colour : layer === "finish" ? finish : "#000");
  const PAINT = "rgb(0,92,0)", GLASS = "rgb(0,12,70)", MATT = "rgb(0,135,20)";
  const shape = (fill: string, draw: () => void) => { ctx.fillStyle = fill; ctx.beginPath(); draw(); ctx.fill(); };
  const poly = (pts: Pair[]) => () => { pts.forEach(([x, y]) => ctx.lineTo(x, Y(y))); ctx.closePath(); };
  const rect = (fill: string, x0: number, y0: number, x1: number, y1: number, r = 0) => shape(fill, () => ctx.roundRect(x0, Y(y1), x1 - x0, y1 - y0, r));
  const cheek = (s: number, b: number) => s * (SEAM + b - CHEEK);
  ctx.fillStyle = pick(YELLOW, PAINT);
  ctx.fillRect(-FRONT_W / 2, 0, FRONT_W, FRONT_H);

  // The bumper, and the grey faces beside the coupler.
  rect(pick(SKIRT, MATT), -FRONT_W / 2, 0, FRONT_W / 2, 0.872);
  rect(pick("#3a4048", MATT), -1.215, 0.86, 1.215, 1.222, 0.03);

  // Inside the coupler's pocket, behind the turned-in edge of the moulding.
  shape(pick("#101215", MATT), poly([[-0.665, 0.53], [0.665, 0.53], [0.665, 1.23], [0.6, 1.36], [0.53, 1.398], [-0.53, 1.398], [-0.6, 1.36], [-0.665, 1.23]]));

  // The dark mask, from the brow down round the windscreen to between the lamps.
  const mask = () => {
    ctx.moveTo(0, Y(3.625));
    for (const s of [1, -1]) {
      if (s < 0) ctx.moveTo(0, Y(3.625));
      ctx.bezierCurveTo(s * 0.7, Y(3.615), s * 1.0, Y(3.59), s * 1.09, Y(3.54));
      ctx.bezierCurveTo(s * 1.18, Y(3.49), s * 1.2, Y(3.43), s * 1.197, Y(3.34));
      for (const [x, y] of [[1.172, 3.2], [1.155, 2.73], [1.107, 2.28], [1.06, 2.13], [0.99, 1.96], [0.913, 1.793], [0.814, 1.627]] as Pair[]) ctx.lineTo(s * x, Y(y));
      ctx.bezierCurveTo(s * 0.76, Y(1.53), s * 0.7, Y(1.485), s * 0.6, Y(1.48));
      ctx.lineTo(0, Y(1.473));
    }
  };
  shape(pick(SLATE, MATT), mask);
  if (layer === "colour") {
    // Below its crease the mask turns down, away from the sky.
    ctx.save();
    ctx.beginPath(); mask(); ctx.clip();
    shape("#14171b", () => { ctx.moveTo(-1.05, Y(2.0)); ctx.bezierCurveTo(-0.8, Y(1.77), 0.8, Y(1.77), 1.05, Y(2.0)); ctx.lineTo(1.05, Y(1.4)); ctx.lineTo(-1.05, Y(1.4)); });
    ctx.restore();
  }

  // Destination window and windscreen, each in its black frame.
  shape(pick("#181b1f", MATT), poly([[-0.84, 3.51], [0.84, 3.51], [0.835, 3.235], [-0.835, 3.235]]));
  shape(pick("#0b0d10", GLASS), poly([[-0.8, 3.485], [0.8, 3.485], [0.795, 3.255], [-0.795, 3.255]]));
  shape(pick("#16191d", MATT), poly([[-1.15, 3.205], [1.15, 3.205], [1.02, 2.245], [-1.02, 2.245]]));
  shape(pick("#0c0f12", GLASS), poly([[-1.105, 3.165], [1.105, 3.165], [0.985, 2.285], [-0.985, 2.285]]));
  if (layer === "colour") {
    // Behind the glass: the lowered blind, and the desk's blue hood.
    shape("#3f474c", poly([[-1.02, 3.08], [1.02, 3.08], [0.98, 2.72], [-0.98, 2.72]]));
    shape("#1d2347", poly([[-0.9, 2.3], [-0.62, 2.31], [-0.5, 2.4], [0.5, 2.4], [0.62, 2.31], [0.9, 2.3]]));
  }

  for (const s of [-1, 1]) {
    // Lamp cluster under its clear cover.
    const cluster = (grow: number) => () => {
      ctx.moveTo(s * (1.385 + grow), Y(1.96 + grow));
      for (let i = 0; i <= 14; i++) { const y = 1.96 - (i / 14) * 0.43; ctx.lineTo(s * (clusterInner(y) - grow), Y(y + grow * (1 - i / 14))); }
      ctx.quadraticCurveTo(s * (0.89 - grow), Y(1.462 - grow), s * (0.95 - grow), Y(1.46 - grow));
      ctx.lineTo(s * (1.385 + grow), Y(1.46 - grow));
    };
    shape(pick("#0e1012", MATT), cluster(0.012));
    shape(pick("#2e3237", GLASS), cluster(-0.022));
    // A shut line round the moulded front.
    ctx.fillStyle = pick("#2a1d0c", MATT);
    ctx.fillRect(cheek(s, SHELL_BACK) - 0.006, 0, 0.012, FRONT_H);
    // The side window's black panel; the folded mirror and the sliding pane stand on it.
    shape(pick("#14181f", MATT), poly(SIDE_PANEL.map(([b, y]): Pair => [cheek(s, b), y])));
    rect(pick("#cfcfc4", PAINT), cheek(s, 1.5) - 0.06, 1.44, cheek(s, 1.5) + 0.06, 1.55, 0.01);
    // Pressed louvres either side of the coupler.
    for (let i = 0; i < 6; i++) rect(pick("#1b1f24", MATT), s * 0.985 - 0.19, 0.92 + i * 0.05, s * 0.985 + 0.19, 0.935 + i * 0.05);
  }

  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (layer !== "finish") {
    ctx.fillStyle = "#c3dc3e";
    writeDots(ctx, sign, BIG, -0.05, Y(3.397), [0.0097, 0.0097]);
  }
  if (layer !== "colour") return;
  ctx.save(); ctx.translate(-0.583, Y(2.045)); mark(ctx, 0.34, "#f4f4f2"); ctx.restore();
  ctx.fillStyle = "#f4f4f2";
  ctx.font = "italic 700 0.165px Helvetica, Arial, sans-serif";
  ctx.fillText(number, 0.52, Y(2.035));
}

/** One car side in metres, along the car's x. */
function paintSide(ctx: CanvasRenderingContext2D, car: Car, side: Side, layer: "colour" | "finish") {
  const { width, height } = ctx.canvas, colour = layer === "colour";
  const PAINT = "rgb(0,100,0)", STEEL = "rgb(0,92,150)";
  const Y = (y: number) => CANT - y;
  ctx.setTransform(width / MIDDLE_M, 0, 0, height / (CANT - SOLE), 0, 0);
  const fill = (c: string, f: string, x0: number, y0: number, x1: number, y1: number) => { ctx.fillStyle = colour ? c : f; ctx.fillRect(x0, Y(y1), x1 - x0, y1 - y0); };
  fill(SILVER, STEEL, 0, SOLE, MIDDLE_M, CANT);
  for (const [a, b] of [[0, DOORS[0] + DOOR_HALF], [DOORS[1] - DOOR_HALF, MIDDLE_M]]) fill(YELLOW, PAINT, a, BAND[1], b, CANT);
  for (const d of DOORS) fill(YELLOW, PAINT, d - DOOR_HALF, SOLE, d + DOOR_HALF, CANT);
  for (const [a, b] of [[0, DOORS[0] - DOOR_HALF], [DOORS[0] + DOOR_HALF, DOORS[1] - DOOR_HALF], [DOORS[1] + DOOR_HALF, MIDDLE_M]]) fill(NAVY, PAINT, a, BAND[0], b, BAND[1]);
  // Two half circles slipped past each other on every door, mirrored from one door to the next.
  DOORS.forEach((d) => {
    const low = (d < MIDDLE_M / 2) === side > 0 ? -1 : 1;                 // which leaf, seen from outside, has the lower half
    for (const [half, y] of [[low, 1.851], [-low, 2.368]]) {
      const towards = half * side;                                       // that leaf's side of the centre line, along x
      ctx.fillStyle = colour ? RED : PAINT;
      ctx.beginPath();
      ctx.arc(d, Y(y), 0.78, towards > 0 ? -Math.PI / 2 : Math.PI / 2, towards > 0 ? Math.PI / 2 : Math.PI * 1.5);
      ctx.fill();
    }
  });
  if (!colour) return;
  // Lettering is painted the right way round for whoever stands outside.
  const from = (x: number, y: number, draw: () => void) => { ctx.save(); ctx.translate(x, Y(y)); ctx.scale(side, 1); draw(); ctx.restore(); };
  ctx.textBaseline = "middle";
  const sign = (x: number, y: number) => from(x, y, () => {
    ctx.fillStyle = "#e9e9e4"; ctx.beginPath(); ctx.arc(0, 0, 0.062, 0, 7); ctx.fill();
    ctx.fillStyle = "#23262a"; ctx.fillRect(-0.038, -0.008, 0.07, 0.016);
    ctx.strokeStyle = "#b3202c"; ctx.lineWidth = 0.014;
    ctx.beginPath(); ctx.arc(0, 0, 0.06, 0, 7); ctx.moveTo(-0.042, -0.042); ctx.lineTo(0.042, 0.042); ctx.stroke();
  });
  sign(DOORS[0] + 1.08, 2.788); sign(DOORS[1] - 1.08, 2.788);
  if (car === "middle") return;
  from(END_M - 3.948, 1.442, () => mark(ctx, 0.883, INK));
  // On the brow the lettering starts from the cab on the left side, and ends at it on the right.
  const start = side > 0 ? END_M - 5.0 : END_M - 3.105;
  from(start + side * 0.248, 3.385, () => mark(ctx, 0.495, INK));
  from(start + side * 0.59, 3.375, () => {
    ctx.fillStyle = INK; ctx.textAlign = "left"; ctx.font = "600 0.112px Helvetica, Arial, sans-serif";
    ctx.fillText("COMBOIOS DE PORTUGAL", 0, 0, 1.285);
  });
  // Who the first doors are for: a wheelchair, a pram, a surfboard.
  const person = (x: number, h: number) => {
    ctx.beginPath(); ctx.arc(x, -h / 2 + 0.018, 0.018, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.roundRect(x - 0.024, -h / 2 + 0.042, 0.048, h * 0.42, 0.014); ctx.fill();
    ctx.fillRect(x - 0.022, -h / 2 + 0.042 + h * 0.36, 0.018, h * 0.46); ctx.fillRect(x + 0.004, -h / 2 + 0.042 + h * 0.36, 0.018, h * 0.46);
  };
  const at = END_M - 4.86;
  ctx.fillStyle = ctx.strokeStyle = "#eef0ee"; ctx.lineWidth = 0.013;
  from(at, 2.764, () => {
    ctx.beginPath(); ctx.arc(-0.015, -0.075, 0.017, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-0.015, -0.05); ctx.lineTo(-0.012, 0.015); ctx.lineTo(0.035, 0.018); ctx.lineTo(0.055, 0.07); ctx.stroke();
    ctx.beginPath(); ctx.arc(-0.008, 0.035, 0.05, -0.3, Math.PI * 1.35); ctx.stroke();
  });
  from(at, 2.495, () => {
    person(-0.055, 0.25);
    ctx.beginPath(); ctx.moveTo(0.02, -0.01); ctx.arc(0.055, -0.01, 0.036, Math.PI, 0.6); ctx.lineTo(0.03, 0.03); ctx.fill();
    for (const x of [0.034, 0.078]) { ctx.beginPath(); ctx.arc(x, 0.075, 0.013, 0, 7); ctx.stroke(); }
  });
  from(at, 2.19, () => { person(-0.02, 0.25); ctx.beginPath(); ctx.ellipse(0.045, 0, 0.026, 0.125, 0, 0, 7); ctx.fill(); });
}

/** Where a car gets dirty, painted in metres from the skirt to the roof; green marks panel joints. */
function paintSoiling(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "rgb(16,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / END_M, 0, 0, height / (ROOF_TOP_M - LOW), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_TOP_M - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, END_M, LOW, 1.3, 0.42);
  fade(0, END_M, ROOF_TOP_M, 3.55, 0.3);
  for (let i = 0; i < 170; i++) fade(rnd(0, END_M), rnd(0.01, 0.05), CANT, rnd(2.95, 3.5), rnd(0.04, 0.16));
  for (let i = 0; i < 90; i++) fade(rnd(0, 15), rnd(0.01, 0.06), BAND[0], rnd(1.0, 1.6), rnd(0.03, 0.14));
  for (const d of DOORS) for (const s of [-1, 1]) fade(d + s * (DOOR_HALF + 0.03) - 0.04, 0.08, 3.1, 1.2, 0.2);
  for (const b of [0, END_BOGIES_M]) for (let i = 0; i < 26; i++) fade(b + rnd(-2, 2), rnd(0.05, 0.4), SOLE, rnd(1.0, 1.7), rnd(0.05, 0.22));
  ctx.fillStyle = "rgba(0,255,0,0.75)";
  const joint = (x0: number, y0: number, x1: number, y1: number) => { ctx.fillRect(x0, Y(y1), Math.max(0.014, x1 - x0), Math.max(0.012, y1 - y0)); };
  for (const x of JOINTS) { joint(x - 0.007, SOLE, x - 0.007, BAND[0]); joint(x - 0.007, BAND[1], x - 0.007, CANT); }
  for (const d of DOORS) for (const s of [-1, 1]) joint(d + s * DOOR_HALF - 0.007, SOLE, d + s * DOOR_HALF - 0.007, CANT);
  for (const [a, b] of [[GAP, DOORS[0] - DOOR_HALF], [DOORS[0] + DOOR_HALF, DOORS[1] - DOOR_HALF], [DOORS[1] + DOOR_HALF, SHELL_X]]) for (const y of BAND) joint(a, y - 0.006, b, y - 0.006);
  joint(GAP, CANT - 0.006, END_M, CANT - 0.006);
  joint(SHELL_X - 0.007, SOLE, SHELL_X - 0.007, CANT);
  for (const x of ROOF_JOINTS) joint(x - 0.007, CANT, x - 0.007, ROOF_TOP_M);
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (Math.abs(z) > 1.36 || y > SOLE) return 0.72 + 0.28 * smooth(y, 0.3, 1.5);
  return (0.24 + 0.76 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

const wheelProfile = [
  [0.09, -0.02], [WHEEL_R - 0.06, 0], [WHEEL_R - 0.01, 0.01], [WHEEL_R, 0.1], [WHEEL_R + 0.03, 0.115], [WHEEL_R + 0.03, 0.14], [WHEEL_R - 0.03, 0.145], [WHEEL_R - 0.06, 0.1], [0.16, 0.08], [0.09, 0.12],
].map(([a, b]) => new THREE.Vector2(a, b));
const coil = ([x, y0, z]: Vec, y1: number, r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 41 }, (_, i) => {
  const a = (i / 40) * Math.PI * 9;
  return new THREE.Vector3(x + Math.cos(a) * r, y0 + (y1 - y0) * (i / 40), z + Math.sin(a) * r);
})), 90, 0.021, 6);
const ribbed = (x: number, z: number, y0: number, y1: number, r: number) => new THREE.LatheGeometry(
  Array.from({ length: 13 }, (_, i) => new THREE.Vector2(i % 2 ? r : r * 0.55, ((y1 - y0) * i) / 12)), 16).translate(x, y0, z);

/** The roof's edge in section, from the top of the side up and over to the deck: [y, z]. */
const PARAPET: Pair[] = [[CANT + 0.006, 1.365], [3.76, 1.342], [3.83, 1.275], [3.89, 1.175], [3.93, 1.06], [ROOF_TOP_M, 0.985], [3.94, 0.95], [DECK, 0.94]];

export default (P: TrainProfile): UnitModel => {
  if (!P.bogie || !P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads bogie and spec.gaugeMm, which the profile does not carry`);
  const endAxlesM = P.bogie.axleGapM, gaugeM = P.spec.gaugeMm / 1000;

  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const shaded = { vertexColors: true };
  const dirt = { soiling: canvasTexture(4096, 512, paintSoiling, false), lengthM: END_M, low: LOW, high: ROOF_TOP_M };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, colour = 0x4d443a) =>
    weather(m, { ...dirt, grime, dust, wave, dirt: colour });
  const skin = (car: Car, side: Side) => {
    const wrap = (layer: "colour" | "finish", w: number) => {
      const t = canvasTexture(w, Math.round(w / 4), (c) => paintSide(c, car, side, layer), layer === "colour");
      t.repeat.set(1 / MIDDLE_M, 1 / (CANT - SOLE));
      t.offset.set(0, -SOLE / (CANT - SOLE));
      return t;
    };
    const finish = wrap("finish", 1024);
    return weather(new THREE.MeshStandardMaterial({ map: wrap("colour", 4096), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1, vertexColors: true }), { ...dirt, grime: 0.6, dust: 0.3, wave: 0.03 });
  };
  const lit = (color: number) => new THREE.MeshBasicMaterial({ color });
  const M = {
    skin: { end: { 1: skin("end", 1), [-1]: skin("end", -1) }, middle: { 1: skin("middle", 1), [-1]: skin("middle", -1) } } as Record<Car, Record<Side, THREE.Material>>,
    yellow: worn(standard(YELLOW, 0.4, 0, { side: THREE.DoubleSide }), 0.4, 0.3),
    skirt: worn(standard(SKIRT, 0.55, 0.15, { side: THREE.DoubleSide }), 0.7, 0.5),
    roof: worn(standard(0x515961, 0.55, 0.15, { side: THREE.DoubleSide }), 0.4, 0.45, 0.02, 0x3a3632),
    pod: worn(standard(0x454b51, 0.68, 0.2, { side: THREE.DoubleSide }), 0.5, 0.6, 0, 0x2f2b28),
    deck: worn(standard(0x3b4046, 0.75, 0.2), 0.7, 0.7, 0, 0x2b2825),
    bellows: worn(standard(0x46535f, 0.8, 0, { side: THREE.DoubleSide }), 0.6, 0.3),
    rubber: standard(0x111214, 0.85, 0, { side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x030405, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.8, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    under: worn(standard(0x3a342e, 0.85, 0.2, shaded), 0.8, 0.6, 0, 0x4a3c2e),
    wheel: worn(standard(0x55493f, 0.6, 0.5, shaded), 0.6, 0.4, 0, 0x4a3a2c),
    steel: worn(standard(0x8d8f8e, 0.35, 0.85), 0.4, 0.3),
    damper: worn(standard(0x6b7680, 0.45, 0.4), 0.6, 0.5),
    dark: standard(0x101112, 0.95, 0, { side: THREE.DoubleSide }),
    amber: standard(0xc8641a, 0.3, 0, { emissive: 0x6a2c06, emissiveIntensity: 0.6 }),
    insulator: standard(0x54281c, 0.28),
    arrester: standard(0x3a5c86, 0.35),
    pan: standard(0x3a3c3e, 0.5, 0.6),
    // The saloon is lit by its own tubes, not by the sun.
    wall: lit(0x9b9c96), ceiling: new THREE.MeshBasicMaterial({ color: 0xa3a39c, side: THREE.DoubleSide }), floor: lit(0x53585c),
    seat: standard(0x7c1a20, 0.95, 0, { emissive: 0x6a1218, emissiveIntensity: 0.5 }), pole: lit(0xc98a14),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff6e6).multiplyScalar(2.2) }),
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
  function glaze(parts: Parts, side: Side, x0: number, x1: number, y0: number, y1: number, r: number, border = 0.018, { onSide, rim } = flank(halfWidth)) {
    const hole = roundRect(x0, y0, x1, y1, r), trim = roundRect(x0 - border, y0 - border, x1 + border, y1 + border, r + border);
    trim.holes.push(hole);
    add(parts, M.rubber, onSide(trim, side, 0.004), rim(hole, side, 0.004, -0.03));
    add(parts, M.glass, onSide(hole, side, -0.008));
    return hole;
  }

  function bodySide(parts: Parts, car: Car, side: Side) {
    const to = bodyTo(car), body = M.skin[car][side], [d0, d1] = DOORS;
    const between: Pair[] = [[GAP, d0 - DOOR_HALF], [d0 + DOOR_HALF, d1 - DOOR_HALF], [d1 + DOOR_HALF, to]];
    const tall = INNER[side > 0 ? 1 : 0];
    for (const [a, b] of between) strip(parts, body, side, a, b, SOLE, BAND[0], 0, 9);
    // Above the windows, let into by the tall window's upper light.
    for (const [a, b, y] of [[GAP, d0 - DOOR_HALF, BAND[1]], [d0 - DOOR_HALF, d0 + DOOR_HALF, DOOR[1]], [d0 + DOOR_HALF, tall[0], BAND[1]], [tall[0], tall[1], TRANSOM], [tall[1], d1 - DOOR_HALF, BAND[1]], [d1 - DOOR_HALF, d1 + DOOR_HALF, DOOR[1]], [d1 + DOOR_HALF, to, BAND[1]]]) strip(parts, body, side, a, b, y, CANT, 0, 13);
    strip(parts, M.glass, side, tall[0], tall[1], BAND[1], TRANSOM, -0.008, 6);
    for (const [a, b, c, d] of [[tall[0], tall[1], BAND[1], BAND[1] + 0.02], [tall[0], tall[1], TRANSOM - 0.02, TRANSOM], [tall[0], tall[0] + 0.02, BAND[1], TRANSOM], [tall[1] - 0.02, tall[1], BAND[1], TRANSOM]]) strip(parts, M.rubber, side, a, b, c, d, 0.003, 5);

    for (const [a, b] of between) {
      const wall = roundRect(a, BAND[0], b, BAND[1], 0.0005);
      for (const [x0, x1] of [...OUTER, ...HOPPERS, ...INNER]) if (x0 > a && x1 < b) wall.holes.push(glaze(parts, side, x0, x1, BAND[0] + 0.025, BAND[1] - 0.02, 0.012));
      add(parts, body, onSide(wall, side, 0));
    }
    for (const [x0, x1] of HOPPERS) {
      // An opening light over a fixed one, in a deep dark surround.
      const frame = roundRect(x0, 2.455, x1, BAND[1] - 0.02, 0.01), pane = roundRect(x0 + 0.1, 2.495, x1 - 0.1, 2.79, 0.02);
      frame.holes.push(pane);
      add(parts, M.rubber, onSide(frame, side, 0.008), rim(pane, side, 0.008, -0.02));
      add(parts, M.steel, box(x0 + 0.1, x1 - 0.1, 2.464, 2.472, side * HALF_WIDTH_M, side * (HALF_WIDTH_M + 0.016)));
    }

    for (const d of DOORS) {
      const opening = roundRect(d - DOOR_HALF, DOOR[0], d + DOOR_HALF, DOOR[1], 0.005);
      add(parts, M.rubber, rim(opening, side, 0.002, -0.07));
      for (const s of [-1, 1]) {
        const a = s < 0 ? d - DOOR_HALF + 0.018 : d + 0.037, b = s < 0 ? d - 0.037 : d + DOOR_HALF - 0.018, inner = s < 0 ? d - 0.205 : d + 0.205, outer = d + s * 0.54;
        const leaf = roundRect(a, DOOR[0] + 0.012, b, DOOR[1] - 0.012, 0.004);
        leaf.holes.push(glaze(parts, side, Math.min(inner, outer), Math.max(inner, outer), 1.838, 2.897, 0.008, 0.014, door));
        add(parts, body, door.onSide(leaf, side, 0));
        add(parts, M.rubber, onSide(roundRect(s < 0 ? d - DOOR_HALF : b, DOOR[0], s < 0 ? a : d + DOOR_HALF, DOOR[1], 0.001), side, -0.03));
      }
      add(parts, M.rubber, door.onSide(roundRect(d - 0.037, DOOR[0], d + 0.037, DOOR[1], 0.001), side, 0.008));
      // Push buttons on the leaf that is on the left seen from outside; the doors by the cab have a second one.
      for (const y of car === "end" && d === d1 ? [1.915, 1.714] : [1.915]) {
        const x = d - side * 0.113;
        add(parts, M.steel, rod([x, y, side * 1.53], [x, y, side * 1.548], 0.042, 24));
        add(parts, M.amber, rod([x, y, side * 1.54], [x, y, side * 1.552], 0.02, 16));
      }
      // Drip rail, door lamp and the hinged step under the sill.
      add(parts, M.rubber, box(d - 0.94, d + 0.94, 3.176, 3.194, side * 1.48, side * 1.592), box(d - DOOR_HALF, d + DOOR_HALF, DOOR[0] - 0.04, DOOR[0], side * 1.4, side * (HALF_WIDTH_M + 0.004)));
      add(parts, M.yellow, box(d - 0.075, d + 0.075, 3.196, 3.352, side * 1.44, side * 1.572));
      add(parts, M.amber, box(d - side * 0.028 - 0.022, d - side * 0.028 + 0.022, 3.295, 3.335, side * 1.567, side * 1.577));
      add(parts, M.rubber, box(d + side * 0.015 - 0.018, d + side * 0.015 + 0.018, 3.215, 3.25, side * 1.567, side * 1.576));
      add(parts, M.skirt, box(d - 0.733, d + 0.733, 0.764, 1.012, side * 1.4, side * 1.585), box(d - 0.782, d - 0.738, 0.72, 1.015, side * 1.42, side * 1.57), box(d + 0.738, d + 0.782, 0.72, 1.015, side * 1.42, side * 1.57));
      add(parts, M.dark, box(d - DOOR_HALF, d + DOOR_HALF, SOLE - 0.02, DOOR[0] - 0.03, side * 1.3, side * 1.42));
    }

    // Skirt between the bogies, its lower edge rolled under.
    const [s0, s1] = car === "end" ? [2.19, END_M - 5.0] : [2.19, MIDDLE_M - 2.19];
    add(parts, M.skirt, surface(7, 2, (r, c) => {
      const [y, z] = ([[LOW, 1.3], [LOW + 0.012, 1.4], [0.61, 1.45], [0.68, 1.478], [0.77, 1.487], [0.83, 1.48], [SOLE + 0.01, 1.44]] as Pair[])[r];
      return [c ? s1 - (y < 0.6 ? 0.06 : 0) : s0 + (y < 0.6 ? 0.06 : 0), y, side * z, c, r];
    }, side < 0));
    for (const x of [4.62, 7.66, 10.4]) add(parts, M.dark, box(x - 0.004, x + 0.004, 0.6, 0.86, side * 1.45, side * 1.489));
    add(parts, M.dark, box(8.35, 8.61, 0.725, 0.8, side * 1.45, side * 1.49));

    // The roof's edge, with a black seam at each of its joints and a lamp over each door.
    const edges = [GAP + 0.05, ...ROOF_JOINTS, to];
    for (let i = 1; i < edges.length; i++) add(parts, M.roof, surface(PARAPET.length, 2, (r, c) => [c ? edges[i] - 0.012 : edges[i - 1] + 0.012, PARAPET[r][0], side * PARAPET[r][1], c, r], side < 0));
    add(parts, M.rubber, surface(PARAPET.length - 1, 2, (r, c) => [c ? to : GAP, PARAPET[r][0] - 0.012, side * (PARAPET[r][1] - 0.012), c, r], side < 0));
    for (const d of DOORS) add(parts, M.pan, rod([d, 3.8, side * 1.24], [d, 3.81, side * 1.335], 0.055, 20), rod([d, 3.81, side * 1.33], [d, 3.812, side * 1.345], 0.036, 16));
  }

  /** One open room the length of the car: facing seats in bays, yellow poles by the doors. */
  function saloon(parts: Parts, to: number) {
    const [from, end, HALF_IN, floor, top] = [GAP + 0.02, to - 0.02, 1.47, 1.07, 3.3];
    for (const side of [1, -1] as const) {
      // Faces inwards, so the near wall drops out of its own window.
      const wall = (lo: number, hi: number) => add(parts, M.wall, surface(5, 2, (r, c) => { const y = lo + (hi - lo) * (r / 4); return [c ? end : from, y, side * Math.min(HALF_IN, halfWidth(y) - 0.07), 0, 0]; }, side > 0));
      wall(floor, BAND[0] + 0.02); wall(BAND[1] - 0.02, top);
      add(parts, M.tubes, box(from, end, top - 0.07, top - 0.03, side * 0.5, side * 0.62));
      for (const d of DOORS) for (const s of [-1, 1]) add(parts, M.pole, rod([d + s * 0.98, floor, side * 0.62], [d + s * 0.98, top, side * 0.62], 0.018, 8), rod([d + s * 0.98, 1.95, side * 0.62], [d + s * 0.98, 1.95, side * 1.42], 0.016, 8));
    }
    add(parts, M.ceiling, box(from, end, top, top + 0.02, -1.45, 1.45), box(to - 0.03, to - 0.01, floor, top, -1.45, 1.45));
    add(parts, M.floor, box(from, end, floor - 0.03, floor, -HALF_IN, HALF_IN));
    // Backs on the bays' lines, a seat in front of each.
    const seat = (x: number, facing: number) => {
      for (const z of [-1.17, -0.7, 0.7, 1.17]) add(parts, M.seat, box(x + facing * 0.03, x + facing * 0.12, 1.45, 2.26, z - 0.205, z + 0.205), box(x + facing * 0.08, x + facing * 0.5, 1.42, 1.53, z - 0.21, z + 0.21));
    };
    for (const x of [6.005, 7.655, 9.305]) { seat(x, 1); seat(x, -1); }
    seat(4.355, 1); seat(10.955, -1); seat(0.42, 1); seat(1.97, -1);
    seat(13.35, 1); seat(14.9, -1);
  }

  /** Bogies as photographed: coil springs outside the axleboxes, long links, dampers to the bodies. */
  function running(parts: Parts, centre: number, axlesM: number, shared: boolean, towardsBody: Side) {
    const half = axlesM / 2, track = gaugeM / 2 + 0.1, frameZ = 1.12, belly = shared ? 0.33 : 0.4;
    for (const s of [-1, 1] as const) {
      const at = (dx: number, y: number, dz: number): Vec => [centre + dx, y, s * (frameZ + dz)];
      const outline: Pair[] = [[0, belly], [half - 0.78, belly], [half - 0.62, 0.52], [half - 0.45, 0.66], [half + 0.5, 0.67], [half + 0.56, 0.72], [half + 0.54, 0.8], [half - 0.45, 0.82], [half - 0.68, 0.78], [half - 0.86, 0.62], [0, 0.58]];
      const frame = new THREE.Shape([...outline, ...outline.slice(1, -1).reverse().map(([x, y]): Pair => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
      add(parts, M.under, new THREE.ExtrudeGeometry(frame, { depth: 0.14, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).translate(centre, 0, s * frameZ - 0.07));
      for (const e of [-1, 1]) {
        const dx = e * half;
        add(parts, M.wheel, new THREE.LatheGeometry(wheelProfile, 48).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(centre + dx, WHEEL_R, s * track));
        add(parts, M.under, rod(at(dx, WHEEL_R, -0.1), at(dx, WHEEL_R, 0.15), 0.155, 22), rod(at(dx, WHEEL_R, 0.15), at(dx, WHEEL_R, 0.185), 0.125, 22),
          coil(at(e * (half + 0.33), 0.33, 0.07), 0.67, 0.095), rod(at(e * (half + 0.33), 0.2, 0.07), at(e * (half + 0.33), 0.34, 0.07), 0.12, 20), rod(at(e * (half + 0.33), 0.2, 0.07), at(e * (half + 0.33), 0.66, 0.07), 0.05, 12),
          box(centre + e * (half + 0.1), centre + e * (half + 0.33), 0.2, 0.3, s * (frameZ - 0.04), s * (frameZ + 0.14)),
          rod(at(e * (half - 0.16), 0.42, 0.13), at(e * (half - 0.82), 0.42, 0.13), 0.042, 12), rod(at(e * (half - 0.8), 0.34, 0.13), at(e * (half - 0.8), 0.5, 0.13), 0.085, 16), box(centre + e * (half - 0.28), centre + e * (half - 0.12), 0.33, 0.52, s * (frameZ + 0.05), s * (frameZ + 0.2)),
          box(centre + e * (half + 0.42), centre + e * (half + 0.62), 0.62, 0.76, s * (frameZ + 0.06), s * (frameZ + 0.2)));
        add(parts, M.damper, rod(at(dx, 0.5, 0.19), at(dx + e * 0.03, 0.68, 0.17), 0.046, 14), rod(at(dx + e * 0.03, 0.66, 0.17), at(dx + e * 0.04, 0.84, 0.16), 0.032, 12));
      }
      if (shared) {
        // A yaw damper to each body from one bracket under the bellows.
        for (const e of [-1, 1]) {
          add(parts, M.damper, rod(at(e * 0.12, 0.57, 0.24), at(e * 0.62, 0.68, 0.24), 0.052, 16), rod(at(e * 0.6, 0.675, 0.24), at(e * 0.98, 0.76, 0.24), 0.036, 14), box(centre + e * 0.93, centre + e * 1.08, 0.72, 0.88, s * 1.24, s * 1.42));
          add(parts, M.under, rod(at(e * 0.5, 0.3, 0.12), at(e * 0.5, 0.56, 0.12), 0.05, 14));
        }
        add(parts, M.under, box(centre - 0.13, centre + 0.13, 0.42, 0.62, s * 1.12, s * 1.4), rod(at(0, 0.62, -0.02), at(0, 0.86, -0.02), 0.26, 26),
          rod([centre + s * 0.62, 0.5, -0.5], [centre + s * 0.62, 0.5, 0.5], 0.27, 20));
      } else {
        const e = -towardsBody;
        add(parts, M.damper, rod(at(e * -0.17, 0.62, 0.24), at(e * -0.17 + towardsBody * 0.5, 0.71, 0.24), 0.052, 16), rod(at(e * -0.17 + towardsBody * 0.48, 0.705, 0.24), at(e * -0.17 + towardsBody * 0.88, 0.785, 0.24), 0.036, 14));
        add(parts, M.skirt, box(centre + towardsBody * 0.55, centre + towardsBody * 1.12, 0.79, 0.88, s * 1.24, s * 1.42));
        add(parts, M.under, rod(at(0, 0.6, -0.04), at(0, 0.86, -0.04), 0.3, 28), rod(at(towardsBody * 0.12, 0.34, 0.12), at(towardsBody * 0.12, 0.68, 0.12), 0.045, 12),
          rod([centre - towardsBody * (half + 0.62), 0.76, s * 0.96], [centre - towardsBody * (half + 0.92), 0.2, s * 0.86], 0.045, 10));
      }
    }
    for (const e of [-1, 1]) add(parts, M.wheel, rod([centre + e * half, WHEEL_R, -track], [centre + e * half, WHEEL_R, track], 0.085, 16));
    add(parts, M.under, box(centre - 0.3, centre + 0.3, 0.42, 0.7, -1.05, 1.05));
  }

  /** Half of the bellows over a joint, from the car's end wall to the joint at `joint`. */
  function bellows(parts: Parts, wallX: number, joint: number) {
    const ROWS: Pair[] = [[0.92, 1.36], [1.05, 1.43], [1.4, 1.455], [2.9, 1.455], [3.2, 1.42], [3.45, 1.33], [3.58, 1.22], [3.64, 1.05], [3.655, 0]];
    for (const side of [1, -1] as const) add(parts, M.bellows, surface(ROWS.length, 19, (r, c) => {
      const [y, z] = ROWS[r], k = c / 18, fold = 0.032 * Math.cos(k * 3 * Math.PI * 2);
      return [wallX + (joint - wallX) * k, y + (r > 6 ? fold : 0), side * Math.max(0, z + (r > 6 ? 0 : fold)), k, r];
    }, (side < 0) !== (joint < wallX)));
    add(parts, M.dark, surface(26, 2, (r, c) => { const y = SOLE + (CANT - SOLE) * (r / 25); return [wallX, y, (c ? 1 : -1) * (halfWidth(y) - 0.004), 0, 0]; }));
    // A core past the joint, for the wedge that opens on the outside of a curve.
    const past = joint + Math.sign(joint - wallX) * 0.07;
    add(parts, M.dark, ...([[0.84, 3.6, 1.0], [0.86, 3.3, 1.27], [1.1, 3.1, 1.38]] as const).map(([y0, y1, z]) => box(Math.min(wallX, past), Math.max(wallX, past), y0, y1, -z, z)));
  }

  function carBody(car: Car): Parts {
    const parts: Parts = new Map(), to = bodyTo(car), put = into(parts);
    bodySide(parts, car, 1);
    bodySide(parts, car, -1);
    saloon(parts, to);
    bellows(parts, GAP, 0);
    if (car === "middle") bellows(parts, to, MIDDLE_M);

    // Under the floor: level over the bogies, equipment between them.
    add(parts, M.under, box(GAP, to, SOLE - 0.02, SOLE + 0.06, -1.44, 1.44), box(2.3, 12.9, LOW + 0.02, LOW + 0.06, -1.36, 1.36));
    for (const [a, b, low] of car === "end" ? [[4.4, 6.9, 0.36], [7.3, 8.6, 0.3], [9.0, 11.2, 0.4]] : [[4.2, 5.4, 0.4], [6.3, 9.6, 0.26], [10.1, 11.0, 0.36]]) equipment(put, M, a, b, low, 1.18);

    // Closed in below the roof's edges, whose ends are open to the joint.
    add(parts, M.dark, box(GAP + 0.01, to - 0.01, 3.6, 3.715, -1.3, 1.3));
    // The deck between the roof's edges, ribbed lengthways, and the air-conditioning casing.
    add(parts, M.deck, box(GAP, to, DECK - 0.03, DECK, -0.945, 0.945));
    for (let z = -0.88; z < 0.9; z += 0.08) add(parts, M.deck, box(GAP + 0.02, to - 0.02, DECK, DECK + 0.012, z - 0.012, z + 0.012));
    acUnit(put, M, CASING[0], CASING[1], 4.184, 0.86, 0.2, DECK);
    for (const s of [-1, 1]) {
      const x = 7.65 + s * 0.62;
      add(parts, M.dark, new THREE.CylinderGeometry(0.36, 0.36, 0.006, 40).translate(x, 4.186, 0));
      add(parts, M.pod, new THREE.TorusGeometry(0.36, 0.014, 6, 40).rotateX(Math.PI / 2).translate(x, 4.19, 0), rod([x, 4.18, 0], [x, 4.2, 0], 0.09, 20));
      // Intakes along the casing's sides.
      for (const [a, b] of [[-0.86, -0.32], [-0.27, 0.27], [0.32, 0.86]]) add(parts, M.dark, surface(2, 2, (r, c) => [7.65 + (c ? b : a), 4.0 + r * 0.13, s * (0.86 - (0.26 + r * 0.13) * 0.248 + 0.004), 0, 0], s < 0));
    }
    return parts;
  }

  /** The leading middle car carries the pantograph beside the centre joint, and the high-voltage gear. */
  function pantographCar(): Built {
    const parts = carBody("middle"), base = DECK + 0.3, head = CONTACT_WIRE_M - 0.03;
    // Off the drawing: arm pivot, knee, and the head over the end of the car.
    const [pivot, knee, top]: Vec[] = [[1.54, base + 0.07, 0], [2.5, 4.87, 0], [0.72, head - 0.12, 0]];
    for (const x of [0.6, 1.65]) for (const z of [-0.5, 0.5]) add(parts, M.insulator, ribbed(x, z, DECK, base, 0.07));
    add(parts, M.pan, box(0.52, 1.74, base, base + 0.06, -0.55, -0.47), box(0.52, 1.74, base, base + 0.06, 0.47, 0.55), box(0.56, 0.66, base, base + 0.07, -0.5, 0.5), box(1.48, 1.62, base, base + 0.1, -0.5, 0.5),
      rod(pivot, knee, 0.055, 14, 0.042), rod([0.86, base + 0.06, 0.08], [2.2, 4.94, 0.04], 0.017),
      rod(knee, [top[0], top[1], -0.24], 0.024), rod(knee, [top[0], top[1], 0.24], 0.024), rod([top[0], top[1], -0.48], [top[0], top[1], 0.48], 0.02));
    for (const dx of [-0.16, 0.16]) {
      add(parts, M.pan, box(top[0] + dx - 0.02, top[0] + dx + 0.02, head - 0.03, head, -0.55, 0.55));
      for (const s of [-1, 1]) add(parts, M.pan, rod([top[0] + dx, head - 0.015, s * 0.55], [top[0] + dx, head - 0.08, s * 0.8], 0.015), rod([top[0] + dx, head - 0.08, s * 0.8], [top[0] + dx, head - 0.24, s * 0.92], 0.013), rod([top[0], top[1], s * 0.38], [top[0] + dx, head - 0.03, s * 0.38], 0.011));
    }
    for (const [x, z] of [[2.9, -0.45], [2.9, 0.1], [3.5, 0.45], [4.2, -0.2], [4.9, 0.35]]) add(parts, M.insulator, ribbed(x, z, DECK, DECK + 0.3, 0.075));
    add(parts, M.arrester, ribbed(2.75, 0.62, DECK, DECK + 0.38, 0.085));
    add(parts, M.pan, rod([1.7, base + 0.03, 0.4], [2.75, DECK + 0.4, 0.62], 0.014), rod([2.75, DECK + 0.4, 0.62], [3.5, DECK + 0.32, 0.45], 0.014), rod([2.9, DECK + 0.32, -0.45], [2.9, DECK + 0.32, 0.1], 0.02), rod([2.9, DECK + 0.32, 0.1], [4.2, DECK + 0.32, -0.2], 0.016), rod([4.2, DECK + 0.32, -0.2], [4.9, DECK + 0.32, 0.35], 0.016));
    add(parts, M.pod, box(3.2, 4.0, DECK, DECK + 0.2, -0.7, -0.35), box(4.5, 5.2, DECK, DECK + 0.14, -0.75, -0.1), box(10.6, 11.0, DECK, DECK + 0.15, -0.3, 0.3), box(11.3, 11.7, DECK, DECK + 0.13, -0.3, 0.3));
    running(parts, 0, SHARED_AXLES_M, true, 1);
    return merge(parts, occlusion);
  }
  function plainMiddle(): Built {
    const parts = carBody("middle");
    add(parts, M.pod, box(10.6, 11.0, DECK, DECK + 0.15, -0.3, 0.3), box(3.4, 3.8, DECK, DECK + 0.13, -0.3, 0.3));
    return merge(parts, occlusion);
  }

  function endCar(): Built {
    const parts = carBody("end");
    running(parts, 0, SHARED_AXLES_M, true, 1);
    running(parts, END_BOGIES_M, endAxlesM, false, -1);

    // ── The grey fairing over the cab, rising out of the yellow brow into the roof's edges ──
    const [b0, b1] = [1.8, END_M - SHELL_X];
    const crown = PARAPET.slice(0, 6).map(([y, z]): Pair => [z, y - PARAPET[0][0]]).reverse();
    add(parts, M.roof, surface(15, 45, (r, c) => {
      const z = 1.365 * Math.sin((c / 44 - 0.5) * Math.PI), az = Math.abs(z), b = b0 + (b1 - b0) * (r / 14) + 0.34 * (az / 1.365) ** 3 * (1 - r / 14);
      return [END_M - b, CANT + 0.006 + (lerpTable(crown, az) + 0.012 * (1 - az / 1.365)) * smooth(r / 14, -0.12, 0.46), z, 0, 0];
    }));
    add(parts, M.dark, surface(2, 13, (r, c) => { const z = (c / 12 - 0.5) * 1.9; return [SHELL_X, r ? 3.95 : DECK, z, 0, 0]; }));
    // Two whip aerials and a domed one behind it.
    add(parts, M.pod, box(14.25, 14.75, DECK, DECK + 0.13, -0.42, 0.42), rod([14.5, DECK + 0.13, 0.05], [14.5, DECK + 0.21, 0.05], 0.13, 24, 0.11));
    for (const z of [-0.68, 0.68]) add(parts, M.pan, rod([14.55, DECK, z], [14.55, DECK + 0.12, z], 0.05, 12, 0.03), rod([14.55, DECK + 0.1, z], [14.55, DECK + 0.3, z], 0.018, 8));

    // ── On the black panel at each side: a sliding window, and the mirror folded back ──
    const shell = flank((y) => shellAt(1.85, y));
    for (const side of [1, -1] as const) {
      const [x0, x1] = [END_M - 2.1, END_M - 1.63], ring = roundRect(x0, 2.105, x1, 3.11, 0.13), pane = roundRect(x0 + 0.055, 2.16, x1 - 0.055, 3.055, 0.09);
      ring.holes.push(pane);
      add(parts, M.rubber, shell.onSide(ring, side, 0.012), shell.rim(ring, side, 0.012, -0.02), shell.rim(pane, side, 0.012, -0.02));
      add(parts, M.dark, shell.onSide(pane, side, 0.004));
      add(parts, M.glass, shell.onSide(pane, side, 0.007));
      add(parts, M.pan, box(x0 + 0.05, x1 - 0.05, 2.55, 2.57, side * (shellAt(1.85, 2.56) + 0.004), side * (shellAt(1.85, 2.56) + 0.016)));
      const mirror = new THREE.ExtrudeGeometry(roundRect(-0.18, -0.245, 0.18, 0.245, 0.07), { depth: 0.07, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3 });
      add(parts, M.dark, mirror.rotateY(side > 0 ? 0.1 : Math.PI - 0.1).translate(END_M - 1.318, 2.54, side * (shellAt(1.318, 2.54) - 0.03)));
    }

    // ── Behind the front: the coupler in its pocket ──
    add(parts, M.dark, box(LOFT_X - 0.05, LOFT_X, 0.45, 1.6, -1.3, 1.3), box(LOFT_X - 0.4, END_M - 0.6, 0.33, 0.4, -1.1, 1.1));
    const cy = 1.06, face = END_M - 0.02;
    add(parts, M.steel, box(face - 0.06, face, 0.89, 1.2, -0.25, 0.25), rod([face, cy, 0.105], [face + 0.13, cy, 0.105], 0.1, 24, 0.045), box(face - 0.05, face + 0.01, 0.89, 0.915, 0.2, 0.4));
    add(parts, M.dark, rod([face - 0.02, cy, -0.11], [face + 0.004, cy, -0.11], 0.093, 28));
    add(parts, M.pan, box(face - 0.36, face - 0.05, 0.93, 1.19, -0.24, 0.24), box(face - 0.38, face + 0.02, 1.215, 1.24, -0.39, 0.39), rod([face - 1.2, cy, 0], [face - 0.3, cy, 0], 0.09, 18),
      rod([face - 0.01, 0.9, 0.0], [face + 0.13, 0.66, -0.17], 0.022, 12), rod([face - 0.01, 1.17, 0], [face + 0.008, 1.17, 0], 0.025, 16), rod([face - 0.01, 0.94, 0], [face + 0.008, 0.94, 0], 0.025, 16));
    for (const s of [-1, 1]) {
      add(parts, M.rubber, box(face - 0.24, face - 0.03, 0.92, 1.2, s * 0.285, s * 0.375));
      add(parts, M.rubber, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[face - 0.75, 1.2, s * 0.46], [face - 0.6, 0.85, s * 0.52], [face - 0.4, 0.7, s * 0.48], [face - 0.2, 0.8, s * 0.36], [face - 0.14, 0.95, s * 0.33]] as Vec[]).map((v) => new THREE.Vector3(...v))), 30, 0.021, 8));
      // Pressed ribs of the grilles beside it.
      for (let i = 0; i < 5; i++) { const y = 0.945 + i * 0.058, x = noseSurfaceX(y, 1.0); add(parts, M.skirt, box(x - 0.06, x - 0.012, y - 0.008, y + 0.012, s * 0.8, s * 1.17)); }
    }
    // The turned edge of the pocket: yellow over its arch, grey down its sides.
    const edge = (ys: number[]) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...ys.map((y): Pair => [y, -pocketHalf(y)]), ...[...ys].reverse().map((y): Pair => [y, pocketHalf(y)])].map(([y, z]) => new THREE.Vector3(noseSurfaceX(y, z) - 0.02, y - (y > 1.3 ? 0.008 : 0), z * 0.985)), false, "centripetal"), 120, 0.026, 9);
    add(parts, M.yellow, edge([1.24, 1.3, 1.36, 1.395, 1.415]));
    add(parts, M.skirt, edge([1.24, 1.0, 0.8, 0.6, 0.53, 0.515]));
    // One wiper, parked low as photographed.
    const p = (y: number, z: number): Vec => [noseSurfaceX(y, z) + 0.022, y, z];
    add(parts, M.dark, rod(p(2.215, -0.05), p(2.31, 0.42), 0.011), rod(p(2.24, 0.02), p(2.345, 0.46), 0.007), rod(p(2.29, 0.25), p(2.42, 0.93), 0.012), rod(p(2.215, -0.05), p(2.2, -0.075), 0.026));
    return merge(parts, occlusion);
  }

  // ── The moulded front and the shell behind it share one painted texture ──
  const mask = noseLoft({
    low: LOFT_LOW, high: LOFT_HIGH, rows: 230, cols: 281, roundness: LOFT_ROUNDNESS,
    back: () => LOFT_X, front: noseX, half: shellHalf, inset: noseInset, v: (y) => (y - LOFT_LOW) / FRONT_H,
  }).toNonIndexed();
  const shell = surface(57, 14, (r, c) => {
    const y = LOFT_LOW + 0.555 + (CANT - LOFT_LOW - 0.555) * (r / 56), b = SHELL_BACK + (END_M - SHELL_X - SHELL_BACK) * (c / 13);
    return [END_M - b, y, shellAt(b, y), 0, 0];
  }, true);
  const shellLeft = surface(57, 14, (r, c) => {
    const y = LOFT_LOW + 0.555 + (CANT - LOFT_LOW - 0.555) * (r / 56), b = SHELL_BACK + (END_M - SHELL_X - SHELL_BACK) * (c / 13);
    return [END_M - b, y, -shellAt(b, y), 0, 0];
  });
  const brow = surface(14, 25, (r, c) => {
    const b = SHELL_BACK + (END_M - SHELL_X - SHELL_BACK) * (r / 13), k = c / 12 - 1;
    return [END_M - b, CANT + 0.011 * (1 - k * k), k * shellAt(b, CANT), 0, 0];
  }, true);
  for (const g of [mask, shell, shellLeft, brow]) {
    // Whole triangles go to the front's part of the texture or to a cheek's, so neither smears at the seam.
    const p = g.getAttribute("position"), uv = g.getAttribute("uv"), loose = g === mask;
    for (let i = 0; i < p.count; i++) {
      const first = i - (i % 3), z = loose ? (p.getZ(first) + p.getZ(first + 1) + p.getZ(first + 2)) / 3 : p.getZ(i), y = g === brow ? CANT - 0.01 : p.getY(i);
      const across = loose && Math.abs(z) < SEAM - 0.015 ? p.getZ(i) : Math.sign(z || 1) * (SEAM + Math.max(0.12, END_M - p.getX(i)) - CHEEK);
      uv.setXY(i, 0.5 - across / FRONT_W, (y - LOFT_LOW) / FRONT_H);
    }
  }
  const shared = { end: endCar(), pantograph: pantographCar(), plain: plainMiddle() };

  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = { white: glowing(0xfff0d2, 4), red: glowing(0xff1408, 1.5), offWhite: standard(0xa4abb0, 0.12, 0.5), offRed: standard(0x5a2a2c, 0.15), amber: standard(0xb45a24, 0.2) };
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
  const finish = front("finish", 1536), glow = perText((sign) => front("glow", 2048, "", sign));

  function cab(number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const car = toGroup(shared.end), sign = state ? says : "";
    const paint = worn(new THREE.MeshStandardMaterial({
      map: front("colour", 4096, number, sign), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1,
      emissive: 0xffffff, emissiveMap: glow(sign), emissiveIntensity: state === "head" ? 0.9 : 0,
    }), 0.3, 0.25, 0.012);
    for (const g of [mask, shell, shellLeft, brow]) {
      const face = new THREE.Mesh(g, paint);
      face.castShadow = face.receiveShadow = true;
      car.add(face);
    }
    const disc = ([y, z0]: readonly [number, number], s: number, r: number, m: THREE.Material, deep: number, ring = 0.014) => {
      // Set into the moulding, facing the way it faces there.
      const z = s * z0, x = noseSurfaceX(y, z), lens = new THREE.Mesh(new THREE.CircleGeometry(r, 32).rotateY(Math.PI / 2), m);
      const rimmed = new THREE.Mesh(new THREE.TorusGeometry(r, ring, 8, 36).rotateY(Math.PI / 2), m === LENS.red || m === LENS.offRed ? M.dark : M.steel);
      const out = new THREE.Vector3(1, (noseSurfaceX(y - r, z) - noseSurfaceX(y + r, z)) / (2 * r), (noseSurfaceX(y, z - r) - noseSurfaceX(y, z + r)) / (2 * r)).normalize();
      for (const it of [lens, rimmed]) {
        it.position.set(x, y, z).addScaledVector(out, -deep);
        it.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), out);
      }
      car.add(lens, rimmed);
    };
    for (const s of [-1, 1]) {
      disc(LAMP.head, s, 0.09, state === "head" ? LENS.white : LENS.offWhite, 0.004);
      disc(LAMP.amber, s, 0.052, LENS.amber, 0.008, 0.006);
      disc(LAMP.tail, s, 0.082, state === "tail" ? LENS.red : LENS.offRed, -0.004, 0.022);
      if (state === "head") {
        const g = new THREE.Sprite(halo);
        g.scale.setScalar(1.0);
        g.position.set(END_M - 0.18, LAMP.head[0], s * LAMP.head[1]);
        car.add(g);
      }
    }
    return car;
  }

  // Numbers off photographed Units; the car at the other end is numbered fifty higher.
  const NUMBERS = [3426, 3427];
  return {
    lengthM: 2 * (END_M + MIDDLE_M),
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = NUMBERS[index % NUMBERS.length], sign = trip ? stationSign(trip.destination, 155, BIG, AS_PHOTOGRAPHED, false) : "P. S. Bento";
      const cars = [
        cab(String(number), index === 0 ? "head" : null, sign), toGroup(shared.pantograph),
        toGroup(shared.plain), cab(String(number + 50), index === count - 1 ? "tail" : null, sign),
      ];
      // Hang each car from the middle of its bogies: neighbours then meet over the one they share.
      return cars.map((body, i) => {
        const { pivot } = PLACES[i], turned = i > 1;
        body.position.x = turned ? pivot : -pivot;
        body.rotation.y = turned ? Math.PI : 0;
        const lengthM = i % 3 ? MIDDLE_M : END_M - 0.4;
        return { ...PLACES[i], object: new THREE.Group().add(body), lengthM, centreM: (turned ? -1 : 1) * (lengthM / 2 - pivot) };
      });
    },
  };
};
