// CAB MODEL — CP UTD 592, the driving position in 3D.
//
// MEASURED off one photograph from trainlogistic.com (T. Henriques & C. Amendoeira).
// IT SHOWS THE VERSION BEFORE THE REBUILD, not the 592.2 driven here: it was taken on 18 May
// 2013, and CP had its first 592.2 in 2014. The 08, 04 and 07 written on the desk are the
// last figures of 592.004, since gone back to Spain. No photograph of a 592.2's desk was found.
// The official report F2018/02 says what the rebuild changed there: the brake is worked
// electrically, a lamp and a sound tell that the doors are shut, and the panel has lamps of
// its own. The windscreen's outer pane differs too.
//
// The camera was solved from the desk's own edges and the cards on it, and every dial
// then comes out round and every card square.
// The scale is from the ABB speedometer and the CONVEL panel, both of a size known from
// other cabs, and is good to 4 %: it makes the small gauges 79 mm across, a stock size.
//
// Left blank, because the photograph does not show them clearly: every label but
// VELOCIMETRO, the cards' and switches' names, the two small gauges' numerals, the second
// large dial's whole face, the numbers beside the power handle, and the radio's keys.
// The clock stands at the 1:17 it was photographed at: a cab is not told the time.
//
// ESTIMATED: the seat, the ceiling, everything left of the middle window, the side
// door past its frame and what is under the desk. Off exterior photographs: how high the
// windscreen reaches. Left out: the papers and bag lying on the desk that day, and the
// switch cabinet on the bulkhead, which is behind the Driver.
//
// Which lamp stands for what is the simulator's own: amber for doors, as it was lit at a
// platform, the reds for an emergency and the safety device, blue for the brake.
//
// Built in the desk's own axes: x right from the main panel's left foot, y up from the
// desktop, z towards the Driver from the foot of that panel; in units of SCALE metres.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-utd-592.ts";
import { angleOf, cabKit, grainMap, painted, printed, SANS, tile, wearMap } from "./cab-kit.ts";
import { displaysOn } from "./convel-displays.ts";
import { fillText } from "./lettering.ts";
import { cpMark } from "./shapes.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Paint, Plan, Vec } from "./cab-kit.ts";

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;

/** The desk was measured before the dials fixed its size: one unit is this many metres. */
const SCALE = 1.075, METRE = 1 / SCALE;
const EYE: Vec = [0.17, 0.47, 0.6];
const deg = THREE.MathUtils.degToRad;
const SHELF = 0.173, BENCH = 0.2065, WALL = 0.645, COUNTER = -0.02;
const GLASS = { z: -0.33, y: 0.185, lean: deg(14.7) };       // the windscreen's plane
const CEILING = 1.13, FLOOR = -0.78, FAR_WALL = -1.8;

/** Where a scale runs; these faces are painted here, not by the kit. Degrees clockwise from three o'clock. */
const scale = (from: number, to: number, start: number, sweep: number): DialFace =>
  ({ from, to, start, sweep, major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} });
const HASLER = scale(0, 140, 90, 336);                       // 24° for every 10 km/h, from the bottom round
const ABB = scale(0, 150, 151, 238);
const REVS = scale(0, 1, 135, 270), BAR = scale(0, 10, 135, 270);

const INK = "#24221f", PALE = "#e6e4da";
const write = (c: Ctx, text: string, x: number, y: number, h: number, weight = 600, font = SANS) => {
  c.save();
  c.translate(x, y);
  c.scale(h / 72, h / 72);
  c.textAlign = "center"; c.textBaseline = "alphabetic";
  fillText(c, `${weight} 100px ${font}`, text, 0, 36);
  c.restore();
};
const stroke = (c: Ctx, ...pts: Pt[]) => { c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.stroke(); };
const spot = (c: Ctx, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
/** Lines of print too small to read, as the photograph shows them. */
const smallPrint = (c: Ctx, x: number, y: number, w: number, rows: number, pitch: number, h: number) => {
  for (let i = 0; i < rows; i++) for (let at = 0, k = i; at < w * (0.6 + ((i * 7) % 5) * 0.09); k++) { const l = 0.0018 + ((k * 13) % 7) * 0.0005; c.fillRect(x + at, y + i * pitch, Math.min(l, w - at), h); at += l + 0.0008; }
};

export default (P: TrainProfile): CabModel => {
  const read = createInstruments(P);
  const cab = new THREE.Group(), root = new THREE.Group();
  root.position.set(-EYE[0] * SCALE, -EYE[1] * SCALE, -EYE[2] * SCALE);
  root.scale.setScalar(SCALE);
  cab.add(root);

  const grain = grainMap(), wear = wearMap();
  /** Smudges, runs of dirt and paint chipped to the primer. */
  const grime = painted(1024, 1024, (c) => {
    c.fillStyle = "#f4f3f0"; c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 150; i++) {
      const x = Math.random() * 1024, y = Math.random() * 1024, q = 20 + Math.random() * 130, g = c.createRadialGradient(x, y, 0, x, y, q);
      g.addColorStop(0, `rgba(96,86,72,${0.03 + Math.random() * 0.09})`); g.addColorStop(1, "rgba(96,86,72,0)");
      c.fillStyle = g; c.fillRect(x - q, y - q, q * 2, q * 2);
    }
    for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(48,42,36,${0.25 + Math.random() * 0.5})`; c.beginPath(); c.ellipse(Math.random() * 1024, Math.random() * 1024, 0.8 + Math.random() * 3, 0.6 + Math.random() * 1.5, Math.random() * 3, 0, 7); c.fill(); }
  });
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  /** Brushed-on gloss paint over sheet steel, forty years of it. */
  const painting = (color: number, roughness: number) => standard(color, roughness, 0, {
    map: tile(grime, 1.3), bumpMap: tile(wear, 2.2), bumpScale: 0.35, roughnessMap: tile(wear, 1.6), side: THREE.DoubleSide,
  });
  const lamp = (color: number, lit = 0) => standard(color, 0.25, 0, { emissive: color, emissiveIntensity: lit });
  const M = {
    desk: painting(0xb8b5b0, 0.4),
    counter: painting(0xaeb6bc, 0.38),
    panel: painting(0x98958c, 0.5),
    shell: painting(0xb5b3ac, 0.45),
    wall: painting(0xa9a8a2, 0.55),
    post: painting(0x77787a, 0.6),
    ceiling: painting(0xb4b3ad, 0.7),
    cream: standard(0xb9b59f, 0.5, 0, { roughnessMap: tile(wear, 3) }),
    putty: standard(0xcdbf94, 0.5),
    green: standard(0x175343, 0.8),
    olive: standard(0x4d5c4c, 0.6, 0, { roughnessMap: tile(wear, 6) }),
    slate: standard(0x28332f, 0.6),
    radio: standard(0x24272b, 0.5, 0, { bumpMap: tile(grain, 9), bumpScale: 0.08 }),
    key: standard(0x8f918e, 0.6),
    black: standard(0x101113, 0.42),
    rubber: standard(0x0a0b0c, 0.9, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x050506, 0.12, 0.1, { roughnessMap: tile(wear, 9) }),
    steel: standard(0xa9a9a5, 0.42, 0.6, { roughnessMap: tile(wear, 2.3) }),
    chrome: standard(0xd4d6d6, 0.16, 1),
    brass: standard(0x77624a, 0.42, 0.75, { roughnessMap: tile(wear, 5) }),
    frame: standard(0x5e574e, 0.65),
    seat: standard(0x3a3840, 0.95),
    dark: standard(0x151513, 0.9, 0, { side: THREE.DoubleSide }),
    white: standard(0xeceae2, 0.6, 0, { emissive: 0xeceae2, emissiveIntensity: 0.22 }),
    redHand: standard(0xb83224, 0.6, 0, { emissive: 0xb83224, emissiveIntensity: 0.25 }),
    orange: standard(0xd9743a, 0.5, 0, { emissive: 0xd9743a, emissiveIntensity: 0.35 }),
    yellow: standard(0xe5b81c, 0.5, 0, { emissive: 0xe5b81c, emissiveIntensity: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, bar, rod, panel, turned, slab, flat, screw } = cabKit(root, M, { deskY: 0 });

  /** A see-through sheet of lettering over part of a surface; `x0`, `y0` is its top left, y down. */
  function sheet(parent: THREE.Object3D, x0: number, y0: number, w: number, h: number, paint: Paint, lift = 0.0006, glow = 0.08, perMetre = 5000) {
    const map = painted(Math.round(w * perMetre), Math.round(h * perMetre), (c) => {
      c.setTransform(perMetre, 0, 0, perMetre, -x0 * perMetre, -y0 * perMetre);
      c.strokeStyle = c.fillStyle = INK; c.lineJoin = c.lineCap = "round";
      paint(c);
    });
    return mesh(plate(w, h), printed(map, glow, true), [x0 + w / 2, -y0 - h / 2, lift], parent);
  }
  /** A surface that leans back from a foot: `a` runs along it, `h` up its slope, `out` off it. */
  interface Face { group: THREE.Group; at(a: number, h: number, out?: number): Vec }
  function face(foot: Vec, turn: number, lean: number, size = 1): Face {
    const t = deg(turn), l = deg(lean), along = v([Math.cos(t), 0, -Math.sin(t)]);
    const out = v([Math.sin(t) * Math.cos(l), Math.sin(l), Math.cos(t) * Math.cos(l)]), up = out.clone().cross(along);
    const group = new THREE.Group();
    group.applyMatrix4(new THREE.Matrix4().makeBasis(along, up, out));
    group.position.set(...foot);
    group.scale.setScalar(size);
    root.add(group);
    return { group, at: (a, h, o = 0) => v(foot).addScaledVector(along, a).addScaledVector(up, h).addScaledVector(out, o).toArray() };
  }
  /** A flat outline standing `z` off its frame, and the same given some thickness. */
  const cut = (parent: THREE.Object3D, shape: THREE.Shape, m: THREE.Material, z = 0) => mesh(new THREE.ShapeGeometry(shape, 24), m, [0, 0, z], parent);
  const thick = (parent: THREE.Object3D, shape: THREE.Shape, d: number, m: THREE.Material, z = 0, round = 0.0008) =>
    mesh(new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: round > 0, bevelSize: round, bevelThickness: round, bevelSegments: 2, curveSegments: 24 }), m, [0, 0, z], parent);
  const outline = (...pts: Pt[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const rounded = (x0: number, y0: number, x1: number, y1: number, r: number) => turned([[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]], r);
  /** Turned from a profile of (radius, height), listed from the middle outwards. */
  const lathe = (pts: Pt[], m: THREE.Material, parent: THREE.Object3D, at: Vec = [0, 0, 0], sides = 64) =>
    mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), sides).rotateX(Math.PI / 2), m, at, parent);
  const group = (parent: THREE.Object3D, x: number, y: number, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  /** A dial's hand: its root and tip as distances from the pivot. */
  const hand = (parent: THREE.Object3D, m: THREE.Material, from: number, to: number, w: number, z: number, tip = 0.2) => {
    const g = group(parent, 0, 0, z);
    mesh(new THREE.ShapeGeometry(outline([from, -w], [to * 0.8, -w], [to, -w * tip], [to, w * tip], [to * 0.8, w], [from, w])), m, [0, 0, 0], g);
    return (angle: number) => { g.rotation.z = -angle; };
  };
  /** A round dial painted in metres from its centre, y down. */
  const dialFace = (parent: THREE.Object3D, r: number, z: number, glow: number, paint: Paint) => mesh(new THREE.CircleGeometry(r, 80), printed(painted(1024, 1024, (c) => {
    c.setTransform(512 / r, 0, 0, 512 / r, 512, 512);
    paint(c);
  }), glow), [0, 0, z], parent);

  // ── Desk: a painted steel box, open for the Driver's knees ─────────────
  const FRONT = 0.315;
  slab([[-0.25, -0.02], [0.68, -0.02], [WALL + 0.003, 0.336], [0.462, 0.3365], [0.414, 0.343], [0.386, FRONT], [-0.25, FRONT]], 0, 0.034, 0.0028, M.desk, undefined, 0.004);
  mesh(block(0.636, 0.05, 0.004, 0.0015), M.desk, [0.068, -0.03, FRONT - 0.003]);
  panel([0.386, -0.002, FRONT - 0.001], [0.414, -0.002, 0.342], [0.386, -0.055, FRONT - 0.001], [0.414, -0.055, 0.342], M.desk);
  mesh(block(0.232, 0.053, 0.004, 0.0015), M.desk, [0.53, -0.029, 0.335]);
  // The raised trim along the left edge, and the seam of the right-hand part.
  bar([-0.2475, 0.0015, FRONT + 0.001], [-0.2475, 0.0015, -0.2], 0.007, 0.006, M.desk, 0.0025);
  bar([0.4785, 0.0003, 0.02], [0.4615, 0.0003, 0.335], 0.0011, 0.0005, M.rubber, 0.0002);
  const desk = flat(0, 0, 0.0002);
  for (const [x, z] of [[-0.093, 0.162], [-0.094, 0.262], [-0.024, 0.261]]) {
    lathe([[0, 0.0012], [0.0045, 0.0011], [0.0062, 0.0002]], M.steel, desk, [x, -z, 0], 24);
    mesh(block(0.0085, 0.0011, 0.0006, 0.0002), M.rubber, [x, -z, 0.0013], desk).rotation.z = 0.5;
  }
  // Under it: the pedestal at the right with its recess, the apron's back, a dark footwell.
  mesh(block(0.115, 0.7, 0.3, 0.003), M.shell, [0.4575, -0.42, 0.172]);
  mesh(block(0.13, 0.26, 0.29, 0.003), M.shell, [0.58, -0.64, 0.18]); mesh(block(0.13, 0.05, 0.29, 0.003), M.shell, [0.58, -0.08, 0.18]);
  mesh(block(0.13, 0.48, 0.02, 0.002), M.dark, [0.58, -0.33, 0.1]);
  for (const [x, y, z] of [[0.592, -0.047, 0.342], [0.572, -0.15, 0.27], [0.575, -0.21, 0.27], [0.57, -0.27, 0.26]] as Vec[]) lathe([[0, 0.012], [0.011, 0.011], [0.014, 0.006], [0.015, 0]], M.black, root, [x, y, z], 28);
  mesh(new THREE.PlaneGeometry(0.7, 0.75), M.dark, [0.08, -0.4, -0.05]);
  mesh(block(0.01, 0.75, 0.55, 0.002), M.dark, [-0.246, -0.41, 0.03]);

  // ── The three panels under one shelf ───────────────────────────────────
  const main = face([0, 0, 0], 0, 35), right = face([0.4126, 0, 0.001], -33, 35.8), left = face([0.001, 0, 0.001], 33, 35.5);
  const TOP = 0.2125;
  const recessed = (shape: THREE.Shape, ...holes: [number, number, number][]) => { for (const [x, y, r] of holes) shape.holes.push(new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, true)); return shape; };
  const SPEEDO: [number, number, number] = [0.0535, 0.1115, 0.0608];
  thick(main.group, recessed(outline([0.0015, 0.001], [0.4125, 0.001], [0.478, TOP], [-0.064, TOP]), SPEEDO), 0.002, M.panel, -0.002, 0);
  thick(left.group, outline([-0.2805, 0.001], [-0.003, 0.001], [0.0605, TOP], [-0.189, TOP]), 0.002, M.panel, -0.002, 0);
  thick(right.group, outline([0.0015, 0.001], [0.272, 0.001], [0.183, TOP + 0.008], [-0.067, TOP + 0.008]), 0.002, M.panel, -0.002, 0);
  for (const s of [main, left, right]) bar(s.at(s === left ? -0.28 : 0, 0.0005, 0.0006), s.at(s === left ? 0 : s === main ? 0.412 : 0.27, 0.0005, 0.0006), 0.0022, 0.0012, M.frame, 0.0004);
  // A dark joint runs up where each pair of panels meets.
  for (const [wing, foot] of [[left, main.at(0.0005, 0.001)], [right, main.at(0.4123, 0.001)]] as [Face, Vec][]) {
    const out = (f: Face) => v(f.at(0, 0, 1)).sub(v(f.at(0, 0))), a = out(main), b = out(wing), up = a.clone().cross(b);
    const from = v(foot).addScaledVector(a.add(b).normalize(), 0.0004);
    bar(from.toArray(), from.clone().addScaledVector(up, (SHELF - 0.012) / up.y).toArray(), 0.0026, 0.0014, M.rubber, 0.0004);
  }
  for (const [s, pts] of [
    [main, [[-0.047, 0.2], [0.123, 0.199], [0.298, 0.1965], [0.43, 0.195]]], [left, [[0.022, 0.199], [-0.262, 0.0125], [-0.0115, 0.0135]]], [right, [[0.185, 0.204], [-0.045, 0.197], [0.0085, 0.0105]]],
  ] as [Face, Pt[]][]) for (const [x, y] of pts) screw(s.group, x, y, 0);

  // The shelf over them, its lip folded down, and the housing's left end.
  const lip: Vec[] = [[-0.2225, SHELF - 0.003, 0.004], [0.0005, SHELF, -0.1505], [0.5, SHELF + 0.004, -0.14], [WALL - 0.004, SHELF + 0.011, 0.001]];
  mesh(new THREE.ShapeGeometry(new THREE.Shape(([[-0.2225, 0.004], [0.0005, -0.1505], [0.5, -0.1505], [WALL, -0.1505], [WALL, -0.45], [-0.13, -0.45], [-0.13, -0.17]] as Plan).map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2), M.shell, [0, SHELF - 0.001, 0]);
  panel([0.5, SHELF + 0.004, -0.32], [WALL, SHELF + 0.011, -0.32], lip[2], lip[3], M.shell);
  lip.slice(1).forEach(([x, y, z], i) => {
    const [px, py, pz] = lip[i];
    bar([px, py - 0.006, pz], [x, y - 0.006, z], 0.0145, 0.0035, M.shell, 0.0012);
    if (i < 2) bar([px, py - 0.0155, pz + 0.001], [x, y - 0.0155, z + 0.001], 0.005, 0.002, M.rubber, 0.0004);
  });
  // What is behind the lip, over the panels' tops.
  bar([0.005, SHELF - 0.02, -0.158], [0.488, SHELF - 0.018, -0.153], 0.045, 0.004, M.dark, 0.001);
  bar([0.484, SHELF - 0.018, -0.155], [WALL - 0.004, SHELF - 0.009, -0.013], 0.045, 0.004, M.dark, 0.001);
  panel([0.0005, BENCH, -0.182], [0.56, BENCH, -0.182], [0.0005, SHELF, -0.1495], [0.5, SHELF + 0.004, -0.1395], M.shell);
  mesh(block(0.66, BENCH - SHELF + 0.02, 0.16, 0.002), M.shell, [0.33, (BENCH + SHELF) / 2 - 0.01, -0.264]);
  const END = { foot: [-0.2435, -0.018, 0.152] as Vec, top: [-0.2235, 0.17, 0.004] as Vec, back: [-0.2425, 0.084, -0.176] as Vec, low: [-0.245, -0.018, -0.205] as Vec };
  panel(END.back, END.top, END.low, END.foot, M.shell);
  for (const [a, b] of [[END.top, END.back], [END.back, END.low]]) bar(a, b, 0.004, 0.022, M.shell, 0.0015);
  bar(left.at(-0.284, 0, -0.002), left.at(-0.192, TOP, -0.002), 0.008, 0.012, M.shell, 0.002);
  panel([-0.13, SHELF, -0.26], [-0.1, SHELF, -0.085], END.back, END.top, M.shell);

  // ── Main panel: Hasler speedometer, door selector, a second dial, lamps ─
  sheet(main.group, 0.02, -0.199, 0.43, 0.15, (c) => {
    const tag = (x0: number, y0: number, x1: number, y1: number, fill: string) => { c.fillStyle = fill; c.fillRect(x0, -y1, x1 - x0, y1 - y0); c.lineWidth = 0.0005; c.strokeStyle = "rgba(30,28,24,0.6)"; c.strokeRect(x0, -y1, x1 - x0, y1 - y0); };
    tag(0.0275, 0.184, 0.077, 0.1955, "#aeaba2");
    c.fillStyle = INK; write(c, "VELOCIMETRO", 0.0522, -0.1897, 0.0048, 500);
    tag(0.191, 0.1855, 0.234, 0.1975, "#625e56"); tag(0.31, 0.1795, 0.3955, 0.1935, "#3f423d");
    c.fillStyle = "rgba(30,28,26,0.92)";
    for (const [t, y] of [["08", 0.155], ["04", 0.1355], ["07", 0.119]] as [string, number][]) { c.save(); c.translate(0.1345 - (0.155 - y) * 0.08, -y); c.scale(1.2, 1); write(c, t, 0, 0, 0.0128, 600, '"Courier New", monospace'); c.restore(); }
  }, 0.0004, 0.02);
  const speedo = group(main.group, SPEEDO[0], SPEEDO[1]);
  lathe([[0.0555, -0.0145], [0.0595, -0.012], [0.0608, 0]], M.rubber, speedo, [0, 0, 0], 96);
  lathe([[0.0606, 0.0004], [0.0614, 0.0016], [0.0628, 0.0012], [0.0632, 0]], M.black, speedo, [0, 0, 0], 96);
  dialFace(speedo, 0.0556, -0.0145, 0.32, (c) => {
    c.fillStyle = "#b8b2ab"; c.fillRect(-0.06, -0.06, 0.12, 0.12);
    // One bulb behind the rim at the right lights it unevenly.
    const g = c.createRadialGradient(0.05, 0.022, 0.004, 0.05, 0.022, 0.06);
    g.addColorStop(0, "rgba(255,122,30,0.95)"); g.addColorStop(0.25, "rgba(232,120,62,0.55)"); g.addColorStop(1, "rgba(214,140,110,0.08)");
    c.fillStyle = g; c.fillRect(-0.06, -0.06, 0.12, 0.12);
    c.fillStyle = c.strokeStyle = INK;
    for (let n = 0; n <= 140; n += 5) {
      const a = angleOf(HASLER, n), x = Math.cos(a), y = Math.sin(a);
      if (n % 10) { spot(c, x * 0.0445, y * 0.0445, 0.0006); continue; }
      c.lineWidth = 0.0009; stroke(c, [x * 0.0415, y * 0.0415], [x * 0.047, y * 0.047]);
      if (n) write(c, String(n), x * 0.0362, y * 0.0362, 0.0045, 500);
    }
    write(c, "km/h", -0.0065, -0.0195, 0.0052, 600); write(c, "Hasler", 0, 0.0225, 0.0062, 700);
  });
  const speedHand = hand(speedo, M.black, 0.008, 0.0395, 0.0016, -0.0118, 0.7);
  lathe([[0, 0.0032], [0.0095, 0.003], [0.0115, 0.0015], [0.0115, 0]], standard(0xb4aea7, 0.7), speedo, [0, 0, -0.0115]);
  mesh(new THREE.CircleGeometry(0.0606, 72), M.glass, [0, 0, 0.0006], speedo);

  // The selector: a dark plate with a ring of marks and a window at top and bottom.
  mesh(block(0.115, 0.1135, 0.0024, 0.0008), M.slate, [0.2125, 0.124, 0.001], main.group);
  for (const [x, y] of [[0.17, 0.172], [0.264, 0.172], [0.169, 0.077], [0.264, 0.0765]]) screw(main.group, x, y, 0.0022);
  sheet(main.group, 0.155, -0.181, 0.115, 0.114, (c) => {
    c.strokeStyle = "rgba(170,178,168,0.75)"; c.fillStyle = "rgba(170,178,168,0.7)"; c.lineWidth = 0.0006;
    c.beginPath(); c.roundRect(0.1775, -0.165, 0.0725, 0.0835, 0.008); c.stroke();
    for (const y of [0.1555, 0.0715]) { c.fillStyle = "#1a201f"; c.beginPath(); c.roundRect(0.197, -y - 0.0195, 0.033, 0.0195, 0.003); c.fill(); c.stroke(); }
    c.fillStyle = "rgba(170,178,168,0.7)";
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; if (i !== 3) spot(c, 0.2125 + Math.sin(a) * 0.028, -0.124 - Math.cos(a) * 0.028, 0.0008); }
  }, 0.0026, 0.05);
  const doorWindow = standard(0x2a1014, 0.3, 0, { emissive: 0xb0222e, emissiveIntensity: 0 });
  mesh(plate(0.0115, 0.0155), doorWindow, [0.2045, 0.1653, 0.0029], main.group);
  {
    const knob = group(main.group, 0.2105, 0.124, 0.0024);
    lathe([[0, 0.0165], [0.018, 0.0165], [0.0205, 0.0145], [0.0225, 0]], M.black, knob, [0, 0, 0], 40);
    const grip = group(knob, 0, 0, 0.0165);
    grip.rotation.z = deg(-8);
    mesh(block(0.05, 0.0135, 0.013, 0.004), M.black, [0.006, 0, 0.0065], grip);
    lathe([[0, 0.002], [0.0065, 0.0016], [0.0078, 0]], M.gloss, grip, [0.0215, 0, 0.0125], 28);
  }

  // The second dial, as large as the first, black and lit the same way.
  const second = group(main.group, 0.3545, 0.112);
  lathe([[0.0505, 0.0035], [0.053, 0.0062], [0.0575, 0.0062], [0.0597, 0.0035], [0.06, 0]], M.gloss, second, [0, 0, 0], 96);
  lathe([[0.0495, 0.0008], [0.0505, 0.0035]], M.rubber, second, [0, 0, 0], 96);
  dialFace(second, 0.05, 0.0009, 0.22, (c) => {
    c.fillStyle = "#26282a"; c.fillRect(-0.05, -0.05, 0.1, 0.1);
    const g = c.createRadialGradient(0.047, 0.012, 0.002, 0.047, 0.012, 0.028);
    g.addColorStop(0, "rgba(240,110,40,0.7)"); g.addColorStop(1, "rgba(200,90,40,0)");
    c.fillStyle = g; c.fillRect(-0.05, -0.05, 0.1, 0.1);
    c.strokeStyle = "rgba(214,210,200,0.75)";
    for (let i = 0; i <= 20; i++) { const a = angleOf(REVS, i / 20), r = i % 2 ? 0.0425 : 0.0395; c.lineWidth = i % 2 ? 0.0006 : 0.001; stroke(c, [Math.cos(a) * r, Math.sin(a) * r], [Math.cos(a) * 0.0455, Math.sin(a) * 0.0455]); }
  });
  const revHand = hand(second, M.orange, -0.008, 0.0375, 0.0014, 0.0022);
  mesh(disc(0.0042, 0.0022), M.gloss, [0, 0, 0.003], second);
  mesh(new THREE.CircleGeometry(0.0507, 72), M.glass, [0, 0, 0.0045], second);

  // Seven lamps in a row between two strips of lettering.
  sheet(main.group, 0.109, -0.0605, 0.213, 0.0125, (c) => {
    c.fillStyle = "#a29e94"; c.fillRect(0.109, -0.0605, 0.213, 0.0125); c.fillStyle = "rgba(40,38,34,0.75)";
    for (let i = 0; i < 7; i++) smallPrint(c, 0.1155 + i * 0.0302, -0.0575, 0.019, 2, 0.0042, 0.0014);
  }, 0.0005, 0.02);
  mesh(block(0.209, 0.0125, 0.0016, 0.0006), M.slate, [0.2155, 0.012, 0.0006], main.group);
  const LAMPS = [0x7a1a17, 0x5a2019, 0x4c4a22, 0x9a5a12, 0xff7a1c, 0x234a86, 0x8a2622].map((colour, i) => {
    const g = group(main.group, 0.1245 + i * 0.0302, 0.034), m = standard(new THREE.Color(colour).multiplyScalar(i === 4 ? 0.22 : 0.4), 0.22, 0, { emissive: colour, emissiveIntensity: 0.02 });
    lathe([[0.0118, 0.0062], [0.0132, 0.0058], [0.0142, 0.004], [0.0145, 0]], M.black, g, [0, 0, 0], 40);
    lathe([[0, 0.0098], [0.005, 0.0092], [0.0092, 0.0076], [0.0118, 0.005]], m, g, [0, 0, 0], 40);
    mesh(block(0.021, 0.0011, 0.0009, 0.0003), M.black, [0, 0, 0.0095], g);
    return m;
  });

  // ── Right-hand panel: two duplex gauges and the clock ──────────────────
  sheet(right.group, -0.007, -0.1985, 0.085, 0.0145, (c) => { c.fillStyle = "#b8b5ac"; c.fillRect(-0.006, -0.198, 0.083, 0.0135); c.lineWidth = 0.0005; c.strokeStyle = "rgba(40,36,30,0.6)"; c.strokeRect(-0.006, -0.198, 0.083, 0.0135); }, 0.0004, 0.02);
  sheet(right.group, 0.116, -0.184, 0.033, 0.013, (c) => { c.fillStyle = "#6b5b50"; c.fillRect(0.117, -0.1835, 0.0305, 0.012); }, 0.0004, 0.02);
  function smallGauge(x: number, y: number) {
    const g = group(right.group, x, y);
    lathe([[0.0305, 0.0045], [0.032, 0.0075], [0.0345, 0.0078], [0.0362, 0.006], [0.0367, 0]], M.black, g, [0, 0, 0], 72);
    dialFace(g, 0.0307, 0.0032, 0.2, (c) => {
      c.fillStyle = "#191a1c"; c.fillRect(-0.031, -0.031, 0.062, 0.062);
      c.strokeStyle = "rgba(206,204,196,0.8)";
      for (let i = 0; i <= 20; i++) { const a = angleOf(BAR, i / 2), r = i % 2 ? 0.0262 : 0.0235; c.lineWidth = i % 2 ? 0.0005 : 0.0008; stroke(c, [Math.cos(a) * r, Math.sin(a) * r], [Math.cos(a) * 0.0288, Math.sin(a) * 0.0288]); }
    });
    const red = hand(g, M.redHand, -0.006, 0.0215, 0.0013, 0.0042), white = hand(g, M.white, -0.006, 0.0235, 0.0009, 0.0049);
    mesh(disc(0.0032, 0.0016), M.gloss, [0, 0, 0.0056], g);
    mesh(new THREE.CircleGeometry(0.0306, 56), M.glass, [0, 0, 0.0065], g);
    return (r: number, w: number) => { red(angleOf(BAR, r)); white(angleOf(BAR, w)); };
  }
  const cylinders = smallGauge(0.0375, 0.1405), pipes = smallGauge(0.0388, 0.0585);
  {
    const g = group(right.group, 0.138, 0.1035);
    lathe([[0.0485, 0.0045], [0.0508, 0.0085], [0.0552, 0.009], [0.0575, 0.0065], [0.058, 0]], M.black, g, [0, 0, 0], 96);
    for (const [x, y] of [[0.0435, 0.0495], [0.0475, -0.0435]]) { lathe([[0.0032, 0.0012], [0.0068, 0.001], [0.007, 0]], M.shell, g, [x, y, 0], 24); mesh(new THREE.CircleGeometry(0.0033, 20), M.rubber, [x, y, 0.0012], g); }
    dialFace(g, 0.0488, 0.0032, 0.2, (c) => {
      c.fillStyle = "#141518"; c.fillRect(-0.049, -0.049, 0.098, 0.098);
      c.fillStyle = c.strokeStyle = "#d8d6cc";
      for (let i = 0; i < 60; i++) { const a = deg(i * 6), big = i % 5 === 0; c.lineWidth = big ? 0.0011 : 0.0005; stroke(c, [Math.sin(a) * (big ? 0.0395 : 0.0425), -Math.cos(a) * (big ? 0.0395 : 0.0425)], [Math.sin(a) * 0.0455, -Math.cos(a) * 0.0455]); }
      for (let i = 1; i <= 12; i++) write(c, String(i), Math.sin(deg(i * 30)) * 0.0325, -Math.cos(deg(i * 30)) * 0.0325, 0.0078, 600);
    });
    hand(g, M.yellow, 0.0075, 0.0225, 0.0024, 0.0043)(deg(38.5 - 90)); hand(g, M.yellow, 0.0075, 0.038, 0.0021, 0.0052)(deg(102 - 90));
    mesh(disc(0.0075, 0.0022), M.black, [0, 0, 0.005], g);
    mesh(new THREE.CircleGeometry(0.0487, 64), M.glass, [0, 0, 0.0075], g);
  }

  // ── Left-hand panel: the train radio, a keyboard under a display ───────
  {
    // Set almost flush, in a broad black surround.
    const g = group(left.group, -0.003, 0, -0.0028);
    thick(g, outline([-0.209, 0.0325], [-0.0085, 0.031], [0.0055, 0.1565], [-0.2065, 0.1625]), 0.0035, M.gloss, 0, 0.0008);
    thick(g, rounded(-0.192, 0.0385, -0.012, 0.1065, 0.003), 0.0012, M.radio, 0.0042, 0.0006);
    thick(g, rounded(-0.199, 0.112, 0.001, 0.1575, 0.004), 0.0045, M.radio, 0.0042, 0.0015);
    mesh(block(0.118, 0.0345, 0.0012, 0.0045), M.gloss, [-0.0955, 0.1335, 0.0104], g);
    mesh(plate(0.106, 0.0255), standard(0x0c3534, 0.2, 0, { emissive: 0x0c3534, emissiveIntensity: 0.3 }), [-0.0955, 0.1335, 0.0112], g);
    lathe([[0, 0.004], [0.0055, 0.0036], [0.0072, 0]], M.black, g, [-0.0225, 0.1335, 0.0102], 28);
    mesh(block(0.026, 0.032, 0.0012, 0.001), M.black, [-0.1795, 0.1345, 0.0103], g); mesh(block(0.0014, 0.014, 0.0016, 0.0003), M.rubber, [-0.1635, 0.144, 0.0107], g);
    const key = (x: number, y: number, w = 0.0122, h = 0.0108, m: THREE.Material = M.key) => mesh(block(w, h, 0.0034, 0.0012), m, [x, y, 0.0066], g);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) key(-0.1835 + k * 0.0139, 0.0905 - r * 0.0176);
    key(-0.0855, 0.0915, 0.034, 0.012, standard(0x8a2425, 0.5)); key(-0.0935, 0.0735); key(-0.0765, 0.0735); key(-0.085, 0.0555, 0.0295);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) key(-0.0535 + k * 0.0148, 0.0955 - r * 0.0112, 0.0122, 0.0086);
    // Marks too worn to read, one to a key.
    sheet(g, -0.193, -0.1, 0.09, 0.056, (c) => { c.fillStyle = "rgba(24,24,22,0.7)"; for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) c.fillRect(-0.1855 + k * 0.0139, -0.0916 + r * 0.0176, 0.003 + ((r * 5 + k) % 3) * 0.0007, 0.0022); }, 0.0085, 0.02);
    sheet(left.group, -0.125, -0.195, 0.065, 0.02, (c) => { c.save(); c.translate(-0.0925, -0.185); c.rotate(deg(-2)); c.fillStyle = "rgba(34,32,30,0.85)"; write(c, "CABINA 2", 0, 0, 0.0085, 400, '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive'); c.restore(); }, 0.0004, 0.02);
  }

  // ── Along the desk: switches on green plates, their cards towards the Driver ─
  const PLATES: [x0: number, x1: number, card: Pt, levers: number[], columns: number][] = [
    [-0.005, 0.0915, [-0.002, 0.0875], [0.0085, 0.0405, 0.0715], 3], [0.105, 0.1685, [0.104, 0.1645], [0.1105, 0.1525], 2],
    [0.2125, 0.2785, [0.215, 0.2735], [0.2275, 0.261], 2], [0.2905, 0.3855, [0.292, 0.3815], [0.297, 0.3315, 0.368], 4], [0.3995, 0.4335, [0.397, 0.426], [0.41], 1],
  ];
  for (const [x0, x1, [c0, c1], levers, columns] of PLATES) {
    mesh(block(x1 - x0, 0.072, 0.0016, 0.0005), M.green, [(x0 + x1) / 2, -0.065, 0.0006], desk);
    const w = c1 - c0;
    mesh(block(w + 0.0016, 0.0722, 0.0012, 0.0004), M.black, [(c0 + c1) / 2 - 0.0008, -0.1395, 0.0004], desk);
    mesh(plate(w, 0.071), printed(painted(Math.round(w * 6000), 426, (c) => {
      c.fillStyle = "#dcdddb"; c.fillRect(0, 0, w * 6000, 426);
      c.setTransform(6000, 0, 0, 6000, 0, 0);
      c.strokeStyle = "rgba(60,62,66,0.6)"; c.lineWidth = 0.00035;
      for (let i = 1; i < columns; i++) stroke(c, [(w * i) / columns, 0], [(w * i) / columns, 0.071]);
      c.fillStyle = "rgba(70,72,78,0.6)";
      for (let i = 0; i < columns; i++) for (const [y, n] of [[0.005, 2], [0.03, 1], [0.05, 2], [0.063, 1]]) smallPrint(c, (w * (i + 0.12)) / columns, y, (w * 0.62) / columns, n, 0.0036, 0.0011);
    }), 0.06), [(c0 + c1) / 2, -0.139, 0.0012], desk);
    sheet(desk, x0, 0.029, x1 - x0, 0.072, (c) => {
      c.strokeStyle = "rgba(190,214,204,0.4)"; c.fillStyle = "rgba(196,216,206,0.5)"; c.lineWidth = 0.0004;
      levers.slice(1).forEach((x, i) => stroke(c, [(x + levers[i]) / 2 + 0.004, 0.031], [(x + levers[i]) / 2 + 0.004, 0.099]));
      for (const x of levers) { smallPrint(c, x - 0.009, 0.0835, 0.02, 3, 0.0042, 0.0009); smallPrint(c, x - 0.009, 0.0345, 0.018, 1, 0.004, 0.0009); }
    }, 0.0016, 0.03);
    for (const x of levers) {
      mesh(block(0.0085, 0.026, 0.0006, 0.0002), M.rubber, [x, -0.0665, 0.0016], desk);
      const g = group(desk, x, -0.061, 0.001);
      g.rotation.x = deg(-10);
      mesh(block(0.0072, 0.0075, 0.02, 0.0016), M.black, [0, 0, 0.009], g); mesh(block(0.0125, 0.0092, 0.009, 0.0018), M.black, [0, 0.0005, 0.0185], g);
    }
  }
  // The bracket with two small levers, screwed to the panel's foot and hung over the desk.
  {
    // Its paint is chipped to the metal all over.
    const chips = painted(256, 256, (c) => { c.fillStyle = "#c4c2ba"; c.fillRect(0, 0, 256, 256); c.fillStyle = "#1d1b19"; for (let i = 0; i < 150; i++) { c.beginPath(); c.ellipse(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 4, 1 + Math.random() * 2.5, Math.random() * 3, 0, 7); c.fill(); } });
    const m = new THREE.MeshStandardMaterial({ map: chips, roughness: 0.5 });
    bar([0.2345, 0.0185, -0.004], [0.2255, 0.023, 0.024], 0.0275, 0.0035, m, 0.001);
    bar([0.2265, 0.014, 0.02], [0.2015, 0.014, 0.087], 0.0275, 0.0185, m, 0.0018);
    for (const [from, to] of [[[0.1955, 0.013, 0.088], [0.139, 0.0135, 0.1405]], [[0.2115, 0.013, 0.086], [0.2345, 0.0135, 0.1455]]] as [Vec, Vec][]) { rod(from, to, 0.0024, m); mesh(new THREE.SphereGeometry(0.0053, 24, 16), M.chrome, to); }
  }
  // At the left of them a white push-button and a small toggle, with their labels.
  lathe([[0, 0.0105], [0.0105, 0.0102], [0.0125, 0.0085], [0.013, 0]], standard(0x9d9f99, 0.5), desk, [-0.0265, -0.063, 0], 40); lathe([[0, 0.0012], [0.0088, 0.0012]], standard(0xb7b9b2, 0.45), desk, [-0.0265, -0.063, 0.0104], 36);
  lathe([[0.0035, 0.0045], [0.0062, 0.004], [0.0068, 0]], M.chrome, desk, [-0.098, -0.0905, 0], 28);
  mesh(new THREE.CapsuleGeometry(0.0046, 0.011, 6, 18).rotateX(Math.PI / 2), M.black, [-0.098, -0.09, 0.013], desk);
  sheet(desk, -0.092, 0.03, 0.08, 0.05, (c) => { c.save(); c.translate(-0.05, 0.048); c.fillStyle = "#b9b7b1"; c.fillRect(-0.0005, -0.015, 0.036, 0.0075); c.fillRect(-0.0385, 0.006, 0.036, 0.0125); c.fillStyle = "rgba(60,58,54,0.6)"; smallPrint(c, 0.001, -0.0125, 0.033, 1, 0.004, 0.0014); smallPrint(c, -0.037, 0.0085, 0.033, 2, 0.005, 0.0014); c.restore(); }, 0.0005, 0.02);

  // ── Reverser, in its olive gate ────────────────────────────────────────
  {
    const gate = rounded(-0.1565, -0.2145, -0.1235, -0.1285, 0.002);
    gate.holes.push(new THREE.Path([[-0.1492, -0.201], [-0.1272, -0.201], [-0.1272, -0.142], [-0.1492, -0.142]].map(([x, y]) => new THREE.Vector2(x, y))));
    thick(desk, gate, 0.0016, M.olive, 0, 0.0004);
    mesh(plate(0.0225, 0.0595), M.rubber, [-0.1382, -0.1715, 0.0003], desk);
    rod([-0.1383, -0.002, 0.151], [-0.1405, 0.025, 0.138], 0.0034, M.black); mesh(new THREE.SphereGeometry(0.0135, 36, 24), M.gloss, [-0.141, 0.0315, 0.1345]);
  }
  // ── Power handle: a flat black knob on an arm through a slotted quadrant ─
  {
    const q = new THREE.Shape();
    q.moveTo(-0.0805, -0.232).lineTo(-0.0805, -0.121).quadraticCurveTo(-0.053, -0.0935, -0.0255, -0.121).lineTo(-0.0255, -0.232).quadraticCurveTo(-0.053, -0.2625, -0.0805, -0.232);
    thick(desk, q, 0.0014, M.gloss, 0, 0.0006);
    mesh(plate(0.0195, 0.106), standard(0x2a1610, 0.7), [-0.0585, -0.175, 0.0022], desk);
    for (const y of [-0.1125, -0.2415]) screw(desk, -0.0525, y, 0.002);
    // Eight notches are marked; their figures are not legible.
    sheet(desk, -0.045, 0.135, 0.02, 0.07, (c) => { c.fillStyle = PALE; for (let i = 0; i < 8; i++) { c.fillRect(-0.0445, 0.1385 + i * 0.0079, 0.0042, 0.001); c.fillRect(-0.0375, 0.1385 + i * 0.0079, 0.0062, 0.0004); } }, 0.0024, 0.1);
  }
  const power = new THREE.Group();
  power.position.set(-0.0565, -0.062, 0.177);
  root.add(power);
  mesh(block(0.0115, 0.075, 0.0065, 0.002), M.black, [0, 0.092, 0], power);
  mesh(new THREE.CylinderGeometry(0.0062, 0.0075, 0.018, 24), M.black, [0, 0.129, 0], power);
  mesh(new THREE.SphereGeometry(1, 48, 32).scale(0.0225, 0.0175, 0.0225), M.gloss, [0, 0.145, 0], power);

  // ── Driver's brake valve: a cast body with its handle on top ───────────
  const VALVE = { x: 0.546, z: 0.187 };
  {
    slab([[0.49, 0.114], [0.545, 0.094], [0.611, 0.123], [0.606, 0.235], [0.565, 0.275], [0.507, 0.271], [0.482, 0.221], [0.48, 0.148]], 0.032, 0.032, 0.0045, M.shell, undefined, 0.02);
    slab([[0.483, 0.11], [0.545, 0.09], [0.6145, 0.12], [0.6095, 0.237], [0.567, 0.2785], [0.505, 0.2745], [0.478, 0.2235], [0.476, 0.146]], 0.0035, 0.0045, 0.001, M.olive, undefined, 0.022);
    // The notched plate the handle travels over.
    slab([[0.5, 0.152], [0.56, 0.138], [0.587, 0.165], [0.583, 0.226], [0.545, 0.24], [0.5, 0.236]], 0.0335, 0.0016, 0.0005, M.black, undefined, 0.012);
    for (let i = 0; i < 6; i++) {
      const a = deg(-8 + i * 16), spoke = (r: number): Vec => [VALVE.x - Math.cos(a) * r, 0.0346, VALVE.z + Math.sin(a) * r];
      bar(spoke(0.03), spoke(0.045), 0.0022, 0.0012, M.steel, 0.0004);
    }
    lathe([[0, 0.013], [0.0115, 0.013], [0.015, 0.009], [0.0165, 0]], M.black, flat(VALVE.x, VALVE.z, 0.0335), [0, 0, 0], 36);
    // A chrome catch at the back, and the black button by the wall.
    rod([0.525, 0.032, 0.112], [0.512, 0.04, 0.108], 0.003, M.chrome); rod([0.512, 0.04, 0.108], [0.533, 0.056, 0.104], 0.003, M.chrome);
  }
  const brake = new THREE.Group();
  brake.position.set(VALVE.x, 0.044, VALVE.z);
  root.add(brake);
  {
    const up = flat(0, 0);
    up.removeFromParent(); up.position.set(0, 0, 0); brake.add(up);
    lathe([[0, 0.0205], [0.0095, 0.0205], [0.0125, 0.018], [0.013, 0.013], [0.0115, 0.0115], [0.0135, 0.0095], [0.0135, -0.004]], M.brass, up, [0, 0, 0], 40);
    const arm = mesh(new THREE.CylinderGeometry(0.0042, 0.0068, 0.09, 20).rotateZ(Math.PI / 2), M.steel, [-0.052, 0.003, 0], brake);
    arm.castShadow = true;
    mesh(new THREE.SphereGeometry(0.0152, 40, 28), M.gloss, [-0.111, 0.003, 0], brake);
  }
  lathe([[0, 0.01], [0.009, 0.0098], [0.0115, 0.008], [0.012, 0]], M.black, desk, [0.588, -0.289, 0], 32);
  lathe([[0, 0.0145], [0.0085, 0.014], [0.0102, 0.0122]], standard(0xc9b81a, 0.35, 0, { emissive: 0xc9b81a, emissiveIntensity: 0.08 }), desk, [0.4225, -0.287, 0], 36);
  lathe([[0.0102, 0.0118], [0.0118, 0.0112], [0.0125, 0.0095], [0.013, 0]], M.chrome, desk, [0.4225, -0.287, 0], 40);
  for (const [x, z, w] of [[0.4275, 0.313, 0.034], [0.5925, 0.313, 0.03]]) { mesh(block(w + 0.001, 0.0155, 0.001, 0.0003), M.black, [x, -z - 0.0006, 0.0004], desk); mesh(plate(w, 0.014), M.white, [x, -z, 0.0011], desk); }

  // ── On the shelf: the ASFA panel in its hood, CONVEL behind, its dial at the right ─
  {
    const box = face([-0.157, SHELF + 0.012, -0.048], 26.5, 2), g = box.group, W = 0.2, H = 0.112, D = 0.158;
    const hood = rounded(0, 0, W, H, 0.013);
    hood.holes.push(new THREE.Path(rounded(0.0035, 0.0035, W - 0.0035, H - 0.0035, 0.0105).getPoints(8)));
    thick(g, hood, D, M.shell, -D, 0.0012);
    thick(g, rounded(0.002, 0.002, W - 0.002, H - 0.002, 0.012), 0.002, M.shell, -D, 0);
    mesh(block(W * 0.86, 0.014, D * 0.86, 0.002), M.shell, [W / 2, -0.007, -D / 2], g);
    // The face sits just inside the hood, which is lined black.
    const lining = rounded(0.0032, 0.0032, W - 0.0032, H - 0.0032, 0.0108);
    lining.holes.push(new THREE.Path(rounded(0.0052, 0.0052, W - 0.0052, H - 0.0052, 0.009).getPoints(8)));
    thick(g, lining, 0.012, M.rubber, -0.012, 0);
    cut(g, rounded(0.004, 0.004, W - 0.004, H - 0.004, 0.0098), standard(0x7d7972, 0.6, 0, { roughnessMap: tile(wear, 5) }), -0.006);
    const f = group(g, 0, 0, -0.006);
    mesh(block(0.0275, H - 0.012, 0.004, 0.001), M.rubber, [W - 0.019, H / 2, 0.001], f);
    mesh(block(0.117, 0.033, 0.008, 0.002), M.black, [0.0765, 0.088, 0.002], f);
    [0x8c7a3a, 0x0f5a32, 0x7d1522, 0x8d8a68, 0x9a8737].forEach((c, i) => mesh(block(0.019, 0.0265, 0.006, 0.0015), standard(c, 0.4), [0.0313 + i * 0.0226, 0.0878, 0.0055], f));
    mesh(new THREE.CircleGeometry(0.0068, 28), M.rubber, [0.1505, 0.0945, 0.0006], f);
    lathe([[0, 0.019], [0.009, 0.0185], [0.0112, 0.016], [0.0115, 0.01]], standard(0x5e1214, 0.25), f, [0.0745, 0.0465, 0], 36); lathe([[0.0112, 0.0175], [0.0132, 0.017], [0.0136, 0]], M.chrome, f, [0.0745, 0.0465, 0], 40);
    mesh(block(0.0215, 0.0205, 0.012, 0.002), M.black, [0.112, 0.0475, 0.005], f); mesh(block(0.0165, 0.0158, 0.004, 0.0015), lamp(0xd9691a, 0.12), [0.112, 0.0475, 0.0125], f);
    lathe([[0, 0.009], [0.0105, 0.0085], [0.013, 0]], M.chrome, f, [0.15, 0.053, 0], 36); mesh(block(0.03, 0.0085, 0.017, 0.003), M.gloss, [0.158, 0.0515, 0.0155], f).rotation.z = -0.15;
    for (const [x, y] of [[0.0115, 0.0125], [0.163, 0.0125], [0.0485, 0.0635], [0.1515, 0.0755], [0.1475, 0.031]]) screw(f, x, y);
    sheet(f, 0.004, -0.085, 0.165, 0.08, (c) => {
      c.fillStyle = "#b5b3ac"; c.fillRect(0.0125, -0.0705, 0.0325, 0.0335); c.fillStyle = "rgba(50,48,46,0.75)"; smallPrint(c, 0.0145, -0.0675, 0.0285, 5, 0.0058, 0.0016);
      c.fillStyle = "#1b1a19"; c.save(); c.translate(0.083, -0.0185); c.rotate(deg(-1.5)); c.scale(1.22, 1); write(c, "DIMETRONIC S.A.", 0, 0, 0.0078, 700, '"Rockwell", "Courier New", serif'); c.restore();
    }, 0.0005, 0.02);
  }
  const shelf = face([0.0195, BENCH, -0.181], -1.4, 20, METRE).group;
  {
    const g = shelf;
    mesh(block(0.606, 0.056, 0.05, 0.0012), M.black, [0.303, 0.027, -0.0245], g);
    mesh(block(0.602, 0.04, 0.003, 0.0008), M.cream, [0.302, 0.0215, 0.0012], g);
    const part = (x0: number, x1: number, h0: number, h1: number, m: THREE.Material, d = 0.0015) => mesh(block(x1 - x0, h1 - h0, d, 0.0006), m, [(x0 + x1) / 2, (h0 + h1) / 2, 0.0026 + d / 2], g);
    part(0.0455, 0.0775, 0.0105, 0.032, M.gloss); part(0.153, 0.1895, 0.0105, 0.032, standard(0x0d1514, 0.2));
    for (const x of [0.097, 0.115, 0.133]) lathe([[0, 0.0025], [0.0045, 0.0022], [0.0055, 0]], M.steel, g, [x, 0.021, 0.0026], 20);
    for (const [a, b] of [[0.199, 0.2145], [0.225, 0.2405]]) part(a, b, 0.0075, 0.0385, M.black, 0.0035);
    part(0.251, 0.267, 0.0095, 0.0295, M.black, 0.005); part(0.277, 0.2935, 0.0095, 0.029, standard(0x6f1a1c, 0.4), 0.005);
    for (const x of [0.3115, 0.3375]) { lathe([[0, 0.01], [0.0105, 0.0095], [0.0118, 0]], M.black, g, [x, 0.0205, 0.0026], 32); mesh(block(0.0035, 0.021, 0.004, 0.001), M.black, [x, 0.0205, 0.0145], g).rotation.z = 0.5; }
    part(0.3555, 0.3705, 0.008, 0.026, M.black); mesh(new THREE.SphereGeometry(0.0032, 16, 12), lamp(0xff2230, 2.2), [0.356, 0.034, 0.004], g);
    part(0.3815, 0.5565, 0.0075, 0.0345, M.black);
    // Thumbwheels; their settings are not legible.
    for (const [a, b] of [[0.387, 0.4135], [0.4215, 0.4365], [0.4445, 0.4745], [0.4835, 0.51], [0.519, 0.545]]) part(a, b, 0.0115, 0.0275, M.gloss, 0.0022);
    screw(g, 0.5745, 0.021, 0.0026);
  }
  const ABB_FOOT: Vec = [0.5035, 0.2245, -0.0425], ABB_SIZE = METRE * 0.968, abb = face(ABB_FOOT, -23.5, 29, ABB_SIZE);
  const boxLamp = lamp(0x4fae22, 1.1);
  let showKmh: (text: string) => void, abbHand: (angle: number) => void;
  {
    // Its side plate, outlined off the photograph, carries the box and the small one above.
    const profile = outline([-0.012, -0.024], [-0.001, 0], [-0.0785, 0.1415], [-0.0745, 0.1535], [-0.0945, 0.2045], [-0.197, 0.1365], [-0.163, 0.0375], [-0.062, -0.0345]), body = new THREE.Group();
    body.position.set(...ABB_FOOT); body.rotation.y = deg(-23.5); body.scale.setScalar(ABB_SIZE);
    mesh(block(0.13, 0.05, 0.1, 0.002), M.black, [0.08, -0.035, -0.115], body);
    root.add(body);
    const side = new THREE.ExtrudeGeometry(profile, { depth: 0.1535, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.1545, 0, 0);
    mesh(side, M.post, [0, 0, 0], body);
    mesh(new THREE.ShapeGeometry(profile).rotateY(-Math.PI / 2), standard(0x6d675f, 0.55), [-0.0006, 0, 0], body);
    for (const [z, y] of [[-0.1, 0.18], [-0.13, 0.155], [-0.115, 0.045], [-0.1, 0.0]]) mesh(disc(0.0035, 0.002).rotateY(-Math.PI / 2), M.steel, [-0.0016, y, z], body);
    for (const [y, z] of [[0.032, -0.02], [0.079, -0.044]]) { rod([-0.015, 0, 0], [0, 0.004, 0], 0.0022, M.chrome); const it = root.children[root.children.length - 1]; body.add(it); it.position.set(-0.008, y, z); }

    const g = abb.group;
    mesh(block(0.1545, 0.147, 0.003, 0.001), M.cream, [0.0775, 0.0735, 0.0008], g);
    mesh(block(0.156, 0.0185, 0.012, 0.0015), M.black, [0.0785, 0.1545, 0.003], g); mesh(block(0.15, 0.0165, 0.004, 0.001), M.black, [0.0775, -0.0085, -0.014], g);
    const d = group(g, 0.0795, 0.0755, 0.0024);
    lathe([[0.0535, 0.0052], [0.0565, 0.0098], [0.0625, 0.0108], [0.0665, 0.008], [0.0678, 0.0035], [0.0678, 0]], M.gloss, d, [0, 0, 0], 96);
    dialFace(d, 0.0538, 0.0036, 0.26, (c) => {
      c.fillStyle = "#1a1b1d"; c.fillRect(-0.06, -0.06, 0.12, 0.12);
      c.strokeStyle = c.fillStyle = "#e9e8e2";
      for (let n = 0; n <= 150; n += 5) {
        const a = angleOf(ABB, n), big = n % 10 === 0;
        c.lineWidth = big ? 0.0015 : 0.0011; c.globalAlpha = big ? 1 : 0.7;
        stroke(c, [Math.cos(a) * (big ? 0.0425 : 0.0452), Math.sin(a) * (big ? 0.0425 : 0.0452)], [Math.cos(a) * 0.0505, Math.sin(a) * 0.0505]);
        c.globalAlpha = 1;
        if (n % 20 === 0) write(c, String(n), Math.cos(a) * 0.0345, Math.sin(a) * 0.0345, 0.0066, 600);
      }
      write(c, "ABB", 0, 0, 0.0064, 800); write(c, "km/h", 0, 0.0255, 0.0046, 600);
    });
    abbHand = hand(d, M.yellow, 0.0115, 0.0445, 0.0018, 0.005);
    const digits = painted(192, 80, () => {}), ctx = (digits.image as HTMLCanvasElement).getContext("2d")!;
    mesh(plate(0.0215, 0.0092), new THREE.MeshBasicMaterial({ map: digits }), [0, -0.0385, 0.0042], d);
    let shown = "";
    showKmh = (text) => {
      if (text === shown) return;
      shown = text;
      ctx.fillStyle = "#200406"; ctx.fillRect(0, 0, 192, 80);
      ctx.fillStyle = "#ff2a30"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      fillText(ctx, "700 66px ui-monospace, Menlo, monospace", text, 96, 44);
      digits.needsUpdate = true;
    };
    mesh(new THREE.CircleGeometry(0.0536, 64), M.glass, [0, 0, 0.0085], d);

    const small = group(g, 0.0635, 0.2, 0.014);
    mesh(block(0.1135, 0.056, 0.05, 0.002), M.cream, [0, 0, -0.025], small); mesh(block(0.1135, 0.0095, 0.052, 0.0015), M.black, [0, 0.0265, -0.0245], small);
    for (const [x, m] of [[-0.0405, M.gloss], [-0.0215, boxLamp], [-0.0035, M.gloss]] as [number, THREE.Material][]) { lathe([[0, 0.0045], [0.0042, 0.0038], [0.0055, 0.001]], m, small, [x, -0.004, 0], 24); lathe([[0.0055, 0.0016], [0.0068, 0.0014], [0.007, 0]], M.black, small, [x, -0.004, 0], 24); }
    lathe([[0, 0.0135], [0.009, 0.013], [0.0115, 0.0105], [0.0118, 0.004]], lamp(0x9c1f1f, 0.05), small, [0.0355, 0.0035, 0], 36); lathe([[0.0118, 0.0055], [0.0142, 0.005], [0.0148, 0]], M.chrome, small, [0.0355, 0.0035, 0], 36);
  }

  // ── Windscreen: panes let into the leaning front, the middle one in a door ─
  const front = new THREE.Group();
  front.position.set(0, GLASS.y, GLASS.z);
  front.rotation.x = -GLASS.lean;
  root.add(front);
  const slope = (y: number) => (y - GLASS.y) / Math.cos(GLASS.lean);
  {
    const [low, high] = [slope(-0.02), slope(0.9)], MID = -0.57;
    const wall = outline([FAR_WALL, -0.25], [WALL + 0.02, -0.25], [WALL + 0.02, 1.05], [FAR_WALL, 1.05]);
    const panes: [number, number, number, number][] = [[-0.09, 0.64, low, high], [2 * MID - 0.64, 2 * MID + 0.09, low, high], [2 * MID + 0.325, -0.325, slope(0.05), high]];
    const mouth = (g: number, [x0, x1, y0, y1]: [number, number, number, number], r: number) => rounded(x0 - g, y0 - g, x1 + g, y1 + g, r + g).getPoints(10);
    for (const p of panes) wall.holes.push(new THREE.Path(mouth(0, p, 0.075)));
    mesh(new THREE.ExtrudeGeometry(wall, { depth: 0.05, bevelEnabled: false }), M.wall, [0, 0, -0.05], front);
    panes.forEach((p, i) => {
      const trim = new THREE.Shape(mouth(i === 2 ? 0.012 : 0.02, p, 0.075));
      trim.holes.push(new THREE.Path(mouth(0, p, 0.075)));
      thick(front, trim, 0.012, i === 2 ? standard(0x5b6e7c, 0.7) : M.rubber, 0, 0.002);
    });
    // The posts either side of the Driver's pane, and the door's frame in the middle.
    for (const [x, w, d] of [[-0.128, 0.06, 0.03], [0.672, 0.07, 0.05], [2 * MID - 0.672, 0.07, 0.05]]) mesh(block(w, 1.3, d, 0.006), M.frame, [x, 0.4, d / 2], front);
    const door = rounded(2 * MID + 0.245, -0.22, -0.245, high + 0.1, 0.03), ring = new THREE.Path(rounded(2 * MID + 0.285, slope(0.012), -0.285, high + 0.045, 0.1).getPoints(12));
    door.holes.push(ring);
    thick(front, door, 0.014, M.post, 0.002, 0.003);
    for (const s of [0, 1]) mesh(block(0.012, 1.3, 0.004, 0.001), M.rubber, [s ? 2 * MID + 0.236 : -0.236, 0.4, 0.003], front);
    for (const s of [-1, 1]) mesh(block(0.03, 1.3, 0.02, 0.004), M.wall, [MID + s * 0.363, 0.4, 0.01], front);
    for (const y of [slope(0.09), slope(0.3), slope(0.55)]) for (const s of [-1, 1]) screw(front, MID + s * 0.302, y, 0.018);
    // Roller blinds, rolled most of the way up, and the wiper's arm outside.
    for (const [x, w] of [[0.275, 0.73], [2 * MID - 0.275, 0.73], [MID, 0.49]]) { mesh(plate(w, 0.13), standard(0xc2c0b8, 0.85, 0, { side: THREE.DoubleSide }), [x, high - 0.065, 0.006], front); mesh(new THREE.CylinderGeometry(0.018, 0.018, w + 0.03, 20).rotateZ(Math.PI / 2), M.shell, [x, high + 0.012, 0.024], front); }
    const tip = slope(0.312), stalk = (a: Vec, b: Vec, r: number) => { rod(a, b, r, M.rubber); front.add(root.children[root.children.length - 1]); };
    stalk([0.27, high + 0.02, -0.075], [0.335, slope(0.53), -0.07], 0.0042); stalk([0.2875, slope(0.62), -0.062], [0.347, tip, -0.062], 0.0036);
  }
  // The radio's handset on the post, its cord looped below.
  {
    const coil = (pts: Vec[], r: number, turns: number) => {
      const path = new THREE.CatmullRomCurve3(pts.map(v)), N = turns * 9, frames = path.computeFrenetFrames(N, false), p = Array.from({ length: N + 1 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2;
        return path.getPointAt(i / N).addScaledVector(frames.normals[i], Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r);
      });
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), N * 2, 0.0019, 6), M.black);
    };
    mesh(block(0.044, 0.21, 0.034, 0.012), M.black, [-0.181, 0.535, -0.178]).rotation.x = -GLASS.lean;
    mesh(block(0.03, 0.16, 0.04, 0.008), M.gloss, [-0.214, 0.55, -0.185]).rotation.x = -GLASS.lean;
    coil([[-0.186, 0.43, -0.2], [-0.188, 0.36, -0.225], [-0.2, 0.29, -0.243], [-0.212, 0.262, -0.25], [-0.222, 0.288, -0.244], [-0.212, 0.34, -0.231], [-0.19, 0.375, -0.222], [-0.18, 0.4, -0.213], [-0.176, 0.43, -0.2]], 0.0085, 62);
    coil([[WALL - 0.03, 0.56, 0.262], [WALL - 0.03, 0.47, 0.252], [WALL - 0.03, 0.39, 0.246], [WALL - 0.03, 0.362, 0.262], [WALL - 0.03, 0.385, 0.288], [WALL - 0.03, 0.46, 0.294], [WALL - 0.03, 0.55, 0.292]], 0.0082, 60);
    mesh(block(0.036, 0.19, 0.05, 0.01), M.black, [WALL - 0.022, 0.64, 0.285]); mesh(block(0.012, 0.014, 0.052, 0.003), M.putty, [WALL - 0.006, 0.494, 0.315]);
  }

  // ── Driver's side: a small window, notices, and the door behind it ─────
  {
    const wall = new THREE.Shape([[-0.45, FLOOR], [1.5, FLOOR], [1.5, CEILING], [-0.45, CEILING]].map(([z, y]) => new THREE.Vector2(z, y)));
    type Hole = [z0: number, z1: number, y0: number, y1: number, r: number];
    const opening = ([z0, z1, y0, y1, r]: Hole, g = 0) => rounded(z0 - g, y0 - g, z1 + g, y1 + g, r + g).getPoints(12);
    const quarter: Hole = [-0.007, 0.234, 0.28, 0.74, 0.055], doorway: Hole = [0.47, 0.96, 0.09, 0.87, 0.08];
    for (const o of [quarter, doorway]) wall.holes.push(new THREE.Path(opening(o)));
    const onWall = (g: THREE.BufferGeometry) => g.rotateY(-Math.PI / 2);
    mesh(onWall(new THREE.ExtrudeGeometry(wall, { depth: 0.05, bevelEnabled: false })), M.wall, [WALL + 0.05, 0, 0]);
    for (const [o, w] of [[quarter, 0.018], [doorway, 0.026]] as const) {
      const trim = new THREE.Shape(opening(o, w));
      trim.holes.push(new THREE.Path(opening(o)));
      mesh(onWall(new THREE.ExtrudeGeometry(trim, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 12 })), M.rubber, [WALL, 0, 0]);
    }
    // The door: a dark seam, a raised rounded panel round its window, and the sash's rail.
    mesh(block(0.005, 1.95, 0.0085, 0.001), M.rubber, [WALL, 0.18, 0.377]); mesh(block(0.012, 1.95, 0.016, 0.003), M.shell, [WALL - 0.004, 0.18, 0.362]);
    const raised = rounded(0.389, 0.012, 1.02, 1.0, 0.07);
    raised.holes.push(new THREE.Path(opening(doorway, 0.028)));
    mesh(onWall(new THREE.ExtrudeGeometry(raised, { depth: 0.012, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 12 })), M.shell, [WALL, 0, 0]);
    rod([WALL - 0.02, 0.09, 0.412], [WALL - 0.02, 0.05, 0.99], 0.0065, M.cream); mesh(block(0.02, 0.03, 0.016, 0.003), M.black, [WALL - 0.02, 0.086, 0.4]);
    rod([WALL - 0.018, 0.5, 0.402], [WALL - 0.018, 0.09, 0.402], 0.0035, M.rubber);
    // The mirror outside, seen through the small window.
    mesh(block(0.06, 0.42, 0.13, 0.02), M.rubber, [WALL + 0.3, 0.52, 0.06]); mesh(plate(0.115, 0.38).rotateY(-Math.PI / 2), standard(0x8d9598, 0.08, 0.95), [WALL + 0.268, 0.52, 0.06]);

    const side = new THREE.Group();                      // x runs back along the wall, y up, z into the cab
    side.position.set(WALL - 0.0006, 0, 0); side.rotation.y = -Math.PI / 2;
    root.add(side);
    sheet(side, 0.07, -0.2545, 0.13, 0.081, (c) => {
      c.fillStyle = "#c9cbcb"; c.fillRect(0.071, -0.2535, 0.127, 0.0785);
      c.fillStyle = "#33353a"; c.textAlign = "left"; c.textBaseline = "alphabetic";
      const line = (t: string, x: number, y: number, h: number) => { c.save(); c.translate(x, y); c.scale(h / 72, h / 72); fillText(c, `600 100px ${SANS}`, t, 0, 0); c.restore(); };
      line("CONVEL AUTORIZADO", 0.0745, -0.2455, 0.0042); line("Códigos de Erro do Sistema - Categoria A", 0.0745, -0.238, 0.0042);
      // The codes themselves are not legible.
      c.strokeStyle = "rgba(70,74,80,0.55)"; c.lineWidth = 0.0003;
      for (let i = 0; i < 10; i++) { const y = -0.232 + i * 0.0045; stroke(c, [0.0745, y], [0.194, y]); c.fillStyle = "rgba(70,74,80,0.65)"; for (let k = 0; k < (i < 3 ? 10 : 6 - (i % 3)); k++) c.fillRect(0.0755 + k * 0.0119, y + 0.0012, 0.008, 0.0018); }
      smallPrint(c, 0.0745, -0.1845, 0.06, 3, 0.0032, 0.0011);
      const mark = document.createElement("canvas"); mark.width = 256; mark.height = 160;
      const m = mark.getContext("2d")!; cpMark(m, 128, 72, 236); m.globalCompositeOperation = "source-in"; m.fillStyle = "#16181b"; m.fillRect(0, 0, 256, 160);
      c.drawImage(mark, 0.176, -0.189, 0.0185, 0.0116);
    }, 0.0006, 0.06);
    mesh(block(0.135, 0.127, 0.002, 0.0006), M.shell, [0.2005, 0.0835, 0.001], side);
    for (const [x, y] of [[0.143, 0.137], [0.1995, 0.14], [0.2555, 0.137], [0.142, 0.031], [0.2585, 0.031]]) screw(side, x, y, 0.002);
    mesh(block(0.062, 0.065, 0.026, 0.0025), M.putty, [0.2925, 0.2835, 0.013], side);
    lathe([[0, 0.0014], [0.0095, 0.0012], [0.0105, 0]], M.putty, side, [0.3, 0.289, 0.026], 36); mesh(block(0.0018, 0.017, 0.0008, 0.0003), M.rubber, [0.3, 0.289, 0.0277], side).rotation.z = -0.7; mesh(block(0.0015, 0.0165, 0.0008, 0.0003), M.rubber, [0.2795, 0.288, 0.0265], side);
    sheet(side, -0.02, -0.17, 0.2, 0.02, (c) => { c.strokeStyle = "rgba(90,88,84,0.6)"; c.lineWidth = 0.0009; stroke(c, [0.0, -0.157], [0.135, -0.1515]); }, 0.0004, 0);
  }

  // ── Left of the desk: a counter to the far wall, a button on it, the key ─
  mesh(new THREE.BoxGeometry(FAR_WALL * -1 - 0.2, 0.03, 0.72), M.counter, [(FAR_WALL - 0.2) / 2, COUNTER - 0.015, 0.09]);
  mesh(new THREE.PlaneGeometry(FAR_WALL * -1 - 0.25, 0.75), M.wall, [(FAR_WALL - 0.25) / 2, COUNTER - 0.4, 0.44]);
  bar([FAR_WALL, COUNTER + 0.006, -0.262], [-0.245, COUNTER + 0.006, -0.262], 0.026, 0.02, M.post, 0.008);
  {
    const g = flat(-0.356, -0.134, COUNTER);
    lathe([[0, 0.0065], [0.0085, 0.006], [0.0105, 0.0085], [0.0138, 0.009], [0.0155, 0.0065], [0.0165, 0]], M.chrome, g, [0, 0, 0], 40); mesh(new THREE.CircleGeometry(0.0098, 32), M.black, [0, 0, 0.0072], g);
    mesh(block(0.0405, 0.0115, 0.0012, 0.0004), M.black, [0.0005, -0.0345, 0.0004], g); mesh(plate(0.0395, 0.0105), M.white, [0.001, -0.0338, 0.0012], g);
    const barrel = mesh(new THREE.CylinderGeometry(0.0125, 0.0135, 0.026, 32).rotateZ(Math.PI / 2), M.chrome, [-0.2565, 0.017, -0.135]);
    barrel.castShadow = true;
    mesh(block(0.024, 0.013, 0.0075, 0.003), M.black, [-0.281, 0.013, -0.148]);
    mesh(new THREE.TorusGeometry(0.008, 0.0008, 8, 24), M.chrome, [-0.284, 0.002, -0.15]); mesh(block(0.006, 0.03, 0.0015, 0.0006), M.steel, [-0.283, -0.0165, -0.147]).rotation.z = 0.5;
    const tag = standard(0xc7b21e, 0.6);
    mesh(plate(0.018, 0.028).rotateY(-Math.PI / 2), tag, [-0.2455, 0.066, -0.098]); mesh(plate(0.012, 0.01).rotateY(-Math.PI / 2), tag, [-0.2455, 0.035, -0.098]);
    // A cable climbs behind the housing.
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[-0.262, 0.02, -0.228], [-0.272, 0.09, -0.225], [-0.262, 0.16, -0.225], [-0.23, 0.21, -0.215]] as Vec[]).map(v)), 40, 0.0085, 12), M.rubber);
  }

  // ── The shell, the Driver's seat arm, and the far side ─────────────────
  const wide = WALL - FAR_WALL, mid = (WALL + FAR_WALL) / 2;
  mesh(new THREE.BoxGeometry(0.02, CEILING - FLOOR, 1.95), M.wall, [FAR_WALL, (CEILING + FLOOR) / 2, 0.525]);
  // Overhead the windscreen's wall stands further ahead: the far wall and the ceiling follow it there.
  mesh(new THREE.ShapeGeometry(new THREE.Shape([[0.44, 0.6], [0.585, CEILING + 0.02], [0.44, CEILING + 0.02]].map(([z, y]) => new THREE.Vector2(z, y)))).rotateY(Math.PI / 2), M.wall, [FAR_WALL + 0.0105, 0, 0]);
  mesh(plate(0.24, 0.5).rotateY(Math.PI / 2), standard(0x1b1f22, 0.15), [FAR_WALL + 0.0115, 0.53, 0.107]);
  mesh(new THREE.PlaneGeometry(wide, CEILING - FLOOR).rotateY(Math.PI), M.wall, [mid, (CEILING + FLOOR) / 2, 1.5]);
  mesh(new THREE.PlaneGeometry(wide, 2.15).rotateX(Math.PI / 2), M.ceiling, [mid, CEILING, 0.475]);
  mesh(new THREE.PlaneGeometry(wide, 2).rotateX(-Math.PI / 2), standard(0x2c2b29, 0.95), [mid, FLOOR, 0.55]);
  {
    const pad = mesh(new THREE.CapsuleGeometry(0.034, 0.24, 10, 24).rotateX(Math.PI / 2), M.seat, [0.52, -0.13, 0.55]);
    pad.scale.set(1.1, 0.8, 1);
    mesh(block(0.5, 0.1, 0.46, 0.045), M.seat, [0.17, -0.4, 0.62]);
  }

  /** Degrees from upright, towards the Driver: shut at the near end as photographed, full power at the far one. The rest are an estimate. */
  const POWER_AT = [35, 17, 0, -17, -34];
  /** Degrees the brake handle turns from where it was photographed; an estimate. */
  const BRAKE_AT = [0, 14, 26, 38, 50, 78];
  let powerAt = POWER_AT[0], brakeAt = 0, blink = 0;
  brake.rotation.y = deg(-8);
  return {
    group: cab,
    seat: { behind: 1.39, up: 2.63, right: 0.75 },
    convel: displaysOn(shelf, { main: [0.153, 0.1895, 0.0105, 0.032], next: [0.0455, 0.0775, 0.0105, 0.032], over: [0.133, 0.021], glass: 0.0041, lamp: 0.0051 }),
    update(s, dt) {
      const i = read(s, dt);
      speedHand(angleOf(HASLER, i.kmh));
      abbHand(angleOf(ABB, i.kmh));
      showKmh(String(Math.round(i.kmh)).padStart(3, "0"));
      revHand(angleOf(REVS, i.revs));
      cylinders(i.cylinderB, i.cylinderA);
      pipes(i.reservoir, i.pipe);

      blink += dt;
      const on = (lampAt: number, lit: boolean, bright = 1.5) => { LAMPS[lampAt].emissiveIntensity = lit ? bright : 0.02; };
      on(0, s.notch <= -5); on(4, s.doorsOpen, 1.1); on(5, i.cylinderA > 0.3); on(6, s.vigilance && blink % 0.5 < 0.25);
      doorWindow.emissiveIntensity = s.doorsOpen ? 0.55 : 0;

      const notch = Math.max(-5, Math.min(4, Math.round(s.notch))), k = 1 - Math.exp(-dt * 12);
      const wantPower = POWER_AT[Math.max(0, notch)], wantBrake = BRAKE_AT[Math.max(0, -notch)];
      const moving = Math.abs(wantPower - powerAt) > 0.15 || Math.abs(wantBrake - brakeAt) > 0.15;
      powerAt += (wantPower - powerAt) * k;
      brakeAt += (wantBrake - brakeAt) * k;
      power.rotation.x = deg(powerAt);
      brake.rotation.y = deg(-8 + brakeAt);
      return moving;
    },
  };
};
