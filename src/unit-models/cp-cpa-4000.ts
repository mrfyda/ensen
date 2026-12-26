// UNIT MODEL — CP CPA 4000, exterior: the six-car Alfa Pendular as refurbished from
// 2017, in metres.
//
// Sourced: car lengths, the gaps between them, bogie spacing, width and heights, as
// written on the dimensioned drawing (trainlogistic.com, eg-4000). Windows, doors and
// grilles along the cars are SCALED off its elevation (±0.05 m), and those of the side it
// does not show are placed off photos of 4003 and 4009.
//
// The nose was MEASURED: four photos (4007 from the side and from ahead, 4004 and 4009
// from ahead) were solved together on the drawing's axle spacing, 23 points of the front
// falling within 6 pixels of 3840 (±0.05 m). The side-on photo then gives the profile, the
// cab door and the bogie. The drawing's 3.653 m comes out as the roof's crown; the hump
// over the cab, which the drawing has no higher, stands 0.19 m above it in every photo.
//
// ESTIMATED: the roof equipment, the skirts' panels past the first cars, the saloons.
// Left out, as no photo shows them clearly: the vehicle numbers, the notices along the
// sill and the yellow maintenance marks.
//
// The bodies lean into curves, up to 8 degrees from 65 km/h (datasheet), while the bogies and
// pantographs stay upright on the track. The height they turn about is ESTIMATED.
//
// Car-local axes: x from the inner end towards the cab, or towards car 1 in the middle
// cars; y up from the rail head; z to the right.

import * as THREE from "three";

import {
  box, canvasTexture, cpMark, flank, lerpTable, merge, pantograph, rod, roundRect, surface, toGroup,
} from "./shapes.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

export const END_M = 27.2, MIDDLE_M = 25, GAP_M = 0.9;
export const UNIT_M = 2 * END_M + 4 * MIDDLE_M + 5 * GAP_M;
export const HALF_WIDTH_M = 2.92 / 2, ROOF_TOP_M = 3.653, ROOF_BOX_TOP_M = 3.957, FOLDED_PANTOGRAPH_M = 4.39;
const TILT = { upToDeg: 8, fromKmh: 65 }, ROLL_M = 1.7;
const ROOF_TOP = ROOF_TOP_M, HUMP_TOP = 3.845, BOGIE_IN = 3, WHEEL_R = 0.42, CONTACT_WIRE_M = 5.5;
export const NOSE_BACK = END_M - 3.23;                       // where the moulded front begins

// Heights of the horizontal breaks in the body side.
const LOW = 0.31, SOLE = 0.96, SILL = 1.1, BAND: Pair = [1.945, 2.665], LIME = 2.745, FLAT = 3.1, CANT = 3.39;
const GLASS: Pair = [2, 2.62], CANT_HALF = 1.3;
const KNOTS: Pair[] = [[SOLE, 1.448], [1.1, HALF_WIDTH_M], [1.47, HALF_WIDTH_M], [1.765, 1.452], [FLAT, 1.345], [CANT, CANT_HALF]];

/** Half-width of the body at a height: two shallow creases, a lean inwards, then the roof's arch. */
function halfWidth(y: number): number {
  if (y <= CANT) return lerpTable(KNOTS, y);
  return CANT_HALF * Math.sqrt(Math.max(0, 1 - Math.min(1, (y - CANT) / (ROOF_TOP - CANT)) ** 1.7));
}
const { onSide, rim } = flank(halfWidth);
const smooth = THREE.MathUtils.smoothstep;

// ── The nose ─────────────────────────────────────────────────────────────

/** Its profile in side view: [height, metres behind the tip]. */
const PROFILE: Pair[] = [
  [0.673, 0.382], [0.684, 0.244], [0.708, 0.127], [0.751, 0.058], [0.808, 0.025], [0.878, 0.012], [0.989, 0], [1.114, 0], [1.17, 0.01], [1.274, 0.042], [1.365, 0.087], [1.462, 0.147], [1.545, 0.207],
  [1.62, 0.264], [1.717, 0.349], [1.814, 0.449], [1.889, 0.533], [1.961, 0.618], [2, 0.674], [2.097, 0.814], [2.205, 0.955], [2.335, 1.109], [2.545, 1.348], [2.602, 1.427], [2.709, 1.568], [2.774, 1.66],
  [2.864, 1.791], [2.97, 1.92], [3.073, 2.052], [3.168, 2.181], [3.247, 2.312], [3.314, 2.44], [3.372, 2.569], [3.428, 2.699], [3.491, 2.89], [3.538, 3.029], [3.575, 3.131], [ROOF_TOP, 3.23],
];
const NOSE_LOW = 0.673, NOSE_HALF: Pair[] = [[NOSE_LOW, 1.2], [0.74, 1.28], [0.83, 1.37], [SOLE, 1.448]];
const ROUND = 4.6;                                    // of its plan at any height
const behind = (y: number) => [-0.03, 0, 0.03].reduce((a, d) => a + lerpTable(PROFILE, y + d), 0) / 3;
const noseHalf = (y: number) => (y < SOLE ? lerpTable(NOSE_HALF, y) : halfWidth(y));
/** Where the nose is at a height, by how far across or how far back. */
const noseX = (y: number, z: number) => NOSE_BACK + (END_M - behind(y) - NOSE_BACK) * (1 - Math.min(1, Math.abs(z) / noseHalf(y)) ** ROUND) ** (1 / ROUND);
const noseZ = (y: number, x: number) => noseHalf(y) * (1 - Math.min(1, Math.max(0, (x - NOSE_BACK) / (END_M - behind(y) - NOSE_BACK))) ** ROUND) ** (1 / ROUND);

/** Rows and columns of the nose, spread evenly along its surface; both also place its paint. */
const spread = (n: number, at: (k: number) => number[]): ((k: number) => number)[] => {
  const pts = Array.from({ length: n + 1 }, (_, i) => at(i / n)), run = [0];
  for (let i = 1; i <= n; i++) run.push(run[i - 1] + Math.hypot(...pts[i].map((v, j) => v - pts[i - 1][j])));
  const table = run.map((d, i): Pair => [d / run[n], i / n]), back = table.map(([d, k]): Pair => [k, d]);
  return [(d) => lerpTable(table, d), (k) => lerpTable(back, k)];
};
const heightOf = (k: number) => NOSE_LOW + (ROOF_TOP - NOSE_LOW) * k;
const [rowAt, rowOf] = spread(600, (k) => [heightOf(k), behind(heightOf(k)) * 0.8, noseHalf(heightOf(k)) * 0.5]);
// The angle runs -1 to 1 from flank to flank; the plan at bonnet height sets the spacing.
const across = (a: number) => Math.sign(a) * Math.sin((Math.abs(a) * Math.PI) / 2) ** (2 / ROUND), forward = (a: number) => Math.cos((Math.abs(a) * Math.PI) / 2) ** (2 / ROUND);
const [colAt, colOf] = spread(1600, (k) => [1.45 * across(2 * k - 1), 2.7 * forward(2 * k - 1)]);
const asAngle = (s: number) => (2 / Math.PI) * Math.asin(Math.min(1, s) ** (ROUND / 2));
/** Texture place of a point seen from the front (across, height) or from a flank (metres behind the tip, height). */
export const fromFront = (z: number, y: number): Pair => [colOf(0.5 + 0.5 * Math.sign(z) * asAngle(Math.abs(z) / noseHalf(y))), rowOf((y - NOSE_LOW) / (ROOF_TOP - NOSE_LOW))];
export const fromSide = (side: Side) => (b: number, y: number): Pair => fromFront(side * noseZ(y, END_M - b), y);

/** An outline in metres as texture places, its edges bent to follow the surface. */
export const bent = (at: (a: number, y: number) => Pair, pts: Pair[]): Pair[] => pts.flatMap(([a, y], i) => {
  const [b, w] = pts[(i + 1) % pts.length];
  return Array.from({ length: 10 }, (_, k) => at(a + ((b - a) * k) / 10, y + ((w - y) * k) / 10));
});
/** A point of the moulding by its texture place, or of its lining `inset` metres within. */
export function onNose(u: number, v: number, inset = 0): Vec {
  const y = heightOf(rowAt(v)), a = 2 * colAt(u) - 1;
  return [NOSE_BACK + (END_M - behind(y) - inset - NOSE_BACK) * forward(a), y - inset * smooth(y, 2.9, 3.4), Math.max(0, noseHalf(y) - inset) * across(a)];
}

const LAMP: Pair[] = [[0.464, 1.599], [0.7, 1.604], [0.86, 1.634], [0.97, 1.689], [1.03, 1.749], [0.97, 1.799], [0.86, 1.831], [0.7, 1.842], [0.505, 1.842]];
export const SCREEN = { frame: [[-1.02, 3.06], [1.02, 3.06], [0.925, 2.176], [-0.925, 2.176]] as Pair[], glass: [[-0.985, 3.031], [0.985, 3.031], [0.9, 2.225], [-0.9, 2.225]] as Pair[] };
/** The dark mask's edge on the right, from its lowest point up to the roof. */
const MASK: Pair[] = [[0, 1.587], [0.46, 1.587], [0.72, 1.591], [0.87, 1.621], [0.96, 1.679], [0.99, 1.789], [0.988, 1.977], [0.99, 2.239], [1.04, 2.657], [1.1, 3.085], [1.116, 3.264], [1.09, 3.469], [1, 3.567], [0.88, 3.616], [0.8, ROOF_TOP]];
/** The side windows' frame and panes, [behind the tip, height]. */
const CAB_FRAME: Pair[] = [[2.75, 3], [2.642, 2.99], [2.524, 2.961], [2.397, 2.912], [2.279, 2.844], [2.152, 2.776], [2.034, 2.688], [1.917, 2.591], [1.76, 2.435], [1.642, 2.279], [1.583, 2.143], [1.603, 2.085], [1.681, 2.114], [1.799, 2.162], [2.034, 2.231], [2.279, 2.289], [2.524, 2.338], [2.652, 2.367], [2.72, 2.425], [2.75, 2.532]];
export const CAB_PANES: Pair[][] = [[[2.661, 2.903], [2.456, 2.844], [2.446, 2.416], [2.612, 2.445], [2.661, 2.503]], [[2.358, 2.844], [2.181, 2.747], [2.034, 2.63], [1.868, 2.494], [1.701, 2.309], [1.662, 2.172], [1.868, 2.221], [2.034, 2.26], [2.358, 2.338]]];
const ARROW_LOW = (b: number) => 2.012 + (b - 1.387) * 0.262;     // the dark flank panel's lower edge

type Layer = "colour" | "finish";
const SILVER = "#a4a8aa", DARK = "#27282d", LIMEY = "#b9dc17";
// Finish: green is roughness and blue is metalness, as three.js samples them.
const FINISH = { paint: "rgb(0,116,97)", dark: "rgb(0,115,10)", matt: "rgb(0,150,20)", glass: "rgb(0,12,60)" };

function paintNose(ctx: CanvasRenderingContext2D, layer: Layer) {
  const { width, height } = ctx.canvas, pick = (colour: string, finish: keyof typeof FINISH) => (layer === "colour" ? colour : FINISH[finish]);
  const fill = (at: Parameters<typeof bent>[0], pts: Pair[], style: string) => {
    ctx.fillStyle = style;
    ctx.beginPath();
    for (const [u, v] of bent(at, pts)) ctx.lineTo(u * width, (1 - v) * height);
    ctx.fill();
  };
  ctx.fillStyle = pick(SILVER, "paint");
  ctx.fillRect(0, 0, width, height);
  // Below: the black that runs along the sill, and up over the bumper.
  fill(fromFront, [[-1.018, 0.888], [-1.005, 0.926], [-0.985, 0.991], [-0.945, 1.039], [-0.87, 1.061], [0.87, 1.061], [0.945, 1.039], [0.985, 0.991], [1.005, 0.926], [1.018, 0.888], [1.0, NOSE_LOW], [-1.0, NOSE_LOW]], pick(DARK, "dark"));
  for (const s of [1, -1] as const) {
    const side = fromSide(s);
    fill(side, [[0.08, 0.87], [0.17, 0.898], [0.37, 0.916], [0.757, 0.942], [2.17, 1.034], [3.23, SILL], [3.23, NOSE_LOW], [0.44, NOSE_LOW], [0.182, 0.776]], pick(DARK, "dark"));
    // The flank panel round the cab window, underlined in green.
    fill(side, [[3.23, ARROW_LOW(3.23) - 0.072], [1.407, 1.947], [1.338, 1.947], [1.255, 2.061], [1.309, 2.085], [1.387, 2.012], [3.23, ARROW_LOW(3.23)]], pick(LIMEY, "paint"));
    fill(side, [[3.23, ARROW_LOW(3.23)], [1.387, 2.012], [1.309, 2.085], [1.446, 2.24], [1.603, 2.396], [1.779, 2.544], [1.995, 2.713], [2.211, 2.866], [2.367, 2.953], [2.514, 3.012], [2.759, 3.058], [3.23, 3.08]], pick(DARK, "dark"));
    fill(side, CAB_FRAME, pick("#26282b", "dark"));
    for (const p of CAB_PANES) fill(side, p, pick("#10171a", "glass"));
  }
  fill(fromFront, [...MASK, ...MASK.map(([z, y]): Pair => [-z, y]).reverse()], pick(DARK, "dark"));
  fill(fromFront, [[-0.5, 1.842], [0.5, 1.842], [0.46, 1.599], [-0.46, 1.599]], pick("#2b2c31", "dark"));
  for (const s of [1, -1]) {
    fill(fromFront, LAMP.map(([z, y]): Pair => [s * z, y]), pick("#1a1c1f", "glass"));
    // Two covers under the wipers.
    fill(fromFront, ([[0.08, 2.139], [0.5, 2.134], [0.56, 2.003], [0.13, 2.008]] as Pair[]).map(([z, y]): Pair => [s * z, y]), pick("#2a2b30", "matt"));
  }
  fill(fromFront, SCREEN.frame, pick("#0b0c0d", "matt"));
  fill(fromFront, SCREEN.glass, pick("#1a2328", "glass"));
  // The roller blind shows behind the top of the glass in most photographs.
  fill(fromFront, [[-0.97, 3.016], [0.97, 3.016], [0.945, 2.8], [-0.945, 2.8]], pick("#5c6765", "glass"));
  for (const y of [3.028, 2.236]) fill(fromFront, [[-0.98 + (3 - y) * 0.1, y], [0.98 - (3 - y) * 0.1, y], [0.98 - (3 - y) * 0.1, y - 0.012], [-0.98 + (3 - y) * 0.1, y - 0.012]], pick("#cfd6d6", "matt"));
  // Upper headlamps behind their own small window.
  fill(fromFront, [[-0.371, 3.496], [0.371, 3.496], [0.321, 3.21], [-0.321, 3.21]], pick("#232529", "matt"));
  fill(fromFront, [[-0.324, 3.48], [0.324, 3.48], [0.262, 3.243], [-0.262, 3.243]], pick("#39444a", "glass"));
}

// ── The sides, car by car ────────────────────────────────────────────────

type Kind = "end" | "second" | "bar" | "fourth";
type Mark = [what: "number" | "logo", from: number];
interface Flank { doors: number[]; windows: Pair[]; grilles?: Pair[]; hatch?: Pair; marks: Mark[] }
const row = (from: number, n: number): Pair[] => Array.from({ length: n }, (_, i) => [from + 2 * i, from + 2 * i + 1.4]);
const FRONT = 24.37, REAR = 0.63, NUMBER_W = 0.7, LOGO_W = 0.68;
/** By kind of car, right side then left; x from the car's inner or rear end. */
const PLAN: Record<Kind, { length: number; sides: [Flank, Flank]; roof: "ribs" | "bar" | "fourth" }> = {
  end: {
    length: END_M, roof: "ribs",
    sides: [
      { doors: [REAR], windows: row(4.79, 8), grilles: [[END_M - 6.355, END_M - 5.8]], marks: [["number", 2.52], ["logo", 3.6]] },
      { doors: [REAR], windows: row(4.79, 8), marks: [["number", 2.52], ["logo", 3.6]] },
    ],
  },
  second: {
    length: MIDDLE_M, roof: "ribs",
    sides: [
      { doors: [REAR, FRONT], windows: row(4.8, 8), grilles: [[21.0, 21.55]], marks: [["number", 2.52], ["logo", 3.6], ["number", 21.8], ["logo", 22.72]] },
      { doors: [REAR, FRONT], windows: row(4.8, 8), marks: [["number", 2.52], ["logo", 3.6], ["number", 21.8], ["logo", 20.72]] },
    ],
  },
  bar: {
    length: MIDDLE_M, roof: "bar",
    sides: [
      { doors: [REAR], windows: [[3.6, 4.2], [4.8, 6.2], [6.8, 8.2], [8.8, 10.2], [10.8, 11.4]], grilles: [[21.0, 21.55]], hatch: [18.4, 19.44], marks: [["logo", 1.62], ["number", 2.62], ["logo", 22.4]] },
      { doors: [REAR], windows: [[3.6, 4.2], [4.8, 6.2], [6.8, 8.2], [8.8, 10.2], [10.8, 11.4], [12.4, 13.8], [14.4, 15.8], [16.4, 17.8]], hatch: [18.4, 19.44], marks: [["logo", 1.62], ["number", 2.62], ["logo", 22.4]] },
    ],
  },
  fourth: {
    length: MIDDLE_M, roof: "fourth",
    sides: [
      { doors: [REAR, FRONT], windows: row(6.8, 7), marks: [["number", 2.52], ["logo", 3.6], ["number", 21.8], ["logo", 20.72]] },
      { doors: [REAR, FRONT], windows: row(6.8, 7), grilles: [[3.48, 4.05]], marks: [["logo", 1.62], ["number", 2.62], ["number", 21.8], ["logo", 20.72]] },
    ],
  },
};
const DOOR: [half: number, low: number, high: number] = [0.52, 0.77, 3.12];
/** Joints and grilles of the skirt, off the first cars' photographs. */
const SKIRT_JOINTS = [6.57, 7.91, 10.02, 11.86, 13.9, 15.6, 17.1, 18.5], SKIRT_GRILLES: Pair[] = [[5.3, 6.4], [6.93, 7.76], [8.29, 9.77], [10.39, 11.59], [12.08, 13.4], [15.8, 16.9]];
const SKIRT: Pair[] = [[SOLE, 1.436], [0.48, 1.375], [0.37, 1.27], [LOW, 1.1]];   // [height, half-width] of its section

/** The operator's mark as the livery grows out of it: [behind the tip, height, corner radius]. */
type Corner = [number, number, number?];
const BADGE: Record<"right" | "left", { dark: Corner[]; lime: Corner[][] }> = {
  right: {
    dark: [[7, 1.945], [5.573, 1.945, 0.06], [5.482, 2.038, 0.05], [5.116, 2.497, 0.05], [4.793, 2.497, 0.14], [4.793, 2.279, 0.14], [5.188, 2.279, 0.1], [5.395, 1.945], [5.222, 1.945], [5.135, 2.09, 0.06], [4.634, 2.09, 0.36], [4.634, 2.665, 0.3], [5.106, 2.665, 0.05], [5.528, 2.286], [5.728, 2.286, 0.12], [5.728, 2.515, 0.12], [5.414, 2.515], [5.289, 2.665], [7, 2.665]],
    lime: [[[7, 2.665], [5.289, 2.665], [5.333, LIME], [7, LIME]], [[5.588, 2.286], [5.528, 2.286], [5.106, 2.665, 0.05], [4.634, 2.665, 0.3], [4.634, 2.475], [4.6, 2.475], [4.685, LIME, 0.3], [5.267, LIME, 0.06], [5.231, 2.665, 0.05]]],
  },
  left: {
    dark: [[6.3, 1.945], [5.241, 1.945], [5.349, 2.263, 0.08], [5.737, 2.263, 0.14], [5.737, 2.5, 0.14], [5.364, 2.5, 0.06], [5.195, 2.089, 0.09], [4.602, 2.089, 0.36], [4.602, 2.665, 0.36], [5.143, 2.665], [5.073, 2.5], [4.761, 2.5, 0.14], [4.761, 2.265, 0.14], [5.078, 2.265, 0.04], [5.287, 2.665, 0.08], [6.3, 2.665]],
    lime: [[[4.602, 2.485], [4.602, 2.665, 0.3], [5.143, 2.665], [5.212, LIME], [4.63, LIME, 0.36], [4.577, 2.485]], [[5.027, 2.265], [5.078, 2.265], [5.287, 2.665, 0.08], [6.3, 2.665], [6.3, LIME], [5.26, LIME, 0.1]]],
  },
};
/** An outline with its corners turned. */
function soft(corners: Corner[]): THREE.Shape {
  const s = new THREE.Shape(), v = corners.map(([x, y]) => new THREE.Vector2(x, y)), n = v.length;
  v.forEach((p, i) => {
    const r = corners[i][2] ?? 0, a = v[(i + n - 1) % n].clone().sub(p), b = v[(i + 1) % n].clone().sub(p);
    const from = a.setLength(Math.min(r, a.length() * 0.5)).add(p), to = b.setLength(Math.min(r, b.length() * 0.5)).add(p);
    if (i) s.lineTo(from.x, from.y); else s.moveTo(from.x, from.y);
    if (r) s.quadraticCurveTo(p.x, p.y, to.x, to.y);
  });
  s.closePath();
  return s;
}
/** The same outline measured from the inner end, wound for `flank`. */
const fromTip = (corners: Corner[]) => {
  const pts = corners.map(([b, y, r]): Corner => [END_M - b, y, r]);
  const area = pts.reduce((a, [x, y], i) => { const [u, w] = pts[(i + 1) % pts.length]; return a + x * w - u * y; }, 0);
  return soft(area > 0 ? pts : pts.reverse());
};

/** Everything lettered, on one sheet: [x, y, width, height] in its 2048 x 1024 pixels. */
const SHEET = {
  1: [0, 0, 256, 300], 2: [256, 0, 256, 300], 3: [512, 0, 256, 300], 4: [768, 0, 256, 300], 5: [1024, 0, 256, 300], 6: [1280, 0, 256, 300],
  conforto: [0, 320, 400, 360], turistica: [420, 320, 400, 360], nameLeft: [0, 720, 1100, 110], nameRight: [0, 850, 1100, 110], sticker: [860, 320, 340, 250], door1: [1240, 320, 130, 210], door2: [1400, 320, 130, 210],
  4001: [1560, 0, 460, 130], 4002: [1560, 150, 460, 130], front: [1560, 320, 480, 270],
} as const;
type Cell = keyof typeof SHEET;

function paintSheet(ctx: CanvasRenderingContext2D) {
  const text = (cell: Cell, t: string, size: number, colour: string, font = "700", squeeze = 1) => {
    const [x, y, w, h] = SHEET[cell];
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(squeeze, 1);
    ctx.fillStyle = colour; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.font = `${font} ${size}px "DIN Condensed", "Bahnschrift Condensed", "Arial Narrow", Helvetica, sans-serif`;
    const m = ctx.measureText(t);
    ctx.fillText(t, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    ctx.restore();
  };
  for (const n of [1, 2, 3, 4, 5, 6] as const) text(n, String(n), 400, SILVER, "700", 1.12);
  for (const [cell, word] of [["conforto", "CONFORTO"], ["turistica", "TURISTICA"]] as const) {
    const [x, y, w] = SHEET[cell];
    ctx.save(); ctx.translate(x, y); cpMark(ctx, w / 2, 120, w * 0.9); ctx.restore();
    ctx.fillStyle = "#e9ebea"; ctx.textAlign = "center"; ctx.font = "700 62px Helvetica, Arial, sans-serif";
    ctx.fillText(word, x + w / 2, y + 340, w * 0.94);
  }
  for (const [cell, flagFirst] of [["nameLeft", true], ["nameRight", false]] as const) {
    const [x, y, w, h] = SHEET[cell], f = flagFirst ? x + 10 : x + w - 170;
    // The flag's two colours, cut on the slant.
    for (const [colour, a, b, lean] of [["#5f9a4a", 0, 62, 26], ["#cf2f3a", 70, 134, 26]] as const) {
      ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(f + a + (a ? lean : 14), y + 14); ctx.lineTo(f + b + lean, y + 14); ctx.lineTo(f + b, y + h - 14); ctx.lineTo(f + a + (a ? 0 : 14), y + h - 14);
      if (!a) ctx.quadraticCurveTo(f - 6, y + h / 2, f + 14, y + 14);
      ctx.fill();
    }
    ctx.fillStyle = "#26272b"; ctx.textAlign = flagFirst ? "left" : "right"; ctx.textBaseline = "middle"; ctx.font = '500 104px "DIN Condensed", "Bahnschrift Condensed", "Arial Narrow", Helvetica, sans-serif';
    ctx.fillText("COMBOIOS DE PORTUGAL", flagFirst ? f + 200 : f - 40, y + h / 2 + 6, w - 230);
  }
  {
    const [x, y, w, h] = SHEET.sticker;
    ctx.fillStyle = LIMEY; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#2b2d20"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "600 44px Helvetica, Arial, sans-serif";
    ["Passagem", "interdita a pessoal", "não autorizado"].forEach((t, i) => ctx.fillText(t, x + w / 2, y + 66 + i * 58, w * 0.9));
  }
  text("door1", "1", 260, "#26272b"); text("door2", "2", 260, "#26272b");
  for (const n of [4001, 4002] as const) text(n, String(n), 150, "#d9dcdd", "italic 600", 1.25);
  ctx.save(); ctx.translate(SHEET.front[0], SHEET.front[1]); cpMark(ctx, 240, 135, 460); ctx.restore();
}

/** Where a car gets dirty, painted in metres from the skirt to the roof; green marks panel joints. */
function paintSoiling(ctx: CanvasRenderingContext2D, kind: Kind) {
  const { length, sides } = PLAN[kind], { width, height } = ctx.canvas;
  ctx.fillStyle = "rgb(16,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / length, 0, 0, height / (HUMP_TOP - 0.2), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => HUMP_TOP - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, length, 0.2, 1.15, 0.75);
  fade(0, length, HUMP_TOP, 3.3, 0.3);
  for (let i = 0; i < 200; i++) fade(rnd(0, length), rnd(0.01, 0.05), CANT, rnd(1.8, 3.1), rnd(0.03, 0.13));
  for (let i = 0; i < 140; i++) fade(rnd(0, length), rnd(0.04, 0.5), 0.2, rnd(0.7, 1.4), rnd(0.08, 0.3));
  for (const [a, b] of sides[0].windows) for (const x of [a, b]) fade(x - 0.03, 0.06, 1.93, rnd(1.2, 1.6), 0.16);
  for (const b of [BOGIE_IN, BOGIE_IN + 19]) for (let i = 0; i < 36; i++) fade(b + rnd(-2.2, 2.2), rnd(0.05, 0.5), 0.6, rnd(1.0, 1.7), rnd(0.08, 0.26));
  ctx.fillStyle = "rgba(0,255,0,0.45)";
  for (const y of [1.47, 1.765]) ctx.fillRect(0, Y(y), kind === "end" ? NOSE_BACK : length, 0.006);
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (Math.abs(z) > 1.3 || y > SOLE) return 0.7 + 0.3 * smooth(y, 0.3, 1.4);
  return (0.24 + 0.76 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

const wheelProfile = (r: number) => [
  [0.09, -0.02], [r - 0.06, 0], [r - 0.01, 0.01], [r, 0.1], [r + 0.03, 0.115], [r + 0.03, 0.14], [r - 0.03, 0.145], [r - 0.06, 0.1], [0.16, 0.08], [0.09, 0.12],
].map(([a, b]) => new THREE.Vector2(a, b));
const coil = (x: number, y0: number, y1: number, z: number, r: number, wire: number, turns: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: turns * 10 + 1 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  return new THREE.Vector3(x + Math.cos(a) * r, y0 + ((y1 - y0) * i) / (turns * 10), z + Math.sin(a) * r);
})), turns * 14, wire, 6);
const sheds = (x: number, y0: number, y1: number, z: number, r: number, n: number) => {
  const pts = [new THREE.Vector2(r * 0.45, 0)];
  for (let i = 0; i < n; i++) { const y = ((y1 - y0) * (i + 0.5)) / n, d = (y1 - y0) / n; pts.push(new THREE.Vector2(r * 0.5, y - d * 0.3), new THREE.Vector2(r, y), new THREE.Vector2(r * 0.5, y + d * 0.18)); }
  pts.push(new THREE.Vector2(r * 0.4, y1 - y0));
  return new THREE.LatheGeometry(pts, 18).translate(x, y0, z);
};

export default (P: TrainProfile): UnitModel => {
  if (!P.bogie || !P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads bogie and spec.gaugeMm, which the profile does not carry`);
  const { axleGapM, bogieGapM } = P.bogie, gaugeM = P.spec.gaugeMm / 1000;
  /** One of something for each kind of car. */
  const perKind = <T>(make: (k: Kind) => T): Record<Kind, T> => ({ end: make("end"), second: make("second"), bar: make("bar"), fourth: make("fourth") });

  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const soiled = perKind((k) => ({ soiling: canvasTexture(2048, 512, (c) => paintSoiling(c, k), false), lengthM: PLAN[k].length, low: 0.2, high: HUMP_TOP }));
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x5b4b3b, kind: Kind = "end") => weather(m, { ...soiled[kind], grime, dust, wave, dirt });
  const both = { side: THREE.DoubleSide }, shaded = { vertexColors: true };
  const lit = (color: number) => new THREE.MeshBasicMaterial({ color });
  const sheet = canvasTexture(2048, 1024, paintSheet, true);
  const M = {
    silver: perKind((k) => worn(standard(SILVER, 0.5, 0.38), 0.3, 0.22, 0.012, 0x6a6058, k)),
    // A film, duller than the paint: without that a low sun bleaches the whole band.
    dark: worn(new THREE.MeshPhysicalMaterial({ color: 0x27282d, roughness: 0.6, specularIntensity: 0.35, ...both }), 0.16, 0.12, 0, 0x3f3a35),
    lime: worn(standard(LIMEY, 0.45, 0, both), 0.15, 0.15),
    letters: new THREE.MeshStandardMaterial({ map: sheet, transparent: true, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -1 }),
    roof: worn(standard(0x35363a, 0.62, 0.1, { ...shaded, ...both }), 0.35, 0.5, 0.02, 0x4a4238),
    skirt: worn(standard(0x3a3b40, 0.55, 0.2, { ...shaded, ...both }), 0.55, 0.4, 0.03, 0x4c4239),
    grille: worn(standard(0x37342f, 0.85, 0.1, both), 0.95, 0.6, 0, 0x7d6a56),
    frame: worn(standard(0x232427, 0.5, 0.2, both), 0.4, 0.4),
    rubber: standard(0x101113, 0.85, 0, both),
    seam: standard(0x0c0c0e, 0.9, 0, both),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x062a2a, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.78, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    under: worn(standard(0x3f3c39, 0.8, 0.2, shaded), 0.75, 0.5, 0, 0x57493c),
    wheel: worn(standard(0x59524d, 0.55, 0.5, shaded), 0.55, 0.4, 0, 0x4f4137),
    steel: worn(standard(0xb4b6b8, 0.28, 0.9), 0.3, 0.2),
    black: standard(0x141517, 0.32, 0.1),
    dark2: standard(0x0b0b0c, 0.95, 0, both),
    pan: standard(0x3c3e41, 0.5, 0.6), insulator: standard(0x4a2a20, 0.3), blue: standard(0x3f5878, 0.35), bus: standard(0x9c2f28, 0.4),
    wall: lit(0x57686a), ceiling: new THREE.MeshBasicMaterial({ color: 0x667877, ...both }), floor: lit(0x23292d), seat: standard(0x3b4450, 0.95, 0, { emissive: 0x2a343c, emissiveIntensity: 0.4 }),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf2fbff).multiplyScalar(1.6) }),
  };
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };

  /** A stretch of the side between two heights, bent at its creases. */
  function strip(parts: Parts, m: THREE.Material, side: Side, x0: number, x1: number, y0: number, y1: number, proud = 0, at: (y: number) => number = halfWidth) {
    const ys = [y0, ...KNOTS.map(([y]) => y).filter((y) => y > y0 + 1e-6 && y < y1 - 1e-6), y1];
    // Each facet has its own normals, or the creases shade as curves.
    for (let i = 1; i < ys.length; i++) add(parts, m, surface(2, 2, (r, c) => { const y = ys[i - 1 + r], x = c ? x1 : x0; return [x, y, side * (at(y) + proud), x, y]; }, side < 0));
  }
  /** The same, leaving out what the doors take. */
  function between(parts: Parts, m: THREE.Material, side: Side, [from, to]: Pair, cuts: Pair[], y0: number, y1: number) {
    let x = from;
    for (const [a, b] of [...cuts].sort((p, q) => p[0] - q[0])) { if (a > x) strip(parts, m, side, x, a, y0, y1); x = Math.max(x, b); }
    if (to > x) strip(parts, m, side, x, to, y0, y1);
  }
  const ring = (outer: THREE.Shape, inner: THREE.Shape) => { outer.holes.push(inner); return outer; };

  function glaze(parts: Parts, side: Side, [x0, x1]: Pair, [y0, y1]: Pair, r: number, depth = 0) {
    const hole = roundRect(x0, y0, x1, y1, r);
    add(parts, M.rubber, onSide(ring(roundRect(x0 - 0.035, y0 - 0.035, x1 + 0.035, y1 + 0.035, r + 0.035), hole), side, 0.005 - depth), rim(hole, side, 0.005 - depth, -0.03 - depth));
    add(parts, M.glass, onSide(hole, side, -0.012 - depth));
    return hole;
  }
  function louvred(parts: Parts, side: Side, [x0, x1]: Pair) {
    const hole = roundRect(x0, GLASS[0], x1, GLASS[1] + 0.02, 0.12), mid = (GLASS[0] + GLASS[1]) / 2;
    add(parts, M.frame, onSide(ring(roundRect(x0 - 0.03, GLASS[0] - 0.03, x1 + 0.03, GLASS[1] + 0.05, 0.15), hole), side, 0.012), rim(hole, side, 0.012, -0.03));
    add(parts, M.grille, onSide(hole, side, -0.028));
    for (let x = x0 + 0.03; x < x1 - 0.03; x += 0.045) {
      const short = Math.min(x - x0, x1 - x) < 0.09 ? 0.06 : 0.01;
      strip(parts, M.grille, side, x, x + 0.022, GLASS[0] + short, GLASS[1] - short, -0.008);
    }
    strip(parts, M.frame, side, x0 + 0.01, x1 - 0.01, mid - 0.012, mid + 0.012, -0.002);
  }
  function entrance(parts: Parts, side: Side, at: number) {
    const [half, low, high] = DOOR, [a, b] = [at - half, at + half];
    strip(parts, M.dark, side, a, b, low, high, -0.02);
    for (const [x0, x1, y0, y1] of [[a + 0.03, a + 0.085, low + 0.04, high - 0.04], [b - 0.085, b - 0.03, low + 0.04, high - 0.04], [a + 0.03, b - 0.03, high - 0.095, high - 0.04], [a + 0.03, b - 0.03, low + 0.04, low + 0.095]]) strip(parts, M.lime, side, x0, x1, y0, y1, -0.014);
    for (const [x0, x1, y0, y1] of [[a - 0.012, a + 0.01, low, high], [b - 0.01, b + 0.012, low, high], [a, b, high - 0.01, high + 0.012]]) strip(parts, M.seam, side, x0, x1, y0, y1, 0.002);
    const pane = roundRect(at - 0.25, 2.02, at + 0.25, 2.65, 0.16);
    add(parts, M.rubber, onSide(ring(roundRect(at - 0.275, 1.995, at + 0.275, 2.675, 0.18), pane), side, -0.012));
    // Seen from outside these panes are as good as opaque, so nothing is modelled behind them.
    add(parts, M.black, onSide(pane, side, -0.016), onSide(roundRect(at - 0.25, 1.5, at + 0.25, 1.82, 0.02), side, -0.013));
    const z = side * HALF_WIDTH_M;
    add(parts, M.skirt, box(a + 0.02, b - 0.02, 0.42, 0.7, z - side * 0.3, z - side * 0.05));
    add(parts, M.steel, box(a, b, low - 0.03, low, z - side * 0.06, z + side * 0.015));
  }

  function bodySide(parts: Parts, kind: Kind, side: Side) {
    const { length, sides } = PLAN[kind], plan = sides[side > 0 ? 0 : 1], paint = M.silver[kind], end = kind === "end";
    const span: Pair = [0, end ? NOSE_BACK : length], doors = plan.doors.map((d): Pair => [d - DOOR[0], d + DOOR[0]]);
    // The dark band stops short of the cab, where the mark grows out of it.
    const bandTo = end ? END_M - (side > 0 ? 7 : 6.3) : length;
    between(parts, M.dark, side, span, doors, SOLE, SILL);
    between(parts, paint, side, span, doors, SILL, BAND[0]);
    between(parts, M.lime, side, [0, bandTo], doors, BAND[1], LIME);
    between(parts, paint, side, span, doors, LIME, DOOR[2]);
    strip(parts, paint, side, ...span, DOOR[2], CANT);

    // The band in one piece between the doors, with its windows cut out.
    const [b0, b1] = [doors[0][1], doors.length > 1 ? doors[1][0] : bandTo], band = new THREE.Shape().moveTo(b0, BAND[0]).lineTo(b1, BAND[0]).lineTo(b1, BAND[1]).lineTo(b0, BAND[1]);
    for (const w of plan.windows) band.holes.push(glaze(parts, side, w, GLASS, 0.17));
    for (const g of plan.grilles ?? []) if (g[1] < b1) { band.holes.push(roundRect(g[0], GLASS[0], g[1], GLASS[1] + 0.02, 0.12)); louvred(parts, side, g); }
    add(parts, M.dark, onSide(band, side, 0));
    if (doors.length === 1 && !end) strip(parts, M.dark, side, b1, length, ...BAND);
    strip(parts, M.dark, side, 0, doors[0][0], ...BAND);
    if (doors.length > 1) strip(parts, M.dark, side, doors[1][1], length, ...BAND);
    for (const d of plan.doors) entrance(parts, side, d);
    if (plan.hatch) {
      const [a, b] = plan.hatch, slot = ring(roundRect(a, 1.24, b, 2.65, 0.1), roundRect(a + 0.012, 1.252, b - 0.012, 2.638, 0.09));
      add(parts, M.seam, onSide(slot, side, 0.004));
    }
    // The rain gutter, and the roof up to its crown.
    strip(parts, M.seam, side, ...span, CANT, CANT + 0.014, 0.004);
    add(parts, paint, surface(5, 2, (r, c) => { const y = CANT + 0.01 + 0.11 * (r / 4), x = span[c]; return [x, y, side * halfWidth(y), x, y]; }, side < 0));
    add(parts, M.roof, surface(16, 2, (r, c) => { const y = CANT + 0.12 + (ROOF_TOP - CANT - 0.12) * Math.sin((Math.PI / 2) * (r / 15)), x = span[c]; return [x, y, side * halfWidth(y), x, y]; }, side < 0));
    if (end) cabSide(parts, side);
  }

  /** Between the last window and the moulded nose: the mark, the cab door and the flank panel. */
  function cabSide(parts: Parts, side: Side) {
    const paint = M.silver.end, badge = BADGE[side > 0 ? "right" : "left"], from = END_M - (side > 0 ? 7 : 6.3), X = (b: number) => END_M - b;
    const wall = new THREE.Shape().moveTo(from, BAND[0]).lineTo(NOSE_BACK, BAND[0]).lineTo(NOSE_BACK, LIME).lineTo(from, LIME), dark = fromTip(badge.dark);
    if (side > 0) for (const [a, b] of PLAN.end.sides[0].grilles ?? []) {
      for (const it of [wall, dark]) it.holes.push(roundRect(a, GLASS[0], b, GLASS[1] + 0.02, 0.12));
      louvred(parts, side, [a, b]);
    }
    add(parts, paint, onSide(wall, side, 0));
    add(parts, M.dark, onSide(dark, side, 0.004));
    for (const l of badge.lime) add(parts, M.lime, onSide(fromTip(l), side, 0.004));
    // The flank panel, its green edge folded down behind the door.
    add(parts, M.dark, onSide(fromTip([[3.23, ARROW_LOW(3.23)], [4.27, ARROW_LOW(4.27), 0.12], [4.35, 2.82], [4.48, 3.09], [3.23, 3.08]]), side, 0.004));
    add(parts, M.lime, onSide(fromTip([[3.23, ARROW_LOW(3.23) - 0.072], [4.32, ARROW_LOW(4.32) - 0.075, 0.14], [4.42, 2.81], [4.54, 3.095], [4.48, 3.09], [4.35, 2.82], [4.27, ARROW_LOW(4.27), 0.12], [3.23, ARROW_LOW(3.23)]]), side, 0.004));
    // The door leaf, and the frame it shares with the handrails' recesses.
    const outline = (b0: number, b1: number, y0: number, y1: number, r: number, w: number) => add(parts, M.seam, ...segments(X(b0), X(b1), y0, y1, r, w).map((s) => onSide(s, side, 0.007)));
    outline(4.07, 3.53, 1.22, 2.96, 0.1, 0.014);
    outline(4.21, 3.4, 1.19, 2.995, 0.03, 0.006);
    for (const b of [4.153, 3.457]) {
      const z = side * (halfWidth(1.8) + 0.005), top = side * (halfWidth(2.45) + 0.012), foot = side * (halfWidth(1.24) + 0.012);
      strip(parts, M.seam, side, X(b) - 0.035, X(b) + 0.035, 1.2, 2.515, 0.006);
      add(parts, M.steel, rod([X(b), 1.23, foot], [X(b), 1.77, z + side * 0.012], 0.017, 12), rod([X(b), 1.77, z + side * 0.012], [X(b), 2.485, top], 0.017, 12));
    }
    const handle = side > 0 ? 3.95 : 3.92;
    add(parts, M.steel, onSide(soft([[X(handle) - 0.1, 1.485, 0.05], [X(handle) + 0.1, 1.485, 0.07], [X(handle) + 0.1, 1.76, 0.07], [X(handle) - 0.1, 1.76, 0.05]]), side, 0.008));
    add(parts, M.black, onSide(roundRect(X(handle) - 0.07, 1.515, X(handle) + 0.06, 1.73, 0.03), side, 0.011));
    strip(parts, M.frame, side, X(4.31), X(3.29), 3.07, 3.098, 0.03);
  }
  /** A rounded outline as a thin frame, in two halves that meet at the crease. */
  function segments(x0: number, x1: number, y0: number, y1: number, r: number, w: number): THREE.Shape[] {
    const bend = 1.765, [a, b] = [x0 + w, x1 - w];
    return [
      soft([[x0, bend], [x0, y0, r], [x1, y0, r], [x1, bend], [b, bend], [b, y0 + w, r], [a, y0 + w, r], [a, bend]]),
      soft([[x1, bend], [x1, y1, r], [x0, y1, r], [x0, bend], [a, bend], [a, y1 - w, r], [b, y1 - w, r], [b, bend]]),
    ];
  }

  /** The panelled skirt between the bogies, hiding what hangs under the floor. */
  function skirts(parts: Parts, side: Side) {
    const [from, to] = [BOGIE_IN + 1.86, BOGIE_IN + bogieGapM - 1.86], at = (y: number) => lerpTable([...SKIRT].reverse(), y), splay = (y: number) => ((SOLE - y) / (SOLE - LOW)) * 0.2;
    for (let i = 1; i < SKIRT.length; i++) {
      const ys = [SKIRT[i][0], SKIRT[i - 1][0]];
      add(parts, M.skirt, surface(2, 25, (r, c) => { const y = ys[r], x = from + splay(y) + (to - from - 2 * splay(y)) * (c / 24); return [x, y, side * at(y), x, y]; }, side < 0));
    }
    const patch = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, proud: number) => add(parts, m, surface(2, 2, (r, c) => { const y = r ? y1 : y0; return [c ? x1 : x0, y, side * (at(y) + proud), 0, 0]; }, side < 0));
    for (const x of SKIRT_JOINTS) patch(M.seam, x - 0.006, x + 0.006, 0.48, SOLE, 0.003);
    for (const [a, b] of SKIRT_GRILLES) {
      patch(M.grille, a, b, 0.53, 0.88, 0.004);
      for (let x = a + 0.03; x < b - 0.02; x += 0.06) patch(M.skirt, x, x + 0.026, 0.54, 0.87, 0.014);
    }
    for (const x of [...SKIRT_JOINTS, from + 0.35, to - 0.35]) patch(M.steel, x + 0.1, x + 0.17, 0.905, 0.925, 0.01);
    if (side > 0) {
      add(parts, M.skirt, box(from + 0.2, to - 0.2, LOW, LOW + 0.01, -1.1, 1.1));
      for (const [x, lean] of [[from, 0.2], [to, -0.2]]) add(parts, M.skirt, surface(SKIRT.length, 2, (r, c) => { const [y, z] = SKIRT[r]; return [x + (lean * (SOLE - y)) / (SOLE - LOW), y, (c ? 1 : -1) * z, 0, 0]; }));
    }
  }

  /** Seats, lights and walls behind the glass. */
  function saloon(parts: Parts, x0: number, x1: number) {
    const HALF = 1.3, FLOOR = 1.25, TOP = 3.28, clear = (y: number) => Math.min(HALF, halfWidth(y) - 0.06);
    for (const side of [1, -1] as const) {
      const wall = (lo: number, hi: number) => add(parts, M.wall, surface(3, 2, (r, c) => { const y = lo + (hi - lo) * (r / 2); return [c ? x1 : x0, y, side * clear(y), 0, 0]; }, side > 0));
      wall(FLOOR, GLASS[0] - 0.02); wall(GLASS[1] + 0.03, TOP);
      add(parts, M.tubes, box(x0, x1, TOP - 0.1, TOP - 0.06, side * 0.5, side * 0.58));
      add(parts, M.wall, box(x0, x1, 2.78, 2.82, side * 0.72, side * 1.22));
    }
    add(parts, M.ceiling, box(x0, x1, TOP, TOP + 0.02, -clear(TOP), clear(TOP)));
    add(parts, M.floor, box(x0, x1, FLOOR - 0.03, FLOOR, -HALF, HALF));
    for (const x of [x0, x1]) add(parts, M.ceiling, surface(3, 2, (r, c) => { const y = FLOOR + (TOP - FLOOR) * (r / 2); return [x, y, (c ? 1 : -1) * clear(y), 0, 0]; }));
    for (let x = x0 + 0.6; x < x1 - 0.6; x += 1) for (const z of [-1.0, 0.52, 1.02]) add(parts, M.seat, box(x, x + 0.12, FLOOR + 0.42, FLOOR + 1.18, z - 0.23, z + 0.23), box(x, x + 0.48, FLOOR + 0.36, FLOOR + 0.48, z - 0.23, z + 0.23));
  }

  /** The bogie as photographed under 4007: coil springs under a bolster beam, a long yaw damper, and a swan-necked frame. */
  function running(parts: Parts, body: Parts, centre: number, out: Side) {
    const half = axleGapM / 2, track = gaugeM / 2 + 0.1;
    for (const s of [-1, 1] as const) {
      const outline: Pair[] = [[0, 0.09], [0.86, 0.09], [1.0, 0.2], [1.16, 0.45], [1.86, 0.5], [1.86, 0.72], [1.02, 0.72], [0.84, 0.65], [0.68, 0.4], [0.5, 0.32], [0, 0.31]];
      const frame = new THREE.Shape([...outline, ...outline.slice(1, -1).reverse().map(([x, y]): Pair => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
      const z = s * 1.12, at = (dx: number, y: number, dz: number): Vec => [centre + dx, y, z + s * dz];
      add(parts, M.under, new THREE.ExtrudeGeometry(frame, { depth: 0.12, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).translate(centre, 0, z - 0.06),
        box(centre - 0.64, centre + 0.64, 0.78, 0.88, s * 1.02, s * 1.32), box(centre - 0.3, centre + 0.3, 0.88, SOLE, s * 1.0, s * 1.3),
        rod(at(0, 0.15, 0.12), at(0, 0.78, 0.12), 0.048, 14), box(centre - 0.12, centre + 0.12, 0.12, 0.18, s * 1.15, s * 1.28));
      for (const dx of [-0.28, 0.26]) add(parts, M.under, coil(centre + dx, 0.32, 0.78, z - s * 0.02, 0.135, 0.024, 5));
      // The yaw damper slopes from a bracket on the body to the frame.
      add(parts, M.under, rod(at(-out * 0.6, 0.57, 0.24), at(-out * 0.05, 0.5, 0.24), 0.065, 16), rod(at(-out * 0.05, 0.5, 0.24), at(out * 0.42, 0.44, 0.24), 0.05, 16), rod(at(out * 0.42, 0.44, 0.24), at(out * 0.62, 0.41, 0.24), 0.03, 10),
        box(centre + out * 0.35 - 0.07, centre + out * 0.35 + 0.07, 0.42, 0.62, s * 1.38, s * 1.44), box(centre - out * 0.6 - 0.09, centre - out * 0.6 + 0.09, 0.52, 0.76, s * 1.22, s * 1.4),
        new THREE.CylinderGeometry(0.1, 0.1, 0.05, 20).rotateX(Math.PI / 2).translate(centre + out * 0.56, 0.18, s * 1.3), box(centre + out * 0.56 - 0.07, centre + out * 0.56 + 0.07, 0.18, 0.44, s * 1.27, s * 1.32),
        new THREE.CylinderGeometry(0.115, 0.115, 0.08, 8).rotateX(Math.PI / 2).translate(centre - out * 0.8, 0.18, s * 1.24));
      for (const e of [-1, 1]) {
        const dx = e * half;
        add(parts, M.wheel, new THREE.LatheGeometry(wheelProfile(WHEEL_R), 48).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(centre + dx, WHEEL_R, s * track));
        add(parts, M.under, rod(at(dx, WHEEL_R, -0.08), at(dx, WHEEL_R, 0.16), 0.12, 20), rod(at(dx, WHEEL_R, 0.16), at(dx, WHEEL_R, 0.2), 0.08, 20),
          coil(centre + dx - 0.25, 0.26, 0.5, z, 0.085, 0.02, 4), coil(centre + dx + 0.25, 0.26, 0.5, z, 0.085, 0.02, 4), box(centre + dx - 0.36, centre + dx + 0.36, 0.2, 0.27, z - 0.08, z + 0.08),
          rod(at(dx - e * 0.36, 0.26, 0.12), at(dx - e * 0.36, 0.66, 0.12), 0.034, 12), new THREE.CylinderGeometry(0.075, 0.075, 0.09, 20).rotateX(Math.PI / 2).translate(centre + dx - e * 0.2, 0.18, z + s * 0.1));
      }
      // Two covers on the sill stand over the bolster.
      for (const dx of [-0.75, 0.55]) add(body, M.dark, box(centre + dx - 0.25, centre + dx + 0.25, 0.92, 1.08, s * 1.42, s * 1.482));
    }
    for (const e of [-1, 1]) add(parts, M.wheel, rod([centre + e * half, WHEEL_R, -track], [centre + e * half, WHEEL_R, track], 0.085, 16));
    add(parts, M.under, box(centre - 0.4, centre + 0.4, 0.3, 0.7, -1.05, 1.05));
    add(body, M.under, box(centre - 1.85, centre + 1.85, 0.91, SOLE + 0.01, -1.42, 1.42));
    add(body, M.dark2, box(centre - 1.8, centre + 1.8, 0.83, 0.91, -0.9, 0.9));
  }

  /** A body end: a black collar with the gangway's sheets reaching half way to the next car. */
  function inner(parts: Parts, plane: number, out: Side) {
    const half = GAP_M / 2, collar = 0.3;
    add(parts, M.dark2, surface(24, 2, (r, c) => { const y = SOLE + (ROOF_TOP - 0.004 - SOLE) * (r / 23); return [plane, y, (c ? 1 : -1) * halfWidth(y), 0, 0]; }));
    for (const s of [1, -1] as const) {
      const wrap = (m: THREE.Material, a: number, b: number, inA: number, inB: number, top: number) => add(parts, m, surface(26, 2, (r, c) => {
        const y = 0.62 + (top - 0.62) * Math.sin((Math.PI / 2) * (r / 25)), w = Math.max(0, halfWidth(Math.max(SOLE, y)) - (c ? inB : inA));
        return [plane + out * (c ? b : a), y, s * w, 0, y];
      }, s * out < 0));
      wrap(M.frame, 0, collar, 0.012, 0.09, ROOF_TOP - 0.002);
      wrap(M.rubber, collar, half, 0.2, 0.2, ROOF_TOP - 0.12);
    }
    for (let i = 0; i < 4; i++) add(parts, M.rubber, box(plane + out * (0.31 + i * 0.045) - 0.012, plane + out * (0.31 + i * 0.045) + 0.012, 0.7, 3.4, -1.18 + (i % 2) * 0.03, 1.18 - (i % 2) * 0.03));
  }

  /** The folded pantograph on its insulators, as high as the drawing has it. */
  function folded(parts: Parts, x: number) {
    const top = FOLDED_PANTOGRAPH_M;
    for (const dx of [-0.75, 0.75]) for (const z of [-0.45, 0.45]) add(parts, M.insulator, sheds(x + dx, 3.6, 3.98, z, 0.085, 5));
    add(parts, M.pan, box(x - 0.9, x + 0.9, 3.98, 4.05, -0.49, -0.41), box(x - 0.9, x + 0.9, 3.98, 4.05, 0.41, 0.49), box(x + 0.55, x + 0.75, 3.98, 4.12, -0.45, 0.45), box(x - 0.8, x - 0.68, 3.98, 4.06, -0.45, 0.45),
      rod([x + 0.65, 4.1, 0], [x - 0.95, 4.2, 0], 0.05, 12), rod([x - 0.95, 4.2, 0], [x + 0.35, top - 0.12, 0], 0.035, 12), rod([x + 0.35, top - 0.12, -0.45], [x + 0.35, top - 0.12, 0.45], 0.02));
    for (const dx of [0.2, 0.5]) for (const s of [-1, 1]) add(parts, M.pan, box(x + dx - 0.02, x + dx + 0.02, top - 0.03, top, 0, s * 0.55), rod([x + dx, top - 0.015, s * 0.55], [x + dx, top - 0.2, s * 0.88], 0.015), rod([x + 0.35, top - 0.12, s * 0.4], [x + dx, top - 0.02, s * 0.4], 0.012));
  }
  function roofGear(parts: Parts, upright: Parts, kind: Kind) {
    const base = ROOF_TOP - 0.03, { length, roof } = PLAN[kind], put: Put = (m, ...g) => add(upright, m, ...g);
    if (roof === "ribs") {
      const to = kind === "end" ? 20.6 : 23.2;
      for (const z of [-0.62, -0.24, 0.24, 0.62]) { const y = CANT + (ROOF_TOP - CANT) * (1 - (Math.abs(z) / CANT_HALF) ** 2) ** (1 / 1.7); add(parts, M.roof, box(1.6, to, y - 0.03, y + 0.025, z - 0.045, z + 0.045)); }
      for (const x of [2.1, 12.4]) add(parts, M.roof, box(x, x + 0.9, base - 0.02, base + 0.07, -0.42, 0.42));
      return;
    }
    // Both pantographs stand over the outer bogies, joined by a busbar along the roof.
    const bar = roof === "bar", at = bar ? length - 3.04 : length - 21.97, inward = bar ? -1 : 1;
    if (bar) folded(upright, at); else pantograph(put, M, at, CONTACT_WIRE_M, base);
    const [c0, c1] = bar ? [10.5, 12.73] : [4.8, 7.0];
    for (const [x0, x1, y, w] of [[c0, c1, ROOF_BOX_TOP_M - 0.02, 0.72], [c0 + 0.25, c1 - 0.25, ROOF_BOX_TOP_M, 0.6]]) add(parts, M.roof, new THREE.ExtrudeGeometry(soft([[x0, 3.45], [x1, 3.45], [x1 - 0.22, y, 0.05], [x0 + 0.22, y, 0.05]]), { depth: 2 * w, bevelEnabled: false }).translate(0, 0, -w));
    for (let x = c0 + 0.32; x < c1 - 0.3; x += 0.09) for (const s of [-1, 1]) add(parts, M.seam, box(x, x + 0.04, 3.7, 3.88, s * 0.715, s * 0.726));
    const run: Pair = bar ? [0.2, at - 1.4] : [at + 1.4, length - 0.2], lane = -0.86;
    for (let x = run[0] + 0.4; x < run[1]; x += 1.9) add(parts, M.insulator, sheds(x, 3.55, 3.74, lane, 0.045, 3));
    add(parts, M.bus, rod([run[0], 3.75, lane], [run[1], 3.75, lane], 0.018, 8));
    // Breaker, surge arrester and the cables between them.
    const e = at + inward * 1.95;
    add(parts, M.insulator, sheds(e, 3.6, 3.98, 0.5, 0.15, 5), sheds(e + inward * 0.62, 3.6, 3.95, -0.35, 0.11, 6)); add(parts, M.blue, sheds(e + inward * 0.1, 3.6, 3.98, -0.15, 0.08, 7));
    add(parts, M.pan, box(e - 0.2, e + 0.2, 3.98, 4.2, 0.34, 0.66), box(Math.min(e - inward * 0.5, e + inward), Math.max(e - inward * 0.5, e + inward), 3.57, 3.63, -0.8, 0.8)); add(parts, M.bus, rod([e, 4.0, 0.5], [e + inward * 0.62, 3.96, -0.35], 0.02), rod([e + inward * 0.62, 3.95, -0.35], [e + inward * 1.1, 3.75, lane], 0.02));
    for (const x of [e - inward * 0.2, e + inward * 0.9]) for (const s of [-1, 1]) add(parts, M.pan, rod([x - 0.25, 3.68, s * 1.02], [x + 0.25, 3.68, s * 1.02], 0.014), rod([x - 0.25, 3.68, s * 1.02], [x - 0.28, 3.53, s * 1.02], 0.014), rod([x + 0.25, 3.68, s * 1.02], [x + 0.28, 3.53, s * 1.02], 0.014));
  }

  /** Lettering from the sheet, laid on the side; it reads forwards on either. */
  function letter(side: Side, cell: Cell, x0: number, x1: number, y0: number, y1: number, proud = 0.007) {
    const [u, v, w, h] = SHEET[cell];
    return surface(2, 2, (r, c) => {
      const x = c ? x1 : x0, y = r ? y1 : y0, along = side > 0 ? c : 1 - c;
      return [x, y, side * (halfWidth(y) + proud), (u + 2 + (w - 4) * along) / 2048, 1 - (v + 2 + (h - 4) * (1 - r)) / 1024];
    }, side < 0);
  }
  function lettering(kind: Kind, n: 1 | 2 | 3 | 4 | 5 | 6): THREE.Mesh {
    const g: THREE.BufferGeometry[] = [], first = n <= 2 ? "conforto" : "turistica";
    ([1, -1] as const).forEach((side, i) => {
      for (const [what, x] of PLAN[kind].sides[i].marks) g.push(what === "number" ? letter(side, n, x, x + NUMBER_W, BAND[0] - 0.012, LIME + 0.012) : letter(side, first, x, x + LOGO_W, 2.015, 2.615));
      if (kind !== "end") return;
      const X = (b: number) => END_M - b;
      g.push(side > 0 ? letter(side, "nameRight", X(6.45), X(4.94), 1.757, 1.857) : letter(side, "nameLeft", X(6.49), X(4.92), 1.76, 1.86));
      g.push(letter(side, n === 1 ? "door1" : "door2", X(3.88) - 0.055, X(3.88) + 0.055, 2.265, 2.445, 0.01), letter(side, "sticker", X(3.92), X(3.69), 1.255, 1.425, 0.01));
    });
    return new THREE.Mesh(merge(new Map([[M.letters, g]]), () => 1)[0].geometry, M.letters);
  }

  /** What leans, and what stays upright. */
  function carParts(kind: Kind): { parts: Parts; upright: Parts } {
    const parts: Parts = new Map(), upright: Parts = new Map(), { length } = PLAN[kind], end = kind === "end";
    for (const side of [1, -1] as const) { bodySide(parts, kind, side); skirts(parts, side); }
    saloon(parts, 1.5, end ? END_M - 6.6 : length - 1.5);
    inner(parts, 0, -1);
    if (!end) inner(parts, length, 1);
    running(upright, parts, BOGIE_IN, -1); running(upright, parts, BOGIE_IN + bogieGapM, 1);
    roofGear(parts, upright, kind);
    // Under the entrances, outside the bogies.
    for (const x of end ? [0.05] : [0.05, length - 1.1]) add(parts, M.skirt, box(x, x + 1.05, 0.72, SOLE + 0.02, -1.42, 1.42));
    return { parts, upright };
  }

  // ── The front ──────────────────────────────────────────────────────────

  const nosePoint = (y: number, z: number, proud = 0): Vec => {
    const e = 0.01, x = noseX(y, z), dz = (noseX(y, z + e) - noseX(y, z - e)) / (2 * e), dy = (noseX(y + e, z) - noseX(y - e, z)) / (2 * e), l = Math.hypot(1, dy, dz);
    return [x + proud / l, y - (proud * dy) / l, z - (proud * dz) / l];
  };
  /** A thin line drawn over the nose through points on it. */
  function seamLine(points: Vec[], w: number): THREE.BufferGeometry {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "centripetal"), n = points.length * 5, pts = curve.getSpacedPoints(n);
    const normalAt = (p: THREE.Vector3) => { const side = Math.abs(p.z) > 1.0 ? Math.sign(p.z) : 0, e = 0.01; if (side) { const y = p.y, x = p.x; return new THREE.Vector3(-(noseZ(y, x + e) - noseZ(y, x - e)) / (2 * e), -(noseZ(y + e, x) - noseZ(y - e, x)) / (2 * e), side).normalize(); } const a = new THREE.Vector3(...nosePoint(p.y, p.z)), b = new THREE.Vector3(...nosePoint(p.y, p.z, 1)); return b.sub(a).normalize(); };
    return surface(2, n + 1, (r, c) => {
      const p = pts[c], along = pts[Math.min(n, c + 1)].clone().sub(pts[Math.max(0, c - 1)]).normalize(), up = normalAt(p), across_ = up.clone().cross(along).multiplyScalar((r ? 1 : -1) * w / 2);
      return [...p.clone().addScaledVector(up, 0.003).add(across_).toArray(), c * 0.02, r * w];
    });
  }
  const sidePoint = (side: Side, b: number, y: number): Vec => [END_M - b, y, side * noseZ(y, END_M - b)];

  function frontParts(parts: Parts, upright: Parts) {
    // Seams: the slanted joint to the car, the moulding round the lamps, the coupler's hatch.
    for (const s of [1, -1] as const) {
      add(parts, M.seam, seamLine(Array.from({ length: 14 }, (_, i) => { const y = 0.7 + (i / 13) * 2.68; return sidePoint(s, 2.212 + (y - 0.988) * 0.403, y); }), 0.016),
        seamLine([...[0.7, 0.82, 1.02, 1.26, 1.51, 1.7].map((y) => sidePoint(s, 0.841, y)), sidePoint(s, 0.86, 1.835), nosePoint(1.931, s * 1.2), nosePoint(1.967, s * 1.09), nosePoint(1.979, s * 0.95), nosePoint(1.98, s * 0.5), nosePoint(1.98, 0)], 0.01),
        seamLine([nosePoint(0.69, s * 0.755), nosePoint(0.816, s * 0.75), nosePoint(1.056, s * 0.738), nosePoint(1.266, s * 0.712), nosePoint(1.354, s * 0.69), nosePoint(1.399, s * 0.64), nosePoint(1.416, s * 0.56), nosePoint(1.43, s * 0.3), nosePoint(1.434, 0)], 0.012),
        seamLine([nosePoint(1.599, s * 0.462), nosePoint(1.719, s * 0.484), nosePoint(1.842, s * 0.505)], 0.008));
      for (const [a, b] of [[1.599, 0.46], [1.844, 0.503]]) add(parts, M.seam, seamLine([nosePoint(a, 0), nosePoint(a, (s * b) / 2), nosePoint(a, s * b)], 0.007));
      // The cab window's frame stands a little proud.
      add(parts, M.rubber, seamLine([...CAB_FRAME, CAB_FRAME[0]].map(([b, y]) => sidePoint(s, b, y)), 0.018));
      for (const p of CAB_PANES) add(parts, M.frame, seamLine([...p, p[0]].map(([b, y]) => sidePoint(s, b, y)), 0.012));
      // The mirror: a housing that tapers down to its foot on the flank.
      const housing = new THREE.ExtrudeGeometry(soft(([[1.74, 2.585, 0.06], [1.58, 2.575, 0.08], [1.35, 2.265, 0.05], [1.29, 2.09, 0.04], [1.46, 2.09, 0.05], [1.74, 2.15, 0.05]] as Corner[]).map(([z, y, r]): Corner => [-s * z, y, r])), { depth: 0.2, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.06, bevelSegments: 5 });
      add(parts, M.black, housing.rotateY(Math.PI / 2).translate(END_M - 1.75, 0, 0));
      add(parts, M.dark2, box(END_M - 1.828, END_M - 1.812, 2.19, 2.545, s * 1.47, s * 1.73));
      // Wipers, parked upright at either side.
      const pivot = nosePoint(2.072, s * 0.43, 0.025), wrist = nosePoint(2.595, s * 0.83, 0.05);
      add(parts, M.black, new THREE.CylinderGeometry(0.045, 0.055, 0.05, 20).translate(...pivot));
      for (const d of [0, 0.045]) add(parts, M.dark2, rod([pivot[0], pivot[1] + 0.03, pivot[2] - s * d], [wrist[0], wrist[1], wrist[2] - s * d], 0.01, 8));
      add(parts, M.dark2, rod(nosePoint(2.245, s * 0.845, 0.022), nosePoint(2.85, s * 0.835, 0.022), 0.012, 8), rod(nosePoint(2.39, s * 0.84, 0.035), nosePoint(2.75, s * 0.835, 0.035), 0.009, 8));
    }
    // The coupler hatch's small slot, with the hook for shunting beside it.
    add(parts, M.dark2, seamLine([nosePoint(0.812, 0.03), nosePoint(0.812, 0.21)], 0.07));
    add(parts, M.steel, rod([END_M - 0.06, 0.812, 0.12], [END_M + 0.16, 0.757, 0.16], 0.014, 10));

    // ── The plough: hung under the nose, its lip turned forward ──
    const LIP: Pair[] = [[0.28, 0.66], [0.31, 0.63], [0.353, 0.62], [0.402, 0.62], [0.486, 0.648], [0.598, 0.679], [0.685, 0.62]], WIDE: Pair[] = [[0.28, 1.05], [0.32, 1.08], [0.62, 1.3], [0.69, 1.35], [SOLE, 1.44]];
    const ploughBack = END_M - 3.14, wall = (y0: number, y1: number, rows: number, reach: (y: number) => number) => surface(rows, 81, (r, c) => {
      const y = y0 + (y1 - y0) * (r / (rows - 1)), a = (c / 80 - 0.5) * Math.PI, w = lerpTable(WIDE, y), foot = ploughBack + Math.max(0, 0.62 - y) * 0.65, e = 2 / 3.5;
      return [foot + (reach(y) - foot) * Math.abs(Math.cos(a)) ** e, y, w * Math.sign(a) * Math.abs(Math.sin(a)) ** e, c * 0.05, y];
    }, true);
    add(parts, M.skirt, wall(0.28, 0.685, 14, (y) => END_M - lerpTable(LIP, y)));
    // Above it the car's own flank carries on under the sill, back to the bogie.
    for (const s of [1, -1] as const) add(parts, M.skirt, surface(2, 12, (r, c) => { const y = r ? SOLE + 0.01 : 0.65, x = ploughBack + (c / 11) * (NOSE_BACK - ploughBack); return [x, y, s * (r ? 1.446 : 1.31), x, y]; }, s < 0));
    add(parts, M.dark2, box(ploughBack + 0.2, END_M - 0.95, 0.65, 0.69, -1.15, 1.15), box(ploughBack + 0.1, NOSE_BACK, SOLE - 0.02, SOLE, -1.4, 1.4),
      surface(6, 2, (r, c) => { const y = 0.28 + (SOLE - 0.28) * (r / 5); return [ploughBack + Math.max(0, 0.62 - y) * 0.65, y, (c ? 1 : -1) * lerpTable(WIDE, y), 0, 0]; }));
    // Steps up to the cab door, hung from the leading bogie.
    for (const s of [1, -1]) {
      for (const b of [3.96, 3.63]) add(upright, M.under, box(END_M - b - 0.016, END_M - b + 0.016, 0.38, 0.86, s * 1.36, s * 1.4));
      for (const y of [0.4, 0.82]) add(upright, M.under, box(END_M - 3.96, END_M - 3.63, y - 0.012, y + 0.012, s * 1.33, s * 1.41));
    }

    // ── The hump over the cab: a ventilator's cover, louvred at its shoulders ──
    const TOP: Pair[] = [[3.12, 3.6], [3.25, 3.665], [3.42, 3.745], [3.6, 3.79], [3.82, 3.822], [4.3, HUMP_TOP], [4.79, 3.838], [5.3, 3.785], [5.93, 3.7]], hump = (b: number) => 0.8 * smooth(b, 2.95, 3.75) ** 0.45 * (1 - 0.45 * smooth(b, 4.4, 5.9));
    const roofAt = (z: number) => CANT + (ROOF_TOP - CANT) * (1 - Math.min(1, Math.abs(z) / CANT_HALF) ** 2) ** (1 / 1.7);
    const cover = (b: number, k: number, lift = 0): Vec => { const z = hump(b) * k, low = roofAt(z) - 0.03, high = Math.max(low, lerpTable(TOP, b)); return [END_M - b, low + (high - low) * (1 - Math.abs(k) ** 3.4) ** 0.62 + lift, z]; };
    add(parts, M.roof, surface(33, 33, (r, c) => [...cover(3.12 + (2.8 * r) / 32, 1 - c / 16), c * 0.05, r * 0.08]));
    for (const s of [1, -1]) for (let i = 0; i < 8; i++) add(parts, M.seam, surface(2, 9, (r, c) => [...cover(3.95 + c * 0.095, s * (0.62 + 0.032 * i + r * 0.014), 0.004), 0, 0]));
  }

  const nose = surface(170, 257, (r, c) => { const v = r / 169, u = c / 256, [x, y, z] = onNose(u, v); return [x - 0.004, y, z, u, v]; }, true);
  const noseTexture = (l: Layer, w: number, h: number) => canvasTexture(w, h, (c) => paintNose(c, l), l === "colour");
  const finish = noseTexture("finish", 1024, 512);
  const skin = worn(new THREE.MeshPhysicalMaterial({ map: noseTexture("colour", 4096, 1536), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1 }), 0.3, 0.3, 0.012);

  const shared = perKind((k): { body: Built; upright: Built } => {
    const { parts, upright } = carParts(k);
    if (k === "end") frontParts(parts, upright);
    return { body: merge(parts, occlusion), upright: merge(upright, occlusion) };
  });

  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = { white: glowing(0xfff0d2, 4), red: glowing(0xff1408, 2.6), clear: standard(0xaab2b6, 0.12, 0.5), offRed: standard(0x8a1a1c, 0.15), offAmber: standard(0x9a3f1c, 0.15) };
  const halo = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,240,210,0.9)"); g.addColorStop(0.18, "rgba(255,228,186,0.3)"); g.addColorStop(1, "rgba(255,214,160,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });

  /** An end car with its lamps lit for the way it is going. */
  function cab(n: 1 | 6, unit: Cell, state: "head" | "tail" | null): THREE.Group {
    const car = toGroup(shared.end.body), face = new THREE.Mesh(nose, skin);
    face.castShadow = face.receiveShadow = true;
    car.add(face, lettering("end", n));
    const lens = (y: number, z: number, r: number, m: THREE.Material) => {
      const at = new THREE.Vector3(...nosePoint(y, z, 0.004)), out = new THREE.Vector3(...nosePoint(y, z, 1)), disc = new THREE.Mesh(new THREE.CircleGeometry(r, 32), m), edge = new THREE.Mesh(new THREE.TorusGeometry(r, 0.007, 8, 36), M.steel);
      for (const it of [disc, edge]) { it.position.copy(at); it.lookAt(out); car.add(it); }
      if (m !== LENS.white) return;
      const glow = new THREE.Sprite(halo);
      glow.scale.setScalar(r * 7);
      glow.position.set(...nosePoint(y, z, 0.12));
      car.add(glow);
    };
    for (const s of [1, -1]) {
      // From the inside out: headlamp, tail lamp, marker; and one more headlamp each above the screen.
      lens(1.72, s * 0.605, 0.08, state === "head" ? LENS.white : LENS.clear);
      lens(1.725, s * 0.768, 0.055, state === "tail" ? LENS.red : LENS.offRed);
      lens(1.738, s * 0.905, 0.04, state === "tail" ? LENS.red : LENS.offAmber);
      lens(3.36, s * 0.12, 0.07, state === "head" ? LENS.white : LENS.clear);
    }
    const patch = (cell: Cell, z0: number, z1: number, y0: number, y1: number) => {
      const [u, v, w, h] = SHEET[cell];
      car.add(new THREE.Mesh(surface(5, 9, (r, c) => { const y = y0 + (y1 - y0) * (r / 4); return [...nosePoint(y, z0 + (z1 - z0) * (c / 8), 0.004), (u + w * (c / 8)) / 2048, 1 - (v + h * (1 - r / 4)) / 1024]; }), M.letters));
    };
    // Seen from ahead, its left is the car's right.
    patch("front", 0.196, -0.196, 1.642, 1.8);
    patch(unit, -0.67, -1.01, 3.17, 3.256);
    return car;
  }

  const UNITS = [4001, 4002] as const;
  /** Cars from the front, by kind, length and whether they run backwards. */
  const TRAIN: [kind: Kind, turned: boolean][] = [["end", false], ["second", false], ["bar", false], ["fourth", false], ["second", true], ["end", true]];
  return {
    lengthM: UNIT_M,
    contactWireM: CONTACT_WIRE_M,
    tilt: TILT,
    build(index, count) {
      let ahead = 0;
      return TRAIN.map(([kind, turned], i) => {
        const n = (i + 1) as 1 | 2 | 3 | 4 | 5 | 6, unit = UNITS[index % UNITS.length];
        const body = n === 1 || n === 6 ? cab(n, unit, n === 1 && index === 0 ? "head" : n === 6 && index === count - 1 ? "tail" : null) : toGroup(shared[kind].body).add(lettering(kind, n));
        // Every car's bogies stand 3 and 22 m from its inner or rear end; hang it from their middle.
        const middle = BOGIE_IN + bogieGapM / 2, length = PLAN[kind].length;
        const upright = toGroup(shared[kind].upright), leans = new THREE.Group().add(body);
        for (const it of [body, upright]) { it.position.x = turned ? middle : -middle; it.rotation.y = turned ? Math.PI : 0; }
        body.position.y = -ROLL_M;
        leans.position.y = ROLL_M;
        const car = { object: new THREE.Group().add(upright, leans), leans, behind: ahead + (turned ? middle : length - middle), pivot: bogieGapM / 2, lengthM: length, centreM: (turned ? -1 : 1) * (length / 2 - middle) };
        ahead += length + GAP_M;
        return car;
      });
    },
  };
};
