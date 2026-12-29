// UNIT MODEL — CP UQE 3500, exterior, as modelled in Blender: blender/cp-uqe-3500/ makes the
// shapes, with their sources; here they get their materials, their lettering and their lamps.
//
// The CP mark, the numbers' place and the livery are drawn after photographs [3] to [7] of the profile.

import * as THREE from "three";

import { MOTOR_M, paintSoiling, TRAILER_M } from "./cp-uqe-3500.ts";
import { cpRibbon } from "./cp-logo.ts";
import { loadShapes, painted } from "./gltf.ts";
import { burning } from "./lamps.ts";
import { litSaloon, ofSaloon } from "./saloon.ts";
import { canvasTexture } from "./shapes.ts";
import { dotsWide, perText, SMALL, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";

const FILE = "assets/models/cp-uqe-3500.glb";
const LOW_M = 0.26, ROOF_M = 4.3, CONTACT_WIRE_M = 5.5;
const BOGIE_IN = { motor: 3.45, trailer: 3.2 };
/** What stands inside has, for its dirt, how high the lamps over it are: metres in this many. */
const LAMP_SCALE = 5;
const AS_PHOTOGRAPHED = { "Alcântara - Terra": "ALCANTARA-TERRA", "Castanheira do Ribatejo": "CAST.DO RIBATEJO" };

type Car = "motor" | "trailer";

/** Where each piece of lettering is on its sheet: left, top, width and height in pixels; and its height on the train (m). */
const SHEET = { wide: 1536, high: 704 };
const MARKS: Record<string, { at: [number, number, number, number] }> = {
  name: { at: [0, 0, 1536, 256] }, number: { at: [0, 264, 668, 256] }, logo: { at: [700, 264, 512, 256] }, uic: { at: [0, 560, 1300, 120] },
};

/** The last digit of a number on the UIC's list, by Luhn's rule: 90 94 9 473521-2 on the unit photographed as 3521. */
export function uicNumber(unit: string): string {
  const digits = `9094947${unit}`, sum = [...digits].reverse().reduce((all, d, i) => all + [...String(Number(d) * (i % 2 ? 1 : 2))].reduce((a, c) => a + Number(c), 0), 0);
  return `90 94 9 47${unit}-${(10 - (sum % 10)) % 10}`;
}

function paintMarks(ctx: CanvasRenderingContext2D, number: string): void {
  const within = ([x, y, w, h]: number[], metres: number, draw: () => void) => {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.translate(x, y); ctx.scale(w / metres, w / metres);
    draw();
    ctx.restore();
  };
  ctx.fillStyle = "#f1f1ee";
  ctx.textBaseline = "middle";
  within(MARKS.name.at, 2.7, () => {
    cpRibbon(ctx, 0.02, 0.055, 0.64);
    ctx.font = "600 0.185px Helvetica, Arial, sans-serif";
    ctx.fillText("COMBOIOS DE PORTUGAL", 0.8, 0.225, 1.8);
  });
  within(MARKS.logo.at, 0.46, () => cpRibbon(ctx, 0.03, 0.013, 0.40));
  if (!number) return;
  within(MARKS.number.at, 0.60, () => {
    ctx.font = "italic 700 0.2px Helvetica, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(number, 0.30, 0.125);
  });
  ctx.textAlign = "left";
  within(MARKS.uic.at, 1.3, () => {
    ctx.font = "500 0.085px Helvetica, Arial, sans-serif";
    ctx.fillText(uicNumber(number), 0.05, 0.062, 1.2);
  });
}

/** Spreads a piece of lettering's place on the sheet over its patch, from the left and the foot as it is read. */
function onSheet(g: THREE.BufferGeometry, name: string, along: "x" | "-x" | "-z", at?: number[]): THREE.BufferGeometry {
  const p = g.getAttribute("position"), uv = new Float32Array(p.count * 2), way = along === "x" ? 1 : -1;
  const u = (i: number) => way * (along === "-z" ? p.getZ(i) : p.getX(i)), all = Array.from({ length: p.count }, (_, i) => [u(i), p.getY(i)]);
  const [u0, u1, v0, v1] = [Math.min(...all.map((a) => a[0])), Math.max(...all.map((a) => a[0])), Math.min(...all.map((a) => a[1])), Math.max(...all.map((a) => a[1]))];
  const [x, y, w, h] = at ?? MARKS[name].at, wide = at ? 1 : SHEET.wide, high = at ? 1 : SHEET.high;
  all.forEach(([a, b], i) => { uv[2 * i] = (x + ((a - u0) / (u1 - u0)) * w) / wide; uv[2 * i + 1] = 1 - (y + (1 - (b - v0) / (v1 - v0)) * h) / high; });
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

export default async (P: TrainProfile): Promise<UnitModel> => {
  const shapes = await loadShapes(FILE);
  if (!P.bogie) throw new Error(`${P.id}: this Unit model reads bogie, which the profile does not carry`);
  const { lit, lamps, glass } = litSaloon(0xfff3da, 2.2);
  const LENGTH = { motor: MOTOR_M, trailer: TRAILER_M };
  const paint = (car: Car) => painted(weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
    soiling: canvasTexture(4096, 512, (c) => paintSoiling(c, car), false), lengthM: LENGTH[car], low: LOW_M, high: ROOF_M, grime: 1, dust: 0.55, wave: 0.03,
  }));
  const M = {
    body: { motor: paint("motor"), trailer: paint("trailer") },
    glass: glass(0x030405, 0.84), screen: glass(0x04070a, 0.5),
    inside: lit(0xffffff, { vertexColors: true }), lamps,
    head: burning(0xfff0d2, 4), tail: burning(0xff1408, 1.5),
  };

  const parts = (car: Car) => [...shapes].filter(([name]) => name.startsWith(`${car}.`)).map(([name, geometry]) => ({ name: name.slice(car.length + 1), geometry }));
  const mesh = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const it = new THREE.Mesh(geometry, material);
    it.name = name;
    it.castShadow = it.receiveShadow = material instanceof THREE.MeshStandardMaterial && !material.transparent;
    return it;
  };
  // Whoever works out what the windows light goes through their corners three by three.
  const loose = (g: THREE.BufferGeometry) => {
    const flat = g.toNonIndexed(), finish = flat.getAttribute("finish");
    if (finish) flat.setAttribute("lampY", new THREE.BufferAttribute(Float32Array.from({ length: finish.count }, (_, i) => finish.getZ(i) * LAMP_SCALE), 1));
    return flat;
  };
  const flat = new Map([...shapes].filter(([name]) => /\.(lit|lamp)$|glass$|screen$/.test(name)).map(([name, all]) => [name, all.map(loose)]));

  const letters = perText((number) => {
    const m = new THREE.MeshStandardMaterial({ map: canvasTexture(SHEET.wide, SHEET.high, (c) => paintMarks(c, number), true), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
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
    if (mark) marks.set(name, onSheet(geometry, mark[1], mark[2] === "right" ? "x" : mark[2] === "left" ? "-x" : "-z", mark[1] === "sign" ? [0, 0, 1, 1] : undefined));
  }

  function build(car: Car, number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const group = new THREE.Group();
    for (const { name, geometry } of parts(car)) {
      const add = (material: THREE.Material, from = geometry) => { for (const g of from) group.add(mesh(name, g, material)); };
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
  void ofSaloon; void dotsWide;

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
