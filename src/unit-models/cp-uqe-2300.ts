// UNIT MODEL — CP UQE 2300, exterior. One four-car Unit (M-T-T-M), in metres.
//
// Sourced: car lengths, the gap between them, bogie, axle, door and window spacing,
// width, height and wheels, as written on the dimensioned drawing (trainlogistic.com,
// eg-2300) and the datasheet. Heights along the side are SCALED off its elevation. Where
// the refitted Units differ, the grilles, pantograph and roof casings are placed off
// Wikimedia Commons photos of 2302, 2354 and 2403, which fit its door and window spacing.
// The nose is as deep as in the photos and stands where the length over couplers leaves
// it, about 0.2 m off both. ESTIMATED: what hangs under the floor, and the saloon, off
// a photo of 2391's.
//
// Car-local axes: x from the inner end towards the cab, y up from the rail head,
// z to the right of travel.

import * as THREE from "three";

import {
  acUnit, bogie, box, brushedTexture, canvasTexture, cpMark, equipment, flank, lerpTable, merge, noseLoft, pantograph, rod, roundRect, surface, toGroup,
} from "./shapes.ts";
import { BIG, perText, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

const END_GAP = 0.65 / 2;         // body end to coupling plane
export const MOTOR_M = END_GAP + 23.14 + 0.74;   // over the coupler
export const TRAILER_M = 22.94 + 2 * END_GAP;
const MOTOR_MID = END_GAP + 3.06 + 16.82 / 2;    // midway between a motor car's bogies
const WHEEL_R = { motor: 0.965 / 2, trailer: 0.85 / 2 };
const SEAM_X = 21.8;              // where the steel body meets the nose, at the roof
const SEAM_TOP = 3.7;
const SEAM_RAKE = 1.03 / (SEAM_TOP - 1.32);
const CONTACT_WIRE_M = 5.5;

// Heights of the horizontal breaks in the body side.
export const HALF_WIDTH_M = 3.016 / 2, ROOF_TOP_M = 3.88;
const SOLE = 0.94, WAIST = 2.0, CANT = 3.5, GUTTER = 3.62, ROOF_TOP = ROOF_TOP_M;

// Both car types share one door module; only the ends differ.
const DOORS = [0, 1, 2].map((i) => END_GAP + 4.95 + i * 6.52);
const DOOR_HALF = 0.75, DOOR_TOP = 3.1, DOOR_SILL = 1.08;
const RED_HALF = 1.18;
const WINDOW_HALF = 0.46, WINDOW_LOW = 2.06, WINDOW_HIGH = 3.06;
const WINDOWS = {
  motor: [2.015, 3.319, 7.231, 8.535, 9.839, 13.751, 15.055, 16.359, 20.271],
  trailer: [2.015, 3.319, 7.231, 8.535, 9.839, 13.751, 15.055, 16.359, 20.271, 21.575],
};
const VENTS = { motor: [1.07, 9.97, 13.83, 20.27], trailer: [1.02, 9.97, 13.83, 22.52] };

type Car = "motor" | "trailer";

// Nose profile in side view: [y, metres ahead of SEAM_X].
const NOSE: Pair[] = [
  [1.32, 2.16], [1.6, 2.18], [1.95, 2.1], [2.45, 1.62], [3.62, 1.02],
  [3.71, 0.9], [3.8, 0.58], [3.86, 0.25], [ROOF_TOP, 0],
];
const NOSE_ROUNDNESS = 5;

/** Half-width of the body at a height: upright to the waist, leaning in, then the roof arch. */
function halfWidth(y: number): number {
  if (y >= CANT) {
    const t = Math.min(1, (y - CANT) / (ROOF_TOP - CANT));
    return 1.43 * Math.max(0, 1 - t ** 2.6) ** (1 / 2.2);
  }
  return lerpTable([[SOLE, 1.458], [1.15, HALF_WIDTH_M], [WAIST, HALF_WIDTH_M], [CANT, 1.43]], y);
}

const seamX = (y: number) => SEAM_X + Math.max(0, SEAM_TOP - y) * SEAM_RAKE;
const noseX = (y: number) => {
  const at = [-0.06, -0.03, 0, 0.03, 0.06].map((d) => lerpTable(NOSE, Math.min(ROOF_TOP, y + d)));
  return SEAM_X + (y > 3.8 ? lerpTable(NOSE, y) : at.reduce((a, b) => a + b) / at.length);
};
const RIB_LOW = 1.17, RIB_PITCH = 0.1, RIB_COUNT = 8;
const ribAt = (y: number) => {
  const t = (y - RIB_LOW) / RIB_PITCH;
  return t <= 0 || t >= RIB_COUNT ? 0 : 0.016 * Math.abs(Math.sin(Math.PI * t)) ** 0.7;
};
const smooth = THREE.MathUtils.smoothstep;

const { onSide, rim } = flank(halfWidth);
const frontV = (y: number) => (y - 1.32) / (ROOF_TOP - 1.32);

/** Where the nose surface is at (y, z), for hanging lamps and wipers on it. */
function noseSurfaceX(y: number, z: number): number {
  const k = (1 - Math.min(1, Math.abs(z) / halfWidth(y)) ** NOSE_ROUNDNESS) ** (1 / NOSE_ROUNDNESS);
  return seamX(y) + (noseX(y) - seamX(y)) * k;
}

// The windscreen and number panel sit in one shallow recess with rounded lower
// corners; the lamp clusters each have their own.
function noseInset(y: number, z: number): number {
  const az = Math.abs(z), low = 2.0, r = 0.3;
  const w = 1.22 - (y - low) * 0.09, top = 3.67 - 0.1 * (az / 1.1) ** 2;
  const d = y < low + r && az > w - r
    ? r - Math.hypot(az - (w - r), low + r - y)
    : Math.min(w - az, y - low, top - y);
  const lamp = Math.min(0.31 - Math.abs(az - LAMP_Z), 0.125 - Math.abs(y - LAMP_Y));
  return 0.05 * smooth(d, 0, 0.04) + 0.06 * smooth(lamp, 0, 0.03);
}
const LAMP_Y = 1.62, LAMP_Z = 0.78;

// ── Painted surfaces ─────────────────────────────────────────────────────

type Layer = "colour" | "finish" | "glow";

/**
 * The sign as Units of the series were photographed from 2010 to 2025: "SINTRA", "ROSSIO", "ORIENTE", "MELECAS",
 * "ALVERCA", "BARREIRO". Left out is the code before it, such as S2: nothing found says which train has which.
 */
export const signFor = (station: string) => ({ "Praias do Sado-A": "PRAIAS DO\nSADO A", "Castanheira do Ribatejo": "CAST. DO\nRIBATEJO" }[station] ?? stationSign(station, 80, BIG));

/** The fibreglass front, projected flat: x across as seen from ahead, in metres. */
function paintFront(ctx: CanvasRenderingContext2D, layer: Layer, number: string, sign: string) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / 3, 0, 0, height / (ROOF_TOP - 1.32), width / 2, 0);
  const Y = (y: number) => ROOF_TOP - y;
  // Finish: green is roughness and blue is metalness, as three.js samples them.
  const PAINT = "rgb(0,92,0)", GLASS = "rgb(0,8,90)", MATT = "rgb(0,170,0)";
  const pick = (colour: string, finish: string) =>
    layer === "colour" ? colour : layer === "finish" ? finish : "#000";
  const poly = (fill: string, ...pts: Pair[]) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (const [x, y] of pts) ctx.lineTo(x, Y(y));
    ctx.fill();
  };
  ctx.fillStyle = pick("#ad1519", PAINT);
  ctx.fillRect(-1.5, 0, 3, 3);

  // Black surround, its top edge following the roof.
  ctx.fillStyle = pick("#14181b", MATT);
  ctx.beginPath();
  ctx.moveTo(-1.02, Y(3.52));
  ctx.quadraticCurveTo(0, Y(3.74), 1.02, Y(3.52));
  ctx.lineTo(1.13, Y(2.42));
  ctx.lineTo(-1.13, Y(2.42));
  ctx.fill();
  for (const s of [-1, 1]) {
    poly(pick("#1f2a32", GLASS), [s * 0.08, 3.25], [s * 0.97, 3.25], [s * 1.06, 2.5], [s * 0.08, 2.5]);
    poly(pick("#53606a", GLASS), [s * 0.1, 3.23], [s * 0.95, 3.23], [s * 0.985, 2.98], [s * 0.1, 2.98]);
    ctx.fillStyle = pick("#15120f", GLASS);
    ctx.beginPath();
    ctx.roundRect(s * LAMP_Z - 0.29, Y(LAMP_Y + 0.115), 0.58, 0.23, 0.06);
    ctx.fill();
  }
  ctx.fillStyle = pick("#050607", GLASS);
  ctx.beginPath();
  ctx.roundRect(-0.45, Y(3.585), 0.9, 0.26, 0.03);
  ctx.fill();
  ctx.fillStyle = pick("#7a0d11", MATT);
  ctx.fillRect(-1.1, Y(2.3), 2.2, 0.008);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (layer !== "finish") {
    ctx.fillStyle = "#e0d777";
    // One line in tall letters, or two in low ones.
    const lines = sign.split("\n"), one = lines.length === 1;
    lines.forEach((line, i) => writeDots(ctx, line, BIG, 0, Y(one ? 3.455 : 3.508 - i * 0.105), [0.0107, one ? 0.0137 : 0.0078]));
  }
  if (layer !== "colour") return;
  cpMark(ctx, -0.76, Y(2.16), 0.46);
  ctx.fillStyle = "#f4f4f2";
  ctx.font = "italic 700 0.185px Helvetica, Arial, sans-serif";
  ctx.fillText(number, 0.72, Y(2.17));
}

/** Where one car gets dirty, painted in metres from the solebar to the roof. */
function paintSoiling(ctx: CanvasRenderingContext2D, car: Car) {
  const len = car === "motor" ? MOTOR_M : TRAILER_M;
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "rgb(26,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / len, 0, 0, height / (ROOF_TOP - SOLE), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_TOP - y;
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  // Spray off the track, soot off the roof.
  fade(0, len, SOLE, 1.5, 0.42);
  fade(0, len, SOLE, 2.3, 0.16);
  fade(0, len, GUTTER, 3.3, 0.24);
  const mid = car === "motor" ? MOTOR_MID : TRAILER_M / 2;
  for (const b of [mid - 8, mid + 8]) {
    for (let i = 0; i < 26; i++) fade(b + rnd(-2, 2), rnd(0.05, 0.4), SOLE, rnd(1.2, 1.9), rnd(0.05, 0.22));
  }
  // Rain runs: down from the gutter, from window corners and out of the vents.
  for (let i = 0; i < 260; i++) fade(rnd(0, len), rnd(0.008, 0.05), GUTTER, rnd(1.6, 3.4), rnd(0.05, 0.24));
  for (const x of WINDOWS[car]) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        fade(x + s * (WINDOW_HALF - rnd(0, 0.12)), rnd(0.01, 0.045), WINDOW_LOW - 0.04, rnd(1.1, 1.8), rnd(0.15, 0.42));
      }
    }
    fade(x - WINDOW_HALF, WINDOW_HALF * 2, WINDOW_LOW - 0.04, 1.95, 0.22);
  }
  for (const v of VENTS[car]) {
    for (let i = 0; i < 12; i++) fade(v + rnd(-0.26, 0.24), rnd(0.02, 0.06), 3.2, rnd(2.0, 2.9), rnd(0.15, 0.4));
  }
  // Hands and shoulders round the doorways.
  for (const d of DOORS) {
    for (const s of [-1, 1]) {
      const x = d + s * (DOOR_HALF + 0.05), g = ctx.createRadialGradient(x, Y(2.1), 0, x, Y(2.1), 0.5);
      g.addColorStop(0, "rgba(255,0,0,0.3)");
      g.addColorStop(1, "rgba(255,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - 0.5, Y(2.6), 1, 1);
      fade(d + s * 0.06 - 0.07, 0.14, 2.15, 1.7, 0.3);
    }
    fade(d - DOOR_HALF, DOOR_HALF * 2, DOOR_SILL, 1.45, 0.3);
  }
  // Panel joints, and the shadow gap round each surround.
  ctx.fillStyle = "rgba(0,255,0,0.62)";
  for (const x of [3.45, 8.45, 15.0, 20.95]) {
    ctx.fillRect(x - 0.75 - 0.003, Y(CANT), 0.006, CANT - SOLE);
    ctx.fillRect(x + 0.75 - 0.003, Y(CANT), 0.006, CANT - SOLE);
  }
  for (const y of [3.13, 2.02]) ctx.fillRect(0, Y(y), Math.min(len, SEAM_X), 0.006);
  ctx.strokeStyle = "rgba(0,255,0,0.4)";
  ctx.lineWidth = 0.02;
  for (const x of WINDOWS[car]) {
    ctx.beginPath();
    ctx.roundRect(x - WINDOW_HALF - 0.05, Y(WINDOW_HIGH + 0.05), WINDOW_HALF * 2 + 0.1, WINDOW_HIGH - WINDOW_LOW + 0.1, 0.14);
    ctx.stroke();
  }
}

/** The far wall of the saloon as seen through the near windows. */
function paintLining(ctx: CanvasRenderingContext2D, car: Car) {
  const len = car === "motor" ? MOTOR_M : TRAILER_M;
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / len, 0, 0, height / 2.35, 0, 0);
  const Y = (y: number) => 3.55 - y;
  const g = ctx.createLinearGradient(0, 0, 0, 2.35);
  g.addColorStop(0, "#d9cfb8");
  g.addColorStop(0.5, "#b9b1a0");
  g.addColorStop(1, "#77736c");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, len, 2.35);
  for (const x of WINDOWS[car]) {
    ctx.fillStyle = "#1a1c1f";
    ctx.fillRect(x - 0.5, Y(3.07), 1, 1);
    ctx.fillStyle = "#49525e";
    ctx.fillRect(x - 0.43, Y(3.0), 0.86, 0.86);
  }
  for (const d of DOORS) {
    ctx.fillStyle = "#a81c22";
    ctx.fillRect(d - 0.95, Y(3.45), 1.9, 2.3);
    ctx.fillStyle = "#a5a7a6";
    ctx.fillRect(d - 0.7, Y(3.1), 1.4, 2);
    ctx.fillStyle = "#39414b";
    ctx.fillRect(d - 0.6, Y(3.0), 0.48, 0.95);
    ctx.fillRect(d + 0.12, Y(3.0), 0.48, 0.95);
  }
}

// ── Assembly ─────────────────────────────────────────────────────────────

/** Darkening the sky light cannot reach: under the floor, and low on the sides. */
function occlusion(y: number, z: number, ny: number): number {
  if (y > SOLE) return 0.72 + 0.28 * smooth(y, SOLE, 1.7);
  return (0.22 + 0.78 * Math.min(1, Math.abs(z) / 1.15) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

export default (P: TrainProfile): UnitModel => {
  if (!P.bogie || !P.spec.gaugeMm) {
    throw new Error(`${P.id}: this Unit model reads bogie and spec.gaugeMm, which the profile does not carry`);
  }
  const { axleGapM, bogieGapM } = P.bogie;
  const gaugeM = P.spec.gaugeMm / 1000;

  const brushed = brushedTexture();
  brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  brushed.repeat.set(0.5, 0.5);
  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const shaded = { vertexColors: true };
  const soiling = (car: Car) => ({
    soiling: canvasTexture(4096, 512, (c) => paintSoiling(c, car), false),
    lengthM: car === "motor" ? MOTOR_M : TRAILER_M, low: SOLE, high: ROOF_TOP,
  });
  const dirtOn = { motor: soiling("motor"), trailer: soiling("trailer") };
  // The motor car's map serves both types wherever the pattern is not legible.
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4d443a) =>
    weather(m, { ...dirtOn.motor, grime, dust, wave, dirt });
  // Brushed along the car, so highlights smear up and down it.
  const stainless = (car: Car, color: number, roughness: number, grime: number) => weather(
    new THREE.MeshPhysicalMaterial({
      color, roughness, metalness: 0.96, anisotropy: 0.5, vertexColors: true, map: brushed, roughnessMap: brushed,
    }), { ...dirtOn[car], grime, dust: 0.4, wave: 0.085, dirt: 0x5a5148 });
  // The saloon is lit by its own tubes, not by the sun.
  const lit = (color: number, map: THREE.Texture | null = null) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.15), map });
  const M = {
    steel: { motor: stainless("motor", 0xaab0b5, 0.3, 0.95), trailer: stainless("trailer", 0xaab0b5, 0.3, 0.95) },
    door: { motor: stainless("motor", 0xb4babe, 0.27, 0.8), trailer: stainless("trailer", 0xb4babe, 0.27, 0.8) },
    frame: worn(standard(0xb9babb, 0.36, 0.9, { side: THREE.DoubleSide }), 0.7, 0.4),
    red: {
      motor: weather(standard(0xb01a1e, 0.46, 0, shaded), { ...dirtOn.motor, grime: 0.7, dust: 0.3, wave: 0.05 }),
      trailer: weather(standard(0xb01a1e, 0.46, 0, shaded), { ...dirtOn.trailer, grime: 0.7, dust: 0.3, wave: 0.05 }),
    },
    rubber: standard(0x15171a, 0.85, 0, { side: THREE.DoubleSide }),
    // Tint darkens what is behind it; the reflection is added on top at full strength.
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x030405, roughness: 0.04, ior: 1.95, transparent: true, opacity: 0.74, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    roof: worn(standard(0x5b5a57, 0.8, 0.2, shaded), 0.5, 0.75, 0.05, 0x2f2b28),
    pod: worn(standard(0x8c8f8f, 0.5, 0.5), 0.5, 0.5, 0.05, 0x3a3531),
    bumper: worn(standard(0x30363c, 0.58, 0.1, { side: THREE.DoubleSide }), 0.75, 0.6),
    under: worn(standard(0x34312e, 0.85, 0.25, shaded), 0.85, 0.6, 0, 0x3d342b),
    wheel: worn(standard(0x5d5854, 0.45, 0.85, shaded), 0.6, 0.4, 0, 0x3a2d24),
    dark: standard(0x121314, 0.95),
    yellow: worn(standard(0xb98a17, 0.7), 0.8, 0.45),
    insulator: standard(0x54281c, 0.28),
    pan: standard(0x3a3c3e, 0.5, 0.6),
    seat: standard(0x3a2832, 0.95, 0, { emissive: 0x4a3440, emissiveIntensity: 0.55 }),
    floor: lit(0x5d6b6c),
    ceiling: lit(0x9b968b),
    strip: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3d8).multiplyScalar(2.6) }),
    lining: {
      motor: lit(0xffffff, canvasTexture(4096, 512, (c) => paintLining(c, "motor"), true)),
      trailer: lit(0xffffff, canvasTexture(4096, 512, (c) => paintLining(c, "trailer"), true)),
    },
    mark: new THREE.MeshStandardMaterial({
      map: canvasTexture(512, 288, (c) => { c.scale(512, 512); cpMark(c, 0.5, 0.28, 0.94); }, true),
      transparent: true, roughness: 0.5,
    }),
  };

  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => {
    parts.set(m, [...(parts.get(m) ?? []), ...g]);
  };

  const into = (parts: Parts): Put => (m, ...g) => add(parts, m, ...g);

  /** A glazed opening: reveal, pane and a proud steel surround. */
  function glaze(parts: Parts, side: Side, x0: number, y0: number, x1: number, y1: number, r: number, base = 0) {
    const hole = roundRect(x0, y0, x1, y1, r);
    const f = 0.04, outer = roundRect(x0 - f, y0 - f, x1 + f, y1 + f, r + f);
    const surround = outer.clone();
    surround.holes.push(hole);
    add(parts, M.frame, onSide(surround, side, base + 0.012), rim(outer, side, base + 0.012, base));
    add(parts, M.rubber, rim(hole, side, base + 0.012, base - 0.05));
    add(parts, M.glass, onSide(hole, side, base - 0.035));
    return hole;
  }

  function bodySide(parts: Parts, car: Car, side: Side) {
    const len = car === "motor" ? MOTOR_M : TRAILER_M;
    const end = car === "motor" ? seamX : () => len - END_GAP;

    // Panels between breaks, alternately plain steel and the red around a door.
    const cuts = [END_GAP, ...DOORS.flatMap((d) => [d - RED_HALF, d + RED_HALF])];
    cuts.forEach((x0, i) => {
      const x1 = cuts[i + 1], isRed = i % 2 === 1;
      const to = (y: number) => x1 ?? end(y);
      const skin = isRed ? M.red[car] : M.steel[car];
      const panel = new THREE.Shape().moveTo(x0, WAIST);
      if (isRed) {
        const d = DOORS[(i - 1) / 2];
        panel.lineTo(d - DOOR_HALF, WAIST).lineTo(d - DOOR_HALF, DOOR_TOP)
          .lineTo(d + DOOR_HALF, DOOR_TOP).lineTo(d + DOOR_HALF, WAIST);
      }
      panel.lineTo(to(WAIST), WAIST).lineTo(to(CANT), CANT).lineTo(x0, CANT);
      for (const w of WINDOWS[car]) {
        if (w < x0 || w > to(CANT)) continue;
        panel.holes.push(glaze(parts, side, w - WINDOW_HALF, WINDOW_LOW, w + WINDOW_HALF, WINDOW_HIGH, 0.1));
      }
      if (car === "motor" && x1 === undefined) {
        panel.holes.push(glaze(parts, side, 21.35, 2.05, 21.9, 3.1, 0.07));
      }
      add(parts, skin, onSide(panel, side, 0));
      add(parts, skin, surface(5, 2, (r, c) => {
        const y = CANT + (GUTTER - CANT) * (r / 4), x = c ? to(y) : x0;
        return [x, y, side * halfWidth(y), x, y];
      }, side < 0));
    });

    // Ribbed lower side, broken by the doorways.
    const ROWS = 65;
    const edges = [END_GAP, ...DOORS.flatMap((d) => [d - DOOR_HALF, d + DOOR_HALF])];
    for (let i = 0; i < edges.length; i += 2) {
      add(parts, M.steel[car], surface(ROWS, 2, (r, c) => {
        const y = SOLE + (WAIST - SOLE) * (r / (ROWS - 1)), x = c ? edges[i + 1] ?? end(y) : edges[i];
        return [x, y, side * (halfWidth(y) + ribAt(y)), x, y];
      }, side < 0));
    }

    for (const d of DOORS) {
      for (let n = 0; n < RIB_COUNT; n++) {
        for (const [a, b] of [[d - RED_HALF, d - DOOR_HALF - 0.09], [d + DOOR_HALF + 0.09, d + RED_HALF]]) {
          add(parts, M.red[car], surface(4, 2, (r, c) => {
            const y = RIB_LOW + (n + 0.24 + 0.52 * (r / 3)) * RIB_PITCH, x = c ? b : a;
            return [x, y, side * (halfWidth(y) + ribAt(y) + 0.003), x, y];
          }, side < 0));
        }
      }
      // Doorway: surround, reveal, then two leaves set back from the skin.
      const opening = new THREE.Shape().moveTo(d - DOOR_HALF, DOOR_SILL).lineTo(d + DOOR_HALF, DOOR_SILL)
        .lineTo(d + DOOR_HALF, WAIST).lineTo(d + DOOR_HALF, DOOR_TOP).lineTo(d - DOOR_HALF, DOOR_TOP)
        .lineTo(d - DOOR_HALF, WAIST).lineTo(d - DOOR_HALF, DOOR_SILL);
      for (const [y0, y1] of [[SOLE, 1.15], [1.15, WAIST], [WAIST, DOOR_TOP + 0.07]]) {
        for (const [a, b] of [[d - DOOR_HALF - 0.08, d - DOOR_HALF], [d + DOOR_HALF, d + DOOR_HALF + 0.08]]) {
          add(parts, M.frame, onSide(roundRect(a, y0, b, y1, 0.001), side, 0.022));
        }
      }
      add(parts, M.frame,
        onSide(roundRect(d - DOOR_HALF, DOOR_TOP, d + DOOR_HALF, DOOR_TOP + 0.07, 0.001), side, 0.022),
        onSide(roundRect(d - DOOR_HALF, SOLE, d + DOOR_HALF, DOOR_SILL, 0.001), side, 0.022),
        rim(opening, side, 0.022, -0.09));
      for (const s of [-1, 1]) {
        const a = s < 0 ? d - DOOR_HALF : d + 0.012, b = s < 0 ? d - 0.012 : d + DOOR_HALF;
        add(parts, M.door[car], onSide(roundRect(a, DOOR_SILL, b, WAIST, 0.001), side, -0.075));
        const leaf = roundRect(a, WAIST, b, DOOR_TOP, 0.001);
        leaf.holes.push(glaze(parts, side, a + 0.13, 2.06, b - 0.13, 3.02, 0.07, -0.075));
        add(parts, M.door[car], onSide(leaf, side, -0.075));
        add(parts, M.dark, box(d + s * 0.055 - 0.015, d + s * 0.055 + 0.015, 1.95, 2.05,
          side * (HALF_WIDTH_M - 0.075), side * (HALF_WIDTH_M - 0.06)));
      }
      add(parts, M.rubber, onSide(roundRect(d - 0.014, DOOR_SILL, d + 0.014, WAIST, 0.001), side, -0.07),
        onSide(roundRect(d - 0.014, WAIST, d + 0.014, DOOR_TOP, 0.001), side, -0.07));

      const lampZ = side * halfWidth(3.38);
      add(parts, M.dark, box(d - 0.045, d + 0.045, 3.33, 3.44, lampZ, lampZ + side * 0.03));
      // The mark reads to the right of the door lamp, on either flank.
      add(parts, M.mark, new THREE.PlaneGeometry(0.46, 0.26)
        .rotateX(-0.05).rotateY(side > 0 ? 0 : Math.PI)
        .translate(d + side * 0.48, 3.385, side * (halfWidth(3.385) + 0.012)));
      add(parts, M.yellow, box(d - 0.78, d + 0.78, 0.9, 0.945, side * 1.38, side * 1.68));
      add(parts, M.under, box(d - 0.5, d - 0.44, 0.7, 0.9, side * 1.2, side * 1.55),
        box(d + 0.44, d + 0.5, 0.7, 0.9, side * 1.2, side * 1.55));
    }

    for (const v of VENTS[car]) {
      const z = side * halfWidth(3.32);
      add(parts, M.dark, box(v - 0.26, v + 0.26, 3.2, 3.45, z - side * 0.02, z + side * 0.006));
      for (let i = 0; i < 6; i++) {
        add(parts, M.pod, box(v - 0.26, v + 0.26, 3.205 + i * 0.042, 3.225 + i * 0.042, z, z + side * 0.022));
      }
    }

    // Weld line along the window heads, and the gutter under the roof.
    add(parts, M.steel[car], surface(2, 2, (r, c) => {
      const y = GUTTER - 0.02 + r * 0.035, x = c ? end(y) : END_GAP;
      return [x, y, side * (halfWidth(y) + 0.022 - r * 0.01), x, y];
    }, side < 0));

    // Roof, up to the centre line.
    add(parts, M.roof, surface(20, 2, (r, c) => {
      const start = Math.asin((GUTTER - CANT) / (ROOF_TOP - CANT));
      const y = CANT + (ROOF_TOP - CANT) * Math.sin(start + (Math.PI / 2 - start) * (r / 19));
      const x = c ? end(y) : END_GAP;
      return [x, y, side * halfWidth(y), x, y];
    }, side < 0));

    if (car === "motor") {
      add(parts, M.rubber, surface(24, 2, (r, c) => {
        const y = SOLE + (ROOF_TOP - 0.01 - SOLE) * (r / 23), x = seamX(y) + (c ? 0.02 : -0.07);
        return [x, y, side * (halfWidth(y) + 0.018), x, y];
      }, side < 0));
    }
  }

  function saloon(parts: Parts, car: Car) {
    const x0 = END_GAP + 0.1, x1 = car === "motor" ? 21.0 : TRAILER_M - END_GAP - 0.1;
    const len = car === "motor" ? MOTOR_M : TRAILER_M;
    for (const side of [1, -1] as const) {
      // Faces inwards, so the near wall drops out of its own window.
      add(parts, M.lining[car], surface(2, 2, (r, c) => {
        const x = c ? x1 : x0;
        return [x, r ? 3.55 : 1.2, side * 1.27, x / len, r];
      }, side > 0));
      add(parts, M.strip, box(x0, x1, 3.44, 3.5, side * 0.62, side * 0.74));
    }
    add(parts, M.ceiling, box(x0, x1, 3.52, 3.56, -1.27, 1.27),
      box(x0 - 0.03, x0, 1.2, 3.55, -1.27, 1.27), box(x1, x1 + 0.03, 1.2, 3.55, -1.27, 1.27));
    add(parts, M.floor, box(x0, x1, 1.16, 1.2, -1.27, 1.27));
    const bays: Pair[] = [[0.6, 4.1], [6.3, 10.6], [12.8, 17.1], [19.3, car === "motor" ? 20.9 : 22.8]];
    for (const [a, b] of bays) {
      for (let x = a; x < b - 0.5; x += 0.86) {
        for (const z of [-1.02, -0.56, 0.56, 1.02]) {
          add(parts, M.seat, box(x, x + 0.09, 1.55, 2.36, z - 0.2, z + 0.2), box(x, x + 0.45, 1.5, 1.62, z - 0.2, z + 0.2));
        }
      }
    }
  }

  function carBody(car: Car): Parts {
    const parts: Parts = new Map();
    const len = car === "motor" ? MOTOR_M : TRAILER_M;
    bodySide(parts, car, 1);
    bodySide(parts, car, -1);
    saloon(parts, car);

    const ends = car === "motor" ? [END_GAP] : [END_GAP, len - END_GAP];
    for (const x of ends) {
      const outward = x < len / 2 ? -1 : 1;
      add(parts, M.rubber, surface(24, 2, (r, c) => {
        const y = SOLE + (ROOF_TOP - SOLE) * (r / 23);
        return [x, y, (c ? 1 : -1) * halfWidth(y), 0, 0];
      }));
      for (let i = 0; i < 7; i++) {
        const at = x + outward * (0.02 + i * 0.045);
        add(parts, M.rubber, box(at - 0.015, at + 0.015, 1.05, 3.4, -0.78 + (i % 2) * 0.05, 0.78 - (i % 2) * 0.05));
      }
    }

    const mid = car === "motor" ? MOTOR_MID : TRAILER_M / 2;
    bogie(into(parts), M, { centre: mid - bogieGapM / 2, axleGapM, gaugeM, wheelR: WHEEL_R[car] });
    bogie(into(parts), M, { centre: mid + bogieGapM / 2, axleGapM, gaugeM, wheelR: WHEEL_R[car] });
    const floorEnd = car === "motor" ? seamX(SOLE) - 0.1 : len - END_GAP;
    add(parts, M.under, box(END_GAP, floorEnd, 0.9, 1.0, -1.36, 1.36));
    equipment(into(parts), M, mid - 5.2, mid - 1.7, 0.34, 1.26);
    equipment(into(parts), M, mid + 1.4, mid + 5.3, 0.3, 1.26);
    for (const z of [-0.8, 0.8]) add(parts, M.under, rod([mid - 1.4, 0.66, z], [mid + 1.1, 0.66, z], 0.2, 20));
    if (car === "trailer") acUnit(into(parts), M, len - 5.6, len - 1.4, 4.42, 0.95, 0.3);
    return parts;
  }

  function motorBody(): Built {
    const parts = carBody("motor");
    const intake = (y: number, z: number) => 0.4 * smooth(0.52 - Math.abs(z), 0, 0.05) * smooth(y, 0.42, 0.5);
    add(parts, M.bumper,
      noseLoft({
        low: 1.05, high: 1.33, rows: 8, cols: 121, roundness: 5,
        back: seamX, front: (y) => SEAM_X + (y > 1.31 || y < 1.07 ? 2.14 : 2.24), half: (y) => (y > 1.31 || y < 1.07 ? 1.5 : 1.545),
        inset: (_y, z) => 0.3 * smooth(0.5 - Math.abs(z), 0, 0.05), v: frontV,
      }),
      // The plough: raked back to a chin at the bottom.
      noseLoft({
        low: 0.2, high: 1.06, rows: 30, cols: 141, roundness: 3.2,
        back: (y) => SEAM_X + 1.34 - (y - 0.2) * 0.2,
        front: (y) => SEAM_X + 1.84 + Math.min(0.24, (y - 0.2) * 0.42),
        half: (y) => 1.05 + Math.min(0.36, (y - 0.2) * 0.6),
        inset: intake, v: frontV,
      }));
    const nose = SEAM_X + 1.85;
    add(parts, M.dark, box(nose - 0.25, nose - 0.2, 0.4, 1.3, -0.9, 0.9));
    add(parts, M.pan,
      box(nose - 0.1, MOTOR_M - 0.14, 0.85, 1.03, -0.12, 0.12),
      box(MOTOR_M - 0.16, MOTOR_M - 0.02, 0.76, 1.1, -0.2, 0.2),
      box(MOTOR_M - 0.3, MOTOR_M - 0.05, 1.1, 1.13, -0.34, 0.34),
      rod([MOTOR_M - 0.18, 0.8, -0.28], [MOTOR_M - 0.18, 1.1, -0.28], 0.06, 16),
      rod([MOTOR_M - 0.18, 0.8, 0.28], [MOTOR_M - 0.18, 1.1, 0.28], 0.06, 16),
      rod([MOTOR_M - 0.02, 0.93, -0.09], [MOTOR_M, 0.93, -0.09], 0.07, 20),
      rod([nose, 0.75, 0.2], [nose + 0.3, 0.45, 0.24], 0.025), rod([nose, 0.75, -0.2], [nose + 0.3, 0.45, -0.24], 0.025));

    for (const s of [-1, 1]) {
      const x = SEAM_X + 0.28, arm: Vec = [x, 2.72, s * 1.67];
      add(parts, M.pan, box(x - 0.06, x + 0.02, 2.2, 2.78, s * 1.6, s * 1.78),
        rod([x - 0.18, 2.9, s * 1.47], arm, 0.018), rod([x - 0.18, 2.15, s * 1.49], [x, 2.25, s * 1.67], 0.018));
      const wiper = (y: number, z: number): Vec => [noseSurfaceX(y, z) - 0.02, y, z];
      add(parts, M.dark, rod(wiper(2.46, s * 0.32), wiper(3.05, s * 0.2), 0.012),
        rod(wiper(2.62, s * 0.34), wiper(3.14, s * 0.235), 0.009));
      for (const dz of [-0.18, 0, 0.18]) {
        const z = s * (LAMP_Z + dz), x = noseSurfaceX(LAMP_Y, z) - 0.045, r = dz > 0 ? 0.098 : 0.075;
        add(parts, M.frame, new THREE.TorusGeometry(r, 0.011, 8, 32).rotateY(Math.PI / 2).translate(x + 0.012, LAMP_Y, z));
      }
    }
    acUnit(into(parts), M, SEAM_X - 1.85, SEAM_X - 0.15, 4.22, 0.72, 0.14);
    acUnit(into(parts), M, 12.6, 16.8, 4.42, 0.95, 0.3);
    add(parts, M.dark, rod([SEAM_X - 0.02, 3.8, 0.55], [SEAM_X - 0.02, 4.02, 0.55], 0.09, 12, 0.05),
      rod([SEAM_X - 0.02, 4.02, 0.55], [SEAM_X - 0.02, 4.42, 0.55], 0.022, 8, 0.012));
    pantograph(into(parts), M, 8.4, CONTACT_WIRE_M);
    return merge(parts, occlusion);
  }

  const maskGeometry = noseLoft({
    low: 1.32, high: ROOF_TOP, rows: 150, cols: 181, roundness: NOSE_ROUNDNESS,
    back: seamX, front: noseX, half: halfWidth, inset: noseInset, v: frontV,
  });
  const shared = { motor: motorBody(), trailer: merge(carBody("trailer"), occlusion) };

  const lens = (color: number, power: number) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = {
    white: lens(0xfff2d6, 4), red: lens(0xff1e10, 2.2),
    offWhite: standard(0x9aa1a6, 0.12, 0.5), offRed: standard(0x3f1012, 0.15), offAmber: standard(0x6b3d12, 0.15),
  };
  const glow = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,240,210,0.9)");
      g.addColorStop(0.18, "rgba(255,226,180,0.32)");
      g.addColorStop(1, "rgba(255,210,150,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });

  const front = (l: Layer, size: number, number = "", sign = "") =>
    canvasTexture(size, size, (c) => paintFront(c, l, number, sign), l !== "finish");
  const finish = front("finish", 1024), display = perText((sign) => front("glow", 2048, "", sign));

  function motorCar(number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const car = toGroup(shared.motor), sign = state ? says : "";
    const mask = new THREE.Mesh(maskGeometry, worn(new THREE.MeshPhysicalMaterial({
      map: front("colour", 2048, number, sign), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1,
      emissive: 0xffffff, emissiveMap: display(sign), emissiveIntensity: 0.9,
    }), 0.5, 0.35, 0.02));
    mask.castShadow = mask.receiveShadow = true;
    car.add(mask);
    for (const s of [-1, 1]) {
      // From the outside in: white headlamp, red tail lamp, amber.
      const row: [number, number, THREE.Material][] = [
        [0.18, 0.095, state === "head" ? LENS.white : LENS.offWhite],
        [0, 0.072, state === "tail" ? LENS.red : LENS.offRed],
        [-0.18, 0.072, LENS.offAmber],
      ];
      for (const [dz, r, material] of row) {
        const z = s * (LAMP_Z + dz);
        const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 32).rotateY(Math.PI / 2), material);
        disc.position.set(noseSurfaceX(LAMP_Y, z) - 0.04, LAMP_Y, z);
        car.add(disc);
      }
      if (state === "head") {
        const halo = new THREE.Sprite(glow);
        halo.scale.setScalar(1.1);
        halo.position.set(SEAM_X + 2.35, LAMP_Y, s * (LAMP_Z + 0.18));
        car.add(halo);
      }
    }
    return car;
  }

  // Real numbers off photographed Units; the Recording does not show its own.
  const NUMBERS = [2302, 2321];

  return {
    lengthM: 2 * (MOTOR_M + TRAILER_M),
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = NUMBERS[index % NUMBERS.length], sign = trip ? signFor(trip.destination) : "ESP RESERV";       // as empty 2312 was photographed
      const lead = motorCar(String(number), index === 0 ? "head" : null, sign);
      const rear = motorCar(String(number + 50), index === count - 1 ? "tail" : null, sign);
      // Hang each car from the middle of its bogies, which is what the track steers.
      const car = (body: THREE.Group, centre: number, inner: number, turned = false) => {
        body.position.x = turned ? centre : -centre;
        body.rotation.y = turned ? Math.PI : 0;
        const behind = turned ? inner + centre : inner - centre;
        return { object: new THREE.Group().add(body), behind, pivot: bogieGapM / 2, lengthM: 2 * (centre - END_GAP) };
      };
      return [
        car(lead, MOTOR_MID, MOTOR_M),
        ...[1, 2].map((i) => car(toGroup(shared.trailer), TRAILER_M / 2, MOTOR_M + i * TRAILER_M)),
        car(rear, MOTOR_MID, MOTOR_M + 2 * TRAILER_M, true),
      ];
    },
  };
};
