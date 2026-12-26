// UNIT MODEL — CP UDD 450, exterior: the two-car diesel railcar (motor car and driving
// trailer) in ribbed stainless steel, in metres.
//
// Sourced: lengths, bogie spacing, width, heights, floor and buffers, as written on the
// dimensioned drawing (trainlogistic.com, eg-0450). Doors, windows, skirts and the roof
// casing are SCALED off its elevation (±0.05 m). The front, its lamps, the cab doors and
// the colour bands were MEASURED off photos of 0467 and 0463 whose cameras were solved
// from the drawing (±0.03 m): the drawing has the windscreen's posts 0.1 m too close.
// The bogie was measured off a side-on photo, by the 2.59 m plate it wears.
//
// ESTIMATED off photos: what hangs under the floor, the roof casing's grilles and cap,
// the gangway. No photo shows where the engines' exhausts end: only the silencer beside
// the motor car's doors is modelled. The livery is as seen on 0455, 0460 and 0466, 2022-23.
//
// Car-local axes: x from the inner end towards the cab, y up from the rail head,
// z to the right of travel. Most lengths are written as on the drawing, back from the
// buffer faces, and turned into x by `at`.

import * as THREE from "three";

import { box, canvasTexture, cpMark, flank, lerpTable, merge, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { perText, SMALL, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Side, Vec } from "./shapes.ts";

export const UNIT_M = 51.96, CAR_M = UNIT_M / 2;       // over the buffers; a car to the middle of the gangway
export const HALF_WIDTH_M = 2.97 / 2, ROOF_TOP_M = 3.94, CASING_TOP_M = 4.392;
export const BOGIE_FROM_BUFFER_M = 0.65 + 3.55, BOGIE_GAP_M = 18.12, BUFFER_Y = 1.06, BUFFER_GAP_M = 2, FLOOR_Y = 1.33;
const at = (back: number) => CAR_M - back;
const INNER = 0.31;                                    // coupling plane to the body's inner end
const NOSE_BACK = 0.98, HEAD_BACK = 1.05;              // where the painted front ends, below and above the windows

// Heights of the horizontal breaks in the side.
const RIBS_LOW = 1.36, RIBS_HIGH = 2.085, BAND_LOW: Pair = [2.095, 2.145], GLASS_Y: Pair = [2.19, 3.07], BAND_HIGH: Pair = [3.15, 3.195], SHOULDER = 3.42;
const RIB_PITCH_M = 0.04;

/** The roof in section, from the top of the side to the crown: [y, half-width]. */
const ROOF: Pair[] = [[SHOULDER, HALF_WIDTH_M], [3.48, 1.48], [3.54, 1.462], [3.6, 1.43], [3.65, 1.385], [3.69, 1.33], [3.725, 1.26], [3.76, 1.16], [3.8, 1.02], [3.84, 0.84], [3.88, 0.63], [3.91, 0.43], [3.93, 0.24], [ROOF_TOP_M, 0]];
const RIBBED_ROOF = 8;                                 // the rows of that table that are ribbed; the crown is painted
const halfWidth = (y: number) => (y <= SHOULDER ? HALF_WIDTH_M : lerpTable(ROOF, y));
const { onSide, rim } = flank(() => HALF_WIDTH_M);
const smooth = THREE.MathUtils.smoothstep;

type Car = "motor" | "trailer";
/** Everything along one side, metres back from the buffers. */
interface Flank { glass: Pair[]; panes: number[]; hoppers: Pair[]; doors: { from: number; to: number; leaves: number }[]; cabDoor: boolean; luggage: boolean; skirt: Pair[] }
const MOTOR_DOORS = [{ from: 12.175, to: 14.247, leaves: 2 }], TRAILER_DOORS = [{ from: 14.006, to: 15.08, leaves: 1 }, { from: 24.28, to: 25.34, leaves: 1 }];
const skirtFront: Pair[] = [[0.98, 0.7], [1.2, 0.71], [1.8, 0.72], [2.1, 0.82], [2.44, 0.985]];
const PLAN: Record<Car, Record<Side, Flank>> = {
  motor: {
    [-1]: {
      glass: [[0.99, 1.4], [2.3, 11.46], [14.93, 25.47]], panes: [3.73, 5.28, 6.84, 8.39, 9.94, 16.47, 18.02, 19.59, 21.14, 22.63, 24.05],
      hoppers: [[2.46, 3.45], [24.2, 25.3]], doors: MOTOR_DOORS, cabDoor: true, luggage: false,
      skirt: [...skirtFront, [10.78, 0.985], [11.28, 0.776], [15.09, 0.776], [15.63, 0.985], [24.01, 0.985], [24.59, 0.745], [25.67, 0.745]],
    },
    [1]: {
      glass: [[0.99, 11.46], [14.93, 25.47]], panes: [1.45, 2.3, 3.73, 5.28, 6.84, 8.39, 9.94, 16.47, 18.02, 19.59, 21.14, 22.63, 24.05],
      hoppers: [[1.55, 2.2], [24.2, 25.3]], doors: MOTOR_DOORS, cabDoor: false, luggage: false,
      skirt: [...skirtFront, [10.78, 0.985], [11.28, 0.776], [15.09, 0.776], [15.63, 0.985], [24.01, 0.985], [24.59, 0.745], [25.67, 0.745]],
    },
  },
  trailer: {
    [-1]: {
      glass: [[0.99, 1.4], [4.873, 13.487], [15.5, 23.47]], panes: [6.79, 8.505, 10.22, 11.93, 17.09, 18.65, 20.2, 21.75],
      hoppers: [[4.97, 6.7], [21.85, 23.3]], doors: TRAILER_DOORS, cabDoor: true, luggage: true,
      skirt: [...skirtFront, [12.61, 0.985], [13.14, 0.776], [15.89, 0.776], [16.47, 0.985], [23.77, 0.985], [24.28, 0.745], [25.67, 0.745]],
    },
    [1]: {
      glass: [[0.99, 2.095], [4.873, 13.487], [15.5, 23.47]], panes: [6.79, 8.505, 10.22, 11.93, 17.09, 18.65, 20.2, 21.75],
      hoppers: [[4.97, 6.7], [21.85, 23.3]], doors: TRAILER_DOORS, cabDoor: false, luggage: true,
      skirt: [...skirtFront, [12.61, 0.985], [13.14, 0.776], [15.89, 0.776], [16.47, 0.985], [23.77, 0.985], [24.28, 0.745], [25.67, 0.745]],
    },
  },
};
const CAB_DOOR: Pair = [1.484, 2.09], LUGGAGE: Pair = [2.739, 3.748];

// ── The front: flat in the middle, its two sides turned back ─────────────
const KINK = 0.51, SETBACK = Math.tan(THREE.MathUtils.degToRad(16.6)), CORNER = 0.13;
/** On the centre line: [y, metres behind the buffer faces]. Each run is one smooth surface. */
const NOSE: Record<string, Pair[]> = {
  apron: [[0.96, 0.612], [0.98, 0.6], [1.285, 0.6]],
  strip: [[1.287, 0.548], [1.3, 0.532], [1.335, 0.532], [1.35, 0.548]],
  chin: [[1.36, 0.556], [1.51, 0.458], [1.535, 0.444], [1.56, 0.437], [1.73, 0.435], [1.885, 0.436], [1.915, 0.441], [1.945, 0.452], [2.06, 0.5], [2.092, 0.54]],
  bandLow: [[2.095, 0.53], [2.105, 0.522], [2.135, 0.524], [2.145, 0.534]],
  window: [[2.15, 0.55], [2.6, 0.58], [3.145, 0.615]],
  bandHigh: [[3.15, 0.595], [3.16, 0.585], [3.185, 0.587], [3.195, 0.598]],
  head: [[3.2, 0.605], [3.4, 0.635], [3.56, 0.664], [3.66, 0.69], [3.74, 0.717], [3.8, 0.746], [3.845, 0.778], [3.88, 0.815], [3.905, 0.855], [3.925, 0.905], [3.935, 0.955], [3.9395, 1.01]],
};
const NOSE_ALL = Object.values(NOSE).flat();
const FRONT_W = 4.2, FRONT_LOW = 0.36, FRONT_H = ROOF_TOP_M - FRONT_LOW;  // the front unrolled, across and up

/** Where the front stands at (y, z), metres behind the buffers. */
function noseBack(y: number, z: number): number {
  const a = Math.abs(z);
  // Towards the corners the chin's face runs on down to the steel strip.
  const base = lerpTable(NOSE_ALL, y), out = y > 1.355 && y < 1.545 ? base + (0.45 - base) * smooth(a, 1.12, 1.4) : base;
  return out + Math.max(0, a - KINK) * SETBACK;
}
const noseX = (y: number, z: number) => at(noseBack(y, z));

/** Half the plan outline at a height, from the centre line out and back along the side: [z, metres behind the buffers]. */
function outline(y: number): Pair[] {
  const half = Math.max(0.02, halfWidth(y)), kink = Math.min(KINK, half * 0.55), back = y > 3.1 ? HEAD_BACK : NOSE_BACK, r = Math.min(CORNER, half * 0.3);
  const pts: Pair[] = [], d = (z: number) => Math.min(noseBack(y, z), back);
  for (let i = 0; i <= 8; i++) pts.push([(kink * i) / 8, d((kink * i) / 8)]);
  for (let i = 1; i <= 10; i++) { const z = kink + ((half - r - kink) * i) / 10; pts.push([z, d(z)]); }
  const start = pts[pts.length - 1], corner = d(half);
  for (let i = 1; i <= 8; i++) {
    const t = i / 8, u = 1 - t, end = Math.min(back, corner + r);
    pts.push([u * u * start[0] + 2 * u * t * half + t * t * half, u * u * start[1] + 2 * u * t * corner + t * t * end]);
  }
  for (let i = 1; i <= 3; i++) pts.push([half, pts[26][1] + ((back - pts[26][1]) * i) / 3]);
  return pts;
}
const OUTLINE_N = 30;

type Layer = "colour" | "finish" | "glow";
/** The sign's dots, off 0460 and 0467, and how it shortens the two names that no rule does. */
const SIGN_DOT: Pair = [0.0145, 0.0225], SIGN_DOTS = 56, AS_PHOTOGRAPHED = { "Mira Sintra - Meleças": "MELECAS", "Vila Real de Santo António": "V.R.STO.ANT" };
const TURQUOISE = "#2697bd", SKIRT = "#1c6888", RED = "#b8262b", STEEL = "#a9a7a0";

/** The operator's mark in any colour: the shared one is white. */
function mark(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, colour: string) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 288;
  const own = c.getContext("2d")!;
  cpMark(own, 256, 138, 500);
  own.globalCompositeOperation = "source-in"; own.fillStyle = colour; own.fillRect(0, 0, 512, 288);
  ctx.drawImage(c, x - (w * 256) / 500, y - (w * 138) / 500, (w * 512) / 500, (w * 288) / 500);
}

/** The front unrolled, in metres; the viewer's right is the train's left. */
function paintFront(ctx: CanvasRenderingContext2D, layer: Layer, number: string, sign: string) {
  const { width, height } = ctx.canvas, Y = (y: number) => ROOF_TOP_M - y;
  ctx.setTransform(width / FRONT_W, 0, 0, height / FRONT_H, width / 2, 0);
  // Finish: green is roughness and blue is metalness, as three.js samples them.
  const pick = (colour: string, finish: string) => (layer === "colour" ? colour : layer === "finish" ? finish : "#000");
  const PAINT = "rgb(0,92,0)", GLASS = "rgb(0,12,70)", MATT = "rgb(0,140,20)", METAL = "rgb(0,95,215)";
  const rect = (fill: string, x0: number, y0: number, x1: number, y1: number, r = 0) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x0, Y(y1), x1 - x0, y1 - y0, r); ctx.fill(); };
  const line = (colour: string, w: number, draw: () => void) => { ctx.strokeStyle = pick(colour, MATT); ctx.lineWidth = w; ctx.beginPath(); draw(); ctx.stroke(); };
  const W = FRONT_W / 2;
  rect(pick(TURQUOISE, PAINT), -W, 1.35, W, ROOF_TOP_M);
  rect(pick(SKIRT, PAINT), -W, 0, W, 1.29);
  rect(pick(STEEL, METAL), -W, 1.286, W, 1.352);
  rect(pick(RED, PAINT), -W, 2.094, W, 2.147); rect(pick(RED, PAINT), -W, 3.147, W, 3.197);
  // Three panes in black frames; the rounded edge of the cab's own openings shows through.
  rect(pick("#121416", MATT), -W, 2.147, W, 3.147);
  for (const [a, b] of [[-1.47, -0.555], [-0.465, 0.465], [0.555, 1.47]]) {
    rect(pick("#1b2429", GLASS), a, 2.205, b, 3.085, 0.02);
    line("#12191d", 0.014, () => ctx.roundRect(a + 0.04, Y(3.05), b - a - 0.08, 0.8, 0.08));
  }
  for (const s of [-1, 1]) {
    // Lids below the outer panes, and the seams of the moulding.
    line("#164f63", 0.009, () => ctx.rect(s > 0 ? 0.56 : -1.4, Y(2.058), 0.84, 0.112));
    for (const x of [0.58, 0.84, 1.1, 1.38]) for (const y of [1.965, 2.045]) rect(pick("#1c5a70", MATT), s * x - 0.005, y - 0.005, s * x + 0.005, y + 0.005);
    line("#1b7391", 0.006, () => { ctx.moveTo(s * 0.4, Y(3.72)); ctx.bezierCurveTo(s * 1.0, Y(3.66), s * 1.36, Y(3.55), s * 1.38, Y(3.22)); });
  }
  line("#174f66", 0.007, () => { ctx.moveTo(-W, Y(0.965)); ctx.lineTo(W, Y(0.965)); });
  // The housing of the two upper lamps.
  line("#1a6a86", 0.008, () => ctx.roundRect(-0.31, Y(3.715), 0.62, 0.315, 0.15));
  rect(pick("#0c0e0e", MATT), 0.495, 3.205, 1.35, 3.408); rect(pick("#0a0c0b", GLASS), 0.51, 3.22, 1.335, 3.393);

  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (layer !== "finish") {
    ctx.fillStyle = "#c9e04a";
    writeDots(ctx, sign, SMALL, 0.922, Y(3.306), SIGN_DOT);
  }
  if (layer !== "colour") return;
  mark(ctx, -0.955, Y(3.355), 0.56, "#26292b");
  ctx.fillStyle = "#17191a"; ctx.font = "700 0.165px Helvetica, Arial, sans-serif";
  ctx.fillText(number, 0.665, Y(3.498));
}

/** Where a car gets dirty, painted in metres from the rail to the roof; green marks panel joints. */
const SOIL_LOW = 0.3, SOIL_HIGH = 4.4;
function paintSoiling(ctx: CanvasRenderingContext2D, car: Car) {
  const { width, height } = ctx.canvas, { doors, glass } = PLAN[car][-1];
  ctx.fillStyle = "rgb(24,0,0)"; ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / CAR_M, 0, 0, height / (SOIL_HIGH - SOIL_LOW), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => SOIL_HIGH - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, CAR_M, SOIL_LOW, 1.9, 0.62);
  fade(0, CAR_M, 3.75, 3.2, 0.4);
  for (let i = 0; i < 260; i++) fade(rnd(0, CAR_M), rnd(0.01, 0.05), 3.4, rnd(2.0, 3.1), rnd(0.03, 0.14));
  for (const [a, b] of glass) for (let i = 0; i < (b - a) * 14; i++) fade(at(rnd(a, b)), rnd(0.01, 0.06), GLASS_Y[0], rnd(1.1, 1.8), rnd(0.06, 0.26));
  for (const { from, to } of doors) { for (const d of [from, to]) fade(at(d) - 0.05, 0.1, 3.15, 1.0, 0.22); fade(at(to), to - from, 1.0, 1.7, 0.3); }
  for (const b of [BOGIE_FROM_BUFFER_M, BOGIE_FROM_BUFFER_M + BOGIE_GAP_M]) for (let i = 0; i < 40; i++) fade(at(b) + rnd(-2.1, 2.1), rnd(0.05, 0.4), 0.75, rnd(1.1, 1.8), rnd(0.08, 0.3));
  if (car === "motor") for (let i = 0; i < 40; i++) fade(at(rnd(11, 18)), rnd(0.03, 0.25), 4.35, rnd(3.4, 4.0), rnd(0.1, 0.35));
  ctx.fillStyle = "rgba(0,255,0,0.5)";
  for (const d of [2.4, 5.6, 8.7, 11.2, 15.6, 18.3, 21.4]) ctx.fillRect(at(d), Y(1.23), 0.008, 0.25);
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (y > 1.25) return 1;
  if (Math.abs(z) > 1.45) return 0.75 + 0.25 * smooth(y, 0.3, 1.2);
  return (0.26 + 0.74 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

const wheelProfile = (r: number) => [
  [0.09, -0.02], [r - 0.06, 0], [r - 0.01, 0.01], [r, 0.1], [r + 0.03, 0.115], [r + 0.03, 0.14], [r - 0.03, 0.145], [r - 0.06, 0.1], [0.16, 0.08], [0.09, 0.12],
].map(([a, b]) => new THREE.Vector2(a, b));

export default (P: TrainProfile): UnitModel => {
  if (!P.bogie || !P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads bogie and spec.gaugeMm, which the profile does not carry`);
  const { axleGapM } = P.bogie, gaugeM = P.spec.gaugeMm / 1000;

  // ── Finishes ───────────────────────────────────────────────────────────
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const shaded = { vertexColors: true }, both = { side: THREE.DoubleSide };
  /** One rib of the pressed sheet, repeated up the side: its slopes, and the shade in its groove. */
  const rib = (paint: (t: number) => [number, number, number], srgb: boolean) => {
    const t = canvasTexture(4, 128, (c) => { for (let i = 0; i < 128; i++) { const [r, g, b] = paint(1 - (i + 0.5) / 128); c.fillStyle = `rgb(${r},${g},${b})`; c.fillRect(0, i, 4, 1); } }, srgb);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 1 / RIB_PITCH_M);
    return t;
  };
  const groove = (t: number) => Math.exp(-(((t - 0.5) / 0.13) ** 2)), tilt = (t: number) => ((t - 0.5) / 0.13) * groove(t) * 0.95;
  const ribs = {
    normalMap: rib((t) => { const y = tilt(t), k = 1 / Math.hypot(1, y); return [128, 128 + 127 * y * k, 128 + 127 * k]; }, false), normalScale: new THREE.Vector2(1, 1),
    map: rib((t) => { const v = 255 * (1 - 0.62 * groove(t)); return [v, v, v]; }, true),
  };
  const lit = (color: number) => new THREE.MeshBasicMaterial({ color });
  const M = (() => {
    const soiling = { motor: canvasTexture(4096, 512, (c) => paintSoiling(c, "motor"), false), trailer: canvasTexture(4096, 512, (c) => paintSoiling(c, "trailer"), false) };
    return (car: Car) => {
      const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4a3f33) =>
        weather(m, { soiling: soiling[car], lengthM: CAR_M, low: SOIL_LOW, high: SOIL_HIGH, grime, dust, wave, dirt });
      return {
        worn,
        ribbed: worn(standard(0x9d9991, 0.42, 0.6, { ...ribs, ...both }), 0.62, 0.25, 0.02),
        steel: worn(standard(0x9b978f, 0.38, 0.62, both), 0.6, 0.3, 0.05),
        crown: worn(standard(0xb5b2a6, 0.7, 0.05), 0.35, 0.35, 0.04, 0x5a554b),
        casing: worn(standard(0x8c8d8c, 0.5, 0.4, { ...both, flatShading: true }), 0.6, 0.35, 0.03, 0x3a3733),
        red: worn(standard(0xb8262b, 0.45, 0, both), 0.45, 0.2),
        skirt: worn(standard(0x2a6a85, 0.55, 0, both), 0.85, 0.35, 0.03),
        turquoise: worn(standard(0x2697bd, 0.42, 0.05, both), 0.5, 0.2, 0.02),
        frame: worn(standard(0x15171a, 0.55, 0.1, both), 0.3, 0.3),
        plain: worn(standard(0x101113, 0.7, 0, both), 0.6, 0.4),
        under: worn(standard(0x3b342d, 0.85, 0.2, shaded), 0.85, 0.6, 0, 0x4a3c2e),
        bogie: worn(standard(0x3f4144, 0.7, 0.25, shaded), 0.75, 0.55, 0, 0x4d4134),
        wheel: worn(standard(0x5a4b3f, 0.55, 0.5, shaded), 0.6, 0.4, 0, 0x4a3a2c),
        rust: worn(standard(0x7d5a48, 0.85, 0.1), 0.35, 0.3),
        step: worn(standard(0xa8652c, 0.75, 0), 0.4, 0.3),
      };
    };
  })();
  const S = {
    rubber: standard(0x111214, 0.85, 0, both),
    dark: standard(0x0d0e0f, 0.95, 0, both),
    chrome: standard(0xc3c4c2, 0.22, 0.9),
    iron: standard(0x35312d, 0.7, 0.45),
    lampBody: standard(0x8d9091, 0.35, 0.7),
    cockRed: standard(0xa33a2c, 0.6), cockYellow: standard(0xc79a1e, 0.6),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x040506, roughness: 0.06, ior: 1.8, transparent: true, opacity: 0.86, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    wall: lit(0x7d7770), ceiling: new THREE.MeshBasicMaterial({ color: 0x9a948c, side: THREE.DoubleSide }), floor: lit(0x3a2d26),
    seat: standard(0x23409a, 0.9, 0, { emissive: 0x1c337c, emissiveIntensity: 0.5 }),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3da).multiplyScalar(1.8) }),
    side: new THREE.MeshStandardMaterial({ map: canvasTexture(768, 432, (c) => mark(c, 384, 207, 740, "#a3262a"), true), transparent: true, roughness: 0.5 }),
    // The motor car's plate, read off a photo of 0467; the trailer's was not legible.
    plate: new THREE.MeshStandardMaterial({ map: canvasTexture(1024, 48, (c) => {
      c.fillStyle = "#101112"; c.fillRect(0, 0, 1024, 48);
      c.fillStyle = "#e6e6e2"; c.font = "600 34px Helvetica, Arial, sans-serif"; c.textBaseline = "middle";
      c.fillText("Tara 54,3t", 18, 26, 230); c.fillText("Carga 15,6t", 330, 26, 240); c.fillText("\u279C18,12m", 680, 26, 200);
    }, true), roughness: 0.6 }),
    blankPlate: standard(0x121314, 0.6),
    destination: standard(0x0a0d0b, 0.2),
  };
  type Skin = ReturnType<typeof M>;

  // ── Building blocks ────────────────────────────────────────────────────
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
  /** A run along the side through [y, half-width] points; its texture runs along the car and round the curve. */
  function run(side: Side, back0: number, back1: number, section: Pair[], proud = 0) {
    const [x0, x1] = [at(back1), at(back0)], along = [section[0][0]];
    for (let i = 1; i < section.length; i++) along.push(along[i - 1] + Math.hypot(section[i][0] - section[i - 1][0], section[i][1] - section[i - 1][1]));
    return surface(section.length, 2, (r, c) => [c ? x1 : x0, section[r][0], side * (section[r][1] + proud), c ? x1 : x0, along[r]], side < 0);
  }
  const flat = (side: Side, back0: number, back1: number, y0: number, y1: number, proud = 0) => run(side, back0, back1, [[y0, HALF_WIDTH_M], [y1, HALF_WIDTH_M]], proud);
  /** A moulding along the side: a face standing off it, with its two ledges. */
  const bead = (side: Side, back0: number, back1: number, y0: number, y1: number, proud: number) =>
    run(side, back0, back1, [[y0, HALF_WIDTH_M], [y0 + 0.001, HALF_WIDTH_M + proud], [y1 - 0.001, HALF_WIDTH_M + proud], [y1, HALF_WIDTH_M]]).toNonIndexed();
  const rect = (back0: number, back1: number, y0: number, y1: number, r: number) => roundRect(at(back1), y0, at(back0), y1, r);
  function glaze(parts: Parts, side: Side, back0: number, back1: number, y0: number, y1: number, r: number, base = 0, border = 0.03) {
    const hole = rect(back0, back1, y0, y1, r), trim = rect(back0 - border, back1 + border, y0 - border, y1 + border, r + border);
    trim.holes.push(hole);
    add(parts, S.rubber, onSide(trim, side, base + 0.008), rim(hole, side, base + 0.008, base - 0.03));
    add(parts, S.glass, onSide(hole, side, base - 0.012));
    return hole;
  }
  /** A bent handrail standing off the side, through [metres back, y] points. */
  const rail = (parts: Parts, side: Side, pts: Pair[], out = 0.07, r = 0.013) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(at(pts[0][0]), pts[0][1], side * HALF_WIDTH_M), ...pts.map(([d, y]) => new THREE.Vector3(at(d), y, side * (HALF_WIDTH_M + out))),
      new THREE.Vector3(at(pts[pts.length - 1][0]), pts[pts.length - 1][1], side * HALF_WIDTH_M),
    ], false, "catmullrom", 0.12);
    add(parts, S.chrome, new THREE.TubeGeometry(curve, 60, r, 8));
  };

  function carSide(parts: Parts, skin: Skin, car: Car, side: Side) {
    const p = PLAN[car][side], end = CAR_M - INNER, z = side * HALF_WIDTH_M;
    // Openings right through the ribbed side, in order from the front.
    const openings: Pair[] = p.doors.map(({ from, to }): Pair => [from, to]);
    if (p.luggage) openings.push(LUGGAGE);
    if (p.cabDoor) openings.push(CAB_DOOR);
    openings.sort((a, b) => a[0] - b[0]);
    const runs: Pair[] = [];
    let from = NOSE_BACK;
    for (const [a, b] of openings) { runs.push([from, a]); from = b; }
    runs.push([from, end]);

    for (const [a, b] of runs) {
      add(parts, skin.ribbed, flat(side, a, b, RIBS_LOW, RIBS_HIGH));
      add(parts, skin.steel, flat(side, a, b, RIBS_HIGH, BAND_LOW[0]), flat(side, a, b, BAND_LOW[1], GLASS_Y[0]), bead(side, a, b, 1.285, 1.355, 0.018), flat(side, a, b, 1.235, 1.285));
      add(parts, skin.red, bead(side, a, b, ...BAND_LOW, 0.012));
      // The window band: glass where the drawing has it, plain sheet between.
      let x = a;
      for (const [g0, g1] of p.glass) {
        if (g1 <= a || g0 >= b) continue;
        if (g0 > x) add(parts, x < 1.2 ? skin.frame : skin.steel, flat(side, x, g0, GLASS_Y[0], GLASS_Y[1]));
        x = g1;
      }
      if (b > x) add(parts, skin.steel, flat(side, x, b, GLASS_Y[0], GLASS_Y[1]));
    }
    add(parts, skin.steel, flat(side, HEAD_BACK, end, GLASS_Y[1], BAND_HIGH[0]), flat(side, HEAD_BACK, end, BAND_HIGH[1], 3.24));
    add(parts, skin.red, bead(side, HEAD_BACK, end, ...BAND_HIGH, 0.012));
    add(parts, skin.ribbed, run(side, HEAD_BACK, end, [[3.24, HALF_WIDTH_M], ...ROOF.slice(0, RIBBED_ROOF)]));
    add(parts, skin.crown, run(side, HEAD_BACK, end, ROOF.slice(RIBBED_ROOF - 1)));
    // A gutter bead where the ribs meet the painted crown.
    const [gy, gz] = ROOF[RIBBED_ROOF - 1];
    add(parts, skin.steel, rod([at(end), gy, side * gz], [at(HEAD_BACK), gy, side * gz], 0.012, 6));

    for (const [g0, g1] of p.glass) {
      add(parts, S.glass, flat(side, g0, g1, ...GLASS_Y, -0.012));
      for (const [d0, d1, y0, y1] of [[g0, g1, GLASS_Y[0], GLASS_Y[0] + 0.035], [g0, g1, GLASS_Y[1] - 0.035, GLASS_Y[1]], [g0, g0 + 0.05, ...GLASS_Y], [g1 - 0.05, g1, ...GLASS_Y]]) add(parts, skin.frame, bead(side, d0, d1, y0, y1, 0.004));
    }
    for (const d of p.panes) add(parts, skin.frame, bead(side, d - 0.022, d + 0.022, GLASS_Y[0] + 0.03, GLASS_Y[1] - 0.03, 0.002));
    for (const [a, b] of p.hoppers) {
      const ring = rect(a, b, 2.83, 3.035, 0.01);
      ring.holes.push(rect(a + 0.03, b - 0.03, 2.86, 3.005, 0.006));
      add(parts, skin.frame, onSide(ring, side, 0.008), rim(ring, side, 0.008, -0.012));
    }

    // Skirt: a single sheet, its foot following the drawing.
    const skirt = new THREE.Shape([[at(NOSE_BACK), 1.24], ...p.skirt.map(([d, y]) => [at(d), y]), [at(end), 1.24]].map(([x, y]) => new THREE.Vector2(x, y)));
    add(parts, skin.skirt, onSide(skirt, side, -0.012));
    add(parts, skin.steel, run(side, 2.44, 10.7, [[0.985, HALF_WIDTH_M - 0.012], [0.986, HALF_WIDTH_M - 0.002], [1.02, HALF_WIDTH_M - 0.002], [1.021, HALF_WIDTH_M - 0.012]]));

    for (const { from: d0, to: d1, leaves } of p.doors) passengerDoor(parts, skin, side, d0, d1, leaves);
    if (p.luggage) luggageDoor(parts, skin, side);
    if (p.cabDoor) cabDoor(parts, skin, side);
    if (car === "motor") {
      add(parts, S.side, new THREE.PlaneGeometry(0.93, 0.523).rotateY(side > 0 ? 0 : Math.PI).translate(at(4.62), 1.73, z + side * 0.016));
      add(parts, side > 0 ? S.plate : S.blankPlate, new THREE.PlaneGeometry(2.1, 0.075).rotateY(side > 0 ? 0 : Math.PI).translate(at(5.2), 3.3, z + side * 0.012));
    } else add(parts, S.blankPlate, new THREE.PlaneGeometry(1.7, 0.075).rotateY(side > 0 ? 0 : Math.PI).translate(at(8.6), 3.3, z + side * 0.012));
    add(parts, S.blankPlate, new THREE.PlaneGeometry(0.75, 0.075).rotateY(side > 0 ? 0 : Math.PI).translate(at(car === "motor" ? 11.5 : 13.4), 3.3, z + side * 0.012));
    // The destination box on the shoulder by the gangway: the trailer's right and the motor car's left.
    if ((car === "trailer") === (side > 0)) {
      add(parts, skin.steel, box(at(23.32), at(21.94), 3.44, 3.71, side * 1.2, side * 1.5));
      add(parts, S.destination, box(at(23.2), at(22.06), 3.48, 3.67, side * 1.49, side * 1.506));
    }
  }

  /** One or two electric leaves in a steel frame that reaches down past the skirt, over its step. */
  function passengerDoor(parts: Parts, skin: Skin, side: Side, d0: number, d1: number, leaves: number) {
    const z = side * HALF_WIDTH_M, low = 0.87, high = 3.12, a = d0 + 0.1, b = d1 - 0.1, frame = rect(d0, d1, 0.72, 3.15, 0.05);
    frame.holes.push(rect(a, b, low, high, 0.07));
    add(parts, skin.steel, onSide(frame, side, 0.006), rim(frame, side, 0.006, -0.03), rim(rect(a, b, low, high, 0.07), side, 0.006, -0.05));
    const wide = (b - a) / leaves;
    for (let i = 0; i < leaves; i++) {
      const l0 = a + i * wide + 0.006, l1 = l0 + wide - 0.012, mid = (l0 + l1) / 2, leaf = rect(l0, l1, 1.27, high - 0.01, 0.04), foot = rect(l0, l1, low + 0.01, 1.27, 0.004);
      leaf.holes.push(glaze(parts, side, mid - 0.235, mid + 0.235, 2.13, 3.0, 0.1, -0.03, 0.035));
      add(parts, skin.turquoise, onSide(leaf, side, -0.03));
      add(parts, skin.skirt, onSide(foot, side, -0.03));
    }
    if (leaves === 2) { add(parts, S.rubber, onSide(rect(a + wide - 0.012, a + wide + 0.012, low, high, 0.002), side, -0.022)); add(parts, S.dark, box(at(a + wide + 0.09), at(a + wide + 0.03), 1.98, 2.06, z - side * 0.03, z - side * 0.012)); }
    rail(parts, side, [[leaves === 2 ? a + wide + 0.07 : d1 - 0.03, 2.05], [leaves === 2 ? a + wide + 0.07 : d1 - 0.03, 1.02]], 0.06);
    add(parts, skin.plain, box(at(d1), at(d0), 0.5, 0.72, z - side * 0.3, z - side * 0.012));
    add(parts, skin.step, box(at(d1 - 0.12), at(d0 + 0.12), 0.47, 0.51, z - side * 0.25, z + side * 0.1));
    for (const d of [d0 + 0.2, d1 - 0.2]) add(parts, S.iron, box(at(d) - 0.02, at(d) + 0.02, 0.5, 0.78, z - side * 0.2, z - side * 0.16));
  }

  /** The guard's wide door, its window barred, with a rail at either hand. */
  function luggageDoor(parts: Parts, skin: Skin, side: Side) {
    const [d0, d1] = LUGGAGE, z = side * HALF_WIDTH_M, frame = rect(d0, d1, 1.3, 3.15, 0.04), a = d0 + 0.08, b = d1 - 0.08;
    frame.holes.push(rect(a, b, 1.39, 3.06, 0.09));
    const leaf = rect(a + 0.004, b - 0.004, 1.395, 3.055, 0.088);
    leaf.holes.push(glaze(parts, side, 2.92, 3.575, 2.17, 3.0, 0.07, -0.03, 0.025));
    add(parts, skin.steel, onSide(frame, side, 0.008), rim(frame, side, 0.008, -0.02), rim(rect(a, b, 1.39, 3.06, 0.09), side, 0.008, -0.05), onSide(leaf, side, -0.03));
    for (let i = 1; i < 7; i++) add(parts, S.chrome, rod([at(2.92 + i * 0.094), 2.19, z - side * 0.06], [at(2.92 + i * 0.094), 2.98, z - side * 0.06], 0.007, 6));
    add(parts, skin.steel, box(at(d1), at(d0), 1.27, 1.31, z, z + side * 0.05));
    for (const d of [d0 + 0.02, d1 + 0.09]) rail(parts, side, [[d, 2.42], [d + 0.09, 2.36], [d + 0.09, 1.66], [d, 1.6]]);
  }

  /** The Driver's door: a flush plate with a long oval, half of it glass. */
  function cabDoor(parts: Parts, skin: Skin, side: Side) {
    const [d0, d1] = CAB_DOOR, z = side * HALF_WIDTH_M, plate = rect(d0, d1, 1.24, 3.15, 0.01), oval = rect(1.56, 2.03, 1.735, 3.06, 0.232);
    plate.holes.push(oval);
    const leaf = rect(1.565, 2.025, 1.74, 3.055, 0.228);
    leaf.holes.push(glaze(parts, side, 1.655, 1.935, 2.19, 2.9, 0.13, 0.012, 0.022));
    add(parts, skin.steel, onSide(plate, side, 0.003), onSide(leaf, side, 0.012), rim(leaf, side, 0.012, -0.01));
    add(parts, S.chrome, box(at(1.93), at(1.66), 2.505, 2.525, z + side * 0.004, z + side * 0.018));
    for (const y of [2.72, 2.36, 1.98]) add(parts, S.lampBody, box(at(1.585), at(1.5), y - 0.045, y + 0.045, z, z + side * 0.03));
    rail(parts, side, [[1.96, 2.79], [2.12, 2.76], [2.13, 1.44], [1.66, 1.4], [1.6, 1.62], [1.53, 1.72]], 0.075);
  }

  /** What shows through the windows: the saloon, its blue seats, and a dark cab. */
  function saloon(parts: Parts, car: Car) {
    const x0 = INNER + 0.1, x1 = at(car === "motor" ? 2.3 : 3.8), HALF = 1.4, dark = car === "motor" ? at(1.2) : at(1.3);
    for (const side of [1, -1] as const) {
      const wall = (lo: number, hi: number) => add(parts, S.wall, surface(2, 2, (r, c) => [c ? x1 : x0, r ? hi : lo, side * HALF, 0, 0], side > 0));
      wall(FLOOR_Y, GLASS_Y[0]); wall(GLASS_Y[1], 3.35);
      add(parts, S.tubes, box(x0, x1, 3.31, 3.335, side * 0.38, side * 0.46));
    }
    add(parts, S.ceiling, box(x0, x1, 3.35, 3.37, -HALF, HALF));
    add(parts, S.floor, box(x0, x1, FLOOR_Y - 0.03, FLOOR_Y, -HALF, HALF));
    for (const x of [x0, x1, at(12.1), at(14.3)]) add(parts, S.ceiling, surface(2, 2, (r, c) => [x, r ? 3.35 : FLOOR_Y, (c ? 1 : -1) * HALF, 0, 0]));
    for (const [g0, g1] of PLAN[car][-1].glass) if (g1 - g0 > 2) for (let d = g0 + 0.5; d < g1 - 0.3; d += 0.83) for (const z of [-1.1, -0.62, 0.62, 1.1]) {
      add(parts, S.seat, box(at(d) - 0.05, at(d) + 0.05, FLOOR_Y + 0.4, FLOOR_Y + 1.15, z - 0.21, z + 0.21), box(at(d) - 0.05, at(d) + 0.4, FLOOR_Y + 0.35, FLOOR_Y + 0.46, z - 0.21, z + 0.21));
    }
    add(parts, S.dark, box(x1 + 0.02, dark, 1.3, 2.05, -HALF, HALF), surface(2, 2, (r, c) => [x1 + 0.03, r ? 3.3 : 1.3, (c ? 1 : -1) * HALF, 0, 0]));
  }

  /** The Budd bogie as photographed: a flat box beam on pedestals, a curved equaliser slung between the axles, coil springs. */
  function bogie(parts: Parts, skin: Skin, centre: number) {
    const half = axleGapM / 2, wheelR = 0.42, track = gaugeM / 2 + 0.1, FRAME_Z = 1.08;
    const solid = (pts: Pair[], z: number, depth: number) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 }).translate(centre, 0, z - depth / 2);
    for (const s of [-1, 1] as const) {
      const z = s * FRAME_Z, P3 = (dx: number, y: number, out: number): Vec => [centre + dx, y, z + s * out];
      add(parts, skin.bogie, solid([[-1.64, 0.73], [-1.5, 0.845], [1.5, 0.845], [1.64, 0.73], [1.5, 0.7], [-1.5, 0.7]], z, 0.17));
      for (const e of [-1, 1] as const) {
        const x = e * half, leg = (a: Pair[]) => solid(a.map(([dx, y]): Pair => [x + dx, y]), z, 0.09);
        // Pedestal legs either side of the axlebox, tied below.
        add(parts, skin.bogie, leg([[-0.35, 0.73], [-0.2, 0.73], [-0.17, 0.62], [-0.155, 0.19], [-0.215, 0.19], [-0.245, 0.45], [-0.33, 0.62]]), leg([[0.35, 0.73], [0.2, 0.73], [0.17, 0.62], [0.155, 0.19], [0.215, 0.19], [0.245, 0.45], [0.33, 0.62]]),
          leg([[-0.23, 0.15], [0.23, 0.15], [0.22, 0.2], [-0.22, 0.2]]), box(centre + x - 0.15, centre + x + 0.15, wheelR - 0.14, wheelR + 0.17, z - 0.07, z + 0.07),
          rod([centre + x, wheelR, z], P3(x, wheelR, 0.1), 0.155, 24), rod(P3(x, wheelR, 0.1), P3(x, wheelR, 0.13), 0.1, 20));
        for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; add(parts, skin.bogie, rod(P3(x + 0.125 * Math.cos(a), wheelR + 0.125 * Math.sin(a), 0.1), P3(x + 0.125 * Math.cos(a), wheelR + 0.125 * Math.sin(a), 0.115), 0.016, 6)); }
        add(parts, skin.wheel, new THREE.LatheGeometry(wheelProfile(wheelR), 48).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(centre + x, wheelR, s * track));
        // Coil spring in its cup on the equaliser.
        const sx = centre + e * 0.588, coil = Array.from({ length: 61 }, (_, i) => { const a = (i / 60) * Math.PI * 2 * 5.5; return new THREE.Vector3(sx + Math.cos(a) * 0.092, 0.36 + 0.33 * (i / 60), z + Math.sin(a) * 0.092); });
        add(parts, skin.bogie, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 140, 0.021, 6), rod([sx, 0.17, z], [sx, 0.34, z], 0.045, 14, 0.12), rod([sx, 0.34, z], [sx, 0.37, z], 0.125, 18));
        add(parts, skin.bogie, box(centre + e * (half - wheelR - 0.13), centre + e * (half - wheelR - 0.05), wheelR - 0.16, wheelR + 0.12, s * (track - 0.06), s * (track + 0.09)));
      }
      const upper: Pair[] = [], lower: Pair[] = [];
      for (let i = 0; i <= 20; i++) { const u = -1 + i / 10, k = Math.abs(u) ** 7; upper.push([u * 0.93, 0.2 + 0.5 * k]); lower.push([u * 1.0, 0.1 + 0.6 * Math.abs(u) ** 8]); }
      add(parts, skin.bogie, solid([...lower, ...upper.reverse()], z, 0.13));
      // Bolster spring and its anchor rod, and the brake gear behind.
      add(parts, skin.bogie, rod(P3(0, 0.22, -0.12), P3(0, 0.56, -0.12), 0.16, 20), box(centre - 0.09, centre + 0.09, 0.55, 0.72, z - 0.04, z + 0.12),
        rod(P3(0.06, 0.575, 0.09), P3(0.93, 0.575, 0.09), 0.024, 10), rod(P3(-0.1, 0.575, 0.09), P3(0.08, 0.575, 0.09), 0.052, 14), rod(P3(0.9, 0.575, 0.09), P3(1.04, 0.575, 0.09), 0.056, 14), box(centre + 0.92, centre + 1.02, 0.44, 0.72, z, z + s * 0.12),
        box(centre - 0.31, centre - 0.17, 0.53, 0.8, z, z + s * 0.12));
      add(parts, S.chrome, rod(P3(0.68, 0.79, 0.12), P3(0.72, 0.69, 0.12), 0.014, 8), rod(P3(0.72, 0.69, 0.12), P3(1.05, 0.69, 0.12), 0.014, 8), rod(P3(1.05, 0.69, 0.12), P3(1.1, 0.79, 0.12), 0.014, 8));
    }
    for (const e of [-1, 1]) add(parts, skin.wheel, rod([centre + e * half, wheelR, -track], [centre + e * half, wheelR, track], 0.085, 16), rod([centre + e * half, wheelR, -0.42], [centre + e * half, wheelR, -0.3], 0.3, 28), rod([centre + e * half, wheelR, 0.3], [centre + e * half, wheelR, 0.42], 0.3, 28));
    add(parts, skin.under, box(centre - 0.24, centre + 0.24, 0.42, 0.82, -1.02, 1.02), box(centre - 0.6, centre + 0.6, 0.8, 1.0, -0.6, 0.6));
  }

  function underframe(parts: Parts, skin: Skin, car: Car) {
    add(parts, skin.under, box(INNER, at(1.1), 1.0, 1.12, -1.44, 1.44), box(INNER, at(1.1), 0.86, 1.0, -0.28, 0.28));
    for (let d = 2.2; d < 25.4; d += 1.15) add(parts, skin.under, box(at(d) - 0.03, at(d) + 0.03, 0.9, 1.0, -1.35, 1.35));
    /** A lidded equipment case hung from the floor. */
    const chest = (d0: number, d1: number, y0: number, z0: number, z1: number) => {
      add(parts, skin.under, box(at(d1), at(d0), y0, 0.98, Math.min(z0, z1), Math.max(z0, z1)));
      const out = Math.abs(z0) > Math.abs(z1) ? z0 : z1, s = Math.sign(out);
      for (let d = d0 + 0.28; d < d1 - 0.1; d += 0.42) add(parts, skin.under, box(at(d) - 0.012, at(d) + 0.012, y0 + 0.04, 0.95, out, out + s * 0.02));
      add(parts, skin.under, box(at(d1), at(d0), 0.9, 0.93, out, out + s * 0.03), box(at(d1), at(d0), y0, y0 + 0.03, out, out + s * 0.03));
    };
    const pipe = (y: number, z: number, r: number, d0: number, d1: number) => add(parts, skin.under, rod([at(d1), y, z], [at(d0), y, z], r, 8));
    for (const s of [-1, 1]) { pipe(0.93, s * 1.2, 0.022, 6, 24); pipe(0.88, s * 1.12, 0.03, 6.2, 19.8); }
    if (car === "motor") {
      // Two diesels with their transmissions, lying between the bogies on either side of the doors.
      for (const [d, turn] of [[9.4, 1], [17.2, -1]] as const) {
        add(parts, skin.under, box(at(d + 0.85), at(d - 0.85), 0.42, 0.9, -0.62, 0.45), box(at(d + 0.7), at(d - 0.7), 0.34, 0.44, -0.4, 0.3), rod([at(d + turn * 1.0), 0.62, -0.05], [at(d + turn * 1.75), 0.58, -0.05], 0.3, 22, 0.22), rod([at(d + turn * 1.75), 0.56, 0], [at(d + turn * 3.2), 0.5, 0], 0.06, 12));
        for (let i = 0; i < 6; i++) add(parts, skin.under, box(at(d + 0.62 - i * 0.25) - 0.09, at(d + 0.62 - i * 0.25) + 0.09, 0.5, 0.82, 0.45, 0.6));
        add(parts, skin.rust, rod([at(d - 0.8), 0.78, 0.68], [at(d + 0.8), 0.78, 0.68], 0.06, 12));
      }
      // The cooling groups at the outside, behind their radiators, and the fan pulley that catches the light.
      for (const s of [-1, 1]) {
        chest(6.35, 7.15, 0.5, s * 0.95, s * 1.4); chest(7.35, 8.6, 0.42, s * 0.85, s * 1.38);
        chest(18.4, 20.2, 0.42, s * 0.85, s * 1.38);
        for (let i = 0; i < 13; i++) add(parts, S.dark, box(at(18.5 + i * 0.13) - 0.035, at(18.5 + i * 0.13) + 0.035, 0.5, 0.88, s * 1.38, s * 1.392));
        add(parts, skin.under, rod([at(10.85), 0.52, s * 0.9], [at(10.85), 0.52, s * 1.24], 0.25, 28));
        add(parts, S.lampBody, rod([at(10.85), 0.52, s * 1.24], [at(10.85), 0.52, s * 1.26], 0.12, 24));
        add(parts, skin.under, box(at(10.5), at(10.42), 0.24, 0.98, s * 1.05, s * 1.3), box(at(11.3), at(11.22), 0.24, 0.98, s * 1.05, s * 1.3));
        // The silencer, rust-brown beside the doors.
        add(parts, skin.rust, rod([at(15.35), 0.66, s * 1.1], [at(16.35), 0.66, s * 1.1], 0.2, 26), rod([at(15.25), 0.66, s * 1.1], [at(15.35), 0.66, s * 1.1], 0.09, 16, 0.2), rod([at(16.35), 0.66, s * 1.1], [at(16.9), 0.7, s * 0.95], 0.07, 14));
      }
    } else {
      for (const s of [-1, 1]) { chest(6.9, 8.7, 0.5, s * 0.8, s * 1.38); chest(9.1, 10.3, 0.55, s * 0.9, s * 1.36); chest(17.2, 19.3, 0.48, s * 0.8, s * 1.38); }
      for (const [z, d] of [[-0.45, 11.2], [0.45, 11.2], [-0.45, 16.6]]) add(parts, skin.under, rod([at(d - 0.75), 0.72, z], [at(d + 0.75), 0.72, z], 0.21, 22));
    }
    for (const d of [2.35, 6.05]) for (const s of [-1, 1]) add(parts, skin.under, rod([at(d), 0.3, s * 0.95], [at(d), 0.98, s * 0.95], 0.03, 8));
    // The chest by each cab bogie, and the sandpipes.
    for (const s of [-1, 1]) { add(parts, skin.under, box(at(6.15), at(5.85), 0.55, 0.9, s * 1.15, s * 1.42)); add(parts, skin.under, rod([at(2.4), 0.72, s * 1.0], [at(2.62), 0.14, s * 0.9], 0.02, 8)); }
  }

  /** The motor car's roof casing: four facets a side, sloped ends, two grilles and a louvre between them. */
  function casing(parts: Parts, skin: Skin) {
    const [d0, d1, e0, e1] = [12.587, 16.606, 11.865, 17.335], TOP: Pair = [0.625, CASING_TOP_M], EAVE: Pair = [1.15, 4.07], FOOT: Pair = [1.36, 3.6];
    const tri: number[] = [], v3 = (d: number, [z, y]: Pair, s: number): Vec => [at(d), y, s * z], face = (...p: Vec[]) => { for (let i = 1; i < p.length - 1; i++) tri.push(...p[0], ...p[i], ...p[i + 1]); };
    face(v3(d0, TOP, 1), v3(d0, TOP, -1), v3(d1, TOP, -1), v3(d1, TOP, 1));
    for (const s of [-1, 1]) {
      const quad = (...p: Vec[]) => face(...(s > 0 ? p : [...p].reverse()));
      quad(v3(d1, EAVE, s), v3(d0, EAVE, s), v3(d0, TOP, s), v3(d1, TOP, s));
      quad(v3(d1, FOOT, s), v3(d0, FOOT, s), v3(d0, EAVE, s), v3(d1, EAVE, s));
      for (const [d, e, turn] of [[d0, e0, 1], [d1, e1, -1]] as const) {
        const apex = v3(e, [0.8, 3.83], s), hip = [v3(d, TOP, s), v3(d, EAVE, s), v3(d, FOOT, s), apex];
        quad(...(turn > 0 ? hip.reverse() : hip));
      }
    }
    for (const [d, e, turn] of [[d0, e0, 1], [d1, e1, -1]] as const) { const p = [v3(e, [0.8, 3.83], -1), v3(d, TOP, -1), v3(d, TOP, 1), v3(e, [0.8, 3.83], 1)]; face(...(turn > 0 ? p.reverse() : p)); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((tri.length / 3) * 2), 2));
    g.computeVertexNormals();
    add(parts, skin.casing, g);
    const lean = Math.atan2(TOP[1] - EAVE[1], EAVE[0] - TOP[0]), wide = Math.hypot(EAVE[0] - TOP[0], TOP[1] - EAVE[1]);
    for (const s of [-1, 1]) {
      /** Something lying on the upper facet: along the car, and by its share of the way down it. */
      const on = (it: THREE.BufferGeometry, d: number, down: number) => it.rotateX(s * lean).translate(at(d), TOP[1] + (EAVE[1] - TOP[1]) * down, s * (TOP[0] + (EAVE[0] - TOP[0]) * down));
      for (const [a, b] of [[12.74, 14.14], [15.06, 16.46]]) {
        add(parts, S.dark, on(new THREE.BoxGeometry(b - a, 0.02, wide * 0.78), (a + b) / 2, 0.48));
        for (let i = 0; i < 12; i++) add(parts, skin.casing, on(new THREE.BoxGeometry(0.014, 0.034, wide * 0.78), a + 0.06 + i * 0.116, 0.48));
      }
      for (let i = 0; i < 9; i++) add(parts, i % 2 ? S.dark : skin.casing, on(new THREE.BoxGeometry(0.34, 0.05, 0.034), 14.6, 0.14 + i * 0.09));
      for (let i = 0; i < 6; i++) { const k = 0.12 + i * 0.13; add(parts, i % 2 ? S.dark : skin.casing, box(at(14.77), at(14.43), 4.07 - k * 0.47 - 0.016, 4.07 - k * 0.47 + 0.016, s * (1.15 + 0.21 * k - 0.02), s * (1.15 + 0.21 * k + 0.022))); }
      for (const d of [d0, 14.35, 14.85, d1]) add(parts, skin.casing, on(new THREE.BoxGeometry(0.03, 0.02, wide), d, 0.5));
    }
    add(parts, skin.casing, rod([at(14.6), CASING_TOP_M - 0.01, 0], [at(14.6), CASING_TOP_M + 0.03, 0], 0.36, 28), rod([at(14.6), CASING_TOP_M + 0.03, 0], [at(14.6), CASING_TOP_M + 0.07, 0], 0.32, 28, 0.2));
    // Rungs up both sloped ends.
    for (const [d, e] of [[d0, e0], [d1, e1]]) for (const k of [0.3, 0.55, 0.8]) { const x = at(d + (e - d) * k), y = TOP[1] + (3.83 - TOP[1]) * k + 0.05; add(parts, S.iron, rod([x, y, -0.22], [x, y, 0.22], 0.013, 8)); for (const z of [-0.22, 0.22]) add(parts, S.iron, rod([x, y, z], [x, y - 0.05, z], 0.01, 6)); }
  }

  function carBody(car: Car): Built {
    const parts: Parts = new Map(), skin = M(car);
    carSide(parts, skin, car, 1); carSide(parts, skin, car, -1);
    saloon(parts, car);
    underframe(parts, skin, car);
    for (const b of [BOGIE_FROM_BUFFER_M, BOGIE_FROM_BUFFER_M + BOGIE_GAP_M]) bogie(parts, skin, at(b));
    if (car === "motor") casing(parts, skin);

    // Inner end, its portal and the bellows to the middle of the gangway.
    const end = new THREE.Shape([[-HALF_WIDTH_M, 0.75], [HALF_WIDTH_M, 0.75], ...ROOF.map(([y, z]) => [z, y]), ...[...ROOF].reverse().map(([y, z]) => [-z, y])].map(([z, y]) => new THREE.Vector2(z, y)));
    add(parts, skin.plain, new THREE.ShapeGeometry(end).rotateY(-Math.PI / 2).translate(INNER, 0, 0));
    for (let i = 0; i < 6; i++) { const x = INNER * ((i + 0.5) / 6), w = 0.86 - (i % 2) * 0.05; add(parts, S.rubber, box(x - 0.016, x + 0.016, 1.12, 3.42 - (i % 2) * 0.05, -w, w)); }
    for (const z of [-0.95, 0.95]) add(parts, S.rubber, rod([0, 1.12, z], [INNER, 1.12, z], 0.05, 10), rod([0, 3.46, z * 0.85], [INNER, 3.46, z * 0.85], 0.1, 14));
    add(parts, skin.under, box(0, INNER + 0.3, 0.92, 1.04, -0.12, 0.12));

    // Aerials and vents along the crown.
    const pad = (d: number, z: number, w: number, h: number, l: number) => add(parts, skin.plain, box(at(d + l / 2), at(d - l / 2), lerpTable([...ROOF].map(([y, q]): Pair => [-q, y]), -Math.abs(z)) - 0.02, 3.94 + h, z - w / 2, z + w / 2));
    pad(2.75, 0.35, 0.34, 0.16, 0.32); pad(car === "motor" ? 23.8 : 3.75, 0.3, 0.3, 0.1, 0.36);
    add(parts, skin.plain, box(at(3.0), at(2.4), 4.1, 4.115, 0.15, 0.55));
    if (car === "trailer") { add(parts, skin.plain, rod([at(13.74), 3.92, 0], [at(13.74), 4.02, 0], 0.09, 18), rod([at(13.74), 4.02, 0], [at(13.74), 4.05, 0], 0.17, 18), rod([at(8.4), 3.9, -0.4], [at(8.4), 3.96, -0.4], 0.12, 18)); }
    front(parts, skin);
    return merge(parts, occlusion);
  }

  /** Everything hung on the front but its lamps and its painted skin. */
  function front(parts: Parts, skin: Skin) {
    // The apron below the buffers, cut away to the sides.
    const foot = (z: number) => 0.39 + 0.31 * Math.max(0, (Math.abs(z) - 0.53) / 0.9);
    add(parts, skin.skirt, surface(7, 41, (r, c) => {
      const z = -1.44 + (2.88 * c) / 40, k = r / 6, y = foot(z) + (0.962 - foot(z)) * k;
      return [at(0.612 + 0.035 * (1 - k) + Math.max(0, Math.abs(z) - KINK) * SETBACK), y, z, z, y];
    }, true));
    for (const s of [-1, 1] as const) {
      const z = s * (HALF_WIDTH_M - 0.012);
      add(parts, skin.skirt, surface(2, 2, (r, c) => [at(c ? 0.86 : NOSE_BACK), r ? 0.97 : 0.7, c ? s * 1.44 : z, 0, 0], s < 0), surface(2, 2, (r, c) => [at(c ? 0.915 : NOSE_BACK), r ? 1.29 : 0.96, z, 0, 0], s < 0));
    }
    add(parts, S.dark, box(at(1.2), at(0.95), 0.72, 1.25, -1.4, 1.4));

    // Buffers: broad flat heads on short rams.
    for (const s of [-1, 1]) {
      const z = (s * BUFFER_GAP_M) / 2, head = roundRect(-0.375, -0.182, 0.375, 0.182, 0.055);
      add(parts, S.iron, new THREE.ExtrudeGeometry(head, { depth: 0.035, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }).rotateY(Math.PI / 2).translate(at(0.041), BUFFER_Y, z),
        rod([at(0.04), BUFFER_Y, z], [at(0.33), BUFFER_Y, z], 0.085, 22), rod([at(0.3), BUFFER_Y, z], [at(0.66), BUFFER_Y, z], 0.115, 22), box(at(0.72), at(0.6), BUFFER_Y - 0.16, BUFFER_Y + 0.16, z - 0.24, z + 0.24));
      for (const dz of [-0.19, 0.19]) for (const dy of [-0.11, 0.11]) add(parts, S.iron, rod([at(0.6), BUFFER_Y + dy, z + dz], [at(0.57), BUFFER_Y + dy, z + dz], 0.02, 6));
    }
    // Draw hook in its pocket, the screw coupling hanging from it.
    add(parts, S.dark, box(at(0.72), at(0.588), 0.97, 1.178, -0.245, 0.245));
    const hook = new THREE.Shape().moveTo(-0.1, -0.055).lineTo(0.14, -0.055).quadraticCurveTo(0.25, -0.05, 0.25, 0.05).quadraticCurveTo(0.25, 0.13, 0.17, 0.13).lineTo(0.15, 0.09).quadraticCurveTo(0.185, 0.07, 0.17, 0.035).quadraticCurveTo(0.15, 0.01, 0.1, 0.035).lineTo(-0.1, 0.055);
    add(parts, S.iron, new THREE.ExtrudeGeometry(hook, { depth: 0.05, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).translate(at(0.5), 1.05, -0.025));
    for (const z of [-0.075, 0.075]) add(parts, S.iron, rod([at(0.36), 1.08, z], [at(0.44), 0.8, z], 0.02, 10), rod([at(0.44), 0.8, z * 0.8], [at(0.5), 0.62, z * 0.6], 0.016, 10));
    add(parts, S.iron, rod([at(0.44), 0.8, -0.13], [at(0.44), 0.8, 0.13], 0.028, 12), rod([at(0.5), 0.62, -0.09], [at(0.5), 0.62, 0.09], 0.02, 12), rod([at(0.44), 0.8, 0], [at(0.48), 0.42, 0], 0.013, 8));
    // Air hoses: red and yellow cocks, their hoses looped back up.
    for (const [z, m] of [[0.62, S.cockYellow], [0.44, S.cockRed], [-0.5, S.cockRed], [-0.67, S.cockYellow]] as [number, THREE.Material][]) {
      const s = Math.sign(z), top: Vec = [at(0.5), 0.92, z];
      add(parts, m, rod([at(0.6), 0.93, z], top, 0.03, 12), rod([at(0.53), 0.93, z], [at(0.53), 1.07, z - 0.03], 0.009, 6), rod([at(0.5), 0.94, z], [at(0.5), 0.86, z], 0.032, 12));
      const curve = new THREE.CatmullRomCurve3([[at(0.5), 0.87, z], [at(0.46), 0.72, z], [at(0.46), 0.6, z - s * 0.02], [at(0.5), 0.52, z - s * 0.07], [at(0.56), 0.53, z - s * 0.14]].map((p) => new THREE.Vector3(...(p as Vec))));
      add(parts, S.rubber, new THREE.TubeGeometry(curve, 24, 0.022, 8));
      add(parts, m, rod([at(0.56), 0.53, z - s * 0.14], [at(0.6), 0.55, z - s * 0.17], 0.026, 10));
    }
    add(parts, S.iron, box(at(0.6), at(0.55), 1.17, 1.24, 0.26, 0.42), box(at(0.6), at(0.565), 1.12, 1.17, 0.3, 0.38));

    // Multiple-unit socket on the chin, lifting eyes on the crown, handles at the corners.
    add(parts, S.lampBody, box(at(0.44), at(0.375), 1.665, 1.8, -0.085, 0.07), rod([at(0.38), 1.735, 0], [at(0.345), 1.735, 0], 0.058, 20), rod([at(0.39), 1.645, -0.1], [at(0.39), 1.645, 0.09], 0.011, 8));
    for (const z of [-0.385, 0.385]) {
      const lug = roundRect(-0.045, -0.13, 0.045, 0.075, 0.044);
      lug.holes.push(new THREE.Path().absarc(0, 0.028, 0.02, 0, Math.PI * 2, true));
      add(parts, skin.skirt, new THREE.ExtrudeGeometry(lug, { depth: 0.022, bevelEnabled: false }).translate(at(0.77), 3.9, z - 0.011));
    }
    for (const s of [-1, 1]) add(parts, skin.turquoise, box(at(0.86), at(0.7), 1.47, 1.5, s * 1.36, s * 1.41), box(at(HEAD_BACK + 0.06), at(HEAD_BACK - 0.05), 3.25, 3.38, s * 1.48, s * 1.525));

    // Window frames standing off the glass, and the upright wipers.
    const post = (z0: number, z1: number, y0: number, y1: number) => {
      const c = (z: number, y: number, off: number): Vec => [noseX(y, z) + off, y, z], g = surface(2, 2, (r, k) => [...c(k ? z1 : z0, r ? y1 : y0, 0.014), 0, 0], z1 > z0);
      add(parts, skin.frame, g);
      for (const z of [z0, z1]) add(parts, skin.frame, surface(2, 2, (r, k) => [...c(z, r ? y1 : y0, k ? 0.014 : -0.01), 0, 0], z === z0), surface(2, 2, (r, k) => [...c(z, r ? y1 : y0, k ? 0.014 : -0.01), 0, 0], z !== z0));
    };
    for (const s of [-1, 1]) {
      post(s * 0.465, s * 0.51, 2.16, 3.135); post(s * 0.51, s * 0.55, 2.16, 3.135);
      post(s * 0.55, s * 1.36, 2.16, 2.205); post(s * 0.55, s * 1.36, 3.085, 3.135);
    }
    post(-0.465, 0.465, 2.16, 2.205); post(-0.465, 0.465, 3.085, 3.135);
    for (const z of [1.19, -1.11]) {
      const w = (y: number, off: number, dz = 0): Vec => [noseX(y, z) + off, y, z + dz];
      add(parts, S.dark, box(noseX(2.09, z) - 0.02, noseX(2.09, z) + 0.05, 2.07, 2.12, z - 0.05, z + 0.05), rod(w(2.5, 0.035, 0.012), w(2.95, 0.03, 0.012), 0.009, 8));
      add(parts, S.chrome, rod(w(2.1, 0.045), w(2.72, 0.05), 0.0085, 8));
    }
    // One mirror, at the Driver's side.
    add(parts, S.dark, rod([at(0.93), 2.24, -1.46], [at(0.83), 2.29, -1.6], 0.011, 8), new THREE.ExtrudeGeometry(roundRect(-0.062, -0.09, 0.062, 0.09, 0.035), { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).rotateY(Math.PI / 2).translate(at(0.83), 2.33, -1.61));
  }

  // ── The painted front ──────────────────────────────────────────────────
  const mask = (() => {
    const pieces = Object.values(NOSE).map((table) => {
      const rows: number[] = [];
      for (let i = 0; i < table.length; i++) {
        if (i) { const n = Math.max(1, Math.round((table[i][0] - table[i - 1][0]) / 0.06)); for (let k = 1; k < n; k++) rows.push(table[i - 1][0] + ((table[i][0] - table[i - 1][0]) * k) / n); }
        rows.push(table[i][0]);
      }
      const lines = rows.map((y) => {
        const half = outline(y), arc = [0];
        for (let i = 1; i < half.length; i++) arc.push(arc[i - 1] + Math.hypot(half[i][0] - half[i - 1][0], half[i][1] - half[i - 1][1]));
        return { y, half, arc };
      });
      return surface(rows.length, OUTLINE_N * 2 - 1, (r, c) => {
        const i = c - (OUTLINE_N - 1), s = Math.sign(i), { y, half, arc } = lines[r], [z, back] = half[Math.abs(i)];
        return [at(back), y, s * z, 0.5 - (s * arc[Math.abs(i)]) / FRONT_W, (y - FRONT_LOW) / FRONT_H];
      }, true).toNonIndexed();
    });
    return merge(new Map([[S.dark, pieces]]), () => 1)[0].geometry;
  })();
  const shared = { motor: carBody("motor"), trailer: carBody("trailer") }, skins = { motor: M("motor"), trailer: M("trailer") };

  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = { white: glowing(0xffe9c4, 3.6), red: glowing(0xff1408, 1.6), clear: standard(0xa9adad, 0.1, 0.75), offRed: standard(0x6a1a1c, 0.3) };
  const diodes = canvasTexture(128, 128, (c) => {
    c.fillStyle = "#3a0c0d"; c.fillRect(0, 0, 128, 128);
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { c.fillStyle = "#ff5a48"; c.beginPath(); c.arc(64 + i * 14 + (j % 2) * 7, 64 + j * 12.5, 4.2, 0, 7); c.fill(); }
  }, true);
  const halo = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,236,200,0.9)"); g.addColorStop(0.18, "rgba(255,222,176,0.3)"); g.addColorStop(1, "rgba(255,206,150,0)");
      c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const paper = (l: Layer, w: number, number = "", sign = "") => canvasTexture(w, Math.round((w * FRONT_H) / FRONT_W), (c) => paintFront(c, l, number, sign), l !== "finish");
  const diodesLit = new THREE.MeshBasicMaterial({ map: diodes, color: new THREE.Color(2.4, 1.6, 1.6) }), diodesDark = standard(0x9a8d8d, 0.4, 0, { map: diodes });
  const finish = paper("finish", 1024), glow = perText((sign) => paper("glow", 1536, "", sign));

  function build(car: Car, number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const group = toGroup(shared[car]), sign = state ? says : "";
    const face = new THREE.Mesh(mask, skins[car].worn(new THREE.MeshPhysicalMaterial({
      map: paper("colour", 3072, number, sign), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1,
      emissive: 0xffffff, emissiveMap: glow(sign), emissiveIntensity: state === "head" ? 0.9 : 0.15,
    }), 0.35, 0.3, 0.015));
    face.castShadow = face.receiveShadow = true;
    group.add(face);
    /** A lamp standing off the front on its own ring. */
    const lampAt = (y: number, z: number, r: number, m: THREE.Material, ring: number) => {
      const it = new THREE.Group(), profile = [[r, 0.012], [r + 0.004, 0.03], [r + ring * 0.5, 0.036], [r + ring, 0.028], [r + ring, -0.03]].map(([a, b]) => new THREE.Vector2(a, b)).reverse();
      it.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 36).rotateX(Math.PI / 2), S.lampBody), new THREE.Mesh(new THREE.SphereGeometry(r * 2.2, 28, 8, 0, Math.PI * 2, 0, 0.472).rotateX(Math.PI / 2).translate(0, 0, -r * 1.96 + 0.016), m));
      if (m === LENS.offRed || m === LENS.red) it.add(new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 28).translate(0, 0, 0.0285), m === LENS.red ? diodesLit : diodesDark));
      it.rotation.set(0, Math.PI / 2 - Math.sign(z) * (Math.abs(z) > KINK ? Math.atan(SETBACK) : 0), 0);
      it.position.set(noseX(y, z), y, z);
      group.add(it);
    };
    for (const s of [-1, 1]) {
      const on = state === "head" ? LENS.white : LENS.clear;
      lampAt(1.72, s * 0.993, 0.098, on, 0.038);
      lampAt(1.705, s * 0.736, 0.07, state === "tail" ? LENS.red : LENS.offRed, 0.026);
      lampAt(3.564, s * 0.141, 0.088, LENS.clear, 0.036);
      if (state === "head") {
        const shine = new THREE.Sprite(halo);
        shine.scale.setScalar(1.0);
        shine.position.set(noseX(1.72, 0.993) + 0.1, 1.72, s * 0.993);
        group.add(shine);
      }
    }
    return group;
  }

  // Numbers off photographed Units: both cars of a Unit carry the same one.
  const NUMBERS = ["0460", "0466", "0455"];
  return {
    lengthM: UNIT_M,
    contactWireM: 5.5,                                   // no pantograph: the height the line's wire is drawn at where there is one
    build(index, count, trip) {
      const sign = trip ? stationSign(trip.destination, SIGN_DOTS, SMALL, AS_PHOTOGRAPHED) : "BEJA";       // as 0460 was photographed
      const number = NUMBERS[index % NUMBERS.length], middle = BOGIE_FROM_BUFFER_M + BOGIE_GAP_M / 2, pivot = BOGIE_GAP_M / 2;
      const hang = (body: THREE.Group, behind: number, turned: boolean) => {
        body.position.x = turned ? at(middle) : -at(middle);
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind, pivot, lengthM: 25, centreM: turned ? -0.1 : 0.1 };
      };
      return [
        hang(build("motor", number, index === 0 ? "head" : null, sign), middle, false),
        hang(build("trailer", number, index === count - 1 ? "tail" : null, sign), UNIT_M - middle, true),
      ];
    },
  };
};
