// CAB MODEL — CP UQE 3500, the driving position in 3D.
//
// MEASURED off one photograph, trainlogistic.com's "Mesa de Condução" of the series
// (T. Henriques & C. Amendoeira). The desk wraps round the Driver in flat facets, so
// the camera was solved from the desktop and four facets together: the plates on the
// desk as rectangles, the dials and lamps as circles, and the display as a 10.4-inch
// one for scale. Its focal length then agrees with the one the camera recorded, and
// the keys of two keypads, which were not used, come out at the usual 19 mm. Seen from
// the photographer's place, dials and fittings fall within 2 mm of the photo, median, and
// 7 mm at worst; lever heights, which one photo fixes less well, to about 10 mm.
//
// ESTIMATED: the seat; the monitor above its cut-off top edge; the desk's right arm,
// what the telephone hides, and everything behind the photographer; the walls, which
// follow the exterior's own windows. The dial past the Convel panel is mostly hidden,
// so it stands without a scale. Legends the photo does not show clearly are blank,
// and so the lamp panel's lamps never light. A cap, a jacket, papers and a mobile
// telephone in the photo are left out.
//
// Built in the desk's own metres: x right and z towards the Driver from the near left
// corner of the traction lever's plate, y up from the desktop.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-uqe-3500.ts";
import { angleOf, cabKit, grainMap, painted, printed, SANS, say, tile, wearMap } from "./cab-kit.ts";
import { cpMark } from "./shapes.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Paint, Plan, Vec } from "./cab-kit.ts";

type Pair = [number, number];
const EYE: Vec = [-0.165, 0.56, 0.45];
/** The desk's origin on the Unit: metres behind the coupler, above the rail, right of centre. */
const DESK = { behind: 1.2, up: 2.17, right: -0.245 };
const deg = THREE.MathUtils.degToRad;

/** The desk's facets as solved: turn about the upright, lean back from it, and where they stand. */
const FACETS = {
  gauges: { turn: -64.5, lean: 28.6, foot: [-0.78, 0, -0.0947] as Vec },
  display: { turn: -42.8, lean: 30.2, foot: [-0.6, 0, -0.2881] as Vec },
  main: { turn: -1.6, lean: 33.2, foot: [-0.14, 0.008, -0.388] as Vec },
  convel: { turn: 42.4, lean: 29.2, foot: [0.23, 0.004, -0.3281] as Vec },
};
const TOP = 0.265;                                       // up a facet's slope, into the hood

// ── Dial faces ───────────────────────────────────────────────────────────
const plain = { major: 10, minor: 5, numeral: 20, text: String, size: 0.16, at: 0.68, extra: () => {} };
const SPEED: DialFace = { ...plain, from: 0, to: 180, start: 148, sweep: 244 };
const VOLTS: DialFace = { ...plain, from: 0, to: 30, start: 150, sweep: 240, minor: 1, numeral: 10, size: 0.2, at: 0.66 };
const AIR: DialFace = { ...plain, from: 0, to: 12, start: 130, sweep: 280, major: 1, minor: 1, numeral: 1, size: 0.17, at: 0.62 };
/** Two scales about one zero: braking is spread wider than pulling. */
const effortAngle = (kn: number) => deg(-90 + (kn >= 0 ? 1.55 * Math.min(kn, 80) : 2.72 * Math.max(kn, -48)));
const INK = "#e6e6de", BLACK = "#151816";

const line = (c: CanvasRenderingContext2D, a: number, r0: number, r1: number, w: number, colour = INK) => {
  c.strokeStyle = colour; c.lineWidth = w;
  c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke();
};
/** Prepares a square canvas as a unit circle about the pivot, y down. */
const onDial = (draw: Paint): Paint => (c) => {
  const S = c.canvas.width;
  c.fillStyle = BLACK;
  c.fillRect(0, 0, S, S);
  c.setTransform(S / 2, 0, 0, S / 2, S / 2, S / 2);
  c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = INK;
  draw(c);
};
const scale = (c: CanvasRenderingContext2D, f: DialFace, r: number, long: number, short: number) => {
  for (let i = 0; i <= Math.round((f.to - f.from) / f.minor); i++) {
    const v = f.from + i * f.minor, a = angleOf(f, v), big = v % f.major === 0;
    line(c, a, r - (big ? long : short), r, big ? 0.036 : 0.024);
    if (v % f.numeral === 0 && (v || f !== SPEED)) say(c, f.text(v), Math.cos(a) * f.at, Math.sin(a) * f.at, f.size, 700);
  }
};
const paintSpeed = onDial((c) => {
  scale(c, SPEED, 0.94, 0.19, 0.11);
  say(c, "km/h", 0, 0.5, 0.14, 700, SANS);
  c.fillStyle = "#2a1413";                               // a window, unlit in the photo
  c.fillRect(-0.21, 0.6, 0.42, 0.36);
});
const paintEffort = onDial((c) => {
  c.lineWidth = 0.2;
  for (const [a, b] of [[-20, -26.8], [-33.5, -46.8]]) { c.strokeStyle = "#3f8f5c"; c.beginPath(); c.arc(0, 0, 0.85, effortAngle(b), effortAngle(a)); c.stroke(); }
  for (let v = 1; v <= 46; v++) line(c, effortAngle(-v), v % 5 ? 0.83 : v % 10 ? 0.78 : 0.7, 0.95, v % 10 ? 0.015 : 0.034);
  for (let v = 1; v <= 75; v++) if (v < 25 || v % 5 === 0) line(c, effortAngle(v), v % 5 ? 0.85 : v % 10 ? 0.8 : 0.72, 0.95, v % 10 ? 0.015 : 0.034);
  line(c, effortAngle(0), 0.72, 0.95, 0.034);
  for (const v of [-46.8, 76.4]) line(c, effortAngle(v), 0.7, 0.95, 0.045, "#c5312a");
  for (const v of [-40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70]) say(c, String(Math.abs(v)), Math.cos(effortAngle(v)) * 0.6, Math.sin(effortAngle(v)) * 0.6, 0.165, 700);
  say(c, "−", -0.36, -0.12, 0.2, 700); say(c, "+", 0.42, -0.12, 0.2, 700);
  say(c, "kN", 0.02, 0.58, 0.2, 700, SANS);
});
const paintVolts = onDial((c) => { scale(c, VOLTS, 0.95, 0.2, 0.12); say(c, "kV", 0, 0.42, 0.24, 700, SANS); });
const paintBlind = onDial((c) => { for (let i = 0; i <= 30; i++) line(c, deg(150 + i * 8), i % 10 ? 0.83 : 0.75, 0.95, i % 10 ? 0.024 : 0.036); });
const paintAir = onDial((c) => {
  c.strokeStyle = "#7f8d92"; c.lineWidth = 0.17;
  c.beginPath(); c.arc(0, 0, 0.9, angleOf(AIR, 0) - 0.02, angleOf(AIR, 12) + 0.02); c.stroke();
  scale(c, AIR, 0.98, 0.24, 0.24);
  say(c, "bar", 0, 0.56, 0.17, 600, SANS);
});

/** The lamp panel's sixteen filters, by row, in the colours the photo's flash brought out. */
const FILTERS = [
  "#76605a", "#785c58", "#c08a70", "#a9bdb9", "#5b8659", "#a3a43f", "#c9b983", "#cbb9a6",
  "#5a80a2", "#bfa23c", "#c8b290", "#b1c493", "#95473f", "#c9a565", "#b2c6a4", "#aebf90",
];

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
  const own = (color: number, glow: number, roughness = 0.45) => standard(color, roughness, 0, { emissive: color, emissiveIntensity: glow });
  const M = {
    desk: moulded(0x6b7678, 0.46),
    panel: moulded(0x4b525e, 0.52),
    hood: moulded(0x69706f, 0.5),
    under: moulded(0x33383d, 0.8),
    wall: moulded(0x8b9aa2, 0.6),
    trim: moulded(0x747d80, 0.5),
    ceiling: moulded(0xb0b3b0, 0.8),
    black: standard(0x0d0e10, 0.42, 0, { side: THREE.DoubleSide }),
    rubber: standard(0x08090a, 0.92, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x060608, 0.14, 0.1, { roughnessMap: tile(wear, 9) }),
    satin: standard(0x0b0b0c, 0.36, 0.1),
    face: standard(0x0a0b0c, 0.62),
    brush: standard(0x2b2723, 0.95),
    steel: standard(0xb4b5b2, 0.42, 0.5, { roughnessMap: tile(wear, 2.3) }),
    alloy: standard(0xaeb1b0, 0.38, 0.75, { roughnessMap: tile(wear, 3) }),
    dull: standard(0x6f6a66, 0.5, 0.55, { roughnessMap: tile(wear, 3) }),
    brass: standard(0xc9c19a, 0.4, 0.5),
    tray: standard(0xb3b4ab, 0.45, 0.35),
    cone: standard(0x8f9a92, 0.4),
    stem: standard(0x8a7a6c, 0.35, 0.7),
    bone: standard(0xb9b193, 0.5),
    white: own(0xeeece2, 0.25, 0.6),
    yellow: own(0xd8b32a, 0.35, 0.5),
    red: own(0xc22a22, 0.3, 0.5),
    bezel: standard(0x7f878c, 0.45),
    screen: standard(0x1a1e26, 0.12),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, bar, rod, panel, slab, flat, screw } = cabKit(root, M, { deskY: 0 });
  const flatShape = (pts: Pair[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));

  // ── The facets, each with its own frame: x along its foot, y up its slope, z out of it ──
  function facet({ turn, lean, foot }: (typeof FACETS)["main"], outline: Pair[], m: THREE.Material = M.panel) {
    const [a, l] = [deg(turn), deg(lean)], x = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const y = new THREE.Vector3(Math.sin(a) * Math.sin(l), Math.cos(l), -Math.cos(a) * Math.sin(l)), frame = new THREE.Group();
    frame.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
    frame.position.set(...foot);
    root.add(frame);
    mesh(new THREE.ShapeGeometry(flatShape(outline)), m, [0, 0, 0], frame);
    return frame;
  }
  // Neighbours meet where the solved planes do: each edge by its place at the foot and its slant.
  const edge = (x: number, slant: number, foot = 0): [Pair, Pair] => [[x + slant * foot, foot], [x + slant * TOP, TOP]];
  const between = ([a, b]: [Pair, Pair], [c, d]: [Pair, Pair]): Pair[] => [a, c, d, b];
  const gauges = facet(FACETS.gauges, between(edge(-0.072, -0.188), edge(0.053, 0.184)));
  const shown = facet(FACETS.display, between(edge(-0.214, -0.008), edge(0.124, 0.284)));
  const main = facet(FACETS.main, between(edge(-0.3702, -0.1155, -0.0096), edge(0.2992, 0.103, -0.0096)));
  const convel = facet(FACETS.convel, between(edge(-0.0976, -0.3155, -0.0046), edge(0.285, 0, -0.0046)));

  /** What stands `h` proud of the main facet was seen from the right, so its measured place lies too far left. */
  const proud = (parent: THREE.Object3D, h: number) => {
    const g = new THREE.Group();
    g.position.set(0.82 * h, -0.18 * h, 0);
    parent.add(g);
    return g;
  };
  /** A round instrument let into a facet, its hands turning about the middle. */
  function round(parent: THREE.Object3D, x: number, y: number, r: number, face: number, paint: Paint, hands: { m: THREE.Material; from: number; to: number; w: number; tail?: number }[], hub: THREE.Material = M.black) {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    parent.add(g);
    const ring = ([[r, 0], [r, 0.002], [r * 0.975, 0.0055], [r * 0.92, 0.0065], [face + 0.001, 0.0045], [face, 0.0008]] as Pair[]).map(([a, b]) => new THREE.Vector2(a, b));
    mesh(new THREE.LatheGeometry(ring, 96).rotateX(Math.PI / 2), M.satin, [0, 0, 0], g);
    mesh(new THREE.CircleGeometry(face * 1.005, 72), printed(painted(1024, 1024, paint), 0.26), [0, 0, 0.0012], g);
    const turns = hands.map(({ m, from, to, w, tail = 0 }, i) => {
      const hand = new THREE.Group(), [a, b, h] = [from * face, to * face, w * face];
      hand.position.z = 0.0022 + i * 0.0006;
      mesh(new THREE.ShapeGeometry(flatShape([[a, -h], [b - h * 2, -h], [b, 0], [b - h * 2, h], [a, h]])), m, [0, 0, 0], hand);
      if (tail) mesh(new THREE.ShapeGeometry(flatShape([[0, -h * 0.8], [-tail * face, -h * 2.2], [-tail * face, h * 2.2], [0, h * 0.8]])), m, [0, 0, 0], hand);
      g.add(hand);
      return hand;
    });
    mesh(disc(face * 0.16, 0.002), hub, [0, 0, 0.004], g);
    mesh(new THREE.CircleGeometry(face, 64), M.glass, [0, 0, 0.0058], g);
    return (angle: number, i = 0) => { turns[i].rotation.z = -angle; };
  }
  /** Lit from behind or not, a dome in a black bezel. */
  const button = (parent: THREE.Object3D, x: number, y: number, m: THREE.Material, r = 0.0178) => {
    mesh(new THREE.LatheGeometry(([[r, 0], [r, 0.0012], [r * 0.95, 0.0032], [r * 0.77, 0.0034], [r * 0.72, 0.0015]] as Pair[]).map(([a, b]) => new THREE.Vector2(a, b)), 48).rotateX(Math.PI / 2), M.satin, [x, y, 0], parent);
    mesh(new THREE.SphereGeometry(r * 0.74, 32, 12, 0, 7, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.2), m, [x, y, 0.0012], parent);
  };
  const keys = (parent: THREE.Object3D, list: [x: number, y: number, m: THREE.Material, legend?: string | Paint, ink?: string][], w: number, h: number, z: number) => {
    for (const [x, y, m, legend, ink = "#20242a"] of list) {
      mesh(block(w, h, 0.003, 0.0014), m, [x, y, z], parent);
      if (!legend) continue;
      mesh(plate(w * 0.9, w * 0.9), printed(painted(128, 128, (c) => {
        c.setTransform(128, 0, 0, 128, 64, 64);
        c.fillStyle = c.strokeStyle = ink; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 0.06; c.lineJoin = "round";
        if (typeof legend === "string") say(c, legend, 0, 0.03, legend.length > 1 ? 0.3 : 0.62, 700, SANS); else legend(c);
      }), 0.1, true), [x, y, z + 0.0017], parent);
    }
  };
  const blanks = (parent: THREE.Object3D, m: THREE.Material, list: [x: number, y: number, w: number, h: number][], z = 0.001, deep = 0.002) => {
    for (const [x, y, w, h] of list) mesh(block(w, h, deep, 0.0006), m, [x, y, z], parent);
  };

  // ── Far left: two pairs of air pressures ───────────────────────────────
  const airHands = [{ m: M.white, from: 0, to: 0.86, w: 0.03, tail: 0.34 }, { m: M.red, from: 0, to: 0.78, w: 0.034, tail: 0.4 }];
  const cylinders = round(gauges, -0.0365, 0.177, 0.0418, 0.0318, paintAir, airHands, M.red);
  const supply = round(gauges, -0.0151, 0.0715, 0.0418, 0.0318, paintAir, airHands, M.red);
  blanks(gauges, M.black, [[-0.0345, 0.1275, 0.043, 0.0125]]);
  for (const x of [-0.052, -0.017]) screw(gauges, x, 0.1275, 0.002);
  screw(gauges, -0.108, 0.235);

  // ── The display panel ──────────────────────────────────────────────────
  mesh(new THREE.ExtrudeGeometry((() => {
    const face = flatShape([[-0.214, 0.003], [0.131, 0.003], [0.131, TOP - 0.002], [-0.2155, TOP - 0.002]]);
    face.holes.push(new THREE.Path([[-0.166, 0.0535], [-0.166, 0.2145], [0.0485, 0.2145], [0.0485, 0.0535]].map(([x, y]) => new THREE.Vector2(x, y))));
    return face;
  })(), { depth: 0.0028, bevelEnabled: false }), M.face, [0, 0, 0.0004], shown);
  bar4(shown, [-0.166, 0.0535, 0.0485, 0.2145], 0.0018, 0.0032);
  function bar4(parent: THREE.Object3D, [x0, y0, x1, y1]: [number, number, number, number], t: number, z: number) {
    for (const [x, y, w, h] of [[x0, (y0 + y1) / 2, t, y1 - y0], [(x0 + x1) / 2, y1, x1 - x0, t]]) mesh(block(w, h, 0.002, 0.0005), M.dull, [x, y, z], parent);
  }
  const menu = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setScalar(0.82),
    map: painted(1056, 792, (c) => {
      // The menu as photographed; its first two keys cannot be read.
      const g = c.createLinearGradient(0, 0, 1056, 792);
      g.addColorStop(0, "#a9b487"); g.addColorStop(0.5, "#cbd6a0"); g.addColorStop(1, "#c2cd8d");
      c.fillStyle = g; c.fillRect(0, 0, 1056, 792);
      c.fillStyle = "#3c4636"; c.textBaseline = "middle";
      c.font = `500 29px ${SANS}`; c.textAlign = "center"; c.fillText("MENU DE CONTROLO", 535, 42);
      c.textAlign = "left"; c.font = `400 26px ${SANS}`;
      ["Sistema centralizado de avarias", "Dados sobre o comboio", "Menu de informação do comboio"].forEach((t, i) => {
        const y = 282 + i * 131;
        c.fillStyle = "#3c4636"; c.fillText(t, 98, y);
        c.fillStyle = "#7d7424"; c.fillRect(790, y - 24, 106, 52);
        c.fillStyle = "#c9b52c"; c.fillRect(796, y - 18, 94, 40);
      });
      c.fillStyle = "#4d4712"; c.font = `600 25px ${SANS}`; c.textAlign = "center"; c.fillText("MENU", 843, 546);
    }),
  });
  mesh(plate(0.2112, 0.1584), menu, [-0.0585, 0.134, 0.0012], shown);
  mesh(plate(0.052, 0.013), printed(painted(832, 208, (c) => {
    c.fillStyle = "#c9ccd0"; c.textAlign = "center"; c.textBaseline = "middle";
    c.font = `700 74px ${SANS}`; c.letterSpacing = "9px"; c.fillText("GEC ALSTHOM", 416, 104, 800);
    c.fillRect(8, 160, 816, 26);
    c.fillStyle = "#d4552a"; c.beginPath(); c.moveTo(392, 14); c.lineTo(440, 14); c.lineTo(416, 54); c.fill();
  }), 0.2, true), [-0.0415, 0.0255, 0.0034], shown);
  for (const [x, y] of [[-0.208, 0.243], [-0.0435, 0.243], [0.125, 0.0105], [-0.0415, 0.0105]]) screw(shown, x, y, 0.0032);
  mesh(block(0.0445, 0.215, 0.003, 0.001), M.bezel, [0.0895, 0.128, 0.0027], shown);
  mesh(disc(0.0022, 0.001), own(0xff4a4a, 1.4), [0.0785, 0.2215, 0.0045], shown);
  mesh(disc(0.0022, 0.001), standard(0x4f5230, 0.4), [0.101, 0.2215, 0.0045], shown);
  {
    const white = own(0xe8e8e4, 0.2), green = own(0x3fae48, 0.25), blue = own(0x2b56c4, 0.3);
    const arrow = (turn: number): Paint => (c) => {
      c.rotate((turn * Math.PI) / 2);
      c.beginPath(); for (const [x, y] of [[0, -0.32], [0.3, 0], [0.13, 0], [0.13, 0.28], [-0.13, 0.28], [-0.13, 0], [-0.3, 0]]) c.lineTo(x, y);
      c.closePath(); c.stroke();
    };
    const row = (n: number) => 0.2035 - n * 0.019, [l, r] = [0.0805, 0.0995];
    keys(shown, [
      ...["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((t, i): [number, number, THREE.Material, string] => [i % 2 ? r : l, row(Math.floor(i / 2)), white, t]),
      [l, row(5), green, arrow(0), "#14521c"], [r, row(5), green, arrow(2), "#14521c"], [l, row(6), green, arrow(3), "#14521c"], [r, row(6), green, arrow(1), "#14521c"],
      [l, row(7), M.yellow, "MENU"], [r, row(7), M.yellow], [l, row(8), M.yellow], [r, row(8), blue], [l, row(9), blue], [r, row(9), blue],
    ], 0.0142, 0.0136, 0.0049);
  }

  // ── The main facet ─────────────────────────────────────────────────────
  // An alloy tray of switches under the hood, below a strip of pictograms too small to make out.
  const tray = proud(main, 0.013);
  blanks(tray, M.black, [[-0.04, 0.221, 0.572, 0.0105]], 0.006, 0.012);
  mesh(block(0.576, 0.036, 0.014, 0.0012), M.tray, [-0.0395, 0.198, 0.006], tray);
  mesh(block(0.004, 0.038, 0.03, 0.001), M.tray, [0.2505, 0.198, -0.001], tray);
  blanks(tray, M.rubber, [[-0.302, 0.2015, 0.016, 0.025], [-0.264, 0.2, 0.028, 0.02], [-0.161, 0.2, 0.034, 0.02], [-0.127, 0.202, 0.016, 0.028], [-0.1025, 0.202, 0.017, 0.028],
    [-0.078, 0.1975, 0.016, 0.017], [0.022, 0.202, 0.016, 0.028], [0.1245, 0.1995, 0.167, 0.023]], 0.0126, 0.0014);
  for (const x of [-0.231, -0.214, -0.197]) mesh(disc(0.0042, 0.002), M.dull, [x, 0.2, 0.0138], tray);
  for (const x of [-0.302, -0.127, -0.1025, 0.022]) mesh(block(0.012, 0.012, 0.006, 0.002), M.black, [x, 0.207, 0.0145], tray).rotation.x = -0.25;
  mesh(block(0.0105, 0.003, 0.012, 0.001), M.black, [-0.0875, 0.196, 0.016], tray);
  mesh(block(0.013, 0.0135, 0.009, 0.0015), own(0x9c2620, 0.15), [-0.0535, 0.199, 0.0165], tray);
  mesh(block(0.034, 0.011, 0.007, 0.002), M.black, [-0.029, 0.199, 0.0155], tray);
  for (const x of [-0.0295, -0.003]) mesh(disc(0.0105, 0.011, 0.0095), M.black, [x, 0.1975, 0.0175], tray);
  // Thumbwheels, whose figures the photo does not resolve.
  for (const x of [0.056, 0.075, 0.094, 0.1155, 0.138, 0.16, 0.18, 0.199]) mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.0135, 24).rotateZ(Math.PI / 2), M.black, [x, 0.1995, 0.0075], tray);
  for (const [x, y] of [[0.0385, 0.211], [0.0385, 0.188], [0.21, 0.211], [0.21, 0.188], [0.224, 0.2]]) screw(tray, x, y, 0.013);

  const speedo = round(main, -0.205, 0.0922, 0.067, 0.0512, paintSpeed, [{ m: M.yellow, from: 0.3, to: 0.82, w: 0.042 }]);
  const effort = round(main, 0.148, 0.0915, 0.067, 0.0505, paintEffort, [{ m: M.yellow, from: 0.1, to: 0.94, w: 0.032 }], M.gloss);
  mesh(new THREE.ExtrudeGeometry((() => {
    const r = 0.006, [x0, y0, x1, y1] = [-0.1325, 0.0285, 0.0735, 0.1495], s = new THREE.Shape().moveTo(x0 + r, y0).lineTo(x1 - r, y0).quadraticCurveTo(x1, y0, x1, y0 + r).lineTo(x1, y1 - r)
      .quadraticCurveTo(x1, y1, x1 - r, y1).lineTo(x0 + r, y1).quadraticCurveTo(x0, y1, x0, y1 - r).lineTo(x0, y0 + r).quadraticCurveTo(x0, y0, x0 + r, y0);
    s.holes.push(new THREE.Path([[-0.117, 0.047], [-0.117, 0.132], [0.053, 0.132], [0.053, 0.047]].map(([x, y]) => new THREE.Vector2(x, y))));
    return s;
  })(), { depth: 0.0055, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 2 }), standard(0x131416, 0.35, 0.2, { roughnessMap: tile(wear, 6) }), [0, 0, 0.0005], proud(main, 0.007));
  mesh(plate(0.17, 0.085), standard(0x8f9c86, 0.6), [-0.029, 0.0895, 0.0006], main);
  FILTERS.forEach((colour, i) => {
    mesh(block(0.0384, 0.0191, 0.002, 0.0006), own(new THREE.Color(colour).getHex(), 0.1, 0.3), [-0.0948 + (i % 4) * 0.04, 0.1207 - Math.floor(i / 4) * 0.0204, 0.0008], main);
  });
  for (const [x, y] of [[-0.1295, 0.089], [0.0645, 0.089]]) screw(main, x + 0.0057, y, 0.007);
  mesh(disc(0.0195, 0.02, 0.0175), M.black, [0.2435, 0.0605, 0.01], main);
  mesh(block(0.0015, 0.007, 0.001, 0.0004), M.white, [0.231, 0.068, 0.0204], main);
  mesh(new THREE.SphereGeometry(0.0125, 32, 24).scale(1, 1.75, 1.1), M.black, [0.2745, 0.184, 0.004], main);
  for (const [x, y] of [[-0.038, 0.2375], [-0.029, 0.01], [0.274, 0.008], [-0.34, 0.012]]) screw(main, x, y);

  // ── Right: line voltage, three lamps and the Convel panel ──────────────
  const volts = round(convel, -0.0985, 0.181, 0.043, 0.0335, paintVolts, [{ m: M.yellow, from: 0.1, to: 0.8, w: 0.036, tail: 0.2 }]);
  round(convel, 0.205, 0.181, 0.043, 0.0335, paintBlind, [{ m: M.yellow, from: 0.1, to: 0.8, w: 0.036, tail: 0.2 }])(deg(150));
  // Unlit: what these three say is not legible beside them.
  for (const [y, colour] of [[0.1105, 0x5c1614], [0.068, 0x1d6a22], [0.0255, 0x1d6a22]]) button(convel, -0.097, y, own(colour, 0.12, 0.3), 0.0181);
  blanks(convel, M.black, [[-0.0725, 0.0725, 0.0165, 0.135]], 0, 0.0016);
  mesh(block(0.201, 0.196, 0.006, 0.0015), standard(0x5d6873, 0.5, 0, { roughnessMap: tile(wear, 4) }), [0.0385, 0.1105, -0.002], convel);
  blanks(convel, M.black, [[0.0385, 0.0095, 0.206, 0.005], [-0.064, 0.112, 0.0035, 0.2]], 0.001, 0.003);
  mesh(plate(0.198, 0.193), printed(painted(1584, 1544, (c) => {
    const X = (u: number) => (u + 0.0605) * 8000, Y = (h: number) => (0.207 - h) * 8000;
    c.clearRect(0, 0, 1584, 1544);
    c.strokeStyle = "#14171b"; c.lineWidth = 8;
    c.beginPath(); c.roundRect(X(-0.036), Y(0.203), 1260, 348, 26); c.stroke();
    c.beginPath(); c.roundRect(X(-0.0405), Y(0.1245), 1400, 836, 26); c.stroke();
  }), 0.02, true), [0.0385, 0.1105, 0.0013], convel);
  const mark = painted(256, 160, (c) => { c.scale(256, 256); cpMark(c, 0.5, 0.31, 0.9); });
  mesh(plate(0.0225, 0.0141), new THREE.MeshStandardMaterial({ map: mark, color: 0x101418, transparent: true, roughness: 0.6 }), [0.0875, 0.1475, 0.0015], convel);
  mesh(block(0.066, 0.0225, 0.002, 0.0008), M.black, [0.017, 0.14, 0.0012], convel);
  mesh(plate(0.063, 0.0195), own(0x1f5a4e, 0.35, 0.2), [0.017, 0.14, 0.0024], convel);
  mesh(block(0.05, 0.027, 0.012, 0.003), standard(0x17140f, 0.3), [-0.032, 0.179, 0.002], convel);
  // Its figures belong to the train protection this simulator does not model, so its displays are dark.
  mesh(plate(0.021, 0.012), own(0x3d0d0c, 0.5, 0.25), [-0.044, 0.177, 0.0082], convel);
  mesh(block(0.056, 0.0195, 0.002, 0.0008), M.black, [-0.0015, 0.0805, 0.0012], convel);
  for (const x of [-0.0205, -0.0015, 0.0175]) mesh(plate(0.0145, 0.0145), own(0x4a100f, 0.5, 0.25), [x, 0.0805, 0.0024], convel);
  for (let i = 0; i < 11; i++) mesh(block(0.0062, 0.0046, 0.0012, 0.0004), i ? M.bezel : own(0xe08a50, 0.4), [-0.0145 + i * 0.0113, 0.117, 0.0016], convel);
  {
    const triangle = (up: boolean): Paint => (c) => { const s = up ? 1 : -1; c.beginPath(); c.moveTo(0, -0.26 * s); c.lineTo(0.28, 0.2 * s); c.lineTo(-0.28, 0.2 * s); c.fill(); };
    const Yk = M.yellow, green = own(0x49b548, 0.35);
    keys(convel, [
      [0.0295, 0.191, green], [0.0105, 0.1715, Yk], [0.0295, 0.1715, Yk], [0.0485, 0.1715, Yk], [0.0745, 0.191, Yk, triangle(true)], [0.0745, 0.1715, Yk, triangle(false)],
      [-0.02, 0.1, Yk], [0.0365, 0.0805, Yk],
      ...[-0.0215, -0.003, 0.0165, 0.0355].flatMap((x): [number, number, THREE.Material][] => [[x, 0.0605, Yk], [x, 0.0405, Yk]]),
      // The telephone hides the rest of the number pad.
      [0.0655, 0.1, Yk, "1"], [0.0845, 0.1, Yk, "2"], [0.1035, 0.1, Yk], [0.065, 0.08, Yk, "4"], [0.084, 0.08, Yk], [0.103, 0.08, Yk], [0.0645, 0.0605, Yk, "7"], [0.0835, 0.0605, Yk], [0.1025, 0.0605, Yk], [0.0635, 0.0405, Yk], [0.0825, 0.0405, Yk], [0.1015, 0.0405, Yk],
    ], 0.0132, 0.0138, 0.002);
  }
  for (const [x, y] of [[-0.05, 0.1545], [-0.055, 0.0715], [-0.017, 0.0235], [0.132, 0.153]]) screw(convel, x, y, 0.001);
  screw(convel, -0.1185, 0.0045);

  // ── Desktop ────────────────────────────────────────────────────────────
  slab([[-1.12, 0.36], [-0.7, 0.36], [-0.655, 0.2], [-0.53, 0.105], [-0.38, 0.088], [0.12, 0.1], [0.235, 0.105], [0.29, 0.155], [0.32, 0.26], [0.6, 0.26], [0.6, -0.55], [-1.12, -0.55]], 0, 0.055, 0.017, M.desk, undefined, 0.05);
  // The main facet stands on a low chamfer.
  panel([-0.512, 0.009, -0.377], [0.162, 0.009, -0.396], [-0.488, 0.0006, -0.345], [0.142, 0.0006, -0.363], M.desk);
  bar([-0.508, 0.0095, -0.3775], [0.157, 0.0095, -0.396], 0.003, 0.003, M.rubber, 0.0005);
  // The writing lid in the middle: a groove round three of its sides.
  bar([-0.268, 0.0006, 0.074], [-0.268, 0.0006, -0.232], 0.004, 0.003, M.under, 0.0005);
  bar([-0.27, 0.0006, -0.231], [-0.056, 0.0006, -0.231], 0.007, 0.003, M.under, 0.0005);
  bar([-0.262, 0.0006, 0.074], [-0.056, 0.0006, 0.074], 0.0015, 0.002, M.under, 0.0004);

  const turnedPlate = ([x0, z0]: Pair, w: number, d: number, turn: number): Plan => ([[0, 0], [w, 0], [w, -d], [0, -d]] as Pair[]).map(([a, b]) => [x0 + a * Math.cos(turn) - b * Math.sin(turn), z0 + a * Math.sin(turn) + b * Math.cos(turn)]);
  const thin = (outline: Plan, m: THREE.Material, corner: number, top = 0.0018) => slab(outline, top, top + 0.002, 0.0009, m, undefined, corner);
  thin(turnedPlate([-0.3193, -0.2453], 0.3197, 0.0965, -0.013), M.dull, 0.002);
  thin([[-0.306, -0.268], [-0.093, -0.268], [-0.09, -0.288], [-0.306, -0.288]], M.steel, 0.003, 0.0026);
  const toggle = (x: number, z: number) => {
    const g = flat(x, z, 0.0018);
    mesh(disc(0.0062, 0.0035), M.steel, [0, 0, 0.0018], g);
    mesh(new THREE.CylinderGeometry(0.0036, 0.0026, 0.0085, 16).rotateX(Math.PI / 2), M.steel, [0, 0, 0.0075], g);
    mesh(new THREE.SphereGeometry(0.0046, 20, 14), M.steel, [0, 0.0004, 0.0118], g);
  };
  for (const x of [-0.281, -0.2605, -0.24, -0.219, -0.174, -0.1535, -0.1315, -0.11]) toggle(x, -0.3045);
  for (const x of [-0.286, -0.264, -0.243, -0.222, -0.157, -0.135, -0.113]) toggle(x, -0.2515);
  const bankPlates = flat(0, 0, 0.002);
  blanks(bankPlates, M.black, [[-0.218, 0.273, 0.007, 0.015], [-0.111, 0.273, 0.007, 0.015], [-0.183, 0.263, 0.006, 0.008], [-0.086, 0.321, 0.014, 0.022], [-0.088, 0.271, 0.013, 0.02]], 0.0004, 0.001);
  // A yellow button either side, their engraved plates unreadable.
  const buttons = flat(0, 0, 0.0004);
  button(buttons, 0.059, 0.299, M.yellow, 0.0157);
  button(buttons, -0.625, 0.154, M.yellow, 0.0157);
  blanks(buttons, M.black, [[0.0305, 0.3385, 0.042, 0.01], [-0.618, 0.126, 0.04, 0.009]], 0.001, 0.002);
  blanks(buttons, M.tray, [[0.0605, 0.2705, 0.042, 0.0115]], 0.001, 0.002);
  for (const [x, y] of [[0.015, 0.3385], [0.046, 0.3385], [0.045, 0.2705], [0.076, 0.2705]]) screw(buttons, x, y, 0.002);
  {
    // A clip plate for papers.
    const clip = flat(-0.16, -0.2035, 0.0005, 0.02);
    mesh(block(0.116, 0.026, 0.0035, 0.001), M.brass, [0, 0, 0.0018], clip);
    mesh(block(0.108, 0.006, 0.007, 0.002), M.brass, [0, 0.0085, 0.005], clip);
    mesh(new THREE.TorusGeometry(0.012, 0.0012, 8, 32, Math.PI), M.brass, [0, -0.012, 0.004], clip).rotation.z = Math.PI;
  }

  // ── Levers ─────────────────────────────────────────────────────────────
  /** A slotted plate, and a lever that rocks fore and aft in it about a pivot under the desk. */
  function lever(o: { x: number; plate: [x0: number, z0: number, x1: number, z1: number]; slot: [from: number, to: number]; pivot: number }) {
    const [x0, z0, x1, z1] = o.plate, [near, far] = o.slot, mid = (near + far) / 2, long = near - far;
    thin([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], M.alloy, 0.016, 0.0022);
    const g = flat(o.x, mid, 0.0024);
    blanks(g, M.steel, [[-0.0145, 0, 0.007, long + 0.012], [0.0145, 0, 0.007, long + 0.012], [0, -long / 2 - 0.013, 0.043, 0.0135]], 0.0008, 0.002);
    mesh(plate(0.021, long), M.rubber, [0, 0, 0.0003], g);
    // Brushes close the slot round the stem.
    for (let i = 0; i < 44; i++) mesh(block(0.0112, 0.0016, 0.0008, 0.0003), M.brush, [(i % 2 ? 1 : -1) * 0.005, -long / 2 + ((i + 0.5) * long) / 44, 0.0008], g).rotation.z = Math.sin(i * 7) * 0.22;
    for (const [x, y] of [[-0.0165, -long / 2 - 0.013], [0.0165, -long / 2 - 0.013]]) screw(g, x, y, 0.0018);
    const holder = flat(0, 0, 0.0024);
    for (const [x, z] of [[x0 + 0.034, z0 - 0.012], [x1 - 0.042, z0 - 0.162], [x0 + 0.007, z0 - 0.16]]) screw(holder, x, -z);
    const arm = new THREE.Group();
    arm.position.set(o.x, -o.pivot, mid);
    root.add(arm);
    /** Leans the stem so that it passes the desktop at `z`. */
    return { arm, to: (z: number) => { arm.rotation.x = Math.atan2(z - mid, o.pivot); } };
  }
  const traction = lever({ x: 0.0655, plate: [0, 0, 0.1456, -0.209], slot: [-0.042, -0.192], pivot: 0.061 });
  mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.075, 20), M.bone, [0, 0.075, 0], traction.arm);
  mesh(new THREE.LatheGeometry(([[0, 0.11], [0.009, 0.11], [0.0115, 0.114], [0.0125, 0.125], [0.0165, 0.176], [0.0172, 0.1815], [0.0162, 0.184], [0, 0.1845]] as Pair[]).map(([a, b]) => new THREE.Vector2(a, b)), 56), M.cone, [0, 0, 0], traction.arm);

  const brake = lever({ x: -0.4155, plate: [-0.484, -0.0335, -0.3385, -0.2445], slot: [-0.065, -0.195], pivot: 0.066 });
  mesh(block(0.009, 0.05, 0.006, 0.001), M.stem, [0, 0.075, 0], brake.arm);
  mesh(new THREE.LatheGeometry(([[0, 0.094], [0.008, 0.094], [0.0105, 0.098], [0.0118, 0.165], [0.0112, 0.171], [0, 0.1715]] as Pair[]).map(([a, b]) => new THREE.Vector2(a, b)), 40), M.gloss, [0, 0, 0], brake.arm);
  // Its wedge widens towards the Driver, pale to yellow to red: braking harder.
  const wedge = flat(0, 0, 0.0026);
  for (const [a, b, colour] of [[0.17, 0.132, 0xe4dfae], [0.132, 0.1, 0xe0c94f], [0.1, 0.077, 0xc8392c]] as const) {
    const edge = (y: number) => -0.3985 + ((0.17 - y) / 0.093) * 0.0195;
    mesh(new THREE.ShapeGeometry(flatShape([[-0.3985, b], [edge(b), b], [edge(a), a], [-0.3985, a]])), own(colour, 0.05, 0.6), [0, 0, 0], wedge);
  }

  {
    // The small ball lever stands in a crooked gate beside the traction plate.
    thin([[-0.058, -0.085], [-0.002, -0.085], [-0.002, -0.205], [-0.058, -0.205]], M.alloy, 0.004);
    const gate = flat(-0.022, -0.118, 0.0019);
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[0, 0.02, 0], [0.004, 0.008, 0], [-0.004, -0.008, 0], [0, -0.024, 0]] as Vec[]).map(v)), 30, 0.004, 8).scale(1, 1, 0.08), M.rubber, [0, 0, 0], gate);
    mesh(new THREE.TorusGeometry(0.0115, 0.0012, 8, 36), M.steel, [0, 0.002, 0], gate);
    rod([-0.022, -0.01, -0.134], [-0.02, 0.046, -0.1535], 0.0036, M.stem);
    mesh(new THREE.SphereGeometry(0.0092, 40, 28), M.gloss, [-0.02, 0.054, -0.1555]);
  }
  {
    // A stub handle at the far left, and the crank handle beyond the toggles.
    const stub = flat(-0.593, -0.073, 0.0006, 0.5);
    blanks(stub, M.rubber, [[0, 0, 0.014, 0.05]], 0.0004, 0.001);
    rod([-0.593, 0, -0.073], [-0.598, 0.03, -0.077], 0.004, M.stem);
    mesh(new THREE.LatheGeometry(([[0, 0], [0.0085, 0], [0.0098, 0.004], [0.0105, 0.052], [0.009, 0.058], [0, 0.059]] as Pair[]).map(([a, b]) => new THREE.Vector2(a, b)), 36), M.gloss, [-0.598, 0.028, -0.077]).rotation.set(-0.05, 0, 0.06);
    const crank = flat(-0.02, -0.296, 0.0018);
    mesh(disc(0.0122, 0.012), M.black, [0, 0, 0.006], crank);
    mesh(new THREE.TorusGeometry(0.0122, 0.0011, 8, 40), M.brass, [0, 0, 0.0125], crank);
    mesh(new THREE.SphereGeometry(0.0128, 36, 20, 0, 7, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 1.35), M.black, [0, 0, 0.0135], crank);
    bar([-0.014, 0.0245, -0.3], [0.036, 0.0265, -0.338], 0.0165, 0.0145, M.black, 0.006);
  }
  {
    // Two gated switches on their own plate, turned to follow the desk.
    thin(turnedPlate([0.1511, -0.1769], 0.1167, 0.0848, 0.5425), M.dull, 0.0015);
    const g = flat(0.1511, -0.1769, 0.002, -0.5425);
    for (const [x, y] of [[0.0035, 0.08], [0.11, 0.0815], [0.002, 0.0045], [0.112, 0.005]]) screw(g, x, y);
    for (const [x, y, throwTo] of [[0.0405, 0.0345, 0.012], [0.075, 0.0365, -0.004]]) {
      blanks(g, M.rubber, [[x, y, 0.0125, 0.036]], 0.0002, 0.0008);
      const t = mesh(block(0.0085, 0.0065, 0.028, 0.0015), M.black, [x, y + throwTo * 0.6, 0.012], g);
      t.rotation.x = -throwTo * 18;
      mesh(block(0.0165, 0.0135, 0.0125, 0.0022), M.black, [0, 0, 0.018], t);
    }
  }
  {
    // A joystick in a rubber gaiter.
    thin([[0.2255, 0.0715], [0.2645, 0.0715], [0.2645, -0.0105], [0.2255, -0.0105]], M.steel, 0.0015);
    const at = flat(0, 0, 0.0018);
    for (const y of [-0.063, 0.004]) screw(at, 0.2435, y);
    mesh(new THREE.LatheGeometry(([[0, 0], [0.0142, 0], [0.0142, 0.024], [0.0135, 0.026], [0.0142, 0.0285], [0.013, 0.031], [0.0137, 0.0335], [0.012, 0.036], [0.0127, 0.0385], [0.0105, 0.041], [0.0108, 0.0435], [0.0072, 0.047],
      [0.0058, 0.0525], [0.0078, 0.0565], [0.008, 0.0745], [0.0068, 0.0775], [0, 0.078]] as Pair[]).map(([a, b]) => new THREE.Vector2(a, b)), 48), M.black, [0.247, -0.002, 0.03]);
  }
  {
    const right = flat(0, 0, 0.0004);
    mesh(new THREE.TorusGeometry(0.0155, 0.0022, 12, 48), M.steel, [0.312, 0.096, 0.001], right);
    mesh(disc(0.0135, 0.003, 0.0128), M.tray, [0.312, 0.096, 0.0015], right);
    mesh(new THREE.TorusGeometry(0.0155, 0.0024, 12, 48), M.gloss, [0.337, 0.133, 0.001], right);
    mesh(disc(0.0135, 0.004), M.gloss, [0.337, 0.133, 0.002], right);
    mesh(block(0.026, 0.0095, 0.018, 0.002), M.black, [0.337, 0.133, 0.0105], right).rotation.z = -0.55;
    // A red mushroom button by the left-hand wall.
    const mushroom = flat(-0.9, 0.028);
    mesh(disc(0.011, 0.016), M.black, [0, 0, 0.008], mushroom);
    mesh(new THREE.SphereGeometry(0.0235, 40, 20, 0, 7, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.42), M.red, [0, 0, 0.0155], mushroom);
    mesh(disc(0.0235, 0.005, 0.0215), M.red, [0, 0, 0.0135], mushroom);
  }

  // ── The telephone in its cradle, its cord lying on the desk ────────────
  {
    const [low, high] = [new THREE.Vector3(0.47, 0.075, 0.05), new THREE.Vector3(0.47, 0.228, -0.105)], phone = new THREE.Group();
    phone.position.copy(low).lerp(high, 0.5);
    phone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), high.clone().sub(low).normalize());
    root.add(phone);
    mesh(block(0.026, 0.2, 0.034, 0.011), M.black, [-0.006, 0, 0], phone);
    for (const y of [-0.088, 0.088]) mesh(block(0.05, 0.048, 0.05, 0.012), M.black, [0.01, y, 0], phone);
    mesh(block(0.05, 0.17, 0.07, 0.006), M.trim, [0.052, 0, 0], phone);
    mesh(block(0.012, 0.09, 0.05, 0.003), M.black, [0.022, 0, 0], phone);
    const loop = new THREE.CatmullRomCurve3(([[0.462, 0.06, 0.0], [0.425, 0.03, -0.055], [0.387, 0.0125, -0.068], [0.345, 0.0125, -0.055], [0.31, 0.0125, -0.036], [0.289, 0.0125, -0.008], [0.298, 0.0125, 0.018], [0.326, 0.0125, 0.028], [0.362, 0.0125, -0.003], [0.395, 0.0125, -0.045], [0.422, 0.016, -0.075], [0.462, 0.045, -0.05]] as Vec[]).map(v));
    const turns = 74, pts: THREE.Vector3[] = [], { normals, binormals } = loop.computeFrenetFrames(turns * 8);
    for (let i = 0; i <= turns * 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      pts.push(loop.getPointAt(i / (turns * 8)).addScaledVector(normals[i], Math.cos(a) * 0.0088).addScaledVector(binormals[i], Math.sin(a) * 0.0088));
    }
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 10, 0.0019, 5), M.gloss);
  }

  // ── Hood, and what stands on it ────────────────────────────────────────
  const lip = new THREE.CatmullRomCurve3(([[-0.93, -0.02], [-0.905, -0.08], [-0.893, -0.155], [-0.848, -0.229], [-0.715, -0.338], [-0.551, -0.445], [-0.42, -0.475], [-0.312, -0.488], [-0.203, -0.489], [-0.094, -0.48], [0.011, -0.463], [0.112, -0.439],
    [0.174, -0.421], [0.246, -0.391], [0.286, -0.371], [0.343, -0.327], [0.387, -0.288], [0.428, -0.24], [0.461, -0.197], [0.5, -0.13], [0.535, -0.03], [0.555, 0.1], [0.565, 0.24]] as Pair[]).map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
  {
    // Its edge is a rounded section swept along that line; behind it the top runs level, then falls away to the glass.
    const HIGH = 0.26, HALF = 0.018, ROWS = 14, along = lip.getSpacedPoints(90), LEVEL_TO = -0.56, pos: number[] = [], uv: number[] = [], index: number[] = [];
    const inner = along.map((p, i) => {
      const way = lip.getTangentAt(i / 90), out = new THREE.Vector3(-way.z, 0, way.x);
      for (let k = 0; k <= ROWS; k++) {
        const a = (k / ROWS) * Math.PI, reach = Math.abs(Math.sin(a)) ** 0.8 * 0.02 - 0.02;
        pos.push(p.x + out.x * reach, HIGH - HALF + Math.cos(a) * HALF, p.z + out.z * reach);
        uv.push(i * 0.02, k * 0.004);
        if (i && k) { const d = i * (ROWS + 1) + k, b = d - ROWS - 1; index.push(b - 1, b, d - 1, b, d, d - 1); }
      }
      return [p.x - out.x * 0.02, p.z - out.z * 0.02] as Pair;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    mesh(g, M.hood);
    const top = flatShape(([[-1.12, -0.01], ...inner, [1.62, 0.24], [1.62, LEVEL_TO], [-1.12, LEVEL_TO]] as Pair[]).map(([x, z]) => [x, -z]));
    mesh(new THREE.ShapeGeometry(top).rotateX(-Math.PI / 2), M.hood, [0, HIGH, 0]);
    panel([-1.05, 0.1, -0.88], [1.55, 0.1, -0.88], [-1.05, HIGH, LEVEL_TO], [1.55, HIGH, LEVEL_TO], M.hood);
    bar([0.566, HIGH - HALF, 0.226], [1.62, HIGH - HALF, 0.226], 0.036, 0.036, M.hood, 0.016);
    bar([-1.12, HIGH - HALF, -0.022], [-0.928, HIGH - HALF, -0.028], 0.036, 0.036, M.hood, 0.016);
  }
  // Left end, facing the seat, with a notice too small to read; right end, down to the arm.
  panel([-1.12, 0.228, -0.027], [-0.928, 0.228, -0.037], [-1.12, 0, -0.012], [-0.811, 0, -0.03], M.under);
  mesh(plate(0.118, 0.092), printed(painted(472, 368, (c) => {
    c.fillStyle = "#a9b3b1"; c.fillRect(0, 0, 472, 368);
    c.fillStyle = "#7d8786"; for (let i = 0; i < 13; i++) for (const x of [28, 170, 312]) c.fillRect(x, 46 + i * 24, 118 - ((i * 37 + x) % 50), 7);
  }), 0.04), [-0.966, 0.047, -0.0185]).rotation.set(-0.065, 0.058, 0);
  panel([0.53, 0.25, -0.236], [0.59, 0.25, 0.235], [0.44, 0, -0.136], [0.575, 0, 0.235], M.panel);
  mesh(new THREE.BoxGeometry(1.09, 1.05, 0.03), M.under, [1.085, -0.285, 0.222]);
  // Under the desk: a footwell between two pedestals.
  mesh(new THREE.BoxGeometry(2.7, 0.8, 0.03), M.under, [0.25, -0.44, -0.22]);
  mesh(new THREE.BoxGeometry(0.34, 0.78, 0.5), M.under, [-0.95, -0.43, 0.06]);
  mesh(new THREE.BoxGeometry(0.26, 0.78, 0.4), M.under, [0.47, -0.43, 0.03]);

  {
    // A monitor, dark as photographed.
    const monitor = new THREE.Group();
    monitor.position.set(-0.7026, 0.26, -0.3431);
    monitor.rotation.set(-0.06, deg(40), 0, "YXZ");
    root.add(monitor);
    mesh(block(0.351, 0.278, 0.05, 0.006), M.bezel, [0, 0.139, -0.025], monitor);
    mesh(block(0.262, 0.198, 0.004, 0.001), M.rubber, [-0.0035, 0.1365, 0.0005], monitor);
    mesh(plate(0.256, 0.192), M.screen, [-0.0035, 0.1365, 0.0031], monitor);
    mesh(block(0.2, 0.02, 0.1, 0.004), M.under, [0, 0.004, -0.06], monitor);
  }
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[-0.95, 0.262, -0.33], [-0.965, 0.288, -0.29], [-0.97, 0.295, -0.25], [-0.948, 0.295, -0.199], [-0.901, 0.294, -0.13], [-0.83, 0.294, -0.066]] as Vec[]).map(v)), 60, 0.0042, 10), M.rubber);
  bar([-0.832, 0.294, -0.069], [-0.803, 0.293, -0.022], 0.017, 0.017, M.black, 0.007);

  // ── Windscreen, one pane, its blind rolled up; wipers beyond it ────────
  const GLASS: [left: number, right: number, foot: Pair, head: Pair] = [-0.855, 1.345, [0.12, -0.87], [1.02, -0.66]];
  const pane = (x: number, t: number, out = 0): Vec => [x, GLASS[2][0] + (GLASS[3][0] - GLASS[2][0]) * t, GLASS[2][1] + (GLASS[3][1] - GLASS[2][1]) * t - out];
  for (const [a, b] of [[pane(GLASS[0], 0), pane(GLASS[0], 1)], [pane(GLASS[1], 0), pane(GLASS[1], 1)], [pane(GLASS[0], 1), pane(GLASS[1], 1)], [pane(GLASS[0], 0), pane(GLASS[1], 0)]]) bar(a, b, 0.03, 0.03, M.rubber);
  for (const x of [-0.155, 0.655]) {
    bar([x, 0.188, -0.875], [x + 0.64, 0.158, -0.875], 0.016, 0.008, M.rubber);
    rod([x - 0.3, 0.02, -0.92], [x + 0.13, 0.182, -0.885], 0.006, M.rubber);
  }
  bar(pane(GLASS[0] + 0.03, 0.96, -0.05), pane(GLASS[1] - 0.03, 0.96, -0.05), 0.045, 0.045, M.trim, 0.02);
  mesh(plate(GLASS[1] - GLASS[0] - 0.08, 0.1), M.ceiling, [(GLASS[0] + GLASS[1]) / 2, 0.915, -0.635]);
  bar([GLASS[0] + 0.04, 0.862, -0.635], [GLASS[1] - 0.04, 0.862, -0.635], 0.014, 0.014, M.trim);

  // ── Walls, following the windows outside ───────────────────────────────
  type Hole = [s0: number, s1: number, y0: number, y1: number, r: number];
  /** A wall from one plan point to another, with rounded windows cut in it; `s` runs along it. */
  function wall([x0, z0]: Pair, [x1, z1]: Pair, holes: Hole[], y0 = -0.84, y1 = 1.28) {
    const long = Math.hypot(x1 - x0, z1 - z0), g = new THREE.Group(), s = flatShape([[0, y0], [long, y0], [long, y1], [0, y1]]);
    g.position.set(x0, 0, z0);
    g.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    root.add(g);
    const window = ([a, b, c, d, r]: Hole, grow: number) => new THREE.Shape().moveTo(a - grow + r, c - grow).lineTo(b + grow - r, c - grow).quadraticCurveTo(b + grow, c - grow, b + grow, c - grow + r).lineTo(b + grow, d + grow - r)
      .quadraticCurveTo(b + grow, d + grow, b + grow - r, d + grow).lineTo(a - grow + r, d + grow).quadraticCurveTo(a - grow, d + grow, a - grow, d + grow - r).lineTo(a - grow, c - grow + r).quadraticCurveTo(a - grow, c - grow, a - grow + r, c - grow);
    for (const h of holes) s.holes.push(window(h, 0));
    mesh(new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: false }), M.wall, [0, 0, -0.045], g);
    for (const h of holes) {
      const cover = window(h, 0.055), seal = window(h, 0.009);
      cover.holes.push(window(h, 0.004)); seal.holes.push(window(h, 0));
      mesh(new THREE.ExtrudeGeometry(cover, { depth: 0.002, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2 }), M.wall, [0, 0, 0], g);
      mesh(new THREE.ExtrudeGeometry(seal, { depth: 0.007, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 3 }), M.rubber, [0, 0, 0], g);
    }
  }
  const SEAM = -0.06, REAR = 1.62, [LEFT, RIGHT] = [-1.12, 1.61];
  wall([LEFT, REAR], [LEFT, SEAM], [[REAR - 0.8, REAR - 0.36, -0.05, 0.93, 0.1]]);
  wall([LEFT, SEAM], [-0.92, -0.72], [[0.042, 0.4, 0.318, 0.67, 0.045]]);
  wall([1.41, -0.72], [RIGHT, SEAM], [[0.29, 0.648, 0.318, 0.67, 0.045]]);
  wall([RIGHT, SEAM], [RIGHT, REAR], [[0.45, 0.89, -0.04, 0.96, 0.1]]);
  wall([RIGHT, REAR], [LEFT, REAR], []);
  panel([-0.962, 1.06, -0.55], [-0.85, 1.06, -0.64], [-0.908, 0.12, -0.72], [-0.85, 0.12, -0.86], M.wall);
  panel([1.34, 1.06, -0.64], [1.452, 1.06, -0.55], [1.34, 0.12, -0.86], [1.398, 0.12, -0.72], M.wall);
  panel([LEFT, 1.26, -0.1], [RIGHT, 1.26, -0.1], [-0.98, 1.01, -0.62], [1.47, 1.01, -0.62], M.ceiling);
  mesh(new THREE.PlaneGeometry(2.8, 1.8).rotateX(Math.PI / 2), M.ceiling, [0.245, 1.26, 0.78]);
  mesh(new THREE.PlaneGeometry(2.8, 2.6).rotateX(-Math.PI / 2), M.under, [0.245, -0.84, 0.4]);

  // Where each lever's stem stands along its slot.
  const RELEASED = -0.185, FULL_SERVICE = -0.107, EMERGENCY = -0.088, IDLE = -0.059, FULL_POWER = -0.178;
  let brakeAt = RELEASED, powerAt = IDLE;
  brake.to(brakeAt); traction.to(powerAt);
  return {
    group: cab,
    seat: { behind: DESK.behind + EYE[2], up: DESK.up + EYE[1], right: DESK.right + EYE[0] },
    update(s, dt) {
      const i = read(s, dt);
      speedo(angleOf(SPEED, i.kmh));
      effort(effortAngle(i.effort));
      volts(angleOf(VOLTS, i.kilovolts));
      cylinders(angleOf(AIR, i.cylinderA)); cylinders(angleOf(AIR, i.cylinderB), 1);
      supply(angleOf(AIR, i.reservoir)); supply(angleOf(AIR, i.pipe), 1);

      const k = 1 - Math.exp(-dt * 12);
      const brakeTo = s.notch <= -5 ? EMERGENCY : RELEASED + (Math.max(0, -s.notch) / 4) * (FULL_SERVICE - RELEASED), powerTo = IDLE + (Math.max(0, s.notch) / 4) * (FULL_POWER - IDLE);
      const moving = Math.abs(brakeTo - brakeAt) + Math.abs(powerTo - powerAt) > 0.0004;
      brakeAt += (brakeTo - brakeAt) * k;
      powerAt += (powerTo - powerAt) * k;
      brake.to(brakeAt); traction.to(powerAt);
      return moving;
    },
  };
};
