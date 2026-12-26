// UNIT MODEL — CP UTD 592, exterior: the rebuilt 592.2 (motor car, trailer, motor
// car) as CP runs it, in metres.
//
// No dimensioned drawing was found, so this is MEASURED FROM PHOTOS. Published: the
// length over couplers, the length of each body, the width and the height. Read off the
// cars' own lettering: a motor car is 23,54 m over its couplers and 16,74 m between its
// bogies. Everything along the sides is off a photo of 592.221 whose camera was solved
// from the trailer's length, checked against one of 212 from the other side (±0.1 m); the
// front is off photos of 242, 249 and 217 (±0.05 m). What hangs under the floor follows
// the plan in the accident report GPIAAF RI2020/02, whose list also gives the car numbers.
//
// ESTIMATED: the trailer's bogie spacing, the front's rake, bogie details, the roof
// boxes' height, the saloon, and which lamps show red at the rear. Under the trailer the
// report names only the generator set; where that and the boxes round it sit is a guess.
//
// Car-local axes: x from the inner end towards the cab, y up from the rail head,
// z to the right of travel.

import * as THREE from "three";

import { box, canvasTexture, cpMark, equipment, flank, lerpTable, merge, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Side, Vec } from "./shapes.ts";

export const UNIT_M = 70.214, MOTOR_M = 23.54, TRAILER_M = UNIT_M - 2 * MOTOR_M;   // over the coupling planes
export const MOTOR_BODY_M = 23.08, TRAILER_BODY_M = 22.62;
export const HALF_WIDTH_M = 2.86 / 2, TOP_M = 3.965;                                // the top is the roof boxes'
export const PIVOTS_M = 16.74, AXLES_M = 2.4;
const SEAM = 0.035, GAP = (TRAILER_M - TRAILER_BODY_M) / 2, NOSE_X = GAP + MOTOR_BODY_M;
const PIVOT_IN = { motor: GAP + 3.15, trailer: (TRAILER_M - PIVOTS_M) / 2 };
const WIRE_M = 5.5;                                    // it has no pantograph: where a wire would hang

// Heights of the horizontal breaks in the body side.
const SKIRT = 0.73, SOLE_LOW = 0.95, SOLE = 1.14, BAND = 2.9, CANT = 3.09, CREST = 3.765;
const GLASS: Pair = [1.9, 2.79], STRIP: Pair = [1.815, 2.87], DOOR: Pair = [0.6, 3.04];
const DOOR_HALF = 0.53;

type Car = "motor" | "trailer";
interface Pane { x: Pair; hopper?: boolean }
/** Windows share a dark strip; `panes` are the glass let into it. */
interface Strip { x: Pair; panes: Pane[] }
interface Plan { length: number; body: Pair; doors: Pair; left: Strip[]; right: Strip[] }

const at = (x: number): number => x + GAP;             // measured from the end of the body
const strip = (x0: number, x1: number, ...panes: [number, number, boolean?][]): Strip =>
  ({ x: [at(x0), at(x1)], panes: panes.map(([a, b, hopper]) => ({ x: [at(a), at(b)] as Pair, hopper })) });
const REAR = strip(0.66, 6.11, [0.72, 2.03, true], [2.8, 4.1], [4.73, 6.05]);
const PLAN: Record<Car, Plan> = {
  motor: {
    length: MOTOR_M, body: [GAP, NOSE_X], doors: [at(7.4), at(15.32)],
    right: [REAR, strip(8.64, 14.22, [8.7, 10.04, true], [10.72, 12.1], [13.75, 14.16]), strip(16.64, 19.03, [16.7, 18.2, true], [18.52, 18.97])],
    left: [REAR, strip(8.6, 14.0, [8.66, 10.01], [10.62, 11.96], [12.6, 13.94, true]), strip(16.6, 18.98, [16.7, 18.1], [18.5, 18.92])],
  },
  trailer: {
    length: TRAILER_M, body: [GAP, TRAILER_M - GAP], doors: [at(7.28), at(15.34)],
    right: [REAR, strip(8.46, 14.16, [8.52, 9.86, true], [10.62, 12.0], [12.76, 14.1]), strip(16.51, 21.96, [16.57, 17.89, true], [18.52, 19.82], [20.59, 21.9])],
    left: [REAR, strip(8.46, 14.16, [8.52, 9.86, true], [10.62, 12.0], [12.76, 14.1]), strip(16.51, 21.96, [16.57, 17.89, true], [18.52, 19.82], [20.59, 21.9])],
  },
};
// Behind the cab: a barred window either side, a cab door on the right, louvres on the left.
const YELLOW = NOSE_X - 1.77, BARRED: Pair = [at(20.24), at(21.03)], CAB_DOOR: Pair = [at(21.56), at(22.38)];
const CAB_GLASS: Record<Side, [number, number]> = { 1: [at(21.73), at(22.22)], [-1]: [at(21.65), at(22.17)] };
const CAB_GLASS_Y: Pair = [2.23, 3.06], QUARTER: Pair = [at(22.42), at(22.7)], QUARTER_Y: Pair = [2.42, 2.9];

/** Half-width of the body at a height: upright to the gutter, then the roof's flat arch. */
function halfWidth(y: number): number {
  if (y <= CANT) return HALF_WIDTH_M;
  return HALF_WIDTH_M * Math.max(0, 1 - Math.min(1, (y - CANT) / (CREST - CANT)) ** 2.6) ** (1 / 2.6);
}
const { onSide, rim } = flank(halfWidth);
const smooth = THREE.MathUtils.smoothstep;

// The front in side view: [y, metres behind the foremost point]. The brow overhangs the screen.
const NOSE: Pair[] = [
  [SKIRT, 0.17], [0.95, 0.09], [1.14, 0.03], [1.45, 0], [1.75, 0.005], [1.98, 0.035], [2.195, 0.09], [3.11, 0.33],
  [3.215, 0.355], [3.235, 0.27], [3.46, 0.285], [3.58, 0.34], [3.68, 0.5], [3.74, 0.78], [CREST, 1.15],
];
const CORNER = 0.26, ROUNDNESS = 7;
const noseX = (y: number) => NOSE_X - lerpTable(NOSE, y);
const noseBack = (y: number) => noseX(y) - CORNER;
/** Where the front is at (y, z), for hanging lamps and wipers on it. */
function noseSurfaceX(y: number, z: number): number {
  return noseBack(y) + CORNER * (1 - Math.min(1, Math.abs(z) / halfWidth(y)) ** ROUNDNESS) ** (1 / ROUNDNESS);
}

const SCREEN_HALF = 1.3, SCREEN: Pair = [2.195, 3.11], LAMP_Y = 1.65, LAMP_Z = 1.005, HEAD_Y = 3.44, MARK_Y = 3.4, MARK_Z = 0.98;
const POCKET_HALF = 0.74, POCKET_TOP = 1.5;
/** Glass, lamp recesses and the deep coupler pocket are let into the moulding. */
function noseInset(y: number, z: number): number {
  const az = Math.abs(z);
  const oval = (cy: number, cz: number, hw: number, hh: number) => smooth(1 - ((az - cz) / hw) ** 4 - ((y - cy) / hh) ** 4, 0, 0.15);
  return 0.02 * smooth(Math.min(SCREEN_HALF - az, y - SCREEN[0], SCREEN[1] - y), 0, 0.02)
    + 0.05 * oval(LAMP_Y, LAMP_Z, 0.115, 0.062) + 0.05 * oval(HEAD_Y, 0, 0.245, 0.135) + 0.03 * oval(MARK_Y, MARK_Z, 0.095, 0.05)
    + 0.55 * smooth(Math.min(POCKET_HALF - az, POCKET_TOP - y), 0, 0.04);
}

// ── Painted surfaces ─────────────────────────────────────────────────────

const AMBER = "#f1a20e", WHITE = "#e6e8e6", GREY = "#3b4146", MARK = "#26292c";
type Ctx = CanvasRenderingContext2D;
type Layer = "colour" | "finish";

/** CP's mark in the dark grey these cars carry it in; the shared one is white. */
function darkMark(ctx: Ctx, x: number, y: number, w: number) {
  const c = document.createElement("canvas");
  c.width = 768; c.height = 512;
  const own = c.getContext("2d");
  if (!own) return;
  cpMark(own, 384, 230, 720);
  own.globalCompositeOperation = "source-in";
  own.fillStyle = MARK;
  own.fillRect(0, 0, 768, 512);
  const k = w / 720;
  ctx.drawImage(c, x - 384 * k, y - 230 * k, 768 * k, 512 * k);
}

const FRONT_W = 3, FRONT_H = CREST - SKIRT;
function paintFront(ctx: Ctx, layer: Layer, number: string) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / FRONT_W, 0, 0, height / FRONT_H, width / 2, 0);
  const Y = (y: number) => CREST - y;
  // Finish: green is roughness and blue is metalness, as three.js samples them.
  const pick = (colour: string, finish: string) => (layer === "colour" ? colour : finish);
  const PAINT = "rgb(0,85,0)", GLASSY = "rgb(0,12,70)", MATT = "rgb(0,150,20)";
  const rect = (fill: string, x0: number, y0: number, x1: number, y1: number, r = 0) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x0, Y(y1), x1 - x0, y1 - y0, r);
    ctx.fill();
  };
  ctx.fillStyle = pick(AMBER, PAINT);
  ctx.fillRect(-FRONT_W / 2, 0, FRONT_W, FRONT_H);
  // The dark skirt steps up twice round the coupler.
  rect(pick(GREY, PAINT), -2, SKIRT, 2, SOLE);
  rect(pick(GREY, PAINT), -1.08, SOLE - 0.01, 1.08, 1.28);
  rect(pick("#141618", MATT), -POCKET_HALF, SKIRT, POCKET_HALF, POCKET_TOP);

  // One pane of glass over three windows, with their blinds half down.
  rect(pick("#1b1e20", MATT), -SCREEN_HALF - 0.025, SCREEN[0] - 0.03, SCREEN_HALF + 0.025, SCREEN[1] + 0.03, 0.03);
  rect(pick("#0b0d0e", GLASSY), -SCREEN_HALF, SCREEN[0], SCREEN_HALF, SCREEN[1], 0.02);
  for (const [a, b] of [[-1.23, -0.41], [-0.24, 0.24], [0.42, 1.25]]) {
    rect(pick("#2a3237", GLASSY), a, 2.32, b, 3.04, 0.09);
    rect(pick("#6d757a", GLASSY), a + 0.01, 2.86, b - 0.01, 3.03, 0.08);
    rect(pick("#4a5358", GLASSY), a + 0.02, 2.33, b - 0.02, 2.44, 0.05);
  }
  // Lamps: each a dark oval in a body-coloured rim.
  const oval = (z: number, y: number, hw: number, hh: number, rimW: number) => {
    rect(pick("#8a5c08", PAINT), z - hw - rimW, y - hh - rimW, z + hw + rimW, y + hh + rimW, hh + rimW);
    rect(pick(AMBER, PAINT), z - hw - rimW + 0.008, y - hh - rimW + 0.008, z + hw + rimW - 0.008, y + hh + rimW - 0.008, hh + rimW);
    rect(pick("#15181a", GLASSY), z - hw, y - hh, z + hw, y + hh, hh);
  };
  oval(0, HEAD_Y, 0.25, 0.14, 0.02);
  for (const s of [-1, 1]) { oval(s * LAMP_Z, LAMP_Y, 0.12, 0.066, 0.03); oval(s * MARK_Z, MARK_Y, 0.098, 0.052, 0.03); }
  if (layer !== "colour") return;
  darkMark(ctx, 0.74, Y(1.9), 0.62);
  ctx.fillStyle = "#2b2622";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "700 0.205px Helvetica, Arial, sans-serif";
  ctx.fillText(number, 0.585, Y(3.425), 0.5);
}

/** What is lettered on a car: [x, y, height, text], from the inner end. */
type Lettering = [x: number, y: number, h: number, text: string][];

/** One car side in metres, x to the right in the picture as in the car. */
function paintSide(ctx: Ctx, car: Car, side: Side, plate: string) {
  const { length, body, doors } = PLAN[car], { width, height } = ctx.canvas;
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / length, 0, 0, height / (CREST - SKIRT + 0.2), 0, 0);
  const Y = (y: number) => CREST - y;
  const rect = (fill: string, x0: number, y0: number, x1: number, y1: number, r = 0) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x0, Y(y1), x1 - x0, y1 - y0, r);
    ctx.fill();
  };
  rect(AMBER, 0, BAND, length, CANT);
  rect(GREY, 0, 0.4, length, SOLE);
  for (const { x: [a, b] } of side > 0 ? PLAN[car].right : PLAN[car].left) rect("#444b50", a, STRIP[0], b, STRIP[1], 0.11);
  if (car === "motor") {
    rect(AMBER, YELLOW, SOLE, length, CREST);
    rect("#23272a", BARRED[0] - 0.02, GLASS[0] - 0.05, BARRED[1] + 0.02, GLASS[1] + 0.05, 0.11);
  }
  for (const d of doors) rect(AMBER, d - DOOR_HALF - 0.03, 0.4, d + DOOR_HALF + 0.03, CANT);

  // Seen from the left the picture is mirrored, so its lettering is mirrored back.
  const write = (x: number, y: number, h: number, colour: string, text: string, weight = 700, under?: [string, string]) => {
    ctx.save();
    ctx.translate(x, Y(y));
    ctx.scale(side * h / 72, h / 72);
    ctx.fillStyle = colour;
    ctx.font = `${weight} 100px Helvetica, Arial, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, 0, 0);
    if (under) {
      const from = ctx.measureText(under[0]).width - ctx.measureText(text).width / 2;
      ctx.fillRect(from, 46, ctx.measureText(under[1]).width, 7);
    }
    ctx.restore();
  };
  const mid = (body[0] + body[1]) / 2, cut = plate.indexOf("592");
  write(car === "motor" ? at(17.7) : at(18.4), 2.985, 0.075, MARK, plate, 700, [plate.slice(0, cut), plate.slice(cut, cut + 7)]);
  // Read off 212; the trailer's own line is not legible in any photo.
  if (car === "motor") write(at(11.2), 2.985, 0.055, MARK, "Tara 46t     Carga     t     →16,74m←    ◂23,54m▸", 500);
  const small: Lettering = car === "motor" ? [[at(21.3), 1.045, 0.055, "140"], [at(1.95), 1.045, 0.055, "140"]] : [[at(20.6), 1.045, 0.055, "140"], [at(2.0), 1.045, 0.055, "140"]];
  for (const [x, y, h, text] of small) {
    ctx.strokeStyle = "#d9dcdb"; ctx.lineWidth = 0.01;
    ctx.beginPath();
    for (const [dx, dy] of [[0, 0.075], [0.115, 0], [0, -0.075], [-0.115, 0]]) ctx.lineTo(x + dx, Y(y) - dy);
    ctx.closePath(); ctx.stroke();
    write(x, y, h, "#d9dcdb", text);
  }
  // The jacking points over each bogie, and the data panels amidships, too small to read.
  for (const b of [PIVOT_IN[car], length - PIVOT_IN[car]]) { rect("#101214", b - 0.02, 1.05, b + 0.02, 1.09, 0.02); rect("#d9dcdb", b - 0.05, 0.99, b + 0.05, 1.0); }
  for (const [x, w] of [[-0.75, 0.42], [-0.28, 0.6], [0.36, 0.26], [0.66, 0.3]]) {
    ctx.strokeStyle = "#c9cccb"; ctx.lineWidth = 0.007;
    ctx.strokeRect(mid + x, Y(1.095), w, 0.095);
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(mid + x + 0.03, Y(1.095 - i * 0.024)); ctx.lineTo(mid + x + w - 0.03, Y(1.095 - i * 0.024)); ctx.stroke(); }
  }
  if (car === "motor") {
    ctx.save();
    ctx.translate(at(19.66), Y(2.55));
    ctx.scale(side, 1);
    darkMark(ctx, 0, 0, 0.8);
    ctx.restore();
  }
}

/** Where a car gets dirty, painted in metres; green marks panel joints. */
function paintSoiling(ctx: Ctx, car: Car) {
  const { length, doors, body } = PLAN[car], { width, height } = ctx.canvas;
  ctx.fillStyle = "rgb(16,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / length, 0, 0, height / (TOP_M - 0.4), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => TOP_M - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, length, 0.5, 1.4, 0.5);
  fade(0, length, TOP_M, 3.2, 0.3);
  for (let i = 0; i < 190; i++) fade(rnd(0, length), rnd(0.01, 0.05), CANT, rnd(1.7, 2.9), rnd(0.03, 0.15));
  for (let i = 0; i < 130; i++) fade(rnd(body[0], body[1]), rnd(0.02, 0.08), STRIP[0], rnd(1.1, 1.6), rnd(0.05, 0.2));
  for (const d of doors) for (const s of [-1, 1]) fade(d + s * DOOR_HALF - 0.04, 0.08, 3.05, 1.0, 0.3);
  for (const b of [PIVOT_IN[car], length - PIVOT_IN[car]]) for (let i = 0; i < 40; i++) fade(b + rnd(-2, 2), rnd(0.05, 0.4), 0.6, rnd(0.9, 1.5), rnd(0.1, 0.32));
  ctx.fillStyle = "rgba(0,255,0,0.5)";
  ctx.fillRect(0, Y(CANT), length, 0.008);
  ctx.fillRect(0, Y(SOLE), length, 0.005);
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (Math.abs(z) > 1.38 || y > SOLE) return 0.74 + 0.26 * smooth(y, 0.4, 1.6);
  return (0.26 + 0.74 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

const wheelProfile = (r: number) => [
  [0.09, -0.02], [r - 0.06, 0], [r - 0.01, 0.01], [r, 0.1], [r + 0.03, 0.115], [r + 0.03, 0.14], [r - 0.03, 0.145], [r - 0.06, 0.1], [0.16, 0.08], [0.09, 0.12],
].map(([a, b]) => new THREE.Vector2(a, b));

export default (P: TrainProfile): UnitModel => {
  if (!P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads spec.gaugeMm, which the profile does not carry`);
  const gaugeM = P.spec.gaugeMm / 1000;

  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const shaded = { vertexColors: true }, both = { side: THREE.DoubleSide };
  const soiling = (car: Car) => ({ soiling: canvasTexture(4096, 512, (c) => paintSoiling(c, car), false), lengthM: PLAN[car].length, low: 0.4, high: TOP_M });
  const dirtOn = { motor: soiling("motor"), trailer: soiling("trailer") };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4d443a) =>
    weather(m, { ...dirtOn.motor, grime, dust, wave, dirt });
  const skin = (car: Car, side: Side, plate: string) => {
    const map = canvasTexture(4096, 768, (c) => paintSide(c, car, side, plate), true), tall = CREST - SKIRT + 0.2;
    map.repeat.set(1 / PLAN[car].length, 1 / tall);
    map.offset.set(0, 1 - CREST / tall);
    return weather(new THREE.MeshStandardMaterial({ map, roughness: 0.4, vertexColors: true }), { ...dirtOn[car], grime: 0.6, dust: 0.3, wave: 0.035 });
  };
  const lit = (color: number, more: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, ...more });
  const M = {
    amber: worn(standard(0xe8960c, 0.42, 0, both), 0.5, 0.3),
    grey: worn(standard(0x353b40, 0.5, 0.05, { ...both, ...shaded }), 0.45, 0.4),
    roof: worn(standard(0x474f57, 0.55, 0.08, shaded), 0.4, 0.45, 0.03, 0x3a3632),
    roofBox: worn(standard(0x434b52, 0.6, 0.08, both), 0.45, 0.55, 0.02, 0x3a3632),
    rubber: standard(0x111315, 0.85, 0, both),
    trim: standard(0xa9adb0, 0.35, 0.7, both),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x030405, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.8, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    under: worn(standard(0x3d352c, 0.85, 0.2, shaded), 0.85, 0.6, 0, 0x5a4a38),
    frame: worn(standard(0x5d5040, 0.85, 0.15, shaded), 0.7, 0.5, 0, 0x66543e),
    wheel: worn(standard(0x4e443b, 0.6, 0.5, shaded), 0.6, 0.4, 0, 0x4a3a2c),
    steel: worn(standard(0x8b8d8c, 0.4, 0.75), 0.5, 0.3),
    plough: worn(standard(0x4b545b, 0.6, 0.1, both), 0.7, 0.5),
    dark: standard(0x0f1011, 0.95, 0, both),
    hose: standard(0x4a4b4b, 0.6, 0.35),
    red: standard(0xb3261a, 0.5),
    // The saloons are lit by their own tubes, not by the sun.
    wall: lit(0x8d8c84), ceiling: lit(0x96948a, both), floor: lit(0x44484c), seat: standard(0x24304e, 0.95, 0, { emissive: 0x1c2744, emissiveIntensity: 0.6 }),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3da).multiplyScalar(2) }),
  };
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };

  /** A framed opening in the side; returns the hole it needs. */
  function glaze(parts: Parts, side: Side, x: Pair, y: Pair, r: number, base = 0, border = 0.022, edge: THREE.Material = M.rubber, back = true) {
    const hole = roundRect(x[0], y[0], x[1], y[1], r), trim = roundRect(x[0] - border, y[0] - border, x[1] + border, y[1] + border, r + border);
    trim.holes.push(hole);
    add(parts, edge, onSide(trim, side, base + 0.006), rim(hole, side, base + 0.006, base - 0.03));
    add(parts, M.glass, onSide(hole, side, base - 0.012));
    if (!back) add(parts, M.dark, onSide(roundRect(x[0], y[0], x[1], y[1], r), side, base - 0.09));
    return hole;
  }

  function bodySide(parts: Parts, car: Car, side: Side, body: THREE.Material) {
    const { body: [from, to], doors } = PLAN[car], z = side * HALF_WIDTH_M;
    // The upright side in one piece, its foot dropping at the ends and beside each door.
    // It runs on past the body's end as the painted panels over the gangway.
    const foot: Pair[] = [[SEAM, SKIRT], [from + 1.0, SKIRT], [from + 1.2, SOLE_LOW]], last = PLAN[car].length - SEAM;
    for (const d of doors) foot.push([d - 0.9, SOLE_LOW], [d - DOOR_HALF - 0.1, 0.61], [d - DOOR_HALF - 0.02, 0.57], [d + DOOR_HALF + 0.02, 0.57], [d + DOOR_HALF + 0.1, 0.61], [d + 0.9, SOLE_LOW]);
    const wall = new THREE.Shape();
    if (car === "motor") {
      foot.push([to - 1.22, SOLE_LOW], [to - 1.0, SKIRT]);
      for (let i = 0; i <= 40; i++) { const y = SKIRT + (CANT - SKIRT) * (i / 40); foot.push([noseBack(y), y]); }
    } else foot.push([to - 1.2, SOLE_LOW], [to - 1.0, SKIRT], [last, SKIRT], [last, CANT]);
    wall.setFromPoints([...foot, [SEAM, CANT] as Pair].map(([x, y]) => new THREE.Vector2(x, y)));

    for (const { panes } of side > 0 ? PLAN[car].right : PLAN[car].left) for (const { x, hopper } of panes) {
      wall.holes.push(glaze(parts, side, x, GLASS, x[1] - x[0] < 0.6 ? 0.07 : 0.09));
      if (hopper) add(parts, M.trim, box(x[0] + 0.02, x[1] - 0.02, 2.475, 2.51, z - side * 0.02, z + side * 0.008));
    }
    for (const d of doors) {
      wall.holes.push(roundRect(d - DOOR_HALF, DOOR[0], d + DOOR_HALF, DOOR[1], 0.02));
      // One plug door, a little behind the skin.
      const leaf = roundRect(d - DOOR_HALF + 0.012, DOOR[0] + 0.01, d + DOOR_HALF - 0.012, DOOR[1] - 0.012, 0.02), opening = roundRect(d - DOOR_HALF, DOOR[0], d + DOOR_HALF, DOOR[1], 0.02);
      leaf.holes.push(glaze(parts, side, [d - 0.395, d + 0.395], [1.86, 2.83], 0.08, -0.03));
      add(parts, M.amber, onSide(leaf, side, -0.03));
      add(parts, M.dark, rim(opening, side, 0.002, -0.05), onSide(opening, side, -0.05));
      const h = d + 0.33;
      add(parts, M.rubber, onSide((() => { const s = roundRect(h - 0.055, 1.42, h + 0.055, 1.62, 0.015); s.holes.push(roundRect(h - 0.045, 1.43, h + 0.045, 1.61, 0.012)); return s; })(), side, -0.026),
        onSide(roundRect(h - 0.02, 1.46, h + 0.03, 1.58, 0.01), side, -0.026));
      // The folding step under it, and its brackets.
      add(parts, M.amber, box(d - 0.56, d + 0.56, 0.4, 0.425, z - side * 0.2, z + side * 0.07));
      for (const e of [-0.45, 0.45]) add(parts, M.under, box(d + e - 0.02, d + e + 0.02, 0.41, 0.62, z - side * 0.16, z - side * 0.12));
      add(parts, M.amber, box(d + side * 0.47, d + side * 0.57, 0.88, 0.95, z, z + side * 0.03));
    }
    if (car === "motor") {
      wall.holes.push(glaze(parts, side, BARRED, GLASS, 0.09, 0, 0.03));
      for (const y of [2.1, 2.34, 2.58]) add(parts, M.trim, box(BARRED[0], BARRED[1], y - 0.008, y + 0.008, z - side * 0.035, z - side * 0.02));
      const [g0, g1] = CAB_GLASS[side], half = CAB_GLASS_Y[0] + 0.4;
      wall.holes.push(glaze(parts, side, [g0, g1], CAB_GLASS_Y, 0.09, 0, 0.045), glaze(parts, side, QUARTER, QUARTER_Y, 0.05, 0, 0.03, M.amber, false));
      const sash = roundRect(g0, CAB_GLASS_Y[0], g1, CAB_GLASS_Y[1], 0.09);
      sash.holes.push(roundRect(g0 + 0.03, CAB_GLASS_Y[0] + 0.03, g1 - 0.03, CAB_GLASS_Y[1] - 0.03, 0.07));
      add(parts, M.trim, onSide(sash, side, 0.004), box(g0, g1, half - 0.015, half + 0.015, z - side * 0.01, z + side * 0.008));
      if (side > 0) {
        const slot = roundRect(CAB_DOOR[0] - 0.008, SOLE + 0.04, CAB_DOOR[1] + 0.008, 3.07, 0.07);
        slot.holes.push(roundRect(CAB_DOOR[0], SOLE + 0.048, CAB_DOOR[1], 3.062, 0.063));
        add(parts, M.rubber, onSide(slot, side, 0.003));
        const rail = CAB_DOOR[0] - 0.09, out = z + side * 0.055;
        add(parts, M.amber, rod([rail, 1.24, out], [rail, 2.3, out], 0.016), rod([rail, 1.24, out], [rail, 1.2, z], 0.016), rod([rail, 2.3, out], [rail, 2.34, z], 0.016),
          box(CAB_DOOR[0] + 0.15, CAB_DOOR[1] - 0.12, 1.2, 1.215, z, z + side * 0.02), box(CAB_DOOR[0] + 0.15, CAB_DOOR[1] - 0.12, 1.235, 1.245, z, z + side * 0.015));
        for (const y of [1.45, 2.0, 2.7]) add(parts, M.amber, box(CAB_DOOR[1] - 0.005, CAB_DOOR[1] + 0.02, y, y + 0.13, z, z + side * 0.018));
        add(parts, M.steel, box(CAB_DOOR[0] + 0.02, CAB_DOOR[0] + 0.1, 1.72, 1.8, z, z + side * 0.035), rod([CAB_DOOR[0] + 0.06, 1.75, z + side * 0.05], [CAB_DOOR[0] + 0.16, 1.71, z + side * 0.05], 0.012));
      } else {
        // Three groups of pressed louvres instead of the door.
        for (const [y0, n] of [[2.88, 4], [2.66, 4], [2.46, 3]]) for (let i = 0; i < n; i++) add(parts, M.amber, rod([YELLOW + 0.03, y0 + i * 0.045, z + 0.006], [YELLOW + 0.27, y0 + i * 0.045, z + 0.006], 0.013, 8));
      }
      // A gutter over the cab side, and the mirror on its arm.
      add(parts, M.amber, box(YELLOW, NOSE_X - 0.62, 3.1, 3.125, z - side * 0.02, z + side * 0.035));
      const mx = QUARTER[1] + 0.02, mz = z + side * 0.13;
      add(parts, M.rubber, new THREE.CapsuleGeometry(0.09, 0.27, 6, 18).scale(1.05, 1, 0.62).translate(mx - 0.06, 2.68, mz));
      add(parts, M.hose, rod([mx + 0.1, 3.0, z], [mx + 0.02, 3.0, mz], 0.018), rod([mx + 0.02, 3.0, mz], [mx - 0.05, 2.84, mz], 0.018), box(mx + 0.06, mx + 0.14, 2.93, 3.07, z, z + side * 0.03));
    }
    add(parts, body, onSide(wall, side, 0));

    // The rubber bead under the gutter, then the roof up to its centre line.
    add(parts, M.rubber, box(from, car === "motor" ? YELLOW : to, CANT - 0.012, CANT + 0.018, z - side * 0.02, z + side * 0.012));
    const arch = (m: THREE.Material, x0: (y: number) => number, x1: (y: number) => number, uvY?: number) => add(parts, m, surface(22, 2, (r, c) => {
      const y = CANT + (CREST - CANT) * Math.sin((Math.PI / 2) * (r / 21)), x = c ? x1(y) : x0(y);
      return [x, y, side * halfWidth(y), x, uvY ?? y];
    }, side < 0));
    if (car === "motor") { arch(M.roof, () => from, () => YELLOW); arch(M.amber, () => YELLOW, noseBack); }
    else arch(M.roof, () => from, () => to);
  }

  /** The raised air-conditioning box over a door, "the hump": louvres in its sides, fans in its lid. */
  function hump(parts: Parts, centre: number, louvres: Record<Side, 1 | 2>) {
    const low = 3.2, top = 3.925, half = 1.4, lean = 0.2;
    const zAt = (y: number) => 1.445 - 0.285 * ((y - low) / (top - low)), xAt = (y: number) => half - lean * ((y - low) / (top - low));
    for (const s of [-1, 1] as const) {
      add(parts, M.roofBox, surface(2, 2, (r, c) => { const y = r ? top : low; return [centre + (c ? 1 : -1) * xAt(y), y, s * zAt(y), 0, 0]; }, s < 0));
      // Its ends lean inwards and are cut to the roof's arch.
      add(parts, M.roofBox, surface(2, 25, (r, c) => {
        const k = (c / 24) * 2 - 1, y0 = r ? top : Math.min(top, CANT + (CREST - CANT) * (1 - Math.min(1, Math.abs(k) * 1.445 / HALF_WIDTH_M) ** 2.6) ** (1 / 2.6) - 0.02);
        return [centre + s * xAt(y0), y0, k * (r ? zAt(top) : Math.min(1.445, zAt(Math.max(low, y0)))), 0, 0];
      }, s > 0));
      const two = louvres[s] === 2, wide = two ? 1.36 : 0.68, y0 = 3.32, y1 = 3.78;
      const slab = (m: THREE.Material, a: number, b: number, ya: number, yb: number, off: number) => add(parts, m, surface(2, 2, (r, c) => { const y = r ? yb : ya; return [c ? b : a, y, s * (zAt(y) + off), 0, 0]; }, s < 0));
      const from = centre - (s > 0 ? (two ? 0.74 : 0.1) : (two ? 0.62 : 0.58));
      slab(M.dark, from, from + wide, y0, y1, 0.004);
      for (let i = 0; i < 10; i++) slab(M.roofBox, from + 0.02, from + wide - 0.02, y0 + 0.02 + i * 0.047, y0 + 0.042 + i * 0.047, 0.018);
      if (two) slab(M.roofBox, from + 0.66, from + 0.7, y0 - 0.02, y1 + 0.02, 0.024);
    }
    const lid = xAt(top) + 0.01, w = zAt(top) + 0.01;
    add(parts, M.roofBox, box(centre - lid, centre + lid, top, TOP_M - 0.012, -w, w));
    for (const s of [-1, 1]) {
      add(parts, M.dark, box(centre + s * lid - 0.012, centre + s * lid + 0.012, top - 0.005, top + 0.012, -w, w));
      for (let i = 0; i < 6; i++) add(parts, M.roofBox, box(centre + s * lid - 0.02, centre + s * lid + 0.02, top - 0.02, TOP_M - 0.008, -w + 0.12 + i * 0.41, -w + 0.16 + i * 0.41));
    }
    add(parts, M.dark, box(centre - lid, centre + lid, TOP_M - 0.013, TOP_M - 0.008, -0.012, 0.012));
    for (const [dx, dz] of [[0.42, 0.45], [-0.28, 0.45]]) add(parts, M.dark, new THREE.CylinderGeometry(0.3, 0.3, 0.012, 36).translate(centre + dx, TOP_M - 0.006, dz));
  }

  /** One saloon through all three windows' runs, with its seats in pairs. */
  function saloon(parts: Parts, car: Car) {
    const { body: [from, to] } = PLAN[car], x0 = from + 0.1, x1 = car === "motor" ? at(19.2) : to - 0.1, HALF = 1.33, floor = 1.22, top = 3.3;
    for (const side of [1, -1] as const) {
      // Faces inwards, so the near wall drops out of its own window.
      const wall = (lo: number, hi: number) => add(parts, M.wall, surface(2, 2, (r, c) => [c ? x1 : x0, r ? hi : lo, side * HALF, 0, 0], side > 0));
      wall(floor, GLASS[0] - 0.03); wall(GLASS[1] + 0.03, top);
      add(parts, M.tubes, box(x0, x1, top - 0.06, top - 0.03, side * 0.5, side * 0.6));
    }
    add(parts, M.ceiling, box(x0, x1, top, top + 0.02, -HALF, HALF));
    for (const x of [x0, x1]) add(parts, M.ceiling, box(x - 0.01, x + 0.01, floor, top, -HALF, HALF));
    add(parts, M.floor, box(x0, x1, floor - 0.03, floor, -HALF, HALF));
    const rows = (a: number, b: number) => {
      for (let x = a; x + 0.55 < b; x += 0.86) for (const z of [-1.04, -0.56, 0.56, 1.04]) {
        add(parts, M.seat, box(x, x + 0.1, floor + 0.42, floor + 1.15, z - 0.215, z + 0.215), box(x, x + 0.45, floor + 0.34, floor + 0.46, z - 0.215, z + 0.215));
      }
    };
    rows(at(0.6), at(6.3)); rows(at(8.6), car === "motor" ? at(12.2) : at(14.2)); rows(at(16.6), car === "motor" ? at(18.9) : at(22));
    // Lobbies at the doors, and the toilet's blank wall behind the narrow window.
    for (const d of PLAN[car].doors) for (const s of [-1, 1]) for (const z of [-1, 1]) add(parts, M.ceiling, box(d + s * 0.72 - 0.015, d + s * 0.72 + 0.015, floor, top, z * 0.42, z * HALF));
  }

  /** The bogie as photographed under 212 and 217: a deep-bellied frame, coil springs either side of each box, an air bag over the middle. */
  function bogie(parts: Parts, centre: number, out: Side) {
    const half = AXLES_M / 2, R = 0.445, track = gaugeM / 2 + 0.1, frameZ = 1.12;
    const coil = (x: number, y0: number, y1: number, z: number, r: number) => {
      const turns = 4, n = turns * 12, pts = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2 * turns; return new THREE.Vector3(x + Math.cos(a) * r, y0 + (y1 - y0) * (i / n), z + Math.sin(a) * r); });
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.02, 6);
    };
    for (const s of [-1, 1] as const) {
      const z = s * frameZ, P3 = (dx: number, y: number, dz: number): Vec => [centre + dx, y, z + s * dz];
      const outline: Pair[] = [[0, 0.32], [0.55, 0.32], [0.72, 0.42], [0.86, 0.74], [1.72, 0.78], [1.74, 0.88], [0.82, 0.92], [0.55, 0.64], [0, 0.6]];
      const beam = new THREE.Shape([...outline, ...outline.slice(1, -1).reverse().map(([x, y]): Pair => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
      add(parts, M.frame, new THREE.ExtrudeGeometry(beam, { depth: 0.16, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).translate(centre, 0, z - 0.08));
      // Air bag, its damper, and the sand box beyond.
      add(parts, M.under, new THREE.SphereGeometry(1, 28, 16).scale(0.33, 0.17, 0.3).translate(centre, 0.79, z - s * 0.02), rod(P3(0, 0.6, -0.02), P3(0, 0.68, -0.02), 0.26, 26));
      add(parts, M.hose, rod(P3(out * 0.42, 0.42, 0.13), P3(out * 0.42, 0.74, 0.13), 0.055, 16), rod(P3(out * 0.42, 0.74, 0.13), P3(out * 0.42, 0.95, 0.13), 0.04, 16), rod(P3(out * 0.55, 0.45, 0.12), P3(out * 0.55, 0.95, 0.12), 0.014));
      const bx = -out * 0.62, hop = new THREE.Shape([[bx - 0.26, 0.72], [bx + 0.26, 0.72], [bx + 0.21, 0.92], [bx - 0.21, 0.92]].map(([x, y]) => new THREE.Vector2(x, y)));
      const spout = new THREE.Shape([[bx - 0.26, 0.72], [bx - 0.06, 0.52], [bx + 0.06, 0.52], [bx + 0.26, 0.72]].map(([x, y]) => new THREE.Vector2(x, y)));
      for (const shape of [hop, spout]) add(parts, M.frame, new THREE.ExtrudeGeometry(shape, { depth: 0.24, bevelEnabled: false }).translate(centre, 0, s > 0 ? z - 0.02 : z - 0.22));
      add(parts, M.steel, box(centre + bx - 0.12, centre + bx + 0.12, 0.87, 0.9, z + s * 0.2, z + s * 0.235));
      for (const e of [-1, 1]) {
        const dx = e * half;
        add(parts, M.wheel, new THREE.LatheGeometry(wheelProfile(R), 48).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(centre + dx, R, s * track));
        add(parts, M.frame, box(centre + dx - 0.46, centre + dx + 0.46, 0.3, 0.355, z - 0.1, z + 0.1), rod(P3(dx, R, -0.1), P3(dx, R, 0.1), 0.17, 22));
        add(parts, M.steel, rod(P3(dx, R, 0.1), P3(dx, R, 0.17), 0.115, 22), rod(P3(dx, R, 0.17), P3(dx, R, 0.185), 0.085, 22));
        for (const k of [-0.32, 0.32]) add(parts, M.under, coil(centre + dx + k, 0.36, 0.74, z, 0.085), rod(P3(dx + k, 0.36, 0), P3(dx + k, 0.76, 0), 0.045, 10));
        // The link to the frame above the box, and the lifeguard or brake gear outside it.
        add(parts, M.frame, box(centre + dx - e * 0.07 - 0.045, centre + dx - e * 0.07 + 0.045, 0.52, 0.82, z + s * 0.08, z + s * 0.12), box(centre + e * (half + 0.62), centre + e * (half + 0.7), 0.42, 0.86, z - 0.05, z + 0.07));
        add(parts, M.hose, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(...P3(dx, R, 0.19)), new THREE.Vector3(...P3(dx + e * 0.3, 0.36, 0.2)), new THREE.Vector3(...P3(dx + e * 0.42, 0.93, 0.1))), 16, 0.014, 6));
        add(parts, M.under, box(centre + e * (half - R - 0.12), centre + e * (half - R - 0.04), R - 0.14, R + 0.12, s * (track - 0.08), s * (track + 0.08)));
      }
    }
    for (const e of [-1, 1]) add(parts, M.wheel, rod([centre + e * half, R, -track], [centre + e * half, R, track], 0.09, 16));
    // Only the axle nearer the middle of the car is driven, through a bevel box.
    add(parts, M.under, box(centre - 0.36, centre + 0.36, 0.42, 0.74, -1.05, 1.05), rod([centre - out * half, R, -0.22], [centre - out * half, R, 0.22], 0.26, 20));
  }

  /** What the report's plan shows between the bogies, measured from the front of the body. */
  function underfloor(parts: Parts) {
    const x = (s: number) => NOSE_X - s, U = M.under;
    const block = (a: number, b: number, y0: number, z0: number, z1: number) => add(parts, U, box(x(b), x(a), y0, 0.93, z0, z1));
    for (const s of [8.4, 13.2]) { block(s, s + 1.5, 0.5, -0.72, 0.55); for (let i = 0; i < 6; i++) add(parts, U, rod([x(s + 0.16 + i * 0.23), 0.56, 0.55], [x(s + 0.16 + i * 0.23), 0.56, 0.72], 0.07, 12)); }
    for (const s of [6.8, 15.65]) block(s, s + 0.65, 0.48, -0.42, 0.42);
    // The shafts from each engine to the inner axle beside it.
    for (const [a, b] of [[4.5, 6.8], [7.45, 8.4], [14.7, 15.65], [16.3, 18.6]]) add(parts, U, rod([x(a), 0.55, 0], [x(b), 0.6, 0], 0.045, 10));
    equipment((m, ...g) => add(parts, m, ...g), M, x(11.75), x(10.85), 0.46, 1.05);
    add(parts, U, rod([x(12.05), 0.68, -1.0], [x(12.05), 0.68, 0.95], 0.21, 22));
    // Radiators, one each side, with their fans; the battery box and the air tanks.
    block(5.45, 6.75, 0.5, -1.32, -0.72); block(16.45, 17.5, 0.5, 0.72, 1.32); block(12.3, 13.8, 0.55, -1.32, -0.75);
    for (const [s, z] of [[14.75, 1.22], [8.6, -1.22]] as const) add(parts, M.steel, new THREE.CylinderGeometry(0.27, 0.24, 0.12, 30).rotateX(Math.PI / 2).translate(x(s), 0.62, z));
    add(parts, U, rod([x(14.85), 0.7, -1.12], [x(16.0), 0.7, -1.12], 0.19, 22));
    // The exhausts run along the right to a silencer.
    add(parts, M.hose, rod([x(8.3), 0.72, 1.05], [x(10.2), 0.62, 1.14], 0.085, 16), rod([x(12.4), 0.6, 1.12], [x(14.4), 0.72, 1.0], 0.085, 16));
    add(parts, U, rod([x(10.2), 0.62, 1.12], [x(11.0), 0.62, 1.12], 0.2, 24), rod([x(11.8), 0.6, 1.12], [x(12.5), 0.6, 1.12], 0.2, 24));
    for (const [s, z] of [[9.0, 1.28], [9.5, 1.28], [12.9, 1.28], [10.1, -1.28], [9.4, -1.28]]) add(parts, U, box(x(s) - 0.2, x(s) + 0.2, 0.62, 0.93, z - 0.08, z + 0.08));
    for (const [s, z] of [[4.95, 1.34], [5.15, 1.34], [17.9, -1.34]]) add(parts, M.red, box(x(s) - 0.02, x(s) + 0.02, 0.68, 0.84, z - 0.02, z + 0.02));
  }

  /** The trailer's: the set that feeds the lights and the air conditioning, its radiator, batteries and air. */
  function trailerFloor(parts: Parts) {
    const U = M.under, block = (a: number, b: number, y0: number, z0: number, z1: number) => add(parts, U, box(at(a), at(b), y0, 0.93, z0, z1));
    block(9.4, 11.7, 0.46, -0.75, 0.75); block(12.1, 13.1, 0.5, 0.7, 1.3); block(12.0, 13.9, 0.55, -1.3, -0.72);
    equipment((m, ...g) => add(parts, m, ...g), M, at(16.7), at(17.5), 0.52, 1.0);
    add(parts, M.steel, new THREE.CylinderGeometry(0.25, 0.22, 0.1, 30).rotateX(Math.PI / 2).translate(at(12.6), 0.7, 1.33));
    for (const z of [-1.02, 1.02]) add(parts, U, rod([at(8.5), 0.7, z], [at(9.9), 0.7, z], 0.17, 22));
    add(parts, M.hose, rod([at(11.7), 0.62, 0.4], [at(14.3), 0.7, 0.4], 0.06, 14));
    for (const [x, z] of [[10.6, 1.28], [11.2, 1.28], [10.2, -1.28], [11.4, -1.28]]) block(x - 0.2, x + 0.2, 0.62, z - 0.08, z + 0.08);
  }

  function carBody(car: Car, plate: string): Parts {
    const parts: Parts = new Map(), { body: [from, to], length, doors } = PLAN[car];
    bodySide(parts, car, 1, skin(car, 1, plate));
    bodySide(parts, car, -1, skin(car, -1, plate));
    // Turned round, a car's box shows the same faces: one panel of louvres right ahead, two behind.
    hump(parts, doors[1], { 1: 1, [-1]: 2 });
    hump(parts, doors[0], { 1: 2, [-1]: 1 });
    // A duct and a round vent behind the leading box, on the right.
    const v = doors[1] - 1.85;
    add(parts, M.roofBox, box(v - 0.3, v + 0.42, 3.45, 3.9, 0.35, 1.05), new THREE.CylinderGeometry(0.2, 0.24, 0.42, 26).translate(v + 0.05, 3.72, -0.05));
    add(parts, M.dark, box(v - 0.36, v + 0.45, 3.9, 3.925, 0.3, 1.1), new THREE.CylinderGeometry(0.26, 0.26, 0.05, 26).translate(v + 0.05, 3.94, -0.05));
    saloon(parts, car);
    if (car === "motor") add(parts, M.ceiling, box(YELLOW - 0.02, YELLOW, 1.2, 3.4, -1.38, 1.38), box(YELLOW, NOSE_X - 0.6, 1.17, 1.2, -1.38, 1.38));

    for (const x of car === "motor" ? [from] : [from, to]) {
      const out = x < length / 2 ? -1 : 1, plane = x < length / 2 ? 0 : length;
      add(parts, M.dark, surface(26, 2, (r, c) => { const y = SKIRT + (CREST - 0.004 - SKIRT) * (r / 25); return [x, y, (c ? 1 : -1) * halfWidth(y), 0, 0]; }));
      add(parts, M.grey, box(Math.min(x, x + out * 0.012), Math.max(x, x + out * 0.012), SKIRT, CANT, -1.4, 1.4));
      // Between the roofs, a black apron a little below them.
      for (const s of [-1, 1] as const) {
        add(parts, M.rubber, surface(16, 2, (r, c) => { const y = CANT - 0.02 + (CREST - 0.06 - CANT) * Math.sin((Math.PI / 2) * (r / 15)); return [c ? Math.max(x, plane) : Math.min(x, plane), y, s * Math.max(0, halfWidth(y + 0.05) - 0.03), 0, 0]; }, s < 0),
          box(x - 0.006, x + 0.006, SKIRT, CANT, s * (HALF_WIDTH_M - 0.02), s * (HALF_WIDTH_M + 0.002)));
      }
      add(parts, M.dark, box(Math.min(x, plane), Math.max(x, plane), 1.0, 3.6, -1.3, 1.3), box(Math.min(x, plane), Math.max(x, plane), 0.82, 0.96, -0.12, 0.12));
    }
    bogie(parts, PIVOT_IN[car], -1);
    bogie(parts, PIVOT_IN[car] + PIVOTS_M, 1);
    add(parts, M.under, box(from, car === "motor" ? to - 0.9 : to, 0.93, 1.02, -1.35, 1.35));
    return parts;
  }

  function motorCar(plate: string): Built {
    const parts = carBody("motor", plate);
    underfloor(parts);
    // ── Under the front: plough, coupler, hoses and the two rubbing plates ──
    add(parts, M.plough, surface(4, 13, (r, c) => {
      const k = r / 3, z = (c / 12) * 2 - 1;
      return [NOSE_X - 0.24 - 0.2 * Math.abs(z) ** 3 + 0.03 * Math.sin(k * Math.PI), 0.24 + 0.43 * k, z * (1.08 + 0.1 * k), 0, 0];
    }, true));
    for (const z of [-0.8, 0.8]) add(parts, M.under, box(NOSE_X - 0.75, NOSE_X - 0.35, 0.45, 0.9, z - 0.05, z + 0.05));
    for (const s of [-1, 1]) add(parts, M.grey, new THREE.ExtrudeGeometry(roundRect(-0.18, 0.88, 0.18, 1.28, 0.05), { depth: 0.05, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }).rotateY(Math.PI / 2).translate(noseSurfaceX(1.1, 0.9) + 0.01, 0, s * 0.88));
    const cy = 1.13, face = MOTOR_M;
    add(parts, M.dark, box(NOSE_X - 0.62, NOSE_X - 0.58, SKIRT, 1.52, -0.78, 0.78));
    add(parts, M.hose, box(face - 0.12, face - 0.02, cy - 0.19, cy + 0.19, -0.25, 0.25), rod([face - 0.16, 1.4, -0.24], [face - 0.16, 1.4, 0.24], 0.07, 22), box(face - 0.75, face - 0.12, cy - 0.09, cy + 0.1, -0.1, 0.1),
      rod([face - 0.02, cy + 0.01, 0.12], [face + 0.06, cy + 0.01, 0.12], 0.11, 26, 0.055), box(face - 0.1, face - 0.03, cy - 0.3, cy - 0.19, -0.1, 0.14));
    add(parts, M.dark, rod([face - 0.03, cy + 0.01, -0.12], [face - 0.008, cy + 0.01, -0.12], 0.105, 26));
    add(parts, M.red, rod([face - 0.05, cy - 0.25, -0.03], [face + 0.04, cy - 0.42, -0.3], 0.013));
    const hose = (...p: Vec[]) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q))), 48, 0.028, 10);
    for (const s of [-1, 1]) add(parts, M.hose, hose([NOSE_X - 0.1, 1.42, s * 0.66], [NOSE_X - 0.02, 1.2, s * 0.67], [NOSE_X + 0.02, 0.92, s * 0.62], [NOSE_X + 0.03, 0.77, s * 0.48], [NOSE_X + 0.02, 0.86, s * 0.34], [NOSE_X - 0.02, 1.1, s * 0.31], [NOSE_X - 0.08, 1.34, s * 0.29]));
    // Wipers hang from the brow, parked towards the middle of each pane.
    for (const z of [-0.78, 0.78]) {
      const p = (y: number, w: number, off = 0.03): Vec => [noseSurfaceX(y, w) + off, y, w];
      for (const d of [0, 0.05]) add(parts, M.dark, rod(p(3.19, z - d, 0.05), p(2.66, z - 0.33 - d, 0.02), 0.009));
      add(parts, M.dark, rod(p(2.98, z - 0.4, 0.008), p(2.36, z - 0.4, 0.008), 0.009), box(noseSurfaceX(3.18, z) - 0.02, noseSurfaceX(3.18, z) + 0.07, 3.15, 3.21, z - 0.1, z + 0.05));
    }
    // Aerials on a tray just behind the yellow, and the horns beside it.
    add(parts, M.roofBox, box(YELLOW - 1.05, YELLOW - 0.3, 3.83, 3.855, -0.28, 0.28), rod([YELLOW - 0.65, 3.85, 0], [YELLOW - 0.65, 3.97, 0], 0.045, 14, 0.028), rod([YELLOW - 0.12, CREST - 0.02, -0.3], [YELLOW - 0.12, 3.88, -0.3], 0.04, 14, 0.026));
    for (const [dx, z] of [[-1.0, -0.24], [-1.0, 0.24], [-0.35, -0.24], [-0.35, 0.24]]) add(parts, M.roofBox, rod([YELLOW + dx, 3.7, z], [YELLOW + dx, 3.84, z], 0.014));
    return merge(parts, occlusion);
  }

  function trailerCar(plate: string): Built {
    const parts = carBody("trailer", plate);
    trailerFloor(parts);
    return merge(parts, occlusion);
  }

  // The shared loft leaves no points across the middle of a front as square as this one.
  const outline = Array.from({ length: 2001 }, (_, i) => {
    const t = (i / 1000 - 1) * (Math.PI / 2), k = (Math.abs(Math.cos(t)) ** ROUNDNESS + Math.abs(Math.sin(t)) ** ROUNDNESS) ** (-1 / ROUNDNESS);
    return { across: k * Math.sin(t), deep: Math.max(0, k * Math.cos(t)), run: 0 };
  });
  for (let i = 1; i <= 2000; i++) outline[i].run = outline[i - 1].run + Math.hypot((outline[i].across - outline[i - 1].across) * HALF_WIDTH_M, (outline[i].deep - outline[i - 1].deep) * CORNER);
  const COLS = 257, ROWS = 220, columns = Array.from({ length: COLS }, (_, c) => outline.find((o) => o.run >= (c / (COLS - 1)) * outline[2000].run - 1e-9)!);
  const mask = surface(ROWS, COLS, (r, c) => {
    const y = SKIRT + FRONT_H * (r / (ROWS - 1)), z = halfWidth(y) * columns[c].across;
    return [noseBack(y) + CORNER * columns[c].deep - noseInset(y, z), y, z, THREE.MathUtils.clamp(0.5 - z / FRONT_W, 0.004, 0.996), r / (ROWS - 1)];
  }, true);

  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = { white: glowing(0xfff0d2, 4), red: glowing(0xff1408, 1.6), offWhite: standard(0x9aa1a6, 0.12, 0.5), offRed: standard(0x4a1214, 0.15) };
  const halo = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,240,210,0.9)"); g.addColorStop(0.18, "rgba(255,228,186,0.3)"); g.addColorStop(1, "rgba(255,214,160,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const front = (l: Layer, w: number, number = "") => canvasTexture(w, Math.round((w * FRONT_H) / FRONT_W), (c) => paintFront(c, l, number), l === "colour");
  const finish = front("finish", 1024);

  function cab(built: Built, number: string, state: "head" | "tail" | null): THREE.Group {
    const car = toGroup(built);
    const face = new THREE.Mesh(mask, worn(new THREE.MeshPhysicalMaterial({
      map: front("colour", 2560, number), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1, clearcoat: 0.25, clearcoatRoughness: 0.3,
    }), 0.28, 0.28, 0.012));
    face.castShadow = face.receiveShadow = true;
    car.add(face);
    const disc = (y: number, z: number, r: number, m: THREE.Material, deep: number, glow = 0.85) => {
      const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateY(Math.PI / 2), m), ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.007, 8, 30).rotateY(Math.PI / 2), M.steel);
      for (const it of [lens, ring]) it.position.set(noseSurfaceX(y, z) - deep, y, z);
      car.add(lens, ring);
      if (m !== LENS.white) return;
      const g = new THREE.Sprite(halo);
      g.scale.setScalar(glow);
      g.position.set(NOSE_X + 0.04, y, z);
      car.add(g);
    };
    const white = state === "head" ? LENS.white : LENS.offWhite, red = state === "tail" ? LENS.red : LENS.offRed;
    for (const s of [-1, 1]) {
      disc(HEAD_Y, s * 0.115, 0.088, white, 0.035, 0.5);
      disc(LAMP_Y, s * (LAMP_Z + 0.052), 0.054, white, 0.035);
      disc(LAMP_Y, s * (LAMP_Z - 0.058), 0.044, red, 0.035);
      for (const d of [-0.045, 0.045]) disc(MARK_Y, s * MARK_Z + d, 0.031, state === "tail" ? LENS.red : LENS.offRed, 0.018);
    }
    return car;
  }

  // Leading motor car, trailer, trailing motor car: 592.204 and 592.221.
  const NUMBERS = [
    { lead: "96-71-9-592-208-3", trailer: "90-71-7-592-204-2", rear: "96-71-9-592-207-5" },
    { lead: "96-71-9-592-242-2", trailer: "90-71-7-592-221-6", rear: "96-71-9-592-241-4" },
  ];
  const made = NUMBERS.map(() => null as { lead: Built; trailer: Built; rear: Built } | null);
  return {
    lengthM: UNIT_M,
    contactWireM: WIRE_M,
    build(index, count) {
      const k = index % NUMBERS.length, plate = NUMBERS[k];
      const built = made[k] ??= { lead: motorCar(plate.lead), trailer: trailerCar(plate.trailer), rear: motorCar(plate.rear) };
      const front = (p: string) => `${p.slice(12, 15)}M`;
      // Hang each car from the middle of its bogies, which is what the track steers.
      const hang = (body: THREE.Group, car: Car, ahead: number, turned: boolean) => {
        const middle = PIVOT_IN[car] + PIVOTS_M / 2, { length } = PLAN[car];
        body.position.x = turned ? middle : -middle;
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind: ahead + (turned ? middle : length - middle), pivot: PIVOTS_M / 2, lengthM: car === "motor" ? MOTOR_BODY_M : TRAILER_BODY_M };
      };
      return [
        hang(cab(built.lead, front(plate.lead), index === 0 ? "head" : null), "motor", 0, false),
        hang(toGroup(built.trailer), "trailer", MOTOR_M, false),
        hang(cab(built.rear, front(plate.rear), index === count - 1 ? "tail" : null), "motor", MOTOR_M + TRAILER_M, true),
      ];
    },
  };
};
