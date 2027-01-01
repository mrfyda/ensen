// CAB MODEL — CP CPA 4000, the driving position in 3D.
//
// MEASURED off one photograph, trainlogistic.com's "Mesa de Condução" of the series
// (T. Henriques & C. Amendoeira), and checked against a second, of 4003 (MisterMistr,
// Wikimedia Commons). The camera was solved from the desk's two identical displays with
// the ground-to-train radio's keypad, the row of white switches and four equal gated switches.
// Taking the displays' keys to stand 20 mm apart sets the scale: the screens then open to
// the 211 mm of a 10.4-inch one, and the notebook on the desk is about A4. What was solved
// from falls within a pixel of the first photo; the second agrees within 4 mm, median, and
// 7 mm at worst. It also shows what the first hides: the displays lit, the writing pad and
// the brake's slot.
//
// Left blank, because neither photo shows them clearly: the legends round the brake lever
// and the selector behind it, most of the keys' own marks, the lamp panel's pictograms,
// the thumbwheels' figures, and the lines of the right-hand display's list, drawn as bars.
//
// ESTIMATED: where the desk stands in the nose, fitted to the windscreen's edges in the
// photo (±0.05 m); the seat; the desk past the radio and at its far left; the walls
// and the bulkhead; and the levers' travel. The walls ahead line the exterior's own nose.
// Keys' tags and the seats are left out.
//
// Built in the desk's own metres: x right from the first key under the middle display, y up
// from the desktop, z towards the Driver.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-cpa-4000.ts";
import { angleOf, cabKit, grainMap, painted, printed, SANS, say, tile, wearMap } from "./cab-kit.ts";
import { displaysOn } from "./convel-displays.ts";
import { bent, CAB_PANES, END_M, fromFront, fromSide, NOSE_BACK, onNose, SCREEN } from "./cp-cpa-4000.ts";
import { fillText } from "./lettering.ts";
import { cpMark, surface } from "./shapes.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Paint, Plan, Vec } from "./cab-kit.ts";
import type { Pair } from "./shapes.ts";

type Ctx = CanvasRenderingContext2D;
const deg = THREE.MathUtils.degToRad;
const EYE: Vec = [0.13, 0.61, 0.8];
const SLOPE = deg(5.3);                                   // the whole desk leans towards the Driver
/** The desk's origin on the Unit: metres behind the tip, above the rail, right of centre. */
const DESK = { behind: 1.65, up: 2.1, right: -0.64 };

/** The three panels as solved: turn about the upright, lean back from it, and their first measured point. */
const PANELS = {
  main: { turn: 0, lean: 30.8, foot: [0, 0.0308, 0] as Vec },
  right: { turn: 39, lean: 31.7, foot: [0.468, 0.0264, 0.0514] as Vec },
  left: { turn: -40.6, lean: 34.7, foot: [-0.5791, 0.0497, 0.2906] as Vec },
};

/** The middle of the hood's rolled edge, from the left-hand end round to the far wall. */
const LIP: Vec[] = [[-0.6515, 0.012, 0.373], [-0.6575, 0.1, 0.333], [-0.6495, 0.158, 0.295], [-0.6305, 0.206, 0.232], [-0.595, 0.231, 0.158], [-0.537, 0.235, 0.054], [-0.417, 0.235, -0.04], [-0.24, 0.234, -0.09], [-0.014, 0.234, -0.119], [0.105, 0.234, -0.123], [0.222, 0.234, -0.117], [0.337, 0.234, -0.095], [0.462, 0.234, -0.056], [0.604, 0.234, 0.031], [0.718, 0.234, 0.108], [0.84, 0.234, 0.188], [0.96, 0.234, 0.268], [1.04, 0.234, 0.33], [1.12, 0.234, 0.36], [1.3, 0.234, 0.37], [1.95, 0.234, 0.37]];
/** Where a display opens on its panel. */
const OPENING: [number, number, number, number] = [-0.0148, 0.0141, 0.1963, 0.1775];

// ── Lettering, in metres with y down ─────────────────────────────────────
const GREEN = "#3fae74", WHITE = "#e8e9e4", AMBER = "#ffd27a", GLOW = "#ffc94a";
const write = (c: Ctx, text: string, x: number, y: number, h: number, align: CanvasTextAlign = "center", weight = 500) => {
  c.save();
  c.translate(x, y);
  c.scale(h / 72, h / 72);
  c.textAlign = align; c.textBaseline = "alphabetic";
  fillText(c, `${weight} 100px ${SANS}`, text, 0, 36);
  c.restore();
};
const path = (c: Ctx, ...pts: Pair[]) => { c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); };

// ── Dials ────────────────────────────────────────────────────────────────
const plain = { major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} };
const SPEED: DialFace = { ...plain, from: 0, to: 250, start: 150, sweep: 240 };
const SUPPLY: DialFace = { ...plain, from: 0, to: 12, start: 135, sweep: 270 };
const CYLINDER: DialFace = { ...plain, from: 0, to: 10, start: 135, sweep: 270 };
const tick = (c: Ctx, a: number, r0: number, r1: number, w: number, colour = WHITE) => { c.strokeStyle = colour; c.lineWidth = w; path(c, [Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1]); c.stroke(); };
/** Prepares a square canvas as a unit circle about the pivot, y down. */
const onDial = (draw: Paint): Paint => (c) => {
  const S = c.canvas.width;
  c.fillStyle = "#0d0e0f"; c.fillRect(0, 0, S, S);
  c.setTransform(S / 2, 0, 0, S / 2, S / 2, S / 2);
  c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = WHITE;
  draw(c);
};
const paintSpeed = onDial((c) => {
  for (let v = 0; v <= 250; v += 5) if (v !== 220 && v) tick(c, angleOf(SPEED, v), v % 50 ? (v % 10 ? 0.82 : 0.79) : 0.73, 0.93, v % 50 ? 0.022 : 0.045);
  for (const v of [0, 220]) tick(c, angleOf(SPEED, v), 0.74, 0.96, 0.05, "#d8372a");
  for (let v = 0; v <= 250; v += 50) { const a = angleOf(SPEED, v), r = v ? 0.61 : 0.64; say(c, String(v), Math.cos(a) * r, Math.sin(a) * r, 0.19, 700); }
  // The hourglass above the readout.
  c.lineWidth = 0.022; c.strokeStyle = WHITE;
  path(c, [-0.2, -0.13], [-0.04, -0.13], [-0.09, 0], [-0.04, 0.13], [-0.2, 0.13], [-0.15, 0]); c.closePath(); c.stroke();
  say(c, "km/h", 0.36, 0.76, 0.1, 600, SANS);
  c.fillStyle = "#2c0f0e"; c.fillRect(-0.22, 0.6, 0.44, 0.19);      // a readout for the train control, dark here
});
const airFace = (f: DialFace, major: number, numerals: number[]) => onDial((c) => {
  c.lineWidth = 0.02; c.strokeStyle = "#8d9597";
  for (let v = 0; v <= f.to; v++) tick(c, angleOf(f, v), v % major ? 0.8 : 0.66, 0.92, v % major ? 0.028 : 0.05, v % major ? "#a9b1b3" : WHITE);
  for (const v of numerals) say(c, String(v), Math.cos(angleOf(f, v)) * 0.52, Math.sin(angleOf(f, v)) * 0.52, 0.19, 700);
  say(c, "bar", 0, -0.34, 0.15, 600, SANS);
});

/** The lamp panel, row by row, in the colours its unlit filters have in the photo. */
const [R, A, B, G, X] = [0xb02a2c, 0xc9791c, 0x2a57b5, 0x14613d, 0x2c4247];
const LAMPS = [[R, R, A], [R, R, A], [R, R, A], [R, B, G], [R, X, G], [R, X, G], [R, B, G]];
const LAMP_X = [-0.164, -0.1335, -0.104], LAMP_Y = (row: number) => 0.178 - row * 0.0246;

export default (P: TrainProfile): CabModel => {
  const read = createInstruments(P);
  const cab = new THREE.Group(), root = new THREE.Group(), shell = new THREE.Group();
  root.rotation.x = SLOPE;
  root.position.copy(new THREE.Vector3(...EYE).applyEuler(root.rotation).negate());
  /** Where the Driver's eye is on the Unit. */
  const seat = { behind: DESK.behind - root.position.z, up: DESK.up - root.position.y, right: DESK.right + EYE[0] };
  cab.add(root, shell);

  const grain = grainMap(), wear = wearMap(), both = { side: THREE.DoubleSide };
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const moulded = (color: number, roughness: number) => standard(color, roughness, 0, { bumpMap: tile(grain, 7), bumpScale: 0.12, roughnessMap: tile(wear, 1.7), ...both });
  const own = (color: number, glow: number, roughness = 0.45) => standard(color, roughness, 0, { emissive: color, emissiveIntensity: glow });
  const M = {
    desk: moulded(0x55585d, 0.5), hood: moulded(0x4a4c51, 0.52), panel: moulded(0x222327, 0.85), deck: moulded(0xb9bcbb, 0.75), under: moulded(0x2b2d30, 0.85), floor: moulded(0x3a3c3f, 0.9),
    plate: standard(0x14161a, 0.72, 0, { roughnessMap: tile(wear, 2.4), ...both }),
    device: standard(0x3e4458, 0.6, 0, { roughnessMap: tile(wear, 4) }), control: standard(0x5a6485, 0.6, 0, { roughnessMap: tile(wear, 4) }),
    black: standard(0x0d0e10, 0.45, 0, both), rubber: standard(0x08090a, 0.92, 0, both), gloss: standard(0x060608, 0.13, 0.1, { roughnessMap: tile(wear, 9) }), ball: standard(0x1a191c, 0.24, 0.05),
    satin: standard(0x0b0b0c, 0.36, 0.1), brush: standard(0x33363b, 0.8),
    steel: standard(0xb9babb, 0.38, 0.55, { roughnessMap: tile(wear, 2.3) }), chrome: standard(0xd9dbdc, 0.16, 1), tray: standard(0xb5b6b2, 0.45, 0.35, { roughnessMap: tile(wear, 3) }),
    ivory: standard(0xd9d7cd, 0.42), stem: standard(0x8f8e89, 0.5), white: own(0xeeece2, 0.12, 0.45),
    whiteHand: own(0xf2f0e8, 0.3, 0.6), redHand: own(0xd1261f, 0.3, 0.5), yellowHand: own(0xe0aa1c, 0.4, 0.5),
    yellow: own(0xe3c34a, 0.16), redKey: own(0xcf2f33, 0.18), greenKey: own(0x1f9a56, 0.18), greenCap: standard(0x157a48, 0.3), lens: standard(0x0f6a4a, 0.2),
    trim: moulded(0xc3c5c0, 0.7), bulkhead: moulded(0x9ea2a2, 0.75),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
  };
  const { v, mesh, block, plate, disc, bar, turned, slab, flat, screw, card } = cabKit(root, M, { deskY: 0 });
  const outline = (pts: Pair[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const lathe = (pts: Pair[], n = 48) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), n);

  /** Printing on a surface: a see-through sheet with its corners in metres, y up. */
  function sheet(parent: THREE.Object3D, [x0, y0, x1, y1]: [number, number, number, number], paint: Paint, z = 0.0006, glow = 0.14, perMetre = 5000) {
    const map = painted(Math.round((x1 - x0) * perMetre), Math.round((y1 - y0) * perMetre), (c) => {
      c.setTransform(perMetre, 0, 0, perMetre, -x0 * perMetre, y1 * perMetre);
      c.lineJoin = c.lineCap = "round"; c.fillStyle = c.strokeStyle = GREEN; c.lineWidth = 0.001;
      paint(c);
    });
    return mesh(plate(x1 - x0, y1 - y0), printed(map, glow, true), [(x0 + x1) / 2, (y0 + y1) / 2, z], parent);
  }
  /** A panel's own frame: x along it, y up its slope, z out of it. */
  function panelFrame({ turn, lean, foot }: (typeof PANELS)["main"], pts: Pair[], withDisplay = true) {
    const [a, l] = [deg(turn), deg(lean)], x = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), y = new THREE.Vector3(Math.sin(a) * Math.sin(l), Math.cos(l), -Math.cos(a) * Math.sin(l)), g = new THREE.Group();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
    g.position.set(...foot);
    root.add(g);
    const face = outline(pts), [x0, y0, x1, y1] = OPENING;
    if (withDisplay) face.holes.push(new THREE.Path([[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([a_, b]) => new THREE.Vector2(a_, b))));
    mesh(new THREE.ShapeGeometry(face), M.panel, [0, 0, -0.003], g);
    return g;
  }
  const main = panelFrame(PANELS.main, [[-0.2095, -0.034], [0.4215, -0.034], [0.4675, 0.24], [-0.2735, 0.24]]);
  const right = panelFrame(PANELS.right, [[-0.0685, -0.03], [0.62, -0.03], [0.62, 0.24], [-0.115, 0.24]]);
  // The left-hand one is as wide as the hood round it.
  const [upLeft, alongLeft] = [deg(PANELS.left.lean), deg(PANELS.left.turn)], rounded = LIP.slice(0, 7).map(([x, y, z]): Pair => {
    const [a, b, c] = [x - PANELS.left.foot[0], y - PANELS.left.foot[1], z - PANELS.left.foot[2]];
    return [a * Math.cos(alongLeft) + c * Math.sin(alongLeft), (a * Math.sin(alongLeft) - c * Math.cos(alongLeft)) * Math.sin(upLeft) + b * Math.cos(upLeft)];
  });
  const left = panelFrame(PANELS.left, [[0.476, -0.056], [0.517, 0.24], ...rounded.reverse(), [-0.095, -0.056]], false);

  // ── Pieces the panels share ────────────────────────────────────────────
  function round(parent: THREE.Object3D, x: number, y: number, r: number, face: number, paint: Paint, hands: { m: THREE.Material; from: number; to: number; w: number; tail?: number }[], proud = 0.0075) {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    parent.add(g);
    mesh(lathe([[r, -0.003], [r, proud * 0.5], [r * 0.975, proud * 0.9], [r * 0.93, proud], [face + 0.0012, proud * 0.7], [face, 0.0008]], 96).rotateX(Math.PI / 2), M.satin, [0, 0, 0], g);
    mesh(new THREE.CircleGeometry(face * 1.005, 72), printed(painted(1024, 1024, paint), 0.26), [0, 0, 0.0012], g);
    const turns = hands.map(({ m, from, to, w, tail = 0 }, i) => {
      const hand = new THREE.Group(), [a, b, h] = [from * face, to * face, w * face];
      hand.position.z = 0.0022 + i * 0.0006;
      mesh(new THREE.ShapeGeometry(outline([[a, -h], [b - h * 2, -h], [b, 0], [b - h * 2, h], [a, h]])), m, [0, 0, 0], hand);
      if (tail) mesh(new THREE.ShapeGeometry(outline([[0, -h * 0.9], [-tail * face, -h * 2.8], [-tail * face, h * 2.8], [0, h * 0.9]])), m, [0, 0, 0], hand);
      g.add(hand);
      return hand;
    });
    mesh(new THREE.CircleGeometry(face, 64), M.glass, [0, 0, proud * 0.75], g);
    return { group: g, set: (angle: number, i = 0) => { turns[i].rotation.z = -angle; } };
  }
  /** The switch that turns up five times over: a slotted plate edged in bright metal, its rocker in a gate. */
  function gated(parent: THREE.Object3D, x: number, y: number, across = false, thrown = 0) {
    const g = new THREE.Group(), [w, h] = [0.0375, 0.082];
    g.position.set(x, y, 0);
    if (across) g.rotation.z = -Math.PI / 2;
    parent.add(g);
    mesh(block(w, h, 0.003, 0.0008), M.steel, [0, 0, 0.0005], g);
    mesh(block(w - 0.0022, h - 0.0022, 0.003, 0.0006), M.black, [0, 0, 0.001], g);
    for (const [a, b, c, d] of [[0, 0.0185, 0.0185, 0.0014], [0, -0.0185, 0.0185, 0.0014], [0.0086, 0, 0.0014, 0.0375], [-0.0086, 0.0145, 0.0014, 0.0085], [-0.0086, -0.0145, 0.0014, 0.0085]]) mesh(block(c, d, 0.001, 0.0003), M.steel, [a, b, 0.003], g);
    const rocker = mesh(block(0.0145, 0.026, 0.011, 0.003), M.black, [0, thrown, 0.006], g);
    rocker.rotation.x = -thrown * 18;
    mesh(block(0.0145, 0.0012, 0.0016, 0.0005), M.satin, [0, 0, 0.0056], rocker);
    for (const s of [-1, 1]) screw(g, 0, s * 0.0345, 0.0025);
  }
  const cap = (parent: THREE.Object3D, x: number, y: number, m: THREE.Material, r = 0.0135, h = 0.006) => {
    mesh(lathe([[r, 0], [r, h], [r * 0.93, h * 1.1], [r * 0.8, h * 1.1], [r * 0.78, h * 0.6]]).rotateX(Math.PI / 2), M.chrome, [x, y, 0], parent);
    mesh(disc(r * 0.8, 0.002), m, [x, y, h * 0.8], parent);
  };
  /** A round knob with a bar across it to turn it by. */
  const knob = (parent: THREE.Object3D, x: number, y: number, r: number, turn: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0); g.rotation.z = turn;
    parent.add(g);
    mesh(disc(r, 0.008, r * 0.94), M.black, [0, 0, 0.004], g);
    mesh(block(r * 0.62, r * 1.95, 0.014, 0.003), M.black, [0, 0, 0.013], g);
    mesh(block(0.0012, r * 0.6, 0.0006, 0.0002), M.stem, [0, r * 0.6, 0.0202], g);
  };

  // ── The displays: the same unit twice, twenty millimetres from key to key ──
  const KEY = 0.02, TOP_KEYS = [0, 1, 2, 3, 4, 7, 8, 9];
  /** Firefox takes 11 ms to send a picture of this size, so what rises and falls is not painted: the shader fills `bars`, from corner to corner in shares of the picture. */
  function display(parent: THREE.Object3D, bars: THREE.Vector4[] = []) {
    const [x0, y0, x1, y1] = OPENING, frame = turned([[-0.0595, 0.013], [0.253, 0.013], [0.253, -0.205], [-0.0595, -0.205]], 0.002);
    frame.holes.push(new THREE.Path([[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => new THREE.Vector2(x, y))));
    mesh(new THREE.ExtrudeGeometry(frame, { depth: 0.009, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2 }), M.device, [0, 0, -0.0096], parent);
    const ring = (x: number, y: number) => {
      mesh(new THREE.TorusGeometry(0.0078, 0.0005, 6, 40), M.stem, [x, y, 0.0001], parent);
      mesh(new THREE.SphereGeometry(0.0066, 24, 10, 0, 7, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.34), M.satin, [x, y, 0], parent);
    };
    for (let i = 0; i < 10; i++) ring(i * KEY, 0);
    for (const i of TOP_KEYS) ring(i * KEY, 0.1905);
    const pill = (w: number, h: number, r: number) => turned([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], r);
    const long = pill(0.0365, 0.0165, 0.008); long.holes.push(pill(0.0353, 0.0153, 0.0075));
    mesh(new THREE.ShapeGeometry(long, 10), M.stem, [5.5 * KEY, 0.1905, 0.0004], parent);
    mesh(block(0.033, 0.013, 0.003, 0.0014), M.satin, [5.5 * KEY, 0.1905, 0.0004], parent);
    for (const y of [0.1524, 0.133, 0.1135, 0.0925, 0.0735, 0.0531]) ring(0.2114, y);
    for (const y of [0.1232, 0.083]) mesh(block(0.0062, 0.011, 0.0012, 0.0005), M.satin, [0.2114, y, 0.0002], parent);
    for (const [x, y] of [[-0.0545, 0.19], [0.2455, 0.189], [0.2458, 0.0055], [-0.054, 0.0067]]) screw(parent, x, y);
    // Of the keys' marks two are clear: an "i", and a square half filled.
    sheet(parent, [0.07, 0.18, 0.125, 0.2], (c) => {
      c.fillStyle = "#e6e9ee"; c.strokeStyle = "#cdd2da"; c.lineWidth = 0.0006;
      c.fillRect(0.0792, -0.1905, 0.0017, 0.0052); c.beginPath(); c.arc(0.08, -0.1925, 0.0011, 0, 7); c.fill();
      c.strokeRect(0.1068, -0.1928, 0.0058, 0.0046); c.fillRect(0.1068, -0.1928, 0.0029, 0.0046);
    }, 0.0029, 0.3);
    const perMetre = 7200, map = painted(Math.round((x1 - x0) * perMetre), Math.round((y1 - y0) * perMetre), () => {}), ctx = (map.image as HTMLCanvasElement).getContext("2d")!;
    const lit = new THREE.MeshBasicMaterial({ map, color: new THREE.Color().setScalar(0.85) });
    if (bars.length) lit.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { bars: { value: bars }, glow: { value: new THREE.Color(GLOW) } });
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform vec4 bars[${bars.length}]; uniform vec3 glow;`).replace("#include <map_fragment>", `#include <map_fragment>
        vec2 soft = fwidth(vMapUv);
        for (int i = 0; i < ${bars.length}; i++) {
          vec2 within = clamp((vMapUv - bars[i].xy) / soft + 0.5, 0.0, 1.0) * clamp((bars[i].zw - vMapUv) / soft + 0.5, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * glow, within.x * within.y);
        }`);
    };
    mesh(plate(x1 - x0, y1 - y0), lit, [(x0 + x1) / 2, (y0 + y1) / 2, -0.007], parent);
    mesh(plate(x1 - x0, y1 - y0), M.glass, [(x0 + x1) / 2, (y0 + y1) / 2, -0.0062], parent);
    let shown = "";
    /** Repaints when what it shows has changed. */
    return (state: string, paint: Paint) => {
      if (state === shown) return;
      shown = state;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#2b2f2a"; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.setTransform(perMetre, 0, 0, perMetre, -x0 * perMetre, y1 * perMetre);
      ctx.lineCap = "butt"; ctx.fillStyle = ctx.strokeStyle = AMBER; ctx.lineWidth = 0.00055;
      paint(ctx);
      map.needsUpdate = true;
    };
  }
  const BAR_W = 0.0078, heightOf = (k: number, low: number, high: number) => Math.max(0.0008, (high - low) * k);
  /** Bars on one scale, as both displays draw them. `at` is each bar's left edge; heights in metres up the panel. */
  function columns(c: Ctx, o: { at: number[]; to: number; low: number; high: number; steps: number; top: number; labels: [value: string, height: number][]; right: number; values?: number[]; names?: string[] }) {
    for (const x of o.at) { path(c, [x, -o.low], [x, -o.top]); c.stroke(); }
    for (let i = 0; i <= o.steps; i++) { const y = o.low + ((o.high - o.low) * i) / o.steps; path(c, [o.at[0], -y], [o.to, -y]); c.stroke(); }
    c.fillStyle = GLOW;
    o.values?.forEach((k, i) => { const h = heightOf(k, o.low, o.high); c.fillRect(o.at[i] - 0.0008, -(o.low + h), BAR_W, h); });
    c.fillStyle = AMBER;
    for (const [text, y] of o.labels) write(c, text, o.right, -y, 0.0033, "right");
    o.names?.forEach((t, i) => write(c, t, o.at[i] + 0.0014, -(o.top - 0.002), 0.0031, "left"));
  }
  const menu = (c: Ctx, lit: Pair[], cells: number[], wide: Pair, from: number, to: number) => {
    c.fillStyle = GLOW;
    for (const [a, b] of lit) c.fillRect(a, -0.0382, b - a, 0.0078);
    c.fillRect(wide[0], -0.0288, wide[1] - wide[0], 0.0152);
    c.strokeRect(from, -0.0382, to - from, 0.0078); path(c, [from, -0.0282], [to, -0.0282], [to, -0.0136]); c.stroke();
    for (const x of cells) { path(c, [x, -0.0382], [x, -0.0304]); c.stroke(); }
  };
  /** Of each bar of the middle display its left edge, and the foot and the top of its scale: traction, braking, two voltages and two currents. */
  const EFFORTS = [0.0482, 0.1152] as const, LINE = [0.0477, 0.1285] as const, BARS = [[-0.008, ...EFFORTS], [0.0182, ...EFFORTS], [0.0516, ...LINE], [0.0648, ...LINE], [0.1243, ...LINE], [0.1375, ...LINE]] as const;
  const bars = BARS.map(() => new THREE.Vector4()), showMiddle = display(main, bars), showRight = display(right);
  const rise = (...to: number[]) => BARS.forEach(([at, low, high], i) => {
    const [x0, y0, x1, y1] = OPENING, left = (at - 0.0008 - x0) / (x1 - x0);
    bars[i].set(left, (low - y0) / (y1 - y0), left + BAR_W / (x1 - x0), (low + heightOf(to[i], low, high) - y0) / (y1 - y0));
  });
  const paintMiddle: Paint = (c) => {
    write(c, "Ecrã Principal do Display do Centro", 0.035, -0.1722, 0.0033, "left");
    path(c, [-0.0125, -0.1692], [0.191, -0.1692]); c.stroke();
    for (const x of [0.0315, 0.1505, 0.171]) { path(c, [x, -0.1692], [x, -0.1755]); c.stroke(); }
    for (const [x, word] of [[-0.0078, "Tracção"], [0.0192, "Frenagem"]] as const) { write(c, "Esforço", x, -0.1492, 0.0032, "left"); write(c, word, x, -0.1442, 0.0032, "left"); }
    const percent = [100, 80, 60, 40, 20, 0].map((p): [string, number] => [`${p}%`, 0.0482 + (0.067 * p) / 100]);
    for (const [x, right_] of [[-0.008, 0.0165], [0.0182, 0.043]]) columns(c, { at: [x], to: x + 0.0133, low: EFFORTS[0], high: EFFORTS[1], steps: 10, top: 0.1152, labels: percent, right: right_ });
    for (const [x, title, names, unit, step] of [[0.0516, "Tensão da Catenária", ["U1", "U2"], "kV", 5], [0.1243, "Corrente da Catenária", ["I1", "I2"], "A", 25]] as const) {
      write(c, title, x + 0.002, -0.1492, 0.0033, "left"); write(c, "Comboio 1", x + 0.001, -0.1402, 0.0033, "left");
      columns(c, { at: [x, x + 0.0132], to: x + 0.0262, low: LINE[0], high: LINE[1], steps: 6, top: 0.137, labels: [0, 1, 2, 3, 4, 5, 6].map((i): [string, number] => [`${i * step} ${unit}`, 0.0477 + (0.0808 * i) / 6]), right: x + 0.041, names: [...names] });
    }
    menu(c, [[-0.0085, 0.0122], [0.0698, 0.0909]], [0.0313, 0.0509, 0.0698, 0.11, 0.1297], [-0.0085, 0.1105], -0.0085, 0.1895);
    for (const x of [0.1297, 0.1493, 0.1693]) { path(c, [x, -0.0282], [x, -0.0136]); c.stroke(); }
  };
  const paintRight = (battery: number): Paint => (c) => {
    path(c, [-0.0125, -0.171], [0.191, -0.171]); c.stroke();
    // A list whose lines are too blurred to read, with the states of what it lists.
    c.fillStyle = "#9d9b86";
    for (const [y, w] of [[0.1625, 0.03], [0.1565, 0.022], [0.15, 0.027], [0.135, 0.0245], [0.1245, 0.0285], [0.1185, 0.031], [0.104, 0.0195], [0.098, 0.0185], [0.0815, 0.0185], [0.0755, 0.018], [0.068, 0.0215], [0.0625, 0.014], [0.0545, 0.03], [0.0495, 0.014]]) c.fillRect(-0.0065, -y - 0.0009, w, 0.0018);
    c.fillStyle = "#f0cb93"; c.strokeStyle = "#7a4a1c"; c.lineWidth = 0.0007;
    for (const [x, y] of [[0.0452, 0.1555], [0.0438, 0.101]]) { c.beginPath(); c.roundRect(x - 0.0064, -y - 0.0064, 0.0128, 0.0128, 0.002); c.fill(); path(c, [x - 0.0034, -y - 0.0034], [x + 0.0034, -y + 0.0034]); c.stroke(); path(c, [x - 0.0034, -y + 0.0034], [x + 0.0034, -y - 0.0034]); c.stroke(); }
    c.fillStyle = "#d9d4bd";
    for (const y of [0.1345, 0.1207, 0.0797, 0.0662, 0.0525]) for (const x of [0.0388, 0.0528]) { c.beginPath(); c.roundRect(x - 0.0036, -y - 0.0036, 0.0072, 0.0072, 0.0014); c.fill(); }
    c.fillStyle = c.strokeStyle = AMBER; c.lineWidth = 0.00055;
    write(c, "Tensão da Bateria", 0.1185, -0.1645, 0.0033, "left"); write(c, "Comboio 1", 0.1175, -0.1555, 0.0033, "left");
    columns(c, { at: [0.1158, 0.1291], to: 0.1422, low: 0.0476, high: 0.1435, steps: 14, top: 0.151, labels: [140, 130, 120, 110, 100, 90, 80].map((n): [string, number] => [`${n} V`, 0.0476 + (0.0959 * (n - 70)) / 70]), right: 0.1572, values: [(battery - 70) / 70, (battery - 70) / 70], names: ["U1", "U2"] });
    menu(c, [[-0.0085, 0.0122], [0.0715, 0.0935], [0.1125, 0.1505]], [0.0313, 0.0509], [0.0715, 0.1895], -0.0085, 0.1895);
  };

  // ── Middle panel ───────────────────────────────────────────────────────
  mesh(block(0.1165, 0.198, 0.004, 0.0015), standard(0x3a3b3e, 0.5, 0.2, { roughnessMap: tile(wear, 5) }), [-0.1318, 0.1015, -0.001], main);
  mesh(block(0.0955, 0.1765, 0.003, 0.001), M.black, [-0.1335, 0.104, 0.0004], main);
  const lamps = LAMPS.map((row, r) => row.map((colour, c) => {
    const m = own(colour, 0.06, 0.3);
    mesh(block(0.0262, 0.0182, 0.004, 0.0015), m, [LAMP_X[c], LAMP_Y(r), 0.0022], main);
    return m;
  }));
  for (const [x, y] of [[-0.186, 0.197], [-0.0765, 0.197], [-0.1865, 0.1015], [-0.0767, 0.1015], [-0.1865, 0.006], [-0.0767, 0.006]]) screw(main, x, y, 0.001);
  const speedo = round(main, 0.3335, 0.1425, 0.0665, 0.0555, paintSpeed, [{ m: M.yellowHand, from: 0.18, to: 0.8, w: 0.042 }], 0.01);
  mesh(disc(0.0045, 0.003), M.satin, [0.0022, 0, 0.0035], speedo.group);
  gated(main, 0.3037, 0.0015, true, 0.003); gated(main, 0.3702, 0.0265);
  sheet(main, [0.27, -0.008, 0.41, 0.065], (c) => {
    // One car, with arrows either way; one car; and a car half filled.
    c.strokeRect(0.2995, -0.0562, 0.0087, 0.0155);
    path(c, [0.282, -0.0322], [0.3265, -0.0322]); c.stroke(); c.beginPath(); c.arc(0.3041, -0.0322, 0.0024, 0, 7); c.stroke();
    for (const s of [-1, 1]) { path(c, [0.3041 + s * 0.0235, -0.0322], [0.3041 + s * 0.0155, -0.0349], [0.3041 + s * 0.0155, -0.0295]); c.fill(); }
    c.strokeRect(0.3942, -0.0578, 0.0085, 0.0147); c.strokeRect(0.3942, -0.0109, 0.0085, 0.0142); c.fillRect(0.3942, -0.0109, 0.0085, 0.0068);
  }, -0.0022, 0.12);
  // A small bright peg stands out of the panel by the crease.
  mesh(disc(0.0088, 0.006), M.chrome, [0.4475, 0.1295, 0], main); mesh(new THREE.CylinderGeometry(0.0034, 0.0042, 0.024, 16).rotateX(Math.PI / 2), M.chrome, [0.4455, 0.1295, 0.013], main); mesh(new THREE.SphereGeometry(0.0055, 22, 14), M.chrome, [0.444, 0.1295, 0.028], main);
  for (const [x, y] of [[0.099, 0.2085], [0.395, 0.045]]) screw(main, x, y, -0.003);

  // ── The tray of switches along its foot ────────────────────────────────
  const tray = new THREE.Group();
  tray.position.set(0, 0, 0.045);
  main.add(tray);
  {
    const x = (at: number) => at * 0.9886 + 0.0095, y = -0.047;       // as measured, brought forward to the tray's face
    mesh(block(0.577, 0.033, 0.05, 0.0015), M.tray, [0.1125, y, -0.025], tray);
    mesh(block(0.6, 0.006, 0.052, 0.002), M.black, [0.1105, -0.0285, -0.025], tray);
    const inset = (a: number, b: number, low: number, high: number, m: THREE.Material = M.black, z = 0.0004) => mesh(block(b - a, high - low, 0.002, 0.0006), m, [(a + b) / 2, (low + high) / 2, z], tray);
    for (const [a, b] of [[-0.168, -0.1505], [0.0135, 0.0295], [0.039, 0.0555], [0.168, 0.184]]) { inset(x(a), x(b), -0.0585, -0.0325); mesh(block(0.0125, 0.011, 0.007, 0.002), M.satin, [(x(a) + x(b)) / 2, -0.0405, 0.002], tray).rotation.x = -0.3; }
    inset(x(-0.1345), x(-0.1055), -0.056, -0.0365); inset(x(-0.0312), x(0.0048), -0.0565, -0.0365);
    for (const a of [-0.0855, -0.067, -0.0497]) { mesh(disc(0.0038, 0.002), M.chrome, [x(a), -0.0463, 0.001], tray); mesh(disc(0.0021, 0.0022), M.rubber, [x(a), -0.0463, 0.0012], tray); }
    inset(x(0.066), x(0.0812), -0.0585, -0.0397); mesh(block(0.01, 0.003, 0.011, 0.001), M.black, [x(0.066), -0.054, 0.005], tray);
    inset(x(0.0915), x(0.1075), -0.0585, -0.0403); mesh(block(0.0125, 0.0135, 0.007, 0.0015), own(0xb52a26, 0.15), [x(0.0995), -0.0493, 0.003], tray);
    for (const a of [0.1222, 0.1475]) { mesh(disc(0.0135, 0.004), M.black, [x(a), -0.0495, 0.002], tray); mesh(disc(0.0098, 0.014, 0.0085), M.satin, [x(a), -0.0495, 0.009], tray); }
    mesh(block(0.011, 0.006, 0.003, 0.001), own(0xd0241f, 0.9), [x(0.176), -0.0365, 0.0045], tray);
    inset(x(0.195), x(0.3705), -0.0605, -0.0345, M.steel); inset(x(0.197), x(0.369), -0.0587, -0.0363, M.black, 0.0012);
    for (let i = 0; i < 13; i++) mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.0112, 20).rotateZ(Math.PI / 2), M.satin, [x(0.2045) + i * 0.0131, -0.0475, -0.0055], tray);
    for (const [a, b] of [[0.1935, -0.0325], [0.1935, -0.062], [0.372, -0.0325], [0.372, -0.062]]) screw(tray, x(a), b, 0.001);
    mesh(disc(0.0052, 0.0025), M.steel, [x(0.3845), -0.047, 0.001], tray);
  }

  // ── Right-hand panel: the second display and the ground-to-train radio ─
  mesh(block(0.199, 0.189, 0.006, 0.0015), M.control, [0.3643, 0.0863, -0.0015], right);
  sheet(right, [0.2648, -0.0082, 0.4638, 0.1808], (c) => {
    c.strokeStyle = c.fillStyle = "#1b1f2b"; c.lineWidth = 0.0009;
    c.beginPath(); c.roundRect(0.2825, -0.1758, 0.1635, 0.0418, 0.004); c.stroke(); c.beginPath(); c.roundRect(0.2825, -0.0985, 0.1635, 0.1025, 0.004); c.stroke();
  }, 0.0018, 0.03);
  {
    const mark = painted(256, 160, (c) => { c.scale(256, 256); cpMark(c, 0.5, 0.31, 0.9); });
    mesh(plate(0.0205, 0.0128), new THREE.MeshStandardMaterial({ map: mark, color: 0x141824, transparent: true, roughness: 0.6 }), [0.411, 0.1225, 0.002], right);
    // The simulator does not model the radio, so its displays are dark.
    mesh(block(0.0355, 0.0245, 0.011, 0.002), M.black, [0.2952, 0.156, 0.002], right); mesh(plate(0.02, 0.0135), own(0x4a100f, 0.5, 0.25), [0.2925, 0.154, 0.0078], right);
    mesh(block(0.0672, 0.022, 0.002, 0.0008), M.black, [0.3365, 0.1148, 0.0014], right); mesh(plate(0.0645, 0.0193), own(0x1f6a5e, 0.35, 0.2), [0.3365, 0.1148, 0.0026], right);
    for (let i = 0; i < 11; i++) mesh(block(0.0058, 0.004, 0.0012, 0.0004), M.stem, [0.3055 + i * 0.0116, 0.0925, 0.0018], right);
    const key = (x: number, y: number, m: THREE.Material, legend?: string | Paint) => {
      mesh(block(0.0142, 0.0142, 0.003, 0.0016), m, [x, y, 0.0022], right);
      if (!legend) return;
      mesh(plate(0.012, 0.012), printed(painted(96, 96, (c) => { c.setTransform(96, 0, 0, 96, 48, 48); c.fillStyle = "#3a2c0c"; c.textAlign = "center"; c.textBaseline = "middle"; if (typeof legend === "string") say(c, legend, 0, 0.04, 0.62, 700, SANS); else legend(c); }), 0.08, true), [x, y, 0.0039], right);
    };
    const triangle = (s: number): Paint => (c) => { path(c, [0, -0.3 * s], [0.3, 0.22 * s], [-0.3, 0.22 * s]); c.fill(); };
    key(0.3487, 0.165, M.greenKey); for (const x of [0.3305, 0.35, 0.3695]) key(x, 0.1455, M.yellow);
    key(0.396, 0.1652, M.yellow, triangle(1)); key(0.396, 0.1457, M.yellow, triangle(-1));
    key(0.3012, 0.0745, M.yellow);
    [0.3012, 0.3203, 0.3392, 0.3585].forEach((x, i) => { key(x, 0.055, i < 3 ? M.redKey : M.yellow); key(x, 0.0352, M.yellow); key(x, 0.0158, M.yellow); });
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", ""].forEach((t, i) => key([0.3885, 0.4075, 0.4272][i % 3], [0.0745, 0.0552, 0.0355, 0.0158][Math.floor(i / 3)], M.yellow, t));
    for (const [x, y] of [[0.2662, 0.1268], [0.2662, 0.0455], [0.4595, 0.1268], [0.4602, 0.0452], [0.3073, 0.1755], [0.419, 0.1753], [0.307, -0.0032], [0.4185, -0.0032]]) screw(right, x, y, 0.0015);
    mesh(block(0.0035, 0.2, 0.004, 0.001), M.steel, [0.4675, 0.088, 0], right);
    // Two square buttons and a key switch beyond it.
    for (const [y, m] of [[0.0925, own(0x138a4e, 0.15)], [0.0655, own(0xc4261f, 0.2)]] as const) { mesh(block(0.028, 0.024, 0.004, 0.0015), M.black, [0.501, y, -0.001], right); mesh(block(0.0225, 0.0185, 0.007, 0.002), m, [0.501, y, 0.002], right); }
    mesh(lathe([[0.0185, -0.003], [0.0185, 0.006], [0.017, 0.009], [0, 0.009]]).rotateX(Math.PI / 2), M.gloss, [0.5085, 0.0185, 0], right); mesh(block(0.006, 0.033, 0.012, 0.002), M.black, [0.5085, 0.0185, 0.012], right).rotation.z = 1.25;
    sheet(right, [0.478, 0.036, 0.5, 0.054], (c) => write(c, "ON", 0.4892, -0.0452, 0.0062, "center", 600), -0.0022, 0.14);
  }

  // ── Left-hand panel: air, wipers' and heaters' switches ────────────────
  mesh(new THREE.ShapeGeometry(outline([[-0.052, 0.032], [0.178, 0.032], [0.178, 0.17], [0.082, 0.17], [0.03, 0.135], [-0.008, 0.09]])), M.black, [0, 0, -0.0015], left);
  cap(left, 0.0655, 0.1225, own(0xc9c7c2, 0.05)); cap(left, 0.1185, 0.122, M.greenCap);
  for (const [x, y, turn] of [[0.036, 0.072, 0.3], [0.093, 0.074, 0.02], [0.144, 0.074, -0.2]]) knob(left, x, y, 0.0165, turn);
  const supply = round(left, 0.26, 0.139, 0.0415, 0.0335, airFace(SUPPLY, 2, [2, 4, 6, 8, 10, 12]), [{ m: M.redHand, from: 0, to: 0.86, w: 0.028, tail: 0.3 }, { m: M.whiteHand, from: 0, to: 0.92, w: 0.028, tail: 0.32 }]);
  const cylinder = round(left, 0.393, 0.1395, 0.0415, 0.0335, airFace(CYLINDER, 2, [2, 8]), [{ m: M.whiteHand, from: 0, to: 0.92, w: 0.028, tail: 0.32 }]);
  sheet(left, [0.185, 0.03, 0.465, 0.19], (c) => {
    c.strokeRect(0.1915, -0.1815, 0.0265, 0.0145); c.strokeRect(0.436, -0.1805, 0.0165, 0.0145);
    for (const s of [-1, 1]) { path(c, [0.4443 + s * 0.0155, -0.1733], [0.4443 + s * 0.0092, -0.177], [0.4443 + s * 0.0092, -0.1696]); c.fill(); }
    // Lighting: a sun and a wedge beside its slider.
    path(c, [0.2478, -0.081], [0.2562, -0.081], [0.2532, -0.045], [0.251, -0.045]); c.fill();
    c.beginPath(); c.arc(0.2222, -0.0625, 0.0024, 0, 7); c.stroke();
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; path(c, [0.2222 + Math.cos(a) * 0.0038, -0.0625 + Math.sin(a) * 0.0038], [0.2222 + Math.cos(a) * 0.0064, -0.0625 + Math.sin(a) * 0.0064]); c.stroke(); }
  }, -0.0022, 0.14);
  mesh(block(0.005, 0.036, 0.002, 0.001), M.rubber, [0.2405, 0.062, -0.002], left); mesh(block(0.0085, 0.011, 0.009, 0.002), M.black, [0.2395, 0.068, 0.002], left);
  mesh(disc(0.0175, 0.004), M.satin, [0.333, 0.0628, -0.001], left); mesh(new THREE.SphereGeometry(0.0112, 28, 12, 0, 7, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.3), M.lens, [0.333, 0.0628, 0.001], left);
  gated(left, 0.4225, 0.0025);
  mesh(block(0.428, 0.071, 0.004, 0.0012), M.plate, [0.181, -0.0015, -0.001], left);
  for (const [x, y] of [[-0.0265, 0.0285], [0.3865, 0.025], [-0.0265, -0.0265], [0.3865, -0.03]]) screw(left, x, y, 0.001);
  for (let i = 0; i < 13; i++) {
    const key = mesh(block(0.0212, 0.031, 0.011, 0.0022), M.white, [i * 0.03, 0, 0.0045], left);
    key.rotation.x = i === 0 || i > 8 ? 0.05 : 0.16;
    mesh(block(0.0225, 0.034, 0.004, 0.001), M.black, [i * 0.03, 0, 0.0006], left);
  }
  sheet(left, [0.012, -0.036, 0.388, 0.02], (c) => {
    // The pictograms that can be made out: screen heating, washing and wiping, and the seats.
    c.lineWidth = 0.0008;
    const screenAt = (x: number, inside: () => void) => { c.save(); c.translate(x, 0.0262); path(c, [-0.0068, -0.0038], [0.0068, -0.0038], [0.0052, 0.0034], [-0.0052, 0.0034]); c.closePath(); c.stroke(); inside(); c.restore(); };
    screenAt(0.09, () => { for (const x of [-0.003, 0, 0.003]) { c.beginPath(); c.moveTo(x, 0.0024); c.quadraticCurveTo(x - 0.0014, 0.0006, x, -0.0004); c.quadraticCurveTo(x + 0.0014, -0.0014, x, -0.0028); c.stroke(); } });
    screenAt(0.15, () => { path(c, [-0.003, -0.003], [0, 0.002], [0.003, -0.003]); c.stroke(); });
    screenAt(0.18, () => { path(c, [0, 0.0034], [0.0022, -0.0024]); c.stroke(); path(c, [-0.0028, -0.0008], [0.0028, -0.0008]); c.stroke(); });
    const seatAt = (x: number, s: number) => { path(c, [x - s * 0.0034, 0.0214], [x - s * 0.0008, 0.0214], [x - s * 0.0002, 0.0274], [x + s * 0.004, 0.0274], [x + s * 0.004, 0.031], [x - s * 0.0034, 0.031]); c.fill(); };
    seatAt(0.3, 1); seatAt(0.33, -1); seatAt(0.3552, 1); seatAt(0.3648, -1);
    c.fillStyle = WHITE;
    for (const i of [1, 2, 3, 4, 6, 7, 8, 9]) { write(c, "0", i * 0.03 + 0.0145, -0.0145, 0.0026); write(c, "1", i * 0.03 + 0.0145, 0.0135, 0.0026); }
  }, 0.0014, 0.3);

  // ── The desktop ────────────────────────────────────────────────────────
  const NEAR: Pair[] = [[-0.72, 1.0], [-0.52, 0.86], [-0.4, 0.735], [-0.272, 0.612], [-0.158, 0.532], [-0.031, 0.489], [0.06, 0.481], [0.158, 0.484], [0.318, 0.508], [0.476, 0.565], [0.604, 0.609], [0.68, 0.636], [0.82, 0.69], [0.98, 0.76]];
  {
    // Its near edge is a rounded section swept along that line, with the flat top behind it.
    const line = new THREE.CatmullRomCurve3(NEAR.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal"), N = 120, ROUND = 0.03, THICK = 0.062;
    const at = (k: number, inward: number): Pair => { const q = line.getPointAt(k), t = line.getTangentAt(k); return [q.x + t.z * inward, q.z - t.x * inward]; };
    mesh(surface(15, N + 1, (r, c) => {
      const a = (r / 14) * Math.PI, [x, z] = at(c / N, ROUND * (1 - Math.sin(a) ** 0.8));
      return [x, (THICK / 2) * (Math.cos(a) - 1), z, x, z + r * 0.006];
    }, true), M.desk);
    const inner = Array.from({ length: N + 1 }, (_, c) => at(c / N, ROUND)), back: Pair[] = [[1.0, -0.2], [-0.72, -0.2]];
    for (const y of [0, -THICK]) mesh(new THREE.ShapeGeometry(outline([...inner, ...back].map(([x, z]) => [x, -z]))).rotateX(-Math.PI / 2), M.desk, [0, y, 0]);
  }
  const thin = (pts: Plan, m: THREE.Material, corner: number, top = 0.0022) => slab(pts, top, top + 0.003, 0.0008, m, undefined, corner);
  thin([[-0.124, 0.1455], [-0.129, 0.414], [-0.138, 0.421], [-0.2, 0.446], [-0.315, 0.517], [-0.359, 0.557], [-0.43, 0.63], [-0.5, 0.71], [-0.7, 0.71], [-0.7, 0.47], [-0.594, 0.383], [-0.491, 0.291], [-0.378, 0.204], [-0.302, 0.1455]], M.plate, 0.008);
  thin([[0.3135, 0.1505], [0.52, 0.1505], [0.57, 0.186], [0.65, 0.244], [0.745, 0.315], [0.8, 0.356], [0.7065, 0.5745], [0.6, 0.538], [0.501, 0.499], [0.4, 0.4545], [0.3115, 0.4215]], M.plate, 0.008);
  const top = flat(0, 0, 0.0023);
  for (const [x, z] of [[0.3245, 0.157], [0.32, 0.4145], [0.5165, 0.156], [0.703, 0.565], [-0.1325, 0.4115], [-0.1325, 0.1545]]) screw(top, x, -z);
  {
    // The writing pad: a shallow tray let into the desk, bowed towards the Driver.
    const edge = new THREE.CatmullRomCurve3(([[-0.0845, 0.2], [-0.0855, 0.37], [-0.079, 0.392], [-0.05, 0.391], [0.08, 0.383], [0.17, 0.389], [0.246, 0.403], [0.2685, 0.398], [0.2745, 0.376], [0.2765, 0.24], [0.2735, 0.112]] as Pair[]).map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
    mesh(new THREE.TubeGeometry(edge, 160, 0.0042, 8).scale(1, 0.16, 1), M.hood, [0, 0.0004, 0]);
    mesh(new THREE.TubeGeometry(edge, 160, 0.0018, 8).scale(1, 0.3, 1), M.desk, [0.0032, 0.0005, 0.0032]);
    // Its spring clip.
    const clip = flat(0.093, 0.171, 0.001);
    mesh(new THREE.ExtrudeGeometry(outline([[-0.0705, -0.018], [0.0705, -0.018], [0.0705, -0.004], [0.066, 0.002], [0.024, 0.008], [0.02, 0.05], [0.012, 0.064], [-0.012, 0.064], [-0.02, 0.05], [-0.024, 0.008], [-0.066, 0.002], [-0.0705, -0.004]]), { depth: 0.0012, bevelEnabled: false }), M.steel, [0, 0, 0.008], clip).rotation.x = 0.1;
    mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.141, 20).rotateZ(Math.PI / 2), M.steel, [0, -0.0175, 0.0068], clip);
    mesh(disc(0.0062, 0.0004), M.under, [0, 0.0535, 0.0152], clip);
  }
  const paper = card([0.297, 0.21], { wide: 1920, high: 1358, clear: 165 }, [0, 0, 0.0014], [-0.037, -0.05, -0.39], flat(0.093, 0.274));
  sheet(top, [-0.275, -0.345, -0.195, -0.265], (c) => { path(c, [-0.2065, 0.2735], [-0.2035, 0.2735], [-0.2005, 0.3375], [-0.2135, 0.3375]); c.fill(); }, 0.0004, 0.14);
  sheet(top, [0.32, -0.47, 0.76, -0.19], (c) => {
    write(c, "TRACÇÃO", 0.3445, 0.2045, 0.0052, "center", 600);
    write(c, "VEL.", 0.4875, 0.3265, 0.0052, "left", 600); write(c, "IMPOSTA", 0.4875, 0.3345, 0.0052, "left", 600);
    write(c, "AF", 0.6555, 0.3435, 0.0062, "center", 600); write(c, "N", 0.6515, 0.3595, 0.0062, "center", 600); write(c, "AT", 0.6545, 0.3765, 0.0062, "center", 600); write(c, "I", 0.664, 0.3045, 0.0062, "center", 600);
    // A headlamp, and a loudspeaker crossed out.
    path(c, [0.552, 0.3075], [0.552, 0.3185], [0.562, 0.3185], [0.5695, 0.313], [0.562, 0.3075]); c.fill();
    c.lineWidth = 0.0008; path(c, [0.709, 0.402], [0.7205, 0.4015], [0.7195, 0.4055], [0.721, 0.4105], [0.7085, 0.4105], [0.7105, 0.4065]); c.closePath(); c.stroke(); path(c, [0.711, 0.4035], [0.719, 0.4095]); c.stroke(); path(c, [0.719, 0.4035], [0.711, 0.4095]); c.stroke();
  }, 0.0004, 0.14, 4200);

  // ── Levers ─────────────────────────────────────────────────────────────
  // The brake: a long slot, wide in the middle where a cover slides with the stem.
  for (const [x, z, w, d] of [[-0.1645, 0.231, 0.019, 0.064], [-0.1685, 0.304, 0.034, 0.084], [-0.172, 0.381, 0.019, 0.068]]) mesh(block(w, 0.0008, d, 0.0003), M.rubber, [x, 0.0024, z]);
  bar([-0.1748, 0.0026, 0.2], [-0.1755, 0.0026, 0.262], 0.0009, 0.0009, M.steel, 0.0003); bar([-0.1822, 0.0026, 0.349], [-0.1818, 0.0026, 0.412], 0.0009, 0.0009, M.steel, 0.0003);
  const brake = new THREE.Group();
  root.add(brake);
  mesh(block(0.031, 0.0022, 0.07, 0.001), M.brush, [0, 0.004, 0.012], brake); mesh(block(0.026, 0.0035, 0.03, 0.0015), M.black, [0, 0.0055, 0], brake);
  const stick = new THREE.Group();
  brake.add(stick);
  mesh(lathe([[0.0072, 0], [0.0068, 0.06], [0.0074, 0.088], [0.0125, 0.104], [0.0172, 0.115], [0.0182, 0.125], [0.0165, 0.1335], [0.01, 0.1385], [0, 0.1395]]), M.gloss, [0, 0.004, 0], stick);

  /** A knob on a stem, swung along a curved housing about an axis below the desk. */
  function quadrant(x: number, z: number, reach: number) {
    const R_ = 0.066, sink = 0.036, half = Math.acos(sink / R_), pts: Pair[] = Array.from({ length: 25 }, (_, i) => { const a = -half + (2 * half * i) / 24; return [Math.sin(a) * R_, Math.cos(a) * R_ - sink]; });
    mesh(new THREE.ExtrudeGeometry(outline(pts), { depth: 0.024, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2 }).rotateY(-Math.PI / 2), M.ivory, [x + 0.012, 0.002, z]);
    const arm = new THREE.Group();
    arm.position.set(x, 0.002 - sink, z);
    root.add(arm);
    mesh(new THREE.CylinderGeometry(0.0085, 0.0095, reach - R_ + 0.004, 20), M.stem, [0, (reach + R_) / 2 - 0.002, 0], arm);
    mesh(new THREE.SphereGeometry(0.0218, 44, 30), M.ball, [0, reach + 0.014, 0], arm);
    return (a: number) => { arm.rotation.x = a; };
  }
  const traction = quadrant(0.3605, 0.271, 0.124), setSpeed = quadrant(0.518, 0.407, 0.124);
  sheet(top, [0.33, -0.33, 0.345, -0.3], (c) => { path(c, [0.336, 0.3025], [0.3385, 0.3025], [0.3375, 0.3235], [0.336, 0.3235]); c.fill(); }, 0.0007, 0.14);
  sheet(top, [0.482, -0.47, 0.508, -0.345], (c) => { path(c, [0.4875, 0.3525], [0.504, 0.3525], [0.504, 0.4], [0.497, 0.43], [0.4925, 0.41]); c.fill(); }, 0.0007, 0.14);
  {
    // Between them a small lever in a gate, for coupling in two steps.
    thin([[0.4175, 0.3675], [0.4555, 0.3675], [0.4555, 0.4485], [0.4175, 0.4485]], M.steel, 0.001, 0.0032); thin([[0.4185, 0.3685], [0.4535, 0.3685], [0.4535, 0.4465], [0.4185, 0.4465]], M.plate, 0.001, 0.0036);
    mesh(block(0.016, 0.0016, 0.034, 0.0006), M.rubber, [0.4395, 0.0036, 0.4255]);
    mesh(lathe([[0.0085, 0], [0.0095, 0.007], [0.0065, 0.014], [0.0062, 0.026], [0, 0.026]]), M.black, [0.4395, 0.0036, 0.4315]);
    mesh(new THREE.SphereGeometry(0.0163, 40, 28), M.ball, [0.4395, 0.043, 0.4295]);
  }
  gated(top, 0.5915, -0.2925, false, -0.004);
  {
    // The key switch, its key and tag in it.
    const at = flat(0.6445, 0.3185, 0.002);
    mesh(lathe([[0.0145, 0], [0.0145, 0.017], [0.0135, 0.0185], [0.0118, 0.0185], [0.0112, 0.012], [0, 0.012]]).rotateX(Math.PI / 2), M.chrome, [0, 0, 0], at); mesh(disc(0.0105, 0.014), M.black, [0, 0, 0.012], at);
    mesh(block(0.0024, 0.02, 0.028, 0.0008), M.chrome, [0, 0, 0.032], at); mesh(new THREE.TorusGeometry(0.0092, 0.0011, 8, 32), M.chrome, [0.002, 0.006, 0.046], at).rotation.set(1.1, 0.4, 0);
    const turn = flat(0.692, 0.3615, 0.002);
    knob(turn, 0, 0, 0.0195, 1.5);
    const push = flat(0.7475, 0.413, 0.002);
    mesh(lathe([[0.0142, 0], [0.0142, 0.02], [0.0135, 0.0215], [0.0118, 0.0215], [0.0114, 0.017]]).rotateX(Math.PI / 2), M.chrome, [0, 0, 0], push); mesh(disc(0.0117, 0.003), M.black, [0, 0, 0.0165], push);
    for (let i = 0; i < 25; i++) { const ring = i < 1 ? 0 : i < 9 ? 1 : 2, a = ring === 1 ? (i * Math.PI) / 4 : (i * Math.PI) / 8; mesh(disc(0.0011, 0.0004), M.rubber, [0.7165 + Math.cos(a) * ring * 0.0072, -0.4535 + Math.sin(a) * ring * 0.0072, 0.0004], top); }
    // A red mushroom button far left.
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 24), M.black, [-0.632, 0.008, 0.56]); mesh(new THREE.SphereGeometry(0.022, 36, 16, 0, 7, 0, Math.PI / 2).scale(1, 0.45, 1), M.redKey, [-0.632, 0.016, 0.56]);
  }
  {
    // The selector behind the brake: a broad dished knob.
    const at: Vec = [-0.292, 0.002, 0.222];
    mesh(lathe([[0.036, 0], [0.036, 0.024], [0.0335, 0.033], [0.029, 0.034], [0.024, 0.029], [0, 0.027]]), M.gloss, at); mesh(lathe([[0, 0.0275], [0.023, 0.0295]]), M.stem, at);
    mesh(block(0.011, 0.016, 0.05, 0.004), M.gloss, [at[0], 0.034, at[2]]).rotation.y = -0.7;
  }
  {
    // The telephone, lying in its cradle across the corner of the desk.
    const [a, b] = [new THREE.Vector3(0.752, 0.05, 0.575), new THREE.Vector3(0.866, 0.075, 0.425)], phone = new THREE.Group();
    phone.position.copy(a).lerp(b, 0.5);
    phone.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0)));
    root.add(phone);
    mesh(block(0.052, 0.03, 0.215, 0.012), M.satin, [0, 0.012, 0], phone); for (const z of [-0.082, 0.082]) mesh(block(0.056, 0.05, 0.052, 0.012), M.satin, [0, 0, z], phone);
    mesh(block(0.07, 0.034, 0.16, 0.006), M.black, [0.022, -0.028, 0], phone);
    const loop = new THREE.CatmullRomCurve3(([[0.745, 0.042, 0.585], [0.725, 0.034, 0.625], [0.722, 0.012, 0.672], [0.745, -0.06, 0.705], [0.8, -0.1, 0.735], [0.868, -0.06, 0.755], [0.898, 0.012, 0.735], [0.9, 0.03, 0.66], [0.888, 0.03, 0.56]] as Vec[]).map(v)), turns = 58, { normals, binormals } = loop.computeFrenetFrames(turns * 8);
    const pts = Array.from({ length: turns * 8 + 1 }, (_, i) => loop.getPointAt(i / (turns * 8)).addScaledVector(normals[i], Math.cos((i / 4) * Math.PI) * 0.0075).addScaledVector(binormals[i], Math.sin((i / 4) * Math.PI) * 0.0075));
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 10, 0.0018, 5), M.gloss);
  }

  // ── The hood: a rolled edge round the panels, and the pale deck behind it ──
  const lip = new THREE.CatmullRomCurve3(LIP.map(v), false, "centripetal");
  mesh(new THREE.TubeGeometry(lip, 220, 0.0235, 18), M.hood);
  /** From the unit's metres to the cab's. */
  const inCab = ([x, y, z]: Vec): THREE.Vector3 => new THREE.Vector3(z - seat.right, y - seat.up, END_M - x - seat.behind);
  root.updateMatrix();
  {
    // Laid from the crest of the edge down to the foot of the windscreen.
    const N = 60, start = 4 / (LIP.length - 1), foot = (k: number): THREE.Vector3 => { const z = -1.16 + 2.32 * k, [u, w] = fromFront(z, 2.19); return inCab(onNose(u, w, 0.05)); };
    mesh(surface(9, N + 1, (r, c) => {
      const k = c / N, crest = lip.getPoint(start + (1 - start) * k).add(new THREE.Vector3(0, 0.0225, -0.006)).applyMatrix4(root.matrix), f = r / 8;
      const p = crest.clone().lerp(foot(k), f);
      p.y = THREE.MathUtils.lerp(crest.y, foot(k).y, f ** 1.8);
      return [p.x, p.y, p.z, p.x, p.z];
    }), M.deck, [0, 0, 0], shell);
  }
  // Past the radio: a plain cabinet as far as the wall, and everything under the desk.
  slab([[0.99, 0.35], [1.1, 0.39], [2.0, 0.39], [2.0, 0.76], [0.98, 0.76]] as Plan, 0, 0.05, 0.02, M.desk, undefined, 0.02);
  mesh(new THREE.BoxGeometry(1.0, 0.27, 0.02), M.panel, [1.5, 0.12, 0.36]);
  mesh(new THREE.BoxGeometry(1.0, 0.85, 0.02), M.under, [1.48, -0.44, 0.7]); mesh(new THREE.BoxGeometry(0.02, 0.85, 0.5), M.under, [0.99, -0.44, 0.45]);
  mesh(new THREE.BoxGeometry(2.0, 0.85, 0.02), M.under, [0.2, -0.46, 0.2]); mesh(new THREE.BoxGeometry(0.02, 0.85, 0.6), M.under, [-0.42, -0.46, 0.45]);

  // ── The walls ahead: the nose's own lining, open where its windows are ──
  const cut = (c: Ctx, at: Parameters<typeof bent>[0], pts: Pair[]) => { c.beginPath(); for (const [u, w] of bent(at, pts)) c.lineTo(u * c.canvas.width, (1 - w) * c.canvas.height); c.closePath(); c.fill(); };
  const lining = painted(2048, 1024, (c) => {
    c.fillStyle = "#c9cbc6"; c.fillRect(0, 0, 2048, 1024);
    // The pillars' own panels, outlined.
    c.strokeStyle = "#aeb1ac"; c.lineWidth = 2;
    for (const s of [1, -1] as const) { c.beginPath(); for (const [u, w] of bent(fromSide(s), [[1.35, 2.4], [1.95, 2.92], [2.4, 3.2], [2.9, 3.3], [3.2, 3.3]])) c.lineTo(u * 2048, (1 - w) * 1024); c.stroke(); }
    c.globalCompositeOperation = "destination-out";
    cut(c, fromFront, SCREEN.glass);
    for (const s of [1, -1] as const) for (const p of CAB_PANES) cut(c, fromSide(s), p);
  });
  const INSET = 0.045;
  mesh(surface(120, 161, (r, c) => { const [u, w] = [c / 160, 0.18 + (0.82 * r) / 119]; return [...inCab(onNose(u, w, INSET)).toArray(), u, w]; }), standard(0xffffff, 0.75, 0, { map: lining, alphaTest: 0.5, ...both }), [0, 0, 0], shell);
  const seal = (at: Parameters<typeof bent>[0], pts: Pair[], r: number, inset = INSET) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bent(at, pts).map(([u, w]) => inCab(onNose(u, w, inset))), true, "centripetal"), 260, r, 8), M.rubber, [0, 0, 0], shell);
  seal(fromFront, SCREEN.glass, 0.026);
  for (const s of [1, -1] as const) for (const p of CAB_PANES) seal(fromSide(s), p, 0.016);
  {
    // Outside: wipers parked at either side, and the frame's black border seen edge on.
    const out = (y: number, z: number) => { const [u, w] = fromFront(z, y); return inCab(onNose(u, w, -0.03)); };
    for (const s of [-1, 1]) {
      const cylinderOf = (a: THREE.Vector3, b: THREE.Vector3, r: number) => { const it = mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 10), M.rubber, [0, 0, 0], shell); it.position.copy(a).lerp(b, 0.5); it.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); };
      for (const d of [0, 0.045]) cylinderOf(out(2.08, s * (0.43 - d)), out(2.595, s * (0.83 - d)), 0.0065);
      cylinderOf(out(2.24, s * 0.845), out(2.85, s * 0.835), 0.008);
    }
    // The blind, rolled up under the brow.
    const roll = [-1, 1].map((s) => { const [u, w] = fromFront(s * 0.95, 2.99); return inCab(onNose(u, w, 0.13)); });
    const it = mesh(new THREE.CylinderGeometry(0.028, 0.028, roll[0].distanceTo(roll[1]), 20), M.trim, [0, 0, 0], shell);
    it.position.copy(roll[0]).lerp(roll[1], 0.5); it.rotation.z = Math.PI / 2;
  }
  {
    // Behind the Driver: a plain bulkhead with a door, and the floor.
    const back = inCab([NOSE_BACK, 0, 0]).z, floor = 1.36 - seat.up, ceiling = 3.58 - seat.up, mid = -seat.right;
    mesh(new THREE.PlaneGeometry(2.9, ceiling - floor), M.bulkhead, [mid, (ceiling + floor) / 2, back - 0.002], shell).rotation.y = Math.PI;
    mesh(new THREE.BoxGeometry(0.72, 1.95, 0.03), M.trim, [mid, floor + 0.975, back - 0.02], shell);
    mesh(new THREE.PlaneGeometry(2.9, 2.6).rotateX(-Math.PI / 2), M.floor, [mid, floor, back - 1.3], shell);
    // The flanks below the windows' sills, as far down as the floor.
    for (const s of [-1, 1]) mesh(new THREE.PlaneGeometry(2, 1).rotateY(-s * Math.PI / 2), M.trim, [mid + s * 1.375, floor + 0.25, back - 1], shell);
  }

  // Where the levers stand: metres from the panel's foot for the brake, angles for the others.
  const RELEASED = 0.222, SERVICE: Pair = [0.279, 0.333], EMERGENCY = 0.395, IDLE = 0.75, FULL_POWER = -0.62;
  const brakeStands = (notch: number) => (notch <= -5 ? EMERGENCY : notch < 0 ? SERVICE[0] + ((SERVICE[1] - SERVICE[0]) * (-notch - 1)) / 3 : RELEASED);
  let brakeAt = RELEASED, powerAt = IDLE;
  const place = () => { brake.position.set(-0.1665 - (brakeAt - 0.2) * 0.035, 0, brakeAt); stick.rotation.x = (brakeAt - 0.3) * 0.9; traction(powerAt); };
  setSpeed(IDLE);
  place();
  showMiddle("lit", paintMiddle); showRight("", paintRight(126));
  return {
    group: cab, card: paper,
    seat,
    convel: displaysOn(tray, { main: [-0.0213, 0.0142, -0.0565, -0.0365], next: [-0.1235, -0.0948, -0.056, -0.0365], over: [-0.0396, -0.0463], glass: 0.0014, lamp: 0.0023 }),
    update(s, dt) {
      const i = read(s, dt);
      speedo.set(angleOf(SPEED, i.kmh));
      supply.set(angleOf(SUPPLY, i.pipe)); supply.set(angleOf(SUPPLY, i.reservoir), 1);
      cylinder.set(angleOf(CYLINDER, i.cylinder));
      // The display's bars move by the dot.
      const kv = Math.round(i.kilovolts * 4) / 120, amps = Math.round(i.amps) / 150;
      rise(Math.round(i.traction) / 100, Math.round(i.braking) / 100, kv, kv, amps, amps);
      showRight(String(Math.round(i.battery)), paintRight(i.battery));

      const light = (row: number, column: number, on: boolean, strength: number) => { lamps[row][column].emissiveIntensity = on ? strength : 0.06; };
      // ASSUMED: red for the brake, green for doors shut. Both were lit at a stand in both photographs, and neither sign can be read.
      light(2, 1, i.cylinder > 0.2, 2.2);
      light(3, 2, !s.doorsOpen, 1.9);

      const k = 1 - Math.exp(-dt * 12), brakeTo = brakeStands(s.notch), powerTo = IDLE + (Math.max(0, s.notch) / 4) * (FULL_POWER - IDLE);
      const moving = Math.abs(brakeTo - brakeAt) + Math.abs(powerTo - powerAt) * 0.1 > 0.0004;
      brakeAt += (brakeTo - brakeAt) * k;
      powerAt += (powerTo - powerAt) * k;
      place();
      return moving;
    },
  };
};
