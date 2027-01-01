// UNIT MODEL — CP LE 5600 and its Intercidades: the locomotive's exterior, in metres,
// ahead of six Corail coaches (coach-corail.ts).
//
// Sourced: length, bogie spacing, wheelbase, width, buffer height and the 4.30 m over the
// lowered pantographs, as written on the dimensioned drawings (trainlogistic.com, eg-5600
// and CP5600esq); wheels off the datasheet; the bogie off the maker's drawing on the same
// site. The front, cab side, body line, skirts and grilles were MEASURED off five
// photographs solved together, with the lenses' own focal lengths (±0.03 m, ±0.1 m along
// the middle of the body): the drawing is up to 0.1 m off them in height. The crown of
// the cab roof, 4.08 m, lies between the two. Livery as photographed from 2018 to 2023. ESTIMATED: roof
// equipment, underframe, and the shape of the buffers, which are round on some of the class.
//
// The formation and every number are those of IC 723 on 23 January 2020 (GPIAAF report
// RI2021/03, table 2), away from Lisbon: second class leading, first class at the end. Towards
// Lisbon the first class leads, as the sets are not turned: at Santa Apolónia it stands by the
// buffers. That the sets of the south and of Guarda stand the same way about is ASSUMED.
//
// Car-local axes: x from the rear buffers towards the front, y up from the rail head, z to
// the right of travel. Most lengths here are metres behind the front buffers, called b.

import * as THREE from "three";

import { burning } from "./lamps.ts";
import { fillText } from "./lettering.ts";
import { foldingMirror } from "./mirrors.ts";
import { box, canvasTexture, cpMark, lerpTable, merge, noseLoft, pantograph, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { COACH_BOGIE_GAP_M, COACH_M, coil, corailCoaches, drawgear, wheel } from "./coach-corail.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { Trip, UnitModel } from "../content/trains.ts";
import type { Corail } from "./coach-corail.ts";
import type { MakeCoach } from "./coach-corail-blender.ts";
import type { Piece } from "./joining.ts";
import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

export const LOCO_M = 20.44, LOCO_HALF_WIDTH = 1.5, OVER_PANTOGRAPHS_M = 4.3, LOCO_WHEEL_R = 0.625, LOCO_BOGIE_IN = 4.97;
const BUFFER_Y = 1.04, CONTACT_WIRE_M = 5.5;
export const NUMBER = "5616-6";
export const COACHES: Corail[] = [
  { kind: "second", number: 24, uic: "61 94 219 7013-5" }, { kind: "second", number: 23, uic: "61 94 219 7026-7" },
  { kind: "second", number: 22, uic: "61 94 219 7036-6" }, { kind: "second", number: 21, uic: "61 94 219 7001-0" },
  { kind: "bar", number: 81, uic: "61 94 859 7010-4" }, { kind: "first", number: 11, uic: "61 94 199 7006-3" },
];

/** What the plates on the coaches say, which stay on them for the way back. */
function routeOf({ origin, destination }: Trip): string {
  const [from, to] = [origin, destination].map((it) => it.split(/ [-–] |,| \(/)[0]).map((it) => (it.startsWith("Lisboa") ? "Lisboa" : it.startsWith("Porto") ? "Porto" : it));
  return to === "Lisboa" ? `${to} - ${from} - ${to}` : `${from} - ${to} - ${from}`;
}

// Heights: foot of the red front, top of the dark band, shoulder, roof deck, crown of the cab roof.
const LIP = 1.38, BAND = 1.505, SHOULDER = 3.26, DECK = 3.86, CROWN = 4.08, SOLE = 1.05;
const GREY_FROM = 3.39, CHEEK_TO = 2.17;                  // b where the red ends, and where the sides stop drawing in
const PINCH = 0.94;                                       // the front is this much of the body's width
const LOW = 0.24;

const BODY: Pair[] = [[0, 1.5], [SHOULDER, 1.5], [3.3, 1.477], [3.8, 1.19], [3.835, 1.13], [DECK, 1.02]];
const CAB: Pair[] = [[0, 1.5], [SHOULDER, 1.5], [3.3, 1.477], [3.8, 1.17], [3.87, 1.08], [3.93, 0.97], [3.99, 0.82], [4.035, 0.6], [4.065, 0.36], [CROWN, 0.02]];
const half = (y: number) => lerpTable(CAB, y);

// The front in side view: [y, b] on the centre line.
const NOSE: Pair[] = [
  [1.3, 0.585], [LIP, 0.565], [1.57, 0.53], [1.81, 0.465], [1.965, 0.4], [2.0, 0.395], [2.06, 0.415], [2.55, 0.685], [3.36, 1.03], [3.6, 1.14], [3.7, 1.21], [3.78, 1.3], [3.84, 1.41], [3.89, 1.56], [3.94, 1.79], [4.02, 2.4], [CROWN, 2.84],
];
const ROUNDNESS = 5, DISH = 0.055;                        // the front is slightly bowed besides its rounded corners
const nose = (y: number) => [-0.02, -0.01, 0, 0.01, 0.02].reduce((a, d) => a + lerpTable(NOSE, y + d), 0) / 5;
/** Where the cab roof ends: the red's edge up the slope, then the drop to the deck. */
const redTo = (y: number) => lerpTable([[SHOULDER, GREY_FROM], [DECK, 2.98], [CROWN, 2.9]], y);
const depth = (y: number) => Math.max(0.01, Math.min(0.5, redTo(y) - nose(y) - 0.02 - DISH * half(y) ** 2));
const cheekFrom = (y: number) => nose(y) + depth(y) + DISH * (half(y) * PINCH) ** 2;
const BAND_FROM = 0.93, BAND_PINCH = 0.946;
/** How far the sides have drawn in, `b` behind the buffers; the dark band runs on past the red, a little proud of it. */
const pinch = (y: number, b: number) => (y <= BAND
  ? 1 - (1 - BAND_PINCH) * Math.max(0, (CHEEK_TO - b) / (CHEEK_TO - BAND_FROM))
  : 1 - (1 - PINCH) * Math.max(0, Math.min(1, (CHEEK_TO - b) / (CHEEK_TO - cheekFrom(y)))));

/** Where the front's surface is at (y, z). */
function frontB(y: number, z: number): number {
  const k = (1 - Math.min(1, Math.abs(z) / (half(y) * PINCH)) ** ROUNDNESS) ** (1 / ROUNDNESS);
  return nose(y) + depth(y) * (1 - k) + DISH * z * z;
}
/** The same, asked for the other way about: how far out it is, `b` behind the buffers. */
function frontZ(y: number, b: number): number {
  let z = half(y) * PINCH;
  for (let i = 0; i < 4; i++) z = half(y) * PINCH * (1 - THREE.MathUtils.clamp(1 - (b - nose(y) - DISH * z * z) / depth(y), 0, 1) ** ROUNDNESS) ** (1 / ROUNDNESS);
  return z;
}

const smooth = THREE.MathUtils.smoothstep;
const LAMPS = { z0: 0.525, z1: 0.994, y0: 1.567, y1: 1.81, head: 0.66, tail: 0.875, y: 1.69 }, TOP = { z: 0.245, y0: 3.384, y1: 3.685, lamp: 0.117, y: 3.535 };
const SCREEN: Pair[] = [[1.03, 2.554], [1.036, 3.15], [0.93, 3.336]];
/** The mirror's cover, folded in: its two edges, each as (y, b). */
const MIRROR = { ahead: [[2.705, 1.21], [3.05, 1.2], [3.1, 1.24]] as Pair[], behind: [[2.705, 1.36], [2.76, 1.4], [3.1, 1.42]] as Pair[] };
const MIRROR_EDGE = [...MIRROR.ahead, ...MIRROR.behind.toReversed()];
/** The pin it turns on, and how far it does (degrees): 0.16 m past the side of the front, on 5618 at Entroncamento. */
const MIRROR_PIN = { b: 1.1, z: 1.29 }, MIRROR_OUT = 47;
const screenHalf = (y: number) => (y <= 3.15 ? 1.033 : 1.036 - 0.57 * (y - 3.15));

/** Windscreen and lamps are let into the front. */
function inset(y: number, z: number): number {
  const az = Math.abs(z), glass = Math.min(screenHalf(y) - az, y - SCREEN[0][1], SCREEN[2][1] - y);
  const low = Math.min(LAMPS.z1 - az, az - LAMPS.z0, y - LAMPS.y0, LAMPS.y1 - y), high = Math.min(TOP.z - az, y - TOP.y0, TOP.y1 - y);
  return DISH * z * z + 0.012 * smooth(glass, 0, 0.02) + 0.03 * smooth(low, 0, 0.02) + 0.025 * smooth(high, 0, 0.02);
}

// ── Painted surfaces ─────────────────────────────────────────────────────

type Layer = "colour" | "finish";
const RED = "#c9141c", GREY = 0x9d9e9b, BAND_GREY = 0x44494e;
const FRONT_W = 4.2, FRONT_LOW = 1.3, FRONT_H = CROWN - FRONT_LOW, SEAM = 1.2;

/** The front unrolled: across it in metres, then back along each cheek past the seam. */
function paintFront(ctx: CanvasRenderingContext2D, layer: Layer) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / FRONT_W, 0, 0, height / FRONT_H, width / 2, 0);
  const Y = (y: number) => CROWN - y, pick = (colour: string, finish: string) => (layer === "colour" ? colour : finish);
  const PAINT = "rgb(0,88,0)", GLASS = "rgb(0,12,60)", MATT = "rgb(0,150,20)";
  const rect = (fill: string, x0: number, y0: number, x1: number, y1: number, r = 0) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(Math.min(x0, x1), Y(y1), Math.abs(x1 - x0), y1 - y0, r); ctx.fill(); };
  ctx.fillStyle = pick(RED, PAINT);
  ctx.fillRect(-FRONT_W / 2, 0, FRONT_W, FRONT_H);
  // The underside of the crease, and the soot the pantographs leave down the middle.
  if (layer === "colour") {
    const g = ctx.createLinearGradient(0, Y(1.99), 0, Y(LIP));
    g.addColorStop(0, "rgba(60,0,4,0.2)"); g.addColorStop(1, "rgba(50,0,4,0.32)");
    ctx.fillStyle = g; ctx.fillRect(-FRONT_W / 2, Y(1.99), FRONT_W, 1.99 - FRONT_LOW);
    const s = ctx.createLinearGradient(-0.5, 0, 0.5, 0);
    s.addColorStop(0, "rgba(60,50,48,0)"); s.addColorStop(0.5, "rgba(60,50,48,0.3)"); s.addColorStop(1, "rgba(60,50,48,0)");
    ctx.fillStyle = s; ctx.fillRect(-0.5, 0, 1, 0.65);
  }
  const screen = (grow: number, fill: string) => {
    ctx.fillStyle = fill; ctx.beginPath();
    for (const s of [1, -1]) for (const [z, y] of s > 0 ? SCREEN : [...SCREEN].reverse()) ctx.lineTo(s * (z + grow), Y(y + (y === SCREEN[0][1] ? -grow : y === SCREEN[2][1] ? grow : 0)));
    ctx.fill();
  };
  screen(0.005, pick("#0c0d0e", MATT)); screen(-0.035, pick("#141a1d", GLASS));
  rect(pick("#0c0d0e", MATT), -0.04, 2.56, 0.04, 3.33);
  rect(pick("#1f282c", GLASS), -0.97, 3.08, -0.05, 3.29); rect(pick("#1f282c", GLASS), 0.05, 3.08, 0.97, 3.29);
  rect(pick("#0d0e0f", MATT), -TOP.z, TOP.y0, TOP.z, TOP.y1, 0.01); rect(pick("#4a4d4e", GLASS), -TOP.z + 0.035, TOP.y0 + 0.04, TOP.z - 0.035, TOP.y1 - 0.04, 0.01);
  for (const s of [-1, 1]) {
    rect(pick("#0d0e0f", MATT), s * LAMPS.z0, LAMPS.y0, s * LAMPS.z1, LAMPS.y1, 0.01);
    rect(pick("#3a3a36", GLASS), s * (LAMPS.z0 + 0.03), LAMPS.y0 + 0.03, s * (LAMPS.z1 - 0.03), LAMPS.y1 - 0.03, 0.01);
    // The hollow that the mirror's cover shuts.
    ctx.fillStyle = pick("#120506", MATT); ctx.strokeStyle = pick("#5e0a0e", MATT); ctx.lineWidth = 0.016;
    ctx.beginPath();
    for (const [y, b] of MIRROR_EDGE) ctx.lineTo(s * (half(y) * PINCH + b - frontB(y, SEAM)), Y(y));
    ctx.closePath(); ctx.stroke(); ctx.fill();
    for (let i = 0; i < 6; i++) rect(pick("#3d0508", MATT), s * 0.355, 1.59 + i * 0.037, s * 0.505, 1.607 + i * 0.037);
  }
  if (layer !== "colour") return;
  ctx.fillStyle = "#e9e9e5"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  fillText(ctx, "700 0.14px Helvetica, Arial, sans-serif", NUMBER, 0.795, Y(1.504), 0.43);
}

function paintSoiling(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas, H = CROWN - LOW;
  ctx.fillStyle = "rgb(18,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / LOCO_M, 0, 0, height / H, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => CROWN - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, LOCO_M, LOW, 1.45, 0.62);
  for (let i = 0; i < 170; i++) fade(rnd(3.4, LOCO_M - 3.4), rnd(0.01, 0.05), SHOULDER, rnd(1.6, 2.9), rnd(0.03, 0.16));
  for (const b of [LOCO_BOGIE_IN, LOCO_M - LOCO_BOGIE_IN]) for (let i = 0; i < 34; i++) fade(b + rnd(-2.4, 2.4), rnd(0.05, 0.4), 0.9, rnd(1.2, 1.9), rnd(0.06, 0.24));
  ctx.fillStyle = "rgba(0,255,0,0.5)";
  for (const x of [LOCO_M / 2 - 2.4, LOCO_M / 2 + 2.4]) ctx.fillRect(x, Y(SHOULDER), 0.006, SHOULDER - BAND);
  ctx.fillRect(0, Y(BAND), LOCO_M, 0.008);
}

// Lettering, drawn once and set on both sides: [x, y, width, height] on the sheet, metres.
const SHEET = { w: 2.6, h: 1.3 };
const SIGN = { mark: [0.02, 0.02, 0.74, 0.42], makers: [0.8, 0.02, 0.4, 0.26], one: [1.24, 0.02, 0.12, 0.14], two: [1.4, 0.02, 0.12, 0.14], length: [1.56, 0.02, 0.44, 0.2], uic: [0.02, 0.5, 1.2, 0.13], bolt: [2.04, 0.02, 0.14, 0.18] } as const;
function paintSigns(ctx: CanvasRenderingContext2D) {
  const k = ctx.canvas.width / SHEET.w;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  cpMark(ctx, SIGN.mark[0] + 0.37, SIGN.mark[1] + 0.21, 0.72);
  const say = (text: string, x: number, y: number, h: number, font = "700", most = 9) => { fillText(ctx, `${font} ${h / 0.72}px Helvetica, Arial, sans-serif`, text, x, y, most); };
  ctx.fillStyle = "#e6e3d8"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  say("SIEMENS", 1.0, 0.075, 0.0432, "700", 0.3); say("KRAUSS MAFFEI", 0.99, 0.145, 0.036, "italic 700", 0.36); say("SOREFAME", 1.03, 0.21, 0.036, "700", 0.26);
  say("1", 1.3, 0.13, 0.0936); say("2", 1.46, 0.13, 0.0936);
  say("20.44m", 1.78, 0.09, 0.0432); say("10.50m", 1.78, 0.165, 0.0432);
  say(`90 94 075 ${NUMBER}`, 0.62, 0.6, 0.072, "600", 1.16);
  ctx.fillStyle = "#d9a51c"; ctx.beginPath();
  for (const [a, b] of [[0.08, 0], [0.02, 0.09], [0.07, 0.08], [0.05, 0.16], [0.12, 0.06], [0.07, 0.07]]) ctx.lineTo(2.04 + a, 0.03 + b);
  ctx.fill();
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (Math.abs(z) > 1.4 || y > BAND) return 0.72 + 0.28 * smooth(y, 0.3, 1.5);
  return (0.24 + 0.76 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

/** A closed outline with its corners turned on a radius. */
function rounded(points: Pair[], r: number): THREE.Shape {
  const pts = points.map(([x, y]) => new THREE.Vector2(x, y)), shape = new THREE.Shape();
  pts.forEach((p, i) => {
    const before = pts[(i + pts.length - 1) % pts.length], after = pts[(i + 1) % pts.length];
    const a = before.clone().sub(p).setLength(r).add(p), b = after.clone().sub(p).setLength(r).add(p);
    if (i) shape.lineTo(a.x, a.y); else shape.moveTo(a.x, a.y);
    shape.quadraticCurveTo(p.x, p.y, b.x, b.y);
  });
  shape.closePath();
  return shape;
}

/** With coaches made by `makeCoach` and a locomotive by `makeLoco`, or with those in code. */
export default (P: TrainProfile, makeCoach?: MakeCoach, makeLoco?: (leads: boolean) => THREE.Group): UnitModel => {
  if (!P.bogie || !P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads bogie and spec.gaugeMm, which the profile does not carry`);
  const { axleGapM, bogieGapM } = P.bogie, gaugeM = P.spec.gaugeMm / 1000;

  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const soiled = { soiling: canvasTexture(2048, 512, paintSoiling, false), lengthM: LOCO_M, low: LOW, high: CROWN };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4d443a) => weather(m, { ...soiled, grime, dust, wave, dirt });
  const both = { side: THREE.DoubleSide };
  /** One slat and the gap beside it. Painted and not modelled: at this pitch, edges would shimmer. */
  const slats = (upright: boolean) => {
    const t = canvasTexture(32, 32, (c) => {
      for (let i = 0; i < 32; i++) { const v = i < 14 ? 104 - Math.abs(i - 6) * 5 : 20; c.fillStyle = `rgb(${v},${v + 2},${v + 5})`; if (upright) c.fillRect(i, 0, 1, 32); else c.fillRect(0, i, 32, 1); }
    }, true);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const M = {
    red: worn(standard(0xc4141b, 0.4, 0, both), 0.45, 0.25, 0.02), grey: worn(standard(GREY, 0.45, 0.1, both), 0.45, 0.2, 0.03),
    band: worn(standard(BAND_GREY, 0.55, 0.1, both), 0.75, 0.35, 0.03), skirt: worn(standard(0x474a4c, 0.6, 0.1, { ...both, vertexColors: true }), 0.95, 0.45, 0.03, 0x5a4a36),
    roof: worn(standard(0x777a7a, 0.7, 0.1, { ...both, vertexColors: true }), 0.5, 0.7, 0, 0x3c342c), grille: worn(standard(0xffffff, 0.7, 0.2, { ...both, map: slats(true) }), 0.3, 0.08), louvre: worn(standard(0xffffff, 0.7, 0.2, { ...both, map: slats(false) }), 0.3, 0.08),
    front: worn(new THREE.MeshPhysicalMaterial({
      map: canvasTexture(3072, 2011, (c) => paintFront(c, "colour"), true), ...(() => { const t = canvasTexture(1024, 670, (c) => paintFront(c, "finish"), false); return { roughnessMap: t, metalnessMap: t }; })(), roughness: 1, metalness: 1,
    }), 0.3, 0.25, 0.015),
    glass: standard(0x12181b, 0.06, 0.35), mirror: standard(0x9aa0a4, 0.06, 1, both), rubber: standard(0x111214, 0.85, 0, both), dark: standard(0x0f1011, 0.95, 0, both),
    steel: worn(standard(0x9b9c9a, 0.4, 0.75, both), 0.5, 0.3), under: worn(standard(0x40382f, 0.85, 0.2, { vertexColors: true }), 0.85, 0.6, 0, 0x544433),
    beam: worn(standard(0x33363a, 0.7, 0.2, both), 0.65, 0.5), wheel: worn(standard(0x5a4b3f, 0.6, 0.5, { vertexColors: true }), 0.6, 0.4, 0, 0x4a3a2c),
    buffer: worn(standard(0x2a2c2f, 0.55, 0.4), 0.5, 0.5), iron: worn(standard(0x6b6964, 0.5, 0.6), 0.6, 0.4), cock: standard(0xb8931f, 0.5), redCock: standard(0xa52a20, 0.5),
    insulator: standard(0x4a2a20, 0.3), pan: standard(0x43464a, 0.5, 0.6), bus: standard(0x9c3326, 0.55), tread: worn(standard(0x2b2d2f, 0.9, 0.3), 0.4, 0.7),
    signs: new THREE.MeshStandardMaterial({ map: canvasTexture(2048, 1024, paintSigns, true), transparent: true, roughness: 0.5 }),
  };
  const X = (b: number) => LOCO_M - b;
  /** A box between two distances behind the buffers. */
  const block = (b0: number, b1: number, y0: number, y1: number, z0: number, z1: number) => box(X(Math.max(b0, b1)), X(Math.min(b0, b1)), y0, y1, z0, z1);

  /** A flat outline, drawn in (b, y), laid on the side: it follows the drawing-in of the cab. */
  function onCheek(shape: THREE.Shape, side: Side, off: number): THREE.BufferGeometry {
    const g = new THREE.ShapeGeometry(shape, 6), p = g.getAttribute("position"), ix = g.getIndex()!;
    for (let i = 0; i < p.count; i++) { const [b, y] = [p.getX(i), p.getY(i)]; p.setXYZ(i, X(b), y, side * (half(Math.min(y, SHOULDER)) * pinch(y, b) + off)); }
    if (side > 0) for (let i = 0; i < ix.count; i += 3) { const b = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, b); }
    g.computeVertexNormals();
    return g;
  }
  const ring = (outer: THREE.Shape, inner: THREE.Shape) => { const r = outer.clone(); r.holes.push(inner); return r; };
  const sheet = (b0: number, y0: number, b1: number, y1: number, r = 0.002) => roundRect(b0, y0, b1, y1, r);
  function sign(put: Put, name: keyof typeof SIGN, side: Side, b: number, y: number, off = 0.004) {
    const [sx, sy, w, h] = SIGN[name], g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute("uv"), p = g.getAttribute("position");
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (sx + uv.getX(i) * w) / SHEET.w, 1 - (sy + (1 - uv.getY(i)) * h) / SHEET.h);
      const x = X(b) + side * p.getX(i), up = y + p.getY(i);
      p.setXYZ(i, x, up, side * (half(up) * pinch(up, LOCO_M - x) + off));
    }
    g.computeVertexNormals();
    put(M.signs, g);
  }

  /** A cover with the mirror on its back, and the arms it turns on, all inside the front but its face. */
  function mirror(side: Side): Piece[] {
    const at = (b: number, y: number, off: number) => [X(b), y, side * (frontZ(y, b) + off), 0, 0], [low, high] = [MIRROR_EDGE[0][0], MIRROR_EDGE[2][0]];
    const sheet = (off: number, inwards: number) => surface(9, 5, (r, c) => {
      const y = low + inwards + (high - low - 2 * inwards) * (r / 8), [b0, b1] = [lerpTable(MIRROR.ahead, y) + inwards, lerpTable(MIRROR.behind, y) - inwards];
      return at(b0 + (b1 - b0) * (c / 4), y, off);
    });
    const rim = surface(2, MIRROR_EDGE.length + 1, (r, c) => { const [y, b] = MIRROR_EDGE[c % MIRROR_EDGE.length]; return at(b, y, r ? 0.005 : -0.014); });
    return [
      { material: M.red, geometry: sheet(0.005, 0) }, { material: M.red, geometry: sheet(-0.014, 0) }, { material: M.red, geometry: rim }, { material: M.mirror, geometry: sheet(-0.016, 0.015) },
      ...[2.93, 3.0].map((y) => ({ material: M.red, geometry: rod([X(MIRROR_PIN.b), y, side * MIRROR_PIN.z], [X(1.3), y, side * 1.385], 0.012) })),
    ];
  }

  /** One cab, built as the leading one. Both are alike, bar their number and what hangs on the hook. */
  function cabEnd(put: Put, cab: "one" | "two", coupling: "held" | "free") {
    const at = (y: number, z: number, off = 0): Vec => [X(frontB(y, z)) + off, y, z];
    const face = noseLoft({
      low: FRONT_LOW, high: CROWN, rows: 130, cols: 141, roundness: ROUNDNESS, back: (y) => X(nose(y) + depth(y)), front: (y) => X(nose(y)),
      half: (y) => half(y) * PINCH, inset, v: (y) => (y - FRONT_LOW) / FRONT_H,
    });
    const p = face.getAttribute("position"), uv = face.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i), along = Math.abs(z) > SEAM ? Math.max(0, X(frontB(y, SEAM)) - p.getX(i)) : 0;
      uv.setX(i, 0.5 - (z + Math.sign(z) * along) / FRONT_W);
    }
    put(M.front, face);

    for (const side of [1, -1] as const) {
      // Those of the cab that leads can turn, and are not put on here.
      if (cab === "two") for (const { material, geometry } of mirror(side)) put(material, geometry);
      // The cheek behind the front, with the window, and the wall with the door.
      put(M.red, surface(80, 6, (r, c) => {
        const y = BAND - 0.01 + (SHOULDER - BAND + 0.01) * (r / 79), from = cheekFrom(y), b = from + (CHEEK_TO + 0.005 - from) * (c / 5);
        return [X(b), y, side * LOCO_HALF_WIDTH * pinch(y, b), 0, 0];
      }, side > 0));
      const pane = (grow: number) => rounded([[1.505 - grow * 1.2, 2.615 - grow], [2.075 + grow, 2.615 - grow], [2.075 + grow, 3.145 + grow], [1.735 - grow * 0.7, 3.145 + grow]], 0.07 + grow * 0.7);
      put(M.red, onCheek(ring(pane(0.06), pane(0.045)), side, 0.01));
      put(M.rubber, onCheek(ring(pane(0.045), pane(0)), side, 0.009), onCheek(ring(pane(0.068), pane(0.06)), side, 0.006));
      put(M.glass, onCheek(pane(0), side, 0.004));
      const wall = sheet(CHEEK_TO, BAND, GREY_FROM, SHOULDER), door = (grow: number) => roundRect(2.385 - grow, 1.587 - grow, 3.0 + grow, 3.195 + grow, 0.06 + grow);
      put(M.red, onCheek(wall, side, 0), onCheek(door(0), side, 0.005));
      put(M.dark, onCheek(ring(door(0.013), door(0)), side, 0.004));
      put(M.steel, onCheek(sheet(2.45, BAND + 0.004, 2.955, 1.572), side, 0.007));
      // Handles in two half-round recesses at the door's leading edge.
      for (const y of [2.35, 1.805]) {
        const well = new THREE.Shape().moveTo(2.4, y - 0.15).lineTo(2.4, y + 0.15).absarc(2.4, y, 0.17, Math.PI / 2, -Math.PI / 2, true);
        put(M.dark, onCheek(well, side, 0.007));
        put(M.red, onCheek(ring(new THREE.Shape().moveTo(2.4, y - 0.17).lineTo(2.4, y + 0.17).absarc(2.4, y, 0.185, Math.PI / 2, -Math.PI / 2, true), well), side, 0.009));
        const z = side * (LOCO_HALF_WIDTH + 0.016);
        put(M.steel, rod([X(2.425), y - 0.06, z], [X(2.425), y + 0.06, z], 0.016), rod([X(2.42), y + 0.01, z], [X(2.54), y + 0.01, z], 0.011));
      }
      // Grab rails sunk in the wall on both sides of the door, down into the band.
      for (const b of [2.275, 3.15]) {
        put(M.dark, onCheek(sheet(b - 0.075, 1.25, b + 0.075, 2.73, 0.01), side, 0.0065));
        for (const [m, y0, y1] of [[M.red, BAND, 2.73], [M.band, 1.25, BAND]] as const) put(m, onCheek(sheet(b - 0.014, y0, b + 0.014, y1), side, 0.012), onCheek(sheet(b - 0.075, y0, b - 0.066, y1), side, 0.012), onCheek(sheet(b + 0.066, y0, b + 0.075, y1), side, 0.012));
      }

      // The dark band, stepping up over the bogie, with the footstep and the shore socket let into it.
      const outline = (points: Pair[]) => new THREE.Shape(points.map(([b, y]) => new THREE.Vector2(b, y))), rise = 0.848 + (SOLE - 0.848) * ((CHEEK_TO - 1.53) / 1.02);
      const band = outline([[CHEEK_TO, rise], [2.55, SOLE], [LOCO_M / 2, SOLE], [LOCO_M / 2, BAND], [CHEEK_TO, BAND]]);
      const foot = roundRect(2.5, 1.18, 2.957, 1.358, 0.02);
      band.holes.push(foot);
      put(M.band, onCheek(band, side, 0.002), onCheek(outline([[BAND_FROM, 0.848], [1.53, 0.848], [CHEEK_TO, rise], [CHEEK_TO, BAND], [BAND_FROM, BAND]]), side, 0.002));
      put(M.dark, onCheek(foot, side, -0.12)); put(M.steel, block(2.51, 2.95, 1.19, 1.205, side * 1.38, side * 1.495));
      for (const b of [1.758, side > 0 ? 8.07 : 7.74]) {
        const y = b < 3 ? 1.145 : 1.34, r = b < 3 ? 0.115 : 0.085, z = side * (LOCO_HALF_WIDTH * pinch(y, b) + 0.004);
        put(M.dark, onCheek(new THREE.Shape().absarc(b, y, r, 0, Math.PI * 2, false), side, 0.004));
        put(M.steel, box(X(b) - 0.018, X(b) + 0.018, y - r * 0.65, y + r * 0.65, z, z + side * 0.022));
      }
      // Skirt ahead of the bogie, drawn in at its foot.
      put(M.skirt, surface(5, 5, (r, c) => {
        const k = r / 4, y = 0.41 + (0.99 - 0.41) * k, lead = 0.93 + 0.2 * (1 - k), tail = lerpTable([[0.41, 2.12], [0.62, 2.13], [0.99, 2.38]], y), b = lead + (tail - lead) * (c / 4);
        const top = lerpTable([[0.93, 0.85], [1.53, 0.85], [2.55, 1.05]], b);
        return [X(b), Math.min(y, top), side * (1.44 - 0.07 * (1 - k) ** 2 - 0.02), 0, 0];
      }, side > 0));
      if (side < 0) sign(put, "mark", side, 1.745, 2.17);              // each cab carries it on its left only
      sign(put, "makers", side, 1.21, 1.3, 0.008); sign(put, cab, side, 3.13, 2.86, 0.014);
      sign(put, "length", side, 3.62, 1.21, 0.006); sign(put, "bolt", side, 3.27, 3.17);

      // The roof's shoulder, over the cab to where the red ends.
      put(M.red, surface(46, 9, (r, c) => {
        const y = SHOULDER + (CROWN - SHOULDER) * Math.sin((Math.PI / 2) * (r / 45)), from = cheekFrom(y), b = from + (redTo(y) - from) * (c / 8);
        return [X(b), y, side * half(y) * pinch(y, b), 0, 0];
      }, side > 0));
      // Lamps: headlamp inside, tail lamp outside; two more over the windscreen.
      put(M.steel, new THREE.TorusGeometry(0.088, 0.008, 6, 28).rotateY(Math.PI / 2).translate(...at(LAMPS.y, side * LAMPS.head, -0.02)));
      const pivot = at(2.505, side * 0.836, 0.03), reach = at(2.86, side * 0.975, 0.035);
      put(M.dark, rod(at(2.505, side * 0.836, -0.01), pivot, 0.022), rod(pivot, reach, 0.011), rod(at(2.6, side * 0.95, 0.02), at(3.16, side * 0.99, 0.02), 0.009));
      const bar = (a: Vec, b: Vec, off: number) => { const [p0, p1]: Vec[] = [[a[0] + off, a[1], a[2]], [b[0] + off, b[1], b[2]]]; put(M.red, rod(a, p0, 0.014), rod(p0, p1, 0.014), rod(p1, b, 0.014)); };
      bar(at(2.345, side * 0.695), at(2.345, side * 1.02), 0.07);
      bar(at(1.62, side * 1.34), at(1.94, side * 1.34), 0.09);
    }
    put(M.red, surface(10, 2, (r, c) => { const y = DECK - 0.02 + (CROWN - DECK + 0.02) * (r / 9); return [X(redTo(y)), y, (c ? 1 : -1) * half(y), 0, 0]; }));
    // Two sockets for the train's lighting cable, on the right of the front only.
    for (const [z, y] of [[0.415, 2.28], [0.265, 2.3]]) put(M.red, rod(at(y, z), at(y, z, 0.09), 0.045, 14), rod(at(y, z, 0.08), at(y - 0.03, z, 0.115), 0.056, 14));

    // ── Under the front ──
    put(M.dark, block(0.8, 1.3, 1.2, LIP + 0.01, -1.2, 1.2), block(0.95, 1.4, 0.7, 1.3, -1.35, 1.35));
    put(M.beam, block(0.42, 0.95, 0.84, 1.3, -1.16, 1.16));
    for (const s of [-1, 1] as const) {
      // Step boxes at the corners, under a tread, with the ladder down from the first.
      const z = s * 1.36, side = new THREE.Shape([[0.13, 0.85], [0.445, 0.85], [0.445, 1.3], [0.13, 1.3]].map(([b, y]) => new THREE.Vector2(X(b), y)));
      side.holes.push(roundRect(X(0.4), 0.93, X(0.18), 1.16, 0.05));
      put(M.beam, new THREE.ExtrudeGeometry(side, { depth: 0.012, bevelEnabled: false }).translate(0, 0, z - 0.006), block(0.13, 0.145, 0.85, 1.3, s * 1.14, z), block(0.43, 0.445, 0.85, 1.3, s * 1.1, z), block(0.13, 0.445, 0.85, 0.865, s * 1.14, z), block(0.455, 0.93, 0.85, 1.27, s * 1.1, s * 1.35));
      put(M.tread, block(0.12, 0.62, 1.3, 1.322, s * 0.62, s * 1.37), block(0.17, 0.4, 0.93, 0.945, s * 1.15, s * 1.35));
      for (const b of [0.16, 0.415]) put(M.beam, rod([X(b), 0.86, z], [X(b), 0.5, z], 0.014)); put(M.tread, block(0.15, 0.425, 0.49, 0.515, s * 1.18, z));
      put(M.beam, surface(3, 2, (r, c) => [X(c ? 0.95 : 0.66), 0.4 + 0.45 * (r / 2), s * (c ? 1.42 : 1.0), 0, 0], s < 0));
    }
    put(M.beam, surface(3, 2, (r, c) => { const k = r / 2; return [X(0.66 - 0.1 * (1 - k)), LOW + (0.84 - LOW) * k, (c ? -1 : 1) * 1.0, 0, 0]; }));
    drawgear(put, M, { face: X(0) - 0.003, out: 1, y: BUFFER_Y, beam: 0.42, headW: 0.64, headH: 0.34, coupling });
    // The multiple-unit cable and its red dummy socket, at the left corner.
    put(M.red, box(X(0.58), X(0.48), 1.56, 1.78, -1.42, -1.33)); put(M.beam, box(X(0.7), X(0.58), 1.6, 1.64, -1.4, -1.34));
    put(M.rubber, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[X(0.53), 1.56, -1.375], [X(0.5), 1.2, -1.41], [X(0.5), 0.8, -1.41], [X(0.54), 0.7, -1.39], [X(0.64), 0.88, -1.36]] as Vec[]).map((v) => new THREE.Vector3(...v))), 30, 0.022, 8));
  }

  /** What does not repeat: the machine room between the cabs, its grilles, and the deck. */
  function middle(put: Put) {
    for (const side of [1, -1] as const) {
      put(M.grey, onCheek(sheet(GREY_FROM, BAND, LOCO_M - GREY_FROM, SHOULDER), side, 0));
      put(M.grey, surface(BODY.length - 1, 13, (r, c) => {
        const y = BODY[r + 1][0], b = redTo(y) + (LOCO_M - 2 * redTo(y)) * (c / 12);
        return [X(b), y, side * lerpTable(BODY, y), 0, 0];
      }, side > 0));
      // Nine grilles a side: two, the wide one with level louvres, then six; the other side runs the other way.
      const runs: Pair[] = [[3.58, 4.84], [4.93, 6.19], [6.28, 8.87], [8.94, 10.19], [10.27, 11.51], [11.6, 12.85], [12.93, 14.18], [14.26, 15.52], [15.6, 16.85]];
      const slope = (b0: number, b1: number, y0: number, y1: number, off: number, m: THREE.Material) => put(m, surface(2, 2, (r, c) => {
        const y = r ? y1 : y0, b = c ? b1 : b0;
        return [side > 0 ? X(b) : b, y + off * 0.5, side * (lerpTable(BODY, y) + off * 0.87), b / 0.052, y / 0.045];
      }));
      runs.forEach(([b0, b1], i) => {
        slope(b0, b1, 3.335, 3.765, 0.006, i === 2 ? M.louvre : M.grille);
        for (const [a0, a1, y0, y1] of [[b0, b1, 3.325, 3.342], [b0, b1, 3.758, 3.775], [b0 - 0.008, b0 + 0.012, 3.325, 3.775], [b1 - 0.012, b1 + 0.008, 3.325, 3.775]]) slope(a0, a1, y0, y1, 0.016, M.grey);
      });
      // The case between the bogies, flush with the band above it.
      const case_ = new THREE.Shape([[7.75, SOLE], [7.98, 0.42], [12.46, 0.42], [12.69, SOLE]].map(([b, y]) => new THREE.Vector2(b, y)));
      put(M.skirt, onCheek(case_, side, -0.02)); put(M.dark, ...[8.94, 11.5].map((b) => block(b, b + 0.012, 0.42, SOLE, side * 1.47, side * 1.484)));
      sign(put, "uic", side, side > 0 ? 10.42 : 10.02, 1.29, 0.006);
    }
    put(M.under, block(7.98, 12.46, 0.43, 1.0, -1.46, 1.46), block(2.4, LOCO_M - 2.4, 1.02, 1.08, -1.44, 1.44));

    // The deck, and what the drawing puts on it: insulators under two bus bars at 4.24 m.
    put(M.roof, block(2.95, LOCO_M - 2.95, DECK - 0.03, DECK, -1.03, 1.03));
    for (const b of [6.3, 7.62, 9.68, 10.76, 12.82, 14.14]) {
      const profile = [[0.05, 0], [0.05, 0.05], ...Array.from({ length: 4 }, (_, i): Pair[] => [[0.055, 0.06 + i * 0.065], [0.13, 0.085 + i * 0.065], [0.055, 0.11 + i * 0.065]]).flat(), [0.05, 0.33], [0, 0.36]];
      put(M.insulator, new THREE.LatheGeometry(profile.map(([a, h]) => new THREE.Vector2(a, h)), 18).translate(X(b), DECK, 0));
    }
    for (const [a, b] of [[6.1, 9.85], [10.6, 14.35]]) put(M.bus, rod([X(a), 4.24, 0], [X(b), 4.24, 0], 0.02));
    put(M.bus, rod([X(9.85), 4.24, 0], [X(10.6), 4.24, 0], 0.014));
    for (const [b0, b1, top, w, z] of [[6.85, 7.3, 4.08, 0.3, 0.55], [8.2, 9.3, 3.98, 0.42, -0.45], [11.1, 12.3, 3.98, 0.42, 0.45], [13.1, 13.6, 4.08, 0.3, -0.55]]) put(M.roof, block(b0, b1, DECK, top, z - w, z + w));
    put(M.roof, new THREE.CylinderGeometry(0.1, 0.13, 0.24, 20).translate(X(3.2), DECK + 0.12, -0.4));
    for (const s of [-1, 1]) put(M.roof, block(3.2, LOCO_M - 3.2, DECK, DECK + 0.02, s * 0.97, s * 0.93));
  }

  /** The bogie off the maker's drawing: a high frame over the wheels, two tall springs in a low cradle, a triangular link on every axlebox. */
  function running(put: Put, b: number, outward: Side) {
    const centre = X(b), halfGap = axleGapM / 2, R = LOCO_WHEEL_R, track = gaugeM / 2 + 0.1;
    for (const s of [-1, 1] as const) {
      const z = s * 1.12, at = (dx: number, y: number, dz = 0): Vec => [centre + dx, y, z + s * dz];
      const plate = (points: Pair[], from: number, thick: number) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: thick, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 })
        .translate(centre, 0, s > 0 ? z + from : z - from - thick);
      const under: Pair[] = [[2.66, 0.84], [2.1, 0.92], [1.32, 0.94], [0.86, 0.76], [0.52, 0.55]];
      put(M.under, plate([[-2.66, 1.0], [-2.3, 1.03], [2.3, 1.03], [2.66, 1.0], ...under, ...[...under].reverse().map(([x, y]): Pair => [-x, y])], -0.1, 0.11));
      // Cradle, its springs, and the lower links out to the axleboxes.
      put(M.under, plate([[-0.42, 0.36], [0.42, 0.36], [0.46, 0.5], [-0.46, 0.5]], 0.02, 0.14), box(centre - 0.44, centre + 0.44, 0.47, 0.5, z - 0.13, z + 0.17), plate([[-0.08, 0.5], [0.08, 0.5], [0, 0.62]], 0.12, 0.02),
        ...[-1, 1].map((e) => plate(([[0.42, 0.37], [1.02, 0.35], [1.1, 0.4], [1.08, 0.46], [0.9, 0.45], [0.44, 0.52]] as Pair[]).map(([x, y]) => [e * x, y]), 0.04, 0.07)),
        ...[-0.2, 0.2].map((dx) => coil(centre + dx, z + s * 0.02, 0.51, 1.04, 0.115, 0.024, 6)), rod(at(0.47, 0.52, 0.1), at(0.47, 0.98, 0.1), 0.038, 12), rod(at(0.47, 0.7, 0.1), at(0.47, 0.99, 0.1), 0.055, 14));
      // Yaw damper to a bracket on the body, and the hanger on the other side.
      const y0 = 0.84, damper = outward * 0.72;
      put(M.under, rod(at(damper, y0, 0.22), at(damper + outward * 0.48, y0, 0.22), 0.062, 16), rod(at(damper + outward * 0.46, y0, 0.22), at(damper + outward * 0.78, y0, 0.22), 0.038, 12), box(centre + damper - 0.05, centre + damper + 0.02, 0.72, 0.96, s * 1.14, s * 1.4));
      put(M.band, plate([[damper + outward * 0.72, 0.76], [damper + outward * 0.86, 0.76], [damper + outward * 1.04, 1.08], [damper + outward * 0.72, 1.08]], 0.26, 0.05), plate([[-outward * 0.86, 0.66], [-outward * 0.7, 0.66], [-outward * 0.66, 1.1], [-outward * 0.9, 1.1]], 0.3, 0.05));
      for (const e of [-1, 1]) {
        const dx = e * halfGap;
        put(M.wheel, wheel(centre + dx, R, s * track, s));
        put(M.under, plate([[-0.13, 0.31], [0.13, 0.31], [0.2, 0.12], [0.48, -0.2], [0.5, -0.3], [0.3, -0.3], [0.13, -0.16], [-0.13, -0.16], [-0.3, -0.3], [-0.5, -0.3], [-0.48, -0.2], [-0.2, 0.12]].map(([x, y]): Pair => [dx + x, R - 0.03 + y]), 0.05, 0.05),
          rod(at(dx, R, 0.04), at(dx, R, 0.15), 0.165, 24), rod(at(dx, R, 0.15), at(dx, R, 0.2), 0.12, 20), rod(at(dx - 0.09, R + 0.29, 0.02), at(dx - 0.09, R + 0.29, 0.13), 0.06, 14),
          coil(centre + dx - 0.36, z + s * 0.03, 0.4, 0.86, 0.09, 0.02, 6), coil(centre + dx + 0.36, z + s * 0.03, 0.4, 0.86, 0.09, 0.02, 6),
          rod(at(dx + e * 0.62, 0.36, 0.06), at(dx + e * 0.5, 0.88, 0.06), 0.045, 12),
          rod(at(dx + e * 0.7, 0.2, -0.16), at(dx + e * 0.82, 0.7, -0.1), 0.022, 8), box(centre + dx + e * 0.82, centre + dx + e * 1.04, 0.42, 0.95, s * 0.95, s * 1.2));
        put(M.rubber, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([at(dx, R, 0.21), at(dx + 0.2, 0.36, 0.24), at(dx + 0.42, 0.42, 0.22), at(dx + 0.46, 0.96, 0.18)]).map((v) => new THREE.Vector3(...v))), 20, 0.014, 6));
      }
      // The driver's footstep on the outer end: an open frame.
      const [f0, f1] = [centre + outward * 1.98, centre + outward * 2.42], zf = s * 1.4;
      for (const y of [0.52, 0.92]) put(M.under, box(Math.min(f0, f1), Math.max(f0, f1), y - 0.02, y + 0.02, s * 1.2, zf));
      for (const x of [f0, f1]) put(M.under, box(x - 0.02, x + 0.02, 0.5, 0.94, s * 1.2, zf));
    }
    for (const e of [-1, 1]) {
      const x = centre + e * halfGap;
      put(M.wheel, rod([x, R, -track], [x, R, track], 0.1, 16));
      put(M.under, rod([x - e * 0.62, 0.62, -0.5], [x - e * 0.62, 0.62, 0.5], 0.33, 22));       // the motor
    }
    put(M.under, box(centre - 0.4, centre + 0.4, 0.5, 1.0, -1.02, 1.02));
  }

  /** The leading pantograph, folded: its knee over the cab, its head behind. */
  function lowered(put: Put, b: number) {
    const x = X(b), z0 = 0.55, base = DECK;
    for (const dx of [-0.6, 0.6]) for (const s of [-1, 1]) put(M.insulator, new THREE.CylinderGeometry(0.045, 0.06, 0.24, 14).translate(x + dx, base + 0.12, s * z0), ...[0.06, 0.12, 0.18].map((h) => new THREE.CylinderGeometry(0.085, 0.085, 0.014, 16).translate(x + dx, base + h, s * z0)));
    const knee: Vec = [x + 1.22, 4.17, 0], head = OVER_PANTOGRAPHS_M;
    put(M.pan, ...[-1, 1].map((s) => box(x - 0.68, x + 0.68, base + 0.24, base + 0.29, s * z0 - 0.03, s * z0 + 0.03)), box(x - 0.62, x - 0.5, base + 0.22, base + 0.3, -z0, z0), box(x + 0.5, x + 0.6, base + 0.22, base + 0.28, -z0, z0),
      rod([x - 0.56, base + 0.3, 0], knee, 0.05, 14, 0.036), rod([x - 0.2, base + 0.26, 0.12], [knee[0] - 0.14, knee[1] - 0.05, 0.06], 0.016), rod([x + 0.55, base + 0.25, -0.2], [x - 0.3, base + 0.25, -0.2], 0.06, 14),
      ...[-1, 1].map((s) => rod([knee[0], knee[1] + 0.03, s * 0.02], [x - 0.42, head - 0.13, s * 0.27], 0.02)), rod([x - 0.42, head - 0.13, -0.5], [x - 0.42, head - 0.13, 0.5], 0.02));
    for (const dx of [-0.58, -0.28]) put(M.pan, box(x + dx - 0.02, x + dx + 0.02, head - 0.035, head, -0.55, 0.55), ...[-1, 1].flatMap((s) => [rod([x + dx, head - 0.02, s * 0.55], [x + dx, head - 0.09, s * 0.78], 0.016), rod([x + dx, head - 0.09, s * 0.78], [x + dx, head - 0.23, s * 0.88], 0.014), rod([x - 0.42, head - 0.13, s * 0.42], [x + dx, head - 0.03, s * 0.42], 0.012)]));
  }

  // Lenses, lit at the front only.
  const on = burning(0xfff0d2, 4), offWhite = standard(0xb4b8b6, 0.12, 0.4), offRed = standard(0x8a4a12, 0.18);

  const made = new Map<boolean, Built>(), mirrors = ([1, -1] as const).map((side) => foldingMirror(side > 0 ? "right" : "left", { x: X(MIRROR_PIN.b), z: side * MIRROR_PIN.z, inDeg: 0, outDeg: side * MIRROR_OUT }, mirror(side)));
  function body(leads: boolean): Built {
    const parts: Parts = new Map(), put: Put = (m, ...g) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
    const about: Put = (m, ...g) => put(m, ...g.map((it) => it.rotateY(Math.PI).translate(LOCO_M, 0, 0)));
    cabEnd(put, "one", leads ? "free" : "held"); cabEnd(about, "two", "held");
    middle(put);
    running(put, LOCO_BOGIE_IN, 1); running(about, LOCO_BOGIE_IN, 1);
    lowered(put, 4.15); pantograph(put, M, 4.15, CONTACT_WIRE_M, DECK);
    return merge(parts, occlusion);
  }

  function locomotive(leads: boolean): THREE.Group {
    if (!made.has(leads)) made.set(leads, body(leads));
    const loco = toGroup(made.get(leads)!).add(...mirrors.map((it) => it.clone()));
    for (const leading of [true, false]) for (const s of [-1, 1]) for (const [z, y, r, kind] of [[LAMPS.head, LAMPS.y, 0.085, "head"], [LAMPS.tail, LAMPS.y, 0.075, "tail"], [TOP.lamp, TOP.y, 0.078, "head"]] as const) {
      const b = frontB(y, z), lens = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateY(Math.PI / 2), kind === "tail" ? offRed : leading && leads ? on : offWhite);
      const lean = Math.atan2(frontB(y + 0.05, z) - frontB(y - 0.05, z), 0.1);
      lens.rotation.z = lean;
      const group = new THREE.Group().add(lens);
      lens.position.set(X(b) - 0.018, y, s * z);
      if (!leading) { group.rotation.y = Math.PI; group.position.x = LOCO_M; }
      loco.add(group);
    }
    loco.position.x = -LOCO_M / 2;
    return new THREE.Group().add(loco);
  }

  const coach = makeCoach ?? corailCoaches(gaugeM);
  return {
    lengthM: LOCO_M + COACHES.length * COACH_M,
    contactWireM: CONTACT_WIRE_M,
    variant: (trip) => (trip.origin.startsWith("Lisboa") ? "" : "turned") + (makeCoach ? routeOf(trip) : ""),
    build(index, count, trip) {
      const turned = !!trip && !trip.origin.startsWith("Lisboa"), route = trip && routeOf(trip);
      return [
        { object: (makeLoco ?? locomotive)(index === 0), behind: LOCO_M / 2, pivot: bogieGapM / 2, lengthM: LOCO_M - 0.9 },
        ...(turned ? COACHES.toReversed() : COACHES).map((it, i) => ({ object: coach(it, turned ? -1 : 1, index === count - 1 && i === COACHES.length - 1, route), behind: LOCO_M + COACH_M * (i + 0.5), pivot: COACH_BOGIE_GAP_M / 2, lengthM: COACH_M - 0.4 })),
      ];
    },
  };
};
