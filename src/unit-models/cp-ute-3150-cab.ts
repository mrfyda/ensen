// CAB MODEL — CP UTE 3150, the driving position in 3D.
//
// MEASURED off one photograph, trainlogistic.com's "Mesa de Condução" of the 3250, the
// four-car sister rebuilt with it, whose cars both series now share (T. Henriques &
// C. Amendoeira); no photograph found is of a 3150's own desk. Its camera was solved from the two white meters
// taken as 144 mm panel instruments; the speedometer then comes out at 145 mm, and
// two mounting plates that were not used come out square. Labels were read off it
// and off a 2013 film shot in the cab (youtube.com/watch?v=FNXanZVEYpw). A legend
// neither shows clearly is left off.
//
// ESTIMATED: the seat, everything right of the passenger-information unit's
// keypad, and the cab walls, which follow the exterior's own windows.
//
// Built in the desk's own metres: x right from the voltmeter's left edge, y up from
// the desktop, z towards the Driver from the foot of the instrument panel.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-ute-3150.ts";
import { angleOf, cabKit, DIN, grainMap, painted, printed, SANS, say, tile, wearMap } from "./cab-kit.ts";
import { fillText } from "./lettering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel, CabState } from "../content/trains.ts";
import type { DialFace, Paint, Plan, Vec } from "./cab-kit.ts";

const EYE: Vec = [0.08, 0.55, 0.82];
const deg = THREE.MathUtils.degToRad;
const LEAN = deg(13);                                    // the panel leans back from the desk
const PANEL_X: [number, number] = [-0.178, 0.492], PANEL_H = 0.266;
const LEFT_TURN = deg(16), RIGHT_TURN = deg(26);         // its two wings turn in towards the Driver
const METER = 0.144;

// ── Meter faces ──────────────────────────────────────────────────────────
const plainFace = { major: 100, minor: 20, numeral: 500, text: String, size: 0.18, at: 0.6, extra: () => {} };
const VOLTS: DialFace = { ...plainFace, from: 0, to: 2500, start: 148, sweep: 244, major: 500, minor: 50 };
const AMPS: DialFace = { ...plainFace, from: -500, to: 500, start: 150, sweep: 240, minor: 10, numeral: 200, text: (v) => String(Math.abs(v)) };
const SPEED: DialFace = { ...plainFace, from: 0, to: 100, start: 135, sweep: 270, major: 10, minor: 5, numeral: 10, at: 0.7, size: 0.17 };
const AIR: DialFace = { ...plainFace, from: 0, to: 10, start: 135, sweep: 270, major: 1, minor: 0.5, numeral: 1, at: 0.58, size: 0.2 };

const multiple = (v: number, of: number) => Math.abs(v / of - Math.round(v / of)) < 1e-6;
/** Scale and numerals of a square panel meter, in a unit circle about its pivot. */
function paintMeter(f: DialFace, o: { ground: string; ink: string; arc: number; draw: Paint }): Paint {
  return (c) => {
    const S = c.canvas.width;
    c.fillStyle = o.ground;
    c.fillRect(0, 0, S, S);
    c.setTransform(S / 2, 0, 0, S / 2, S / 2, S / 2);
    c.textAlign = "center"; c.textBaseline = "middle";
    c.strokeStyle = c.fillStyle = o.ink;
    for (let i = 0; i <= Math.round((f.to - f.from) / f.minor); i++) {
      const v = f.from + i * f.minor, a = angleOf(f, v), big = multiple(v, f.major);
      c.lineWidth = big ? 0.018 : 0.009;
      c.beginPath();
      c.moveTo(Math.cos(a) * o.arc, Math.sin(a) * o.arc);
      c.lineTo(Math.cos(a) * (o.arc + (big ? 0.1 : 0.06)), Math.sin(a) * (o.arc + (big ? 0.1 : 0.06)));
      c.stroke();
      if (multiple(v, f.numeral)) say(c, f.text(v), Math.cos(a) * f.at, Math.sin(a) * f.at, f.size, 600);
    }
    o.draw(c);
  };
}
const tick = (c: CanvasRenderingContext2D, f: DialFace, v: number, arc: number, colour: string) => {
  const a = angleOf(f, v);
  c.strokeStyle = colour; c.lineWidth = 0.022;
  c.beginPath(); c.moveTo(Math.cos(a) * arc, Math.sin(a) * arc); c.lineTo(Math.cos(a) * (arc + 0.11), Math.sin(a) * (arc + 0.11)); c.stroke();
};
const paintVolts = paintMeter(VOLTS, { ground: "#eceae0", ink: "#1b1c1d", arc: 0.8, draw: (c) => {
  // The converter's own limits are marked in red.
  tick(c, VOLTS, 1000, 0.8, "#c62a22"); tick(c, VOLTS, 2000, 0.8, "#c62a22");
  c.fillStyle = "#1b1c1d";
  say(c, "TENSÃO DE CATENÁRIA", 0, -0.27, 0.095, 700);
  say(c, "V", 0.72, 0.78, 0.2, 500, SANS);
} });
const paintAmps = paintMeter(AMPS, { ground: "#eceae0", ink: "#1b1c1d", arc: 0.8, draw: (c) => {
  say(c, "CORRENTE DE", 0, -0.33, 0.095, 700);
  say(c, "FRENAGEM  TRACÇÃO", 0, -0.21, 0.095, 700);
  say(c, "A", 0.74, 0.78, 0.2, 500, SANS);
} });
const paintSpeed = paintMeter(SPEED, { ground: "#0b0b0c", ink: "#f1f0ea", arc: 0.88, draw: (c) => {
  tick(c, SPEED, 90, 0.88, "#d32c22");
  c.strokeStyle = "#a9b54a"; c.lineWidth = 0.02;
  c.beginPath(); c.arc(0, 0, 1.0, angleOf(SPEED, 0), angleOf(SPEED, 20)); c.stroke();
  c.fillStyle = "#f1f0ea";
  say(c, "km/h", 0, 0.72, 0.12, 600, SANS);
} });
const paintAir = paintMeter(AIR, { ground: "#0d0d0e", ink: "#eceae2", arc: 0.8, draw: (c) => say(c, "bar", 0, 0.45, 0.16, 500, SANS) });

// ── The warning panel: pictograms as they are on the film's close-up ─────
interface Lamp { colour: string; draw: Paint; lit?: (s: CabState) => boolean }
const RED = "#c23a37", YELLOW = "#cfae35", BLUE = "#33539a";
const line = (c: CanvasRenderingContext2D, ...pts: [number, number][]) => { c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.stroke(); };
const ring = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); };
const pantograph = (c: CanvasRenderingContext2D, y: number) => {
  line(c, [-0.36, y - 0.42], [0.36, y - 0.42]);
  line(c, [-0.2, y - 0.2], [0, y - 0.32], [0.2, y - 0.2], [0.26, y], [0, y + 0.12], [-0.26, y], [-0.2, y - 0.2]);
};
const wheel = (c: CanvasRenderingContext2D) => { ring(c, 0, -0.02, 0.26); ring(c, 0, -0.02, 0.05); line(c, [-0.42, 0.28], [0.42, 0.28]); };
const words = (...text: string[]): Paint => (c) => text.forEach((t, i) => say(c, t, 0, (i - (text.length - 1) / 2) * 0.24, 0.19, 700));
const blank: Paint = () => {};
const LAMPS: (Lamp | null)[] = [
  { colour: RED, draw: blank },
  { colour: RED, draw: (c) => { pantograph(c, 0.02); line(c, [0, 0.14], [0, 0.36]); } },
  { colour: YELLOW, draw: (c) => { pantograph(c, -0.06); line(c, [-0.28, 0.2], [-0.28, 0.42], [-0.1, 0.31], [-0.28, 0.2]); line(c, [0.0, 0.42], [0.1, 0.2], [0.2, 0.42], [0.3, 0.2]); } },
  { colour: RED, draw: (c) => { line(c, [-0.4, 0.05], [-0.14, 0.05], [0.18, -0.24]); line(c, [0.2, 0.05], [0.42, 0.05]); } },
  { colour: RED, draw: words("AVARIA", "CONVERSOR", "TRACÇÃO") },
  // A block that an arrow presses on the wheel: the brake is on.
  { colour: YELLOW, lit: (s) => s.notch < 0, draw: (c) => { ring(c, 0.1, -0.02, 0.24); ring(c, 0.1, -0.02, 0.04); line(c, [-0.4, 0.23], [0.34, 0.23]); line(c, [-0.42, -0.01], [-0.28, -0.01]); c.beginPath(); for (const [x, y] of [[-0.3, -0.08], [-0.2, -0.01], [-0.3, 0.06]]) c.lineTo(x, y); c.fill(); c.fillRect(-0.18, -0.17, 0.06, 0.32); } },
  { colour: YELLOW, draw: (c) => { wheel(c); for (const s of [-1, 1]) for (const r of [0.36, 0.45]) { c.beginPath(); c.arc(0, -0.02, r, s > 0 ? -0.6 : Math.PI - 0.6, s > 0 ? 0.6 : Math.PI + 0.6); c.stroke(); } } },
  { colour: BLUE, draw: (c) => { line(c, [0, -0.44], [0, -0.1]); line(c, [-0.2, -0.1], [0.2, -0.1]); line(c, [-0.1, 0.02], [0.1, 0.02]); line(c, [0, 0.02], [0, 0.4]); say(c, "+", -0.26, 0.24, 0.26, 600); } },
  { colour: RED, draw: blank },
  { colour: RED, draw: (c) => { ring(c, -0.16, -0.08, 0.25); ring(c, 0.27, 0.16, 0.13); line(c, [-0.28, -0.3], [0.08, 0.0]); line(c, [0.02, 0.1], [0.15, 0.14]); } },
  { colour: RED, draw: (c) => { c.strokeRect(-0.24, -0.12, 0.4, 0.36); line(c, [-0.04, -0.42], [-0.04, -0.12]); line(c, [-0.24, -0.2], [0.16, -0.2]); line(c, [0.32, -0.34], [0.32, 0.26]); line(c, [0.25, 0.14], [0.32, 0.28], [0.39, 0.14]); } },
  { colour: YELLOW, draw: (c) => { for (let i = 0; i < 8; i++) { c.save(); c.rotate((i * Math.PI) / 4); line(c, [0, 0], [0, -0.42]); line(c, [-0.1, -0.38], [0, -0.26], [0.1, -0.38]); c.restore(); } } },
  { colour: RED, draw: blank }, { colour: RED, draw: blank }, null, null,
];
/** The first of the green ones, out in the photograph and in the film while the train stands and the others burn: two leaves that meet. */
const SHUT: Lamp = { colour: "#0d8f35", lit: (s) => !s.doorsOpen, draw: (c) => { for (const x of [-0.32, 0]) { c.strokeRect(x, -0.36, 0.32, 0.72); c.strokeRect(x + 0.08, -0.26, 0.16, 0.24); } } };

export default (P: TrainProfile): CabModel => {
  const read = createInstruments(P);
  const cab = new THREE.Group(), root = new THREE.Group();
  root.position.set(-EYE[0], -EYE[1], -EYE[2]);
  cab.add(root);

  const grain = grainMap(), wear = wearMap();
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const moulded = (color: number, roughness: number) => standard(color, roughness, 0, {
    bumpMap: tile(grain, 7), bumpScale: 0.16, roughnessMap: tile(wear, 1.7), side: THREE.DoubleSide,
  });
  const M = {
    console: moulded(0x434f5b, 0.42),
    panel: moulded(0x465260, 0.5),
    hood: moulded(0x2f3a45, 0.85),
    pillar: moulded(0x2b323b, 0.55),
    wall: moulded(0x9fb2bd, 0.55),
    trim: moulded(0x75808f, 0.5),
    ceiling: moulded(0xa9aca8, 0.75),
    black: standard(0x0d0e10, 0.4),
    rubber: standard(0x08090a, 0.92, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x060608, 0.1, 0.1, { roughnessMap: tile(wear, 9) }),
    chrome: standard(0xd9dbdc, 0.14, 1),
    steel: standard(0xb4b5b2, 0.45, 0.45, { roughnessMap: tile(wear, 2.3) }),
    alloy: standard(0xb7b8b6, 0.35, 0.9),
    plate: standard(0xc9c8be, 0.45, 0.35),
    white: standard(0xe9e7de, 0.6, 0, { emissive: 0xe9e7de, emissiveIntensity: 0.2 }),
    needle: standard(0x111214, 0.5),
    red: standard(0xb0191a, 0.28, 0.35),
    redPaint: standard(0xc01d1c, 0.6),
    blind: standard(0xb6bcc2, 0.9, 0, { side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, bar, rod, panel, slab, flat, label, screw, dial, display, card } = cabKit(root, M, { deskY: 0 });
  /** Dark lettering straight on the steel. */
  const etched = (parent: THREE.Object3D, text: string, x: number, y: number, h: number) => {
    const w = h * (text.length * 0.5 + 0.5);
    mesh(plate(w, h * 1.4), printed(painted(Math.round((w / h) * 90), 126, (c) => {
      c.fillStyle = "#1b1d1f"; c.textAlign = "center"; c.textBaseline = "middle";
      fillText(c, `600 88px ${DIN}`, text, c.canvas.width / 2, 66, c.canvas.width * 0.98);
    }), 0.02, true), [x, y, 0.0009], parent);
  };

  // ── Instrument panel and its wings ─────────────────────────────────────
  const up = new THREE.Vector3(0, Math.cos(LEAN), -Math.sin(LEAN));
  /** A stretch of panel standing on the desk: from `foot`, `long` metres in direction `turn`, its frame's origin at the foot. */
  function face(foot: Vec, along: THREE.Vector3, long: number, m: THREE.Material) {
    const f = v(foot), g = f.clone().addScaledVector(along, long), high = up.clone().multiplyScalar(PANEL_H);
    const flip = along.x < 0, [l, r] = flip ? [g, f] : [f, g];
    const { frame, at } = panel(l.clone().add(high).toArray(), r.clone().add(high).toArray(), l.toArray(), r.toArray(), m);
    /** (distance along from the foot, height up the panel) in the frame's own terms. */
    return { frame, put: (a: number, h: number) => at(f.clone().addScaledVector(along, a).addScaledVector(up, h).toArray()) };
  }
  const main = face([PANEL_X[0], 0, 0], new THREE.Vector3(1, 0, 0), PANEL_X[1] - PANEL_X[0], M.panel);
  const left = face([PANEL_X[0], 0, 0], new THREE.Vector3(-Math.cos(LEFT_TURN), 0, Math.sin(LEFT_TURN)), 0.44, M.panel);
  const right = face([PANEL_X[1], 0, 0], new THREE.Vector3(Math.cos(RIGHT_TURN), 0, Math.sin(RIGHT_TURN)), 0.42, M.panel);
  /** On the main panel, by the measured x and the height up its slope. */
  const onMain = (x: number, h: number) => main.put(x - PANEL_X[0], h);

  /** A square instrument let into the panel, with hands that turn about its middle. */
  function meter(x: number, top: number, size: number, f: DialFace, paint: Paint, window: number, hand: { m: THREE.Material; from: number; to: number; w: number; hub: THREE.Material }, low = 0) {
    const [cx, cy] = onMain(x + size / 2, top - size / 2), g = new THREE.Group();
    g.position.set(cx, cy, 0);
    main.frame.add(g);
    const frame = new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.Vector2((a * size) / 2, (b * size) / 2)));
    const w = window / 2;
    frame.holes.push(new THREE.Path([[-w, -w + low], [-w, w + low], [w, w + low], [w, -w + low]].map(([a, b]) => new THREE.Vector2(a, b))));
    mesh(new THREE.ExtrudeGeometry(frame, { depth: 0.012, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2 }), M.black, [0, 0, 0], g);
    mesh(plate(window, window), printed(painted(1024, 1024, paint), 0.3), [0, low, 0.004], g);
    const arm = new THREE.Group(), R = window / 2;
    arm.position.set(0, low, 0.0065);
    mesh(new THREE.ShapeGeometry(new THREE.Shape([[hand.from, -hand.w], [hand.to - 0.1, -hand.w * 0.7], [hand.to, 0], [hand.to - 0.1, hand.w * 0.7], [hand.from, hand.w]].map(([a, b]) => new THREE.Vector2(a * R, b * R)))), hand.m, [0, 0, 0], arm);
    g.add(arm);
    mesh(disc(R * 0.09, 0.005), hand.hub, [0, low, 0.0085], g);
    mesh(plate(window, window), M.glass, [0, low, 0.0115], g);
    return { group: g, set: (value: number) => { arm.rotation.z = -angleOf(f, value); } };
  }
  const hand = { m: M.needle, from: -0.12, to: 0.86, w: 0.022, hub: M.alloy };
  const volts = meter(-0.001, 0.192, METER, VOLTS, paintVolts, 0.128, hand);
  const amps = meter(0.156, 0.191, METER, AMPS, paintAmps, 0.128, hand);
  // The pale shank under each pivot.
  for (const { group } of [volts, amps]) mesh(plate(0.015, 0.056), standard(0xd3d1c6, 0.7), [0, -0.034, 0.0045], group);
  const speedo = meter(0.314, 0.191, 0.145, SPEED, paintSpeed, 0.11, { m: M.white, from: 0.3, to: 0.86, w: 0.026, hub: M.black }, 0.012);
  mesh(plate(0.132, 0.021), M.gloss, [0, -0.057, 0.0142], speedo.group);
  mesh(plate(0.008, 0.008), M.redPaint, [-0.05, -0.057, 0.0146], speedo.group);
  mesh(disc(0.0045, 0.001), standard(0x1f7f66, 0.3), [0.036, -0.057, 0.0146], speedo.group);
  // Reads 0.0 in the photograph, standing: taken to be the speed.
  const digits = display(speedo.group, [-0.002, -0.057, 0.0147], 0.036, 0.012, 288, 1.6, (c, text) => {
    c.fillStyle = "#1c0404"; c.fillRect(0, 0, 288, 96);
    c.fillStyle = "#ff3322"; c.textAlign = "right"; c.textBaseline = "middle";
    fillText(c, "700 74px ui-monospace, Menlo, monospace", text, 270, 52);
  });

  const tileFace = (l: Lamp) => printed(painted(256, 256, (c) => {
    c.fillStyle = l.colour; c.fillRect(0, 0, 256, 256);
    c.setTransform(256, 0, 0, 256, 128, 128);
    c.strokeStyle = c.fillStyle = "#17120f"; c.lineWidth = 0.035; c.lineJoin = c.lineCap = "round"; c.textAlign = "center"; c.textBaseline = "middle";
    l.draw(c);
  }), 0.12);
  const warnings = new THREE.Group();
  warnings.position.set(...onMain(-0.08, 0.148), 0);
  main.frame.add(warnings);
  mesh(block(0.13, 0.132, 0.016, 0.003), M.black, [0, 0, 0.004], warnings);
  mesh(plate(0.102, 0.104), M.gloss, [0, 0, 0.0122], warnings);
  const lamps = LAMPS.flatMap((l, i) => {
    if (!l) return [];
    const material = tileFace(l);
    mesh(plate(0.0232, 0.0238), material, [-0.0372 + (i % 4) * 0.0248, 0.0378 - Math.floor(i / 4) * 0.0252, 0.0126], warnings);
    return [{ material, lit: l.lit }];
  });
  const greens = new THREE.Group();
  greens.position.set(...onMain(-0.077, 0.043), 0);
  main.frame.add(greens);
  mesh(block(0.132, 0.054, 0.016, 0.003), M.black, [0, 0, 0.004], greens);
  for (let i = 0; i < 4; i++) {
    // The pictograms of the other three are too small to read in either source.
    const material = i ? standard(0x0d8f35, 0.5, 0, { emissive: 0x12c247, emissiveIntensity: 0.5 }) : tileFace(SHUT);
    mesh(plate(0.022, 0.024), material, [-0.0375 + i * 0.025, 0, 0.0126], greens);
    if (!i) lamps.push({ material, lit: SHUT.lit });
  }
  for (const [x, h] of [[-0.165, 0.238], [0.06, 0.238], [0.25, 0.238], [0.47, 0.238], [-0.165, 0.012], [0.02, 0.012], [0.25, 0.012], [0.44, 0.012]]) screw(main.frame, ...onMain(x, h));

  // ── Left wing: air gauges, energy meters, mirror control ───────────────
  const gaugeHand = (m: THREE.Material, to = 0.8) => ({ m, from: -0.2, to, w: 0.035 });
  const gauge = (a: number, h: number, r: number, hands: ReturnType<typeof gaugeHand>[]) => {
    const g = dial(left.frame, AIR, left.put(a, h), r, hands);
    mesh(new THREE.CircleGeometry(r * 0.87, 64), printed(painted(768, 768, paintAir), 0.24), [0, 0, 0.0014], g.group);
    mesh(new THREE.TorusGeometry(r, 0.0022, 10, 72), M.chrome, [0, 0, 0.003], g.group);
    return g;
  };
  const cylinder = gauge(0.26, 0.174, 0.037, [gaugeHand(M.white)]);
  const pipe = gauge(0.25, 0.072, 0.038, [gaugeHand(M.white), gaugeHand(M.redPaint, 0.62)]);
  /** An engraved plate; `rows` are [text, height, size] from its middle. */
  const engraved = (parent: THREE.Object3D, [x, y]: [number, number], w: number, h: number, rows: [string, number, number][], z = 0.0015) => {
    mesh(block(w, h, 0.002, 0.0008), M.plate, [x, y, z - 0.001], parent);
    mesh(plate(w * 0.97, h * 0.94), printed(painted(Math.round(w * 8000), Math.round(h * 8000), (c) => {
      c.fillStyle = "#cbc9bd"; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
      c.fillStyle = "#23262a"; c.textAlign = "center"; c.textBaseline = "middle";
      for (const [text, dy, size] of rows) { fillText(c, `600 ${size * 8000}px ${DIN}`, text, c.canvas.width / 2, c.canvas.height / 2 - dy * 8000); }
    }), 0.1), [x, y, z + 0.0002], parent);
  };
  engraved(left.frame, left.put(0.266, 0.221), 0.044, 0.01, [["PRESSÃO CF", 0, 0.007]]);
  engraved(left.frame, left.put(0.256, 0.122), 0.044, 0.01, [["PRESSÃO CP/CG", 0, 0.007]]);
  engraved(left.frame, left.put(0.178, 0.212), 0.08, 0.024, [["ESPELHOS RECTROVISORES", 0.0045, 0.0085], ["←  0  →", -0.006, 0.008]]);
  for (const [a, h, name] of [[0.125, 0.103, "ENERGIA TRACÇÃO"], [0.121, 0.049, "ENERGIA FRENAGEM"]] as const) {
    const at = left.put(a, h);
    engraved(left.frame, at, 0.076, 0.032, [["kWh", 0.0095, 0.008], [name, -0.0105, 0.0075]], 0.003);
    mesh(plate(0.03, 0.0062), M.gloss, [at[0], at[1], 0.0036], left.frame);
    label(left.frame, "000000", at[0], at[1], 0.0052);
    for (const s of [-1, 1]) screw(left.frame, at[0] + s * 0.032, at[1], 0.003);
  }
  {
    const [x, y] = left.put(0.214, 0.159), [kx, ky] = left.put(0.182, 0.176);
    mesh(disc(0.0095, 0.012), M.black, [x, y, 0.006], left.frame);
    mesh(new THREE.CylinderGeometry(0.0035, 0.0045, Math.hypot(kx - x, ky - y), 16).rotateZ(Math.atan2(ky - y, kx - x) - Math.PI / 2), M.black, [(x + kx) / 2, (y + ky) / 2, 0.02], left.frame);
    mesh(new THREE.SphereGeometry(0.0105, 28, 20), M.black, [kx, ky, 0.023], left.frame);
    const [sx, sy] = left.put(0.357, 0.148);
    mesh(block(0.042, 0.052, 0.004, 0.001), M.black, [sx, sy, 0.002], left.frame);
    mesh(disc(0.007, 0.012), M.chrome, [sx, sy, 0.008], left.frame);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) screw(left.frame, sx + a * 0.016, sy + b * 0.021, 0.004);
    for (const [a, h] of [[0.044, 0.24], [0.316, 0.239], [0.05, 0.012], [0.3, 0.012]]) screw(left.frame, ...left.put(a, h));
  }

  // ── Right wing: the passenger-information unit ─────────────────────────
  {
    const W = 0.325, H = 0.246, [x, y] = right.put(0.045 + W / 2, H / 2 + 0.002);
    mesh(block(W, H, 0.02, 0.003), M.black, [x, y, 0.005], right.frame);
    mesh(plate(W - 0.006, H - 0.006), printed(painted(1600, 1204, (c) => {
      const px = 1600 / (W - 0.006), X = (a: number) => (a - 0.048) * px, Y = (h: number) => 1204 - (h - 0.005) * px;
      c.fillStyle = "#07080a"; c.fillRect(0, 0, 1600, 1204);
      c.strokeStyle = c.fillStyle = "#2f8fd8"; c.lineWidth = 9;
      c.beginPath(); c.roundRect(X(0.07), Y(0.232), X(0.35) - X(0.07), Y(0.018) - Y(0.232), 34); c.stroke();
      c.fillStyle = "#07080a"; c.fillRect(X(0.094), Y(0.246), X(0.142) - X(0.094), 110);
      c.fillStyle = "#2f8fd8"; c.textAlign = "center"; c.textBaseline = "middle";
      fillText(c, `800 74px ${SANS}`, "TMI", X(0.118), Y(0.236)); fillText(c, `600 30px ${SANS}`, "TEMOINSA", X(0.118), Y(0.224));
      c.lineWidth = 10;
      line(c, [X(0.078), Y(0.176)], [X(0.108), Y(0.176)], [X(0.108), Y(0.156)], [X(0.126), Y(0.156)]); line(c, [X(0.084), Y(0.134)], [X(0.096), Y(0.134)], [X(0.096), Y(0.164)], [X(0.108), Y(0.164)]);
      fillText(c, "700 58px ui-monospace, Menlo, monospace", "INK", X(0.142), Y(0.149));
      c.fillStyle = "#dfe6ea"; c.fillRect(X(0.128), Y(0.212), X(0.318) - X(0.128), Y(0.163) - Y(0.212)); c.fillRect(X(0.08), Y(0.092), X(0.335) - X(0.08), Y(0.03) - Y(0.092));
      // Its keys: a block of three columns, then the rest.
      for (let r = 0; r < 2; r++) for (let k = 0; k < 15; k++) {
        const a = 0.087 + k * 0.0148 + (k > 2 ? 0.0065 : 0) + (k > 8 ? 0.0065 : 0);
        if (a > 0.322) continue;
        c.strokeStyle = "#31506b"; c.lineWidth = 3; c.strokeRect(X(a - 0.0025), Y(0.087 - r * 0.027), 0.0148 * px, 0.026 * px);
        c.fillStyle = "#2b6aa3"; c.fillRect(X(a), Y(0.076 - r * 0.027), 0.0098 * px, 0.0125 * px);
      }
    }), 0.2), [x, y, 0.0153], right.frame);
    const [lx, ly] = right.put(0.223, 0.1875);
    mesh(plate(0.178, 0.041), standard(0x4d5a1c, 0.25, 0, { emissive: 0x55661c, emissiveIntensity: 0.4 }), [lx, ly, 0.0158], right.frame);
  }

  // ── Hood, desk and what is under it ────────────────────────────────────
  const footAt = (a: number, turn: number, x: number): [number, number] => [x + a * Math.cos(turn), Math.abs(a) * Math.sin(Math.abs(turn))];
  const [lx, lz] = footAt(-0.44, LEFT_TURN, PANEL_X[0]), [rx, rz] = footAt(0.42, RIGHT_TURN, PANEL_X[1]);
  slab([[-0.62, lz - 0.012], [lx, lz + 0.0], [PANEL_X[0], 0.0], [PANEL_X[1], 0.0], [rx, rz - 0.035], [2.34, rz - 0.035], [2.34, -0.42], [-0.62, -0.42]], 0.286, 0.028, 0.011, M.hood, undefined, 0.02);
  slab([[-0.62, -0.05], [2.34, -0.05], [2.34, 0.478], [0.55, 0.475], [0.367, 0.469], [0.265, 0.43], [0.115, 0.373], [-0.087, 0.337], [-0.246, 0.387], [-0.4, 0.386], [-0.62, 0.378]],
    0, 0.05, 0.015, M.console, undefined, 0.06);
  panel([rx - 0.004, 0.262, rz - 0.06], [2.34, 0.262, rz - 0.06], [rx - 0.004, 0, rz], [2.34, 0, rz], M.panel);
  mesh(new THREE.BoxGeometry(2.96, 0.7, 0.04), M.pillar, [0.86, -0.4, -0.02]);
  mesh(new THREE.BoxGeometry(0.2, 0.7, 0.36), M.pillar, [-0.52, -0.4, 0.17]);
  mesh(new THREE.BoxGeometry(1.8, 0.7, 0.4), M.pillar, [1.45, -0.4, 0.2]);

  /** A steel plate screwed to the desk. */
  const steelPlate = (outline: Plan, corner: number, at: Plan) => {
    slab(outline, 0.0028, 0.004, 0.0009, M.steel, undefined, corner);
    const g = flat(0, 0, 0.0028);
    for (const [x, z] of at) screw(g, x, -z);
  };
  steelPlate([[-0.546, 0.115], [-0.214, 0.035], [-0.196, 0.06], [-0.209, 0.254], [-0.25, 0.285], [-0.418, 0.368], [-0.557, 0.358]], 0.02, [[-0.536, 0.128], [-0.222, 0.05], [-0.236, 0.262], [-0.42, 0.354], [-0.545, 0.348]]);
  steelPlate([[-0.178, 0.01], [0.11, 0.012], [0.101, 0.129], [-0.178, 0.115]], 0.012, [[-0.168, 0.02], [0.1, 0.022], [0.092, 0.119], [-0.168, 0.106], [-0.03, 0.02], [-0.03, 0.113]]);
  steelPlate([[0.196, 0.055], [0.498, 0.067], [0.488, 0.312], [0.189, 0.299]], 0.026, []);
  {
    const d: [number, number] = [Math.cos(RIGHT_TURN), Math.sin(RIGHT_TURN)];
    steelPlate([[0.538, 0.161], [0.585, 0.067], [0.585 + 0.3 * d[0], 0.067 + 0.3 * d[1]], [0.538 + 0.3 * d[0], 0.161 + 0.3 * d[1]]], 0.012, [[0.552, 0.157], [0.589, 0.081]]);
  }
  const domes = flat(0, 0, 0.003);
  for (const [x, z] of [[0.222, 0.27], [0.46, 0.283], [0.466, 0.092]]) mesh(new THREE.SphereGeometry(0.0075, 24, 12, 0, 7, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.55), M.chrome, [x, -z, 0], domes);

  // ── Levers and buttons ─────────────────────────────────────────────────
  /** A paddle switch, thrown forwards or back. */
  const paddle = (x: number, z: number, turn = 0, back = false) => {
    const g = flat(x, z, 0.0028, turn);
    mesh(block(0.013, 0.03, 0.002, 0.001), M.rubber, [0, 0, 0.0008], g);
    const lever = mesh(block(0.0095, 0.007, 0.03, 0.002), M.black, [0, 0, 0.014], g);
    mesh(block(0.0135, 0.012, 0.01, 0.003), M.black, [0, 0, 0.017], lever);
    lever.rotation.x = back ? 0.75 : -0.35;
  };
  for (const [i, x] of [-0.131, -0.107, -0.061, -0.017, 0.039, 0.078].entries()) paddle(x, 0.055 + i * 0.002, 0, i === 2);
  paddle(0.624, 0.146, -RIGHT_TURN); paddle(0.657, 0.163, -RIGHT_TURN);
  const buttons = flat(0, 0, 0.0028);
  mesh(disc(0.011, 0.012), M.chrome, [0.592, -0.119, 0.006], buttons);
  mesh(disc(0.016, 0.006), M.gloss, [0.712, -0.19, 0.003], buttons);

  const mushroom = (x: number, z: number, r: number, high: number, cap: THREE.Material, stem: THREE.Material) => {
    const g = flat(x, z, 0.0028);
    mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, high, 24).rotateX(Math.PI / 2), stem, [0, 0, high / 2], g);
    mesh(new THREE.LatheGeometry(([[0, 0], [0.5, 0], [0.94, 0.16], [1, 0.38], [0.88, 0.68], [0.55, 0.93], [0, 1]] as const).map(([a, b]) => new THREE.Vector2(a * r, high + b * r * 0.62)), 48).rotateX(Math.PI / 2), cap, [0, 0, 0], g);
    return g;
  };
  const stop = mushroom(-0.493, 0.288, 0.0285, 0.042, M.red, M.red);
  mesh(new THREE.CylinderGeometry(0.0135, 0.0155, 0.014, 28).rotateX(Math.PI / 2), M.rubber, [0, 0, 0.007], stop);
  const present = mushroom(-0.272, 0.237, 0.0165, 0.024, M.gloss, standard(0xb58a3c, 0.3, 0.9));
  etched(present, "HOMEM MORTO", -0.004, -0.025, 0.007);
  const sockets = flat(0, 0, 0.0028);
  mesh(new THREE.TorusGeometry(0.0145, 0.003, 12, 44), M.chrome, [-0.433, -0.195, 0.0012], sockets);
  mesh(disc(0.012, 0.0014), M.rubber, [-0.433, -0.195, 0.0007], sockets);
  mesh(new THREE.TorusGeometry(0.0095, 0.0026, 12, 40), M.chrome, [-0.38, -0.188, 0.001], sockets);
  mesh(block(0.0022, 0.013, 0.024, 0.0008), M.steel, [-0.38, -0.188, 0.012], sockets);

  // The brake lever runs in a slot, away from the Driver to release; the red stretch at the near end is emergency.
  const slot = flat(-0.23, 0.155, 0.003);
  mesh(block(0.007, 0.13, 0.0006, 0.0002), M.rubber, [0, 0, 0.0002], slot);
  mesh(plate(0.016, 0.034), M.redPaint, [-0.013, -0.052, 0.0005], slot);
  etched(slot, "MÁX. SERVIÇO", -0.034, -0.026, 0.007);
  const brake = new THREE.Group();
  brake.position.set(-0.23, -0.06, 0.15);
  root.add(brake);
  mesh(block(0.006, 0.15, 0.012, 0.002), M.black, [0, 0.085, 0], brake);
  mesh(new THREE.SphereGeometry(0.0205, 48, 32), M.gloss, [0.006, 0.172, 0], brake);

  // The controller turns on its pedestal. Its figures pass a window in the plate:
  // 0 at rest, then 1, 2, 3 and a dot, which are the four notches.
  const AXIS: Vec = [0.368, 0.003, 0.137];
  const figures = flat(0.377, 0.236, 0.0032);
  mesh(plate(0.075, 0.021), printed(painted(900, 252, (c) => {
    c.clearRect(0, 0, 900, 252);
    c.strokeStyle = c.fillStyle = "#1d1f21"; c.lineWidth = 9;
    c.beginPath(); c.roundRect(20, 20, 860, 212, 100); c.stroke();
    c.textAlign = "center"; c.textBaseline = "middle";
    ["•", "3", "2", "1", "0"].forEach((t, i) => fillText(c, `500 150px ${SANS}`, t, 120 + i * 165, 132));
  }), 0.02, true), [0, 0, 0], figures);
  mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.003, 64), M.rubber, [AXIS[0], 0.0035, AXIS[2]]);
  const controller = new THREE.Group();
  controller.position.set(...AXIS);
  root.add(controller);
  {
    // A cone with its top cut on a slant, where the alloy head is bolted on.
    const cone = new THREE.CylinderGeometry(0.043, 0.056, 0.088, 72, 12).translate(0, 0.044, 0), p = cone.getAttribute("position");
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - 0.16 * (0.5 + p.getZ(i) / 0.11)));
    cone.computeVertexNormals();
    mesh(cone, M.black, [0, 0, 0], controller);
    mesh(block(0.082, 0.032, 0.05, 0.004), M.alloy, [0.006, 0.094, -0.008], controller);
    mesh(block(0.022, 0.05, 0.046, 0.004), M.alloy, [0.04, 0.071, -0.004], controller);
    const arm = new THREE.CatmullRomCurve3(([[0.046, 0.096, -0.006], [0.075, 0.098, 0.002], [0.105, 0.097, 0.018], [0.128, 0.096, 0.032]] as Vec[]).map(v));
    mesh(new THREE.TubeGeometry(arm, 40, 0.0062, 16), M.chrome, [0, 0, 0], controller);
    mesh(new THREE.SphereGeometry(0.0295, 56, 40), M.gloss, [0.144, 0.096, 0.04], controller);
    mesh(disc(0.004, 0.002), M.chrome, [-0.012, 0.045, 0.0515], controller);
  }
  const reverser = flat(0.255, 0.117, 0.003);
  mesh(new THREE.LatheGeometry(([[0.021, 0], [0.036, 0], [0.036, 0.013], [0.031, 0.018], [0.024, 0.018], [0.021, 0.013], [0.021, 0]] as const).map(([a, b]) => new THREE.Vector2(a, b)), 64).rotateX(Math.PI / 2), M.chrome, [0, 0, 0], reverser);
  mesh(disc(0.021, 0.006), M.rubber, [0, 0, 0.003], reverser);
  const key = mesh(block(0.128, 0.022, 0.003, 0.001), M.chrome, [-0.088, 0.004, 0.024], reverser);
  key.rotation.y = 0.05;
  mesh(block(0.128, 0.002, 0.009, 0.0008), M.chrome, [0, -0.011, -0.004], key);

  // Keys left on the desk, the telephone in its cradle, and the reading lamp.
  for (const [x, z, r] of [[0.545, 0.05, 0.011], [0.56, 0.044, 0.0125]]) mesh(new THREE.TorusGeometry(r, 0.0009, 8, 40).rotateX(Math.PI / 2 - 0.5), M.chrome, [x, 0.012, z]);
  bar([0.55, 0.006, 0.055], [0.596, 0.006, 0.058], 0.009, 0.0022, M.steel, 0.0008);
  const phone = new THREE.Group();
  phone.position.set(0.512, 0.25, 0.035);
  phone.rotation.set(-0.12, 0.12, 0.02);
  root.add(phone);
  mesh(block(0.062, 0.09, 0.03, 0.01), M.black, [0.006, 0.03, -0.018], phone);
  mesh(block(0.047, 0.19, 0.024, 0.011), standard(0x25282c, 0.5), [0, 0, 0.004], phone);
  mesh(plate(0.032, 0.03), standard(0x4e5a4c, 0.2), [0, 0.045, 0.0165], phone);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) mesh(block(0.0085, 0.0045, 0.003, 0.0014), M.trim, [-0.012 + c * 0.012, -0.005 - r * 0.0125, 0.0165], phone);
  {
    const loop = new THREE.CatmullRomCurve3(([[0.508, 0.155, 0.045], [0.505, 0.09, 0.045], [0.508, 0.035, 0.05], [0.522, 0.018, 0.052], [0.535, 0.04, 0.05], [0.533, 0.1, 0.04], [0.524, 0.135, 0.03]] as Vec[]).map(v));
    const turns = 34, pts: THREE.Vector3[] = [], { tangents, normals, binormals } = loop.computeFrenetFrames(turns * 10);
    for (let i = 0; i <= turns * 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      pts.push(loop.getPointAt(i / (turns * 10)).addScaledVector(normals[i], Math.cos(a) * 0.0068).addScaledVector(binormals[i], Math.sin(a) * 0.0068));
    }
    void tangents;
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 12, 0.0017, 6), M.rubber);
  }
  mesh(block(0.075, 0.004, 0.04, 0.0015), M.black, [0.28, 0.288, -0.085]);
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[0.28, 0.288, -0.085], [0.27, 0.345, -0.083], [0.288, 0.39, -0.08], [0.345, 0.415, -0.08], [0.43, 0.414, -0.08], [0.515, 0.388, -0.08]] as Vec[]).map(v)), 120, 0.0068, 14), M.rubber);
  mesh(new THREE.CapsuleGeometry(0.0095, 0.03, 8, 20).rotateZ(Math.PI / 2 - 0.3), M.black, [0.535, 0.382, -0.08]);

  // ── Windscreen: three panes, wide pillars between ──────────────────────
  const GLASS_Z = -0.36, LOW = 0.06, HIGH = 0.79, SILL_Z = -0.2;
  for (const [a, b] of [[-0.52, 0.225], [0.53, 1.24], [1.545, 2.25]]) {
    for (const [p, q] of [[[a, LOW], [a, HIGH]], [[b, LOW], [b, HIGH]], [[a, HIGH], [b, HIGH]]]) bar([p[0], p[1], GLASS_Z], [q[0], q[1], GLASS_Z], 0.016, 0.02, M.rubber);
    rod([a + 0.5, 0.05, GLASS_Z - 0.06], [a + 0.3, 0.62, GLASS_Z - 0.05], 0.0035, M.rubber);
    rod([a + 0.33, 0.28, GLASS_Z - 0.045], [a + 0.27, 0.7, GLASS_Z - 0.045], 0.0028, M.rubber);
    // A roller blind, wound most of the way up.
    mesh(plate(b - a - 0.04, 0.05), M.blind, [(a + b) / 2, HIGH - 0.025, GLASS_Z + 0.05]);
    bar([a + 0.02, HIGH - 0.052, GLASS_Z + 0.05], [b - 0.02, HIGH - 0.052, GLASS_Z + 0.05], 0.012, 0.012, M.trim);
  }
  for (const [a, b] of [[0.225, 0.53], [1.24, 1.545]]) mesh(block(b - a, 0.72, 0.17, 0.025), M.pillar, [(a + b) / 2, 0.6, GLASS_Z + 0.075]);
  panel([-0.62, HIGH + 0.05, 0.1], [-0.52, HIGH + 0.02, GLASS_Z], [-0.62, 0.2, 0.1], [-0.52, 0.2, GLASS_Z], M.pillar);
  panel([2.25, HIGH + 0.02, GLASS_Z], [2.34, HIGH + 0.05, 0.1], [2.25, 0.2, GLASS_Z], [2.34, 0.2, 0.1], M.pillar);
  mesh(block(2.98, 0.16, 0.24, 0.03), M.pillar, [0.86, HIGH + 0.075, GLASS_Z + 0.06]);
  panel([-0.62, 1.12, 0.1], [2.34, 1.12, 0.1], [-0.62, HIGH + 0.1, SILL_Z], [2.34, HIGH + 0.1, SILL_Z], M.ceiling);
  mesh(new THREE.PlaneGeometry(2.96, 2).rotateX(Math.PI / 2), M.ceiling, [0.86, 1.12, 1.1]);

  // The timetable holder on the left-hand pillar.
  const holder = new THREE.Group();
  holder.position.set(-0.545, 0.385, 0.02);
  holder.rotation.set(-0.1, deg(38), 0.02, "YXZ");
  root.add(holder);
  mesh(block(0.17, 0.004, 0.04, 0.001), M.trim, [0, -0.066, 0.014], holder);
  const paper = card([0.16, 0.118], { wide: 1920, high: 1416, clear: 110 }, [0, 0, 0.001], [-0.16, -0.02, -0.34], holder);
  mesh(block(0.05, 0.022, 0.012, 0.004), M.steel, [0, 0.062, 0.004], holder);

  // ── Side walls with their windows, bulkhead and floor ──────────────────
  for (const [x, out] of [[-0.62, -1], [2.34, 1]]) {
    const wall = new THREE.Shape([[-0.42, -0.75], [1.45, -0.75], [1.45, 1.14], [-0.42, 1.14]].map(([z, y]) => new THREE.Vector2(z, y)));
    const [z0, z1, y0, y1, r] = [0.2, 0.68, 0.13, 0.84, 0.09];
    const opening = (g: number) => new THREE.Path().moveTo(z0 - g + r, y0 - g).lineTo(z1 + g - r, y0 - g).quadraticCurveTo(z1 + g, y0 - g, z1 + g, y0 - g + r).lineTo(z1 + g, y1 + g - r)
      .quadraticCurveTo(z1 + g, y1 + g, z1 + g - r, y1 + g).lineTo(z0 - g + r, y1 + g).quadraticCurveTo(z0 - g, y1 + g, z0 - g, y1 + g - r).lineTo(z0 - g, y0 - g + r).quadraticCurveTo(z0 - g, y0 - g, z0 - g + r, y0 - g);
    wall.holes.push(opening(0));
    mesh(new THREE.ExtrudeGeometry(wall, { depth: 0.05, bevelEnabled: false }).rotateY(-Math.PI / 2), M.wall, [out < 0 ? x : x + 0.05, 0, 0]);
    const surround = new THREE.Shape(opening(0.045).getPoints(10));
    surround.holes.push(opening(0));
    mesh(new THREE.ExtrudeGeometry(surround, { depth: 0.014, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 4 }).rotateY(-Math.PI / 2), M.trim, [out < 0 ? x + 0.014 : x - 0.001, 0, 0]);
  }
  mesh(new THREE.PlaneGeometry(2.96, 2).rotateY(Math.PI), M.wall, [0.86, 0.2, 1.45]);
  mesh(new THREE.PlaneGeometry(2.96, 2).rotateX(-Math.PI / 2), M.rubber, [0.86, -0.74, 0.5]);

  let brakeAt = 0, powerAt = 0;
  return {
    group: cab, card: paper,
    seat: { behind: 1.46, up: 2.54, right: -0.79 },
    update(s, dt) {
      const i = read(s);
      volts.set(i.volts); amps.set(i.amps); speedo.set(i.kmh);
      cylinder.set(i.cylinder); pipe.set(i.reservoir); pipe.set(i.pipe, 1);
      digits(i.kmh.toFixed(1));
      for (const l of lamps) l.material.emissiveIntensity = l.lit?.(s) ? 0.95 : 0.12;

      const k = 1 - Math.exp(-dt * 12), brakeTo = Math.max(0, -s.notch) / 5, powerTo = Math.max(0, s.notch) / 4;
      const moving = Math.abs(brakeTo - brakeAt) + Math.abs(powerTo - powerAt) > 0.002;
      brakeAt += (brakeTo - brakeAt) * k;
      powerAt += (powerTo - powerAt) * k;
      brake.rotation.x = -0.6 + brakeAt * 1.35;
      controller.rotation.y = -powerAt * deg(70);
      return moving;
    },
  };
};
