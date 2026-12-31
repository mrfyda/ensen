// UNIT MODEL — CP UTE 3150, exterior, as modelled in Blender: blender/cp-ute-3150/ makes the
// shapes, with their sources; here they get their materials, their lettering and their lamps.
//
// Lettering, livery and wear are drawn after photographs of 3155, 3162, 3255 and 3270 on Wikimedia
// Commons; the lamps over its doors are lit as on one of 3161.

import * as THREE from "three";

import { checkDigit, looseOf, meshOf, onSheet, within } from "./blender-unit.ts";
import { cpRibbon } from "./cp-logo.ts";
import { signFor, UNIT_M } from "./cp-ute-3150.ts";
import { doorLamps } from "./doors.ts";
import { loadShapes, painted } from "./gltf.ts";
import { join } from "./joining.ts";
import { burning } from "./lamps.ts";
import { fillText, measureText } from "./lettering.ts";
import { litSaloon } from "./saloon.ts";
import { canvasTexture } from "./shapes.ts";
import { perText, SMALL, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { UnitModel } from "../content/trains.ts";
import type { At } from "./blender-unit.ts";
import type { Coat } from "./saloon.ts";

const FILE = "assets/models/cp-ute-3150.glbz";
/** From how far off the middle of a car its lighter form will do (m): there its ribs are too narrow to be seen. */
const AFAR_M = 34;
const RIB_M = 0.0378;
const LOW_M = 0.62, ROOF_M = 3.8, CONTACT_WIRE_M = 5.5;
const BODY_M = 19, COUPLER_M = 0.64, GANGWAY_M = 0.53, BOGIE_GAP_M = 12.5;
/** How far a leaf goes into its pocket (m): ASSUMED to be all of it, as the open doors of a 3250 show. */
const LEAF_M = 0.56;
/** Dark and grey, and they mirror a good deal: by eye, after 3255 and a car near by at Alcântara. */
const COAT: Coat = [0.17, 0.19, 0.20];

/** `cab` and `truss` have a cab each, the one with cases under its floor and the short bay in front, the other with trusses and the long one. */
type Car = "cab" | "motor" | "truss";
const CARS = ["cab", "motor", "truss"] as const;

/** Where each piece of lettering is on its sheet; the three cars of a Unit have a number each. */
const SHEET = { wide: 1792, high: 760 };
const MARKS = {
  number: [0, 0, 760, 312], logo: [772, 0, 640, 326], uic0: [0, 330, 880, 122], uic1: [0, 460, 880, 122], uic2: [0, 590, 880, 122],
  tare: [890, 340, 896, 44], motor: [1424, 0, 360, 326], sign: [890, 400, 360, 180], bring: [1270, 400, 240, 360],
} satisfies Record<string, At>;
const FONT = "Helvetica, Arial, sans-serif";

/** The numbers of a Unit's cars, front to back. 3162 ran with a car of 3257 in 2022; that the motor car counts as one of 2240's does is ASSUMED. */
export function uicNumbers(unit: string): string[][] {
  return [["5", "88", unit === "3162" ? "3257" : unit], ["9", "17", unit], ["5", "00", unit]].map(([kind, end, own]) => [`90 94 ${kind} `, `${end}${own}`, `-${checkDigit(`9094${kind}${end}${own}`)}`]);
}

function paintMarks(ctx: CanvasRenderingContext2D, number: string): void {
  ctx.fillStyle = "#f1f1ee";
  ctx.textBaseline = "middle";
  within(ctx, MARKS.logo, 0.526, () => cpRibbon(ctx, 0.009, 0.0065, 0.508));
  ctx.textAlign = "center";
  within(ctx, MARKS.number, 0.5, () => fillText(ctx, `700 0.225px ${FONT}`, number, 0.25, 0.1035, 0.49));
  ctx.textAlign = "left";
  uicNumbers(number).forEach(([before, own, check], i) => within(ctx, MARKS[`uic${i}` as "uic0"], 1.07, () => {
    const font = `500 0.112px ${FONT}`;
    const [a, b, c] = [before, own, check].map((t) => measureText(ctx, font, t).width), left = 0.535 - (a + b + c) / 2;
    fillText(ctx, font, before, left, 0.066); fillText(ctx, font, own, left + a, 0.066); fillText(ctx, font, check, left + a + b, 0.066);
    ctx.fillRect(left + a, 0.118, b, 0.007);
  }));
  // What a car weighs and may carry, how far apart its bogies are, and how long the Unit is.
  within(ctx, MARKS.tare, 2.044, () => {
    ctx.translate(0.15, 0);
    const font = `600 0.062px ${FONT}`, say = (text: string, x: number) => { fillText(ctx, font, text, x, 0.05); return x + measureText(ctx, font, text).width; };
    const head = (x: number, way: number, wide = 0.028) => { ctx.beginPath(); ctx.moveTo(x + way * wide, 0.05); ctx.lineTo(x, 0.028); ctx.lineTo(x, 0.072); ctx.fill(); ctx.fillRect(Math.min(x, x - way * 0.03), 0.045, 0.03, 0.010); };
    say("Tara 34t", 0.05); say("Carga 13t", 0.47);
    head(0.98, 1); const a = say("12,30m", 1.03); head(a + 0.055, -1);
    ctx.fillRect(1.46, 0.024, 0.009, 0.052); const b = say("59,34m", 1.50); ctx.fillRect(b + 0.03, 0.024, 0.009, 0.052);
  });
  ctx.fillStyle = "#050605";
  ctx.fillRect(...MARKS.sign);
  // White on blue: a wheelchair over a pram.
  within(ctx, MARKS.bring, 0.2, () => {
    ctx.fillStyle = "#1f56a8"; ctx.fillRect(0, 0, 0.2, 0.3);
    ctx.fillStyle = ctx.strokeStyle = "#f1f1ee";
    ctx.lineCap = ctx.lineJoin = "round";
    const path = (wide: number, ...pts: number[][]) => { ctx.lineWidth = wide; ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.stroke(); };
    const ring = (x: number, y: number, r: number, wide: number, from = 0, to = 7) => { ctx.lineWidth = wide; ctx.beginPath(); ctx.arc(x, y, r, from, to); ctx.stroke(); };
    ctx.beginPath(); ctx.arc(0.084, 0.034, 0.012, 0, 7); ctx.fill();
    path(0.013, [0.085, 0.056], [0.088, 0.096], [0.120, 0.096], [0.134, 0.130], [0.146, 0.126]); path(0.009, [0.088, 0.075], [0.114, 0.075]);
    ring(0.088, 0.116, 0.034, 0.009, 0.35, 4.25);
    ctx.beginPath(); ctx.moveTo(0.052, 0.215); ctx.lineTo(0.136, 0.215); ctx.quadraticCurveTo(0.136, 0.252, 0.112, 0.254); ctx.lineTo(0.076, 0.254); ctx.quadraticCurveTo(0.052, 0.250, 0.052, 0.215); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0.052, 0.208); ctx.lineTo(0.098, 0.208); ctx.lineTo(0.080, 0.168); ctx.quadraticCurveTo(0.052, 0.178, 0.052, 0.208); ctx.fill();
    path(0.007, [0.136, 0.215], [0.150, 0.186], [0.160, 0.186]); ring(0.074, 0.272, 0.010, 0.007); ring(0.114, 0.272, 0.010, 0.007);
  });
  ctx.fillStyle = "#232222";
  within(ctx, MARKS.motor, 0.434, () => cpRibbon(ctx, 0.030, 0.10, 0.374));
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Where a car's sides have doors: metres from its inner end. */
const DOORS: Record<Car, number[]> = { cab: [2.23, 10.725, 16.865], motor: [2.23, 8.3, 16.77], truss: [2.23, 8.3, 16.865] };
const LONG_M: Record<Car, number> = { cab: 19.65, motor: BODY_M, truss: 19.65 };

/** How dirty a car's sides are, from the sole to the roof: brake dust low down, soot off the roof, runs under belts and lamps, stains all over the steel, hands and feet at the doors, and flies on the front. */
function paintWear(ctx: CanvasRenderingContext2D, car: Car): void {
  const { width, height } = ctx.canvas, length = LONG_M[car], tall = ROOF_M - LOW_M;
  ctx.fillStyle = "rgb(40,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / length, 0, 0, height / tall, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_M - y;
  /** From one height to another, less and less; what is not as wide as a door has soft sides. */
  const run = (x: number, w: number, from: number, to: number, strength: number) => {
    const soft = w < 1.5, g = soft ? ctx.createRadialGradient(0, 0, 0, 0, 0, 1) : ctx.createLinearGradient(0, 0, 0, 1);
    g.addColorStop(0, `rgba(255,0,0,${strength})`); if (soft) g.addColorStop(0.5, `rgba(255,0,0,${strength * 0.6})`); g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.save(); ctx.translate(x, Y(from)); ctx.scale(w / (soft ? 1.5 : 2), from - to);
    ctx.fillStyle = g; ctx.fillRect(-1, 0, 2, 1);
    ctx.restore();
  };
  const spot = (x: number, y: number, w: number, h: number, strength: number) => {
    ctx.save(); ctx.translate(x, Y(y)); ctx.scale(w, h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  const end = car === "motor" ? BODY_M : 18.7;
  run(length / 2, length, LOW_M, 1.35, 0.36);
  run(end / 2, end, 0.95, 1.9, 0.16);
  run(end / 2, end, ROOF_M, 3.05, 0.40);
  for (const b of [3.25, 15.75]) for (let i = 0; i < 60; i++) { const x = (Math.random() + Math.random() + Math.random() - 1.5) * 1.9; run(b + x, rnd(0.08, 0.6), 0.95, rnd(1.2, 1.75) - Math.abs(x) * 0.1, rnd(0.03, 0.13)); }
  for (let i = 0; i < 260; i++) run(rnd(0, end), rnd(0.006, 0.045), 3.55, rnd(3.0, 3.3), rnd(0.05, 0.24));
  for (let i = 0; i < 230; i++) run(rnd(0, end), rnd(0.006, 0.04), 1.88, rnd(1.2, 1.75), rnd(0.05, 0.2));
  for (let i = 0; i < 110; i++) spot(rnd(0, end), rnd(1.15, 1.85), rnd(0.04, 0.45), rnd(0.02, 0.16), rnd(0.04, 0.15));
  for (const d of DOORS[car]) {
    run(d, 1.2, 1.2, 1.55, 0.26);
    spot(d, 1.95, 0.22, 0.55, 0.15);
    run(d, 0.22, 3.24, 2.95, 0.3);
    for (const s of [-1, 1]) { run(d + s * 0.69, 0.05, 3.2, 1.1, 0.30); run(d + s * 0.6, 0.06, 1.15, 1.9, 0.16); }
  }
  if (car === "motor") return;
  for (let i = 0; i < 26; i++) run(rnd(18.8, 19.4), rnd(0.006, 0.03), rnd(1.5, 2.0), rnd(1.1, 1.4), rnd(0.03, 0.12));
  for (let i = 0; i < 420; i++) { const h = rnd(0.003, 0.009) * (0.6 + Math.random() ** 3); spot(rnd(18.8, 19.5), rnd(1.15, 3.7), h, h, rnd(0.2, 0.6)); }
}

export default async (): Promise<UnitModel> => {
  const shapes = await loadShapes(FILE), { lit, lamps, glass } = litSaloon(0xfff0c8, 2.1), flat = looseOf(shapes);
  const paint = (car: Car) => painted(weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
    soiling: canvasTexture(4096, 512, (c) => paintWear(c, car), false), lengthM: LONG_M[car], low: LOW_M, high: ROOF_M, grime: 1, dust: 0.45, wave: 0.02, dirt: 0x574a3c,
  }), RIB_M);
  const M = {
    body: { cab: paint("cab"), motor: paint("motor"), truss: paint("truss") },
    glass: glass(0x040505, 0.92, { coat: COAT }), screen: glass(0x05070a, 0.55, { coat: COAT, specularIntensity: 0.35 }),
    inside: lit(0xffffff, { vertexColors: true }), lamps,
    head: burning(0xf4f8ff, 4), top: burning(0xffcf98, 2.4), tail: burning(0xff1e10, 2.4), door: burning(0xff7a12, 3),
  };
  /** What stands in a saloon and its lamps, drawn as one. */
  const saloons = Object.fromEntries(CARS.map((car) => [car, join([
    ...flat.get(`${car}.lit`)!.map((geometry) => ({ geometry, material: M.inside })), ...flat.get(`${car}.lamp`)!.map((geometry) => ({ geometry, material: M.lamps })),
  ])])) as Record<Car, ReturnType<typeof join>>;
  const sheet = perText((number) => canvasTexture(SHEET.wide, SHEET.high, (c) => paintMarks(c, number), true));
  /** Twelve cells side by side, whose ground is a little lighter than the gaps, as on 3162. It has corners on its picture of its own. */
  const CELLS = 12;
  const sign = perText((says) => Object.assign(canvasTexture(1536, 192, (c) => {
    c.fillStyle = "#000"; c.fillRect(0, 0, 1536, 192);
    [...says.padEnd(CELLS)].forEach((letter, i) => {
      const x = 128 * (i + 0.5);
      c.fillStyle = "#0d1207"; c.fillRect(x - 52, 8, 104, 176);
      c.fillStyle = "#d3dc34"; writeDots(c, letter, SMALL, x, 96, [19, 24], 1);
    });
  }, true), { channel: 1 }));
  /** The lettering of a car, with what its signs say: one paint. A motor car has no signs. */
  const letters = perText((both) => {
    const [number, says] = both.split("/");
    return new THREE.MeshStandardMaterial({
      map: sheet(number), ...(says && { emissive: 0xffffff, emissiveMap: sign(says) }), transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
  });

  const marks = new Map<string, THREE.BufferGeometry>();
  /** The patch of a piece of lettering over its place on the sheet; the number is that of the car, first, second or third. The sign on a front that does not lead is dark. */
  const patch = (name: string, index: number, leads: boolean): THREE.BufferGeometry => {
    const key = `${name} ${index} ${leads}`;
    if (!marks.has(key)) {
      const [, side] = /-(right|left)$/.exec(name) ?? [], what = /mark-([a-z]+)/.exec(name)![1], along = side === "right" ? "x" : side === "left" ? "-x" : "-z", geometry = shapes.get(name)![0].clone();
      const at = what === "uic" ? MARKS[`uic${index}` as "uic0"] : what === "logo" && index === 1 ? MARKS.motor : MARKS[(what === "side" ? "sign" : what) as "tare"];
      const lit = what === "side" || (what === "sign" && leads) ? onSheet(geometry, along, [0, 0, 1, 1], 1, 1).getAttribute("uv").clone() : new THREE.BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 2), 2);
      marks.set(key, onSheet(geometry, along, at, SHEET.wide, SHEET.high).setAttribute("uv1", lit));
    }
    return marks.get(key)!;
  };

  function build(index: number, number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const car = CARS[index], group = new THREE.Group(), body = new THREE.LOD(), own = M.body[car], lenses: Record<"right" | "left", THREE.Mesh[]> = { right: [], left: [] };
    const marked = letters(car === "motor" ? number : `${number}/${says}`);
    for (const [form, from] of [["body", 0], ["body-afar", AFAR_M]] as const) body.addLevel(new THREE.Group().add(...shapes.get(`${car}.${form}`)!.map((g) => meshOf(form, g, own))), from, 0.06);
    group.add(body);
    Object.assign(group.userData, { leafM: LEAF_M, outM: 0, middleM: BODY_M / 2 });
    for (const [full, geometry] of shapes) {
      const [of, name] = full.split(".");
      if (of !== car || name.startsWith("body")) continue;
      const add = (material: THREE.Material, from = geometry) => { for (const g of from) group.add(meshOf(name, g, material)); };
      if (name.includes("mark")) add(marked, [patch(full, index, state === "head")]);
      else if (name.startsWith("lens-door")) lenses[name.includes("right") ? "right" : "left"].push(...geometry.map((g) => meshOf(name, g, M.door)));
      else if (name.startsWith("lens-head")) add(state === "head" ? M.head : own);
      else if (name.startsWith("lens-top")) add(state === "head" ? M.top : own);
      else if (name.startsWith("lens-tail")) add(state === "tail" ? M.tail : own);
      else if (name === "screen") add(M.screen, flat.get(full));
      else if (name.endsWith("glass")) add(M.glass, flat.get(full));
      else if (name === "lit") for (const { geometry: g, material } of saloons[car]) group.add(meshOf(name, g, material));
      else if (name === "lamp") continue;
      else add(own);
    }
    group.add(doorLamps("right", lenses.right), doorLamps("left", lenses.left));
    return group;
  }

  // Photographed together at Belém in 2022.
  const NUMBERS = [3162, 3151];
  return {
    lengthM: UNIT_M,
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = String(NUMBERS[index % NUMBERS.length]), says = signFor(trip ?? { destination: "Cascais", everyStation: true });
      // Hang each car from the middle of its bogies, which is what the track steers.
      const hang = (n: number, state: "head" | "tail" | null) => {
        const body = build(n, number, state, says), turned = n === 2;
        body.position.x = (turned ? 1 : -1) * (BODY_M / 2);
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind: COUPLER_M + BODY_M / 2 + n * (BODY_M + GANGWAY_M), pivot: BOGIE_GAP_M / 2, lengthM: n === 1 ? BODY_M : BODY_M + 0.5, centreM: 0.25 * (1 - n) };
      };
      return [hang(0, index === 0 ? "head" : null), hang(1, null), hang(2, index === count - 1 ? "tail" : null)];
    },
  };
};
