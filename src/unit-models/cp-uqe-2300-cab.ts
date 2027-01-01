// CAB MODEL — CP UQE 2300, the driving position in 3D.
//
// MEASURED, not drawn by eye: the main features were triangulated from three
// views — the Commons photo "Cabine da CP 2311" and two stills of sister unit
// 2412 (youtube.com/watch?v=IT6Y6eYwP0k) — which agree to about 1 % of the frame
// width. The scale rests on an assumed 0.15 m between the two large dials. Where
// the two units differ (ABB dials, the yellow lamp, the radio's amber keys)
// this follows 2311. What stands right of the writing desk, and the traction lever, are
// off a fourth view, trainlogistic.com's "CP2300Cab" (T. Henriques & C. Amendoeira), on
// which the instrument panel falls within 5 pixels of 1250; the radio is the one of the
// other cabs, and its keypad gives the wing it is on.
//
// ESTIMATED: the wing past the radio, and the cab's right-hand side.
//
// Metres: x right, y up, -z ahead. The origin is the camera of the main still;
// EYE_SHIFT brings the console to a seated Driver leaning in from there.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-uqe-2300.ts";
import { arcText, cabKit, grainMap, hourglass, painted, printed, SANS, say, tile, wearMap } from "./cab-kit.ts";
import { displaysOn } from "./convel-displays.ts";
import { fillText } from "./lettering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel, CabState } from "../content/trains.ts";
import type { DialFace, Paint, Plan, Vec } from "./cab-kit.ts";


const EYE_SHIFT = 0.08;
const LIP_Y = -0.405;
// The writing desk is a plate let into the console: the switch ledge and the
// right-hand side stand a little above it, the left-hand counter 5 cm above at the
// Driver's end, sloping down to almost nothing where it meets the instruments.
const DESK_Y = -0.608, LEDGE_Y = -0.594;
const COUNTER_FRONT = -0.362, COUNTER_SLOPE = 0.079;
const counterY = (z: number) => -0.55 - COUNTER_SLOPE * Math.max(0, COUNTER_FRONT - z);
const deg = THREE.MathUtils.degToRad;

const SPEEDO: DialFace = {
  from: 0, to: 140, start: 150, sweep: 240, major: 10, minor: 5, numeral: 20, text: String, size: 0.185, at: 0.59,
  extra: (c) => { say(c, "ABB", 0, -0.29, 0.12, 800, SANS); say(c, "km/h", 0, 0.38, 0.15); say(c, "140 ≙ 9,032 mA", 0, 0.22, 0.05); },
};
const DYNO: DialFace = {
  from: -150, to: 150, start: 150, sweep: 240, major: 50, minor: 10, numeral: 50, text: (v) => String(Math.abs(v)), size: 0.18, at: 0.61,
  extra: (c) => {
    hourglass(c, 0.19);
    arcText(c, "FRENAGEM", 0.3, -52, 0.11, 11);
    arcText(c, "TRACÇÃO", 0.3, 52, 0.11, 11);
    say(c, "kN", 0, 0.5, 0.24, 700);
  },
};
const VOLTS: DialFace = {
  from: 0, to: 30, start: 150, sweep: 240, major: 5, minor: 1, numeral: 5, text: String, size: 0.17, at: 0.6,
  extra: (c) => { hourglass(c, 0.19); say(c, "kV", 0, 0.5, 0.24, 700); },
};
const AIR = (legend: string): DialFace => ({
  from: 0, to: 12, start: 138, sweep: 264, major: 1, minor: 0.2, numeral: 1, text: String, size: 0.17, at: 0.6,
  extra: (c) => { say(c, legend, 0, -0.26, 0.1); say(c, "bar", 0, 0.46, 0.18); },
});

// ── Lamp tiles, as lettered on the real panel ────────────────────────────

interface Lamp { colour: string; draw: Paint; lit?: (s: CabState) => boolean }
const words = (...lines: string[]): Paint => (c) => {
  const size = lines.length === 1 ? (lines[0].length > 3 ? 0.34 : 0.6) : lines.length === 2 ? 0.24 : 0.23;
  lines.forEach((t, i) => {
    c.save();
    c.scale(t.length > 9 ? 0.8 : 1, 1);
    say(c, t, 0, (i - (lines.length - 1) / 2) * (lines.length === 2 ? 0.36 : 0.27), size, 700);
    c.restore();
  });
};
const shoe: Paint = (c) => {
  c.lineWidth = 0.035;
  c.beginPath();
  c.moveTo(-0.22, -0.26); c.lineTo(-0.36, -0.2); c.quadraticCurveTo(-0.48, 0, -0.36, 0.2); c.lineTo(-0.22, 0.26);
  c.quadraticCurveTo(-0.34, 0, -0.22, -0.26);
  c.stroke();
};
const LAMPS: Lamp[] = [
  { colour: "#7c1d63", draw: words("AVARIA") }, { colour: "#86205f", draw: words("A") }, { colour: "#b4742f", draw: words("B") },
  { colour: "#c9bd2c", draw: words("C") }, { colour: "#2478ad", draw: words("AVARIA", "CONVEL") },
  { colour: "#b06f2e", draw: words("AVARIA", "COMANDO") },
  { colour: "#469a42", draw: (c) => {
    c.lineWidth = 0.03;
    c.beginPath(); c.arc(0, -0.1, 0.17, 0, 7); c.stroke();
    c.strokeRect(-0.08, -0.4, 0.16, 0.11);
    say(c, "SALÕES", 0, 0.32, 0.2, 700);
  } },
  { colour: "#cdc02d", draw: words("H.M"), lit: (s) => s.vigilance },
  { colour: "#bb762f", draw: (c) => { shoe(c); say(c, "AVARIA", 0.24, -0.18, 0.15, 700); say(c, "e.p", 0.24, 0.2, 0.15, 700); } },
  { colour: "#c52335", draw: words("CONVEL", "DESLIGADO") },
  { colour: "#2478ad", draw: words("ALARME", "PASSAGEIROS") },
  { colour: "#b4742f", draw: (c) => {
    c.lineWidth = 0.022;
    for (const x of [-0.5, 0.12]) { c.strokeRect(x, -0.3, 0.38, 0.62); c.strokeRect(x + 0.07, -0.22, 0.2, 0.2); }
  }, lit: (s) => s.doorsOpen },
  { colour: "#c9bd2c", draw: (c) => {
    c.lineWidth = 0.035;
    c.beginPath();
    c.moveTo(-0.42, 0.1);
    for (let i = 0; i < 6; i++) c.lineTo(-0.34 + i * 0.09, i % 2 ? 0.2 : -0.2);
    c.stroke();
    c.beginPath(); c.moveTo(0.14, -0.24); c.lineTo(0.3, -0.24); c.quadraticCurveTo(0.2, 0, 0.3, 0.24); c.lineTo(0.14, 0.24); c.fill();
  } },
  { colour: "#6d2a7d", draw: (c) => { shoe(c); say(c, "e.p", 0.22, -0.24, 0.15, 700); say(c, "EM", 0.22, 0, 0.15, 700); say(c, "SERVIÇO", 0.22, 0.24, 0.15, 700); },
    lit: (s) => s.notch < 0 },
  // The Service runs under train protection, so this one is simply on.
  { colour: "#4aa045", draw: words("CONVEL", "EM", "SERVIÇO"), lit: () => true },
];

// [centre x, z, length], as measured on 2311.
const VENTS = [[-0.24, -1.2, 0.27], [0.115, -1.21, 0.33]] as const;

const SWITCHES = ["", "", "", "", "", "Iluminação|Cabine", "Teste|Lâmpadas", "Iluminação|Ind. Destino", "Iluminação|Passageiros", "Faróis|Principais", "", ""];

export default (P: TrainProfile): CabModel => {
  const read = createInstruments(P);
  const cab = new THREE.Group();
  const root = new THREE.Group();
  root.position.z = EYE_SHIFT;
  cab.add(root);

  // ── Materials ──────────────────────────────────────────────────────────
  const grain = grainMap(), wear = wearMap();
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const moulded = (color: number, roughness: number, more: THREE.MeshStandardMaterialParameters = {}) => standard(color, roughness, 0, {
    bumpMap: tile(grain, 7), bumpScale: 0.22, roughnessMap: tile(wear, 1.7), side: THREE.DoubleSide, ...more,
  });
  const M = {
    console: moulded(0x302f2d, 0.47),
    face: moulded(0x2a2a29, 0.55),
    wall: moulded(0x34373a, 0.4),
    reveal: moulded(0x7f8a8b, 0.6),
    ceiling: moulded(0x9a958a, 0.75),
    black: standard(0x0c0d0f, 0.34),
    rubber: standard(0x08090a, 0.92, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x07080a, 0.12, 0.1, { roughnessMap: tile(wear, 9) }),
    chrome: standard(0xd5d7d9, 0.16, 1),
    steel: standard(0x8f9396, 0.4, 0.9),
    ivory: standard(0xc9c7bb, 0.5),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    needle: standard(0xe2b53a, 0.55, 0, { emissive: 0xe2b53a, emissiveIntensity: 0.2 }),
    white: standard(0xe6e4dc, 0.6, 0, { emissive: 0xe6e4dc, emissiveIntensity: 0.15 }),
    red: standard(0xb3241c, 0.5, 0, { emissive: 0xb3241c, emissiveIntensity: 0.15 }),
  };
  const { v, mesh, block, plate, disc, bar, rod, panel, slab, turned, flat, label, screw, dial, display } = cabKit(root, M, { deskY: DESK_Y });

  // ── Hood, instrument faces and desk ────────────────────────────────────
  const TOP = LIP_Y - 0.018;
  slab([
    [-0.96, -0.62], [-0.44, -0.99], [-0.335, -1.036], [0.26, -1.05], [0.575, -0.826], [0.834, -0.38], [0.9, 0.1],
    [0.93, 0.1], [0.93, -1.42], [-1.1, -1.42], [-1.1, -0.62],
  ], LIP_Y, 0.034, 0.013, M.console, (z) => Math.min(0, z + 1.05) * 0.27, 0.035);

  const main = panel([-0.385, TOP - 0.02, -1.112], [0.335, TOP - 0.02, -1.112], [-0.385, LEDGE_Y - 0.004, -0.932], [0.335, LEDGE_Y - 0.004, -0.932], M.face);
  const left = panel([-0.94, -0.425, -0.683], [-0.455, -0.425, -1.025], [-0.8, -0.562, -0.506], [-0.4, -0.578, -0.757], M.face);
  panel([-0.455, -0.425, -1.025], [-0.385, TOP - 0.02, -1.112], [-0.4, -0.578, -0.757], [-0.385, LEDGE_Y - 0.004, -0.932], M.face);
  panel([0.335, TOP - 0.02, -1.112], [0.403, TOP, -0.972], [0.335, LEDGE_Y - 0.004, -0.932], [0.323, LEDGE_Y, -0.853], M.face);
  const destination = panel([0.403, TOP, -0.972], [0.66, TOP, -0.814], [0.323, LEDGE_Y, -0.853], [0.526, LEDGE_Y, -0.728], M.face);
  const radio = panel([0.66, TOP, -0.814], [0.837, TOP, -0.473], [0.526, LEDGE_Y, -0.728], [0.696, LEDGE_Y, -0.4], M.face);
  panel([0.837, TOP, -0.473], [0.88, TOP, 0.1], [0.696, LEDGE_Y, -0.4], [0.74, LEDGE_Y, 0.1], M.face);

  // The desk plate, its thick rounded nosing running out to an arm on the left.
  const DESK_LEFT = -0.386;
  const deskPlan: Plan = [
    [DESK_LEFT, -0.95], [DESK_LEFT, -0.385], [-0.434, -0.385], [-0.434, -0.297], [-0.302, -0.292], [-0.228, -0.416], [0.2, -0.43], [0.264, -0.31], [0.31, 0.1],
    [0.4, 0.1], [0.4, -0.95],
  ];
  slab(deskPlan, DESK_Y, 0.056, 0.024, M.console, undefined, 0.028);
  // The knee space: a dark back wall, and the pedestal under the right-hand side.
  slab([[-0.4, -0.95], [-0.4, -0.6], [0.4, -0.6], [0.4, -0.95]], DESK_Y - 0.04, 0.75, 0.01, M.rubber);
  slab([[0.375, -0.95], [0.375, 0.1], [0.95, 0.1], [0.95, -0.95]], DESK_Y - 0.02, 0.77, 0.012, M.wall);
  // The arm wraps round the counter's corner; its end cap is a separate piece,
  // so a seam runs right round the nosing.
  mesh(new THREE.ExtrudeGeometry(turned([[-0.0885, 0.0004], [0.0005, 0.0004], [0.0005, 0.0564], [-0.0885, 0.0564]], 0.026), { depth: 0.0014, bevelEnabled: false, curveSegments: 12 })
    .rotateY(-Math.PI / 2), M.rubber, [DESK_LEFT + 0.0007, DESK_Y + 0.0006, -0.2965]);

  slab([[-0.42, -0.95], [-0.37, -0.772], [0.349, -0.788], [0.349, -0.95]], LEDGE_Y, 0.03, 0.008, M.console);
  slab([[0.349, -0.95], [0.349, -0.786], [0.357, -0.36], [0.33, 0.1], [0.95, 0.1], [0.95, -0.95]], LEDGE_Y, 0.03, 0.008, M.console);

  // The left-hand counter: its own box down to the floor, open to nothing in front.
  const counter: Plan = [
    [-0.93, -0.97], [-0.93, -0.55], [-0.803, -0.5], [-0.772, COUNTER_FRONT], [DESK_LEFT + 0.002, COUNTER_FRONT], [-0.378, -0.765], [-0.42, -0.97],
  ];
  slab(counter, 0, 0.8, 0.013, M.console, counterY, 0.016);
  for (const [x, y] of [[-0.525, -0.632], [-0.6, -0.86]]) mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.002, 32).rotateX(Math.PI / 2).scale(1, 1.25, 1), M.rubber, [x, y, COUNTER_FRONT + 0.0005]);

  // The cove at the foot of the step, and the seam that lets the plate lift out.
  const step: [Vec, Vec][] = [
    [[-0.381, DESK_Y + 0.001, COUNTER_FRONT - 0.004], [-0.369, DESK_Y + 0.001, -0.768]],
    [[-0.369, DESK_Y + 0.001, -0.768], [0.346, DESK_Y + 0.001, -0.784]],
    [[0.346, DESK_Y + 0.001, -0.784], [0.353, DESK_Y + 0.001, -0.36]],
  ];
  for (const [from, to] of step) bar([from[0], from[1] - 0.003, from[2]], [to[0], to[1] - 0.003, to[2]], 0.012, 0.012, M.console, 0.0058);
  for (const [from, to] of [
    [[-0.3725, DESK_Y, COUNTER_FRONT], [-0.361, DESK_Y, -0.761]], [[-0.361, DESK_Y, -0.761], [0.338, DESK_Y, -0.777]], [[0.338, DESK_Y, -0.777], [0.345, DESK_Y, -0.362]],
    [[DESK_LEFT, DESK_Y - 0.004, COUNTER_FRONT], [DESK_LEFT, DESK_Y - 0.004, -0.312]],
  ] as [Vec, Vec][]) bar(from, to, 0.0016, 0.0016, M.rubber, 0.0005);
  bar([-0.374, LEDGE_Y - 0.004, -0.764], [-0.392, LEDGE_Y + 0.012, -0.8], 0.0025, 0.01, M.rubber, 0.0008);

  // The cab side below the window comes in to meet the counter.
  slab([[-1.05, 0.9], [-0.8, 0.9], [-0.768, COUNTER_FRONT], [-0.8, -0.5], [-0.93, -0.56], [-1.05, -0.6]], -0.535, 0.85, 0.03, M.wall);

  bar([-0.385, LEDGE_Y + 0.001, -0.934], [0.335, LEDGE_Y + 0.001, -0.934], 0.009, 0.009, M.gloss, 0.004);   // the face hinges up along here
  for (let i = 1; i < 12; i++) bar([-0.385 + i * 0.06, LEDGE_Y + 0.001, -0.9345], [-0.3845 + i * 0.06, LEDGE_Y + 0.001, -0.9345], 0.0096, 0.0096, M.rubber, 0.001);

  // ── Straight ahead ─────────────────────────────────────────────────────
  const yellow = { m: M.needle, from: 0.2, to: 0.86, w: 0.035 };
  const pair = [{ m: M.red, from: -0.24, to: 0.6, w: 0.032 }, { m: M.white, from: -0.3, to: 0.88, w: 0.022 }];
  const f = main.frame;
  const SCALE_R = 0.0695;
  const speedo = dial(f, SPEEDO, main.at([0.104, -0.553, -0.99]), SCALE_R, [yellow]);
  const dyno = dial(f, DYNO, main.at([0.25, -0.553, -0.99]), SCALE_R, [yellow]);
  const cylinder = dial(f, AIR("Cilindro Freio"), main.at([-0.321, -0.568, -0.97]), 0.0425, pair);
  const pipe = dial(f, AIR("Conduta Geral"), main.at([-0.222, -0.568, -0.97]), 0.0425, pair);
  mesh(disc(SCALE_R * 0.16, 0.002), M.black, [0, 0, 0.0052], speedo.group);
  for (const [x, text, dy] of [[-0.321, "Pressão CF", 0.05], [-0.222, "Pressão RP/CG", 0.05], [0.104, "Velocimetro", 0.0755], [0.25, "Dinamómetro", 0.0755]] as const) {
    const [px, py] = main.at([x, dy > 0.06 ? -0.553 : -0.568, dy > 0.06 ? -0.99 : -0.97]);
    label(f, text, px, py - dy);
  }

  const led = display(speedo.group, [0, -SCALE_R * 0.665, 0.0022], 0.0235, 0.0115, 256, 1, (c, text) => {
    c.fillStyle = "#1a0304";
    c.fillRect(0, 0, 256, 126);
    c.fillStyle = "#ff2c22";
    c.shadowColor = "#ff1408";
    c.shadowBlur = 16;
    c.textAlign = "center"; c.textBaseline = "middle";
    fillText(c, "italic 700 104px ui-monospace, Menlo, monospace", text.padStart(3, "0"), 126, 66, 220);
    c.shadowBlur = 0;
  });

  const buttonAt = main.at([0.174, -0.505, -1.03]);
  mesh(disc(0.0125, 0.005), M.black, [buttonAt[0], buttonAt[1], 0.002], f);
  mesh(new THREE.SphereGeometry(0.0108, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.7), standard(0xb9a51a, 0.28), [buttonAt[0], buttonAt[1], 0.0045], f);

  const TW = 0.0376, TH = 0.0305;
  const board = new THREE.Group(), [bx, by] = main.at([-0.068, -0.562, -0.97]);
  board.position.set(bx, by, 0);
  f.add(board);
  mesh(block(TW * 5 + 0.013, TH * 3 + 0.013, 0.008, 0.0025), M.black, [0, 0, 0.001], board);
  const lamps = LAMPS.map((lamp, i) => {
    const map = painted(320, 260, (c) => {
      c.fillStyle = lamp.colour;
      c.fillRect(0, 0, 320, 260);
      const g = c.createLinearGradient(0, 0, 0, 260);
      g.addColorStop(0, "rgba(255,255,255,0.1)");
      g.addColorStop(1, "rgba(0,0,0,0.16)");
      c.fillStyle = g;
      c.fillRect(0, 0, 320, 260);
      c.setTransform(260, 0, 0, 260, 160, 134);
      c.fillStyle = c.strokeStyle = "#1c1512";
      c.textAlign = "center"; c.textBaseline = "middle";
      lamp.draw(c);
    });
    const material = printed(map, 0.12);
    mesh(plate(TW - 0.0012, TH - 0.0012), material, [((i % 5) - 2) * TW, (1 - Math.floor(i / 5)) * TH, 0.0054], board);
    return { material, lit: lamp.lit };
  });

  // The train-data strip: painted steel, chipped along its edges.
  const strip = new THREE.Group(), [sx, sy] = main.at([-0.028, -0.484, -1.06]);
  strip.position.set(sx, sy, 0);
  f.add(strip);
  mesh(block(0.6, 0.036, 0.005, 0.0012), M.black, [0, 0.002, 0.001], strip);
  mesh(plate(0.598, 0.03), printed(painted(2400, 120, (c) => {
    c.fillStyle = "#b9b8b1"; c.fillRect(0, 0, 2400, 120);
    for (let i = 0; i < 260; i++) {
      const edge = Math.random() < 0.7;
      c.fillStyle = `rgba(${60 + Math.random() * 50},${50 + Math.random() * 40},45,${0.2 + Math.random() * 0.5})`;
      c.fillRect(Math.random() * 2400, edge ? (Math.random() < 0.6 ? 110 + Math.random() * 10 : Math.random() * 5) : Math.random() * 120, 2 + Math.random() * (edge ? 40 : 7), 1 + Math.random() * 4);
    }
  }), 0.05), [0, -0.001, 0.0037], strip);
  const onStrip = (x: number, w: number, m: THREE.Material, h = 0.02, d = 0.004) => mesh(block(w, h, d, 0.0012), m, [x + 0.028, -0.001, 0.004 + d / 2], strip);
  for (const [x, w] of [[-0.302, 0.013], [-0.262, 0.03], [-0.125, 0.036]]) onStrip(x, w, M.gloss, 0.019, 0.002);
  for (const x of [-0.092, -0.067, -0.042, 0.054]) onStrip(x, 0.0155, M.black, 0.023, 0.005);
  onStrip(-0.018, 0.0155, M.black, 0.018, 0.003);
  onStrip(-0.018, 0.0115, M.red, 0.0135, 0.0055);
  for (const x of [-0.196, -0.178, -0.161]) mesh(disc(0.0048, 0.003), M.steel, [x + 0.028, -0.001, 0.005], strip);
  for (const x of [0.006, 0.03]) {
    mesh(disc(0.0098, 0.007, 0.0085), M.black, [x + 0.028, 0, 0.007], strip);
    mesh(disc(0.0078, 0.012, 0.0068), M.black, [x + 0.028, 0, 0.013], strip);
  }
  onStrip(0.151, 0.162, M.black, 0.022, 0.003);
  mesh(plate(0.156, 0.017), printed(painted(1248, 136, (c) => {
    c.fillStyle = "#0b0b0c"; c.fillRect(0, 0, 1248, 136);
    c.fillStyle = "#dcdad2"; c.textAlign = "center"; c.textBaseline = "middle";
    for (const [x, t] of [[90, "1"], [178, "2"], [360, "1"], [540, "0"], [626, "8"], [806, "1"], [892, "1"], [978, "0"], [1150, "9"]] as const) {
      c.fillStyle = "#1c1c1e"; c.fillRect(x - 30, 14, 60, 108);
      c.fillStyle = "#dcdad2"; fillText(c, `400 58px ${SANS}`, t, x, 72);
    }
  }), 0.12), [0.179, -0.001, 0.0073], strip);
  mesh(disc(0.005, 0.003), M.steel, [0.272, -0.001, 0.005], strip);
  for (const [x, y] of [[-0.05, 0.102], [0.33, 0.102], [0.35, -0.115], [-0.35, 0.02]]) screw(f, x, y);

  // ── Switches ───────────────────────────────────────────────────────────
  const LEDGE = LEDGE_Y + 0.0002;
  const xs = [-0.214, -0.177, -0.14, -0.103, -0.066, -0.029, 0.008, 0.045, 0.104, 0.16, 0.4035, 0.4425];
  mesh(block(0.092, 0.086, 0.002, 0.0008), M.black, [0, 0, 0], flat(0.42, -0.709, LEDGE_Y));
  xs.forEach((x, i) => {
    const g = i < 10 ? flat(x, -0.85, LEDGE) : flat(x, -0.709, LEDGE + 0.001);
    const w = i < 8 ? 0.0355 : i < 10 ? 0.041 : 0.037;
    mesh(plate(w, 0.074), printed(painted(284, 592, (c) => {
      c.fillStyle = "#cfcdc4"; c.fillRect(0, 0, 284, 592);
      c.strokeStyle = "#77756d"; c.lineWidth = 4; c.strokeRect(2, 2, 280, 588);
      c.fillStyle = "#16171a"; c.fillRect(98, 96, 88, 250);
      c.fillStyle = "#3a3a38"; c.textAlign = "center"; c.textBaseline = "middle";
      c.beginPath(); c.arc(232, 150, 10, 0, 7); c.fill();
      c.lineWidth = 5; c.strokeStyle = "#3a3a38"; c.beginPath(); c.arc(232, 290, 10, 0, 7); c.stroke();
      const lines = SWITCHES[i].split("|");
      if (lines[0]) lines.forEach((t, k) => fillText(c, `400 44px ${SANS}`, t, 142, 420 + k * 52, 264));
      else for (let k = 0; k < 2; k++) c.fillRect(62 + k * 18, 412 + k * 46, 160 - k * 36, 9);
    }), 0.03), [0, 0, 0.0006], g);
    screw(g, 0, -0.0305, 0.0006);
    // The paddle: a hooked lever leaning away from the Driver.
    const paddle = new THREE.Shape([[-0.004, 0], [0.004, 0], [0.0055, 0.02], [0.013, 0.031], [0.011, 0.036], [-0.001, 0.033], [-0.006, 0.02]]
      .map(([a, b]) => new THREE.Vector2(a, b)));
    const lever = new THREE.ExtrudeGeometry(paddle, { depth: 0.0095, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2 })
      .translate(0, 0, -0.00475).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
    mesh(lever, M.black, [0, 0.006, 0.0005], g).rotation.x = -0.28;
  });
  for (const x of [-0.304, 0.262]) {
    const g = flat(x, -0.858, LEDGE);
    mesh(block(0.03, 0.02, 0.006, 0.002), M.black, [0, 0, 0.002], g);
    mesh(block(0.024, 0.0145, 0.008, 0.002), M.ivory, [0, 0, 0.005], g);
  }

  // ── Left: catenary volts and the SIBAS monitor ─────────────────────────
  const volts = dial(left.frame, VOLTS, left.at([-0.716, -0.48, -0.707]), 0.074, [yellow]);
  const [vx, vy] = left.at([-0.716, -0.48, -0.707]), [mx, my] = left.at([-0.554, -0.503, -0.831]);
  label(left.frame, "Tensão Catenária", vx, vy - 0.086);
  const monitor = new THREE.Group();
  monitor.position.set(mx, my + 0.008, 0);
  monitor.scale.setScalar(1.15);
  left.frame.add(monitor);
  mesh(block(0.215, 0.112, 0.005, 0.002), M.black, [0, 0, 0.0015], monitor);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) mesh(block(0.0135, 0.0135, 0.004, 0.0015), M.ivory, [s * 0.077, 0.034 - i * 0.0195, 0.005], monitor);
  for (const s of [-1, 1]) for (const t of [-1, 1]) screw(monitor, s * 0.098, t * 0.046, 0.004);
  label(left.frame, "Monitor SIBAS", mx, my - 0.068);
  const sibas = display(monitor, [0, 0.004, 0.0046], 0.112, 0.064, 896, 0.75, (c, text) => {
    c.fillStyle = "#93a69c"; c.fillRect(0, 0, 896, 512);
    c.strokeStyle = c.fillStyle = "#2a3833";
    c.lineWidth = 4; c.strokeRect(14, 14, 120, 150);
    c.textAlign = "left"; c.textBaseline = "middle";
    text.split("\n").forEach((line, i) => fillText(c, "500 50px ui-monospace, Menlo, monospace", line, 170, 66 + i * 84));
    c.fillRect(0, 456, 896, 4);
    fillText(c, "500 36px ui-monospace, Menlo, monospace", "Motora:", 20, 486);
  });

  // ── Right: destination indicator, then the ground-to-train radio ───────
  const key = (parent: THREE.Object3D, x: number, y: number, w: number, h: number, colour: number, text = "", glow = 0.12) => {
    mesh(block(w, h, 0.004, 0.0013), standard(colour, 0.5, 0, { emissive: colour, emissiveIntensity: glow }), [x, y, 0.005], parent);
    if (!text) return;
    mesh(plate(w * 0.62, h * 0.62), printed(painted(96, 96, (c) => {
      c.fillStyle = colour === 0x3a4044 ? "#c9cbc8" : "#2a2014";
      c.textAlign = "center"; c.textBaseline = "middle"; fillText(c, `600 60px ${SANS}`, text, 48, 52);
    }), 0.05, true), [x, y, 0.0073], parent);
  };
  const dest = new THREE.Group(), [dx, dy] = destination.at([0.4674, -0.5143, -0.8425]);
  dest.position.set(dx, dy, 0);
  destination.frame.add(dest);
  mesh(block(0.206, 0.124, 0.004, 0.003), M.face, [0, 0, 0.0012], dest);
  mesh(block(0.168, 0.09, 0.006, 0.002), M.black, [0, 0, 0.002], dest);
  for (const s of [-1, 1]) for (const t of [-1, 1]) screw(dest, s * 0.0965, t * 0.0565, 0.003);
  mesh(plate(0.0815, 0.033), standard(0x4a524c, 0.5), [-0.0207, 0.0143, 0.0055], dest);
  mesh(plate(0.067, 0.0155), standard(0x1f3f2e, 0.18, 0, { emissive: 0x53663f, emissiveIntensity: 0.25 }), [-0.0177, 0.0165, 0.0058], dest);
  const PAD = [["", "", "", "", "", "1", "2", "3"], ["", "", "", "", "", "4", "5", "6"], ["←", "↑", "→", "", "☼", "7", "8", "9"], ["", "↓", "", "", "◷", "", "0", "OK"]];
  PAD.forEach((row, r) => row.forEach((t, c) => {
    if (r < 2 && c < 5) return;
    key(dest, -0.054 + c * 0.0167, 0.0235 - r * 0.0174, 0.0145, 0.0155, r === 3 && (c === 5 || c === 7) ? 0xd3bf1c : 0x3a4044, t);
  }));
  label(destination.frame, "Indicador Destino", dx - 0.012, dy - 0.074);

  // Built about its top left key, in the size it has in the other cabs. Its upper half was in the shade on 2311.
  const phone = new THREE.Group(), [hx, hy] = radio.at([0.5963, -0.5276, -0.726]);
  phone.position.set(hx, hy, 0);
  phone.scale.setScalar(0.92);
  radio.frame.add(phone);
  mesh(block(0.199, 0.189, 0.004, 0.002), M.black, [0.063, 0.012, 0.002], phone);
  for (const x of [-0.035, 0.159]) for (const y of [0.052, -0.029]) screw(phone, x, y, 0.004);
  const AMBER = 0xd08a1a, RED = 0xd8221c, COLUMNS = [0, 0.0191, 0.038, 0.0573], NUMBERS = [0.0873, 0.1063, 0.126], ROWS = [0, -0.0194, -0.0391, -0.0587];
  mesh(plate(0.02, 0.0135), standard(0x4a100f, 0.5), [-0.0087, 0.0795, 0.0045], phone);
  mesh(plate(0.0645, 0.0193), standard(0x17352c, 0.35), [0.0353, 0.0403, 0.0045], phone);
  for (let c = 0; c < 11; c++) mesh(block(0.0062, 0.005, 0.003, 0.001), c ? M.ivory : standard(0xe08a50, 0.4), [0.0043 + c * 0.0116, 0.018, 0.004], phone);
  mesh(disc(0.0055, 0.004), M.steel, [0.0573, 0.0003, 0.004], phone);
  const press = (x: number, y: number, colour: number, text = "") => key(phone, x, y, 0.0135, 0.0135, colour, text, colour === RED ? 0.7 : 0.18);
  press(0, 0, AMBER);
  for (const [r, y] of ROWS.slice(1).entries()) for (const [c, x] of COLUMNS.entries()) press(x, y, r === 0 && c < 3 ? RED : AMBER);
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", ""].forEach((t, i) => press(NUMBERS[i % 3], ROWS[Math.floor(i / 3)], AMBER, t));
  label(radio.frame, "Rádio Solo/Comboio", hx + 0.064, hy - 0.086);
  for (let i = 0; i < 3; i++) mesh(block(0.026, 0.017, 0.007, 0.002), M.ivory, [hx + 0.2, hy + 0.012 - i * 0.03, 0.003], radio.frame);
  label(radio.frame, "Interfonia", hx + 0.195, hy - 0.082);

  // ── On the desk ────────────────────────────────────────────────────────
  const brakeDesk = flat(-0.27, -0.556);
  mesh(block(0.013, 0.1, 0.002, 0.001), M.rubber, [0, 0, 0.0002], brakeDesk);
  mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.052, -0.03], [-0.047, 0.018], [-0.042, -0.03]].map(([a, b]) => new THREE.Vector2(a, -b)))), M.white, [0, 0, 0.0008], brakeDesk);
  label(brakeDesk, "FREIO", -0.052, 0.056, 0.0065);
  label(brakeDesk, "MARCHA", -0.052, 0.043, 0.0065);
  label(brakeDesk, "MÁX. SERVIÇO", -0.06, -0.044, 0.0065);
  const brake = new THREE.Group();
  brake.position.set(0, 0.01, -0.05);
  brakeDesk.add(brake);
  mesh(new THREE.CylinderGeometry(0.0042, 0.0048, 0.17, 20).rotateX(Math.PI / 2), M.chrome, [0, 0, 0.085], brake);
  mesh(new THREE.SphereGeometry(0.0215, 48, 32), M.gloss, [0, 0, 0.183], brake);

  const tractionDesk = flat(0.207, -0.603);
  mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.026, 48, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.5), M.black, [0, 0, 0], tractionDesk);
  mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.052, -0.036], [-0.058, 0.036], [-0.04, 0.036]].map(([a, b]) => new THREE.Vector2(a, b)))), M.white, [0, 0, 0.0008], tractionDesk);
  label(tractionDesk, "TRACÇÃO", -0.045, 0.05, 0.0075);
  label(tractionDesk, "0", -0.052, -0.047, 0.0075);
  const traction = new THREE.Group();
  traction.position.set(0, 0, -0.03);
  tractionDesk.add(traction);
  mesh(block(0.012, 0.022, 0.085, 0.004), M.black, [0, 0, 0.045], traction);
  mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.034, 24).rotateZ(Math.PI / 2), M.black, [-0.02, 0, 0.078], traction);
  mesh(new THREE.SphereGeometry(0.0195, 40, 28).scale(0.85, 1, 1), M.gloss, [-0.046, 0, 0.078], traction);
  mesh(new THREE.TorusGeometry(0.0175, 0.002, 12, 48).rotateY(Math.PI / 2), M.chrome, [-0.056, 0, 0.078], traction);

  const inversor = flat(0.297, -0.655);
  mesh(disc(0.0135, 0.008, 0.0125), M.black, [0, 0, 0.004], inversor);
  mesh(block(0.0095, 0.034, 0.014, 0.0025), M.black, [0, 0.003, 0.012], inversor).rotation.z = 0.55;
  label(inversor, "INVERSOR", 0, -0.032, 0.0065);
  for (const [t, x, y] of [["A", -0.02, 0.026], ["0", 0.012, 0.03], ["AT", 0.034, 0.008]] as const) label(inversor, t, x, y, 0.006);

  const clip = flat(-0.012, -0.64);
  mesh(plate(0.15, 0.1), printed(painted(900, 600, (c) => {
    c.fillStyle = "#d3d6c9"; c.fillRect(0, 0, 900, 600);
    c.fillStyle = "#3c7843"; c.fillRect(60, 40, 800, 58);
    c.fillStyle = "#eef0e6"; c.textAlign = "center"; fillText(c, `700 44px ${SANS}`, "INFORMAÇÃO", 450, 84);
    c.fillStyle = "#6d2a26"; c.fillRect(70, 150, 170, 120);
    c.fillStyle = "#79b77d"; for (const [x, y] of [[70, 300], [260, 230], [250, 400]]) c.fillRect(x, y, 130, 60);
    c.fillStyle = "#7d8078"; for (let i = 0; i < 13; i++) c.fillRect(440, 150 + i * 31, 330 + ((i * 97) % 90), 7);
  }), 0.02), [0, -0.09, 0.0008], clip);
  mesh(block(0.118, 0.022, 0.008, 0.003), M.black, [0, 0.052, 0.008], clip);
  mesh(block(0.05, 0.036, 0.007, 0.003), M.black, [0, 0.074, 0.013], clip).rotation.x = 0.3;
  for (const s of [-1, 1]) {
    const arm = mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.1, 12), M.black, [s * 0.064, 0.002, 0.007], clip);
    arm.rotation.z = s * 0.13;
    mesh(new THREE.CapsuleGeometry(0.0042, 0.014, 6, 16), M.steel, [s * 0.071, -0.052, 0.007], clip);
  }

  const handset = flat(0.41, -0.527, LEDGE_Y + 0.01);
  mesh(block(0.062, 0.215, 0.014, 0.006), M.black, [0.006, 0, -0.006], handset);
  mesh(block(0.052, 0.2, 0.03, 0.012), M.black, [0, 0, 0], handset);
  for (const y of [-0.078, 0.078]) mesh(block(0.056, 0.05, 0.046, 0.014), M.black, [0, y, 0.004], handset);
  for (const x of [0.5065, 0.541]) mesh(block(0.015, 0.15, 0.001, 0.0004), M.rubber, [0, 0, 0], flat(x, -0.571, LEDGE_Y));   // two grooves for pens

  const onCounter = (x: number, z: number) => {
    const g = flat(x, z, counterY(z) + 0.0002);
    g.rotation.x += COUNTER_SLOPE;
    return g;
  };
  const leftDesk = onCounter(-0.665, -0.462);
  mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.022, 24).rotateX(Math.PI / 2), M.steel, [0, 0, 0.011], leftDesk);
  mesh(new THREE.LatheGeometry([[0, 0.021], [0.0105, 0.021], [0.018, 0.024], [0.0262, 0.032], [0.027, 0.0395], [0.0225, 0.047], [0.013, 0.0512], [0, 0.052]]
    .map(([a, b]) => new THREE.Vector2(a, b)), 48).rotateX(Math.PI / 2), M.black, [0, 0, 0], leftDesk);
  mesh(disc(0.004, 0.002), M.steel, [-0.038, -0.004, 0.001], leftDesk);
  const socket = onCounter(-0.528, -0.51);
  mesh(new THREE.TorusGeometry(0.0125, 0.0028, 12, 40), M.chrome, [0, 0, 0.001], socket);
  mesh(disc(0.011, 0.001), M.rubber, [0, 0, 0.0006], socket);
  const keyhole = onCounter(-0.48, -0.538);
  mesh(disc(0.008, 0.004), M.steel, [0, 0, 0.002], keyhole);
  mesh(block(0.003, 0.018, 0.022, 0.001), M.steel, [0, 0, 0.012], keyhole);

  // Demister slots along the foot of the windscreen.
  for (const [x, z, long] of VENTS) {
    const g = new THREE.Group();
    g.position.set(x, LIP_Y + (z + 1.05) * 0.27 + 0.001, z);
    g.rotation.x = -Math.PI / 2 + Math.atan(0.27);
    root.add(g);
    mesh(block(long, 0.026, 0.003, 0.0014), M.steel, [0, 0, 0.0008], g);
    mesh(plate(long - 0.03, 0.0075), M.rubber, [0, 0, 0.0025], g);
    for (let i = 0; i < long / 0.0075 - 5; i++) mesh(plate(0.0012, 0.0075), M.steel, [-long / 2 + 0.02 + i * 0.0075, 0, 0.0027], g);
  }

  // ── Windscreen, pillar and walls ───────────────────────────────────────
  // Measured on the left-hand pane; the right-hand one mirrors it about the pillar.
  const PILLAR = 0.61;
  const other = ([x, y, z]: Vec): Vec => [2 * PILLAR - x, y, z];
  const pane = { bl: [-0.533, -0.49, -1.36] as Vec, br: [0.472, -0.482, -1.34] as Vec, tl: [-0.483, 0.285, -1.09] as Vec, tr: [0.503, 0.27, -1.11] as Vec };
  const inner = { bl: [-0.61, -0.45, -1.25] as Vec, br: [0.538, -0.45, -1.22] as Vec, tl: [-0.555, 0.34, -0.98] as Vec, tr: [0.568, 0.33, -0.98] as Vec };
  for (const m of [(p: Vec) => p, other]) {
    panel(m(inner.tl), m(pane.tl), m(inner.bl), m(pane.bl), M.reveal);
    panel(m(pane.tr), m(inner.tr), m(pane.br), m(inner.br), M.reveal);
    for (const [a, b] of [[pane.bl, pane.tl], [pane.br, pane.tr], [pane.bl, pane.br], [pane.tl, pane.tr]] as const) bar(m(a), m(b), 0.016, 0.02, M.rubber);
    // The big sculpted wall panel running back to the side of the cab, from under the hood to over the ceiling.
    panel(m([-1.0, 0.716, -0.132]), m([-0.536, 0.617, -0.886]), m([-1.0, -0.552, -0.597]), m([-0.618, -0.569, -1.291]), M.wall);
    const wiper = (a: Vec, b: Vec, r: number) => rod(m(a), m(b), r, M.rubber);
    wiper([0.345, -0.53, -1.43], [0.412, -0.14, -1.3], 0.003);
    wiper([0.368, -0.3, -1.35], [0.466, 0.25, -1.16], 0.0026);
    wiper([0.376, -0.3, -1.352], [0.474, 0.25, -1.162], 0.0011);
    rod(m([0.522, 0.26, -1.05]), m([0.514, -0.2, -1.2]), 0.0012, M.rubber);
    mesh(new THREE.CapsuleGeometry(0.005, 0.02, 6, 16), M.black, m([0.514, -0.215, -1.2]));
  }
  bar([0.607, -0.5, -1.185], [0.64, 0.4, -0.92], 0.15, 0.16, M.wall, 0.016);
  // The telephone hook on the pillar's near face.
  bar([0.6, -0.27, -1.0], [0.612, -0.12, -0.965], 0.028, 0.026, M.black, 0.009);

  const across = (y: number, z: number, h: number, d: number, m: THREE.Material, r: number) => mesh(block(2.9, h, d, r), m, [0.6, y, z]);
  across(0.34, -1.04, 0.115, 0.22, M.wall, 0.014);
  panel([-1.05, 0.66, -0.55], [2.3, 0.66, -0.55], [-1.05, 0.365, -0.99], [2.3, 0.365, -0.99], M.ceiling);
  across(0.68, -0.38, 0.06, 0.4, M.wall, 0.02);

  // The air-conditioning control box hanging from the ceiling.
  const box = new THREE.Group();
  box.position.set(0.027, 0.33, -0.85);
  box.rotation.x = 0.42;
  root.add(box);
  mesh(block(0.3, 0.19, 0.2, 0.008), M.wall, [0, 0, -0.06], box);
  mesh(block(0.27, 0.16, 0.004, 0.003), M.face, [0, 0, 0.041], box);
  for (const [x, y] of [[-0.075, 0.02], [0.085, 0.0], [0.055, -0.05]]) {
    mesh(disc(0.014, 0.01, 0.012), M.black, [x, y, 0.047], box);
    mesh(block(0.006, 0.028, 0.012, 0.002), M.black, [x, y, 0.055], box).rotation.z = 0.5;
  }
  [[0xd8d5c8, -0.012, 0.03], [0xc9761f, 0.016, 0.03], [0x9c1f1c, -0.012, 0.01], [0x1f7a4d, 0.016, 0.01]].forEach(([c, x, y]) => key(box, x, y, 0.022, 0.013, c, "", 0.25));
  for (const [t, x, y] of [["SALÃO", -0.075, 0.05], ["CABINE", 0.085, 0.032], ["BATERIA LIGADA", -0.075, -0.035]] as const) label(box, t, x, y, 0.007);

  // Screen and gooseneck microphone on the left.
  const screen = new THREE.Group();
  screen.position.set(-0.512, -0.137, -0.7);
  screen.rotation.set(-0.12, deg(28), deg(-5), "YXZ");
  root.add(screen);
  mesh(block(0.27, 0.225, 0.07, 0.006), M.black, [0, 0, -0.036], screen);
  mesh(plate(0.262, 0.217), printed(painted(1048, 868, (c) => {
    c.fillStyle = "#15171a"; c.fillRect(0, 0, 1048, 868);
    c.strokeStyle = "#9c8a5a"; c.lineWidth = 6;
    c.strokeRect(22, 22, 1004, 824);
    c.beginPath(); c.roundRect(112, 128, 824, 580, 26); c.stroke();
  }), 0.05), [0, 0, 0.0005], screen);
  mesh(plate(0.196, 0.135), new THREE.MeshPhysicalMaterial({ color: 0x0c1620, roughness: 0.08, ior: 1.7 }), [0, 0.004, 0.0012], screen);
  const neck = new THREE.CatmullRomCurve3(([
    [-0.93, -0.28, -0.66], [-0.86, -0.295, -0.6], [-0.74, -0.302, -0.56], [-0.6, -0.29, -0.565], [-0.47, -0.255, -0.595], [-0.39, -0.195, -0.66], [-0.348, -0.152, -0.705],
  ] as Vec[]).map(v));
  const hose = new THREE.TubeGeometry(neck, 420, 0.0075, 14);
  const hp = hose.getAttribute("position"), hn = hose.getAttribute("normal");
  for (let i = 0; i < hp.count; i++) {
    const ridge = Math.floor(i / 15) % 3 === 0 ? 0.0012 : 0;
    hp.setXYZ(i, hp.getX(i) + hn.getX(i) * ridge, hp.getY(i) + hn.getY(i) * ridge, hp.getZ(i) + hn.getZ(i) * ridge);
  }
  mesh(hose, M.rubber);
  bar([-0.362, -0.168, -0.69], [-0.318, -0.118, -0.735], 0.034, 0.034, M.black, 0.012);
  mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.014, 28).rotateZ(Math.PI / 2 - 0.5), M.black, [-0.925, -0.28, -0.655]);

  // ── The rest of the cab, only ever seen by looking round ───────────────
  function sideWall(x: number, outward: 1 | -1) {
    const wall = new THREE.Shape([[-0.72, -1.4], [0.9, -1.4], [0.9, 0.72], [-0.72, 0.72]].map(([z, y]) => new THREE.Vector2(z, y)));
    const pts = [[-0.53, -0.54], [0.4, -0.54], [0.4, 0.3], [-0.28, 0.3]].map(([z, y]) => new THREE.Vector2(z, y));
    const hole = new THREE.Path();
    pts.forEach((p, i) => {
      const a = pts[(i + 3) % 4].clone().sub(p).setLength(0.06).add(p), b = pts[(i + 1) % 4].clone().sub(p).setLength(0.06).add(p);
      if (i === 0) hole.moveTo(a.x, a.y); else hole.lineTo(a.x, a.y);
      hole.quadraticCurveTo(p.x, p.y, b.x, b.y);
    });
    hole.closePath();
    wall.holes.push(hole);
    mesh(new THREE.ExtrudeGeometry(wall, { depth: 0.06, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 4 })
      .rotateY(-Math.PI / 2), M.wall, [x + (outward > 0 ? 0.074 : -0.014), 0, 0]);
  }
  sideWall(-1.0, -1);
  sideWall(2.22, 1);
  slab([[0.93, 0.1], [2.2, 0.1], [2.2, -1.4], [0.93, -1.4]], -0.5, 0.05, 0.015, M.console);
  mesh(new THREE.PlaneGeometry(3.6, 2.6).rotateX(Math.PI / 2), M.wall, [0.6, 0.72, 0.4]);
  mesh(new THREE.PlaneGeometry(3.6, 2.6).rotateX(-Math.PI / 2), M.rubber, [0.6, -1.38, 0]);
  mesh(new THREE.PlaneGeometry(3.6, 2.6).rotateY(Math.PI), M.wall, [0.6, -0.3, 0.95]);

  let brakeAt = 0, tractionAt = 0, sibasDue = 0;
  return {
    group: cab,
    seat: { behind: 1.1, up: 2.83, right: -0.3 },       // where the Recording's own camera sat
    convel: displaysOn(strip, { main: [-0.115, -0.079, -0.0105, 0.0085], next: [-0.249, -0.219, -0.0105, 0.0085], over: [-0.133, -0.001], glass: 0.006, lamp: 0.0065 }),
    update(s, dt) {
      const i = read(s);
      speedo.set(i.kmh);
      dyno.set(i.kn);
      cylinder.set(i.cf); cylinder.set(i.cf * 0.97, 1);
      pipe.set(8.2); pipe.set(i.cg, 1);
      volts.set(25 - Math.max(0, i.kn) * 0.006);
      led(String(Math.round(i.kmh)));
      for (const l of lamps) l.material.emissiveIntensity = l.lit?.(s) ? 0.95 : 0.12;

      sibasDue -= dt;
      if (sibasDue <= 0) {
        sibasDue = 0.25;
        const demand = s.notch > 0 ? `Tracção ${s.notch}/4` : s.notch <= -5 ? "Freio emergência" : s.notch < 0 ? `Freio ${-s.notch}/4` : "Marcha";
        sibas(`${demand}\n\nEsforço ${String(Math.round(Math.abs(i.kn))).padStart(4)} kN\nVeloc.  ${String(Math.round(i.kmh)).padStart(4)} km/h`);
      }

      // Brake comes back towards the Driver; traction goes away from them.
      const k = 1 - Math.exp(-dt * 12);
      const brakeTo = s.notch < 0 ? -s.notch / 5 : 0, tractionTo = s.notch > 0 ? s.notch / 4 : 0;
      const moving = Math.abs(brakeTo - brakeAt) + Math.abs(tractionTo - tractionAt) > 0.002;
      brakeAt += (brakeTo - brakeAt) * k;
      tractionAt += (tractionTo - tractionAt) * k;
      brake.rotation.x = -0.5 + brakeAt * 0.95;
      traction.rotation.x = 0.75 - 1.4 * tractionAt;
      return moving;
    },
  };
};
