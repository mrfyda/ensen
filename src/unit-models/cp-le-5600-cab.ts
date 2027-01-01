// CAB MODEL — CP LE 5600, the driving position in 3D.
//
// MEASURED off one photograph, trainlogistic.com's CP5600Cab (T. Henriques). Its camera was
// solved from the panels' creases, dials, screen, keys and the plates on the desk, with the
// two main dials taken as 130 mm, which sets the scale. The small dials then come out at
// 81 and 103 mm, where 80 and 100 are standard, and the sheet on the desk at 149 mm, an
// A5's 148: none of that was assumed. The windscreen lies where the exterior puts it, and
// its wiper falls where the photograph shows one. A second photograph, of 2022 (MisterMistr,
// Wikimedia Commons), gives the names of the dead-man's lamp and of the two levers at the right.
//
// Left blank, because neither shows them clearly: the names of the four
// small dials, the lamps' legends but two, the makers' plates, the counters' figures, the
// notice, the radio's type and display, the lettering of the yellow keys and of every
// switch on the desk. The screen is dark, as photographed.
//
// ESTIMATED: the seat, everything right of the radio, the walls, the ceiling and what is
// under the desk but its outline; how far each lever moves; that the traction lever brakes
// behind its red mark, that the gaitered one is the train's brake and the mushroom the
// emergency's; and which lamp stands for the brakes.
//
// Built in the desk's own metres: x right from the middle of the lamp column, y up from the
// desktop, z towards the Driver from the foot of the instrument panel.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-le-5600.ts";
import { angleOf, cabKit, DIN, grainMap, hourglass, painted, printed, SANS, tile, wearMap } from "./cab-kit.ts";
import { fillText } from "./lettering.ts";
import { cpMark, surface } from "./shapes.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Paint, Plan, Vec } from "./cab-kit.ts";

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;

const EYE: Vec = [0, 0.56, 0.8];
/** Where the desk's origin is on the locomotive: the windscreen ties the two together. */
const DESK = { behind: 1.39, up: 2.527, right: -0.587 };
const deg = THREE.MathUtils.degToRad;
const WALL: Pt = [-0.8, 1.97], FLOOR = -0.78, CEILING = 1.16;

/** Where a scale runs, in degrees clockwise from three o'clock; the faces are painted here. */
const scale = (from: number, to: number, start: number, sweep: number): DialFace =>
  ({ from, to, start, sweep, major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} });
const SPEED = scale(0, 250, -90 - 119.8, 237.5), VOLTS = scale(0, 30, -90 - 121, 246), AIR = scale(0, 10, -90 - 140, 280);
const PULL = scale(0, 325, -90, 121), BRAKE = scale(0, 185, -90, -125.8);
const effortAngle = (kn: number) => (kn < 0 ? angleOf(BRAKE, -kn) : angleOf(PULL, kn));

const INK = "#ecebe4";
const write = (c: Ctx, text: string, x: number, y: number, h: number, weight = 600, font = SANS) => {
  c.save(); c.translate(x, y); c.scale(h / 72, h / 72);
  c.textAlign = "center"; c.textBaseline = "alphabetic";
  fillText(c, `${weight} 100px ${font}`, text, 0, 36); c.restore();
};
const line = (c: Ctx, ...pts: Pt[]) => { c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.stroke(); };

export default (P: TrainProfile): CabModel => {
  const read = createInstruments(P);
  const cab = new THREE.Group(), root = new THREE.Group();
  root.position.set(-EYE[0], -EYE[1], -EYE[2]);
  cab.add(root);

  const grain = grainMap(), wear = wearMap();
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const moulded = (color: number, roughness: number) => standard(color, roughness, 0, {
    bumpMap: tile(grain, 7), bumpScale: 0.1, roughnessMap: tile(wear, 1.7), side: THREE.DoubleSide,
  });
  const lamp = (color: number, lit = 0) => standard(color, 0.3, 0, { emissive: color, emissiveIntensity: lit });
  const M = {
    desk: moulded(0x3e4754, 0.46), panel: moulded(0x3b454f, 0.55), deck: standard(0x20272d, 1, 0, { side: THREE.DoubleSide }), dark: moulded(0x2a2f34, 0.7),
    film: standard(0x1f2b2d, 0.4), pillar: moulded(0x55595a, 0.7), wall: moulded(0xb9b8af, 0.75), ceiling: moulded(0xc3c2ba, 0.85),
    knee: moulded(0x47443f, 0.9), floor: standard(0x2a2a2b, 0.95), fabric: standard(0x5d6078, 0.95, 0, {
      map: (() => { const t = painted(64, 64, (c) => { c.fillStyle = "#c9cbd8"; c.fillRect(0, 0, 64, 64); for (let i = 0; i < 64; i += 8) { c.fillStyle = i % 32 === 0 ? "#b79aa6" : "#8f93a8"; c.fillRect(0, i, 64, 3); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 16); return t; })(),
    }),
    module: standard(0xd9dad8, 0.5), black: standard(0x0c0d0f, 0.45), rubber: standard(0x0a0b0c, 0.9, 0, { side: THREE.DoubleSide }), gaiter: standard(0x3a3a3c, 0.85),
    gloss: standard(0x060608, 0.12, 0.1, { roughnessMap: tile(wear, 9) }), steel: standard(0xaeb0b1, 0.38, 0.7, { roughnessMap: tile(wear, 2.3) }), chrome: standard(0xd9dbdc, 0.14, 1), brass: standard(0xb08a4c, 0.3, 0.75),
    white: standard(0xe9e7de, 0.55, 0, { emissive: 0xe9e7de, emissiveIntensity: 0.2 }), yellow: standard(0xe6c51c, 0.5, 0, { emissive: 0xe6c51c, emissiveIntensity: 0.28 }),
    redHand: standard(0xc5211c, 0.55, 0, { emissive: 0xc5211c, emissiveIntensity: 0.2 }), red: standard(0xd3301c, 0.32), radio: standard(0x7790ae, 0.55, 0, { roughnessMap: tile(wear, 3) }),
    screen: standard(0x1c2320, 0.2), glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, bar, rod, panel, slab, flat, screw } = cabKit(root, M, { deskY: 0 });

  /** A see-through sheet of drawing over part of a surface; `x0`, `y0` is its top left, y down. */
  function sheet(parent: THREE.Object3D, x0: number, y0: number, w: number, h: number, paint: Paint, lift = 0.0006, glow = 0.14, perMetre = 5000) {
    const map = painted(Math.round(w * perMetre), Math.round(h * perMetre), (c) => {
      c.setTransform(perMetre, 0, 0, perMetre, -x0 * perMetre, -y0 * perMetre);
      c.strokeStyle = c.fillStyle = INK; c.lineJoin = c.lineCap = "round";
      paint(c);
    });
    return mesh(plate(w, h), printed(map, glow, true), [x0 + w / 2, -y0 - h / 2, lift], parent);
  }

  // ── The panels: middle, left, right, and a last one squaring up again ───
  interface Side { foot: THREE.Vector3; along: THREE.Vector3; up: THREE.Vector3; out: THREE.Vector3 }
  const side = (foot: Vec, turn: number, lean: number): Side => {
    const t = deg(turn), l = deg(lean), along = v([Math.cos(t), 0, -Math.sin(t)]), up = v([-Math.sin(t) * Math.sin(l), Math.cos(l), -Math.cos(t) * Math.sin(l)]);
    return { foot: v(foot), along, up, out: along.clone().cross(up) };
  };
  const on = (s: Side, [a, h]: Pt, out = 0): Vec => s.foot.clone().addScaledVector(s.along, a).addScaledVector(s.up, h).addScaledVector(s.out, out).toArray();
  const frameOf = (s: Side) => {
    const g = new THREE.Group();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(s.along, s.up, s.out));
    g.position.copy(s.foot);
    root.add(g);
    return g;
  };
  const MAIN = side([0, 0, 0], 0, 41.4), LEFT = side([-0.322, 0, 0.049], 30.3, 44.2), RIGHT = side([0.678, 0, 0.2607], -31.25, 42.3), FAR = side([0.735, 0, 0.295], 14, 42);
  // Where neighbours meet, at a height: solved from the planes themselves.
  const TOP = 0.176;
  const creases: ((y: number) => Vec)[] = [
    (y) => [-0.2382 - 0.4208 * y, y, -0.8816 * y], (y) => [0.2484 + 0.3035 * y, y, -0.8816 * y], (y) => { const x = 0.7346 + 0.161 * y; return [x, y, 0.2607 - 0.7789 * y + (x - 0.678 - 0.4727 * y) * 0.6069]; },
  ];
  const rise = (s: Side, a: number, y: number): Vec => on(s, [a, y / s.up.y]);
  const ends: [Vec, Vec] = [rise(LEFT, -0.318, TOP), rise(LEFT, -0.345, 0)], last: [Vec, Vec] = [rise(FAR, 1.27, TOP), rise(FAR, 1.27, 0)];
  const tops: Vec[] = [ends[0], ...creases.map((c) => c(TOP)), last[0]], feet: Vec[] = [ends[1], ...creases.map((c) => c(0)), last[1]];
  for (let i = 0; i < 4; i++) panel(tops[i], tops[i + 1], feet[i], feet[i + 1], M.panel);
  const main = frameOf(MAIN), left = frameOf(LEFT), right = frameOf(RIGHT);

  // The padded roll along their crest, and the deck falling from it to the glass.
  {
    const lip = (p: Vec): THREE.Vector3 => v([p[0], p[1] + 0.011, p[2] - 0.008]), pts: THREE.Vector3[] = [];
    tops.forEach((p, i) => {
      const here = lip(p);
      if (i === 0) pts.push(here.clone().lerp(lip(tops[1]), -0.06), here);
      else if (i === tops.length - 1) pts.push(here);
      else { const a = lip(tops[i - 1]), b = lip(tops[i + 1]); pts.push(here.clone().lerp(a, Math.min(0.3, 0.05 / here.distanceTo(a))), here, here.clone().lerp(b, Math.min(0.3, 0.05 / here.distanceTo(b)))); }
    });
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), 260, 0.022, 20), M.desk);
    mesh(new THREE.SphereGeometry(0.022, 20, 14), M.desk, pts[0].toArray());
    const deckEdge = (x: number): Vec => [x, 0.05, -0.64];
    [WALL[0], -0.33, 0.31, 0.76, WALL[1]].forEach((x, i, all) => {
      if (i) panel(deckEdge(all[i - 1]), deckEdge(x), [tops[i - 1][0], TOP + 0.012, tops[i - 1][2] - 0.012], [tops[i][0], TOP + 0.012, tops[i][2] - 0.012], M.deck);
    });
    panel([WALL[0], TOP - 0.03, -0.02], [tops[0][0], TOP, tops[0][2]], [WALL[0], 0, 0.2], [feet[0][0], 0, feet[0][2]], M.dark);
    bar(ends[0], ends[1], 0.024, 0.03, M.desk, 0.01);
  }
  // Clips along the crest.
  for (const [parent, a] of [[left, -0.115], [left, 0.096]] as const) mesh(block(0.024, 0.008, 0.003, 0.001), M.steel, [a, 0.2125, 0.0016], parent);
  for (const a of [-0.066, 0.019]) mesh(block(0.02, 0.008, 0.006, 0.002), M.black, [a, 0.2255, 0.003], main);

  // ── Dials ──────────────────────────────────────────────────────────────
  const lathe = (pts: Pt[], m: THREE.Material, parent: THREE.Object3D, sides = 72) => mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), sides).rotateX(Math.PI / 2), m, [0, 0, 0], parent);
  /** A hand from `from` to `to`, tapering over its last part. */
  const hand = (parent: THREE.Object3D, m: THREE.Material, from: number, to: number, w: number, z: number, tip = 0.18) => {
    const g = new THREE.Group(), neck = to - (to - from) * tip;
    g.position.z = z;
    mesh(new THREE.ShapeGeometry(new THREE.Shape([[from, -w], [neck, -w], [to, -w * 0.25], [to, w * 0.25], [neck, w], [from, w]].map(([a, b]) => new THREE.Vector2(a, b)))), m, [0, 0, 0], g);
    parent.add(g);
    return (angle: number) => { g.rotation.z = -angle; };
  };
  /** A bezel `R` in radius round a face painted in metres about its centre, y down. */
  function dial(parent: THREE.Object3D, [x, y]: Pt, R: number, paint: Paint) {
    const g = new THREE.Group(), r = R * 0.875;
    g.position.set(x, y, 0);
    parent.add(g);
    lathe([[r, 0.0012], [r + 0.0004, 0.0085], [R * 0.905, 0.0118], [R * 0.95, 0.0124], [R * 0.985, 0.0095], [R, 0.004], [R, 0]], M.gloss, g, 96);
    mesh(new THREE.CircleGeometry(r + 0.0003, 80), printed(painted(1024, 1024, (c) => {
      c.fillStyle = "#121314"; c.fillRect(0, 0, 1024, 1024);
      c.setTransform(512 / r, 0, 0, 512 / r, 512, 512);
      c.strokeStyle = c.fillStyle = INK;
      paint(c);
    }), 0.26), [0, 0, 0.0014], g);
    mesh(new THREE.CircleGeometry(r, 64), M.glass, [0, 0, 0.0082], g);
    return g;
  }
  const ray = (c: Ctx, a: number, r0: number, r1: number, w: number) => { c.lineWidth = w; c.lineCap = "butt"; line(c, [Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1]); };
  const numeral = (c: Ctx, text: string, a: number, r: number, h: number) => write(c, text, Math.cos(a) * r, Math.sin(a) * r, h * 1.1, 700, DIN);
  const logo = (c: Ctx, r: number) => { c.save(); c.scale(1, 1.15); hourglass(c, r); c.restore(); };

  // Effort: braking up the left to 180, traction up the right to 320.
  const effortDial = dial(main, [-0.0975, 0.148], 0.065, (c) => {
    for (let kn = 0; kn <= 180; kn += 5) ray(c, effortAngle(-kn), kn % 60 === 0 ? 0.036 : kn % 10 === 0 ? 0.0395 : 0.041, 0.0465, kn % 60 === 0 ? 0.0017 : 0.001);
    for (let kn = 0; kn <= 320; kn += 10) ray(c, effortAngle(kn), kn % 80 === 0 ? 0.036 : kn % 40 === 0 ? 0.0385 : 0.041, 0.0465, kn % 80 === 0 ? 0.0017 : 0.001);
    for (const kn of [60, 120, 180]) numeral(c, String(kn), effortAngle(-kn), 0.0275, 0.0068);
    for (const kn of [80, 160, 240, 320]) numeral(c, String(kn), effortAngle(kn), kn === 80 ? 0.0302 : 0.0325, 0.0068);
    // A bar on each side, braking and pulling.
    c.lineWidth = 0.0024; line(c, [-0.0088, -0.0168], [-0.0148, -0.0098], [-0.0188, 0]); line(c, [0.0136, -0.0172], [0.0236, -0.0032]);
    logo(c, 0.0066); write(c, "kN", 0.0026, 0.031, 0.0088, 700, DIN);
  });
  const askedHand = hand(effortDial, M.redHand, 0.047, 0.056, 0.0017, 0.0028, 0.02), effortHand = hand(effortDial, M.yellow, 0.0105, 0.0455, 0.002, 0.0036);

  const speedDial = dial(main, [0.102, 0.1465], 0.0655, (c) => {
    for (let kmh = 0; kmh <= 250; kmh += 5) ray(c, angleOf(SPEED, kmh), kmh % 50 === 0 ? 0.0415 : 0.0435, 0.0495, kmh % 50 === 0 ? 0.0019 : 0.0011);
    for (let kmh = 0; kmh <= 250; kmh += 50) numeral(c, String(kmh), angleOf(SPEED, kmh), kmh === 0 ? 0.0365 : 0.033, 0.0075);
    c.strokeStyle = "#c3202c"; ray(c, angleOf(SPEED, 220), 0.0425, 0.0545, 0.0036);     // its top speed
    c.strokeStyle = INK; logo(c, 0.0072); write(c, "km/h", 0.0232, 0.0405, 0.0045, 700, DIN);
  });
  const presetHand = hand(speedDial, M.redHand, 0.048, 0.056, 0.0019, 0.0028, 0.02), speedHand = hand(speedDial, M.yellow, 0.0098, 0.0385, 0.0019, 0.0036, 0.05);
  presetHand(angleOf(SPEED, 0));
  // Three red figures glow under the scale in the photograph, standing: taken to be the speed.
  const digits = painted(200, 88, () => {}), digitsCtx = (digits.image as HTMLCanvasElement).getContext("2d")!;
  mesh(plate(0.0248, 0.0108), new THREE.MeshBasicMaterial({ map: digits }), [0.0035, -0.0405, 0.002], speedDial);
  let shownKmh = -1;
  const showKmh = (kmh: number) => {
    if (kmh === shownKmh) return;
    shownKmh = kmh;
    digitsCtx.fillStyle = "#5c0a12"; digitsCtx.fillRect(0, 0, 200, 88);
    digitsCtx.fillStyle = "#ff8f8a"; digitsCtx.textAlign = "center"; digitsCtx.textBaseline = "middle";
    fillText(digitsCtx, "700 74px ui-monospace, Menlo, monospace", String(kmh).padStart(3, "0"), 100, 48);
    digits.needsUpdate = true;
  };

  const voltDial = dial(left, [0.0125, 0.1495], 0.0512, (c) => {
    for (let kv = 0; kv <= 30; kv++) ray(c, angleOf(VOLTS, kv), kv % 5 === 0 ? 0.0265 : 0.031, 0.036, kv % 5 === 0 ? 0.0015 : 0.0009);
    for (let kv = 0; kv <= 30; kv += 5) numeral(c, String(kv), angleOf(VOLTS, kv), 0.0225, 0.0056);
    c.strokeStyle = "#6e7072"; c.lineWidth = 0.0008; c.beginPath(); c.arc(0, 0, 0.0112, 0, 7); c.stroke();
    c.strokeStyle = "#8d8f90"; logo(c, 0.0056); c.fillStyle = INK; write(c, "kV", 0, 0.0265, 0.0072, 700, DIN);
  });
  const voltHand = hand(voltDial, M.yellow, 0.0112, 0.0335, 0.0015, 0.003);

  /** An air gauge to 10 bar; its hands turn on the middle and carry a counterweight. */
  const gauge = (at: Pt, hands: { m: THREE.Material; to: number; w: number }[]) => {
    const g = dial(left, at, 0.0405, (c) => {
      c.strokeStyle = "#b9bdc6"; c.lineWidth = 0.0024; c.beginPath(); c.arc(0, 0, 0.0305, angleOf(AIR, 0), angleOf(AIR, 10)); c.stroke();
      c.strokeStyle = INK;
      for (let bars = 0; bars <= 10; bars += 0.5) ray(c, angleOf(AIR, bars), bars % 1 === 0 ? 0.0245 : 0.0278, 0.0312, bars % 1 === 0 ? 0.0013 : 0.0008);
      for (let bars = 0; bars <= 10; bars++) numeral(c, String(bars), angleOf(AIR, bars), 0.0198, 0.0044);
      write(c, "bar", 0, 0.0125, 0.0036, 500, DIN);
    });
    return hands.map(({ m, to, w }, i) => {
      const set = hand(g, m, -0.0085, to, w, 0.0028 + i * 0.0012, 0.9);
      mesh(disc(0.0032, 0.001), m, [0, 0, 0.003 + i * 0.0012], g);
      return (bars: number) => set(angleOf(AIR, bars));
    });
  };
  const cylinders = gauge([-0.1855, 0.16], [{ m: M.redHand, to: 0.022, w: 0.0036 }, { m: M.white, to: 0.027, w: 0.0014 }]);
  const supply = gauge([-0.0885, 0.16], [{ m: M.redHand, to: 0.0265, w: 0.0036 }, { m: M.white, to: 0.027, w: 0.0014 }]);
  const [regulated] = gauge([-0.2525, 0.06], [{ m: M.white, to: 0.026, w: 0.0017 }]);

  // ── Warning lamps, two across and seven down ───────────────────────────
  const COLOURS = [[0xb01450, 0x1696e8], [0xb01450, 0xb01450], [0xc9c41c, 0xc9c41c], [0x4fae1e, 0xc9c41c], [0x3a1e78, 0xe0441a], [0xc9c41c, 0x1696e8], [0xd01648, 0xe0441a]];
  mesh(block(0.044, 0.1345, 0.004, 0.001), M.black, [0.002, 0.1465, 0.002], main);
  const lamps = COLOURS.map((row, r) => row.map((colour, k) => {
    const m = lamp(colour); m.color.multiplyScalar(0.8);
    mesh(block(0.0172, 0.0172, 0.0012, 0.0004), m, [-0.0082 + k * 0.0184, 0.2035 - r * 0.0184, 0.0043], main);
    return m;
  }));
  sheet(main, -0.0165, -0.1565, 0.017, 0.017, (c) => { c.fillStyle = "#14300a"; write(c, "e", -0.0082, -0.1483, 0.0082, 700); }, 0.0052, 0);
  sheet(main, -0.0165, -0.1749, 0.017, 0.017, (c) => { c.fillStyle = "#2c2a10"; write(c, "H.M.", -0.0082, -0.1667, 0.0042, 700); }, 0.0052, 0);
  const light = (r: number, k: number, lit: boolean) => { lamps[r][k].emissiveIntensity = lit ? 1.5 : 0.14; };

  // The notice beside the speedometer, too small to read.
  mesh(block(0.1115, 0.0485, 0.0008, 0.0002), standard(0xb5a893, 0.7), [0.2255, 0.166, 0.0006], main);
  sheet(main, 0.17, -0.19, 0.111, 0.048, (c) => { c.fillStyle = "rgba(70,60,48,0.55)"; for (let i = 0; i < 9; i++) if (i !== 4) c.fillRect(0.175, -0.1855 + i * 0.0045, i % 4 === 3 ? 0.062 : 0.099, 0.0011); }, 0.0012, 0);

  // ── Two rows of small fittings in white modules between black strips ───
  const module = (parent: THREE.Object3D, x0: number, x1: number, y0: number, y1: number, w0: number, w1: number) => {
    mesh(block(x1 - x0, y1 - y0, 0.0035, 0.001), M.black, [(x0 + x1) / 2, (y0 + y1) / 2, 0.0015], parent);
    mesh(block(x1 - x0 - 0.002, w1 - w0, 0.0035, 0.0008), M.module, [(x0 + x1) / 2, (w0 + w1) / 2, 0.003], parent);
  };
  const FACE = 0.0048;
  module(main, -0.196, 0.194, 0.0155, 0.069, 0.026, 0.06);
  {
    const fit = (x0: number, x1: number, y0: number, y1: number, m: THREE.Material, d = 0.002) => mesh(block(x1 - x0, y1 - y0, d, 0.0008), m, [(x0 + x1) / 2, (y0 + y1) / 2, FACE + d / 2 - 0.0005], main);
    const rocker = (x0: number, x1: number, y0: number, y1: number) => { fit(x0, x1, y0, y1, M.gloss, 0.002); mesh(block(x1 - x0 - 0.003, y1 - y0 - 0.004, 0.006, 0.0015), M.black, [(x0 + x1) / 2, (y0 + y1) / 2, FACE + 0.003], main).rotation.x = 0.16; };
    rocker(-0.176, -0.16, 0.0315, 0.0585); fit(-0.145, -0.1145, 0.033, 0.053, standard(0x1f1512, 0.2)); fit(-0.041, -0.004, 0.033, 0.053, standard(0x0a3a2c, 0.2));
    [[-0.096, 0xb08078], [-0.0775, 0xb39a8e], [-0.0595, 0x7d8f94]].forEach(([x, colour]) => { mesh(disc(0.0052, 0.0015), M.black, [x, 0.0425, FACE], main); mesh(new THREE.SphereGeometry(0.0042, 16, 8), lamp(colour, 0.05), [x, 0.0425, FACE], main); });
    rocker(0.007, 0.0225, 0.0315, 0.0575); rocker(0.0325, 0.048, 0.0315, 0.0575); fit(0.058, 0.074, 0.031, 0.05, M.black, 0.004);
    fit(0.084, 0.1, 0.031, 0.05, M.gloss, 0.003); fit(0.0865, 0.0975, 0.034, 0.047, lamp(0xd8343c, 0.35), 0.005);
    for (const x of [0.116, 0.1425]) {
      const g = new THREE.Group(); g.position.set(x, 0.0405, FACE); g.rotation.z = -0.5; main.add(g);
      mesh(disc(0.0122, 0.012, 0.011), M.black, [0, 0, 0.006], g); for (let i = 0; i < 12; i++) mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.011, 6).rotateX(Math.PI / 2), M.black, [Math.cos(i * Math.PI / 6) * 0.012, Math.sin(i * Math.PI / 6) * 0.012, 0.0058], g);
      mesh(block(0.0008, 0.009, 0.0004, 0.0001), M.white, [0, 0.0062, 0.0122], g);
    }
    rocker(0.1625, 0.178, 0.0305, 0.058);
    // The signs that can be made out, above and again below.
    const signs = (c: Ctx, y: number) => {
      c.lineWidth = 0.0008; c.lineCap = "butt";
      c.beginPath(); c.arc(-0.1735, y, 0.0026, 0, 7); c.stroke(); line(c, [-0.176, y - 0.001], [-0.171, y - 0.001]); line(c, [-0.176, y + 0.001], [-0.171, y + 0.001]);
      c.fillRect(-0.1025, y - 0.0022, 0.005, 0.0044);
      line(c, [-0.0845, y - 0.0026], [-0.0805, y - 0.0026]); line(c, [-0.0845, y + 0.0026], [-0.0805, y + 0.0026]); c.fillRect(-0.0833, y - 0.0026, 0.0016, 0.0052);
      c.beginPath(); c.arc(-0.0652, y - 0.0014, 0.0032, 0, Math.PI); c.stroke();
      c.beginPath(); c.ellipse(0.0105, y, 0.0036, 0.0022, 0, 0, 7); c.stroke(); line(c, [0.0025, y], [0.0068, y]); line(c, [0.0142, y], [0.0185, y]);
      c.beginPath(); c.moveTo(0.033, y + 0.0016); c.bezierCurveTo(0.0385, y + 0.0036, 0.0385, y - 0.0036, 0.045, y - 0.0016); c.stroke();
      c.beginPath(); c.arc(0.0625, y, 0.0024, 0, 7); c.stroke(); line(c, [0.0575, y], [0.0675, y]); line(c, [0.0625, y - 0.0035], [0.0625, y + 0.0035]);
      c.strokeRect(0.0725, y - 0.0024, 0.0056, 0.0048); line(c, [0.0753, y - 0.0024], [0.0753, y + 0.0024]);
      line(c, [0.0835, y], [0.0965, y]); for (const x of [0.0855, 0.0945]) { c.beginPath(); c.arc(x, y, 0.0013, 0, 7); c.fill(); }
      c.beginPath(); c.arc(0.1145, y - 0.0008, 0.0022, 2.4, 7.0); c.stroke(); line(c, [0.1135, y + 0.003], [0.1155, y + 0.003]);
      c.beginPath(); c.arc(0.1405, y + 0.0019, 0.0015, 0, 7); c.fill(); line(c, [0.1417, y + 0.0019], [0.1417, y - 0.003], [0.1437, y - 0.0018]);
      line(c, [0.1655, y], [0.1705, y]); line(c, [0.1705, y - 0.003], [0.1705, y + 0.003]);
    };
    sheet(main, -0.19, -0.0685, 0.38, 0.0085, (c) => signs(c, -0.0642), 0.0036); sheet(main, -0.19, -0.0255, 0.38, 0.0095, (c) => signs(c, -0.0205), 0.0036);
  }
  module(left, -0.1335, 0.0985, 0.018, 0.072, 0.0285, 0.0635);
  {
    // Counters whose figures cannot be read.
    mesh(block(0.1765, 0.0255, 0.0015, 0.0004), M.black, [-0.0275, 0.0475, FACE], left);
    for (const [a, b] of [[-0.1085, -0.0845], [-0.077, -0.052], [-0.0465, -0.0165], [-0.0105, 0.031], [0.0365, 0.056]]) mesh(block(b - a, 0.013, 0.001, 0.0003), M.gloss, [(a + b) / 2, 0.0445, FACE + 0.001], left);
    lathe([[0, 0.0012], [0.0036, 0.0016], [0.0048, 0.0012], [0.0052, 0]], M.steel, left, 24).position.set(0.0722, 0.0455, FACE);
  }

  // ── Screen and radio ───────────────────────────────────────────────────
  mesh(block(0.291, 0.1995, 0.005, 0.001), M.gloss, [-0.3605, 0.1095, 0.0012], right);
  mesh(plate(0.1885, 0.1245), M.screen, [-0.357, 0.1145, 0.0039], right);
  const key = (parent: THREE.Object3D, x: number, h: number, w: number, d: number, m: THREE.Material, base: number, tall = 0.0025) => mesh(block(w, d, tall, 0.0012), m, [x, h, base + tall / 2], parent);
  for (let i = 0; i < 10; i++) key(right, -0.4525 + i * 0.01995, 0.0313, 0.018, 0.0182, M.module, 0.0036);
  for (let i = 0; i < 6; i++) key(right, -0.2417, 0.1665 - i * 0.02135, 0.0182, 0.0182, M.module, 0.0036);
  sheet(right, -0.5, -0.176, 0.27, 0.156, (c) => {
    c.fillStyle = "#b9bbba"; write(c, "SIEMENS", -0.4835, -0.0232, 0.0034, 700);
    c.fillStyle = "#33363a";
    for (const [y, s] of [[-0.1495, -1], [-0.1282, 1]]) { c.beginPath(); c.moveTo(-0.2468, y - s * 0.0014); c.lineTo(-0.2418, y - s * 0.0014); c.lineTo(-0.2443, y + s * 0.0016); c.fill(); }
    write(c, "OK", -0.2435, -0.0645, 0.0032, 700);
  }, 0.0064, 0.1);
  {
    mesh(block(0.201, 0.188, 0.003, 0.001), M.black, [-0.092, 0.1125, 0.0003], right);
    const radio = new THREE.Group(); radio.position.z = 0.0018; right.add(radio);
    mesh(block(0.191, 0.179, 0.004, 0.0012), M.radio, [-0.0935, 0.1115, 0.002], radio);
    sheet(radio, -0.19, -0.202, 0.193, 0.182, (c) => {
      c.strokeStyle = "#232a33"; c.lineWidth = 0.0007;
      c.beginPath(); c.roundRect(-0.168, -0.197, 0.152, 0.04, 0.004); c.stroke(); c.beginPath(); c.roundRect(-0.168, -0.125, 0.152, 0.0975, 0.004); c.stroke();
      c.beginPath(); c.roundRect(-0.102, -0.107, 0.012, 0.0125, 0.002); c.stroke();
      c.lineWidth = 0.0013; c.beginPath(); c.arc(-0.041, -0.18, 0.0205, deg(-88), deg(-22)); c.stroke();
      for (let i = 0; i < 10; i++) { c.fillStyle = i === 7 ? "#bfe6c4" : i === 8 ? "#ff6d7c" : "#8fa2b8"; c.beginPath(); c.roundRect(-0.1475 + i * 0.0114, -0.119, 0.0065, 0.004, 0.0015); c.fill(); }
    }, 0.0046, 0.08);
    const mark = painted(400, 220, (c) => { c.scale(400, 400); cpMark(c, 0.5, 0.27, 0.95); c.globalCompositeOperation = "source-in"; c.fillStyle = "#14181d"; c.fillRect(0, 0, 1, 1); });
    mesh(plate(0.0185, 0.0102), standard(0xffffff, 0.6, 0, { map: mark, transparent: true }), [-0.0478, 0.145, 0.0047], radio);
    mesh(block(0.061, 0.0195, 0.001, 0.0004), standard(0x0c4a30, 0.18, 0, { emissive: 0x0f7a48, emissiveIntensity: 0.35 }), [-0.1155, 0.1375, 0.0043], radio);
    mesh(block(0.029, 0.024, 0.004, 0.001), M.black, [-0.153, 0.1785, 0.005], radio); mesh(block(0.0715, 0.036, 0.003, 0.001), M.black, [-0.0935, 0.1775, 0.0045], radio);
    key(radio, -0.1538, 0.1795, 0.0215, 0.0175, lamp(0xf23a3a, 0.55), 0.006, 0.006);
    const [blue, orange, green] = [standard(0x0d50b8, 0.35), standard(0xe06312, 0.4), standard(0x0c7a48, 0.4)];
    [[-0.1185, 0.187, blue], [-0.095, 0.187, orange], [-0.0722, 0.187, orange], [-0.1185, 0.169, orange], [-0.095, 0.169, orange], [-0.0733, 0.169, green]].forEach(([x, h, m]) => key(radio, x as number, h as number, 0.0195, 0.0145, m as THREE.Material, 0.005, 0.0055));
    mesh(disc(0.0142, 0.012, 0.0125), M.black, [-0.041, 0.18, 0.0095], radio); mesh(disc(0.0088, 0.005, 0.0082), standard(0xc79f1c, 0.35), [-0.041, 0.18, 0.0178], radio);
    const COLUMNS = [-0.1502, -0.1322, -0.1145, -0.0962, -0.0688, -0.051, -0.033], ROWS = [0.101, 0.083, 0.0645, 0.0455], [yellow, scarlet] = [standard(0xe2cb1a, 0.45), standard(0xc9152c, 0.4)];
    ROWS.forEach((h, r) => COLUMNS.forEach((x, k) => {
      if (r === 0 && k > 0 && k < 4) return;
      key(radio, x, h, 0.0122, 0.0132, r === 1 && k < 3 ? scarlet : yellow, 0.004, 0.0022);
    }));
    sheet(radio, -0.078, -0.11, 0.054, 0.074, (c) => {
      c.fillStyle = "#4a3f08";
      "123456789 0 ".split("").forEach((t, i) => write(c, t, COLUMNS[4 + (i % 3)], -ROWS[Math.floor(i / 3)], 0.0058, 600));
    }, 0.0065, 0.05);
    for (const [x, h] of [[-0.181, 0.151], [-0.1815, 0.0745], [-0.143, 0.0285], [-0.04, 0.028], [-0.0012, 0.149], [-0.0015, 0.073]]) screw(radio, x, h, 0.004);
  }

  // ── The desk ───────────────────────────────────────────────────────────
  {
    // Its front edge as a line with eased corners, and the roll swept along it.
    const edge: Plan = [[WALL[0], 0.6], [-0.4, 0.475], [-0.25, 0.395], [0.225, 0.393], [0.39, 0.478], [0.73, 0.478], [1.1, 0.385], [WALL[1], 0.17]], pts = edge.map(([x, z]) => new THREE.Vector2(x, z)), path: THREE.Vector2[] = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const ease = (to: THREE.Vector2) => to.clone().sub(pts[i]).setLength(Math.min(0.075, to.distanceTo(pts[i]) * 0.45)).add(pts[i]), curve = new THREE.QuadraticBezierCurve(ease(pts[i - 1]), pts[i], ease(pts[i + 1]));
      path.push(...curve.getPoints(14));
    }
    path.push(pts[pts.length - 1]);
    const R = 0.022, THICK = 0.09, profile: Pt[] = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); profile.push([R * Math.sin(a) - R, R * Math.cos(a) - R]); }
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); profile.push([R * Math.cos(a) - R, -THICK + R - R * Math.sin(a)]); }
    const out = path.map((_, i) => { const d = path[Math.min(path.length - 1, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize(); return new THREE.Vector2(-d.y, d.x); });
    const swept = (section: Pt[], m: THREE.Material) => mesh(surface(section.length, path.length, (s, i) => { const [o, y] = section[s]; return [path[i].x + out[i].x * o, y, path[i].y + out[i].y * o, path[i].x, y - o]; }, true), m);
    swept(profile, M.desk); swept([[-0.012, -THICK + 0.004], [-0.012, -THICK - 0.008], [-0.05, -THICK - 0.008]], M.rubber);
    const top = new THREE.Shape(path.map((p, i) => new THREE.Vector2(p.x - out[i].x * R, -(p.y - out[i].y * R))));
    top.lineTo(WALL[1], 0.12); top.lineTo(WALL[0], 0.12); top.closePath();
    mesh(new THREE.ShapeGeometry(top).rotateX(-Math.PI / 2), M.desk);
  }

  const desk = flat(0, 0, 0.0003);
  /** A printed film let into the desk, by its near left corner. */
  const film = (x: number, z: number, w: number, d: number, turn = 0) => {
    const g = flat(x, z, 0.0006, -turn);
    mesh(plate(w, d), M.film, [w / 2, d / 2, 0], g);
    sheet(g, 0, -d, w, d, (c) => { c.strokeStyle = "rgba(150,170,172,0.55)"; c.lineWidth = 0.0012; c.strokeRect(0.0006, -d + 0.0006, w - 0.0012, d - 0.0012); }, 0.0004, 0.05, 2500);
    return g;
  };
  film(-0.359, 0.2884, 0.1765, 0.1075, 0.036); film(-0.022, 0.3141, 0.3392, 0.1716, 0.004); const switches = film(0.5064, 0.298, 0.1281, 0.0714, 0.5526);
  sheet(desk, 0.12, 0.175, 0.03, 0.05, (c) => { c.fillStyle = "#0d8f78"; c.beginPath(); c.moveTo(0.1268, 0.2165); c.lineTo(0.1302, 0.1845); c.lineTo(0.1415, 0.1822); c.fill(); }, 0.0012, 0.12);
  sheet(desk, 0.128, 0.246, 0.026, 0.016, (c) => { c.fillStyle = "#c4581c"; c.fillRect(0.1345, 0.2505, 0.0165, 0.005); }, 0.0012, 0.12);
  sheet(desk, 0.128, 0.234, 0.034, 0.01, (c) => { c.fillStyle = "#0d8f78"; write(c, "TRACÇÃO", 0.1445, 0.2405, 0.0036); }, 0.0012, 0.12);
  sheet(desk, 0.2, 0.284, 0.045, 0.018, (c) => { c.fillStyle = "#c9d2cf"; write(c, "VEL.", 0.2145, 0.2885, 0.0042); write(c, "IMPOSTA", 0.219, 0.2955, 0.0042); }, 0.0012, 0.12);

  // Combined lever: it runs ahead to pull and back to brake.
  const slot = (x: number, z: number, w: number, d: number) => mesh(block(w, 0.0024, d, 0.001), M.rubber, [x, 0.0006, z]);
  slot(0.111, 0.246, 0.026, 0.113);
  const stick = (x: number, z: number, down: number) => { const g = new THREE.Group(); g.position.set(x, -down, z); root.add(g); return g; };
  const lever = stick(0.1145, 0.244, 0.089);
  mesh(new THREE.CylinderGeometry(0.0082, 0.0082, 0.1, 20), M.brass, [0, 0.1, 0], lever); mesh(block(0.022, 0.012, 0.03, 0.004), M.rubber, [0, 0.088, 0], lever);
  mesh(new THREE.LatheGeometry(([[0, 0], [0.0122, 0], [0.0135, 0.003], [0.0166, 0.034], [0.0182, 0.044], [0.0178, 0.049], [0.0168, 0.0505]] as Pt[]).map(([a, b]) => new THREE.Vector2(a, b)), 40), M.gloss, [0, 0.145, 0], lever);
  mesh(new THREE.SphereGeometry(0.0255, 32, 8, 0, Math.PI * 2, 0, 0.72), M.white, [0, 0.1766, 0], lever);

  // The train's brake: a knob on a rubber gaiter.
  const brake = stick(-0.206, 0.237, 0.022);
  {
    const folds: Pt[] = [[0.0265, 0]];
    for (let i = 0; i < 6; i++) { const r = 0.0258 - i * 0.0023; folds.push([r, 0.0015 + i * 0.0088], [r - 0.0042, 0.0058 + i * 0.0088], [r - 0.0018, 0.0092 + i * 0.0088]); }
    mesh(new THREE.LatheGeometry([...folds, [0.006, 0.058] as Pt].map(([a, b]) => new THREE.Vector2(a, b)), 40), M.gaiter, [0, 0.0205, 0], brake);
    mesh(new THREE.LatheGeometry(([[0, 0.076], [0.0112, 0.076], [0.0138, 0.082], [0.0178, 0.11], [0.018, 0.1175], [0.0155, 0.1222], [0.008, 0.124], [0, 0.1243]] as Pt[]).map(([a, b]) => new THREE.Vector2(a, b)), 40), M.gloss, [0, 0, 0], brake);
  }
  // Ball lever in its slot, at rest.
  slot(-0.3405, 0.2445, 0.014, 0.092);
  rod([-0.331, 0, 0.272], [-0.329, 0.062, 0.2985], 0.0062, M.black); mesh(new THREE.SphereGeometry(0.0172, 32, 22), M.gloss, [-0.329, 0.0685, 0.301]);

  // Emergency mushroom.
  const mushroom = stick(-0.466, 0.26, 0.003);
  mesh(new THREE.CylinderGeometry(0.011, 0.0135, 0.05, 28), M.red, [0, 0.025, 0], mushroom);
  mesh(new THREE.LatheGeometry(([[0.01, 0.04], [0.03, 0.0465], [0.0345, 0.05], [0.0335, 0.0535], [0.02, 0.0578], [0, 0.059]] as Pt[]).map(([a, b]) => new THREE.Vector2(a, b)), 48), M.red, [0, 0, 0], mushroom);

  // Five square keys, and the row of toggles between two black cheeks.
  for (const [x, z, m] of [[-0.2505, 0.0775, M.module], [-0.2505, 0.103, M.module], [-0.2137, 0.0795, standard(0x103f9e, 0.4)], [-0.2137, 0.1045, M.module], [-0.2137, 0.13, M.module]] as [number, number, THREE.Material][]) mesh(block(0.0265, 0.006, 0.0215, 0.002), m, [x, 0.0025, z]);
  {
    slab([[-0.174, 0.012], [0.072, 0.012], [0.078, 0.137], [-0.17, 0.137]], 0.005, 0.007, 0.002, M.desk, undefined, 0.006);
    const bed = flat(-0.171, 0.129, 0.0054); mesh(plate(0.247, 0.112), M.film, [0.1235, 0.056, 0], bed);
    for (const [a, b] of [[[-0.1865, 0.013], [-0.178, 0.139]], [[0.0745, 0.02], [0.0865, 0.139]]] as [Pt, Pt][]) bar([a[0], 0.0125, a[1]], [b[0], 0.0125, b[1]], 0.011, 0.02, M.black, 0.004);
    const toggle = (x: number, z: number) => { mesh(block(0.013, 0.014, 0.02, 0.003), M.black, [x, 0.011, z]); bar([x, 0.01, z], [x, 0.029, z - 0.011], 0.0125, 0.0075, M.black, 0.003); };
    for (const x of [-0.0875, -0.0475, -0.0035]) toggle(x, 0.089);
    for (const [x, r] of [[-0.128, 0.016], [0.0545, 0.0162]]) { rod([x, 0.006, 0.086], [x, 0.03, 0.07], 0.0055, M.black); mesh(new THREE.SphereGeometry(r, 28, 20), M.gloss, [x, 0.0375, 0.0655]); }
    rod([-0.0635, 0.006, 0.108], [-0.0635, 0.016, 0.106], 0.004, M.black); mesh(new THREE.SphereGeometry(0.0088, 20, 14), M.gloss, [-0.0635, 0.0205, 0.105]);
    for (const [x, z] of [[-0.1185, 0.103], [-0.0775, 0.106], [-0.0345, 0.106], [-0.0115, 0.109], [0.006, 0.104]]) mesh(disc(0.0022, 0.0008), M.white, [x, -z, 0.0056], desk);
  }

  // Cab key, the flag-shaped handle, and the star knob beside its drum.
  {
    const lock = flat(0.2105, 0.1265); mesh(disc(0.0125, 0.0035, 0.0118), M.chrome, [0, 0, 0.0018], lock); mesh(disc(0.005, 0.012), M.steel, [0, 0, 0.008], lock);
    const bow = mesh(new THREE.TorusGeometry(0.0082, 0.0028, 8, 28), M.steel, [0.2085, 0.0285, 0.1245]); bow.rotation.y = 0.35; bow.scale.z = 0.5;
    mesh(new THREE.TorusGeometry(0.0145, 0.0008, 6, 32).rotateX(1.35), M.steel, [0.2205, 0.0085, 0.13]);
  }
  {
    const g = flat(0.207, 0.196, 0, -0.35);
    mesh(disc(0.0145, 0.006, 0.013), M.gloss, [0, 0, 0.003], g); mesh(disc(0.0085, 0.012), M.gloss, [0, 0, 0.01], g);
    mesh(new THREE.ExtrudeGeometry(new THREE.Shape([[-0.012, 0.012], [0.017, 0.012], [0.019, 0.035], [0.006, 0.05], [-0.012, 0.056]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.005, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2 }).rotateX(Math.PI / 2).translate(0, 0.0025, 0), M.black, [0, 0, 0], g);
  }
  {
    const [z0, r, sink] = [0.2465, 0.0745, 0.0375], width: Pt = [0.279, 0.3015], reach = Math.acos(sink / r);
    const rim = (x: number, i: number, k: number): Vec => { const a = -reach + (2 * reach * i) / k; return [x, r * Math.cos(a) - sink, z0 + r * Math.sin(a)]; };
    mesh(surface(33, 2, (i, c) => [...rim(width[c], i, 32), c, i / 32], true), M.gloss);
    for (const x of width) {
      const cheek = new THREE.Shape(Array.from({ length: 33 }, (_, i) => { const [, y, z] = rim(x, i, 32); return new THREE.Vector2(z, y); }));
      mesh(new THREE.ShapeGeometry(cheek).rotateY(-Math.PI / 2), M.rubber, [x, 0, 0]);
    }
    slot(0.29, 0.2465, 0.034, 0.137);
    const knob = new THREE.Group(); knob.position.set(0.2765, 0.0205, 0.3055); knob.rotation.set(-0.5, 0.25, 0.2); root.add(knob);
    mesh(new THREE.CylinderGeometry(0.0145, 0.0165, 0.018, 28).rotateX(Math.PI / 2), M.black, [0, 0, 0], knob); mesh(disc(0.006, 0.03), M.black, [0, 0, -0.018], knob);
    for (let i = 0; i < 8; i++) mesh(new THREE.CapsuleGeometry(0.0056, 0.009, 4, 10).rotateX(Math.PI / 2), M.black, [Math.cos(i * Math.PI / 4) * 0.0148, Math.sin(i * Math.PI / 4) * 0.0148, 0], knob);
  }
  // Turn-switch on a steel square, a key beside it, and four switches on their film.
  {
    const g = flat(0.4155, 0.191, 0, -0.62); mesh(block(0.0455, 0.0455, 0.003, 0.0008), M.steel, [0, 0, 0.0015], g); mesh(disc(0.0155, 0.014, 0.0145), M.black, [0, 0, 0.01], g); mesh(block(0.009, 0.029, 0.013, 0.003), M.black, [0, 0, 0.022], g);
    const k = flat(0.4695, 0.2232, 0, -0.5526); mesh(block(0.0285, 0.02, 0.006, 0.002), M.module, [0, 0, 0.003], k);
    [0.0165, 0.0485, 0.08, 0.1115].forEach((x, i) => {
      mesh(block(0.012, 0.02, 0.012, 0.003), M.black, [x, 0.034, 0.006], switches);
      const arm = new THREE.Group(); arm.position.set(x, 0.034, 0.008); arm.rotation.x = -0.45; switches.add(arm);
      mesh(block(0.0115, 0.0085, 0.032, 0.003), M.black, [0, 0, 0.014], arm);
      if (i === 0) { const bow = mesh(new THREE.CylinderGeometry(0.0072, 0.0072, 0.028, 24).rotateZ(Math.PI / 2), M.steel, [0, 0, 0.034], arm); bow.castShadow = true; } else mesh(block(0.0135, 0.0125, 0.008, 0.002), M.black, [0, 0, 0.031], arm);
      mesh(disc(0.002, 0.0006), M.white, [x + 0.005, 0.0125, 0.0006], switches);
    });
  }

  // The sheet it was photographed with, its table too faint to read.
  {
    const outline: Plan = [[-0.0605, 0.148], [0.0885, 0.1505], [0.0865, 0.334], [-0.0655, 0.329]], g = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)))), uv = g.getAttribute("uv"), p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 0.07) / 0.16, 1 + (p.getY(i) + 0.145) / 0.19);
    mesh(g, printed(painted(800, 950, (c) => {
      c.fillStyle = "#e9ebf0"; c.fillRect(0, 0, 800, 950);
      c.strokeStyle = "#b9bfca"; c.lineWidth = 2; c.strokeRect(84, 60, 640, 820);
      for (let i = 0; i < 22; i++) line(c, [84, 130 + i * 34], [724, 130 + i * 34]);
      for (const x of [180, 260, 350, 430, 510, 600, 660]) line(c, [x, 96], [x, 880]);
    }), 0.05), [0, 0, 0.0022], desk);
  }

  // ── Windscreen, two panes, set from the exterior ───────────────────────
  const pane = (x: number, y: number, out = 0): Vec => [x, y, -0.6 + 0.4 * (y - 0.053) - out], POST = 0.587, HEAD = 0.805;
  for (const s of [-1, 1]) {
    const at = (d: number, y: number, out = 0): Vec => pane(POST + s * d, y, out);
    bar(at(0.99, 0.03), at(0.99, 0.625), 0.05, 0.03, M.rubber); bar(at(0.99, 0.615), at(0.885, HEAD), 0.05, 0.03, M.rubber); bar(at(0.9, HEAD), at(0, HEAD), 0.03, 0.03, M.rubber); bar(at(1.0, 0.045), at(0, 0.045), 0.026, 0.03, M.rubber);
    // Its wiper, hung from below the glass.
    rod(at(0.836, -0.02, 0.05), at(0.965, 0.35, 0.05), 0.0065, M.rubber); rod(at(0.955, 0.09, 0.035), at(0.985, 0.63, 0.035), 0.005, M.rubber);
    // The blind, rolled up under the lintel.
    rod([POST + s * 0.05, HEAD + 0.012, -0.25], [POST + s * 0.86, HEAD + 0.012, -0.25], 0.018, M.ceiling);
  }
  bar(pane(POST, 0.02, -0.02), pane(POST, HEAD, -0.02), 0.062, 0.05, M.rubber, 0.008);
  mesh(block(0.036, 0.034, 0.03, 0.004), M.module, [0.52, 0.108, -0.53]); rod([0.52, 0.06, -0.53], [0.52, 0.1, -0.53], 0.005, M.steel);
  panel([WALL[0], CEILING, -0.02], [WALL[1], CEILING, -0.02], [WALL[0], HEAD + 0.012, -0.29], [WALL[1], HEAD + 0.012, -0.29], M.ceiling);

  // ── The pillar at the left: a dark plate with the strip of controls ────
  {
    const post = new THREE.Group(); post.position.set(WALL[0], 0, 0.02); post.rotation.y = Math.atan2(0.698, 0.716); root.add(post);
    const cut = (points: Pt[], r: number, m: THREE.Material, z: number) => {
      const s = new THREE.Shape(), pts = points.map(([a, b]) => new THREE.Vector2(a, b));
      pts.forEach((p, i) => { const a = pts.at(i - 1)!.clone().sub(p).setLength(r).add(p), b = pts[(i + 1) % pts.length].clone().sub(p).setLength(r).add(p); if (i) s.lineTo(a.x, a.y); else s.moveTo(a.x, a.y); s.quadraticCurveTo(p.x, p.y, b.x, b.y); });
      return mesh(new THREE.ShapeGeometry(s, 8), m, [0, 0, z], post);
    };
    cut([[-0.02, 0.0], [0.56, 0.0], [0.45, CEILING], [-0.02, CEILING]], 0.002, M.dark, 0);
    cut([[0.1105, 0.262], [0.402, 0.236], [0.262, 0.64], [0.15, 0.64]], 0.028, M.panel, 0.004);
    const strip = new THREE.Group(); strip.position.set(0.2302, 0.2544, 0.0045); strip.rotation.z = -0.118; post.add(strip);
    mesh(block(0.0575, 0.37, 0.004, 0.001), M.module, [0, 0.185, 0], strip);
    // From above: a lever in a gate, a green lamp, and a lock with the keys hanging from it.
    mesh(block(0.019, 0.037, 0.001, 0.0004), M.black, [-0.002, 0.202, 0.0024], strip); mesh(disc(0.005, 0.03), M.black, [0.002, 0.1985, 0.016], strip); mesh(new THREE.SphereGeometry(0.0135, 28, 20), M.gloss, [0.002, 0.1985, 0.036], strip);
    mesh(block(0.032, 0.0225, 0.003, 0.0008), M.black, [0.0, 0.12, 0.002], strip); mesh(block(0.0245, 0.0175, 0.003, 0.0008), lamp(0x0a8a4e, 0.12), [0.001, 0.12, 0.0035], strip);
    mesh(new THREE.TorusGeometry(0.0165, 0.0014, 8, 36), M.chrome, [0.003, 0.049, 0.006], strip); mesh(disc(0.0125, 0.012), M.gloss, [0.0025, 0.053, 0.008], strip); mesh(block(0.009, 0.041, 0.008, 0.004), M.gloss, [-0.0145, 0.066, 0.017], strip).rotation.z = 0.94;
    for (const [a, b] of [[-0.004, 0.02], [0.003, 0.008], [0.0095, 0.03]]) mesh(block(0.0055, 0.05, 0.0015, 0.0006), M.steel, [a, 0.012 - b * 0.4, 0.008], strip);
  }

  // Its lighter return, from the plate's edge to the glass.
  {
    const edge = (y: number): Vec => { const s = 0.558 - 0.11 * (y / CEILING); return [WALL[0] + 0.716 * s, y, 0.02 - 0.698 * s]; }, glass = (y: number): Vec => pane(POST - (y > 0.63 ? 0.9 : 1.005), y, -0.018);
    panel(edge(0.62), glass(0.62), edge(0), glass(0), M.pillar); panel(edge(HEAD + 0.02), glass(HEAD + 0.02), edge(0.62), glass(0.62), M.pillar);
  }

  // ── Walls with their windows, bulkhead, ceiling, floor ─────────────────
  for (const [x, out] of [[WALL[0], -1], [WALL[1], 1]]) {
    const wall = new THREE.Shape([[-0.62, FLOOR], [1.5, FLOOR], [1.5, CEILING], [-0.62, CEILING]].map(([z, y]) => new THREE.Vector2(z, y)));
    const opening = (g: number) => {
      const pts = [[0.115 - g * 1.2, 0.088 - g], [0.685 + g, 0.088 - g], [0.685 + g, 0.618 + g], [0.345 - g * 0.7, 0.618 + g]].map(([a, b]) => new THREE.Vector2(a, b)), s = new THREE.Shape(), r = 0.07 + g;
      pts.forEach((p, i) => { const a = pts.at(i - 1)!.clone().sub(p).setLength(r).add(p), b = pts[(i + 1) % 4].clone().sub(p).setLength(r).add(p); if (i) s.lineTo(a.x, a.y); else s.moveTo(a.x, a.y); s.quadraticCurveTo(p.x, p.y, b.x, b.y); });
      s.closePath();
      return s;
    };
    wall.holes.push(opening(0));
    mesh(new THREE.ExtrudeGeometry(wall, { depth: 0.05, bevelEnabled: false }).rotateY(-Math.PI / 2), M.wall, [out < 0 ? x : x + 0.05, 0, 0]);
    const seal = opening(0.022); seal.holes.push(opening(0));
    mesh(new THREE.ExtrudeGeometry(seal, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3 }).rotateY(-Math.PI / 2), M.rubber, [out < 0 ? x + 0.008 : x - 0.001, 0, 0]);
  }
  const wide = WALL[1] - WALL[0], mid = (WALL[0] + WALL[1]) / 2;
  mesh(new THREE.PlaneGeometry(wide, CEILING - FLOOR).rotateY(Math.PI), M.wall, [mid, (CEILING + FLOOR) / 2, 1.5]);
  mesh(new THREE.PlaneGeometry(wide, 1.56).rotateX(Math.PI / 2), M.ceiling, [mid, CEILING, 0.74]);
  mesh(new THREE.PlaneGeometry(wide, 2.2).rotateX(-Math.PI / 2), M.floor, [mid, FLOOR, 0.5]);
  panel([1.6, CEILING, -0.17], [WALL[1], CEILING, 0], [1.6, 0.02, -0.61], [WALL[1], 0.02, 0.02], M.dark);

  // ── Under the desk: a cupboard on each side of the knees, and the footrest ─
  mesh(block(0.44, 0.66, 0.36, 0.01), M.dark, [-0.43, -0.43, 0.14]); mesh(block(0.004, 0.62, 0.004, 0.001), M.steel, [-0.212, -0.43, 0.321]);
  mesh(block(1.66, 0.68, 0.34, 0.01), M.dark, [1.15, -0.44, 0.18]); mesh(block(0.56, 0.7, 0.02, 0.002), M.knee, [0.05, -0.44, -0.03]);
  {
    const rest = new THREE.Group(); rest.position.set(0.045, -0.64, 0.125); rest.rotation.x = 0.35; root.add(rest);
    mesh(block(0.27, 0.014, 0.13, 0.004), M.knee, [0, 0, 0], rest); mesh(block(0.272, 0.02, 0.006, 0.002), M.steel, [0, -0.002, 0.067], rest);
    // A small plate with a green and a red lamp, and the handset beside it.
    mesh(block(0.076, 0.12, 0.004, 0.002), M.black, [0.427, -0.305, 0.352]); mesh(block(0.02, 0.012, 0.004, 0.001), lamp(0x0a8a5a, 0.1), [0.406, -0.262, 0.355]); mesh(block(0.034, 0.013, 0.004, 0.001), lamp(0x9c1420, 0.1), [0.44, -0.264, 0.355]);
    mesh(disc(0.014, 0.014, 0.012), M.black, [0.427, -0.31, 0.361]);
    bar([0.533, -0.235, 0.37], [0.52, -0.42, 0.37], 0.052, 0.03, M.black, 0.014);
  }

  // The Driver's seat and its arms, facing ahead.
  slab([[-0.24, 0.72], [0.24, 0.72], [0.23, 1.18], [-0.23, 1.18]], -0.3, 0.11, 0.035, M.fabric, undefined, 0.07);
  for (const s of [-1, 1]) slab([[s * 0.3 - 0.04, 0.72], [s * 0.3 + 0.04, 0.72], [s * 0.3 + 0.04, 1.12], [s * 0.3 - 0.04, 1.12]], -0.1, 0.05, 0.02, M.dark, undefined, 0.03);

  /** Lever tilt for each notch: evenly spread, as an estimate. Positive is towards the Driver. */
  const LEVER = (notch: number) => deg(notch >= 0 ? -6.5 * notch : -6 * Math.max(-4, notch)), BRAKE_TILT = (notch: number) => deg(notch >= 0 ? 0 : notch <= -5 ? 24 : -4.2 * notch);
  /** Before the middle panel, from the Driver's eye: the middle, and half the size. */
  const display = (a: number, h: number, wide: number, high: number, out: number) => ({ at: v(on(MAIN, [a, h], out)).sub(v(EYE)).toArray(), x: MAIN.along.clone().multiplyScalar(wide).toArray(), y: MAIN.up.clone().multiplyScalar(high).toArray() });
  let leverAt = 0, brakeAt = 0, pushed = 0, blink = 0;
  return {
    group: cab,
    seat: { behind: DESK.behind + EYE[2], up: DESK.up + EYE[1], right: DESK.right + EYE[0] },
    convel: { main: display(-0.0225, 0.043, 0.0181, 0.0097, 0.0066), next: display(-0.12975, 0.043, 0.0149, 0.0097, 0.0066), over: display(-0.0595, 0.0425, 0.0078, 0.0078, 0.0094) },
    update(s, dt) {
      const i = read(s, dt);
      speedHand(angleOf(SPEED, i.kmh)); showKmh(Math.round(i.kmh));
      effortHand(effortAngle(i.effort)); askedHand(effortAngle(i.asked)); voltHand(angleOf(VOLTS, i.kilovolts));
      cylinders[0](i.cylinderB); cylinders[1](i.cylinderA); supply[0](i.reservoir); supply[1](i.pipe); regulated(i.regulated);

      blink += dt;
      light(2, 0, s.vigilance && blink % 0.5 < 0.25); light(4, 1, i.pipe < 4.7);

      const notch = Math.max(-5, Math.min(4, s.notch)), k = 1 - Math.exp(-dt * 12);
      const to = notch <= -5 ? 0 : LEVER(notch), tilt = BRAKE_TILT(notch), press = notch <= -5 ? 1 : 0;
      const moving = Math.abs(to - leverAt) + Math.abs(tilt - brakeAt) > 0.003 || Math.abs(press - pushed) > 0.02;
      leverAt += (to - leverAt) * k; brakeAt += (tilt - brakeAt) * k; pushed += (press - pushed) * k;
      lever.rotation.x = leverAt; brake.rotation.x = brakeAt; mushroom.position.y = -0.003 - 0.012 * pushed;
      return moving;
    },
  };
};
