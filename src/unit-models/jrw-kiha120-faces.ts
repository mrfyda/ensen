// What is written in the cab of the KiHa 120, drawn after the photographs named in blender/jrw-kiha120/cab.py: its dials, lamps and signs.
// What cannot be read there is left out.

import * as THREE from "three";

import { angleOf } from "./cab-kit.ts";
import { fillText, measureText } from "./lettering.ts";

import type { Print } from "./baked-cab.ts";
import type { DialFace, Paint } from "./cab-kit.ts";

type C = CanvasRenderingContext2D;
/** The letters: Noto Sans CJK, cut down to those that are used here (assets/fonts/noto-cab.woff). */
export const SIGNS = '"Noto Cab", sans-serif';
/** Points a millimetre of what is printed. */
const FINE = 6;
const INK = "#17181b", RED = "#d02634", CREAM = "#e6e5da";
const deg = THREE.MathUtils.degToRad;

// ── Dials: their scales as numbers, for the hands too ────────────────────
const face = (to: number, start: number, sweep: number): DialFace => ({ from: 0, to, start, sweep, major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} });
export const SPEED = face(120, 148, 244), SUPPLY = face(1500, 135, 270), BRAKE = face(1000, 135, 270);

const text = (c: C, words: string, x: number, y: number, size: number, ink = INK, wide = 0) => {
  c.fillStyle = ink; const font = `400 ${size * 100}px ${SIGNS}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.save(); c.translate(x, y); c.scale(0.01, 0.01);
  const long = measureText(c, font, words).width;
  if (wide) c.scale(Math.min(1, (wide * 100) / long), 1);
  fillText(c, font, words, 0, size * 5);
  c.restore();
};
/** A circle of 1 about the pivot, y down. */
const onDial = (draw: Paint, ground = "#eef0ee"): Paint => (c) => {
  const S = c.canvas.width;
  c.fillStyle = ground; c.fillRect(0, 0, S, S);
  c.setTransform(S / 2, 0, 0, S / 2, S / 2, S / 2);
  draw(c);
};
const mark = (c: C, a: number, r0: number, r1: number, w: number, ink = INK) => {
  c.strokeStyle = ink; c.lineWidth = w;
  c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke();
};
const paintSpeed = onDial((c) => {
  for (let v = 0; v <= 120; v += 2) mark(c, angleOf(SPEED, v), v % 20 ? (v % 10 ? 0.9 : 0.87) : 0.84, 0.965, v % 20 ? 0.007 : 0.026);
  for (let v = 0; v <= 120; v += 20) text(c, String(v), Math.cos(angleOf(SPEED, v)) * 0.68, Math.sin(angleOf(SPEED, v)) * 0.68 - (v % 120 ? 0 : 0.03), 0.17);
  text(c, "km/h", 0, 0.5, 0.17);
  for (const x of [-0.3, 0.3]) { c.fillStyle = "#6d6f70"; c.beginPath(); c.arc(x, 0.65, 0.05, 0, 7); c.fill(); mark(c, 0.5, -0.03, 0.03, 0.012); }
});
/** Two hands' names, and the bands that say how much air there should be. */
const pressure = (f: DialFace, step: number, major: number, names: [name: string, x: number, wide: number][], bands: [from: number, to: number, ink: string][], figures: [value: number, x: number, y: number][]): Paint => onDial((c) => {
  c.lineWidth = 0.075;
  for (const [a, b, ink] of bands) { c.strokeStyle = ink; c.beginPath(); c.arc(0, 0, 0.855, angleOf(f, a), angleOf(f, b)); c.stroke(); }
  c.strokeStyle = INK; c.lineWidth = 0.006;
  for (const r of [0.815, 0.895]) { c.beginPath(); c.arc(0, 0, r, angleOf(f, 0), angleOf(f, f.to)); c.stroke(); }
  for (let v = 0; v <= f.to; v += step) mark(c, angleOf(f, v), v % major ? 0.815 : 0.78, v % major ? 0.895 : 0.97, v % major ? 0.007 : 0.024);
  mark(c, angleOf(f, 490), 0.8, 0.96, 0.02, "#b4232c");
  for (const [v, x, y] of figures) text(c, String(v), x, y, 0.21, INK, 0.083 * String(v).length);
  text(c, "圧　力　計", -0.02, -0.43, 0.102);
  names.forEach(([name, x, wide], i) => text(c, `${i ? "黒針" : "赤針"}　${name}`, x, -0.31 + 0.095 * i, 0.06, i ? INK : RED, wide));
  text(c, "kPa", 0.02, 0.47, 0.13);
  c.strokeStyle = "#55585c"; c.lineWidth = 0.012; c.beginPath(); c.arc(0, 0.62, 0.18, 0, 7); c.stroke();      // a tester's stamp, which cannot be read
  for (const y of [0.56, 0.68]) { c.beginPath(); c.moveTo(-0.17, y); c.lineTo(0.17, y); c.stroke(); }
});
const GREEN_TO_BLUE: [number, number, string][] = [[360, 400, "#2f8f6b"], [400, 430, "#e0b52e"], [430, 485, "#2f74c8"]];
const paintSupply = pressure(SUPPLY, 25, 500, [["元空気ダメ", -0.02, 0.48], ["ツリアイ空気ダメ", -0.02, 0.49]], [...GREEN_TO_BLUE, [690, 780, RED]], [[0, -0.51, 0.46], [500, -0.49, -0.445], [1000, 0.43, -0.45], [1500, 0.395, 0.51]]);
const paintBrake = pressure(BRAKE, 20, 200, [["ブレーキシリンダ", -0.02, 0.64], ["ブレーキ管", -0.1, 0.48]], GREEN_TO_BLUE, [[0, -0.527, 0.487], [200, -0.63, -0.1], [400, -0.31, -0.58], [600, 0.27, -0.57], [800, 0.594, -0.093], [1000, 0.38, 0.487]]);
/** A railway watch, as drivers lay in the place for it: figures all round, a mark for every second. */
const paintWatch = onDial((c) => {
  for (let i = 0; i < 60; i++) mark(c, deg(6 * i), i % 5 ? 0.88 : 0.82, 0.95, i % 5 ? 0.012 : 0.034);
  for (let i = 1; i <= 12; i++) text(c, String(i), Math.sin(deg(30 * i)) * 0.63, -Math.cos(deg(30 * i)) * 0.63, 0.25);
}, "#f6f5ee");

// ── Signs ────────────────────────────────────────────────────────────────
/** A face of so many millimetres, drawn in them from its upper left corner. */
const print = (wide: number, high: number, draw: Paint, more: Partial<Print> = {}): Print => ({
  wide: Math.round(wide * FINE), high: Math.round(high * FINE), glow: 0.03, rough: 0.7,
  paint(c) { c.scale(FINE, FINE); draw(c); }, ...more,
});
/** A little plate with words in one line, or in several, or down it. */
const sign = (wide: number, high: number, words: string | string[], { ink = INK, ground = CREAM, size = 0, down = false }: { ink?: string; ground?: string; size?: number; down?: boolean } = {}): Print => print(wide, high, (c) => {
  c.fillStyle = ground; c.fillRect(0, 0, wide, high);
  if (down) {
    const all = [...words as string], step = (high * 0.94) / all.length;
    all.forEach((ch, i) => text(c, ch, wide / 2, high * 0.03 + step * (i + 0.5), size || Math.min(step * 0.92, wide * 0.8), ink));
    return;
  }
  const lines = [words].flat();
  lines.forEach((line, i) => text(c, line, wide / 2, (high * (i + 0.5)) / lines.length, size || (high * 0.72) / lines.length, ink, wide * 0.92));
});
/** Letters on what is there already. */
const words = (wide: number, high: number, list: [word: string, x: number, y: number, size: number, ink?: string][], more: Partial<Print> = {}, also: Paint = () => {}): Print => print(wide, high, (c) => {
  also(c);
  for (const [word, x, y, size, ink] of list) text(c, word, x, y, size, ink);
}, more);

/** How bright a lamp's sign is, out and lit: unlit it is not to be told from the dark glass over it. */
export const LIT = 1.5, OUT = 0;
/** Behind dark glass: only what shines is seen. */
const SMOKED = { matt: 0.03, glow: OUT, rough: 0.12 };
const GREEN = "#38d9a2", arrow = (up: boolean): Paint => (c) => {
  c.fillStyle = INK; c.save(); c.translate(13.75, 9.6); if (!up) c.scale(1, -1);
  c.beginPath(); for (const [x, y] of [[0, -6.5], [4.6, -0.6], [1.9, -0.6], [1.9, 6.5], [-1.9, 6.5], [-1.9, -0.6], [-4.6, -0.6]]) c.lineTo(x, y);
  c.fill(); c.restore();
};
const lamp = (ink: string, word: string | Paint): Print => print(27.5, 19.2, (c) => {
  c.fillStyle = ink; c.beginPath(); c.roundRect(0.4, 0.4, 26.7, 18.4, 1); c.fill();
  if (typeof word === "string") text(c, word, 13.75, 9.6, word.length > 2 ? 8.6 : 11.5); else word(c);
}, SMOKED);
/** From the left. Of the last but one the first word cannot be read; the last has none. */
export const LAMPS = ["doors", "up", "down", "engine", "direct", "neutral", "converter", "brake", "ats", "ats-alarm", "eb", "alarm", "spare"] as const;
const LAMP_FACES: Print[] = [
  lamp(GREEN, "戸"), lamp(GREEN, arrow(true)), lamp(GREEN, arrow(false)), lamp(GREEN, "機"), lamp(GREEN, "直"), lamp(GREEN, "中"), lamp(GREEN, "変"), lamp(GREEN, "B"),
  lamp("#f4f4ea", "ATS"), lamp("#ff3b35", "ATS"), lamp("#ff8a24", "EB"), lamp("#ff3b35", (c) => text(c, "警報", 13.75, 13.4, 7)), lamp("#ffd02e", ""),
];
/** The lens of a round lamp, cut in rings. */
const lens = (wide: number, dark: string, pale: string): Print => print(wide, wide, (c) => {
  const r = wide / 2, g = c.createRadialGradient(r, r, 0, r, r, r);
  for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, i % 2 ? dark : pale);
  c.fillStyle = g; c.fillRect(0, 0, wide, wide);
}, { glow: 0.04, rough: 0.14 });
const wiper = (washes: boolean) => print(25.5, 25.5, (c) => {
  c.strokeStyle = "#d9dad4"; c.lineWidth = 0.8;
  c.beginPath(); c.moveTo(4.5, 11); c.quadraticCurveTo(12.7, 5.5, 21, 11); c.lineTo(18.3, 17.5); c.quadraticCurveTo(12.7, 13.6, 7.2, 17.5); c.closePath(); c.stroke();
  c.beginPath(); c.moveTo(12.7, 20.5); c.lineTo(15.6, 9); c.stroke();
  if (washes) for (const x of [10, 12.7]) { c.beginPath(); c.moveTo(x, 6); c.lineTo(x - 0.6, 2.6); c.stroke(); }
}, { glow: 0.05 });
const KEYS = [["F1", "直結", "回送"], ["7", "8", "9"], ["4", "5", "6"], ["1", "2", "3"], ["0", "系統", "取消"]];
const dial = (paint: Paint, size: number, glow = 0.2): Print => ({ wide: size, high: size, paint, glow, rough: 0.55, matt: 0.86 }), DIAL_LIGHT = { lights: [0.17, 0.17, 0.16] as THREE.Vector3Tuple };
const WHITE = "#eceee8", YELLOW = "#f3dc22", TAPE = { ground: YELLOW };
const slots = (word: string): Print => print(50, 140, (c) => {
  const all = [...word], step = 132 / Math.max(4, all.length);
  all.forEach((ch, i) => text(c, ch, 25, 6 + step * (i + 0.5) * (all.length < 4 ? 4 / all.length : 1), Math.min(step * 0.88, 27), "#c22b33"));
});

export const PRINTS: Record<string, Print> = {
  "dial-speed": { ...dial(paintSpeed, 896), ...DIAL_LIGHT }, "dial-supply": { ...dial(paintSupply, 896), ...DIAL_LIGHT }, "dial-brake": { ...dial(paintBrake, 896), ...DIAL_LIGHT }, "dial-watch": dial(paintWatch, 512, 0.1),
  checked: print(31, 31, (c) => {
    c.fillStyle = "#f3f3ef"; c.fillRect(0, 0, 31, 31);
    c.strokeStyle = INK; c.lineWidth = 0.35; c.beginPath(); c.arc(15.5, 15.5, 14.6, 0, 7); c.stroke();
    for (const y of [11.5, 15.5, 19.5]) { c.beginPath(); c.moveTo(1.6, y); c.lineTo(29.4, y); c.stroke(); }
    text(c, "確認日", 15.5, 7.4, 5.2); text(c, "〇調整確認済", 15.5, 22.6, 3.6);
  }, { glow: 0.12 }),
  ...Object.fromEntries(LAMP_FACES.map((it, i) => [`lamp-${i}`, it])),
  "lamp-boarding": lens(22.2, "#5c0a10", "#c22630"), "lamp-emergency": lens(23, "#a8480a", "#ff9a2c"),
  boarding: sign(37.5, 10.8, "乗降確認"), "ats-speed": sign(109.6, 11.2, "ATS速度選択スイッチ整備済", TAPE), recorder: sign(104, 19, "「車両挙動監視装置」整備済", { ...TAPE, size: 9.4 }), "ats-more": sign(102, 13.2, "ATS機能追加改修済", TAPE),
  washer: wiper(true), wiper: wiper(false), "driver-side": sign(10, 32, "運転席側", { down: true }),
  "engine-start": sign(32.2, 9.8, "機関始動"), "alarm-hold": sign(32.5, 9.5, "警報持続"), "emergency-stop": sign(32, 9.5, "非常停止"),
  "spare-brake": words(56, 60, [["直　通　予　備", 28, 47.6, 5.2, WHITE], ["ブレーキ", 28, 54, 5.2, WHITE], ["引", 50.5, 27, 6, WHITE], ["く", 50.5, 34, 6, WHITE]]),
  "cab-change": words(75, 93, [["後", 14, 14, 6], ["中", 37, 5.5, 6], ["前", 59, 14, 6], ["運転台切換", 37.5, 56, 6.6], ["抜取", 13, 66, 5.6], ["切換", 60, 66, 5.6]]),
  way: words(60, 60.5, [["後", 8.5, 11, 6], ["中", 4.5, 30, 6], ["前", 8.5, 49.5, 6], ["逆転機切換", 30, 55.5, 6]]),
  radio: words(169, 96, [["発報", 28, 8.5, 5.4, WHITE]], {}, (c) => {
    for (const [x, y, w, h, ink] of [[91, 23, 36, 21, "#d8dad4"], [113, 46.5, 15.5, 8, "#dfe0da"], [66, 35, 16, 13.5, "#9fe02e"], [6, 14.5, 4.5, 7, "#cfd1cb"], [24, 14.5, 4.5, 7, "#cfd1cb"], [83, 78, 5, 9, "#cfd1cb"], [136, 78, 5, 9, "#cfd1cb"]] as const) { c.fillStyle = ink; c.fillRect(x, y, w, h); }
    c.strokeStyle = "#5d6068"; c.lineWidth = 0.35;      // a table too small to read
    for (const y of [27, 31, 35, 39]) { c.beginPath(); c.moveTo(91, y); c.lineTo(127, y); c.stroke(); }
    for (const x of [97, 107, 117]) { c.beginPath(); c.moveTo(x, 23); c.lineTo(x, 44); c.stroke(); }
  }),
  keypad: words(104, 150, [["LCD専用器", 50, 4.4, 5.2], ["LECIP", 80, 4.4, 6, WHITE], ["OFF", 8.5, 15, 4.4, WHITE], ["ON", 20, 15, 4.4, WHITE], ...KEYS.flatMap((row, y) => row.map((k, x): [string, number, number, number] => [k, 23.2 + 19.3 * x, 53.3 + 19.5 * y, k.length > 1 ? 6.4 : 9.6]))], { glow: 0.06 }, (c) => { c.fillStyle = "#d9dcd6"; c.fillRect(33, 1.2, 34, 6.4); }),
  "stop-cap": words(19.5, 19.5, [["機停", 9.75, 9.5, 7.6, WHITE]]), "engine-stop": sign(34.5, 13, "機関停止"), "engine-brake": sign(46, 11.9, "機関ブレーキ"),
  ...Object.fromEntries(["left", "right"].flatMap((side) => [[`open-${side}`, sign(9, 31, "後　開", { ground: "#121315", ink: WHITE, down: true })], [`shut-${side}`, sign(9, 30, "閉", { ground: "#121315", ink: WHITE, down: true, size: 6.4 })]])),
  "door-way": words(73, 50, [["自　動", 14.5, 41, 5.4], ["切", 37.8, 44.5, 5.4], ["半自動", 58, 41, 5.4]], {}, (c) => { for (const [a, b, x, y] of [[29, 28, 23, 34], [37.8, 29.5, 37.8, 38.5], [46.5, 28, 52, 34]]) { c.strokeStyle = INK; c.lineWidth = x === 37.8 ? 4 : 2; c.beginPath(); c.moveTo(a, b); c.lineTo(x, y); c.stroke(); } }),
  staffed: sign(17, 8, "有人"), unstaffed: sign(17.5, 8, "無人"),
  gears: words(60, 61, [["変", 9, 11, 6.4], ["中", 6, 30.5, 6.4], ["直", 9, 50, 6.4]]),
  "eb-button": { ...sign(25.5, 35.5, ""), paint(c) { c.scale(FINE, FINE); c.fillStyle = "#f25a0c"; c.fillRect(0, 0, 25.5, 35.5); text(c, "E B", 12.75, 12, 10.5); c.strokeStyle = "#c04a08"; c.lineWidth = 0.6; c.beginPath(); c.moveTo(0, 24); c.lineTo(25.5, 24); c.stroke(); }, glow: 0.16, rough: 0.3, matt: 0.8 },
  speakers: print(90, 136, (c) => {
    c.strokeStyle = "#3a3c40"; c.lineWidth = 0.4; c.strokeRect(9, 9, 72, 118);
    c.fillStyle = INK; for (const [y, up] of [[84, 1], [93.5, -1]]) { c.beginPath(); c.moveTo(14.5, y - 1.6 * up); c.lineTo(16.4, y + 1.6 * up); c.lineTo(12.6, y + 1.6 * up); c.fill(); }
  }),
  "talk-to": sign(43.5, 18.5, "放送切換", { size: 8.4 }), "talk-out": sign(18.5, 10.5, "車外", { size: 6.6 }),
  "lamps-switch": words(60, 61, [["切", 10.5, 12, 6.6], ["明", 30, 7, 6.6], ["暗", 49.5, 12, 6.6]]),
  "ats-check": words(19.5, 19.5, [["ATS", 9.75, 6, 5.2], ["確認", 9.75, 12.4, 5.6]]),
  "heated-glass": sign(12, 27, "熱線ガラス", { ground: "#1f7a45", ink: WHITE, down: true }),
  heater: words(41, 41, [["ヒ", 10, 7.5, 4.6], ["ー", 20.5, 4, 4.6], ["タ", 31, 7.5, 4.6]]),
  "gauge-lamp": sign(43, 16, "計器灯"), "saloon-lamp": sign(43, 16, "室内灯"), "one-man": sign(43, 16, "ワンマン機器"),
  ...Object.fromEntries([0, 1].map((i) => [`breaker-${i}`, words(74, 72, [["SLS-070-2", 37, 11, 7.4]])])),
  interphone: words(45, 142, [["AIPHONE", 22, 3.6, 4, WHITE], ["CALL", 13, 80, 4.4]], {}, (c) => { c.fillStyle = "#24282b"; c.fillRect(0, 0, 45, 7); c.fillRect(0, 140.4, 45, 1.6); c.fillStyle = "#cfcdbd"; c.fillRect(6, 69, 34, 6); }),
  contact: sign(18, 9, "連絡", { ground: "#141517", ink: WHITE }),
  "ats-switch": words(72, 92, [["ATS切換", 36, 9.5, 9.4, WHITE], ["S", 40, 26, 6, WHITE], ["切換", 47, 80, 5.4, WHITE]], {}, (c) => { c.strokeStyle = "#d5d7d2"; c.lineWidth = 0.7; c.strokeRect(13, 27.5, 46, 56); }),
  emergency: words(42, 42, [["緊", 10.2, 21, 10.5, WHITE], ["急", 31.8, 21, 10.5, WHITE]]),
  "protection-radio": slots("防護無線"), "ats-sw": slots("ATS-SW形"), "eb-sign": slots("EB"),
  ticket: words(180, 150, [["整理券", 90, 78, 44, WHITE]]),
  "for-the-lock": sign(204, 57, "Dロック用", { ground: "#1f62c9", ink: "#f0de2a", size: 44 }),
};
