// CAB MODEL — CP UTE 2240, the driving position in 3D.
//
// MEASURED off one photograph, trainlogistic.com's "Mesa de Condução" of the series
// (T. Henriques & C. Amendoeira). Its camera was solved from the instrument plate's
// screws, the round speedometer and the sheet on the desk, taken as A5, which sets the
// scale. The indicators then come out at 22 mm, the display within 4 % of a 10.4-inch
// one, and the platform outside lies level with the desk, none of which was assumed.
//
// Left blank, because the photograph does not show them clearly: the kV numerals, the
// names of both air gauges, of the left-hand controls and of the drum's bands, the
// indicators' pictograms, the radio's type and most of the display's menu.
//
// ESTIMATED: the seat, the windscreen's centre and right-hand panes (off exterior
// photographs), the right wing past its buttons, the monitor's top and back, the
// walls and the controller's travel under power.
//
// Built in the desk's own metres: x right from the instrument plate's left screws, y up
// from the desktop, z towards the Driver from the foot of the instrument panel.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-ute-2240.ts";
import { angleOf, cabKit, grainMap, painted, printed, SANS, tile, wearMap } from "./cab-kit.ts";
import { displaysOn } from "./convel-displays.ts";
import { fillText } from "./lettering.ts";
import { cpMark } from "./shapes.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Paint, Plan, Vec } from "./cab-kit.ts";

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;

const EYE: Vec = [0.16, 0.51, 0.8];
const deg = THREE.MathUtils.degToRad;
const LEAN = deg(30.3);                                  // the whole panel leans back from the desk
const LEFT_TURN = deg(8.4), RIGHT_TURN = deg(-60.2);     // its wings turn in towards the Driver
const TOP = 0.281;                                       // up the slope to the bead along its crest
const DECK_Y = 0.246, GLASS_LOW = 0.2, GLASS_HIGH = 0.87;
const WALL: Pt = [-0.47, 2.51];

/** Where a scale runs; these faces are painted here, not by the kit. */
const scale = (from: number, to: number, start: number, sweep: number): DialFace =>
  ({ from, to, start, sweep, major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} });
const SPEED = scale(0, 150, 151, 235);
/** To 12 bar, as the hands then stand at 5 and 10 in the photograph; its numerals are not legible. */
const AIR = scale(0, 12, 118, 264);

// ── Lettering and pictograms, in metres with y down ──────────────────────
const WHITE = "#e8f1f6";
const write = (c: Ctx, text: string, x: number, y: number, h: number, weight = 600) => {
  c.save();
  c.translate(x, y);
  c.scale(h / 72, h / 72);
  c.textAlign = "center"; c.textBaseline = "alphabetic";
  fillText(c, `${weight} 100px ${SANS}`, text, 0, 36);
  c.restore();
};
/** The outlined label under a control, with its two lines where they can be read. */
const lozenge = (c: Ctx, x: number, y: number, w: number, h: number, ...lines: string[]) => {
  c.lineWidth = 0.0009;
  c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, h / 2); c.stroke();
  lines.forEach((t, i) => write(c, t, x, y + (i - (lines.length - 1) / 2) * 0.0072, 0.0042));
};
const bentText = (c: Ctx, text: string, x: number, y: number, r: number, from: number, to: number, h: number) => {
  [...text].forEach((ch, i) => {
    c.save();
    c.translate(x, y);
    c.rotate(deg(from + ((to - from) * i) / (text.length - 1)));
    write(c, ch, 0, -r, h, 700);
    c.restore();
  });
};
const stroke = (c: Ctx, ...pts: Pt[]) => { c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.stroke(); };
/** A coach end with its window, as the two coupling buttons show them. */
const coach = (c: Ctx, x: number, y: number) => {
  c.fillStyle = WHITE; c.fillRect(x - 0.0036, y - 0.006, 0.0072, 0.0125);
  c.fillStyle = "#15181b"; c.fillRect(x - 0.0024, y - 0.0044, 0.0048, 0.0046);
  c.fillStyle = WHITE;
};
/** The outline with four short strokes that stands on three sides of the pantograph switch. */
const outlineWithTicks = (c: Ctx, x: number, y: number, turn: number, ticks: number[]) => {
  c.save();
  c.translate(x, y); c.rotate(turn);
  c.lineWidth = 0.0011;
  c.strokeRect(-0.0105, -0.003, 0.021, 0.006);
  for (const t of ticks) for (const s of [-1, 1]) stroke(c, [s * 0.0045, t * 0.003], [s * 0.0045, t * 0.0072]);
  c.restore();
};

export default (P: TrainProfile): CabModel => {
  const read = createInstruments(P);
  const cab = new THREE.Group(), root = new THREE.Group();
  root.position.set(-EYE[0], -EYE[1], -EYE[2]);
  cab.add(root);

  const grain = grainMap(), wear = wearMap();
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const moulded = (color: number, roughness: number) => standard(color, roughness, 0, {
    bumpMap: tile(grain, 7), bumpScale: 0.12, roughnessMap: tile(wear, 1.7), side: THREE.DoubleSide,
  });
  const lamp = (color: number, lit = 0) => standard(color, 0.28, 0, { emissive: color, emissiveIntensity: lit });
  const M = {
    blue: moulded(0x0e74b0, 0.42),
    print: standard(0x0a80c6, 0.42, 0, { roughnessMap: tile(wear, 2), side: THREE.DoubleSide }),
    pillar: moulded(0x0c5786, 0.55),
    wall: moulded(0x4a87b8, 0.5),
    under: moulded(0x3b7fb6, 0.55),
    ceiling: moulded(0xa9aca8, 0.75),
    plate: standard(0x57545a, 0.78, 0.05, { roughnessMap: tile(wear, 2.3) }),
    frame: standard(0x9c9aa0, 0.42, 0.35, { roughnessMap: tile(wear, 2.3) }),
    deck: standard(0x262b31, 0.8, 0, { roughnessMap: tile(wear, 1.3), side: THREE.DoubleSide }),
    black: standard(0x0d0e10, 0.42),
    rubber: standard(0x08090a, 0.92, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x060608, 0.12, 0.1, { roughnessMap: tile(wear, 9) }),
    steel: standard(0xb4b5b2, 0.4, 0.55, { roughnessMap: tile(wear, 2.3) }),
    chrome: standard(0xd9dbdc, 0.14, 1),
    cream: standard(0xd8d4c6, 0.5),
    knob: standard(0xb9b5a4, 0.42),
    white: standard(0xe9e7de, 0.6, 0, { emissive: 0xe9e7de, emissiveIntensity: 0.2 }),
    redHand: standard(0xc01d1c, 0.6, 0, { emissive: 0xc01d1c, emissiveIntensity: 0.15 }),
    yellow: standard(0xe0b21c, 0.5, 0, { emissive: 0xe0b21c, emissiveIntensity: 0.25 }),
    green: standard(0x0c9a5a, 0.4),
    red: standard(0xc9241c, 0.3),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, bar, rod, panel, turned, slab, flat, screw } = cabKit(root, M, { deskY: 0 });

  /** A see-through sheet of lettering over part of a surface; `x0`, `y0` is its top left, y down. */
  function sheet(parent: THREE.Object3D, x0: number, y0: number, w: number, h: number, paint: Paint, lift = 0.0006, glow = 0.12, perMetre = 5200) {
    const map = painted(Math.round(w * perMetre), Math.round(h * perMetre), (c) => {
      c.setTransform(perMetre, 0, 0, perMetre, -x0 * perMetre, -y0 * perMetre);
      c.strokeStyle = c.fillStyle = WHITE; c.lineJoin = c.lineCap = "round";
      paint(c);
    });
    return mesh(plate(w, h), printed(map, glow, true), [x0 + w / 2, -y0 - h / 2, lift], parent);
  }

  // ── The panel: middle, screen side, and the wing at the Driver's right ──
  interface Side { foot: THREE.Vector3; along: THREE.Vector3; up: THREE.Vector3 }
  /** `proud`: how far the measured plate stands off the panel it is screwed to. */
  const side = (foot: Vec, turn: number, proud = 0): Side => ({
    foot: v(foot).add(v([Math.sin(turn) * Math.cos(LEAN), Math.sin(LEAN), Math.cos(turn) * Math.cos(LEAN)]).multiplyScalar(-proud)),
    along: v([Math.cos(turn), 0, -Math.sin(turn)]),
    up: v([-Math.sin(turn) * Math.sin(LEAN), Math.cos(LEAN), -Math.cos(turn) * Math.sin(LEAN)]),
  });
  const on = (s: Side, [a, h]: Pt, out = 0): Vec => s.foot.clone().addScaledVector(s.along, a).addScaledVector(s.up, h)
    .addScaledVector(s.along.clone().cross(s.up), out).toArray();
  /** A stretch of panel by its corners, and a frame on it measured (along, up) from its foot. */
  function face(s: Side, tl: Pt, tr: Pt, bl: Pt, br: Pt) {
    panel(on(s, tl), on(s, tr), on(s, bl), on(s, br), M.blue);
    const g = new THREE.Group();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(s.along, s.up, s.along.clone().cross(s.up)));
    g.position.copy(s.foot);
    root.add(g);
    return g;
  }
  const MAIN = side([0, 0, 0], 0, 0.003), LEFT = side([0.017, 0, 0], LEFT_TURN, 0.006), RIGHT = side([0.602, 0.0065, -0.0038], RIGHT_TURN);
  const main = face(MAIN, [-0.0045, TOP], [0.6865, TOP], [0.014, 0], [0.607, 0]);
  const left = face(LEFT, [-0.42, TOP], [0.0025, TOP], [-0.45, 0], [0, 0]);
  const right = face(RIGHT, [-0.081, 0.272], [0.47, 0.272], [0.002, -0.0075], [0.47, -0.0075]);

  // The rolled bead along the crest, and the grey deck behind it.
  const crest = new THREE.CatmullRomCurve3(([
    [-0.425, 0.247, -0.091], [-0.2, 0.2465, -0.123], [0, 0.245, -0.151], [0.3, 0.2415, -0.15], [0.48, 0.2375, -0.148], [0.62, 0.232, -0.146],
    [0.678, 0.2325, -0.126], [0.717, 0.234, -0.078], [0.773, 0.2355, 0.018], [0.823, 0.235, 0.109], [0.952, 0.2345, 0.335],
  ] as Vec[]).map(v), false, "catmullrom", 0.3);
  mesh(new THREE.TubeGeometry(crest, 160, 0.0118, 18), M.blue);
  // Behind the main panel it falls 5.5° to the glass; round the wing it is taken as level.
  const FALL = deg(5.5), deck = flat(0, -0.15, DECK_Y);
  deck.rotation.x -= FALL;
  const level = (outline: Plan) => new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z))));
  mesh(level([[0.6, -0.15], [0.67, -0.135], [0.71, -0.078], [0.765, 0.018], [0.945, 0.337], [1.02, 0.337], [1.02, -0.15]]).rotateX(-Math.PI / 2), M.deck, [0, DECK_Y, 0]);
  mesh(level([[-0.425, 0.05], [-0.2, 0.025], [0, 0], [1.02, 0], [1.02, -0.3], [-0.425, -0.3]]), M.deck, [0, 0, 0], deck);
  {
    mesh(level([[0.298, -0.055], [0.557, -0.035], [0.554, -0.105], [0.307, -0.122]]), M.frame, [0, 0, 0.0006], deck);
    for (let i = 0; i < 29; i++) {
      const k = i / 28;
      mesh(block(0.0026, 0.056 + 0.002 * k, 0.0006, 0.0002), M.white, [0.32 + i * 0.0079, 0.0875 - 0.0165 * k, 0.001], deck).rotation.z = -0.02;
    }
  }

  // ── Instrument plate ───────────────────────────────────────────────────
  /** A flat outline standing `z` off its frame. */
  const cut = (parent: THREE.Object3D, shape: THREE.Shape, m: THREE.Material, z: number) => mesh(new THREE.ShapeGeometry(shape, 12), m, [0, 0, z], parent);
  const rounded = (x0: number, y0: number, x1: number, y1: number, r: number) => turned([[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]], r);
  const DIAL: Pt = [0.0885, 0.1105], well = () => new THREE.Path().absarc(...DIAL, 0.06, 0, Math.PI * 2, true);
  const frame = rounded(-0.01, 0.0155, 0.5945, 0.2075, 0.014);
  frame.holes.push(well());
  mesh(new THREE.ExtrudeGeometry(frame, { depth: 0.002, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2 }), M.frame, [0, 0, 0], main);
  {
    const inner = rounded(0.0045, 0.031, 0.5805, 0.1925, 0.008);
    inner.holes.push(well());
    cut(main, inner, M.print, 0.0028);
    for (const [x, h] of [[0, 0.1105], [0.585, 0.1105], [0.295, 0.024], [0.295, 0.1972]]) mesh(new THREE.CircleGeometry(0.0105, 32), M.frame, [x, h, 0.0031], main);
    for (const [x, h] of [[0, 0.1972], [0.295, 0.1972], [0.585, 0.1972], [0, 0.1105], [0.585, 0.1105], [0, 0.024], [0.295, 0.024], [0.585, 0.024]]) screw(main, x, h, 0.0032);
  }

  const KN = { x: 0.3905, y: 0.1105 }, KV = { x: 0.5198, y: 0.121 }, BATTERY = { x: 0.5195, y: 0.0565 };
  sheet(main, 0.31, -0.19, 0.27, 0.15, (c) => {
    // Effort: braking up the left in fives from 10, traction up the right in eights.
    const taper = (from: number, to: number, colour: string) => {
      const N = 40, at = (i: number, r: number): Pt => { const a = deg(from + ((to - from) * i) / N); return [KN.x + r * Math.sin(a), -KN.y - r * Math.cos(a)]; };
      c.fillStyle = colour;
      c.beginPath();
      for (let i = 0; i <= N; i++) c.lineTo(...at(i, 0.0553));
      for (let i = N; i >= 0; i--) c.lineTo(...at(i, 0.0553 - 0.0004 - 0.0078 * (i / N)));
      c.fill();
    };
    taper(-7, -143, "#c4213f"); taper(7, 143, "#0f8f6d");
    c.strokeStyle = c.fillStyle = WHITE; c.lineWidth = 0.0013;
    stroke(c, [KN.x, -0.1585], [KN.x, -0.121]);
    write(c, "0", KN.x, -0.1636, 0.004); write(c, "kN", KN.x, -0.1145, 0.0062, 700);
    bentText(c, "Frenagem", KN.x, -KN.y, 0.0445, -86, -19, 0.0052); bentText(c, "Tracção", KN.x, -KN.y, 0.0445, 30, 86, 0.0052);
    const mark = (o: { x: number; y: number }, r: number, a: number, text: string) => write(c, text, o.x + r * Math.sin(deg(a)), -o.y - r * Math.cos(deg(a)), 0.0027, 500);
    for (let i = 0; i < 15; i++) { if (i % 2 === 0) mark(KN, 0.07, -5 - i * 10, String(10 + i * 5)); mark(KN, 0.07, 5 + i * 10, String(8 + i * 8)); }
    for (let i = 0; i < 21; i++) mark(BATTERY, 0.0525, -90 + i * 9, String(42 + i * 3));
    write(c, "kV", KV.x + 0.0005, -0.127, 0.0044, 700); write(c, "Volts", BATTERY.x + 0.0005, -0.0625, 0.0042, 700);
    c.lineWidth = 0.0012;
    c.beginPath(); c.arc(KV.x - 0.0008, -0.1285, 0.0187, deg(-118), deg(-62)); c.stroke();
    stroke(c, [KV.x - 0.0005, -0.147], [KV.x - 0.0052, -0.141], [KV.x + 0.002, -0.137]);
    c.beginPath(); c.arc(KV.x + 0.0025, -0.1368, 0.0017, 0, 7); c.fill();
    stroke(c, [0.5135, -0.0775], [0.518, -0.0775]); stroke(c, [0.518, -0.0815], [0.518, -0.0735]); stroke(c, [0.5205, -0.0797], [0.5205, -0.0753]); stroke(c, [0.5205, -0.0775], [0.5253, -0.0775]);
  }, 0.0034, 0.2, 7200);

  /** A ring of lamp bars: `at` gives each one's angle from the top, `lit` its colour. */
  function lampRing(o: { x: number; y: number }, r: number, long: number, at: number[], lit: (i: number) => number) {
    const ring = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.0027, long), new THREE.MeshBasicMaterial(), at.length), it = new THREE.Object3D();
    const dark = new THREE.Color(0x0b1016), colours = at.map((_, i) => new THREE.Color(lit(i)));
    at.forEach((a, i) => {
      it.position.set(o.x + r * Math.sin(deg(a)), o.y + r * Math.cos(deg(a)), 0.0037);
      it.rotation.z = -deg(a);
      it.updateMatrix();
      ring.setMatrixAt(i, it.matrix);
      ring.setColorAt(i, dark);
    });
    main.add(ring);
    let shown = "";
    return (from: number, to: number) => {
      if (shown === `${from} ${to}`) return;
      shown = `${from} ${to}`;
      colours.forEach((c, i) => ring.setColorAt(i, i >= from && i < to ? c : dark));
      ring.instanceColor!.needsUpdate = true;
    };
  }
  const half = Array.from({ length: 21 }, (_, i) => -90 + i * 9);
  const effort = lampRing(KN, 0.0605, 0.0072, Array.from({ length: 30 }, (_, i) => -145 + i * 10), (i) => (i < 15 ? 0xff3355 : 0x37d67a));
  const lineKv = lampRing(KV, 0.044, 0.0068, half, (i) => (i < 4 ? 0xff3a68 : 0x9fae3c)), batteryV = lampRing(BATTERY, 0.044, 0.0068, half, (i) => (i < 3 ? 0xff3a68 : 0x9fae3c));

  // ── Speedometer: a black bezel with a pale well, the face set back in it ─
  const speedo = new THREE.Group();
  speedo.position.set(...DIAL, 0.0002);
  main.add(speedo);
  /** Turned from a profile of (radius, height), listed from the middle outwards. */
  const lathe = (pts: Pt[], m: THREE.Material, parent: THREE.Object3D, sides = 72) => mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), sides).rotateX(Math.PI / 2), m, [0, 0, 0], parent);
  lathe([[0.0555, 0.0098], [0.058, 0.0125], [0.0632, 0.0135], [0.0668, 0.011], [0.0683, 0.006], [0.0683, 0]], M.gloss, speedo, 96);
  lathe([[0.0555, 0.0004], [0.0555, 0.0098]], standard(0xdfe2e2, 0.6, 0, { side: THREE.DoubleSide }), speedo, 96);
  mesh(new THREE.CircleGeometry(0.0556, 80), printed(painted(1024, 1024, (c) => {
    c.fillStyle = "#1b1c1e"; c.fillRect(0, 0, 1024, 1024);
    c.setTransform(512 / 0.0556, 0, 0, 512 / 0.0556, 512, 512);
    c.strokeStyle = c.fillStyle = "#f1f0ea";
    for (let n = 0; n <= 150; n += 5) {
      const a = angleOf(SPEED, n), big = n % 10 === 0;
      c.lineWidth = big ? 0.0021 : 0.0017;
      if (!big) c.strokeStyle = "#a9aaa6";
      stroke(c, [Math.cos(a) * (big ? 0.042 : 0.0455), Math.sin(a) * (big ? 0.042 : 0.0455)], [Math.cos(a) * (big ? 0.0522 : 0.0505), Math.sin(a) * (big ? 0.0522 : 0.0505)]);
      c.strokeStyle = "#f1f0ea";
      if (n % 20 === 0) write(c, String(n), Math.cos(a) * 0.0355, Math.sin(a) * 0.0355, 0.0076, 700);
    }
    write(c, "ABB", 0, 0, 0.0066, 800); write(c, "km/h", 0.0015, 0.0245, 0.005, 700);
    c.fillStyle = "#26272a"; c.fillRect(-0.0085, 0.031, 0.027, 0.016);
  }), 0.24), [0, 0, 0.0006], speedo);
  const pointer = new THREE.Group();
  pointer.position.z = 0.003;
  mesh(new THREE.ShapeGeometry(new THREE.Shape([[0.012, -0.0018], [0.041, -0.0018], [0.0465, 0], [0.041, 0.0018], [0.012, 0.0018]].map(([a, b]) => new THREE.Vector2(a, b)))), M.yellow, [0, 0, 0], pointer);
  speedo.add(pointer);
  // Three figures glow under the scale in the photograph, standing: taken to be the speed.
  const digits = painted(192, 80, () => {}), digitsCtx = (digits.image as HTMLCanvasElement).getContext("2d")!;
  mesh(plate(0.024, 0.01), new THREE.MeshBasicMaterial({ map: digits }), [0.005, -0.0385, 0.0012], speedo);
  mesh(new THREE.CircleGeometry(0.0555, 64), M.glass, [0, 0, 0.0096], speedo);
  let shownKmh = -1;
  const showKmh = (kmh: number) => {
    if (kmh === shownKmh) return;
    shownKmh = kmh;
    digitsCtx.fillStyle = "#220406"; digitsCtx.fillRect(0, 0, 192, 80);
    digitsCtx.fillStyle = "#ff2a30"; digitsCtx.textAlign = "center"; digitsCtx.textBaseline = "middle";
    fillText(digitsCtx, "700 66px ui-monospace, Menlo, monospace", String(kmh).padStart(3, "0"), 96, 44);
    digits.needsUpdate = true;
  };

  // ── Warning lamps, four across and five down ───────────────────────────
  const windowLamp = (row: number, column: number, colour?: string, draw?: Paint) => {
    const at: Vec = [0.1958 + column * 0.0336, 0.1575 - row * 0.0232, 0.0034];
    if (!colour) { mesh(plate(0.0256, 0.0145), M.gloss, at, main); return null; }
    const m = printed(painted(256, 145, (c) => { c.fillStyle = colour; c.fillRect(0, 0, 256, 145); c.fillStyle = c.strokeStyle = "rgba(60,0,0,0.75)"; draw?.(c); }), 0);
    mesh(plate(0.0256, 0.0145), m, at, main);
    return m;
  };
  const LIT: Record<string, [string, Paint?]> = {
    "1,0": ["#ff2a4d", (c) => { c.fillRect(66, 26, 40, 48); c.fillRect(160, 26, 40, 48); }],
    "3,2": ["#ff2a4d", (c) => { c.beginPath(); c.ellipse(128, 74, 48, 34, 0, 0, 7); c.fill(); c.fillStyle = "#ff8a9a"; c.beginPath(); c.arc(128, 74, 9, 0, 7); c.fill(); }],
    "2,3": ["#0fe04a"],
  };
  const lamps = new Map<string, THREE.MeshStandardMaterial | null>();
  for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) lamps.set(`${r},${c}`, windowLamp(r, c, ...(LIT[`${r},${c}`] ?? [])));
  const light = (key: string, lit: boolean) => { const m = lamps.get(key)!; m.emissiveIntensity = lit ? 0.75 : 0; m.color.setScalar(lit ? 0.35 : 0.05); };

  // ── The train-protection unit over it ──────────────────────────────────
  const unit = new THREE.Group();
  {
    unit.position.set(-0.0037, 0, 0); unit.rotation.z = -0.0155;       // hung slightly askew, as photographed
    main.add(unit);
    mesh(block(0.606, 0.048, 0.006, 0.0008), M.black, [0.2945, 0.2435, 0.0015], unit);
    mesh(block(0.603, 0.0375, 0.004, 0.0008), M.cream, [0.2935, 0.2405, 0.0035], unit);
    const part = (x0: number, x1: number, h0: number, h1: number, m: THREE.Material, d = 0.0015) => mesh(block(x1 - x0, h1 - h0, d, 0.0006), m, [(x0 + x1) / 2, (h0 + h1) / 2, 0.0055 + d / 2], unit);
    for (const [a, b] of [[0.014, 0.03], [0.199, 0.2145], [0.225, 0.2405], [0.356, 0.3705]]) part(a, b, 0.2275, 0.2595, M.black, 0.0008);
    part(0.046, 0.0768, 0.2305, 0.251, M.gloss); part(0.1525, 0.1885, 0.2305, 0.251, standard(0x0a2c26, 0.2));
    part(0.251, 0.267, 0.2275, 0.2475, M.black, 0.005); part(0.277, 0.2935, 0.2275, 0.247, standard(0x9d2432, 0.4), 0.005);
    for (const x of [0.097, 0.115, 0.133]) mesh(disc(0.0048, 0.002), M.steel, [x, 0.241, 0.0062], unit);
    for (const x of [0.3105, 0.337]) { mesh(disc(0.0115, 0.009, 0.0108), M.black, [x, 0.237, 0.0095], unit); mesh(block(0.0035, 0.021, 0.004, 0.001), M.black, [x, 0.237, 0.0155], unit).rotation.z = 0.5; }
    part(0.3815, 0.5565, 0.2265, 0.2515, M.black);
    // Thumbwheels, at the figures they show; the last is not legible.
    sheet(unit, 0.3815, -0.2515, 0.175, 0.025, (c) => {
      c.strokeStyle = "#33363a"; c.lineWidth = 0.0008;
      for (const [a, b] of [[0.389, 0.414], [0.426, 0.441], [0.45, 0.478], [0.488, 0.527], [0.538, 0.551]]) { c.fillStyle = "#050506"; c.fillRect(a, -0.2465, b - a, 0.0155); c.strokeRect(a, -0.2465, b - a, 0.0155); }
      c.fillStyle = "#e9e9e4";
      for (const [x, t] of [[0.396, "1"], [0.408, "2"], [0.4335, "1"], [0.458, "0"], [0.47, "8"], [0.495, "0"], [0.507, "8"], [0.5195, "5"]] as [number, string][]) write(c, t, x, -0.2385, 0.0052, 600);
    }, 0.0073, 0.15);
    screw(unit, 0.5705, 0.236, 0.0055);
  }

  // Microphone on its gooseneck.
  mesh(block(0.026, 0.05, 0.002, 0.0009), M.steel, [0.6235, 0.2005, 0.001], main);
  for (const h of [0.214, 0.187]) screw(main, 0.623, h, 0.002);
  mesh(disc(0.008, 0.012), M.black, [0.6245, 0.2, 0.007], main);
  {
    const neck = new THREE.CatmullRomCurve3(([on(MAIN, [0.6245, 0.2], 0.012), [0.606, 0.178, -0.08], [0.587, 0.18, -0.077], [0.5735, 0.202, -0.078], [0.5705, 0.24, -0.08], [0.572, 0.29, -0.08], [0.5805, 0.336, -0.08], [0.587, 0.361, -0.08]] as Vec[]).map(v));
    mesh(new THREE.TubeGeometry(neck, 120, 0.0052, 12), standard(0x17181a, 0.35, 0.5));
    const head = mesh(new THREE.CapsuleGeometry(0.0118, 0.026, 8, 24), M.rubber, [0.5915, 0.3785, -0.08]);
    head.rotation.z = -0.36;
  }

  // ── Screen side: a 10.4-inch display in a black surround ───────────────
  mesh(block(0.3125, 0.252, 0.006, 0.001), M.gloss, [-0.218, 0.1405, 0.003], left);
  for (const [x, h] of [[-0.3665, 0.237], [-0.0705, 0.2375], [-0.0705, 0.0455], [-0.3665, 0.0445]]) screw(left, x, h, 0.006);
  mesh(plate(0.219, 0.159), printed(painted(1314, 954, (c) => {
    const g = c.createLinearGradient(0, 0, 1314, 0);
    g.addColorStop(0, "#14406f"); g.addColorStop(1, "#0b1c3c");
    c.fillStyle = g; c.fillRect(0, 0, 1314, 954);
    c.setTransform(6000, 0, 0, 6000, 0.3275 * 6000, 0.224 * 6000);
    c.strokeStyle = "#3a6595"; c.lineWidth = 0.0006;
    stroke(c, [-0.32, -0.206], [-0.109, -0.206]); stroke(c, [-0.276, -0.223], [-0.276, -0.206]); stroke(c, [-0.175, -0.223], [-0.175, -0.206]);
    ([[178.5], [144.5, "Operacionalidade do comboio"], [111.3]] as [number, string?][]).forEach(([h, text]) => {
      c.fillStyle = "#0a4fa6"; c.strokeStyle = "#3f7fc4"; c.lineWidth = 0.0007;
      c.beginPath(); c.roundRect(-0.2955, -h / 1000 - 0.0137, 0.154, 0.0274, 0.0137); c.fill(); c.stroke();
      c.fillStyle = "#8fb4d8"; if (text) write(c, text, -0.2185, -h / 1000, 0.0043, 500);
    });
    c.fillStyle = "#0b56b4"; c.fillRect(-0.2388, -0.0888, 0.048, 0.0163);
    c.strokeStyle = "#082f63"; c.lineWidth = 0.0009; stroke(c, [-0.219, -0.0785], [-0.215, -0.0775], [-0.209, -0.0825]);
  }), 0.42), [-0.2182, 0.1445, 0.0063], left);
  mesh(plate(0.061, 0.0175), printed(painted(610, 175, (c) => {
    c.fillStyle = "#e9ebee"; c.fillRect(0, 0, 610, 175);
    c.fillStyle = "#1d2a55"; c.textAlign = "center"; c.textBaseline = "middle";
    ["A", "L", "S", "T", "", "M"].forEach((t, i) => fillText(c, `700 124px ${SANS}`, t, [92, 172, 252, 330, 420, 520][i], 92));
    c.strokeStyle = "#c8452e"; c.lineWidth = 15; c.beginPath(); c.arc(424, 88, 40, 0, 7); c.stroke();
  }), 0.15), [-0.22, 0.247, 0.0064], left);
  mesh(block(0.078, 0.012, 0.0015, 0.0005), M.black, [-0.219, 0.038, 0.0065], left);
  for (const x of [-0.2422, -0.2194, -0.1967]) mesh(disc(0.0026, 0.001), M.white, [x, 0.038, 0.0076], left);
  // The end cheek, a rounded return to the cab side.
  bar(on(LEFT, [-0.4275, TOP]), on(LEFT, [-0.4575, 0]), 0.026, 0.03, M.blue, 0.01);

  // ── The wing: two air gauges, the radio, the door and warning buttons ──
  const gauge = (x: number, h: number, hands: { m: THREE.Material; to: number }[]) => {
    const g = new THREE.Group(), R = 0.0418;
    g.position.set(x, h, 0);
    right.add(g);
    lathe([[0.0352, 0.003], [0.0362, 0.0058], [0.0382, 0.0068], [0.0405, 0.0056], [R, 0.003], [R, 0]], M.gloss, g);
    mesh(new THREE.CircleGeometry(0.0354, 64), printed(painted(768, 768, (c) => {
      c.fillStyle = "#121315"; c.fillRect(0, 0, 768, 768);
      c.setTransform(384, 0, 0, 384, 384, 384);
      c.strokeStyle = c.fillStyle = "#dfe0da";
      for (let bars = 0; bars <= 12; bars += 0.5) {
        const a = angleOf(AIR, bars), big = bars % 1 === 0;
        c.lineWidth = big ? 0.05 : 0.025;
        stroke(c, [Math.cos(a) * 0.74, Math.sin(a) * 0.74], [Math.cos(a) * (big ? 0.93 : 0.86), Math.sin(a) * (big ? 0.93 : 0.86)]);
        if (big) { c.beginPath(); c.arc(Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.032, 0, 7); c.fill(); }
      }
    }), 0.24), [0, 0, 0.0012], g);
    const arms = hands.map(({ m, to }, i) => {
      const arm = new THREE.Group();
      arm.position.z = 0.0026 + i * 0.0012;
      mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.0095, -0.0019], [0, -0.0014], [to, -0.0005], [to, 0.0005], [0, 0.0014], [-0.0095, 0.0019]].map(([a, b]) => new THREE.Vector2(a, b)))), m, [0, 0, 0], arm);
      mesh(disc(0.0036, 0.001), m, [0, 0, 0], arm);
      g.add(arm);
      return arm;
    });
    mesh(new THREE.CircleGeometry(0.0354, 48), M.glass, [0, 0, 0.0056], g);
    return (value: number, i = 0) => { arms[i].rotation.z = -angleOf(AIR, value); };
  };
  const pipes = gauge(0.0108, 0.1829, [{ m: M.redHand, to: 0.024 }, { m: M.white, to: 0.027 }]), cylinder = gauge(0.0406, 0.0867, [{ m: M.white, to: 0.027 }]);

  /** A lit push-button in its black collar. */
  const button = (parent: THREE.Object3D, x: number, y: number, m: THREE.Material, high = 0.0045, r = 0.0165) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    parent.add(g);
    lathe([[0.0125, high - 0.001], [0.0135, high], [r - 0.0015, high - 0.0008], [r, high * 0.35], [r, 0]], M.gloss, g, 40);
    mesh(new THREE.SphereGeometry(0.018, 32, 10, 0, 7, 0, 0.77).rotateX(Math.PI / 2).translate(0, 0, -0.0145).scale(1, 1, 0.8), m, [0, 0, high], g);
    return g;
  };
  {
    // Its own plate, running on past the edge of the photograph.
    const outline = turned([[0.2705, -0.0055], [0.3895, -0.0055], [0.4215, -0.2395], [0.2705, -0.2395]], 0.007), inner = turned([[0.2805, -0.0155], [0.3815, -0.0155], [0.411, -0.2295], [0.2805, -0.2295]], 0.006);
    mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.0018, bevelEnabled: true, bevelSize: 0.0005, bevelThickness: 0.0005, bevelSegments: 2 }), M.plate, [0, 0, 0], right);
    cut(right, inner, M.print, 0.0026);
    for (const [x, h] of [[0.2795, 0.0145], [0.3825, 0.0145], [0.412, 0.2305], [0.2795, 0.2305]]) screw(right, x, h, 0.0024);
    const buttons = new THREE.Group();
    buttons.position.z = 0.0026;
    right.add(buttons);
    button(buttons, 0.306, 0.1985, lamp(0x0a8f2c, 0.1)); button(buttons, 0.3095, 0.1275, lamp(0xdfe4e4)); button(buttons, 0.375, 0.1275, lamp(0xdfe4e4));
    button(buttons, 0.309, 0.0555, lamp(0xd98e0a, 0.12)); button(buttons, 0.361, 0.0545, lamp(0xa8101a, 0.1));
    sheet(right, -0.03, -0.25, 0.44, 0.245, (c) => {
      // Two lines each, the upper gauge's first in red, none legible.
      lozenge(c, 0.0075, -0.2325, 0.06, 0.0185); lozenge(c, 0.0455, -0.0365, 0.031, 0.0185);
      c.lineWidth = 0.0009;
      for (const s of [-1, 1]) { c.strokeRect(0.3075 + s * 0.006 - 0.0045, -0.1735, 0.009, 0.0115); c.strokeRect(0.3075 + s * 0.006 - 0.0025, -0.1715, 0.005, 0.004); }
    }, 0.003);
  }
  {
    const radio = new THREE.Group();
    radio.position.set(0.1895, 0.1257, -0.004);
    right.add(radio);
    mesh(block(0.1635, 0.183, 0.009, 0.0014), M.cream, [-0.0042, -0.0002, 0.0045], radio);
    const KEY_X = [0.121, 0.1395, 0.1575, 0.176, 0.2035, 0.2215, 0.2395], KEY_Y = [0.1115, 0.0925, 0.074, 0.055];
    mesh(plate(0.161, 0.1805), printed(painted(1288, 1444, (c) => {
      c.fillStyle = "#d9d5c8"; c.fillRect(0, 0, 1288, 1444);
      c.setTransform(8000, 0, 0, 8000, -0.0988 * 8000, 0.21355 * 8000);
      c.strokeStyle = "#4a4a48"; c.lineWidth = 0.0007;
      c.beginPath(); c.roundRect(0.103, -0.209, 0.154, 0.042, 0.005); c.stroke();
      c.beginPath(); c.roundRect(0.103, -0.135, 0.154, 0.0985, 0.005); c.stroke();
      c.lineWidth = 0.0014; c.beginPath(); c.arc(0.228, -0.181, 0.021, deg(-95), deg(-25)); c.stroke();
      for (let i = 0; i < 11; i++) { c.fillStyle = i === 8 ? "#d98a92" : "#8f938a"; c.fillRect(0.1245 + i * 0.01085, -0.1293, 0.0062, 0.0055); }
      c.fillStyle = "#b98a2c"; c.fillRect(0.1125, -0.1008, 0.0535, 0.0355);
      c.fillStyle = "#3f7d2c"; c.fillRect(0.1125, -0.0653, 0.0355, 0.019);
    }), 0.06), [-0.0042, -0.0002, 0.0091], radio);
    const at = (x: number, h: number, z: number): Vec => [x - 0.1835, h - 0.1235, z];
    mesh(plate(0.0185, 0.0105), new THREE.MeshStandardMaterial({ roughness: 0.6, transparent: true, map: painted(370, 210, (c) => { c.scale(370, 370); cpMark(c, 0.5, 0.27, 0.95); c.globalCompositeOperation = "source-in"; c.fillStyle = "#1a1a1a"; c.fillRect(0, 0, 1, 1); }) }), at(0.2255, 0.1575, 0.0094), radio);
    mesh(block(0.062, 0.0195, 0.0012, 0.0005), standard(0x0b2f22, 0.18), at(0.157, 0.149, 0.0096), radio);
    mesh(block(0.079, 0.036, 0.002, 0.001), M.black, at(0.172, 0.1855, 0.01), radio);
    const key = (x: number, h: number, w: number, d: number, m: THREE.Material, tall = 0.0035) => mesh(block(w, d, tall, 0.0012), m, at(x, h, 0.009 + tall / 2), radio);
    const orange = standard(0xc8490c, 0.4), orangeLit = lamp(0xf05a0a, 0.25), keyYellow = standard(0xd2ad16, 0.45), keyRed = standard(0xc8242a, 0.45);
    key(0.1465, 0.1935, 0.0175, 0.0135, standard(0x20439c, 0.4), 0.006); key(0.169, 0.1935, 0.0195, 0.0145, orange, 0.006); key(0.1925, 0.1935, 0.0195, 0.0145, orangeLit, 0.006);
    key(0.1465, 0.1768, 0.0205, 0.0145, orangeLit, 0.006); key(0.169, 0.1768, 0.0195, 0.0145, orange, 0.006); key(0.192, 0.1768, 0.0165, 0.0135, standard(0x0a7a44, 0.4), 0.006);
    mesh(block(0.022, 0.02, 0.014, 0.002), M.black, at(0.1165, 0.1845, 0.016), radio); mesh(block(0.016, 0.0135, 0.004, 0.002), M.red, at(0.1165, 0.1845, 0.0245), radio);
    mesh(disc(0.0135, 0.013, 0.012), M.black, at(0.229, 0.1845, 0.0155), radio); mesh(disc(0.0085, 0.005, 0.008), standard(0xb79a3a, 0.4), at(0.229, 0.1845, 0.0245), radio);
    KEY_Y.forEach((h, r) => KEY_X.forEach((x, k) => {
      if (r === 0 && (k === 1 || k === 2)) return;
      key(x, h, 0.0125, 0.0135, r === 0 && k === 3 ? M.cream : r === 1 && k < 3 ? keyRed : keyYellow, 0.0022);
    }));
    sheet(radio, 0.0125, -0.0035, 0.052, 0.078, (c) => {
      c.fillStyle = "#4a3c08";
      "123456789 0 ".split("").forEach((t, i) => write(c, t, KEY_X[4 + (i % 3)] - 0.1835, 0.1235 - KEY_Y[Math.floor(i / 3)], 0.0055, 600));
    }, 0.0114, 0.05);
    for (const x of [0.129, 0.232]) for (const h of [0.206, 0.0385]) screw(radio, ...(at(x, h, 0).slice(0, 2) as Pt), 0.0092);
  }

  // ── Desk: the measured surface is its plates', which stand 2 mm off it ───
  slab([[WALL[0], -0.03], [WALL[1], -0.03], [WALL[1], 0.395], [WALL[0], 0.395]], -0.0022, 0.103, 0.018, M.blue);
  mesh(new THREE.BoxGeometry(WALL[1] - WALL[0], 0.0016, 0.001), M.rubber, [(WALL[0] + WALL[1]) / 2, -0.021, 0.3952]);
  mesh(new THREE.BoxGeometry(WALL[1] - WALL[0], 0.006, 0.39), M.rubber, [(WALL[0] + WALL[1]) / 2, -0.108, 0.19]);
  mesh(new THREE.BoxGeometry(WALL[1] - WALL[0], 1.1, 0.03), M.under, [(WALL[0] + WALL[1]) / 2, -0.6, 0.14]);
  mesh(block(0.105, 0.092, 0.05, 0.012), M.black, [-0.243, -0.066, 0.412]);
  /** A grey plate screwed to the desk, with blue panels let into it. */
  const deskPlate = (outline: Plan, inlays: Plan[], corner: number, screws: Plan) => {
    slab(outline, -0.0002, 0.003, 0.0006, M.plate, undefined, corner);
    const g = flat(0, 0);
    for (const p of inlays) cut(g, turned(p, 0.007), M.print, 0);
    for (const [x, z] of screws) screw(g, x, -z);
  };
  deskPlate([[-0.06, 0.007], [0.5465, 0.007], [0.5465, 0.1132], [-0.06, 0.1132]], [[[-0.0455, 0.0215], [0.5355, 0.0215], [0.5355, 0.1125], [-0.0455, 0.1125]]], 0.008,
    [[-0.0485, 0.019], [0.101, 0.021], [0.2485, 0.021], [0.396, 0.021], [0.5385, 0.0195]]);
  deskPlate([[-0.288, 0.1135], [0.6585, 0.1135], [0.7215, 0.2175], [0.639, 0.371], [-0.288, 0.3725]],
    [[[-0.2735, 0.1285], [0.002, 0.1285], [0.002, 0.3595], [-0.2735, 0.3595]], [[0.4525, 0.128], [0.6545, 0.128], [0.7035, 0.216], [0.628, 0.3595], [0.4525, 0.3595]]], 0.008,
    [[-0.2755, 0.122], [-0.142, 0.126], [-0.283, 0.269], [-0.0885, 0.364], [0.0915, 0.365], [0.27, 0.364], [0.4495, 0.363], [0.634, 0.3565], [0.714, 0.2195], [0.6255, 0.126]]);

  const desk = flat(0, 0, 0.0002);
  sheet(desk, -0.47, 0.03, 1.2, 0.335, (c) => {
    const pill = (x: number, z: number, w: number, h: number) => { c.lineWidth = 0.0007; c.beginPath(); c.roundRect(x - w / 2, z - h / 2, w, h, h / 2); c.stroke(); };
    pill(0.0115, 0.0525, 0.106, 0.026); pill(0.0115, 0.0915, 0.106, 0.026); pill(0.0932, 0.072, 0.0265, 0.066); pill(0.1343, 0.072, 0.0265, 0.066); pill(0.402, 0.072, 0.078, 0.026);
    write(c, "Arranque", 0.003, 0.0485, 0.0042); write(c, "Automático", 0.003, 0.0565, 0.0042);
    write(c, "Reconhecimento", 0.003, 0.0875, 0.0042); write(c, "de avaria", 0.003, 0.0965, 0.0042);
    lozenge(c, 0.4845, 0.1095, 0.044, 0.018, "Ocupação", "Cabina"); lozenge(c, 0.5805, 0.0825, 0.054, 0.0205, "Regulação", "Retrovisores");
    lozenge(c, 0.47, 0.1455, 0.0305, 0.0165, "Marcha", "à Frente"); lozenge(c, 0.4695, 0.2645, 0.0305, 0.0165, "Marcha", "Atrás");
    // Not legible: the mushroom's, the amber lamp's and the three along the near edge.
    lozenge(c, -0.378, 0.234, 0.044, 0.018); lozenge(c, -0.1815, 0.1785, 0.05, 0.0185); lozenge(c, -0.2005, 0.3475, 0.04, 0.0175); lozenge(c, -0.1185, 0.3475, 0.04, 0.0175); lozenge(c, -0.055, 0.323, 0.039, 0.0175);
    for (const [x, z] of [[0.4575, 0.207], [0.4575, 0.2135]]) { c.beginPath(); c.arc(x, z, 0.0016, 0, 7); c.fill(); }
    coach(c, 0.5235, 0.3455); coach(c, 0.5325, 0.3455); coach(c, 0.5975, 0.3445); coach(c, 0.615, 0.3445);
    outlineWithTicks(c, 0.5385, 0.264, Math.PI / 2, [1]); outlineWithTicks(c, 0.597, 0.2635, Math.PI / 2, [-1]); outlineWithTicks(c, 0.5675, 0.302, Math.PI / 2, [-1, 1]);
    // The independent brake: more towards the Driver, red at the end.
    c.fillStyle = "#d8dade"; c.beginPath(); c.moveTo(-0.079, 0.186); c.lineTo(-0.0775, 0.292); c.lineTo(-0.0925, 0.292); c.fill();
    c.fillStyle = "#b81e2c"; c.fillRect(-0.0945, 0.292, 0.0185, 0.0165);
  }, 0.0002, 0.1, 3400);

  // Two rows of 22 mm indicators. The one lit amber in the photograph stays lit.
  {
    const cap = new THREE.SphereGeometry(0.0165, 32, 8, 0, 7, 0, 0.73).rotateX(Math.PI / 2).translate(0, 0, -0.0123).scale(1, 1, 0.7);
    const W = 0xd9dcda, G = 0x0a8a55, Y = 0xd6b21c, O = 0xe08a16, L = 0x9fa9bd;
    const rows: [number, number, number[]][] = [[0.0525, 0.0525, [W, W, W, W, W, 0xf7b51c, Y, Y]], [0.0535, 0.0915, [G, W, W, G, Y, L, O, Y]]];
    for (const [x0, z, colours] of rows) colours.forEach((colour, i) => mesh(cap, lamp(colour, colour === 0xf7b51c ? 0.45 : 0.05), [x0 + i * 0.0408, -z, 0], desk));
    mesh(cap, lamp(0xb8152a, 0.05), [0.3765, -0.072, 0], desk);
    lathe([[0.011, 0.0008], [0.0126, 0.0008], [0.0126, 0]], M.white, desk, 40).position.set(0.3765, -0.072, 0);
    mesh(disc(0.004, 0.001), M.black, [0.0535, -0.0915, 0.0034], desk);
  }
  // Cab key in its lock, the others hanging from it.
  {
    const lock = new THREE.Group();
    lock.position.set(0.4815, -0.071, 0);
    desk.add(lock);
    lathe([[0.0155, 0.0024], [0.0262, 0.0024], [0.0268, 0]], M.white, lock, 56);
    mesh(disc(0.0155, 0.002), M.gloss, [0, 0, 0.001], lock); mesh(disc(0.0085, 0.022), M.steel, [0, 0, 0.011], lock);
    mesh(block(0.022, 0.0035, 0.024, 0.0015), M.steel, [-0.002, 0.002, 0.034], lock).rotation.y = 0.2;
    /** A flat key or its fob between two points, round at both ends. */
    const fob = (from: Pt, to: Pt, y: number, w: number, m: THREE.Material) => {
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const it = mesh(new THREE.ExtrudeGeometry(rounded(-w / 2, 0, w / 2, long, w * 0.42), { depth: 0.002, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2 }), m, [from[0], -from[1], y], desk);
      it.rotation.z = -Math.atan2(to[1] - from[1], to[0] - from[0]) - Math.PI / 2;
    };
    const brown = standard(0x4a2a1c, 0.4);
    fob([0.4865, 0.082], [0.4355, 0.047], 0.021, 0.0245, M.white); fob([0.4435, 0.076], [0.4565, 0.13], 0.007, 0.0225, standard(0xe8850f, 0.45));
    fob([0.44, 0.079], [0.398, 0.12], 0.004, 0.012, brown); fob([0.435, 0.07], [0.39, 0.0475], 0.013, 0.008, M.steel); fob([0.392, 0.049], [0.368, 0.033], 0.013, 0.011, brown);
  }
  mesh(block(0.0425, 0.0435, 0.008, 0.002), M.black, [0.5805, -0.047, 0.003], desk);
  mesh(disc(0.0115, 0.006, 0.0095), M.rubber, [0.5805, -0.047, 0.0095], desk);
  for (const a of [0, 1, 2, 3]) mesh(block(0.006, 0.006, 0.0015, 0.0006), M.steel, [0.5805 + Math.cos(a * Math.PI / 2) * 0.0155, -0.047 + Math.sin(a * Math.PI / 2) * 0.0155, 0.0073], desk);

  button(desk, 0.532, -0.3175, lamp(0xf2ad10, 0.3)); button(desk, 0.609, -0.317, lamp(0x0a6f3a, 0.08));
  const alert = lamp(0xb8660c, 0.05);
  button(desk, -0.183, -0.1505, alert);
  button(desk, -0.1165, -0.3225, lamp(0xf0980c, 0.2), 0.0125);

  /** A turn-switch whose handle ends in a point. */
  const pointerSwitch = (x: number, z: number, m: THREE.Material, turn: number) => {
    const g = new THREE.Group();
    g.position.set(x, -z, 0); g.rotation.z = turn;
    desk.add(g);
    mesh(disc(0.0165, 0.004, 0.0155), M.gloss, [0, 0, 0.002], g);
    mesh(disc(0.0118, 0.008, 0.011), m, [0, 0, 0.007], g);
    const grip = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.0058, -0.0105], [0.0058, -0.0105], [0.0062, 0.002], [0.0012, 0.0225], [-0.0012, 0.0225], [-0.0062, 0.002]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.0055, bevelEnabled: true, bevelSize: 0.0011, bevelThickness: 0.0011, bevelSegments: 3 });
    mesh(grip, m, [0, 0, 0.009], g);
  };
  pointerSwitch(0.615, 0.17, M.green, -0.03); pointerSwitch(0.6425, 0.221, M.gloss, -0.03);
  {
    const g = new THREE.Group();
    g.position.set(-0.2035, -0.3225, 0);
    desk.add(g);
    lathe([[0, 0.0045], [0.0145, 0.0042], [0.0172, 0.0025], [0.0172, 0]], M.black, g, 40); mesh(block(0.0042, 0.013, 0.021, 0.0016), M.black, [0, 0, 0.0145], g).rotation.z = 0.5;
  }
  {
    const g = new THREE.Group();
    g.position.set(0.5695, -0.2645, 0);
    desk.add(g);
    mesh(disc(0.0168, 0.005, 0.0155), M.gloss, [0, 0, 0.0025], g); mesh(block(0.0245, 0.019, 0.011, 0.0022), M.black, [0, 0, 0.01], g);
  }
  // The reverser: a faceted cone on a round base, its top a flat disc.
  {
    const g = new THREE.Group();
    g.position.set(0.5005, -0.201, 0);
    desk.add(g);
    lathe([[0, 0.0105], [0.034, 0.0105], [0.0405, 0.0095], [0.043, 0.006], [0.043, 0]], M.knob, g, 64);
    const facets = standard(0xb9b5a4, 0.4, 0, { flatShading: true });
    mesh(new THREE.CylinderGeometry(0.0195, 0.0385, 0.0165, 6).rotateX(Math.PI / 2), facets, [0, 0, 0.0175], g).rotation.z = deg(12);
    lathe([[0, 0.0268], [0.016, 0.0268], [0.0185, 0.0258], [0.0195, 0.024]], M.knob, g, 48);
  }
  // The emergency mushroom at the far left.
  {
    const g = flat(-0.387, 0.192, 0);
    mesh(disc(0.035, 0.0025), M.chrome, [0, 0, 0.0012], g); mesh(disc(0.0165, 0.011, 0.0145), M.rubber, [0, 0, 0.006], g); mesh(disc(0.0062, 0.016), M.chrome, [0, 0, 0.018], g);
    lathe([[0, 0.04], [0.012, 0.0388], [0.0188, 0.0355], [0.0215, 0.0312], [0.02, 0.0278], [0.0125, 0.0225], [0, 0.0215]], M.red, g, 48);
  }
  // Pen tray along the foot of the screen, with the pen.
  bar([-0.352, -0.0018, 0.0845], [-0.187, -0.0018, 0.0605], 0.02, 0.0016, M.blue, 0.0007);
  rod([-0.34, 0.0045, 0.0845], [-0.2, 0.0045, 0.0645], 0.0034, standard(0x14225f, 0.35));
  bar([-0.263, 0.0047, 0.0735], [-0.24, 0.0047, 0.0702], 0.0074, 0.0074, M.white, 0.0034);

  // ── The papers it was photographed with, their print too small to read ──
  {
    const paper = (outline: Plan, y: number, paint: Paint) => {
      const xs = outline.map(([x]) => x), zs = outline.map(([, z]) => z), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0;
      const g = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)))), uv = g.getAttribute("uv"), p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x0) / w, 1 + (p.getY(i) + z0) / h);
      mesh(g, printed(painted(Math.round(w * 5000), Math.round(h * 5000), (c) => {
        c.fillStyle = "#d9dadf"; c.fillRect(0, 0, w * 5000, h * 5000);
        c.setTransform(5000, 0, 0, 5000, -x0 * 5000, -z0 * 5000);
        c.fillStyle = c.strokeStyle = "#7c7f8b";
        paint(c);
      }), 0.05), [0, 0, y], desk);
    };
    paper([[-0.064, 0.1385], [0.0755, 0.1385], [0.0755, 0.244], [0.02, 0.2435], [-0.03, 0.236], [-0.06, 0.2265], [-0.056, 0.19]], 0.0012, (c) => {
      c.fillStyle = "#9a9db0";
      for (let i = 0; i < 11; i++) for (let k = 0; k < 4; k++) c.fillRect(-0.045 + k * 0.029, 0.146 + i * 0.0078, 0.01 + ((i * 7 + k * 5) % 11) * 0.0014, 0.0011);
    });
    paper([[0.0765, 0.137], [0.0975, 0.137], [0.0975, 0.3555], [0.0765, 0.3555]], 0.0016, (c) => {
      c.fillStyle = "#55565c";
      for (const z of [0.251, 0.285, 0.305, 0.327]) { c.beginPath(); c.ellipse(0.0865, z, 0.0024, 0.0042, 0, 0, 7); c.fill(); }
      c.fillStyle = "#d6c63a"; for (const z of [0.17, 0.188, 0.205]) c.fillRect(0.083, z, 0.006, 0.011);
    });
    paper([[0.1, 0.143], [0.2495, 0.1425], [0.2505, 0.3525], [0.101, 0.3535]], 0.0024, (c) => {
      c.lineWidth = 0.0005; c.strokeRect(0.1185, 0.158, 0.119, 0.171);
      for (const x of [0.147, 0.161, 0.175, 0.189, 0.203, 0.217, 0.228]) { c.globalAlpha = 0.5; stroke(c, [x, 0.18], [x, 0.325]); }
      c.globalAlpha = 0.6;
      for (let i = 0; i < 24; i++) { c.fillRect(0.1215, 0.184 + i * 0.0058, 0.012 + ((i * 5) % 7) * 0.0014, 0.0011); c.fillRect(0.15 + ((i * 3) % 5) * 0.014, 0.184 + i * 0.0058, 0.006, 0.001); }
      c.fillRect(0.135, 0.164, 0.085, 0.0014);
    });
    mesh(block(0.1, 0.014, 0.004, 0.0015), M.black, [0.1585, -0.133, 0.003], desk);
    const wire = new THREE.CatmullRomCurve3(([[0.113, -0.133, 0.004], [0.111, -0.153, 0.004], [0.142, -0.153, 0.005], [0.16, -0.149, 0.006], [0.178, -0.1535, 0.005], [0.206, -0.1555, 0.004], [0.2075, -0.135, 0.004]] as Vec[]).map(v), false, "catmullrom", 0.15);
    mesh(new THREE.TubeGeometry(wire, 60, 0.0011, 8), M.black, [0, 0, 0], desk);
  }

  // ── Independent brake lever, in the slot on the left ───────────────────
  mesh(block(0.0135, 0.138, 0.0006, 0.0002), M.rubber, [-0.0555, -0.241, 0], desk);
  const lever = new THREE.Group();
  lever.position.set(-0.056, -0.1, 0.2875);
  root.add(lever);
  lever.rotation.x = deg(-41.5);                         // released, as photographed
  mesh(block(0.013, 0.215, 0.0055, 0.002), M.chrome, [0, 0.1, 0], lever);
  mesh(new THREE.SphereGeometry(0.0208, 48, 32), M.gloss, [0, 0.214, 0], lever);
  mesh(new THREE.SphereGeometry(0.0128, 32, 20), M.gloss, [0.021, 0.222, 0], lever);

  // ── Combined power and brake controller beside its banded drum ─────────
  slab([[0.3225, 0.1205], [0.4355, 0.1205], [0.4355, 0.3], [0.3225, 0.3]], 0.0055, 0.006, 0.0022, M.steel, undefined, 0.006);
  const DRUM = { y: -0.0814, z: 0.2077, r: 0.1172 }, SHROUD = { y: -0.042, z: 0.2, r: 0.1 };
  // Degrees from upright: positive towards the Driver. Traction ahead, then 0, four of braking, and red.
  const BANDS: [number, number, string][] = [[-42, -10, "#4cab8a"], [-10, -2.5, "#9fd8be"], [-2.5, 6.4, "#dfe0e6"], [6.4, 12.6, "#eef0bc"], [12.6, 19.9, "#f3dd80"], [19.9, 27.4, "#f5804f"], [27.4, 34.4, "#ee6c38"], [34.4, 43, "#e8484a"]];
  const strip = (o: typeof DRUM, x0: number, x1: number, from: number, to: number, m: THREE.Material) => {
    const N = Math.max(2, Math.ceil((to - from) / 3)), pos: number[] = [], index: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = deg(from + ((to - from) * i) / N), y = o.y + o.r * Math.cos(a), z = o.z + o.r * Math.sin(a);
      pos.push(x0, y, z, x1, y, z);
      if (i) index.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return mesh(g, m);
  };
  /** The drum's or the shroud's flat cheek, down to the desk. */
  const cheek = (o: typeof DRUM, x: number, reach: number, m: THREE.Material) => {
    const s = new THREE.Shape();
    for (let i = 0; i <= 24; i++) { const a = deg(-reach + (reach * 2 * i) / 24); s.lineTo(o.r * Math.sin(a), o.y + o.r * Math.cos(a)); }
    s.closePath();
    mesh(new THREE.ShapeGeometry(s).rotateY(-Math.PI / 2), m, [x, 0, o.z]);
  };
  for (const [from, to, colour] of BANDS) strip(DRUM, 0.337, 0.3715, from, to, standard(new THREE.Color(colour), 0.45, 0, { side: THREE.DoubleSide, emissive: new THREE.Color(colour), emissiveIntensity: 0.06 }));
  const dark = standard(0x08090a, 0.45, 0, { side: THREE.DoubleSide });
  cheek(DRUM, 0.337, 43, dark); cheek(DRUM, 0.3715, 43, dark);
  sheet(flat(0.354, DRUM.z + DRUM.r * Math.sin(deg(1.5)), DRUM.y + DRUM.r), -0.005, -0.005, 0.01, 0.01, (c) => { c.fillStyle = "#33363a"; write(c, "0", 0, 0, 0.0042, 600); }, 0.0004, 0.03);
  strip(SHROUD, 0.383, 0.4135, -62, 62, dark); cheek(SHROUD, 0.383, 62, dark); cheek(SHROUD, 0.4135, 62, dark);
  strip({ ...SHROUD, r: SHROUD.r + 0.0004 }, 0.3945, 0.4025, -52, 52, M.rubber);
  const controller = new THREE.Group();
  controller.position.set(0.3985, DRUM.y, DRUM.z - 0.004);
  root.add(controller);
  {
    const pts: Pt[] = [[0, 0.2335], [0.009, 0.2327], [0.0165, 0.2295], [0.0202, 0.2245], [0.0207, 0.219], [0.0185, 0.2135], [0.0147, 0.2085], [0.0136, 0.203], [0.0136, 0.1945], [0.013, 0.1932], [0.0136, 0.1918], [0.0136, 0.1885], [0.013, 0.1872], [0.0136, 0.1858], [0.014, 0.165], [0.0158, 0.142], [0.0158, 0.13]];
    mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 48), M.gloss, [0, 0, 0], controller);
  }

  // ── Windscreen: three panes with broad posts between ───────────────────
  const glassZ = (x: number) => -0.357 + 0.111 * Math.abs(x - 1.02);
  for (const [a, b] of [[0.06, 0.62], [0.81, 1.13], [1.4, 1.98]]) {
    const at = (x: number, y: number, dz = 0): Vec => [x, y, glassZ(x) + dz];
    bar(at(a - (a < 0.1 ? 0.026 : 0.012), GLASS_LOW), at(a + (a < 0.1 ? 0.03 : -0.012), GLASS_HIGH), 0.036, 0.024, M.rubber); bar(at(b + 0.012, GLASS_LOW), at(b + 0.012, GLASS_HIGH), 0.034, 0.024, M.rubber); bar(at(a, GLASS_HIGH), at(b, GLASS_HIGH), 0.03, 0.024, M.rubber);
    if (a < 1 && b > 1) continue;
    // The wipers hang from the top, their tips by the posts, as the exterior photographs show.
    const tip = a < 1 ? b + 0.03 : a + 0.17, top = a < 1 ? b - 0.31 : a + 0.44;
    rod(at(top, GLASS_HIGH, -0.05), at(tip, 0.58, -0.05), 0.0035, M.rubber); rod(at(top + (tip - top) * 0.62, 0.79, -0.045), at(tip, 0.52, -0.045), 0.0028, M.rubber);
  }
  for (const [a, b] of [[0.645, 0.785], [1.155, 1.375]]) mesh(block(b - a, 1.0, 0.1, 0.02), M.pillar, [(a + b) / 2, 0.7, glassZ((a + b) / 2) + 0.045]);
  // The post at the left: a recess by the wall, then a face turned a little to the right.
  panel([-0.255, 1.0, -0.158], [0.072, 1.0, -0.262], [-0.272, 0.2, -0.153], [0.012, 0.2, -0.242], M.pillar);
  panel([-0.31, 1.0, -0.165], [-0.255, 1.0, -0.158], [-0.352, 0.2, -0.16], [-0.272, 0.2, -0.153], M.pillar);
  panel([WALL[0], 1.0, -0.15], [-0.31, 1.0, -0.165], [WALL[0], 0.2, -0.15], [-0.352, 0.2, -0.16], M.pillar);
  panel([2.0, 1.0, -0.2], [WALL[1], 1.0, -0.1], [2.0, 0.2, -0.2], [WALL[1], 0.2, -0.1], M.pillar);
  mesh(block(WALL[1] - WALL[0], 0.16, 0.22, 0.03), M.pillar, [(WALL[0] + WALL[1]) / 2, GLASS_HIGH + 0.08, -0.17]);
  mesh(block(WALL[1] - 1.0, 0.4, 0.29, 0.02), M.blue, [(1.0 + WALL[1]) / 2, 0.046, -0.155]);
  {
    // A printed notice, and the lower edge of another above it.
    const post = new THREE.Group();
    post.position.set(-0.122, 0, -0.2); post.rotation.y = deg(17.6);
    root.add(post);
    const notice = (x: number, y: number, w: number, h: number) => mesh(plate(w, h), printed(painted(600, Math.round((600 * h) / w), (c) => {
      const H = c.canvas.height;
      c.fillStyle = "#cfd2da"; c.fillRect(0, 0, 600, H);
      c.strokeStyle = "#5b6079"; c.lineWidth = 5; c.strokeRect(48, 26, 505, H - 66);
      c.fillStyle = "#7d8295"; c.fillRect(170, 50, 270, 9); c.fillRect(200, 80, 210, 11);
      for (let i = 0; i < 10; i++) for (let k = 0; k < (i % 3 ? 9 : 13); k++) c.fillRect(84 + k * 34, 124 + i * 26, 22, 7);
    }), 0.05), [x, y, 0.002], post);
    notice(0.0645, 0.3902, 0.13, 0.095); notice(-0.012, 0.588, 0.182, 0.2);
    for (const [x0, x1, y] of [[-0.343, -0.361, 0.35], [-0.323, -0.341, 0.312]]) {
      rod([x0, 0.95, -0.148], [x1, y, -0.148], 0.002, M.rubber);
      mesh(new THREE.CylinderGeometry(0.0035, 0.007, 0.024, 16), M.rubber, [x1, y - 0.012, -0.148]);
    }
  }

  // ── The camera monitor, standing on the deck at the right ──────────────
  {
    const box = new THREE.Group(), W = 0.243, H = 0.285, D = 0.19;
    box.position.set(0.77, 0.265, 0.028); box.rotation.y = deg(-54.4);
    root.add(box);
    const frame = new THREE.Shape([[-W + 0.003, 0], [0.003, 0], [0.003, H], [-W + 0.003, H]].map(([x, y]) => new THREE.Vector2(x, y)));
    frame.holes.push(new THREE.Path([[-0.196, 0.0835], [-0.196, 0.2235], [-0.0175, 0.2235], [-0.0175, 0.0835]].map(([x, y]) => new THREE.Vector2(x, y))));
    mesh(new THREE.ExtrudeGeometry(frame, { depth: 0.012, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2 }), M.blue, [0, 0, -0.012], box);
    mesh(block(W, H, D, 0.004), M.blue, [-W / 2 + 0.003, H / 2, -0.012 - D / 2], box);
    mesh(plate(0.182, 0.143), standard(0x08090b, 0.4), [-0.107, 0.1535, -0.0085], box);
    mesh(new THREE.BoxGeometry(W * 0.86, 0.02, D * 0.8), M.black, [-W / 2, -0.009, -D / 2 - 0.02], box);
    mesh(plate(0.056, 0.0125), printed(painted(560, 125, (c) => { c.fillStyle = "#0c1c2c"; c.textAlign = "center"; c.textBaseline = "middle"; fillText(c, `italic 700 108px ${SANS}`, "Petards", 280, 68, 540); }), 0, true), [-0.1885, 0.0255, 0.0018], box);
  }

  // ── Side walls with their windows, bulkhead, ceiling and floor ─────────
  for (const [x, out] of [[WALL[0], -1], [WALL[1], 1]]) {
    const wall = new THREE.Shape([[-0.32, -1], [1.35, -1], [1.35, 1.14], [-0.32, 1.14]].map(([z, y]) => new THREE.Vector2(z, y)));
    const [z0, z1, y0, y1, r] = [0.043, 0.72, 0.077, 0.8, 0.075];
    const opening = (g: number) => new THREE.Path().moveTo(z0 - g + r, y0 - g).lineTo(z1 + g - r, y0 - g).quadraticCurveTo(z1 + g, y0 - g, z1 + g, y0 - g + r).lineTo(z1 + g, y1 + g - r)
      .quadraticCurveTo(z1 + g, y1 + g, z1 + g - r, y1 + g).lineTo(z0 - g + r, y1 + g).quadraticCurveTo(z0 - g, y1 + g, z0 - g, y1 + g - r).lineTo(z0 - g, y0 - g + r).quadraticCurveTo(z0 - g, y0 - g, z0 - g + r, y0 - g);
    wall.holes.push(opening(0));
    mesh(new THREE.ExtrudeGeometry(wall, { depth: 0.05, bevelEnabled: false }).rotateY(-Math.PI / 2), M.wall, [out < 0 ? x : x + 0.05, 0, 0]);
    const surround = new THREE.Shape(opening(0.022).getPoints(10));
    surround.holes.push(opening(0));
    mesh(new THREE.ExtrudeGeometry(surround, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3 }).rotateY(-Math.PI / 2), M.rubber, [out < 0 ? x + 0.008 : x - 0.001, 0, 0]);
  }
  const wide = WALL[1] - WALL[0], mid = (WALL[0] + WALL[1]) / 2;
  mesh(new THREE.PlaneGeometry(wide, 2.2).rotateY(Math.PI), M.wall, [mid, 0.1, 1.35]);
  mesh(new THREE.PlaneGeometry(wide, 1.7).rotateX(Math.PI / 2), M.ceiling, [mid, 1.1, 0.5]);
  mesh(new THREE.PlaneGeometry(wide, 1.7).rotateX(-Math.PI / 2), M.rubber, [mid, -0.75, 0.5]);

  /** Lever angle for each notch: the middles of the drum's bands when braking; evenly spread ahead of 0, as an estimate. */
  const NOTCH_AT: Record<number, number> = { 4: -34, 3: -26, 2: -18, 1: -10, 0: 0, [-1]: 9.5, [-2]: 16, [-3]: 23.5, [-4]: 31, [-5]: 38.5 };
  let leverAt = 0, blink = 0;
  return {
    group: cab,
    seat: { behind: 1.8, up: 2.55, right: -0.86 },
    convel: displaysOn(unit, { main: [0.1525, 0.1885, 0.2305, 0.251], next: [0.046, 0.0768, 0.2305, 0.251], over: [0.133, 0.241], glass: 0.007, lamp: 0.0072 }),
    update(s, dt) {
      const i = read(s);
      pointer.rotation.z = -angleOf(SPEED, i.kmh);
      showKmh(Math.round(i.kmh));
      // Bars light outwards from the zero: 5 kN each from 10 when braking, 8 kN each pulling.
      if (i.kn < 0) effort(15 - (i.kn > -9 ? 0 : Math.min(15, Math.round((-i.kn - 10) / 5) + 1)), 15);
      else effort(15, 15 + Math.min(15, Math.round(i.kn / 8)));
      // The numerals are not legible: 25 kV is taken as the mark at the top, half a kilovolt each.
      lineKv(0, Math.max(0, Math.min(21, Math.round((i.kv - 25) / 0.5) + 11)));
      batteryV(0, Math.round((i.battery - 42) / 3) + 1);
      pipes(i.pipe); pipes(i.reservoir, 1); cylinder(i.cylinder);

      blink += dt;
      // ASSUMED: that the red lamp with the round sign, lit at a stand in the photograph, is the brake's, and the amber button the vigilance device's, whose label cannot be read.
      alert.emissiveIntensity = s.vigilance && blink % 0.5 < 0.25 ? 1.6 : 0.05;
      light("1,0", s.doorsOpen); light("3,2", i.cylinder > 0.3); light("2,3", true);

      const to = NOTCH_AT[Math.max(-5, Math.min(4, Math.round(s.notch)))], moving = Math.abs(to - leverAt) > 0.15;
      leverAt += (to - leverAt) * (1 - Math.exp(-dt * 12));
      controller.rotation.x = deg(leverAt);
      return moving;
    },
  };
};
