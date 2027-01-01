// What is printed on the desk of the CP UQE 3500 and shown on its screen, drawn after the photograph [2] of its
// profile: its scales, its words, its marks. What cannot be read there is left out.

import * as THREE from "three";

import { angleOf, SANS, say } from "./cab-kit.ts";
import { drawn, LIT, write } from "./cp-ute-2240-faces.ts";
import { fillText } from "./lettering.ts";

import type { DialFace, Paint } from "./cab-kit.ts";

const deg = THREE.MathUtils.degToRad;

// ── Dial faces ───────────────────────────────────────────────────────────
const plain = { major: 10, minor: 5, numeral: 20, text: String, size: 0.16, at: 0.68, extra: () => {} };
export const SPEED: DialFace = { ...plain, from: 0, to: 180, start: 148, sweep: 244 };
export const VOLTS: DialFace = { ...plain, from: 0, to: 30, start: 150, sweep: 240, minor: 1, numeral: 10, size: 0.2, at: 0.66 };
export const AIR: DialFace = { ...plain, from: 0, to: 12, start: 130, sweep: 280, major: 1, minor: 1, numeral: 1, size: 0.17, at: 0.62 };
/** Two scales about one zero: braking is spread wider than pulling. */
export const effortAngle = (kn: number) => deg(-90 + (kn >= 0 ? 1.55 * Math.min(kn, 80) : 2.72 * Math.max(kn, -48)));
const INK = "#e6e6de", BLACK = "#151816";

const line = (c: CanvasRenderingContext2D, a: number, r0: number, r1: number, w: number, colour = INK) => {
  c.strokeStyle = colour; c.lineWidth = w;
  c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke();
};
/** Prepares a square canvas as a unit circle about the pivot, y down. */
const onDial = (draw: Paint): Paint => (c) => {
  const S = c.canvas.width;
  c.fillStyle = BLACK;
  c.fillRect(0, 0, S, S);
  c.setTransform(S / 2, 0, 0, S / 2, S / 2, S / 2);
  c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = INK;
  draw(c);
};
const scale = (c: CanvasRenderingContext2D, f: DialFace, r: number, long: number, short: number) => {
  for (let i = 0; i <= Math.round((f.to - f.from) / f.minor); i++) {
    const v = f.from + i * f.minor, a = angleOf(f, v), big = v % f.major === 0;
    line(c, a, r - (big ? long : short), r, big ? 0.036 : 0.024);
    if (v % f.numeral === 0 && (v || f !== SPEED)) say(c, f.text(v), Math.cos(a) * f.at, Math.sin(a) * f.at, f.size, 700);
  }
};
export const paintSpeed = onDial((c) => {
  scale(c, SPEED, 0.94, 0.19, 0.11);
  say(c, "km/h", 0, 0.5, 0.14, 700, SANS);
  c.fillStyle = "#2a1413";                               // a window, unlit in the photo
  c.fillRect(-0.21, 0.6, 0.42, 0.36);
});
export const paintEffort = onDial((c) => {
  c.lineWidth = 0.2;
  for (const [a, b] of [[-20, -26.8], [-33.5, -46.8]]) { c.strokeStyle = "#3f8f5c"; c.beginPath(); c.arc(0, 0, 0.85, effortAngle(b), effortAngle(a)); c.stroke(); }
  for (let v = 1; v <= 46; v++) line(c, effortAngle(-v), v % 5 ? 0.83 : v % 10 ? 0.78 : 0.7, 0.95, v % 10 ? 0.015 : 0.034);
  for (let v = 1; v <= 75; v++) if (v < 25 || v % 5 === 0) line(c, effortAngle(v), v % 5 ? 0.85 : v % 10 ? 0.8 : 0.72, 0.95, v % 10 ? 0.015 : 0.034);
  line(c, effortAngle(0), 0.72, 0.95, 0.034);
  for (const v of [-46.8, 76.4]) line(c, effortAngle(v), 0.7, 0.95, 0.045, "#c5312a");
  for (const v of [-40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70]) say(c, String(Math.abs(v)), Math.cos(effortAngle(v)) * 0.6, Math.sin(effortAngle(v)) * 0.6, 0.165, 700);
  say(c, "−", -0.36, -0.12, 0.2, 700); say(c, "+", 0.42, -0.12, 0.2, 700);
  say(c, "kN", 0.02, 0.58, 0.2, 700, SANS);
});
export const paintVolts = onDial((c) => { scale(c, VOLTS, 0.95, 0.2, 0.12); say(c, "kV", 0, 0.42, 0.24, 700, SANS); });
export const paintBlind = onDial((c) => { for (let i = 0; i <= 30; i++) line(c, deg(150 + i * 8), i % 10 ? 0.83 : 0.75, 0.95, i % 10 ? 0.024 : 0.036); });
export const paintAir = onDial((c) => {
  c.strokeStyle = "#7f8d92"; c.lineWidth = 0.17;
  c.beginPath(); c.arc(0, 0, 0.9, angleOf(AIR, 0) - 0.02, angleOf(AIR, 12) + 0.02); c.stroke();
  scale(c, AIR, 0.98, 0.24, 0.24);
  say(c, "bar", 0, 0.56, 0.17, 600, SANS);
});

/** The menu as photographed; its first two keys cannot be read. */
export const paintMenu: Paint = (c) => {
  const g = c.createLinearGradient(0, 0, 1056, 792);
  g.addColorStop(0, "#a9b487"); g.addColorStop(0.5, "#cbd6a0"); g.addColorStop(1, "#c2cd8d");
  c.fillStyle = g; c.fillRect(0, 0, 1056, 792);
  c.fillStyle = "#3c4636"; c.textBaseline = "middle";
  c.textAlign = "center"; fillText(c, `500 29px ${SANS}`, "MENU DE CONTROLO", 535, 42);
  c.textAlign = "left";
  ["Sistema centralizado de avarias", "Dados sobre o comboio", "Menu de informação do comboio"].forEach((t, i) => {
    const y = 282 + i * 131;
    c.fillStyle = "#3c4636"; fillText(c, `400 26px ${SANS}`, t, 98, y);
    c.fillStyle = "#7d7424"; c.fillRect(790, y - 24, 106, 52);
    c.fillStyle = "#c9b52c"; c.fillRect(796, y - 18, 94, 40);
  });
  c.fillStyle = "#4d4712"; c.textAlign = "center"; fillText(c, `600 25px ${SANS}`, "MENU", 843, 546);
};
export const paintMaker: Paint = (c) => {
  c.fillStyle = "#c9ccd0"; c.textAlign = "center"; c.textBaseline = "middle";
  c.letterSpacing = "9px"; fillText(c, `700 74px ${SANS}`, "GEC ALSTHOM", 416, 104, 800);
  c.fillRect(8, 160, 816, 26);
  c.fillStyle = "#d4552a"; c.beginPath(); c.moveTo(392, 14); c.lineTo(440, 14); c.lineTo(416, 54); c.fill();
};
/** The frames round the radio's two fields: 8000 points a metre, from its left and upper edge. */
export const paintRadio: Paint = (c) => {
  const X = (u: number) => (u + 0.0605) * 8000, Y = (h: number) => (0.207 - h) * 8000;
  c.clearRect(0, 0, 1584, 1544);
  c.strokeStyle = "#14171b"; c.lineWidth = 8;
  c.beginPath(); c.roundRect(X(-0.036), Y(0.203), 1260, 348, 26); c.stroke();
  c.beginPath(); c.roundRect(X(-0.0405), Y(0.1245), 1400, 836, 26); c.stroke();
};
/** A notice too small to read. */
export const paintNotice: Paint = (c) => {
  c.fillStyle = "#a9b3b1"; c.fillRect(0, 0, 472, 368);
  c.fillStyle = "#7d8786"; for (let i = 0; i < 13; i++) for (const x of [28, 170, 312]) c.fillRect(x, 46 + i * 24, 118 - ((i * 37 + x) % 50), 7);
};

// ── Lamps ────────────────────────────────────────────────────────────────
/** The lamp panel's sixteen filters, by row, in the colours the photo's flash brought out. */
export const FILTERS = [
  "#76605a", "#785c58", "#c08a70", "#a9bdb9", "#5b8659", "#a3a43f", "#c9b983", "#cbb9a6",
  "#5a80a2", "#bfa23c", "#c8b290", "#b1c493", "#95473f", "#c9a565", "#b2c6a4", "#aebf90",
];
/** What a lamp gives while it is out. */
const UNLIT = 0.1;
export const glowOf = (lit: boolean) => (lit ? LIT : UNLIT);
/** One of them by its place there, in its own colour: what the flash and the window laid over it would make its light white. By eye, between the photo's and that of the same lamp on the 2300. */
const lamp = (place: number, colour: string, paint: Paint) => ({ place, print: drawn(0.0376, 0.0182, 7000, (c) => {
  c.fillStyle = colour; c.fillRect(-1, -1, 2, 2);
  c.fillStyle = c.strokeStyle = "rgba(34,28,16,0.8)"; c.lineWidth = 0.0006;
  paint(c);
}, { glow: UNLIT, rough: 0.34 }) });
/** A door's two leaves, each with its window over its panel, so far from the middle. */
const leaves = (off: number): Paint => (c) => {
  for (const x of [-off - 0.0088, off]) { c.strokeRect(x, -0.0070, 0.0088, 0.0140); for (const y of [-0.0052, 0.0008]) c.strokeRect(x + 0.0020, y, 0.0048, 0.0044); }
};
/** Those of the sixteen that can be told: one short word on yellow, which on the 2300 and the 5600 is H.M, a door's leaves apart on orange, as on the 2300, and meeting on green. */
export const LAMPS = { vigilance: lamp(5, "#a3a43f", (c) => write(c, "H.M", 0, -0.0004, 0.0029, 700)), open: lamp(13, "#cb8c42", leaves(0.0016)), shut: lamp(14, "#86b573", leaves(0)) };

// Legends of keys, in a circle of 1 about their middle.
export const arrow = (turn: number): Paint => (c) => {
  c.rotate((turn * Math.PI) / 2);
  c.beginPath(); for (const [x, y] of [[0, -0.32], [0.3, 0], [0.13, 0], [0.13, 0.28], [-0.13, 0.28], [-0.13, 0], [-0.3, 0]]) c.lineTo(x, y);
  c.closePath(); c.stroke();
};
export const triangle = (up: boolean): Paint => (c) => { const s = up ? 1 : -1; c.beginPath(); c.moveTo(0, -0.26 * s); c.lineTo(0.28, 0.2 * s); c.lineTo(-0.28, 0.2 * s); c.fill(); };
