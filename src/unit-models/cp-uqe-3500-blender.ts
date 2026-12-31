// UNIT MODEL — CP UQE 3500, exterior, as modelled in Blender: blender/cp-uqe-3500/ makes the
// shapes, with their sources; here they get their materials, their lettering and their lamps.
//
// The CP mark, the numbers' place and the livery are drawn after photographs [3] to [7], [9] and [10] of the profile.

import * as THREE from "three";

import { MOTOR_M, TRAILER_M } from "./cp-uqe-3500.ts";
import { checkDigit, looseOf, meshOf, onSheet, within } from "./blender-unit.ts";
import { cpRibbon } from "./cp-logo.ts";
import { loadShapes, painted } from "./gltf.ts";
import { burning } from "./lamps.ts";
import { litSaloon } from "./saloon.ts";
import { canvasTexture } from "./shapes.ts";
import { perText, SMALL, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { At } from "./blender-unit.ts";

const FILE = "assets/models/cp-uqe-3500.glbz";
/** From how far off the middle of a car its lighter form will do (m). */
const AFAR_M = 34;
const LOW_M = 0.26, ROOF_M = 4.3, CONTACT_WIRE_M = 5.5;
const BOGIE_IN = { motor: 3.45, trailer: 3.2 };
/** Dark glass that mirrors a little more than plain, as at Oriente on a photograph of 2012. */
const COAT = [0.14, 0.15, 0.15] as const;
const AS_PHOTOGRAPHED = { "Alcântara - Terra": "ALCANTARA-TERRA", "Castanheira do Ribatejo": "CAST.DO RIBATEJO" };

type Car = "motor" | "trailer";

/** Where each piece of lettering is on its sheet. */
const SHEET = { wide: 1536, high: 704 };
const MARKS: Record<string, At> = { name: [0, 0, 1536, 256], number: [0, 264, 672, 252], logo: [700, 264, 512, 250], uic: [0, 560, 1100, 130] };

/** 90 94 9 473521-2 on the unit photographed as 3521. */
export const uicNumber = (unit: string): string => `90 94 9 47${unit}-${checkDigit(`9094947${unit}`)}`;

function paintMarks(ctx: CanvasRenderingContext2D, number: string): void {
  ctx.fillStyle = "#f1f1ee";
  ctx.textBaseline = "middle";
  within(ctx, MARKS.name, 2.7, () => {
    cpRibbon(ctx, 0.02, 0.055, 0.64);
    ctx.font = "600 0.185px Helvetica, Arial, sans-serif";
    ctx.fillText("COMBOIOS DE PORTUGAL", 0.8, 0.225, 1.8);
  });
  within(ctx, MARKS.logo, 0.46, () => cpRibbon(ctx, 0.045, 0.026, 0.37));
  if (!number) return;
  within(ctx, MARKS.number, 0.60, () => {
    ctx.font = "italic 700 0.185px Helvetica, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(number, 0.30, 0.114);
  });
  ctx.textAlign = "left";
  within(ctx, MARKS.uic, 1.1, () => {
    ctx.font = "500 0.104px Helvetica, Arial, sans-serif";
    ctx.fillText(uicNumber(number), 0.05, 0.068, 1.0);
  });
}

/** Where a car's sides have doors, vents that drip, and what blows dust over them: metres from its inner end. */
const WEAR: Record<Car, { length: number; doors: number[]; half: number; glass: [number, number]; bogies: number[]; drips: [number, number, number][] }> = {
  motor: { length: MOTOR_M, doors: [6.58, 19.95], half: 0.8, glass: [8.76, 17.65], bogies: [3.45, 23.45], drips: [[1.3, 3.4, 2.15], [21.9, 24, 2.15], [22.7, 24, 1.28], [3.76, 5.2, 2.1]] },
  trailer: { length: TRAILER_M, doors: [3.2, 23.2], half: 1.05, glass: [5.6, 20.8], bogies: [3.2, 23.2], drips: [[24.75, 25.55, 2.1]] },
};

/** How dirty a car's sides are, from its floor to its roof: brake dust over the bogies, runs under gutters, sills and vents, hands and feet at the doors. */
function paintWear(ctx: CanvasRenderingContext2D, car: Car): void {
  const { width, height } = ctx.canvas, { length, doors, half, glass, bogies, drips } = WEAR[car], tall = ROOF_M - LOW_M;
  ctx.fillStyle = "rgb(12,0,0)";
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
  run(length / 2, length, LOW_M, 1.02, 0.5);
  run(length / 2, length, ROOF_M, 3.7, 0.16);
  // Brake dust, thickest behind the middle of each bogie and gone by the height of the windows.
  for (const b of bogies) for (let i = 0; i < 90; i++) { const x = (Math.random() + Math.random() + Math.random() - 1.5) * 2.3; run(b + x, rnd(0.15, 0.9), 0.5, rnd(1.1, 1.95) - Math.abs(x) * 0.12, rnd(0.03, 0.11)); }
  for (let i = 0; i < 260; i++) run(rnd(0, length), rnd(0.008, 0.035), 3.37, rnd(1.4, 3.1), rnd(0.05, 0.22));
  for (let i = 0; i < 170; i++) run(rnd(...glass), rnd(0.008, 0.04), 1.16, rnd(0.35, 0.95), rnd(0.08, 0.34));
  for (let i = 0; i < 60; i++) run(rnd(...glass), rnd(0.008, 0.03), 2.92, rnd(2.1, 2.7), rnd(0.05, 0.18));
  for (const [a, b, y] of drips) for (let i = 0; i < 9 * (b - a); i++) run(rnd(a, b), rnd(0.01, 0.04), y, y - rnd(0.2, 0.9), rnd(0.10, 0.34));
  for (const d of doors) {
    run(d, half * 2, 0.95, 1.35, 0.22);
    for (const s of [-1, 1]) run(d + s * (half + 0.05), 0.07, 3.2, 1.1, 0.16);
    for (let i = 0; i < 16; i++) run(d + rnd(-half, half), rnd(0.01, 0.05), 0.92, rnd(0.6, 0.8), rnd(0.1, 0.3));
  }
}

export default async (P: TrainProfile): Promise<UnitModel> => {
  const shapes = await loadShapes(FILE);
  if (!P.bogie) throw new Error(`${P.id}: this Unit model reads bogie, which the profile does not carry`);
  const { lit, lamps, glass } = litSaloon(0xfff3da, 2.2);
  const LENGTH = { motor: MOTOR_M, trailer: TRAILER_M };
  const paint = (car: Car) => painted(weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
    soiling: canvasTexture(4096, 512, (c) => paintWear(c, car), false), lengthM: LENGTH[car], low: LOW_M, high: ROOF_M, grime: 1, dust: 0.5, wave: 0.03, dirt: 0x65584b,
  }));
  const M = {
    body: { motor: paint("motor"), trailer: paint("trailer") },
    glass: glass(0x030405, 0.84, { coat: COAT }), screen: glass(0x04070a, 0.5, { coat: COAT, specularIntensity: 0.65 }),
    inside: lit(0xffffff, { vertexColors: true }), lamps,
    head: burning(0xfff0d2, 4), tail: burning(0xff1408, 1.5),
  };

  const parts = (car: Car) => [...shapes].filter(([name]) => name.startsWith(`${car}.`)).map(([name, geometry]) => ({ name: name.slice(car.length + 1), geometry }));
  const flat = looseOf(shapes);

  const letters = perText((number) => {
    const m = new THREE.MeshStandardMaterial({ map: canvasTexture(SHEET.wide, SHEET.high, (c) => paintMarks(c, number), true), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    return m;
  });
  const sign = perText((says) => new THREE.MeshBasicMaterial({
    map: canvasTexture(1620, 166, (c) => {
      c.fillStyle = "#000"; c.fillRect(0, 0, 1620, 166);
      c.fillStyle = "#ff4a35";
      writeDots(c, says, SMALL, 810, 86, [16.5, 19.5], 0.72);
    }, true),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const marks = new Map<string, THREE.BufferGeometry>();
  for (const [name, [geometry]] of shapes) {
    const mark = /mark-(\w+)-?(\w*)$/.exec(name);
    const along = mark?.[2] === "right" ? "x" : mark?.[2] === "left" ? "-x" : "-z";
    if (mark) marks.set(name, mark[1] === "sign" ? onSheet(geometry, along, [0, 0, 1, 1], 1, 1) : onSheet(geometry, along, MARKS[mark[1]], SHEET.wide, SHEET.high));
  }

  function build(car: Car, number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const group = new THREE.Group(), body = new THREE.LOD();
    for (const [form, from] of [["body", 0], ["body-afar", AFAR_M]] as const) body.addLevel(new THREE.Group().add(...shapes.get(`${car}.${form}`)!.map((g) => meshOf(form, g, M.body[car]))), from, 0.06);
    group.add(body);
    Object.assign(group.userData, { leafM: WEAR[car].half - 0.12, middleM: LENGTH[car] / 2 });
    for (const { name, geometry } of parts(car)) {
      if (name.startsWith("body")) continue;
      const add = (material: THREE.Material, from = geometry) => { for (const g of from) group.add(meshOf(name, g, material)); };
      if (name === "mark-sign") { if (state === "head") add(sign(says), [marks.get(`${car}.${name}`)!]); }
      else if (name.startsWith("mark-")) add(letters(number), [marks.get(`${car}.${name}`)!]);
      else if (name.startsWith("lens-head")) add(state === "head" ? M.head : M.body.motor);
      else if (name.startsWith("lens-tail")) add(state === "tail" ? M.tail : M.body.motor);
      else if (name === "screen") add(M.screen, flat.get(`${car}.${name}`));
      else if (name.endsWith("glass")) add(M.glass, flat.get(`${car}.${name}`));
      else if (name === "lit") add(M.inside, flat.get(`${car}.${name}`));
      else if (name === "lamp") add(M.lamps, flat.get(`${car}.${name}`));
      else add(M.body[car]);
    }
    return group;
  }
  const trailer = build("trailer", "", null, "");

  // Numbers off photographed Units; the car at the other end is numbered fifty higher.
  const NUMBERS = [3525, 3529];
  return {
    lengthM: 2 * (MOTOR_M + TRAILER_M),
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = NUMBERS[index % NUMBERS.length], says = trip ? stationSign(trip.destination, 98, SMALL, AS_PHOTOGRAPHED) : "ALCANTARA-TERRA";
      const hang = (body: THREE.Group, car: Car, ahead: number, turned: boolean) => {
        const length = LENGTH[car];
        body.position.x = turned ? length / 2 : -length / 2;
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind: ahead + length / 2, pivot: length / 2 - BOGIE_IN[car], lengthM: length - 1 };
      };
      return [
        hang(build("motor", String(number), index === 0 ? "head" : null, says), "motor", 0, false),
        hang(trailer.clone(), "trailer", MOTOR_M, false),
        hang(trailer.clone(), "trailer", MOTOR_M + TRAILER_M, true),
        hang(build("motor", String(number + 50), index === count - 1 ? "tail" : null, says), "motor", MOTOR_M + 2 * TRAILER_M, true),
      ];
    },
  };
};
