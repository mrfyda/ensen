// CAB MODEL — CP 9630, the driving position in 3D.
//
// MEASURED off one photograph, trainlogistic.com's "Mesa de Condução" of the series
// (T. Henriques & C. Amendoeira). Its camera was solved from nine flat plates on the
// desk, to about a pixel; the focal length then agrees with the one the camera
// recorded, and the two dials on differently leaning panels come out the same size.
// Seen from the photographer's place, fittings fall within 1.5 mm of it, median, and
// 12 mm at worst, the far end of the microphone's stalk.
// Two photographs of 9635 under way (N. Morão, CC BY-SA 2.0) give the box right of the
// desk, the pillar and the right-hand desk, to about 2 cm, and place all of it across
// the Unit. The scale is from the 64 mm switch plates and the windscreen, ±3 %.
//
// ESTIMATED: the eye, the seat, the right-hand wall and everything behind the
// photographers. Legends the photographs do not show clearly are blank, among them the
// names of both round dials. What the screen shows is not known, so it stays dark.
// The right-hand stick pulls: on 9635 the Driver's hand rests on it under way. That the
// left-hand one brakes is assumed, as is how far either moves.
//
// Built in metres: x right of the Unit's centre line, y up from the desktop, z towards
// the Driver from the foot of the instrument panel.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-9630.ts";
import { angleOf, cabKit, grainMap, painted, printed, SANS, say, tile, wearMap } from "./cab-kit.ts";
import { fillText } from "./lettering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Paint, Vec } from "./cab-kit.ts";

type Pair = [number, number];
const EYE: Vec = [-0.74, 0.47, 0.68];
/** The origin on the Unit: metres behind the coupler, above the rail. */
const DESK = { behind: 0.74, up: 2.02 };
const deg = THREE.MathUtils.degToRad;
const WALL = 1.262;                                       // inside, out from the centre line

/** The leaning panels as solved: turn about the upright, lean back from it, and a point of their foot. */
const PANELS = {
  main: { turn: 0, lean: 34.5, foot: [-0.2365, 0, 0] as Vec },
  slant: { turn: -64.5, lean: 30, foot: [-0.4575, 0, 0] as Vec },
  box: { turn: 0, lean: 21.5, foot: [-0.2365, 0, 0.1694] as Vec },
  gauges: { turn: 31, lean: 33.5, foot: [-1.1335, 0, 0.0937] as Vec },
};

// ── Dial faces ───────────────────────────────────────────────────────────
const INK = "#1c1d1f", CREAM = "#eceade";
const plain = { major: 10, minor: 10, numeral: 20, text: String, size: 0.16, at: 0.64, extra: () => {} };
/** Seven figures were counted and the last two are wider; the Unit runs to 90. */
const SPEED: DialFace = { ...plain, from: 0, to: 120, start: 155, sweep: 293, minor: 2 };
const EFFORT: DialFace = { ...plain, from: 0, to: 75, start: 155, sweep: 293 };
const SUPPLY: DialFace = { ...plain, from: 0, to: 12, start: 134, sweep: 272, major: 1, minor: 1, numeral: 1, size: 0.17, at: 0.6 };
const CYLINDER: DialFace = { ...plain, from: 0, to: 10, start: 138, sweep: 265, major: 1, minor: 0.2, numeral: 1, size: 0.17, at: 0.6 };

const line = (c: CanvasRenderingContext2D, a: number, r0: number, r1: number, w: number) => {
  c.lineWidth = w;
  c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke();
};
/** Prepares a square canvas as a unit circle about the pivot, y down. */
const onDial = (ground: string, ink: string, draw: Paint): Paint => (c) => {
  const S = c.canvas.width;
  c.fillStyle = ground;
  c.fillRect(0, 0, S, S);
  c.setTransform(S / 2, 0, 0, S / 2, S / 2, S / 2);
  c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = c.strokeStyle = ink;
  draw(c);
};
const scale = (c: CanvasRenderingContext2D, f: DialFace, r: number, long: number, short: number, bold: number) => {
  for (let i = 0; i <= Math.round((f.to - f.from) / f.minor); i++) {
    const v = f.from + i * f.minor, a = angleOf(f, v), big = Math.abs(v / f.major - Math.round(v / f.major)) < 1e-6;
    line(c, a, r - (big ? long : short), r, big ? bold : bold * 0.45);
    if (big && Math.round(v) % f.numeral === 0) say(c, f.text(Math.round(v)), Math.cos(a) * f.at, Math.sin(a) * f.at, f.size, 700, SANS);
  }
};
const paintSpeed = onDial("#e6e6de", INK, (c) => { scale(c, SPEED, 0.95, 0.15, 0.09, 0.028); say(c, "km/h", 0, -0.42, 0.11, 600, SANS); });
/** Its figures are washed out in the photograph, so it carries none. */
const paintEffort = onDial("#e6e6de", INK, (c) => { for (let i = 0; i <= 15; i++) line(c, angleOf(EFFORT, i * 5), i % 5 ? 0.86 : 0.8, 0.95, i % 5 ? 0.014 : 0.028); });
const paintAir = (f: DialFace) => onDial("#0e0f10", CREAM, (c) => {
  scale(c, f, 0.94, 0.2, 0.13, 0.045);
  say(c, "bar", 0, 0.4, 0.13, 600, SANS);
});

export default (P: TrainProfile): CabModel => {
  const read = createInstruments(P);
  const cab = new THREE.Group(), root = new THREE.Group();
  root.position.set(-EYE[0], -EYE[1], -EYE[2]);
  cab.add(root);

  const grain = grainMap(), wear = wearMap();
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const painting = (color: number, roughness: number) => standard(color, roughness, 0, { bumpMap: tile(grain, 5), bumpScale: 0.05, roughnessMap: tile(wear, 1.4), side: THREE.DoubleSide });
  const own = (color: number, glow: number, roughness = 0.45) => standard(color, roughness, 0, { emissive: color, emissiveIntensity: glow });
  const M = {
    desk: painting(0x465361, 0.36),
    panel: painting(0x353c47, 0.4),
    hood: painting(0x5a6675, 0.36),
    plate: painting(0x495664, 0.42),
    pillar: painting(0x2f4055, 0.42),
    post: painting(0x222932, 0.5),
    wall: painting(0xa3b5b9, 0.5),
    under: painting(0x1b1d21, 0.8),
    floor: painting(0x2a2724, 0.9),
    ceiling: painting(0xb4b6b0, 0.8),
    black: standard(0x0d0e10, 0.42, 0, { side: THREE.DoubleSide }),
    rubber: standard(0x08090a, 0.9, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x070708, 0.14, 0.1, { roughnessMap: tile(wear, 9) }),
    satin: standard(0x111214, 0.4, 0.1),
    steel: standard(0xb9bab8, 0.35, 0.6, { roughnessMap: tile(wear, 2.3) }),
    chrome: standard(0xdadcdd, 0.12, 1),
    worn: standard(0x9d9a90, 0.35, 0.7, { roughnessMap: tile(wear, 3) }),
    cream: standard(0xdedbcb, 0.5),
    red: own(0xb5160f, 0.12, 0.5),
    yellow: own(0xd9d21c, 0.25, 0.45),
    blue: own(0x2f7fae, 0.2, 0.4),
    white: own(0xe9e7dc, 0.2, 0.5),
    needle: standard(0x141517, 0.5),
    screen: standard(0x59625f, 0.1),
    seat: standard(0x53544f, 0.75, 0, { bumpMap: tile(grain, 12), bumpScale: 0.3 }),
    curtain: standard(0xb83020, 0.9, 0, { side: THREE.DoubleSide }),
    strap: standard(0x8a5a22, 0.7, 0, { side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, bar, rod, panel, slab, flat, screw, card } = cabKit(root, M, { deskY: 0 });
  const flatShape = (pts: Pair[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const lathe = (parent: THREE.Object3D, pts: Pair[], m: THREE.Material, at: Vec = [0, 0, 0], sides = 48) =>
    mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), sides).rotateX(Math.PI / 2), m, at, parent);

  /** A leaning panel with its own frame: x along its foot, y up its slope, z out of it. */
  function leaning({ turn, lean, foot }: (typeof PANELS)["main"], outline: Pair[] | null, m: THREE.Material = M.panel) {
    const [t, l] = [deg(turn), deg(lean)], x = new THREE.Vector3(Math.cos(t), 0, -Math.sin(t));
    const y = new THREE.Vector3(-Math.sin(t) * Math.sin(l), Math.cos(l), -Math.cos(t) * Math.sin(l)), frame = new THREE.Group();
    frame.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
    frame.position.set(...foot);
    root.add(frame);
    if (outline) mesh(new THREE.ShapeGeometry(flatShape(outline)), m, [0, 0, 0], frame);
    return frame;
  }
  const quad = (m: THREE.Material, ...pts: Vec[]) => {
    const pos: number[] = [], uv: number[] = [];
    for (let i = 1; i + 1 < pts.length; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) { pos.push(...p); uv.push(p[0], p[1] + p[2]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return mesh(g, m);
  };

  /** An engraved plate with its pale border, `w` by `h`; blank where the photograph is not clear. */
  const tag = (parent: THREE.Object3D, x: number, y: number, w: number, h: number, ...lines: string[]) =>
    mesh(plate(w, h), printed(painted(Math.round(w * 9000), Math.round(h * 9000), (c) => {
      const { width: W, height: H } = c.canvas;
      c.fillStyle = "#e3dfcd"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#17171a"; c.fillRect(9, 9, W - 18, H - 18);
      c.fillStyle = "#e3e1d6"; c.textAlign = "center"; c.textBaseline = "middle";
      const size = Math.min(44, (H * 0.5) / Math.max(1, lines.length));
      lines.forEach((t, i) => fillText(c, `600 ${size}px ${SANS}`, t, W / 2, H / 2 + (i - (lines.length - 1) / 2) * size * 1.25, W * 0.86));
    }), 0.1), [x, y, 0.0012], parent);

  /** A round instrument in a thick black ring: its hands turn about the middle. */
  function round(parent: THREE.Object3D, x: number, y: number, r: number, face: number, paint: Paint, hands: { m: THREE.Material; from: number; to: number; w: number; tail?: number }[]) {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    parent.add(g);
    lathe(g, [[r, 0], [r, 0.002], [r * 0.985, 0.006], [r * 0.93, 0.0078], [face, 0.0055], [face, 0.0012]], M.gloss, [0, 0, 0], 96);
    mesh(new THREE.CircleGeometry(face * 1.005, 72), printed(painted(1024, 1024, paint), 0.22), [0, 0, 0.0014], g);
    const turns = hands.map(({ m, from, to, w, tail = 0 }, i) => {
      const hand = new THREE.Group(), [a, b, h] = [from * face, to * face, w * face];
      hand.position.z = 0.0024 + i * 0.0006;
      mesh(new THREE.ShapeGeometry(flatShape([[a, -h], [b - h * 2, -h], [b, 0], [b - h * 2, h], [a, h]])), m, [0, 0, 0], hand);
      if (tail) mesh(new THREE.ShapeGeometry(flatShape([[0, -h * 0.9], [-tail * face, -h * 3], [-tail * face, h * 3], [0, h * 0.9]])), m, [0, 0, 0], hand);
      g.add(hand);
      return hand;
    });
    mesh(new THREE.CircleGeometry(face, 64), M.glass, [0, 0, 0.0056], g);
    return { group: g, set: (angle: number, i = 0) => { turns[i].rotation.z = -angle; } };
  }
  /** The black boss with its hourglass, over the root of a pale dial's hand. */
  const boss = (dial: { group: THREE.Group }, r: number) => {
    mesh(disc(r, 0.002), M.black, [0, 0, 0.004], dial.group);
    mesh(plate(r * 2, r * 2), printed(painted(256, 256, (c) => {
      c.setTransform(128, 0, 0, 128, 128, 128);
      c.strokeStyle = "#e9e7df"; c.lineWidth = 0.1; c.lineJoin = "round";
      c.beginPath(); for (const [x, y] of [[-0.42, -0.72], [0.42, -0.72], [0.12, 0], [0.42, 0.72], [-0.42, 0.72], [-0.12, 0]]) c.lineTo(x, y);
      c.closePath(); c.stroke();
    }), 0.15, true), [0, 0, 0.0052], dial.group);
  };
  /** A push button in a chrome collar, its cap `tall` above the panel. */
  const pushButton = (parent: THREE.Object3D, x: number, y: number, cap: THREE.Material, tall: number, r = 0.0148) => {
    lathe(parent, [[r * 0.86, 0], [r * 0.86, tall - 0.002], [r, tall - 0.002], [r, tall], [r * 0.86, tall + 0.0006]], M.chrome, [x, y, 0]);
    mesh(new THREE.CylinderGeometry(r * 0.84, r * 0.84, 0.002, 36).rotateX(Math.PI / 2), cap, [x, y, tall], parent);
  };
  const mushroom = (parent: THREE.Object3D, x: number, y: number, m: THREE.Material, r: number, tall: number, stem: THREE.Material = M.black) => {
    mesh(disc(r * 0.55, tall), stem, [x, y, tall / 2], parent);
    lathe(parent, [[0, tall - 0.004], [r * 0.9, tall - 0.004], [r, tall], [r, tall + 0.003], [r * 0.9, tall + 0.0065], [r * 0.5, tall + 0.009], [0, tall + 0.0095]], m, [x, y, 0]);
  };
  /** A rotary switch: chrome collar, black knob, pale line. */
  const selector = (parent: THREE.Object3D, x: number, y: number, turn: number, r = 0.0148) => {
    lathe(parent, [[r, 0], [r, 0.008], [r * 0.84, 0.009], [r * 0.8, 0.004]], M.chrome, [x, y, 0]);
    const knob = new THREE.Group();
    knob.position.set(x, y, 0.006); knob.rotation.z = turn;
    parent.add(knob);
    mesh(disc(r * 0.8, 0.008), M.black, [0, 0, 0.002], knob);
    mesh(block(r * 0.62, r * 1.6, 0.012, 0.0018), M.black, [0, 0, 0.011], knob);
    mesh(block(0.0022, r * 0.8, 0.0006, 0.0002), M.white, [0, r * 0.38, 0.0172], knob);
  };

  // ── The desk ───────────────────────────────────────────────────────────
  const THICK = 0.095;
  slab([[-1.25, 0.456], [-1.0077, 0.456], [-0.9256, 0.378], [-0.543, 0.378], [-0.487, 0.437], [-0.195, 0.434], [-0.163, 0.287], [-0.12, 0.274], [WALL, 0.27], [WALL, -0.17], [-1.25, -0.17]], 0, THICK, 0.011, M.desk, undefined, 0.016);
  {
    // Joints of the lid in its middle, and the bright edge along its hinge.
    const groove = (a: Pair, b: Pair, w = 0.0028) => bar([a[0], 0.0004, a[1]], [b[0], 0.0004, b[1]], w, 0.0022, M.under, 0.0004);
    groove([-1.0395, 0.097], [-1.0395, 0.36]); groove([-1.0395, 0.36], [-0.915, 0.36]); groove([-0.915, 0.36], [-0.908, 0.377]);
    groove([-0.421, 0.097], [-0.421, 0.364]); groove([-0.421, 0.364], [-0.554, 0.364]); groove([-0.554, 0.364], [-0.55, 0.377]);
    bar([-1.041, 0.0012, 0.096], [-0.419, 0.0012, 0.096], 0.0035, 0.003, M.worn, 0.0008);
    bar([-0.909, -0.034, 0.379], [-0.548, -0.034, 0.379], 0.0015, 0.0015, M.under, 0.0003);
  }
  const top = flat(0, 0, 0.0004);                                    // x across, y away from the Driver
  const at = (x: number, z: number): Pair => [x, -z];
  const deskTag = (x0: number, z0: number, w: number, d: number, ...lines: string[]) => tag(top, x0 + w / 2, -(z0 + d / 2), w, d, ...lines);
  deskTag(-1.1284, 0.2322, 0.058, 0.0236); deskTag(-1.1189, 0.3311, 0.0579, 0.0259); deskTag(-1.0096, 0.3156, 0.061, 0.0261);
  deskTag(-0.4154, 0.313, 0.0566, 0.0198, "BUZINAS"); deskTag(-0.5152, 0.3148, 0.039, 0.0161);
  deskTag(-0.4842, 0.2236, 0.0396, 0.0155); deskTag(-0.5613, 0.1945, 0.039, 0.0155); deskTag(-0.5762, 0.0688, 0.1004, 0.0238, "PARAGEM DIESEL");
  tag(top, -1.212, -0.05, 0.022, 0.06);

  // The black ball lever at the far left, in its slot.
  mesh(plate(0.021, 0.07), M.rubber, [...at(-1.181, 0.364), 0.0004], top).rotation.z = 0.12;
  rod([-1.183, -0.02, 0.366], [-1.206, 0.062, 0.351], 0.0055, M.black);
  mesh(new THREE.SphereGeometry(0.0185, 40, 28), M.gloss, [-1.209, 0.075, 0.349]);
  // Two mushrooms, pale and black, on chrome stems.
  mushroom(top, ...at(-1.122, 0.1965), M.cream, 0.0195, 0.034, M.chrome);
  mushroom(top, ...at(-1.0625, 0.3257), M.satin, 0.0215, 0.043, M.chrome);
  for (const [x, z] of [[-1.147, 0.225], [-1.088, 0.19]]) screw(top, x, -z);
  for (const x of [-0.555, -0.4865]) pushButton(top, ...at(x, 0.0744), M.red, 0.031, 0.0152);

  {
    // The key switch, its four small plates not legible.
    const g = flat(-0.967, 0.158, 0);
    mesh(block(0.0865, 0.089, 0.008, 0.0015), M.black, [0, 0, 0.004], g);
    for (const [x, y, w, h] of [[0, 0.034, 0.024, 0.008], [0.032, 0, 0.008, 0.024], [0, -0.034, 0.024, 0.008], [-0.032, 0, 0.008, 0.024]]) mesh(block(w, h, 0.0008, 0.0003), M.worn, [x, y, 0.0083], g);
    lathe(g, [[0.0215, 0.008], [0.0205, 0.013], [0.014, 0.018], [0.0125, 0.03], [0.0115, 0.032], [0.007, 0.032], [0.007, 0.028], [0, 0.028]], M.worn, [0.003, -0.004, 0]);
  }
  {
    // Two cam switches on white plates; the second locks.
    const first = flat(-0.5407, 0.1605, 0), second = flat(-0.4635, 0.157, 0);
    mesh(block(0.067, 0.0685, 0.013, 0.004), M.black, [0, 0, 0.0065], first); mesh(block(0.0655, 0.067, 0.0012, 0.004), M.white, [0, 0, 0.0133], first);
    const body = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.032, 0.032], [0.032, 0.032], [0.032, -0.034], [0.008, -0.066], [-0.008, -0.066], [-0.032, -0.034]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.011, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2 });
    mesh(body, M.black, [0, 0, 0], second); mesh(block(0.063, 0.0615, 0.0012, 0.003), M.white, [0, 0.0005, 0.0133], second);
    lathe(second, [[0.0085, 0.0125], [0.0085, 0.0145], [0, 0.0145]], M.chrome, [0, -0.0455, 0]);
    mesh(block(0.0018, 0.008, 0.0006, 0.0002), M.under, [0, -0.0455, 0.0147], second);
    const knob = (g: THREE.Group, turn: number, r: number, reach: number) => {
      const k = new THREE.Group();
      k.position.z = 0.014; k.rotation.z = turn;
      g.add(k);
      mesh(disc(r, 0.011, r * 0.94), M.black, [0, 0, 0.0055], k);
      mesh(new THREE.ExtrudeGeometry(new THREE.Shape([[-0.006, -reach * 0.8], [0.006, -reach * 0.8], [0.0075, 0], [0.0045, reach * 0.75], [0, reach], [-0.0045, reach * 0.75], [-0.0075, 0]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.012, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2 }), M.gloss, [0, 0, 0.011], k);
    };
    knob(first, -0.05, 0.0175, 0.027); knob(second, -1.72, 0.0225, 0.03);
  }
  {
    // The sprung paper clip, its two wires lying out over the lid.
    const chrome = M.steel;
    slab([[-0.7985, 0.103], [-0.6745, 0.1], [-0.681, 0.074], [-0.7955, 0.078]], 0.014, 0.012, 0.004, chrome, undefined, 0.003);
    panel([-0.77, 0.03, 0.026], [-0.731, 0.03, 0.028], [-0.768, 0.0165, 0.079], [-0.702, 0.0165, 0.077], chrome);
    for (let i = 0; i < 6; i++) { const k = i / 6; bar([-0.768 + 0.002 * k, 0.0295 - 0.0125 * k, 0.032 + 0.046 * k], [-0.733 + 0.024 * k, 0.0295 - 0.0125 * k, 0.033 + 0.045 * k], 0.0022, 0.0016, M.under, 0.0004); }
    for (const x of [-0.7864, -0.678]) { mesh(disc(0.0075, 0.006), M.worn, [...at(x, 0.053), 0.003], top); }
    for (const [a, b] of [[[-0.8, 0.016, 0.097], [-0.8285, 0.005, 0.176]], [[-0.6765, 0.016, 0.094], [-0.6415, 0.005, 0.173]]] as [Vec, Vec][]) {
      rod(a, b, 0.0022, M.chrome);
      const end = v(b).lerp(v(a), 0.28).toArray();
      rod(end, b, 0.0036, M.chrome);
      mesh(new THREE.SphereGeometry(0.0038, 16, 12), M.chrome, b);
    }
  }
  const paper = card([0.148, 0.21], { wide: 1280, high: 1816, clear: 50 }, [0, 0, 0.001], [0.0035, -0.16, -0.28], flat(-0.7365, 0.2033));
  /** A small stick in a chrome nut, leaning about a point just under the desk. */
  function stick(x: number, z: number, tall: number) {
    const g = flat(x, z, 0);
    lathe(g, [[0.0205, 0], [0.0205, 0.004], [0.0185, 0.012], [0.0135, 0.015], [0.0135, 0.004]], M.chrome, [0, 0, 0], 12);
    lathe(g, [[0.0128, 0.008], [0.0118, 0.018], [0.0075, 0.022], [0.0045, 0.028]], M.rubber);
    const arm = new THREE.Group();
    arm.position.set(x, 0.008, z);
    root.add(arm);
    mesh(new THREE.LatheGeometry(([[0.0032, 0], [0.0032, tall * 0.55], [0.0046, tall * 0.72], [0.0062, tall * 0.86], [0.006, tall * 0.95], [0, tall * 0.97]] as Pair[]).map(([a, b]) => new THREE.Vector2(a, b)), 28), M.gloss, [0, 0, 0], arm);
    return arm;
  }
  const brake = stick(-0.9747, 0.2886, 0.079), traction = stick(-0.4929, 0.2922, 0.085);
  // The horn's little lever beside them.
  mesh(plate(0.004, 0.018), M.rubber, [...at(-0.3805, 0.31), 0.0003], top);
  rod([-0.3805, -0.004, 0.31], [-0.3825, 0.043, 0.306], 0.0017, M.steel);
  mesh(new THREE.SphereGeometry(0.0098, 32, 22), M.gloss, [-0.3828, 0.048, 0.3055]);

  {
    // The plate of seven rocker switches, with the legends it shows.
    const g = flat(-0.2747, 0.2928, 0.0005);
    mesh(block(0.161, 0.2056, 0.002, 0.0008), M.plate, [0, 0, 0.0005], g);
    mesh(plate(0.161, 0.2056), printed(painted(1610, 2056, (c) => {
      const X = (x: number) => (x + 0.0805) * 10000, Y = (y: number) => (0.1028 - y) * 10000;
      c.strokeStyle = "rgba(190,200,205,0.5)"; c.lineWidth = 7; c.strokeRect(8, 8, 1594, 2040);
      c.fillStyle = "#e6e8e6"; c.textAlign = "center"; c.textBaseline = "middle";
      const say2 = (t: string, x: number, z: number, w: number, size = 56) => fillText(c, `600 ${size}px ${SANS}`, t, X(x + 0.2747), Y(0.2928 - z), w * 10000);
      say2("F.MANUAL", -0.326, 0.2815, 0.035); say2("AQUEC VIDRO", -0.2865, 0.2815, 0.037); say2("ILUM. SALÃO", -0.2465, 0.2815, 0.037);
      say2("RED. FAROIS", -0.33, 0.3665, 0.037); say2("FAROIS", -0.2945, 0.3665, 0.024); say2("COMP. DIRECTO", -0.259, 0.3665, 0.043); say2("ILUM. CAB.", -0.2175, 0.3665, 0.034);
      for (const [x, marks] of [[-0.3285, [["0", 0.248], ["2", 0.255]]], [-0.2912, [["1", 0.249], ["0", 0.256], ["2", 0.263]]], [-0.255, [["1", 0.252], ["0", 0.264]]]] as [number, [string, number][]][]) for (const [t, z] of marks) say2(`${t}-`, x - 0.0125, z, 0.01, 44);
      for (const x of [-0.3283, -0.2925, -0.256, -0.2199]) { say2("1-", x - 0.0125, 0.334, 0.01, 44); say2("0-", x - 0.0125, 0.341, 0.01, 44); }
    }), 0.1, true), [0, 0, 0.0019], g);
    const rockers: Pair[] = [[-0.3285, 0.249], [-0.2912, 0.2505], [-0.255, 0.2515], [-0.3283, 0.3365], [-0.2925, 0.3365], [-0.256, 0.337], [-0.2199, 0.3375]];
    for (const [x, z] of rockers) {
      const [gx, gy] = [x + 0.2747, 0.2928 - z];
      mesh(block(0.0148, 0.044, 0.003, 0.0008), M.black, [gx, gy, 0.002], g);
      for (const [dy, tip] of [[0.0095, -0.2], [-0.0095, 0.2]]) mesh(block(0.0125, 0.02, 0.009, 0.0015), M.satin, [gx, gy + dy, 0.006], g).rotation.x = tip;
      mesh(block(0.0125, 0.0006, 0.0005, 0.0002), M.white, [gx, gy, 0.0107], g);
      mesh(block(0.0125, 0.0035, 0.0016, 0.0005), M.steel, [gx, gy - 0.0212, 0.0036], g);
    }
    for (const x of [-0.0715, 0.0688]) for (const y of [0.0941, -0.0005, -0.094]) { mesh(disc(0.0052, 0.0014), M.chrome, [x, y, 0.0022], g); screw(g, x, y, 0.0026); }
  }

  // ── The panel ahead ────────────────────────────────────────────────────
  const main = leaning(PANELS.main, [[-0.8, 0], [-0.221, 0], [-0.1885, 0.1434], [-0.19, 0.156], [-0.8, 0.156]]);
  {
    const housing = flatShape([[-0.77, -0.001], [-0.548, 0.002], [-0.551, 0.14], [-0.77, 0.142]]);
    housing.holes.push(new THREE.Path([[-0.755, 0.021], [-0.755, 0.114], [-0.5625, 0.114], [-0.5625, 0.0215]].map(([x, y]) => new THREE.Vector2(x, y))));
    mesh(new THREE.ExtrudeGeometry(housing, { depth: 0.006, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 2 }), M.panel, [0, 0, 0], main);
    mesh(plate(0.193, 0.094), M.screen, [-0.6587, 0.0676, 0.0012], main);
    for (const [x, y, w, h] of [[-0.7565, 0.0676, 0.003, 0.097], [-0.561, 0.0676, 0.003, 0.097], [-0.6587, 0.1155, 0.198, 0.003], [-0.6587, 0.0197, 0.198, 0.003]]) mesh(block(w, h, 0.0035, 0.0008), M.black, [x, y, 0.006], main);
  }
  pushButton(main, -0.5246, 0.0437, M.blue, 0.012, 0.0155);
  selector(main, -0.4628, 0.0432, 0.06, 0.0155); selector(main, -0.384, 0.0437, 0.06, 0.0155);
  lathe(main, [[0.0265, 0], [0.026, 0.003], [0.0245, 0.0045], [0.0235, 0.02], [0.021, 0.0235], [0, 0.0235]], M.gloss, [-0.382, 0.1052, 0]);
  tag(main, -0.2975, 0.0157, 0.0398, 0.0172); tag(main, -0.5246, 0.0097, 0.0398, 0.0165); tag(main, -0.4624, 0.0112, 0.0398, 0.0165);
  // Dimmer scale for the big knob: a growing wedge, one word that reads, the rest too small to make out.
  mesh(plate(0.0248, 0.0783), printed(painted(248, 783, (c) => {
    c.fillStyle = "#e3dfcd"; c.fillRect(0, 0, 248, 783); c.fillStyle = "#17171a"; c.fillRect(10, 10, 228, 763);
    c.fillStyle = "#e3e1d6"; c.beginPath(); c.moveTo(66, 235); c.quadraticCurveTo(80, 120, 186, 105); c.lineTo(186, 178); c.quadraticCurveTo(110, 170, 66, 235); c.fill();
    c.textAlign = "center"; c.textBaseline = "middle"; fillText(c, `600 58px ${SANS}`, "LUZ", 124, 325);
  }), 0.12), [-0.4256, 0.0667, 0.0012], main);
  const speedo = round(main, -0.299, 0.0819, 0.0425, 0.0368, paintSpeed, [{ m: M.needle, from: 0.28, to: 0.9, w: 0.026 }]);
  boss(speedo, 0.0112);

  // ── The slanted panel, facing the Driver from the right ────────────────
  const slant = leaning(PANELS.slant, [[0, 0], [0.1876, 0], [0.1496, 0.2168], [-0.065, 0.1345]]);
  const pull = round(slant, 0.0985, 0.0745, 0.0445, 0.0368, paintEffort, [{ m: M.needle, from: 0.28, to: 0.9, w: 0.026 }]);
  boss(pull, 0.0112);
  pushButton(slant, 0.0105, 0.1285, M.red, 0.023, 0.0142); pushButton(slant, 0.0725, 0.155, M.yellow, 0.025, 0.0142); pushButton(slant, 0.1185, 0.1685, M.white, 0.019, 0.0142);
  pushButton(slant, 0.0424, 0.0769, M.satin, 0.03, 0.0142);
  tag(slant, 0.0385, 0.182, 0.0385, 0.0175).rotation.z = 0.32; tag(slant, 0.1, 0.194, 0.0385, 0.0175).rotation.z = 0.18; tag(slant, 0.105, 0.0165, 0.0385, 0.0175).rotation.z = 0.1;
  mesh(plate(0.034, 0.018), M.cream, [0.0, 0.094, 0.0008], slant).rotation.z = 0.36;
  bar([-0.4555, 0.003, 0.001], [-0.379, 0.032, 0.139], 0.0016, 0.0016, M.hood, 0.0004);
  // Its upper edge, as photographed: over both labels, and from the box's corner to the end of the hood.
  mesh(new THREE.ShapeGeometry(flatShape([[-0.048, 0.141], [0.1496, 0.2168], [0.1496, 0.2202], [-0.0165, 0.1809], [-0.019, 0.1643]])), M.panel, [0, 0, 0], slant);
  mesh(block(0.172, 0.004, 0.005, 0.0015), M.hood, [0.0666, 0.2016, 0], slant).rotation.z = 0.2325;

  // ── The box beside it ──────────────────────────────────────────────────
  const SPLIT = 0.105, box = leaning(PANELS.box, [[-0.1404, 0], [0.3927, 0], [0.3625, 0.2035], [-0.0682, 0.2085]]);
  mesh(block(0.004, 0.205, 0.003, 0.0006), M.under, [SPLIT, 0.1025, 0.0002], box);
  mushroom(box, -0.0208, 0.166, M.yellow, 0.0205, 0.028); mushroom(box, -0.0205, 0.0825, M.satin, 0.0205, 0.024);
  selector(box, 0.0481, 0.161, 0.5); pushButton(box, 0.0477, 0.0825, M.satin, 0.011);
  tag(box, -0.0208, 0.1188, 0.0376, 0.0168); tag(box, 0.0513, 0.1179, 0.0376, 0.0168, "SOM"); tag(box, -0.0212, 0.0361, 0.0376, 0.0172); tag(box, 0.0453, 0.0347, 0.0376, 0.0172, "MICROFONE");
  {
    // The second half, seen only from behind on 9635: a key lock and a meter whose scale cannot be read.
    const lock = new THREE.Shape([[-0.0335, -0.024], [-0.024, -0.0335], [0.024, -0.0335], [0.0335, -0.024], [0.0335, 0.024], [0.024, 0.0335], [-0.024, 0.0335], [-0.0335, 0.024]].map(([x, y]) => new THREE.Vector2(x, y)));
    mesh(new THREE.ExtrudeGeometry(lock, { depth: 0.004, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2 }), M.cream, [0.194, 0.111, 0], box);
    lathe(box, [[0.024, 0.005], [0.023, 0.022], [0.02, 0.025], [0.006, 0.025], [0.006, 0.021], [0, 0.021]], M.black, [0.192, 0.112, 0]);
    round(box, 0.3062, 0.107, 0.0445, 0.0305, onDial("#dcdacb", INK, (c) => { for (let i = 0; i <= 10; i++) line(c, deg(-150 + i * 12), i % 5 ? 0.78 : 0.7, 0.9, i % 5 ? 0.014 : 0.026); }), [{ m: M.needle, from: 0.1, to: 0.72, w: 0.028 }]).set(deg(-90));
    mesh(disc(0.0055, 0.004), M.black, [0.3062, 0.0505, 0.002], box);
  }
  {
    // Its top, the sloping side with a small dark window, and the ledge behind.
    const A: Vec = [-0.305, 0.194, 0.093], B: Vec = [0.126, 0.189, 0.095], C: Vec = [0.181, 0.173, -0.074], D: Vec = [0.228, 0.085, -0.146], E: Vec = [0.241, 0, -0.111], F: Vec = [0.156, 0, 0.169];
    quad(M.hood, [-0.306, 0.194, 0.093], B, C, [-0.306, 0.178, -0.074]); quad(M.hood, [-0.305, 0.178, -0.074], C, D, [-0.42, 0.105, -0.2]);
    quad(M.panel, B, F, E, D, C);
    quad(M.panel, [-0.2937, 0.1868, 0.0877], [-0.4232, 0.1155, -0.0883], [-0.42, 0.105, -0.2], [-0.305, 0.178, -0.074]);
    quad(M.hood, A, [-0.305, 0.178, -0.074], [-0.305, 0.174, -0.074], [-0.305, 0.187, 0.093]);
    bar(A, B, 0.005, 0.005, M.hood, 0.002); bar([-0.3769, 0, 0.1694], A, 0.004, 0.004, M.hood, 0.0015); bar(B, F, 0.005, 0.005, M.hood, 0.002);
    const n = new THREE.Vector3(0.925, 0.257, 0.279), pushed = (p: Vec, k: number): Vec => v(p).addScaledVector(n, k).toArray();
    const w: Vec[] = [[0.15, 0.138, 0.062], [0.193, 0.122, -0.067], [0.221, 0.045, -0.086], [0.175, 0.057, 0.056]];
    quad(M.gloss, ...w.map((p) => pushed(p, 0.0015)));
    w.forEach((p, i) => bar(pushed(p, 0.002), pushed(w[(i + 1) % 4], 0.002), 0.006, 0.006, M.steel, 0.0015));
    // On top: a pale cover plate either side of a joint.
    slab([[-0.255, 0.072], [-0.15, 0.072], [-0.15, -0.045], [-0.255, -0.045]], 0.197, 0.012, 0.0015, M.plate, (z) => (z - 0.09) * 0.095, 0.004);
    slab([[-0.142, 0.05], [0.08, 0.05], [0.08, -0.04], [-0.142, -0.04]], 0.197, 0.012, 0.0015, M.steel, (z) => (z - 0.09) * 0.095, 0.004);
    for (const [x, z] of [[-0.136, 0.043], [-0.136, -0.033], [0.074, 0.043], [0.074, -0.033]]) screw(flat(0, 0, 0.1965 + (z - 0.09) * 0.095), x, -z);
  }

  // ── Air gauges at the left ─────────────────────────────────────────────
  const gauges = leaning(PANELS.gauges, [[0, 0], [0.1322, 0], [0.1452, 0.0566], [0.1581, 0.2043], [0.0217, 0.2063]]);
  const hand = { from: 0, to: 0.88, w: 0.034, tail: 0.34 };
  const supply = round(gauges, 0.0882, 0.1525, 0.0425, 0.0355, paintAir(SUPPLY), [{ ...hand, m: M.white }, { ...hand, m: M.red }]);
  const cylinders = round(gauges, 0.0784, 0.0495, 0.0425, 0.0355, paintAir(CYLINDER), [{ ...hand, m: M.red }]);
  mesh(disc(0.0045, 0.002), M.red, [0, 0, 0.0045], supply.group); mesh(disc(0.0045, 0.002), M.red, [0, 0, 0.0045], cylinders.group);
  mesh(plate(0.028, 0.0055), printed(painted(560, 110, (c) => { c.fillStyle = "#d9dcd6"; c.textAlign = "center"; c.textBaseline = "middle"; fillText(c, `600 92px ${SANS}`, "CILINDROS", 280, 58, 550); }), 0.15, true), [0.133, 0.0838, 0.0012], gauges).rotation.z = 0.05;
  for (const [x, y] of [[0.0335, 0.192], [0.1435, 0.192], [0.0145, 0.0105], [0.141, 0.0145]]) { mesh(disc(0.0042, 0.0012), M.worn, [x, y, 0.0006], gauges); screw(gauges, x, y, 0.0012); }
  {
    const P0: Vec = [-1.1335, 0, 0.0937], P1: Vec = [-1.174, 0.172, -0.015], P2: Vec = [-1.056, 0.17, -0.084], P3: Vec = [-1.02, 0, 0.026], back1: Vec = [-1.185, 0.2, -0.08], back2: Vec = [-1.05, 0.2, -0.15];
    quad(M.pillar, P1, P2, back2, back1); quad(M.panel, P0, P1, back1, [-1.2, 0, -0.08]); quad(M.panel, P2, P3, [-1.03, 0, -0.12], back2);
    bar(P1, P2, 0.004, 0.004, M.hood, 0.0015);
  }
  {
    // The lamp on its flexible stalk, bent over the screen.
    const base = flat(-1.007, 0.052, 0.0004, -0.08);
    mesh(block(0.05, 0.027, 0.003, 0.001), M.black, [0, 0, 0.0015], base);
    const stalk = new THREE.CatmullRomCurve3(([[-1.012, 0, 0.051], [-1.016, 0.05, 0.05], [-0.995, 0.1, 0.042], [-0.93, 0.157, 0.02], [-0.8717, 0.17, 0.002], [-0.8, 0.177, 0.014], [-0.745, 0.171, 0.032], [-0.725, 0.163, 0.04]] as Vec[]).map(v));
    mesh(new THREE.TubeGeometry(stalk, 90, 0.0052, 12), M.gloss);
    const [a, b] = [v([-0.727, 0.164, 0.039]), v([-0.692, 0.146, 0.052])], head = mesh(new THREE.LatheGeometry(([[0.006, 0], [0.0068, 0.012], [0.011, 0.02], [0.0135, 0.043], [0.012, 0.044], [0, 0.036]] as Pair[]).map(([r, h]) => new THREE.Vector2(r, h)), 28), M.satin);
    head.position.copy(a); head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    // The microphone on the other stalk, resting in its holder on the pillar.
    const long = new THREE.CatmullRomCurve3(([[-0.279, 0.18, 0.052], [-0.28, 0.24, 0.035], [-0.282, 0.29, 0.02], [-0.268, 0.343, 0.0], [-0.24, 0.38, -0.035], [-0.205, 0.396, -0.07]] as Vec[]).map(v));
    mesh(new THREE.TubeGeometry(long, 90, 0.0058, 12), M.worn);
    for (let i = 0; i < 74; i++) { const t = i / 74, ring = mesh(new THREE.TorusGeometry(0.0059, 0.0009, 5, 14), M.steel, long.getPointAt(t).toArray()); ring.lookAt(root.localToWorld(long.getPointAt(Math.min(1, t + 0.01)))); }
    rod([-0.205, 0.396, -0.07], [-0.13, 0.397, -0.1], 0.013, M.black); rod([-0.13, 0.397, -0.1], [-0.088, 0.394, -0.112], 0.0155, M.cream); rod([-0.088, 0.394, -0.112], [-0.07, 0.392, -0.118], 0.0175, M.black);
    // A small socket stands on the sill beyond it.
    mesh(block(0.036, 0.04, 0.022, 0.002), M.black, [-0.23, 0.16, -0.195]); rod([-0.228, 0.14, -0.195], [-0.226, 0.118, -0.195], 0.004, M.steel);
  }

  // ── Hood and windscreen ────────────────────────────────────────────────
  const GLASS_FOOT: Pair = [0.103, -0.26], GLASS_TOP = 0.96, LEAN = 0.0907, pane = (x: number, y: number, out = 0): Vec => [x, y, GLASS_FOOT[1] + (y - GLASS_FOOT[0]) * LEAN - out];
  panel([-1.05, 0.142, -0.1], [-0.36, 0.142, -0.1], [-1.05, 0.133, -0.078], [-0.375, 0.133, -0.078], M.hood);
  panel([-1.05, 0.133, -0.078], [-0.375, 0.133, -0.078], [-1.05, 0.12, -0.08], [-0.375, 0.12, -0.08], M.hood);
  bar([-1.05, 0.127, -0.076], [-0.375, 0.127, -0.076], 0.014, 0.008, M.steel, 0.003);
  quad(M.hood, [-0.375, 0.133, -0.078], [-0.36, 0.142, -0.1], [-0.31, 0.137, -0.1], [-0.315, 0.128, -0.095]);
  quad(M.panel, [-1.05, 0.12, -0.08], [-0.375, 0.12, -0.08], [-0.315, 0.12, -0.095], [-0.42, 0.105, -0.12], [-1.05, 0.105, -0.12]);
  panel([-1.2, 0.09, -0.235], [0.1, 0.09, -0.235], [-1.2, 0.142, -0.1], [0.1, 0.142, -0.1], M.hood);
  panel([0.1, 0.09, -0.235], [WALL, 0.09, -0.235], [0.1, 0.0945, -0.128], [WALL, 0.0945, -0.128], M.hood);
  panel([-1.2, 0.108, -0.25], [WALL, 0.108, -0.25], [-1.2, 0.086, -0.235], [WALL, 0.086, -0.235], M.pillar);
  for (const x of [-0.98, -0.65, -0.3]) mesh(disc(0.004, 0.002), M.under, [...at(x, -0.17), 0.117], top);
  panel([0.2, 0.0945, -0.129], [WALL, 0.0945, -0.129], [0.2, -0.004, -0.117], [WALL, -0.004, -0.117], M.panel);
  for (const [x0, x1] of [[-1.13, -0.1], [0.1, 1.13]]) {
    // Each pane sits in a rounded rubber.
    const s = new THREE.Shape(), r = 0.09, [y0, y1] = [GLASS_FOOT[0], GLASS_TOP];
    const trace = (p: THREE.Path, g: number) => p.moveTo(x0 - g + r, y0 - g).lineTo(x1 + g - r, y0 - g).quadraticCurveTo(x1 + g, y0 - g, x1 + g, y0 - g + r).lineTo(x1 + g, y1 + g - r).quadraticCurveTo(x1 + g, y1 + g, x1 + g - r, y1 + g).lineTo(x0 - g + r, y1 + g).quadraticCurveTo(x0 - g, y1 + g, x0 - g, y1 + g - r).lineTo(x0 - g, y0 - g + r).quadraticCurveTo(x0 - g, y0 - g, x0 - g + r, y0 - g);
    trace(s, 0.022);
    const hole = new THREE.Path();
    trace(hole, 0); s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 }), p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) p.setZ(i, GLASS_FOOT[1] + (p.getY(i) - GLASS_FOOT[0]) * LEAN + p.getZ(i));
    g.computeVertexNormals();
    mesh(g, M.rubber);
    // The blind, rolled most of the way up.
    const low = 0.83;
    quad(M.under, pane(x0 + 0.03, y1 - 0.01, -0.035), pane(x1 - 0.03, y1 - 0.01, -0.035), pane(x1 - 0.03, low, -0.035), pane(x0 + 0.03, low, -0.035));
    bar(pane(x0 + 0.02, low, -0.036), pane(x1 - 0.02, low, -0.036), 0.012, 0.008, M.black, 0.003);
    bar(pane(x0, y1 + 0.02, -0.045), pane(x1, y1 + 0.02, -0.045), 0.055, 0.055, M.post, 0.02);
  }
  // Around the glass: posts at either side and the broad one between.
  panel([-0.1, 1.0, -0.12], [0.1, 1.0, -0.12], [-0.1, 0.1, -0.165], [0.1, 0.1, -0.165], M.post);
  for (const s of [-1, 1]) panel([s * 0.1, 1.0, s < 0 ? -0.2 : -0.12], [s * 0.1, 1.0, s < 0 ? -0.12 : -0.2], [s * 0.1, 0.1, s < 0 ? -0.27 : -0.165], [s * 0.1, 0.1, s < 0 ? -0.165 : -0.27], M.post);
  panel([-WALL, 1.12, 0.13], [-1.13, 1.12, -0.15], [-WALL, -0.01, 0.13], [-1.13, -0.01, -0.25], M.pillar);
  panel([1.13, 1.12, -0.15], [WALL, 1.12, 0.13], [1.13, -0.01, -0.25], [WALL, -0.01, 0.13], M.pillar);
  // The unused socket and its loose cable on the left-hand post.
  rod([-1.105, 0.36, -0.1], [-1.086, 0.285, -0.1], 0.019, M.cream); rod([-1.086, 0.285, -0.1], [-1.077, 0.255, -0.1], 0.014, M.cream); rod([-1.077, 0.255, -0.1], [-1.07, 0.19, -0.1], 0.011, M.black);
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[-1.05, 0.42, -0.12], [-1.03, 0.33, -0.11], [-1.045, 0.27, -0.1], [-1.09, 0.225, -0.09], [-1.12, 0.2, -0.08]] as Vec[]).map(v)), 50, 0.0055, 10), M.rubber);
  // Wipers rest just outside.
  for (const x of [-0.33, 0.56]) { rod(pane(x, 0.1, 0.06), pane(x, 0.5, 0.05), 0.0045, M.steel); rod(pane(x - 0.01, 0.3, 0.03), pane(x - 0.01, 0.7, 0.03), 0.0055, M.rubber); }

  // ── Under the desk ─────────────────────────────────────────────────────
  const FLOOR = -0.82;
  mesh(new THREE.BoxGeometry(0.24, 0.72, 0.5), M.under, [-1.14, -0.46, 0.18]); mesh(new THREE.BoxGeometry(0.29, 0.72, 0.42), M.under, [-0.335, -0.46, 0.19]);
  mesh(block(0.07, 0.045, 0.004, 0.002), M.worn, [-0.322, -0.205, 0.402]);
  mesh(new THREE.BoxGeometry(2 * WALL, 0.75, 0.02), M.under, [0, -0.47, 0.02]);
  mesh(new THREE.BoxGeometry(1.4, 0.72, 0.02), M.under, [0.53, -0.46, 0.25]);
  for (let i = 0; i < 11; i++) mesh(block(0.004, 0.42, 0.004, 0.001), M.panel, [-0.055 + i * 0.022, -0.32, 0.262]);
  {
    // A foot plate with the pedal in it, on a sloping step.
    panel([-0.98, -0.66, 0.03], [-0.5, -0.66, 0.03], [-0.98, -0.75, 0.3], [-0.5, -0.75, 0.3], M.floor);
    const foot = new THREE.Group();
    foot.position.set(-0.733, -0.7, 0.16); foot.rotation.x = -Math.PI / 2 + 0.32;
    root.add(foot);
    mesh(block(0.245, 0.135, 0.006, 0.002), M.worn, [0, 0, 0.005], foot);
    mesh(new THREE.SphereGeometry(0.026, 32, 16, 0, 7, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.5), M.steel, [0.05, -0.018, 0.008], foot);
  }

  // ── Walls, following the windows outside ───────────────────────────────
  type Hole = [z0: number, z1: number, y0: number, y1: number, r: number];
  const REAR = 1.63, CEIL = 1.12;
  function wall(side: 1 | -1, holes: Hole[]) {
    const outline = flatShape([[-0.1, FLOOR], [REAR, FLOOR], [REAR, CEIL], [-0.1, CEIL]]), g = new THREE.Group();
    g.position.x = side * WALL;
    root.add(g);
    const opening = ([a, b, c, d, r]: Hole, k: number) => new THREE.Shape().moveTo(a - k + r, c - k).lineTo(b + k - r, c - k).quadraticCurveTo(b + k, c - k, b + k, c - k + r).lineTo(b + k, d + k - r)
      .quadraticCurveTo(b + k, d + k, b + k - r, d + k).lineTo(a - k + r, d + k).quadraticCurveTo(a - k, d + k, a - k, d + k - r).lineTo(a - k, c - k + r).quadraticCurveTo(a - k, c - k, a - k + r, c - k);
    for (const h of holes) outline.holes.push(opening(h, 0));
    // Drawn as (z, y), then turned to stand along the Unit.
    const stand = (geometry: THREE.BufferGeometry, inward: number) => geometry.applyMatrix4(new THREE.Matrix4().set(0, 0, -side, -side * inward, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
    mesh(stand(new THREE.ExtrudeGeometry(outline, { depth: 0.05, bevelEnabled: false }), -0.05), M.wall, [0, 0, 0], g);
    for (const h of holes) {
      const seal = opening(h, 0.02);
      seal.holes.push(opening(h, 0));
      mesh(stand(new THREE.ExtrudeGeometry(seal, { depth: 0.008, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 }), 0), M.rubber, [0, 0, 0], g);
    }
  }
  const SLIM: Hole = [0.2, 0.465, 0.16, 0.8, 0.1];
  wall(-1, [SLIM, [0.66, 1.19, 0.06, 0.86, 0.07]]);
  wall(1, [SLIM, [0.745, 1.12, 0.08, 0.85, 0.06]]);
  bar([WALL - 0.006, FLOOR, 0.6], [WALL - 0.006, 1.0, 0.6], 0.012, 0.006, M.under, 0.002); bar([WALL - 0.006, FLOOR, 1.27], [WALL - 0.006, 1.0, 1.27], 0.012, 0.006, M.under, 0.002);
  // A black strip fills the gap beside the desk; a red curtain is tied back at the window's front.
  bar([-1.255, -0.002, 0.13], [-1.255, -0.002, 0.47], 0.014, 0.012, M.rubber, 0.003);
  {
    const tie = 0.3, N = 40, R = 26, folds = 5;
    const cloth = new THREE.PlaneGeometry(1, 1, N, R), p = cloth.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const t = p.getX(i) + 0.5, y = 0.1 + (p.getY(i) + 0.5) * 0.85, pinch = Math.exp(-(((y - tie) / 0.13) ** 2)), w = 0.11 * (1 - 0.5 * pinch);
      p.setXYZ(i, -1.226 + Math.sin(t * Math.PI * 2 * folds) * 0.013 * (1 - 0.4 * pinch), y, 0.208 - w / 2 + t * w);
    }
    cloth.computeVertexNormals();
    mesh(cloth, M.curtain);
    const strap = mesh(new THREE.TorusGeometry(0.034, 0.006, 8, 36).scale(0.6, 1, 2.0), M.strap, [-1.226, tie, 0.206]);
    strap.rotation.x = Math.PI / 2;
  }
  mesh(new THREE.PlaneGeometry(2 * WALL, CEIL - FLOOR), M.wall, [0, (CEIL + FLOOR) / 2, REAR]).rotation.y = Math.PI;
  mesh(new THREE.PlaneGeometry(2 * WALL, 1.9).rotateX(Math.PI / 2), M.ceiling, [0, CEIL, 0.75]);
  mesh(new THREE.PlaneGeometry(2 * WALL, 2.0).rotateX(-Math.PI / 2), M.floor, [0, FLOOR, 0.7]);
  panel([-WALL, CEIL, -0.08], [WALL, CEIL, -0.08], [-WALL, 0.985, -0.19], [WALL, 0.985, -0.19], M.ceiling);

  {
    // The right-hand desk's switch plate, as far as the photographs show it.
    const g = flat(0.44, 0.05, 0.0006);
    mesh(block(0.24, 0.15, 0.002, 0.004), M.worn, [0, 0, 0.0004], g);
    const button = (x: number, y: number, m: THREE.Material) => lathe(g, [[0.0125, 0.0012], [0.0125, 0.012], [0.0105, 0.014], [0, 0.0142]], m, [x, y, 0]);
    button(-0.073, -0.008, own(0xe08a12, 0.25, 0.3)); button(-0.026, -0.008, own(0xe08a12, 0.25, 0.3)); button(0.0225, -0.008, own(0x0f7d3c, 0.25, 0.3)); button(0.071, -0.008, own(0xc4221f, 0.25, 0.3));
    mesh(block(0.022, 0.018, 0.024, 0.002), M.black, [-0.042, 0.055, 0.012], g);
  }
  {
    // The seat's cushion, from its front edge in the photograph.
    const y = -0.35;
    mesh(block(0.55, 0.11, 0.46, 0.04), M.seat, [-0.835, y - 0.055, 0.675]);
    mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.36, 24), M.under, [-0.83, FLOOR + 0.18, 0.72]);
  }

  // Pushed away to pull harder, drawn back to brake harder.
  const LEAN_PER_NOTCH = deg(5);
  let brakeAt = 0, powerAt = 0;
  // What closes the last chinks to the outside: beside and over each blind, and in the corner of the sill at the right.
  for (const [x0, x1] of [[-1.13, -0.1], [0.1, 1.13]]) {
    const strip = (a: number, b: number, low: number, high: number, off: number, m: THREE.Material) => quad(m, pane(a, low, off), pane(b, low, off), pane(b, high, off), pane(a, high, off));
    strip(x0 - 0.022, x0 + 0.036, 0.82, GLASS_TOP + 0.01, -0.036, M.black); strip(x1 - 0.036, x1 + 0.022, 0.82, GLASS_TOP + 0.01, -0.036, M.black);
    strip(x0, x1, GLASS_TOP - 0.02, GLASS_TOP + 0.01, -0.034, M.under);
  }
  mesh(new THREE.BoxGeometry(0.06, 0.05, 0.004), M.under, [1.16, 0.097, -0.262]);

  return {
    group: cab, card: paper,
    seat: { behind: DESK.behind + EYE[2], up: DESK.up + EYE[1], right: EYE[0] },
    update(s, dt) {
      const i = read(s, dt);
      speedo.set(angleOf(SPEED, i.kmh));
      pull.set(angleOf(EFFORT, i.effort));
      supply.set(angleOf(SUPPLY, i.pipe)); supply.set(angleOf(SUPPLY, i.reservoir), 1);
      cylinders.set(angleOf(CYLINDER, i.cylinder));

      const k = 1 - Math.exp(-dt * 12), brakeTo = Math.min(0, s.notch) * LEAN_PER_NOTCH, powerTo = Math.max(0, s.notch) * LEAN_PER_NOTCH;
      const moving = Math.abs(brakeTo - brakeAt) + Math.abs(powerTo - powerAt) > 0.004;
      brakeAt += (brakeTo - brakeAt) * k;
      powerAt += (powerTo - powerAt) * k;
      brake.rotation.x = -brakeAt; traction.rotation.x = -powerAt;
      return moving;
    },
  };
};
