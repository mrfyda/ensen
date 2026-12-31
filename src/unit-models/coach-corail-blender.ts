// UNIT MODEL — CP's Corail coaches, exterior, as modelled in Blender: blender/cp-corail/ makes
// the shapes, with their sources; here they get their materials, their lettering and their lamps.
//
// Lettering, livery and wear are drawn after photographs on Wikimedia Commons of 2021 to 2023;
// the plate with the stations hung on their hooks in 2023. First class has the shapes of
// second in its own colour. ASSUMED: what is too small to read on the signs of the fairing.

import * as THREE from "three";

import { formsOf, looseOf, meshOf, onSheet, within } from "./blender-unit.ts";
import { COACH_M } from "./coach-corail.ts";
import { loadShapes, painted } from "./gltf.ts";
import { join } from "./joining.ts";
import { burning } from "./lamps.ts";
import { fillText, measureText } from "./lettering.ts";
import { litSaloon } from "./saloon.ts";
import { canvasTexture } from "./shapes.ts";
import { perText } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { At } from "./blender-unit.ts";
import type { Corail, CorailKind } from "./coach-corail.ts";
import type { OwnDoors } from "./doors.ts";
import type { Coat } from "./saloon.ts";
import type { Side } from "./shapes.ts";

const FILE = "assets/models/cp-corail.glbz";
/** From how far off the middle of a coach its lighter form will do (m): there its ribs are too narrow to be seen. */
const AFAR_M = 42;
const ROOF_RIB_M = 0.0379;
const LOW_M = 0.60, ROOF_M = 4.05;
/** Brownish, and they mirror a good deal: by eye, after coaches at Devesas in 2021. */
const COAT: Coat = [0.18, 0.172, 0.16];
/** The paints that are green on second class, and what they are on first. */
const PURPLE: Record<string, string> = { "#68a246": "#7d69bd", "#4d9a2c": "#6d55b5", "#3d6d28": "#4c3f7e" };
/** Whose shapes each kind has. */
const SHELL: Record<CorailKind, "second" | "bar"> = { second: "second", first: "second", bar: "bar" };
const ENDS = ["ahead", "behind"] as const;

const SHEET = { wide: 2048, high: 1024 };
const MARKS = {
  class2: [0, 0, 276, 360], class1: [284, 0, 276, 360], wifi: [560, 0, 384, 282], bike: [948, 0, 450, 360], brakes: [1406, 0, 372, 240],
  seats0: [0, 372, 512, 96], seats1: [520, 372, 512, 96], seats2: [1040, 372, 512, 96],
  speed: [520, 476, 504, 90], notes: [0, 580, 1260, 90], brake: [1032, 476, 300, 90], label: [1340, 476, 216, 90], lift: [1564, 372, 190, 120], water: [1762, 372, 160, 160],
  laptop: [1590, 560, 450, 360], logo: [400, 790, 420, 224], bar: [1240, 790, 330, 132],
} satisfies Record<string, At>;
/** The numbers of a train's coaches, a row each: on the plate in the middle, and on the cards by the doors. */
const uicAt = (i: number): At => [0, 682 + 56 * i, 392, 54], cardAt = (i: number): At => [400 + 116 * i, 682, 108, 90];
const FONT = "Helvetica, Arial, sans-serif", WHITE = "#e9eae6", YELLOW = "#d9a621";

/** A path from corners, and from curves where there are four or six numbers. */
function trace(ctx: CanvasRenderingContext2D, ...steps: number[][]): void {
  ctx.beginPath();
  steps.forEach((s, i) => { if (!i) ctx.moveTo(s[0], s[1]); else if (s.length === 2) ctx.lineTo(s[0], s[1]); else if (s.length === 4) ctx.quadraticCurveTo(s[0], s[1], s[2], s[3]); else ctx.bezierCurveTo(s[0], s[1], s[2], s[3], s[4], s[5]); });
}
/** Writes so that it is as wide as said, from its left. */
function fitted(ctx: CanvasRenderingContext2D, font: string, text: string, x: number, y: number, wide: number): void {
  ctx.save();
  ctx.translate(x, y); ctx.scale(wide / measureText(ctx, font, text).width, 1);
  fillText(ctx, font, text, 0, 0);
  ctx.restore();
}

/** Everything written on the coaches of a train; places and sizes are metres on the coach, measured off a door end square on. */
function paintMarks(ctx: CanvasRenderingContext2D, coaches: readonly Corail[]): void {
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  const PX = 0.000867;                                     // of the enlarged photograph the figures were traced on
  for (const [at, one] of [[MARKS.class2, false], [MARKS.class1, true]] as const) within(ctx, at, 0.46, () => {
    ctx.fillStyle = WHITE;
    ctx.save();
    ctx.translate(0.0, 0.0); ctx.scale(PX, PX);
    if (one) trace(ctx, [150, 548], [262, 548], [334, 33], [232, 33], [92, 105], [78, 210], [205, 158]);
    else trace(ctx, [47, 543], [63, 425], [75, 335, 160, 300], [325, 247], [355, 237, 360, 205], [364, 165], [368, 123, 330, 122], [255, 122], [215, 125, 210, 165], [207, 203], [97, 201], [102, 165], [120, 38, 255, 33], [380, 33], [488, 38, 483, 135], [475, 215], [465, 310, 385, 333], [215, 382], [180, 393, 178, 430], [176, 445], [437, 447], [424, 548]);
    ctx.fill();
    ctx.restore();
    fitted(ctx, `italic 300 0.112px "Helvetica Neue", ${FONT}`, "Classe", 0.026, 0.588, 0.335);
  });
  within(ctx, MARKS.wifi, 0.68, () => {
    ctx.translate(0.0715, -0.011); ctx.scale(0.001837, 0.00177);
    ctx.fillStyle = ctx.strokeStyle = WHITE; ctx.lineCap = "round"; ctx.lineWidth = 35;
    ctx.beginPath(); ctx.arc(51, 232, 44, 0, 7); ctx.fill();
    trace(ctx, [28, 37], [120, 28, 210, 85, 236, 180]); ctx.stroke();
    trace(ctx, [26, 121], [90, 112, 146, 146, 158, 212]); ctx.stroke();
    fitted(ctx, `italic 700 34px ${FONT}`, "FREE WI-FI", 124, 278, 198);
  });
  // Cut off by the pillar of the door, as photographed.
  within(ctx, MARKS.bike, 0.75, () => {
    const k = 0.00263;
    ctx.translate(-190 * k, 0.60 - 705 * k - 0.012); ctx.scale(k, k);
    ctx.strokeStyle = WHITE; ctx.lineWidth = 17; ctx.lineJoin = "round"; ctx.lineCap = "round";
    for (const x of [270, 489]) { ctx.beginPath(); ctx.arc(x, 631, 64, 0, 7); ctx.stroke(); }
    for (const path of [[[270, 631], [320, 494], [345, 494]], [[304, 537], [434, 540], [491, 632], [383, 632], [310, 543]], [[383, 632], [456, 500]], [[420, 495], [467, 495]]]) { trace(ctx, ...path); ctx.stroke(); }
  });
  // A portable computer on a socket.
  within(ctx, MARKS.laptop, 0.75, () => {
    ctx.strokeStyle = ctx.fillStyle = WHITE; ctx.lineWidth = 0.030; ctx.lineJoin = ctx.lineCap = "round";
    ctx.beginPath(); ctx.roundRect(0.215, 0.055, 0.32, 0.34, 0.045); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(0.165, 0.435, 0.42, 0.062, 0.03); ctx.stroke();
    trace(ctx, [0.375, 0.330], [0.375, 0.250], [0.375, 0.215, 0.410, 0.215], [0.440, 0.215, 0.440, 0.185], [0.440, 0.150]); ctx.stroke();
    ctx.fillRect(0.345, 0.300, 0.060, 0.045);
  });
  // Half of a large mark, dark, and the hollow of its other half in the band, which is as dark; heights are over the rail, lengths from the middle of the coach.
  within(ctx, MARKS.logo, 1.70, () => {
    const at = (...p: number[]) => p.map((v, i) => (i % 2 ? 3.005 - v : v + 10.12)), ink = "#2b313c", purple = PURPLE["#68a246"];
    ctx.fillStyle = ink; trace(ctx, at(-9.24, 3.005), at(-9.70, 3.005), at(-10.07, 3.0, -10.07, 2.60), at(-10.07, 2.13, -9.62, 2.13), at(-9.43, 2.13, -9.39, 2.30)); ctx.fill();
    ctx.fillStyle = purple; trace(ctx, at(-9.36, 2.745), at(-9.66, 2.745), at(-9.86, 2.745, -9.86, 2.58), at(-9.86, 2.415, -9.66, 2.415), at(-9.52, 2.415), at(-9.44, 2.415, -9.42, 2.49)); ctx.fill();
    trace(ctx, at(-9.06, 2.73), at(-8.66, 2.73), at(-8.46, 2.73, -8.46, 2.56), at(-8.46, 2.39, -8.66, 2.39), at(-9.00, 2.39), at(-9.08, 2.39, -9.12, 2.32)); ctx.fill();
  });
  within(ctx, MARKS.bar, 1.10, () => { ctx.fillStyle = WHITE; fitted(ctx, `700 0.475px ${FONT}`, "BAR", 0.05, 0.39, 1.0); });
  within(ctx, MARKS.brakes, 0.31, () => {
    ctx.strokeStyle = ctx.fillStyle = "#c9c6c0"; ctx.lineWidth = 0.004;
    for (let i = 0; i < 3; i++) {
      const y = 0.012 + 0.059 * i;
      ctx.strokeRect(0.012, y, 0.286, 0.059); ctx.beginPath(); ctx.moveTo(0.092, y); ctx.lineTo(0.092, y + 0.059); ctx.moveTo(0.19, y); ctx.lineTo(0.19, y + 0.059); ctx.stroke();
      fillText(ctx, `700 0.042px ${FONT}`, `R${i + 1}`, 0.024, y + 0.045);
      if (i === 1) fillText(ctx, `700 0.042px ${FONT}`, "E", 0.112, y + 0.045);
    }
  });
  [["seats0", "71 - 118"], ["seats1", "11 - 68"], ["seats2", "11 - 56"]].forEach(([at, text]) => within(ctx, MARKS[at as "seats0"], 0.64, () => {
    ctx.strokeStyle = ctx.fillStyle = WHITE; ctx.lineWidth = 0.014; ctx.lineJoin = ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(0.078, 0.018, 0.0095, 0, 7); ctx.fill();
    trace(ctx, [0.071, 0.038], [0.066, 0.074], [0.036, 0.074], [0.030, 0.104]); ctx.stroke();
    trace(ctx, [0.086, 0.058], [0.082, 0.088], [0.050, 0.088]); ctx.lineWidth = 0.006; ctx.stroke();
    fitted(ctx, `italic 700 0.097px ${FONT}`, text, 0.108, 0.104, text.length > 7 ? 0.49 : 0.43);
  }));
  within(ctx, MARKS.speed, 0.84, () => {
    ctx.fillStyle = YELLOW; fitted(ctx, `700 0.165px ${FONT}`, "200", 0.02, 0.134, 0.30);
    ctx.fillStyle = "#b5311f"; ctx.fillRect(0.35, 0.02, 0.10, 0.112);
    ctx.fillStyle = YELLOW; fitted(ctx, `700 0.062px ${FONT}`, "km/h", 0.48, 0.066, 0.17); fitted(ctx, `700 0.062px ${FONT}`, "RIC", 0.48, 0.132, 0.12);
  });
  within(ctx, MARKS.notes, 2.10, () => { ctx.fillStyle = YELLOW; fitted(ctx, `600 0.105px ${FONT}`, "REV", 0.10, 0.112, 0.24); fitted(ctx, `600 0.105px ${FONT}`, "E . 20 - 4 - 21", 0.46, 0.112, 0.80); fitted(ctx, `600 0.105px ${FONT}`, "EMEF", 1.45, 0.112, 0.46); });
  within(ctx, MARKS.brake, 0.50, () => { ctx.strokeStyle = ctx.fillStyle = "#d6d4cd"; ctx.lineWidth = 0.010; ctx.strokeRect(0.02, 0.016, 0.115, 0.116); fillText(ctx, `700 0.105px ${FONT}`, "C", 0.041, 0.112); fitted(ctx, `700 0.066px ${FONT}`, "KE-GPR", 0.17, 0.098, 0.27); });
  within(ctx, MARKS.label, 0.36, () => { ctx.fillStyle = "#d6d4cd"; ctx.fillRect(0.02, 0.008, 0.32, 0.134); ctx.fillStyle = "#131415"; ctx.fillRect(0.045, 0.024, 0.27, 0.102); });
  within(ctx, MARKS.lift, 0.094, () => {
    ctx.fillStyle = "#24386e"; ctx.fillRect(0, 0, 0.094, 0.06);
    ctx.fillStyle = "#e0b428"; ctx.fillRect(0.010, 0.012, 0.074, 0.010); trace(ctx, [0.047, 0.025], [0.066, 0.053], [0.028, 0.053]); ctx.fill();
  });
  within(ctx, MARKS.water, 0.10, () => {
    ctx.strokeStyle = ctx.fillStyle = YELLOW; ctx.lineWidth = 0.008;
    ctx.beginPath(); ctx.arc(0.05, 0.030, 0.0155, 0, 7); ctx.stroke();
    fitted(ctx, `700 0.034px ${FONT}`, "ÁGUA", 0.010, 0.092, 0.080);
  });
  // White on blue; of the number the last seven figures are underlined.
  coaches.forEach(({ uic, number }, i) => {
    within(ctx, uicAt(i), 0.98, () => {
      ctx.fillStyle = WHITE;
      const font = `500 0.098px ${FONT}`, [, before, own] = /^(\d+ \d+ )(.*)$/.exec(uic)!, a = measureText(ctx, font, before).width, b = measureText(ctx, font, own).width, x = 0.49 - (a + b) / 2;
      fillText(ctx, font, before, x, 0.092); fillText(ctx, font, own, x + a, 0.092);
      ctx.fillRect(x + a, 0.108, b, 0.007);
    });
    within(ctx, cardAt(i), 0.17, () => { ctx.fillStyle = WHITE; fitted(ctx, `700 0.120px ${FONT}`, String(number).padStart(3, "0"), 0.012, 0.114, 0.146); });
  });
}

/** What hangs on the hooks: where the train runs, there and back. */
function paintRoute(ctx: CanvasRenderingContext2D, route: string): void {
  within(ctx, [0, 0, 768, 296], 0.745, () => {
    ctx.fillStyle = "#1c43c0"; ctx.fillRect(0, 0, 0.745, 0.288);
    ctx.fillStyle = WHITE; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    fitted(ctx, `italic 600 0.034px ${FONT}`, "Intercidades", 0.235, 0.054, 0.185);
    trace(ctx, [0.436, 0.054], [0.447, 0.018], [0.458, 0.018], [0.447, 0.054]); ctx.fill();
    ctx.strokeStyle = WHITE; ctx.lineWidth = 0.010; trace(ctx, [0.500, 0.022], [0.470, 0.018, 0.464, 0.036], [0.462, 0.050, 0.490, 0.050]); ctx.stroke();
    ctx.textAlign = "center"; fillText(ctx, `500 0.052px ${FONT}`, route, 0.372, 0.138, 0.68);
  });
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** How dirty a coach's sides are, from the foot of the fairing to the roof: brake dust by the bogies, soot off the roof, runs from the gutter and under the windows, hands and feet at the doors. */
function paintWear(ctx: CanvasRenderingContext2D): void {
  const { width, height } = ctx.canvas, tall = ROOF_M - LOW_M, Y = (y: number) => ROOF_M - y;
  ctx.fillStyle = "rgb(34,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / COACH_M, 0, 0, height / tall, width / 2, 0);
  ctx.globalCompositeOperation = "lighter";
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
  run(0, COACH_M, ROOF_M, 3.15, 0.34);
  run(0, COACH_M, 1.02, 1.35, 0.20);
  for (let i = 0; i < 300; i++) run(rnd(-12.4, 12.4), rnd(0.02, 0.35), 3.20, rnd(3.02, 3.13), rnd(0.05, 0.22));
  for (let i = 0; i < 260; i++) run(rnd(-10.2, 10.2), rnd(0.006, 0.05), 3.13, rnd(2.0, 2.9), rnd(0.03, 0.15));
  for (let i = 0; i < 300; i++) run(rnd(-10.2, 10.2), rnd(0.006, 0.05), 1.94, rnd(1.2, 1.8), rnd(0.03, 0.17));
  for (let i = 0; i < 130; i++) spot(rnd(-10.2, 10.2), rnd(1.2, 1.9), rnd(0.05, 0.6), rnd(0.02, 0.12), rnd(0.03, 0.13));
  for (let i = 0; i < 200; i++) run(rnd(-7.4, 7.4), rnd(0.01, 0.2), 0.95, rnd(0.62, 0.8), rnd(0.03, 0.16));
  for (const e of [-1, 1]) {
    for (let i = 0; i < 70; i++) { const x = (Math.random() + Math.random() + Math.random() - 1.5) * 2; run(e * 9 + x, rnd(0.1, 0.7), 0.98, rnd(1.1, 1.6) - Math.abs(x) * 0.08, rnd(0.03, 0.12)); }
    run(e * 13.0, 0.5, 3.6, 0.7, 0.30);
    run(e * 10.95, 1.1, 1.13, 1.5, 0.22);
    spot(e * 11.2, 1.85, 0.16, 0.4, 0.14);
    for (const x of [10.42, 11.50]) run(e * x, 0.09, 3.1, 0.8, 0.22);
    for (let i = 0; i < 30; i++) run(e * rnd(11.6, 12.9), rnd(0.01, 0.06), rnd(1.9, 3.0), rnd(0.8, 1.8), rnd(0.03, 0.12));
  }
}

/** The same shapes with each corner's green turned to the colour of first class. */
function inPurple(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const was = g.getAttribute("color");
  if (!was) return g;
  const out = new THREE.BufferGeometry(), colour = new Uint16Array(was.array as Uint16Array), light = (hex: string) => new THREE.Color(hex).toArray().map((v) => Math.round(v * 65535)), turns = Object.entries(PURPLE).map((pair) => pair.map(light));
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  out.setIndex(g.index);
  out.userData = g.userData;
  for (let i = 0; i < colour.length; i += 4) for (const [from, to] of turns) if (from.every((v, k) => Math.abs(v - colour[i + k]) < 260)) colour.set(to, i);
  return out.setAttribute("color", new THREE.BufferAttribute(colour, 4, true));
}

/** Puts coaches together from the shapes of the file. As `corailCoaches`: `leads` is the end that goes first, and the last coach of a train has its lamps lit and lets its coupling hang; `route` is what its plates say. */
export type MakeCoach = (coach: Corail, leads: Side, last: boolean, route?: string) => THREE.Group;

export async function blenderCoaches(coaches: readonly Corail[]): Promise<MakeCoach> {
  const shapes = await loadShapes(FILE), { lit, lamps, glass } = litSaloon(0xfff0d2, 2.1), flat = looseOf(shapes);
  const own = painted(weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
    soiling: canvasTexture(4096, 512, paintWear, false), lengthM: COACH_M, low: LOW_M, high: ROOF_M, grime: 0.95, dust: 0.28, wave: 0.016, dirt: 0x5a4c3c,
  }), ROOF_RIB_M);
  const M = { glass: glass(0x070605, 0.93, { coat: COAT }), inside: lit(0xffffff, { vertexColors: true }), lamps, tail: burning(0xff1a0e, 2.6) };
  const perKind = <T>(make: (kind: CorailKind) => T) => Object.fromEntries((["second", "first", "bar"] as const).map((kind) => [kind, make(kind)])) as Record<CorailKind, T>;
  /** What stands in a saloon and its lamps, drawn as one. */
  const saloons = perKind((kind) => join([
    ...flat.get(`${kind}.lit`)!.map((geometry) => ({ geometry, material: M.inside })), ...flat.get(`${kind}.lamp`)!.map((geometry) => ({ geometry, material: M.lamps })),
  ]));
  /** A coach's painted shapes in its two forms, of which leaves, lenses, couplings and hoses may be left out. */
  const solid = perKind((kind) => ["", "-afar"].map((form) => formsOf(new Map([...shapes].flatMap(([full, all]) => {
    const [of, name] = full.split(".");
    if (of !== SHELL[kind] || name.endsWith("-afar") || !/^(body|door-.*(thin|wide)|lens-.*|(free|held|coupled)-\w+)$/.test(name)) return [];
    const some = shapes.get(`${full}${form}`) ?? all;
    return [[name, kind === "second" ? some : some.map(inPurple)] as const];
  })))));
  const over = { transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
  const letters = new THREE.MeshStandardMaterial({ map: canvasTexture(SHEET.wide, SHEET.high, (c) => paintMarks(c, coaches), true), ...over });
  const routes = perText((route) => new THREE.MeshStandardMaterial({ map: canvasTexture(768, 296, (c) => paintRoute(c, route), true), ...over }));

  /** Where on the sheet a piece of lettering of a coach is. */
  const placeOf = (what: string, end: string | undefined, kind: CorailKind, index: number): At => {
    if (what === "uic") return uicAt(index);
    if (what === "card") return cardAt(index);
    if (what === "class") return kind === "second" ? MARKS.class2 : MARKS.class1;
    if (what === "under") return end === "ahead" || kind === "first" ? MARKS.wifi : kind === "bar" ? MARKS.laptop : MARKS.bike;
    if (what === "seats") return kind === "second" ? (end === "ahead" ? MARKS.seats0 : MARKS.seats1) : MARKS.seats2;
    return MARKS[what as "speed"];
  };
  const marks = new Map<string, THREE.BufferGeometry[]>();
  /** All the patches of lettering of a coach, each over its place on the sheet, but for the plates of the route. */
  const lettering = (kind: CorailKind, index: number, route: boolean): THREE.BufferGeometry[] => {
    const key = `${route ? kind : `${kind} ${index}`} ${route}`;
    if (!marks.has(key)) marks.set(key, [...shapes].flatMap(([full, [geometry]]) => {
      const [of, name] = full.split("."), [, what, end, side] = /^mark-([a-z]+)(?:-(ahead|behind))?(?:-(right|left))?$/.exec(name) ?? [];
      if (of !== SHELL[kind] || !what || (what === "route") !== route) return [];
      // The bicycle rides out of the coach on either side, and the bar's mark is turned about as well.
      const g = geometry.clone(), along = side ? (side === "right" || (what === "under" && end === "behind" && kind === "second") || what === "logo" ? "x" : "-x") : end === "ahead" ? "-z" : (_x: number, _y: number, z: number) => z;
      return [route ? onSheet(g, along, [0, 0, 1, 1], 1, 1) : onSheet(g, along, placeOf(what, end, kind, index), SHEET.wide, SHEET.high)];
    }));
    return marks.get(key)!;
  };
  const joined = new Map<string, ReturnType<typeof join>>();
  const written = (kind: CorailKind, index: number, route?: string) => {
    const key = `${kind} ${index} ${route}`;
    if (!joined.has(key)) { const material = route === undefined ? letters : routes(route); joined.set(key, join(lettering(kind, index, route !== undefined).map((geometry) => ({ geometry, material })))); }
    return joined.get(key)!;
  };

  return (coach, leads, last, route = "Lisboa - Porto - Lisboa") => {
    const { kind } = coach, index = coaches.indexOf(coach), of = SHELL[kind], group = new THREE.Group(), shut = new THREE.Group(), ajar = new THREE.Group(), [front, back] = leads > 0 ? ENDS : [...ENDS].reverse();
    const without = (name: string) => {
      const [what, end] = name.split("-");
      if (what === "lens") return last && name.includes(back);
      if (what === "coupled") return end !== front;
      if (what === "held") return last && end === back;
      if (what === "free") return !(last && end === back);
      return false;
    };
    const bodyOf = (more: (name: string) => boolean) => {
      const body = new THREE.LOD();
      solid[kind].forEach((form, i) => body.addLevel(meshOf("body", form((name) => without(name) || more(name)), own), i * AFAR_M, 0.06));
      return body;
    };
    shut.add(bodyOf(() => false));
    ajar.add(bodyOf((name) => name.startsWith("door")));
    for (const [full, geometry] of shapes) {
      const [whose, name] = full.split(".");
      if (whose !== of) continue;
      if (/^door-.*(thin|wide)$/.test(name)) for (const g of geometry) ajar.add(meshOf(name, kind === "second" ? g : inPurple(g), own));
      else if (name.endsWith("glass")) for (const to of [shut, ajar]) for (const g of flat.get(full)!) to.add(meshOf(name, g, M.glass));
      else if (last && name.startsWith(`lens-tail-${back}`)) for (const g of geometry) group.add(meshOf(name, g, M.tail));
    }
    for (const { geometry, material } of [...saloons[kind], ...written(kind, index), ...written(kind, index, route)]) group.add(meshOf(material.userData.saloon ? "lit" : "mark", geometry, material));
    // Any length will do for leaves that fold.
    const doors: OwnDoors = { shut, ajar };
    Object.assign(group.userData, { leafM: 1, middleM: 0, doors });
    group.add(shut);
    group.rotation.y = leads > 0 ? 0 : Math.PI;
    return new THREE.Group().add(group);
  };
}
