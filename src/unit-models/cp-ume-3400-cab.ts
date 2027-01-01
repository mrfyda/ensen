// CAB MODEL — CP UME 3400, the driving position in 3D.
//
// MEASURED off one photograph of the whole desk (Wikimedia Commons, "CP3400Cab", by
// Frizkedblizz). Its camera was solved from the desk's facets together: plates as
// rectangles, dials and buttons as circles, key grids as square, the display as a 10.4-inch
// one for scale, and the desktop's back edge as wide as the dimensioned drawing's plan has
// it. What was not used then comes out right: the gauges at 81 mm, the lever
// upright at its scale's nought, the desktop 0.79 m above the drawing's cab floor, and the
// windscreen's lower corner within 1 cm of where the exterior's photos put it. From the
// photographer's place flat fittings fall within 1 mm of the photo, median, and 6 mm at
// worst; raised ones within 7 mm. The eye is where a Driver's is in a photo of a passing Unit.
//
// ESTIMATED: the shapes of levers and switches; the desk's two ends, which the photo cuts
// off, and with them the right edge of the ground-to-train radio; what is above the
// windscreen, and everything behind the photographer. Legends the photo does not show
// clearly are blank, and so the lamp panel's lamps never light. The radio,
// the speedometer's figures and the upright screen stay dark: the simulator does not
// model what they show. A bunch of keys in the photo is left out, and the lowered blind is
// rolled up.
//
// Built in the desk's own metres: x right from the centre line, z towards the Driver from
// the desktop's back edge, y up from it.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-ume-3400.ts";
import { angleOf, cabKit, grainMap, painted, printed, SANS, say, tile, wearMap } from "./cab-kit.ts";
import { displaysOn } from "./convel-displays.ts";
import { fillText } from "./lettering.ts";
import { cpMark, surface } from "./shapes.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Paint, Vec } from "./cab-kit.ts";

type Pair = [number, number];
const EYE: Vec = [0, 0.485, 0.73];
/** The desk's origin on the Unit: metres behind the coupler, above the rail, right of centre. */
const DESK = { behind: 0.99, up: 2.127, right: 0 };
const deg = THREE.MathUtils.degToRad;

/** A flat part of the desk as solved: turn about the upright, lean back from it, roll in its own plane, and its origin. */
interface Facet { turn: number; lean: number; roll: number; foot: Vec }
const FACETS = {
  middle: { turn: 0, lean: 34.9, roll: 0, foot: [0, 0.0428, -0.0862] },
  left: { turn: -39.3, lean: 35.4, roll: 5.2, foot: [-0.3507, 0.0601, -0.0318] },
  right: { turn: 38.5, lean: 36.9, roll: -6.3, foot: [0.3536, 0.0618, -0.0323] },
  top: { turn: 0.7, lean: 82.34, roll: 0, foot: [0, 0, 0] },
  leftStrip: { turn: -40.8, lean: 64.4, roll: 14.6, foot: [-0.3099, 0.0006, -0.0069] },
  rightStrip: { turn: 47.1, lean: 64.3, roll: -15.55, foot: [0.3098, -0.0003, 0.0073] },
  tray: { turn: 1.15, lean: 63.5, roll: -0.2, foot: [0, 0, 0] },
} satisfies Record<string, Facet>;
type Name = keyof typeof FACETS;

function axes({ turn, lean, roll }: Facet): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const [a, l, r] = [deg(turn), deg(lean), deg(roll)], u = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
  const v = new THREE.Vector3(Math.sin(a) * Math.sin(l), Math.cos(l), -Math.cos(a) * Math.sin(l)), out = u.clone().cross(v);
  return [u.clone().multiplyScalar(Math.cos(r)).addScaledVector(v, Math.sin(r)), v.clone().multiplyScalar(Math.cos(r)).addScaledVector(u, -Math.sin(r)), out];
}
/** Where a point on a facet is on the desk, `h` metres proud of it. */
function on(name: Name, x: number, y: number, h = 0): Vec {
  const [u, v, n] = axes(FACETS[name]);
  return new THREE.Vector3(...FACETS[name].foot).addScaledVector(u, x).addScaledVector(v, y).addScaledVector(n, h).toArray();
}

// ── Dial faces ───────────────────────────────────────────────────────────
const plain = { minor: 1, text: String, extra: () => {} };
const SPEED: DialFace = { ...plain, from: 0, to: 180, start: 148, sweep: 243, major: 10, minor: 5, numeral: 20, size: 0.17, at: 0.63 };
const AIR: DialFace = { ...plain, from: 0, to: 12, start: 132, sweep: 276, major: 1, minor: 0.2, numeral: 1, size: 0.17, at: 0.62 };
const INK = "#e8e9e4";
const onDial = (draw: Paint): Paint => (c) => {
  const S = c.canvas.width;
  c.fillStyle = "#101213";
  c.fillRect(0, 0, S, S);
  c.setTransform(S / 2, 0, 0, S / 2, S / 2, S / 2);
  c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = c.strokeStyle = INK;
  draw(c);
};
const scale = (c: CanvasRenderingContext2D, f: DialFace, r: number, long: number, short: number, w: number) => {
  for (let i = 0; i <= Math.round((f.to - f.from) / f.minor); i++) {
    const v = f.from + i * f.minor, a = angleOf(f, v), big = Math.abs(v / f.major - Math.round(v / f.major)) < 1e-6;
    c.lineWidth = big ? w : w * 0.55;
    c.beginPath(); c.moveTo(Math.cos(a) * (r - (big ? long : short)), Math.sin(a) * (r - (big ? long : short))); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); c.stroke();
    if (big && v % f.numeral === 0 && (v || f !== SPEED)) say(c, f.text(v), Math.cos(a) * f.at, Math.sin(a) * f.at + 0.01, f.size, 700);
  }
};
const paintSpeed = onDial((c) => {
  scale(c, SPEED, 0.95, 0.17, 0.09, 0.034);
  say(c, "km/h", 0, 0.48, 0.13, 600, SANS);
  c.fillStyle = "#2a1016";                               // the window for figures, dark
  c.fillRect(-0.23, 0.63, 0.46, 0.26);
});
const paintAir = onDial((c) => { scale(c, AIR, 0.97, 0.2, 0.12, 0.034); say(c, "bar", 0.05, 0.45, 0.15, 600, SANS); });

/** The lamp panel's twenty-one filters, by row, as photographed. */
const FILTERS = [
  "#c8202a", "#c8202a", "#e08a1a", "#c8202a", "#c8202a", "#d8362a", "#c8202a", "#c8202a", "#e6a01c", "#c8202a", "#e08a1a", "#12805a",
  "#c8202a", "#1c6fd0", "#16a05c", "#ecb01a", "#c8202a", "#0c6048", "#0c6048", "#0c6048", "#0c6048",
];

export default (_: TrainProfile): CabModel => {
  const read = createInstruments();
  const cab = new THREE.Group(), root = new THREE.Group();
  root.position.set(-EYE[0], -EYE[1], -EYE[2]);
  cab.add(root);

  const grain = grainMap(), wear = wearMap();
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const moulded = (color: number, roughness: number) => standard(color, roughness, 0, {
    bumpMap: tile(grain, 7), bumpScale: 0.1, roughnessMap: tile(wear, 1.7), side: THREE.DoubleSide,
  });
  const own = (color: THREE.ColorRepresentation, glow: number, roughness = 0.45) => standard(color, roughness, 0, { emissive: color, emissiveIntensity: glow });
  const M = {
    blue: standard(0x302f70, 0.34, 0, { roughnessMap: tile(wear, 1.3), side: THREE.DoubleSide }),
    deep: standard(0x15143f, 0.5, 0, { roughnessMap: tile(wear, 1.3), side: THREE.DoubleSide }),
    panel: moulded(0x7d888b, 0.6),
    shade: moulded(0x5b6366, 0.6),
    plate: moulded(0x6c7476, 0.55),
    under: moulded(0x2f3337, 0.8),
    wall: moulded(0xa9aca8, 0.65),
    trim: moulded(0x80827e, 0.55),
    ceiling: moulded(0xb9bab4, 0.8),
    blind: moulded(0x6a625a, 0.9),
    black: standard(0x0d0e10, 0.42, 0, { side: THREE.DoubleSide }),
    flat: standard(0x1b1e20, 0.62),
    rubber: standard(0x08090a, 0.92, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x060608, 0.12, 0.1, { roughnessMap: tile(wear, 9) }),
    satin: standard(0x0b0b0c, 0.34, 0.15),
    face: standard(0x0b0d0e, 0.5, 0, { roughnessMap: tile(wear, 4) }),
    steel: standard(0xb4b5b2, 0.4, 0.6, { roughnessMap: tile(wear, 2.3) }),
    dull: standard(0x7f7a6a, 0.55, 0.45, { roughnessMap: tile(wear, 5) }),
    brass: standard(0xb9a884, 0.38, 0.6),
    cream: standard(0xd6cfbd, 0.5, 0, { roughnessMap: tile(wear, 4) }),
    radio: standard(0x33444a, 0.5, 0, { roughnessMap: tile(wear, 4) }),
    keyplate: standard(0x475a60, 0.5),
    convel: standard(0x6c8389, 0.5, 0, { roughnessMap: tile(wear, 4) }),
    lcd: standard(0x59662f, 0.28),
    white: own(0xeeeeea, 0.2, 0.5),
    yellow: own(0xe3a81c, 0.25, 0.5),
    pink: own(0xc8304a, 0.25, 0.5),
    red: own(0xb31f24, 0.2, 0.5),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, bar, rod, turned, slab, screw, display, card } = cabKit(root, M, { deskY: 0 });
  const pts2 = (pts: Pair[]) => pts.map(([a, b]) => new THREE.Vector2(a, b));
  /** An outline with its corners turned on a radius. */
  const outline = (pts: Pair[], r: number) => turned(pts.map(([x, y]): Pair => [x, -y]), r);

  /** A facet's own frame: x along it, y up its slope, z out of it. */
  const frame = (name: Name) => {
    const g = new THREE.Group();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(...axes(FACETS[name])));
    g.position.set(...FACETS[name].foot);
    root.add(g);
    return g;
  };
  /** A sheet lying on a facet, `h` thick. */
  const sheet = (parent: THREE.Object3D, pts: Pair[], m: THREE.Material, r = 0.002, h = 0.0015, base = 0) =>
    mesh(new THREE.ExtrudeGeometry(outline(pts, r), { depth: h, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2 }), m, [0, 0, base], parent);
  const rect = (x: number, y: number, w: number, h: number): Pair[] => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
  /** Print over an area: the paint works in millimetres from its middle, y down. */
  const print = (parent: THREE.Object3D, x: number, y: number, w: number, h: number, z: number, paint: Paint, glow = 0.12, perMm = 8) =>
    mesh(plate(w, h), printed(painted(Math.round(w * 1000 * perMm), Math.round(h * 1000 * perMm), (c) => {
      c.setTransform(perMm, 0, 0, perMm, c.canvas.width / 2, c.canvas.height / 2);
      c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = c.strokeStyle = INK;
      paint(c);
    }), glow, true), [x, y, z], parent);
  const lines = (c: CanvasRenderingContext2D, text: string[], size: number, x = 0, y = 0, max?: number) => {
    text.forEach((t, i) => fillText(c, `600 ${size}px ${SANS}`, t, x, y + (i - (text.length - 1) / 2) * size * 1.12, max));
  };
  /** An engraved label; with no text, one the photo does not show clearly. */
  const plaque = (parent: THREE.Object3D, x: number, y: number, w: number, h: number, text: string[] = [], turn = 0, bg = "#4d5355") => {
    const g = new THREE.Group();
    g.position.set(x, y, 0); g.rotation.z = turn;
    parent.add(g);
    mesh(block(w, h, 0.0016, 0.0004), standard(bg, 0.55), [0, 0, 0.0006], g);
    if (text.length) print(g, 0, 0, w, h, 0.0016, (c) => lines(c, text, Math.min((h * 1000 * 0.8) / text.length, 4.2), 0, 0.1, w * 1000 * 0.94), 0.14, 14);
  };
  const blanks = (parent: THREE.Object3D, m: THREE.Material, list: [x: number, y: number, w: number, h: number][], z = 0.001, deep = 0.002) => {
    for (const [x, y, w, h] of list) mesh(block(w, h, deep, 0.0006), m, [x, y, z], parent);
  };
  const keys = (parent: THREE.Object3D, list: [x: number, y: number, m: THREE.Material, legend?: string | Paint][], w: number, h: number, z: number, ink = "#2a2414") => {
    for (const [x, y, m, legend] of list) {
      mesh(block(w, h, 0.003, 0.0016), m, [x, y, z], parent);
      if (legend) print(parent, x, y, w, h, z + 0.0016, (c) => {
        c.fillStyle = c.strokeStyle = ink; c.lineWidth = 0.6;
        if (typeof legend !== "string") return legend(c);
        const words = legend.split(" ");
        lines(c, words, words.length > 1 || legend.length > 3 ? 3.2 : legend.length > 1 ? 4.6 : 7.5, 0, 0.2, w * 1000 * 0.86);
      }, 0.05, 12);
    }
  };
  /** A round instrument let into a facet, its hands turning about the middle. */
  function round(parent: THREE.Object3D, x: number, y: number, r: number, face: number, paint: Paint, hands: { m: THREE.Material; from: number; to: number; w: number; tail?: number }[], bezel: THREE.Material = M.satin, hub: THREE.Material = M.black) {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    parent.add(g);
    const ring = pts2([[r, 0], [r, 0.004], [r * 0.97, 0.0075], [r * 0.9, 0.0085], [face + 0.0015, 0.006], [face, 0.0008]]);
    mesh(new THREE.LatheGeometry(ring, 96).rotateX(Math.PI / 2), bezel, [0, 0, 0], g);
    mesh(new THREE.CircleGeometry(face * 1.005, 72), printed(painted(1024, 1024, paint), 0.24), [0, 0, 0.0012], g);
    const turns = hands.map(({ m, from, to, w, tail = 0 }, i) => {
      const hand = new THREE.Group(), [a, b, h] = [from * face, to * face, w * face];
      hand.position.z = 0.0026 + i * 0.0007;
      mesh(new THREE.ShapeGeometry(new THREE.Shape(pts2([[a, -h], [b - h * 2, -h], [b, 0], [b - h * 2, h], [a, h]]))), m, [0, 0, 0], hand);
      if (tail) mesh(new THREE.ShapeGeometry(new THREE.Shape(pts2([[0, -h * 0.8], [-tail * face, -h * 3], [-tail * face, h * 3], [0, h * 0.8]]))), m, [0, 0, 0], hand);
      g.add(hand);
      return hand;
    });
    mesh(disc(face * 0.12, 0.002), hub, [0, 0, 0.0046], g);
    mesh(new THREE.CircleGeometry(face, 64), M.glass, [0, 0, 0.0066], g);
    return (angle: number, i = 0) => { turns[i].rotation.z = -angle; };
  }
  /** A lit push button in its broad white ring. */
  const button = (parent: THREE.Object3D, x: number, y: number, m: THREE.Material, r = 0.0183) => {
    mesh(new THREE.LatheGeometry(pts2([[r, 0], [r, 0.0014], [r * 0.93, 0.0034], [r * 0.66, 0.0036], [r * 0.62, 0.0016]]), 56).rotateX(Math.PI / 2), M.white, [x, y, 0], parent);
    mesh(disc(r * 0.62, 0.0026, r * 0.59), m, [x, y, 0.0016], parent);
  };
  /** A flip switch in its slot; `lean` tips it along the slot, `turn` turns the slot. */
  const flip = (parent: THREE.Object3D, x: number, y: number, lean: number, turn = 0, tall = 0.0275) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0); g.rotation.z = turn;
    parent.add(g);
    blanks(g, M.rubber, [[0, 0, 0.0155, 0.032]], 0.0014, 0.0012);
    mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.0115, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), M.satin, [0, 0, -0.0055], g);
    const arm = new THREE.Group();
    arm.position.z = -0.004; arm.rotation.x = -lean;
    g.add(arm);
    mesh(block(0.0105, 0.0085, tall, 0.0015), M.satin, [0, 0, tall / 2 + 0.004], arm);
    mesh(block(0.0155, 0.0125, 0.013, 0.002), M.satin, [0, 0, tall + 0.004], arm);
  };
  const badge = (parent: THREE.Object3D, x: number, y: number, w: number, h: number, z: number) => print(parent, x, y, w, h, z, (c) => {
    c.fillStyle = "#1f8f86"; c.fillRect(-w * 500, -h * 500, w * 1000, h * 1000);
    c.fillStyle = "#eef2ef"; fillText(c, `800 ${h * 1000 * 0.82}px ${SANS}`, "SIEMENS", 0, h * 60, w * 940);
  }, 0.16, 16);

  // ── The middle facet: lamps, speedometer, display ──────────────────────
  const middle = frame("middle");
  sheet(middle, [[-0.3406, 0.003], [0.3404, 0], [0.396, 0.272], [-0.396, 0.272]], M.shade, 0.014, 0.0005, -0.001);
  for (const [x, y] of [[-0.0369, 0.2469], [-0.0398, 0.015], [-0.3815, 0.2466], [-0.3305, 0.0154], [0.3302, 0.0114], [0.3873, 0.2452]]) screw(middle, x, y);

  sheet(middle, rect(-0.2577, 0.1238, 0.115, 0.198), M.face, 0.002, 0.0055);
  for (const [x, y] of [[-0.3095, 0.2175], [-0.206, 0.2175], [-0.31, 0.0305], [-0.206, 0.0305], [-0.3095, 0.124], [-0.206, 0.124]]) screw(middle, x, y, 0.006);
  badge(middle, -0.2568, 0.2163, 0.0435, 0.0095, 0.0066);
  FILTERS.forEach((colour, i) => {
    const x = -0.288 + (i % 3) * 0.03, y = 0.1967 - Math.floor(i / 3) * 0.0239;
    mesh(block(0.028, 0.0222, 0.002, 0.0006), M.rubber, [x, y, 0.0066], middle);
    mesh(block(0.0238, 0.0172, 0.0028, 0.0012), own(colour, 0.22, 0.32), [x, y, 0.0074], middle);
  });
  for (const x of [-0.303, -0.273, -0.243, -0.213]) blanks(middle, M.flat, [[x, 0.125, 0.0014, 0.168]], 0.0068, 0.003);

  sheet(middle, rect(-0.0975, 0.1296, 0.183, 0.2088), M.face, 0.0015, 0.0045);
  for (const [x, y] of [[-0.1803, 0.2244], [-0.021, 0.2244], [-0.0211, 0.0377], [-0.181, 0.0354]]) screw(middle, x, y, 0.005);
  const speedo = (() => {
    const g = new THREE.Group();
    g.position.z = 0.005;
    middle.add(g);
    return round(g, -0.0985, 0.1572, 0.0661, 0.0535, paintSpeed, [{ m: M.yellow, from: 0.2, to: 0.8, w: 0.045 }], M.gloss, M.flat);
  })();
  sheet(middle, rect(-0.0986, 0.0603, 0.0945, 0.0428), M.flat, 0.001, 0.0015, 0.005);
  for (const [x, y] of [[-0.142, 0.0772], [-0.0555, 0.0772], [-0.0555, 0.0438], [-0.142, 0.0438], [-0.1222, 0.076], [-0.0763, 0.076]]) screw(middle, x, y, 0.0068);
  for (const x of [-0.1118, -0.0875]) {
    // Two USB sockets, added since the train was new.
    mesh(block(0.0145, 0.0072, 0.002, 0.0008), M.steel, [x, 0.0527, 0.0068], middle);
    mesh(block(0.0122, 0.0048, 0.002, 0.0004), M.rubber, [x, 0.0527, 0.0074], middle);
  }

  sheet(middle, rect(0.163, 0.1303, 0.333, 0.2425), M.face, 0.004, 0.0075);
  const page = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setScalar(0.85),
    map: painted(1408, 1056, (c) => {
      // The identification page as photographed, less one Service's number and the clock.
      const W = 1408, line = (y: number) => { c.fillStyle = "#2c5a60"; c.fillRect(0, y, W, 3); };
      c.fillStyle = "#0b1012"; c.fillRect(0, 0, W, 1056);
      c.textBaseline = "middle"; c.fillStyle = "#cfd6d4";
      const put = (t: string, x: number, y: number, size = 32, colour = "#d8dedb", weight = 500) => { c.fillStyle = colour; fillText(c, `${weight} ${size}px ${SANS}`, t, x, y); };
      line(8); line(74); c.fillRect(962, 8, 3, 66);
      put("Comboio nº", 12, 42); put("Identificação", 330, 42); put("SIEMENS", 1150, 106, 34, "#29c4bb", 800);
      ["Nº do Maquinista", "Nº do Comboio", "Nº do Revisor"].forEach((t, i) => {
        const y = 148 + i * 268;
        put(t, 230, y - 20); put("actual", 22, y + 62, 30); put("novo", 22, y + 152, 30);
        for (let k = 0; k < 6; k++) for (const [row, bg, ink] of [[0, "#0b0d0e", "#f3f4ef"], [1, "#eeeee4", "#33383a"]] as const) {
          const x = 214 + k * 50;
          c.fillStyle = "#e9e9e0"; c.fillRect(x, y + 14 + row * 90, 50, 90);
          c.fillStyle = bg; c.fillRect(x + 4, y + 18 + row * 90, 42, 82);
          put("0", x + 11, y + 60 + row * 90, 56, ink, row ? 400 : 800);
        }
      });
      c.fillStyle = "#e6e5d2"; c.fillRect(1140, 176, 222, 118);
      ["Cancelar /", "Ecran base", "Tecla \"C\""].forEach((t, i) => put(t, 1176, 202 + i * 33, 28, "#8b8a74"));
      // Two yellow tabs that cannot be read, and the ten keys' row.
      line(900); put("Disjuntor Principal AC", 1010, 926, 32, "#2ec7bd", 600);
      c.fillStyle = "#eab02c"; c.fillRect(4, 906, 142, 46); c.fillRect(564, 906, 142, 46);
      c.fillStyle = "#e9e8d6"; c.fillRect(0, 960, W, 84);
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].forEach((t, i) => put(t, 64 + i * 140, 1004, 32, "#a5a48c"));
    }),
  });
  mesh(plate(0.2112, 0.1584), page, [0.1608, 0.1306, 0.0084], middle);
  // The page's one live figure.
  const pageSpeed = display(middle, [0.2395, 0.2036, 0.0086], 0.0465, 0.0086, 310, 0.85, (c, text) => {
    c.fillStyle = "#0b1012"; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.fillStyle = "#d8dedb"; c.textBaseline = "middle"; fillText(c, `500 32px ${SANS}`, text, 12, 30);
  });
  badge(middle, 0.0343, 0.2216, 0.041, 0.0105, 0.0084);
  print(middle, 0.163, 0.1303, 0.333, 0.2425, 0.0083, (c) => {
    const X = (x: number) => (x - 0.163) * 1000, Y = (y: number) => (0.1303 - y) * 1000;
    c.lineWidth = 1.5;
    const ring = (x: number, y: number, t = "", s = 7.5) => { c.beginPath(); c.arc(X(x), Y(y), 7.4, 0, 7); c.stroke(); fillText(c, `700 ${s}px ${SANS}`, t, X(x), Y(y) + 0.4); };
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].forEach((t, i) => ring(0.0632 + i * 0.02156, 0.0352, t));
    ring(0.2877, 0.1841, "C", 6.5); ring(0.2876, 0.0771, "E", 6.5);
    c.strokeStyle = c.fillStyle = "#b9bcb8";
    ring(0.214, 0.2273, "V>0", 5); ring(0.2355, 0.2272, "V=0", 5);
    for (const x of [0.0646, 0.0858, 0.1071, 0.1283, 0.15, 0.2576]) ring(x, 0.2277);
    c.lineWidth = 0.9;
    c.beginPath(); c.arc(X(0.0646), Y(0.2279), 2, 0, 7); c.stroke();
    c.beginPath(); c.arc(X(0.0858), Y(0.2278), 2.6, 0, 7); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; c.moveTo(X(0.0858) + Math.cos(a) * 3.4, Y(0.2278) + Math.sin(a) * 3.4); c.lineTo(X(0.0858) + Math.cos(a) * 4.8, Y(0.2278) + Math.sin(a) * 4.8); } c.stroke();
    c.beginPath(); c.arc(X(0.1071), Y(0.2277), 4.4, -Math.PI / 2, Math.PI / 2); c.fill(); c.beginPath(); c.arc(X(0.1071), Y(0.2277), 4.4, 0, 7); c.stroke();
    c.beginPath(); c.ellipse(X(0.1283), Y(0.2276), 5, 2.2, 0, 0, 7); c.fill();
    c.fillRect(X(0.15) - 0.9, Y(0.2275) - 1.6, 1.8, 5); c.beginPath(); c.arc(X(0.15), Y(0.2275) - 3.6, 1.2, 0, 7); c.fill();
    c.strokeRect(X(0.2576) - 2.4, Y(0.2275) - 3.6, 4.8, 7.2);
    c.lineWidth = 1.5; c.beginPath(); c.roundRect(X(0.1818) - 19, Y(0.2274) - 7.6, 38, 15.2, 7.6); c.stroke();
    c.lineWidth = 0.9; c.strokeRect(X(0.1818) - 12, Y(0.2274) - 5, 10.4, 10); c.strokeRect(X(0.1818) + 1.6, Y(0.2274) - 5, 10.4, 10); c.fillRect(X(0.1818) - 1.6, Y(0.2274) - 5, 3.2, 10);
    c.strokeStyle = c.fillStyle = INK;
    for (const [y, turn] of [[0.152, 0], [0.1098, 1]]) {
      // A waisted key with an arrow at each end.
      c.save(); c.translate(X(0.2882), Y(y)); c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(-7.2, -10); c.bezierCurveTo(-7.2, -20.5, 7.2, -20.5, 7.2, -10); c.bezierCurveTo(7.2, -4, 5.2, -4, 5.2, 0); c.bezierCurveTo(5.2, 4, 7.2, 4, 7.2, 10); c.bezierCurveTo(7.2, 20.5, -7.2, 20.5, -7.2, 10); c.bezierCurveTo(-7.2, 4, -5.2, 4, -5.2, 0); c.bezierCurveTo(-5.2, -4, -7.2, -4, -7.2, -10); c.stroke();
      for (const s of [-1, 1]) { c.save(); c.translate(0, s * 11); if (turn) c.rotate(s * Math.PI / 2); else if (s < 0) c.rotate(Math.PI); c.lineWidth = 1.1; c.beginPath(); c.moveTo(-3.6, 0); c.lineTo(3.4, 0); c.moveTo(1, -2.4); c.lineTo(3.6, 0); c.lineTo(1, 2.4); c.stroke(); c.restore(); }
      c.restore();
    }
  }, 0.2, 7);
  for (const [x, y] of [[0.0036, 0.0401], [0.3215, 0.0374]]) screw(middle, x, y, 0.0078);

  // ── The left facet: radio, brake gauges ────────────────────────────────
  const left = frame("left");
  sheet(left, [[0, 0], [0.0635, 0.262], [-0.46, 0.272], [-0.5, 0]], M.panel, 0.014, 0.0005, -0.001);
  const airHand = (m: THREE.Material) => ({ m, from: 0, to: 0.86, w: 0.03, tail: 0.3 });
  const cylinders = round(left, -0.0246, 0.181, 0.0405, 0.0335, paintAir, [airHand(M.white)], M.gloss, M.white);
  const supply = round(left, -0.0328, 0.0739, 0.0405, 0.0335, paintAir, [airHand(M.white), airHand(M.red)], M.gloss, M.red);
  plaque(left, -0.028, 0.1302, 0.0475, 0.0095, ["CILINDROS DE FREIO"], 0, "#767c78");
  plaque(left, -0.0328, 0.0195, 0.0475, 0.0115, ["CONDUTA GERAL", "CONDUTA PRINCIPAL"], 0, "#767c78");
  for (const [x, y] of [[0.0442, 0.2356], [-0.0034, 0.0174]]) screw(left, x, y);

  sheet(left, rect(-0.198, 0.1097, 0.225, 0.185), M.black, 0.002, 0.0075);
  sheet(left, rect(-0.1965, 0.1115, 0.193, 0.156), M.radio, 0.006, 0.0012, 0.0078);
  sheet(left, rect(-0.196, 0.1465, 0.16, 0.0455), M.keyplate, 0.004, 0.0008, 0.0092);
  sheet(left, [[-0.273, 0.0445], [-0.111, 0.0445], [-0.111, 0.1185], [-0.273, 0.1185]], M.keyplate, 0.006, 0.0008, 0.0092);
  sheet(left, rect(-0.1953, 0.1475, 0.1148, 0.039), M.lcd, 0.001, 0.0006, 0.0102);
  print(left, -0.265, 0.1797, 0.034, 0.008, 0.0106, (c) => { c.fillStyle = "#aebcbd"; fillText(c, `600 5.6px ${SANS}`, "FOCON", 0, 0.3); }, 0.05);
  for (const [x, y] of [[-0.0912, 0.1961], [-0.0901, 0.0241], [-0.2999, 0.0229], [-0.303, 0.1955]]) screw(left, x, y, 0.0085);
  {
    const rows = [0.1086, 0.092, 0.0752, 0.0584], z = 0.0108, dark = M.black;
    const figures = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "↑", "0", "↓"];
    keys(left, figures.map((t, i): [number, number, THREE.Material, string] => [-0.2259 + (i % 3) * 0.0143, rows[Math.floor(i / 3)], dark, t]), 0.0122, 0.0118, z, INK);
    // Of the second column nothing can be read.
    keys(left, [...rows.map((y, i): [number, number, THREE.Material, string] => [-0.1713, y, dark, `F${i + 1}`]), [-0.1519, 0.1083, dark], [-0.1519, 0.0917, dark], [-0.1517, 0.075, dark], [-0.132, 0.1081, dark, "VOLTAR ATRÁS"], [-0.1318, 0.0918, dark, "APAGAR"], [-0.1313, 0.075, dark]], 0.0178, 0.0122, z, INK);
    keys(left, [[-0.1417, 0.0588, dark, "OK"]], 0.0385, 0.0122, z, INK);
    keys(left, [[-0.2577, 0.0578, dark, "FALE"]], 0.0165, 0.0122, z, INK);
  }
  // The end of the facet carries another black panel, all but its edge outside the photo.
  sheet(left, [[-0.36, 0.012], [-0.36, 0.17], [-0.45, 0.17], [-0.46, 0.012]], M.flat, 0.002, 0.004);
  {
    // The microphone on its bent neck.
    mesh(new THREE.SphereGeometry(0.0215, 36, 18, 0, 7, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.7), M.gloss, [-0.259, 0.0947, 0.0095], left);
    const neck = new THREE.CatmullRomCurve3(([[-0.252, 0.099, 0.018], [-0.268, 0.109, 0.034], [-0.289, 0.1255, 0.044], [-0.2985, 0.152, 0.048], [-0.3012, 0.183, 0.049], [-0.2965, 0.2105, 0.05], [-0.2862, 0.2285, 0.05]] as Vec[]).map(v));
    mesh(new THREE.TubeGeometry(neck, 50, 0.0042, 12), M.satin, [0, 0, 0], left);
    const head = new THREE.Group();
    head.position.set(-0.2862, 0.2285, 0.05); head.scale.y = 0.8;
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), neck.getTangent(1));
    left.add(head);
    mesh(new THREE.LatheGeometry(pts2([[0.0045, 0], [0.0075, 0.004], [0.0082, 0.018], [0.0105, 0.021], [0.0112, 0.024], [0.0112, 0.045], [0.0095, 0.049], [0, 0.0495]]), 36), M.steel, [0, 0, 0], head);
    mesh(new THREE.TorusGeometry(0.0113, 0.0008, 8, 36).rotateX(Math.PI / 2), M.dull, [0, 0.0335, 0], head);
  }

  // ── The right facet: an upright screen and the ground-to-train radio ──
  const right = frame("right");
  sheet(right, [[0, 0], [0.5, 0], [0.46, 0.272], [-0.0605, 0.262]], M.panel, 0.014, 0.0005, -0.001);
  sheet(right, rect(0.1105, 0.1128, 0.167, 0.2195), M.black, 0.002, 0.0115);
  sheet(right, rect(0.1083, 0.1138, 0.1178, 0.156), M.gloss, 0.006, 0.0008, 0.012);
  mesh(plate(0.0952, 0.133), standard(0x35434b, 0.3, 0, { roughnessMap: tile(wear, 8) }), [0.1073, 0.1136, 0.0138], right);
  sheet(right, rect(0.1064, 0.0183, 0.12, 0.0165), M.flat, 0.002, 0.0008, 0.012);
  for (const x of [0.0714, 0.1048, 0.1387]) mesh(disc(0.0073, 0.003, 0.0068), M.white, [x, 0.0182, 0.0142], right);
  for (const x of [0.0522, 0.158]) mesh(disc(0.0024, 0.0016), M.rubber, [x, 0.0183, 0.0136], right);
  for (const [x, y] of [[0.0313, 0.2153], [0.1815, 0.2164], [0.1806, 0.0088], [0.0315, 0.012]]) screw(right, x, y, 0.0125);

  sheet(right, [[0.218, 0.0095], [0.433, 0.0095], [0.433, 0.2115], [0.218, 0.2115]], M.black, 0.002, 0.0025);
  sheet(right, [[0.2252, 0.018], [0.4262, 0.018], [0.4262, 0.204], [0.2252, 0.204]], M.convel, 0.001, 0.002, 0.0025);
  print(right, 0.3257, 0.111, 0.201, 0.186, 0.0057, (c) => {
    const X = (x: number) => (x - 0.3257) * 1000, Y = (y: number) => (0.111 - y) * 1000;
    c.strokeStyle = c.fillStyle = "#1a2226"; c.lineWidth = 0.7;
    const box = (x0: number, y0: number, x1: number, y1: number) => { c.beginPath(); c.roundRect(X(x0), Y(y1), (x1 - x0) * 1000, (y1 - y0) * 1000, 3); c.stroke(); };
    box(0.2448, 0.1596, 0.4205, 0.199); box(0.2448, 0.0232, 0.4205, 0.1204);
    c.beginPath(); c.roundRect(X(0.3188) - 5.6, Y(0.0967) - 5.6, 11.2, 11.2, 1.6); c.stroke();
    c.beginPath(); c.arc(X(0.3188), Y(0.0967), 2.2, 0, 7); c.fill();
    // The dark ground under the brake keys.
    c.beginPath(); for (const [x, y] of [[0.2523, 0.0862], [0.3095, 0.0862], [0.3095, 0.0492], [0.2902, 0.0492], [0.2902, 0.0302], [0.2523, 0.0302]]) c.lineTo(X(x), Y(y)); c.fill();
    fillText(c, `600 4px ${SANS}`, "ALARME", X(0.2615), Y(0.1637));
    c.textAlign = "left"; fillText(c, `700 9px ${SANS}`, "BG 550 C", X(0.3478), Y(0.1305), 44);
  }, 0.02);
  mesh(plate(0.024, 0.015), new THREE.MeshStandardMaterial({ map: painted(256, 160, (c) => { c.scale(256, 256); cpMark(c, 0.5, 0.31, 0.9); }), color: 0x101418, transparent: true, roughness: 0.6 }), [0.3745, 0.1452, 0.0059], right);
  mesh(block(0.027, 0.0245, 0.014, 0.0015), M.black, [0.2602, 0.1807, 0.0115], right);
  for (let i = 0; i < 6; i++) mesh(block(0.0018, 0.014, 0.001, 0.0003), standard(0x4a1218, 0.5), [0.251 + i * 0.0037, 0.1802, 0.0188], right);
  mesh(plate(0.0647, 0.0203), own(0x0d4346, 0.35, 0.2), [0.2991, 0.1367, 0.0056], right);
  for (let i = 0; i < 8; i++) mesh(block(0.0062, 0.0024, 0.0012, 0.0004), M.black, [0.3437, 0.1917 - i * 0.004, 0.0058], right);
  for (let i = 0; i < 12; i++) mesh(block(0.0082, 0.0058, 0.0014, 0.0025), i ? M.white : M.yellow, [0.2678 + i * 0.01143, 0.1137, 0.0058], right);
  {
    const arrow = (up: number): Paint => (c) => { c.beginPath(); c.moveTo(0, -3 * up); c.lineTo(3.2, 2.2 * up); c.lineTo(-3.2, 2.2 * up); c.fill(); };
    const Yk = M.yellow, digits: Record<string, string> = { "1,0": "2", "2,0": "3", "0,1": "4" };          // the others are worn away
    keys(right, [
      [0.3119, 0.1876, own(0x2fae62, 0.3)], [0.2925, 0.1672, Yk, "REV"], [0.3114, 0.1674, Yk, "REV REG"], [0.3305, 0.1675, Yk, "FIM"], [0.3575, 0.1875, Yk, arrow(1)], [0.3573, 0.1676, Yk, arrow(-1)],
      [0.2627, 0.0971, Yk], [0.319, 0.0769, Yk], [0.3188, 0.0575, Yk],
      ...[0.2624, 0.2812, 0.3001].flatMap((x): [number, number, THREE.Material][] => [[x, 0.0777, M.pink], [x, 0.0579, Yk]]),
      ...[0.2617, 0.2808, 0.2996, 0.3187].map((x): [number, number, THREE.Material] => [x, 0.0386, Yk]),
      ...Array.from({ length: 12 }, (_, i): [number, number, THREE.Material, string] => [0.3483 + (i % 3) * 0.0192, 0.0965 - Math.floor(i / 3) * 0.0197, Yk, digits[`${i % 3},${Math.floor(i / 3)}`] ?? ""]),
    ], 0.0143, 0.0142, 0.0062);
  }
  for (const [x, y] of [[0.277, 0.197], [0.2275, 0.1235], [0.2325, 0.0215], [0.352, 0.0215]]) screw(right, x, y, 0.005);

  // ── Strips of switches, sloping up from the desktop to the facets ──────
  const leftStrip = frame("leftStrip"), rightStrip = frame("rightStrip"), tray = frame("tray");
  sheet(leftStrip, [[0.031, 0.0737], [0.001, 0], [-0.3622, -0.0182], [-0.427, 0.088], [-0.413, 0.1035], [-0.3621, 0.0943]], M.plate, 0.006, 0.0012, -0.0018);
  sheet(rightStrip, [[-0.0465, 0.0651], [-0.004, 0], [0.3585, 0], [0.4291, 0.1081], [0.4154, 0.1268]], M.plate, 0.006, 0.0012, -0.0018);
  sheet(tray, [[-0.349, 0.068], [-0.31, 0.0005], [0.31, 0.0005], [0.338, 0.0785]], M.plate, 0.003, 0.0012, -0.0018);
  /** Paint rubbed through to its cream primer, as photographed about these places. */
  const worn = (parent: THREE.Object3D, w: number, h: number, x: number, y: number, spots: [x: number, y: number, r: number][]) => { print(parent, x, y, w, h, 0.0004, (c) => {
    let s = 11;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    c.fillStyle = "#c4bf93";
    for (const [px, py, r] of spots) for (let i = 0; i < 40 + r * 9; i++) {
      // Run together in the middle, flecks towards the edge.
      const turn = rnd() * 7, far = rnd() ** 0.6 * 1.35, size = r * (far < 0.85 ? 0.22 : 0.05 * rnd() + 0.01);
      c.beginPath(); c.arc((px - x) * 1000 + Math.cos(turn) * far * r * 1.2, (y - py) * 1000 + Math.sin(turn) * far * r * 0.75, size, 0, 7); c.fill();
    }
  }, 0.02, 5).material.userData.paint = true; };
  worn(rightStrip, 0.26, 0.08, 0.1, 0.04, [[0.057, 0.03, 26], [0.004, 0.047, 5], [0.168, 0.044, 8], [0.166, 0.071, 7], [0.19, 0.0085, 11]]);
  worn(tray, 0.68, 0.075, 0, 0.0375, [[-0.317, 0.045, 7], [-0.312, 0.012, 5], [0.314, 0.071, 6]]);

  const wiper = (kind: number): Paint => (c) => {
    c.lineWidth = 0.8;
    c.beginPath(); c.arc(0, 5, 9, Math.PI * 1.22, Math.PI * 1.78); c.arc(0, 5, 4.6, Math.PI * 1.78, Math.PI * 1.22, true); c.closePath(); c.stroke();
    c.beginPath(); if (kind === 0) for (const x of [-2.4, 0, 2.4]) { c.moveTo(x, 0.6); c.lineTo(x, -2.6); } else { c.moveTo(0, 2.6); c.lineTo(kind === 1 ? 0 : 1.6, -2.4); } c.stroke();
  };
  sheet(leftStrip, rect(-0.2725, 0.0416, 0.1985, 0.0665), M.flat, 0.001, 0.0006);
  sheet(leftStrip, [[-0.1715, 0.0083], [-0.083, 0.0083], [-0.0775, 0.014], [-0.0775, 0.066], [-0.083, 0.072], [-0.1715, 0.0735]], M.flat, 0.001, 0.0006);
  for (const x of [-0.0942, -0.1452, -0.1977, -0.2497, -0.3034, -0.3559]) {
    flip(leftStrip, x, 0.0385, 0.12);
    print(leftStrip, x - 0.0155, 0.036, 0.006, 0.018, 0.0016, (c) => { lines(c, ["1"], 3.6, 0, -5); lines(c, ["0"], 3.6, 0, 5); }, 0.14, 12);
  }
  [[-0.0936, 2], [-0.1453, 1], [-0.1991, 0]].forEach(([x, kind]) => print(leftStrip, x, 0.0158, 0.022, 0.013, 0.0016, wiper(kind), 0.14, 12));
  for (const [x, text] of [[-0.25, ["TESTE DE", "LÂMPADAS"]], [-0.3024, ["ILUMINAÇÃO", "CABINA"]], [-0.3551, ["LIVRO", "HORÁRIO"]]] as const) print(leftStrip, x, 0.0158, 0.03, 0.009, 0.0016, (c) => lines(c, [...text], 3.5), 0.14, 14);
  button(leftStrip, -0.0411, 0.0403, own(0x12b0a0, 0.35, 0.3));
  // Its two labels, and the two other buttons', are not legible.
  plaque(leftStrip, -0.0416, 0.0652, 0.032, 0.0075); plaque(leftStrip, -0.0418, 0.0128, 0.034, 0.0095);
  for (const [x, y] of [[0.012, 0.063], [-0.0078, 0.0172], [-0.3543, -0.0059], [-0.1702, 0.0838]]) screw(leftStrip, x, y);

  {
    /** A square switch plate on the right strip, whose fittings run with its upper edge. */
    const TURN = 0.135, fitted = (x: number, y: number, w: number, h: number) => {
      const g = new THREE.Group();
      g.position.set(x, y, 0); g.rotation.z = TURN;
      rightStrip.add(g);
      sheet(g, rect(0, 0, w, h), M.flat, 0.001, 0.0008);
      return g;
    };
    const legend = (g: THREE.Object3D, y: number, text: string[]) => print(g, 0, y, 0.044, 0.011, 0.0016, (c) => lines(c, text, 3.7), 0.14, 14);
    const lock = fitted(0.1306, 0.0416, 0.0548, 0.0645);
    mesh(new THREE.LatheGeometry(pts2([[0.0165, 0], [0.0165, 0.002], [0.0135, 0.005], [0.0128, 0.0115], [0.011, 0.013], [0, 0.013]]), 40).rotateX(Math.PI / 2), M.brass, [-0.0005, 0.0085, 0.0008], lock);
    mesh(block(0.0018, 0.0095, 0.001, 0.0003), M.rubber, [-0.0005, 0.0085, 0.0142], lock);

    const reverser = fitted(0.197, 0.0472, 0.0563, 0.0645);
    mesh(disc(0.019, 0.006, 0.018), M.satin, [0, 0.005, 0.003], reverser);
    const grip = mesh(block(0.036, 0.0125, 0.017, 0.004), M.satin, [0, 0.005, 0.0125], reverser);
    grip.rotation.z = -0.5;
    mesh(block(0.0065, 0.0016, 0.0006, 0.0002), M.white, [0.0062, 0.0008, 0.0212], reverser).rotation.z = -0.5;
    legend(reverser, -0.0235, ["INVERSOR", "DE MARCHA"]);

    const breaker = fitted(0.2667, 0.0499, 0.0385, 0.063);
    blanks(breaker, M.rubber, [[0.001, 0.003, 0.0165, 0.0265]], 0.0012, 0.0012);
    mesh(block(0.0125, 0.011, 0.006, 0.001), M.dull, [0.001, -0.0045, 0.003], breaker);
    const stem = mesh(new THREE.CylinderGeometry(0.0036, 0.0046, 0.022, 14).rotateX(Math.PI / 2), M.satin, [0.001, 0.004, 0.012], breaker);
    stem.rotation.x = -0.15;
    mesh(new THREE.SphereGeometry(0.0098, 36, 24), M.gloss, [0.001, 0.0062, 0.0285], breaker);
    legend(breaker, -0.0245, ["DISJUNTOR", "PRINCIPAL"]);

    const mirrors = fitted(0.3345, 0.0606, 0.0425, 0.042);
    mesh(block(0.0425, 0.0425, 0.011, 0.002), M.satin, [0, 0, 0.0055], mirrors);
    blanks(mirrors, M.rubber, [[0, 0.0015, 0.031, 0.029]], 0.011, 0.0012);
    for (const s of [-1, 1]) blanks(mirrors, M.brass, [[s * 0.0205, 0, 0.0014, 0.038]], 0.0065, 0.0105);
    mesh(new THREE.LatheGeometry(pts2([[0.0036, 0], [0.0028, 0.008], [0.0042, 0.015], [0.0034, 0.018], [0, 0.0185]]), 24).rotateX(Math.PI / 2), M.steel, [0.0065, 0.001, 0.0115], mirrors);
    plaque(rightStrip, 0.3357, 0.0291, 0.0385, 0.011, ["ESPELHOS", "RETROVISORES"], TURN, "#1b1e20");
  }
  for (const [x, y] of [[-0.024, 0.0608], [0.0006, 0.0164], [0.3483, 0.0148], [0.4135, 0.1076]]) screw(rightStrip, x, y);

  {
    // The tray under the middle facet, below a black strip of pictograms too small to make out.
    const face = 0.012, y = 0.0365;
    mesh(block(0.602, 0.0445, face, 0.0012), M.cream, [0, 0.0345, face / 2], tray);
    mesh(block(0.612, 0.0105, 0.02, 0.002), M.black, [-0.002, 0.0615, 0.009], tray);
    blanks(tray, M.satin, [[-0.2808, y, 0.0145, 0.034], [-0.2404, 0.035, 0.036, 0.0235], [-0.131, 0.0356, 0.0385, 0.0236], [-0.0955, y, 0.0205, 0.033], [-0.0699, y, 0.0205, 0.033], [-0.0431, 0.035, 0.0175, 0.02], [0.0625, 0.038, 0.0185, 0.029], [0.1698, 0.0365, 0.177, 0.027]], face, 0.0016);
    for (const x of [-0.0955, -0.0699, 0.0625, -0.2808]) mesh(block(0.013, 0.013, 0.005, 0.002), M.black, [x, 0.031, face + 0.0022], tray).rotation.x = 0.2;
    for (const [x, m] of [[-0.0955, M.yellow], [-0.0699, M.keyplate], [0.0625, M.red]] as const) mesh(disc(0.0026, 0.0014), m, [x, 0.0468, face + 0.0012], tray);
    for (const [x, m] of [[-0.2061, M.red], [-0.1878, M.dull], [-0.1705, M.dull]] as const) { mesh(disc(0.0046, 0.0022), M.steel, [x, 0.0356, face + 0.0008], tray); mesh(new THREE.SphereGeometry(0.0032, 16, 12), m, [x, 0.0356, face + 0.0018], tray); }
    mesh(block(0.0118, 0.012, 0.004, 0.001), M.flat, [-0.0431, 0.035, face + 0.0016], tray);
    mesh(block(0.0168, 0.0175, 0.0065, 0.0015), own(0xb71c22, 0.18), [-0.0154, 0.0347, face + 0.003], tray);
    for (const x of [0.0098, 0.0358]) { mesh(disc(0.0128, 0.005, 0.012), M.satin, [x, 0.038, face + 0.0025], tray); mesh(disc(0.0066, 0.012, 0.0056), M.flat, [x, 0.038, face + 0.0105], tray); }
    for (let i = 0; i < 9; i++) mesh(new THREE.CylinderGeometry(0.0088, 0.0088, 0.0125, 24).rotateZ(Math.PI / 2), M.black, [0.0925 + i * 0.0193, 0.0365, face - 0.0035], tray);
    mesh(disc(0.0052, 0.0022), M.flat, [0.2754, 0.0383, face + 0.0008], tray);
    for (const [x, sy] of [[-0.331, 0.058], [-0.322, 0.013], [0.3225, 0.0665], [0.302, 0.0065]]) screw(tray, x, sy);
  }

  // ── Desktop: a blue moulding, sloping down to a trough along its front ──
  const slope = (z: number) => -z * Math.tan(deg(90 - FACETS.top.lean)), FRONT = 0.4;
  const top = frame("top");
  {
    const desk = outline([[-0.315, 0.012], [0.315, 0.012], [0.5, -0.298], [0.62, -0.315], [0.62, -0.372], [-0.64, -0.372], [-0.64, -0.315], [-0.53, -0.285]], 0.003);
    desk.holes.push(outline([[-0.412, -0.304], [0.372, -0.306], [0.396, -0.34], [-0.424, -0.336]], 0.007));
    mesh(new THREE.ExtrudeGeometry(desk, { depth: 0.014, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 3, bevelOffset: -0.002 }), M.blue, [0, 0, -0.016], top);
    mesh(plate(0.86, 0.06), M.deep, [-0.014, -0.32, -0.0155], top);
  }
  slab([[-0.66, 0.34], [0.64, 0.34], [0.64, FRONT], [-0.66, FRONT]], -0.0008, 0.062, 0.018, M.blue, slope, 0.02);
  sheet(top, [[0.1397, -0.1192], [0.1555, -0.0989], [0.228, -0.0989], [0.242, -0.1169], [0.244, -0.2403], [0.151, -0.2422], [0.1397, -0.229]], M.flat, 0.002, 0.0012);
  print(top, 0.192, -0.1705, 0.105, 0.144, 0.0022, (c) => {
    const X = (x: number) => (x - 0.192) * 1000, Y = (y: number) => (-0.1705 - y) * 1000;
    // Wide at either end and narrow about the middle: green pulls, yellow to red brakes.
    const reach = (y: number) => X(y > -0.16 ? 0.2262 + 0.0099 * ((y + 0.16) / 0.046) ** 1.6 : 0.2252 + 0.0112 * ((-0.16 - y) / 0.0687) ** 1.7);
    for (let i = 0; i < 23; i++) {
      const [a, b] = [-0.1141 - i * 0.005, -0.1141 - (i + 1) * 0.005];
      c.fillStyle = a > -0.123 ? "#27b36a" : a > -0.134 ? "#e8e02a" : a > -0.184 ? "#f0d489" : a > -0.206 ? "#f2a91f" : a > -0.217 ? "#ee7a45" : "#dc4a50";
      c.beginPath(); c.moveTo(X(0.2115), Y(a)); c.lineTo(reach(a), Y(a)); c.lineTo(reach(b), Y(b + 0.0007)); c.lineTo(X(0.2115), Y(b + 0.0007)); c.fill();
    }
    c.fillStyle = INK; c.textAlign = "right"; const font = `600 4.6px ${SANS}`;
    fillText(c, font, "Tracção", X(0.1745), Y(-0.137)); fillText(c, font, "0", X(0.1745), Y(-0.1605)); fillText(c, font, "Frenagem", X(0.1755), Y(-0.1995));
    fillText(c, `700 4.6px ${SANS}`, "EMERGÊNCIA", X(0.1768), Y(-0.2235), 32);
  }, 0.12, 10);
  blanks(top, M.rubber, [[0.1912, -0.1745, 0.0262, 0.1125]], 0.0014, 0.0016);
  for (const s of [-1, 1]) blanks(top, M.steel, [[0.1912 + s * 0.0128, -0.1745, 0.0011, 0.11]], 0.0026, 0.0016);

  // One lever pulls and brakes: away from the Driver to pull, towards them to brake.
  const PIVOT = 0.1, ZERO = -0.1585, lever = new THREE.Group();
  lever.position.set(0.1912, ZERO, -PIVOT);
  top.add(lever);
  /** Leans the stem so that it passes the desktop at `y`. */
  const leverTo = (y: number) => { lever.rotation.x = -Math.atan2(y - ZERO, PIVOT); };
  // A curved shutter closes the slot behind it.
  mesh(new THREE.CylinderGeometry(PIVOT + 0.001, PIVOT + 0.001, 0.0225, 48, 1, true, -0.62, 1.24).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), M.satin, [0, 0, 0], lever);
  mesh(new THREE.CylinderGeometry(0.0098, 0.0112, 0.058, 28).rotateX(Math.PI / 2), M.satin, [0.0043, 0, PIVOT + 0.026], lever);
  mesh(new THREE.CylinderGeometry(0.0142, 0.0132, 0.009, 32).rotateX(Math.PI / 2), M.black, [0.0043, 0, PIVOT + 0.0505], lever);
  mesh(new THREE.SphereGeometry(0.0212, 56, 40), M.gloss, [0.0045, 0, PIVOT + 0.07], lever);

  button(top, -0.2093, -0.0472, own(0xe0921a, 0.3, 0.3)); button(top, -0.3227, -0.1259, M.white);
  plaque(top, -0.2118, -0.0752, 0.031, 0.0095);
  {
    const g = new THREE.Group();
    g.position.set(-0.27, -0.0678, 0);
    top.add(g);
    sheet(g, rect(0, 0, 0.0455, 0.0645), M.flat, 0.001, 0.0012);
    flip(g, -0.0015, 0.0015, 0);
    print(g, 0, 0, 0.0455, 0.0645, 0.0022, (c) => {
      // Leaves apart to open, together to close.
      const leaf = (x: number, y: number) => { c.beginPath(); c.moveTo(x - 1.9, y); c.lineTo(x, y - 1.3); c.lineTo(x + 1.9, y); c.lineTo(x, y + 1.3); c.fill(); };
      leaf(12, -19); leaf(18, -19); leaf(12.4, 7); leaf(16.4, 7);
      lines(c, ["PORTAS"], 4.2, 0, 24);
    }, 0.14, 12);

    const s = new THREE.Group();
    s.position.set(-0.2115, -0.1352, 0);
    top.add(s);
    sheet(s, [[-0.0295, -0.0208], [0.0305, -0.0225], [0.0295, -0.003], [0.0135, 0.0215], [-0.0175, 0.0215], [-0.0295, 0.012]], M.flat, 0.001, 0.0012);
    flip(s, 0.002, 0.0018, 0.62, Math.PI / 2);
    print(s, 0, 0, 0.06, 0.044, 0.0022, (c) => { lines(c, ["E+D"], 4.4, 2, -15.4); lines(c, ["SELECTOR", "DE PORTAS"], 3.7, 0, 14.4); }, 0.14, 12);

    // Two more, on a plate worn to the metal; their legends cannot be read.
    sheet(top, [[-0.2645, -0.25], [-0.1807, -0.2508], [-0.1811, -0.1862], [-0.2514, -0.184]], M.dull, 0.001, 0.0012);
    for (const x of [-0.2425, -0.2005]) flip(top, x, -0.217, 0.03);
    print(top, -0.1862, -0.2155, 0.008, 0.032, 0.0022, (c) => { for (const y of [-11, -1.5, 8]) { c.beginPath(); c.arc(0, y, 1.6, 0, 7); c.fill(); } }, 0.14);
  }
  {
    // The clip plate for papers.
    mesh(block(0.098, 0.036, 0.0025, 0.0008), M.brass, [0.0025, -0.051, 0.0012], top);
    mesh(block(0.096, 0.0095, 0.0055, 0.0016), M.brass, [0.0025, -0.0385, 0.0045], top);
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[-0.024, -0.064, 0.0045], [-0.012, -0.0605, 0.0065], [0.0025, -0.058, 0.0075], [0.017, -0.0605, 0.0065], [0.029, -0.064, 0.0045]] as Vec[]).map(v)), 30, 0.0013, 8), M.steel, [0, 0, 0], top);
    for (const x of [-0.034, 0.038]) mesh(disc(0.0036, 0.003), M.steel, [x, -0.0525, 0.0035], top);
  }
  // The sheet slopes from the plate down to the desk.
  const leaf = new THREE.Group();
  leaf.position.set(0.0025, -0.1622, 0.0019); leaf.rotation.x = 0.0095;
  top.add(leaf);
  const paper = card([0.148, 0.21], { wide: 1280, high: 1816, clear: 75 }, [0, 0, 0], [0.0025, -0.03, -0.32], leaf);
  {
    // "Freio de recurso": the stand-by air brake's handle, lying over its slot.
    sheet(top, [[-0.361, -0.212], [-0.3435, -0.212], [-0.3435, -0.283], [-0.361, -0.283]], M.rubber, 0.0085, 0.0006);
    sheet(top, [[-0.3572, -0.217], [-0.3482, -0.217], [-0.3512, -0.277], [-0.3572, -0.277]], M.brass, 0.002, 0.0008, 0.0006);
    const knob = new THREE.Group(), from = new THREE.Vector3(-0.3545, -0.286, 0.01), to = new THREE.Vector3(-0.405, -0.2975, 0.028);
    knob.position.copy(from);
    knob.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    top.add(knob);
    mesh(new THREE.LatheGeometry(pts2([[0.0062, -0.004], [0.0068, 0.006], [0.0098, 0.012], [0.0165, 0.03], [0.0192, 0.044], [0.0178, 0.056], [0.0115, 0.0655], [0, 0.0685]]), 48), M.gloss, [0, 0, 0], knob);
    plaque(top, -0.3204, -0.2905, 0.037, 0.0085, ["FREIO DE", "RECURSO"], 0, "#4d5355");
  }
  screw(top, -0.3281, -0.2421, -0.0006);

  // ── The blue moulding round the facets ─────────────────────────────────
  /** A sheet stretched between rows of points. */
  const skin = (rows: Vec[][], m: THREE.Material) => mesh(surface(rows.length, rows[0].length, (r, c) => [...rows[r][c], c * 0.05, r * 0.05]), m);
  /** From one line of points to another, rising to a rounded `crown` between them. */
  const fillet = (a: Vec[], b: Vec[], crown: Vec, m: THREE.Material = M.blue) => skin(Array.from({ length: 9 }, (_, r) => a.map((p, i): Vec => {
    const k = r / 8, up = Math.sin(k * Math.PI) ** 0.7;
    return [p[0] + (b[i][0] - p[0]) * k + crown[0] * up, p[1] + (b[i][1] - p[1]) * k + crown[1] * up, p[2] + (b[i][2] - p[2]) * k + crown[2] * up];
  })), m);
  const HEAD = 0.258;
  fillet([on("left", 0, 0, -0.001), on("left", 0.0625, HEAD, -0.001)], [on("middle", -0.3406, 0.003, -0.001), on("middle", -0.394, HEAD, -0.001)], [0.004, 0.006, 0.008]);
  fillet([on("right", 0, 0, -0.001), on("right", -0.0595, HEAD, -0.001)], [on("middle", 0.3404, 0, -0.001), on("middle", 0.394, HEAD, -0.001)], [-0.004, 0.006, 0.008]);
  fillet([-0.35, 0.35].map((x) => on("middle", x, 0.008, -0.001)), [on("tray", -0.352, 0.067), on("tray", 0.342, 0.078)], [0, 0.005, 0.004]);
  fillet([on("left", 0.004, 0.008, -0.001), on("left", -0.2, 0.008, -0.001), on("left", -0.5, 0.008, -0.001)], [on("leftStrip", 0.03, 0.074), on("leftStrip", -0.17, 0.0843), on("leftStrip", -0.42, 0.098)], [0.002, 0.007, 0.004]);
  fillet([on("right", -0.004, 0.008, -0.001), on("right", 0.21, 0.008, -0.001), on("right", 0.5, 0.008, -0.001)], [on("rightStrip", -0.046, 0.065), on("rightStrip", 0.18, 0.0953), on("rightStrip", 0.422, 0.122)], [-0.002, 0.007, 0.004]);
  // Where four of them meet.
  skin([[on("left", 0.004, 0.010, -0.002), on("middle", -0.342, 0.010, -0.002)], [on("leftStrip", 0.03, 0.074, -0.001), on("tray", -0.351, 0.067, -0.001)]], M.blue);
  skin([[on("right", -0.004, 0.010, -0.002), on("middle", 0.342, 0.010, -0.002)], [on("rightStrip", -0.046, 0.065, -0.001), on("tray", 0.341, 0.078, -0.001)]], M.blue);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.1, 0.06, 0.004), M.blue, [s * 0.358, 0.021, -0.102]).rotation.x = -deg(35);      // behind their joints
  // The strips' outer ends drop to the desk's arms.
  for (const end of [
    [on("leftStrip", -0.3622, -0.0182, -0.001), on("leftStrip", -0.427, 0.088, -0.001), on("leftStrip", -0.413, 0.1035, -0.001), on("left", -0.5, 0, -0.001)],
    [on("rightStrip", 0.3585, 0, -0.001), on("rightStrip", 0.4291, 0.1081, -0.001), on("rightStrip", 0.4154, 0.1268, -0.001), on("right", 0.5, 0, -0.001)],
  ]) skin([end, end.map(([x, , z]): Vec => [x, -0.1, z])], M.blue);

  {
    // The hood: a rounded lip over the tops of the facets, falling away to the windscreen.
    const LIP = 0.284, path = new THREE.CatmullRomCurve3([
      ...[-0.5, -0.4, -0.28, -0.16, -0.05].map((x) => on("left", x, LIP)), ...[-0.3, -0.15, 0, 0.15, 0.3].map((x) => on("middle", x, LIP + 0.004)), ...[0.05, 0.16, 0.28, 0.4, 0.5].map((x) => on("right", x, LIP)),
    ].map(v), false, "centripetal");
    // Its section: [towards the Driver, up].
    const SECTION: Pair[] = [[-0.02, -0.025], [0.004, -0.0265], [0.016, -0.0235], [0.023, -0.016], [0.0255, -0.006], [0.0235, 0.003], [0.017, 0.0095], [0.005, 0.0135], [-0.012, 0.0155], [-0.06, 0.0155]];
    const N = 110, places = Array.from({ length: N + 1 }, (_, i) => {
      const p = path.getPointAt(i / N), way = path.getTangentAt(i / N);
      return { p, out: new THREE.Vector3(-way.z, 0, way.x).normalize() };
    });
    skin(SECTION.map(([d, h]) => places.map(({ p, out }): Vec => [p.x + out.x * d, p.y + h, p.z + out.z * d])), M.blue);
    const crest = places.map(({ p, out }): Vec => [p.x - out.x * 0.06, p.y + 0.0155, p.z - out.z * 0.06]);
    const drop = places.map(({ p, out }): Vec => { const o = 0.15 + 0.1 * Math.min(1, Math.abs(p.x) / 0.5); return [p.x - out.x * o, p.y - 0.02, Math.max(p.z - out.z * o, -0.37)]; });
    const foot = drop.map(([x, , z]): Vec => [x * 1.04, 0.1, z - 0.02]);
    skin([crest, drop, foot], M.blue);
    // From its foot, a dark shelf out to the walls and the windscreen.
    const rim = new THREE.CatmullRomCurve3(([[-1.37, 0.1, 0.25], [-1.3, 0.1, -0.12], [-1.05, 0.11, -0.46], [0, 0.11, -0.46], [1.05, 0.11, -0.46], [1.3, 0.1, -0.12], [1.37, 0.1, 0.25]] as Vec[]).map(v), false, "centripetal");
    skin([foot, foot.map((_, i) => rim.getPointAt(i / N).toArray())], M.under);
    // Square ends, closed down to the arms.
    for (const [name, x, i] of [["left", -0.5, 0], ["right", 0.5, N]] as const) {
      const { p, out } = places[i], up = new THREE.Vector3(0, 1, 0), flatten = (q: Vec): Pair => { const d = v(q).sub(p); return [d.dot(out), d.y]; };
      const low = -0.08 - p.y, [front] = flatten(on(name, x, 0)), [back] = flatten(foot[i]);
      const cheek = mesh(new THREE.ShapeGeometry(new THREE.Shape(pts2([[front, low], flatten(on(name, x, 0)), flatten(on(name, x, HEAD)), ...SECTION, flatten(crest[i]), flatten(drop[i]), flatten(foot[i]), [back, low]]))), M.blue);
      cheek.applyMatrix4(new THREE.Matrix4().makeBasis(out, up, out.clone().cross(up)).setPosition(p));
      const wallEnd = rim.getPointAt(i / N).toArray();
      skin([[foot[i], wallEnd], [[foot[i][0], -0.05, foot[i][2]], [wallEnd[0], -0.05, wallEnd[2]]]], M.under);
    }
  }
  // The desk's arms, out to the walls.
  for (const s of [-1, 1]) {
    const arm: Pair[] = [[s * 0.545, 0.315], [s * 0.62, 0.2], [s * 0.8, 0.02], [s * 1.42, 0.02], [s * 1.42, 0.3], [s * 1.08, 0.31], [s * 0.98, FRONT], [s * 0.545, FRONT]];
    slab(s < 0 ? [...arm].reverse() : arm, -0.017, 0.05, 0.014, M.blue, (z) => -Math.max(0, z - 0.2) * 0.3, 0.03);
    mesh(new THREE.BoxGeometry(0.5, 0.68, 0.36), M.under, [s * 1.12, -0.45, 0.08]);
  }
  mesh(new THREE.BoxGeometry(2.8, 0.75, 0.03), M.under, [0, -0.41, -0.05]);

  // ── Windscreen: one pane in a black frame, its blind rolled up; the wiper beyond it ──
  // As on the exterior: half its width, then height and depth, at foot and head.
  const FOOT = [1.0, 0.142, -0.432] as const, TOP = [1.125, 1.055, -0.012] as const;
  const pane = (s: number, t: number, out = 0): Vec => [s * (FOOT[0] + (TOP[0] - FOOT[0]) * t), FOOT[1] + (TOP[1] - FOOT[1]) * t, FOOT[2] + (TOP[2] - FOOT[2]) * t - out];
  for (const [a, b] of [[pane(-1, -0.03), pane(-1, 1.03)], [pane(1, -0.03), pane(1, 1.03)], [pane(-1, 1), pane(1, 1)], [pane(-1, 0), pane(1, 0)]]) bar(a, b, 0.05, 0.03, M.rubber, 0.01);
  bar(pane(-0.93, 0.045, 0.06), pane(-0.44, 0.105, 0.06), 0.012, 0.014, M.rubber);
  rod(pane(0.05, -0.02, 0.05), pane(-0.68, 0.075, 0.075), 0.0065, M.rubber);
  bar(pane(-0.96, 0.955, -0.05), pane(0.96, 0.955, -0.05), 0.055, 0.055, M.blind, 0.026);
  bar(pane(-0.96, 0.915, -0.045), pane(0.96, 0.915, -0.045), 0.016, 0.012, M.black);

  // ── Walls, following the windows outside ───────────────────────────────
  type Hole = [s0: number, s1: number, y0: number, y1: number, r: number];
  /** A wall from one plan point to another, with rounded windows cut in it; `s` runs along it. */
  function wall([x0, z0]: Pair, [x1, z1]: Pair, holes: Hole[], m: THREE.Material = M.wall, y0 = -0.79, y1 = 1.32) {
    const long = Math.hypot(x1 - x0, z1 - z0), g = new THREE.Group(), s = new THREE.Shape(pts2([[0, y0], [long, y0], [long, y1], [0, y1]]));
    g.position.set(x0, 0, z0);
    g.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    root.add(g);
    const window = ([a, b, c, d, r]: Hole, grow: number) => outline([[a - grow, c - grow], [b + grow, c - grow], [b + grow, d + grow], [a - grow, d + grow]], r + grow);
    for (const h of holes) s.holes.push(window(h, 0));
    mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), m, [0, 0, -0.05], g);
    for (const h of holes) {
      const seal = window(h, 0.02);
      seal.holes.push(window(h, 0));
      mesh(new THREE.ExtrudeGeometry(seal, { depth: 0.008, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 3 }), M.rubber, [0, 0, 0], g);
      mesh(block(h[1] - h[0], 0.022, 0.018, 0.003), M.black, [(h[0] + h[1]) / 2, 0.435, -0.012], g);
    }
  }
  const SIDE = 1.41, REAR = 2.13, FRONT_WALL = 0.3, WINDOW: Pair = [0.64, 1.11];
  wall([-SIDE, REAR], [-SIDE, FRONT_WALL], [[REAR - WINDOW[1], REAR - WINDOW[0], -0.02, 0.98, 0.12]]);
  wall([SIDE, FRONT_WALL], [SIDE, REAR], [[WINDOW[0] - FRONT_WALL, WINDOW[1] - FRONT_WALL, -0.02, 0.98, 0.12]]);
  wall([SIDE, REAR], [-SIDE, REAR], []);
  for (const s of [-1, 1]) {
    // From the side wall forward to the windscreen's edge.
    skin([[[s * SIDE, 1.32, FRONT_WALL], [s * SIDE, -0.79, FRONT_WALL]], [[s * 1.36, 1.2, 0.12], [s * 1.33, -0.8, -0.1]], [pane(s, 1.03), pane(s, -0.06)]], M.wall);
  }
  skin([[pane(-1, 1.03), pane(1, 1.03)], [[-1.36, 1.2, 0.12], [1.36, 1.2, 0.12]], [[-SIDE, 1.32, FRONT_WALL], [SIDE, 1.32, FRONT_WALL]]], M.trim);
  mesh(new THREE.PlaneGeometry(2 * SIDE, REAR - FRONT_WALL + 0.02).rotateX(Math.PI / 2), M.ceiling, [0, 1.32, (REAR + FRONT_WALL) / 2]);
  mesh(new THREE.PlaneGeometry(2 * SIDE, 2.4).rotateX(-Math.PI / 2), M.under, [0, -0.787, 0.95]);
  // The door to the saloon, in the bulkhead.
  for (const x of [-0.34, 0.3]) bar([x, -0.78, REAR - 0.004], [x, 1.18, REAR - 0.004], 0.014, 0.01, M.trim);
  bar([-0.34, 1.18, REAR - 0.004], [0.3, 1.18, REAR - 0.004], 0.014, 0.01, M.trim);

  // Where the lever's stem stands along its scale.
  const FULL_POWER = -0.12, FULL_SERVICE = -0.2125, EMERGENCY = -0.2235;
  let leverAt = ZERO;
  leverTo(leverAt);
  // Between the windscreen's rubber and the lining over it.
  bar(pane(-1.02, 1.03, 0.004), pane(1.02, 1.03, 0.004), 0.03, 0.006, M.rubber, 0.002);

  return {
    group: cab, card: paper,
    seat: { behind: DESK.behind + EYE[2], up: DESK.up + EYE[1], right: DESK.right + EYE[0] },
    convel: displaysOn(tray, { main: [-0.1502, -0.1118, 0.0238, 0.0474], next: [-0.2584, -0.2224, 0.0233, 0.0467], over: [-0.1705, 0.0356], glass: 0.0128, lamp: 0.017 }),
    update(s, dt) {
      const i = read(s, dt);
      speedo(angleOf(SPEED, i.kmh));
      cylinders(angleOf(AIR, i.cylinder));
      supply(angleOf(AIR, i.pipe)); supply(angleOf(AIR, i.reservoir), 1);
      pageSpeed(`${Math.round(i.kmh)} km/h`);

      const share = Math.min(4, Math.abs(s.notch)) / 4;
      const to = s.notch <= -5 ? EMERGENCY : ZERO + share * ((s.notch < 0 ? FULL_SERVICE : FULL_POWER) - ZERO), moving = Math.abs(to - leverAt) > 0.0004;
      leverAt += (to - leverAt) * (1 - Math.exp(-dt * 12));
      leverTo(leverAt);
      return moving;
    },
  };
};
