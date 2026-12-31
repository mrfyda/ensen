// UNIT MODEL — JR West KiHa 120 of the 300s, exterior, as modelled in Blender: blender/jrw-kiha120/
// makes the shapes, with their sources; here they get their materials, their lettering and their lamps.
//
// Lettering, signs and wear are drawn after photographs on Wikimedia Commons: 329 at Itoigawa in 2024, 341 at
// Minami-Otari in 2024, 336 at Tsuyama in 2023, and 354 at Itoigawa in 2015 for what is written small on its side.

import * as THREE from "three";

import { looseOf, meshOf, onSheet, within } from "./blender-unit.ts";
import { doorLamps } from "./doors.ts";
import { loadShapes, painted } from "./gltf.ts";
import { join } from "./joining.ts";
import { burning } from "./lamps.ts";
import { litSaloon } from "./saloon.ts";
import { canvasTexture } from "./shapes.ts";
import { perText } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { Trip, UnitModel } from "../content/trains.ts";
import type { At } from "./blender-unit.ts";

const FILE = "assets/models/jrw-kiha120.glbz", TYPE = "assets/fonts/zen-kiha-700.ttf";
export const UNIT_M = 16.3, BODY_M = 15.8;
const BOGIE_GAP_M = 10.8, RIB_M = 0.076, LOW_M = 0.4, ROOF_M = 3.75;
/** From how far off its lighter form will do (m). */
const AFAR_M = 34;
/** What its panes mirror; those of the saloon somewhat less than the screens. By eye. */
const COAT = [0.08, 0.10, 0.10] as const;
/** Over where its end 2 goes ahead: that end faces east at Itoigawa, on 329 and on 354. */
const TWO_LEADS_TO = "Itoigawa";

/** Of the cars that are kept at Itoigawa, the two that are painted alike. */
const NUMBERS = [329, 341];
/** What a sign says of the stations where these trains turn; and at which end of it they stand. */
const SIGNED: Record<string, [name: string, latin: string]> = { Itoigawa: ["糸魚川", "Itoigawa"], "Minami-Otari": ["南小谷", "Minami-Otari"], Hiraiwa: ["平岩", "Hiraiwa"] };

/** Where each piece of lettering is on its sheet. */
const SHEET = { wide: 2048, high: 1100 };
const MARKS = {
  number: [0, 0, 1040, 132], depot: [1050, 0, 420, 268], s: [1480, 0, 168, 168], valves: [1660, 0, 360, 135],
  board: [0, 280, 678, 480], end2: [690, 280, 660, 288], end1: [690, 580, 660, 288], worn: [0, 770, 680, 148], doors: [1360, 280, 235, 720], seats: [1610, 280, 435, 525],
} satisfies Record<string, At>;
const INK = "#26262a";

type Ctx = CanvasRenderingContext2D;
type Line = readonly (readonly [number, number])[];

/** What is written on the car itself is made of strokes of one width with round corners: 354 on its side, 329 on its gangplate. */
const STROKES: Record<string, Line[]> = {
  "0": [[[0.5, 0], [1, 0], [1, 1], [0, 1], [0, 0], [0.5, 0]]], "1": [[[0.3, 0.16], [0.62, 0], [0.62, 1]]], "2": [[[0, 0.2], [0, 0], [1, 0], [1, 0.46], [0, 0.6], [0, 1], [1, 1]]],
  "3": [[[0, 0.16], [0, 0], [1, 0], [1, 0.48], [0.3, 0.48]], [[0.6, 0.48], [1, 0.48], [1, 1], [0, 1], [0, 0.84]]], "4": [[[0.76, 1], [0.76, 0], [0.6, 0], [0, 0.74], [1, 0.74]]],
  "5": [[[0.94, 0], [0.06, 0], [0.03, 0.42], [1, 0.40], [1, 1], [0, 1], [0, 0.84]]], "6": [[[0.95, 0.12], [0.95, 0], [0, 0], [0, 1], [1, 1], [1, 0.44], [0, 0.44]]],
  "7": [[[0, 0], [1, 0], [0.4, 1]]], "8": [[[0.5, 0], [1, 0], [1, 1], [0, 1], [0, 0], [0.5, 0]], [[0, 0.48], [1, 0.48]]], "9": [[[1, 0.56], [0, 0.56], [0, 0], [1, 0], [1, 1], [0.05, 1], [0.05, 0.88]]],
  "-": [[[0.15, 0.52], [0.85, 0.52]]], キ: [[[0.08, 0.28], [0.92, 0.20]], [[0, 0.64], [1, 0.55]], [[0.40, 0], [0.62, 1]]], ハ: [[[0.32, 0.18], [0.26, 0.6], [0, 0.95]], [[0.66, 0.14], [0.78, 0.6], [1, 0.95]]],
};
/** Words of those, each letter so wide and high, from the left and the top. Gives where they end. */
function strokes(ctx: Ctx, text: string, x: number, y: number, w: number, h: number, thick: number, gap: number, round = 0.3): number {
  ctx.lineWidth = thick; ctx.lineJoin = "round"; ctx.lineCap = "butt";
  for (const ch of text) {
    if (ch === " ") { x += w * 0.6; continue; }
    const own = "キハ".includes(ch) ? w * 0.86 : w;
    for (const line of STROKES[ch]) {
      const at = line.map(([a, b]) => [x + thick / 2 + a * (own - thick), y + thick / 2 + b * (h - thick)] as const);
      ctx.beginPath(); ctx.moveTo(...at[0]);
      for (let i = 1; i < at.length - 1; i++) {
        const near = Math.min(...[at[i - 1], at[i + 1]].map((q) => Math.hypot(q[0] - at[i][0], q[1] - at[i][1])));
        ctx.arcTo(...at[i], ...at[i + 1], Math.min(round * Math.min(w, h), near * 0.45));
      }
      ctx.lineTo(...at.at(-1)!);
      ctx.stroke();
    }
    x += own + gap;
  }
  return x - gap;
}
/** ワンマン, "one man", as on its green board: round strokes of one width in a box so wide and high. */
function oneMan(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const each = w / 4, thick = h * 0.17, W = each * 0.80;
  ctx.lineWidth = thick; ctx.lineCap = ctx.lineJoin = "round";
  const draw = (k: number, ...lines: [string, ...number[]][][]) => { for (const line of lines) { ctx.beginPath(); for (const [how, ...p] of line) { const at = p.map((v, i) => (i % 2 ? y + v * h : x + k * each + each * 0.1 + v * W)) as [number, number, number, number]; if (how === "M") ctx.moveTo(at[0], at[1]); else if (how === "L") ctx.lineTo(at[0], at[1]); else ctx.quadraticCurveTo(...at); } ctx.stroke(); } };
  const n: [string, ...number[]][][] = [[["M", 0.08, 0.16], ["L", 0.36, 0.34]], [["M", 0.10, 0.92], ["Q", 0.78, 0.82, 0.96, 0.26]]];
  draw(0, [["M", 0.06, 0.44], ["L", 0.06, 0.12], ["L", 0.94, 0.12], ["Q", 0.94, 0.74, 0.34, 0.94]]);
  draw(1, ...n);
  draw(2, [["M", 0.04, 0.14], ["L", 0.96, 0.14], ["Q", 0.80, 0.50, 0.44, 0.68]], [["M", 0.24, 0.48], ["L", 0.66, 0.92]]);
  draw(3, ...n);
}

/** Words round a place, so high (m), narrower than they are by nature by so much. Letters less than a pixel high are not to be trusted, before they are scaled. */
function say(ctx: Ctx, text: string, x: number, y: number, high: number, colour: string, narrow = 1): void {
  ctx.save();
  ctx.translate(x, y); ctx.scale((narrow * high) / 100, high / 100);
  ctx.font = "700 100px KiHa, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = colour;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function paintMarks(ctx: Ctx, number: string): void {
  within(ctx, MARKS.number, 1.04, () => { ctx.strokeStyle = INK; const from = strokes(ctx, "キハ", 0.045, 0.026, 0.066, 0.078, 0.0135, 0.016); strokes(ctx, `120 ${number}`, from + 0.028, 0.026, 0.098, 0.078, 0.0150, 0.020); });
  within(ctx, MARKS.depot, 0.21, () => {
    say(ctx, "金", 0.032, 0.036, 0.052, INK); say(ctx, "トヤ", 0.105, 0.036, 0.024, INK); say(ctx, "定員105", 0.052, 0.105, 0.024, INK);
  });
  within(ctx, MARKS.s, 0.084, () => { ctx.strokeStyle = INK; ctx.lineWidth = 0.0042; ctx.strokeRect(0.006, 0.006, 0.072, 0.072); say(ctx, "S", 0.042, 0.044, 0.066, INK); });
  within(ctx, MARKS.valves, 0.24, () => say(ctx, "制御弁", 0.12, 0.047, 0.070, "#d9d8cf"));
  for (const end of [2, 1] as const) within(ctx, MARKS[`end${end}`], 0.33, () => {
    ctx.strokeStyle = INK;
    const from = strokes(ctx, "キハ", 0.046, 0.020, 0.026, 0.040, 0.0062, 0.004, 0.2);
    strokes(ctx, `120-${number}`, from + 0.004, 0.014, 0.025, 0.048, 0.0072, 0.0075, 0.42);
    const x = end === 2 ? 0.135 : 0.215;
    ctx.lineWidth = 0.0042; ctx.beginPath(); ctx.arc(x, 0.108, 0.0205, 0, 7); ctx.stroke();
    say(ctx, String(end), x, 0.1085, 0.034, INK);
  });
  // Where the coupled car's plate rubs on this one.
  within(ctx, MARKS.worn, 0.43, () => {
    for (let i = 0; i < 90; i++) { ctx.fillStyle = `rgba(44,46,44,${rnd(0.05, 0.22)})`; ctx.beginPath(); ctx.ellipse(rnd(0.05, 0.38), 0.05 + rnd(-0.022, 0.018), rnd(0.03, 0.09), rnd(0.003, 0.011), rnd(-0.12, 0.12), 0, 7); ctx.fill(); }
    // Down to the primer in two places, and to the metal in those.
    for (const [x, y, w, h, dark] of [[0.135, 0.058, 0.072, 0.0085, -0.45], [0.315, 0.044, 0.038, 0.0110, 0.15]]) {
      ctx.fillStyle = "#c3a598"; ctx.beginPath(); for (let i = 0; i <= 24; i++) { const a = (i / 24) * 2 * Math.PI, r = 1 + rnd(-0.16, 0.16); ctx.lineTo(x + Math.cos(a) * w * r, y + Math.sin(a) * h * r - Math.cos(a) * w * 0.05); } ctx.fill();
      ctx.fillStyle = "#463630"; ctx.beginPath(); for (let i = 0; i <= 16; i++) { const a = (i / 16) * 2 * Math.PI, r = 1 + rnd(-0.25, 0.25); ctx.lineTo(x + w * dark + Math.cos(a) * w * 0.42 * r, y + 0.002 + Math.sin(a) * h * 0.55 * r); } ctx.fill();
    }
  });
  const lines = (all: [text: string, high: number, colour: string, y: number][], x: number) => { for (const [text, high, colour, y] of all) say(ctx, text, x, y, high, colour); };
  within(ctx, MARKS.board, 0.339, () => {
    ctx.fillStyle = "#ecebe6"; ctx.fillRect(0, 0, 1, 1);
    lines([["ワンマン運転時は", 0.029, "#2c2c2e", 0.030], ["後乗り 前降り", 0.049, "#cf2430", 0.082], ["2両ワンマンの時", 0.023, "#2c2c2e", 0.134], ["後ろの車両のドアは", 0.027, "#cf2430", 0.168], ["開きません", 0.027, "#cf2430", 0.204]], 0.1695);
  });
  within(ctx, MARKS.doors, 0.235, () => {
    const card = (y: number, h: number, x = 0.022, w = 0.190) => { ctx.fillStyle = "#eceae4"; ctx.beginPath(); ctx.roundRect(x, y, w, h, 0.008); ctx.fill(); };
    ctx.fillStyle = "#26282b"; ctx.beginPath(); ctx.roundRect(0.030, 0.085, 0.080, 0.125, 0.008); ctx.fill();
    ctx.fillStyle = "#ecebe6"; ctx.beginPath(); ctx.arc(0.070, 0.115, 0.011, 0, 7); ctx.fill(); ctx.fillRect(0.060, 0.130, 0.020, 0.045);
    card(0.235, 0.255); ctx.fillStyle = "#edc21a"; ctx.beginPath(); ctx.roundRect(0.022, 0.235, 0.190, 0.085, 0.008); ctx.fill();
    ctx.fillStyle = "#26282b"; ctx.fillRect(0.098, 0.247, 0.038, 0.062); ctx.fillStyle = "#edc21a"; ctx.fillRect(0.114, 0.252, 0.006, 0.052);
    card(0.505, 0.135);
    lines([["ステップに", 0.021, "#cf2430", 0.350], ["立たないで", 0.021, "#cf2430", 0.380], ["ください", 0.021, "#cf2430", 0.410], ["ドアは手で", 0.021, "#cf2430", 0.532], ["押して開けて", 0.021, "#cf2430", 0.562], ["ください", 0.021, "#cf2430", 0.592]], 0.117);
  });
  within(ctx, MARKS.seats, 0.29, () => {
    ctx.fillStyle = "#0f9a63"; ctx.beginPath(); ctx.roundRect(0, 0, 0.29, 0.268, 0.012); ctx.fill();
    ctx.fillStyle = "#d4242f"; ctx.fillRect(0, 0.277, 0.29, 0.073);
    lines([["優先座席", 0.054, "#f3f4ee", 0.044], ["Priority Seat", 0.022, "#f3f4ee", 0.088]], 0.145);
    for (let i = 0; i < 5; i++) { const x = 0.022 + i * 0.050; ctx.fillStyle = "#f3f4ee"; ctx.fillRect(x, 0.115, 0.044, 0.094); ctx.fillStyle = "#0f7d74"; ctx.beginPath(); ctx.arc(x + 0.019, 0.135, 0.0085, 0, 7); ctx.fill(); ctx.fillRect(x + 0.012, 0.146, 0.013, 0.032); ctx.fillRect(x + 0.012, 0.172, 0.024, 0.009); ctx.fillRect(x + 0.028, 0.172, 0.008, 0.026); }
    // What is written small on it no photograph shows.
    ctx.fillStyle = "#cfe8da"; for (let i = 0; i < 3; i++) ctx.fillRect(0.022, 0.222 + i * 0.014, 0.244 - i * 0.03, 0.005);
    ctx.fillStyle = "#f0c9cb"; for (let i = 0; i < 2; i++) ctx.fillRect(0.022, 0.298 + i * 0.018, 0.244 - i * 0.05, 0.007);
  });
}

/** Where the train goes, by both of the stations between which it runs: 糸魚川⇔南小谷. */
function paintWay(ctx: Ctx, [from, to]: string[]): void {
  ctx.scale(1116 / 0.558, 1116 / 0.558);
  ctx.fillStyle = "#070b0c"; ctx.fillRect(0, 0, 1, 1);
  ctx.fillStyle = ctx.strokeStyle = "#f4f7ee"; 
  for (const [end, x] of [[from, 0.140], [to, 0.412]] as const) {
    const [name, latin] = SIGNED[end];
    say(ctx, name, x, 0.062, 0.098, "#f4f7ee", name.length > 2 ? 0.66 : 0.80);
    say(ctx, latin, x, 0.137, 0.033, "#f4f7ee");
  }
  ctx.lineWidth = 0.0085; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const line of [[[0.240, 0.068], [0.312, 0.068]], [[0.258, 0.050], [0.239, 0.068], [0.258, 0.086]], [[0.294, 0.050], [0.313, 0.068], [0.294, 0.086]]]) { ctx.beginPath(); for (const [x, y] of line) ctx.lineTo(x, y); ctx.stroke(); }
}

function paintAlone(ctx: Ctx): void {
  ctx.fillStyle = "#e9efe6"; ctx.fillRect(0, 0, 792, 228);
  ctx.fillStyle = "#128a5e"; ctx.beginPath(); ctx.roundRect(14, 14, 764, 200, 18); ctx.fill();
  ctx.strokeStyle = "#f2f6ee";
  oneMan(ctx, 40, 44, 712, 140);
}

/** Along the left side, from its end ahead; the right has the same from the other end. */
const DOORS = [5.92, -6.75], WINDOWS = [4.26, 2.35, 0.82, -0.71, -2.25, -3.78, -5.08];
/** How dirty it is over its length and height, both sides on one picture: brake dust low down, runs under the windows and the gutter, hands and feet at the doors, rain and rust off the moulding at each end. */
function paintWear(ctx: Ctx): void {
  const { width, height } = ctx.canvas, tall = ROOF_M - LOW_M;
  ctx.fillStyle = "rgb(22,0,0)"; ctx.fillRect(0, 0, width, height);
  // The picture begins again at the middle of the car, where x is nought.
  for (const shift of [0, UNIT_M]) {
    ctx.setTransform(width / UNIT_M, 0, 0, height / tall, (shift * width) / UNIT_M, 0);
    ctx.globalCompositeOperation = "lighter";
    const Y = (y: number) => ROOF_M - y;
    const run = (x: number, w: number, from: number, to: number, strength: number) => {
      const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
      g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(x - w / 2, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
    };
    run(0, UNIT_M, LOW_M, 1.35, 0.44); run(0, UNIT_M, LOW_M, 1.9, 0.13); run(0, UNIT_M, ROOF_M, 3.40, 0.30);
    for (const b of [-5.4, 5.4]) for (let i = 0; i < 60; i++) { const x = (Math.random() + Math.random() - 1) * 2.2; run(b + x, rnd(0.08, 0.5), LOW_M, rnd(1.1, 1.75), rnd(0.03, 0.12)); }
    for (let i = 0; i < 200; i++) run(rnd(-7.4, 7.4), rnd(0.006, 0.045), 3.32, rnd(2.8, 3.2), rnd(0.05, 0.2));
    for (const s of [1, -1]) for (const x of WINDOWS) for (let i = 0; i < 26; i++) run(s * x + rnd(-0.6, 0.6), rnd(0.006, 0.03), 1.97, rnd(1.3, 1.85), rnd(0.04, 0.17));
    for (const s of [1, -1]) for (const x of DOORS) { run(s * x, 1.0, 0.92, 1.3, 0.25); for (const e of [-0.48, 0.48]) run(s * x + e, 0.09, 3.1, 1.1, 0.2); }
    for (const s of [1, -1]) { run(s * 7.72, 0.40, 3.75, 3.45, 0.35); for (let i = 0; i < 24; i++) run(s * rnd(7.40, 7.92), rnd(0.008, 0.04), 3.5, rnd(2.2, 3.3), rnd(0.05, 0.22)); run(s * 7.85, 0.16, LOW_M, 1.35, 0.30); }
  }
}

/** The letters of its signs, which no system is sure to have. */
async function lettersThere(): Promise<void> {
  const { fonts } = document;
  if (!fonts || [...fonts].some(({ family }) => family === "KiHa")) return;
  try { fonts.add(await new FontFace("KiHa", await (await fetch(TYPE)).arrayBuffer(), { weight: "700" }).load()); } catch (err) { console.warn(`${TYPE} did not come`, err); }
}

export default async (): Promise<UnitModel> => {
  const [shapes] = await Promise.all([loadShapes(FILE), lettersThere()]), { lit, lamps, glass } = litSaloon(0xfff4dc, 1.3, 3.4), flat = looseOf(shapes);
  const soiling = canvasTexture(2048, 512, paintWear, false);
  soiling.wrapS = THREE.RepeatWrapping;
  const body = painted(weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), { soiling, lengthM: UNIT_M, low: LOW_M, high: ROOF_M, grime: 1, dust: 0.5, wave: 0.02, dirt: 0x5a4c3c }), RIB_M);
  const M = {
    glass: glass(0x07100d, 0.56, { coat: COAT, flat: true, specularIntensity: 0.85 }), screen: glass(0x07100f, 0.54, { coat: COAT, flat: true }),
    inside: lit(0x868686, { vertexColors: true, side: THREE.DoubleSide }), lamps,
    head: burning(0xfff6e2, 4), fog: burning(0xff5a04, 1.25), tail: burning(0xff0a05, 1.7), door: burning(0xff0a05, 1.7),
  };
  /** What stands in the saloon and its lamps, drawn as one. */
  const saloon = join([...flat.get("car.lit")!.map((geometry) => ({ geometry, material: M.inside })), ...flat.get("car.lamp")!.map((geometry) => ({ geometry, material: M.lamps }))]);
  const letters = perText((number) => new THREE.MeshStandardMaterial({ map: canvasTexture(SHEET.wide, SHEET.high, (c) => paintMarks(c, number), true), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  const way = perText((ends) => new THREE.MeshBasicMaterial({ map: canvasTexture(1116, 328, (c) => paintWay(c, ends.split(" ")), true) }));
  const alone = new THREE.MeshBasicMaterial({ map: canvasTexture(792, 228, paintAlone, true) });

  // Each piece of lettering over its place on the sheet: a side is read along the car or against it, an end from before it.
  const marks = new Map<string, THREE.BufferGeometry>();
  for (const [name, [from]] of shapes) {
    const [, what] = /mark-?([a-z]*\d?)/.exec(name) ?? [];
    if (what === undefined) continue;
    const end = /-([12])$/.exec(name)?.[1], along = /left/.test(name) ? "-x" : /right/.test(name) ? "x" : what === "valves" ? "-x" : end === "1" ? (_: number, __: number, z: number) => z : "-z";
    const of = what === "" ? "doors" : what.startsWith("board") ? "board" : what === "end" ? `end${end}` : what;
    marks.set(name, what === "way" || what === "alone" ? onSheet(from.clone(), along, [0, 0, 1, 1], 1, 1) : onSheet(from.clone(), along, MARKS[of as keyof typeof MARKS], SHEET.wide, SHEET.high));
  }

  function build(number: string, ahead: "1" | "2", first: boolean, last: boolean, ends: string): THREE.Group {
    const group = new THREE.Group(), forms = new THREE.LOD(), lenses: Record<"right" | "left", THREE.Mesh[]> = { right: [], left: [] };
    for (const [form, from] of [["body", 0], ["body-afar", AFAR_M]] as const) forms.addLevel(new THREE.Group().add(...shapes.get(`car.${form}`)!.map((g) => meshOf(form, g, body))), from, 0.06);
    group.add(forms);
    Object.assign(group.userData, { leafM: 0.43, middleM: 0 });
    for (const [full, geometry] of shapes) {
      const name = full.slice(4);
      if (name.startsWith("body")) continue;
      const add = (material: THREE.Material, from = geometry) => { for (const g of from) group.add(meshOf(name, g, material)); };
      const [, lens, end] = /^lens-(head|fog|tail)-(\d)/.exec(name) ?? [];
      if (name.startsWith("mark-way")) add(way(ends), [marks.get(full)!]);
      else if (name.startsWith("mark-alone")) add(alone, [marks.get(full)!]);
      else if (name.includes("mark")) add(letters(number), [marks.get(full)!]);
      else if (lens === "tail") add(last && end !== ahead ? M.tail : body);
      else if (lens) add(first && end === ahead ? M[lens as "head"] : body);
      else if (name.startsWith("lens-door")) lenses[name.includes("right") ? "right" : "left"].push(...geometry.map((g) => meshOf(name, g, M.door)));
      else if (name === "screen") add(M.screen, flat.get(full));
      else if (name.endsWith("glass")) add(M.glass, flat.get(full));
      else if (name === "lit") for (const { geometry: g, material } of saloon) group.add(meshOf(name, g, material));
      else if (name !== "lamp") add(body);
    }
    // The panes of a folding leaf and what is stuck on them turn with it.
    for (const it of group.children) {
      const hinge = /^door-\w+-[a-z]+\d/.exec(it.name) && shapes.get(`car.${/^door-\w+-[a-z]+\d/.exec(it.name)![0]}`)![0].userData.hinge;
      if (hinge) (it as THREE.Mesh).geometry.userData.hinge = hinge;
    }
    group.add(doorLamps("right", lenses.right), doorLamps("left", lenses.left));
    return group;
  }

  return {
    lengthM: UNIT_M,
    contactWireM: 5.1,                                               // Japan's usual height; the car has nothing that reaches for one
    variant: ({ origin, destination }) => `${origin} ${destination}`,
    build(index, count, trip) {
      const turned = !!trip && trip.destination !== TWO_LEADS_TO, car = build(String(NUMBERS[index % NUMBERS.length]), turned ? "1" : "2", index === 0, index === count - 1, signFor(trip));
      if (turned) car.rotation.y = Math.PI;
      return [{ object: new THREE.Group().add(car), behind: UNIT_M / 2, pivot: BOGIE_GAP_M / 2, lengthM: BODY_M }];
    },
  };
};

/** The two stations a train's signs name, Itoigawa first, whichever way it runs. */
export function signFor(trip?: Trip): string {
  const ends = [trip?.origin, trip?.destination].filter((name): name is string => !!name && name in SIGNED).sort((a, b) => Number(b === TWO_LEADS_TO) - Number(a === TWO_LEADS_TO));
  return ends.length === 2 ? ends.join(" ") : `${TWO_LEADS_TO} Minami-Otari`;
}
