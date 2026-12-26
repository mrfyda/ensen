// UNIT MODEL — CP LE 2600, exterior: the electric locomotive with three Arco coaches, one
// first class, one second and one with a bar, the set reported when they entered service.
// Metres.
//
// Sourced, as written on the dimensioned scheme of the series (trainlogistic.com,
// CP2600esq): 17.5 m over buffers, 16.2 m over headstocks, bogies 10.294 m apart, axles
// 2.2 m, 3.057 m wide over the handrails, 4.3 m to the lowered pantographs, buffers at
// 1.045 m; wheels 1.14 m (datasheet). The body, the nose and its broken line, windows,
// doors, grille and roof gear are SCALED off the coloured elevations (eg-2600) stretched to
// those figures: the drawing's own scale bar would make it 18.3 m long.
//
// Paint, front lamps, plates and lettering are off CP's photograph of 2602 as it runs now;
// bogies off the site's photograph of one.
//
// ESTIMATED: how round the nose's corners are in plan, where the two drawings show only
// their edges; the depth of everything under the floor and on the roof; the order of the
// coaches, of which a dated photograph shows the first class one behind the locomotive on a
// train southwards over the bridge at Viana, so it is the last towards Valença.
//
// Locomotive-local axes: x from the rear buffers to the front ones, y up from the rail
// head, z to the right of travel. Its two ends and sides are alike when turned half round.

import * as THREE from "three";

import { arcoCoaches, COACH_M, COACH_PIVOT_M } from "./coach-arco.ts";
import { box, canvasTexture, flank, lerpTable, merge, pantograph, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitCar, UnitModel } from "../content/trains.ts";
import type { Arco } from "./coach-arco.ts";
import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

export const LOCO_M = 17.5, HEADSTOCKS_M = 16.2, LOCO_PIVOT_M = 10.294 / 2, AXLES_M = 2.2, WHEEL_R = 0.57;
export const HALF_WIDTH_M = 1.442, OVER_RAILS_M = 3.057, PANTOGRAPHS_DOWN_M = 4.3;
export const COACHES: readonly Arco[] = ["first", "second", "mixed"];
export const TRAIN_M = LOCO_M + COACHES.length * COACH_M;
const CONTACT_WIRE_M = 5.5, BUFFER_Y = 1.045;

// Heights of the horizontal breaks: skirt at the ends, sole between, platform, nose, waist, gutter, roof.
const SKIRT = 0.846, SOLE = 1.091, PLATFORM = 1.447, WAIST = 2.589, GUTTER = 3.215, EAVES = 3.385, ROOF = 3.716, DECK = 3.737;
/** Metres behind the front buffers, seen from the side. */
const ahead = (b: number) => LOCO_M - b;
const HEADSTOCK = (LOCO_M - HEADSTOCKS_M) / 2;

function halfWidth(y: number): number {
  return lerpTable([[GUTTER, HALF_WIDTH_M], [EAVES, 1.355], [ROOF, 1.19]], y);
}
const { onSide, rim } = flank(halfWidth);
const smooth = THREE.MathUtils.smoothstep;

/** The front above the nose, in side view: [y, metres behind the buffers]. The screen leans out, the roof back. */
const BROW: Pair[] = [[WAIST, 1.224], [3.269, 0.911], [EAVES, 0.987], [3.641, 1.132]];
/** The nose from the foot of the screen down to the platform: [y, metres behind the buffers]. */
const NOSE: Pair[] = [[2.7, 1.56], [2.426, 0.604], [2.132, 0.498], [1.477, 0.688]];

const round = (t: number) => 1 - Math.sqrt(Math.max(0, 1 - Math.min(1, Math.max(0, t)) ** 2));
/** How far the upper front falls back from its middle: a shallow vee, then the corner. */
const browSet = (z: number, half: number) => 0.12 * Math.min(1, Math.abs(z) / 1.2) + 0.15 * round((Math.abs(z) - 1.17) / (half - 1.17));
const noseSet = (z: number) => 0.06 * Math.min(1, Math.abs(z) / 1.05) + 0.42 * round((Math.abs(z) - 1.05) / (HALF_WIDTH_M - 1.05));
const browX = (y: number, z: number) => ahead(lerpTable(BROW, y) + browSet(z, halfWidth(y)));

/** A point of the nose: `t` runs 0 at the screen's foot, 1 and 2 at its two breaks, 3 at the platform. */
function nosePoint(t: number, z: number): Vec {
  const i = Math.min(2, Math.floor(t)), k = t - i, [a, b] = [NOSE[i], NOSE[i + 1]];
  const shoulder = round((Math.abs(z) - 1.12) / (HALF_WIDTH_M - 1.12));
  const along = lerpTable([[0, 0], [0.3, 0.14], [1, 0.72], [1.5, 0.94], [2, 1]], t), down = lerpTable([[0, 0.1], [0.3, 0.15], [1, 0.25], [1.5, 0.09], [2, 0]], t);
  return [ahead(a[1] + (b[1] - a[1]) * k + noseSet(z) * along), a[0] + (b[0] - a[0]) * k - shoulder * down, z];
}
/** Distance along the lower front from its middle, round the corner: what its paint is unrolled by. */
const UNROLLED: Pair[] = (() => {
  const run: Pair[] = [[0, 0]];
  for (let i = 1; i <= 200; i++) { const [a, b] = [(HALF_WIDTH_M * (i - 1)) / 200, (HALF_WIDTH_M * i) / 200]; run.push([b, run[i - 1][1] + Math.hypot(b - a, noseSet(b) - noseSet(a))]); }
  return run;
})();
/** Where the lower front stands at a height, for what is hung on it. */
const noseX = (y: number, z: number) => ahead(lerpTable([[1.477, 0.688], [2.132, 0.498]], y) + noseSet(z));

// ── Paint ────────────────────────────────────────────────────────────────

const ORANGE = "#e0430a", BROWN = "#2c1c1b", WHITE = "#dfdcd4", YELLOW = "#e8c832";
const NUMBER = "0 382602-9";
/** White bars: each one's leading edges at the top, metres from the end; they fall 0.53 m over their height. */
const BARS = { top: 2.093, foot: 1.472, fall: 0.53 };
const SIDE_BARS: Pair[] = [[1.129, 1.517], [1.918, 2.317], [2.72, 3.12], [3.48, 3.87], [4.15, 4.6]];
/** The front's, from its middle, rightwards as it is looked at; the outer ones meet the sides' at the seams. */
const FRONT_BARS: Pair[] = [[-1.45, -1.08], [-0.761, -0.473], [-0.161, 0.17], [0.473, 0.835], [1.164, 1.5], [1.79, 2.08]];

/** One side in metres, front to the right. */
function paintSide(c: CanvasRenderingContext2D) {
  const { width, height } = c.canvas, Y = (y: number) => GUTTER - y;
  c.setTransform(width / LOCO_M, 0, 0, height / (GUTTER - SKIRT), 0, 0);
  c.fillStyle = ORANGE; c.fillRect(0, 0, LOCO_M, 3);
  c.fillStyle = BROWN; c.fillRect(0, 0, 3.139, Y(WAIST)); c.fillRect(ahead(3.139), 0, 4, Y(WAIST));
  const bar = (x0: number, x1: number) => { c.beginPath(); c.moveTo(x0, Y(BARS.top)); c.lineTo(x1, Y(BARS.top)); c.lineTo(x1 - BARS.fall, Y(BARS.foot)); c.lineTo(x0 - BARS.fall, Y(BARS.foot)); c.fill(); };
  c.fillStyle = WHITE;
  c.save(); c.beginPath(); c.rect(0, 0, 4.47, 3); c.clip();
  for (const [a, b] of SIDE_BARS) bar(a, b);
  c.restore();
  bar(ahead(0.83), ahead(0.43));
}

/** The nose unrolled: metres right of its middle as it is looked at, round the corners too. */
const FRONT_W = 3.6;
function paintNose(c: CanvasRenderingContext2D) {
  const { width, height } = c.canvas, Y = (y: number) => NOSE[0][0] - y;
  c.setTransform(width / FRONT_W, 0, 0, height / (NOSE[0][0] - NOSE[3][0]), width / 2, 0);
  c.fillStyle = ORANGE; c.fillRect(-2, 0, 4, 2);
  c.fillStyle = WHITE;
  for (const [a, b] of FRONT_BARS) { c.beginPath(); c.moveTo(a, Y(BARS.top)); c.lineTo(b, Y(BARS.top)); c.lineTo(b - BARS.fall, Y(BARS.foot)); c.lineTo(a - BARS.fall, Y(BARS.foot)); c.fill(); }
  c.strokeStyle = "rgba(90,20,5,0.7)"; c.lineWidth = 0.008;
  c.beginPath(); c.moveTo(0.02, 0); c.lineTo(0.02, Y(2.132)); c.stroke();
}

function paintSoiling(c: CanvasRenderingContext2D) {
  const { width, height } = c.canvas, low = 0.2;
  c.fillStyle = "rgb(16,0,0)"; c.fillRect(0, 0, width, height);
  c.setTransform(width / LOCO_M, 0, 0, height / (ROOF - low), 0, 0);
  c.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = c.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    c.fillStyle = g; c.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, LOCO_M, low, 1.35, 0.55); fade(0, LOCO_M, ROOF, 3.2, 0.3);
  for (let i = 0; i < 170; i++) fade(rnd(0, LOCO_M), rnd(0.01, 0.05), GUTTER, rnd(2.0, 3.0), rnd(0.04, 0.16));
  for (let i = 0; i < 90; i++) fade(rnd(4.4, 13.1), rnd(0.02, 0.1), 1.53, rnd(1.1, 1.4), rnd(0.1, 0.3));
  for (const b of [3.6, 13.9]) for (let i = 0; i < 30; i++) fade(b + rnd(-1.9, 1.9), rnd(0.05, 0.4), 0.9, rnd(1.2, 1.7), rnd(0.08, 0.28));
  c.fillStyle = "rgba(0,255,0,0.55)";
  const line = (x0: number, y0: number, x1: number, y1: number) => c.fillRect(x0, Y(y1), Math.max(0.007, x1 - x0), Math.max(0.007, y1 - y0));
  for (const x of [1.357, ahead(1.357)]) line(x, 1.477, x, 2.5);
  for (const x of [2.25, 2.744, ahead(2.744), ahead(2.25)]) line(x, 1.515, x, 3.2);
  for (const x of [2.25, ahead(2.744)]) { line(x, 1.515, x + 0.494, 1.515); line(x, 3.195, x + 0.494, 3.2); }
  for (const x of [6.7, 11.1]) line(x, EAVES, x, ROOF);
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (Math.abs(z) > 1.4 || y > SOLE) return 0.72 + 0.28 * smooth(y, 0.3, 1.6);
  return (0.26 + 0.74 * Math.min(1, Math.abs(z) / 1.3) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

export default (P: TrainProfile): UnitModel => {
  if (!P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads spec.gaugeMm, which the profile does not carry`);
  const gaugeM = P.spec.gaugeMm / 1000;

  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const soiling = { soiling: canvasTexture(2048, 384, paintSoiling, false), lengthM: LOCO_M, low: 0.2, high: ROOF };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4d443a) => weather(m, { ...soiling, grime, dust, wave, dirt });
  const shaded = { vertexColors: true };
  const sideMap = canvasTexture(4096, 640, paintSide, true);
  sideMap.repeat.set(1 / LOCO_M, 1 / (GUTTER - SKIRT)); sideMap.offset.set(0, -SKIRT / (GUTTER - SKIRT));
  const M = {
    skin: worn(new THREE.MeshStandardMaterial({ map: sideMap, roughness: 0.42, ...shaded }), 0.6, 0.35, 0.05),
    nose: worn(new THREE.MeshStandardMaterial({ map: canvasTexture(1536, 512, paintNose, true), roughness: 0.42, ...shaded }), 0.4, 0.3, 0.02),
    orange: worn(standard(ORANGE, 0.58, 0, { side: THREE.DoubleSide, ...shaded }), 0.5, 0.35),
    mask: worn(standard(BROWN, 0.35, 0, { side: THREE.DoubleSide }), 0.35, 0.3),
    roof: worn(standard(0x46282b, 0.72, 0, { side: THREE.DoubleSide, ...shaded }), 0.3, 0.4, 0.02, 0x3a3632),
    deck: worn(standard(0x33282a, 0.8, 0.05), 0.4, 0.7, 0, 0x2f2b28),
    slat: worn(standard(0x716e68, 0.45, 0.6), 0.8, 0.4, 0, 0x3d362d),
    slot: standard(0x403d38, 0.9),
    rubber: standard(0x0d0d0e, 0.8, 0, { side: THREE.DoubleSide }),
    glass: standard(0x171d21, 0.05, 0.75),
    under: worn(standard(0x35291f, 0.85, 0.2, shaded), 0.8, 0.6, 0, 0x4a3c2e),
    pan: standard(0x9a9c9c, 0.45, 0.6), alloy: worn(standard(0xb3b6b6, 0.45, 0.35, { side: THREE.DoubleSide }), 0.4, 0.4),
    wheel: worn(standard(0x5a4b3f, 0.6, 0.5, shaded), 0.6, 0.4, 0, 0x4a3a2c),
    steel: worn(standard(0xa6a7a4, 0.35, 0.85), 0.35, 0.25),
    buffer: worn(standard(0x3a2624, 0.6, 0.15), 0.5, 0.4), head: standard(0x2a2b2c, 0.65, 0.3),
    dark: standard(0x101112, 0.95, 0, { side: THREE.DoubleSide }),
    insulator: standard(0x2a1a18, 0.28), brass: standard(0xd2a522, 0.4, 0.2), hoseTap: standard(0x1f5fb0, 0.4), white: worn(standard(WHITE, 0.45), 0.4, 0.3),
  };
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
  const outline = (pts: Pair[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const tube = (pts: Vec[], r: number, sides = 8, tension = 0.5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "catmullrom", tension), Math.max(12, pts.length * 8), r, sides);

  /** Half the locomotive, its right side and its front; the other half is this one turned round. */
  function half(parts: Parts) {
    const W = HALF_WIDTH_M;

    // ── The right side, from the rear cab's stripes to the front cab's mark ──
    const edge = (y: number) => lerpTable(BROW, y) + browSet(W, W);
    const shoulder = Array.from({ length: 41 }, (_, i): Pair => { const [x, y] = nosePoint(3 - i * 0.075, W); return [LOCO_M - x, y]; }).filter(([b]) => b < edge(WAIST));
    const front: Pair[] = [[HEADSTOCK, SKIRT], [HEADSTOCK, PLATFORM], ...shoulder, [edge(WAIST), shoulder[shoulder.length - 1][1] + 0.01], [edge(WAIST), WAIST], [edge(GUTTER), GUTTER]];
    const wall = outline([
      ...front.map(([b, y]): Pair => [b, y]).reverse(), [1.12, SKIRT], [2.33, SOLE], [ahead(2.33), SOLE], [ahead(1.12), SKIRT], ...front.map(([b, y]): Pair => [ahead(b), y]),
    ].reverse() as Pair[]);
    const light = (shape: THREE.Shape, frame: THREE.Shape, off = 0.004) => {
      frame.holes.push(shape);
      wall.holes.push(shape);
      add(parts, M.rubber, onSide(frame, 1, off + 0.008), rim(shape, 1, off + 0.008, -0.03));
      add(parts, M.glass, onSide(shape, 1, -0.02));
    };
    for (const x of [3.965, 6.796, ahead(6.735), ahead(3.97)]) light(roundRect(x - 0.27, 2.77, x + 0.27, 3.086, 0.06), roundRect(x - 0.3, 2.74, x + 0.3, 3.116, 0.09));
    /** The cab's side light, its front edge following the screen. */
    const cabLight = (grow: number, flip: boolean) => {
      const at = (b: number): number => (flip ? b : ahead(b)), g = grow, s = new THREE.Shape(), r = 0.06 + g;
      const pts: Pair[] = [[1.985 + g, 2.645 - g], [1.605 - g * 0.6, 2.645 - g], [1.387 - g, 3.19 + g], [1.985 + g, 3.19 + g]].map(([b, y]): Pair => [at(b), y]);
      pts.forEach((p, i) => {
        const v = (q: Pair) => new THREE.Vector2(...q), here = v(p), a = v(pts[(i + 3) % 4]).sub(here).setLength(r).add(here), b = v(pts[(i + 1) % 4]).sub(here).setLength(r).add(here);
        if (i) s.lineTo(a.x, a.y); else s.moveTo(a.x, a.y);
        s.quadraticCurveTo(here.x, here.y, b.x, b.y);
      });
      s.closePath();
      return s;
    };
    for (const flip of [false, true]) light(cabLight(0, flip), cabLight(0.035, flip));
    for (const x of [ahead(2.497), 2.497]) light(roundRect(x - 0.19, 2.64, x + 0.19, 3.15, 0.05), roundRect(x - 0.215, 2.615, x + 0.215, 3.175, 0.075));
    add(parts, M.skin, onSide(wall, 1, 0));

    // The sloped band under the gutter, and the roof's flank above it, closing on the front's lines.
    const slope = (m: THREE.Material, ys: number[]) => add(parts, m, surface(ys.length, 2, (r, c) => {
      const y = ys[r], b = y === ROOF ? 2.494 : lerpTable(BROW, y) + browSet(halfWidth(y), halfWidth(y)), x = c ? ahead(b) : b;
      return [x, y, halfWidth(y), x, y];
    }));
    slope(M.orange, [GUTTER, 3.269, EAVES]); slope(M.roof, [EAVES, 3.641, ROOF]);
    add(parts, M.rubber, box(1.4, ahead(1.4), GUTTER - 0.012, GUTTER + 0.008, W - 0.01, W + 0.012), box(1.4, ahead(1.4), EAVES - 0.008, EAVES + 0.008, 1.34, 1.366));

    // The long grille: upright slats in a steel frame, let into an orange surround.
    const [g0, g1, y0, y1] = [4.52, 13.0, 1.545, 2.62];
    add(parts, M.orange, box(g0 - 0.045, g0, y0 - 0.02, y1 + 0.02, W, W + 0.05), box(g1, g1 + 0.045, y0 - 0.02, y1 + 0.02, W, W + 0.05));
    add(parts, M.steel, box(g0, g1, y1 - 0.035, y1 + 0.012, W, W + 0.055), box(g0, g1, y0 - 0.012, y0 + 0.03, W, W + 0.055));
    add(parts, M.slot, box(g0, g1, y0, y1, W - 0.01, W + 0.012));
    for (let x = g0 + 0.02; x < g1 - 0.02; x += 0.0545) add(parts, M.slat, box(x, x + 0.026, y0 + 0.03, y1 - 0.035, W + 0.008, W + 0.045));
    for (const x of [g0 + 2.83, g0 + 5.65]) add(parts, M.slat, box(x - 0.012, x + 0.012, y0, y1, W + 0.02, W + 0.055));

    // Doors at both cabs: steps, long handrails, lever, and the lugs and plates of the photograph.
    for (const [x, s] of [[ahead(2.497), 1], [2.497, -1]] as const) {
      for (const h of [-0.287, 0.287]) {
        const at = x + h, z = OVER_RAILS_M / 2 - 0.0155;
        add(parts, M.steel, tube([[at, 1.12, W], [at, 1.14, z - 0.01], [at, 1.2, z], [at, 2.62, z], [at, 2.67, z - 0.01], [at, 2.69, W]], 0.0155, 10, 0.2));
      }
      add(parts, M.dark, box(x - 0.15, x + 0.15, 1.15, 1.285, W - 0.1, W + 0.003));
      add(parts, M.orange, box(x - 0.19, x + 0.19, 1.29, 1.345, W, W + 0.014), box(x - 0.19, x + 0.19, 1.105, 1.145, W, W + 0.014), box(x - 0.19, x - 0.152, 1.14, 1.3, W, W + 0.014), box(x + 0.152, x + 0.19, 1.14, 1.3, W, W + 0.014));
      add(parts, M.steel, rod([x - s * 0.2, 2.285, W + 0.035], [x - s * 0.08, 2.285, W + 0.035], 0.012), rod([x - s * 0.2, 2.285, W], [x - s * 0.2, 2.285, W + 0.04], 0.018), box(x - 0.19, x + 0.19, 1.558, 1.578, W, W + 0.022));
      add(parts, M.steel, tube([[x - s * 0.489, 2.56, W], [x - s * 0.489, 2.58, W + 0.045], [x - s * 0.489, 2.82, W + 0.045], [x - s * 0.489, 2.84, W]], 0.012, 8, 0.2));
      const rail = (b0: number, b1: number, y: number, r: number, m: THREE.Material) => { const [a, c] = s > 0 ? [ahead(b0), ahead(b1)] : [b0, b1]; add(parts, m, tube([[a, y, W], [a + (c - a) * 0.03, y, W + 0.05], [c - (c - a) * 0.03, y, W + 0.05], [c, y, W]], r, 8, 0.1)); };
      rail(2.11, 1.51, 2.556, 0.013, M.steel); rail(2.01, 1.5, 1.444, 0.018, M.orange);
      // Mirror, folded against the cab's light.
      const mx = s > 0 ? ahead(1.62) : 1.62;
      add(parts, M.rubber, box(mx - 0.03, mx + 0.03, 2.8, 3.06, W + 0.02, W + 0.19)); add(parts, M.steel, rod([mx, 3.05, W], [mx, 3.09, W + 0.18], 0.008), rod([mx, 2.79, W], [mx, 2.79, W + 0.18], 0.008));
    }
    add(parts, M.dark, box(ahead(2.037), ahead(1.697), 1.72, 1.925, W, W + 0.012));
    for (const x of [1.302, 5.9, ahead(5.9), ahead(1.302)]) {
      const y = x < 2 || x > 15 ? 1.354 : 1.275;
      add(parts, M.under, rod([x, y, W], [x, y, W + 0.03], 0.068, 24)); add(parts, M.steel, rod([x, y - 0.13, W + 0.035], [x, y + 0.09, W + 0.035], 0.012), rod([x - 0.04, y - 0.09, W + 0.035], [x + 0.04, y - 0.09, W + 0.035], 0.009));
    }

    // ── The front ──
    const across = (n: number, w: number) => Array.from({ length: n }, (_, i) => w * Math.sin((Math.PI / 2) * ((2 * i) / (n - 1) - 1)));
    const nz = across(61, W);
    for (const [t0, t1, rows] of [[0, 1, 9], [1, 2, 7], [2, 3, 5]]) add(parts, M.nose, surface(rows, nz.length, (r, c) => {
      const p = nosePoint(t0 + ((t1 - t0) * r) / (rows - 1), nz[c]);
      return [...p, 0.5 - (Math.sign(nz[c]) * lerpTable(UNROLLED, Math.abs(nz[c]))) / FRONT_W, (p[1] - NOSE[3][0]) / (NOSE[0][0] - NOSE[3][0])];
    }));
    const upper = (m: THREE.Material, a: number, b: number, rows: number, off = 0, z0 = -1, z1 = 1) => add(parts, m, surface(rows, 41, (r, c) => {
      const y = a + ((b - a) * r) / (rows - 1), w = halfWidth(y), z = z0 === -1 ? w * Math.sin((Math.PI / 2) * (c / 20 - 1)) : z0 + ((z1 - z0) * c) / 40;
      return [browX(y, z) + off, y, z, z, y];
    }, true));
    upper(M.orange, 2.4, WAIST, 2); upper(M.mask, WAIST, GUTTER, 5); upper(M.mask, GUTTER, 3.269, 2); upper(M.orange, 3.269, EAVES, 2); upper(M.roof, EAVES, 3.641, 3);
    // Screens in their frames, either side of the hinged middle post.
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-1.15, -0.175] : [0.175, 1.15];
      upper(M.rubber, 2.645, 3.225, 2, 0.008, a, b); upper(M.glass, 2.675, 3.2, 2, 0.014, a + 0.03, b - 0.03);
      for (const y of [2.72, 2.94, 3.15]) add(parts, M.steel, rod([browX(y, 0) + 0.02, y, s * 0.095], [browX(y, 0) + 0.02, y, s * 0.17], 0.012));
      // Wiper motors under the brow, their arms hanging outwards.
      const p = (y: number, z: number): Vec => [browX(y, z) + 0.045, y, z];
      add(parts, M.dark, box(browX(3.24, 0.66) - 0.02, browX(3.24, 0.66) + 0.06, 3.215, 3.285, s * 0.585, s * 0.77), rod(p(3.24, s * 0.66), p(2.98, s * 0.93), 0.011), rod(p(3.09, s * 0.8), p(2.8, s * 1.05), 0.008));
    }
    // Roof nose: the slope up to the flat, and the big headlamp in its hood.
    add(parts, M.roof, surface(4, 21, (r, c) => {
      const k = r / 3, z = (c / 10 - 1) * lerpTable([[0, halfWidth(3.641)], [1, 1.19]], k), y = 3.641 + (ROOF - 3.641) * k;
      return [THREE.MathUtils.lerp(browX(3.641, z), ahead(2.494), k), y, z, z, y];
    }, true));
    const hood = new THREE.Shape().moveTo(-0.228, 3.36).lineTo(0.228, 3.36).lineTo(0.228, 3.58).absarc(0, 3.58, 0.186, 0.15, Math.PI - 0.15, false).lineTo(-0.228, 3.58).closePath();
    add(parts, M.roof, new THREE.ExtrudeGeometry(hood, { depth: 0.5, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 24 }).rotateY(Math.PI / 2).translate(ahead(1.42), 0, 0));
    add(parts, M.steel, rod([ahead(0.92), 3.576, 0], [ahead(0.885), 3.576, 0], 0.162, 36, 0.155));
    for (const s of [-1, 1]) {
      const y = 3.83, z = s * 0.4;
      add(parts, M.buffer, rod([ahead(1.52), y - 0.02, z], [ahead(1.2), y, z], 0.028, 12), rod([ahead(1.2), y, z], [ahead(1.03), y, z], 0.03, 20, 0.088), box(ahead(1.56), ahead(1.5), y - 0.17, y + 0.05, z - 0.05, z + 0.05));
    }
    // Rail below the screens.
    add(parts, M.steel, tube([[ahead(1.3), 2.54, -1.31], [ahead(1.14), 2.64, -1.24], [ahead(1.07), 2.645, -0.9], [ahead(1.02), 2.645, 0], [ahead(1.07), 2.645, 0.9], [ahead(1.14), 2.64, 1.24], [ahead(1.3), 2.54, 1.31]], 0.0135, 8, 0.3));
    for (const z of [-1.11, -0.36, 0.22, 0.98]) add(parts, M.steel, rod([ahead(1.02 + Math.abs(z) * 0.06), 2.645, z], [ahead(1.03 + Math.abs(z) * 0.06), 2.53, z], 0.009));

    // Lamp nacelles, jumper boxes, the badge's disc and the number plate.
    const facing = (g: THREE.BufferGeometry, y: number, z: number, out = 0) => g.rotateZ(-Math.atan2(0.19, 0.655)).rotateY(-Math.sign(z) * 0.057).translate(noseX(y, z) + out, y, z);
    for (const s of [-1, 1]) {
      const pod = new THREE.Shape().absarc(-0.83 * s, 0.018, 0.168, 0, Math.PI * 2, false), inner = new THREE.Shape().absarc(-0.57 * s, -0.012, 0.13, 0, Math.PI * 2, false);
      for (const shape of [pod, inner]) add(parts, M.orange, facing(new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 24 }).rotateY(Math.PI / 2).translate(-0.03, 0, -s * 0.7), 1.705, s * 0.7));
      add(parts, M.orange, facing(box(-0.03, 0.07, -0.142, 0.13, -0.13, 0.13), 1.705, s * 0.7));
      for (const [z, y, r] of [[0.83, 1.723, 0.142], [0.57, 1.693, 0.108]]) add(parts, M.steel, facing(rod([0.055, 0, 0], [0.105, 0, 0], r, 32), y, s * z));
      add(parts, s < 0 ? M.orange : M.white, box(noseX(1.69, 1.17) - 0.1, noseX(1.69, 1.17) + 0.1, 1.58, 1.8, s * 1.12, s * 1.22));
      // Steps along the platform's edge.
      add(parts, M.orange, box(ahead(HEADSTOCK), ahead(0.44), PLATFORM - 0.03, PLATFORM + 0.002, s * 0.65, s * 1.5));
      for (const z of [0.76, 1.36]) add(parts, M.orange, box(ahead(HEADSTOCK), ahead(0.52), 1.31, PLATFORM - 0.02, s * z - 0.02, s * z + 0.02));
    }
    add(parts, M.orange, box(ahead(HEADSTOCK), ahead(0.44), PLATFORM - 0.03, PLATFORM + 0.002, -0.25, 0.25), box(ahead(1.5), ahead(HEADSTOCK), PLATFORM, 1.477, -W, W), box(ahead(HEADSTOCK + 0.03), ahead(HEADSTOCK), SKIRT, PLATFORM, -W, W));
    add(parts, M.nose, facing(new THREE.TorusGeometry(0.19, 0.009, 8, 48).rotateY(Math.PI / 2).translate(0.004, 0, 0), 1.934, 0)); add(parts, M.orange, facing(box(-0.03, 0.06, -0.085, 0.085, -0.29, 0.29), 1.62, 0));
    for (const z of [0.3, -0.22]) add(parts, M.steel, rod([noseX(2.13, z) - 0.02, 2.24, z], [noseX(2.13, z) + 0.04, 2.24, z], 0.03, 14));

    // Buffers, the draw plate with its hook and screw coupling, and the hoses with their taps.
    for (const s of [-1, 1]) {
      const z = s * 1.0, y = BUFFER_Y;
      add(parts, M.buffer, box(ahead(HEADSTOCK), ahead(HEADSTOCK - 0.05), y - 0.19, y + 0.19, z - 0.19, z + 0.19), rod([ahead(HEADSTOCK), y, z], [ahead(0.2), y, z], 0.142, 28), rod([ahead(0.2), y, z], [ahead(0.05), y, z], 0.12, 28));
      add(parts, M.head, rod([ahead(0.05), y, z], [ahead(0.025), y, z], 0.253, 44), rod([ahead(0.025), y, z], [LOCO_M, y, z], 0.25, 44, 0.2));
      for (const [at, r, drop] of [[0.68, 0.024, 0.46], [0.46, 0.024, 0.44], [0.27, 0.036, 0.52]]) {
        add(parts, r > 0.03 ? M.under : M.hoseTap, rod([ahead(0.62), 1.06, s * at], [ahead(0.54), 1.03, s * at], r + 0.012, 12));
        add(parts, M.rubber, tube([[ahead(0.56), 1.04, s * at], [ahead(0.46), 0.95, s * at], [ahead(0.45), 1.04 - drop, s * at * 0.98], [ahead(0.55), 0.6, s * (at - 0.06)]], r, 10));
      }
      // Guard irons and the pipes that curve in under the buffer beam.
      add(parts, M.under, box(ahead(0.86), ahead(0.8), 0.2, 0.85, s * 0.78, s * 0.98), tube([[ahead(0.9), 0.85, s * 1.32], [ahead(0.86), 0.6, s * 1.24], [ahead(0.86), 0.36, s * 1.0], [ahead(0.86), 0.28, s * 0.6]], 0.032, 10));
      add(parts, M.under, box(ahead(1.95), ahead(1.3), 0.5, SKIRT + 0.02, s * 0.5, s * 1.25), box(ahead(1.32), ahead(0.9), 0.62, SKIRT + 0.02, s * 0.3, s * 1.2));
    }
    const plate = outline([[-0.51, 0.16], [0.51, 0.16], [0.51, 0.77], [0.55, 0.8], [0.55, 1.17], [0.39, 1.25], [-0.39, 1.25], [-0.55, 1.17], [-0.55, 0.8], [-0.51, 0.77]]);
    add(parts, M.buffer, new THREE.ExtrudeGeometry(plate, { depth: 0.03, bevelEnabled: false }).rotateY(Math.PI / 2).translate(ahead(HEADSTOCK), 0, 0));
    for (const z of [-0.47, -0.3, -0.1, 0.1, 0.3, 0.47]) for (const y of [0.22, 1.18]) add(parts, M.buffer, rod([ahead(HEADSTOCK - 0.03), y - (y > 1 && Math.abs(z) > 0.4 ? 0.06 : 0), z], [ahead(HEADSTOCK - 0.045), y - (y > 1 && Math.abs(z) > 0.4 ? 0.06 : 0), z], 0.017, 10));
    const hook = new THREE.Shape().moveTo(0, -0.05).lineTo(0.2, -0.05).absarc(0.25, 0.02, 0.085, -2.1, 1.4, false).lineTo(0.245, 0.055).absarc(0.24, 0.02, 0.035, 1.2, -2.2, true).lineTo(0.12, 0.05).lineTo(0, 0.05).closePath();
    add(parts, M.head, new THREE.ExtrudeGeometry(hook, { depth: 0.05, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).translate(ahead(HEADSTOCK - 0.03), BUFFER_Y, -0.025));
    const pin = ahead(HEADSTOCK - 0.17);
    for (const s of [-1, 1]) add(parts, M.head, rod([pin, 1.0, s * 0.055], [pin + 0.02, 0.76, s * 0.055], 0.015), rod([pin + 0.02, 0.72, s * 0.05], [pin - 0.02, 0.5, s * 0.05], 0.015));
    add(parts, M.head, rod([pin + 0.02, 0.76, -0.1], [pin + 0.02, 0.76, 0.1], 0.028), rod([pin + 0.02, 0.74, 0], [pin + 0.02, 0.52, 0], 0.02), rod([pin - 0.02, 0.5, -0.08], [pin - 0.02, 0.5, 0.08], 0.026), rod([pin + 0.02, 0.66, 0], [pin + 0.13, 0.6, 0.02], 0.011));

    // ── Roof: walkway, and one end's pantograph gear ──
    add(parts, M.deck, box(LOCO_M / 2, ahead(2.0), ROOF - 0.03, DECK, -1.0, 1.0));
    add(parts, M.steel, tube([[ahead(2.05), DECK, 0.75], [ahead(2.05), DECK + 0.2, 0.75], [ahead(2.35), DECK + 0.2, 0.75], [ahead(2.35), DECK, 0.75]], 0.012, 8, 0.1));
    // The breaker's grey case and its insulator, ahead of the pantograph.
    add(parts, M.alloy, box(ahead(3.25), ahead(2.72), DECK, DECK + 0.14, -0.16, 0.16), rod([ahead(3.05), DECK + 0.25, 0], [ahead(2.33), DECK + 0.25, 0], 0.13, 28));
    for (let i = 0; i < 7; i++) add(parts, M.insulator, rod([ahead(3.13 + i * 0.045), DECK + 0.25, 0], [ahead(3.155 + i * 0.045), DECK + 0.25, 0], 0.075, 20));

    // ── Under the floor: sandbox, and half the transformer's case ──
    const [b0, b1] = [ahead(6.18), ahead(5.6)];
    {
      const z = 1.18, taper = new THREE.CylinderGeometry(0.4, 0.14, 0.34, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.75);
      add(parts, M.under, box(b0, b1, 0.97, SOLE, z - 0.22, z + 0.22), taper.translate((b0 + b1) / 2, 0.8, z), rod([(b0 + b1) / 2, 0.64, z], [(b0 + b1) / 2, 0.54, z], 0.065, 14));
      add(parts, M.rubber, tube([[(b0 + b1) / 2, 0.55, z], [b1 - 0.1, 0.42, z - 0.05], [b1 + 0.3, 0.22, z - 0.18], [b1 + 0.62, 0.12, z - 0.3]], 0.022, 8));
      add(parts, M.under, box(b1 + 0.02, b1 + 0.16, 0.72, 1.05, z - 0.1, z + 0.16));
    }
    const tank = new THREE.Shape([[6.21, 1.1], [6.33, 0.353], [11.05, 0.353], [11.32, 1.1]].map(([x, y]) => new THREE.Vector2(x, y)));
    const t = new THREE.ExtrudeGeometry(tank, { depth: 1.36, bevelEnabled: false }), tp = t.getAttribute("position");
    // Its sides lean in towards the rail, as the photograph shows.
    for (let i = 0; i < tp.count; i++) if (tp.getZ(i) > 1) tp.setZ(i, 1.36 - (1.1 - tp.getY(i)) * 0.2);
    t.computeVertexNormals();
    add(parts, M.under, t);
    for (const [a, b] of [[6.6, 7.95], [8.25, 8.75], [9.45, 9.95], [10.2, 10.7]]) {
      const lean = (y: number) => 1.36 - (1.1 - y) * 0.2;
      for (const [p, q, r, s] of [[a, b, 1.0, 1.0], [a, b, 0.42, 0.42], [a, a, 0.42, 1.0], [b, b, 0.42, 1.0]]) add(parts, M.dark, rod([p, r, lean(r) + 0.002], [q + 1e-4, s, lean(s) + 0.002], 0.006, 5));
      for (const x of [a + 0.08, b - 0.08]) for (const y of [0.5, 0.93]) add(parts, M.steel, rod([x, y, lean(y)], [x, y, lean(y) + 0.012], 0.014, 10));
    }

    // ── The bogie: one motor between the frames, coils either side of each box ──
    const centre = LOCO_M / 2 + LOCO_PIVOT_M, track = gaugeM / 2 + 0.1;
    for (const s of [-1, 1] as const) {
      const z = s * 1.12, at = (dx: number, y: number, dz = 0): Vec => [centre + dx, y, z + s * dz];
      const frame = outline([[-1.75, 0.92], [-1.75, 0.66], [-1.5, 0.62], [-1.42, 0.92], [-0.76, 0.92], [-0.68, 0.36], [0.68, 0.36], [0.76, 0.92], [1.42, 0.92], [1.5, 0.62], [1.75, 0.66], [1.75, 0.92], [1.5, 1.04], [0.75, 1.04], [0.4, 0.86], [-0.4, 0.86], [-0.75, 1.04], [-1.5, 1.04]]);
      add(parts, M.under, new THREE.ExtrudeGeometry(frame, { depth: 0.1, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).translate(centre, 0, z - 0.05));
      for (const e of [-1, 1]) {
        const a = e * (AXLES_M / 2);
        const tread = [[0.1, -0.02], [WHEEL_R - 0.075, 0], [WHEEL_R - 0.01, 0.01], [WHEEL_R, 0.1], [WHEEL_R + 0.03, 0.115], [WHEEL_R + 0.03, 0.14], [WHEEL_R - 0.05, 0.145], [WHEEL_R - 0.075, 0.1], [0.2, 0.08], [0.1, 0.12]].map(([r, y]) => new THREE.Vector2(r, y));
        add(parts, M.wheel, new THREE.LatheGeometry(tread, 56).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(centre + a, WHEEL_R, s * track));
        add(parts, M.under, rod(at(a, WHEEL_R, -0.12), at(a, WHEEL_R, 0.12), 0.19, 28), rod(at(a, WHEEL_R, 0.12), at(a, WHEEL_R, 0.16), 0.105, 24), box(centre + a - 0.45, centre + a + 0.45, 0.34, 0.41, z - 0.12, z + 0.12));
        for (const d of [-0.3, 0.3]) {
          const coil = Array.from({ length: 61 }, (_, i) => { const q = (i / 60) * Math.PI * 2 * 6.5; return new THREE.Vector3(centre + a + d + Math.cos(q) * 0.105, 0.42 + 0.46 * (i / 60), z + s * 0.03 + Math.sin(q) * 0.105); });
          add(parts, M.under, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 130, 0.024, 6), rod(at(a + d, 0.88, 0.03), at(a + d, 0.94, 0.03), 0.13, 18), rod(at(a + d, 0.42, 0.03), at(a + d, 0.86, 0.03), 0.055, 10));
        }
        // Brake shoe, its hanger, and a damper out at the frame's end.
        add(parts, M.under, box(centre + e * (AXLES_M / 2 - WHEEL_R - 0.12), centre + e * (AXLES_M / 2 - WHEEL_R - 0.03), 0.36, 0.72, s * (track - 0.08), s * (track + 0.09)), box(centre + e * (AXLES_M / 2 + WHEEL_R + 0.03), centre + e * (AXLES_M / 2 + WHEEL_R + 0.12), 0.36, 0.72, s * (track - 0.08), s * (track + 0.09)));
        add(parts, M.under, rod(at(e * 1.68, 0.46, 0.1), at(e * 1.56, 0.98, 0.1), 0.045, 12), rod(at(e * 0.5, 0.24, 0.1), at(e * 0.34, 0.8, 0.13), 0.036), rod(at(e * 0.5, 0.24, 0.1), at(e * 1.75, 0.25, 0.1), 0.02));
      }
      // Brake cylinder, its rods, and the yaw damper at the inner end.
      add(parts, M.under, rod(at(-0.22, 0.79, 0.2), at(0.12, 0.79, 0.2), 0.12, 24), rod(at(0.12, 0.79, 0.2), at(0.36, 0.8, 0.2), 0.03), rod(at(-0.36, 0.8, 0.2), at(-0.22, 0.79, 0.2), 0.05), rod(at(-0.42, 0.5, 0.14), at(0.42, 0.5, 0.14), 0.032));
      add(parts, M.under, rod(at(-1.45, 0.98, 0.2), at(-0.75, 0.98, 0.2), 0.055, 16), rod(at(-0.75, 0.98, 0.2), at(-0.55, 0.98, 0.2), 0.026), box(centre - 1.78, centre - 1.46, 0.88, 1.06, z + s * 0.08, z + s * 0.26));
    }
    // Steps below the cab door hang on the bogie.
    for (const s of [-1, 1]) for (const dx of [0.9, 1.3]) add(parts, M.under, rod([centre + dx, 0.38, s * 1.4], [centre + dx, 1.0, s * 1.4], 0.018, 8));
    for (const s of [-1, 1]) for (const y of [0.4, 0.86]) add(parts, M.under, box(centre + 0.88, centre + 1.32, y, y + 0.025, s * 1.3, s * 1.46));
    for (const e of [-1, 1]) add(parts, M.wheel, rod([centre + (e * AXLES_M) / 2, WHEEL_R, -track], [centre + (e * AXLES_M) / 2, WHEEL_R, track], 0.1, 16));
    add(parts, M.dark, box(centre - 1.7, centre + 1.7, 0.8, 1.02, -0.95, 0.95));
    add(parts, M.under, rod([centre, 0.62, -0.62], [centre, 0.62, 0.62], 0.36, 24), box(centre - 1.0, centre + 1.0, 0.45, 0.8, -0.6, 0.6));
  }

  /** A pantograph folded down, its knee towards the middle of the roof. */
  function folded(parts: Parts, x: number, knee: Side) {
    const at = (dx: number, y: number, z: number): Vec => [x + knee * dx, y, z];
    for (const dx of [-0.74, 0.74]) for (const z of [-0.62, 0.62]) add(parts, M.insulator, stack(x + dx, z, DECK, 4.09));
    for (const z of [-0.6, 0.6]) add(parts, M.pan, rod(at(-0.76, 4.12, z), at(0.76, 4.12, z), 0.03));
    add(parts, M.pan, rod(at(-0.45, 4.12, -0.6), at(-0.45, 4.12, 0.6), 0.03), rod(at(0.45, 4.12, -0.6), at(0.45, 4.12, 0.6), 0.03), rod(at(-0.4, 4.0, 0), at(1.7, 4.05, 0), 0.05, 14, 0.036),
      rod(at(1.7, 4.06, -0.03), at(-0.35, 4.2, -0.26), 0.022), rod(at(1.7, 4.06, 0.03), at(-0.35, 4.2, 0.26), 0.022), rod(at(-0.1, 4.04, 0.14), at(0.6, 4.05, 0.14), 0.05, 14));
    for (const dx of [-0.52, -0.2]) {
      add(parts, M.pan, box(x + knee * dx - 0.02, x + knee * dx + 0.02, 4.26, 4.295, -0.55, 0.55));
      for (const s of [-1, 1]) add(parts, M.pan, rod(at(dx, 4.278, s * 0.55), at(dx, 4.2, s * 0.78), 0.016), rod(at(dx, 4.2, s * 0.78), at(dx, 4.06, s * 0.88), 0.014));
    }
  }
  const stack = (x: number, z: number, y0: number, y1: number, r = 0.095) => {
    const n = 5, pts = [new THREE.Vector2(0.04, 0)];
    for (let i = 0; i < n; i++) { const y = ((y1 - y0 - 0.06) * (i + 0.5)) / n + 0.02; pts.push(new THREE.Vector2(0.05, y - 0.024), new THREE.Vector2(r, y - 0.006), new THREE.Vector2(0.05, y + 0.02)); }
    pts.push(new THREE.Vector2(0.045, y1 - y0));
    return new THREE.LatheGeometry(pts, 18).translate(x, y0, z);
  };

  function locomotive(): Built {
    const one: Parts = new Map(), parts: Parts = new Map();
    half(one);
    for (const [m, geometries] of one) add(parts, m, ...geometries, ...geometries.map((g) => g.clone().rotateY(Math.PI).translate(LOCO_M, 0, 0)));
    add(parts, M.roof, box(2.49, ahead(2.49), ROOF - 0.04, ROOF - 0.005, -1.19, 1.19));

    // ── What stands on the roof once: raised pantograph behind, folded one ahead ──
    const [rear, fore] = [4.43, 13.21];
    const turned: Put = (m, ...g) => add(parts, m, ...g.map((it) => it.rotateY(Math.PI).translate(2 * rear, 0, 0)));
    pantograph(turned, M, rear, CONTACT_WIRE_M, DECK);
    folded(parts, fore, -1);
    // The air conditioner: a silver case with two louvred lights in each flank.
    const [c0, c1, c2, c3, low, high] = [6.44, 6.71, 9.43, 9.69, DECK, 4.35];
    const inset = (y: number) => 0.92 - Math.max(0, y - 4.1) * 0.9;
    add(parts, M.alloy, box(c1, c2, high - 0.02, high, -inset(high), inset(high)));
    for (const s of [1, -1]) {
      add(parts, M.alloy, surface(3, 2, (r, c) => { const y = [low, 4.1, high][r]; return [c ? c3 - (c3 - c2) * ((y - low) / (high - low)) : c0 + (c1 - c0) * ((y - low) / (high - low)), y, s * inset(y), 0, 0]; }, s < 0));
      for (const [a, b] of [[6.9, 8.0], [8.13, 9.21]]) {
        add(parts, M.dark, box(a, b, 3.775, 4.075, s * 0.9, s * 0.924));
        for (let y = 3.8; y < 4.06; y += 0.034) add(parts, M.slat, box(a, b, y, y + 0.014, s * 0.92, s * 0.936));
        for (const x of [a, (a + b) / 2, b]) add(parts, M.alloy, box(x - 0.014, x + 0.014, 3.775, 4.075, s * 0.92, s * 0.942));
      }
    }
    for (const [a, b, flip] of [[c0, c1, true], [c3, c2, false]] as const) add(parts, M.alloy, surface(3, 2, (r, c) => { const y = [low, 4.1, high][r]; return [a + (b - a) * ((y - low) / (high - low)), y, (c ? 1 : -1) * inset(y), 0, 0]; }, !flip));
    // Main switchgear: insulators with the bus bar over them, joined to both pantographs.
    for (const [x, z, h] of [[9.86, 0.3, 4.2], [10.2, -0.2, 4.24], [10.41, 0.35, 4.16], [10.72, -0.25, 4.24], [11.06, 0.2, 4.2]]) add(parts, M.insulator, stack(x, z, DECK, h, 0.105)), add(parts, M.pan, box(x - 0.06, x + 0.06, h, h + 0.05, z - 0.06, z + 0.06));
    const wire = (...pts: Vec[]) => add(parts, M.pan, tube(pts, 0.012, 6));
    wire([5.2, 4.14, 0.5], [5.9, 4.22, 0.45], [6.75, 4.375, 0.4], [9.4, 4.375, 0.4], [9.86, 4.26, 0.3]); wire([9.86, 4.26, 0.3], [10.2, 4.3, -0.2], [10.72, 4.3, -0.25], [11.06, 4.26, 0.2]); wire([11.06, 4.26, 0.2], [11.8, 4.2, 0.4], [12.45, 4.14, 0.6]); wire([10.2, 4.3, -0.2], [10.41, 4.22, 0.35]);
    for (const s of [-1, 1]) for (const x of [3.0, 6.2, 9.4, 12.6]) add(parts, M.steel, rod([x, DECK + 0.03, s * 1.05], [x + 1.4, DECK + 0.03, s * 1.05], 0.014));
    add(parts, M.under, box(HEADSTOCK + 0.1, ahead(HEADSTOCK + 0.1), 1.0, 1.12, -1.36, 1.36));
    return merge(parts, occlusion);
  }

  // ── Lettering: sheets laid on the paint ────────────────────────────────
  const sheet = (w: number, h: number, px: number, draw: (c: CanvasRenderingContext2D) => void) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
    map: canvasTexture(px, Math.round((px * h) / w), (c) => { c.scale(px / w, px / w); draw(c); }, true), transparent: true, roughness: 0.42, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  /** The railway's mark of the time, one ribbon, scaled off the drawing. */
  const mark = sheet(1.44, 0.74, 1024, (c) => {
    c.translate(-0.185, -2.056); c.scale(0.00272, 0.00272);
    c.strokeStyle = "#231c1b"; c.lineWidth = 61; c.lineJoin = "round";
    c.beginPath();
    c.moveTo(288, 793); c.lineTo(178, 793); c.bezierCurveTo(85, 793, 85, 935, 178, 935); c.lineTo(262, 935);
    c.bezierCurveTo(322, 935, 322, 793, 395, 793); c.lineTo(488, 793); c.bezierCurveTo(581, 793, 581, 938, 488, 938); c.lineTo(440, 938); c.bezierCurveTo(405, 938, 392, 950, 352, 1019);
    c.stroke();
    // Its two ends are cut on the slant.
    c.globalCompositeOperation = "destination-out";
    c.beginPath(); c.moveTo(308, 755); c.lineTo(330, 755); c.lineTo(290, 830); c.lineTo(268, 830); c.fill();
    c.beginPath(); c.rect(250, 1019, 250, 60); c.fill();
  });
  const lettered = (w: number, h: number, back: string | null) => sheet(w, h, 512, (c) => {
    if (back) { c.fillStyle = back; c.fillRect(0, 0, w, h); }
    c.fillStyle = YELLOW; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `600 ${h * 0.78}px 'DIN Condensed', 'Arial Narrow', Helvetica, sans-serif`;
    c.fillText(NUMBER, w / 2, h * 0.53, w * 0.92); c.fillRect(w * 0.27, h * 0.86, w * 0.6, h * 0.05);
  });
  const number = lettered(0.56, 0.15, ORANGE), small = lettered(0.72, 0.105, null);

  const built = locomotive();
  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = { white: glowing(0xfff0d2, 4), offWhite: standard(0xb9bfc2, 0.1, 0.55), offRed: standard(0x8c1622, 0.12) };
  const halo = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,240,210,0.9)"); g.addColorStop(0.18, "rgba(255,228,186,0.3)"); g.addColorStop(1, "rgba(255,214,160,0)");
      c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });

  function dressed(head: boolean): THREE.Group {
    const loco = toGroup(built);
    for (const end of [1, -1] as const) {
      const turn = new THREE.Group();
      if (end < 0) { turn.rotation.y = Math.PI; turn.position.x = LOCO_M; }
      loco.add(turn);
      const place = (it: THREE.Object3D, x: number, y: number, z: number, facing = false) => { it.position.set(x, y, z); if (facing) it.rotation.set(0, Math.PI / 2, 0, "YXZ"); turn.add(it); return it; };
      place(mark.clone(), 13.875, 1.975, HALF_WIDTH_M + 0.004); place(small.clone(), 8.95, 1.262, HALF_WIDTH_M + 0.004);
      const tilt = Math.atan2(0.19, 0.655), plateAt = noseX(1.62, 0) + 0.07;
      place(number.clone(), plateAt, 1.62, 0, true).rotation.x = tilt;
      const on = head && end > 0;
      const lens = (y: number, z: number, r: number, m: THREE.Material, x = noseX(y, z) + 0.112) => { const it = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 12, 0, 7, 0, 0.6).translate(0, -r * 0.82, 0).rotateZ(-Math.PI / 2), m); place(it, x, y, z); };
      const lamp = (y: number, z: number, r: number, x?: number) => {
        lens(y, z, r, on ? LENS.white : LENS.offWhite, x);
        if (!on) return;
        const glow = new THREE.Sprite(halo);
        glow.scale.setScalar(1.0);
        place(glow, (x ?? noseX(y, z)) + 0.2, y, z);
      };
      lamp(3.576, 0, 0.235, ahead(0.885));
      for (const s of [-1, 1]) { lamp(1.723, s * 0.83, 0.21); lens(1.693, s * 0.57, 0.155, LENS.offRed); }
    }
    return loco;
  }

  const coach = arcoCoaches(gaugeM);
  return {
    lengthM: TRAIN_M,
    contactWireM: CONTACT_WIRE_M,
    variant: (trip) => (trip.destination === "Valença" ? "turned" : ""),
    build(index, count, trip) {
      const turned = trip?.destination === "Valença";
      /** Hang a vehicle from the middle of its bogies, which is what the track steers. */
      const hang = (body: THREE.Group, length: number, front: number, pivot: number, lengthM: number, way = 1): UnitCar => {
        body.position.x = (-way * length) / 2;
        body.rotation.y = way > 0 ? 0 : Math.PI;
        return { object: new THREE.Group().add(body), behind: front + length / 2, pivot, lengthM };
      };
      return [
        hang(dressed(index === 0), LOCO_M, 0, LOCO_PIVOT_M, HEADSTOCKS_M),
        ...(turned ? COACHES.toReversed() : COACHES).map((kind, i) => {
          const last = index === count - 1 && i === COACHES.length - 1;
          return hang(coach(kind, last ? (turned ? 1 : -1) : null), COACH_M, LOCO_M + i * COACH_M, COACH_PIVOT_M, COACH_M - 0.3, turned ? -1 : 1);
        }),
      ];
    },
  };
};
