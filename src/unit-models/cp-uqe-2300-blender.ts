// UNIT MODEL — CP UQE 2300, exterior, as modelled in Blender: blender/cp-uqe-2300/ makes the
// shapes, with their sources; here they get their materials, their lettering and their lamps.
//
// Lettering and wear are drawn after photographs of 2302, 2363, 2365 and 2370 on Wikimedia Commons;
// the lamps over its doors burn orange while they are open, as on 2365 at Oriente.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { checkDigit, looseOf, meshOf, onSheet, within } from "./blender-unit.ts";
import { cpRibbon } from "./cp-logo.ts";
import { MOTOR_M, signFor, TRAILER_M } from "./cp-uqe-2300.ts";
import { doorLamps } from "./doors.ts";
import { loadShapes, painted } from "./gltf.ts";
import { join } from "./joining.ts";
import { burning } from "./lamps.ts";
import { fillText, measureText } from "./lettering.ts";
import { litSaloon } from "./saloon.ts";
import { canvasTexture } from "./shapes.ts";
import { BIG, perText, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { UnitModel } from "../content/trains.ts";
import type { At } from "./blender-unit.ts";
import type { Coat } from "./saloon.ts";

const FILE = "assets/models/cp-uqe-2300.glbz";
/** From how far off the middle of a car its lighter form will do (m). */
const AFAR_M = 34;
const RIB_M = 0.0853, ROOF_RIB_M = 0.043;
const LOW_M = 0.88, ROOF_M = 3.9, CONTACT_WIRE_M = 5.5;
/** What its windows mirror: grey glass that is darkened, not coated. By eye, after 2340 and 2354. */
const COAT: Coat = [0.12, 0.135, 0.135];
const BOGIE_GAP_M = 16.82, GAP_M = 0.65 / 2;
/** From the inner end to the middle of a car's bogies, on either type; and between the coupling planes of a car how long it is. */
const MID_M = 11.47;

type Car = "motor" | "trailer";
/** How far a leaf goes into the wall (m), which it does without coming out first. */
const LEAF_M = 0.66;

/** Where each piece of lettering is on its sheet, in pixels. */
const SHEET = { wide: 1536, high: 866 };
const MARKS = {
  number: [0, 0, 720, 292], logo: [732, 0, 510, 278], cp: [732, 290, 460, 264], uic: [0, 304, 720, 74], tara: [0, 388, 720, 42], taraTrailer: [0, 440, 720, 42], span: [0, 532, 520, 56], plate: [1254, 0, 270, 180], sign: [0, 606, 1056, 254],
} satisfies Record<string, At>;
const WHITE = "#efeeea", FACE = "Helvetica, Arial, sans-serif";

/** The number of a motor car: 90 94 9 222363-3 on 2363, and 90 94 9 222365-8 on 2365. */
export function uicNumber(motor: string): string[] {
  return ["90 94 9 ", `22${motor}`, `-${checkDigit(`9094922${motor}`)}`];
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function paintMarks(ctx: CanvasRenderingContext2D, number: string): void {
  ctx.textBaseline = "middle";
  ctx.fillStyle = WHITE;
  within(ctx, MARKS.logo, 0.51, () => cpRibbon(ctx, 0.004, 0.012, 0.502));
  within(ctx, MARKS.cp, 0.46, () => cpRibbon(ctx, 0.008, 0.018, 0.444));
  within(ctx, MARKS.number, 0.48, () => { ctx.textAlign = "center"; fillText(ctx, `700 0.205px ${FACE}`, number, 0.24, 0.099, 0.47); });
  // White on black strips that are stuck on, with their edges a little ragged.
  const strip = (at: At, wide: number, draw: (high: number) => void) => within(ctx, at, wide, () => {
    const high = (wide * at[3]) / at[2];
    ctx.fillStyle = "#17181a"; ctx.fillRect(0, 0, wide, high);
    ctx.fillStyle = WHITE; ctx.textAlign = "left";
    draw(high);
  });
  strip(MARKS.uic, 0.80, (high) => {
    const font = `400 0.082px ${FACE}`, said = uicNumber(number), widths = said.map((t) => measureText(ctx, font, t).width);
    let x = 0.40 - widths.reduce((a, b) => a + b) / 2;
    said.forEach((t, i) => { fillText(ctx, font, t, x, high / 2 - 0.002); if (i === 1) ctx.fillRect(x, high - 0.0105, widths[1], 0.0045); x += widths[i]; });
  });
  for (const [at, says] of [[MARKS.tara, ["Tara 54,8 t", "Carga 14,4 t"]], [MARKS.taraTrailer, ["Tara 35,2 t", "Carga 16,0 t"]]] as const) strip([...at] as At, 0.86, (high) => {
    const font = `400 0.046px ${FACE}`;
    fillText(ctx, font, says[0], 0.12, high / 2); fillText(ctx, font, says[1], 0.46, high / 2);
  });
  // How far apart the bogies stand, and how long the Unit is.
  within(ctx, MARKS.span, 0.52, () => {
    for (const [x, says] of [[0, "16,82 m"], [0.27, "95,59 m"]] as const) {
      ctx.fillStyle = "#17181a"; ctx.fillRect(x, 0, 0.25, 0.056);
      ctx.fillStyle = WHITE; ctx.textAlign = "center";
      fillText(ctx, `400 0.040px ${FACE}`, says, x + 0.125, 0.028);
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + 0.125 + s * 0.106, 0.028, 0.0095, 0, 7); ctx.fill(); }
    }
  });
  within(ctx, MARKS.plate, 0.47, () => paintWorn(ctx, 0.47, 0.312));
}

/** Its sign in tall letters of light, as on 2302 and 2371. */
function paintSign(ctx: CanvasRenderingContext2D, says: string, colour: string): void {
  const [x, y, w] = MARKS.sign, all = says.split("\n"), one = all.length === 1;
  ctx.fillStyle = colour;
  all.forEach((line, i) => writeDots(ctx, line, BIG, x + w / 2, y + (one ? 127 : 66 + i * 122), [12.8, one ? 14.6 : 9.3], 0.78));
}

/** What years of coupling leave on the coupler's plate: grease about its middle, dust, and chips and scratches down to the steel. */
function paintWorn(ctx: CanvasRenderingContext2D, wide: number, high: number): void {
  const blot = (x: number, y: number, r: number, colour: string, strength: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${colour},${strength})`); g.addColorStop(1, `rgba(${colour},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  for (let i = 0; i < 60; i++) blot(rnd(0, wide), rnd(0, high), rnd(0.01, 0.06), "118,98,70", rnd(0.05, 0.2));
  for (let i = 0; i < 150; i++) blot((0.5 + rnd(-0.32, 0.32)) * wide, (0.5 + rnd(-0.4, 0.4)) * high, rnd(0.008, 0.05), "24,20,15", rnd(0.12, 0.42));
  ctx.fillStyle = ctx.strokeStyle = "rgba(190,184,170,0.75)";
  for (let i = 0; i < 70; i++) { const edge = Math.random() < 0.6; ctx.fillRect(edge ? (Math.random() < 0.5 ? rnd(0, 0.012) : wide - rnd(0, 0.012)) : rnd(0, wide), edge ? rnd(0, high) : (Math.random() < 0.5 ? rnd(0, 0.01) : high - rnd(0, 0.01)), rnd(0.001, 0.005), rnd(0.001, 0.004)); }
  for (let i = 0; i < 10; i++) { const x = rnd(0, wide), y = rnd(0, high); ctx.lineWidth = rnd(0.0008, 0.002); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rnd(-0.06, 0.06), y + rnd(-0.04, 0.04)); ctx.stroke(); }
}

/** What stands along a car's sides, in metres from its inner end. */
const DOORS = [4.95, 11.47, 17.99], BOGIES = [3.06, 19.88];
const WINDOWS: Record<Car, number[]> = { motor: [1.69, 2.994, 6.906, 8.21, 9.514, 13.426, 14.73, 16.034, 19.946], trailer: [1.69, 2.994, 6.906, 8.21, 9.514, 13.426, 14.73, 16.034, 19.946, 21.25] };
const VENTS: Record<Car, number[]> = { motor: [0.745, 9.645, 13.505, 19.945], trailer: [0.695, 9.645, 13.505, 22.195] };
const LONG_M: Record<Car, number> = { motor: 23.6, trailer: 22.94 };

/** How dirty a car's sides are, from the hem to the roof: brake dust low down, soot off the roof, runs under gutter, vents and windows, hands at the doors; and the joints of its sheets. */
function paintWear(ctx: CanvasRenderingContext2D, car: Car): void {
  const { width, height } = ctx.canvas, length = LONG_M[car], tall = ROOF_M - LOW_M, end = car === "motor" ? 21.7 : length;
  ctx.fillStyle = "rgb(18,0,0)";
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
  run(length / 2, length, LOW_M, 1.30, 0.40);
  run(length / 2, length, LOW_M, 2.1, 0.13);
  run(length / 2, length, ROOF_M, 3.45, 0.30);
  for (const b of BOGIES) for (let i = 0; i < 70; i++) { const x = (Math.random() + Math.random() + Math.random() - 1.5) * 2.2; run(b + x, rnd(0.1, 0.7), LOW_M, rnd(1.2, 1.9) - Math.abs(x) * 0.1, rnd(0.03, 0.11)); }
  for (let i = 0; i < 260; i++) run(rnd(0, end), rnd(0.008, 0.05), 3.62, rnd(2.2, 3.45), rnd(0.04, 0.18));
  for (const w of WINDOWS[car]) for (let i = 0; i < 16; i++) run(w + rnd(-0.46, 0.46), rnd(0.008, 0.04), 2.02, rnd(1.25, 1.85), rnd(0.05, 0.22));
  for (const v of VENTS[car]) for (let i = 0; i < 12; i++) run(v + rnd(-0.26, 0.26), rnd(0.02, 0.06), 3.24, rnd(2.3, 3.0), rnd(0.08, 0.26));
  for (let i = 0; i < 90; i++) spot(rnd(0, end), rnd(1.1, 1.95), rnd(0.04, 0.5), rnd(0.02, 0.16), rnd(0.03, 0.14));
  for (const d of DOORS) {
    run(d, 1.38, 1.18, 1.5, 0.22);
    for (const s of [-1, 1]) { spot(d + s * 0.09, 2.35, 0.09, 0.30, 0.22); spot(d + s * 0.845, 2.12, 0.10, 0.14, 0.30); run(d + s * 0.74, 0.10, 3.1, 1.1, 0.14); }
    for (let i = 0; i < 14; i++) run(d + rnd(-0.7, 0.7), rnd(0.01, 0.05), 1.18, rnd(0.95, 1.1), rnd(0.1, 0.3));
  }
  // Two sheets meet here and there between windows and doors.
  ctx.fillStyle = "rgba(0,255,0,0.5)";
  for (const x of [0.36, 3.62, 6.28, 10.14, 12.80, 16.66, 19.32, 20.62]) if (x < end) ctx.fillRect(x, Y(3.53), 0.004, 1.55);
}

export default async (): Promise<UnitModel> => {
  const shapes = await loadShapes(FILE), { lit, lamps, glass } = litSaloon(0xfff3d8, 2.4), flat = looseOf(shapes);
  const paint = (car: Car) => painted(weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
    soiling: canvasTexture(4096, 512, (c) => paintWear(c, car), false), lengthM: LONG_M[car], low: LOW_M, high: ROOF_M, grime: 1, dust: 0.45, wave: 0.035, dirt: 0x55504a,
  }), RIB_M, ROOF_RIB_M);
  const M = {
    body: { motor: paint("motor"), trailer: paint("trailer") },
    glass: glass(0x050505, 0.80, { coat: COAT }), screen: glass(0x05080b, 0.45, { coat: COAT, specularIntensity: 0.6 }),
    inside: lit(0xffffff, { vertexColors: true }), lamps,
    head: burning(0xfff2d6, 4), tail: burning(0xff1e10, 2.2), door: burning(0xff7a12, 3),
  };
  for (const m of [M.head, M.tail]) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  /** What stands in a saloon and its lamps, drawn as one. */
  const saloons = Object.fromEntries((["motor", "trailer"] as const).map((car) => [car, join([
    ...flat.get(`${car}.lit`)!.map((geometry) => ({ geometry, material: M.inside })), ...flat.get(`${car}.lamp`)!.map((geometry) => ({ geometry, material: M.lamps })),
  ])])) as Record<Car, ReturnType<typeof join>>;
  /** All that is written on a motor car, by its number and what its sign says, which gives its own light. */
  const letters = perText((both) => {
    const [number, says] = both.split("|"), sheet = (draw: (c: CanvasRenderingContext2D) => void) => canvasTexture(SHEET.wide, SHEET.high, draw, true);
    const told = says ? { emissive: 0xffffff, emissiveIntensity: 0.9, emissiveMap: sheet((c) => { c.fillStyle = "#000"; c.fillRect(0, 0, SHEET.wide, SHEET.high); paintSign(c, says, "#e6d24a"); }) } : {};
    return new THREE.MeshStandardMaterial({ map: sheet((c) => { paintMarks(c, number); if (says) paintSign(c, says, "#3a3520"); }), ...told, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  });

  /** A car's body with its mirrors, and with the leaves of its doors in their places: they are drawn with it while they are shut. The same without them. */
  const bodies = Object.fromEntries((["motor", "trailer"] as const).flatMap((car) => (["body", "body-afar"] as const).map((form) => {
    const of = (what: RegExp) => [...shapes].flatMap(([name, all]) => (name.startsWith(`${car}.`) && what.test(name) ? all : [])), solid = [...shapes.get(`${car}.${form}`)!, ...of(/\.mirror-/)];
    const shut = mergeGeometries([...solid, ...of(/\.door-\w+-(ahead|behind)$/)]), bare = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(shut.attributes)) bare.setAttribute(name, a);
    bare.setIndex(shut.index);
    bare.setDrawRange(0, solid.reduce((n, g) => n + g.index!.count, 0));
    return [`${car}.${form}`, { shut, bare }];
  })));

  const marks = new Map<string, THREE.BufferGeometry>();
  /** The patch of a piece of lettering over its place on the sheet. */
  const patch = (name: string): THREE.BufferGeometry => {
    if (!marks.has(name)) {
      const [car, own] = name.split("."), [, side] = /-(right|left)$/.exec(own) ?? [], what = /mark-([a-z]+)/.exec(own)![1], along = side === "right" ? "x" : side === "left" ? "-x" : "-z", geometry = shapes.get(name)![0].clone();
      marks.set(name, onSheet(geometry, along, MARKS[(what === "tara" && car === "trailer" ? "taraTrailer" : what) as keyof typeof MARKS], SHEET.wide, SHEET.high));
    }
    return marks.get(name)!;
  };

  function build(car: Car, number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const group = new THREE.Group(), body = new THREE.LOD(), own = M.body[car], lenses: Record<"right" | "left", THREE.Mesh[]> = { right: [], left: [] };
    for (const [form, from] of [["body", 0], ["body-afar", AFAR_M]] as const) body.addLevel(new THREE.Group().add(...(["shut", "bare"] as const).map((doors) => {
      const it = meshOf(form, bodies[`${car}.${form}`][doors], own);
      it.userData.doors = doors;
      it.visible = doors === "shut";
      return it;
    })), from, 0.06);
    group.add(body);
    Object.assign(group.userData, { leafM: LEAF_M, outM: 0, middleM: MID_M });
    for (const [full, geometry] of shapes) {
      const [of, name] = full.split(".");
      if (of !== car || /^(body|mirror|lamp$)/.test(name)) continue;
      const add = (material: THREE.Material, from = geometry) => { for (const g of from) group.add(meshOf(name, g, material)); };
      if (name.includes("mark")) { if (state || name !== "mark-sign") add(letters(`${number}|${state ? says : ""}`), [patch(full)]); }
      else if (/^lens-(head|tail)/.test(name)) { if (state && name.startsWith(`lens-${state}`)) add(M[state]); }
      else if (name.startsWith("lens-door")) lenses[name.includes("right") ? "right" : "left"].push(...geometry.map((g) => meshOf(name, g, M.door)));
      else if (name === "screen") add(M.screen, flat.get(full));
      else if (name.endsWith("glass")) add(M.glass, flat.get(full));
      else if (name === "lit") for (const { geometry: g, material } of saloons[car]) group.add(meshOf(name, g, material));
      // The leaves of its doors, for when they move.
      else for (const g of geometry) group.add(Object.assign(meshOf(name, g, own), { visible: false }));
    }
    group.add(doorLamps("right", lenses.right), doorLamps("left", lenses.left));
    return group;
  }

  // Real numbers off photographed Units; the Recording does not show its own.
  const NUMBERS = [2302, 2321];
  return {
    lengthM: 2 * (MOTOR_M + TRAILER_M),
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = NUMBERS[index % NUMBERS.length], says = trip ? signFor(trip.destination) : "ESP RESERV";       // as empty 2312 was photographed
      // Hang each car from the middle of its bogies, which is what the track steers.
      const hang = (body: THREE.Group, behind: number, turned = false) => {
        body.position.x = turned ? MID_M : -MID_M;
        body.rotation.y = turned ? Math.PI : 0;
        return { object: new THREE.Group().add(body), behind, pivot: BOGIE_GAP_M / 2, lengthM: 2 * MID_M };
      };
      const lead = MOTOR_M - GAP_M - MID_M;
      return [
        hang(build("motor", String(number), index === 0 ? "head" : null, says), lead),
        ...[0.5, 1.5].map((i) => hang(build("trailer", String(number), null, ""), MOTOR_M + i * TRAILER_M)),
        hang(build("motor", String(number + 50), index === count - 1 ? "tail" : null, says), 2 * (MOTOR_M + TRAILER_M) - lead, true),
      ];
    },
  };
};
