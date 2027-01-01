// What is printed on the desk of the CP UQE 2300, lights up on it or is written on its screen, drawn after the two photographs
// that blender/cp-uqe-2300/cab.py names. What cannot be read in either is left out. In metres, y down.

import * as THREE from "three";

import { angleOf, DIN } from "./cab-kit.ts";
import { drawn, LIT, round, SIGNS, strip, stroke, wheels, write } from "./cp-ute-2240-faces.ts";
import { fillText } from "./lettering.ts";

import type { Print } from "./baked-cab.ts";
import type { DialFace, Paint, PieceOf } from "./cab-kit.ts";

export { LIT };
/** The red figures are brighter than the lamps. By eye. */
export const FIGURE_LIT = 1.8;

type Ctx = CanvasRenderingContext2D;
const deg = THREE.MathUtils.degToRad, INK = "#dcdedd";

// ── Dials ────────────────────────────────────────────────────────────────
/** Where a scale runs, clockwise from three o'clock. */
const scale = (from: number, to: number, start: number, sweep: number): DialFace => ({ from, to, start, sweep, major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} });
export const SPEED = scale(0, 140, 150, 240), EFFORT = scale(-150, 150, 150, 240), VOLTS = scale(0, 30, 150, 240), CYLINDER = scale(0, 10, 135, 270), PIPE = scale(0, 12, 135, 270);

/** A face within a circle one across: a line every `minor`, longer every `major`, a figure every `numeral`. */
const dial = (points: number, face: DialFace, [major, minor, numeral]: [number, number, number], [size, at, inner, outer]: [number, number, number, number], more: Paint): Print => ({
  wide: points, high: points, glow: 0.22, rough: 0.6, lights: [0.12, 0.11, 0.10],
  paint(c) {
    c.fillStyle = "#141415"; c.fillRect(0, 0, points, points);
    c.setTransform(points / 2, 0, 0, points / 2, points / 2, points / 2);
    c.fillStyle = c.strokeStyle = "#e6e4dc";
    const steps = Math.round((face.to - face.from) / minor), every = (v: number, of: number) => Math.abs(v / of - Math.round(v / of)) < 1e-6;
    for (let i = 0; i <= steps; i++) {
      const v = face.from + i * minor, a = angleOf(face, v), big = every(v, major), r = big ? inner : inner + (outer - inner) * 0.42;
      c.lineWidth = big ? 0.032 : 0.015;
      c.beginPath(); c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a) * outer, Math.sin(a) * outer); c.stroke();
      if (every(v, numeral)) write(c, String(Math.abs(v)), Math.cos(a) * at, Math.sin(a) * at, size, 500, DIN);
    }
    more(c);
  },
});
/** The maker's sign of the large ones without lettering: an hourglass in a ring. */
const hourglass: Paint = (c) => {
  c.lineWidth = 0.022; round(c, 0, 0, 0.205); c.stroke();
  c.lineWidth = 0.018; c.beginPath();
  for (const [x, y] of [[-0.105, -0.150], [0.105, -0.150], [0.035, 0], [0.105, 0.150], [-0.105, 0.150], [-0.035, 0]]) c.lineTo(x, y);
  c.closePath(); c.stroke(); stroke(c, [-0.105, -0.150], [0.035, 0]); stroke(c, [0.105, 0.150], [-0.035, 0]);
};
const bent = (c: Ctx, text: string, mid: number, spread: number) => [...text].forEach((ch, i) => { c.save(); c.rotate(deg(mid + (i - (text.length - 1) / 2) * spread)); write(c, ch, 0, -0.300, 0.080, 500, DIN); c.restore(); });
/** Small print, too small to be read. */
const small = (c: Ctx, x: number, y: number, w: number, h: number) => { c.globalAlpha = 0.55; for (let i = 0; i < 9; i++) c.fillRect(x - w / 2 + (i * w) / 9, y - h / 2, (w / 9) * (i % 3 ? 0.8 : 0.55), h); c.globalAlpha = 1; };
const speed: Paint = (c) => {
  write(c, "ABB", 0, 0, 0.100, 800); write(c, "km/h", 0, 0.450, 0.090, 500, DIN);
  small(c, 0, 0.250, 0.24, 0.018); small(c, 0.02, -0.235, 0.12, 0.030);
  for (const x of [-0.350, 0.350]) { round(c, x, 0.450, 0.020); c.fillStyle = "#4a4740"; c.fill(); }
  c.fillStyle = "#1c0707"; c.fillRect(-0.185, 0.545, 0.410, 0.205);
};
const kilo = (unit: string): Paint => (c) => { hourglass(c); write(c, unit, 0, 0.525, 0.150, 600, DIN); small(c, 0, 0.250, 0.20, 0.016); small(c, 0, 0.845, 0.30, 0.024); };
const effort: Paint = (c) => { kilo("kN")(c); bent(c, "FRENAGEM", -52, 11.5); bent(c, "TRACÇÃO", 52, 11.5); };
const air = (text: string): Paint => (c) => {
  write(c, text, 0, -0.290, 0.066, 500); write(c, "bar", 0, 0.470, 0.110, 500, DIN);
  small(c, 0, 0.610, 0.32, 0.030);
  c.globalAlpha = 0.75; c.beginPath(); for (const [x, y] of [[-0.170, 0.760], [0, 0.690], [0.170, 0.760], [0.110, 0.820], [-0.110, 0.820]]) c.lineTo(x, y); c.closePath(); c.fill(); c.globalAlpha = 1;
};

// ── What lights up ───────────────────────────────────────────────────────
const figure = drawn(0.0037, 0.0011, 10000, (c) => { c.fillStyle = "#ff2418"; c.beginPath(); c.roundRect(-0.0018, -0.0005, 0.0036, 0.0010, 0.0004); c.fill(); }, { glow: 0, matt: 0.06, rough: 0.3 });
const shoe: Paint = (c) => { c.lineWidth = 0.00055; c.beginPath(); c.arc(0.0046, 0, 0.0130, deg(152), deg(208)); c.stroke(); c.beginPath(); c.arc(0.0076, 0, 0.0130, deg(152), deg(208)); c.stroke(); for (const s of [-1, 1]) stroke(c, [-0.0069, s * 0.0061], [-0.0039, s * 0.0061]); };
const words = (h: number, ...lines: string[]): Paint => (c) => lines.forEach((t, i) => write(c, t, 0, (i - (lines.length - 1) / 2) * 0.0085, h, 700));
/** The fifteen lamps: their colours between those of the two photographs, one of which is sunlit and one in the dark. */
const LAMPS: [colour: string, paint: Paint][] = [
  ["#c02455", words(0.0046, "AVARIA")], ["#c02455", words(0.0082, "A")], ["#d8692c", words(0.0082, "B")], ["#dcc428", words(0.0082, "C")],
  ["#2a8cc4", words(0.0036, "ALARME", "U.R")],
  ["#d8692c", words(0.0036, "AVARIA", "COMANDO")],
  ["#4bae4a", (c) => {
    c.lineWidth = 0.0005; round(c, 0, -0.0030, 0.0042); c.stroke(); c.strokeRect(-0.0022, -0.0112, 0.0044, 0.0030); stroke(c, [-0.0022, -0.0082], [-0.0030, -0.0062]); stroke(c, [0.0022, -0.0082], [0.0030, -0.0062]);
    for (const a of [20, 55, 90, 125, 160]) stroke(c, [0.0050 * Math.cos(deg(a)), -0.0030 + 0.0050 * Math.sin(deg(a))], [0.0068 * Math.cos(deg(a)), -0.0030 + 0.0068 * Math.sin(deg(a))]);
    write(c, "SALÕES", 0, 0.0088, 0.0034, 700);
  }],
  ["#dcc428", words(0.0086, "H.M")],
  ["#d8692c", (c) => { shoe(c); write(c, "AVARIA", 0.0085, -0.0052, 0.0025, 700); write(c, "e.p", 0.0085, 0.0062, 0.0025, 700); }],
  ["#c8203a", words(0.0036, "CONVEL", "DESLIGADO")], ["#2a80bc", words(0.0031, "ALARME", "PASSAGEIROS")],
  ["#d8692c", (c) => { c.lineWidth = 0.0005; for (const x of [-0.0098, 0.0098]) { c.strokeRect(x - 0.0044, -0.0085, 0.0088, 0.0170); c.strokeRect(x - 0.0024, -0.0062, 0.0048, 0.0058); c.strokeRect(x - 0.0024, 0.0008, 0.0048, 0.0058); } }],
  ["#dcc428", (c) => {
    c.lineWidth = 0.0006; stroke(c, [-0.0110, -0.0045], [-0.0088, 0.0036], [-0.0066, -0.0045], [-0.0044, 0.0036], [-0.0022, -0.0045], [0, 0.0036], [0.0022, -0.0045]);
    c.beginPath(); c.moveTo(0.0052, -0.0062); c.lineTo(0.0090, -0.0062); c.quadraticCurveTo(0.0066, 0, 0.0090, 0.0062); c.lineTo(0.0052, 0.0062); c.quadraticCurveTo(0.0026, 0, 0.0052, -0.0062); c.fill();
  }],
  ["#9c4490", (c) => { shoe(c); write(c, "e.p", 0.0085, -0.0062, 0.0024, 700); write(c, "EM", 0.0085, 0, 0.0024, 700); write(c, "SERVIÇO", 0.0085, 0.0062, 0.0024, 700); }],
  ["#5aae52", words(0.0033, "CONVEL", "EM", "SERVIÇO")],
];
/** Which lamp is which, by its place in that list. None tells that the brake is on: "e.p. em serviço" says that the electric control of it works. */
export const LAMP = { vigilance: 7, doors: 11, convel: 14 } as const;
const lamp = ([colour, paint]: [string, Paint], i: number): Print => drawn(0.0357, 0.0274, 7000, (c) => {
  c.fillStyle = colour; c.fillRect(-1, -1, 2, 2);
  const g = c.createRadialGradient(0, -0.002, 0.004, 0, 0, 0.026); g.addColorStop(0, "rgba(255,255,255,0.10)"); g.addColorStop(1, "rgba(0,0,0,0.22)");
  c.fillStyle = g; c.fillRect(-1, -1, 2, 2);
  c.strokeStyle = "rgba(20,10,8,0.75)"; c.lineWidth = 0.0009; c.strokeRect(-0.0357 / 2, -0.0274 / 2, 0.0357, 0.0274);
  c.fillStyle = c.strokeStyle = "rgba(26,14,14,0.86)"; paint(c);
}, { glow: 0, matt: 0.62, rough: 0.34, ...(i === LAMP.convel ? { lights: [0.05, 0.16, 0.05] } : {}) });
/** What a lamp gives while it is out, for the colours can be told in the dark. By eye. */
export const UNLIT = 0.05;

// ── The screen ───────────────────────────────────────────────────────────
const SCREEN = { w: 0.1330, h: 0.0705, fine: 7200 };
/** What it says now: a line of what is asked for, and two of figures. */
export const saying = { asked: "", effort: "", speed: "" };
const LINES = { asked: [-0.0410, -0.0260], effort: [-0.0350, -0.0060], speed: [-0.0350, 0.0060] } as const, lineIn = ([left, middle]: readonly [number, number]): PieceOf => {
  const { fine, w, h } = SCREEN;
  return { x: Math.floor((left + w / 2) * fine) - 4, y: Math.floor((middle - 0.0045 + h / 2) * fine), w: Math.ceil(0.0720 * fine), h: Math.ceil(0.0090 * fine) };
};
/** Where on the screen each is, in points. */
export const LINE_AT = { asked: lineIn(LINES.asked), effort: lineIn(LINES.effort), speed: lineIn(LINES.speed) };
const screen: Paint = (c) => {
  const { fine, w, h } = SCREEN;
  c.setTransform(fine, 0, 0, fine, (w * fine) / 2, (h * fine) / 2);
  c.fillStyle = "#a9b8a9"; c.fillRect(-w / 2, -h / 2, w, h);
  c.fillStyle = c.strokeStyle = "#141b18";
  c.lineWidth = 0.0004; c.strokeRect(-0.0655, -0.0338, 0.0200, 0.0300);
  c.textAlign = "left"; c.textBaseline = "middle";
  const text = (t: string, x: number, y: number, size = 0.0066) => fillText(c, `500 ${size}px ui-monospace, Menlo, monospace`, t, x, y);
  for (const line of ["asked", "effort", "speed"] as const) text(saying[line], LINES[line][0], LINES[line][1]);
  c.fillRect(-w / 2, 0.0275, 0.0330, 0.0080); stroke(c, [-w / 2, 0.0275], [w / 2, 0.0275]);
  c.fillStyle = "#a9b8a9"; text("Motora:", -0.0650, 0.0314, 0.0046);
  c.fillStyle = "#141b18"; text("01", -0.0300, 0.0314, 0.0046);
};

// ── Labels ───────────────────────────────────────────────────────────────
const name = (w: number, text: string, h = 0.0034): Print => drawn(w, 0.0058, 9000, (c) => { c.fillStyle = "#e4e3dc"; write(c, text, 0, 0, h, 600); }, { glow: 0.06 });
/** Under a switch, with the mark beside its slot. */
const plate = (...lines: string[]): Print => drawn(0.0340, 0.0280, 8000, (c) => {
  c.fillStyle = "#26262a"; lines.forEach((t, i) => { const long = Math.min(1, 13.5 / t.length); c.save(); c.scale(long, 1); write(c, t, 0, 0.0094 + (i - (lines.length - 1) / 2) * 0.0036, 0.0031, 500); c.restore(); });
  round(c, 0.0112, -0.0040, 0.0009); c.fill();
}, { glow: 0, rough: 0.45 });
const SWITCHES = [["Pantógrafo"], ["Disjuntor", "Principal"], ["Areeiros"], ["Livro", "Horário"], ["Iluminação", "Instrumentos"], ["Iluminação", "Cabine"], ["Teste", "Lâmpadas"], ["Iluminação", "Ind. Destino"], ["Iluminação", "Passageiros"], ["Faróis", "Principais"], ["Selecção", "Portas"], []];
/** Words on the desk, each at its place about the middle of the print. */
const onDesk = (w: number, h: number, paint: Paint): Print => drawn(w, h, 7000, (c) => { c.fillStyle = c.strokeStyle = INK; paint(c); }, { glow: 0.03 });
const wedge = (c: Ctx, ...pts: [number, number][]) => { c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.closePath(); c.fill(); };

const arrow = (c: Ctx, x: number, y: number, turn: number) => { c.save(); c.translate(x, y); c.rotate(deg(turn)); c.lineWidth = 0.0005; c.beginPath(); for (const [a, b] of [[-0.0045, -0.0014], [0.0005, -0.0014], [0.0005, -0.0040], [0.0052, 0], [0.0005, 0.0040], [0.0005, 0.0014], [-0.0045, 0.0014]]) c.lineTo(a, b); c.closePath(); c.stroke(); c.restore(); };
const signKeys: Paint = (c) => {
  const at = (r: number, k: number): [number, number] => [-0.0669 + k * 0.0191, -0.0287 + r * 0.0191], key = (r: number, k: number, t: string, h = 0.0034, dx = 0, dy = 0) => write(c, t, at(r, k)[0] + dx, at(r, k)[1] + dy, h, 600);
  c.fillStyle = c.strokeStyle = "#cfd4cf";
  [[0, 5, "1"], [0, 6, "2"], [0, 7, "3"], [1, 5, "4"], [1, 6, "5"], [1, 7, "6"], [2, 5, "7"], [2, 6, "8"], [2, 7, "9"], [3, 6, "0"]].forEach(([r, k, t]) => key(r as number, k as number, t as string, 0.0030, -0.0030, 0.0030));
  key(3, 0, "F1", 0.0028); key(3, 2, "F2", 0.0028); key(3, 3, "ESPECIAL", 0.0025);
  for (const [r, k, turn] of [[2, 0, 180], [2, 1, -90], [2, 2, 0], [3, 1, 90]]) arrow(c, ...at(r, k), turn);
  c.lineWidth = 0.0005;
  const [x, y] = at(3, 4); round(c, x, y, 0.0048); c.stroke(); stroke(c, [x, y - 0.0034], [x, y], [x + 0.0030, y]);
  const [u, v] = at(2, 4); for (let i = 0; i < 12; i++) { const a = deg(i * 30); stroke(c, [u + 0.0022 * Math.cos(a), v + 0.0022 * Math.sin(a)], [u + 0.0048 * Math.cos(a), v + 0.0048 * Math.sin(a)]); } round(c, u, v, 0.0018); c.stroke();
  const [p, q] = at(2, 3); round(c, p, q, 0.0020); c.stroke(); stroke(c, [p - 0.0046, q + 0.0038], [p + 0.0046, q - 0.0038]); stroke(c, [p - 0.0044, q - 0.0016], [p - 0.0026, q - 0.0008]); stroke(c, [p + 0.0044, q + 0.0016], [p + 0.0026, q + 0.0008]);
  c.fillStyle = "#3a3414"; key(3, 5, "APAGAR", 0.0025); key(3, 7, "OK", 0.0028);
};
/** The radio's keys: figures, and bars where words cannot be read. */
const radioKeys: Paint = (c) => {
  const x = [0.0820, 0.1010, 0.1200, 0.1390, 0.1690, 0.1880, 0.2070].map((v) => v - 0.1445), y = [0.0657, 0.0464, 0.0275, 0.0073].map((v) => 0.0365 - v);
  c.fillStyle = c.strokeStyle = "#3d2806";
  [..."123456789"].forEach((t, i) => write(c, t, x[4 + (i % 3)], y[Math.floor(i / 3)], 0.0056, 700)); write(c, "0", x[5], y[3], 0.0056, 700);
  c.globalAlpha = 0.6;
  for (const [r, k] of [[0, 0], [1, 3], [2, 3], [3, 1], [3, 2], [3, 3], [3, 4]]) for (const s of [-1, 1]) c.fillRect(x[k] - 0.0044, y[r] + s * 0.0021 - 0.0006, 0.0088, 0.0012);
  c.fillRect(x[6] - 0.0040, y[3] - 0.0007, 0.0080, 0.0014); c.fillRect(x[0] - 0.0016, y[3] - 0.0007, 0.0032, 0.0014);
  c.globalAlpha = 1; c.lineWidth = 0.0009;
  stroke(c, [x[0] - 0.0036, y[2]], [x[0] + 0.0034, y[2]]); stroke(c, [x[0] + 0.0010, y[2] - 0.0024], [x[0] + 0.0034, y[2]], [x[0] + 0.0010, y[2] + 0.0024]);
  for (const k of [1, 2]) { c.beginPath(); c.moveTo(x[k] - 0.0038, y[2] + 0.0030); c.quadraticCurveTo(x[k] - 0.0030, y[2] - 0.0034, x[k] + 0.0038, y[2] - 0.0032); c.stroke(); }
};
const screenKeys: Paint = (c) => {
  c.fillStyle = c.strokeStyle = "#26241f";
  const y = (i: number) => -0.0330 + i * 0.0220 - 0.0036, l = -0.0885 - 0.0024, r = 0.0885 - 0.0028;
  wedge(c, [l - 0.0026, y(0) + 0.0012], [l + 0.0026, y(0) + 0.0012], [l, y(0) - 0.0014]); wedge(c, [l - 0.0026, y(1) - 0.0012], [l + 0.0026, y(1) - 0.0012], [l, y(1) + 0.0014]);
  c.lineWidth = 0.0004; round(c, l, y(2), 0.0013); c.stroke(); for (let i = 0; i < 8; i++) { const a = deg(i * 45); stroke(c, [l + 0.0018 * Math.cos(a), y(2) + 0.0018 * Math.sin(a)], [l + 0.0026 * Math.cos(a), y(2) + 0.0026 * Math.sin(a)]); }
  round(c, l, y(3), 0.0019); c.stroke(); c.beginPath(); c.arc(l, y(3), 0.0019, deg(-90), deg(90)); c.fill();
  ["F1", "F2", "F3", "OK"].forEach((t, i) => write(c, t, r, y(i), 0.0030, 600));
  c.globalAlpha = 0.35; for (const x of [-0.0885, 0.0885]) for (let i = 0; i < 4; i++) c.fillRect(x - 0.0055, -0.0330 + i * 0.0220 + 0.0056, 0.0110, 0.0004); c.globalAlpha = 1;
};

export const PRINTS: Record<string, Print> = {
  "sign-danger": SIGNS["sign-danger"],
  "dial-speed": dial(720, SPEED, [10, 5, 20], [0.150, 0.630, 0.760, 0.915], speed), "dial-effort": dial(720, EFFORT, [50, 10, 50], [0.150, 0.640, 0.790, 0.925], effort), "dial-volts": dial(720, VOLTS, [5, 1, 5], [0.140, 0.640, 0.790, 0.920], kilo("kV")),
  "dial-cylinder": dial(460, CYLINDER, [1, 0.1, 1], [0.110, 0.590, 0.700, 0.860], air("Cilindro Freio")), "dial-pipe": dial(460, PIPE, [1, 0.2, 1], [0.110, 0.590, 0.700, 0.860], air("Conduta Geral")),
  ...Object.fromEntries(LAMPS.map((l, i) => [`lamp-${i}`, lamp(l, i)])),
  ...Object.fromEntries([0, 1, 2].flatMap((n) => [0, 1, 2, 3, 4, 5, 6].map((s) => [`figure-${n}-${s}`, figure]))),
  screen: { wide: Math.round(SCREEN.w * SCREEN.fine), high: Math.round(SCREEN.h * SCREEN.fine), paint: screen, glow: 0.32, matt: 0.34, rough: 0.2, lights: [0.16, 0.19, 0.16], live: true },
  strip: drawn(0.595, 0.0090, 3400, strip, { glow: 0.06 }), wheels: drawn(0.166, 0.0110, 6000, wheels("121080679"), { glow: 0.08 }),
  "keys-screen": drawn(0.1960, 0.0860, 5600, screenKeys, { glow: 0 }), "keys-sign": drawn(0.1510, 0.0740, 6000, signKeys, { glow: 0.03 }), "keys-radio": drawn(0.1380, 0.0720, 6000, radioKeys, { glow: 0 }),
  maker: drawn(0.0230, 0.0040, 12000, (c) => { c.fillStyle = "#9c9a92"; write(c, "SIEMENS", 0, 0, 0.0030, 700); }, { glow: 0.02 }),
  "maker-monitor": drawn(0.0240, 0.0120, 8000, (c) => {
    c.strokeStyle = "#93764a"; c.lineWidth = 0.0013;
    c.beginPath(); c.arc(-0.0055, 0, 0.0032, deg(-60), deg(60), true); c.lineTo(0.0010, 0.0028); c.stroke(); c.beginPath(); c.arc(0.0040, 0, 0.0032, deg(120), deg(-120), true); c.lineTo(-0.0010, -0.0028); c.stroke();
  }, { glow: 0.02 }),
  "name-cylinder": name(0.0330, "Pressão CF"), "name-pipe": name(0.0440, "Pressão RP/CG"), "name-speed": name(0.0350, "Velocímetro"), "name-effort": name(0.0400, "Dinamómetro"), "name-volts": name(0.0460, "Tensão Catenária"),
  "name-screen": name(0.0420, "Monitor SIBAS"), "name-sign": name(0.0460, "Indicador Destino"), "name-radio": name(0.0560, "Rádio Solo/Comboio"), "name-intercom": name(0.0290, "Interfonia"),
  ...Object.fromEntries(SWITCHES.map((lines, i) => [`switch-${i}`, plate(...lines)])),
  "sign-brake": onDesk(0.0560, 0.1040, (c) => {
    const at = (x: number, away: number): [number, number] => [x + 0.3240, 0.5930 - away];
    write(c, "FREIO", ...at(-0.3360, 0.6386), 0.0036, 700); write(c, "MARCHA", ...at(-0.3315, 0.6247), 0.0036, 700); write(c, "MÁX. SERVIÇO", ...at(-0.3167, 0.5470), 0.0036, 700);
    wedge(c, at(-0.3425, 0.6114), at(-0.3400, 0.5803), at(-0.3295, 0.5808)); round(c, ...at(-0.3470, 0.5950), 0.0012); c.fill();
  }),
  "sign-traction": onDesk(0.0400, 0.0960, (c) => {
    const at = (x: number, away: number): [number, number] => [x - 0.1460, 0.5930 - away];
    write(c, "TRACÇÃO", ...at(0.1462, 0.6306), 0.0044, 700); wedge(c, at(0.1376, 0.6230), at(0.1530, 0.6230), at(0.1565, 0.5612));
    c.lineWidth = 0.0009; round(c, ...at(0.1568, 0.5512), 0.0024); c.stroke();
  }),
  "sign-reverser": onDesk(0.0840, 0.1020, (c) => {
    const at = (x: number, away: number): [number, number] => [x - 0.2800, 0.6510 - away], [x, y] = at(0.2775, 0.6530);
    write(c, "A", ...at(0.2506, 0.6791), 0.0032, 700); write(c, "0", ...at(0.2775, 0.6894), 0.0032, 700); write(c, "N", ...at(0.3030, 0.6800), 0.0032, 700); write(c, "AT", ...at(0.3135, 0.6530), 0.0032, 700); write(c, "INVERSOR", ...at(0.2790, 0.6132), 0.0040, 700);
    c.lineWidth = 0.0007; for (const [a, from, to] of [[90, 0.0190, 0.0320], [45, 0.0190, 0.0320], [0, 0.0190, 0.0320], [135, 0.0190, 0.0320], [-90, 0.0190, 0.0350]]) stroke(c, [x + from * Math.cos(deg(a)), y - from * Math.sin(deg(a))], [x + to * Math.cos(deg(a)), y - to * Math.sin(deg(a))]);
  }),
  "sign-plunger": onDesk(0.0420, 0.0070, (c) => { c.globalAlpha = 0.8; for (let i = 0; i < 6; i++) c.fillRect(-0.0190 + i * 0.0064, -0.0015, 0.0046, 0.0030); }), "sign-socket": onDesk(0.0300, 0.0050, (c) => { c.globalAlpha = 0.7; for (let i = 0; i < 6; i++) c.fillRect(-0.0140 + i * 0.0047, -0.0010, 0.0034, 0.0020); }),
  "sign-saloon": name(0.0260, "SALÃO"), "sign-cab": name(0.0260, "CABINE"), "sign-battery": name(0.0560, "BATERIA LIGADA"),
};
