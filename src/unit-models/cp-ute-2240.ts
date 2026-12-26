// UNIT MODEL — CP UTE 2240, exterior: the regional three-car Unit (driving trailer,
// motor car, driving trailer), in metres.
//
// Sourced: lengths, door and bogie spacing, wheels, width, roof and equipment heights,
// as written on the dimensioned drawing (trainlogistic.com, eg-2240). Windows, front,
// skirts and roof gear are SCALED off that drawing, good to about ±0.03 m. Where it
// shows side buffers, the rebuilt Units photographed have only the central coupler.
// Colours and fittings are from Wikimedia Commons photos of 2253 (2025), 2267 (2026),
// 2286, 2288, 2259 and 2244; the saloon's from trainlogistic.com's "Interior".
//
// ESTIMATED: the front's plan curve, the coupler's depth and what hangs under the floor.
//
// Car-local axes: x from the inner end towards the cab, y up from the rail head,
// z to the right of travel. The motor car's +x is towards its pantograph.

import * as THREE from "three";

import {
  acUnit, bogie, box, brushedTexture, canvasTexture, cpMark, equipment, flank, lerpTable, merge, noseLoft, pantograph, rod, roundRect, surface, toGroup,
} from "./shapes.ts";
import { SMALL, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

type Car = "cab" | "motor";
export const BODY_M: Record<Car, number> = { cab: 22.89, motor: 22.62 };
const GANGWAY_M = 0.53, COUPLER_M = 0.52 + 0.276;              // between bodies; body end to coupler face
export const UNIT_M = 2 * (COUPLER_M + BODY_M.cab + GANGWAY_M) + BODY_M.motor;
export const ROOF_TOP = 3.865, AC_TOP = 4.298, HALF_WIDTH = 1.602;
/** From the inner end to the middle of the car's bogies. */
const MID: Record<Car, number> = { cab: 2.97 + 16.82 / 2, motor: BODY_M.motor / 2 };
const CONTACT_WIRE_M = 5.5;
/** The widest part of the Unit: its door steps, out from the centre line. */
export const STEPS_M = 1.66;

// Heights of the horizontal breaks in the body side.
const HEM = 0.64, BELT = 1.18, RIBS = 1.3, LEDGE = 1.93, GLASS_LOW = 2.02, GLASS_HIGH = 2.92, BAND = 2.99, GUTTER = 3.2, CANT = 3.49;
const DOOR_HALF = 0.69, CAP_HALF = 0.913, CAP_LOW = 2.73, LEAF_HALF = 0.571, LEAF_YELLOW = 0.485, LEAF_LOW = 0.935, LEAF_TOP = 3.065, PROUD = 0.07;

// All measured from the inner end.
const DOORS: Record<Car, number[]> = { cab: [7.748, 15.076], motor: [11.31] };
/** Runs of glass: [from, to, joints between panes]. */
const GLAZING: Record<Car, [number, number, number[]][]> = {
  cab: [[0.163, 6.433, [1.791, 3.324, 4.868]], [9.052, 13.761, [10.652, 12.196]], [16.37, 22.522, [17.935, 19.478, 21.056]]],
  motor: [[0.28, 10.31, [1.93, 3.636, 5.342, 7.04, 8.745]], [12.31, 22.34, [13.875, 15.59, 17.29, 18.995, 20.69]]],
};
const HOPPER: Record<Car, Pair> = { cab: [18.256, 19.186], motor: [17.68, 18.615] };
/** The driver's sliding window. */
const CAB_WINDOW: Pair = [21.436, 21.806];
const LOUVRE: Record<Car, Pair> = { cab: [10.95, 11.99], motor: [12.6, 13.64] };
const MASK_BACK = BODY_M.cab - 0.35;                            // where the moulded front meets the steel

/** Half-width of the body at a height: upright to the cant, then a low round roof. */
function halfWidth(y: number): number {
  if (y >= CANT) return HALF_WIDTH * Math.max(0, 1 - Math.min(1, (y - CANT) / (ROOF_TOP - CANT)) ** 1.5) ** 0.35;
  return lerpTable([[0.3, 1.4], [HEM, 1.48], [RIBS, HALF_WIDTH], [CANT, HALF_WIDTH]], y);
}
const { onSide, rim } = flank(halfWidth);
const smooth = THREE.MathUtils.smoothstep;
const RIB_PITCH = 0.046;
const ribAt = (y: number) => 0.009 * Math.abs(Math.sin((Math.PI * y) / RIB_PITCH)) ** 0.7;

// ── The moulded front ────────────────────────────────────────────────────
// In side view: [y, metres ahead of the body].
const NOSE: Pair[] = [[1.2, 0.02], [1.3, 0.05], [1.42, 0.08], [3.08, 0.08], [3.3, 0.06], [3.5, 0], [3.66, -0.08], [3.76, -0.18], [3.82, -0.32], [ROOF_TOP, -0.52]];
const NOSE_LOW = 1.2, NOSE_HIGH = 3.86, NOSE_ROUNDNESS = 5;
const noseX = (y: number) => BODY_M.cab + [-0.05, -0.025, 0, 0.025, 0.05].reduce((a, d) => a + lerpTable(NOSE, y + d), 0) / 5;
const noseBack = (y: number) => Math.min(MASK_BACK - 0.02, noseX(y) - 0.02);
const SCREEN = { half: 1.22, low: 2.01, high: 2.97 };
/** Headlamp, an empty socket, tail lamp: across, up, radius. */
const LAMPS = [[1.1, 1.56, 0.092], [0.875, 1.495, 0.075], [0.665, 1.44, 0.066]] as const;

/** The windscreen and each lamp are let into the moulding, and it bows a little across. */
function noseInset(y: number, z: number): number {
  const az = Math.abs(z), face = Math.min(SCREEN.half + 0.1 - az, y - SCREEN.low + 0.02, SCREEN.high + 0.1 - y);
  const lamps = LAMPS.reduce((a, [lz, ly, r]) => a + 0.035 * smooth(r + 0.022 - Math.hypot(az - lz, y - ly), 0, 0.022), 0);
  return 0.06 * smooth(face, 0, 0.09) + lamps + 0.07 * (az / 1.5) ** 2;
}
function noseSurfaceX(y: number, z: number): number {
  const k = (1 - Math.min(1, Math.abs(z) / halfWidth(y)) ** NOSE_ROUNDNESS) ** (1 / NOSE_ROUNDNESS);
  return noseBack(y) + (noseX(y) - noseBack(y)) * k - noseInset(y, z);
}

// The black cowl over the destination display: [ahead of the body, y].
const COWL: Pair[] = [[0.06, 3.1], [0.17, 3.12], [0.21, 3.2], [0.22, 3.32], [0.217, 3.5], [0.195, 3.63], [0.145, 3.75], [0.06, 3.85], [-0.07, 3.92], [-0.22, 3.955], [-0.42, 3.955], [-0.56, 3.91], [-0.6, 3.84]];
const COWL_HALF = 0.85;

type Layer = "colour" | "finish";
const YELLOW = "#ee9c0e";

/** The front, projected flat: x across as seen from ahead, in metres. */
function paintFront(ctx: CanvasRenderingContext2D, layer: Layer, number: string) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / 3, 0, 0, height / (NOSE_HIGH - NOSE_LOW), width / 2, 0);
  const Y = (y: number) => NOSE_HIGH - y;
  // Finish: green is roughness and blue is metalness, as three.js samples them.
  const pick = (colour: string, finish: string) => (layer === "colour" ? colour : finish);
  const PAINT = "rgb(0,100,0)", GLASS = "rgb(0,10,80)", MATT = "rgb(0,150,0)";
  const poly = (fill: string, ...pts: Pair[]) => { ctx.fillStyle = fill; ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, Y(y))); ctx.fill(); };
  const rect = (fill: string, x0: number, y0: number, x1: number, y1: number, r = 0) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x0, Y(y1), x1 - x0, y1 - y0, r); ctx.fill(); };
  ctx.fillStyle = pick(YELLOW, PAINT);
  ctx.fillRect(-1.6, 0, 3.2, 3);

  // Windscreen: three clear panes with broad black between them.
  rect(pick("#0b0c0e", GLASS), -SCREEN.half, SCREEN.low, SCREEN.half, SCREEN.high, 0.02);
  for (const [a, b] of [[-1.08, -0.5], [-0.17, 0.15], [0.44, 1.06]]) rect(pick("#1d262d", GLASS), a, 2.09, b, 2.88, 0.03);
  for (const x of [-0.4, 0.4]) rect(pick("#2c2f31", MATT), x - 0.006, SCREEN.low, x + 0.006, SCREEN.high);
  rect(pick("#2a5f8e", GLASS), 0.46, 2.1, 1.04, 2.27);          // the desk's blue hood, seen through the glass

  // Chevrons in the panel over the lamps, whose lower edge sweeps up to each side.
  const LOW = 1.6, HIGH = 1.985, HALF = 1.325;
  const panel = () => {
    ctx.beginPath();
    ctx.moveTo(-HALF, Y(HIGH)); ctx.lineTo(HALF, Y(HIGH)); ctx.lineTo(HALF, Y(1.895));
    ctx.quadraticCurveTo(1.0, Y(1.66), 0.76, Y(LOW)); ctx.lineTo(-0.76, Y(LOW)); ctx.quadraticCurveTo(-1.0, Y(1.66), -HALF, Y(1.895));
    ctx.closePath();
  };
  ctx.save();
  panel(); ctx.clip();
  for (const [a, b] of [[-1.6, -1.05], [-0.75, -0.46], [-0.17, 0.13], [0.435, 0.735], [1.03, 1.7]]) poly(pick("#141416", PAINT), [a, HIGH], [b, HIGH], [b + 0.265, LOW], [a + 0.265, LOW]);
  ctx.restore();
  // Joints between the mouldings.
  ctx.strokeStyle = pick("#5d3c08", MATT); ctx.lineWidth = 0.009; ctx.lineJoin = "round";
  panel(); ctx.stroke();
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(s * HALF, Y(NOSE_LOW)); ctx.lineTo(s * HALF, Y(3.6)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s * 0.43, Y(NOSE_LOW)); ctx.lineTo(s * 0.43, Y(LOW)); ctx.stroke();
    for (const [z, y] of [[1.255, 1.77], [0.52, 1.5]]) { ctx.fillStyle = pick("#7a5210", MATT); ctx.beginPath(); ctx.arc(s * z, Y(y), 0.018, 0, 7); ctx.fill(); }
    for (const [z, y, r] of LAMPS) { ctx.fillStyle = pick(z > 1 ? "#6d6a64" : "#c98612", PAINT); ctx.beginPath(); ctx.arc(s * z, Y(y), r, 0, 7); ctx.fill(); }
  }
  ctx.beginPath(); ctx.moveTo(-HALF, Y(3.1)); ctx.lineTo(HALF, Y(3.1)); ctx.stroke();
  if (layer !== "colour") return;
  darkMark(ctx, -1.125, Y(3.265), 0.42);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#1b1b1c";
  ctx.font = "700 0.205px Helvetica, Arial, sans-serif";
  ctx.fillText(number, 1.09, Y(3.27), 0.45);
}

/** The operator's mark in black, as this livery has it. */
function darkMark(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  const c = document.createElement("canvas"), own = c.getContext("2d")!;
  c.width = 512; c.height = 300;
  own.scale(512, 512);
  cpMark(own, 0.5, 0.29, 0.96);
  own.globalCompositeOperation = "source-in";
  own.fillStyle = "#1b1b1c";
  own.fillRect(0, 0, 1, 1);
  ctx.drawImage(c, x - w / 2, y - w * 0.29, w, (w * 300) / 512);
}

/** Where a car gets dirty, painted in metres from the hem to the roof. */
function paintSoiling(ctx: CanvasRenderingContext2D, car: Car) {
  const { width, height } = ctx.canvas, len = BODY_M[car];
  ctx.fillStyle = "rgb(30,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / len, 0, 0, height / (ROOF_TOP - HEM), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_TOP - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  // Brake dust off the ballast, soot off the roof.
  fade(0, len, HEM, 1.5, 0.52);
  fade(0, len, HEM, 2.0, 0.16);
  fade(0, len, ROOF_TOP, 3.3, 0.4);
  for (let i = 0; i < 260; i++) fade(rnd(0, len), rnd(0.01, 0.06), 3.7, rnd(3.0, 3.4), rnd(0.06, 0.24));
  for (let i = 0; i < 190; i++) fade(rnd(0, len), rnd(0.01, 0.05), LEDGE, rnd(1.2, 1.8), rnd(0.05, 0.22));
  for (const d of DOORS[car]) {
    for (const s of [-1, 1]) fade(d + s * (DOOR_HALF - 0.04) - 0.05, 0.1, 3.2, 1.1, 0.28);
    fade(d - DOOR_HALF, DOOR_HALF * 2, HEM, 1.4, 0.34);
  }
  for (const b of [MID[car] - 8.41, MID[car] + 8.41]) for (let i = 0; i < 30; i++) fade(b + rnd(-2.2, 2.2), rnd(0.05, 0.4), HEM, rnd(1.1, 1.8), rnd(0.08, 0.28));
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (y > BELT) return 0.76 + 0.24 * smooth(y, BELT, 1.8);
  if (Math.abs(z) > 1.4) return 0.66 + 0.1 * smooth(y, HEM, BELT);
  return (0.22 + 0.78 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

export default (P: TrainProfile): UnitModel => {
  if (!P.bogie || !P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads bogie and spec.gaugeMm, which the profile does not carry`);
  const { axleGapM, bogieGapM } = P.bogie, gaugeM = P.spec.gaugeMm / 1000;

  const brushed = brushedTexture();
  brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  brushed.repeat.set(0.5, 0.5);
  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const shaded = { vertexColors: true };
  const soiling = (car: Car) => ({ soiling: canvasTexture(4096, 512, (c) => paintSoiling(c, car), false), lengthM: BODY_M[car], low: HEM, high: ROOF_TOP });
  const dirtOn = { cab: soiling("cab"), motor: soiling("motor") };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4d443a) =>
    weather(m, { ...dirtOn.motor, grime, dust, wave, dirt });
  const stainless = (car: Car, color: number, roughness: number, grime: number, wave: number) => weather(
    new THREE.MeshPhysicalMaterial({ color, roughness, metalness: 0.95, anisotropy: 0.5, vertexColors: true, map: brushed, roughnessMap: brushed }),
    { ...dirtOn[car], grime, dust: 0.45, wave, dirt: 0x5a4c3c });
  const lit = (color: number) => new THREE.MeshBasicMaterial({ color });
  const M = {
    steel: { cab: stainless("cab", 0xb0b1b0, 0.34, 1, 0.03), motor: stainless("motor", 0xb0b1b0, 0.34, 1, 0.03) },
    plain: { cab: stainless("cab", 0xa9aaa9, 0.38, 0.85, 0.06), motor: stainless("motor", 0xa9aaa9, 0.38, 0.85, 0.06) },
    frame: worn(standard(0x8f8d87, 0.45, 0.8, { side: THREE.DoubleSide }), 0.7, 0.4),
    rubber: standard(0x121315, 0.85, 0, { side: THREE.DoubleSide }),
    black: worn(standard(0x101113, 0.32), 0.35, 0.2),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x030605, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.92, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    yellow: { cab: weather(standard(0xe8960c, 0.5), { ...dirtOn.cab, grime: 0.42, dust: 0.3, dirt: 0x5a4a34 }), motor: weather(standard(0xe8960c, 0.5), { ...dirtOn.motor, grime: 0.42, dust: 0.3, dirt: 0x5a4a34 }) },
    step: standard(0xd9a50f, 0.6),
    cowl: worn(standard(0x2c2e32, 0.55), 0.15, 0.12, 0, 0x2f2b27),
    roof: worn(standard(0xa3a29c, 0.5, 0.6, shaded), 0.42, 0.42, 0.03, 0x4a433a),
    pod: worn(standard(0x8b8a85, 0.6, 0.2), 0.45, 0.45, 0.04, 0x463d33),
    fairing: worn(standard(0x4a525c, 0.4), 0.35, 0.4, 0.03, 0x4a4238),
    under: worn(standard(0x34302c, 0.85, 0.25, shaded), 0.85, 0.6, 0, 0x3d342b),
    wheel: worn(standard(0x5d5854, 0.45, 0.85, shaded), 0.6, 0.4, 0, 0x3a2d24),
    dark: standard(0x111213, 0.95),
    coupler: worn(standard(0x39424a, 0.6, 0.3), 0.4, 0.4),
    insulator: standard(0x54281c, 0.28),
    pan: standard(0x3a3c3e, 0.5, 0.6),
    mark: new THREE.MeshStandardMaterial({ map: canvasTexture(512, 300, (c) => { c.scale(512, 512); darkMark(c, 0.5, 0.29, 0.96); }, true), transparent: true, roughness: 0.5 }),
    // The saloon is lit by its own tubes, not by the sun.
    wall: lit(0x8f8779), ceiling: lit(0x8a6238), floor: lit(0x2c2f30), seat: standard(0xb23a2c, 0.95, 0, { emissive: 0x8a2c20, emissiveIntensity: 0.45 }),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2d6).multiplyScalar(2) }),
  };
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
  const into = (parts: Parts): Put => (m, ...g) => add(parts, m, ...g);

  /** A run of side panel between two heights, ribbed or plain. */
  const strip = (parts: Parts, m: THREE.Material, side: Side, x0: number, x1: number, y0: number, y1: number, ribs = false, proud = 0) =>
    add(parts, m, surface(ribs ? Math.max(2, Math.round((y1 - y0) / (RIB_PITCH / 6))) + 1 : 3, 2, (r, c) => {
      const rows = ribs ? Math.max(2, Math.round((y1 - y0) / (RIB_PITCH / 6))) : 2, y = y0 + (y1 - y0) * (r / rows), x = c ? x1 : x0;
      return [x, y, side * (halfWidth(y) + (ribs ? ribAt(y) : 0) + proud), x, y];
    }, side < 0));

  function bodySide(parts: Parts, car: Car, side: Side) {
    const steel = M.steel[car], plain = M.plain[car], end = car === "cab" ? MASK_BACK : BODY_M.motor;
    const gaps = [0, ...DOORS[car].flatMap((d) => [d - DOOR_HALF, d + DOOR_HALF]), end];
    for (let i = 0; i < gaps.length; i += 2) {
      const [a, b] = [gaps[i], gaps[i + 1]];
      strip(parts, steel, side, a, b, RIBS, LEDGE, true);
      strip(parts, plain, side, a, b, BELT, RIBS, false, 0.014);
      strip(parts, plain, side, a, b, LEDGE, GLASS_LOW, false, 0.004);
      strip(parts, plain, side, a, b, GLASS_HIGH, BAND, false, 0.004);
      strip(parts, M.yellow[car], side, a, b, BAND, GUTTER, false, 0.006);
      strip(parts, plain, side, a, b, GUTTER, GUTTER + 0.025, false, 0.016);
      // Panel joints up the ribs.
      for (let x = Math.ceil(a / 1.95) * 1.95; x < b - 0.2; x += 1.95) if (x > a + 0.2) strip(parts, plain, side, x - 0.02, x + 0.02, RIBS, LEDGE, false, 0.011);

      // The skirt is cut away over each bogie, its lower corners on a slant.
      const cuts = [MID[car] - bogieGapM / 2, MID[car] + bogieGapM / 2].filter((p) => p > a - 2.1 && p < b + 2.1);
      let from = a;
      for (const p of [...cuts, null]) {
        const to = p === null ? b : Math.max(a, p - 2.085);
        if (to > from) {
          strip(parts, steel, side, from, to, HEM, BELT, true);
          for (const x of [from, to]) strip(parts, plain, side, x - (x === to ? 0.03 : 0), x + (x === to ? 0 : 0.03), HEM, BELT, false, 0.011);
        }
        if (p === null) break;
        const over = Math.min(b, p + 2.085);
        strip(parts, steel, side, Math.max(a, p - 2.085), over, 0.9, BELT, true);
        from = over;
      }

      // One flush band of dark glass, black where there is wall behind it.
      const wall = roundRect(a, GLASS_LOW, b, GLASS_HIGH, 0.001);
      for (const [x0, x1, joints] of GLAZING[car]) {
        if (x0 < a || x1 > b + 0.01) continue;
        const hole = roundRect(x0, GLASS_LOW + 0.045, x1, GLASS_HIGH - 0.045, 0.03);
        wall.holes.push(hole);
        add(parts, M.rubber, rim(hole, side, 0, -0.03));
        add(parts, M.glass, onSide(hole, side, -0.008));
        for (const x of joints) add(parts, M.black, onSide(roundRect(x - 0.045, GLASS_LOW + 0.045, x + 0.045, GLASS_HIGH - 0.045, 0.001), side, -0.014));
      }
      add(parts, M.black, onSide(wall, side, 0));
      const frameAt = (x0: number, y0: number, x1: number, y1: number, w: number) => {
        const outer = roundRect(x0, y0, x1, y1, 0.02);
        outer.holes.push(roundRect(x0 + w, y0 + w, x1 - w, y1 - w, 0.01));
        add(parts, M.black, onSide(outer, side, 0.006));
      };
      const [h0, h1] = HOPPER[car];
      if (h0 > a && h1 < b) frameAt(h0, 2.605, h1, 2.84, 0.03);
      if (car === "cab" && CAB_WINDOW[0] > a) { frameAt(CAB_WINDOW[0], 2.08, CAB_WINDOW[1], 2.86, 0.025); frameAt(CAB_WINDOW[0], 2.08, CAB_WINDOW[1], 2.5, 0.02); }
      const [l0, l1] = LOUVRE[car];
      if (l0 > a && l1 < b) for (let k = 0; k < 6; k++) add(parts, M.dark, box(l0, l1, BAND + 0.012 + k * 0.032, BAND + 0.034 + k * 0.032, side * HALF_WIDTH, side * (HALF_WIDTH + 0.014)));
    }

    for (const d of DOORS[car]) {
      // A sliding-plug door in a steel surround that stands proud of the side and widens over the top.
      const outline = new THREE.Shape().moveTo(d - DOOR_HALF, HEM).lineTo(d + DOOR_HALF, HEM).lineTo(d + DOOR_HALF, RIBS).lineTo(d + DOOR_HALF, CAP_LOW).lineTo(d + CAP_HALF, CAP_LOW + 0.24)
        .lineTo(d + CAP_HALF, GUTTER + 0.02).lineTo(d - CAP_HALF, GUTTER + 0.02).lineTo(d - CAP_HALF, CAP_LOW + 0.24).lineTo(d - DOOR_HALF, CAP_LOW).lineTo(d - DOOR_HALF, RIBS).lineTo(d - DOOR_HALF, HEM);
      const opening = new THREE.Shape().moveTo(d - LEAF_HALF, LEAF_LOW).lineTo(d + LEAF_HALF, LEAF_LOW).lineTo(d + LEAF_HALF, RIBS).lineTo(d + LEAF_HALF, LEAF_TOP).lineTo(d - LEAF_HALF, LEAF_TOP).lineTo(d - LEAF_HALF, RIBS).lineTo(d - LEAF_HALF, LEAF_LOW);
      const surround = outline.clone();
      surround.holes.push(opening);
      add(parts, M.frame, onSide(surround, side, PROUD), rim(outline, side, PROUD, -0.01), rim(opening, side, PROUD, PROUD - 0.035));
      const pane = roundRect(d - 0.335, 2.05, d + 0.335, 2.88, 0.13), seal = roundRect(d - 0.38, 2.0, d + 0.38, 2.93, 0.17);
      seal.holes.push(pane);
      const leaf = [roundRect(d - LEAF_YELLOW, LEAF_LOW + 0.03, d + LEAF_YELLOW, RIBS, 0.001), roundRect(d - LEAF_YELLOW, RIBS, d + LEAF_YELLOW, LEAF_TOP - 0.04, 0.001)];
      leaf[1].holes.push(roundRect(d - 0.37, 2.01, d + 0.37, 2.92, 0.16));
      const border = opening.clone();
      border.holes.push(roundRect(d - LEAF_YELLOW, LEAF_LOW + 0.03, d + LEAF_YELLOW, LEAF_TOP - 0.04, 0.001));
      add(parts, M.yellow[car], ...leaf.map((l) => onSide(l, side, PROUD - 0.028)));
      add(parts, M.frame, onSide(border, side, PROUD - 0.024));
      add(parts, M.rubber, onSide(seal, side, PROUD - 0.022), rim(pane, side, PROUD - 0.022, PROUD - 0.06));
      add(parts, M.glass, onSide(pane, side, PROUD - 0.036));
      const z = side * (HALF_WIDTH + PROUD - 0.02);
      add(parts, M.mark, new THREE.PlaneGeometry(0.62, 0.363).rotateY(side > 0 ? 0 : Math.PI).translate(d, 1.63, z));
      add(parts, M.dark, box(d - LEAF_HALF, d + LEAF_HALF, HEM + 0.05, LEAF_LOW - 0.02, side * 1.5, side * (halfWidth(0.8) + PROUD + 0.004)));
      add(parts, M.step, box(d - 0.6, d + 0.6, HEM - 0.025, HEM + 0.012, side * 1.42, side * STEPS_M));
      for (const s of [-1, 1]) add(parts, M.dark, box(d + s * 1.03 - 0.045, d + s * 1.03 + 0.045, 3.03, 3.15, side * HALF_WIDTH, side * (HALF_WIDTH + 0.03)));
    }

    add(parts, M.roof, surface(130, 2, (r, c) => {
      const y = GUTTER + 0.025 + (r < 44 ? (CANT - GUTTER - 0.025) * (r / 44) : CANT - GUTTER - 0.025 + (ROOF_TOP - CANT) * Math.sin((Math.PI / 2) * ((r - 44) / 85))), x = c ? (car === "cab" ? Math.min(end + 0.05, noseX(y) - 0.12) : end) : 0;
      return [x, y, side * (halfWidth(y) + (r < 126 ? ribAt(r < 44 ? y : CANT + (r - 44) * 0.0077) : 0)), x, y];
    }, side < 0));
    // Conduits run the length of the roof either side of the walkway.
    add(parts, M.dark, box(0.3, car === "cab" ? BODY_M.cab - 2.2 : 18.6, ROOF_TOP - 0.03, ROOF_TOP + 0.045, side * 0.7, side * 0.77));
  }

  function saloon(parts: Parts, car: Car) {
    const x0 = 0.1, x1 = car === "cab" ? 20.9 : BODY_M.motor - 0.1, HALF = 1.431;
    for (const side of [1, -1] as const) {
      // Faces inwards, so the near wall drops out of its own window.
      const wall = (y0: number, y1: number) => add(parts, M.wall, surface(2, 2, (r, c) => [c ? x1 : x0, r ? y1 : y0, side * HALF, 0, 0], side > 0));
      wall(1.33, GLASS_LOW + 0.05); wall(GLASS_HIGH - 0.05, 3.4);
      add(parts, M.tubes, box(x0, x1, 3.36, 3.4, side * 0.55, side * 0.65));
    }
    add(parts, M.ceiling, box(x0, x1, 3.4, 3.43, -HALF, HALF));
    for (const x of [x0, x1]) add(parts, M.wall, box(x - 0.015, x + 0.015, 1.33, 3.4, -HALF, HALF));
    add(parts, M.floor, box(x0, x1, 1.29, 1.33, -HALF, HALF));
    for (const [a, b] of GLAZING[car]) for (let x = a + 0.35; x < Math.min(b, 19.8) - 0.6; x += 0.86) for (const z of [-1.17, -0.68, 0.68, 1.17]) {
      add(parts, M.seat, box(x, x + 0.1, 1.72, 2.46, z - 0.21, z + 0.21), box(x, x + 0.46, 1.68, 1.8, z - 0.21, z + 0.21));
    }
  }

  /** The air conditioning: a louvred casing whose ends sweep down to the roof. */
  function roofUnit(parts: Parts, centre: number) {
    const HALF = 2.783, END = 0.73, BASE = 3.79, LOW_HALF = 1.05, TOP_HALF = 0.843;
    const halfAt = (y: number) => LOW_HALF + (TOP_HALF - LOW_HALF) * ((y - BASE) / (AC_TOP - BASE));
    const x0 = centre - HALF + END, x1 = centre + HALF - END;
    for (const s of [1, -1] as const) {
      add(parts, M.pod, surface(5, 2, (r, c) => { const y = BASE + (AC_TOP - 0.03 - BASE) * (r / 4); return [c ? x1 : x0, y, s * halfAt(y), 0, 0]; }, s < 0),
        surface(3, 2, (r, c) => [c ? x1 : x0, AC_TOP - 0.03 + 0.03 * (r / 2), s * (halfAt(AC_TOP - 0.03) - 0.035 * (r / 2) ** 2), 0, 0], s < 0));
      const slot = (a: number, b: number, bars: number) => {
        const lean = (y: number) => s * (halfAt(y) + 0.006);
        for (let k = 0; k < bars; k++) {
          const x = a + ((b - a) * k) / bars, w = ((b - a) / bars) * (bars > 12 ? 0.62 : 0.8);
          add(parts, M.dark, surface(2, 2, (r, c) => { const y = BASE + 0.13 + 0.25 * r; return [x + (c ? w : 0), y, lean(y), 0, 0]; }, s < 0));
        }
      };
      slot(centre - 0.86, centre + 0.83, 30); slot(centre - 1.67, centre - 1.02, 8); slot(centre + 1.04, centre + 1.67, 8);
      for (const x of [x0 + 0.02, centre - 0.92, centre + 0.9, x1 - 0.02]) add(parts, M.dark, surface(2, 2, (r, c) => { const y = BASE + 0.05 + (AC_TOP - 0.09 - BASE) * r; return [x + (c ? 0.012 : 0), y, s * (halfAt(y) + 0.003), 0, 0]; }, s < 0));
    }
    add(parts, M.pod, box(x0, x1, AC_TOP - 0.012, AC_TOP, -TOP_HALF + 0.035, TOP_HALF - 0.035));
    for (const x of [centre - 0.45, centre + 0.45]) add(parts, M.dark, rod([x, AC_TOP - 0.01, 0], [x, AC_TOP + 0.004, 0], 0.36, 40));
    for (const out of [1, -1] as const) {
      const arc = (r: number) => { const a = (Math.PI / 2) * r; return { x: (out > 0 ? x1 : x0) + out * END * Math.cos(a), y: BASE + (AC_TOP - BASE) * Math.sin(a) }; };
      add(parts, M.fairing, surface(14, 2, (r, c) => { const { x, y } = arc(r / 13); return [x, y, (c ? 1 : -1) * halfAt(y), 0, 0]; }, out > 0));
      for (const s of [1, -1] as const) add(parts, M.fairing, surface(14, 2, (r, c) => { const { x, y } = arc(r / 13); return [c ? x : (out > 0 ? x1 : x0), y, s * halfAt(y), 0, 0]; }, s * out < 0));
    }
  }

  function carBody(car: Car): Parts {
    const parts: Parts = new Map(), put = into(parts), len = BODY_M[car];
    bodySide(parts, car, 1);
    bodySide(parts, car, -1);
    saloon(parts, car);
    for (const x of car === "cab" ? [0] : [0, len]) {
      const out = x ? 1 : -1;
      add(parts, M.rubber, surface(24, 2, (r, c) => { const y = HEM + (ROOF_TOP - 0.004 - HEM) * (r / 23); return [x, y, (c ? 1 : -1) * halfWidth(y), 0, 0]; }));
      // Bellows, a fold or two short of the next car's.
      for (let i = 0; i < 6; i++) add(parts, M.rubber, box(x + out * (0.022 + i * 0.044) - 0.013, x + out * (0.022 + i * 0.044) + 0.013, 0.85, 3.45, -0.78 + (i % 2) * 0.05, 0.78 - (i % 2) * 0.05));
      add(parts, M.dark, rod([x, 0.95, 0], [x + out * 0.265, 0.95, 0], 0.1, 12));
    }
    const motor = car === "motor";
    for (const at of [MID[car] - bogieGapM / 2, MID[car] + bogieGapM / 2]) bogie(put, M, { centre: at, axleGapM: motor ? 2.8 : axleGapM, gaugeM, wheelR: motor ? 0.5 : 0.425 });
    add(parts, M.under, box(0.05, len - (motor ? 0.05 : 0.4), 1.06, 1.24, -1.44, 1.44));
    for (const [a, b, low] of motor ? [[-5.7, -2.3, 0.42], [-1.6, 1.4, 0.36], [2.1, 5.7, 0.45]] : [[-5.6, -3.4, 0.5], [-2.2, 1.2, 0.46], [2.2, 4.2, 0.55]]) equipment(put, M, MID[car] + a, MID[car] + b, low, 1.3);
    if (motor) for (const s of [1, -1]) add(parts, M.frame, box(DOORS.motor[0] - 0.69, DOORS.motor[0] + 0.69, 0.38, 0.6, s * 1.3, s * 1.5));
    roofUnit(parts, motor ? BODY_M.motor / 2 : 11.45);
    return parts;
  }

  function cabCar(): Built {
    const parts = carBody("cab"), put = into(parts), B = BODY_M.cab;
    // The steel apron under the front, tucked in at the bottom and open behind the coupler.
    add(parts, M.plain.cab, noseLoft({
      low: 0.62, high: 1.2, rows: 26, cols: 141, roundness: 4.4, back: () => MASK_BACK, front: (y) => B + 0.03 - 0.2 * Math.max(0, (0.86 - y) / 0.24) ** 2, half: (y) => halfWidth(y) + 0.013,
      inset: (y, z) => 0.05 * (Math.abs(z) / 1.5) ** 2 + 0.3 * smooth(0.43 - Math.abs(z), 0, 0.03) * smooth(1.16 - y, 0, 0.03), v: () => 0,
    }));
    for (const y of [1.17, 1.2]) for (const s of [1, -1] as const) add(parts, M.plain.cab, box(MASK_BACK, B - 0.1, y - 0.012, y, s * 1.55, s * 1.61));
    // The mask's return along the side, and the ear that runs back over the cant.
    for (const side of [1, -1] as const) {
      strip(parts, M.yellow.cab, side, MASK_BACK - 0.004, B - 0.2, 1.21, 3.3, false, 0.014);
      add(parts, M.yellow.cab, surface(40, 14, (r, c) => {
        const y = 3.28 + (3.845 - 3.28) * Math.sin((Math.PI / 2) * (r / 39)), back = B - lerpTable([[3.28, 1.12], [3.31, 1.19], [3.4, 1.25], [3.8, 1.42], [3.86, 1.44]], y), x = back + (B - 0.3 - back) * (c / 13);
        return [x, y, side * (halfWidth(y) + 0.026 * smooth(c, 0, 1.2) * (0.4 + 0.6 * smooth(r, 0, 2))), x, y];
      }, side < 0));
      // Camera housing by the driver's window.
      add(parts, M.dark, box(B - 0.6, B - 0.32, 2.37, 2.85, side * (HALF_WIDTH + 0.02), side * (HALF_WIDTH + 0.15)), box(B - 0.5, B - 0.42, 2.5, 2.7, side * HALF_WIDTH, side * (HALF_WIDTH + 0.03)));
    }

    // Cowl: its section swept across, drawn in at both edges.
    const cowl = new THREE.CatmullRomCurve3(COWL.map(([x, y]) => new THREE.Vector3(B + x, y, 0)), false, "catmullrom", 0.4), N = 60, C = 25;
    const at = cowl.getPoints(N), along = at.map((_, i) => at[Math.min(N, i + 1)].clone().sub(at[Math.max(0, i - 1)]).normalize());
    add(parts, M.cowl, surface(N + 1, C, (r, c) => {
      const t = (c / (C - 1)) * 2 - 1, u = Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.8), edge = 0.16 * smooth(Math.abs(u), 0.95, 1) ** 1.5;
      return [at[r].x - along[r].y * edge, at[r].y - (Math.abs(along[r].x) * edge + 0.05 * u * u) * smooth(at[r].y, 3.5, 3.9), u * (COWL_HALF - 0.035 * (r / N)), 0, 0];
    }, true));

    // The Dellner coupler in its hood, with the hoses under it.
    const face = B + COUPLER_M;
    add(parts, M.coupler, box(B + 0.02, face - 0.12, 1.1, 1.17, -0.43, 0.43), box(face - 0.34, face - 0.08, 0.78, 1.09, -0.41, -0.245), box(face - 0.34, face - 0.08, 0.78, 1.09, 0.245, 0.41),
      box(B - 0.1, face - 0.1, 0.86, 1.04, -0.16, 0.16));
    add(parts, M.frame, box(face - 0.16, face - 0.03, 0.78, 1.09, -0.225, 0.225));
    add(parts, M.pan, rod([face - 0.04, 0.945, 0.105], [face, 0.945, 0.105], 0.088, 28, 0.06), rod([face - 0.05, 0.945, -0.105], [face - 0.026, 0.945, -0.105], 0.1, 28));
    add(parts, M.dark, rod([face - 0.04, 0.945, -0.105], [face - 0.024, 0.945, -0.105], 0.08, 28), box(B - 0.3, B - 0.24, 0.5, 1.18, -0.6, 0.6));
    for (const [z, drop, reach] of [[0.3, 0.42, 0.1], [0.12, 0.28, 0.08], [-0.14, 0.32, 0.08], [-0.33, 0.44, 0.09]]) {
      const hose = new THREE.CatmullRomCurve3([[face - 0.2, 0.8, z], [face - 0.17, 0.6, z * 0.96], [face - 0.17 - reach * 0.4, drop, z * 0.8], [face - 0.26 - reach, drop + 0.08, z * 0.7], [B + 0.05, 0.82, z * 0.7]].map((p) => new THREE.Vector3(...(p as Vec))));
      add(parts, M.rubber, new THREE.TubeGeometry(hose, 28, 0.021, 7));
    }

    // Wipers, parked from the top of the glass.
    for (const [z, lean] of [[0.82, -0.27], [-0.71, 0.35]]) {
      const p = (y: number, k: number): Vec => [noseSurfaceX(y, z + k) + 0.02, y, z + k];
      add(parts, M.dark, rod(p(2.93, 0), p(2.6, lean * 0.8), 0.01), rod(p(2.91, lean * 0.15), p(2.6, lean * 0.95), 0.007), rod(p(2.88, lean * 0.62), p(2.56, lean * 1.02), 0.009));
    }
    acUnit(put, M, B - 2.08, B - 0.62, 4.14, 0.47, 0.13, 3.82);
    add(parts, M.dark, rod([B - 1.86, 4.13, 0], [B - 1.86, 4.215, 0], 0.15, 20, 0.12), rod([B - 0.5, 3.74, 1.1], [B - 0.5, 4.13, 1.1], 0.045, 12, 0.03));
    return merge(parts, occlusion);
  }

  function motorCar(): Built {
    const parts = carBody("motor"), put = into(parts), L = BODY_M.motor;
    pantograph(put, M, L - 2.5, CONTACT_WIRE_M, 3.86);
    // Breaker and its bushings at the very end, and the long flat case at the other.
    add(parts, M.pod, box(L - 0.92, L - 0.55, 3.84, 4.0, -0.35, 0.35));
    for (const z of [-0.25, 0.25]) add(parts, M.insulator, rod([L - 0.3, 3.85, z], [L - 0.3, 4.24, z], 0.09, 16, 0.06));
    add(parts, M.dark, box(2.33, 3.6, 3.85, 4.055, -0.62, 0.62));
    for (let x = 2.4; x < 3.55; x += 0.09) add(parts, M.pod, box(x, x + 0.03, 4.055, 4.066, -0.56, 0.56));
    return merge(parts, occlusion);
  }

  const mask = noseLoft({
    low: NOSE_LOW, high: NOSE_HIGH, rows: 190, cols: 221, roundness: NOSE_ROUNDNESS,
    back: noseBack, front: noseX, half: (y) => halfWidth(y) + 0.016, inset: noseInset, v: (y) => (y - NOSE_LOW) / (NOSE_HIGH - NOSE_LOW),
  });
  const shared = { cab: cabCar(), motor: motorCar() };

  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = { white: glowing(0xfff0d8, 4), red: glowing(0xff1e10, 2.2), offWhite: standard(0xb9bdbf, 0.12, 0.7), offRed: standard(0x7d1418, 0.2) };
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
  /** In small letters of light a little above the middle, as on 2244 and 2289; dark at the tail, as on 2267. */
  const display = (says: string) => {
    const map = canvasTexture(1520, 310, (c) => {
      c.fillStyle = "#08090a"; c.fillRect(0, 0, 1520, 310);
      c.fillStyle = "#ff8a1e"; writeDots(c, says, SMALL, 760, 145, [10.6, 13.5], 0.75);
    }, true);
    return new THREE.MeshStandardMaterial({ roughness: 0.08, metalness: 0.2, emissive: 0xffffff, emissiveIntensity: says ? 1.5 : 0, map, emissiveMap: map });
  };
  const dark = display("");

  function cab(number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const car = toGroup(shared.cab), B = BODY_M.cab;
    const face = new THREE.Mesh(mask, worn(new THREE.MeshPhysicalMaterial({
      map: front("colour", 2048, number), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1,
    }), 0.28, 0.3, 0.02));
    face.castShadow = face.receiveShadow = true;
    car.add(face);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 0.31).rotateY(Math.PI / 2), state === "head" ? display(says) : dark);
    sign.position.set(B + 0.228, 3.335, 0);
    car.add(sign);
    for (const s of [-1, 1]) {
      LAMPS.forEach(([z, y, r], i) => {
        if (i === 1) return;                                     // the middle socket is empty on 2253, 2267, 2286 and 2288, though 2259 has an amber lens in it
        const lens = new THREE.Mesh(new THREE.CircleGeometry(r * 0.86, 32).rotateY(Math.PI / 2), i === 0 ? (state === "head" ? LENS.white : LENS.offWhite) : state === "tail" ? LENS.red : LENS.offRed);
        lens.position.set(noseSurfaceX(y, s * z) + 0.008, y, s * z);
        lens.rotation.y = -s * 0.1 * z;
        car.add(lens);
      });
      if (state !== "head") continue;
      const glow = new THREE.Sprite(halo);
      glow.scale.setScalar(0.95);
      glow.position.set(B + 0.22, LAMPS[0][1], s * LAMPS[0][0]);
      car.add(glow);
    }
    return car;
  }

  // Photographed in this livery, at Entroncamento and at Lisbon.
  const NUMBERS = [2253, 2288];
  return {
    lengthM: UNIT_M,
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = String(NUMBERS[index % NUMBERS.length]), sign = trip ? stationSign(trip.destination, 113, SMALL, { "Vila Real de Santo António": "V.R.STO.ANT" }) : "REGIONAL";
      // Hang each car from the middle of its bogies, which is what the track steers.
      const hang = (body: THREE.Group, car: Car, turned: boolean, behind: number) => {
        body.position.x = turned ? MID[car] : -MID[car];
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind, pivot: bogieGapM / 2, lengthM: BODY_M[car] };
      };
      const inner = COUPLER_M + BODY_M.cab;                       // back to the leading car's inner end
      return [
        hang(cab(number, index === 0 ? "head" : null, sign), "cab", false, inner - MID.cab),
        hang(toGroup(shared.motor), "motor", false, inner + GANGWAY_M + BODY_M.motor - MID.motor),
        hang(cab(number, index === count - 1 ? "tail" : null, sign), "cab", true, inner + 2 * GANGWAY_M + BODY_M.motor + MID.cab),
      ];
    },
  };
};
