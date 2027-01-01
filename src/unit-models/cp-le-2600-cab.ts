// CAB MODEL — CP LE 2600, the driving position in 3D.
//
// MEASURED off one photograph, trainlogistic.com's "Mesa de Condução" of the series
// (T. Henriques). Its camera, with one lens-distortion term, was solved from the three
// air gauges and the speedometer as circles, the plates screwed to the panel as
// rectangles, and the level desk's edges. What was not put in then agrees: the wheel,
// the rings of its drum and the book rest share one axis and one 6° tilt; the wings turn
// in 13° and 15.5° (14° on the cab's own plan drawing, same site, C. Amendoeira); and
// the gauges come out at 160 and 85 mm. The Convel panel, 603 mm long in the 2240's cab,
// sets the scale. From the photographer's place the fittings fall within 5 mm of the
// photograph; how high the levers stand is known less well, to about 10 mm.
//
// What each control is comes from the numbered legends of those cab drawings: the wheel
// works the tap changer (see the skin), its rim is the dead-man's ring, the crank at its
// right weakens the field and the small lever by it reverses. Of the two sticks at the
// left the drawing numbers the smaller one as the graduated brake; the larger is its
// "three-position switch" and stands still.
//
// ESTIMATED: the seat; the meters' pointers, which the photo does not show; everything
// past the desk's right end, the windscreens, walls and doors, placed by the drawings and
// the exterior; the round Convel display above its cut-off top. Label plates that cannot
// be read are blank, as are the thumbwheels and the wheel scale past "STOP". The drawing's
// vacuum gauge is no longer there in the photograph.
//
// Built in the desk's own metres: x right from the fold between the panel's left wing and
// its middle, y up from the desktop, z towards the Driver from the panel's foot.

import * as THREE from "three";

import { createInstruments, TAPS } from "../hud-skins/cp-le-2600.ts";
import { angleOf, cabKit, grainMap, painted, printed, SANS, say, tile, wearMap } from "./cab-kit.ts";
import { displaysOn } from "./convel-displays.ts";
import { fillText } from "./lettering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { Wheel } from "../hud-skins/cp-le-2600.ts";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Paint, Vec } from "./cab-kit.ts";

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;

const EYE: Vec = [0.08, 0.5, 0.66];
/** The desk's origin on the Unit: metres behind the coupler, above the rail, right of centre. */
const DESK = { behind: 1.5, up: 2.408, right: -0.775 };
const deg = THREE.MathUtils.degToRad;

/** The panel's three faces: turn about the upright, lean back, and the fold each starts from. */
const LEFT = { turn: 13, lean: 31.3, x: 0 }, MIDDLE = { turn: 0, lean: 32.4, x: 0 }, RIGHT = { turn: -15.5, lean: 32.8, x: 0.2158 };
/** The wheel's hub, on the axis its drum shares, tilted towards the Driver. */
const HUB: Vec = [0.08, 0.1, 0.208], TILT = deg(6.05), RIM_R = 0.1985, TUBE_R = 0.011;

const plain = { major: 1, minor: 1, numeral: 1, text: String, size: 0.135, at: 0.68, extra: () => {} };
const BIG_AIR: DialFace = { ...plain, from: 0, to: 10, start: 135, sweep: 270 };
/** Its figures are too small to read; 3 and 4 stand where a scale to 6 bar has them. */
const SMALL_AIR: DialFace = { ...plain, from: 0, to: 6, start: 135, sweep: 270, size: 0.17, at: 0.66 };
const SPEED: DialFace = { ...plain, from: 0, to: 180, start: 149, sweep: 242 };
const INK = "#ecebe4", FACE = "#2b2624";

const ray = (c: Ctx, a: number, r0: number, r1: number, w: number) => {
  c.lineWidth = w;
  c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke();
};
/** Prepares a square canvas as a unit circle about the pivot, y down. */
const onDial = (draw: Paint): Paint => (c) => {
  const S = c.canvas.width;
  c.fillStyle = FACE;
  c.fillRect(0, 0, S, S);
  c.setTransform(S / 2, 0, 0, S / 2, S / 2, S / 2);
  c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = c.strokeStyle = INK;
  draw(c);
};
const paintAir = (f: DialFace, ring: number, fine: number) => onDial((c) => {
  c.strokeStyle = "#4fc4e6"; c.lineWidth = ring;
  c.beginPath(); c.arc(0, 0, ring * 1.18, 0, 7); c.stroke();
  c.strokeStyle = INK;
  for (let i = 0; i <= f.to * fine; i++) {
    const v = i / fine, a = angleOf(f, v), whole = i % fine === 0;
    ray(c, a, whole ? 0.79 : 0.87, 0.94, whole ? 0.017 : 0.007);
    if (whole) say(c, String(v), Math.cos(a) * f.at, Math.sin(a) * f.at, f.size, 600, SANS);
  }
  say(c, "bar", 0, -0.48, 0.135, 700, SANS);
  if (fine > 5) { c.fillRect(-0.24, 0.63, 0.55, 0.18); }
});
const paintSpeed = onDial((c) => {
  c.strokeStyle = "#8b867c"; c.lineWidth = 0.085;
  c.beginPath(); c.arc(0, 0, 0.905, angleOf(SPEED, 0), angleOf(SPEED, 180)); c.stroke();
  c.strokeStyle = INK;
  for (let v = 0; v <= 180; v += 2) ray(c, angleOf(SPEED, v), v % 10 ? 0.87 : 0.84, 0.95, v % 10 ? 0.01 : 0.03);
  for (let v = 0; v <= 180; v += 20) say(c, String(v), Math.cos(angleOf(SPEED, v)) * 0.71, Math.sin(angleOf(SPEED, v)) * 0.71, 0.145, 700, SANS);
  say(c, "km/h", 0, 0.42, 0.15, 600, SANS);
  c.fillStyle = "#171412";                               // the blanked segment below the chord
  c.beginPath(); c.arc(0, 0, 1, Math.asin(0.76), Math.PI - Math.asin(0.76)); c.fill();
});

/** The five edgewise meters, left to right, as the drawing's legend and what can be read of their plates name them. */
const METERS = [
  { plate: "VOLT. LINHA", unit: "kV", top: 30, marks: [0, 5, 10, 15, 20, 25, 30], fine: 1 },
  { plate: "VOLT. BATERIA", unit: "V", top: 150, marks: [0, 50, 100, 150], fine: 10 },
  { plate: "AMP. MOTOR", unit: "kA", top: 2, marks: [0, 0.5, 1, 1.5, 2], fine: 0.1 },
  { plate: "AMP. MOTOR", unit: "kA", top: 2, marks: [0, 0.5, 1, 1.5, 2], fine: 0.1 },
  { plate: "VOLT. MOTOR", unit: "kV", top: 2.2, marks: [0, 0.5, 1, 1.5, 2], fine: 0.1 },
];
/** Each meter's face bulges towards the Driver: its arc, and where zero and full scale stand on it. */
const DRUM = { r: 0.0757, half: deg(40.3), zero: deg(-29), full: deg(29.5) };

export default (P: TrainProfile): CabModel => {
  const read = createInstruments(P);
  const cab = new THREE.Group(), root = new THREE.Group();
  root.position.set(-EYE[0], -EYE[1], -EYE[2]);
  cab.add(root);

  const grain = grainMap(), wear = wearMap();
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const coated = (color: number, roughness: number, bump = 0.12) => standard(color, roughness, 0, {
    bumpMap: tile(grain, 7), bumpScale: bump, roughnessMap: tile(wear, 1.7), side: THREE.DoubleSide,
  });
  const M = {
    panel: coated(0x313034, 0.6),
    plate: coated(0x3b393b, 0.55),
    desk: coated(0x211f1f, 0.5),
    crackle: coated(0x2a282a, 0.42, 0.9),
    black: standard(0x0e0e10, 0.42, 0, { side: THREE.DoubleSide }),
    satin: standard(0x1a191b, 0.36, 0.1, { roughnessMap: tile(wear, 5) }),
    smooth: standard(0x3f3d40, 0.5),
    hood: coated(0x1c1b1c, 0.78),
    brown: standard(0x2b2020, 0.34),
    rubber: standard(0x09090a, 0.92, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x08080a, 0.12, 0.1, { roughnessMap: tile(wear, 9) }),
    ring: standard(0xc9c7bd, 0.38, 0.45, { roughnessMap: tile(wear, 4) }),
    steel: standard(0xb4b3ae, 0.36, 0.7, { roughnessMap: tile(wear, 2.3) }),
    chrome: standard(0xdcdcd8, 0.14, 1),
    lip: standard(0xaeb4bd, 0.35, 0.6),
    brass: standard(0xa67c40, 0.36, 0.05),
    amberKnob: standard(0xb98a24, 0.3),
    wall: coated(0xcdb68c, 0.7),
    ceiling: coated(0xbfb9a8, 0.8),
    cream: coated(0xd3c9b4, 0.6),
    leather: standard(0x4a4542, 0.78, 0, { bumpMap: tile(grain, 3), bumpScale: 0.25, map: painted(1024, 1024, (c) => {
      c.fillStyle = "#e4dfdb"; c.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 520; i++) {
        const x = Math.random() * 1024, y = Math.random() * 1024, a = -1.1 + Math.random() * 0.5, l = 5 + Math.random() * 45;
        c.strokeStyle = `rgba(255,255,255,${0.1 + Math.random() * 0.4})`; c.lineWidth = 1 + Math.random();
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
      }
    }) }),
    white: standard(0xf0ede2, 0.6, 0, { emissive: 0xf0ede2, emissiveIntensity: 0.2 }),
    redHand: standard(0xd0202a, 0.6, 0, { emissive: 0xd0202a, emissiveIntensity: 0.2 }),
    orange: standard(0xe0560e, 0.45, 0, { emissive: 0xe0560e, emissiveIntensity: 0.12 }),
    red: standard(0xd2292c, 0.35),
    blue: standard(0x1a34c0, 0.25),
    paper: standard(0xe9e8e4, 0.9, 0, { side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, bar, rod, panel, turned, slab, flat, screw, card } = cabKit(root, M, { deskY: 0 });

  /** A flat outline cut from sheet `depth` thick, its face towards z. */
  const cut = (parent: THREE.Object3D, shape: THREE.Shape, m: THREE.Material, z: number, depth = 0, bevel = 0.0006) => mesh(
    depth ? new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.0001, depth - bevel), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 24 }) : new THREE.ShapeGeometry(shape, 24),
    m, [0, 0, z], parent);
  const outline = (pts: Pt[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const rounded = (x0: number, y0: number, x1: number, y1: number, r: number) => turned([[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]], r);
  /** Turned from (radius, height) pairs listed from the middle outwards, facing z. */
  const lathe = (pts: Pt[], m: THREE.Material, parent: THREE.Object3D, at: Vec = [0, 0, 0], sides = 56) =>
    mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), sides).rotateX(Math.PI / 2), m, at, parent);

  /** A yellow engraved plate with its two screws; blank where the photograph cannot be read. */
  const LABELS = new Map<string, THREE.Material>();
  const label = (parent: THREE.Object3D, x: number, y: number, w: number, h: number, lines: string[] = [], pale = false, z = 0.0008) => {
    const key = `${w} ${h} ${pale} ${lines.join("/")}`;
    let m = LABELS.get(key);
    if (!m) {
      m = printed(painted(Math.round(w * 12000), Math.round(h * 12000), (c) => {
        const [W, H] = [c.canvas.width, c.canvas.height];
        c.fillStyle = pale ? "#e6d49a" : "#d9a637"; c.fillRect(0, 0, W, H);
        c.fillStyle = "#5b4a22";
        for (const sx of [0.055, 0.945]) { c.beginPath(); c.arc(W * sx, H * 0.55, H * 0.12, 0, 7); c.fill(); }
        c.fillStyle = "#1f1808"; c.textAlign = "center"; c.textBaseline = "middle";
        lines.forEach((t, i) => fillText(c, `700 ${H * 0.34}px ${SANS}`, t, W / 2, H * (lines.length > 1 ? 0.3 + i * 0.42 : 0.7), W * 0.8));
      }), 0.1);
      LABELS.set(key, m);
    }
    mesh(block(w, h, 0.0012, 0.0003), M.brass, [x + w / 2, y + h / 2, z - 0.0002], parent);
    mesh(plate(w * 0.99, h * 0.97), m, [x + w / 2, y + h / 2, z + 0.0006], parent);
  };

  // ── The panel's three faces, with x along the fold, y up the slope, z out ─
  const face = (f: typeof LEFT) => {
    const g = new THREE.Group();
    g.position.set(f.x, 0, 0);
    g.rotation.set(-deg(f.lean), deg(f.turn), 0, "YXZ");
    root.add(g);
    return g;
  };
  const left = face(LEFT), middle = face(MIDDLE), right = face(RIGHT);
  /** Cuts round openings, so that what sits behind the sheet shows. */
  const pierced = (sheet: THREE.Shape, ...holes: [x: number, y: number, r: number][]) => { for (const [x, y, r] of holes) sheet.holes.push(new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, true)); return sheet; };
  const PIPES: Pt = [-0.267, 0.182], EQUALISING: Pt = [-0.128, 0.0885], CYLINDERS: Pt = [-0.2875, 0.0535], DIAL: Pt = [0.2095, 0.159];
  cut(left, pierced(outline([[-0.357, 0], [0.004, 0], [0.03, 0.284], [-0.357, 0.27]]), [...PIPES, 0.07], [...EQUALISING, 0.07], [...CYLINDERS, 0.036]), M.panel, -0.003, 0.003);
  cut(middle, outline([[-0.01, 0], [0.226, 0], [0.25, 0.285], [-0.03, 0.285]]), M.panel, -0.004, 0.003);
  cut(right, pierced(outline([[-0.004, 0], [0.298, 0], [0.298, 0.274], [-0.03, 0.284]]), [...DIAL, 0.0575]), M.panel, -0.003, 0.003);
  mesh(block(0.0025, 0.27, 0.05, 0.001), M.lip, [-0.3575, 0.135, -0.024], left);

  /** A round gauge, its face `deep` behind the sheet it is let into; `glass` is where the ring's inner edge stands. */
  const gauge = (g: THREE.Object3D, [x, y]: Pt, r: number, glass: number, f: DialFace, paint: Paint, hands: { m: THREE.Material; to: number; tail: number; w: number }[], ring: THREE.Material = M.ring, high = 0.012, deep = 0.008, px = 1024) => {
    const at = new THREE.Group();
    at.position.set(x, y, 0);
    g.add(at);
    lathe([[glass, high - 0.003], [glass + (r - glass) * 0.35, high], [r - 0.004, high - 0.004], [r, high * 0.35], [r, 0]], ring, at, [0, 0, 0], 96);
    lathe([[glass, -deep], [glass, high - 0.003]], M.black, at, [0, 0, 0], 96);
    mesh(new THREE.CircleGeometry(glass, 72), printed(painted(px, px, paint), 0.22), [0, 0, -deep], at);
    const arms = hands.map(({ m, to, tail, w }, i) => {
      const arm = new THREE.Group();
      arm.position.z = 0.002 - deep + i * 0.0012;
      mesh(new THREE.ShapeGeometry(outline([[-tail, -w], [to * 0.9, -w * 0.7], [to, 0], [to * 0.9, w * 0.7], [-tail, w]])), m, [0, 0, 0], arm);
      mesh(disc(w * 2.6, 0.0012), m, [0, 0, 0], arm);
      at.add(arm);
      return arm;
    });
    mesh(new THREE.CircleGeometry(glass, 48), M.glass, [0, 0, high - 0.0035], at);
    return (value: number, i = 0) => { arms[i].rotation.z = -angleOf(f, value); };
  };
  // Brake pipe in white and main reservoirs in red; equalising reservoir; brake cylinders.
  const hand = (m: THREE.Material, to: number, tail: number, w: number) => ({ m, to, tail, w });
  const pipes = gauge(left, PIPES, 0.0795, 0.066, BIG_AIR, paintAir(BIG_AIR, 0.26, 10), [hand(M.redHand, 0.054, 0.027, 0.0009), hand(M.white, 0.062, 0.027, 0.0012)]);
  const equalising = gauge(left, EQUALISING, 0.0805, 0.066, BIG_AIR, paintAir(BIG_AIR, 0.26, 10), [hand(M.white, 0.062, 0.012, 0.0012)]);
  const cylinders = gauge(left, CYLINDERS, 0.0425, 0.033, SMALL_AIR, paintAir(SMALL_AIR, 0.3, 5), [hand(M.white, 0.024, 0.008, 0.0009), hand(M.white, 0.022, 0.008, 0.0009)], M.ring, 0.009, 0.009, 512);
  label(left, -0.255, 0.0865, 0.043, 0.0145, [], true); label(left, -0.256, 0.0075, 0.085, 0.0145);

  // The board of illuminated targets: an amber mark and a red pair can be made out on it.
  cut(left, rounded(-0.166, 0.173, -0.048, 0.262, 0.002), M.panel, 0, 0.003);
  const board = rounded(-0.161, 0.188, -0.0545, 0.2515, 0.004);
  board.holes.push(new THREE.Path([[-0.15, 0.1965], [-0.15, 0.2435], [-0.064, 0.2435], [-0.064, 0.1965]].map(([x, y]) => new THREE.Vector2(x, y))));
  cut(left, board, M.black, 0.003, 0.011, 0.0012);
  mesh(plate(0.086, 0.047), standard(0x6b6863, 0.35), [-0.107, 0.22, 0.0045], left);
  /** One target: dark until its lamp burns behind it. */
  const target = (x: number, y: number, w: number, h: number, colour: string, draw: (c: Ctx) => void) => {
    const map = painted(256, Math.round((256 * h) / w), (c) => { c.strokeStyle = c.fillStyle = colour; c.lineWidth = 20; draw(c); });
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.12 });
    mesh(plate(w, h), m, [x, y, 0.0052], left);
    return m;
  };
  const amber = target(-0.116, 0.2295, 0.014, 0.0125, "#ffa64a", (c) => {
    for (const x of [30, 105]) { c.beginPath(); c.moveTo(x, 20); c.lineTo(x, 205); c.stroke(); }
    c.beginPath(); c.ellipse(200, 112, 34, 72, 0, 0, 7); c.stroke();
  });
  const flags = [-0.0925, -0.0715].map((x) => target(x, 0.208, 0.0145, 0.0095, "#ff3b52", (c) => { c.fillRect(20, 24, 216, 62); c.fillRect(104, 110, 48, 40); }));

  // ── Five edgewise meters in their housing ──────────────────────────────
  cut(middle, rounded(-0.058, 0.124, 0.1975, 0.262, 0.002), M.black, 0, 0.012, 0.001);
  const arc = (a: number, out = 0): Pt => [0.177 + Math.sin(a) * (DRUM.r + out), 0.013 + 0.018 - DRUM.r + Math.cos(a) * (DRUM.r + out)];
  const at = (m: (typeof METERS)[number], value: number) => DRUM.zero + (DRUM.full - DRUM.zero) * Math.max(-0.02, Math.min(1.04, value / m.top));
  const pointers = METERS.map((m, i) => {
    const x = -0.031 + i * 0.05, g = new THREE.Group();
    g.position.x = x;
    middle.add(g);
    label(g, -0.0195, 0.2395, 0.042, 0.0145, ["", m.plate], false, 0.0132);
    screw(g, 0, 0.231, 0.0122);
    if (i) screw(g, -0.024 + (i - 1) * 0.003, 0.1275, 0.0122);
    // The scale, on a strip bent over the drum.
    const [W, H] = [0.036, DRUM.r * DRUM.half * 2], steps = 24, pos: number[] = [], uv: number[] = [], index: number[] = [];
    for (let k = 0; k <= steps; k++) {
      const [y, z] = arc(-DRUM.half + (2 * DRUM.half * k) / steps);
      pos.push(-0.02, y, z, -0.02 + W, y, z); uv.push(0, k / steps, 1, k / steps);
      if (k) index.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k);
    }
    const strip = new THREE.BufferGeometry();
    strip.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); strip.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    strip.setIndex(index); strip.computeVertexNormals();
    mesh(strip, printed(painted(360, Math.round((360 * H) / W), (c) => {
      const U = 360 / W, Y = (a: number) => (0.5 - a / (2 * DRUM.half)) * c.canvas.height;
      c.fillStyle = "#171614"; c.fillRect(0, 0, 360, c.canvas.height);
      c.fillStyle = "#cdb58a"; c.fillRect(0.0085 * U, Y(DRUM.full), 0.0045 * U, Y(DRUM.zero) - Y(DRUM.full));
      c.fillStyle = INK; c.textAlign = "center"; c.textBaseline = "middle";
      for (let k = 0; k * m.fine <= m.top + 1e-6; k++) c.fillRect(0.0135 * U, Y(at(m, k * m.fine)) - 1.5, 0.0028 * U, 3);
      for (const n of m.marks) { c.fillRect(0.0135 * U, Y(at(m, n)) - 2.5, 0.0048 * U, 5); fillText(c, `700 ${0.0052 * U}px ${SANS}`, String(n), 0.0245 * U, Y(at(m, n))); }
      fillText(c, `700 ${0.0075 * U}px ${SANS}`, m.unit, 0.0305 * U, Y(DRUM.zero) - 0.0072 * U);
    }), 0.24), [0, 0, 0], g);
    // Cheeks either side, following the bulge.
    const cheek = new THREE.Shape();
    for (let k = 0; k <= 20; k++) { const [y, z] = arc(-DRUM.half + (2 * DRUM.half * k) / 20, 0.0075); if (k) cheek.lineTo(-z, y); else cheek.moveTo(-z, y); }
    cheek.lineTo(0, 0.229); cheek.lineTo(0, 0.125);
    for (const [cx, w] of [[-0.0275, 0.0072], [0.0163, 0.0062]]) mesh(new THREE.ExtrudeGeometry(cheek, { depth: w, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 2 }).rotateY(Math.PI / 2), M.satin, [cx, 0, 0], g);
    const needle = new THREE.Group();
    needle.position.set(0, 0.177, 0.031 - DRUM.r);
    mesh(block(0.017, 0.0011, 0.0012, 0.0003), M.orange, [0.0015, 0, DRUM.r + 0.0012], needle);
    g.add(needle);
    return (value: number) => { needle.rotation.x = -at(m, value); };
  });

  // ── The tap changer's position repeater: a drum with one small window ────
  cut(right, rounded(-0.043, 0.004, 0.1255, 0.2525, 0.002), M.plate, 0, 0.003);
  for (const [x, y] of [[-0.034, 0.244], [0.117, 0.244], [0.117, 0.0265]]) { mesh(disc(0.0048, 0.002), M.brass, [x, y, 0.004], right); mesh(block(0.0072, 0.001, 0.0006, 0.0002), M.rubber, [x, y, 0.0052], right).rotation.z = 1; }
  label(right, 0.0305, 0.2555, 0.0425, 0.0145);
  const REPEATER: Pt = [0.045, 0.1625];
  lathe([[0, 0.0165], [0.0755, 0.0165], [0.0785, 0.0145], [0.0785, 0]], M.smooth, right, [...REPEATER, 0.002], 96);
  for (let i = 0; i < 6; i++) mesh(disc(0.0022, 0.001), M.black, [REPEATER[0] + Math.sin(i * Math.PI / 3 + Math.PI / 6) * 0.0725, REPEATER[1] + Math.cos(i * Math.PI / 3 + Math.PI / 6) * 0.0725, 0.0188], right);
  const trapeze = (grow: number) => outline([[-0.0135 - grow, 0.0145 + grow], [0.0125 + grow, 0.0145 + grow], [0.018 + grow * 1.3, -0.0115 - grow], [0.006, -0.0148 - grow], [-0.008, -0.0148 - grow], [-0.0185 - grow * 1.3, -0.0115 - grow]]);
  const WINDOW: Pt = [0.0465, 0.1172], tapMap = painted(256, 224, () => {}), tapCtx = (tapMap.image as HTMLCanvasElement).getContext("2d")!;
  {
    const frame = trapeze(0.0028);
    frame.holes.push(trapeze(0));
    const it = cut(right, frame, M.black, 0.0185, 0.0026);
    it.position.set(...WINDOW, 0.0185);
    const g = new THREE.ShapeGeometry(trapeze(0)), p = g.getAttribute("position"), uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.037 + 0.5, p.getY(i) / 0.0325 + 0.5);
    mesh(g, printed(tapMap, 0.35), [...WINDOW, 0.0189], right);
    for (const [x, y] of [[0.0475, 0.1382], [0.0325, 0.1002], [0.0625, 0.1002]]) screw(right, x, y, 0.0185);
  }
  let shownTap = -1;
  /** The figure in the window, where the photograph shows its 0. */
  const showTap = (tap: number) => {
    if (tap === shownTap) return;
    shownTap = tap;
    tapCtx.fillStyle = "#d6d8ee"; tapCtx.fillRect(0, 0, 256, 224);
    tapCtx.fillStyle = "#1c1c2a"; tapCtx.textAlign = "center"; tapCtx.textBaseline = "middle";
    fillText(tapCtx, `700 84px ${SANS}`, String(tap), 150, 122);
    tapMap.needsUpdate = true;
  };

  // ── The Hasler speedometer and recorder ────────────────────────────────
  mesh(block(0.0105, 0.252, 0.004, 0.001), M.rubber, [0.1315, 0.127, 0.001], right);
  cut(right, pierced(rounded(0.1375, 0.002, 0.297, 0.2535, 0.002), [...DIAL, 0.0575]), M.panel, 0, 0.006);
  cut(right, pierced(rounded(0.1395, 0.0225, 0.286, 0.2395, 0.0015), [...DIAL, 0.0575]), M.plate, 0.006, 0.003);
  mesh(block(0.147, 0.0022, 0.0006, 0.0002), M.rubber, [0.2125, 0.0218, 0.0062], right);
  for (const x of [0.1392, 0.2875, 0.294]) mesh(block(0.0016, 0.236, 0.004, 0.0005), M.steel, [x, 0.13, 0.008], right);
  for (const [x, y] of [[0.1425, 0.0125], [0.2885, 0.0125], [0.1425, 0.2485], [0.2885, 0.2465]]) { mesh(disc(0.0055, 0.003, 0.0048), M.steel, [x, y, 0.0075], right); mesh(block(0.008, 0.0011, 0.0006, 0.0002), M.rubber, [x, y, 0.0092], right).rotation.z = x * 30; }
  const recorder = new THREE.Group();
  recorder.position.z = 0.009;
  right.add(recorder);
  const speedo = gauge(recorder, DIAL, 0.06, 0.0565, SPEED, paintSpeed, [hand(M.white, 0.047, 0.014, 0.0019)], M.steel, 0.007, 0.0065);
  for (const [x, y] of [[0.172, 0.2195], [0.249, 0.2205], [0.27, 0.2085]]) mesh(new THREE.SphereGeometry(0.0058, 24, 12), M.ring, [x, y, 0.001], recorder);
  mesh(disc(0.0092, 0.002), M.black, [0.2065, 0.233, 0.001], recorder); mesh(disc(0.0026, 0.004), M.chrome, [0.2275, 0.2355, 0.001], recorder);
  cut(recorder, rounded(0.1705, 0.0825, 0.25, 0.0985, 0.0078), M.panel, 0, 0.004, 0.001);
  mesh(block(0.006, 0.006, 0.0005, 0.0002), M.steel, [0.183, 0.0985, 0.001], recorder);
  cut(recorder, rounded(0.2513, 0.0835, 0.2698, 0.1105, 0.008), M.black, 0, 0.0025);
  mesh(new THREE.SphereGeometry(0.0055, 20, 12).scale(0.8, 1.75, 0.5), M.amberKnob, [0.2613, 0.0978, 0.0028], recorder);
  mesh(plate(0.05, 0.0245), printed(painted(600, 294, (c) => {
    c.fillStyle = "#151417"; c.fillRect(0, 0, 600, 294);
    c.fillStyle = "#d9d7cf"; c.textAlign = "center"; c.textBaseline = "middle";
    fillText(c, `600 50px ${SANS}`, "Hasler-Bern", 300, 34);
    // Its type and serial numbers are too small to read.
    c.fillStyle = "#8d8a86";
    for (const [y, x0, x1, x2, x3] of [[78, 95, 215, 330, 560], [146, 95, 290, 330, 560], [214, 95, 215, 330, 470]]) { c.fillRect(x0, y, x1 - x0, 54); c.fillRect(x2, y, x3 - x2, 54); }
  }), 0.08), [0.2163, 0.0474, 0.0006], recorder);

  // ── The hood over the panel, its bright lip, and the lamp for the timetable ─
  const lipAt = (g: THREE.Group, x: number, y: number, z = 0.012): THREE.Vector3 => { g.updateMatrixWorld(true); return root.worldToLocal(g.localToWorld(v([x, y, z]))); };
  root.updateMatrixWorld(true);
  const lip = [lipAt(left, -0.372, 0.267), lipAt(left, -0.29, 0.272), lipAt(left, -0.2, 0.2755), lipAt(left, -0.05, 0.278), lipAt(middle, 0.108, 0.279), lipAt(right, 0.08, 0.2775), lipAt(right, 0.2, 0.2755), lipAt(right, 0.31, 0.273)];
  const crest = new THREE.CatmullRomCurve3(lip, false, "catmullrom", 0.4), along = crest.getPoints(60);
  mesh(new THREE.TubeGeometry(crest, 90, 0.0028, 8), M.lip);
  {
    const sheet = (down: (p: THREE.Vector3) => Vec) => {
      const pos: number[] = [], index: number[] = [];
      along.forEach((p, i) => { pos.push(p.x, p.y, p.z, ...down(p)); if (i) index.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1); });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
      mesh(g, M.hood);
    };
    sheet((p) => [p.x, p.y - 0.012, p.z - 0.001]); sheet((p) => [p.x * 1.04, 0.236, -0.26]);
  }
  mesh(new THREE.ExtrudeGeometry(outline([[-0.066, 0.279], [-0.045, 0.263], [-0.018, 0.2535], [0.012, 0.249], [0.044, 0.2505], [0.079, 0.262], [0.11, 0.279]]), { depth: 0.022, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.005, bevelSegments: 4 }), standard(0x7b7a84, 0.4, 0.15), [0, 0.003, 0.006], middle);

  // ── Convel: panel, lamp box and round display, on a shelf over the hood ───
  const unit = new THREE.Group();
  {
    const SHELF = 0.2835, Z = -0.0865;
    mesh(block(0.62, 0.02, 0.1, 0.002), M.black, [-0.078, SHELF - 0.0105, Z - 0.05]); mesh(block(0.29, 0.024, 0.1, 0.002), M.black, [0.35, SHELF - 0.0085, Z - 0.049]);
    mesh(block(0.006, 0.075, 0.09, 0.002), M.black, [-0.392, SHELF - 0.012, Z - 0.045]);
    unit.position.set(-0.3815, SHELF, Z); unit.rotation.x = -deg(9);
    root.add(unit);
    mesh(block(0.606, 0.047, 0.03, 0.0015), M.black, [0.2945, 0.0235, -0.0155], unit); mesh(block(0.603, 0.0365, 0.004, 0.0008), M.cream, [0.2935, 0.0185, -0.0005], unit);
    const part = (x0: number, x1: number, y0: number, y1: number, m: THREE.Material, d = 0.0015) => mesh(block(x1 - x0, y1 - y0, d, 0.0006), m, [(x0 + x1) / 2, (y0 + y1) / 2, 0.0015 + d / 2], unit);
    const cap = standard(0xaeb9d2, 0.4);
    for (const [a, b] of [[0.014, 0.03], [0.199, 0.2145], [0.225, 0.2405], [0.356, 0.3705]]) { part(a, b, 0.005, 0.0335, M.black, 0.0012); part(a + 0.002, b - 0.002, 0.006, 0.0185, cap, 0.004); }
    part(0.046, 0.0768, 0.008, 0.0285, M.gloss); part(0.1525, 0.1885, 0.008, 0.0285, standard(0x55565e, 0.3));
    part(0.251, 0.267, 0.006, 0.026, M.black, 0.005); part(0.277, 0.2935, 0.006, 0.026, M.red, 0.005);
    for (const x of [0.097, 0.115, 0.133]) mesh(disc(0.0046, 0.002), M.steel, [x, 0.0185, 0.0022], unit);
    for (const x of [0.3105, 0.337]) { mesh(disc(0.0115, 0.011, 0.0108), M.black, [x, 0.0165, 0.0065], unit); mesh(block(0.0035, 0.02, 0.004, 0.001), M.black, [x, 0.0165, 0.0135], unit).rotation.z = 0.2; }
    part(0.3815, 0.5565, 0.0055, 0.0305, M.black);
    for (const [a, b] of [[0.385, 0.416], [0.4185, 0.4425], [0.445, 0.481], [0.4835, 0.531], [0.534, 0.5535]]) part(a, b, 0.0085, 0.0275, M.gloss, 0.0024);
    screw(unit, 0.5745, 0.017, 0.0015);

    const lampBox = new THREE.Group();
    lampBox.position.set(0.2175, SHELF + 0.001, Z);
    root.add(lampBox);
    mesh(block(0.1145, 0.05, 0.1, 0.0015), M.cream, [0.0573, 0.025, -0.05], lampBox); mesh(block(0.1145, 0.012, 0.1, 0.0015), standard(0x59706c, 0.6), [0.0573, 0.0555, -0.049], lampBox);
    for (const [x, lit] of [[0.0145, 0], [0.0325, 1], [0.0505, 0]]) { mesh(disc(0.0072, 0.003), M.black, [x, 0.0245, 0.001], lampBox); mesh(new THREE.SphereGeometry(0.0052, 24, 12).scale(1, 1, 0.5), lit ? standard(0x9bd81a, 0.3, 0, { emissive: 0xa6e61e, emissiveIntensity: 1.1 }) : standard(0x3a2a2c, 0.2), [x, 0.0245, 0.0024], lampBox); }
    lathe([[0, 0.0105], [0.0115, 0.0102], [0.013, 0.0085], [0.013, 0.004], [0.0148, 0.0035], [0.0148, 0]], M.red, lampBox, [0.081, 0.0325, 0]);
    mesh(plate(0.021, 0.006), new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.7, map: painted(420, 120, (c) => { c.fillStyle = "#4b4740"; c.textAlign = "center"; c.textBaseline = "middle"; fillText(c, `600 92px ${SANS}`, "CONVEL", 210, 64); }) }), [0.0215, 0.0395, 0.0004], lampBox);

    const display = new THREE.Group();
    display.position.set(0.3345, SHELF + 0.0065, Z);
    root.add(display);
    mesh(block(0.1455, 0.162, 0.12, 0.004), M.cream, [0.0728, 0.081, -0.06], display);
    lathe([[0.049, 0.004], [0.052, 0.008], [0.058, 0.0095], [0.062, 0.007], [0.063, 0]], M.gloss, display, [0.0725, 0.0855, 0], 80);
    mesh(new THREE.CircleGeometry(0.0495, 56), standard(0x26272a, 0.3), [0.0725, 0.0855, 0.0022], display);
    // Three red strokes glow on it, as in the photograph.
    mesh(plate(0.022, 0.017), new THREE.MeshBasicMaterial({ map: painted(220, 170, (c) => {
      c.fillStyle = "#160507"; c.fillRect(0, 0, 220, 170);
      c.strokeStyle = "#ff3344"; c.lineWidth = 14;
      for (const x of [42, 110, 178]) { c.beginPath(); c.moveTo(x + 8, 34); c.lineTo(x - 6, 128); c.stroke(); }
    }) }), [0.0755, 0.0465, 0.0028], display);
  }

  // ── The desk: a level top, cut away round the switch box ───────────────
  const EDGE = 0.392;
  slab([[-0.34, -0.2], [0.487, -0.2], [0.487, EDGE], [0.281, EDGE], [0.228, 0.337], [-0.09, 0.335], [-0.14, EDGE], [-0.34, EDGE]], 0, 0.012, 0.0012, M.desk, undefined, 0.0015);
  {
    const front = outline([[-0.34, -0.004], [-0.141, -0.004], [-0.0885, -0.0785], [0.2235, -0.0785], [0.28, -0.004], [0.487, -0.004], [0.487, -0.073], [0.352, -0.073], [0.345, -0.108], [0.285, -0.11], [0.24, -0.132], [-0.088, -0.132], [-0.149, -0.106], [-0.172, -0.1], [-0.18, -0.053], [-0.272, -0.052], [-0.285, -0.1], [-0.34, -0.1]]);
    cut(root, front, M.desk, EDGE - 0.006, 0.006, 0.0008);
    mesh(new THREE.BoxGeometry(0.32, 0.05, 0.02), M.black, [0.069, -0.032, 0.34]);
    // The bright bent edge round the cut-out.
    for (const [a, b] of [[[-0.141, -0.003], [-0.0885, -0.0785]], [[-0.0885, -0.0785], [0.2235, -0.0785]], [[0.2235, -0.0785], [0.28, -0.003]]] as [Pt, Pt][]) rod([...a, EDGE + 0.001], [...b, EDGE + 0.001], 0.0014, M.lip);
    panel([0.228, -0.002, 0.337], [0.281, -0.002, EDGE], [0.2235, -0.0785, EDGE + 0.004], [0.2245, -0.0785, EDGE + 0.004], M.plate);
    panel([-0.14, -0.002, EDGE], [-0.09, -0.002, 0.335], [-0.0895, -0.0785, EDGE + 0.004], [-0.0885, -0.0785, EDGE + 0.004], M.black);
  }

  // Seventeen toggles, their pictogram strip too worn to read, and the key switch.
  {
    const box = new THREE.Group();
    box.position.set(-0.0875, -0.004, 0.3485); box.rotation.x = -Math.atan2(0.0515, 0.0735);
    root.add(box);
    cut(box, rounded(0, -0.0915, 0.31, 0, 0.0015), M.plate, 0, 0.002);
    const toggle = (x: number, y: number, up: boolean) => {
      mesh(block(0.0085, 0.0245, 0.0006, 0.0002), M.rubber, [x, y, 0.0022], box);
      const tip: Vec = [0, up ? 0.0095 : -0.0135, 0.0165], stick = mesh(new THREE.CylinderGeometry(0.0031, 0.0022, Math.hypot(tip[1], tip[2]), 12), M.steel, [x, y + tip[1] / 2, tip[2] / 2], box);
      stick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v(tip).normalize());
      mesh(new THREE.SphereGeometry(0.0034, 14, 10), M.chrome, [x, y + tip[1], tip[2]], box);
    };
    for (let i = 0; i < 9; i++) toggle(0.0265 + i * 0.02155, -0.0185, i === 0 || i === 2);
    for (let i = 0; i < 8; i++) toggle(0.0275 + i * 0.02155, -0.072, false);
    mesh(block(0.011, 0.026, 0.002, 0.0006), M.lip, [0.1995, -0.0735, 0.003], box);
    cut(box, rounded(0.0025, -0.059, 0.226, -0.0325, 0.008), M.plate, 0.0028, 0.0018);
    for (let i = 0; i < 6; i++) mesh(plate(0.0195, 0.015), standard(0x2f2e31, 0.7), [0.0885 + i * 0.0215, -0.0495, 0.0049], box);
    for (const [x, y, z] of [[0.0065, -0.0455, 0.0046], [0.2165, -0.047, 0.0046], [0.008, -0.008, 0.002], [0.302, -0.0095, 0.002], [0.008, -0.081, 0.002], [0.303, -0.0825, 0.002]]) { mesh(disc(0.0042, 0.0018), M.steel, [x, y, z + 0.0009], box); mesh(block(0.0062, 0.001, 0.0005, 0.0002), M.rubber, [x, y, z + 0.002], box).rotation.z = 1.2 + x * 9; }
    mesh(plate(0.012, 0.018), standard(0x8f8b88, 0.8), [0.2255, -0.021, 0.0025], box); mesh(plate(0.0125, 0.02), M.white, [0.2255, -0.0725, 0.0025], box); mesh(plate(0.0095, 0.0125), M.black, [0.2255, -0.0725, 0.0028], box); mesh(plate(0.0022, 0.009), M.white, [0.2255, -0.0725, 0.003], box);
    lathe([[0, 0.007], [0.0085, 0.007], [0.0098, 0.0042], [0.0135, 0.004], [0.0145, 0]], M.plate, box, [0.2834, -0.0405, 0.002]);
    mesh(block(0.011, 0.012, 0.01, 0.003), M.steel, [0.2825, -0.044, 0.012], box); mesh(block(0.0062, 0.042, 0.0035, 0.0012), M.steel, [0.2815, -0.0675, 0.0145], box);
  }

  // ── What stands on the desk, left of the wheel ─────────────────────────
  const top = flat(0, 0, 0);                             // x right, y away from the Driver, z up
  slab([[-0.337, 0.03], [-0.216, 0.03], [-0.216, 0.18], [-0.337, 0.18]], 0.006, 0.006, 0.001, M.plate); slab([[-0.21, 0.02], [-0.165, 0.02], [-0.158, 0.158], [-0.133, 0.18], [-0.133, 0.268], [-0.205, 0.268]], 0.005, 0.005, 0.0008, M.panel);
  for (const [x, z, w, h] of [[-0.332, 0.147, 0.043, 0.0145], [-0.268, 0.2095, 0.0425, 0.0145], [-0.268, 0.227, 0.0425, 0.0145], [-0.268, 0.2965, 0.0425, 0.0145], [-0.334, 0.258, 0.043, 0.014], [-0.334, 0.204, 0.041, 0.014], [-0.1915, 0.202, 0.042, 0.014], [-0.206, 0.128, 0.042, 0.014]]) label(top, x, -z, w, h, [], true, x > -0.21 ? 0.006 : 0.0008);
  const button = (x: number, z: number, r: number, high: number, m: THREE.Material, collar: THREE.Material = M.gloss) => {
    lathe([[r * 0.86, high * 0.62], [r, high * 0.55], [r, 0]], collar, top, [x, -z, 0], 40);
    mesh(new THREE.SphereGeometry(r * 0.88, 32, 10, 0, 7, 0, 1.5).rotateX(Math.PI / 2).scale(1, 1, 0.5), m, [x, -z, high * 0.55], top);
  };
  /** A turned plastic knob with a finger hollow: stepped on the desk, barrel-shaped on its front. */
  const knob = (parent: THREE.Object3D, at: Vec, r: number, high: number, m: THREE.Material, stepped = false) => lathe((stepped
    ? [[0, 0.78], [0.36, 0.8], [0.44, 0.98], [0.56, 1], [0.64, 0.92], [0.66, 0.62], [0.78, 0.52], [0.94, 0.24], [1, 0.1], [1, 0]]
    : [[0, 0.74], [0.42, 0.78], [0.56, 0.98], [0.7, 1], [0.88, 0.86], [0.99, 0.55], [1, 0.3], [0.94, 0]]).map(([a, b]): Pt => [a * r, b * high]), m, parent, at, 56);
  const overload = standard(0xd9c312, 0.3, 0, { emissive: 0xffe21a, emissiveIntensity: 0.12 });
  button(-0.294, 0.1765, 0.0135, 0.021, overload); button(-0.16, 0.158, 0.0125, 0.021, M.blue);
  lathe([[0, 0.009], [0.0055, 0.009], [0.0085, 0.006], [0.0095, 0]], M.black, top, [-0.295, -0.23, 0]); mesh(block(0.0025, 0.011, 0.004, 0.0008), M.steel, [-0.295, -0.23, 0.01], top).rotation.z = 0.7;
  lathe([[0, 0.008], [0.0092, 0.008], [0.0096, 0.0055], [0.0142, 0.0085], [0.0172, 0.0055], [0.0172, 0]], M.chrome, top, [-0.294, -0.295, 0]); mesh(disc(0.0088, 0.004, 0.008), standard(0x7fa79a, 0.5), [-0.294, -0.295, 0.0085], top);
  /** A slotted dome, two on the desk and two on its front. */
  const dome = (parent: THREE.Object3D, at: Vec, r = 0.0135) => { lathe([[0, 0.0135], [r * 0.6, 0.0125], [r * 0.93, 0.0085], [r, 0.003], [r, 0]], M.brown, parent, at, 40); mesh(block(r * 1.5, 0.0014, 0.002, 0.0004), M.rubber, [at[0], at[1], at[2] + 0.0132], parent).rotation.z = 0.35; };
  dome(top, [-0.1627, -0.3205, 0]); dome(top, [0.3154, -0.3238, 0], 0.0125);
  knob(top, [-0.158, -0.2275, 0.005], 0.0185, 0.021, M.brass, true);
  mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.027, 20).rotateZ(Math.PI / 2), M.steel, [-0.19, -0.059, 0.011], top); mesh(block(0.027, 0.003, 0.001, 0.0004), M.rubber, [-0.185, -0.0925, 0.0055], top);

  // The three-position switch: a square boss, its lever leaning over to the right.
  lathe([[0.0105, 0.031], [0.0115, 0.006], [0.019, 0.005], [0.02, 0]], M.panel, top, [-0.246, -0.151, 0.006]);
  mesh(block(0.026, 0.024, 0.024, 0.003), M.steel, [-0.243, 0.047, 0.151]).rotation.set(0.1, 0.5, -0.45);
  rod([-0.239, 0.05, 0.151], [-0.195, 0.1, 0.158], 0.0042, M.steel);
  mesh(new THREE.SphereGeometry(0.0105, 32, 20), M.gloss, [-0.1905, 0.106, 0.1593]);

  // The graduated brake: a sprung stick, let go once the pipe has got where it was sent.
  lathe([[0.0085, 0.0095], [0.0155, 0.0085], [0.0165, 0]], M.brass, top, [-0.2347, -0.2598, 0]);
  const brake = new THREE.Group();
  brake.position.set(-0.2347, 0.006, 0.2598);
  root.add(brake);
  mesh(new THREE.LatheGeometry([[0.0115, 0], [0.0112, 0.006], [0.0085, 0.0085], [0.009, 0.0105], [0.0055, 0.015], [0.0032, 0.017], [0.0028, 0.048], [0.0045, 0.056], [0.0056, 0.066], [0.004, 0.0705], [0, 0.071]].map(([a, b]) => new THREE.Vector2(a, b)), 32), M.rubber, [0, 0, 0], brake);

  // ── The desk's right end ───────────────────────────────────────────────
  slab([[0.322, 0.108], [0.4855, 0.108], [0.4855, 0.287], [0.322, 0.287]], 0.0025, 0.0025, 0.0006, M.desk, undefined, 0.006);
  for (const [x, z] of [[0.331, 0.272], [0.474, 0.272], [0.337, 0.124], [0.478, 0.121]]) screw(top, x, -z, 0.0025);
  label(top, 0.336, -0.3015, 0.0425, 0.015, ["", "REARMAR H.M."], false, 0.0012); label(top, 0.4245, -0.3015, 0.0425, 0.015, [], false, 0.0012);
  knob(top, [0.3563, -0.3363, 0], 0.0215, 0.021, M.amberKnob, true);
  lathe([[0, 0.031], [0.0095, 0.031], [0.0155, 0.0325], [0.0165, 0.0295], [0.0165, 0.017], [0.0145, 0.013], [0.0235, 0.009], [0.0245, 0]], M.gloss, top, [0.4437, -0.337, 0]);
  // On the front edge, facing the Driver.
  knob(root, [-0.156, -0.0398, EDGE], 0.0175, 0.022, standard(0x5a4028, 0.34)); knob(root, [0.307, -0.0386, EDGE], 0.02, 0.022, M.brass); dome(root, [-0.2255, -0.018, EDGE], 0.0115); dome(root, [0.378, -0.019, EDGE], 0.0115);
  label(root, -0.1865, -0.0215, 0.0425, 0.014, [], false, EDGE + 0.001); label(root, 0.283, -0.0235, 0.0425, 0.0145, [], false, EDGE + 0.001);

  // ── The wheel, its drum, and the rest for the timetable book ───────────
  const hub = new THREE.Group();
  hub.position.set(...HUB); hub.rotation.x = TILT;
  root.add(hub);
  const turnedY = (pts: Pt[], m: THREE.Material, parent: THREE.Object3D, sides = 96) => mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), sides), m, [0, 0, 0], parent);
  slab([[-0.106, 0.045], [0.243, 0.045], [0.243, 0.337], [-0.106, 0.337]], 0.02, 0.02, 0.004, M.crackle, undefined, 0.028);
  turnedY([[0.1235, -0.0135], [0.139, -0.0195], [0.1412, -0.0215], [0.1412, -0.0265], [0.1445, -0.032], [0.146, -0.064], [0.15, -0.085]], M.plate, hub);
  turnedY([[0, 0.004], [0.118, 0.004], [0.1205, 0.0025], [0.1215, -0.0005]], M.panel, hub);
  // The scale lies on the fixed ring; its first four places can be made out, the last without its name.
  const RUN = 39, STANDS: Record<Wheel, number> = { "0": 0, "-": 9.8, stop: 19, "+": RUN }, ZERO = 7;
  {
    const map = painted(2048, 2048, (c) => {
      c.setTransform(1024 / 0.142, 0, 0, 1024 / 0.142, 1024, 1024);
      c.strokeStyle = c.fillStyle = "#e3e6ec"; c.textAlign = "center"; c.textBaseline = "middle";
      const a = (d: number) => Math.PI / 2 + deg(ZERO + d);
      c.lineWidth = 0.0007; c.beginPath(); c.arc(0, 0, 0.1302, a(-2), a(RUN + 12)); c.stroke();
      const write = (t: string, d: number, r: number, h: number) => { c.save(); c.rotate(deg(ZERO + d)); say(c, t, 0, r, h, 700, SANS); c.restore(); };
      [..."TRACÇÃO"].forEach((t, i) => write(t, 25 - i * 2.35, 0.1268, 0.0052));
      write("STOP", STANDS.stop, 0.1345, 0.0052); write("–", STANDS["-"], 0.1345, 0.006); write("0", STANDS["0"], 0.1352, 0.0052);
      ray(c, a(RUN), 0.132, 0.137, 0.0009);
    });
    const g = new THREE.RingGeometry(0.1236, 0.1392, 128, 3), p = g.getAttribute("position"), uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [p.getX(i), p.getY(i)], r = Math.hypot(x, y);
      uv.setXY(i, 0.5 + x / 0.284, 0.5 + y / 0.284);
      p.setZ(i, -0.0135 - ((r - 0.1235) / 0.0155) * 0.006 + 0.0007);
    }
    g.computeVertexNormals();
    mesh(g.rotateX(-Math.PI / 2), printed(map, 0.12, true), [0, 0, 0], hub);
  }
  const wheel = new THREE.Group();
  hub.add(wheel);
  mesh(new THREE.TorusGeometry(RIM_R, TUBE_R, 28, 160).rotateX(Math.PI / 2), standard(0x100e0d, 0.16, 0.05, { roughnessMap: tile(wear, 6) }), [0, 0, 0], wheel);
  turnedY([[0.12, -0.0005], [0.1225, -0.006], [0.1232, -0.0135]], M.panel, wheel);
  for (const a of [155, 200]) { const [x, z] = [Math.sin(deg(a)), Math.cos(deg(a))]; mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.085, 12).rotateX(Math.PI / 2).rotateY(deg(a)), M.black, [x * 0.16, -0.006, z * 0.16], wheel); }
  {
    const a = -deg(ZERO), mark = new THREE.Group();
    mark.rotation.y = a;
    mesh(new THREE.ExtrudeGeometry(outline([[-0.0085, -0.118], [0.0085, -0.118], [0.0085, -0.13], [0.004, -0.136], [0, -0.1315], [-0.006, -0.1325], [-0.0085, -0.13]]), { depth: 0.004, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2 }).rotateX(-Math.PI / 2), M.orange, [0, -0.0135, 0], mark);
    wheel.add(mark);
    mesh(disc(0.0016, 0.001).rotateX(0.9), M.chrome, [0, TUBE_R * 0.62, RIM_R + TUBE_R * 0.78], wheel);     // the seam in the rim
  }
  mesh(plate(0.095, 0.0205).rotateX(-Math.PI / 2), printed(painted(1140, 246, (c) => {
    c.fillStyle = "#e8dfc8"; c.fillRect(0, 0, 1140, 246);
    c.fillStyle = "#8b7a55"; for (const x of [32, 1108]) { c.beginPath(); c.arc(x, 123, 15, 0, 7); c.fill(); }
    c.fillStyle = "#c33148"; c.textAlign = "center"; c.textBaseline = "middle"; fillText(c, `800 122px ${SANS}`, "ALSTHOM", 560, 128, 790);
  }), 0.1), [-0.0025, 0.0047, 0.0975], hub);

  /** The two half-round dials at the hub's right, each with a pointer turned by its own lever. */
  const pointer = (z: number) => {
    const g = new THREE.Group();
    g.position.set(0.128, 0, z);
    hub.add(g);
    mesh(new THREE.CylinderGeometry(0.0375, 0.039, 0.03, 48), M.panel, [0, -0.0125, 0], g);
    mesh(new THREE.CircleGeometry(0.0365, 48).rotateX(-Math.PI / 2), printed(painted(512, 512, (c) => {
      c.fillStyle = "#1f1a18"; c.fillRect(0, 0, 512, 512);
      c.setTransform(256, 0, 0, 256, 256, 256);
      c.strokeStyle = "#4a3b2c"; c.lineWidth = 0.22; c.beginPath(); c.arc(0, 0, 0.86, -1.5, 1.5); c.stroke();
      c.fillStyle = "#352c26"; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 0.76, -1.2, -0.35); c.fill(); c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 0.76, 0.35, 1.2); c.fill();
    }), 0.05), [0, 0.003, 0], g);
    const arrow = new THREE.Group();
    mesh(new THREE.ExtrudeGeometry(outline([[-0.0045, -0.0035], [-0.001, -0.0055], [0.004, -0.0055], [0.027, -0.0008], [0.027, 0.0008], [0.004, 0.0055], [-0.001, 0.0055], [-0.0045, 0.0035]]), { depth: 0.006, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0015, bevelSegments: 3 }).rotateX(-Math.PI / 2), M.steel, [0, 0.004, 0], arrow);
    mesh(new THREE.SphereGeometry(0.0022, 14, 10), M.brass, [0, 0.0122, 0], arrow);
    g.add(arrow);
    return arrow;
  };
  const shuntDial = pointer(0.053), reverseDial = pointer(-0.053);
  reverseDial.rotation.y = -0.7;                         // as photographed
  mesh(block(0.05, 0.02, 0.05, 0.003), M.panel, [0.133, -0.0075, 0], hub); mesh(block(0.03, 0.002, 0.034, 0.0006), M.black, [0.142, 0.0035, -0.004], hub);

  const rest = new THREE.Group();
  rest.position.set(-0.0005, 0.0185, -0.064); rest.rotation.y = -deg(2);
  hub.add(rest);
  mesh(block(0.2285, 0.026, 0.2885, 0.0015), M.black, [0, -0.0155, 0], rest); mesh(block(0.2255, 0.003, 0.2855, 0.0008), M.leather, [0, -0.0012, 0], rest);
  for (const x of [-0.1142, 0.1142]) mesh(block(0.002, 0.003, 0.29, 0.0006), x > 0 ? M.white : M.steel, [x, -0.001, 0], rest);
  mesh(block(0.23, 0.005, 0.0022, 0.0006), M.steel, [0, -0.002, 0.1445], rest);
  for (const x of [-0.094, 0.094]) mesh(plate(0.035, 0.03).rotateX(-Math.PI / 2), standard(0x5a5552, 0.45), [x, 0.0007, -0.127], rest);
  const book = new THREE.Group();
  book.rotation.x = -Math.PI / 2;
  rest.add(book);
  const paper = card([0.205, 0.265], { wide: 1280, high: 1656, clear: 34 }, [0, 0, 0.0014], [0, -0.03, -0.3], book);

  // Field weakening: a cranked lever turning about its own shaft; and the reverser's.
  const crank = new THREE.Group();
  crank.position.set(0.2, 0.055, 0.243);
  root.add(crank);
  mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.138, 16).rotateZ(Math.PI / 2), M.chrome, [0.069, 0, 0], crank);
  mesh(new THREE.SphereGeometry(0.0056, 16, 12), M.chrome, [0.1385, 0, 0], crank);
  const stem = mesh(new THREE.CylinderGeometry(0.0056, 0.0066, 0.03, 16), M.steel, [0.14, 0.0155, -0.0045], crank), neck = mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.022, 14), M.black, [0.1405, 0.038, -0.011], crank);
  stem.rotation.x = neck.rotation.x = -0.29;
  mesh(new THREE.SphereGeometry(0.0095, 28, 18), M.gloss, [0.141, 0.0525, -0.0155], crank);
  rod([0.22, 0.07, 0.152], [0.283, 0.036, 0.158], 0.0028, M.steel); mesh(new THREE.SphereGeometry(0.0052, 18, 12), M.chrome, [0.286, 0.034, 0.158]);

  // ── The air-brake console at the Driver's left ─────────────────────────
  slab([[-0.62, -0.2], [-0.352, -0.2], [-0.3535, 0.17], [-0.3665, 0.322], [-0.62, 0.322]], 0, 0.02, 0.0015, M.desk);
  mesh(new THREE.BoxGeometry(0.25, 0.75, 0.5), M.wall, [-0.495, -0.4, 0.06]); mesh(new THREE.BoxGeometry(0.02, 0.06, 0.58), M.black, [-0.3555, -0.034, 0.02]);
  cut(top, turned([[-0.412, 0.248], [-0.392, 0.248], [-0.392, 0.315], [-0.412, 0.315]], 0.0095), M.rubber, 0.0004);
  const direct = new THREE.Group();
  direct.position.set(-0.4055, -0.02, 0.284);
  root.add(direct);
  mesh(new THREE.LatheGeometry([[0, 0], [0.007, 0], [0.007, 0.028], [0.0098, 0.03], [0.0098, 0.092], [0.0085, 0.098], [0.005, 0.1015], [0, 0.102]].map(([a, b]) => new THREE.Vector2(a, b)), 32), standard(0x2a2320, 0.35), [0, 0, 0], direct);
  direct.rotation.set(-0.14, 0, 0.05);
  label(top, -0.3895, -0.2995, 0.043, 0.0145); label(top, -0.46, -0.262, 0.043, 0.0145, [], true); label(top, -0.499, -0.032, 0.043, 0.014, [], true);
  const urgent = new THREE.Group();
  urgent.position.set(-0.4632, 0, 0.0033);
  root.add(urgent);
  mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.024, 20), M.steel, [0, 0.011, 0], urgent);
  mesh(new THREE.LatheGeometry([[0, 0.032], [0.009, 0.0312], [0.0142, 0.0285], [0.0148, 0.025], [0.012, 0.0215], [0, 0.021]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 40), M.red, [0, 0, 0], urgent);
  // A sheet of paper lies there in the photograph.
  mesh(new THREE.ShapeGeometry(outline([[-0.486, -0.167], [-0.402, -0.176], [-0.357, -0.175], [-0.357, -0.066], [-0.467, 0.064]])), M.paper, [0, 0, 0.0022], top);

  // Air pipes come down below the desk there, one with a red cock.
  for (const [x, z, r] of [[-0.2, 0.2, 0.016], [-0.15, 0.17, 0.02], [-0.095, 0.16, 0.026]]) mesh(new THREE.CylinderGeometry(r, r, 0.86, 24), M.wall, [x, -0.5, z]);
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[-0.36, -0.12, 0.3], [-0.3, -0.16, 0.31], [-0.24, -0.165, 0.3], [-0.205, -0.13, 0.27], [-0.2, -0.09, 0.22]] as Vec[]).map(v)), 40, 0.009, 12), M.wall);
  bar([-0.2, -0.2, 0.222], [-0.175, -0.27, 0.235], 0.014, 0.006, M.red);

  // ── The desk's other half: telephone, horn, and the second man's end ────
  slab([[0.499, -0.2], [0.62, -0.2], [0.62, 0.392], [0.499, 0.392]], 0, 0.02, 0.0015, M.desk);
  mesh(new THREE.BoxGeometry(0.014, 0.05, 0.59), M.rubber, [0.493, -0.045, 0.096]);
  mesh(block(0.076, 0.014, 0.215, 0.005), M.black, [0.5405, 0.007, 0.165]);
  mesh(block(0.05, 0.018, 0.18, 0.009), M.gloss, [0.541, 0.029, 0.172]);
  for (const z of [0.1, 0.244]) mesh(block(0.055, 0.03, 0.042, 0.012), M.gloss, [0.541, 0.027, z]);
  mesh(block(0.0016, 0.004, 0.15, 0.0005), M.chrome, [0.5655, 0.032, 0.172]);
  label(top, 0.522, -0.3075, 0.0435, 0.0145, ["", "BUZINAS"], false, 0.0012);
  for (const x of [0.594, 0.606]) { rod([x, 0, 0.3], [x, 0.022, 0.303], 0.0035, M.steel); mesh(new THREE.SphereGeometry(0.0062, 20, 12), M.chrome, [x, 0.025, 0.3035]); }
  {
    const coil = (path: Vec[], turns: number) => {
      const line = new THREE.CatmullRomCurve3(path.map(v)), pts: THREE.Vector3[] = [], frames = line.computeFrenetFrames(turns * 10);
      for (let i = 0; i <= turns * 10; i++) { const a = (i / 10) * Math.PI * 2, p = line.getPointAt(i / (turns * 10)); pts.push(p.addScaledVector(frames.normals[i], Math.cos(a) * 0.0068).addScaledVector(frames.binormals[i], Math.sin(a) * 0.0068)); }
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 20, 0.0019, 6), M.gloss);
    };
    coil([[0.535, 0.014, 0.275], [0.521, 0.012, 0.31], [0.507, 0.01, 0.36], [0.5, 0.004, 0.402], [0.499, -0.06, 0.415], [0.503, -0.16, 0.41]], 42);
    coil([[0.52, 0.012, 0.302], [0.526, 0.01, 0.345], [0.524, 0.008, 0.392], [0.522, -0.05, 0.413], [0.503, -0.16, 0.41]], 34);
  }
  // From the drawings: a sloping top with the paper box and its lamp, over cupboards.
  panel([0.62, 0.2, -0.2], [1.95, 0.2, -0.2], [0.62, 0, 0.12], [1.95, 0, 0.12], M.desk);
  slab([[0.62, 0.115], [1.95, 0.115], [1.95, 0.31], [0.62, 0.31]], 0, 0.02, 0.002, M.desk);
  mesh(new THREE.BoxGeometry(1.33, 0.85, 0.4), M.wall, [1.285, -0.445, 0.1]);
  panel([0.62, 0.2, -0.2], [0.62, 0.001, 0.12], [0.62, -0.02, -0.2], [0.62, -0.02, 0.12], M.desk);
  for (const x of [0.86, 1.2, 1.55]) mesh(block(0.32, 0.36, 0.012, 0.004), M.wall, [x + 0.08, -0.24, 0.302]);
  {
    const box = new THREE.Group();
    box.position.set(1.345, 0.1, -0.04); box.rotation.x = -Math.PI / 2 + Math.atan2(0.2, 0.32) ;
    root.add(box);
    for (const [x, y, w, h] of [[0, 0.115, 0.56, 0.012], [0, -0.115, 0.56, 0.012], [-0.274, 0, 0.012, 0.23], [0.274, 0, 0.012, 0.23], [0, 0, 0.008, 0.23], [0, 0, 0.55, 0.006]]) mesh(block(w, h, 0.05, 0.002), M.plate, [x, y, 0.025], box);
    for (const s of [-1, 1]) { rod([1.345 + s * 0.29, 0.19, -0.16], [1.345 + s * 0.24, 0.29, -0.13], 0.006, M.steel); rod([1.345 + s * 0.24, 0.29, -0.13], [1.345 + s * 0.08, 0.31, -0.12], 0.006, M.steel); }
    mesh(new THREE.CapsuleGeometry(0.014, 0.13, 6, 16).rotateZ(Math.PI / 2), M.plate, [1.345, 0.31, -0.12]);
  }

  // ── Windscreens leaning out over the nose, post, sill and header ────────
  const GLASS: Pt = [0.235, 0.768], leanZ = (y: number) => -0.232 - (y - GLASS[0]) * 0.464;
  const on = (x: number, y: number, dz = 0): Vec => [x, y, leanZ(y) + dz];
  const [PORT, STARBOARD] = [-0.651, 2.223], wide = STARBOARD - PORT, mid = (PORT + STARBOARD) / 2;
  const PANES: Pt[] = [[-0.38, 0.62], [0.952, 1.952]];
  for (const [a, b] of PANES) {
    for (const x of [a, b]) bar(on(x, GLASS[0] - 0.01), on(x, GLASS[1] + 0.01), 0.026, 0.022, M.rubber);
    for (const y of GLASS) bar(on(a, y), on(b, y), 0.026, 0.022, M.rubber);
    // The wiper hangs from above and is parked towards the cab's side, as the front elevation has it.
    const [top, out] = a < 0 ? [0.115, -1] : [1.435, 1];
    rod(on(top, 0.81, -0.05), on(top + out * 0.27, 0.57, -0.045), 0.0045, M.rubber); rod(on(top + out * 0.14, 0.68, -0.03), on(top + out * 0.39, 0.39, -0.03), 0.0035, M.rubber);
  }
  for (const [a, b] of [[PORT, -0.39], [0.63, 0.942], [1.962, STARBOARD]]) panel(on(a, 1.05), on(b, 1.05), on(a, 0.2), on(b, 0.2), M.wall);
  panel(on(PORT, 1.05), on(STARBOARD, 1.05), on(PORT, GLASS[1] + 0.01), on(STARBOARD, GLASS[1] + 0.01), M.wall);
  panel(on(PORT, GLASS[0] - 0.008), on(STARBOARD, GLASS[0] - 0.008), [PORT, -0.1, -0.232], [STARBOARD, -0.1, -0.232], M.wall);
  {
    // The fan on the middle post.
    const fan = new THREE.Group();
    fan.position.set(...on(0.786, 0.62, 0.07)); fan.rotation.x = 0.1;
    root.add(fan);
    mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.05, 20).rotateX(Math.PI / 2), M.satin, [0, 0, -0.03], fan);
    for (let i = 0; i < 3; i++) mesh(new THREE.SphereGeometry(0.03, 20, 12).scale(0.75, 1.25, 0.12), M.rubber, [Math.sin(i * 2.094) * 0.045, Math.cos(i * 2.094) * 0.045, 0.004], fan).rotation.z = -i * 2.094;
    mesh(new THREE.SphereGeometry(0.014, 18, 12), M.rubber, [0, 0, 0.006], fan);
    bar(on(0.786, 0.5, 0.012), on(0.786, 0.62, 0.03), 0.03, 0.02, M.satin);
  }

  // ── Side walls with window and door, heater, bulkhead, ceiling and floor ─
  for (const [x, out] of [[PORT, -1], [STARBOARD, 1]]) {
    const wall = outline([[-0.24, -1], [1.4, -1], [1.4, 1.06], [leanZ(1.06), 1.06], [leanZ(0.235), 0.235]]);
    const holes: Pt[][] = [[[-0.115, 0.79], [0.5, 0.79], [0.5, 0.228], [0.11, 0.228]], [[0.8, 0.747], [1.19, 0.747], [1.19, 0.222], [0.8, 0.222]]];
    const pane = (pts: Pt[], grow: number) => { const cx = pts.reduce((s, [a]) => s + a, 0) / 4, cy = pts.reduce((s, [, b]) => s + b, 0) / 4; return turned(pts.map(([a, b]): [number, number] => [a + Math.sign(a - cx) * grow, -(b + Math.sign(b - cy) * grow)]), 0.055 + grow); };
    for (const h of holes) wall.holes.push(pane(h, 0));
    mesh(new THREE.ExtrudeGeometry(wall, { depth: 0.04, bevelEnabled: false }).rotateY(-Math.PI / 2), M.wall, [out < 0 ? x : x + 0.04, 0, 0]);
    for (const h of holes) {
      const seal = pane(h, 0.02);
      seal.holes.push(pane(h, 0));
      mesh(new THREE.ExtrudeGeometry(seal, { depth: 0.007, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 3 }).rotateY(-Math.PI / 2), M.rubber, [out < 0 ? x + 0.008 : x - 0.001, 0, 0]);
    }
    for (const z of [0.745, 1.245]) mesh(new THREE.BoxGeometry(0.004, 1.9, 0.008), M.rubber, [x - out * 0.001, -0.14, z]);
    mesh(block(0.03, 0.02, 0.11, 0.006), M.steel, [x - out * 0.03, 0.05, 0.84]);
  }
  mesh(new THREE.BoxGeometry(0.036, 0.95, 0.85), M.wall, [PORT + 0.018, -0.325, 0.31]);
  mesh(plate(0.84, 0.135).rotateY(Math.PI / 2), standard(0xcdb68c, 0.7, 0, { map: tile(painted(256, 256, (c) => {
    c.fillStyle = "#f1e6cf"; c.fillRect(0, 0, 256, 256); c.fillStyle = "#6d5a36";
    for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) { c.beginPath(); c.arc(16 + i * 32 + (k % 2) * 16, 16 + k * 32, 7, 0, 7); c.fill(); }
  }), 17) }), [PORT + 0.0368, 0.075, 0.31]);
  mesh(block(0.075, 0.05, 0.004, 0.003), M.wall, [-0.5, 0.155, -0.1]);
  mesh(new THREE.PlaneGeometry(wide, 2.1).rotateY(Math.PI), M.wall, [mid, 0.03, 1.36]);
  mesh(new THREE.PlaneGeometry(wide, 2.0).rotateX(Math.PI / 2), M.ceiling, [mid, 1.03, 0.4]);
  mesh(new THREE.PlaneGeometry(wide, 1.9).rotateX(-Math.PI / 2), M.rubber, [mid, -0.95, 0.45]);
  mesh(new THREE.BoxGeometry(0.827, 0.85, 0.02), M.black, [0.0735, -0.53, 0.05]);

  let wheelAt = 0, brakeAt = 0, shuntAt = 0, urgentAt = 0, blink = 0;
  return {
    group: cab, card: paper,
    convel: displaysOn(unit, { main: [0.1525, 0.1885, 0.008, 0.0285], next: [0.046, 0.0768, 0.008, 0.0285], over: [0.133, 0.0185], glass: 0.003, lamp: 0.0032 }),
    seat: { behind: DESK.behind + EYE[2], up: DESK.up + EYE[1], right: DESK.right + EYE[0] },
    update(s, dt) {
      const i = read(s, dt);
      speedo(i.kmh);
      pipes(i.reservoir); pipes(i.pipe, 1); equalising(i.equalising); cylinders(i.cylinder); cylinders(i.cylinder * 0.97, 1);
      [i.lineKv, i.battery, i.motorKa, i.motorKa * 0.985, i.motorKv].forEach((value, k) => pointers[k](value));
      showTap(Math.min(TAPS, Math.round(i.tap)));

      // ASSUMED, each of them: an amber sign and a red pair were made out, not what they say. Amber is taken for the taps at zero, red for open doors and for the vigilance device.
      blink += dt;
      amber.opacity = i.tap < 0.5 ? 1 : 0.12;
      flags[0].opacity = s.doorsOpen ? 1 : 0.12;
      flags[1].opacity = s.doorsOpen || (s.vigilance && blink % 0.5 < 0.25) ? 1 : 0.12;

      const k = 1 - Math.exp(-dt * 10), emergency = s.notch <= -5;
      const wheelTo = STANDS[i.wheel], brakeTo = i.brakeLever * 0.3, shuntTo = i.shunt * 1.1, urgentTo = emergency ? 1 : 0;
      const moving = Math.abs(wheelTo - wheelAt) > 0.3 || Math.abs(brakeTo - brakeAt) + Math.abs(shuntTo - shuntAt) + Math.abs(urgentTo - urgentAt) > 0.02;
      wheelAt += (wheelTo - wheelAt) * k; brakeAt += (brakeTo - brakeAt) * k; shuntAt += (shuntTo - shuntAt) * k; urgentAt += (urgentTo - urgentAt) * k;
      wheel.rotation.y = -deg(wheelAt);
      brake.rotation.x = brakeAt;
      crank.rotation.x = shuntAt;
      shuntDial.rotation.y = 0.12 - shuntAt;
      urgent.position.y = -0.009 * urgentAt;
      return moving;
    },
  };
};
