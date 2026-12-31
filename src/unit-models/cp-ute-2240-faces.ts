// What is printed on the desk of the CP UTE 2240 and lights up on it, drawn after the two photographs that
// blender/cp-ute-2240/cab.py names. What cannot be read in either is left out. In metres, y down.

import * as THREE from "three";

import { angleOf, SANS } from "./cab-kit.ts";
import { fillText } from "./lettering.ts";

import type { Print } from "./baked-cab.ts";
import type { DialFace, Paint } from "./cab-kit.ts";

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;
const deg = THREE.MathUtils.degToRad, INK = "#e2ebf0";
/** Where a scale runs; the faces are painted here. */
const scale = (from: number, to: number, start: number, sweep: number): DialFace => ({ from, to, start, sweep, major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} });
export const SPEED = scale(0, 150, 151, 235);
/** To 12 bar, as the hands then stand at 5 and 10 in the older photograph; its numerals are not legible. */
export const AIR = scale(0, 12, 118, 264);

export const write = (c: Ctx, text: string, x: number, y: number, h: number, weight = 600, font = SANS) => {
  c.save();
  c.translate(x, y); c.scale(h / 72, h / 72);
  c.textAlign = "center"; c.textBaseline = "alphabetic";
  fillText(c, `${weight} 100px ${font}`, text, 0, 36);
  c.restore();
};
export const stroke = (c: Ctx, ...pts: Pt[]) => { c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.stroke(); };
export const round = (c: Ctx, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, 7); };
/** Something of so many metres, painted about its middle, `fine` points to a metre. */
export const drawn = (w: number, h: number, fine: number, paint: Paint, more: Partial<Print> = {}): Print => ({
  wide: Math.round(w * fine), high: Math.round(h * fine), glow: 0.05, rough: 0.5, ...more,
  paint(c) {
    c.setTransform(fine, 0, 0, fine, (w * fine) / 2, (h * fine) / 2);
    c.fillStyle = c.strokeStyle = INK; c.lineCap = c.lineJoin = "round";
    paint(c);
  },
});

/** An outlined label with its lines, or with none where they cannot be read. */
const label = (w: number, h: number, ...lines: string[]): Print => drawn(w, h, 6000, (c) => {
  c.lineWidth = 0.0007;
  c.beginPath(); c.roundRect(-w / 2 + 0.0008, -h / 2 + 0.0008, w - 0.0016, h - 0.0016, h / 2); c.stroke();
  lines.forEach((t, i) => write(c, t, 0, (i - (lines.length - 1) / 2) * 0.0070, 0.0042));
});

// ── What lights up ───────────────────────────────────────────────────────
/** How bright what is lit is, and how little of the light that falls on it is thrown back while it is not. By eye. */
export const LIT = 1;
const UNLIT = { glow: 0, matt: 0.07, rough: 0.3 };
const RED = "#ff1a0c", GREEN = "#00f03c", AMBER = "#ffd800";
/** Two dots to a bar, as in 2025. */
const bar = (colour: string): Print => drawn(0.0030, 0.0078, 5000, (c) => {
  c.fillStyle = "#14110d"; c.beginPath(); c.roundRect(-0.0015, -0.0039, 0.0030, 0.0078, 0.0012); c.fill();
  c.fillStyle = colour; for (const y of [-0.0017, 0.0017]) { c.beginPath(); c.ellipse(0, y, 0.0013, 0.0018, 0, 0, 7); c.fill(); }
}, UNLIT);
const lamp = (colour: string, paint: Paint = () => {}): Print => drawn(0.0252, 0.0152, 7000, (c) => { c.fillStyle = colour; c.fillRect(-1, -1, 2, 2); c.fillStyle = "rgba(40,0,0,0.75)"; paint(c); }, UNLIT);
const figure = drawn(0.0044, 0.00125, 9000, (c) => { c.fillStyle = "#ff1c12"; c.beginPath(); c.roundRect(-0.0021, -0.0006, 0.0042, 0.0012, 0.0005); c.fill(); }, UNLIT);
/** The strokes of each figure: top, two at the right, foot, two at the left, middle. */
export const FIGURES = ["1111110", "0110000", "1101101", "1111001", "0110011", "1011011", "1011111", "1110000", "1111111", "1111011"];
export const BARS = { effort: 30, line: 21, battery: 21 } as const;
const colourOf = { effort: (i: number) => (i < 15 ? RED : GREEN), line: (i: number) => (i < 4 ? RED : AMBER), battery: (i: number) => (i < 3 ? RED : AMBER) };

// ── The rings the bars stand in ──────────────────────────────────────────
const ringEffort: Paint = (c) => {
  // Braking up the left in fives from 10, pulling up the right in eights.
  const taper = (from: number, to: number, colour: string) => {
    const N = 40, at = (i: number, r: number): Pt => { const a = deg(from + ((to - from) * i) / N); return [r * Math.sin(a), -r * Math.cos(a)]; };
    c.fillStyle = colour;
    c.beginPath();
    for (let i = 0; i <= N; i++) c.lineTo(...at(i, 0.0530));
    for (let i = N; i >= 0; i--) c.lineTo(...at(i, 0.0530 - 0.0004 - 0.0058 * (i / N)));
    c.fill();
  };
  taper(-4, -143, "#b0252c"); taper(4, 143, "#128a55");
  c.fillStyle = INK; c.lineWidth = 0.0009;
  stroke(c, [0, -0.0525], [0, -0.0110]);
  round(c, 0, -0.0528, 0.0014); c.fill();
  write(c, "kN", 0, -0.0040, 0.0062, 700);
  const bent = (text: string, from: number, to: number) => [...text].forEach((ch, i) => { c.save(); c.rotate(deg(from + ((to - from) * i) / (text.length - 1))); write(c, ch, 0, -0.0425, 0.0054, 700); c.restore(); });
  bent("Frenagem", -88, -20); bent("Tracção", 30, 86);
  for (let i = 0; i < 15; i++) for (const s of [-1, 1]) {
    if (s < 0 && i % 2) continue;
    const a = deg(s * (5 + i * 10));
    write(c, String(s < 0 ? 10 + i * 5 : 8 + i * 8), 0.0705 * Math.sin(a), -0.0705 * Math.cos(a), 0.0027, 500);
  }
};
const ringVolts: Paint = (c) => {
  const line: Pt = [0, -0.0090], battery: Pt = [0.0005, 0.0557];
  for (let i = 0; i < 21; i++) { const a = deg(-90 + i * 9); write(c, String(42 + i * 3), battery[0] + 0.0535 * Math.sin(a), battery[1] - 0.0535 * Math.cos(a), 0.0027, 500); }
  write(c, "kV", line[0], line[1] - 0.0065, 0.0046, 700); write(c, "Volts", battery[0], battery[1] - 0.0070, 0.0046, 700);
  // A pantograph over the one, a battery over the other.
  c.lineWidth = 0.0010;
  c.beginPath(); c.arc(line[0], line[1] - 0.0080, 0.0200, deg(-115), deg(-65)); c.stroke();
  stroke(c, [line[0], line[1] - 0.0280], [line[0] - 0.0048, line[1] - 0.0215], [line[0] + 0.0028, line[1] - 0.0170]);
  round(c, line[0] + 0.0032, line[1] - 0.0168, 0.0015); c.fill();
  const [x, y] = [battery[0], battery[1] - 0.0215];
  stroke(c, [x - 0.0065, y], [x - 0.0014, y]); stroke(c, [x - 0.0014, y - 0.0040], [x - 0.0014, y + 0.0040]); stroke(c, [x + 0.0014, y - 0.0024], [x + 0.0014, y + 0.0024]); stroke(c, [x + 0.0014, y], [x + 0.0065, y]);
};

// ── Dials ────────────────────────────────────────────────────────────────
/** Within a circle one across. */
const dial = (points: number, paint: Paint): Print => ({
  wide: points, high: points, glow: 0.24, rough: 0.6,
  paint(c) { c.fillStyle = "#17181a"; c.fillRect(0, 0, points, points); c.setTransform(points / 2, 0, 0, points / 2, points / 2, points / 2); c.fillStyle = c.strokeStyle = "#e9e8e2"; paint(c); },
});
const speed: Paint = (c) => {
  for (let n = 0; n <= 150; n += 5) {
    const a = angleOf(SPEED, n), big = n % 10 === 0;
    c.lineWidth = big ? 0.037 : 0.028; c.strokeStyle = big ? "#f1f0ea" : "#a4aaa2";
    stroke(c, [Math.cos(a) * (big ? 0.755 : 0.82), Math.sin(a) * (big ? 0.755 : 0.82)], [Math.cos(a) * (big ? 0.94 : 0.91), Math.sin(a) * (big ? 0.94 : 0.91)]);
    if (n % 20 === 0) write(c, String(n), Math.cos(a) * 0.63, Math.sin(a) * 0.63, 0.135, 700);
  }
  write(c, "ABB", 0, 0, 0.125, 800); write(c, "km/h", 0, 0.42, 0.095, 700);
  c.fillStyle = "#3a352c"; for (const x of [-0.36, 0.36]) { round(c, x, 0.42, 0.022); c.fill(); }
  c.fillStyle = "#140606"; c.fillRect(-0.12, 0.62, 0.48, 0.20);
};
const air: Paint = (c) => {
  for (let bars = 0; bars <= 12; bars += 0.5) {
    const a = angleOf(AIR, bars), big = bars % 1 === 0;
    c.lineWidth = big ? 0.045 : 0.024;
    stroke(c, [Math.cos(a) * (big ? 0.72 : 0.82), Math.sin(a) * (big ? 0.72 : 0.82)], [Math.cos(a) * 0.92, Math.sin(a) * 0.92]);
  }
  c.lineWidth = 0.014; c.beginPath(); c.arc(0, 0, 0.93, deg(118), deg(118 + 264)); c.stroke();
};

// ── Pictures ─────────────────────────────────────────────────────────────
/** A car's end with its window. */
const coach = (c: Ctx, x: number, y: number) => { c.fillStyle = INK; c.fillRect(x - 0.0036, y - 0.0060, 0.0072, 0.0120); c.fillStyle = "#1a3f5c"; c.fillRect(x - 0.0024, y - 0.0044, 0.0048, 0.0046); c.fillStyle = INK; };
/** A car from above, and which of its sides the lamps or doors there are on. */
const carFromAbove = (c: Ctx, x: number, y: number, ticks: number[]) => {
  c.lineWidth = 0.0009;
  c.strokeRect(x - 0.0030, y - 0.0105, 0.0060, 0.0210);
  for (const t of ticks) for (const s of [-1, 1]) stroke(c, [x + t * 0.0030, y + s * 0.0045], [x + t * 0.0068, y + s * 0.0045]);
};
const bulb = (c: Ctx, x: number, y: number) => { c.lineWidth = 0.0008; round(c, x + 0.0012, y, 0.0026); c.stroke(); for (const s of [-1, 0, 1]) stroke(c, [x - 0.0024, y + s * 0.0016], [x - 0.0056, y + s * 0.0032]); };
const star = (c: Ctx, x: number, y: number) => { for (const [a, b] of [[-0.0034, -0.0022], [0.0002, -0.0030], [0.0032, -0.0012], [-0.0024, 0.0014], [0.0012, 0.0008], [0.0036, 0.0024]]) { round(c, x + a, y + b, 0.0012); c.fill(); } };
const hand = (c: Ctx, x: number, y: number) => { c.beginPath(); c.ellipse(x, y + 0.0018, 0.0066, 0.0048, -0.2, 0, 7); c.fill(); for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(x - 0.0046 + i * 0.0034, y - 0.0040 - i * 0.0009, 0.0015, 0.0028, 0.12, 0, 7); c.fill(); } };
const doors = (c: Ctx, x: number, y: number, leaves: number) => {
  c.lineWidth = 0.0010; c.beginPath(); c.roundRect(x - 0.0080, y - 0.0058, 0.0160, 0.0122, [0.0062, 0.0062, 0.0006, 0.0006]); c.stroke();
  if (leaves > 1) stroke(c, [x, y - 0.0058], [x, y + 0.0062]);
  c.lineWidth = 0.0007; for (const s of [-1, 1]) c.strokeRect(x + s * 0.0040 - 0.0024, y - 0.0034, 0.0048, 0.0042);
};
/** Under the seven buttons of the wing, which stand 44.5 mm apart: what has a shape in the photograph. */
const pictures: Paint = (c) => {
  const at = (i: number) => -0.1323 + i * 0.04455;
  for (const i of [0, 1, 2]) bulb(c, at(i) - 0.0110, -0.0070);
  for (const i of [3, 4]) star(c, at(i) - 0.0110, -0.0070);
  doors(c, at(0) + 0.0020, 0.0048, 2); hand(c, at(1) + 0.0050, 0.0048); hand(c, at(4) + 0.0050, 0.0048);
  c.fillRect(at(2) - 0.0200, 0.0055, 0.0420, 0.0050); c.fillRect(at(2) - 0.0070, -0.0030, 0.0110, 0.0100);
  c.beginPath(); c.roundRect(at(3) - 0.0060, -0.0020, 0.0145, 0.0130, [0.0045, 0.0045, 0.0006, 0.0006]); c.fill();
  c.lineWidth = 0.0016; round(c, at(5), -0.0040, 0.0060); c.stroke(); c.fillRect(at(5) - 0.0011, 0.0030, 0.0022, 0.0080);
};
const pantograph = (c: Ctx, x: number, y: number, s: number) => {
  c.lineWidth = s * 0.10;
  c.beginPath(); c.arc(x, y + s * 0.45, s, deg(-125), deg(-55)); c.stroke();
  stroke(c, [x + s * 0.1, y - s * 0.52], [x - s * 0.35, y - s * 0.05], [x + s * 0.35, y + s * 0.35]); round(c, x + s * 0.4, y + s * 0.42, s * 0.13); c.fill();
};
/** On the lamps: line voltage and circuit breaker, two of each. The others cannot be made out. */
const lamps: Paint = (c) => {
  c.strokeStyle = c.fillStyle = "#23272b";
  const x = (i: number) => -0.1421 + i * 0.04055;
  for (const y of [-0.0198, 0.0198]) {
    pantograph(c, x(1), y, 0.0062);
    c.lineWidth = 0.0010; stroke(c, [x(2), y - 0.0080], [x(2), y - 0.0030]); stroke(c, [x(2), y + 0.0080], [x(2), y + 0.0030], [x(2) + 0.0030, y - 0.0026]);
  }
};
/** Over the train protection panel. */
export const strip: Paint = (c) => {
  c.lineWidth = 0.0009;
  const at = (px: number) => px / 2700 - 0.3185, y = 0.0008;
  const link = (x: number) => { c.strokeRect(x - 0.0022, y - 0.0020, 0.0044, 0.0040); stroke(c, [x - 0.0062, y], [x - 0.0022, y]); stroke(c, [x + 0.0022, y], [x + 0.0062, y]); };
  round(c, at(92), y, 0.0025); c.stroke();
  c.fillRect(at(292) - 0.0025, y - 0.0028, 0.0050, 0.0056);
  write(c, "I", at(341), y, 0.0052, 700);
  c.beginPath(); c.arc(at(390), y - 0.0020, 0.0034, deg(25), deg(155)); c.stroke();
  for (const px of [595, 737, 1293, 1412]) link(at(px));
  stroke(c, [at(672) - 0.0045, y + 0.0020], [at(672) - 0.0010, y + 0.0020], [at(672) + 0.0010, y - 0.0020], [at(672) + 0.0045, y - 0.0020]);
  c.strokeRect(at(775) - 0.0028, y - 0.0020, 0.0056, 0.0040);
  for (const px of [818, 1205]) { const x = at(px); stroke(c, [x - 0.0045, y], [x + 0.0045, y]); for (const s of [-1, 1]) stroke(c, [x + s * 0.0025, y - 0.0016], [x + s * 0.0045, y], [x + s * 0.0025, y + 0.0016]); }
  round(c, at(880), y - 0.0010, 0.0020); c.stroke(); stroke(c, [at(880), y + 0.0010], [at(880), y + 0.0030]);
  stroke(c, [at(953) + 0.0014, y - 0.0030], [at(953) + 0.0014, y + 0.0020]); round(c, at(953), y + 0.0020, 0.0014); c.fill();
  stroke(c, [at(1027) - 0.0045, y], [at(1027), y]); stroke(c, [at(1027), y - 0.0026], [at(1027), y + 0.0026]);
  write(c, "T", at(1120), y, 0.0050, 700);
};
/** The thumbwheels of that panel, at these figures. */
export const wheels = (figures: string): Paint => (c) => { [0.3988, 0.4113, 0.4370, 0.4605, 0.4745, 0.4980, 0.5110, 0.5240, 0.5480].forEach((x, i) => write(c, figures[i] ?? "", x - 0.4735, 0, 0.0052, 600)); };

const menu: Paint = (c) => {
  const g = c.createLinearGradient(-0.11, 0, 0.11, 0);
  g.addColorStop(0, "#14406f"); g.addColorStop(1, "#0b1c3c");
  c.fillStyle = g; c.fillRect(-0.12, -0.09, 0.24, 0.18);
  c.strokeStyle = "#3a6595"; c.lineWidth = 0.0006;
  stroke(c, [-0.104, -0.0610], [0.108, -0.0610]); stroke(c, [-0.0580, -0.0790], [-0.0580, -0.0610]); stroke(c, [0.0420, -0.0790], [0.0420, -0.0610]);
  // Only the middle one can be read.
  for (const [y, text] of [[-0.0330], [0.0010, "Operacionalidade do comboio"], [0.0340]] as [number, string?][]) {
    c.fillStyle = "#0a55b4"; c.strokeStyle = "#4a8ad0"; c.lineWidth = 0.0007;
    c.beginPath(); c.roundRect(-0.0760, y - 0.0133, 0.1520, 0.0266, 0.0133); c.fill(); c.stroke();
    c.fillStyle = "#9fc2e2"; if (text) write(c, text, 0, y, 0.0043, 500);
  }
  c.fillStyle = "#0b5cc0"; c.fillRect(-0.0215, 0.0562, 0.0480, 0.0163);
  c.strokeStyle = "#082f63"; c.lineWidth = 0.0009; stroke(c, [-0.0030, 0.0650], [0.0008, 0.0660], [0.0070, 0.0610]);
};
const maker: Paint = (c) => {
  c.fillStyle = "#e9ebee"; c.fillRect(-1, -1, 2, 2);
  c.fillStyle = "#1d2a55";
  ["A", "L", "S", "T", "", "M"].forEach((t, i) => write(c, t, -0.0218 + i * 0.0085, 0, 0.0086, 700));
  c.strokeStyle = "#c8452e"; c.lineWidth = 0.0015; round(c, -0.0218 + 4 * 0.0085, 0, 0.0038); c.stroke();
};
/** On the keys of the radio, by its own metres: its figures, and what else is clear. */
const radio: Paint = (c) => {
  const key = (x: number, y: number, t: string, h = 0.0062) => write(c, t, x - 0.2478, 0.1652 - y, h, 700);
  [..."1234567890"].forEach((t, i) => key(0.1819 + i * 0.01508, 0.1229, t));
  ["11", "12", "13", "14"].forEach((t, i) => key(0.1605, 0.2007 - i * 0.01543, t, 0.0052));
  c.lineWidth = 0.0009;
  for (const y of [-0.0020, 0, 0.0020]) stroke(c, [0.1335 - 0.2478 - 0.0028, 0.1652 - 0.1628 + y], [0.1335 - 0.2478 + 0.0028, 0.1652 - 0.1628 + y]);
  for (const [y, s] of [[0.1759, -1], [0.1612, 1]]) { c.beginPath(); for (const [a, b] of [[-0.0030, -0.0020], [0.0030, -0.0020], [0, 0.0026]]) c.lineTo(0.3353 - 0.2478 + a, 0.1652 - y + s * b); c.closePath(); c.fill(); }
};
/** Its heading and rows; the words cannot be read. */
const notice: Paint = (c) => {
  c.fillStyle = "#dfe5da"; c.beginPath(); c.roundRect(-0.1007, -0.0555, 0.2015, 0.1110, 0.002); c.fill();
  c.fillStyle = "#b9c4b5"; for (let i = 0; i < 5; i++) c.fillRect(-0.0950, -0.0385 + i * 0.0180, 0.1900, 0.0085);
  c.fillStyle = "#5b645f";
  c.fillRect(-0.0950, -0.0500, 0.1880, 0.0036);
  for (let i = 0; i < 10; i++) for (let k = 0; k < [13, 9, 6, 6, 7, 5, 7, 6, 9, 0][i]; k++) c.fillRect(-0.0930 + k * 0.0142, -0.0362 + i * 0.0090, 0.0108, 0.0026);
  c.fillRect(-0.0200, 0.0482, 0.0420, 0.0026);
};
const word = (w: number, h: number, text: string, size: number, ink: string): Print => drawn(w, h, 7000, (c) => { c.fillStyle = ink; write(c, text, 0, 0, size, 600); }, { glow: 0.02 });

/** Signs that hang in any cab: where the fire extinguisher is, and high voltage. */
export const SIGNS: Record<string, Print> = {
  "sign-extinguisher": drawn(0.120, 0.120, 2600, (c) => {
    c.fillStyle = "#b3201a"; c.beginPath(); c.roundRect(-0.060, -0.060, 0.120, 0.120, 0.004); c.fill();
    c.fillStyle = c.strokeStyle = "#efece4"; c.lineWidth = 0.0015; c.beginPath(); c.roundRect(-0.0565, -0.0565, 0.113, 0.113, 0.003); c.stroke();
    c.beginPath(); c.roundRect(-0.0140, -0.0160, 0.0290, 0.0600, [0.0110, 0.0110, 0.003, 0.003]); c.fill();
    c.fillRect(-0.0040, -0.0260, 0.0090, 0.0110);
    c.lineWidth = 0.0040; stroke(c, [0.0180, -0.0330], [-0.0060, -0.0270]); stroke(c, [0.0190, -0.0230], [0.0000, -0.0240]);
    c.lineWidth = 0.0034; c.beginPath(); c.moveTo(-0.0050, -0.0240); c.bezierCurveTo(-0.0300, -0.0260, -0.0270, 0.0000, -0.0270, 0.0180); c.stroke();
    c.lineWidth = 0.0060; stroke(c, [-0.0270, 0.0160], [-0.0270, 0.0260]);
  }, { glow: 0.02 }),
  "sign-danger": drawn(0.110, 0.096, 3000, (c) => {
    const side = (r: number) => { c.beginPath(); for (const a of [-90, 30, 150]) c.lineTo(r * Math.cos(deg(a)), 0.0150 + r * Math.sin(deg(a))); c.closePath(); };
    c.fillStyle = c.strokeStyle = "#15140f"; c.lineWidth = 0.0070; side(0.0550); c.fill(); c.stroke();
    c.fillStyle = "#dcae12"; side(0.0450); c.fill();
    c.fillStyle = "#15140f"; c.beginPath();
    for (const [x, y] of [[0.0050, -0.0210], [-0.0110, 0.0100], [-0.0015, 0.0085], [-0.0065, 0.0290], [0.0125, 0.0010], [0.0025, 0.0025], [0.0110, -0.0185]]) c.lineTo(x, y);
    c.closePath(); c.fill();
  }, { glow: 0.02 }),
};

const DIAL_LIGHT: Partial<Print> = { lights: [0.14, 0.12, 0.10] };
export const PRINTS: Record<string, Print> = {
  ...SIGNS,
  "dial-speed": { ...dial(640, speed), ...DIAL_LIGHT }, "dial-pipes": dial(400, air), "dial-cylinder": dial(400, air),
  "ring-effort": drawn(0.156, 0.156, 5000, ringEffort, { glow: 0.16 }), "ring-volts": drawn(0.124, 0.150, 5000, ringVolts, { glow: 0.16 }),
  "lamp-doors": lamp("#ff1420", (c) => { c.fillRect(-0.0062, -0.0048, 0.0042, 0.0054); c.fillRect(0.0030, -0.0048, 0.0042, 0.0054); }),
  "lamp-brake": lamp("#ff1420", (c) => { c.beginPath(); c.ellipse(0, 0, 0.0058, 0.0036, 0, 0, 7); c.fill(); c.fillStyle = "#ff9aa0"; round(c, 0, 0, 0.0010); c.fill(); }),
  "lamp-convel": { ...lamp("#00f028", (c) => { c.fillStyle = "#06501a"; write(c, "Convel em", 0, -0.0026, 0.0028); write(c, "serviço", 0, 0.0030, 0.0028); }), lights: [0.05, 0.5, 0.12] },
  "push-alert": drawn(0.0235, 0.0235, 5000, (c) => { const g = c.createRadialGradient(0, 0, 0, 0, 0, 0.0118); g.addColorStop(0, "#ffb52a"); g.addColorStop(1, "#c8700c"); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); }, { ...UNLIT, matt: 0.2 }),
  menu: drawn(0.219, 0.1605, 3900, menu, { glow: 0.42, matt: 0.4, rough: 0.2, lights: [0.10, 0.24, 0.52] }), maker: drawn(0.0625, 0.0170, 5600, maker, { glow: 0.10 }),
  // At the figures of the older photograph; the last cannot be read.
  strip: drawn(0.595, 0.0090, 3400, strip, { glow: 0.08 }), wheels: drawn(0.166, 0.0110, 6000, wheels("12108085"), { glow: 0.12 }),
  "sign-pipes": label(0.0640, 0.0200), "sign-cylinder": label(0.0340, 0.0190), "sign-alert": label(0.0530, 0.0190), "sign-brake": label(0.0415, 0.0175), "sign-turner": label(0.0400, 0.0165), "sign-stop": label(0.0440, 0.0180),
  "sign-key": label(0.0450, 0.0175, "Ocupação", "Cabina"), "sign-mirrors": label(0.0560, 0.0225, "Regulação", "Retrovisores"), "sign-forward": label(0.0300, 0.0160, "Marcha", "à Frente"), "sign-back": label(0.0300, 0.0160, "Marcha", "Atrás"),
  "sign-start": drawn(0.1090, 0.0700, 5600, (c) => {
    c.lineWidth = 0.0007;
    for (const [y, ...lines] of [[-0.0196, "Arranque", "Automático"], [0.0198, "Reconhecimento", "de avaria"]] as [number, string, string][]) {
      c.beginPath(); c.moveTo(0.0400, y - 0.0125); c.lineTo(-0.0410, y - 0.0125); c.arc(-0.0410, y, 0.0125, deg(-90), deg(90), true); c.lineTo(0.0400, y + 0.0125); c.stroke();
      lines.forEach((t, i) => write(c, t, -0.0120, y + (i - 0.5) * 0.0082, 0.0042));
    }
  }),
  "sign-lamps": drawn(0.3120, 0.0670, 4600, (c) => {
    c.lineWidth = 0.0006; c.globalAlpha = 0.7;
    for (const i of [1, 2]) { c.beginPath(); c.roundRect(-0.1421 + i * 0.04055 - 0.0138, -0.0333, 0.0276, 0.0666, 0.0138); c.stroke(); }
    c.globalAlpha = 1;
    lamps(c);
  }),
  "sign-wiper": drawn(0.0200, 0.0160, 6000, (c) => { c.lineWidth = 0.0008; c.beginPath(); c.arc(0, 0.0060, 0.0110, deg(-140), deg(-40)); c.stroke(); c.beginPath(); c.arc(0, 0.0060, 0.0045, deg(-140), deg(-40)); c.stroke(); stroke(c, [-0.0030, 0.0050], [0.0050, -0.0030]); for (const s of [-1, 1]) stroke(c, [s * 0.0034, 0.0031], [s * 0.0084, -0.0011]); }),
  "sign-washer": drawn(0.0200, 0.0160, 6000, (c) => { c.lineWidth = 0.0008; c.fillRect(-0.0090, -0.0070, 0.0060, 0.0052); c.beginPath(); c.arc(-0.0040, 0.0070, 0.0115, deg(-75), deg(-5)); c.stroke(); c.beginPath(); c.arc(-0.0040, 0.0070, 0.0060, deg(-60), deg(-5)); c.stroke(); }),
  "sign-pantograph": drawn(0.0740, 0.0620, 5600, (c) => { carFromAbove(c, -0.0290, -0.0150, [-1]); carFromAbove(c, 0.0290, -0.0150, [1]); carFromAbove(c, 0, 0.0195, [-1, 1]); }),
  "sign-couple": drawn(0.0230, 0.0140, 6000, (c) => { c.fillRect(-0.0110, 0.0008, 0.0220, 0.0012); coach(c, -0.0045, 0); coach(c, 0.0045, 0); }),
  "sign-uncouple": drawn(0.0300, 0.0140, 6000, (c) => { for (const s of [-1, 1]) { c.fillRect(s * 0.0125 - 0.0022, 0.0008, 0.0044, 0.0012); coach(c, s * 0.0090, 0); } }),
  "sign-nought": word(0.0080, 0.0060, "0", 0.0042, "#4a4d52"), "sign-braking": word(0.0270, 0.0070, "Frenagem", 0.0038, "#6b4a22"), "sign-emergency": word(0.0290, 0.0070, "Emergência", 0.0036, "#4d0f14"),
  pictures: drawn(0.3130, 0.0245, 4600, pictures), radio: drawn(0.2700, 0.1060, 4400, radio, { glow: 0.12 }), notice: drawn(0.2015, 0.1110, 3600, notice, { glow: 0.03, rough: 0.7 }),
  ...Object.fromEntries(Object.entries(BARS).flatMap(([name, n]) => Array.from({ length: n }, (_, i) => [`bar-${name}-${i}`, bar(colourOf[name as keyof typeof BARS](i))]))),
  ...Object.fromEntries([0, 1, 2].flatMap((n) => [0, 1, 2, 3, 4, 5, 6].map((s) => [`figure-${n}-${s}`, figure]))),
};
