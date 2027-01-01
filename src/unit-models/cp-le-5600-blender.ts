// UNIT MODEL — CP LE 5600 and its Intercidades, as modelled in Blender: blender/cp-le-5600/ makes the
// shapes of the locomotive, with their sources, and blender/cp-corail/ those of the coaches
// (coach-corail-blender.ts); here the locomotive gets its materials, its lettering and its lamps.
//
// Lettering is drawn after photographs on Wikimedia Commons: what both ends carry off two cab sides
// of 2015 and one of 2021, the number along the band off 5603 and 5610. Two small panels beside the
// weights cannot be read on any, and are strokes. Its lamps are those of 5611 under way in 2022: the
// inner ones and the two over the windscreen burn, those behind yellow glass do not.

import * as THREE from "three";

import { formsOf, looseOf, meshOf, onSheet, within } from "./blender-unit.ts";
import { blenderCoaches } from "./coach-corail-blender.ts";
import { cpRibbon } from "./cp-logo.ts";
import intercidades, { COACHES, LOCO_M, NUMBER } from "./cp-le-5600.ts";
import { loadShapes, painted } from "./gltf.ts";
import { join } from "./joining.ts";
import { burning } from "./lamps.ts";
import { fillText, measureText } from "./lettering.ts";
import { litSaloon } from "./saloon.ts";
import { canvasTexture } from "./shapes.ts";
import { weather } from "./weathering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";
import type { At } from "./blender-unit.ts";
import type { Coat } from "./saloon.ts";

const FILE = "assets/models/cp-le-5600.glbz";
/** From how far off its middle the lighter form will do (m). */
const AFAR_M = 34;
const LOW_M = 0.18, ROOF_M = 4.20;
/** What its windows mirror, a little green: by eye, after 5610 and 5611. */
const COAT: Coat = [0.115, 0.125, 0.125];

/** Where each piece of lettering is on its sheet. */
const SHEET = { wide: 2048, high: 1024 };
const MARKS = {
  cp: [0, 0, 920, 488], makers: [0, 496, 920, 520], weights: [928, 0, 720, 420], rates: [1656, 0, 380, 234],
  number: [928, 428, 560, 159], uic: [928, 596, 1100, 110], "cab-1": [1496, 428, 176, 184], "cab-2": [1680, 428, 176, 184],
  bolt: [1864, 244, 160, 200], oil: [1656, 244, 150, 176],
} satisfies Record<string, At>;
const SANS = "Helvetica, Arial, sans-serif", WHITE = "#e9e8e2", CREAM = "#dfd7bf", YELLOW = "#d9a51c";

type Ctx = CanvasRenderingContext2D;

/** Capitals or figures so high and so wide, standing at a place; all in metres. */
function says(ctx: Ctx, text: string, x: number, foot: number, high: number, wide: number, font = `700 1px ${SANS}`): void {
  ctx.save();
  ctx.translate(x, foot); ctx.scale(wide / (measureText(ctx, font.replace("1px", "100px"), text).width / 100), high / 0.716);
  ctx.scale(0.01, 0.01);
  fillText(ctx, font.replace("1px", "100px"), text, 0, 0);
  ctx.restore();
}
const line = (ctx: Ctx, wide: number, ...pts: number[][]) => { ctx.lineWidth = wide; ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.stroke(); };
const fill = (ctx: Ctx, ...pts: number[][]) => { ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.fill(); };

/** Everything written on it; places are metres from the left and the top of each patch, as measured. */
function paintMarks(ctx: Ctx): void {
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.lineJoin = ctx.lineCap = "butt" as CanvasLineCap & CanvasLineJoin;
  ctx.fillStyle = WHITE;
  within(ctx, MARKS.cp, 0.723, () => { ctx.translate(0.010, 0.010); ctx.scale(1, 0.363 / (0.703 * 0.504)); cpRibbon(ctx, 0, 0, 0.703); });
  within(ctx, MARKS.number, 0.443, () => says(ctx, NUMBER, 0.012, 0.113, 0.100, 0.419));
  within(ctx, MARKS.uic, 1.2, () => { const [a, b] = [NUMBER.slice(0, 4), NUMBER.slice(4)]; says(ctx, `9 0 94 0 76${a}${b}`, 0.04, 0.100, 0.082, 1.12, `600 1px "Arial Narrow", ${SANS}`); });
  for (const n of ["1", "2"] as const) within(ctx, MARKS[`cab-${n}`], 0.110, () => says(ctx, n, n === "1" ? 0.030 : 0.020, 0.105, 0.095, n === "1" ? 0.046 : 0.070));
  ctx.fillStyle = ctx.strokeStyle = CREAM;
  within(ctx, MARKS.makers, 0.432, () => {
    says(ctx, "SIEMENS", 0.066, 0.055, 0.0425, 0.296);
    // Capitals of two sizes, leaning.
    ctx.save(); ctx.transform(1, 0, -0.22, 1, 0.028, 0);
    for (const [text, x, high, wide] of [["K", 0.006, 0.0435, 0.040], ["RAUSS", 0.046, 0.0345, 0.168], ["M", 0.220, 0.0435, 0.058], ["AFFEI", 0.278, 0.0345, 0.130]] as const) says(ctx, text, x, 0.131, high, wide);
    ctx.restore();
    says(ctx, "SOREFAME", 0.098, 0.190, 0.0265, 0.282, `900 1px ${SANS}`);
    ctx.save(); ctx.translate(0.012, 0.162); ctx.scale(0.0695 / 148, 0.0695 / 148);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(148, 0); ctx.lineTo(148, 30); ctx.lineTo(60, 30); ctx.bezierCurveTo(32, 30, 32, 72, 60, 72); ctx.lineTo(92, 74); ctx.bezierCurveTo(118, 76, 118, 104, 92, 105); ctx.lineTo(0, 120); ctx.fill();
    ctx.beginPath(); ctx.moveTo(148, 48); ctx.lineTo(62, 48); ctx.bezierCurveTo(54, 48, 54, 62, 62, 62); ctx.lineTo(100, 64); ctx.bezierCurveTo(128, 68, 128, 112, 98, 116); ctx.lineTo(0, 130); ctx.lineTo(0, 148); ctx.lineTo(148, 148); ctx.fill();
    ctx.restore();
    says(ctx, "GRUPO", 0.318, 0.212, 0.0095, 0.048);
    ctx.save(); ctx.transform(1, 0, -0.25, 1, 0.060, 0); says(ctx, "SENETE", 0.310, 0.235, 0.0175, 0.104); ctx.restore();
    line(ctx, 0.004, [0.358, 0.234], [0.376, 0.202]);
  });
  within(ctx, MARKS.weights, 0.680, () => {
    says(ctx, "PESO EM OM 87 t", 0.030, 0.058, 0.0355, 0.560);
    for (const [text, y] of [["20.44m", 0.196], ["10.50m", 0.240]] as const) says(ctx, text, 0.098, y, 0.0355, 0.170);
    says(ctx, "8", 0.014, 0.344, 0.036, 0.025);
    for (const [x, s] of [[0.038, 1], [0.328, -1]]) { line(ctx, 0.005, [x, 0.162], [x, 0.196]); line(ctx, 0.005, [x, 0.179], [x + s * 0.034, 0.179]); line(ctx, 0.005, [x, 0.223], [x + s * 0.024, 0.223]); fill(ctx, [x + s * 0.036, 0.223], [x + s * 0.016, 0.212], [x + s * 0.016, 0.234]); }
  });
  within(ctx, MARKS.rates, 0.39, () => {
    for (const y of [0.012, 0.172]) {
      line(ctx, 0.004, [0.03, y], [0.36, y]); line(ctx, 0.004, [0.03, y + 0.052], [0.36, y + 0.052]);
      ctx.globalAlpha = 0.5; for (let i = 0; i < 22; i++) if (i % 7 !== 5) ctx.fillRect(0.045 + i * 0.0135, y + 0.014, 0.008, 0.024); ctx.globalAlpha = 1;
    }
  });
  within(ctx, MARKS.bolt, 0.10, () => { ctx.fillStyle = YELLOW; fill(ctx, [0.040, 0.006], [0.062, 0.006], [0.050, 0.046], [0.084, 0.040], [0.066, 0.092], [0.076, 0.090], [0.058, 0.120], [0.044, 0.088], [0.056, 0.091], [0.064, 0.060], [0.020, 0.068]); });
  // Where to fill in grease: a plate with a wheel and a pipe on it.
  within(ctx, MARKS.oil, 0.066, () => {
    ctx.fillStyle = "#d8d6cc"; ctx.beginPath(); ctx.roundRect(0.001, 0.001, 0.064, 0.0755, 0.005); ctx.fill();
    ctx.strokeStyle = "#4a473f"; ctx.lineWidth = 0.0014; ctx.beginPath(); ctx.roundRect(0.0045, 0.0045, 0.057, 0.0685, 0.003); ctx.stroke();
    for (const r of [0.0145, 0.009]) { ctx.beginPath(); ctx.arc(0.029, 0.054, r, 0, 7); ctx.stroke(); }
    line(ctx, 0.0014, [0.050, 0.020], [0.050, 0.062], [0.047, 0.066]); line(ctx, 0.0014, [0.011, 0.0695], [0.053, 0.0695]);
  });
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const HALF = LOCO_M / 2;

/** How dirty it is from the skirt to the roof: brown off the bogies, soot off the wire, rain down from the slope, flies on both fronts. */
function paintWear(ctx: Ctx): void {
  const { width, height } = ctx.canvas, tall = ROOF_M - LOW_M, Y = (y: number) => ROOF_M - y;
  ctx.fillStyle = "rgb(16,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / LOCO_M, 0, 0, height / tall, width / 2, 0);
  ctx.globalCompositeOperation = "lighter";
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
  run(0, LOCO_M, LOW_M, 1.15, 0.46);
  run(0, LOCO_M, LOW_M, 1.9, 0.10);
  run(0, LOCO_M, ROOF_M, 3.72, 0.36);
  for (let i = 0; i < 260; i++) run(rnd(-6.7, 6.7), rnd(0.008, 0.05), 3.27, rnd(1.9, 3.0), rnd(0.02, 0.10));
  for (let i = 0; i < 90; i++) spot(rnd(-6.7, 6.7), rnd(1.6, 3.1), rnd(0.1, 0.9), rnd(0.03, 0.2), rnd(0.02, 0.07));
  for (let i = 0; i < 120; i++) run(rnd(-9.2, 9.2), rnd(0.008, 0.05), 1.47, rnd(0.85, 1.3), rnd(0.04, 0.16));
  for (const e of [-1, 1]) {
    for (let i = 0; i < 80; i++) { const x = (Math.random() + Math.random() + Math.random() - 1.5) * 2; run(e * 5.25 + x, rnd(0.08, 0.6), 0.98, rnd(1.1, 1.75) - Math.abs(x) * 0.1, rnd(0.03, 0.12)); }
    run(e * 7.47, 0.62, 1.57, 1.85, 0.14);
    for (const y of [1.81, 2.36]) spot(e * 7.70, y, 0.20, 0.22, 0.12);
    for (const x of [7.05, 7.90]) run(e * x, 0.14, 1.20, 1.48, 0.18);
    for (let i = 0; i < 30; i++) run(e * rnd(6.9, 9.2), rnd(0.006, 0.04), rnd(3.2, 3.6), rnd(1.9, 2.9), rnd(0.02, 0.08));
    for (let i = 0; i < 900; i++) { const h = rnd(0.003, 0.009) * (0.5 + Math.random() ** 3); spot(e * rnd(9.02, HALF - 0.34), rnd(1.4, 3.95), h * 0.5, h, rnd(0.2, 0.7)); }
    for (let i = 0; i < 40; i++) run(e * rnd(9.60, 9.86), rnd(0.004, 0.02), rnd(1.75, 2.0), rnd(1.4, 1.6), rnd(0.03, 0.12));
  }
}

/** Puts the locomotive together from the shapes of the file; one that `leads` a train has its lamps lit, its coupling hanging and mirrors that fold. */
async function blenderLocomotive(): Promise<(leads: boolean) => THREE.Group> {
  const shapes = await loadShapes(FILE), { glass } = litSaloon(0xffffff), flat = looseOf(shapes), all = [...shapes].map(([full, geometry]) => [full.replace("loco.", ""), geometry] as const);
  const own = painted(weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
    soiling: canvasTexture(4096, 1024, paintWear, false), lengthM: LOCO_M, low: LOW_M, high: ROOF_M, grime: 0.9, dust: 0.24, wave: 0.006, dirt: 0x5c4a37,
  }));
  const M = { glass: glass(0x07090a, 0.80, { coat: COAT, specularIntensity: 0.9 }), cover: glass(0x000000, 0.05, { coat: COAT, specularIntensity: 0.28 }), head: burning(0xfff0d2, 4) };
  const letters = new THREE.MeshStandardMaterial({ map: canvasTexture(SHEET.wide, SHEET.high, paintMarks, true), transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });

  /** The painted shapes in their two forms, with what may be left out of them: lenses, mirrors, coupling and hoses. */
  const solid = ["", "-afar"].map((form) => formsOf(new Map(all.flatMap(([name, geometry]) =>
    !name.endsWith("-afar") && /^(body|lens|mirror|free|held)/.test(name) ? [[name, shapes.get(`loco.${name}${form}`) ?? geometry] as const] : []))));
  const marks = join(all.flatMap(([name, [geometry]]) => {
    const [, what, side, behind] = /^mark-([a-z]+)(?:-(right|left))?(-behind)?$/.exec(name) ?? [];
    if (!what) return [];
    // The cab behind is the one ahead turned about, and what was on its left is on the right.
    const right = (side === "right") !== !!behind, ahead = what === "number";
    const at = MARKS[(what === "cab" ? `cab-${behind ? 2 : 1}` : what) as keyof typeof MARKS];
    return [{ geometry: onSheet(geometry.clone(), ahead ? (behind ? (_x, _y, z) => z : "-z") : right ? "x" : "-x", at, SHEET.wide, SHEET.high), material: letters }];
  }));

  return (leads) => {
    const loco = new THREE.Group(), body = new THREE.LOD(), lit = /^lens-head-(left|right|top-left|top-right)$/;
    const apart = (name: string) => (leads ? lit.test(name) || name.startsWith("mirror") || name === "held-ahead" : name === "free");
    solid.forEach((form, i) => body.addLevel(meshOf("body", form(apart), own), i * AFAR_M, 0.06));
    loco.add(body);
    for (const [name, geometry] of all) {
      const material = name === "glass" ? M.glass : name === "cover-glass" ? M.cover : leads && lit.test(name) ? M.head : leads && name.startsWith("mirror") ? own : null;
      if (material) for (const g of material === M.glass || material === M.cover ? flat.get(`loco.${name}`)! : geometry) loco.add(meshOf(name, g, material));
    }
    for (const { geometry, material } of marks) loco.add(meshOf("mark", geometry, material));
    return new THREE.Group().add(loco);
  };
}

export default async (profile: TrainProfile): Promise<UnitModel> => {
  const [coach, locomotive] = await Promise.all([blenderCoaches(COACHES), blenderLocomotive()]);
  return intercidades(profile, coach, locomotive);
};
