// UNIT MODEL — CP LD 1400 on the MiraDouro: a class 1400 diesel, a Sorefame and three
// Schindlers, in metres.
//
// Which end leads: towards Pocinho the short hood does (train 865 photographed at Pinhão),
// and towards Porto the long one (IR 868, and an arrival at Campanhã), as the locomotive
// runs round its coaches without being turned. The coaches stand as IR 868 shows them, and
// towards Pocinho the other way about.
//
// Sourced: lengths, bogie and axle spacing, widths over the cab and the steps, and the
// heights of the roof, the running plate and the buffers, as written on the dimensioned
// sketch (trainlogistic.com, CP1400esq). Everything along the side is SCALED off the
// coloured drawing (eg-1400), and heights, hood width and front were MEASURED off four
// photographs of 1436 and 1455 solved together (±0.04 m); the drawing is about 5 % too tall.
// ESTIMATED off photographs: bogies, underframe, roof gear, the inside of the cab and the
// right-hand side, where the drawing is all there is.
//
// Car-local axes: x from the rear coupling plane forwards, y up from the rail head, z right.
// Along the side, `s` below is metres back from the leading buffers, as on the drawing.

import * as THREE from "three";

import { box, canvasTexture, lerpTable, merge, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { BODY_M as SCHINDLER_BODY_M, LENGTH_M as SCHINDLER_M, makeSchindler, PIVOTS_M as SCHINDLER_PIVOTS_M } from "./coach-schindler.ts";
import { LENGTH_M as SOREFAME_M, makeSorefame, PIVOTS_M as SOREFAME_PIVOTS_M } from "./coach-sorefame.ts";
import { cpRibbon } from "./cp-logo.ts";
import { brakeHoses, buffers, coil, hose, screwCoupling, sideplate, wheelset } from "./drawgear.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { Trip, UnitModel } from "../content/trains.ts";
import type { Pair, Parts, Put, Side, Vec } from "./shapes.ts";

export const LOCO_M = 12.72, BODY_M = 11.58, PIVOTS_M = 6.55, AXLES_M = 2.36, CAB_WIDTH_M = 3.0, STEPS_WIDTH_M = 3.26, ROOF_M = 4.355, PLATE_M = 1.407;
export const TRAIN_M = LOCO_M + SOREFAME_M + 3 * SCHINDLER_M;
const WHEEL_R = 0.475, BUFFER_Y = 1.05, GAP = (LOCO_M - BODY_M) / 2;
const NUMBER = "1436";                                        // photographed on this train
const CONTACT_WIRE_M = 5.5;                                   // of no use to a diesel; the outside view wants one

// ── The hoods: one section and one rounded end for both ──────────────────
export const HOOD_HALF_M = 1.11;
const FACE = 0.49, BOW = 0.17, SIDE_R = 0.15, TOP_R = 0.22;   // the end's middle, and how it falls away to its edges
const SECTION: Pair[] = [[0, 3.665], [0.3, 3.635], [0.55, 3.57], [0.8, 3.48], [0.95, 3.41], [1.04, 3.34], [1.09, 3.26], [HOOD_HALF_M, 3.16]];
const HOOD_TOP = SECTION[0][1];
/** Top of the hood at a distance from the centre line. */
const crown = (z: number) => lerpTable(SECTION, Math.abs(z));
const hoodHalf = (y: number) => lerpTable(SECTION.map(([z, h]): Pair => [h, z]).reverse(), y);
/** How far behind the end's middle its surface is at (z, y). */
function fall(z: number, y: number): number {
  const a = Math.max(0, Math.abs(z) - (HOOD_HALF_M - SIDE_R)) / SIDE_R, b = Math.max(0, y - (crown(z) - TOP_R)) / TOP_R, p = Math.min(1, Math.hypot(a, b));
  const r = p ? (SIDE_R * a * a + TOP_R * b * b) / (a * a + b * b) : 0;
  return BOW * (z / HOOD_HALF_M) ** 2 + r * (1 - Math.sqrt(1 - p * p));
}
/** The rounded end, its middle at x = 0, facing +x. Its texture is the front seen square on. */
function hoodEnd(low: number): THREE.BufferGeometry {
  return surface(72, 65, (r, c) => {
    const y = low + (HOOD_TOP - low) * Math.sin((Math.PI / 2) * (r / 71)), z = hoodHalf(y) * Math.sin((Math.PI / 2) * (c / 32 - 1));
    return [-fall(z, y), y, z, 0.5 - z / 2.4, (y - PLATE_M) / (HOOD_TOP - PLATE_M)];
  }, true);
}
/** Sides and top, from the end back to `length` metres behind its middle. */
function hoodShell(low: number, length: number): THREE.BufferGeometry {
  const half: Pair[] = [[HOOD_HALF_M, low], ...Array.from({ length: 24 }, (_, i): Pair => { const y = 3.16 + (HOOD_TOP - 3.16) * Math.sin((Math.PI / 2) * (i / 23)); return [hoodHalf(y), y]; })];
  const over = [...half, ...half.slice(0, -1).reverse().map(([z, y]): Pair => [-z, y])];
  return surface(over.length, 2, (r, c) => { const [z, y] = over[r]; return [c ? -fall(z, y) : -length, y, z, c ? 0 : -length, r * 0.1]; });
}
/** The leading hood as the Driver sees it over the desk: its end's middle at x = 0. */
export const shortHood = () => [hoodEnd(3.0), hoodShell(3.0, 1.5)];
export const longHood = () => [hoodEnd(3.0), hoodShell(3.0, LOCO_M - FACE - 2 * CAB_MID + 1.99)];
export const HOOD_FACE_M = FACE;
export const longHoodLeads = (trip?: Pick<Trip, "origin">) => trip?.origin === "Pocinho";

// ── The cab, the same at both ends about its middle ──────────────────────
export const CAB_MID = 3.19;
const HALF = CAB_WIDTH_M / 2, WAIST = 3.42;
const ROOF: Pair[] = [[0, ROOF_M], [0.4, 4.329], [0.75, 4.263], [1.1, 4.15], [1.35, 4.045], [1.45, 3.985], [HALF, 3.91], [HALF + 0.005, 3.86]];
const roofAt = (z: number) => lerpTable(ROOF, Math.abs(z));
/** Metres back to the front wall: a shallow V, upright to the waist and leaning back above it. */
export const windscreenAt = (y: number, z: number) => 2.0 + 0.18 * Math.abs(z) + Math.max(0, y - WAIST) * 0.26;
/** One windscreen's glass, (z, y); its foot follows the hood. The other is its mirror image. */
export const WINDSCREEN: Pair[] = [[0.29, 3.84], [0.55, 3.775], [0.8, 3.675], [1.0, 3.565], [1.16, 3.475], [1.3, 3.47], [1.415, 3.56], [1.425, 3.75], [1.4, 3.91], [1.1, 4.035], [0.75, 4.15], [0.45, 4.21], [0.29, 4.225]];
const SIDE_WINDOW = [2.36, 3.14, 3.35, 3.87] as const, SPLIT = 2.84, CAB_DOOR = [3.47, 1.69, 4.02, 3.45] as const;

const X = (s: number) => LOCO_M - s;
/** Bars through points, and boxes given by their distance back from the short hood's buffers. */
const shapers = (put: Put) => ({
  rail: (m: THREE.Material, r: number, ...p: Vec[]) => { for (let i = 1; i < p.length; i++) put(m, rod(p[i - 1], p[i], r, 8)); },
  block: (m: THREE.Material, s0: number, s1: number, y0: number, y1: number, z0: number, z1: number) => put(m, box(X(s1), X(s0), y0, y1, z0, z1)),
});
/** What stands up on the long hood, in the way of a Driver who looks along it. */
export function longHoodTop(put: Put, M: Record<"orange" | "dark" | "fin" | "brown" | "roof", THREE.Material>) {
  const { rail, block } = shapers(put);
  for (const side of [1, -1]) {
    for (const s of [6.5, 7.44, 8.36]) put(M.orange, ...[0, 1, 2, 3, 4, 5].map((i) => { const a = i * 0.17, b = a + 0.17; return rod([X(s), crown(a) + 0.012, side * a], [X(s), crown(b) + 0.012, side * b], 0.016, 6); }));
    for (const s of [6.75, 7.15, 7.7, 8.1]) rail(M.orange, 0.013, [X(s - 0.14), 3.4, side * 1.0], [X(s - 0.1), 3.45, side * 1.05], [X(s + 0.1), 3.45, side * 1.05], [X(s + 0.14), 3.4, side * 1.0]);
    block(M.dark, 11.38, 11.88, 3.34, 3.54, side * 0.9, side * 1.095);
  }
  // The fan opening over the radiator, its mesh on ribs, and the exhaust.
  const patch = (m: THREE.Material, s0: number, s1: number, halfZ: number, lift: number, lens: boolean) => put(m, surface(19, 25, (r, c) => {
    const k = c / 12 - 1, s = (s0 + s1) / 2 + ((s1 - s0) / 2) * k, w = halfZ * (lens ? Math.sqrt(Math.max(0, 1 - k * k)) : 1), z = w * (1 - r / 9);
    return [X(s), crown(z) + lift, z, 0, 0];
  }, true));
  patch(M.orange, 9.0, 11.0, 0.98, 0.02, false); patch(M.dark, 9.16, 10.88, 0.86, 0.028, true);
  for (let i = -3; i <= 3; i++) { const w = 0.86 * Math.sqrt(1 - (i / 4) ** 2), s = 10.02 + i * 0.215; put(M.fin, ...[-3, -2, -1, 0, 1, 2].map((k) => rod([X(s), crown((w * k) / 3) + 0.04, (w * k) / 3], [X(s), crown((w * (k + 1)) / 3) + 0.04, (w * (k + 1)) / 3], 0.009, 6))); }
  {
    const foot: Pair = [4.34, 4.66], head: Pair = [4.16, 4.45], y0 = 3.6, y1 = 4.3;
    for (const z of [-0.2, 0.2]) put(M.brown, surface(2, 2, (r, c) => [X((r ? head : foot)[c]), r ? y1 : y0, z, 0, 0]));
    for (const c of [0, 1]) put(M.brown, surface(2, 2, (r, k) => [X((r ? head : foot)[c]), r ? y1 : y0, k ? 0.2 : -0.2, 0, 0]));
    block(M.roof, 4.17, 4.43, 4.3, 4.41, -0.17, 0.17); block(M.dark, 4.2, 4.4, 4.405, 4.415, -0.14, 0.14); block(M.orange, 4.34, 4.72, 3.6, 3.68, -0.27, 0.27);
  }
}

type Layer = "colour" | "finish";
const ORANGE = "#e2540c";
/** The striped end, in metres from its foot; white bands climb to the onlooker's right. */
function paintEnd(ctx: CanvasRenderingContext2D, layer: Layer) {
  const { width, height } = ctx.canvas, H = HOOD_TOP - PLATE_M, top = 3.25;
  ctx.fillStyle = layer === "colour" ? ORANGE : "rgb(0,100,0)"; ctx.fillRect(0, 0, width, height);
  if (layer !== "colour") return;
  ctx.setTransform(width / 2.4, 0, 0, height / H, width / 2, 0);
  const Y = (y: number) => HOOD_TOP - y;
  ctx.save();
  ctx.beginPath(); ctx.rect(-HOOD_HALF_M, Y(top), 2 * HOOD_HALF_M, top - PLATE_M); ctx.clip();
  ctx.fillStyle = "#e3e2dc";
  for (let i = -1; i < 6; i++) {
    const a = -HOOD_HALF_M - 0.095 + i * 0.74, tall = top - PLATE_M;
    ctx.beginPath(); ctx.moveTo(a, Y(top)); ctx.lineTo(a + 0.375, Y(top)); ctx.lineTo(a + 0.375 - tall, Y(PLATE_M)); ctx.lineTo(a - tall, Y(PLATE_M)); ctx.fill();
  }
  ctx.restore();
}
function paintSoiling(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  ctx.fillStyle = "rgb(18,0,0)"; ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / LOCO_M, 0, 0, height / (ROOF_M - 0.2), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_M - y;
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, LOCO_M, 0.2, 1.15, 0.5); fade(0, LOCO_M, PLATE_M, 1.9, 0.3); fade(0, 8.6, HOOD_TOP, 3.2, 0.3);
  for (let i = 0; i < 130; i++) fade(rnd(0, LOCO_M), rnd(0.01, 0.06), 3.28, rnd(1.6, 2.9), rnd(0.03, 0.18));
  for (let i = 0; i < 90; i++) fade(rnd(0.5, LOCO_M - 0.5), rnd(0.01, 0.05), PLATE_M, rnd(0.9, 1.2), rnd(0.08, 0.3));
  // Soot off the exhaust, behind the cab.
  const g = ctx.createRadialGradient(LOCO_M - 4.6, Y(3.9), 0, LOCO_M - 4.6, Y(3.9), 1.3);
  g.addColorStop(0, "rgba(255,0,0,0.5)"); g.addColorStop(1, "rgba(255,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(LOCO_M - 6, 0, 3, 2);
}
const smooth = THREE.MathUtils.smoothstep;
function occlusion(y: number, z: number, ny: number): number {
  if (Math.abs(z) > 1.3 || y > PLATE_M) return 0.72 + 0.28 * smooth(y, 0.3, 1.5);
  return (0.26 + 0.74 * Math.min(1, Math.abs(z) / 1.2) ** 2) * (ny < -0.5 ? 0.5 : 1);
}
/** A closed outline with its corners turned. */
function rounded(points: Pair[], k = 0.32): THREE.Shape {
  const shape = new THREE.Shape(), at = (i: number) => new THREE.Vector2(...points[(i + points.length) % points.length]);
  points.forEach((_, i) => {
    const p = at(i), a = at(i - 1).lerp(p, 1 - k), b = p.clone().lerp(at(i + 1), k);
    if (i === 0) shape.moveTo(a.x, a.y); else shape.lineTo(a.x, a.y);
    shape.quadraticCurveTo(p.x, p.y, b.x, b.y);
  });
  shape.closePath();
  return shape;
}

export default (P: TrainProfile): UnitModel => {
  if (!P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads spec.gaugeMm, which the profile does not carry`);
  const gaugeM = P.spec.gaugeMm / 1000;
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const dirt = { soiling: canvasTexture(2048, 512, paintSoiling, false), lengthM: LOCO_M, low: 0.2, high: ROOF_M };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, colour = 0x4d443a) => weather(m, { ...dirt, grime, dust, wave, dirt: colour });
  const two = { side: THREE.DoubleSide }, shaded = { vertexColors: true };
  const decal = (w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) => standard(0xffffff, 0.5, 0, { transparent: true, map: canvasTexture(w, h, paint, true), polygonOffset: true, polygonOffsetFactor: -2 });
  const lit = (color: number) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  const M = {
    orange: worn(standard(ORANGE, 0.42, 0, two), 0.6, 0.3, 0.035), brown: worn(standard(0x45302a, 0.55, 0, two), 0.4, 0.3, 0.02), roof: worn(standard(0x302826, 0.6, 0.05, two), 0.35, 0.45, 0, 0x5a524b),
    end: worn(standard(0xffffff, 0.42, 0, { map: canvasTexture(1536, 1440, (c) => paintEnd(c, "colour"), true) }), 0.5, 0.25, 0.03),
    fin: worn(standard(0x9a3410, 0.6, 0.1), 0.8, 0.3), deck: worn(standard(0x3f3a36, 0.85, 0.1), 0.5, 0.5), dark: standard(0x0f0f10, 0.95, 0, two), line: standard(0x3a1a0c, 0.9),
    rubber: standard(0x101113, 0.75, 0, two), under: worn(standard(0x4a423b, 0.8, 0.2, shaded), 0.7, 0.55, 0, 0x54453a), wheel: worn(standard(0x5a4b3f, 0.6, 0.5, shaded), 0.6, 0.4, 0, 0x4a3a2c),
    iron: worn(standard(0x3b322d, 0.6, 0.5), 0.6, 0.4), rail: standard(0x2b211d, 0.45, 0.3), steel: worn(standard(0x9b9d9c, 0.35, 0.8), 0.3, 0.3), white: worn(standard(0xdededa, 0.4), 0.3, 0.3),
    tapRed: standard(0xb01a18, 0.5), tapYellow: standard(0xc9a81c, 0.5), cream: lit(0x6d6247), shade: lit(0x15130f), glass: new THREE.MeshPhysicalMaterial({
      color: 0x030405, roughness: 0.05, ior: 1.8, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    mark: decal(1024, 520, (c) => { c.fillStyle = "#171514"; cpRibbon(c, 4, 2, 1016); }),
    number: decal(512, 200, (c) => {
      c.fillStyle = "#0d0d0e"; c.beginPath(); c.roundRect(4, 4, 504, 192, 60); c.fill(); c.strokeStyle = "#8d8f8e"; c.lineWidth = 6; c.stroke();
      c.fillStyle = "#e9e9e4"; c.font = "700 176px 'DIN Condensed', 'Arial Narrow', Helvetica, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(NUMBER, 256, 110, 380);
    }),
    beamText: decal(1024, 160, (c) => { c.fillStyle = "#4a2a1a"; c.font = "700 170px 'DIN Condensed', 'Arial Narrow', Helvetica, sans-serif"; c.textBaseline = "middle"; c.fillText("C.P.", 40, 92, 260); c.textAlign = "right"; c.fillText(NUMBER, 1000, 92, 400); }),
    uic: decal(1024, 176, (c) => { c.fillStyle = "#d8bd3a"; c.font = "600 150px 'DIN Condensed', 'Arial Narrow', Helvetica, sans-serif"; c.textBaseline = "middle"; c.fillText(`110 ${NUMBER}-0`, 20, 84, 980); const a = c.measureText("110 ").width, w = c.measureText(NUMBER).width, k = Math.min(1, 980 / c.measureText(`110 ${NUMBER}-0`).width); c.fillRect(20 + a * k, 158, w * k, 9); }),
    depot: decal(512, 96, (c) => { c.fillStyle = "#d8bd3a"; c.font = "600 90px 'DIN Condensed', 'Arial Narrow', Helvetica, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("BR-05-09", 256, 52, 490); }),
    sign: standard(0xffffff, 0.6, 0, { map: canvasTexture(320, 320, (c) => {
      c.fillStyle = "#e6e6e2"; c.fillRect(0, 0, 320, 320); c.fillStyle = "#1a1a1a"; c.textAlign = "center"; c.textBaseline = "middle";
      ([["ATENÇÃO", 46, 60], ["ÀS CATENÁRIAS", 112, 34], ["PERIGO", 184, 60], ["DE MORTE", 262, 56]] as const).forEach(([t, y, h]) => { c.font = `600 ${h}px 'Arial Narrow', Helvetica, sans-serif`; c.fillText(t, 160, y, 296); });
      c.strokeStyle = "#c0201c"; c.lineWidth = 11; c.beginPath(); c.moveTo(196, 78); c.lineTo(142, 158); c.lineTo(178, 150); c.lineTo(128, 236); c.stroke();
    }, true) }),
  };
  const parts: Parts = new Map(), put: Put = (m, ...g) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); }, { rail, block } = shapers(put);
  const label = (m: THREE.Material, side: Side, s: number, y: number, w: number, h: number, z: number) => put(m, new THREE.PlaneGeometry(w, h).rotateY(side > 0 ? 0 : Math.PI).translate(X(s), y, side * z));

  // ── Hoods ──
  const turnedAbout = (g: THREE.BufferGeometry) => g.rotateY(Math.PI).translate(LOCO_M, 0, 0);
  const at = (g: THREE.BufferGeometry) => g.translate(X(FACE), 0, 0);
  put(M.end, at(hoodEnd(PLATE_M)), turnedAbout(at(hoodEnd(PLATE_M))));
  put(M.orange, at(hoodShell(PLATE_M, 1.95)), turnedAbout(at(hoodShell(PLATE_M, LOCO_M - 3.9 - FACE))));

  /** A louvred box on a hood door: a proud frame, a rib up its middle, and slats over the dark. */
  function louvre(side: Side, s0: number, s1: number, y0: number, y1: number, proud = 0.055, rib = true) {
    const z = side * HOOD_HALF_M, face = z + side * proud, n = Math.round((y1 - y0) / 0.043);
    block(M.dark, s0 + 0.02, s1 - 0.02, y0 + 0.02, y1 - 0.02, z, z + side * 0.006);
    for (const [a, b, c, d] of [[s0, s0 + 0.03, y0, y1], [s1 - 0.03, s1, y0, y1], [s0, s1, y0, y0 + 0.025], [s0, s1, y1 - 0.025, y1]]) block(M.orange, a, b, c, d, z, face);
    if (rib) block(M.orange, (s0 + s1) / 2 - 0.012, (s0 + s1) / 2 + 0.012, y0, y1, z, face);
    for (let i = 0; i < n; i++) put(M.orange, box(X(s1 - 0.02), X(s0 + 0.02), -0.004, 0.004, -0.021, 0.021).rotateX(side * 0.7).translate(0, y0 + 0.04 + ((y1 - y0 - 0.08) * i) / (n - 1), z + side * (proud - 0.03)));
  }
  const seam = (side: Side, s0: number, s1: number, y0: number, y1: number) => { for (const [a, b, c, d] of [[s0, s0 + 0.008, y0, y1], [s1 - 0.008, s1, y0, y1], [s0, s1, y0, y0 + 0.008], [s0, s1, y1 - 0.008, y1]]) block(M.line, a, b, c, d, side * (HOOD_HALF_M - 0.01), side * (HOOD_HALF_M + 0.003)); };
  const hinge = (side: Side, s: number, y: number, long = 0.3) => block(M.orange, s, s + long, y - 0.014, y + 0.014, side * HOOD_HALF_M, side * (HOOD_HALF_M + 0.022));
  for (const side of [1, -1] as const) {
    const z = side * HOOD_HALF_M, off = (d: number) => z + side * d;
    for (const [a, b] of [[5.2, 5.8], [6.0, 6.62]]) { louvre(side, a, b, 2.6, 3.14); louvre(side, a, b, 1.7, 2.26); }
    louvre(side, 4.38, 4.94, 2.48, 3.12); louvre(side, 4.38, 4.94, 1.7, 2.4);
    louvre(side, 11.06, 11.64, 2.6, 3.16); louvre(side, 11.06, 11.64, 1.7, 2.27);
    for (const [a, b] of [[4.28, 5.05], [5.08, 6.74], [6.78, 8.36], [8.4, 9.12], [10.95, 11.76]]) seam(side, a, b, 1.62, 3.23);
    for (const s of [5.9, 7.57]) block(M.line, s, s + 0.008, 1.62, 3.23, side * (HOOD_HALF_M - 0.01), off(0.003));
    for (const [s, l] of [[5.6, 0.62], [7.27, 0.62], [8.45, 0.28], [4.6, 0.4], [11.35, 0.36]]) for (const y of [1.67, 2.43, 3.19]) hinge(side, s, y, l);
    for (const s of [5.85, 5.99, 7.5, 7.64]) block(M.iron, s - 0.025, s + 0.025, 2.47, 2.53, z, off(0.05));
    for (const s of [5.14, 6.68, 6.86, 8.3, 11.0]) block(M.orange, s - 0.014, s + 0.014, 2.2, 2.36, z, off(0.03));

    // The radiator's side: upright fins over the dark, a bar across them.
    block(M.dark, 9.31, 10.87, 1.6, 3.22, z, off(0.004));
    for (let s = 9.35; s < 10.85; s += 0.052) block(M.fin, s, s + 0.014, 1.6, 3.22, z, off(0.035));
    for (const [a, b, c, d] of [[9.2, 9.31, 1.45, 3.32], [10.87, 10.95, 1.45, 3.32], [9.2, 10.95, 3.22, 3.32], [9.2, 10.95, 1.5, 1.6]]) block(M.orange, a, b, c, d, z, off(0.03));
    block(M.fin, 9.31, 10.87, 2.38, 2.41, z, off(0.055));

    // Short hood: louvred doors, with two extra vents on the left as photographed.
    louvre(side, 0.97, 1.54, 2.54, 3.11, 0.05, false); louvre(side, 0.99, 1.56, 1.64, 2.25, 0.05, false);
    seam(side, 0.88, 1.63, 1.6, 3.23); hinge(side, 1.28, 3.18, 0.36); hinge(side, 1.28, 2.42, 0.36); hinge(side, 1.28, 1.63, 0.36);
    if (side < 0) for (const [y0, y1] of [[2.78, 3.1], [1.72, 2.07]]) {
      block(M.dark, 1.7, 2.06, y0, y1, z, off(0.004));
      for (let y = y0 + 0.01; y < y1; y += 0.034) block(M.orange, 1.68, 2.08, y, y + 0.02, z, off(0.012));
    }
    block(M.line, 1.66, 1.668, 1.6, 3.23, side * (HOOD_HALF_M - 0.01), off(0.004));

    // Gutter rail along the top of each hood, the vents by the cab, hatches and number boards.
    const g = off(0.05);
    rail(M.orange, 0.014, [X(4.3), 3.275, g], [X(9.15), 3.275, g]); rail(M.orange, 0.014, [X(9.3), 3.34, g], [X(11.7), 3.3, g]); rail(M.orange, 0.014, [X(0.86), 3.275, g], [X(1.95), 3.275, g]);
    for (const [s0, s1] of [[1.42, 1.68], [1.76, 2.02], [4.52, 4.76], [4.84, 5.08]]) for (let i = 0; i < 6; i++) {
      const y = 3.35 + i * 0.026, w = hoodHalf(y);
      block(M.dark, s0, s1, y - 0.006, y + 0.006, side * (w - 0.05), side * (w + 0.006));
    }
    const plate = new THREE.PlaneGeometry(0.46, 0.18);
    put(M.number, plate.rotateX(-0.12).rotateY(side > 0 ? 0 : Math.PI).translate(X(11.63), 3.44, side * 1.115));

    // Handrails at the corners, and up past the cab.
    for (const s of [0.83, LOCO_M - 0.83]) rail(M.rail, 0.017, [X(s), PLATE_M, off(0.09)], [X(s), 2.62, off(0.09)], [X(s) + (s < 3 ? 0.03 : -0.03), 2.68, z]);
    rail(M.rail, 0.017, [X(5.7), PLATE_M, off(0.12)], [X(5.66), 3.2, off(0.12)], [X(5.55), 3.3, off(0.1)], [X(5.2), 3.33, off(0.02)]);
    label(M.mark, side, 7.945, 2.53, 2.05, 1.04, HOOD_HALF_M + 0.03);
  }
  longHoodTop(put, M);
  // Hatches over the short hood.
  for (const z of [-0.66, -0.22, 0.22, 0.66]) {
    const lean = (crown(z + 0.1) - crown(z - 0.1)) / 0.2, hatch = (m: THREE.Material, w: number, d: number, h: number) => put(m, box(-d, d, 0, h, -w, w).rotateX(-Math.atan(lean)).translate(X(1.6), crown(z) + 0.005, z));
    hatch(M.orange, 0.19, 0.32, 0.03); hatch(M.brown, 0.14, 0.27, 0.05);
  }
  // Lamps, sockets and the rail across each end.
  for (const end of [1, -1] as const) {
    const e = (s: number) => (end > 0 ? X(s) : s), on = (z: number, y: number, d = 0) => e(FACE + fall(z, y) - d);
    const x = (a: number, b: number): Pair => (a < b ? [a, b] : [b, a]);
    put(M.white, new THREE.LatheGeometry([[0.165, 0], [0.21, 0], [0.212, 0.1], [0.19, 0.115], [0.166, 0.1], [0.16, 0.06]].map(([a, b]) => new THREE.Vector2(a, b)), 40).rotateZ(-end * Math.PI / 2).translate(e(FACE - 0.02), 3.5, 0),
      rod([e(FACE + 0.3), 3.5, 0], [e(FACE - 0.02), 3.5, 0], 0.18, 32), ...[-1, 1].map((s) => box(...x(e(FACE - 0.1), e(FACE - 0.04)), 3.47, 3.53, s * 0.2, s * 0.25)));
    const across: Vec[] = Array.from({ length: 15 }, (_, i): Vec => { const z = (i / 7 - 1) * 1.0; return [on(z, 3.2, 0.07), 3.295, z]; });
    rail(M.orange, 0.014, ...across);
    for (const z of [-0.77, 0.77]) {
      const back = e(FACE + 0.12), face = on(z, 1.8, 0.09), shell = new THREE.ExtrudeGeometry(roundRect(-0.12, 1.47, 0.12, 1.92, 0.09), { depth: Math.abs(face - back) - 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.02, bevelSegments: 3 });
      put(M.orange, shell.rotateY(end * Math.PI / 2).translate(back, 0, z));
      for (const s of [-1, 1]) for (const y of [1.6, 1.79]) put(M.orange, box(...x(face, face + end * 0.02), y - 0.015, y + 0.015, z + s * 0.1, z + s * 0.14));
    }
    for (const z of [-0.965, 0.965]) {
      put(M.dark, box(...x(on(z, 1.75, 0.012), on(z, 1.75, -0.1)), 1.6, 1.88, z - 0.075, z + 0.075));
      put(M.iron, box(...x(on(z, 1.75, 0.03), on(z, 1.75, 0)), 1.62, 1.75, z - 0.05, z + 0.05));
    }
    // The multiple-working socket and its dummy, just off the centre line.
    const off = end * -0.03;
    put(M.white, box(...x(on(0, 2.1, 0.1), on(0, 2.1)), 2.06, 2.3, off - 0.13, off + 0.02));
    put(M.rubber, rod([on(0, 2.2, 0.05), 2.27, off], [on(0, 2.2, 0.25), 2.1, off], 0.085, 20), rod([on(0, 2.2, 0.25), 2.1, off], [on(0, 2.2, 0.28), 2.07, off], 0.1, 20), rod([on(0, 1.9), 1.88, off - 0.1], [on(0, 1.9, 0.2), 1.84, off - 0.12], 0.022, 8), rod([on(0, 1.9, 0.14), 1.86, off - 0.25], [on(0, 1.9, 0.14), 1.86, off + 0.1], 0.02, 8));
    for (const z of [-0.8, 0.8]) put(M.iron, box(...x(e(0.62), e(0.56)), PLATE_M, 1.52, z - 0.035, z + 0.035), box(...x(e(0.64), e(0.54)), 1.52, 1.58, z - 0.05, z + 0.05));
  }

  // ── Cab ──
  const mirrored = (s: number) => 2 * CAB_MID - s;
  for (const rear of [false, true]) {
    const place = (g: THREE.BufferGeometry, off = 0) => {
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i), s = windscreenAt(y, z) - off; p.setXYZ(i, X(rear ? mirrored(s) : s), y, z); }
      g.computeVertexNormals();
      return g;
    };
    for (const h of [1, -1]) {
      const flip = (ps: Pair[]) => (h > 0 ? ps : ps.map(([z, y]): Pair => [-z, y]).reverse()), glass = flip(WINDSCREEN), upper = new THREE.Shape(flip([[0, WAIST], [HALF, WAIST], [HALF, 3.9], ...ROOF.slice(0, -1).reverse()]).map((p) => new THREE.Vector2(...p)));
      const pane = rounded(glass);
      upper.holes.push(pane);
      put(M.orange, place(new THREE.ShapeGeometry(upper, 4)), place(new THREE.PlaneGeometry(HALF - 0.9, WAIST - PLATE_M).translate(h * (HALF + 0.9) / 2, (WAIST + PLATE_M) / 2, 0)));
      put(M.glass, place(new THREE.ShapeGeometry(pane, 4), -0.015));
      const edge = pane.getPoints(4).map((p) => { const s = windscreenAt(p.y, p.x) - 0.008; return new THREE.Vector3(X(rear ? mirrored(s) : s), p.y, p.x); });
      put(M.rubber, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true, "catmullrom", 0.1), 120, 0.02, 6, true));
      // Wipers, parked along the foot of the glass.
      const w = (z: number, y: number): Vec => { const s = windscreenAt(y, z) - 0.045; return [X(rear ? mirrored(s) : s), y, h * z]; };
      put(M.rubber, rod(w(1.12, 3.5), w(0.75, 3.74), 0.01), rod(w(1.0, 3.54), w(0.52, 3.86), 0.008), rod(w(1.12, 3.5), w(1.12, 3.5).map((v, i) => (i === 0 ? v + (rear ? 0.05 : -0.05) : v)) as Vec, 0.02));
    }
  }
  for (const side of [1, -1] as const) {
    // Facing either way, the Driver's window is on the left, so the two sides are each other turned round.
    const S = (s: number) => X(side < 0 ? s : mirrored(s)), order = (a: number, b: number): Pair => (S(a) < S(b) ? [S(a), S(b)] : [S(b), S(a)]), z = side * HALF;
    const wall = new THREE.Shape(([[windscreenAt(0, HALF), PLATE_M], [windscreenAt(0, HALF), WAIST], [windscreenAt(3.91, HALF), 3.91], [mirrored(windscreenAt(3.91, HALF)), 3.91], [mirrored(windscreenAt(0, HALF)), WAIST], [mirrored(windscreenAt(0, HALF)), PLATE_M]] as Pair[]).map(([s, y]) => new THREE.Vector2(X(s), y)));
    const panel = (s0: number, y0: number, s1: number, y1: number, r: number) => { const [a, b] = order(s0, s1); return roundRect(a, y0, b, y1, r); };
    const lay = (m: THREE.Material, shape: THREE.Shape, d: number) => put(m, new THREE.ShapeGeometry(shape, 6).translate(0, 0, z + side * d));
    for (const [a, b] of [[SIDE_WINDOW[0], SPLIT - 0.02], [SPLIT + 0.02, SIDE_WINDOW[2]]]) {
      // The front one's leading edge leans back with the windscreen.
      const pane = a === SIDE_WINDOW[0]
        ? new THREE.Shape(([[a, SIDE_WINDOW[1]], [a, 3.5], [2.47, SIDE_WINDOW[3]], [b, SIDE_WINDOW[3]], [b, SIDE_WINDOW[1]]] as Pair[]).map(([s, y]) => new THREE.Vector2(S(s), y)))
        : panel(a, SIDE_WINDOW[1], b, SIDE_WINDOW[3], 0.025);
      wall.holes.push(pane);
      lay(M.glass, pane, -0.02);
      for (const [p, q, y0, y1] of [[a, b, SIDE_WINDOW[1] - 0.02, SIDE_WINDOW[1] + 0.01], [Math.max(a, 2.47), b, SIDE_WINDOW[3] - 0.01, SIDE_WINDOW[3] + 0.02], [a - 0.02, a + 0.01, SIDE_WINDOW[1], a < 2.4 ? 3.5 : SIDE_WINDOW[3]], [b - 0.01, b + 0.02, SIDE_WINDOW[1], SIDE_WINDOW[3]]]) put(M.rubber, box(...order(p, q), y0, y1, z - side * 0.03, z + side * 0.012));
    }
    put(M.rubber, rod([S(2.355), 3.5, z], [S(2.465), 3.88, z], 0.012, 8));
    lay(M.brown, wall, 0);
    const [d0, e0, d1, e1] = CAB_DOOR, frame = panel(d0 - 0.03, e0 - 0.03, d1 + 0.03, e1 + 0.03, 0.03);
    frame.holes.push(panel(d0, e0, d1, e1, 0.02));
    lay(M.brown, frame, 0.02); lay(M.dark, panel(d0 - 0.005, e0, d1 + 0.005, e1, 0.02), 0.002); lay(M.brown, panel(d0 + 0.012, e0 + 0.012, d1 - 0.012, e1 - 0.012, 0.02), 0.006);
    put(M.steel, box(...order(d0, d1), e0 - 0.03, e0 + 0.005, z, z + side * 0.05), box(...order(3.6, 3.66), 2.55, 2.67, z, z + side * 0.02), rod([S(3.63), 2.62, z + side * 0.04], [S(3.74), 2.71, z + side * 0.05], 0.012, 8));
    for (const s of [d0 - 0.05, d1 + 0.05]) rail(M.rail, 0.016, [S(s), 1.74, z], [S(s), 1.78, z + side * 0.07], [S(s), 3.0, z + side * 0.07], [S(s), 3.05, z]);
    label(M.sign, side, side < 0 ? 3.745 : mirrored(3.745), 3.58, 0.27, 0.26, HALF + 0.012);
    put(M.rubber, box(...order(3.42, 3.52), 3.64, 3.84, z, z + side * 0.07));
    for (const [y, m] of [[3.79, M.white], [3.7, M.dark]] as const) put(m, rod([S(3.47), y, z + side * 0.06], [S(3.47), y, z + side * 0.085], 0.032, 16));
    label(M.uic, side, side < 0 ? 2.94 : mirrored(2.94), 1.54, 0.5, 0.086, HALF + 0.004); label(M.depot, side, side < 0 ? 2.9 : mirrored(2.9), 2.45, 0.27, 0.05, HALF + 0.004);
    for (const y of [1.72, 3.13]) put(M.orange, box(...order(2.24, 2.3), y - 0.035, y + 0.035, side * (HALF - 0.12), side * (HALF + 0.005)));
  }
  // The roof, its peak carried forward over the glass at both ends.
  const peak = (y: number, z: number) => windscreenAt(y, z) - 0.09;
  put(M.roof, surface(33, 9, (r, c) => { const z = (HALF + 0.005) * (1 - r / 16), y = roofAt(z), a = peak(y, z); return [X(a + (mirrored(a) - a) * (c / 8)), y + 0.012, z, 0, 0]; }));
  for (const rear of [false, true]) put(M.orange, surface(33, 2, (r, c) => { const z = (HALF + 0.005) * (1 - r / 16), y = roofAt(z), s = peak(y, z) - 0.004; return [X(rear ? mirrored(s) : s), y + (c ? 0.014 : -0.05), z, 0, 0]; }), surface(33, 2, (r, c) => { const z = HALF * (1 - r / 16), y = roofAt(z), s = c ? peak(y, z) : windscreenAt(y, z); return [X(rear ? mirrored(s) : s), y - (c ? 0.05 : 0.02), z, 0, 0]; }));
  for (const [s, z] of [[2.72, -1.08], [2.72, 1.08]]) {
    // An air horn each side, its trumpet forward.
    const y = roofAt(z) + 0.14;
    put(M.rubber, rod([X(s + 0.34), y, z], [X(s), y, z], 0.03, 12, 0.045), rod([X(s), y, z], [X(s - 0.13), y, z], 0.045, 18, 0.1), box(X(s + 0.42), X(s + 0.32), y - 0.06, y + 0.05, z - 0.045, z + 0.045), rod([X(s + 0.36), y - 0.14, z], [X(s + 0.36), y, z], 0.018, 8));
  }
  put(M.roof, box(X(3.75), X(3.3), 4.36, 4.42, -0.3, 0.3)); rail(M.rail, 0.012, [X(3.2), 4.34, -0.55], [X(3.2), 4.5, -0.55], [X(3.9), 4.5, -0.55], [X(3.9), 4.34, -0.55]);
  put(M.rail, rod([X(3.5), 4.42, 0.42], [X(3.5), 4.62, 0.42], 0.03, 12), rod([X(3.95), 4.35, 0.2], [X(3.95), 4.95, 0.2], 0.006, 6));
  // Inside, as much as shows through the glass.
  put(M.cream, box(X(4.0), X(2.4), 4.06, 4.08, -1.0, 1.0));
  for (const side of [1, -1]) put(M.cream, box(X(4.0), X(2.4), 1.8, 3.1, side * 1.45, side * 1.47));
  for (const [s, side] of [[2.42, -1], [3.96, 1]]) {
    const way = side < 0 ? 1 : -1, put2 = (m: THREE.Material, a: number, b: number, y0: number, y1: number, z0: number, z1: number) => put(m, box(Math.min(X(s + way * a), X(s + way * b)), Math.max(X(s + way * a), X(s + way * b)), y0, y1, side * z0, side * z1));
    put2(M.cream, -0.1, 0.24, 1.8, 3.24, 0.1, 1.42); put2(M.cream, -0.05, 0.05, 3.24, 3.56, 0.55, 1.05); put2(M.shade, 0.75, 0.87, 2.7, 3.42, 0.72, 1.2); put2(M.shade, 0.4, 0.8, 2.6, 2.72, 0.72, 1.2);
  }
  put(M.shade, box(X(4.0), X(2.35), 1.75, 1.8, -1.45, 1.45));

  // ── Frame, running plate and steps ──
  for (const side of [1, -1] as const) {
    block(M.orange, 0.9, LOCO_M - 0.9, 1.1, PLATE_M, side * 1.45, side * 1.6);
    block(M.deck, 0.9, LOCO_M - 0.9, PLATE_M - 0.02, PLATE_M + 0.004, side * 1.05, side * 1.6);
    for (const s of [2.95, LOCO_M - 2.95]) { block(M.dark, s - 0.05, s + 0.05, 1.16, 1.28, side * 1.6, side * 1.604); block(M.under, s - 0.07, s + 0.07, 0.98, 1.12, side * 1.4, side * 1.61); }
    put(M.rubber, rod([X(6.51), 1.28, side * 1.59], [X(6.51), 1.28, side * 1.61], 0.055, 20)); put(M.white, rod([X(6.51), 1.28, side * 1.6], [X(6.51), 1.28, side * 1.613], 0.026, 16));
    // Ladders at the corners, and steps up to the cab door.
    const ladder = (s0: number, s1: number, top: number, low: number, rungs: number[], z: number) => {
      for (const s of [s0, s1]) block(M.rail, s - 0.03, s + 0.03, low, top, side * (z - 0.02), side * z);
      for (const y of rungs) block(M.rail, s0, s1, y - 0.012, y + 0.012, side * (z - 0.16), side * z);
    };
    for (const lead of [true, false]) { const s = (v: number) => (lead ? v : LOCO_M - v), [a, b] = lead ? [s(0.58), s(1.05)] : [s(1.05), s(0.58)]; ladder(a, b, 1.17, 0.42, [0.44, 0.8, 1.16], 1.55); }
    const [a, b] = side < 0 ? [3.42, 3.9] : [mirrored(3.9), mirrored(3.42)];
    ladder(a, b, 1.4, 0.55, [0.57, 0.95], STEPS_WIDTH_M / 2);
    const lug = side < 0 ? [3.36, 4.62] : [mirrored(4.62), mirrored(3.36)];
    block(M.orange, lug[0], lug[1], 1.36, 1.39, side * 1.6, side * STEPS_WIDTH_M / 2); for (const s of lug) block(M.orange, s - 0.015, s + 0.015, 1.14, 1.4, side * 1.6, side * STEPS_WIDTH_M / 2);
  }
  for (const end of [1, -1] as const) {
    const e = (s: number) => (end > 0 ? X(s) : s), span = (a: number, b: number): Pair => (e(a) < e(b) ? [e(a), e(b)] : [e(b), e(a)]);
    put(M.orange, box(...span(GAP - 0.03, GAP + 0.03), 0.81, PLATE_M, -1.37, 1.37), ...[-1, 1].map((s) => box(...span(GAP, 0.92), 0.9, PLATE_M, s * 1.33, s * 1.37)), box(...span(GAP - 0.1, GAP), PLATE_M - 0.025, PLATE_M, -1.37, 1.37));
    put(M.deck, box(...span(GAP - 0.09, 0.95), PLATE_M - 0.01, PLATE_M + 0.004, -1.36, 1.36));
    for (const s of [-1, 1]) put(M.dark, box(...span(0.64, 0.86), 1.12, 1.32, s * 1.35, s * 1.374));
    for (const z of [-1.1, -0.45, 0.45, 1.1]) put(M.orange, box(...span(GAP - 0.08, GAP), 1.33, PLATE_M, z - 0.01, z + 0.01));
    put(M.beamText, new THREE.PlaneGeometry(1.04, 0.165).rotateY(end * Math.PI / 2).translate(e(GAP - 0.035), 1.285, 0));
    buffers(put, M, e(GAP - 0.03), e(0), BUFFER_Y, 0.25);
    screwCoupling(put, M, e(GAP - 0.03), e(0), BUFFER_Y, end < 0); brakeHoses(put, M, e(GAP - 0.03), e(0), 1.02, end < 0);
    // The corrugated vacuum pipe beside the hook, on its dummy.
    const z = end * 0.27, bag = (d: number) => e(GAP - d);
    put(M.rubber, hose([[bag(0.05), 1.12, z], [bag(0.2), 1.1, z], [bag(0.27), 0.95, z + end * 0.03], [bag(0.24), 0.7, z + end * 0.03], [bag(0.08), 0.62, z - end * 0.06]], 0.036, 26)); put(M.iron, rod([bag(0), 1.12, z], [bag(0.1), 1.12, z], 0.05, 14), rod([bag(0.02), 0.62, z - end * 0.08], [bag(0.1), 0.62, z - end * 0.05], 0.045, 12));
    put(M.under, box(...span(0.6, 0.75), 0.5, 0.82, -0.75, 0.75), ...[-1, 1].map((s) => box(...span(0.95, 1.0), 0.12, 0.8, s * (gaugeM / 2 - 0.02), s * (gaugeM / 2 + 0.07))));
  }
  block(M.under, 0.9, LOCO_M - 0.9, 1.0, 1.36, -1.42, 1.42);
  // Fuel tank and battery boxes, ribbed; the control panel at the end of it on the right.
  block(M.under, 5.36, 6.95, 0.42, 1.08, -1.42, 1.42); block(M.under, 5.1, 5.36, 0.66, 1.06, -1.3, 1.3); block(M.under, 6.95, 7.25, 0.62, 1.06, -1.25, 1.25);
  for (const s of [-1, 1]) for (const y of [0.52, 0.72, 0.9]) block(M.under, 5.34, 6.97, y - 0.012, y + 0.012, s * 1.42, s * 1.44);
  for (const z of [-0.95, 0.95]) put(M.under, rod([X(4.75), 0.72, z], [X(5.2), 0.72, z], 0.13, 18));

  // ── Bogies: a frame arched over the axleboxes, big coils between, and a beam slung below ──
  for (const centre of [X(GAP + 2.515), GAP + 2.515]) {
    const half = AXLES_M / 2;
    for (const s of [-1, 1] as const) {
      const z = s * 1.13, C = (p: Pair[]) => p.map(([x, y]): Pair => [centre + x, y]), sym = (p: Pair[]) => C([...p, ...p.slice().reverse().map(([x, y]): Pair => [-x, y])]);
      put(M.under, sideplate(sym([[0, 0.66], [0.72, 0.66], [0.98, 0.6], [1.42, 0.6], [1.6, 0.47], [1.95, 0.49], [1.95, 0.67], [1.62, 0.7], [1.38, 0.88], [0.95, 0.93], [0, 0.93]].reverse() as Pair[]), z, 0.1), sideplate(sym([[1.36, 0.3], [0.72, 0.12], [0, 0.12], [0, 0.33], [1.36, 0.36]].reverse() as Pair[]), z, 0.08),
        box(centre - 0.7, centre + 0.7, 0.93, 1.02, s * 0.98, s * 1.24));
      for (const e of [-1, 1]) {
        const x = centre + e * half;
        put(M.under, box(x - 0.2, x + 0.2, 0.27, 0.72, z - 0.1, z + s * 0.09), rod([x, WHEEL_R, z], [x, WHEEL_R, z + s * 0.13], 0.15, 28), rod([x, WHEEL_R, z + s * 0.13], [x, WHEEL_R, z + s * 0.15], 0.1, 24));
        for (const a of [-0.14, 0.14]) for (const b of [-0.16, 0.16]) put(M.under, rod([x + a, WHEEL_R + b, z + s * 0.08], [x + a, WHEEL_R + b, z + s * 0.12], 0.026, 8));
        put(M.under, coil(centre + e * 0.535, z + s * 0.02, 0.34, 0.67, 0.125, 0.028, 5), rod([centre + e * 0.535, 0.12, z], [centre + e * 0.535, 0.3, z], 0.05, 10));
        // Brake cylinder over each axle, its rod reaching inwards, and its shoe.
        put(M.under, rod([x - e * 0.18, 0.83, z + s * 0.14], [x + e * 0.2, 0.83, z + s * 0.14], 0.115, 24), rod([x - e * 0.18, 0.83, z + s * 0.14], [x - e * 0.32, 0.83, z + s * 0.14], 0.07, 16, 0.045), rod([x - e * 0.32, 0.83, z + s * 0.14], [x - e * 0.82, 0.81, z + s * 0.12], 0.018, 8),
          box(x - e * (WHEEL_R + 0.03) - 0.03, x - e * (WHEEL_R + 0.03) + 0.03, 0.34, 0.66, s * 0.8, s * 0.95), box(centre + e * 1.9 - 0.12, centre + e * 1.9 + 0.12, 0.3, 0.36, z - 0.1, z + 0.1));
        put(M.under, hose([[x + e * 0.24, 0.86, z + s * 0.14], [x + e * 0.32, 0.96, z + s * 0.1], [x + e * 0.12, 1.02, z]], 0.014));
      }
      for (let i = -2; i <= 2; i++) put(M.under, box(centre + i * 0.065 - 0.012, centre + i * 0.065 + 0.012, 0.34, 0.66, z - 0.03, z + s * 0.07));
      put(M.under, box(centre - 0.19, centre + 0.19, 0.47, 0.52, z, z + s * 0.09));
    }
    for (const e of [-1, 1]) { wheelset(put, M.wheel, centre + e * half, WHEEL_R, gaugeM); put(M.under, rod([centre + e * (half - 0.42), 0.48, -0.55], [centre + e * (half - 0.42), 0.48, 0.55], 0.3, 20)); }
    put(M.under, box(centre - 0.4, centre + 0.4, 0.5, 1.02, -1.1, 1.1));
  }
  const built = merge(parts, occlusion);

  // ── Lamps ──
  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = { warm: glowing(0xffe2b0, 3.2), white: glowing(0xf2f6ff, 3.4), off: standard(0x9aa1a6, 0.12, 0.5), red: standard(0x5a1416, 0.15) };
  const halo = new THREE.SpriteMaterial({ map: canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,240,210,0.9)"); g.addColorStop(0.18, "rgba(255,228,186,0.3)"); g.addColorStop(1, "rgba(255,214,160,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  }, true), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  /** `lit` is the end that leads the train, if either does. */
  function locomotive(lit: Side | null): THREE.Group {
    const car = toGroup(built);
    for (const end of [1, -1] as const) {
      const lens = (r: number, m: THREE.Material, s: number, y: number, z: number, glow = 0) => {
        const it = new THREE.Mesh(new THREE.CircleGeometry(r, 28), m), x = end > 0 ? X(s) : s;
        it.position.set(x, y, z); it.rotation.y = end * Math.PI / 2;
        car.add(it);
        if (glow) { const g = new THREE.Sprite(halo); g.scale.setScalar(glow); g.position.set(x + end * 0.06, y, z); car.add(g); }
      };
      const on = end === lit;
      lens(0.162, on ? LENS.warm : LENS.off, FACE - 0.05, 3.5, 0, on ? 0.9 : 0);
      for (const z of [-0.77, 0.77]) { const s = FACE + fall(z, 1.8) - 0.096; lens(0.075, on ? LENS.white : LENS.off, s, 1.79, z, on ? 0.5 : 0); lens(0.075, LENS.red, s, 1.6, z); }
    }
    return car;
  }

  const sorefame = makeSorefame(gaugeM), schindler = makeSchindler(gaugeM);
  return {
    lengthM: TRAIN_M, contactWireM: CONTACT_WIRE_M,
    variant: (trip) => (longHoodLeads(trip) ? "turned" : ""),
    build(index, count, trip) {
      // Towards Porto everything stands turned about, and the coaches run in the other order.
      const turned = longHoodLeads(trip), leads = turned ? -1 : 1, last = index === count - 1;
      let ahead = 0;
      // Each vehicle hangs from the middle of its bogies, which is what the track steers.
      const next = (body: THREE.Group, length: number, pivots: number, lengthM: number) => {
        body.position.x = (-leads * length) / 2;
        body.rotation.y = turned ? Math.PI : 0;
        const car = { object: new THREE.Group().add(body), behind: ahead + length / 2, pivot: pivots / 2, lengthM };
        ahead += length;
        return car;
      };
      const formation = ["sorefame", "white", "brown", "brown"] as const;
      return [
        next(locomotive(index === 0 ? leads : null), LOCO_M, PIVOTS_M, BODY_M),
        ...(turned ? formation.toReversed() : formation).map((kind, i, all) => {
          const tail = last && i === all.length - 1 ? (-leads as Side) : null;
          return kind === "sorefame" ? next(sorefame({ tail }), SOREFAME_M, SOREFAME_PIVOTS_M, SOREFAME_M - 1.1) : next(schindler({ roof: kind, tail }), SCHINDLER_M, SCHINDLER_PIVOTS_M, SCHINDLER_BODY_M);
        }),
      ];
    },
  };
};
