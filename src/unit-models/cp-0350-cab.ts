// CAB MODEL — CP 0350, the Allan railcar's driving position in 3D. Its two cabs are alike.
//
// MEASURED off one photograph, trainlogistic.com's cab of the series (T. Henriques). Its
// camera was solved from the square speedometer, taken as the standard 144 mm size, the
// round gauges and the desk's own edges. The engraved labels then come out at 40 × 16 mm,
// the display at 192 × 144 mm, which is a 9.4-inch one, the extinguisher at 155 mm across
// and the desk's seams parallel to 1 mm, none of which was assumed.
//
// Left blank, because the photograph is too coarse to read them: every engraved label,
// the gauges' numerals and makers' names, the display and its keys.
//
// ESTIMATED: the seat, the side walls, windows, ceiling and everything right of the
// desk past 0.8 m, which the photograph cuts off; the windscreen's far half, mirrored.
// The simulator's own: that the black lever by the Driver's right hand pulls and the one
// by the left hand brakes, and how far each travels.
//
// Built in the desk's own metres: x right from the speedometer's left edge, y up from the
// desktop, z towards the Driver from the foot of the instrument panel.

import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { createInstruments } from "../hud-skins/cp-0350.ts";
import { angleOf, cabKit, grainMap, painted, printed, SANS, tile, wearMap } from "./cab-kit.ts";
import { fillText } from "./lettering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Plan, Vec } from "./cab-kit.ts";

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;

const EYE: Vec = [-0.03, 0.5, 0.72];
const deg = THREE.MathUtils.degToRad;
const LEAN = deg(33.06), WING_TURN = deg(20.5);                      // the panel, and the wing of switches at its left
const SCREEN_LEAN = deg(54.85), SCREEN_TURN = deg(-17.82);           // the display lies back, turned to the Driver
const TOP = 0.2365, HOOD_Y = 0.205;                                  // up the panel to the hood, and the hood's top
const MIDDLE_X = 0.215;                                              // the car's centre line
const FLOOR_Y = -0.8, WALL: Pt = [MIDDLE_X - 1.42, MIDDLE_X + 1.42];
const DESK_RIGHT = 0.655, FRONT_Z = 0.25;

/** Where a scale runs; these faces are painted here, not by the kit. */
const scale = (to: number, start: number, sweep: number): DialFace =>
  ({ from: 0, to, start, sweep, major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} });
const SPEED = scale(120, 150, 240);
/** A bar to each mark, which are counted off the photograph: its numerals are not legible. */
const BRAKES = scale(7, 168, 202), RESERVOIR = scale(12, 128, 273);

const PRINT = "#e9e8e2";
const write = (c: Ctx, text: string, x: number, y: number, h: number, weight = 600) => {
  c.save();
  c.translate(x, y);
  c.scale(h / 72, h / 72);
  c.textAlign = "center"; c.textBaseline = "alphabetic";
  fillText(c, `${weight} 100px "Arial Narrow", ${SANS}`, text, 0, 36);
  c.restore();
};
const stroke = (c: Ctx, ...pts: Pt[]) => { c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.stroke(); };

export default (P: TrainProfile): CabModel => {
  const read = createInstruments(P);
  const cab = new THREE.Group(), root = new THREE.Group();
  root.position.set(-EYE[0], -EYE[1], -EYE[2]);
  cab.add(root);

  const grain = grainMap(), wear = wearMap();
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const moulded = (color: number, roughness: number, bump = 0.1) => standard(color, roughness, 0, {
    bumpMap: tile(grain, 8), bumpScale: bump, roughnessMap: tile(wear, 1.7), side: THREE.DoubleSide,
  });
  const lamp = (color: number, lit = 0) => standard(color, 0.28, 0, { emissive: color, emissiveIntensity: lit });
  const M = {
    blue: moulded(0x545b70, 0.5),
    hood: moulded(0x5d6270, 0.32, 0.05),
    kick: moulded(0x3f4553, 0.7),
    lining: moulded(0xb9b9cb, 0.6),
    white: standard(0xdcdce0, 0.5, 0, { roughnessMap: tile(wear, 2) }),
    beige: standard(0xbdb7b4, 0.55),
    ceiling: moulded(0xb4b6bc, 0.8),
    black: standard(0x0b0c0e, 0.4),
    rubber: standard(0x08090a, 0.9, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x060608, 0.14, 0.1, { roughnessMap: tile(wear, 9) }),
    steel: standard(0xb4b5b2, 0.36, 0.7, { roughnessMap: tile(wear, 2.3) }),
    chrome: standard(0xdfe1e2, 0.12, 1),
    knob: standard(0x9a9a98, 0.42, 0.3),
    pointer: standard(0xf1f1ec, 0.55, 0, { emissive: 0xf1f1ec, emissiveIntensity: 0.2 }),
    needle: standard(0xd8261c, 0.55, 0, { emissive: 0xd8261c, emissiveIntensity: 0.2 }),
    red: standard(0xc0170f, 0.32),
    leather: standard(0x24272b, 0.6, 0, { bumpMap: tile(grain, 5), bumpScale: 0.2 }),
    pedal: standard(0x5f94a4, 0.55),
    acrylic: new THREE.MeshPhysicalMaterial({ color: 0xcfc8b4, roughness: 0.25, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, bar, rod, panel, turned, slab, flat, card } = cabKit(root, M, { deskY: 0 });

  // ── Faces: each measured (along, up) from the left end of its foot ───────
  interface Face { foot: THREE.Vector3; along: THREE.Vector3; up: THREE.Vector3; out: THREE.Vector3 }
  const face = (foot: Vec, turn: number, lean: number): Face => {
    const along = v([Math.cos(turn), 0, -Math.sin(turn)]), up = v([-Math.sin(turn) * Math.sin(lean), Math.cos(lean), -Math.cos(turn) * Math.sin(lean)]);
    return { foot: v(foot), along, up, out: along.clone().cross(up) };
  };
  const on = (f: Face, a: number, h: number, out = 0): Vec => f.foot.clone().addScaledVector(f.along, a).addScaledVector(f.up, h).addScaledVector(f.out, out).toArray();
  const frameOf = (f: Face) => {
    const g = new THREE.Group();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(f.along, f.up, f.out));
    g.position.copy(f.foot);
    root.add(g);
    return g;
  };
  const MAIN = face([0, 0, 0], 0, LEAN), WING = face([-0.335, 0, 0], WING_TURN, LEAN);
  const SCREEN = face([0.3583, 0.1954, -0.2443], SCREEN_TURN, SCREEN_LEAN);   // from the display unit's top left corner
  const main = frameOf(MAIN), wing = frameOf(WING), screen = frameOf(SCREEN), desk = flat(0, 0);

  const hingeTop = -0.335 - TOP * Math.sin(LEAN) * Math.tan(WING_TURN / 2);
  panel(on(MAIN, hingeTop, TOP), on(MAIN, 0.262, TOP), [-0.335, 0, 0], [0.26, 0, 0], M.blue);
  panel(on(WING, -0.262, TOP), [hingeTop, TOP * Math.cos(LEAN), -TOP * Math.sin(LEAN)], on(WING, -0.268, 0), [-0.335, 0, 0], M.blue);
  // The wing's rounded end, and its return to the cab side.
  bar(on(WING, -0.268, -0.004, -0.012), on(WING, -0.262, TOP, -0.012), 0.026, 0.026, M.blue, 0.0125);
  panel(on(WING, -0.285, TOP, -0.15), on(WING, -0.275, TOP, -0.012), on(WING, -0.285, 0, -0.15), on(WING, -0.28, 0, -0.012), M.blue);

  // The display's housing: its face, and the cheeks either side of it.
  const corner = { tl: on(SCREEN, -0.014, 0.0105, -0.002), tr: on(SCREEN, 0.313, 0.0105, -0.002), br: on(SCREEN, 0.387, -0.34, -0.002), bl: on(SCREEN, -0.018, -0.337, -0.002) };
  panel(corner.tl, corner.tr, corner.bl, corner.br, M.blue);
  panel(on(MAIN, 0.262, TOP), corner.tl, [0.26, 0, 0], corner.bl, M.blue);
  panel(corner.tr, [corner.tr[0] + 0.002, corner.tr[1], -0.34], corner.br, [corner.br[0] + 0.008, 0, -0.34], M.blue);
  bar(corner.bl, corner.br, 0.012, 0.012, M.blue, 0.0055);

  // ── Hood, running back to the glass ──────────────────────────────────────
  slab([[-0.692, -0.071], [-0.668, -0.004], [-0.61, 0.005], [-0.45, -0.07], [-0.345, -0.118], [0.26, -0.121], [0.347, -0.252], [0.655, -0.158], [0.665, -0.341], [-0.61, -0.312], [-0.708, -0.306], [-0.708, -0.184]],
    HOOD_Y, 0.0115, 0.0045, M.hood, undefined, 0.022);

  // ── Desk: a flat top, then a front that rolls over to an upright face ────
  slab([[-0.7, 0.212], [-0.7, -0.33], [DESK_RIGHT, -0.33], [DESK_RIGHT, FRONT_Z], [-0.565, FRONT_Z], [-0.565, 0.212]], 0, 0.05, 0.004, M.blue, undefined, 0.012);
  {
    const s = new THREE.Shape();
    s.moveTo(0.1, -0.004).lineTo(FRONT_Z - 0.006, -0.0004);
    s.bezierCurveTo(FRONT_Z + 0.012, -0.0004, 0.29, -0.018, 0.312, -0.036);
    s.bezierCurveTo(0.319, -0.042, 0.317, -0.05, 0.313, -0.058).lineTo(0.302, -0.096).lineTo(0.29, -0.1).lineTo(0.1, -0.1).closePath();
    const long = DESK_RIGHT + 0.575, g = new THREE.ExtrudeGeometry(s, { depth: long - 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.015, bevelOffset: -0.012, bevelSegments: 5, curveSegments: 14 });
    mesh(toCreasedNormals(g.rotateY(-Math.PI / 2), 0.5), M.blue, [DESK_RIGHT - 0.015, 0, 0]);
    // Over the extinguisher's bay the face hangs 2 cm lower, its corner rounded.
    const drop = new THREE.Shape().moveTo(0.36, -0.06).lineTo(DESK_RIGHT - 0.004, -0.06).lineTo(DESK_RIGHT - 0.004, -0.085).quadraticCurveTo(DESK_RIGHT - 0.006, -0.116, DESK_RIGHT - 0.045, -0.116).lineTo(0.4, -0.116).quadraticCurveTo(0.374, -0.116, 0.374, -0.14).lineTo(0.36, -0.14);
    mesh(new THREE.ExtrudeGeometry(drop, { depth: 0.03, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelOffset: -0.003, bevelSegments: 3 }), M.blue, [0, 0, 0.268]);
  }
  // Pedestals either side of the knee-hole; the extinguisher stands in the bay at the right.
  const pedestal = (outline: Plan, top: number, corner: number) => slab(outline, top, top - FLOOR_Y, 0.002, M.blue, undefined, corner);
  pedestal([[-0.7, 0.2], [-0.7, -0.33], [-0.34, -0.33], [-0.34, 0.292], [-0.565, 0.292], [-0.565, 0.2]], -0.06, 0.05);
  pedestal([[0.279, 0.292], [0.279, -0.33], [0.374, -0.33], [0.374, 0.292]], -0.05, 0.014);
  mesh(new THREE.BoxGeometry(0.29, 0.75, 0.02), M.kick, [0.52, -0.425, 0.02]);
  mesh(new THREE.BoxGeometry(0.72, 0.8, 0.02), M.kick, [-0.03, -0.4, -0.312]);
  // Footplate, 11° up towards the front, with the pedal on it.
  {
    const slope = Math.atan(0.197), g = new THREE.Group();
    g.position.set(-0.01, -0.603, -0.312); g.rotation.x = slope;
    root.add(g);
    mesh(block(0.65, 0.02, 0.6, 0.004), M.kick, [-0.025, -0.01, 0.3], g);
    mesh(block(0.036, 0.008, 0.6, 0.003), M.blue, [-0.272, 0.003, 0.3], g); mesh(block(0.58, 0.008, 0.036, 0.003), M.blue, [0, 0.003, 0.018], g);
    const foot = new THREE.Group();
    foot.position.set(0.101, 0.003, 0.253);
    g.add(foot);
    mesh(block(0.103, 0.024, 0.198, 0.004), M.pedal, [0, 0.006, 0], foot);
    for (let i = 0; i < 12; i++) mesh(block(0.098, 0.0024, 0.0045, 0.0008), M.pedal, [0, 0.0188, -0.012 + i * 0.0095], foot);
  }

  // ── Small fittings ───────────────────────────────────────────────────────
  /** An engraved label, 40 × 16 mm, with one bar of white per line of print too small to read. */
  const labels = new Map<string, THREE.Texture>();
  const tag = (parent: THREE.Object3D, x: number, y: number, lines: number[] = [0.7], turn = 0, w = 0.04, h = 0.0155) => {
    const key = `${lines} ${w}`;
    const map = labels.get(key) ?? painted(Math.round(w * 6400), 99, (c) => {
      const { width: W, height: H } = c.canvas;
      c.fillStyle = "#d9d9d4"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#0d0e10"; c.fillRect(8, 8, W - 16, H - 16);
      c.fillStyle = "rgba(205,206,200,0.62)";
      lines.forEach((k, i) => {
        const y = H / 2 + (i - (lines.length - 1) / 2) * 26 - 6;
        for (let at = 0; at < 6; at++) if (at !== 3) c.fillRect(W / 2 - (W * k) / 2 + ((W * k) / 6) * at, y, (W * k) / 6 - 3, 12);
      });
    });
    labels.set(key, map);
    const it = mesh(block(w, h, 0.0016, 0.0004), M.white, [x, y, 0.0006], parent);
    it.rotation.z = turn;
    mesh(plate(w, h), printed(map, 0.12), [0, 0, 0.0009], it);
  };
  /** Turned from a profile of (radius, height), listed from the middle outwards. */
  const lathe = (pts: Pt[], m: THREE.Material, parent: THREE.Object3D, at: Vec = [0, 0, 0], sides = 40) =>
    mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), sides).rotateX(Math.PI / 2), m, at, parent);

  // ── The wing: ten selectors and two rocker switches ──────────────────────
  const selector = (a: number, h: number) => {
    const g = new THREE.Group();
    g.position.set(a, h, 0);
    wing.add(g);
    lathe([[0.0115, 0.0045], [0.0135, 0.004], [0.0148, 0.002], [0.0148, 0]], M.chrome, g);
    lathe([[0, 0.0155], [0.01, 0.0155], [0.0112, 0.0145], [0.0118, 0.004]], M.gloss, g);
    mesh(block(0.0078, 0.0235, 0.0085, 0.0018), M.black, [0, 0, 0.0185], g);
    mesh(block(0.0026, 0.0115, 0.0008, 0.0003), M.pointer, [0, 0.006, 0.0229], g);
  };
  const ROWS = [0.203, 0.132, 0.063], COLUMNS = [-0.17, -0.102, -0.032];
  ROWS.forEach((h) => COLUMNS.forEach((a) => selector(a, h)));
  selector(-0.225, 0.063);
  [[[0.85, 0.85], [0.6], [0.85, 0.85]], [[0.7], [0.8, 0.8], [0.8, 0.8]], [[0.5], [0.6], [0.6]]].forEach((row, r) => row.forEach((lines, k) =>
    tag(wing, COLUMNS[k] + [-0.0025, 0.0005, 0][k] - (r === 1 ? 0.001 : 0), [0.1695, 0.1025, 0.031][r], lines, 0.015)));
  tag(wing, -0.2265, 0.157, [0.6], 0.03); tag(wing, -0.2245, 0.0865, [0.6], 0.03); tag(wing, -0.2215, 0.0305, [0.7, 0.4], 0.02);
  for (const [a, h] of [[-0.2325, 0.194], [-0.2305, 0.1205]]) {
    mesh(block(0.0255, 0.048, 0.007, 0.0015), M.gloss, [a, h, 0.0025], wing);
    mesh(block(0.0205, 0.04, 0.006, 0.002), M.black, [a, h, 0.0055], wing).rotation.x = 0.06;
    lathe([[0, 0.0012], [0.0034, 0.0012], [0.0042, 0]], lamp(0xc8d8c4, 0.12), wing, [a, h, 0.0085], 24);
  }

  // ── Three round gauges ───────────────────────────────────────────────────
  const gauge = (a: number, h: number, f: DialFace, marks: number, half = false) => {
    const g = new THREE.Group(), R = 0.0425;
    g.position.set(a, h, 0);
    main.add(g);
    lathe([[0.0372, 0.0078], [0.0385, 0.0092], [0.0405, 0.0088], [R, 0.0062], [R, 0]], M.gloss, g, [0, 0, 0], 80);
    lathe([[0.0335, 0.0022], [0.0372, 0.0076]], standard(0xf2f2ee, 0.22, 0.35, { side: THREE.DoubleSide }), g, [0, 0, 0], 80);
    mesh(new THREE.CircleGeometry(0.0338, 64), printed(painted(768, 768, (c) => {
      c.fillStyle = "#0b0c10"; c.fillRect(0, 0, 768, 768);
      c.setTransform(384 / 0.0338, 0, 0, 384 / 0.0338, 384, 384);
      c.strokeStyle = c.fillStyle = PRINT;
      for (let i = 0; i <= marks * (half ? 2 : 1); i++) {
        const t = angleOf(f, (i / (half ? 2 : 1)) * (f.to / marks)), big = !half || i % 2 === 0, [x, y] = [Math.cos(t), Math.sin(t)];
        c.lineWidth = big ? 0.0014 : 0.0008;
        stroke(c, [x * (big ? 0.0245 : 0.0262), y * (big ? 0.0245 : 0.0262)], [x * 0.0302, y * 0.0302]);
        if (big) { c.globalAlpha = 0.55; c.beginPath(); c.arc(x * 0.0198, y * 0.0198, 0.0014, 0, 7); c.fill(); c.globalAlpha = 1; }
      }
      // Two bars of print under the hub, and the maker's mark: none is legible.
      c.globalAlpha = 0.6;
      c.fillRect(-0.0025, 0.0165, 0.005, 0.0024); c.fillRect(-0.004, 0.0275, 0.0145, 0.0019);
      c.beginPath(); c.arc(-0.008, 0.0275, 0.0022, 0, 7); c.fill();
    }), 0.2), [0, 0, 0.0024], g);
    const hand = new THREE.Group();
    hand.position.z = 0.0052;
    mesh(new THREE.ShapeGeometry(new THREE.Shape(([[-0.0085, -0.0032], [0.004, -0.0032], [0.0215, -0.0008], [0.0215, 0.0008], [0.004, 0.0032], [-0.0085, 0.0032]] as Pt[]).map(([x, y]) => new THREE.Vector2(x, y)))), M.needle, [0, 0, 0], hand);
    mesh(plate(0.0065, 0.0013), M.pointer, [0.0245, 0, 0], hand);
    g.add(hand);
    lathe([[0, 0.0032], [0.0042, 0.003], [0.005, 0]], M.gloss, g, [0, 0, 0.005], 28);
    mesh(new THREE.CircleGeometry(0.0372, 48), M.glass, [0, 0, 0.0074], g);
    return (value: number) => { hand.rotation.z = -angleOf(f, value); };
  };
  const cylinder = gauge(-0.2848, 0.1792, BRAKES, 7, true), pipe = gauge(-0.1777, 0.1797, BRAKES, 7, true), reservoir = gauge(-0.0688, 0.1747, RESERVOIR, 12);
  tag(main, -0.2835, 0.1225, [0.6, 0.85]); tag(main, -0.1785, 0.122, [0.75, 0.6]); tag(main, -0.068, 0.1185, [0.7]);

  /** A row of three small lamps over a strip of three labels. */
  const lampRow = (at: Pt[], colour: number, strip: Pt, lit: number) => {
    const ms = at.map(([a, h]) => {
      const m = lamp(colour, lit);
      lathe([[0, 0.006], [0.0035, 0.0052], [0.0062, 0.0025], [0.0068, 0]], m, main, [a, h, 0.001], 28);
      lathe([[0.0066, 0.0016], [0.0082, 0.001], [0.0084, 0]], M.chrome, main, [a, h, 0], 28);
      return m;
    });
    for (let i = 0; i < 3; i++) tag(main, strip[0] + (i - 1) * 0.0277, strip[1], [0.75], 0.01, 0.0275, 0.0125);
    return ms;
  };
  const red = lampRow([[-0.3175, 0.101], [-0.29, 0.102], [-0.2595, 0.1005]], 0x9c0c16, [-0.287, 0.0835], 0.05);
  lampRow([[-0.099, 0.102], [-0.0695, 0.1015], [-0.039, 0.101]], 0xd06a0c, [-0.068, 0.0825], 0.12);

  // ── Speedometer: a 144 mm square case with the face set back in it ───────
  const speedo = new THREE.Group();
  speedo.position.set(0.072, 0.1567, 0);
  main.add(speedo);
  {
    const rim = new THREE.Shape(([[-0.072, -0.072], [0.072, -0.072], [0.072, 0.072], [-0.072, 0.072]] as Pt[]).map(([x, y]) => new THREE.Vector2(x, y)));
    rim.holes.push(new THREE.Path(([[-0.066, -0.066], [-0.066, 0.066], [0.066, 0.066], [0.066, -0.066]] as Pt[]).map(([x, y]) => new THREE.Vector2(x, y))));
    mesh(new THREE.ExtrudeGeometry(rim, { depth: 0.0085, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelOffset: -0.0006, bevelSegments: 2 }), M.black, [0, 0, 0], speedo);
    mesh(plate(0.133, 0.133), printed(painted(1330, 1330, (c) => {
      c.fillStyle = "#37383a"; c.fillRect(0, 0, 1330, 1330);
      c.setTransform(10000, 0, 0, 10000, 665, 665);
      c.fillStyle = "#1c1d1f"; c.beginPath(); c.arc(0, 0, 0.0565, 0, 7); c.fill();
      c.strokeStyle = c.fillStyle = "#f3f2ec";
      for (let n = 0; n <= 120; n += 5) {
        const t = angleOf(SPEED, n), ten = n % 10 === 0, [x, y] = [Math.cos(t), Math.sin(t)];
        c.lineWidth = ten ? 0.0017 : 0.0013; c.globalAlpha = ten ? 1 : 0.62;
        stroke(c, [x * (ten ? 0.0425 : 0.0468), y * (ten ? 0.0425 : 0.0468)], [x * (ten ? 0.0525 : 0.0512), y * (ten ? 0.0525 : 0.0512)]);
        c.globalAlpha = 1;
        if (n % 20 === 0) write(c, String(n), x * 0.0352, y * 0.0352, 0.0088, 700);
      }
      write(c, "km/h", 0, 0.0375, 0.0098, 700);
      // Small print over the hub, not legible.
      c.globalAlpha = 0.5; c.fillRect(-0.006, -0.0242, 0.0115, 0.0024); c.fillRect(0.0245, 0.0395, 0.0055, 0.002);
    }), 0.24), [0, 0, 0.0016], speedo);
  }
  const pointer = new THREE.Group();
  pointer.position.z = 0.0046;
  mesh(new THREE.ShapeGeometry(new THREE.Shape(([[0.012, -0.0015], [0.034, -0.0015], [0.0365, -0.0026], [0.0505, -0.0008], [0.0505, 0.0008], [0.0365, 0.0026], [0.034, 0.0015], [0.012, 0.0015]] as Pt[]).map(([x, y]) => new THREE.Vector2(x, y)))), M.pointer, [0, 0, 0], pointer);
  speedo.add(pointer);
  lathe([[0, 0.0045], [0.0125, 0.0042], [0.0145, 0.0025], [0.0145, 0]], M.gloss, speedo, [0, 0, 0.0022], 48);
  mesh(plate(0.132, 0.132), M.glass, [0, 0, 0.0082], speedo);

  // ── Twin push-buttons, green over red, and the key ───────────────────────
  const twin = (g: THREE.Object3D, high: number) => {
    mesh(block(0.03, 0.047, high, 0.0015), M.gloss, [0, 0, high / 2], g);
    for (const [y, colour, r] of [[0.0113, 0x12a184, 0.0052], [-0.0113, 0xd8342c, 0.006]] as const) {
      mesh(block(0.0268, 0.0212, 0.003, 0.0012), lamp(colour, 0.06), [0, y, high + 0.0006], g);
      mesh(new THREE.RingGeometry(r * 0.62, r, 28), standard(colour, 0.6, 0, { emissive: 0xffffff, emissiveIntensity: 0.1 }), [0, y, high + 0.0023], g);
    }
  };
  for (const [a, h] of [[0.1712, 0.2032], [0.2218, 0.2012]]) {
    const g = new THREE.Group();
    g.position.set(a, h, 0);
    main.add(g);
    twin(g, 0.006);
  }
  tag(main, 0.1732, 0.1602, [0.4, 0.88]); tag(main, 0.224, 0.1602, [0.45, 0.88]); tag(main, 0.202, 0.079, [0.6], 0, 0.035, 0.015);
  {
    lathe([[0.0095, 0.0075], [0.0125, 0.0068], [0.0142, 0.004], [0.0142, 0]], M.chrome, main, [0.198, 0.107, 0]);
    lathe([[0, 0.0095], [0.0095, 0.0075]], M.steel, main, [0.198, 0.107, 0]);
    mesh(block(0.0024, 0.0115, 0.022, 0.0008), M.steel, [0.198, 0.107, 0.019], main);
    const ring = mesh(new THREE.TorusGeometry(0.0145, 0.001, 8, 40), M.chrome, [0.186, 0.1005, 0.028], main);
    ring.rotation.set(0.25, 0.3, 0);
    const hang = (a0: number, h0: number, a1: number, h1: number, w: number, m: THREE.Material, z = 0.022) => {
      const it = mesh(block(w, Math.hypot(a1 - a0, h1 - h0), 0.0026, 0.001), m, [(a0 + a1) / 2, (h0 + h1) / 2, z], main);
      it.rotation.z = Math.atan2(h1 - h0, a1 - a0) + Math.PI / 2;
    };
    hang(0.193, 0.088, 0.2105, 0.048, 0.0042, M.steel, 0.026); hang(0.184, 0.09, 0.19, 0.062, 0.008, M.steel);
    hang(0.18, 0.089, 0.1735, 0.055, 0.0095, standard(0x3a3228, 0.5, 0.4), 0.018); hang(0.185, 0.086, 0.1855, 0.046, 0.0125, standard(0x5a4326, 0.45, 0.4), 0.015);
  }

  // ── The display unit ─────────────────────────────────────────────────────
  mesh(block(0.2852, 0.3211, 0.006, 0.0012), M.white, [0.1426, -0.1606, -0.002], screen);
  mesh(plate(0.284, 0.32), printed(painted(1988, 2240, (c) => {
    c.fillStyle = "#dedee2"; c.fillRect(0, 0, 1988, 2240);
    c.setTransform(7000, 0, 0, 7000, -0.0006 * 7000, -0.0006 * 7000);
    c.fillStyle = "#c9cfd8"; c.fillRect(0, 0, 0.2852, 0.0022);
    c.fillStyle = "#26397a"; c.fillRect(0, 0.0022, 0.2852, 0.0062);
    c.fillStyle = "#8c97b8"; c.fillRect(0.2555, 0.0033, 0.02, 0.0036);          // the maker's name, not legible
    c.fillStyle = "#d3d3d8"; c.beginPath(); c.roundRect(0.0575, 0.1905, 0.166, 0.112, 0.004); c.fill();
    const key = (x: number, y: number, w: number, h: number, shade: string) => { c.fillStyle = shade; c.fillRect(x - w / 2, y - h / 2, w, h); };
    const mark = (x: number, y: number) => { c.fillStyle = "#23262e"; c.beginPath(); c.roundRect(x - 0.0052, y - 0.0012, 0.0104, 0.0024, 0.0012); c.fill(); };
    for (let i = 0; i < 5; i++) {
      const y = 0.0415 + i * 0.0276;
      key(0.0193, y, 0.0145, 0.0115, "#b3b4bd"); mark(0.034, y);
      key(0.2655, y, 0.0145, 0.0115, "#b3b4bd"); mark(0.2512, y);
    }
    for (let i = 0; i < 6; i++) {
      const y = 0.1995 + i * 0.0177;
      key(0.0272, y, 0.015, 0.0132, "#b0b0b6"); mark(0.0136, y);
      key(0.257, y, 0.015, 0.0132, "#b0b0b6"); mark(0.2712, y);
    }
    for (const x of [0.0895, 0.108, 0.127]) key(x, 0.2025, 0.0118, 0.0088, "#bfbfc6");
    for (let r = 0; r < 5; r++) for (const x of [0.1605, 0.179, 0.1975]) key(x, [0.2025, 0.2215, 0.2405, 0.259, 0.278][r], 0.0125, 0.0088, r === 4 ? "#cdc3bd" : "#bfc0c8");
    for (const [x, y] of [[0.0895, 0.2415], [0.127, 0.2415], [0.108, 0.26], [0.0895, 0.279], [0.127, 0.279]]) key(x, y, 0.0125, 0.0085, "#c3c2c8");
    for (const [x, y] of [[0.108, 0.242], [0.0895, 0.261], [0.127, 0.261], [0.108, 0.28]]) {
      c.fillStyle = "#3b3034"; c.beginPath(); c.arc(x, y, 0.0067, 0, 7); c.fill();
      c.fillStyle = "#6b5a5c"; c.beginPath(); c.arc(x, y, 0.0036, 0, 7); c.fill();
    }
  }), 0.1), [0.1426, -0.1606, 0.0012], screen);
  {
    const [x0, y0, w, h] = [0.0462, -0.0277, 0.1917, 0.1468], lip = standard(0xb9a76a, 0.45);
    mesh(plate(w, h), standard(0x59552f, 0.24), [x0 + w / 2, y0 - h / 2, 0.0015], screen);        // unlit, as photographed
    for (const [x, y, a, b] of [[x0 + w / 2, y0, w, 0.0022], [x0 + w / 2, y0 - h, w, 0.0012], [x0, y0 - h / 2, 0.0022, h], [x0 + w, y0 - h / 2, 0.0012, h]]) mesh(plate(a, b), lip, [x, y, 0.0017], screen);
    mesh(plate(w, h), M.glass, [x0 + w / 2, y0 - h / 2, 0.0019], screen);
  }

  // ── On the desk, from the left ───────────────────────────────────────────
  for (const x of [-0.1905, 0.119]) mesh(plate(0.0016, 0.232), standard(0x6d7288, 0.6), [x, -0.134, 0.0004], desk);
  for (const [x, z] of [[-0.476, 0.166], [-0.418, 0.136], [0.57, 0.149], [0.547, 0.226], [0.178, 0.106]]) lathe([[0, 0.0018], [0.003, 0.0014], [0.0042, 0]], M.steel, desk, [x, -z, 0], 16);

  /** The lever by the Driver's right hand: a rubber ball at the foot, a chromed stem, a black grip. */
  const handle = (x: number, z: number, high: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    root.add(g);
    const f = flat(x, z);
    mesh(new THREE.IcosahedronGeometry(0.0145, 1), standard(0x15171a, 0.75, 0, { flatShading: true }), [0, 0, 0.004], f).scale.set(1, 1, 0.8);
    mesh(new THREE.CylinderGeometry(0.0036, 0.0046, high * 0.45, 16), M.chrome, [0, high * 0.23, 0], g);
    const pts: Pt[] = [[0, high], [0.006, high - 0.0008], [0.0088, high - 0.005], [0.0092, high - 0.014], [0.0076, high * 0.52], [0.0062, high * 0.38], [0.0045, high * 0.36], [0, high * 0.36]];
    mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 32), M.gloss, [0, 0, 0], g);
    return g;
  };
  const powerLever = handle(0.521, 0.2255, 0.081);
  const brakeLever = new THREE.Group();
  brakeLever.position.set(-0.5595, 0, 0.186);
  root.add(brakeLever);
  {
    const turnedUp = (pts: Pt[], m: THREE.Material) => mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 32), m, [0, 0, 0], brakeLever);
    turnedUp([[0, 0.12], [0.0135, 0.119], [0.0168, 0.1155], [0.0172, 0.109], [0.0158, 0.075], [0.0148, 0.052], [0.0105, 0.046], [0.0105, 0.043], [0.0175, 0.0405], [0.0188, 0.036], [0.0188, 0.02], [0.017, 0.0165], [0, 0.016]], M.black);
    turnedUp([[0.013, 0.0165], [0.0138, 0.008], [0.016, 0.004], [0.016, 0]], M.steel);
  }
  tag(desk, -0.5785, -0.1955, [0.6]); tag(desk, 0.4885, -0.2355, [0.6]);

  // Emergency mushroom on its stem.
  {
    const g = flat(-0.4095, 0.205);
    lathe([[0, 0.03], [0.0032, 0.03], [0.0032, 0]], M.chrome, g);
    lathe([[0, 0.077], [0.014, 0.0762], [0.0225, 0.0725], [0.0246, 0.0675], [0.0225, 0.062], [0.0162, 0.0575], [0.0148, 0.052], [0.0148, 0.034], [0.0158, 0.0315], [0.0158, 0.0255], [0, 0.025]], M.red, g, [0, 0, 0], 48);
    lathe([[0, 0.0035], [0.0055, 0.003], [0.0065, 0]], M.steel, g);
  }
  tag(desk, -0.4505, -0.1985, [0.7]);
  // The four-way lever, ringed with labels, and the slim one at the right.
  const small = (x: number, z: number, stem: Pt[]) => {
    const g = flat(x, z);
    lathe([[0, 0.0175], [0.0065, 0.0165], [0.0118, 0.0115], [0.0145, 0.004], [0.0165, 0.0025], [0.0165, 0]], M.chrome, g, [0, 0, 0], 48);
    lathe(stem, M.gloss, g);
  };
  small(-0.2815, 0.2035, [[0, 0.0875], [0.016, 0.0865], [0.0212, 0.0835], [0.0215, 0.079], [0.0172, 0.069], [0.0125, 0.06], [0.0078, 0.05], [0.0066, 0.036], [0.0082, 0.022], [0.0098, 0.0145]]);
  small(0.2175, 0.1985, [[0, 0.0855], [0.0046, 0.0845], [0.0058, 0.079], [0.0054, 0.069], [0.0034, 0.06], [0.0032, 0.036], [0.0062, 0.024], [0.0092, 0.0145]]);
  tag(desk, -0.3535, -0.145, [0.7]); tag(desk, -0.2895, -0.1235, [0.7]); tag(desk, -0.2895, -0.2245, [0.75]); tag(desk, -0.2535, -0.191, [0.7], Math.PI / 2);
  tag(desk, 0.1785, -0.195, [0.8], Math.PI / 2); tag(desk, 0.2155, -0.2245, [0.8]);

  /** A turn-switch on a square plate. */
  const turnSwitch = (x: number, z: number, base: THREE.Material, grip: THREE.Material, turn: number, tall: number) => {
    const g = flat(x, z);
    mesh(block(0.084, 0.084, 0.005, 0.0012), base, [0, 0, 0.0025], g);
    lathe([[0, tall * 0.62], [0.0125, tall * 0.6], [0.019, tall * 0.42], [0.0245, 0.0125], [0.0262, 0.005]], grip, g, [0, 0, 0], 48);
    const s = new THREE.Shape(([[-0.0075, -0.0215], [0.0075, -0.0215], [0.0085, 0.004], [0.0028, 0.0265], [-0.0028, 0.0265], [-0.0085, 0.004]] as Pt[]).map(([a, b]) => new THREE.Vector2(a, b)));
    const it = mesh(new THREE.ExtrudeGeometry(s, { depth: tall - 0.0155, bevelEnabled: true, bevelSize: 0.0016, bevelThickness: 0.0016, bevelSegments: 3 }), grip, [0, 0, 0.0125], g);
    it.rotation.z = turn;
    mesh(block(0.0018, 0.012, 0.0008, 0.0003), M.pointer, [0, 0.017, tall - 0.0008], it);
    it.children[0].position.z = tall - 0.0118;
    return g;
  };
  turnSwitch(-0.2915, 0.061, M.black, M.gloss, 0.05, 0.043);
  turnSwitch(0.208, 0.069, standard(0x4b4d50, 0.42, 0.5), M.knob, -0.25, 0.036);
  tag(desk, 0.221, -0.1155, [0.7]);

  /** A round push-button on its collar. */
  const button = (x: number, z: number, colour: number, high: number, r: number, collar: THREE.Material) => {
    const g = flat(x, z), m = lamp(colour, 0.04);
    lathe([[r * 0.82, high * 0.6], [r * 0.95, high * 0.5], [r, high * 0.15], [r, 0]], collar, g, [0, 0, 0], 48);
    lathe([[0, high], [r * 0.7, high - 0.0008], [r * 0.93, high - 0.0028], [r * 0.93, high * 0.5]], m, g, [0, 0, 0], 48);
    return m;
  };
  button(0.2855, 0.158, 0x0a56b8, 0.0235, 0.0145, M.chrome); tag(desk, 0.2805, -0.164, [0.75]);
  button(0.4405, 0.193, 0xc9bf36, 0.0165, 0.0148, M.gloss); tag(desk, 0.4305, -0.2095, [0.7], -deg(23));
  {
    const g = flat(0.366, 0.1965);
    g.rotation.z = deg(90 - 38);
    twin(g, 0.0165);
    tag(desk, 0.3435, -0.2075, [0.7], -deg(37));
  }

  // The bulldog clip that holds the papers: a chromed spring over a bright strip.
  {
    const g = flat(-0.041, 0.052);
    g.rotation.z = -0.1;
    mesh(block(0.156, 0.024, 0.003, 0.0012), standard(0xb8c423, 0.3, 0.2, { emissive: 0xb8c423, emissiveIntensity: 0.12 }), [0, 0, 0.003], g);
    mesh(block(0.15, 0.007, 0.0085, 0.003), M.steel, [0, -0.007, 0.0065], g);
    const jaw = mesh(block(0.06, 0.05, 0.0018, 0.0008), standard(0xa7a68e, 0.25, 0.8), [0.006, 0.014, 0.0215], g);
    jaw.rotation.x = 0.85;
    mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.05, 16).rotateZ(Math.PI / 2), M.steel, [0.006, 0, 0.009], g);
  }
  const paper = card([0.21, 0.148], { wide: 1920, high: 1353, clear: 85 }, [0, 0, 0.001], [-0.011, -0.05, -0.4], flat(-0.041, 0.13, 0, -0.03));
  // The clear box screwed to the desk's right-hand end.
  {
    const g = new THREE.Group();
    g.position.set(0.664, 0.004, 0.246); g.rotation.y = -0.17;
    root.add(g);
    mesh(new THREE.BoxGeometry(0.068, 0.052, 0.098), M.acrylic, [0, 0, 0], g);
    mesh(block(0.028, 0.03, 0.07, 0.003), M.steel, [0.008, -0.006, 0.004], g); mesh(block(0.013, 0.012, 0.05, 0.003), standard(0x7c5230, 0.4, 0.5), [0.012, 0.014, 0.01], g);
    mesh(new THREE.SphereGeometry(0.0055, 16, 12), M.chrome, [0.04, 0.004, 0.02], g);
    mesh(block(0.05, 0.06, 0.07, 0.008), M.blue, [0.012, -0.055, 0], g);
  }

  // ── Extinguisher in the bay under the desk ───────────────────────────────
  {
    const g = new THREE.Group(), R = 0.078;
    g.position.set(0.5385, 0, 0.12);
    root.add(g);
    const pts: Pt[] = [[0, -0.325], [0.022, -0.327], [0.05, -0.338], [0.07, -0.36], [R, -0.392], [R, -0.76], [0.07, -0.785], [0, -0.79]];
    mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 56), M.red, [0, 0, 0], g);
    mesh(new THREE.CylinderGeometry(R + 0.0006, R + 0.0006, 0.17, 40, 1, true, -0.8, 1.6), standard(0xd9d6da, 0.5), [0, -0.52, 0], g);
    mesh(new THREE.CylinderGeometry(0.014, 0.019, 0.036, 24), standard(0x8d6a36, 0.35, 0.8), [0, -0.312, 0], g);
    mesh(block(0.026, 0.03, 0.022, 0.005), M.black, [-0.002, -0.284, 0], g);
    mesh(block(0.1, 0.014, 0.017, 0.005), M.black, [0.044, -0.262, 0], g).rotation.z = 0.06;
    mesh(block(0.1, 0.012, 0.016, 0.005), M.black, [0.05, -0.302, 0], g).rotation.z = -0.32;
    mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.034, 16).rotateZ(Math.PI / 2), M.chrome, [-0.028, -0.317, 0], g);
    const hose = new THREE.CatmullRomCurve3(([[-0.044, -0.317, 0], [-0.09, -0.327, 0.004], [-0.135, -0.37, 0.006], [-0.15, -0.45, 0.004], [-0.152, -0.62, 0], [-0.152, -0.76, 0]] as Vec[]).map(v));
    mesh(new THREE.TubeGeometry(hose, 60, 0.0105, 12), M.rubber, [0, 0, 0], g);
    // A red cock with its lever, up in the corner.
    mesh(disc(0.014, 0.016), M.red, [-0.154, -0.27, 0], g); mesh(disc(0.0085, 0.03), M.chrome, [-0.171, -0.268, 0.006], g);
    mesh(block(0.005, 0.055, 0.003, 0.001), M.chrome, [-0.181, -0.29, 0.022], g).rotation.z = -0.25;
  }

  // ── Right of the desk: a lower console, and the white cabinet on it ──────
  {
    const x0 = DESK_RIGHT - 0.012, x1 = WALL[1], long = x1 - x0, mid = (x0 + x1) / 2;
    slab([[x0, -0.4], [x1, -0.4], [x1, 0.094], [x0, 0.094]], -0.0008, 0.05, 0.004, M.blue);
    mesh(block(long, 0.75, 0.05, 0.004), M.blue, [mid, -0.425, 0.07]);
    const across = (y0: number, z0: number, y1: number, z1: number, m: THREE.Material) => panel([x0, y1, z1], [x1, y1, z1], [x0, y0, z0], [x1, y0, z0], m);
    across(0.011, -0.05, 0.03, -0.052, M.white); across(0.03, -0.052, 0.038, -0.076, M.white); across(0.038, -0.076, 0.103, -0.12, M.beige); across(0.103, -0.12, 0.172, -0.168, M.white);
    bar([x0, 0.007, -0.053], [x1, 0.007, -0.053], 0.007, 0.007, M.rubber, 0.002); bar([x0, 0.178, -0.172], [x1, 0.178, -0.172], 0.01, 0.014, M.rubber, 0.003);
    panel([x0, 0.18, -0.4], [x1, 0.18, -0.4], [x0, 0.18, -0.172], [x1, 0.18, -0.172], M.hood);
    const lean = Math.atan2(0.044, 0.065);
    for (const x of [0.739, 0.783]) {
      const it = mesh(block(0.0155, 0.0155, 0.003, 0.0006), M.black, [x, 0.0605, -0.0905]);
      it.rotation.x = -lean;
      mesh(block(0.0088, 0.0135, 0.0036, 0.001), M.beige, [0.0012, 0, 0.0012], it).rotation.x = 0.16;
    }
    // Microphone on its gooseneck.
    const neck = new THREE.CatmullRomCurve3(([[0.692, 0.094, -0.112], [0.695, 0.118, -0.108], [0.696, 0.15, -0.108], [0.69, 0.18, -0.112], [0.677, 0.21, -0.118], [0.663, 0.228, -0.12]] as Vec[]).map(v));
    mesh(new THREE.TubeGeometry(neck, 60, 0.0052, 12), M.black);
    rod([0.671, 0.216, -0.119], [0.657, 0.234, -0.12], 0.0075, M.black);
    mesh(new THREE.SphereGeometry(0.0128, 28, 20), M.rubber, [0.6525, 0.24, -0.12]);
  }

  // ── Windscreen: one raked pane, its corners shared with the exterior ─────
  const RAKE = Math.tan(deg(28.3)), glassZ = (y: number) => -0.45 + (y - 0.17) * RAKE;
  const at = (s: number, y: number, dz = 0): Vec => [MIDDLE_X + s, y, glassZ(y) + dz];
  const halfAt = (y: number) => 1.104 + (y - 0.134) * 0.237, [LOW, HIGH] = [0.06, 1.0];
  for (const s of [-1, 1]) bar(at(s * (halfAt(LOW) + 0.026), LOW), at(s * (halfAt(HIGH) + 0.026), HIGH), 0.052, 0.03, M.rubber, 0.006);
  bar(at(-halfAt(HIGH), HIGH), at(halfAt(HIGH), HIGH), 0.05, 0.03, M.rubber, 0.006); bar(at(-halfAt(LOW), LOW), at(halfAt(LOW), LOW), 0.05, 0.03, M.rubber, 0.006);
  // The cords that guide the two sun blinds, which are rolled up at the top.
  for (const s of [-1.0, -0.021, 0.027, 1.0]) rod(at(s, 0.1, 0.09), at(s, 0.95, 0.09), 0.0019, M.rubber);
  for (const s of [-0.51, 0.51]) mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.96, 20).rotateZ(Math.PI / 2), M.white, at(s, 0.955, 0.085));
  // One wiper, outside, its pivot a little to the Driver's side.
  {
    const w = (x: number, y: number, dz = -0.045): Vec => [x, y, glassZ(y) + dz];
    bar(w(-0.02, 0.07), w(-0.5, 0.215), 0.013, 0.01, M.rubber, 0.003); bar(w(-0.02, 0.05), w(-0.47, 0.188), 0.007, 0.007, M.rubber, 0.002);
    bar(w(-0.35, 0.171, -0.02), w(-0.884, 0.346, -0.02), 0.012, 0.014, M.rubber, 0.003);
  }

  // ── Linings, side walls with their windows, bulkhead, ceiling and floor ──
  for (const s of [-1, 1] as const) {
    const wall = s < 0 ? WALL[0] : WALL[1], seal = (y: number) => MIDDLE_X + s * (halfAt(y) + 0.05);
    const strip = (y0: number, y1: number, m: THREE.Material) => {
      const g = (y: number) => Math.max(y, -0.03), near = (y: number): Vec => [wall, y, glassZ(g(y)) + 0.217 - 0.17 * g(y)], far = (y: number): Vec => [seal(g(y)), y, glassZ(g(y)) + 0.012];
      if (s < 0) panel(near(y1), far(y1), near(y0), far(y0), m); else panel(far(y1), near(y1), far(y0), near(y0), m);
    };
    strip(-0.03, 1.12, M.lining); strip(FLOOR_Y, -0.03, M.kick);

    const Z: Pt = [-0.62, 1.07], side = new THREE.Shape(([[Z[0], FLOOR_Y], [Z[1], FLOOR_Y], [Z[1], 1.12], [Z[0], 1.12]] as Pt[]).map(([z, y]) => new THREE.Vector2(z, y)));
    const [z0, z1, y0, y1, slope] = [-0.13, 0.64, 0.178, 0.962, 0.17];
    const opening = (g: number) => turned([[z0 - g * 1.1, -y0 + g], [z1 + g, -y0 + g], [z1 + g, -y1 - g], [z0 + slope - g * 0.9, -y1 - g]], 0.05 + g);
    side.holes.push(new THREE.Path(opening(0).getPoints(10)));
    const skin = new THREE.ShapeGeometry(side, 8).rotateY(-Math.PI / 2);
    mesh(skin, M.lining, [wall, 0, 0]);
    const surround = new THREE.Shape(opening(0.024).getPoints(10));
    surround.holes.push(new THREE.Path(opening(0).getPoints(10)));
    mesh(new THREE.ExtrudeGeometry(surround, { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 }).rotateY(-Math.PI / 2), M.rubber, [wall + (s < 0 ? 0.012 : 0), 0, 0]);
    bar([wall, y0, 0.25], [wall, y1, 0.25], 0.03, 0.03, M.rubber);          // the sliding pane's edge
    mesh(block(0.02, 0.2, 1.68, 0.006), M.kick, [wall - s * 0.012, -0.13, 0.22]); mesh(block(0.02, 0.6, 1.68, 0.004), M.kick, [wall - s * 0.012, -0.5, 0.22]);
  }
  const wide = WALL[1] - WALL[0];
  mesh(new THREE.PlaneGeometry(wide, 1.95).rotateY(Math.PI), M.lining, [MIDDLE_X, 0.15, 1.07]);
  mesh(new THREE.PlaneGeometry(wide, 1.75).rotateX(Math.PI / 2), M.ceiling, [MIDDLE_X, 1.1, 0.25]);
  mesh(new THREE.PlaneGeometry(wide, 1.75).rotateX(-Math.PI / 2), M.rubber, [MIDDLE_X, FLOOR_Y, 0.25]);

  // Seat, its squab under the Driver.
  mesh(block(0.46, 0.11, 0.46, 0.05), M.leather, [EYE[0], -0.33, 0.7]);
  mesh(block(0.44, 0.58, 0.1, 0.05), M.leather, [EYE[0], 0.0, 0.955]).rotation.x = 0.12;
  mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.42, 20), M.black, [EYE[0], -0.6, 0.72]);

  /** Degrees from upright, positive towards the Driver: pushed to pull away, drawn back to brake. */
  const POWER_DEG = 8, BRAKE_DEG = 8;
  let power = 0, brake = 0, blink = 0;
  // Behind the joint under the cabinet's edge.
  mesh(new THREE.BoxGeometry(WALL[1] - DESK_RIGHT, 0.03, 0.004), M.rubber, [(DESK_RIGHT + WALL[1]) / 2, 0.172, -0.177]);

  return {
    group: cab, card: paper,
    seat: { behind: 2.08, up: 2.37, right: EYE[0] - MIDDLE_X },
    update(s, dt) {
      const i = read(s, dt);
      pointer.rotation.z = -angleOf(SPEED, i.kmh);
      cylinder(i.cylinder); pipe(i.pipe); reservoir(i.reservoir);

      blink += dt;
      // ASSUMED, each of them: doors, brake and the vigilance device. Their label cannot be read.
      red[0].emissiveIntensity = s.doorsOpen ? 1.5 : 0.05;
      red[1].emissiveIntensity = i.cylinder > 0.3 ? 1.5 : 0.05;
      red[2].emissiveIntensity = s.vigilance && blink % 0.5 < 0.25 ? 2 : 0.05;

      const notch = Math.max(-5, Math.min(4, s.notch)), toPower = -Math.max(0, notch) * POWER_DEG, toBrake = Math.max(0, -notch) * BRAKE_DEG;
      const moving = Math.abs(toPower - power) + Math.abs(toBrake - brake) > 0.15, k = 1 - Math.exp(-dt * 12);
      power += (toPower - power) * k; brake += (toBrake - brake) * k;
      powerLever.rotation.x = deg(power); brakeLever.rotation.x = deg(brake);
      return moving;
    },
  };
};
