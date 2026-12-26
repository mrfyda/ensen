// UNIT MODEL — CP UTE 3150, exterior: the Linha de Cascais three-car Unit (cab
// trailer, motor car, cab trailer), in metres.
//
// Sourced: lengths, bogie spacing, width, height, coupler and floor heights, as
// written on CP's own diagram (portugalferroviario.net, serie/393). Doors, windows
// and roof gear are SCALED off its elevation, which is not quite true to its own
// figures (±0.3 m). Colours and fittings are from Wikimedia Commons photos of 3162,
// 3155 and 3255.
//
// Car-local axes: x from the inner end towards the cab, y up from the rail head,
// z to the right of travel.

import * as THREE from "three";

import {
  acUnit, bogie, box, brushedTexture, canvasTexture, cpMark, equipment, flank, lerpTable, merge, noseLoft, pantograph, rod, roundRect, surface, toGroup,
} from "./shapes.ts";
import { perText, SMALL, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { Trip, UnitModel } from "../content/trains.ts";
import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

export const BODY_M = 19.0, UNIT_M = 59.34;
const GANGWAY_M = 0.53;                                       // between bodies, scaled
const NOSE_M = (UNIT_M - 3 * BODY_M - 2 * GANGWAY_M) / 2;      // body end to coupler face
const MID = BODY_M / 2;
const CONTACT_WIRE_M = 5.5;

// Heights of the horizontal breaks in the body side.
const SILL = 1.0, SOLE = 1.24, WAIST = 2.08, HEAD = 3.02, CANT = 3.3, ROOF_TOP = 3.85;
const GLASS_LOW = 2.14, GLASS_HIGH = 2.92;
const DOOR_HALF = 0.66, DOOR_SILL = 1.26, DOOR_TOP = 3.23;

type Car = "cab" | "motor";
// Measured from the inner end; the diagram gives them from the other.
const DOORS: Record<Car, number[]> = { cab: [2.26, 10.88, 17.04], motor: [2.27, 8.28, 16.76] };
/** Runs of glass between doors: [from, to, panes]. */
const GLAZING: Record<Car, [number, number, number][]> = {
  cab: [[0.32, 1.42, 1], [3.1, 10.04, 5], [11.72, 16.2, 3]],
  motor: [[0.32, 1.43, 1], [3.11, 7.44, 3], [9.12, 15.92, 5], [17.6, 18.68, 1]],
};
const CAB_WINDOW: Pair = [18.28, 18.7];

/** Half-width of the body at a height: 3.112 m over the waist, leaning in to a round roof. */
function halfWidth(y: number): number {
  if (y >= CANT) return 1.455 * Math.max(0, 1 - Math.min(1, (y - CANT) / (ROOF_TOP - CANT)) ** 2.3) ** (1 / 2.3);
  return lerpTable([[0.7, 1.42], [SILL, 1.5], [SOLE, 1.54], [WAIST, 1.556], [2.9, 1.52], [CANT, 1.455]], y);
}
const { onSide, rim } = flank(halfWidth);
const smooth = THREE.MathUtils.smoothstep;

// Fine corrugations below and above the windows, and over the roof.
const RIB_PITCH = 0.056;
const ribAt = (y: number) => 0.011 * Math.abs(Math.sin((Math.PI * y) / RIB_PITCH)) ** 0.7;

// The moulded front in side view: [y, metres ahead of the body].
const NOSE: Pair[] = [
  [1.2, 0.3], [1.3, 0.44], [1.75, 0.55], [1.94, 0.55], [2.03, 0.4], [2.85, 0.4], [3.2, 0.42], [3.55, 0.33], [3.74, 0.18], [ROOF_TOP, 0.02],
];
const NOSE_ROUNDNESS = 5.5, NOSE_LOW = 1.22;
const noseX = (y: number) => BODY_M + [-0.05, -0.025, 0, 0.025, 0.05].reduce((a, d) => a + lerpTable(NOSE, y + d), 0) / 5;
const LAMP_Y = 1.6, LAMP_Z = 0.98, TOP_LAMP_Y = 3.5;
const FACE_HALF = 1.4;                                          // the black window band, across

function noseSurfaceX(y: number, z: number): number {
  const k = (1 - Math.min(1, Math.abs(z) / halfWidth(y)) ** NOSE_ROUNDNESS) ** (1 / NOSE_ROUNDNESS);
  return BODY_M + (noseX(y) - BODY_M) * k;
}

/** Glass, lamps and coupler pocket are let into the moulding. */
function noseInset(y: number, z: number): number {
  const az = Math.abs(z);
  const face = Math.min(FACE_HALF - az, y - 2.03, 3.2 - y);
  const lamp = Math.min(0.25 - Math.abs(az - LAMP_Z), 0.11 - Math.abs(y - LAMP_Y));
  const pocket = Math.min(0.34 - az + (1.5 - y) * 0.2, 1.52 - y);
  return 0.035 * smooth(face, 0, 0.03) + 0.05 * smooth(lamp, 0, 0.03) + 0.12 * smooth(pocket, 0, 0.05);
}

type Layer = "colour" | "finish" | "glow";
const YELLOW = "#f0a80a";

const CELLS = 12;
/** As 3157, 3162 and their sisters 3255 and 3263 were photographed: "CSODRE-TODAS", "CASCAISTODAS" for all stations. */
export function signFor({ destination, everyStation }: Pick<Trip, "destination" | "everyStation">): string {
  const name = stationSign(destination, CELLS * 6 - 1, SMALL, { "Cais do Sodré": "CSODRE" });
  return (everyStation && [`${name}-TODAS`, `${name}TODAS`].find((text) => text.length <= CELLS)) || name;
}

/** The front, projected flat: x across as seen from ahead, in metres. */
function paintFront(ctx: CanvasRenderingContext2D, layer: Layer, number: string, sign: string) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / 3, 0, 0, height / (ROOF_TOP - NOSE_LOW), width / 2, 0);
  const Y = (y: number) => ROOF_TOP - y;
  // Finish: green is roughness and blue is metalness, as three.js samples them.
  const pick = (colour: string, finish: string) => (layer === "colour" ? colour : layer === "finish" ? finish : "#000");
  const PAINT = "rgb(0,105,0)", GLASS = "rgb(0,10,80)", MATT = "rgb(0,150,0)";
  const rect = (fill: string, x0: number, y0: number, x1: number, y1: number, r = 0) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x0, Y(y1), x1 - x0, y1 - y0, r);
    ctx.fill();
  };
  ctx.fillStyle = pick(YELLOW, PAINT);
  ctx.fillRect(-1.6, 0, 3.2, 3);
  rect(pick("#0c0d0e", MATT), -FACE_HALF, 2.03, FACE_HALF, 3.2, 0.05);
  for (const [a, b] of [[-1.33, -0.47], [-0.43, 0.43], [0.47, 1.33]]) {
    rect(pick("#1c242a", GLASS), a, 2.08, b, 2.77, 0.05);
    rect(pick("#3d474e", GLASS), a + 0.02, 2.5, b - 0.02, 2.75, 0.04);
  }
  for (const s of [-1, 1]) rect(pick("#17130f", GLASS), s * LAMP_Z - 0.23, LAMP_Y - 0.09, s * LAMP_Z + 0.23, LAMP_Y + 0.09, 0.04);
  ctx.fillStyle = pick("#2a2622", GLASS);
  ctx.beginPath();
  ctx.moveTo(-0.27, Y(3.4)); ctx.lineTo(0.27, Y(3.4)); ctx.lineTo(0.2, Y(3.6)); ctx.lineTo(-0.2, Y(3.6));
  ctx.fill();
  rect(pick("#c98a08", PAINT), -0.33, NOSE_LOW, 0.33, 1.5, 0.02);
  rect(pick("#050505", GLASS), -0.55, 2.87, 0.5, 3.1, 0.02);
  if (layer !== "finish") {
    // Each letter in a cell of its own, whose ground is a little lighter than the gaps.
    [...sign.padEnd(CELLS)].forEach((letter, i) => {
      const x = -0.025 + (i - (CELLS - 1) / 2) * 0.0855;
      ctx.fillStyle = "#101a0a"; ctx.fillRect(x - 0.034, Y(3.056), 0.068, 0.142);
      ctx.fillStyle = "#cfe33a"; writeDots(ctx, letter, SMALL, x, Y(2.985), [0.0127, 0.019], 1);
    });
  }
  if (layer !== "colour") return;
  cpMark(ctx, -1.0, Y(2.99), 0.46);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#f4f4f2";
  ctx.font = "700 0.23px Helvetica, Arial, sans-serif";
  ctx.fillText(number, 0.98, Y(2.98));
}

/** Where a car gets dirty, painted in metres from the sill to the roof. These carry decades of it. */
function paintSoiling(ctx: CanvasRenderingContext2D, car: Car) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "rgb(46,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / BODY_M, 0, 0, height / (ROOF_TOP - SILL), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_TOP - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, BODY_M, SILL, 1.6, 0.5);
  fade(0, BODY_M, ROOF_TOP, 3.05, 0.62);
  fade(0, BODY_M, WAIST, 1.7, 0.14);
  for (let i = 0; i < 240; i++) fade(rnd(0, BODY_M), rnd(0.01, 0.06), 3.6, rnd(3.02, 3.3), rnd(0.08, 0.3));
  for (let i = 0; i < 150; i++) fade(rnd(0, BODY_M), rnd(0.01, 0.05), WAIST, rnd(1.3, 1.9), rnd(0.06, 0.26));
  for (const d of DOORS[car]) {
    for (const s of [-1, 1]) fade(d + s * (DOOR_HALF + 0.1) - 0.05, 0.1, 3.5, 1.4, 0.3);
    fade(d - DOOR_HALF, DOOR_HALF * 2, DOOR_SILL, 1.6, 0.32);
  }
  for (const b of [MID - 6.25, MID + 6.25]) for (let i = 0; i < 24; i++) fade(b + rnd(-1.8, 1.8), rnd(0.05, 0.4), SILL, rnd(1.2, 1.7), rnd(0.08, 0.28));
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (y > SILL) return 0.74 + 0.26 * smooth(y, SILL, 1.6);
  return (0.22 + 0.78 * Math.min(1, Math.abs(z) / 1.2) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

export default (P: TrainProfile): UnitModel => {
  if (!P.bogie || !P.spec.gaugeMm) throw new Error(`${P.id}: this Unit model reads bogie and spec.gaugeMm, which the profile does not carry`);
  const { bogieGapM } = P.bogie, gaugeM = P.spec.gaugeMm / 1000;

  const brushed = brushedTexture();
  brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  brushed.repeat.set(0.5, 0.5);
  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const shaded = { vertexColors: true };
  const soiling = (car: Car) => ({ soiling: canvasTexture(4096, 512, (c) => paintSoiling(c, car), false), lengthM: BODY_M, low: SILL, high: ROOF_TOP });
  const dirtOn = { cab: soiling("cab"), motor: soiling("motor") };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4d443a) =>
    weather(m, { ...dirtOn.motor, grime, dust, wave, dirt });
  const stainless = (car: Car, color: number, roughness: number, grime: number, wave: number) => weather(
    new THREE.MeshPhysicalMaterial({ color, roughness, metalness: 0.95, anisotropy: 0.5, vertexColors: true, map: brushed, roughnessMap: brushed }),
    { ...dirtOn[car], grime, dust: 0.5, wave, dirt: 0x574a3c });
  const lit = (color: number) => new THREE.MeshBasicMaterial({ color });
  const M = {
    steel: { cab: stainless("cab", 0xa9aaa8, 0.36, 1.05, 0.03), motor: stainless("motor", 0xa9aaa8, 0.36, 1.05, 0.03) },
    door: { cab: stainless("cab", 0xa19d95, 0.34, 0.9, 0.05), motor: stainless("motor", 0xa19d95, 0.32, 0.8, 0.05) },
    frame: worn(standard(0x99958c, 0.42, 0.85, { side: THREE.DoubleSide }), 0.75, 0.4),
    rubber: standard(0x121315, 0.85, 0, { side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x030405, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.86, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    yellow: worn(standard(0xe9a20c, 0.5), 0.35, 0.3),
    line: worn(standard(0x23407c, 0.55), 0.5, 0.3),
    pinstripe: worn(standard(0xd9a11c, 0.55), 0.5, 0.3),
    roof: worn(standard(0x77716a, 0.75, 0.35, shaded), 0.55, 0.8, 0.03, 0x3a322a),
    pod: worn(standard(0x9b958a, 0.6, 0.35), 0.6, 0.6, 0.04, 0x463c31),
    skirt: worn(standard(0x17181a, 0.7, 0, { side: THREE.DoubleSide }), 0.7, 0.5),
    under: worn(standard(0x34302c, 0.85, 0.25, shaded), 0.85, 0.6, 0, 0x3d342b),
    wheel: worn(standard(0x5d5854, 0.45, 0.85, shaded), 0.6, 0.4, 0, 0x3a2d24),
    dark: standard(0x111213, 0.95),
    pads: worn(standard(0xb9b5aa, 0.7), 0.7, 0.4),
    insulator: standard(0x54281c, 0.28),
    pan: standard(0x3a3c3e, 0.5, 0.6),
    // The saloon is lit by its own tubes, not by the sun.
    wall: lit(0x8d8878), ceiling: lit(0x8f8a7c), floor: lit(0x4e5556), seat: standard(0x2f4a49, 0.95, 0, { emissive: 0x2c4746, emissiveIntensity: 0.5 }),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0c0).multiplyScalar(2.2) }),
  };
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
  const into = (parts: Parts): Put => (m, ...g) => add(parts, m, ...g);

  /** A run of side panel between two heights, corrugated or plain. */
  const panel = (parts: Parts, m: THREE.Material, side: Side, x0: number, x1: number, y0: number, y1: number, ribs = false, proud = 0) =>
    add(parts, m, surface(ribs ? Math.max(2, Math.round((y1 - y0) / (RIB_PITCH / 6))) + 1 : 3, 2, (r, c) => {
      const rows = ribs ? Math.max(2, Math.round((y1 - y0) / (RIB_PITCH / 6))) : 2, y = y0 + (y1 - y0) * (r / rows), x = c ? x1 : x0;
      return [x, y, side * (halfWidth(y) + (ribs ? ribAt(y) : 0) + proud), x, y];
    }, side < 0));

  function glaze(parts: Parts, side: Side, x0: number, x1: number, y0: number, y1: number, r: number, base = 0) {
    const hole = roundRect(x0, y0, x1, y1, r), outer = roundRect(x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.03, r + 0.03), trim = outer.clone();
    trim.holes.push(hole);
    add(parts, M.rubber, onSide(trim, side, base + 0.008), rim(hole, side, base + 0.008, base - 0.03));
    add(parts, M.glass, onSide(hole, side, base - 0.02));
    return hole;
  }

  function bodySide(parts: Parts, car: Car, side: Side) {
    const steel = M.steel[car], doors = DOORS[car];
    const gaps = [0, ...doors.flatMap((d) => [d - DOOR_HALF - 0.1, d + DOOR_HALF + 0.1]), BODY_M];
    for (let i = 0; i < gaps.length; i += 2) {
      const [a, b] = [gaps[i], gaps[i + 1]], cabEnd = car === "cab" && b === BODY_M;
      panel(parts, steel, side, a, b, SOLE, WAIST, true);
      panel(parts, steel, side, a, b, HEAD, CANT, true);
      const wall = roundRect(a, WAIST, b, HEAD, 0.001);
      for (const [x0, x1, panes] of GLAZING[car]) {
        if (x0 < a || x1 > b) continue;
        wall.holes.push(glaze(parts, side, x0, x1, GLASS_LOW, GLASS_HIGH, 0.05));
        for (let p = 1; p < panes; p++) {
          const x = x0 + ((x1 - x0) * p) / panes;
          add(parts, M.rubber, onSide(roundRect(x - 0.02, GLASS_LOW, x + 0.02, GLASS_HIGH, 0.001), side, -0.012));
        }
        if (panes < 2) continue;
        // One pane in each run has an opening hopper.
        const hx = panes === 5 ? x0 + ((x1 - x0) * 4.5) / 5 : x0 + (x1 - x0) / 6, hopper = roundRect(hx - 0.28, 2.66, hx + 0.28, 2.85, 0.02);
        hopper.holes.push(roundRect(hx - 0.24, 2.695, hx + 0.24, 2.815, 0.01));
        add(parts, M.frame, onSide(hopper, side, -0.008));
      }
      if (cabEnd) wall.holes.push(glaze(parts, side, ...CAB_WINDOW, 2.12, 2.9, 0.08));
      add(parts, cabEnd ? M.yellow : steel, onSide(wall, side, 0));
      // Blue line above and below the glass, with a thin yellow one beside it.
      for (const [y, t] of [[HEAD - 0.045, 1], [WAIST + 0.005, -1]]) {
        panel(parts, M.line, side, a, b, y, y + 0.04, false, 0.004);
        panel(parts, M.pinstripe, side, a, b, y - t * 0.018 + (t < 0 ? 0.04 : 0), y - t * 0.018 + (t < 0 ? 0.04 : 0) + 0.012, false, 0.004);
      }
      add(parts, M.frame, surface(2, 2, (r, c) => { const y = HEAD + r * 0.03; return [c ? b : a, y, side * (halfWidth(y) + 0.022), 0, 0]; }, side < 0));
    }

    for (const d of doors) {
      // Arched steel surround, reveal, then two leaves meeting on a wide black seal.
      const arch = (x0: number, x1: number, y0: number, y1: number, r: number) => new THREE.Shape().moveTo(x0, y0).lineTo(x1, y0).lineTo(x1, WAIST).lineTo(x1, y1 - r)
        .absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false).lineTo(x0 + r, y1).absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false).lineTo(x0, WAIST).lineTo(x0, y0);
      const opening = arch(d - DOOR_HALF, d + DOOR_HALF, DOOR_SILL, DOOR_TOP, 0.14);
      const frame = arch(d - DOOR_HALF - 0.1, d + DOOR_HALF + 0.1, SOLE - 0.02, DOOR_TOP + 0.09, 0.22);
      frame.holes.push(opening);
      add(parts, M.frame, onSide(frame, side, 0.03), rim(opening, side, 0.03, -0.07), rim(frame, side, 0.03, -0.01));
      panel(parts, steel, side, d - DOOR_HALF - 0.1, d + DOOR_HALF + 0.1, HEAD + 0.2, CANT, true, -0.004);
      for (const s of [-1, 1]) {
        const a = s < 0 ? d - DOOR_HALF : d + 0.035, b = s < 0 ? d - 0.035 : d + DOOR_HALF;
        const low = roundRect(a, DOOR_SILL, b, WAIST, 0.001), high = roundRect(a, WAIST, b, DOOR_TOP, 0.001);
        high.holes.push(glaze(parts, side, a + 0.14, b - 0.12, 2.14, 2.9, 0.13, -0.055));
        add(parts, M.door[car], onSide(low, side, -0.055), onSide(high, side, -0.055));
      }
      add(parts, M.rubber, onSide(roundRect(d - 0.035, DOOR_SILL, d + 0.035, WAIST, 0.001), side, -0.05), onSide(roundRect(d - 0.035, WAIST, d + 0.035, DOOR_TOP, 0.001), side, -0.05));
      const y = 3.44, z = side * halfWidth(y);
      add(parts, M.dark, box(d - 0.06, d + 0.06, y - 0.06, y + 0.08, z - side * 0.05, z + side * 0.06));
      add(parts, M.frame, box(d - 0.09, d + 0.09, y + 0.08, y + 0.1, z - side * 0.08, z + side * 0.09));
    }

    // Plain sill plates between and outside the bogies, their ends cut on a slant.
    const [b0, b1] = [MID - bogieGapM / 2, MID + bogieGapM / 2];
    for (const [x0, x1, cut0, cut1] of [[0.02, b0 - 1.5, 0, 0.35], [b0 + 1.55, b1 - 1.55, 0.35, 0.35], ...(car === "motor" ? [[b1 + 1.5, BODY_M - 0.02, 0.35, 0]] : [])]) {
      add(parts, steel, onSide(new THREE.Shape([[x0 + cut0, SILL], [x1 - cut1, SILL], [x1, SOLE], [x0, SOLE]].map(([x, y]) => new THREE.Vector2(x, y))), side, 0.004));
    }

    add(parts, M.roof, surface(150, 2, (r, c) => {
      const y = CANT + (ROOF_TOP - CANT) * Math.sin((Math.PI / 2) * (r / 149)), x = c ? BODY_M : 0;
      // The corrugations fade out where the roof levels off.
      return [x, y, side * (halfWidth(y) + ribAt(CANT + (r / 149) * 1.3) * (r < 146 ? 1 : 0)), x, y];
    }, side < 0));

    // A destination box high on each side, at the inner end.
    const at = car === "cab" ? 0.5 : 18.0;
    add(parts, M.pod, box(at, at + 0.95, 3.5, 3.76, side * 0.95, side * 1.28));
    add(parts, M.dark, box(at + 0.06, at + 0.89, 3.56, 3.7, side * 1.28, side * 1.288));
  }

  function saloon(parts: Parts, car: Car) {
    const x0 = 0.12, x1 = car === "cab" ? 17.95 : BODY_M - 0.12, HALF = 1.36;
    for (const side of [1, -1] as const) {
      // Faces inwards, so the near wall drops out of its own window.
      const wall = (a: number, b: number, y0: number, y1: number) => add(parts, M.wall, surface(2, 2, (r, c) => [c ? b : a, r ? y1 : y0, side * HALF, 0, 0], side > 0));
      wall(x0, x1, 1.3, GLASS_LOW); wall(x0, x1, GLASS_HIGH, 3.35);
      add(parts, M.tubes, box(x0, x1, 3.27, 3.32, side * 0.5, side * 0.6));
    }
    add(parts, M.ceiling, box(x0, x1, 3.35, 3.38, -HALF, HALF), box(x0 - 0.03, x0, 1.3, 3.35, -HALF, HALF), box(x1, x1 + 0.03, 1.3, 3.35, -HALF, HALF));
    add(parts, M.floor, box(x0, x1, 1.26, 1.3, -HALF, HALF));
    for (const [a, b, panes] of GLAZING[car]) {
      if (panes < 2) continue;
      for (let x = a + 0.1; x < b - 0.5; x += 0.81) for (const z of [-1.1, -0.62, 0.62, 1.1]) {
        add(parts, M.seat, box(x, x + 0.09, 1.65, 2.42, z - 0.21, z + 0.21), box(x, x + 0.45, 1.6, 1.71, z - 0.21, z + 0.21));
      }
    }
  }

  function carBody(car: Car): Parts {
    const parts: Parts = new Map(), put = into(parts);
    bodySide(parts, car, 1);
    bodySide(parts, car, -1);
    saloon(parts, car);
    for (const x of car === "cab" ? [0] : [0, BODY_M]) {
      const out = x ? 1 : -1;
      add(parts, M.frame, surface(24, 2, (r, c) => { const y = SOLE + (ROOF_TOP - 0.005 - SOLE) * (r / 23); return [x, y, (c ? 1 : -1) * halfWidth(y), 0, 0]; }));
      for (let i = 0; i < 6; i++) add(parts, M.rubber, box(x + out * (0.02 + i * 0.043) - 0.013, x + out * (0.02 + i * 0.043) + 0.013, 1.15, 3.35, -0.62 + (i % 2) * 0.04, 0.62 - (i % 2) * 0.04));
    }
    for (const at of [MID - bogieGapM / 2, MID + bogieGapM / 2]) bogie(put, M, { centre: at, axleGapM: car === "motor" ? 2.8 : 2.5, gaugeM, wheelR: car === "motor" ? 0.525 : 0.475 });
    add(parts, M.under, box(0.05, BODY_M - 0.05, 1.02, SOLE, -1.44, 1.44));
    equipment(put, M, MID - 3.7, MID - 0.4, 0.45, 1.24);
    equipment(put, M, MID + 0.2, MID + 3.4, car === "motor" ? 0.4 : 0.62, 1.2);
    return parts;
  }

  function cabCar(): Built {
    const parts = carBody("cab"), put = into(parts);
    // Black skirt: a shallow vee ahead, sweeping up to the sole along each side.
    add(parts, M.skirt, noseLoft({
      low: 0.72, high: 1.24, rows: 24, cols: 121, roundness: 3.6, back: () => BODY_M - 0.02,
      front: (y) => BODY_M + 0.26 + Math.min(0.2, (y - 0.72) * 0.5), half: (y) => 1.28 + Math.min(0.24, (y - 0.72) * 0.6),
      inset: (y, z) => 0.2 * smooth(0.36 - Math.abs(z), 0, 0.04) * smooth(y, 0.8, 0.86), v: () => 0,
    }));
    for (const side of [1, -1] as const) {
      add(parts, M.skirt, onSide(new THREE.Shape([[BODY_M, 0.74], [BODY_M, SOLE], [BODY_M - 1.35, SOLE], [BODY_M - 0.55, 0.78]].map(([x, y]) => new THREE.Vector2(x, y))), side, 0.004));
      // Mirror pod beside the cab window, and the antenna.
      const z = side * halfWidth(2.6);
      add(parts, M.pan, box(18.72, 18.98, 2.36, 2.86, z + side * 0.02, z + side * 0.17));
      add(parts, M.frame, rod([18.12, 1.5, z + side * 0.05], [18.12, 2.3, z + side * 0.05], 0.014));
    }
    const face = BODY_M + NOSE_M;
    add(parts, M.pan, box(BODY_M + 0.1, face - 0.02, 0.96, 1.12, -0.13, 0.13), box(face - 0.1, face, 0.9, 1.18, -0.2, 0.2), box(BODY_M + 0.3, face - 0.04, 1.2, 1.24, -0.4, 0.4),
      rod([face - 0.01, 1.04, -0.08], [face + 0.02, 1.04, -0.08], 0.07, 20),
      rod([BODY_M + 0.45, 0.92, 0.12], [BODY_M + 0.42, 0.55, 0.16], 0.022), rod([BODY_M + 0.45, 0.92, -0.12], [BODY_M + 0.5, 0.6, -0.3], 0.022));
    for (const s of [-1, 1]) add(parts, M.pads, box(BODY_M + 0.42, BODY_M + 0.56, 0.93, 1.2, s * 0.24, s * 0.36));
    for (const z of [-0.95, 0, 0.95]) {
      const p = (y: number, at: number): Vec => [noseSurfaceX(y, at) - 0.012, y, at];
      add(parts, M.dark, rod(p(2.76, z + 0.16), p(2.34, z - 0.12), 0.01), rod(p(2.5, z - 0.16), p(2.22, z - 0.05), 0.008));
    }
    acUnit(put, M, BODY_M - 1.95, BODY_M - 0.1, 4.2, 0.78, 0.2, 3.72);
    acUnit(put, M, BODY_M - 9.3, BODY_M - 5.7, 4.377, 0.88, 0.16, 3.74);
    add(parts, M.pod, box(1.6, BODY_M - 9.6, 3.72, 3.95, -0.34, 0.34));
    add(parts, M.dark, rod([BODY_M - 0.05, 3.7, 0.72], [BODY_M - 0.05, 3.86, 0.72], 0.07, 12, 0.04), rod([BODY_M - 0.05, 3.86, 0.72], [BODY_M - 0.05, 4.2, 0.72], 0.02, 8, 0.012));
    return merge(parts, occlusion);
  }

  function motorCar(): Built {
    const parts = carBody("motor"), put = into(parts);
    // Braking resistors in an open grid, air conditioning, then the pantograph.
    add(parts, M.pod, box(1.46, 5.17, 3.76, 3.86, -0.85, 0.85), box(1.46, 5.17, 4.24, 4.3, -0.8, 0.8));
    for (let x = 1.5; x < 5.15; x += 0.115) add(parts, M.dark, box(x, x + 0.05, 3.86, 4.24, -0.78, 0.78));
    acUnit(put, M, 6.0, 9.7, 4.377, 0.88, 0.16, 3.74);
    add(parts, M.pod, box(10.1, 13.6, 3.72, 3.93, -0.34, 0.34));
    pantograph(put, M, 15.6, CONTACT_WIRE_M, 3.8);
    return merge(parts, occlusion);
  }

  const mask = noseLoft({
    low: NOSE_LOW, high: ROOF_TOP, rows: 170, cols: 201, roundness: NOSE_ROUNDNESS,
    back: () => BODY_M - 0.12, front: noseX, half: (y) => halfWidth(y) + 0.014, inset: noseInset, v: (y) => (y - NOSE_LOW) / (ROOF_TOP - NOSE_LOW),
  });
  const shared = { cab: cabCar(), motor: motorCar() };

  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const LENS = { white: glowing(0xfff4e2, 4), top: glowing(0xffdf9e, 3), red: glowing(0xff1e10, 2.2), offWhite: standard(0x9aa1a6, 0.12, 0.5), offRed: standard(0x4a1214, 0.15) };
  const halo = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,244,222,0.9)"); g.addColorStop(0.18, "rgba(255,232,196,0.3)"); g.addColorStop(1, "rgba(255,220,170,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const front = (l: Layer, size: number, number = "", sign = "") => canvasTexture(size, size, (c) => paintFront(c, l, number, sign), l !== "finish");
  const finish = front("finish", 1024), glow = perText((sign) => front("glow", 2048, "", sign));

  function cab(number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const car = toGroup(shared.cab), sign = state ? says : "";
    const face = new THREE.Mesh(mask, worn(new THREE.MeshPhysicalMaterial({
      map: front("colour", 2048, number, sign), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1,
      emissive: 0xffffff, emissiveMap: glow(sign), emissiveIntensity: state === "head" ? 1.5 : 0,
    }), 0.3, 0.3, 0.02));
    face.castShadow = face.receiveShadow = true;
    car.add(face);
    const disc = (y: number, z: number, r: number, m: THREE.Material) => {
      const it = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateY(Math.PI / 2), m);
      it.position.set(noseSurfaceX(y, z) - 0.035, y, z);
      car.add(it);
    };
    for (const s of [-1, 1]) {
      disc(LAMP_Y, s * (LAMP_Z - 0.11), 0.075, state === "head" ? LENS.white : LENS.offWhite);
      disc(LAMP_Y, s * (LAMP_Z + 0.11), 0.075, state === "tail" ? LENS.red : LENS.offRed);
      const top = new THREE.Mesh(new THREE.CircleGeometry(0.07, 28).rotateY(Math.PI / 2), state === "head" ? LENS.top : LENS.offWhite);
      top.position.set(noseSurfaceX(TOP_LAMP_Y, 0) + 0.012, TOP_LAMP_Y, s * 0.095);
      top.rotation.z = 0.45;
      car.add(top);
      if (state === "head") {
        const g = new THREE.Sprite(halo);
        g.scale.setScalar(0.9);
        g.position.set(BODY_M + 0.72, LAMP_Y, s * (LAMP_Z - 0.11));
        car.add(g);
      }
    }
    return car;
  }

  // Photographed together at Belém in 2022.
  const NUMBERS = [3162, 3151];
  return {
    lengthM: UNIT_M,
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = String(NUMBERS[index % NUMBERS.length]), sign = signFor(trip ?? { destination: "Cascais", everyStation: true });
      // Hang each car from the middle of its bogies, which is what the track steers.
      const hang = (body: THREE.Group, n: number, turned: boolean) => {
        body.position.x = turned ? MID : -MID;
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind: NOSE_M + MID + n * (BODY_M + GANGWAY_M), pivot: bogieGapM / 2, lengthM: n === 1 ? BODY_M : BODY_M + 0.5, centreM: 0.25 * (1 - n) };
      };
      return [
        hang(cab(number, index === 0 ? "head" : null, sign), 0, false),
        hang(toGroup(shared.motor), 1, false),
        hang(cab(number, index === count - 1 ? "tail" : null, sign), 2, true),
      ];
    },
  };
};
