// UNIT MODEL — CP 0350, exterior: the Allan railcar as rebuilt in 2000, a single car
// with a cab at each end, in metres.
//
// Sourced: length over buffers, bogie and axle spacing, width, height, buffer height and
// gauge, as written on the dimensioned drawing (trainlogistic.com, eg-0350). Doors,
// windows, floor line, skirt, front, roof pods and seats are SCALED off that drawing, good
// to about ±0.03 m. The front's panel, lamps and buffers, the edge of the green and the
// glass's joints are MEASURED off Wikimedia Commons photos of 0358 and 0360 (2015), scaled
// by the drawing, to about ±0.05 m; the roof's fittings, off 0361 (2023 and 2025), to about
// ±0.3 m. Colours are from 0361 and 0364 (2025), the saloon's from trainlogistic.com.
//
// The two fronts are the same moulding. The sides differ from end to end: at cab 1, which
// leads here, a vestibule and the toilet stand between the cab and the door.
//
// ESTIMATED: how the front curves in plan, the bogies' depth, what the skirts hide, and
// the left side's windows, taken as the right side's.
//
// Car-local axes: x from cab 2's end of the body towards cab 1's, y up from the rail
// head, z to the right of travel.

import * as THREE from "three";

import { box, canvasTexture, cpMark, flank, lerpTable, merge, noseLoft, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Side, Vec } from "./shapes.ts";

export const BODY_M = 22.33, BUFFER_M = 0.65, UNIT_M = BODY_M + 2 * BUFFER_M;
export const HALF_WIDTH_M = 1.585, POD_TOP_M = 4.235, ROOF_TOP_M = 3.905, BUFFER_HEIGHT_M = 1.05;
const L = BODY_M;
/** A diesel: nothing on it reaches the wire, which hangs at the usual height where a line has one. */
const CONTACT_WIRE_M = 5.5;

// Heights of the horizontal breaks in the body side.
const HEM = 0.31, SOLE = 0.967, BAND: Pair = [1.946, 2.934], GREEN = 3.26, FLAT = 3.34, GLASS: Pair = [2.048, 2.832];
/** Door openings, then window openings, along the body. */
export const DOORS: Pair[] = [[1.471, 2.332], [18.447, 19.316]], DOOR_TOP = 3.09, DOOR_LOW = 0.99;
export const WINDOWS: Pair[] = [[2.81, 3.91], [4.37, 5.49], [5.94, 7.05], [7.52, 8.63], [9.09, 10.2], [10.75, 11.86], [13.17, 14.49], [14.93, 16.24], [16.68, 17.98]];
const HOPPERS = [0, 8], JOINTS: Record<Side, number[]> = { 1: [3.95, 5.37, 7.0, 8.66, 10.6, 12.55, 14.6, 16.52], [-1]: [3.95, 5.6, 7.24, 8.88, 10.5, 12.2, 14.65, 16.52] };
/** The side vents are by the cabinets the saloon's plan shows, one a side; the engines' flues leave the roof near them. */
const FLUE: Record<Side, number> = { 1: 10.74, [-1]: 12.2 }, FLUE_TOP: Record<Side, Pair> = { 1: [10.8, 1.0], [-1]: [13.4, -0.85] };

const smooth = THREE.MathUtils.smoothstep;
/** Half-width of the body at a height: upright, a tight cant, then a shallow arch. */
function halfWidth(y: number): number {
  if (y >= 3.474) return Math.sqrt(Math.max(0, ROOF_TOP_M - y) / 0.19);
  return lerpTable([[HEM, 1.34], [0.8, 1.53], [SOLE, HALF_WIDTH_M], [FLAT, HALF_WIDTH_M], [3.4, 1.574], [3.44, 1.55], [3.474, 1.506]], y);
}
const { onSide, rim } = flank(halfWidth);

// ── The moulded front, the same at both ends; written for the leading one ─
// In side view: [y, metres ahead of the body's end].
const NOSE: Pair[] = [
  [HEM, -0.21], [0.355, -0.133], [0.48, -0.07], [0.79, -0.008], [0.85, 0], [1.25, 0], [1.405, -0.063], [1.6, -0.105], [1.938, -0.188], [2.361, -0.297], [2.675, -0.462],
  [2.973, -0.618], [3.215, -0.7], [3.3, -0.745], [3.49, -0.869], [3.678, -1.072], [3.827, -1.307], [ROOF_TOP_M, -1.542],
];
const NOSE_ROUNDNESS = 4.2, NOSE_HIGH = 3.9, SEAM = 0.77;
const ahead = (y: number) => [-0.05, -0.025, 0, 0.025, 0.05].reduce((a, d) => a + lerpTable(NOSE, y + d), 0) / 5;
const noseX = (y: number) => L + (y < SOLE ? lerpTable(NOSE, y) : ahead(y));
const noseBack = (y: number) => L - (y < SOLE ? lerpTable([[HEM, 0.32], [0.5, 0.42], [0.75, 0.56], [0.85, 0.68], [0.93, 0.92], [SOLE, 1.3]], y) : lerpTable([[3.2, 1.3], [3.36, 1.75]], y));
const noseHalf = (y: number) => (y < SOLE ? lerpTable([[HEM, 1.06], [0.33, 1.2], [0.4, 1.36], [0.5, 1.48], [0.62, 1.545], [0.75, 1.575], [0.87, HALF_WIDTH_M]], y) : halfWidth(y));
/** The dark panel's half-width: windscreen above, lamps below. */
const panelHalf = (y: number) => lerpTable([[1.37, 0.86], [2.045, 1.12], [2.886, 1.293]], y);
const SCREEN: Pair = [2.045, 2.886], PANEL_LOW = 1.373, SIGN = { half: 0.48, low: 3.0, high: 3.25 };
/** The lamp glass on the train's right, and the lamps behind it: across, up, radius. */
const LENS = new THREE.SplineCurve(([[0.888, 1.7], [0.845, 1.75], [0.742, 1.757], [0.64, 1.752], [0.56, 1.708], [0.536, 1.64], [0.565, 1.568], [0.65, 1.522], [0.76, 1.496], [0.835, 1.503], [0.868, 1.59], [0.888, 1.7]] as Pair[]).map(([z, y]) => new THREE.Vector2(z, y))).getPoints(48);
const HEADLAMP = [0.658, 1.632, 0.092], TAIL_LAMP = [0.826, 1.672, 0.05];

/** The glass and the panel are let into the moulding, and the sign hangs upright under a brow. */
function noseInset(y: number, z: number): number {
  const az = Math.abs(z);
  const glass = Math.min(panelHalf(y) - az, y - SCREEN[0], SCREEN[1] - y), panel = Math.min(panelHalf(y) - az, y - PANEL_LOW, SCREEN[1] - y);
  const sign = Math.min(SIGN.half - az, y - SIGN.low, SIGN.high - y);
  const pocket = Math.min(0.215 - az, y - 0.975, 1.225 - y);
  const brow = 0.04 * smooth(y, 2.93, 3.22) * (1 - smooth(y, 3.25, 3.275)) * Math.max(0, 1 - (az / 1.15) ** 2);
  return 0.012 * smooth(panel, 0, 0.02) + 0.03 * smooth(glass, 0, 0.035) + brow + (0.015 + 0.07 * (y - SIGN.low) / 0.25) * smooth(sign, 0, 0.012) + 0.07 * smooth(pocket, 0, 0.02);
}
/** How much narrower the body is at `x` than at its middle: the plan curve of the front. */
function taper(x: number, y: number): number {
  const k = Math.max(0, Math.min(1, (x - noseBack(y)) / (noseX(y) - noseBack(y))));
  return (1 - k ** NOSE_ROUNDNESS) ** (1 / NOSE_ROUNDNESS);
}
function noseSurfaceX(y: number, z: number): number {
  const k = (1 - Math.min(1, Math.abs(z) / noseHalf(y)) ** NOSE_ROUNDNESS) ** (1 / NOSE_ROUNDNESS);
  return noseBack(y) + (noseX(y) - noseBack(y)) * k - noseInset(y, z);
}
/** Where the cream and the black glass stop and the green begins: [y, metres back from the body's end]. */
const EDGE: Pair[] = [[SOLE, 0.72], [0.99, 0.62], [1.03, 0.54], [1.1, 0.477], [1.2, 0.442], [1.385, 0.43], [1.617, 0.46], [1.8, 0.525], [1.99, 0.6], [2.77, 0.84], [3.03, 0.91], [3.11, 0.945], [3.17, 0.995], [3.21, 1.06], [3.24, 1.16], [GREEN, 1.32]];

// ── Roof pods over the cabs: a height at each point of the plan ──────────
const POD: Pair = [0.82, 4.64], POD_HALF = 0.87;
const softMin = (...v: number[]) => { const k = 28, m = Math.min(...v); return m - Math.log(v.reduce((a, x) => a + Math.exp(-k * (x - m)), 0)) / k + 0.012; };
/** `e` is metres back from the body's end. */
const podY = (e: number, z: number) => softMin(
  3.427 + (e - 0.82 - 0.17 * z * z) * 0.956, 4.117 + (e - 1.542) * 0.19 - 0.14 * z * z, POD_TOP_M - 0.14 * z * z, 3.764 + (POD_HALF - Math.abs(z)) * 2.3, lerpTable([[3.4, 4.32], [3.81, 4.157], [4.64, 3.89], [4.9, 3.8]], e));

const edge = (y: number) => [-0.03, -0.015, 0, 0.015, 0.03].reduce((a, d) => a + lerpTable(EDGE, y + d), 0) / 5;

type Layer = "colour" | "finish";
const GREEN_PAINT = "#23a53a", BROWN = "#33261f", CREAM = 0xcdbf9f;

/** The front, projected flat: x across as seen from ahead, in metres. */
function paintFront(ctx: CanvasRenderingContext2D, layer: Layer, number: string) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / 3, 0, 0, height / (NOSE_HIGH - SOLE), width / 2, 0);
  const Y = (y: number) => NOSE_HIGH - y;
  // Finish: green is roughness and blue is metalness, as three.js samples them.
  const pick = (colour: string, finish: string) => (layer === "colour" ? colour : finish);
  const PAINT = "rgb(0,85,0)", GLASS_FINISH = "rgb(0,10,80)", MATT = "rgb(0,170,0)";
  const poly = (fill: string, pts: Pair[], r = 0) => {
    ctx.fillStyle = ctx.strokeStyle = fill;
    ctx.lineJoin = "round"; ctx.lineWidth = r;
    ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, Y(y))); ctx.closePath(); ctx.fill();
    if (r) ctx.stroke();
  };
  const rect = (fill: string, x0: number, y0: number, x1: number, y1: number, r = 0) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x0, Y(y1), x1 - x0, y1 - y0, r); ctx.fill(); };
  ctx.fillStyle = pick(GREEN_PAINT, PAINT);
  ctx.fillRect(-1.6, 0, 3.2, 3);

  // The panel, its hatch, and a dark line round both.
  const both = (pts: Pair[]): Pair[] => [...pts, ...pts.map(([x, y]): Pair => [-x, y]).reverse()];
  poly(pick("#0d0d0d", MATT), both([[panelHalf(2.886), 2.886], [panelHalf(2.045), 2.045], [0.905, 1.45], [0.83, 1.385], [0.74, 1.373]]), 0.012);
  poly(pick(BROWN, MATT), both([[1.115, 2.04], [0.905, 1.465], [0.83, 1.4], [0.74, 1.388]]));
  for (const [fill, r] of [[pick("#0c0a09", MATT), 0.052], [pick("#2f231d", MATT), 0.036]] as const) poly(fill, both([[1.0, 2.0], [0.955, 1.875], [0.9, 1.862]]), r);
  ctx.fillStyle = pick("#0c0a09", MATT); ctx.beginPath(); ctx.arc(0.24, Y(2.0), 0.075, 0, 7); ctx.fill();

  // Windscreen: a black border, two sun blinds rolled up, and the desk's blue hood behind it.
  poly(pick("#0a0a0b", MATT), both([[1.288, 2.881], [1.121, 2.05]])); poly(pick("#0a0c10", GLASS_FINISH), both([[1.24, 2.84], [1.085, 2.09]]));
  poly(pick("#1a242c", GLASS_FINISH), both([[1.2, 2.82], [1.05, 2.11]]));
  if (layer === "colour") {
    const g = ctx.createLinearGradient(0, Y(2.82), 0, Y(2.11));
    g.addColorStop(0, "rgba(120,140,155,0.32)"); g.addColorStop(0.5, "rgba(80,96,110,0.12)"); g.addColorStop(1, "rgba(30,40,50,0)");
    ctx.fillStyle = g; ctx.beginPath(); for (const [x, y] of both([[1.2, 2.82], [1.05, 2.11]])) ctx.lineTo(x, Y(y)); ctx.fill();
    rect("#2c4766", -0.48, 2.11, 0.98, 2.2); rect("#8f979c", -1.0, 2.745, -0.03, 2.775); rect("#8f979c", 0.03, 2.745, 1.0, 2.775);
  }
  rect(pick("#07080a", GLASS_FINISH), -0.007, 2.06, 0.007, 2.87);

  // Lamp glasses in their screwed bezels.
  for (const s of [-1, 1]) {
    const at = (k: number): Pair[] => LENS.map(({ x: z, y }) => [s * (0.716 + (z - 0.716) * k), 1.632 + (y - 1.632) * k]);
    poly(pick("#0a0908", MATT), at(1.12), 0.05); poly(pick("#241c18", MATT), at(1.09), 0.036); poly(pick("#0a0908", MATT), at(1), 0.02); poly(pick("#5d686c", GLASS_FINISH), at(0.97), 0.01);
    if (layer !== "colour") continue;
    ctx.fillStyle = "#89959a"; ctx.beginPath(); ctx.arc(s * HEADLAMP[0], Y(HEADLAMP[1]), HEADLAMP[2] * 1.12, 0, 7); ctx.fill();
    ctx.fillStyle = "#3a4448"; for (const [z, y] of [[TAIL_LAMP[0], TAIL_LAMP[1]], [0.79, 1.545]]) { ctx.beginPath(); ctx.arc(s * z, Y(y), 0.053, 0, 7); ctx.fill(); }
  }
  // Recess round the coupler, and the line of the brow.
  rect(pick("#0f4a19", MATT), -0.222, 0.968, 0.222, 1.232, 0.02); rect(pick("#1f9334", PAINT), -0.205, 0.985, 0.205, 1.215, 0.01); rect(pick("#0a0b0a", MATT), -0.17, 1.055, 0.15, 1.165);
  rect(pick("#0a0b0a", MATT), -SIGN.half - 0.012, SIGN.low - 0.012, SIGN.half + 0.012, SIGN.high + 0.012, 0.005);
  ctx.strokeStyle = pick("#115a1f", MATT); ctx.lineWidth = 0.009;
  ctx.beginPath(); ctx.moveTo(-1.12, Y(3.225)); ctx.quadraticCurveTo(0, Y(3.3), 1.12, Y(3.225)); ctx.stroke();
  if (layer !== "colour") return;
  darkMark(ctx, -1.02, Y(3.085), 0.55);
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#1d2521";
  ctx.font = "500 0.19px Helvetica, Arial, sans-serif";
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0.01px";
  ctx.fillText(number, 0.99, Y(3.105));
}

/** The operator's mark in one flat colour. */
function darkMark(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, colour = "#1d2521") {
  const c = document.createElement("canvas"), own = c.getContext("2d")!;
  c.width = 512; c.height = 300;
  own.scale(512, 512);
  cpMark(own, 0.5, 0.29, 0.96);
  own.globalCompositeOperation = "source-in";
  own.fillStyle = colour;
  own.fillRect(0, 0, 1, 1);
  ctx.drawImage(c, x - w / 2, y - w * 0.29, w, (w * 300) / 512);
}

/** Where the car gets dirty, painted in metres from the hem to the roof. */
function paintSoiling(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "rgb(26,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / L, 0, 0, height / (ROOF_TOP_M - HEM), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_TOP_M - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  // Brake dust off the ballast, soot off the two flues, streaks under the gutter and the glass.
  fade(0, L, HEM, 1.35, 0.5); fade(0, L, SOLE, 1.5, 0.16); fade(0, L, ROOF_TOP_M, 3.45, 0.32);
  for (const [x] of Object.values(FLUE_TOP)) for (let i = 0; i < 26; i++) fade(x + rnd(-1.3, 1.3), rnd(0.1, 0.5), ROOF_TOP_M, rnd(3.3, 3.6), rnd(0.08, 0.2));
  for (let i = 0; i < 240; i++) fade(rnd(0, L), rnd(0.01, 0.06), GREEN, rnd(2.95, 3.15), rnd(0.05, 0.2));
  for (let i = 0; i < 260; i++) fade(rnd(0, L), rnd(0.01, 0.05), BAND[0], rnd(1.1, 1.75), rnd(0.04, 0.17));
  for (const [a, b] of DOORS) { for (const x of [a - 0.05, b - 0.05]) fade(x, 0.1, DOOR_TOP, 1.0, 0.18); fade(a, b - a, SOLE, 1.35, 0.3); }
  for (const b of [3, L - 3]) for (let i = 0; i < 34; i++) fade(b + rnd(-2.2, 2.2), rnd(0.05, 0.4), SOLE, rnd(1.15, 1.75), rnd(0.06, 0.2));
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (y > SOLE) return 0.82 + 0.18 * smooth(y, SOLE, 1.7);
  if (Math.abs(z) > 1.3) return 0.6 + 0.16 * smooth(y, HEM, SOLE);
  return (0.24 + 0.76 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

export default (P: TrainProfile): UnitModel => {
  if (!P.bogie || !P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads bogie and spec.gaugeMm, which the profile does not carry`);
  const { axleGapM, bogieGapM } = P.bogie, gaugeM = P.spec.gaugeMm / 1000;

  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const shaded = { vertexColors: true }, two = { side: THREE.DoubleSide };
  const dirt = { soiling: canvasTexture(4096, 512, paintSoiling, false), lengthM: L, low: HEM, high: ROOF_TOP_M };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, tint = 0x4d443a) => weather(m, { ...dirt, grime, dust, wave, dirt: tint });
  const lit = (color: number, more = {}) => new THREE.MeshBasicMaterial({ color, ...more });
  const M = {
    cream: worn(standard(CREAM, 0.4, 0, shaded), 0.65, 0.35, 0.018, 0x5c4d3a),
    green: worn(standard(0x23a53a, 0.38, 0, { ...shaded, ...two }), 0.32, 0.26, 0.006, 0x4a5534),
    skirt: worn(standard(0x2d2927, 0.6, 0, { ...shaded, ...two }), 0.9, 0.4, 0.02, 0x4a3828),
    mesh: standard(0x0d0c0b, 0.95),
    black: worn(standard(0x0f1012, 0.22), 0.25, 0.2),
    line: standard(0x060607, 0.6),
    rubber: standard(0x101113, 0.85, 0, two),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x030605, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.8, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    frame: standard(0x17181a, 0.5, 0.2),
    steel: worn(standard(0xb9bab8, 0.3, 0.9), 0.3, 0.2),
    vent: worn(standard(0x9a9c9c, 0.5, 0.5), 0.5, 0.3),
    tread: worn(standard(0xd9a90f, 0.6), 0.5, 0.4),
    under: worn(standard(0x3b332d, 0.85, 0.25, shaded), 0.85, 0.6, 0, 0x4a3524),
    casing: worn(standard(0x37403c, 0.75, 0.1), 0.6, 0.6, 0, 0x46382a),
    wheel: worn(standard(0x5d5854, 0.45, 0.85, shaded), 0.6, 0.4, 0, 0x3a2d24),
    dark: standard(0x0b0b0c, 0.95),
    buffer: worn(standard(0x2a2320, 0.8, 0.3), 0.6, 0.4, 0, 0x5a3d26),
    iron: worn(standard(0x2b2a2a, 0.6, 0.5), 0.5, 0.4),
    white: standard(0xe8e8e2, 0.5),
    red: standard(0xb3201c, 0.55), yellow: standard(0xe0b010, 0.55),
    // The saloon is lit by its own tubes, not by the sun.
    wall: lit(0x2b8694), ceiling: lit(0x7d8886), floor: lit(0x23272a),
    seat: standard(0x2f5f9e, 0.95, 0, { emissive: 0x24508a, emissiveIntensity: 0.5 }), shell: standard(0x8a8e92, 0.6, 0, { emissive: 0x6c7074, emissiveIntensity: 0.4 }),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4f6ea).multiplyScalar(2) }),
  };
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };

  // ── Sides ────────────────────────────────────────────────────────────────
  /** A panel between two heights that follows the plan curve at the cabs. Its ends may depend on the height. */
  const skin = (parts: Parts, m: THREE.Material, side: Side, from: (y: number) => number, to: (y: number) => number, y0: number, y1: number, off: number, rows = 14, cols = 16) =>
    add(parts, m, surface(rows, cols, (r, c) => {
      const y = y0 + (y1 - y0) * (r / (rows - 1)), a = from(y), x = a + (to(y) - a) * (c / (cols - 1)), end = Math.max(x, L - x);
      return [x, y, side * (halfWidth(y) * taper(end, y) + off), x, y];
    }, side < 0));

  function bodySide(parts: Parts, side: Side) {
    const rear = (y: number) => edge(y), front = (y: number) => L - edge(y), at = (x: number) => () => x;
    const [[a0, a1], [b0, b1]] = DOORS;
    // Cream below and above the glass; the green runs round the front from under its edge.
    for (const [from, to, rows, cols] of [[rear, at(a0), 40, 26], [at(a1), at(b0), 4, 2], [at(b1), front, 40, 26]] as const) {
      skin(parts, M.cream, side, from, to, SOLE, BAND[0], 0.007, rows, cols);
      skin(parts, M.cream, side, from, to, BAND[1], GREEN, 0.007, rows, cols);
    }
    skin(parts, M.black, side, rear, at(a0), BAND[0], BAND[1], 0.008, 20, 26); skin(parts, M.black, side, at(b1), front, BAND[0], BAND[1], 0.008, 20, 26);
    for (const [from, to] of [[rear, front]] as const) for (const y of BAND) skin(parts, M.line, side, from, to, y - 0.012, y + 0.012, 0.011, 2, 90);
    for (const [a, b] of DOORS) skin(parts, M.cream, side, at(a), at(b), DOOR_TOP, GREEN, 0.007, 3, 2);

    // The saloon's glass: one flush dark band, clear only at the windows behind it.
    const band = roundRect(a1, BAND[0], b0, BAND[1], 0.001);
    WINDOWS.forEach(([x0, x1], i) => {
      const hole = roundRect(x0, GLASS[0], x1, GLASS[1], 0.09);
      band.holes.push(hole);
      add(parts, M.rubber, rim(hole, side, 0.008, -0.05));
      add(parts, M.glass, onSide(hole, side, 0.004));
      if (!HOPPERS.includes(i)) return;
      const outer = roundRect(x0 + 0.05, 2.45, x1 - 0.05, 2.785, 0.015);
      outer.holes.push(roundRect(x0 + 0.085, 2.485, x1 - 0.085, 2.75, 0.008));
      add(parts, M.frame, onSide(outer, side, 0.016));
    });
    add(parts, M.black, onSide(band, side, 0.008));
    for (const x of JOINTS[side]) add(parts, M.line, onSide(roundRect(x - 0.006, BAND[0], x + 0.006, BAND[1], 0.001), side, 0.0105));
    // The long pane by the toilet, and the cabs' sliding windows.
    for (const x of [20.93, 21.36]) skin(parts, M.frame, side, at(x - 0.02), at(x + 0.02), BAND[0], BAND[1], 0.014, 4, 2);
    for (const x of [0.99, 1.4]) skin(parts, M.frame, side, at(x - 0.02), at(x + 0.02), BAND[0], BAND[1], 0.014, 4, 2);

    for (const [i, [a, b]] of DOORS.entries()) {
      const cab: Side = i ? 1 : -1;                                // which way its cab lies
      const outer = roundRect(a, DOOR_LOW, b, DOOR_TOP, 0.03), inner = roundRect(a + 0.045, DOOR_LOW + 0.045, b - 0.045, DOOR_TOP - 0.045, 0.02);
      const leaf = roundRect(a + 0.045, DOOR_LOW + 0.045, b - 0.045, BAND[0] + 0.03, 0.005), head = roundRect(a + 0.045, 2.955, b - 0.045, DOOR_TOP - 0.045, 0.005), pane = roundRect(a + 0.045, BAND[0] + 0.03, b - 0.045, 2.955, 0.005);
      const frame = outer.clone();
      frame.holes.push(inner);
      const view = roundRect(a + 0.105, GLASS[0], b - 0.105, GLASS[1], 0.09);
      pane.holes.push(view);
      add(parts, M.frame, onSide(frame, side, 0.018), rim(outer, side, 0.018, 0));
      add(parts, M.cream, onSide(leaf, side, 0.004), onSide(head, side, 0.004));
      add(parts, M.black, onSide(pane, side, 0.005));
      add(parts, M.rubber, rim(view, side, 0.005, -0.04)); add(parts, M.glass, onSide(view, side, 0.002));
      const lock = cab > 0 ? a + 0.13 : b - 0.13;
      add(parts, M.dark, box(lock - 0.035, lock + 0.035, 1.6, 1.76, side * 1.585, side * 1.6));
      // Grab rail on the cab's side of the door, with the button by it.
      const rail = cab > 0 ? b + 0.075 : a - 0.075, z = side * 1.655;
      add(parts, M.steel, rod([rail, 1.16, z], [rail, 2.33, z], 0.014, 12), rod([rail, 1.18, side * 1.58], [rail, 1.18, z], 0.012), rod([rail, 2.31, side * 1.58], [rail, 2.31, z], 0.012));
      add(parts, standardGreen, box(rail + cab * 0.075 - 0.035, rail + cab * 0.075 + 0.035, 1.8, 1.88, side * 1.585, side * 1.603));
      // Two folding steps hung from the sole.
      for (const [y, out] of [[0.81, 1.585], [0.6, 1.62]]) add(parts, M.tread, box(a + 0.02, b - 0.02, y - 0.018, y, side * 1.33, side * out), box(a + 0.02, b - 0.02, y - 0.045, y, side * (out - 0.02), side * out));
      for (const x of [a + 0.025, b - 0.025]) add(parts, M.under, box(x - 0.015, x + 0.015, 0.6, SOLE, side * 1.46, side * 1.53));
    }
    // Vents above and below the glass, by the flue's cabinet.
    for (const y of [3.09, 1.75]) {
      add(parts, M.vent, box(FLUE[side] - 0.17, FLUE[side] + 0.17, y - 0.13, y + 0.13, side * 1.58, side * 1.6));
      for (let k = 0; k < 7; k++) add(parts, M.mesh, box(FLUE[side] - 0.13, FLUE[side] + 0.13, y - 0.095 + k * 0.028, y - 0.083 + k * 0.028, side * 1.59, side * 1.602));
    }
    if (side < 0) add(parts, mark, new THREE.PlaneGeometry(0.56, 0.328).rotateY(Math.PI).translate(3.1, 1.36, side * 1.596));   // on this side only, on 0361

    // Skirts between the bogies, seven doors a side, five of them with mesh.
    const top = SOLE - 0.012, ends: Pair[] = [[HEM, 5.6], [0.4, 5.55], [0.83, 5.36], [0.93, 5.22], [top, 5.06]], skirtEnd = (y: number) => lerpTable(ends, y);
    skin(parts, M.skirt, side, skirtEnd, (y) => 16.8 + (5.6 - skirtEnd(y)) * 1.1, HEM, top, -0.004, 9, 24);
    for (const x of [5.698, 7.366, 9.15, 10.53, 11.826, 13.2, 14.98, 16.617]) skin(parts, M.line, side, at(x - 0.008), at(x + 0.008), HEM, top, 0.0, 3, 2);
    for (const x of [8.255, 9.84, 11.18, 14.0, 15.79]) skin(parts, M.mesh, side, at(x - 0.53), at(x + 0.53), 0.395, 0.81, 0.002, 3, 2);
    skin(parts, M.steel, side, at(a1 + 0.1), at(b0 - 0.1), SOLE - 0.012, SOLE + 0.004, 0.012, 2, 2);
  }
  const standardGreen = standard(0x1f8f4a, 0.5);
  const mark = new THREE.MeshStandardMaterial({ map: canvasTexture(512, 300, (c) => { c.scale(512, 512); darkMark(c, 0.5, 0.29, 0.96, "#c21a22"); }, true), transparent: true, roughness: 0.5 });

  function roof(parts: Parts) {
    // From the cream's top edge round the cant and over: evenly spaced along the section.
    const section: Pair[] = [[HALF_WIDTH_M, GREEN - 0.004], [HALF_WIDTH_M, FLAT], [1.574, 3.4], [1.55, 3.44], ...Array.from({ length: 19 }, (_, i): Pair => { const z = 1.506 * (1 - i / 18); return [z, ROOF_TOP_M - 0.19 * z * z]; })];
    for (const side of [1, -1] as const) {
      add(parts, M.green, surface(section.length, 2, (r, c) => {
        const [z, y] = section[r], end = L - noseBack(Math.min(y, 3.88));
        return [c ? L - end + 0.03 : end - 0.03, y, side * z, 0, 0];
      }, side < 0));
    }
    // Ribs where the roof sheets meet.
    for (const x of [6.2, 8.5, 13.6, 16.0]) for (const side of [1, -1] as const) add(parts, M.green, surface(section.length - 1, 3, (r, c) => { const [z, y] = section[r + 1]; return [x + (c - 1) * 0.02, y + (c === 1 ? 0.004 : -0.002), side * z, 0, 0]; }, side < 0));
    for (const side of [1, -1] as const) {
      const [x, z] = FLUE_TOP[side], y = ROOF_TOP_M - 0.19 * z * z;
      add(parts, M.green, rod([x, y - 0.08, z], [x, y + 0.17, z], 0.2, 32, 0.215), rod([x, y + 0.185, z], [x, y + 0.2, z], 0.26, 32), rod([x, y + 0.2, z], [x, y + 0.215, z], 0.255, 32, 0.05));
      add(parts, M.dark, rod([x, y + 0.165, z], [x, y + 0.186, z], 0.19, 32));
    }
    const dome = (x: number, z: number) => {
      const y = ROOF_TOP_M - 0.19 * z * z;
      add(parts, M.green, rod([x, y - 0.03, z], [x, y + 0.045, z], 0.11, 24));
      add(parts, M.white, new THREE.SphereGeometry(0.135, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1).translate(x, y + 0.062, z), rod([x, y + 0.04, z], [x, y + 0.063, z], 0.12, 24, 0.135));
    };
    dome(12.1, 0.42); dome(12.4, -0.25);
    // Two aerials on brackets by the leading pod.
    for (const [x, z] of [[15.7, 0.1], [17.05, 0.12]]) {
      const y = ROOF_TOP_M - 0.19 * z * z;
      add(parts, M.green, box(x - 0.16, x + 0.16, y + 0.06, y + 0.075, z - 0.12, z + 0.12), ...[-0.14, 0.14].map((d) => box(x + d - 0.012, x + d + 0.012, y - 0.02, y + 0.07, z - 0.12, z + 0.12)));
      add(parts, M.white, rod([x, y + 0.075, z], [x, y + 0.2, z], 0.065, 20, 0.04));
    }
  }

  /** The saloon by its plan: seats back to back, three abreast on one side and two on the other, changing over halfway. */
  function saloon(parts: Parts) {
    const [x0, x1] = [2.5, 18.3], HALF = 1.46, FLOOR = 1.07, CEILING = 3.3;
    for (const side of [1, -1] as const) {
      // Faces inwards, so the near wall drops out of its own window.
      const wall = (y0: number, y1: number, from = x0, to = x1) => add(parts, M.wall, surface(2, 2, (r, c) => [c ? to : from, r ? y1 : y0, side * HALF, 0, 0], side > 0));
      wall(FLOOR, GLASS[0] + 0.02); wall(GLASS[1] - 0.02, CEILING);
      const edges = [x0, ...WINDOWS.flat(), x1];
      for (let i = 0; i < edges.length; i += 2) wall(GLASS[0], GLASS[1], edges[i], edges[i + 1]);
      add(parts, M.tubes, box(x0, x1, CEILING - 0.05, CEILING - 0.02, side * 0.42, side * 0.52));
      add(parts, M.shell, box(x0, x1, 2.83, 2.86, side * 1.05, side * HALF));       // luggage rack
      add(parts, M.wall, box(FLUE[side] - 0.32, FLUE[side] + 0.32, FLOOR, CEILING, side * 0.8, side * HALF));
    }
    add(parts, M.ceiling, box(x0, x1, CEILING, CEILING + 0.02, -HALF, HALF));
    add(parts, M.floor, box(x0, x1, FLOOR - 0.03, FLOOR, -HALF, HALF));
    for (const x of [x0, x1]) add(parts, M.wall, box(x - 0.02, x + 0.02, FLOOR, CEILING, -HALF, HALF));
    /** One seat, its back at `x`, facing `way`. */
    const seat = (x: number, z: number, way: Side) => {
      add(parts, M.seat, roundedBack(x + way * 0.045, z, way), box(Math.min(x, x + way * 0.5), Math.max(x, x + way * 0.5), 1.45, 1.56, z - 0.215, z + 0.215));
      add(parts, M.shell, box(x - 0.02, x + 0.02, 1.4, 2.16, z - 0.225, z + 0.225), box(x + way * 0.18, x + way * 0.26, FLOOR, 1.45, z - 0.05, z + 0.05));
    };
    const roundedBack = (x: number, z: number, way: Side) => new THREE.ExtrudeGeometry(roundRect(-0.21, 1.5, 0.21, 2.2, 0.1), { depth: 0.07, bevelEnabled: false, curveSegments: 3 }).rotateY((way * Math.PI) / 2).translate(x - way * 0.035, 0, z);
    const rows = (side: Side, at: number[], abreast: number, singles: [number, Side][]) => {
      for (let i = 0; i < abreast; i++) {
        const z = side * (HALF - 0.25 - i * 0.468);
        for (const x of at) { seat(x + 0.045, z, 1); seat(x - 0.045, z, -1); }
        for (const [x, way] of singles) seat(x, z, way);
      }
    };
    rows(1, [4.156, 5.69, 7.224, 8.77], 2, [[2.6, 1], [10.27, -1]]); rows(1, [12.06, 13.6, 15.16, 16.73], 3, [[18.2, -1]]);
    rows(-1, [4.156, 5.69, 7.224, 8.77, 10.31], 3, [[2.6, 1]]); rows(-1, [13.6, 15.16, 16.73], 2, [[11.7, -1], [18.2, -1]]);
  }

  // ── Bogies: a swan-necked beam hung under each axlebox, two coils on it ──
  const wheelProfile = [[0.09, -0.02], [0.405, 0], [0.455, 0.01], [0.46, 0.1], [0.49, 0.115], [0.49, 0.14], [0.435, 0.145], [0.405, 0.1], [0.16, 0.08], [0.09, 0.12]].map(([r, y]) => new THREE.Vector2(r, y));
  const coil = (x: number, y0: number, y1: number, z: number, r: number) => {
    const turns = 4.5, pts = Array.from({ length: 46 }, (_, i) => { const a = (i / 45) * Math.PI * 2 * turns; return new THREE.Vector3(x + Math.cos(a) * r, y0 + (y1 - y0) * (i / 45), z + Math.sin(a) * r); });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.022, 5);
  };
  const cutout = (pts: Pair[], z0: number, z1: number) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: Math.abs(z1 - z0) - 0.016, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelOffset: -0.008, bevelSegments: 1 }).translate(0, 0, Math.min(z0, z1) + 0.008);
  function bogie(parts: Parts, centre: number) {
    for (const s of [-1, 1] as const) {
      const z = s * 1.12;
      for (const way of [-1, 1] as const) {
        const axle = centre + (way * axleGapM) / 2, R = 0.46;
        const X = (pts: Pair[]) => { const p = pts.map(([a, y]): Pair => [axle + way * a, y]); return way > 0 ? p : p.reverse(); };
        add(parts, M.wheel, new THREE.LatheGeometry(wheelProfile, 48).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(axle, R, s * (gaugeM / 2 + 0.1)));
        add(parts, M.under,
          cutout(X([[-1.04, 0.45], [-0.62, 0.27], [-0.3, 0.18], [0.5, 0.18], [0.52, 0.33], [-0.3, 0.34], [-0.58, 0.41], [-0.92, 0.545], [-1.06, 0.54]]), z - 0.07, z + 0.07),
          cutout(X([[-1.06, 0.62], [-0.98, 0.86], [0.66, 0.84], [0.66, 0.72], [-0.38, 0.72], [-0.75, 0.52]]), z - 0.05, z + 0.05),
          rod([axle, R, z - s * 0.12], [axle, R, z + s * 0.1], 0.165, 28), rod([axle, R, z + s * 0.1], [axle, R, z + s * 0.135], 0.085, 20), rod([axle, R, z + s * 0.135], [axle, R, z + s * 0.15], 0.04, 16),
          coil(axle - way * 0.28, 0.37, 0.67, z, 0.095), coil(axle + way * 0.375, 0.36, 0.62, z, 0.095),
          rod([axle - way * 0.28, 0.33, z], [axle - way * 0.28, 0.375, z], 0.125, 20), rod([axle - way * 0.28, 0.665, z], [axle - way * 0.28, 0.73, z], 0.125, 20),
          rod([axle + way * 0.375, 0.32, z], [axle + way * 0.375, 0.365, z], 0.125, 20), rod([axle + way * 0.79, 0.26, z], [axle + way * 0.79, 0.78, z], 0.035, 12),
          box(axle + way * 0.5 - 0.02, axle + way * 0.8 + 0.02, 0.27, 0.31, z - 0.04, z + 0.04));
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(parts, M.under, rod([axle + Math.cos(a) * 0.135, R + Math.sin(a) * 0.135, z + s * 0.1], [axle + Math.cos(a) * 0.135, R + Math.sin(a) * 0.135, z + s * 0.118], 0.018, 8)); }
        for (const a of [-0.45, -0.14, 0.12, 0.36]) add(parts, M.under, box(axle + way * a - 0.01, axle + way * a + 0.01, 0.2, 0.33, z, z + s * 0.09));
        // The sandbox at the bogie's outer end.
        add(parts, M.casing, cutout(X([[0.18, 0.5], [0.5, 0.43], [0.72, 0.5], [0.74, 0.8], [0.18, 0.8]]), z + s * 0.09, z + s * 0.31));
        add(parts, M.casing, box(Math.min(axle + way * 0.17, axle + way * 0.75), Math.max(axle + way * 0.17, axle + way * 0.75), 0.79, 0.81, z + s * 0.08, z + s * 0.32));
        for (const a of [0.28, 0.63]) add(parts, M.dark, box(axle + way * a - 0.02, axle + way * a + 0.02, 0.7, 0.8, z + s * 0.31, z + s * 0.325));
      }
      // Bolster end and its links, between the two beams.
      add(parts, M.under, box(centre - 0.42, centre + 0.36, 0.4, 0.55, z - 0.09, z + 0.12), box(centre - 0.16, centre + 0.12, 0.55, 0.92, z - 0.08, z + 0.1), rod([centre + 0.42, 0.4, z + s * 0.07], [centre + 0.42, 0.9, z + s * 0.07], 0.05, 14), rod([centre - 0.47, 0.42, z + s * 0.05], [centre - 0.47, 0.88, z + s * 0.05], 0.05, 14),
        rod([centre + 0.3, 0.83, z + s * 0.1], [centre + 0.54, 0.83, z + s * 0.1], 0.065, 14));
    }
    for (const way of [-1, 1]) {
      const axle = centre + (way * axleGapM) / 2;
      add(parts, M.wheel, rod([axle, 0.46, -gaugeM / 2], [axle, 0.46, gaugeM / 2], 0.085, 16)); add(parts, M.under, rod([axle + way * 0.05, 0.47, -0.5], [axle + way * 0.05, 0.47, 0.5], 0.33, 20));
    }
    add(parts, M.under, box(centre - 0.45, centre + 0.45, 0.42, 0.93, -1.0, 1.0));
  }

  function carBody(): Built {
    const parts: Parts = new Map();
    bodySide(parts, 1); bodySide(parts, -1);
    roof(parts); saloon(parts);
    for (const c of [(L - bogieGapM) / 2, (L + bogieGapM) / 2]) bogie(parts, c);
    // Floor frame, and the two power packs behind the skirts.
    add(parts, M.under, box(0.7, L - 0.7, 0.93, 1.04, -1.5, 1.5), box(5.75, 16.55, 0.4, 0.95, -1.2, 1.2));
    for (const s of [-1, 1]) for (const x of [1.3, 1.95, L - 1.95, L - 1.3]) add(parts, M.under, rod([x, 0.89, s * 1.32], [x, 0.89, s * 1.46], 0.035, 10));
    return merge(parts, occlusion);
  }

  /** What hangs on a front, and the pod over it, for the leading end. */
  function frontParts(): Built {
    const parts: Parts = new Map();
    // The lower half of the moulding, cut away behind for the wheels.
    add(parts, M.green, noseLoft({ low: HEM, high: SOLE + 0.002, rows: 26, cols: 97, roundness: NOSE_ROUNDNESS, back: noseBack, front: noseX, half: noseHalf, v: () => 0 }));
    add(parts, M.dark, noseLoft({ low: SEAM - 0.006, high: SEAM + 0.006, rows: 2, cols: 121, roundness: NOSE_ROUNDNESS, back: (y) => noseBack(y) - 0.002, front: (y) => noseX(y) + 0.003, half: (y) => noseHalf(y) + 0.003, v: () => 0 }));
    add(parts, M.dark, box(L - 0.72, L - 0.68, 0.4, 0.95, -1.3, 1.3));

    // Buffers: a moulded housing, a stub, and a wide plate with its inner corner cut off.
    for (const s of [1, -1] as const) {
      add(parts, M.green, new THREE.ExtrudeGeometry(new THREE.Shape(([[-0.3, 1.31], [0.03, 1.3], [0.35, 1.235], [0.37, 1.2], [0.37, 0.92], [0.34, 0.89], [0.02, 0.835], [-0.3, 0.83]] as Pair[]).reverse().map(([x, y]) => new THREE.Vector2(L + x, y))),
        { depth: 0.66, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.03, bevelOffset: -0.022, bevelSegments: 4 }).translate(0, 0, s > 0 ? 0.65 : -1.31));
      add(parts, M.iron, rod([L + 0.36, BUFFER_HEIGHT_M, s], [L + 0.63, BUFFER_HEIGHT_M, s], 0.095, 24), rod([L + 0.37, BUFFER_HEIGHT_M, s], [L + 0.42, BUFFER_HEIGHT_M, s], 0.13, 24));
      const plate = new THREE.Shape(([[0.3, -0.15], [0.3, 0.15], [0.26, 0.195], [-0.05, 0.195], [-0.28, 0.06], [-0.3, 0.02], [-0.3, -0.15], [-0.26, -0.195], [0.26, -0.195]] as Pair[]).map(([a, b]) => new THREE.Vector2(-a * s, b)));
      add(parts, M.buffer, new THREE.ExtrudeGeometry(plate, { depth: 0.018, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelOffset: -0.006, bevelSegments: 2, curveSegments: 8 }).rotateY(Math.PI / 2).translate(L + BUFFER_M - 0.024, BUFFER_HEIGHT_M, s));
      // Lamp bracket on the cheek, and the mirror by the cab window.
      add(parts, M.iron, box(noseSurfaceX(1.5, 1.29) - 0.03, noseSurfaceX(1.5, 1.29) + 0.035, 1.46, 1.54, s * 1.25, s * 1.33), rod([noseSurfaceX(1.5, 1.3), 1.5, s * 1.3], [noseSurfaceX(1.5, 1.3) + 0.07, 1.47, s * 1.37], 0.02));
      add(parts, M.dark, box(L - 0.8, L - 0.75, 2.08, 2.42, s * 1.6, s * 1.71), rod([L - 0.775, 2.46, s * 1.5], [L - 0.775, 2.46, s * 1.66], 0.012), rod([L - 0.775, 2.41, s * 1.655], [L - 0.775, 2.47, s * 1.655], 0.012));

      // Air hoses: red inside, yellow outside.
      for (const [z, tap] of [[0.51, M.yellow], [0.372, M.red]] as const) {
        const x = noseSurfaceX(0.93, z) + 0.02, h = new THREE.CatmullRomCurve3(([[x + 0.03, 0.9, s * z], [x + 0.09, 0.82, s * z], [x + 0.13, 0.66, s * (z - 0.01)], [x + 0.1, 0.5, s * (z - 0.02)], [x - 0.02, 0.42, s * (z - 0.025)]] as Vec[]).map((p) => new THREE.Vector3(...p)));
        add(parts, M.rubber, new THREE.TubeGeometry(h, 26, 0.022, 9));
        add(parts, tap, rod([x - 0.05, 0.93, s * z], [x + 0.045, 0.905, s * z], 0.036, 14), box(x, x + 0.012, 0.94, 1.06, s * (z - 0.05) - 0.011, s * (z - 0.05) + 0.011), rod([x - 0.05, 0.415, s * (z - 0.025)], [x + 0.01, 0.43, s * (z - 0.025)], 0.032, 12));
      }
    }
    // Draw hook, with the screw coupling hanging from it.
    const face = L + 0.02;
    add(parts, M.iron, box(L - 0.1, face + 0.12, 1.07, 1.14, 0.0, 0.05), new THREE.TorusGeometry(0.06, 0.028, 10, 24, Math.PI * 1.35).rotateZ(-0.9).translate(face + 0.16, 1.1, 0.025),
      ...[-0.055, 0.105].map((z) => cutout([[face + 0.12, 1.08], [face + 0.19, 1.08], [face + 0.16, 0.72], [face + 0.09, 0.72]], z - 0.014, z + 0.014)), rod([face + 0.155, 1.09, -0.085], [face + 0.155, 1.09, 0.135], 0.028),
      rod([face + 0.125, 0.74, -0.085], [face + 0.125, 0.74, 0.135], 0.045, 14), rod([face + 0.125, 0.74, 0.025], [face + 0.1, 0.45, 0.025], 0.022), rod([face + 0.13, 0.7, 0.06], [face + 0.15, 0.47, 0.07], 0.011), new THREE.SphereGeometry(0.043, 16, 12).scale(1, 1.3, 1).translate(face + 0.152, 0.44, 0.07));
    // Socket for working in multiple, and the small box beside it.
    {
      const x = noseSurfaceX(1.62, 0);
      add(parts, M.dark, box(x - 0.02, x + 0.012, 1.53, 1.715, -0.092, 0.092));
      add(parts, M.red, box(x, x + 0.05, 1.56, 1.69, -0.062, 0.062), rod([x + 0.05, 1.63, 0], [x + 0.075, 1.63, 0], 0.052, 24), cutout([[x + 0.05, 1.7], [x + 0.095, 1.67], [x + 0.095, 1.62], [x + 0.05, 1.58]], -0.009, 0.009));
      add(parts, M.green, box(x + 0.02, x + 0.05, 1.525, 1.65, 0.068, 0.082), box(x + 0.02, x + 0.05, 1.525, 1.65, -0.082, -0.068), rod([x + 0.045, 1.525, -0.085], [x + 0.045, 1.525, 0.085], 0.009));
      add(parts, M.dark, box(noseSurfaceX(1.525, 0.3) - 0.02, noseSurfaceX(1.525, 0.3) + 0.035, 1.495, 1.555, 0.237, 0.36));
    }
    // One wiper, swept to the Driver's side.
    {
      const p = (y: number, z: number, out = 0.03): Vec => [noseSurfaceX(y, z) + out, y, z], from = p(2.0, -0.24, 0.045);
      add(parts, M.dark, rod(from, p(2.13, -0.62, 0.05), 0.013), rod(p(2.005, -0.29, 0.04), p(2.115, -0.64, 0.04), 0.008), rod(p(2.075, -0.44, 0.022), p(2.235, -1.06, 0.022), 0.011), rod([from[0] - 0.05, 2.0, -0.24], [from[0] + 0.01, 2.0, -0.24], 0.034, 16));
    }

    // The pod: its front edge follows the moulding, in an arc.
    const start = (z: number) => { const t = (z / POD_HALF) ** 2; return L - noseSurfaceX(3.42 + 0.335 * t, z * 0.985); }, N = 64, C = 49;
    const across = (c: number) => { const t = (c / (C - 1)) * 2 - 1; return POD_HALF * Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.5); };
    /** Height of the moulding under a point of the pod. */
    const under = (e: number, z: number) => {
      if (e > 1.72) return 0;
      let [a, b] = [3.3, ROOF_TOP_M - 0.19 * z * z - 0.003];
      for (let i = 0; i < 24; i++) { const y = (a + b) / 2; if (L - noseSurfaceX(y, z) < e) a = y; else b = y; }
      return a;
    };
    const pod = (e: number, z: number, up = 0): Vec => [L - e, Math.max(podY(e, z), under(e, z) + 0.028) + up, z];
    add(parts, M.green, surface(N, C, (r, c) => { const z = across(c), e = start(z) + (POD[1] - start(z)) * (r / (N - 1)) ** 1.25; return [...pod(e, z), 0, 0]; }, true));
    // Its lip, a dark shadow gap where it meets the moulding.
    const lip = (z: number, up: number, out: number): Vec => { const [x, y] = pod(start(z), z); return [x + out, y + up, z]; };
    add(parts, M.green, surface(2, C, (r, c) => [...lip(across(c), r ? 0 : -0.06, r ? 0 : -0.03), 0, 0], true));
    add(parts, M.line, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 31 }, (_, i) => new THREE.Vector3(...lip(((i / 30) * 2 - 1) * 0.8, -0.012, -0.004)))), 90, 0.007, 6));
    for (const e of [2.45, 3.35]) add(parts, M.line, surface(2, C, (r, c) => { const z = across(c); return [...pod(e + r * 0.012, z, 0.003), 0, 0]; }, true));
    // Perforated intake on the sloping front, and a square one at the back.
    add(parts, grille, surface(16, 33, (r, c) => {
      const t = (c / 32) * 2 - 1, z = 0.585 * t, e = 1.38 - 0.46 * Math.sqrt(Math.max(0, 1 - t * t)) * (1 - r / 15);
      return [...pod(e, z, 0.006), z, e * 1.35];
    }, true));
    add(parts, grille, surface(8, 21, (r, c) => { const z = ((c / 20) * 2 - 1) * 0.46, e = 3.86 + 0.42 * (r / 7); return [...pod(e, z, 0.006), z, e]; }, true));
    add(parts, M.line, rod([noseSurfaceX(3.37, 0), 3.37, 0], [noseSurfaceX(3.37, 0) + 0.02, 3.42, 0], 0.012, 8));
    return merge(parts, occlusion);
  }
  const grille = new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTexture(256, 256, (c) => {
    c.fillStyle = "#1d8a31"; c.fillRect(0, 0, 256, 256);
    c.fillStyle = "#0b1d0e";
    for (let i = 0; i <= 4; i++) for (let k = 0; k <= 8; k++) { c.save(); c.translate(i * 64 + (k % 2) * 32, k * 32); c.scale(1, 0.62); c.rotate(Math.PI / 4); c.fillRect(-17, -17, 34, 34); c.restore(); }
  }, true) });
  grille.map!.wrapS = grille.map!.wrapT = THREE.RepeatWrapping;
  grille.map!.repeat.set(7, 7);

  const mask = noseLoft({
    low: SOLE, high: NOSE_HIGH, rows: 150, cols: 185, roundness: NOSE_ROUNDNESS, back: noseBack, front: noseX, half: noseHalf, inset: noseInset, v: (y) => (y - SOLE) / (NOSE_HIGH - SOLE),
  });
  const shared = { body: carBody(), front: frontParts() };

  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LIGHT = { white: glowing(0xfff2dc, 4), red: glowing(0xff120a, 1.7) };
  const halo = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,244,222,0.9)"); g.addColorStop(0.18, "rgba(255,232,196,0.3)"); g.addColorStop(1, "rgba(255,220,170,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const front = (l: Layer, size: number, number = "") => canvasTexture(size, size, (c) => paintFront(c, l, number), l === "colour");
  const finish = front("finish", 1024);
  // Every photograph shows the destination sign blank.
  const sign = standard(0x15191d, 0.1, 0.2);

  function face(number: string, state: "head" | "tail" | null): THREE.Group {
    const g = toGroup(shared.front);
    const moulding = new THREE.Mesh(mask, worn(new THREE.MeshPhysicalMaterial({ map: front("colour", 2048, number), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1, side: THREE.DoubleSide }), 0.3, 0.26, 0.008, 0x4a5534));
    moulding.castShadow = moulding.receiveShadow = true;
    g.add(moulding);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.half * 2 - 0.03, SIGN.high - SIGN.low - 0.02).rotateY(Math.PI / 2), sign);
    board.position.set(noseSurfaceX(3.225, 0) + 0.004, (SIGN.low + SIGN.high) / 2, 0);
    g.add(board);
    if (!state) return g;
    const [z, y, r] = state === "head" ? HEADLAMP : TAIL_LAMP;
    for (const s of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 32).rotateY(Math.PI / 2), state === "head" ? LIGHT.white : LIGHT.red);
      lens.position.set(noseSurfaceX(y, s * z) + 0.014, y, s * z);
      lens.rotation.z = 0.2;
      g.add(lens);
      if (state !== "head") continue;
      const glow = new THREE.Sprite(halo);
      glow.scale.setScalar(0.72);
      glow.position.set(noseSurfaceX(y, s * z) + 0.12, y, s * z);
      g.add(glow);
    }
    return g;
  }

  const NUMBERS = ["0361", "0364", "0360"];                       // photographed in service in 2023 to 2025
  return {
    lengthM: UNIT_M,
    contactWireM: CONTACT_WIRE_M,
    build(index, count) {
      const number = NUMBERS[index % NUMBERS.length], car = toGroup(shared.body);
      const rear = face(number, index === count - 1 ? "tail" : null);
      rear.rotation.y = Math.PI;
      rear.position.x = L;
      car.add(face(number, index === 0 ? "head" : null), rear);
      // Hang the car from the middle of its bogies, which is what the track steers.
      car.position.x = -L / 2;
      return [{ object: new THREE.Group().add(car), behind: UNIT_M / 2, pivot: bogieGapM / 2, lengthM: BODY_M }];
    },
  };
};
