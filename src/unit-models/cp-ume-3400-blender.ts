// UNIT MODEL — CP UME 3400, exterior, as modelled in Blender: blender/cp-ume-3400/ makes the
// shapes, with their sources; here they get their materials, their lettering and their lamps.
//
// Lettering and wear are drawn after photographs of 3406, 3412, 3423 and 3427 on Wikimedia Commons;
// the lamps over its doors are lit as on 3406 with a passenger getting in.
//
// The shut doors, the lenses that are out and the mirrors at rest are drawn with the body.

import * as THREE from "three";

import { checkDigit, formsOf, looseOf, meshOf, onSheet, within } from "./blender-unit.ts";
import { cpRibbon } from "./cp-logo.ts";
import { END_M, MIDDLE_M, PLACES } from "./cp-ume-3400.ts";
import { doorLamps } from "./doors.ts";
import { loadShapes, painted } from "./gltf.ts";
import { fillText, measureText } from "./lettering.ts";
import { join } from "./joining.ts";
import { burning } from "./lamps.ts";
import { litSaloon } from "./saloon.ts";
import { canvasTexture } from "./shapes.ts";
import { BIG, perText, stationSign, writeDots } from "./signs.ts";
import { weather } from "./weathering.ts";

import type { UnitModel } from "../content/trains.ts";
import type { At } from "./blender-unit.ts";
import type { OwnDoors } from "./doors.ts";
import type { Coat } from "./saloon.ts";

const FILE = "assets/models/cp-ume-3400.glbz";
/** From how far off the middle of a car its lighter form will do (m). */
const AFAR_M = 32;
const LOW_M = 0.59, ROOF_M = 3.98, CONTACT_WIRE_M = 5.5;
/** How far a leaf goes along the side (m): clear of its opening, as on one that stands open at São Bento. */
const LEAF_M = 0.80;
/** What its windows mirror, a little bronze: by eye, beside the yellow train that one at São Bento shows in its glass. */
const COAT: Coat = [0.20, 0.188, 0.165];
/** What the sign was photographed saying, on 3426 and others. */
const AS_PHOTOGRAPHED = { "Porto São Bento": "P. S. Bento", "Porto Campanhã": "P. Campanha" };

type Car = "end" | "pantograph" | "plain";
const CARS = ["end", "pantograph", "plain"] as const;

/** Where each piece of lettering is on its sheet. */
const SHEET = { wide: 1792, high: 1280 };
const MARKS = {
  cp: [0, 0, 900, 480], number: [0, 490, 900, 271], logo: [910, 0, 600, 270], name: [0, 770, 1792, 269],
  signs: [1520, 0, 172, 654], smoke: [910, 280, 280, 280], air: [910, 570, 580, 220], tara: [1500, 670, 290, 76],
  uic0: [0, 1045, 880, 115], uic1: [890, 1045, 880, 115], uic2: [0, 1165, 880, 115], uic3: [890, 1165, 880, 115],
  box0: [1200, 280, 72, 262], box1: [1280, 280, 72, 262],
} satisfies Record<string, At>;
const INK = "#0f1114", WHITE = "#eceeec", SANS = "Helvetica, Arial, sans-serif", NARROW = '"Avenir Next Condensed", "Arial Narrow", Helvetica, sans-serif';

/** The numbers of a Unit's cars, front to back: 90 94 5 003477-4 on the leading car of 3427, 90 94 5 003473-3 on one of 3423. ASSUMED: those of the cars between. */
export function uicNumbers(unit: string): string[][] {
  const own = Number(unit);
  return [own + 50, own + 100, own + 150, own].map((n) => { const six = `00${n}`; return ["90 94 5 ", six, `-${checkDigit(`90945${six}`)}`]; });
}

function paintMarks(ctx: CanvasRenderingContext2D, number: string): void {
  ctx.textBaseline = "middle";
  ctx.fillStyle = INK;
  within(ctx, MARKS.cp, 0.9, () => cpRibbon(ctx, 0.010, 0.012, 0.880));
  within(ctx, MARKS.name, 1.9, () => {
    cpRibbon(ctx, 0.022, 0.016, 0.486);
    ctx.textAlign = "left";
    const font = `500 0.123px ${NARROW}`, says = "COMBOIOS DE PORTUGAL";
    ctx.translate(0.604, 0.150);
    ctx.scale(1.277 / measureText(ctx, font, says).width, 1);
    fillText(ctx, font, says, 0, 0);
  });
  uicNumbers(number).forEach(([before, own, check], i) => within(ctx, MARKS[`uic${i}` as "uic0"], 0.92, () => {
    const font = `500 0.105px ${NARROW}`, [a, b, c] = [before, own, check].map((t) => measureText(ctx, font, t).width), left = 0.46 - (a + b + c) / 2;
    ctx.textAlign = "left";
    fillText(ctx, font, before, left, 0.052); fillText(ctx, font, own, left + a, 0.052); fillText(ctx, font, check, left + a + b, 0.052);
    ctx.fillRect(left + a, 0.099, b, 0.005);
  }));
  within(ctx, MARKS.tara, 0.4, () => { ctx.textAlign = "left"; fillText(ctx, `500 0.043px ${NARROW}`, "TARA      118.7 t", 0.03, 0.026); fillText(ctx, `500 0.043px ${NARROW}`, "C. MAX.  161.7 t", 0.03, 0.078); });
  ctx.fillStyle = WHITE;
  // On the mask, which leans back: so much flatter than on a wall.
  within(ctx, MARKS.logo, 0.385, () => { ctx.scale(1, 0.173 / 0.194); cpRibbon(ctx, 0.002, 0, 0.381); });
  within(ctx, MARKS.number, 0.445, () => {
    const font = `italic 700 0.163px ${SANS}`, wide = measureText(ctx, font, number).width;
    ctx.translate(0.2225, 0.068); ctx.scale(0.418 / wide, 1); ctx.textAlign = "center";
    fillText(ctx, font, number, 0, 0);
  });
  within(ctx, MARKS.signs, 0.215, () => paintSigns(ctx));
  within(ctx, MARKS.smoke, 0.14, () => {
    ctx.fillRect(0.028, 0.076, 0.082, 0.019);
    ctx.lineWidth = 0.0035; ctx.strokeStyle = WHITE;
    for (const d of [-0.006, 0, 0.006]) { ctx.beginPath(); ctx.moveTo(0.048 + d, 0.026); ctx.bezierCurveTo(0.050 + d, 0.052, 0.094 + d, 0.046, 0.096 + d, 0.072); ctx.stroke(); }
    ctx.strokeStyle = "#b3262c"; ctx.lineWidth = 0.008;
    ctx.beginPath(); ctx.arc(0.070, 0.070, 0.061, 0, 7); ctx.moveTo(0.112, 0.028); ctx.lineTo(0.028, 0.112); ctx.stroke();
  });
  // The sun, two flakes of snow, and what the line says beside them.
  within(ctx, MARKS.air, 0.29, () => {
    ctx.strokeStyle = WHITE; ctx.lineWidth = 0.007;
    ctx.beginPath(); ctx.arc(0.050, 0.068, 0.019, 0, 7); ctx.stroke();
    for (let i = 0; i < 10; i++) { const [x, y] = [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5)]; ctx.lineWidth = 0.008; ctx.beginPath(); ctx.moveTo(0.050 + x * 0.022, 0.068 + y * 0.022); ctx.lineTo(0.050 + x * 0.031, 0.068 + y * 0.031); ctx.stroke(); }
    for (const [x, y, r] of [[0.070, 0.022, 0.014], [0.088, 0.050, 0.007]]) for (let i = 0; i < 3; i++) { const [c, s] = [Math.cos(i * Math.PI / 3 + 0.5) * r, Math.sin(i * Math.PI / 3 + 0.5) * r]; ctx.lineWidth = r / 4; ctx.beginPath(); ctx.moveTo(x - c, y - s); ctx.lineTo(x + c, y + s); ctx.stroke(); }
    ctx.textAlign = "left";
    fillText(ctx, `600 0.021px ${SANS}`, "Veículo Climatizado", 0.098, 0.030, 0.185);
  });
  // What stands on the boxes of contacts: the maker's name, and a warning.
  for (const box of ["box0", "box1"] as const) within(ctx, MARKS[box], 0.068, () => {
    ctx.fillStyle = "#c9cac6";
    ctx.beginPath(); ctx.moveTo(0.006, 0.030); ctx.lineTo(0.062, 0.062); ctx.lineTo(0.062, 0.030); ctx.lineTo(0.006, 0.062); ctx.fill();
    ctx.fillStyle = "#1a1b1c"; ctx.textAlign = "center"; fillText(ctx, `700 0.013px ${SANS}`, "SCHAKU", 0.034, 0.046);
    ctx.fillStyle = "#b9bab6"; fillText(ctx, `500 0.010px ${SANS}`, "Scharfenberg", 0.034, 0.074);
    ctx.fillStyle = "#d9b020"; ctx.beginPath(); ctx.moveTo(0.034, 0.182); ctx.lineTo(0.054, 0.217); ctx.lineTo(0.014, 0.217); ctx.fill();
    ctx.strokeStyle = "#1a1b1c"; ctx.lineWidth = 0.0028; ctx.beginPath(); ctx.moveTo(0.037, 0.191); ctx.lineTo(0.031, 0.202); ctx.lineTo(0.037, 0.202); ctx.lineTo(0.032, 0.213); ctx.stroke();
  });
}

/** Who the first doors are for: a wheelchair, someone with a pram, and someone with a surfboard. */
function paintSigns(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = ctx.strokeStyle = WHITE;
  ctx.lineJoin = "round";
  const dot = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  const line = (wide: number, ...pts: number[][]) => { ctx.lineWidth = wide; ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.stroke(); };
  const ring = (x: number, y: number, r: number, wide: number, from = 0, to = 7) => { ctx.lineWidth = wide; ctx.beginPath(); ctx.arc(x, y, r, from, to); ctx.stroke(); };
  const fill = (...pts: number[][]) => { ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.fill(); };
  dot(0.092, 0.024, 0.014);
  line(0.016, [0.092, 0.045], [0.093, 0.104]); line(0.011, [0.093, 0.076], [0.122, 0.076]); line(0.013, [0.090, 0.104], [0.124, 0.104], [0.142, 0.158], [0.155, 0.154]);
  ring(0.099, 0.128, 0.042, 0.010, 0.5, 4.35);
  // Legs a step apart, one arm on the bar.
  dot(0.074, 0.260, 0.015);
  fill([0.056, 0.283], [0.093, 0.283], [0.104, 0.345], [0.097, 0.348], [0.092, 0.325], [0.094, 0.395], [0.105, 0.500], [0.086, 0.500], [0.076, 0.415], [0.075, 0.500], [0.056, 0.500], [0.060, 0.395], [0.057, 0.330], [0.049, 0.352], [0.054, 0.372], [0.048, 0.374], [0.042, 0.350]);
  line(0.005, [0.101, 0.346], [0.112, 0.348], [0.117, 0.362]);
  ctx.beginPath(); ctx.moveTo(0.114, 0.372); ctx.lineTo(0.172, 0.372); ctx.bezierCurveTo(0.172, 0.402, 0.158, 0.408, 0.143, 0.408); ctx.bezierCurveTo(0.126, 0.408, 0.114, 0.400, 0.114, 0.372); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0.147, 0.366); ctx.lineTo(0.147, 0.330); ctx.bezierCurveTo(0.166, 0.330, 0.173, 0.348, 0.172, 0.366); ctx.fill();
  line(0.004, [0.156, 0.408], [0.128, 0.444]); line(0.004, [0.130, 0.408], [0.158, 0.444]);
  ring(0.128, 0.478, 0.0085, 0.005); ring(0.158, 0.478, 0.0085, 0.005); line(0.004, [0.128, 0.444], [0.128, 0.470]); line(0.004, [0.158, 0.444], [0.158, 0.470]);
  dot(0.082, 0.558, 0.015);
  fill([0.064, 0.581], [0.098, 0.581], [0.103, 0.640], [0.100, 0.690], [0.104, 0.800], [0.086, 0.800], [0.083, 0.715], [0.081, 0.800], [0.063, 0.800], [0.067, 0.690], [0.064, 0.628], [0.056, 0.660], [0.050, 0.657]);
  ctx.beginPath(); ctx.ellipse(0.124, 0.678, 0.0165, 0.122, 0.02, 0, 7); ctx.fill();
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const DOORS = [3.185, 12.135], SEAMS = [6.004, 7.655, 9.304], BANDS = [[0.2, 2.39], [3.98, 11.34], [12.93, 15.1]];

/** How dirty a car's sides are, from the skirt to the roof: brake dust low down, soot off the roof, runs from its gutter and under the glass, hands and feet at the doors. */
function paintWear(ctx: CanvasRenderingContext2D, end: boolean): void {
  const { width, height } = ctx.canvas, length = end ? END_M : MIDDLE_M, tall = ROOF_M - LOW_M, Y = (y: number) => ROOF_M - y;
  ctx.fillStyle = "rgb(18,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / length, 0, 0, height / tall, 0, 0);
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
  run(length / 2, length, LOW_M, 1.35, 0.40);
  run(length / 2, length, LOW_M, 1.9, 0.12);
  run(length / 2, length, ROOF_M, 3.5, 0.30);
  for (const b of end ? [0, 15.06] : [0, MIDDLE_M]) for (let i = 0; i < 60; i++) { const x = (Math.random() + Math.random() + Math.random() - 1.5) * 2.3; run(b + x, rnd(0.08, 0.6), 0.88, rnd(1.0, 1.7) - Math.abs(x) * 0.1, rnd(0.04, 0.13)); }
  for (let i = 0; i < 190; i++) run(rnd(0, length), rnd(0.008, 0.05), 3.70, rnd(2.95, 3.45), rnd(0.04, 0.17));
  for (const [a, b] of BANDS) for (let i = 0; i < 26; i++) run(rnd(a, b), rnd(0.008, 0.05), 1.83, rnd(1.0, 1.65), rnd(0.04, 0.16));
  for (let i = 0; i < 60; i++) spot(rnd(0, length), rnd(1.0, 1.8), rnd(0.04, 0.5), rnd(0.02, 0.14), rnd(0.03, 0.12));
  for (const x of SEAMS) for (const [from, to] of [[1.83, 0.92], [3.69, 2.92]]) run(x, 0.05, from, to, 0.22);
  for (const d of DOORS) {
    run(d, 1.5, 1.05, 1.5, 0.22);
    run(d, 1.3, 0.76, 1.02, 0.35);
    spot(d, 1.85, 0.22, 0.45, 0.16);
    for (const s of [-1, 1]) run(d + s * 0.81, 0.07, 3.15, 1.1, 0.24);
    for (let i = 0; i < 10; i++) run(d + rnd(-0.6, 0.6), rnd(0.01, 0.05), 1.0, rnd(0.76, 0.9), rnd(0.1, 0.3));
  }
  if (!end) return;
  // Down the cheeks from the corners of the lamps' brow and the shelf under them, and flies all over the front.
  for (let i = 0; i < 34; i++) run(rnd(16.7, 17.6), rnd(0.006, 0.03), rnd(1.4, 2.0), rnd(0.95, 1.35), rnd(0.05, 0.22));
  for (let i = 0; i < 700; i++) { const h = rnd(0.003, 0.010) * (0.6 + Math.random() ** 3); spot(rnd(16.9, 17.95), rnd(0.9, 3.5), h, h, rnd(0.2, 0.7)); }
}

export default async (): Promise<UnitModel> => {
  const shapes = await loadShapes(FILE), { lit, lamps, glass } = litSaloon(0xfff6e6, 2.2), flat = looseOf(shapes);
  const paint = (end: boolean) => painted(weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
    soiling: canvasTexture(4096, 512, (c) => paintWear(c, end), false), lengthM: end ? END_M : MIDDLE_M, low: LOW_M, high: ROOF_M, grime: 0.85, dust: 0.2, wave: 0.008, dirt: 0x54473a,
  }));
  const middle = paint(false);
  const M = {
    body: { end: paint(true), pantograph: middle, plain: middle } as Record<Car, THREE.Material>,
    glass: glass(0x050505, 0.89, { coat: COAT }), screen: glass(0x06080a, 0.55, { coat: COAT, specularIntensity: 0.4 }), cover: glass(0x000000, 0.04, { coat: COAT, specularIntensity: 0.22 }),
    inside: lit(0xffffff, { vertexColors: true }), lamps,
    head: burning(0xfff0d2, 4), tail: burning(0xff1a10, 2.6), door: burning(0xff7a12, 3),
  };
  /** What stands in a saloon and its lamps, drawn as one. */
  const saloons = Object.fromEntries(CARS.map((car) => [car, join([
    ...flat.get(`${car}.lit`)!.map((geometry) => ({ geometry, material: M.inside })), ...flat.get(`${car}.lamp`)!.map((geometry) => ({ geometry, material: M.lamps })),
  ])])) as Record<Car, ReturnType<typeof join>>;
  /** A car's painted shapes in its two forms, with what of them may be left out: leaves, lenses, mirrors. */
  const solid = Object.fromEntries(CARS.map((car) => [car, ["body", "body-afar"].map((form) => formsOf(new Map([...shapes].flatMap(([full, all]) => {
    const [of, name] = full.split(".");
    return of === car && (name === form || /^(door-\w+-(ahead|behind)|lens-(head|tail)-\w+|mirror-\w+)$/.test(name)) ? [[name, all] as const] : [];
  }))))])) as Record<Car, ReturnType<typeof formsOf>[]>;

  const letters = perText((number) => new THREE.MeshPhysicalMaterial({ map: canvasTexture(SHEET.wide, SHEET.high, (c) => paintMarks(c, number), true), transparent: true, roughness: 0.9, specularIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  const sign = perText((says) => new THREE.MeshBasicMaterial({
    map: canvasTexture(1514, 159, (c) => {
      c.fillStyle = "#000"; c.fillRect(0, 0, 1514, 159);
      c.fillStyle = "#c6dc3a";
      writeDots(c, says, BIG, 707, 79, [9.7, 9.7], 0.78);
    }, true),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));

  const marks = new Map<string, THREE.BufferGeometry>();
  /** The patch of a piece of lettering over its place on the sheet; the number is that of the car, first to fourth. */
  const patch = (name: string, index: number): THREE.BufferGeometry => {
    const what = /mark-([a-z]+)/.exec(name)![1], key = what === "uic" ? `${name} ${index}` : name;
    if (!marks.has(key)) {
      const [, side] = /-(right|left)$/.exec(name) ?? [], along = side === "right" ? "x" : side === "left" ? "-x" : "-z", geometry = shapes.get(name)![0].clone(), box = /mark-(box\d)/.exec(name)?.[1];
      marks.set(key, what === "sign" ? onSheet(geometry, along, [0, 0, 1, 1], 1, 1) : onSheet(geometry, along, MARKS[(box ?? (what === "uic" ? `uic${index}` : what)) as keyof typeof MARKS], SHEET.wide, SHEET.high));
    }
    return marks.get(key)!;
  };

  /** `index`: which of the Unit's four cars it is. */
  function build(index: number, number: string, state: "head" | "tail" | null, says: string): THREE.Group {
    const car: Car = index === 1 ? "pantograph" : index === 2 ? "plain" : "end", group = new THREE.Group(), own = M.body[car], shut = new THREE.Group(), ajar = new THREE.Group(), lenses: Record<"right" | "left", THREE.Mesh[]> = { right: [], left: [] };
    // Mirrors fold on the cab in use alone. Lamps that burn have materials of their own.
    const apart = (name: string) => (state === "head" && /^(lens-head|mirror)/.test(name)) || (state === "tail" && name.startsWith("lens-tail"));
    const bodyOf = (without: (name: string) => boolean) => {
      const body = new THREE.LOD();
      solid[car].forEach((form, i) => body.addLevel(meshOf("body", form(without), own), i * AFAR_M, 0.06));
      return body;
    };
    shut.add(bodyOf(apart));
    ajar.add(bodyOf((name) => apart(name) || name.startsWith("door")));
    for (const [full, geometry] of shapes) {
      const [of, name] = full.split(".");
      if (of !== car || name.startsWith("body")) continue;
      const add = (to: THREE.Object3D, material: THREE.Material, from = geometry) => { for (const g of from) to.add(meshOf(name, g, material)); };
      if (name === "mark-sign") { if (state === "head") add(group, sign(says), [patch(full, index)]); }
      else if (name.startsWith("mark")) add(group, letters(number), [patch(full, index)]);
      else if (name.startsWith("lens-door")) lenses[name.includes("right") ? "right" : "left"].push(...geometry.map((g) => meshOf(name, g, M.door)));
      else if (name.startsWith("lens")) { if (apart(name)) add(group, name.includes("head") ? M.head : M.tail); }
      else if (name.startsWith("mirror")) { if (apart(name)) add(group, own); }
      else if (name === "lit") for (const { geometry: g, material } of saloons[car]) group.add(meshOf(name, g, material));
      else if (name === "lamp") continue;
      else if (/glass$|screen$/.test(name)) for (const to of [shut, ajar]) add(to, name === "screen" ? M.screen : name === "cover-glass" ? M.cover : M.glass, flat.get(full));
      else add(ajar, own);
    }
    const doors: OwnDoors = { shut, ajar };
    Object.assign(group.userData, { leafM: LEAF_M, middleM: MIDDLE_M / 2, doors });
    group.add(shut, doorLamps("right", lenses.right), doorLamps("left", lenses.left));
    return group;
  }

  // Photographed in this livery, at Contumil and at São Bento.
  const NUMBERS = [3427, 3423];
  return {
    lengthM: 2 * (END_M + MIDDLE_M),
    contactWireM: CONTACT_WIRE_M,
    build(index, count, trip) {
      const number = String(NUMBERS[index % NUMBERS.length]), says = trip ? stationSign(trip.destination, 150, BIG, AS_PHOTOGRAPHED, false) : "P. S. Bento";
      // Hang each car from the middle of its bogies: neighbours then meet over the one they share.
      return PLACES.map((place, i) => {
        const turned = i > 1, body = build(i, number, i === 0 && index === 0 ? "head" : i === 3 && index === count - 1 ? "tail" : null, says), lengthM = i % 3 ? MIDDLE_M : END_M - 0.4;
        body.position.x = turned ? place.pivot : -place.pivot;
        body.rotation.y = turned ? Math.PI : 0;
        return { ...place, object: new THREE.Group().add(body), lengthM, centreM: (turned ? -1 : 1) * (lengthM / 2 - place.pivot) };
      });
    },
  };
};
