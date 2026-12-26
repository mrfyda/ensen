// UNIT MODEL — CP 9630, exterior: the metre-gauge two-car diesel of the Vouga line
// (car A carries the engine, car B the traction motors), in metres.
//
// The dimensioned drawing (trainlogistic.com, eg-9630) contradicts itself. Its total
// length, coupler height, gauge, end overhang and seating figures all agree with one
// scale, and so does the datasheet's 880 mm wheel; but eight figures, among them the
// width, both heights, bogie spacing and wheelbase, are printed 1.25 times too large.
// They are divided by 1.25 here: the lengths then add up to the 38.55 m printed, and
// cameras solved for CP's own photo of 9635 and a 2022 one of 9636 confirm the width,
// the roof and the wheelbase.
//
// Sourced: those figures. Doors and windows are SCALED off the drawing (±0.03 m).
// Window heights, front, roof section, levels, lamps, hoses and livery are MEASURED
// off CP's photo of 9635 (±0.03 m); roof hoods and exhaust, off photos, to ±0.5 m.
// ESTIMATED: how far out the bogie frames stand, depths behind the front, and the
// equipment under car B and on car A's left.
//
// Car-local axes: x from the coupling plane between the cars towards the cab, y up
// from the rail head, z to the right of travel.

import * as THREE from "three";

import { box, brushedTexture, canvasTexture, cpMark, flank, lerpTable, merge, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

const PRINTED_TOO_LARGE = 1.25;
const OVERHANG_M = 3.1, COUPLER_M = 0.375, GAP_M = 0.4;         // bogie to body end, either way; body to coupler face; between bodies
export const BOGIE_GAP_M = 15.625 / PRINTED_TOO_LARGE, AXLE_GAP_M = 2.875 / PRINTED_TOO_LARGE;
export const WIDTH_M = 3.28 / PRINTED_TOO_LARGE, FRONT_TOP_M = 4.328 / PRINTED_TOO_LARGE, TOP_M = 4.694 / PRINTED_TOO_LARGE;
/** One car, from the middle of the gap between them to its coupler face. */
export const CAR_M = GAP_M / 2 + 2 * OVERHANG_M + BOGIE_GAP_M + COUPLER_M;
export const UNIT_M = 2 * CAR_M;
export const COUPLER_UP_M = 1.02;
const WHEEL_R = 0.44;
/** The widest part of the Unit: its door steps, out from the centre line. */
export const STEPS_M = 1.41;

const HALF = WIDTH_M / 2, INNER = GAP_M / 2, MID = INNER + OVERHANG_M + BOGIE_GAP_M / 2;
const BACK = (behind: number) => CAR_M - behind;                  // the photos were measured back from the coupler
const JOINT = BACK(0.684);                                        // where the moulded front meets the metal body

// Heights of the breaks in the body side.
const HEM = 0.99, SOLE = 1.088, RIBS = 1.187, BELT = 1.925, RED_TOP = 3.067, CANT = 3.16;
const GLASS: Pair = [2.02, 2.89], RAIL_Y = 2.475;
const RIB_PITCH = (BELT - RIBS) / 9;

type Car = "engine" | "motor";
/** Everything along a side, in metres back from the coupler. */
interface Flank { windows: Pair[]; doors: Pair[]; louvres?: Pair[]; cabDoor: boolean }
const FRONT_PAIR: Pair[] = [[2.482, 3.543], [3.729, 4.796]], REAR_PAIR: Pair[] = [[15.5, 16.57], [16.75, 17.81]];
const MIDDLE: Pair[] = [[7.747, 8.808], [8.99, 10.05], [10.24, 11.3], [11.49, 12.55]], DOORS: Pair[] = [[5.509, 7.022], [13.273, 14.775]];
const FLANKS: Record<Car, Record<"left" | "right", Flank>> = {
  engine: {
    left: { windows: [...FRONT_PAIR, ...MIDDLE, ...REAR_PAIR], doors: DOORS, cabDoor: false },
    // The exhaust rises where a window is missing.
    right: { windows: [...FRONT_PAIR, ...MIDDLE.slice(1), ...REAR_PAIR], doors: DOORS, cabDoor: true },
  },
  motor: {
    left: { windows: [...FRONT_PAIR, ...MIDDLE, ...REAR_PAIR], doors: DOORS, cabDoor: false },
    right: { windows: [...FRONT_PAIR, ...MIDDLE], doors: DOORS, louvres: [[16.405, 17.465], [17.7, 18.77]], cabDoor: true },
  },
};
const CAB_WINDOW: Pair = [1.4, 1.93], SLIM_WINDOW: Pair = [0.905, 1.205], SLIM: Pair = [2.11, 2.826], CAB_DOOR: Pair = [1.316, 2.047];
const FLAT_TO = 1.95;                                             // the plain panel behind the front ends here

const { onSide, rim } = flank(() => HALF);
const smooth = THREE.MathUtils.smoothstep;

/** The saloon's roof, from the gutter to the middle. */
const ROOF = new THREE.CatmullRomCurve3(([[HALF, CANT], [1.2, 3.255], [1.125, 3.315], [0.917, 3.463], [0.709, 3.58], [0.45, 3.672], [0.2, 3.72], [0, 3.73]] as Pair[])
  .map(([z, y]) => new THREE.Vector3(0, y, z)), false, "centripetal");
/** The lower roof over the cab, and the outline of the front. */
const BROW: Pair[] = [[HALF, 3.136], [0.985, 3.425], [0, FRONT_TOP_M]];

// ── The moulded front ────────────────────────────────────────────────────
const CHIN: Pair = [1.39, 1.19], EDGE_R = 0.07;
/** How far the leaning face stands behind the coupler at a height. */
const faceBack = (y: number) => 0.377 + ((y - 1.33) / 2.105) * 0.191;
const LEAN = Math.atan(0.191 / 2.105);
const SCREENS: Pair[] = [[0.071, 1.19], [-1.18, -0.071]], SCREEN: Pair = [2.115, 2.975];
const LAMP = { z: 0.88, y: 1.598, w: 0.355, h: 0.245 };

const DIGITS = 'Helvetica, Arial, sans-serif';

/** Where a car gets dirty, painted in metres from the steps to the roof. */
function paintSoiling(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "rgb(22,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / CAR_M, 0, 0, height / (TOP_M - 0.6), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => TOP_M - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, CAR_M, 0.6, 1.5, 0.55);
  fade(0, CAR_M, 0.6, 2.1, 0.15);
  fade(0, CAR_M, TOP_M, 3.0, 0.3);
  for (let i = 0; i < 230; i++) fade(rnd(0, JOINT), rnd(0.01, 0.05), CANT, rnd(2.0, 2.9), rnd(0.04, 0.17));
  for (let i = 0; i < 170; i++) fade(rnd(0, JOINT), rnd(0.01, 0.05), GLASS[0], rnd(1.2, 1.8), rnd(0.04, 0.2));
  for (const [a, b] of DOORS) {
    for (const d of [a, b]) fade(BACK(d) - 0.06, 0.12, 3.05, 1.0, 0.26);
    fade(BACK(b), b - a, 0.62, 1.5, 0.3);
  }
  for (const c of [MID - BOGIE_GAP_M / 2, MID + BOGIE_GAP_M / 2]) for (let i = 0; i < 34; i++) fade(c + rnd(-2, 2), rnd(0.05, 0.4), 0.8, rnd(1.1, 1.8), rnd(0.08, 0.3));
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (y > HEM) return 0.76 + 0.24 * smooth(y, HEM, 1.8);
  if (Math.abs(z) > 1.28) return 0.7;
  return (0.26 + 0.74 * Math.min(1, Math.abs(z) / 1.15) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

/** A line of points turned with a radius at its inner corners. */
function filleted(pts: Pair[], r: number): Pair[] {
  const out: Pair[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = new THREE.Vector2(...pts[i]), a = new THREE.Vector2(...pts[i - 1]).sub(p), b = new THREE.Vector2(...pts[i + 1]).sub(p);
    const from = a.setLength(Math.min(r, a.length() / 2)).add(p), to = b.setLength(Math.min(r, b.length() / 2)).add(p);
    for (const q of new THREE.QuadraticBezierCurve(from, p, to).getPoints(6)) out.push([q.x, q.y]);
  }
  return [...out, pts[pts.length - 1]];
}

export default (P: TrainProfile): UnitModel => {
  if (!P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads spec.gaugeMm, which the profile does not carry`);
  const gaugeM = P.spec.gaugeMm / 1000;

  const brushed = brushedTexture();
  brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  brushed.repeat.set(0.5, 0.5);
  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide, ...more });
  const shaded = { vertexColors: true };
  const dirty = { soiling: canvasTexture(4096, 512, paintSoiling, false), lengthM: CAR_M, low: 0.6, high: TOP_M };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4d443a) => weather(m, { ...dirty, grime, dust, wave, dirt });
  const metal = (color: number, roughness: number, grime: number, wave: number) => worn(new THREE.MeshPhysicalMaterial({
    color, roughness, metalness: 0.8, anisotropy: 0.4, vertexColors: true, map: brushed, roughnessMap: brushed, side: THREE.DoubleSide,
  }), grime, 0.4, wave, 0x574a3c);
  const lit = (color: number) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  const M = {
    ribbed: metal(0xb7b5af, 0.4, 0.8, 0.02),
    plain: metal(0xb0aea8, 0.44, 0.75, 0.05),
    cant: worn(standard(0x6d7678, 0.5, 0.35, shaded), 0.5, 0.3, 0.03),
    red: worn(standard(0xa8141c, 0.34), 0.32, 0.25, 0.035),
    grille: worn(standard(0xca1a1c, 0.4), 0.3, 0.3),
    plate: worn(standard(0x2b4374, 0.5), 0.3, 0.2),
    bead: worn(standard(0xb52a30, 0.35), 0.3, 0.6),
    blue: worn(standard(0x2c3a4c, 0.4), 0.3, 0.3),
    frame: worn(standard(0xaeb0ae, 0.36, 0.6), 0.45, 0.35),
    recess: worn(standard(0x85827b, 0.5, 0.5, shaded), 0.7, 0.5),
    leaf: worn(standard(0x989690, 0.42, 0.55, shaded), 0.6, 0.35, 0.03),
    roof: worn(standard(0x9b9c9a, 0.5, 0.45, shaded), 0.5, 0.45, 0.02, 0x3d3832),
    strip: worn(standard(0xc9cbca, 0.42, 0.25), 0.4, 0.3),
    pod: worn(standard(0xa9a69e, 0.42, 0.6), 0.45, 0.4, 0.05),
    rubber: standard(0x101113, 0.8),
    dark: standard(0x0c0d0e, 0.95),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x04090a, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.86, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    screen: new THREE.MeshPhysicalMaterial({
      color: 0x030506, roughness: 0.04, ior: 1.9, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    step: worn(standard(0xc98a35, 0.65), 0.35, 0.3),
    steel: worn(standard(0xb9bab8, 0.3, 0.85), 0.35, 0.3),
    under: worn(standard(0x4d463e, 0.85, 0.2, shaded), 0.7, 0.6, 0, 0x54483a),
    wheel: worn(standard(0x5d5047, 0.5, 0.65, shaded), 0.6, 0.4, 0, 0x4a3a2c),
    exhaust: worn(standard(0xa39e93, 0.45, 0.65, shaded), 0.45, 0.3),
    engine: worn(standard(0x4c4a45, 0.6, 0.45, shaded), 0.7, 0.5),
    plough: worn(standard(0x33404d, 0.55, 0.1), 0.55, 0.5),
    coupler: worn(standard(0x35373a, 0.55, 0.45), 0.5, 0.5),
    yellow: worn(standard(0xd9a81a, 0.6), 0.4, 0.3),
    handle: standard(0xb0302a, 0.5),
    blind: standard(0x7d919b, 0.9),
    desk: standard(0x35465a, 0.5),
    // The saloon is lit by its own tubes, not by the sun.
    wall: lit(0x77775a), ceiling: lit(0x6b6c54), floor: lit(0x202224), cabWall: lit(0x3d4244),
    seat: standard(0x1c8f96, 0.95, 0, { emissive: 0x156a70, emissiveIntensity: 0.4 }), seatBack: standard(0x33363a, 0.8),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2d6).multiplyScalar(2) }),
    mark: standard(0xffffff, 0.55, 0, {
      transparent: true, side: THREE.FrontSide,
      map: canvasTexture(512, 300, (c) => {
        c.scale(512, 512);
        cpMark(c, 0.5, 0.29, 0.96);
        c.globalCompositeOperation = "source-in";
        c.fillStyle = "#34373a";
        c.fillRect(0, 0, 1, 1);
      }, true),
    }),
  };
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
  const into = (parts: Parts): Put => (m, ...g) => add(parts, m, ...g);

  /** A run of the side between two heights, given back from the coupler, standing out by `proud`. */
  const strip = (parts: Parts, m: THREE.Material, side: Side, [a, b]: Pair, y0: number, y1: number, proud: number | ((y: number) => number) = 0, rows = 2) =>
    add(parts, m, surface(rows, 2, (r, c) => {
      const y = y0 + (y1 - y0) * (r / (rows - 1)), x = BACK(c ? a : b);
      return [x, y, side * (HALF + (typeof proud === "number" ? proud : proud(y))), x, y];
    }, side < 0));
  /** Broad flat ribs, each standing over the shadow of its lower edge. */
  const ribAt = (y: number) => { const t = (((y - RIBS) / RIB_PITCH) % 1 + 1) % 1; return 0.016 * smooth(t, 0.02, 0.14) * (1 - smooth(t, 0.8, 0.98)); };
  const outline = ([a, b]: Pair, y0: number, y1: number, r: number, grow = 0) => roundRect(BACK(b) - grow, y0 - grow, BACK(a) + grow, y1 + grow, r + grow);

  /** A window in the flat side; returns the hole it needs. */
  function window(parts: Parts, side: Side, at: Pair, [y0, y1]: Pair, r: number, framed: boolean) {
    const hole = outline(at, y0, y1, r, 0.014), seal = outline(at, y0, y1, r, 0.014), edge = outline(at, y0, y1, r), pane = framed ? outline(at, y0, y1, r - 0.02, -0.045) : edge;
    seal.holes.push(edge);
    add(parts, M.rubber, onSide(seal, side, 0.006), rim(edge, side, 0.006, -0.02));
    if (framed) {
      const frame = outline(at, y0, y1, r);
      frame.holes.push(pane);
      add(parts, M.frame, onSide(frame, side, 0.012), rim(pane, side, 0.012, -0.02), rim(edge, side, 0.012, -0.02));
      const z = side * HALF;
      add(parts, M.frame, box(BACK(at[1]) + 0.04, BACK(at[0]) - 0.04, RAIL_Y - 0.018, RAIL_Y + 0.018, z - side * 0.02, z + side * 0.01));
    }
    add(parts, M.glass, onSide(pane, side, -0.018));
    return hole;
  }

  function doorway(parts: Parts, side: Side, [a, b]: Pair) {
    const JAMB = 0.088, DEEP = 0.17, [lo, hi] = [BACK(b) + JAMB, BACK(a) - JAMB], TOP = 3.02, SILL = 1.19, LOW = 0.635;
    const z = side * HALF, back = z - side * DEEP, mid = (lo + hi) / 2;
    const frame = roundRect(BACK(b), LOW, BACK(a), 3.09, 0.004), opening = new THREE.Shape()
      .moveTo(lo, LOW + 0.03).lineTo(hi, LOW + 0.03).lineTo(hi, TOP - 0.09).quadraticCurveTo(hi, TOP, hi - 0.09, TOP).lineTo(lo + 0.09, TOP).quadraticCurveTo(lo, TOP, lo, TOP - 0.09).lineTo(lo, LOW + 0.03);
    frame.holes.push(opening);
    add(parts, M.plain, onSide(frame, side, 0.02), rim(roundRect(BACK(b), LOW, BACK(a), 3.09, 0.004), side, 0.02, -0.03));
    add(parts, M.recess, rim(opening, side, 0.02, -DEEP));
    add(parts, M.frame, box(BACK(b) - 0.1, BACK(a) + 0.1, 3.125, 3.15, z, z + side * 0.035));
    // Two leaves, set back behind the steps.
    for (const s of [-1, 1]) {
      const [x0, x1] = s < 0 ? [lo, mid - 0.012] : [mid + 0.012, hi], c = (x0 + x1) / 2 - s * 0.02;
      const leaf = roundRect(x0, SILL, x1, TOP, 0.02), pane = roundRect(c - 0.215, 2.0, c + 0.215, 2.915, 0.11), seal = roundRect(c - 0.235, 1.98, c + 0.235, 2.935, 0.13);
      leaf.holes.push(seal);
      const ring = seal.clone();
      ring.holes.push(pane);
      add(parts, M.leaf, onSide(leaf, side, -DEEP));
      add(parts, M.rubber, onSide(ring, side, -DEEP + 0.006), rim(pane, side, -DEEP + 0.006, -DEEP - 0.02));
      add(parts, M.glass, onSide(pane, side, -DEEP - 0.012));
      add(parts, M.frame, box(mid + s * 0.075 - 0.028, mid + s * 0.075 + 0.028, 1.735, 1.965, back, back + side * 0.012));
      add(parts, M.dark, box(mid + s * 0.075 - 0.014, mid + s * 0.075 + 0.014, 1.755, 1.945, back, back + side * 0.015));
      const h = (s < 0 ? lo : hi) - s * 0.045, out = z - side * 0.03;
      if (s < 0) add(parts, M.steel, rod([h, 1.36, out], [h, 2.48, out], 0.014, 12), rod([h, 1.36, out], [lo, 1.3, out], 0.014, 10), rod([h, 2.48, out], [lo, 2.54, out], 0.014, 10));
    }
    add(parts, M.rubber, box(mid - 0.013, mid + 0.013, SILL, TOP, back - side * 0.01, back + side * 0.004));
    // The step well, its two treads and what closes it from below.
    add(parts, M.recess, box(lo, hi, 0.95, SILL, back - side * 0.02, back), box(lo, hi, 0.66, 0.92, back, back + side * 0.02), box(lo, hi, 0.93, 0.945, back - side * 0.02, z - side * 0.04), box(lo, hi, LOW + 0.02, LOW + 0.03, back, z));
    add(parts, M.step, box(lo, hi, 0.925, 0.955, back + side * 0.01, z - side * 0.015), box(lo - 0.02, hi + 0.02, 0.64, 0.675, back + side * 0.02, side * STEPS_M));
    for (const x of [BACK(b) - 0.035, BACK(a) + 0.035]) add(parts, M.frame, rod([x, 1.99, z], [x, 1.99, z + side * 0.035], 0.028, 14));
  }

  function bodySide(parts: Parts, car: Car, side: Side) {
    const { windows, doors, louvres, cabDoor } = FLANKS[car][side < 0 ? "left" : "right"], z = side * HALF;
    const end = CAR_M - INNER, ribsFrom = cabDoor ? CAB_DOOR[1] : FLAT_TO;
    const between = (from: number): Pair[] => [[from, doors[0][0]], [doors[0][1], doors[1][0]], [doors[1][1], end - 0.14]];
    for (const run of between(ribsFrom)) {
      strip(parts, M.ribbed, side, run, RIBS, BELT, ribAt, 9 * 14 + 1);
      for (const x of run) strip(parts, M.plain, side, [x - (x === run[1] ? 0.03 : 0), x + (x === run[1] ? 0 : 0.03)], RIBS - 0.01, BELT + 0.005, 0.017);
    }
    for (const run of between(cabDoor ? CAB_DOOR[1] : 0.684)) {
      strip(parts, M.plain, side, run, SOLE, RIBS, 0.002); strip(parts, M.plain, side, run, HEM, SOLE, 0.006);
    }
    for (const [a, b] of [...between(cabDoor ? CAB_DOOR[1] : 0.684), ...(cabDoor ? [[0.684, CAB_DOOR[0]] as Pair] : [])]) {
      const wall = roundRect(BACK(b), BELT, BACK(a), RED_TOP, 0.001), within = (w: Pair) => w[0] > a && w[1] < b;
      const holes = windows.filter(within).map((w) => window(parts, side, w, GLASS, 0.085, true));
      if (within(SLIM_WINDOW)) holes.push(window(parts, side, SLIM_WINDOW, SLIM, 0.13, false));
      if (!cabDoor && within(CAB_WINDOW)) holes.push(window(parts, side, CAB_WINDOW, [2.045, 2.885], 0.07, false));
      wall.holes.push(...holes);
      // The skin, its lining, and the reveals between them.
      add(parts, M.red, onSide(wall, side, 0));
      add(parts, M.wall, onSide(wall, side, -0.06), ...holes.map((h) => rim(h, side, -0.002, -0.06)));
      for (const y of [1.978, 2.998]) strip(parts, M.bead, side, [a, b], y - 0.007, y + 0.007, 0.006);
    }
    // Equipment-room grilles, painted over with the body.
    for (const [a, b] of louvres ?? []) {
      const ring = outline([a, b], 1.95, 2.91, 0.02), inner = outline([a, b], 1.95, 2.91, 0.01, -0.05);
      ring.holes.push(inner);
      add(parts, M.red, onSide(ring, side, 0.022), rim(outline([a, b], 1.95, 2.91, 0.02), side, 0.022, 0), rim(inner, side, 0.022, 0));
      for (let x = BACK(b) + 0.07; x < BACK(a) - 0.06; x += 0.045) add(parts, M.grille, box(x, x + 0.022, 2.0, 2.86, z, z + side * 0.014));
    }
    for (const d of doors) doorway(parts, side, d);
    // The vehicle's number is on this plate, but no photo shows it clearly.
    strip(parts, M.plate, side, [9.67, 10.69], 2.98, 3.12, 0.014);

    // Behind the front: a plain panel, then the cab's door or its window.
    const plainTo = cabDoor ? CAB_DOOR[0] : FLAT_TO;
    strip(parts, M.plain, side, [0.684, plainTo], SOLE, BELT + 0.012, 0.002); strip(parts, M.plain, side, [0.684, plainTo], HEM, SOLE, 0.006);
    const skirt = new THREE.Shape(([[0.684, HEM], [0.684, 0.715], [1.195, 0.715], [1.385, HEM]] as Pair[]).map(([b, y]) => new THREE.Vector2(BACK(b), y)));
    add(parts, M.plain, onSide(skirt, side, 0.006));
    if (cabDoor) {
      const frame = outline(CAB_DOOR, 1.09, RED_TOP, 0.004), gap = outline([1.39, 1.973], 1.135, 3.0, 0.07), leaf = outline([1.402, 1.961], 1.147, 2.988, 0.06), glazing = outline([1.485, 1.86], 2.09, 2.87, 0.06, 0.012);
      frame.holes.push(gap); leaf.holes.push(glazing);
      add(parts, M.plain, onSide(frame, side, 0.014), rim(gap, side, 0.014, -0.03), onSide(leaf, side, 0));
      add(parts, M.dark, onSide(gap, side, -0.02));
      window(parts, side, [1.485, 1.86], [2.09, 2.87], 0.06, false);
      strip(parts, M.plain, side, CAB_DOOR, HEM, 1.09, 0.006);
      for (const b of [2.012, 1.385]) {
        const x = BACK(b), out = z + side * 0.075;
        add(parts, M.steel, rod([x, 1.31, out], [x, 2.04, out], 0.015, 12), rod([x, 1.31, out], [x, 1.27, z], 0.015, 10), rod([x, 2.04, out], [x, 2.08, z], 0.015, 10));
      }
      add(parts, M.steel, box(BACK(1.96), BACK(1.8), 2.2, 2.23, z, z + side * 0.05), box(BACK(1.9), BACK(1.46), 1.165, 1.2, z, z + side * 0.03));
      // A stirrup hangs under the door.
      const [x0, x1, sz] = [BACK(1.86), BACK(1.52), side * 1.24];
      add(parts, M.steel, rod([x0, HEM, sz], [x0, 0.46, sz], 0.014), rod([x1, HEM, sz], [x1, 0.46, sz], 0.014), rod([x0, 0.46, sz], [x0 + 0.07, 0.39, sz], 0.014), rod([x1, 0.46, sz], [x1 - 0.07, 0.39, sz], 0.014), box(x0 + 0.06, x1 - 0.06, 0.38, 0.4, sz - 0.03, sz + 0.03), box(x0, x1, 0.77, 0.79, sz - 0.03, sz + 0.03));
    }
    // Mirror, on an arm from beside the front.
    const mx = BACK(1.0), out = z + side * 0.13;
    add(parts, M.rubber, new THREE.ExtrudeGeometry(roundRect(-0.065, -0.09, 0.065, 0.09, 0.04), { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 }).rotateY(side * 1.0).translate(mx, 2.39, out),
      rod([BACK(0.86), 2.27, z], [BACK(0.87), 2.27, z + side * 0.08], 0.022), rod([BACK(0.87), 2.27, z + side * 0.08], [mx, 2.34, out], 0.013));

    strip(parts, M.cant, side, [0.684, end], RED_TOP, CANT, 0.004);
    if (!cabDoor) add(parts, M.mark, new THREE.PlaneGeometry(0.72, 0.422).rotateY(Math.PI).translate(BACK(1.32), 1.545, z - 0.009));
    // The band at the very end of the car, up and over the roof.
    strip(parts, M.plain, side, [end - 0.14, end], HEM, CANT, 0.012);

    // Roof: a smooth strip above the gutter, then ribs along the car to its middle.
    const N = 230, pts = ROOF.getSpacedPoints(N), from = pts.findIndex((p) => p.z < 1.205), back = BACK(2.424);
    const across = (m: THREE.Material, i0: number, i1: number, x0: number, x1: number, rise: (i: number) => number) => add(parts, m, surface(i1 - i0 + 1, 2, (r, c) => {
      const i = i0 + r, p = pts[i], q = pts[Math.min(N, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), h = rise(i), x = c ? x1 : x0;
      return [x, p.y - h * q.z, side * (p.z + h * q.y), x, i * 0.01];
    }, side < 0));
    across(M.strip, 0, from, INNER, JOINT, () => 0.003);
    across(M.roof, from, N, INNER, back, (i) => 0.009 * Math.abs(Math.sin((Math.PI * (i - from)) / 8)) ** 0.6);
    across(M.pod, 0, N, INNER, INNER + 0.1, () => 0.014);
    add(parts, M.pod, surface(N + 1, 2, (r, c) => [back, pts[r].y, c ? side * pts[r].z : 0, 0, 0]));
  }

  function saloon(parts: Parts, car: Car) {
    const x0 = car === "motor" ? BACK(16.2) : INNER + 0.1, x1 = BACK(2.42), wall = 1.11, TOP = 3.12;
    for (const side of [1, -1] as const) {
      // Faces inwards, so the near wall drops out of its own window.
      const face = (y0: number, y1: number) => add(parts, M.wall, surface(2, 2, (r, c) => [c ? x1 : x0, r ? y1 : y0, side * wall, 0, 0]));
      face(1.2, GLASS[0] + 0.03); face(GLASS[1] - 0.03, TOP);
      add(parts, M.tubes, box(x0, x1, TOP - 0.05, TOP - 0.02, side * 0.4, side * 0.48));
    }
    add(parts, M.ceiling, box(x0, x1, TOP, TOP + 0.03, -wall, wall));
    add(parts, M.floor, box(x0, x1, 1.17, 1.2, -wall, wall));
    for (const x of [x0, x1]) add(parts, M.wall, box(x - 0.015, x + 0.015, 1.2, TOP, -wall, wall));
    for (const [a, b] of [[2.7, 5.2], [7.8, 12.9], [15.0, 18.2]]) for (let d = a; d < b; d += 0.81) for (const z of [-0.93, -0.5, 0.5, 0.93]) {
      const x = BACK(d);
      if (x < x0 + 0.3) continue;
      add(parts, M.seat, box(x - 0.42, x, 1.56, 1.65, z - 0.2, z + 0.2), box(x - 0.46, x - 0.4, 1.6, 2.2, z - 0.2, z + 0.2));
      add(parts, M.seatBack, box(x - 0.475, x - 0.41, 2.2, 2.3, z - 0.2, z + 0.2));
    }
    // The cab, seen through the front: its rear wall, floor and desks.
    const c0 = BACK(2.38), c1 = BACK(0.75);
    add(parts, M.cabWall, box(c0, c0 + 0.02, 1.2, 3.1, -1.24, 1.24));
    add(parts, M.floor, box(c0, c1, 1.17, 1.2, -1.24, 1.24), box(c0, c1, 3.08, 3.1, -1.1, 1.1));
    add(parts, M.desk, box(BACK(1.2), c1, 1.2, 2.02, -1.24, 1.24), box(BACK(0.93), BACK(0.78), 2.02, 2.14, -1.1, -0.35), box(BACK(1.0), BACK(0.8), 2.02, 2.2, -0.32, 0.16));
    add(parts, M.seatBack, box(BACK(2.05), BACK(1.95), 1.7, 2.5, -0.95, -0.5), box(BACK(2.0), BACK(1.55), 1.6, 1.7, -0.95, -0.5));
  }

  /** The front: a flat leaning face with its edges turned back to the body, over a chin. */
  function front(parts: Parts) {
    const outer = filleted([[-HALF, CHIN[0]], ...BROW.map(([z, y]): Pair => [-z, y]), ...[...BROW].reverse().slice(1), [HALF, CHIN[0]]], 0.07), n = outer.length;
    const normal = outer.map((_, i) => { const a = outer[Math.max(0, i - 1)], b = outer[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    const K = 7;
    const at = (k: number, i: number): Vec => {
      const a = (Math.min(k, K) / K) * (Math.PI / 2), inset = EDGE_R * (1 - Math.sin(a)), z = outer[i][0] - normal[i][0] * inset, y = outer[i][1] - normal[i][1] * inset;
      return [k > K ? JOINT : BACK(faceBack(y) + EDGE_R * (1 - Math.cos(a))), y, z];
    };
    add(parts, M.red, surface(K + 2, n, (k, i) => [...at(k, i), 0, 0]));
    // Everything on the face is drawn flat, then leaned back with it.
    const cos = Math.cos(LEAN);
    const lay = (g: THREE.BufferGeometry, proud = 0) => {
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i), d = p.getZ(i) + proud; p.setXYZ(i, BACK(faceBack(y)) + d * cos, y + d * Math.sin(LEAN), z); }
      g.computeVertexNormals();
      return g;
    };
    const ring = (outerShape: THREE.Shape, hole: THREE.Shape) => { const s = outerShape.clone(); s.holes.push(hole); return s; };
    const solid = (s: THREE.Shape, depth: number, bevel = 0.004) => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 });
    const flat = Array.from({ length: n }, (_, i) => at(0, i)), y0 = CHIN[0];
    const face = new THREE.Shape(flat.map(([, y, z]) => new THREE.Vector2(z, y)));
    const lamps = [1, -1].map((s) => roundRect(s * LAMP.z - LAMP.w / 2 - 0.035, LAMP.y - LAMP.h / 2 - 0.03, s * LAMP.z + LAMP.w / 2 + 0.035, LAMP.y + LAMP.h / 2 + 0.03, 0.012));
    const screens = SCREENS.map(([a, b]) => roundRect(a, SCREEN[0], b, SCREEN[1], 0.1));
    face.holes.push(...lamps, ...screens);
    add(parts, M.red, lay(new THREE.ShapeGeometry(face, 8)));
    for (const s of screens) {
      const inner = new THREE.Shape(s.getPoints(8).map((p) => { const c = p.x > 0 ? (SCREENS[0][0] + SCREENS[0][1]) / 2 : (SCREENS[1][0] + SCREENS[1][1]) / 2, m = (SCREEN[0] + SCREEN[1]) / 2; return new THREE.Vector2(c + (p.x - c) * 0.944, m + (p.y - m) * 0.93); }));
      add(parts, M.rubber, lay(solid(ring(s, inner), 0.012), -0.004));
      add(parts, M.screen, lay(new THREE.ShapeGeometry(inner, 8), -0.004));
    }
    add(parts, M.blue, lay(new THREE.PlaneGeometry(0.2, SCREEN[1] - SCREEN[0] - 0.01).translate(0, (SCREEN[0] + SCREEN[1]) / 2, 0), 0.002), box(BACK(0.8), BACK(0.56), 2.1, 3.0, -0.09, 0.09));
    // Blinds, drawn as far as CP's photo shows them.
    for (const [[a, b], low] of [[SCREENS[0], 2.42], [SCREENS[1], 2.53]] as const) add(parts, M.blind, lay(new THREE.PlaneGeometry(b - a - 0.13, SCREEN[1] - low - 0.05).translate((a + b) / 2, (SCREEN[1] - 0.05 + low) / 2, 0), -0.075));
    // The joint across the brow, and the troughs under the windows with their clips.
    add(parts, M.dark, lay(new THREE.PlaneGeometry(2.1, 0.006).translate(0, 3.163, 0), 0.0015));
    for (const s of [1, -1]) add(parts, M.dark, lay(new THREE.PlaneGeometry(0.006, 0.09).rotateZ(s * 0.35).translate(s * 1.064, 3.12, 0), 0.0015));
    for (const [a, b] of [[0.153, 1.241], [-1.168, -0.077]]) {
      add(parts, M.red, lay(solid(roundRect(a, 1.915, b, 2.0, 0.006), 0.055)), lay(solid(roundRect(a, 1.9, b, 1.925, 0.006), 0.07)));
      for (const k of [0.25, 0.45, 0.65]) { const z = a + (b - a) * k; add(parts, M.red, lay(solid(roundRect(z - 0.006, 1.99, z + 0.006, 2.045, 0.004), 0.03, 0.002))); }
    }
    for (const z of [0.69, -0.217]) {
      const p = (y: number, dz: number, d: number): Vec => [BACK(faceBack(y)) + d, y, z + dz];
      add(parts, M.steel, rod(p(2.09, 0, 0.05), p(2.5, 0.005, 0.05), 0.008), rod(p(2.4, 0.012, 0.035), p(2.7, 0.012, 0.03), 0.009));
      add(parts, M.rubber, rod(p(2.3, 0.022, 0.025), p(2.7, 0.022, 0.022), 0.011), rod(p(2.08, -0.05, 0.03), p(2.08, 0.05, 0.03), 0.02), rod(p(2.08, 0, 0), p(2.08, 0, 0.055), 0.022));
    }
    // Lamp frames, set into the face; their glass comes with the cab's number.
    lamps.forEach((hole, i) => {
      const s = i ? -1 : 1, rimmed = roundRect(s * LAMP.z - LAMP.w / 2, LAMP.y - LAMP.h / 2, s * LAMP.z + LAMP.w / 2, LAMP.y + LAMP.h / 2, 0.045), lens = roundRect(s * LAMP.z - LAMP.w / 2 + 0.032, LAMP.y - LAMP.h / 2 + 0.032, s * LAMP.z + LAMP.w / 2 - 0.032, LAMP.y + LAMP.h / 2 - 0.032, 0.022);
      const pts = hole.getPoints(6);
      add(parts, M.red, lay(surface(2, pts.length, (r, c) => [pts[c].x, pts[c].y, r ? -0.05 : 0, 0, 0])));
      add(parts, M.dark, lay(new THREE.ShapeGeometry(hole, 6), -0.05));
      add(parts, M.frame, lay(solid(ring(rimmed, lens), 0.045), -0.045));
      add(parts, M.red, lay(solid(roundRect(s * 1.175 - 0.035, 1.555, s * 1.175 + 0.035, 1.6, 0.006), 0.04)), lay(solid(roundRect(s * 1.175 - 0.018, 1.5, s * 1.175 + 0.018, 1.64, 0.004), 0.018)));
    });

    // The chin slopes back under the face; small cheeks close it at either side.
    add(parts, M.red, surface(10, 2, (k, c) => {
      const s = c ? 1 : -1, a = (Math.min(k, 8) / 8) * (Math.PI / 2) * 0.72, zs = s * (HALF - EDGE_R * (1 - Math.sin(Math.min(1, k / 8) * Math.PI / 2)));
      if (k === 9) return [JOINT, CHIN[1], s * HALF, 0, 0];
      return [BACK(faceBack(y0) + EDGE_R * (1 - Math.cos(a))), y0 + EDGE_R * (1 - Math.sin(a)), zs, 0, 0];
    }));
    for (const s of [1, -1] as const) {
      const cheek = new THREE.Shape(([[faceBack(y0) + 0.05, y0 + 0.02], [0.684, CHIN[1]], [0.684, y0 + 0.02]] as Pair[]).map(([b, y]) => new THREE.Vector2(BACK(b), y)));
      add(parts, M.red, onSide(cheek, s, 0));
    }

    // Bare metal below it, open in the middle for the coupler.
    for (const [a, b] of [[0.385, 1.262], [-1.262, -0.369]]) {
      add(parts, M.plain, new THREE.ShapeGeometry(roundRect(a, 0.715, b, CHIN[1] + 0.005, 0.01)).rotateY(Math.PI / 2).translate(JOINT + 0.004, 0, 0));
    }
    for (const s of [1, -1] as const) add(parts, M.plain, surface(2, 2, (r, c) => [JOINT + (c ? 0.004 : -0.05), r ? CHIN[1] : 0.715, s * (c ? 1.26 : HALF + 0.004), 0, r]));
    add(parts, M.dark, box(BACK(1.6), BACK(1.55), 0.55, 1.2, -1.0, 1.0), box(BACK(1.6), JOINT, 1.17, 1.19, -1.2, 1.2));
    // Plough: a shallow vee, folded along the line from its corners to its point.
    const vee = (s: Side) => {
      const top: Vec[] = [[BACK(0.72), 0.7, 0], [BACK(1.12), 0.7, s * 1.24]], fold: Vec = [BACK(0.92), 0.5, s * 0.98], low: Vec[] = [[BACK(0.76), 0.225, 0], [BACK(1.24), 0.355, s * 1.13]];
      const tri = (a: Vec, b: Vec, c: Vec) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)); g.computeVertexNormals(); return g; };
      return [tri(top[0], top[1], fold), tri(top[0], fold, low[0]), tri(low[0], fold, low[1]), tri(fold, top[1], low[1])];
    };
    add(parts, M.plough, ...vee(1), ...vee(-1));
    for (const z of [-0.7, 0.7]) add(parts, M.under, box(BACK(1.5), BACK(0.95), 0.62, 0.74, z - 0.05, z + 0.05));

    // Scharfenberg coupler, a contact box on each side under one cover.
    const F = CAR_M, cy = COUPLER_UP_M;
    add(parts, M.coupler, box(BACK(1.4), F - 0.2, cy - 0.08, cy + 0.08, -0.09, 0.09), box(F - 0.3, F - 0.05, cy - 0.17, cy + 0.14, -0.25, 0.25), box(F - 0.42, F - 0.02, cy + 0.14, cy + 0.155, -0.43, 0.43));
    for (const s of [-1, 1]) add(parts, M.dark, box(F - 0.4, F - 0.07, cy - 0.15, cy + 0.13, s * 0.27, s * 0.415));
    add(parts, M.coupler, rod([F - 0.05, cy, 0.13], [F + 0.12, cy, 0.13], 0.11, 24, 0.045));
    add(parts, M.steel, rod([F - 0.05, cy, -0.11], [F - 0.045, cy, -0.11], 0.118, 28));
    add(parts, M.dark, rod([F - 0.05, cy, -0.11], [F - 0.04, cy, -0.11], 0.1, 28));
    add(parts, M.steel, rod([F - 0.12, cy - 0.17, 0.02], [F + 0.05, cy - 0.33, -0.08], 0.014)); add(parts, M.handle, rod([F + 0.05, cy - 0.33, -0.08], [F + 0.1, cy - 0.39, -0.11], 0.017));
    const hose = (r: number, ...pts: Vec[]) => add(parts, M.rubber, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 36, r, 9));
    hose(0.034, [JOINT, 0.87, 0.6], [JOINT + 0.09, 0.8, 0.58], [JOINT + 0.16, 0.45, 0.45], [F - 0.3, 0.42, 0.33], [F - 0.22, 0.8, 0.2]);
    hose(0.026, [F - 0.3, 0.84, 0.36], [F - 0.25, 0.5, 0.33], [F - 0.24, 0.47, 0.24], [F - 0.25, 0.8, 0.14]);
    hose(0.034, [JOINT, 0.87, -0.78], [JOINT + 0.09, 0.82, -0.77], [JOINT + 0.17, 0.45, -0.6], [F - 0.3, 0.37, -0.42], [F - 0.24, 0.8, -0.2]);
    hose(0.026, [JOINT + 0.02, 1.03, -0.62], [JOINT + 0.12, 0.98, -0.57], [JOINT + 0.2, 0.55, -0.4], [F - 0.3, 0.42, -0.26], [F - 0.25, 0.8, -0.1]);
    for (const [y, z] of [[0.87, 0.6], [0.87, -0.78], [1.03, -0.62]]) add(parts, M.coupler, rod([JOINT, y, z], [JOINT + 0.07, y - 0.03, z], 0.045, 16));
  }

  /** The roof over the cab: a low metal cap, then the ventilation casing with its horns. */
  function cabRoof(parts: Parts) {
    const cap = filleted([[-HALF, CANT - 0.01], ...BROW.slice(1).map(([z, y]): Pair => [-z, y - 0.012]), ...[...BROW].reverse().slice(1, -1).map(([z, y]): Pair => [z, y - 0.012]), [HALF, CANT - 0.01]], 0.06);
    add(parts, M.strip, surface(2, cap.length, (r, c) => [r ? JOINT + 0.01 : BACK(2.43), cap[c][1], cap[c][0], 0, 0]));
    // Its section, half: foot, shoulder, crease, top. The nose of the casing leans back.
    const HALVES: [z: number, y: number, front: number][] = [[1.16, 3.27, 0.985], [1.13, 3.31, 0.9], [0.82, 3.645, 0.965], [0.735, 3.655, 0.97], [0.605, TOP_M, 1.06]], end = 2.43;
    const row = [...HALVES.map(([z, y, b]) => [-z, y, b]), ...[...HALVES].reverse()];
    add(parts, M.pod, surface(2, row.length, (r, c) => [BACK(r ? row[c][2] : end), row[c][1], row[c][0], 0, 0]).toNonIndexed());
    const nose = surface(HALVES.length, 2, (r, c) => [BACK(HALVES[r][2]), HALVES[r][1], (c ? 1 : -1) * HALVES[r][0], 0, 0]).toNonIndexed();
    nose.computeVertexNormals();
    add(parts, M.pod, nose, surface(HALVES.length, 2, (r, c) => [BACK(end), HALVES[r][1], (c ? 1 : -1) * HALVES[r][0], 0, 0]));
    // Two slatted openings in each flank of it.
    const dz = 1.13 - 0.82, dy = 3.645 - 3.31, l = Math.hypot(dz, dy), on = (k: number, s: number, out: number): Pair => [3.31 + dy * k + (dz / l) * out, s * (1.13 - dz * k + (dy / l) * out)];
    for (const s of [1, -1] as const) for (const [a, b] of [[1.09, 1.7], [1.78, 2.36]]) {
      const patch = (m: THREE.Material, b0: number, b1: number, k0: number, k1: number, out: number, tilt = 0) => add(parts, m, surface(2, 2, (r, c) => { const [y, z] = on(r ? k1 : k0, s, out + (r ? 0 : tilt)); return [BACK(c ? b0 : b1), y, z, 0, 0]; }));
      patch(M.dark, a, b, 0.05, 0.9, 0.004);
      for (let i = 0; i < 9; i++) patch(M.pod, a, b, 0.06 + i * 0.094, 0.06 + i * 0.094 + 0.055, 0.006, 0.022);
      for (const x of [a - 0.02, b + 0.02]) patch(M.pod, x - 0.02, x + 0.02, 0.02, 0.94, 0.03);
    }
    // A fold runs round the casing.
    add(parts, M.dark, box(BACK(0.964), BACK(0.958), 3.642, 3.65, -0.82, 0.82));
    for (const s of [1, -1]) add(parts, M.dark, box(BACK(end), BACK(0.96), 3.643, 3.65, s * 0.815, s * 0.826));
    for (const z of [0.11, -0.1]) {
      const y = 3.75, at = BACK(0.72);
      add(parts, M.steel, new THREE.LatheGeometry([[0.016, -0.34], [0.018, -0.1], [0.024, 0.02], [0.038, 0.09], [0.07, 0.135], [0.066, 0.135], [0.03, 0.08], [0.012, 0]].map(([r, h]) => new THREE.Vector2(r, h)), 28).rotateZ(-Math.PI / 2).translate(at, y, z),
        rod([at - 0.34, y, z], [at - 0.2, y, z], 0.034, 16), rod([at - 0.25, 3.6, z], [at - 0.25, y, z], 0.012));
    }
  }

  /** Low roof hoods, open away from the cab; `z` picks a flank of the roof. */
  function hood(parts: Parts, x: number, z: number) {
    const base = lerpTable([[0, 3.73], [0.2, 3.72], [0.45, 3.672], [0.71, 3.58]], Math.abs(z)), H = 0.1, L = 0.85, W = 0.23;
    const profile: Pair[] = [[0, 0.115], [0.28, H], [L - 0.28, 0.02], [L, 0]], lift = (k: number) => lerpTable(profile, k);
    add(parts, M.strip, surface(12, 9, (r, c) => { const k = (r / 11) * L, t = (c / 8) * 2 - 1; return [x + k, base - 0.01 + lift(k) * (1 - Math.abs(t) ** 4), z + t * W, 0, 0]; }));
    add(parts, M.dark, surface(2, 9, (r, c) => { const t = (c / 8) * 2 - 1; return [x + 0.02, base - 0.03 + (r ? 0.13 * (1 - Math.abs(t) ** 4) : 0), z + t * W, 0, 0]; }));
  }

  /** The CAF bogie as photographed: a plate frame on coils, a big coil and its damper in the middle. */
  function running(parts: Parts, centre: number, powered: boolean, ahead: Side) {
    const half = AXLE_GAP_M / 2, track = gaugeM / 2 + 0.045, frameZ = gaugeM / 2 + 0.36, wheel: Pair[] = [
      [0.09, -0.02], [WHEEL_R - 0.06, 0], [WHEEL_R - 0.006, 0.008], [WHEEL_R, 0.085], [WHEEL_R + 0.028, 0.098], [WHEEL_R + 0.028, 0.122], [WHEEL_R - 0.03, 0.128], [WHEEL_R - 0.06, 0.09], [0.16, 0.07], [0.09, 0.11]];
    const spring = (x: number, y0: number, y1: number, z: number, r: number, wire: number, turns: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: turns * 12 + 1 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2; return new THREE.Vector3(x + Math.cos(a) * r, y0 + ((y1 - y0) * i) / (turns * 12), z + Math.sin(a) * r);
    })), turns * 22, wire, 6);
    for (const s of [-1, 1] as const) {
      const z = s * frameZ, at = (dx: number, y: number, dz = 0): Vec => [centre + ahead * dx, y, z + s * dz];
      const beam: Pair[] = [[-1.5, 0.74], [-1.42, 0.84], [-1.1, 0.88], [-0.75, 0.86], [0.75, 0.86], [1.1, 0.88], [1.42, 0.84], [1.5, 0.74], [1.42, 0.68], [0.75, 0.66], [-0.75, 0.66], [-1.42, 0.68]];
      const block = (x0: number, x1: number, y0: number, y1: number, d0: number, d1: number) => box(centre + Math.min(ahead * x0, ahead * x1), centre + Math.max(ahead * x0, ahead * x1), y0, y1, z + s * d0, z + s * d1);
      add(parts, M.under, new THREE.ExtrudeGeometry(new THREE.Shape(beam.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.1, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).translate(centre, 0, z - 0.05));
      // Middle: the secondary coil between its seats, the damper in front, and the swing links.
      add(parts, M.under, spring(centre, 0.31, 0.63, z + s * 0.02, 0.15, 0.03, 4), rod(at(0, 0.62, 0.02), at(0, 0.68, 0.02), 0.2, 28), rod(at(0, 0.25, 0.02), at(0, 0.31, 0.02), 0.2, 28), block(-0.55, 0.55, 0.24, 0.28, -0.12, 0.13),
        rod(at(0.05, 0.27, 0.24), at(0.05, 0.6, 0.24), 0.05, 16), rod(at(0.05, 0.6, 0.24), at(0.05, 0.85, 0.24), 0.036, 14), block(0, 0.1, 0.83, 0.88, 0, 0.29));
      for (const e of [-1, 1]) {
        for (const dx of [0.45, 0.53]) add(parts, M.under, rod(at(e * dx, 0.27, 0.1), at(e * (dx - 0.05), 0.66, 0.1), 0.018, 10));
        const dx = e * half, x = centre + dx;
        add(parts, M.wheel, new THREE.LatheGeometry(wheel.map(([a, b]) => new THREE.Vector2(a, b)), 48).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(x, WHEEL_R, s * (track + 0.045)));
        add(parts, M.under, rod([x, WHEEL_R, z - s * 0.12], [x, WHEEL_R, z + s * 0.1], 0.13, 22), rod([x, WHEEL_R, z + s * 0.1], [x, WHEEL_R, z + s * 0.13], 0.095, 22), box(x - 0.13, x + 0.13, WHEEL_R + 0.06, 0.56, z - 0.09, z + 0.09),
          spring(x, 0.555, 0.67, z, 0.105, 0.021, 3), rod([x, 0.54, z], [x, 0.56, z], 0.14, 22));
        // Radius arm to the axle box, and the brake block behind the wheel.
        add(parts, M.under, rod([x - e * 0.1, WHEEL_R - 0.1, z], [centre + e * 0.42, 0.33, z], 0.03, 12), rod([x + e * 0.12, WHEEL_R - 0.05, z], [x + e * 0.27, 0.66, z], 0.028, 12), box(x + e * (WHEEL_R + 0.03) - 0.035, x + e * (WHEEL_R + 0.03) + 0.035, 0.36, 0.62, s * (track - 0.05), s * (track + 0.08)));
      }
      // Sand boxes hung on the frame's ends with their pipes; the drag link on its bracket.
      for (const e of [-1, 1]) {
        const c = e * 1.72;
        add(parts, M.under, new THREE.ExtrudeGeometry(new THREE.Shape([[-0.21, 0.76], [0.21, 0.76], [0.21, 0.5], [0.13, 0.43], [-0.13, 0.43], [-0.21, 0.5]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.2, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 }).translate(centre + c, 0, z - 0.02 - (s < 0 ? 0.16 : 0)),
          rod([centre + c - e * 0.1, 0.43, z], [centre + c - e * 0.16, 0.14, s * (track + 0.02)], 0.018, 8));
      }
      add(parts, M.under, block(-0.95, -0.76, 0.42, 0.9, 0.05, 0.22), rod(at(-0.86, 0.45, 0.26), at(-0.2, 0.47, 0.26), 0.032, 14), rod(at(-0.86, 0.45, 0.1), at(-0.86, 0.45, 0.3), 0.075, 18), block(-0.33, -0.1, 0.38, 0.62, 0.12, 0.3),
        block(0.75, 0.98, 0.38, 0.55, 0.08, 0.24), rod(at(0.86, 0.46, 0.1), at(0.86, 0.46, 0.27), 0.06, 16));
      if (powered) add(parts, M.engine, rod([centre + s * 0.52, 0.5, -0.38], [centre + s * 0.52, 0.5, 0.38], 0.27, 24));
      else for (const e of [-1, 1]) add(parts, M.wheel, rod([centre + e * half, WHEEL_R, s * 0.2], [centre + e * half, WHEEL_R, s * 0.23], 0.3, 32));
    }
    for (const e of [-1, 1]) add(parts, M.wheel, rod([centre + e * half, WHEEL_R, -track], [centre + e * half, WHEEL_R, track], 0.075, 16));
    add(parts, M.under, box(centre - 0.24, centre + 0.24, 0.5, 0.78, -frameZ, frameZ), rod([centre, 0.75, 0], [centre, 1.05, 0], 0.16, 20));
  }

  function underfloor(parts: Parts, car: Car) {
    const crate = (a: number, b: number, low: number, z0: number, z1: number, m: THREE.Material = M.under) => add(parts, m, box(BACK(b), BACK(a), low, 0.97, z0, z1));
    add(parts, M.under, box(INNER + 0.05, BACK(0.9), 0.98, 1.16, -1.22, 1.22));
    for (const z of [-0.45, 0.45]) add(parts, M.under, box(INNER + 0.1, BACK(1.2), 0.86, 1.0, z - 0.06, z + 0.06));
    if (car === "engine") {
      // Right-hand side, from the front door back: silencer, six cylinders under the exhaust, radiator.
      const pipe = (r: number, m: THREE.Material, ...pts: Vec[]) => add(parts, m, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([b, y, z]) => new THREE.Vector3(BACK(b), y, z)), false, "catmullrom", 0.2), 40, r, 16));
      crate(7.25, 7.75, 0.45, 0.7, 1.16);
      add(parts, M.exhaust, rod([BACK(9.55), 0.62, 0.9], [BACK(8.2), 0.62, 0.9], 0.255, 36), rod([BACK(8.2), 0.62, 0.9], [BACK(8.14), 0.62, 0.9], 0.255, 36, 0.2), rod([BACK(9.61), 0.62, 0.9], [BACK(9.55), 0.62, 0.9], 0.2, 36, 0.255));
      for (const b of [8.5, 9.25]) add(parts, M.under, rod([BACK(b), 0.62, 0.9], [BACK(b + 0.03), 0.62, 0.9], 0.262, 36));
      pipe(0.11, M.exhaust, [9.58, 0.62, 0.9], [9.85, 0.66, 0.92], [10.1, 0.86, 0.96], [10.4, 0.87, 0.96], [12.1, 0.87, 0.96], [12.3, 0.8, 0.9]);
      pipe(0.09, M.exhaust, [8.18, 0.62, 0.9], [8.0, 0.66, 0.9], [7.95, 0.95, 0.85]);
      add(parts, M.engine, box(BACK(12.15), BACK(10.35), 0.42, 0.72, 0.1, 0.8), rod([BACK(12.2), 0.42, 0.86], [BACK(10.4), 0.42, 0.86], 0.095, 18));
      for (let i = 0; i < 6; i++) add(parts, M.engine, box(BACK(10.52 + i * 0.28) - 0.12, BACK(10.52 + i * 0.28) + 0.12, 0.5, 0.75, 0.8, 0.95), rod([BACK(10.52 + i * 0.28), 0.62, 0.94], [BACK(10.52 + i * 0.28), 0.62, 0.99], 0.055, 14));
      crate(12.45, 13.2, 0.4, 0.35, 1.18);
      for (let i = 0; i < 16; i++) add(parts, M.engine, box(BACK(12.5 + i * 0.043), BACK(12.5 + i * 0.043) + 0.014, 0.43, 0.93, 1.18, 1.2));
      // Left-hand side: a long case and a grilled one either side of a post.
      crate(7.1, 8.75, 0.4, -1.18, -0.35);
      add(parts, M.frame, box(BACK(9.42), BACK(9.27), 0.42, 0.97, -1.16, -1.05));
      crate(11.65, 12.95, 0.42, -1.18, -0.4);
      for (let i = 0; i < 20; i++) add(parts, M.engine, box(BACK(11.7 + i * 0.062), BACK(11.7 + i * 0.062) + 0.03, 0.42, 0.52, -1.2, -1.18));
    } else {
      crate(7.25, 8.9, 0.36, 0.45, 1.18);
      for (let i = 0; i < 26; i++) add(parts, M.engine, box(BACK(7.3 + i * 0.061), BACK(7.3 + i * 0.061) + 0.03, 0.4, 0.62, 1.18, 1.2));
      crate(9.2, 10.4, 0.45, -1.15, 0.2); crate(11.3, 12.8, 0.42, -1.18, -0.2); crate(12.0, 12.9, 0.5, 0.6, 1.16); crate(7.2, 8.6, 0.5, -1.16, -0.5);
      for (const y of [0.62, 0.86]) add(parts, M.under, rod([BACK(11.5), y, 0.85], [BACK(9.3), y, 0.85], 0.105, 20));
      add(parts, M.engine, rod([BACK(9.6), 0.68, 1.0], [BACK(9.25), 0.68, 1.0], 0.13, 20));
    }
    for (const side of [1, -1]) add(parts, M.yellow, box(BACK(2.12), BACK(1.98), 0.72, 0.9, side * 1.06, side * 1.1));
  }

  function carBody(car: Car): Built {
    const parts: Parts = new Map(), put = into(parts);
    bodySide(parts, car, 1); bodySide(parts, car, -1);
    saloon(parts, car); front(parts); cabRoof(parts); underfloor(parts, car);
    for (const [at, ahead] of [[MID - BOGIE_GAP_M / 2, -1], [MID + BOGIE_GAP_M / 2, 1]] as const) running(parts, at, car === "motor" && ahead > 0, ahead);

    // The inner end: a dark wall, bellows to the coupling plane, bar coupler.
    const end = ROOF.getSpacedPoints(40);
    put(M.dark, surface(42, 2, (r, c) => { const p = r ? end[r - 1] : { y: HEM, z: HALF }; return [INNER, p.y, (c ? 1 : -1) * p.z, 0, 0]; }));
    for (let i = 0; i < 4; i++) { const x = INNER * (1 - (i + 0.5) / 4); put(M.rubber, box(x - 0.018, x + 0.018, 1.05, 3.35, -0.62 + (i % 2) * 0.05, 0.62 - (i % 2) * 0.05)); }
    put(M.coupler, rod([0, 0.98, 0], [INNER + 0.4, 0.98, 0], 0.08, 14));
    for (const s of [1, -1]) put(M.plain, box(INNER, INNER + 0.42, 0.72, HEM + 0.02, s * 0.9, s * 1.29));

    // Roof hoods, and car A's exhaust.
    for (const [b, z] of car === "engine" ? [[9.6, -0.35], [16.4, 0.45]] : [[11.75, 0.35], [7.6, -0.45]]) hood(parts, BACK(b), z);
    if (car === "engine") {
      put(M.dark, box(BACK(9.6), BACK(8.4), 3.66, 3.735, 0.22, 0.56));
      for (let i = 0; i < 11; i++) put(M.engine, box(BACK(9.55) + i * 0.105, BACK(9.55) + i * 0.105 + 0.02, 3.7, 3.755, 0.22, 0.56));
    }
    return merge(parts, occlusion);
  }
  const shared: Record<Car, Built> = { engine: carBody("engine"), motor: carBody("motor") };

  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = {
    reflector: standard(0xc9ced0, 0.18, 0.7), white: glowing(0xfff0d2, 4), red: glowing(0xf00810, 1.1),
    offWhite: standard(0xd6dadb, 0.12, 0.3), offRed: standard(0xa81218, 0.25), amber: standard(0xd9a514, 0.25),
  };
  const halo = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,240,210,0.9)"); g.addColorStop(0.18, "rgba(255,228,186,0.3)"); g.addColorStop(1, "rgba(255,214,160,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const numberplate = (text: string, colour: string, w: number, h: number) => new THREE.MeshStandardMaterial({
    transparent: true, roughness: 0.7, map: canvasTexture(512, Math.round((512 * h) / w), (c) => {
      c.fillStyle = colour; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = `700 ${c.canvas.height * 0.99}px ${DIGITS}`;
      c.fillText(text, 256, c.canvas.height * 0.54, 508);
    }, true),
  });

  /** One car with what changes from Unit to Unit: number, lamps. `amber` is the older lamp insert, red over yellow. */
  function dress(car: Car, number: string, amber: boolean, state: "head" | "tail" | null): THREE.Group {
    const group = toGroup(shared[car]), face = new THREE.Group();
    group.add(face);
    const place = (g: THREE.BufferGeometry, m: THREE.Material, y: number, z: number, proud: number) => {
      const it = new THREE.Mesh(g.rotateY(Math.PI / 2), m);
      it.position.set(BACK(faceBack(y)) + proud, y, z);
      it.rotation.z = LEAN;
      face.add(it);
      return it;
    };
    // The number stands on the blind behind the right-hand window.
    place(new THREE.PlaneGeometry(0.47, 0.215), numberplate(number, "#dfe7ea", 0.47, 0.215), 2.826, 0.872, -0.07);
    for (const s of [1, -1]) {
      const y = LAMP.y, h = LAMP.h - 0.064, tail = s * (LAMP.z + 0.082), w = 0.115;
      place(new THREE.PlaneGeometry(0.18, h), LENS.offWhite, y, s * (LAMP.z - 0.058), -0.024);
      place(new THREE.CircleGeometry(0.075, 32), state === "head" ? LENS.white : LENS.reflector, y, s * (LAMP.z - 0.05), -0.021);
      place(new THREE.PlaneGeometry(w, amber ? h / 2 : h), state === "tail" ? LENS.red : LENS.offRed, amber ? y + h / 4 : y, tail, -0.02);
      if (amber) place(new THREE.PlaneGeometry(w, h / 2), LENS.amber, y - h / 4, tail, -0.02);
      if (state !== "head") continue;
      const glow = new THREE.Sprite(halo);
      glow.scale.setScalar(0.7);
      glow.position.set(BACK(faceBack(y)) + 0.12, y, s * (LAMP.z - 0.05));
      face.add(glow);
    }
    return group;
  }

  // The two Units on CP's own page about the series.
  const UNITS: [number: string, amber: boolean][] = [["9635", true], ["9636", false]];
  return {
    lengthM: UNIT_M,
    contactWireM: 5.5,                                              // where there is a wire, it runs clear above: this Unit has no pantograph
    build(index, count) {
      const [number, amber] = UNITS[index % UNITS.length];
      // Hang each car from the middle of its bogies, which is what the track steers.
      const hang = (body: THREE.Group, behind: number, turned: boolean) => {
        body.position.x = turned ? MID : -MID;
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind, pivot: BOGIE_GAP_M / 2, lengthM: 2 * OVERHANG_M + BOGIE_GAP_M };
      };
      return [
        hang(dress("engine", number, amber, index === 0 ? "head" : null), CAR_M - MID, false),
        hang(dress("motor", number, amber, index === count - 1 ? "tail" : null), CAR_M + MID, true),
      ];
    },
  };
};
