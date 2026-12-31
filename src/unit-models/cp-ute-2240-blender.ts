// UNIT MODEL — CP UTE 2240, exterior, as modelled in Blender: blender/cp-ute-2240/ makes the
// shapes, with their sources; here they get their materials, their lettering and their lamps.
//
// Lettering and wear are drawn after photographs of 2250, 2253, 2286 and 2288 on Wikimedia Commons.

import * as THREE from "three";

import { checkDigit, looseOf, meshOf, onSheet, within } from "./blender-unit.ts";
import { cpRibbon } from "./cp-logo.ts";
import { BODY_M, UNIT_M } from "./cp-ute-2240.ts";
import { loadShapes, painted } from "./gltf.ts";
import { join } from "./joining.ts";
import { burning } from "./lamps.ts";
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
const SHEET = { wide: 1792, high: 832 };
const MARKS = {
  number: [0, 0, 672, 280], logo: [688, 0, 400, 251], door: [0, 290, 640, 339],
  uic0: [650, 300, 880, 124], uic1: [650, 430, 880, 124], uic2: [650, 560, 880, 124], air: [650, 690, 580, 140], signs: [1600, 0, 175, 606],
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
    ctx.font = "700 0.196px Helvetica, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(number, 0.2225, 0.098, 0.43);
  });
  ctx.textAlign = "left";
  uicNumbers(number).forEach(([before, own, check], i) => within(ctx, MARKS[`uic${i}` as "uic0"], 0.88, () => {
    ctx.font = "500 0.098px Helvetica, Arial, sans-serif";
    const [a, b, c] = [before, own, check].map((t) => ctx.measureText(t).width), left = 0.44 - (a + b + c) / 2;
    ctx.fillText(before, left, 0.060); ctx.fillText(own, left + a, 0.060); ctx.fillText(check, left + a + b, 0.060);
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
    ctx.font = "500 0.021px Helvetica, Arial, sans-serif";
    ["Veículo Climatizado", "Véhicule Climatisé", "Air-Conditioned Vehicle"].forEach((t, i) => { ctx.fillText(t, 0.31, 0.028 + i * 0.042); if (i) ctx.fillRect(0.31, 0.007 + i * 0.042, 0.25, 0.0025); });
  });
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
  const Y = (y: number) => ROOF_M - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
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
    glass: glass(0x030605, 0.9, { coat: COATED }), screen: glass(0x04070a, 0.62),
    inside: lit(0xffffff, { vertexColors: true }), lamps,
    head: burning(0xfff0d8, 4), tail: burning(0xff1e10, 2.2),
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
      marks.set(key, what === "sign" ? onSheet(geometry, along, [0, 0, 1, 1], 1, 1) : onSheet(geometry, along, MARKS[(what === "uic" ? `uic${index}` : what) as keyof typeof MARKS], SHEET.wide, SHEET.high));
    }
    return marks.get(key)!;
  };

  function build(index: number, number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const car: Car = index === 1 ? "motor" : "cab", group = new THREE.Group(), body = new THREE.LOD(), own = M.body[car];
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
      else if (name === "screen") add(M.screen, flat.get(full));
      else if (name.endsWith("glass")) add(M.glass, flat.get(full));
      else if (name === "lit") for (const { geometry: g, material } of saloons[car]) group.add(meshOf(name, g, material));
      else if (name === "lamp") continue;
      else add(own);
    }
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
