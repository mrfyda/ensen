// UNIT MODEL — CP UTE 2240, exterior, as modelled in Blender: blender/cp-ute-2240/ makes the
// shapes, with their sources; here they get their materials, their lettering and their lamps.
//
// Lettering and wear are drawn after photographs of 2250, 2253, 2286 and 2288 on Wikimedia Commons,
// and the lamps by its doors are lit as on one of 2279.

import * as THREE from "three";

import { checkDigit, looseOf, meshOf, onSheet, within } from "./blender-unit.ts";
import { cpRibbon } from "./cp-logo.ts";
import { BODY_M, UNIT_M } from "./cp-ute-2240.ts";
import { doorLamps } from "./doors.ts";
import { loadShapes, painted } from "./gltf.ts";
import { join } from "./joining.ts";
import { burning } from "./lamps.ts";
import { fillText, measureText } from "./lettering.ts";
import { COATED, litSaloon } from "./saloon.ts";
import { canvasTexture } from "./shapes.ts";
import { perText, SMALL, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { UnitModel } from "../content/trains.ts";
import type { At } from "./blender-unit.ts";

const FILE = "assets/models/cp-ute-2240.glbz";
/** From how far off the middle of a car its lighter form will do (m): there its ribs are too narrow to be seen. */
const AFAR_M = 34;
const RIB_M = 0.0378;
const LOW_M = 0.62, ROOF_M = 3.87, CONTACT_WIRE_M = 5.5;
const COUPLER_M = 0.52 + 0.276, GANGWAY_M = 0.53;               // body end to coupler face, and between bodies
const BOGIE_GAP_M = 16.82;

type Car = "cab" | "motor";
/** From the inner end to the middle of the car's bogies. */
const MID: Record<Car, number> = { cab: 2.97 + BOGIE_GAP_M / 2, motor: BODY_M.motor / 2 };
/** How far a door goes along the side (m): ASSUMED. It goes towards the inner end, as 2279 shows. */
const LEAF_M = 1.16;

/** Where each piece of lettering is on its sheet; the three cars of a Unit have a number each. */
const SHEET = { wide: 1792, high: 1080 };
const MARKS = {
  number: [0, 0, 672, 280], logo: [688, 0, 400, 251], door: [0, 290, 640, 339],
  uic0: [650, 300, 880, 124], uic1: [650, 430, 880, 124], uic2: [650, 560, 880, 124], air: [650, 690, 580, 140], signs: [1600, 0, 175, 606],
  "steel-right": [0, 838, 740, 236], "steel-left": [746, 838, 740, 236], plate: [1494, 838, 294, 188], hood: [1104, 0, 480, 170], box0: [1104, 176, 72, 144], box1: [1182, 176, 72, 144],
} satisfies Record<string, At>;
const INK = "#232222";

/** The numbers of a Unit's cars, front to back: 90 94 5 002253-0 on 2253, 90 94 5 882288-1 on 2288, and 90 94 9 172286-6 on the motor car of 2286. */
export function uicNumbers(unit: string): string[][] {
  return [["5", "00"], ["9", "17"], ["5", "88"]].map(([kind, end]) => [`90 94 ${kind} `, `${end}${unit}`, `-${checkDigit(`9094${kind}${end}${unit}`)}`]);
}

function paintMarks(ctx: CanvasRenderingContext2D, number: string): void {
  ctx.fillStyle = INK;
  ctx.textBaseline = "middle";
  within(ctx, MARKS.logo, 0.438, () => cpRibbon(ctx, 0.012, 0.030, 0.414));
  within(ctx, MARKS.door, 0.66, () => cpRibbon(ctx, 0.008, 0.010, 0.644));
  within(ctx, MARKS.number, 0.445, () => {
    ctx.textAlign = "center";
    fillText(ctx, "700 0.19px Helvetica, Arial, sans-serif", number, 0.2225, 0.1006, 0.43);
  });
  ctx.textAlign = "left";
  uicNumbers(number).forEach(([before, own, check], i) => within(ctx, MARKS[`uic${i}` as "uic0"], 0.88, () => {
    const font = "500 0.09px Helvetica, Arial, sans-serif";
    const [a, b, c] = [before, own, check].map((t) => measureText(ctx, font, t).width), left = 0.44 - (a + b + c) / 2;
    fillText(ctx, font, before, left, 0.063); fillText(ctx, font, own, left + a, 0.063); fillText(ctx, font, check, left + a + b, 0.063);
    ctx.fillRect(left + a, 0.104, b, 0.006);
  }));
  // The sun and the flake of snow, and three lines on it in three tongues.
  within(ctx, MARKS.air, 0.58, () => {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.007;
    const line = (x0: number, y0: number, x1: number, y1: number) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
    ctx.beginPath(); ctx.arc(0.075, 0.07, 0.026, 0, 7); ctx.stroke();
    for (let i = 0; i < 12; i++) { const [x, y] = [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]; line(0.075 + x * 0.036, 0.07 + y * 0.036, 0.075 + x * 0.058, 0.07 + y * 0.058); }
    line(0.150, 0.012, 0.150, 0.128);
    for (let i = 0; i < 6; i++) {
      const at = (r: number, off = 0) => [0.225 + Math.cos(i * Math.PI / 3 + Math.PI / 6 + off) * r, 0.07 + Math.sin(i * Math.PI / 3 + Math.PI / 6 + off) * r] as const;
      line(0.225, 0.07, ...at(0.058));
      for (const off of [-0.38, 0.38]) line(...at(0.034), ...at(0.052, off));
    }
    ["Veículo Climatizado", "Véhicule Climatisé", "Air-Conditioned Vehicle"].forEach((t, i) => { fillText(ctx, "500 0.02px Helvetica, Arial, sans-serif", t, 0.31, 0.028 + i * 0.042); if (i) ctx.fillRect(0.31, 0.007 + i * 0.042, 0.25, 0.0025); });
  });
  for (const side of ["right", "left"] as const) within(ctx, MARKS[`steel-${side}`], STEEL_M, () => paintSteel(ctx));
  within(ctx, MARKS.plate, 0.458, () => paintWorn(ctx, 0.458, 0.292, 1, "rgba(196,190,174,0.8)"));
  within(ctx, MARKS.hood, 0.85, () => paintWorn(ctx, 0.85, 0.3, 0.15, "rgba(150,104,84,0.85)"));
  for (const box of ["box0", "box1"] as const) within(ctx, MARKS[box], 0.111, () => paintWorn(ctx, 0.111, 0.222, 0.3, "rgba(190,188,180,0.85)"));
  // What may be brought in here: a wheelchair, a pram and a bicycle.
  within(ctx, MARKS.signs, 0.2167, () => {
    ctx.fillStyle = ctx.strokeStyle = "#e9e8e3";
    ctx.lineCap = ctx.lineJoin = "round";
    const path = (wide: number, ...pts: number[][]) => { ctx.lineWidth = wide; ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.stroke(); };
    const ring = (x: number, y: number, r: number, wide: number, from = 0, to = 7) => { ctx.lineWidth = wide; ctx.beginPath(); ctx.arc(x, y, r, from, to); ctx.stroke(); };
    ctx.beginPath(); ctx.arc(0.088, 0.022, 0.015, 0, 7); ctx.fill();
    path(0.017, [0.090, 0.050], [0.093, 0.105], [0.137, 0.105], [0.156, 0.152], [0.172, 0.147]);
    path(0.011, [0.094, 0.076], [0.130, 0.076]);
    ring(0.093, 0.132, 0.045, 0.012, 0.35, 4.25);
    ctx.beginPath(); ctx.moveTo(0.055, 0.345); ctx.lineTo(0.150, 0.345); ctx.quadraticCurveTo(0.155, 0.385, 0.128, 0.398); ctx.lineTo(0.080, 0.398); ctx.quadraticCurveTo(0.052, 0.385, 0.055, 0.345); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0.055, 0.338); ctx.lineTo(0.112, 0.338); ctx.lineTo(0.090, 0.283); ctx.quadraticCurveTo(0.055, 0.300, 0.055, 0.338); ctx.fill();
    path(0.009, [0.150, 0.345], [0.170, 0.306], [0.184, 0.306]);
    ring(0.076, 0.424, 0.013, 0.009); ring(0.130, 0.424, 0.013, 0.009);
    ring(0.058, 0.655, 0.036, 0.010); ring(0.160, 0.655, 0.036, 0.010);
    path(0.010, [0.058, 0.655], [0.086, 0.595], [0.138, 0.595], [0.104, 0.655], [0.058, 0.655]);
    path(0.010, [0.104, 0.655], [0.078, 0.578]); path(0.010, [0.160, 0.655], [0.130, 0.568], [0.146, 0.564]); path(0.012, [0.066, 0.576], [0.092, 0.576]);
  });
}

/** The bare steel under the front, from its middle out to the corner and from its foot up: metres along it, near enough. */
const STEEL_M = 1.76, STEEL_Y = [0.682, 1.243];
const alongSteel = (x: number, _: number, z: number) => Math.abs(z) - x;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** A soft spot so wide and high (m, from its middle), its colour as "r,g,b". */
function blot(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, colour: string, strength: number, turn = 0): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(w, h);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(${colour},${strength})`); g.addColorStop(0.6, `rgba(${colour},${strength * 0.55})`); g.addColorStop(1, `rgba(${colour},0)`);
  ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

/** As on 2286: ground by hand between the four discs its bolts are under, knocked and stained all over, and brown where it turns under. */
function paintSteel(ctx: CanvasRenderingContext2D): void {
  const Y = (y: number) => STEEL_Y[1] - y, high = Y(STEEL_Y[0]), tint = (v: number, a: number, brown = 0) => `rgba(${v},${v - brown * 0.4},${v - brown},${a})`;
  /** How far along it a place is that is so far from the middle. */
  const X = (z: number) => z - 0.3 + 0.18 * (z / 1.36) ** 2.6;
  const stroke = (wide: number, colour: string, x: number, y: number, dx: number, dy: number) => { ctx.lineWidth = wide; ctx.strokeStyle = colour; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + dx / 2 + rnd(-0.01, 0.01), y + dy / 2 + rnd(-0.006, 0.006), x + dx, y + dy); ctx.stroke(); };
  const ring = (r: number, wide: number, colour: string, x: number, y: number, to = 7) => { ctx.lineWidth = wide; ctx.strokeStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0.4, to); ctx.stroke(); };
  const dot = (r: number, colour: string, x: number, y: number) => { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  ctx.lineCap = "round";
  ctx.fillStyle = tint(178, 0.28); ctx.fillRect(0, 0, STEEL_M, high);
  for (let i = 0; i < 130; i++) { const v = rnd(70, 215); blot(ctx, rnd(0, STEEL_M), rnd(0, high), rnd(0.03, 0.2), rnd(0.02, 0.09), `${v},${v - 4},${v - 10}`, rnd(0.05, 0.2), rnd(-0.3, 0.3)); }
  const under = ctx.createLinearGradient(0, Y(0.90), 0, high);
  under.addColorStop(0, tint(84, 0, 26)); under.addColorStop(0.25, tint(84, 0.34, 26)); under.addColorStop(1, tint(58, 0.62, 22));
  ctx.fillStyle = under; ctx.fillRect(0, Y(0.90), STEEL_M, high);
  for (let i = 0; i < 520; i++) { const long = rnd(0.03, 0.13), dark = Math.random() < 0.7; stroke(rnd(0.002, 0.007), tint(dark ? rnd(56, 96) : rnd(180, 220), rnd(0.12, 0.4), 12), rnd(X(0.76), X(1.31) - long), rnd(Y(1.18), Y(0.82)), long, rnd(-0.004, 0.004)); }
  for (const [z, y] of [[0.86, 1.10], [1.22, 1.12], [0.93, 0.87], [1.18, 0.86]]) {
    blot(ctx, X(z), Y(y), 0.075, 0.06, "58,52,44", rnd(0.25, 0.5));
    ring(0.046, 0.004, tint(52, 0.6, 10), X(z), Y(y)); ring(0.049, 0.003, tint(215, 0.4), X(z), Y(y) + 0.003, 2.6);
  }
  // The end of a sheet beside the coupler, small holes, and what runs down from the rivets.
  stroke(0.004, tint(60, 0.5), X(0.56), 0, 0, 0.36); stroke(0.005, tint(222, 0.45), X(0.56) + 0.006, 0, 0, 0.36);
  for (const [z, y] of [[0.52, 1.18], [0.52, 1.02], [0.52, 0.90], [0.64, 1.17], [1.33, 0.90], [1.33, 1.16], [0.70, 0.90], [1.0, 1.185]]) dot(0.005, tint(34, 0.85), X(z), Y(y));
  for (let i = 0; i < 46; i++) stroke(rnd(0.002, 0.012), tint(rnd(60, 96), rnd(0.05, 0.2), 30), rnd(0, STEEL_M), rnd(0.03, 0.06), rnd(-0.006, 0.006), rnd(0.05, 0.3));
  for (let i = 0; i < 90; i++) { const long = rnd(0.02, 0.22), turn = rnd(-0.5, 0.5); stroke(rnd(0.0015, 0.003), tint(Math.random() < 0.4 ? 226 : 48, rnd(0.15, 0.45)), rnd(0, STEEL_M), rnd(0.02, 0.5), long * Math.cos(turn), long * Math.sin(turn)); }
  for (let i = 0; i < 260; i++) dot(rnd(0.001, 0.004), tint(rnd(36, 70), rnd(0.2, 0.6), 14), rnd(0, STEEL_M), rnd(0, high));
}

/** What years of coupling leave on something so wide and high (m): dust, so much grease in the middle, and chips and scratches down to what is `bare`, most along its edges. */
function paintWorn(ctx: CanvasRenderingContext2D, wide: number, high: number, greasy: number, bare: string): void {
  const amid = () => 0.5 + (rnd(-1, 1) + rnd(-1, 1)) * 0.3, chip = (x: number, y: number) => { ctx.beginPath(); ctx.ellipse(x, y, rnd(0.001, 0.004), rnd(0.0008, 0.0025), rnd(0, 3), 0, 7); ctx.fill(); };
  for (let i = 0; i < 120 * wide; i++) blot(ctx, rnd(0, wide), rnd(0, high), rnd(0.01, 0.07), rnd(0.008, 0.04), "112,100,82", rnd(0.04, 0.16), rnd(0, 3));
  for (let i = 0; i < 420 * wide * greasy; i++) blot(ctx, amid() * wide, amid() * high, rnd(0.008, 0.06), rnd(0.006, 0.04), "24,20,15", rnd(0.15, 0.5), rnd(0, 3));
  ctx.fillStyle = ctx.strokeStyle = bare;
  for (let i = 0; i < 110 * (wide + high); i++) {
    const off = Math.random() ** 4 * 0.03, far = Math.random() < 0.6;
    if (Math.random() < wide / (wide + high)) chip(rnd(0, wide), far ? high - off : off); else chip(far ? wide - off : off, rnd(0, high));
  }
  for (let i = 0; i < 16 * wide; i++) { const x = rnd(0, wide), y = rnd(0, high); ctx.lineWidth = rnd(0.0008, 0.002); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rnd(-0.05, 0.05), y + rnd(-0.03, 0.03)); ctx.stroke(); }
}

/** Where a car's sides have doors, windows, bogies and joints: metres from its inner end. The front of the cab lies past the end of the steel. */
const WEAR: Record<Car, { doors: number[]; glass: [number, number][]; bogies: number[]; joints: number[] }> = {
  cab: { doors: [7.748, 15.076], glass: [[0.16, 6.43], [9.05, 13.76], [16.37, 22.5]], bogies: [2.97, 19.79], joints: [22.2, 20.04, 19.58, 17.46] },
  motor: { doors: [11.31], glass: [[0.28, 10.31], [12.31, 22.34]], bogies: [2.9, 19.72], joints: [7.2, 15.4] },
};
const LONG_M: Record<Car, number> = { cab: 23.2, motor: BODY_M.motor };

/** How dirty a car's sides are, from the hem to the roof: brake dust low down, soot off the roof, runs under the windows and gutters, dark patches where the skirt's sheets meet, hands and feet at the doors. */
function paintWear(ctx: CanvasRenderingContext2D, car: Car): void {
  const { width, height } = ctx.canvas, length = LONG_M[car], { doors, glass, bogies, joints } = WEAR[car], tall = ROOF_M - LOW_M;
  ctx.fillStyle = "rgb(20,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / length, 0, 0, height / tall, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_M - y;
  const run = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - w / 2, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  const spot = (x: number, y: number, w: number, h: number, strength: number) => {
    ctx.save(); ctx.translate(x, Y(y)); ctx.scale(w, h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  run(length / 2, length, LOW_M, 1.45, 0.42);
  run(length / 2, length, LOW_M, 2.0, 0.15);
  run(length / 2, length, ROOF_M, 3.3, 0.34);
  for (const b of bogies) for (let i = 0; i < 70; i++) { const x = (Math.random() + Math.random() + Math.random() - 1.5) * 2.2; run(b + x, rnd(0.1, 0.7), LOW_M, rnd(1.1, 1.9) - Math.abs(x) * 0.1, rnd(0.03, 0.12)); }
  for (let i = 0; i < 240; i++) run(rnd(0, length), rnd(0.008, 0.05), 3.72, rnd(3.0, 3.45), rnd(0.05, 0.22));
  for (const g of glass) for (let i = 0; i < 80; i++) run(rnd(...g), rnd(0.008, 0.04), 1.98, rnd(1.2, 1.8), rnd(0.05, 0.22));
  for (let i = 0; i < 90; i++) spot(rnd(0, length), rnd(1.1, 1.9), rnd(0.04, 0.5), rnd(0.02, 0.16), rnd(0.04, 0.16));
  for (const x of joints) { spot(x, 1.16, 0.22, 0.10, 0.5); for (let i = 0; i < 8; i++) run(x + rnd(-0.1, 0.1), rnd(0.01, 0.04), 1.17, rnd(0.7, 1.05), rnd(0.1, 0.3)); }
  for (const d of doors) {
    run(d, 1.3, 0.93, 1.35, 0.30);
    spot(d + 0.4, 1.45, 0.25, 0.45, 0.14);
    for (const s of [-1, 1]) run(d + s * 0.66, 0.10, 3.2, 1.1, 0.24);
    for (let i = 0; i < 14; i++) run(d + rnd(-0.6, 0.6), rnd(0.01, 0.05), 0.92, rnd(0.65, 0.8), rnd(0.1, 0.3));
  }
}

export default async (): Promise<UnitModel> => {
  const shapes = await loadShapes(FILE), { lit, lamps, glass } = litSaloon(0xfff2d6, 2), flat = looseOf(shapes);
  const paint = (car: Car) => painted(weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
    soiling: canvasTexture(4096, 512, (c) => paintWear(c, car), false), lengthM: LONG_M[car], low: LOW_M, high: ROOF_M, grime: 1, dust: 0.45, wave: 0.03, dirt: 0x5c4e3e,
  }), RIB_M);
  const M = {
    body: { cab: paint("cab"), motor: paint("motor") },
    glass: glass(0x030605, 0.9, { coat: COATED }), screen: glass(0x04070a, 0.62, { coat: COATED, specularIntensity: 0.2 }),
    inside: lit(0xffffff, { vertexColors: true }), lamps,
    head: burning(0xfff0d8, 4), tail: burning(0xff1e10, 2.2), door: burning(0xff7a12, 3),
  };
  /** What stands in a saloon and its lamps, drawn as one. */
  const saloons = Object.fromEntries((["cab", "motor"] as const).map((car) => [car, join([
    ...flat.get(`${car}.lit`)!.map((geometry) => ({ geometry, material: M.inside })), ...flat.get(`${car}.lamp`)!.map((geometry) => ({ geometry, material: M.lamps })),
  ])])) as Record<Car, ReturnType<typeof join>>;
  const letters = perText((number) => new THREE.MeshStandardMaterial({ map: canvasTexture(SHEET.wide, SHEET.high, (c) => paintMarks(c, number), true), transparent: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  /** In small letters of light a little above the middle, as on 2244 and 2289. */
  const sign = perText((says) => new THREE.MeshBasicMaterial({
    map: canvasTexture(1520, 242, (c) => {
      c.fillStyle = "#000"; c.fillRect(0, 0, 1520, 242);
      c.fillStyle = "#ff8a1e";
      writeDots(c, says, SMALL, 760, 113, [10.6, 13.5], 0.75);
    }, true),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));

  const marks = new Map<string, THREE.BufferGeometry>();
  /** The patch of a piece of lettering over its place on the sheet; the number is that of the car, first, second or third. */
  const patch = (name: string, index: number): THREE.BufferGeometry => {
    const key = `${name} ${index}`;
    if (!marks.has(key)) {
      const [, side] = /(right|left)/.exec(name) ?? [], what = /mark-(\w+)/.exec(name)?.[1] ?? "door", along = side === "right" ? "x" : side === "left" ? "-x" : "-z", geometry = shapes.get(name)![0].clone();
      if (what === "steel") marks.set(key, onSheet(geometry, alongSteel, MARKS[`steel-${side}` as "steel-left"], SHEET.wide, SHEET.high));
      // The plate over the coupler goes back from its bent edge.
      else if (what === "hood") marks.set(key, onSheet(geometry, along, MARKS.hood, SHEET.wide, SHEET.high, (x, y) => y - x));
      else marks.set(key, what === "sign" ? onSheet(geometry, along, [0, 0, 1, 1], 1, 1) : onSheet(geometry, along, MARKS[(what === "uic" ? `uic${index}` : what) as keyof typeof MARKS], SHEET.wide, SHEET.high));
    }
    return marks.get(key)!;
  };

  function build(index: number, number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const car: Car = index === 1 ? "motor" : "cab", group = new THREE.Group(), body = new THREE.LOD(), own = M.body[car], lenses: Record<"right" | "left", THREE.Mesh[]> = { right: [], left: [] };
    for (const [form, from] of [["body", 0], ["body-afar", AFAR_M]] as const) body.addLevel(new THREE.Group().add(...shapes.get(`${car}.${form}`)!.map((g) => meshOf(form, g, own))), from, 0.06);
    group.add(body);
    Object.assign(group.userData, { leafM: LEAF_M, middleM: BODY_M[car] / 2 });
    for (const [full, geometry] of shapes) {
      const [of, name] = full.split(".");
      if (of !== car || name.startsWith("body")) continue;
      const add = (material: THREE.Material, from = geometry) => { for (const g of from) group.add(meshOf(name, g, material)); };
      if (name === "mark-sign") { if (state === "head") add(sign(says), [patch(full, index)]); }
      else if (name.includes("mark")) add(letters(number), [patch(full, index)]);
      else if (name.startsWith("lens-head")) add(state === "head" ? M.head : own);
      else if (name.startsWith("lens-tail")) add(state === "tail" ? M.tail : own);
      else if (name.startsWith("lens-door")) lenses[name.includes("right") ? "right" : "left"].push(...geometry.map((g) => meshOf(name, g, M.door)));
      else if (name === "screen") add(M.screen, flat.get(full));
      else if (name.endsWith("glass")) add(M.glass, flat.get(full));
      else if (name === "lit") for (const { geometry: g, material } of saloons[car]) group.add(meshOf(name, g, material));
      else if (name === "lamp") continue;
      else add(own);
    }
    group.add(doorLamps("right", lenses.right), doorLamps("left", lenses.left));
    return group;
  }

  // Photographed in this livery, at Entroncamento and at Lisbon.
  const NUMBERS = [2253, 2288];
  return {
    lengthM: UNIT_M,
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = String(NUMBERS[index % NUMBERS.length]), says = trip ? stationSign(trip.destination, 113, SMALL, { "Vila Real de Santo António": "V.R.STO.ANT" }) : "REGIONAL";
      // Hang each car from the middle of its bogies, which is what the track steers.
      const hang = (body: THREE.Group, car: Car, turned: boolean, behind: number) => {
        body.position.x = turned ? MID[car] : -MID[car];
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind, pivot: BOGIE_GAP_M / 2, lengthM: BODY_M[car] };
      };
      const inner = COUPLER_M + BODY_M.cab;                       // back to the leading car's inner end
      return [
        hang(build(0, number, index === 0 ? "head" : null, says), "cab", false, inner - MID.cab),
        hang(build(1, number, null, ""), "motor", false, inner + GANGWAY_M + BODY_M.motor - MID.motor),
        hang(build(2, number, index === count - 1 ? "tail" : null, says), "cab", true, inner + 2 * GANGWAY_M + BODY_M.motor + MID.cab),
      ];
    },
  };
};
