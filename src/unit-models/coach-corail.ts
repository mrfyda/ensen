// UNIT MODEL — CP's Corail coaches (Sorefame, Alsthom licence), exterior: second class,
// first class, and first class with bar, in metres. They run behind more than one locomotive.
//
// Sourced: length over buffers, bogie spacing, wheelbase, width, height, buffer, floor and
// step heights, window size and seat pitch, as written on the dimensioned drawings
// (trainlogistic.com, C-Corail1, C-Corail1B and C-Corail2; the second-class one is also
// figure 6 of GPIAAF report RI2021/03). Between those figures the elevation is only a
// scheme, so doors, windows, ribs and bands were MEASURED off photographs: a square-on one
// whose camera was solved together with four others of the locomotive (±0.03 m), and a side
// view that gives a window pitch of 1.96 m, twice the drawing's seat pitch.
// The photographs put the roof 0.1 to 0.2 m lower than the 4.05 m written, which is kept.
// Livery off dated photographs, 2016 to 2022. ESTIMATED: bogie, underfloor and end details,
// the interior, and the far side of the bar coach, taken to be like the near one.
//
// Car-local axes: x from the plain end's buffers towards the lavatory end, y up from the
// rail head, z to the right of travel.

import * as THREE from "three";

import { box, canvasTexture, cpMark, flank, merge, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { weather } from "./weathering.ts";

import type { Pair, Parts, Put, Side, Vec } from "./shapes.ts";

export type CorailKind = "second" | "first" | "bar";
export interface Corail {
  kind: CorailKind;
  /** Reservation number on the plate by each door, and the vehicle's own number. */
  number: number; uic: string;
}

export const COACH_M = 26.4, COACH_HALF_WIDTH = 2.825 / 2, COACH_ROOF_TOP = 4.05;
export const COACH_BOGIE_GAP_M = 18, COACH_AXLE_GAP_M = 2.56, COACH_WHEEL_R = 0.46;
export const COACH_WINDOW: Pair = [1.4, 0.95], COACH_FLOOR = 1.153, BUFFER_Y = 1.06, BUFFER_Z = 0.925;

const MID = COACH_M / 2, END = 12.98;                    // the body stops 0.22 m short of the buffer faces
const PITCH = 1.958, FRAME_M = 0.03;                     // window pitch; the frame round the glass
const LOW = 0.7, SILL = 1.0, RIB0 = 1.18, RIB1 = 1.9, GLASS: Pair = [1.98, 2.93], CANT = 3.06, RIBBED = 3.14;
const RIB_M = (RIB1 - RIB0) / 10, ROOF_RIB_M = 0.05;
const PILLAR: Pair = [10.35, 11.53], OPENING: Pair = [10.54, 11.38];  // from the middle, at either end
const DOOR_Z = COACH_HALF_WIDTH - 0.12, DOME = 12.38, SKIN_H = CANT - LOW;
const COLOUR: Record<CorailKind, string> = { second: "#579e36", first: "#7059b8", bar: "#7059b8" };
const windowsOf = (kind: CorailKind) => Array.from({ length: 10 }, (_, i) => i).filter((i) => kind !== "bar" || i > 1);
const windowAt = (i: number) => (i - 4.5) * PITCH;
const HOPPERS = new Set([0, 4, 5, 9]);

/** Half-width of the body: upright to the cantrail, then the roof's arch. */
function halfWidth(y: number): number {
  if (y <= CANT) return COACH_HALF_WIDTH;
  return COACH_HALF_WIDTH * Math.sqrt(Math.max(0, 1 - Math.min(1, (y - CANT) / (COACH_ROOF_TOP - CANT)) ** 2.15));
}
/** The smooth end of the roof, `u` metres from the middle: a little lower than the ribs, and turned into the end on a radius. */
function domed(y: number, u: number): Vec {
  const up = (y - CANT) / (COACH_ROOF_TOP - CANT), k = (u - DOME) / (END - DOME);
  const turn = 0.1 * (1 - Math.sqrt(Math.max(0, 1 - Math.max(0, (u - (END - 0.1)) / 0.1) ** 2)));
  return [u, y - up * (0.05 * k * k + turn), Math.max(0, halfWidth(y) - turn)];
}
const { onSide, rim } = flank(halfWidth);
const smooth = THREE.MathUtils.smoothstep;

// ── Painted surfaces ─────────────────────────────────────────────────────

type Layer = "colour" | "finish" | "normal";

/** One side, from the sill to the cantrail: stainless steel, ribbed below the windows, with coloured ends and window band. */
function paintSide(ctx: CanvasRenderingContext2D, kind: CorailKind, layer: Layer) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / COACH_M, 0, 0, height / SKIN_H, (width * MID) / COACH_M, 0);
  const Y = (y: number) => CANT - y;
  const fill = (colour: string, finish: string, x0: number, x1: number, y0: number, y1: number) => {
    if (layer === "normal") return;
    ctx.fillStyle = layer === "colour" ? colour : finish;
    ctx.fillRect(x0, Y(y1), x1 - x0, y1 - y0);
  };
  const STEEL = "rgb(0,95,190)", FOIL = "rgb(0,105,0)";     // green is roughness, blue is metalness
  ctx.fillStyle = layer === "colour" ? "#a5a5a1" : layer === "finish" ? STEEL : "rgb(128,128,255)";
  ctx.fillRect(-MID, 0, COACH_M, SKIN_H);
  const band = windowsOf(kind).map(windowAt), body = COLOUR[kind];
  for (const s of [-1, 1]) {
    fill(body, FOIL, Math.min(s * 11.5, s * 12.9), Math.max(s * 11.5, s * 12.9), 1.166, 2.98);
    fill(body, FOIL, Math.min(s * 9.4, s * 10.4), Math.max(s * 9.4, s * 10.4), RIB1 + 0.01, 2.98);
  }
  // A dark band joins the windows, edged with a thin line of the class's colour; over the bar it is blank.
  const from = kind === "bar" ? -10.4 : band[0], to = band[band.length - 1];
  fill(body, FOIL, from, to, RIB1 + 0.01, 2.98);
  fill("#23252b", FOIL, from, to, RIB1 + 0.035, 2.955);
  fill("#8d8d89", STEEL, -9.6, 9.6, 2.98, CANT);
  // Ribs: a narrow bead every 72 mm.
  const flat = (x: number) => Math.exp(-((x / 0.011) ** 2));
  const rows = Math.round((height * (RIB1 - RIB0)) / SKIN_H);
  for (let r = 0; r < rows; r++) {
    const y = RIB1 - ((r + 0.5) / rows) * (RIB1 - RIB0), at = ((y - RIB0) % RIB_M) - RIB_M / 2, h = 0.011;
    const slope = 0.95 * (flat(at + h / 2) - flat(at - h / 2));
    if (layer === "normal") {
      const l = Math.hypot(slope, 1);
      ctx.fillStyle = `rgb(128,${Math.round(128 + 127 * (slope / l))},${Math.round(128 + 127 / l)})`;
    } else if (layer === "colour") {
      const v = 118 + 62 * flat(at) - 34 * Math.exp(-(((Math.abs(at) - 0.02) / 0.008) ** 2));
      ctx.fillStyle = `rgb(${v},${v},${v * 0.98})`;
    } else ctx.fillStyle = STEEL;
    ctx.fillRect(-PILLAR[0], Y(y) - (RIB1 - RIB0) / rows / 2, 2 * PILLAR[0], (RIB1 - RIB0) / rows + 0.001);
  }
  // The blank panel under the sixth window, and the white bar along the foot of each end.
  if (layer === "normal") { ctx.fillStyle = "rgb(128,128,255)"; ctx.fillRect(0.16, Y(RIB1), 1.55, RIB1 - 1.33); }
  fill("#a3a29d", STEEL, 0.16, 1.71, 1.33, RIB1);
  for (const s of [-1, 1]) fill("#d2d2ce", FOIL, Math.min(s * 11.55, s * 12.8), Math.max(s * 11.55, s * 12.8), 0.985, 1.01);
}

/** Where a coach gets dirty: red is grime, green is joints. */
function paintSoiling(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas, H = COACH_ROOF_TOP - LOW;
  ctx.fillStyle = "rgb(22,0,0)";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / COACH_M, 0, 0, height / H, (width * MID) / COACH_M, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => COACH_ROOF_TOP - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`);
    g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(-MID, COACH_M, LOW, 1.35, 0.6);
  fade(-MID, COACH_M, 3.4, 2.9, 0.3);
  for (let i = 0; i < 260; i++) fade(rnd(-10, 10), rnd(0.01, 0.06), CANT, rnd(1.4, 2.9), rnd(0.04, 0.2));
  for (let i = 0; i < 160; i++) fade(rnd(-10, 10), rnd(0.01, 0.05), GLASS[0], rnd(0.9, 1.6), rnd(0.06, 0.24));
  for (const s of [-1, 1]) for (let i = 0; i < 34; i++) fade(s * 9 + rnd(-2.2, 2.2), rnd(0.05, 0.4), LOW, rnd(1.0, 1.7), rnd(0.08, 0.3));
  ctx.fillStyle = "rgba(0,255,0,0.55)";
  for (const y of [SILL + 0.18, CANT - 0.08]) ctx.fillRect(-PILLAR[0], Y(y), 2 * PILLAR[0], 0.007);
  for (const s of [-1, 1]) ctx.fillRect(s * 12.3, Y(CANT), 0.008, CANT - LOW);
}

// Lettering is drawn once and set on both sides, so that it never reads backwards: [x, y, width, height] on the sheet, metres.
const SHEET = { w: 4, h: 2 };
const SIGN = {
  second: [0.02, 0.02, 0.5, 0.62], first: [0.56, 0.02, 0.5, 0.62], wifi: [1.1, 0.02, 0.66, 0.58], bike: [1.8, 0.02, 0.6, 0.5],
  mark: [2.46, 0.02, 0.86, 0.5], bar: [0.02, 0.72, 0.8, 0.32], seatsSecondA: [0.9, 0.72, 0.62, 0.14], seatsSecondB: [0.9, 0.9, 0.62, 0.14], seatsFirst: [1.6, 0.72, 0.62, 0.14],
  water: [2.4, 0.72, 0.16, 0.14], swoosh: [2.7, 0.6, 1.2, 1.06],
} as const;
type Sign = keyof typeof SIGN;

function paintSigns(ctx: CanvasRenderingContext2D) {
  const { width } = ctx.canvas, k = width / SHEET.w;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = ctx.strokeStyle = "#f1f2ee";
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  const say = (text: string, x: number, y: number, h: number, font = "700", most = 9) => { ctx.font = `${font} ${h / 0.72}px Helvetica, Arial, sans-serif`; ctx.fillText(text, x, y, most); };
  for (const [key, digit] of [["second", "2"], ["first", "1"]] as const) {
    const [x, y, w] = SIGN[key];
    say(digit, x + w / 2, y + 0.45, 0.43); say("Classe", x + w / 2, y + 0.575, 0.088, "italic 400");
  }
  {
    const [x, y] = SIGN.wifi, [cx, cy] = [x + 0.1, y + 0.4];
    ctx.lineWidth = 0.055; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(cx, cy, 0.075, 0, 7); ctx.fill();
    for (const r of [0.2, 0.34]) { ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -0.12); ctx.stroke(); }
    say("FREE WI-FI", x + 0.42, y + 0.47, 0.05, "italic 700");
  }
  {
    const [x, y] = SIGN.bike, at = (a: number, b: number): Pair => [x + a, y + b];
    ctx.lineWidth = 0.026; ctx.lineCap = ctx.lineJoin = "round";
    for (const cx of [0.14, 0.44]) { ctx.beginPath(); ctx.arc(...at(cx, 0.35), 0.115, 0, 7); ctx.stroke(); }
    ctx.beginPath();
    for (const p of [at(0.14, 0.35), at(0.22, 0.17), at(0.39, 0.17), at(0.27, 0.35), at(0.22, 0.17)]) ctx.lineTo(...p);
    ctx.moveTo(...at(0.27, 0.35)); ctx.lineTo(...at(0.14, 0.35)); ctx.moveTo(...at(0.44, 0.35)); ctx.lineTo(...at(0.37, 0.07)); ctx.lineTo(...at(0.45, 0.07));
    ctx.moveTo(...at(0.22, 0.17)); ctx.lineTo(...at(0.2, 0.1)); ctx.moveTo(...at(0.15, 0.1)); ctx.lineTo(...at(0.25, 0.1));
    ctx.stroke();
  }
  // Seats by each door, as read off photographed coaches of either class.
  for (const [key, text] of [["seatsSecondA", "71 - 118"], ["seatsSecondB", "11 - 68"], ["seatsFirst", "11 - 56"]] as const) {
    const [x, y] = SIGN[key];
    ctx.lineWidth = 0.02; ctx.beginPath(); ctx.moveTo(x + 0.05, y + 0.05); ctx.lineTo(x + 0.055, y + 0.09); ctx.lineTo(x + 0.09, y + 0.09); ctx.lineTo(x + 0.095, y + 0.12); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 0.045, y + 0.025, 0.013, 0, 7); ctx.fill();
    say(text, x + 0.36, y + 0.12, 0.09, "italic 700", 0.48);
  }
  say("BAR", SIGN.bar[0] + 0.4, SIGN.bar[1] + 0.27, 0.23);
  ctx.fillStyle = "#d9a51c"; say("ÁGUA", SIGN.water[0] + 0.08, SIGN.water[1] + 0.13, 0.04);
  // The operator's mark in other colours than its own white.
  const tint = ([x, y, w, h]: readonly number[], colour: string, size: number, dx: number) => {
    const c = document.createElement("canvas");
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const t = c.getContext("2d")!;
    t.scale(k, k); cpMark(t, w / 2 + dx, h / 2, size);
    t.globalCompositeOperation = "source-in"; t.fillStyle = colour; t.fillRect(0, 0, w, h);
    ctx.drawImage(c, x, y, w, h);
  };
  tint(SIGN.mark, "#33363a", 0.82, 0);
  tint(SIGN.swoosh, COLOUR.bar, 1.75, -0.32);
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (Math.abs(z) > 1.36 || y > SILL) return 0.72 + 0.28 * smooth(y, 0.3, 1.5);
  return (0.24 + 0.76 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

// ── What stands on both sides of a coupling ──────────────────────────────

/** Turned from [distance along x, radius] pairs, starting at `at` and pointing `out`. */
export const turnedX = (at: number, out: Side, y: number, z: number, profile: Pair[], sides = 24) =>
  new THREE.LatheGeometry(profile.map(([d, r]) => new THREE.Vector2(r, d)), sides).rotateZ(-out * Math.PI / 2).translate(at, y, z);

export const hose = (points: Vec[], r: number) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.5), 24, r, 7);

/** Side buffers, draw hook, screw coupling and hoses at one end: `face` is where the buffers meet, `out` which way that is. */
export function drawgear(put: Put, M: Record<"buffer" | "iron" | "rubber" | "cock" | "redCock", THREE.Material>, o: {
  face: number; out: Side; y: number; beam: number; headW: number; headH: number;
  /** "holds" carries the screw coupling to its neighbour, "held" shows only its hook, "free" lets everything hang. */
  coupling: "holds" | "held" | "free";
}) {
  const { face, out, y, beam } = o, X = (d: number) => face - out * d;    // metres back from the buffer face
  for (const s of [-1, 1]) {
    const z = s * BUFFER_Z, head = roundRect(-o.headW / 2, -o.headH / 2, o.headW / 2, o.headH / 2, 0.09);
    const plate = new THREE.ExtrudeGeometry(head, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, bevelOffset: -0.012 });
    // Slightly domed, so that it meets its neighbour in the middle.
    const p = plate.getAttribute("position");
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0.03) p.setZ(i, p.getZ(i) - 0.02 * (p.getX(i) / (o.headW / 2)) ** 2);
    put(M.buffer, plate.rotateY(out * Math.PI / 2).translate(X(0.052), y, z),
      turnedX(X(beam), out, y, z, [[0, 0.17], [0.03, 0.17], [0.03, 0.135], [beam * 0.45, 0.13], [beam * 0.45, 0.11], [beam - 0.05, 0.1]]));
  }
  // Hook, in the plane of the coupling.
  const hook = new THREE.Shape([[0, -0.05], [0.13, -0.055], [0.2, -0.02], [0.215, 0.05], [0.17, 0.11], [0.13, 0.1], [0.155, 0.05], [0.12, 0.02], [0.06, 0.03], [0, 0.05]].map(([a, b]) => new THREE.Vector2(a, b)));
  const flat = new THREE.ExtrudeGeometry(hook, { depth: 0.055, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1 }).translate(0, 0, -0.0275);
  if (out < 0) flat.rotateY(Math.PI);
  put(M.iron, flat.translate(X(beam - 0.02), y, 0)); put(M.buffer, box(Math.min(X(beam + 0.05), X(beam - 0.03)), Math.max(X(beam + 0.05), X(beam - 0.03)), y - 0.17, y + 0.17, -0.2, 0.2));
  const root = beam - 0.12, screw = (a: Vec, b: Vec, c: Vec) => {
    // Two links, the threaded bar between them with its weighted handle, and the far shackle.
    for (const s of [-1, 1]) put(M.iron, rod([a[0], a[1], s * 0.05], [b[0], b[1], s * 0.07], 0.016), rod([b[0], b[1], s * 0.045], [c[0], c[1], s * 0.045], 0.017));
    put(M.iron, rod([b[0], b[1], -0.1], [b[0], b[1], 0.1], 0.026), rod([c[0], c[1], -0.06], [c[0], c[1], 0.06], 0.02),
      rod([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.005, 0], [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2, 0], 0.022));
    put(M.iron, rod([b[0], b[1], 0], [b[0] + out * 0.02, b[1] - 0.2, 0.02], 0.012), new THREE.SphereGeometry(0.035, 12, 8).translate(b[0] + out * 0.02, b[1] - 0.22, 0.02));
  };
  if (o.coupling === "holds") screw([X(root), y - 0.01, 0], [X(0.02), y - 0.05, 0], [X(-root), y + 0.05, 0]);
  if (o.coupling === "free") screw([X(root), y - 0.02, 0], [X(root - 0.05), y - 0.24, 0], [X(root - 0.02), y - 0.44, 0]);
  // Brake pipe and main reservoir pipe, one of each on either side of the hook.
  for (const s of [-1, 1]) for (const [d, red] of [[0.36, true], [0.5, false]] as const) {
    const z = s * d, top: Vec = [X(beam - 0.04), y - 0.2, z];
    put(red ? M.redCock : M.cock, box(top[0] - 0.035, top[0] + 0.035, top[1] - 0.03, top[1] + 0.05, z - 0.03, z + 0.03), rod([top[0], top[1] + 0.03, z], [top[0] + out * 0.05, top[1] + 0.12, z + s * 0.04], 0.01));
    put(M.rubber, o.coupling === "free"
      ? hose([top, [X(beam - 0.14), y - 0.3, z], [X(beam - 0.17), y - 0.48, z - s * 0.02], [X(beam - 0.08), y - 0.6, z - s * 0.06], [X(beam), y - 0.5, z - s * 0.1]], 0.021)
      : hose([top, [X(beam * 0.7), y - 0.32, z], [X(beam * 0.35), y - 0.5, z - s * 0.01], [X(0), y - 0.55, z - s * 0.02]], 0.021));
    if (o.coupling !== "free") put(M.iron, rod([X(0.05), y - 0.545, z - s * 0.02], [X(0), y - 0.55, z - s * 0.02], 0.03));
  }
}

export const coil = (x: number, z: number, y0: number, y1: number, r: number, wire: number, turns: number) => {
  const n = turns * 9, pts = Array.from({ length: n + 1 }, (_, i) => { const a = (i / 9) * Math.PI * 2; return new THREE.Vector3(x + Math.cos(a) * r, y0 + (y1 - y0) * (i / n), z + Math.sin(a) * r); });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, wire, 6);
};

export const wheel = (x: number, r: number, z: number, out: Side) => new THREE.LatheGeometry([
  [0.09, -0.02], [r - 0.07, 0], [r - 0.01, 0.01], [r, 0.1], [r + 0.03, 0.115], [r + 0.03, 0.14], [r - 0.04, 0.145], [r - 0.07, 0.1], [0.18, 0.08], [0.09, 0.12],
].map(([a, b]) => new THREE.Vector2(a, b)), 48).rotateX(out > 0 ? -Math.PI / 2 : Math.PI / 2).translate(x, r, z);

// ── The coach ────────────────────────────────────────────────────────────

/** Makes coaches that share their geometry and paint: `(coach) => group`, its origin at rail height in the middle, the lavatory end towards +x. */
/** `leads` is the end that goes first. The last coach of a train has lit lamps at the other, and lets its coupling hang. */
export function corailCoaches(gaugeM: number): (coach: Corail, leads: Side, last: boolean) => THREE.Group {
  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const soiled = { soiling: canvasTexture(2048, 512, paintSoiling, false), lengthM: COACH_M, low: LOW, high: COACH_ROOF_TOP };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x5b4c3b) => weather(m, { ...soiled, grime, dust, wave, dirt });
  const placed = (t: THREE.Texture) => { t.repeat.set(1 / COACH_M, 1 / SKIN_H); t.offset.set(0, -LOW / SKIN_H); return t; };
  const skinLayer = (kind: CorailKind, layer: Layer, w: number) => placed(canvasTexture(w, Math.round(w / 8), (c) => paintSide(c, kind, layer), layer === "colour"));
  const bead = placed(canvasTexture(1024, 1024, (c) => paintSide(c, "second", "normal"), false));
  const skinOf = (kind: CorailKind) => {
    const finish = skinLayer(kind, "finish", 2048);
    return worn(new THREE.MeshStandardMaterial({ map: skinLayer(kind, "colour", 6144), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1, normalMap: bead, vertexColors: true }), 0.6, 0.3, 0.03);
  };
  const ribbed = (paint: (ctx: CanvasRenderingContext2D, v: number) => string, srgb: boolean) => {
    const t = canvasTexture(4, 64, (c) => { for (let i = 0; i < 64; i++) { c.fillStyle = paint(c, i / 64); c.fillRect(0, i, 4, 1); } }, srgb);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const wavy = (v: number) => Math.sin(v * Math.PI * 2);
  const lit = (color: number, side: THREE.Side = THREE.FrontSide) => new THREE.MeshBasicMaterial({ color, side });
  const glowing = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const signs = canvasTexture(2048, 1024, paintSigns, true);
  const M = {
    skin: { second: skinOf("second"), first: skinOf("first"), bar: skinOf("bar") },
    steel: worn(standard(0xa8a6a0, 0.45, 0.6, { side: THREE.DoubleSide }), 0.7, 0.35, 0.03),
    frame: worn(standard(0xb09c83, 0.42, 0.7, { side: THREE.DoubleSide }), 0.3, 0.2),
    roof: worn(standard(0x8d857c, 0.55, 0.45, {
      vertexColors: true, map: ribbed((_, v) => { const c = 150 + 70 * wavy(v + 0.25); return `rgb(${c},${c * 0.97},${c * 0.93})`; }, true),
      normalMap: ribbed((_, v) => { const s = 0.75 * wavy(v), l = Math.hypot(s, 1); return `rgb(128,${Math.round(128 + 127 * (s / l))},${Math.round(128 + 127 / l)})`; }, false),
    }), 0.5, 0.5, 0, 0x453a30),
    dome: worn(standard(0x9d978d, 0.45, 0.6, { vertexColors: true }), 0.6, 0.55, 0.05, 0x4d4236),
    end: worn(standard(0x55585a, 0.6, 0.35, { vertexColors: true, side: THREE.DoubleSide }), 0.6, 0.5),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x040506, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.9, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    rubber: worn(standard(0x17181a, 0.8, 0, { side: THREE.DoubleSide }), 0.35, 0.5),
    dark: standard(0x111213, 0.95, 0, { side: THREE.DoubleSide }),
    under: worn(standard(0x4a4034, 0.85, 0.2, { vertexColors: true }), 0.85, 0.6, 0, 0x5a4934),
    fairing: worn(standard(0x8a7a64, 0.6, 0.3, { vertexColors: true, side: THREE.DoubleSide }), 0.7, 0.45, 0.04, 0x6b563c),
    wheel: worn(standard(0x5a4b3f, 0.6, 0.5, { vertexColors: true }), 0.6, 0.4, 0, 0x4a3a2c),
    buffer: worn(standard(0x2b2d2f, 0.55, 0.4), 0.5, 0.5), iron: worn(standard(0x6b6964, 0.5, 0.6), 0.6, 0.4),
    cock: standard(0xb8931f, 0.5), redCock: standard(0xa52a20, 0.5), yellow: worn(standard(0xd9ac18, 0.6), 0.45, 0.2),
    gangway: standard(0xa8391a, 0.85),
    wall: lit(0x5d5b54), ceiling: lit(0x6b6960, THREE.DoubleSide), floor: lit(0x24272b),
    seat: standard(0x3c4a86, 0.95, 0, { emissive: 0x3c4a86, emissiveIntensity: 0.35 }), cover: standard(0xb9bcbf, 0.9, 0, { emissive: 0xb9bcbf, emissiveIntensity: 0.3 }),
    curtain: standard(0x4f9a2c, 0.9, 0, { emissive: 0x4f9a2c, emissiveIntensity: 0.3 }),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3da).multiplyScalar(2.2) }),
    signs: new THREE.MeshStandardMaterial({ map: signs, transparent: true, roughness: 0.5 }),
    leaf: { second: worn(standard(0x4a9828, 0.42), 0.4, 0.2), first: worn(standard(0x6650b0, 0.42), 0.4, 0.2), bar: worn(standard(0x6650b0, 0.42), 0.4, 0.2) },
  };
  const U = (u: number) => u + MID;                        // from the middle of the coach to its own x

  /** A run of the side between two heights, following its curve. */
  const strip = (put: Put, m: THREE.Material, side: Side, u0: number, u1: number, y0: number, y1: number, proud = 0, rows = 2) =>
    put(m, surface(rows, 2, (r, c) => {
      const y = y0 + (y1 - y0) * (r / (rows - 1)), x = U(c ? u1 : u0);
      return [x, y, side * (halfWidth(y) + proud), x, y];
    }, side < 0));
  const sign = (put: Put, name: Sign, side: Side, u: number, y: number, proud = 0.006) => {
    const [sx, sy, w, h] = SIGN[name], g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (sx + uv.getX(i) * w) / SHEET.w, 1 - (sy + (1 - uv.getY(i)) * h) / SHEET.h);
    put(M.signs, g.rotateY(side > 0 ? 0 : Math.PI).translate(U(u), y, side * (COACH_HALF_WIDTH + proud)));
  };

  function glaze(put: Put, side: Side, u0: number, u1: number, y0: number, y1: number, hopper: boolean, pane: THREE.Material = M.glass) {
    const hole = roundRect(U(u0), y0, U(u1), y1, 0.09), outer = roundRect(U(u0) - FRAME_M, y0 - FRAME_M, U(u1) + FRAME_M, y1 + FRAME_M, 0.12), seal = roundRect(U(u0) - 0.045, y0 - 0.045, U(u1) + 0.045, y1 + 0.045, 0.135);
    const frame = outer.clone();
    frame.holes.push(hole); seal.holes.push(outer);
    put(M.rubber, onSide(seal, side, 0.004));
    put(M.frame, onSide(frame, side, 0.016), rim(outer, side, 0.016, 0), rim(hole, side, 0.016, -0.03));
    put(pane, onSide(hole, side, -0.012));
    if (hopper) for (const y of [y1 - 0.27, y1 - 0.235]) put(M.frame, box(U(u0), U(u1), y, y + 0.028, side * (COACH_HALF_WIDTH - 0.014), side * (COACH_HALF_WIDTH + 0.01)));
    return hole;
  }

  function bodySide(put: Put, kind: CorailKind, side: Side) {
    const z = side * COACH_HALF_WIDTH, skin = M.skin[kind];
    const wall = roundRect(U(-PILLAR[0]), SILL, U(PILLAR[0]), CANT, 0.001);
    for (const i of windowsOf(kind)) {
      const u = windowAt(i), [w, h] = [COACH_WINDOW[0] - 2 * FRAME_M, COACH_WINDOW[1]];
      wall.holes.push(glaze(put, side, u - w / 2, u + w / 2, GLASS[0], GLASS[0] + h, HOPPERS.has(i)));
      for (const s of [-1, 1]) put(M.curtain, box(U(u + s * (w / 2 - 0.09)) - 0.07, U(u + s * (w / 2 - 0.09)) + 0.07, GLASS[0] - 0.05, GLASS[1] + 0.05, z - side * 0.09, z - side * 0.07));
    }
    put(skin, onSide(wall, side, 0));
    // Under the sixth window the ribs stop at a flat panel.
    put(M.steel, box(U(0.18), U(1.69), 1.335, RIB1 - 0.01, z - side * 0.01, z + side * 0.004));

    for (const e of [-1, 1] as const) {
      const between = (a: number, b: number): Pair => [Math.min(U(e * a), U(e * b)), Math.max(U(e * a), U(e * b))];
      const [p0, p1] = between(PILLAR[1], END - 0.1), notch = U(e * 12.78);
      const outerX = e > 0 ? p1 : p0, foot = U(e * 12.55);
      const end = new THREE.Shape((e > 0
        ? [[p0, 0.72], [foot, 0.72], [notch, 0.95], [notch, 1.565], [outerX, 1.565], [outerX, CANT], [p0, CANT]]
        : [[p1, 0.72], [p1, CANT], [outerX, CANT], [outerX, 1.565], [notch, 1.565], [notch, 0.95], [foot, 0.72]]).map(([a, b]) => new THREE.Vector2(a, b)));
      if (e > 0) {                                         // the lavatory's window is papered over in the class's colour
        const [w0, w1] = [11.6, 12.3];
        end.holes.push(glaze(put, side, w0, w1, GLASS[0], GLASS[1], true, M.leaf[kind]));
      }
      put(skin, onSide(end, side, 0));
      put(M.dark, box(Math.min(notch, U(e * END)), Math.max(notch, U(e * END)), 0.95, 1.565, z - side * 0.16, z - side * 0.14));
      put(M.steel, box(U(e * 12.84) - 0.05, U(e * 12.84) + 0.05, 1.25, 1.55, z - side * 0.13, z - side * 0.05));

      // The door stands back between two rounded pillars.
      const [o0, o1] = between(...OPENING);
      for (const [a, b, y0] of [[PILLAR[0], OPENING[0], SILL], [OPENING[1], PILLAR[1], 0.72]] as const) {
        const [x0, x1] = between(a, b);
        put(M.steel, new THREE.ExtrudeGeometry(roundRect(x0, -0.15, x1, 0.045, 0.04), { depth: CANT - y0, bevelEnabled: false })
          .rotateX(-Math.PI / 2).scale(1, 1, -side).translate(0, y0, z));
      }
      put(M.steel, box(U(e * PILLAR[0]), U(e * PILLAR[1]), 2.9, CANT, z - side * 0.15, z + side * 0.004), box(U(e * PILLAR[0]), U(e * PILLAR[1]), CANT, CANT + 0.025, z - side * 0.02, z + side * 0.05));
      const leaf = roundRect(o0, 1.13, o1, 2.89, 0.01), out = e > 0 ? o1 - 0.12 : o0 + 0.12, [g0, g1] = e > 0 ? [out - 0.36, out] : [out, out + 0.36];
      const light = roundRect(g0, 1.98, g1, 2.84, 0.13), seal = roundRect(g0 - 0.035, 1.945, g1 + 0.035, 2.875, 0.16), back = DOOR_Z - COACH_HALF_WIDTH;
      leaf.holes.push(light); seal.holes.push(light);
      put(M.leaf[kind], onSide(leaf, side, back)); put(M.rubber, onSide(seal, side, back + 0.008)); put(M.glass, onSide(light, side, back - 0.01));
      const fold = e > 0 ? o0 + 0.27 : o1 - 0.27, zd = side * DOOR_Z;
      put(M.dark, box(fold - 0.004, fold + 0.004, 1.13, 2.89, zd, zd + side * 0.004), ...[1.25, 2.77].map((y) => rod([fold, y - 0.05, zd], [fold, y + 0.05, zd], 0.016)));
      const pull = e > 0 ? o1 - 0.07 : o0 + 0.07;
      put(M.steel, box(pull - 0.03, pull + 0.03, 1.68, 1.83, zd, zd + side * 0.012), rod([pull, 1.77, zd + side * 0.02], [pull - e * 0.09, 1.82, zd + side * 0.03], 0.009));
      const rail = U(e * (OPENING[1] - 0.03)), zr = z + side * 0.005;
      put(M.steel, rod([rail, 1.36, zr], [rail, 2.16, zr], 0.015), rod([rail, 2.16, zr], [U(e * OPENING[1]), 2.2, zr - side * 0.03], 0.015), rod([rail, 1.36, zr], [U(e * OPENING[1]), 1.32, zr - side * 0.03], 0.015));

      // Two fixed steps in their casing, and the one that swings out over the platform's gap.
      const step = (m: THREE.Material, y: number, from: number, to: number, a: number, b: number, thick = 0.03) => put(m, box(...between(a, b), y - thick, y, side * from, side * to));
      put(M.steel, box(...between(PILLAR[0] - 0.16, 10.72), 0.78, 1.07, side * 1.2, side * 1.405), box(...between(OPENING[1] - 0.1, PILLAR[1]), 0.78, 1.13, side * 1.2, side * 1.405), box(...between(10.7, 11.3), 0.75, 1.13, side * 1.12, side * 1.15));
      step(M.dark, COACH_FLOOR, 1.1, 1.3, OPENING[0], OPENING[1], 0.02); step(M.yellow, 0.885, 1.16, 1.37, 10.72, 11.28, 0.025); step(M.yellow, 0.617, 1.2, 1.5, 10.46, 11.47, 0.03);
      for (const u of [10.62, 11.3]) put(M.under, rod([U(e * u), 0.6, side * 1.25], [U(e * u), 0.98, side * 1.05], 0.02));

      sign(put, kind === "second" ? "second" : "first", side, e * 12.0 - (e < 0 ? 0.03 : 0), 2.4, e > 0 ? 0.001 : 0.006);
      sign(put, e < 0 && kind === "second" ? "bike" : "wifi", side, e * 12.08, 1.62);
      sign(put, "water", side, e * 12.0, 0.84);
      if (kind === "second") sign(put, e > 0 ? "seatsSecondA" : "seatsSecondB", side, e * 9.98, 2.07);
      else if (e > 0) sign(put, "seatsFirst", side, 9.98, 2.07);
    }
    sign(put, "mark", side, side * 6.8, 1.56, 0.018);
    if (kind === "bar") { sign(put, "swoosh", side, -9.75, 2.45); sign(put, "bar", side, -8.2, 2.42); }
    for (const u of [7.9, 8.7]) put(M.steel, box(U(side * u) - 0.03, U(side * u) + 0.03, 1.66, 1.76, z, z + side * 0.03));

    // Roof: a plain strip over the cantrail, the ribbed skin, and a smooth dome at each end.
    strip(put, M.dome, side, -DOME, DOME, CANT, RIBBED, 0.004, 3);
    const arc = (rows: number, from: number) => { const run: number[][] = [[from, 0]]; for (let r = 1; r < rows; r++) { const y = from + (COACH_ROOF_TOP - from) * Math.sin((Math.PI / 2) * (r / (rows - 1))), [y0, s] = run[r - 1]; run.push([y, s + Math.hypot(y - y0, halfWidth(y) - halfWidth(y0))]); } return run; };
    const over = arc(26, RIBBED);
    put(M.roof, surface(26, 2, (r, c) => { const [y, s] = over[r], x = U(c ? DOME : -DOME); return [x, y, side * halfWidth(y), x, s / ROOF_RIB_M]; }, side < 0));
    const cap = arc(20, CANT);
    const along = [0, 0.4, 0.7, 0.84, 0.88, 0.92, 0.96, 0.985, 1];
    for (const e of [-1, 1]) put(M.dome, surface(20, along.length, (r, c) => {
      const [u, y, z] = domed(cap[r][0], DOME + (END - DOME) * along[c]);
      return [U(e * u), y, side * z, U(e * u), y];
    }, side * e < 0));
    // The upright corners turn into the end on the same radius.
    for (const e of [-1, 1]) put(M.dome, surface(2, 8, (r, c) => { const a = (c / 7) * (Math.PI / 2); return [U(e * (END - 0.1 + 0.1 * Math.sin(a))), r ? CANT : 1.565, side * (COACH_HALF_WIDTH - 0.1 + 0.1 * Math.cos(a)), 0, 0]; }, side * e < 0));

    // Below the sill: the fairing between the bogies, leaning in towards its foot.
    put(M.fairing, surface(3, 2, (r, c) => { const k = r / 2, y = 0.62 + (SILL - 0.62) * k; return [U((c ? 1 : -1) * (7.36 + 0.05 * k)), y, side * (1.27 + 0.13 * Math.sqrt(k)), 0, 0]; }, side < 0));
    put(M.under, box(U(-PILLAR[0]), U(PILLAR[0]), SILL - 0.05, SILL + 0.01, side * 1.1, side * 1.4));
  }

  function interior(put: Put, kind: CorailKind) {
    const H = 1.3, floor = COACH_FLOOR + 0.02, top = 3.22;
    const room = (u0: number, u1: number, blind = false) => {
      for (const side of [1, -1] as const) {
        const wall = (lo: number, hi: number) => put(M.wall, surface(2, 2, (r, c) => [U(c ? u1 : u0), r ? hi : lo, side * H, 0, 0], side > 0));
        wall(floor, blind ? top : GLASS[0] - 0.06); if (!blind) wall(GLASS[1] + 0.06, top);
        put(M.tubes, box(U(u0), U(u1), top - 0.06, top - 0.03, side * 0.55, side * 0.62));
      }
      put(M.ceiling, box(U(u0), U(u1), top, top + 0.02, -H, H), ...[u0, u1].map((u) => box(U(u) - 0.01, U(u) + 0.01, floor, top, -H, H)));
      put(M.floor, box(U(u0), U(u1), floor - 0.03, floor, -H, H));
    };
    const saloonFrom = kind === "bar" ? -6.9 : -9.8;
    room(saloonFrom, 9.8);
    room(9.9, 11.5, true); room(-11.5, kind === "bar" ? -7.0 : -9.9, true);
    const across = kind === "second" ? [-1.02, -0.52, 0.52, 1.02] : [-0.98, 0.45, 0.98];
    for (let u = saloonFrom + 0.4; u < 9.3; u += PITCH / 2) for (const z of across) {
      put(M.seat, box(U(u), U(u) + 0.12, floor + 0.35, floor + 1.14, z - 0.22, z + 0.22), box(U(u), U(u) + 0.48, floor + 0.32, floor + 0.46, z - 0.22, z + 0.22));
      put(M.cover, box(U(u) - 0.012, U(u) + 0.13, floor + 0.86, floor + 1.15, z - 0.14, z + 0.14));
    }
  }

  /** The Corail bogie: a low-slung frame between two long axlebox arms, one tall spring a side and a slanting damper beside it. */
  function running(put: Put, u: number, outward: Side) {
    const centre = U(u), half = COACH_AXLE_GAP_M / 2, R = COACH_WHEEL_R, track = gaugeM / 2 + 0.1;
    for (const s of [-1, 1] as const) {
      const z = s * 1.08, at = (dx: number, y: number, dz = 0): Vec => [centre + dx, y, z + s * dz];
      const outline: Pair[] = [[0, 0.33], [0.42, 0.33], [0.62, 0.5], [0.82, 0.66], [half + 0.42, 0.68], [half + 0.42, 0.8], [0.76, 0.8], [0.5, 0.52], [0, 0.48]];
      const frame = new THREE.Shape([...outline, ...outline.slice(1, -1).reverse().map(([x, y]): Pair => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
      put(M.under, new THREE.ExtrudeGeometry(frame, { depth: 0.14, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).translate(centre, 0, z - 0.07),
        coil(...[centre, z] as Pair, 0.5, 0.92, 0.17, 0.03, 5), rod(at(0, 0.46), at(0, 0.52), 0.24, 24), rod(at(0, 0.88), at(0, 0.97), 0.23, 24), rod(at(0, 0.5), at(0, 0.9), 0.1, 14));
      // Yaw damper up to the body, and the upright one between them.
      put(M.under, rod(at(outward * 0.34, 0.92, 0.2), at(outward * 0.78, 0.68, 0.2), 0.055, 14), rod(at(outward * 0.7, 0.72, 0.2), at(outward * 1.16, 0.5, 0.2), 0.03, 10),
        box(centre + outward * 0.34 - 0.07, centre + outward * 0.34 + 0.07, 0.86, 1.0, s * 1.02, s * 1.34), rod(at(-outward * 0.32, 0.42, 0.14), at(-outward * 0.32, 0.92, 0.14), 0.04, 12));
      for (const e of [-1, 1]) {
        const dx = e * half;
        put(M.wheel, wheel(centre + dx, R, s * track, s));
        const arm = new THREE.Shape([[0.13, -0.13], [0.15, 0.06], [0.02, 0.15], [-0.14, 0.1], [-0.52, 0.02], [-0.56, -0.06], [-0.5, -0.1], [-0.12, -0.12]].map(([a, b]) => new THREE.Vector2(e * a, b)));
        put(M.under, new THREE.ExtrudeGeometry(arm, { depth: 0.12, bevelEnabled: false }).translate(centre + dx, R, z - 0.02 - (s < 0 ? 0.08 : 0)),
          rod(at(dx, R, 0.08), at(dx, R, 0.17), 0.14, 20), rod(at(dx, R, 0.17), at(dx, R, 0.2), 0.09, 16),
          coil(centre + dx + e * 0.25, z, 0.5, 0.74, 0.075, 0.018, 4), rod(at(dx + e * 0.4, 0.36, 0.08), at(dx + e * 0.4, 0.8, 0.08), 0.03, 10),
          box(centre + dx - e * (R + 0.05), centre + dx - e * (R + 0.12), R - 0.13, R + 0.13, s * (track - 0.08), s * (track + 0.08)));
      }
    }
    for (const e of [-1, 1]) {
      const x = centre + e * half;
      put(M.wheel, rod([x, R, -track], [x, R, track], 0.08, 16));
      for (const z of [-0.36, 0.36]) put(M.wheel, rod([x, R, z - 0.05], [x, R, z + 0.05], 0.305, 28));   // 610 mm discs [datasheet]
    }
    put(M.under, box(centre - 0.3, centre + 0.3, 0.42, 0.62, -1.05, 1.05), box(centre - 0.75, centre + 0.75, 0.93, 1.0, -1.05, 1.05));
  }

  function underfloor(put: Put) {
    put(M.under, box(U(-12.6), U(12.6), 0.98, 1.04, -1.28, 1.28));
    // Cases as spaced on the drawing, seen through the gap below the fairing.
    for (const [a, b, y, h] of [[4.0, 6.5, 0.36, 1.15], [-0.9, 0.2, 0.36, 1.1], [-3.4, -1.6, 0.42, 1.18], [-6.4, -4.2, 0.32, 1.12]]) {
      put(M.under, box(U(a), U(b), y, 0.98, -h, h));
      for (let x = a + 0.12; x < b - 0.05; x += 0.22) for (const s of [-1, 1]) put(M.under, box(U(x), U(x) + 0.03, y + 0.05, 0.9, s * h, s * (h + 0.02)));
    }
    for (const u of [2.4, 3.2]) put(M.under, rod([U(u), 0.62, -0.95], [U(u), 0.62, 0.95], 0.2, 20));
  }

  /** The end of the body: lamps, and the rubber tubes that seal the gangway against the next coach. */
  function endFace(put: Put, e: Side, coupling: "holds" | "held" | "free") {
    const x = U(e * (END - 0.004)), out = (d: number) => x + e * d;
    put(M.end, surface(26, 2, (r, c) => {
      const y = r === 0 ? 1.0 : CANT + (COACH_ROOF_TOP - CANT) * Math.sin((Math.PI / 2) * ((r - 1) / 24)), [, top, half] = domed(Math.max(CANT, y), END);
      return [x, r === 0 ? y : top, (c ? 1 : -1) * half, 0, 0];
    }, e < 0));
    for (const s of [-1, 1] as const) {
      put(M.rubber, new THREE.CapsuleGeometry(0.105, 1.95, 4, 18).translate(out(0.1), 2.2, s * 0.66));
      put(M.steel, box(out(-0.01), out(0.05), 1.2, 3.3, s * 0.78, s * 0.81));
      put(M.dark, turnedX(x, e, 2.02, s * 1.03, [[0, 0.1], [0.03, 0.1], [0.035, 0.075], [0.01, 0.07]]));
      put(M.steel, new THREE.TorusGeometry(0.1, 0.01, 6, 28).rotateY(Math.PI / 2).translate(out(0.032), 2.02, s * 1.03), box(out(0), out(0.05), 1.5, 1.6, s * 0.98, s * 1.08));
      put(M.under, box(out(-0.25), out(0.0), 0.86, 1.25, s * 0.68, s * 1.16));
    }
    put(M.rubber, rod([out(0.1), 3.3, -0.82], [out(0.1), 3.3, 0.82], 0.115, 18));
    put(M.gangway, box(out(0.012), out(0.03), 1.18, 3.12, -0.46, 0.46));
    for (const s of [-1, 1]) put(M.dark, new THREE.ExtrudeGeometry(roundRect(-0.13, 1.95, 0.13, 2.9, 0.12), { depth: 0.004, bevelEnabled: false }).rotateY(e * Math.PI / 2).translate(out(0.031), 0, s * 0.23));
    put(M.dark, box(out(0.03), out(0.036), 1.18, 3.12, -0.006, 0.006), box(out(0), out(0.2), 1.05, 1.13, -0.5, 0.5));
    drawgear(put, M, { face: U(e * MID) - e * 0.003, out: e, y: BUFFER_Y, beam: 0.46, headW: 0.62, headH: 0.36, coupling });
    put(M.under, box(U(e * 12.72), U(e * 12.74), 0.9, 1.25, -1.2, 1.2));
  }

  // Roof hatches and aerials, one set at each end; the louvred vent stands over the lavatory.
  function roofGear(put: Put, kind: CorailKind) {
    const hatch = (u0: number, u1: number, side: Side, lo: number, hi: number, m: THREE.Material) => strip(put, m, side, u0, u1, lo, hi, 0.02, 6);
    for (const side of [1, -1] as const) {
      hatch(10.5, 12.2, side, 3.96, COACH_ROOF_TOP - 0.001, M.dome);
      hatch(-11.35, -10.75, side, 3.62, 3.84, M.dark);
      if (kind === "bar") for (const u of [-9.7, -8.5]) { hatch(u, u + 0.5, side, 3.6, 3.85, M.dark); }
    }
    const x = U(-11.6);
    put(M.dome, box(x - 0.25, x + 0.25, COACH_ROOF_TOP - 0.03, COACH_ROOF_TOP + 0.04, -0.3, 0.3));
    for (const s of [-1, 1]) put(M.dome, new THREE.ConeGeometry(0.09, 0.14, 4).translate(x, COACH_ROOF_TOP + 0.1, s * 0.16));
  }

  const shell = (kind: CorailKind, leads: Side, last: boolean) => {
    const parts: Parts = new Map(), put: Put = (m, ...g) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
    bodySide(put, kind, 1); bodySide(put, kind, -1);
    interior(put, kind);
    running(put, 9, 1); running(put, -9, -1);
    underfloor(put);
    for (const e of [1, -1] as const) endFace(put, e, e === leads ? "holds" : last ? "free" : "held");
    roofGear(put, kind);
    return merge(parts, occlusion);
  };
  const made = new Map<string, ReturnType<typeof shell>>();
  const LENS = { on: glowing(0xff1408, 1.6), off: standard(0x5a1012, 0.15) };
  const halo = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,70,50,0.85)"); g.addColorStop(0.2, "rgba(255,40,26,0.26)"); g.addColorStop(1, "rgba(255,30,20,0)");
      c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    }, true),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });

  return ({ kind, number, uic }, leads, last) => {
    const key = `${kind} ${leads} ${last}`;
    if (!made.has(key)) made.set(key, shell(kind, leads, last));
    const body = toGroup(made.get(key)!);
    // Blue plates: the reservation number by each door, and the vehicle's number on the ribs.
    const plates = new THREE.MeshStandardMaterial({
      map: canvasTexture(1024, 128, (c) => {
        c.fillStyle = "#1d3f7d"; c.fillRect(0, 0, 1024, 128);
        c.fillStyle = "#eef0ec"; c.textAlign = "center"; c.textBaseline = "middle";
        c.font = "700 86px Helvetica, Arial, sans-serif"; c.fillText(String(number).padStart(3, "0"), 96, 68, 170);
        c.font = "500 72px Helvetica, Arial, sans-serif"; c.fillText(uic, 608, 68, 800);
      }, true), roughness: 0.5,
    });
    for (const side of [1, -1] as const) for (const [u, y, w, h, u0, u1] of [[10.1, 1.68, 0.22, 0.147, 0, 0.1875], [-10.1, 1.68, 0.22, 0.147, 0, 0.1875], [-side * 3.6, 1.28, 0.8, 0.123, 0.1875, 1]]) {
      const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
      const plate = new THREE.Mesh(g.rotateY(side > 0 ? 0 : Math.PI), plates);
      plate.position.set(U(u), y, side * (COACH_HALF_WIDTH + 0.014));
      body.add(plate);
    }
    for (const e of [-1, 1] as const) for (const s of [-1, 1]) {
      const on = last && e !== leads, x = U(e * END) + e * 0.02;
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).rotateZ(-e * Math.PI / 2), on ? LENS.on : LENS.off);
      lens.position.set(x, 2.02, s * 1.03);
      body.add(lens);
      if (on) { const glow = new THREE.Sprite(halo); glow.scale.setScalar(0.5); glow.position.set(x + e * 0.12, 2.02, s * 1.03); body.add(glow); }
    }
    body.position.x = -leads * MID;
    body.rotation.y = leads > 0 ? 0 : Math.PI;
    return new THREE.Group().add(body);
  };
}
