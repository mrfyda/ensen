// CAB MODEL — CP UDD 450, the driving position in 3D.
//
// MEASURED off one photograph, trainlogistic.com's "Mesa de Condução" of the series
// (T. Henriques & C. Amendoeira). Its camera was solved from the square speedometer,
// taken as the usual 144 mm, the desk terminal and the engraved labels, all of one size.
// The gauges then come out at 80 mm and the buttons at 22 mm, which was not assumed.
// The windscreen was placed with the angles of its side panes and the spacing of its
// posts, both measured off exterior photographs; its sill then lies level.
//
// Left blank, because the photograph does not show them clearly: all labels but four,
// the terminal's key legends, the radio's sticker, and the key switch's surround.
//
// ESTIMATED: the seat and the Driver's place, everything right of the radio, the panes'
// tops, the walls, ceiling and floor, how far the lever travels and which way it pulls.
//
// The simulator's own: that the lever on the left drives and brakes, and that the terminal
// speaks for the doors and the safety device.
//
// Built in the desk's own metres: x right along the middle panel, y up from the desktop,
// z towards the Driver from the foot of that panel.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-udd-450.ts";
import { angleOf, cabKit, DIN, grainMap, painted, printed, SANS, tile, wearMap } from "./cab-kit.ts";
import { fillText } from "./lettering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { DialFace, Vec } from "./cab-kit.ts";

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;

const EYE: Vec = [0.45, 0.5, 0.8];
const deg = THREE.MathUtils.degToRad;
const RAIL_Y = -1.99, CENTRE_X = 1.107;                 // where the rail and the car's centre line lie
const WALL: Pt = [CENTRE_X - 1.4, CENTRE_X + 1.4], BULKHEAD_Z = 1.28, FLOOR_Y = -0.66, CEILING_Y = 1.2;
const RECESS_Y = -0.014, TAG = { w: 0.04, h: 0.0165 };
const GLASS = { z: -0.4, low: 0.205, high: 1.06, lean: Math.tan(deg(3.9)), kink: 0.51, turn: deg(16.6) };

/** Where a scale runs; these faces are painted here, not by the kit. */
const scale = (from: number, to: number, start: number, sweep: number): DialFace =>
  ({ from, to, start, sweep, major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} });
const SPEED = scale(0, 140, 150, 240), CYLINDERS = scale(0, 10, 135, 270), PIPES = scale(0, 12, 135, 270);

const WHITE = "#e9ecec";
/** Lettering in metres, y down, centred on (x, y) with capitals `h` high. */
const write = (c: Ctx, text: string, x: number, y: number, h: number, weight = 600, font = SANS) => {
  c.save();
  c.translate(x, y); c.scale(h / 72, h / 72);
  c.textAlign = "center"; c.textBaseline = "alphabetic";
  fillText(c, `${weight} 100px ${font}`, text, 0, 36);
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
  const moulded = (color: number, roughness: number) => standard(color, roughness, 0, {
    bumpMap: tile(grain, 7), bumpScale: 0.1, roughnessMap: tile(wear, 1.7), side: THREE.DoubleSide,
  });
  const lamp = (color: number, lit = 0) => standard(color, 0.28, 0, { emissive: color, emissiveIntensity: lit });
  const M = {
    desk: moulded(0x444c59, 0.62),
    sill: moulded(0x2a313b, 1),
    under: moulded(0x333d49, 0.65),
    frame: moulded(0x8f98a6, 0.5),
    wall: moulded(0x7f868c, 0.75),
    ceiling: moulded(0xb4b5b0, 0.8),
    cream: standard(0xdcd6bb, 0.5),
    black: standard(0x0c0d0f, 0.42),
    matt: standard(0x0d0e10, 0.85, 0, { side: THREE.DoubleSide }),
    rubber: standard(0x08090a, 0.92, 0, { side: THREE.DoubleSide }),
    gloss: standard(0x060608, 0.14, 0.1, { roughnessMap: tile(wear, 9), side: THREE.DoubleSide }),
    steel: standard(0xb4b5b2, 0.4, 0.6, { roughnessMap: tile(wear, 2.3) }),
    chrome: standard(0xd9dbdc, 0.16, 1),
    collar: standard(0x7d8794, 0.38, 0.55),
    white: standard(0xc9c8c0, 0.42),
    hand: standard(0xf2f0e6, 0.6, 0, { emissive: 0xf2f0e6, emissiveIntensity: 0.2 }),
    redHand: standard(0xd0301c, 0.6, 0, { emissive: 0xd0301c, emissiveIntensity: 0.15 }),
    red: standard(0xb3090f, 0.24, 0.15),
    carpet: moulded(0x55524c, 0.95),
    pedal: standard(0x3f7f92, 0.5, 0.2),
    seat: moulded(0x15171a, 0.75),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
  const { v, mesh, block, plate, disc, rod, turned, flat, screw } = cabKit(root, M, { deskY: 0 });
  /** Turned from a profile of (radius, height), listed from the middle outwards. */
  const lathe = (parent: THREE.Object3D, pts: Pt[], m: THREE.Material, at: Vec = [0, 0, 0], sides = 48) =>
    mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), sides).rotateX(Math.PI / 2), m, at, parent);

  // ── The panel: four facets round the Driver, all leaning back from the desk ──
  interface Facet { frame: THREE.Group; at(u: number, h: number, out?: number): Vec }
  /** A frame with x along the facet, y up its slope; `off` is how far its foot stands towards the Driver. */
  const facet = (turn: number, lean: number, off: number): Facet => {
    const along = v([Math.cos(turn), 0, -Math.sin(turn)]), up = v([-Math.sin(turn) * Math.sin(lean), Math.cos(lean), -Math.cos(turn) * Math.sin(lean)]);
    const out = along.clone().cross(up), foot = v([Math.sin(turn) * off, 0, Math.cos(turn) * off]), frame = new THREE.Group();
    frame.applyMatrix4(new THREE.Matrix4().makeBasis(along, up, out));
    frame.position.copy(foot);
    root.add(frame);
    return { frame, at: (u, h, o = 0) => foot.clone().addScaledVector(along, u).addScaledVector(up, h).addScaledVector(out, o).toArray() };
  };
  const LEFT = facet(deg(30.2), deg(31.3), 0.0706), MAIN = facet(0, deg(35.5), 0), RIGHT = facet(deg(-26.6), deg(34.8), -0.3401), RADIO = facet(0, deg(35.5), 0.1443);
  const face = (f: Facet, outline: Pt[], holes: THREE.Path[] = [], m: THREE.Material = M.desk) => {
    const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(...holes);
    return mesh(new THREE.ShapeGeometry(s, 24), m, [0, 0, 0], f.frame);
  };
  const well = (x: number, y: number, r: number) => new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, true);
  const CYL: Pt = [-0.0245, 0.2105], PIPE: Pt = [0.1125, 0.2105], RIM = 0.0405, SPEEDO: Pt = [0.2463, 0.1323];
  const CREST: Pt[] = [[0.78, 0.281], [0.66, 0.2885], [0.56, 0.2925], [0.4713, 0.2945], [0.32, 0.2925], [0.1465, 0.2756]];
  face(LEFT, [[-0.171, -0.03], [0.118, -0.03], [0.122, 0], [0.209, 0.262], [0.02, 0.2695], [-0.0805, 0.27]], [well(...CYL, RIM - 0.004), well(...PIPE, RIM - 0.004)]);
  const hole = 0.0685;
  face(MAIN, [[0.138, -0.03], [0.774, -0.03], ...CREST], [new THREE.Path([[-hole, -hole], [-hole, hole], [hole, hole], [hole, -hole]].map(([x, y]) => new THREE.Vector2(SPEEDO[0] + x, SPEEDO[1] + y)))]);
  face(RIGHT, [[0.692, -0.03], [1.0045, -0.03], [1.0045, 0.003], [0.9494, 0.2846], [0.8111, 0.2858], [0.6244, 0.2766], [0.692, 0.004]]);
  face(RADIO, [[1.051, -0.03], [WALL[1], -0.03], [WALL[1], 0.293], [1.2884, 0.2932], [1.0605, 0.2847], [1.0512, 0.003]]);

  // ── Dash top: a black seam along the crest, then the sill falling to the glass ──
  const crest: Vec[] = [LEFT.at(-0.0805, 0.27), LEFT.at(0.02, 0.2695), LEFT.at(0.1, 0.267), ...[...CREST].reverse().map(([x, y]) => MAIN.at(x, y)), RIGHT.at(0.8111, 0.2858), RIGHT.at(0.9494, 0.2848), RADIO.at(1.2884, 0.2932), RADIO.at(WALL[1], 0.293)];
  const paneZ = (x: number, y = GLASS.low) => GLASS.z + (y - GLASS.low) * GLASS.lean + Math.max(0, Math.abs(x - CENTRE_X) - GLASS.kink) * Math.tan(GLASS.turn);
  {
    const line = new THREE.CatmullRomCurve3(crest.map(v), false, "catmullrom", 0.15), N = 120, pos: number[] = [], uv: number[] = [], index: number[] = [];
    mesh(new THREE.TubeGeometry(line, 200, 0.0022, 8), M.rubber);
    for (let i = 0; i <= N; i++) {
      const p = line.getPointAt(i / N), glassZ = paneZ(p.x) - 0.03;
      for (const [y, z] of [[p.y + 0.0015, p.z - 0.002], [p.y + 0.0035, p.z - 0.012], [GLASS.low + 0.004, Math.min(p.z - 0.02, glassZ)]]) { pos.push(p.x, y, z); uv.push(p.x, z); }
      if (i) for (const k of [0, 1]) { const a = (i - 1) * 3 + k, b = i * 3 + k; index.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index); g.computeVertexNormals();
    mesh(g, M.sill);
  }

  // ── Desk: two lobes with the writing place let in between them ─────────
  {
    const edge = new THREE.CatmullRomCurve3(([
      [WALL[0], 0.337], [-0.1, 0.337], [0.06, 0.337], [0.115, 0.335], [0.155, 0.324], [0.19, 0.302], [0.222, 0.274], [0.25, 0.26], [0.285, 0.256], [0.33, 0.256], [0.45, 0.256], [0.56, 0.256],
      [0.605, 0.257], [0.635, 0.262], [0.662, 0.277], [0.69, 0.3], [0.72, 0.313], [0.76, 0.316], [0.9, 0.316], [WALL[1], 0.316],
    ] as Pt[]).map(([x, z]) => v([x, 0, z])), false, "centripetal");
    const xs: number[] = [];
    for (let x = WALL[0]; x < WALL[1]; x += x > 0.05 && x < 0.8 ? 0.007 : 0.04) xs.push(x);
    xs.push(0.2805, 0.2812, 0.2828, 0.2835, 0.5968, 0.5975, 0.5995, 0.6002, WALL[1]);
    xs.sort((p, q) => p - q);
    const line = edge.getSpacedPoints(1400), ROUND = 0.022, THICK = 0.066, pos: number[] = [], uv: number[] = [], index: number[] = [];
    const frontAt = (x: number) => { const i = Math.max(1, line.findIndex((p) => p.x >= x)), [p, q] = [line[i - 1], line[i]]; return { z: p.z + ((x - p.x) / Math.max(1e-9, q.x - p.x)) * (q.z - p.z), slope: (q.z - p.z) / Math.max(1e-9, q.x - p.x) }; };
    const topAt = (x: number) => RECESS_Y * (THREE.MathUtils.smoothstep(x, 0.2812, 0.2828) - THREE.MathUtils.smoothstep(x, 0.5975, 0.5995));
    /** Across the desk: from under the panel to the front, over its rounded edge and back below. */
    const across = 26;
    for (const [i, x] of xs.entries()) {
      const { z, slope } = frontAt(x), n = 1 / Math.hypot(1, slope), top = topAt(x);
      for (let k = 0; k < across; k++) {
        let back = 0, y = top;
        if (k < 9) back = ROUND + (1 - k / 8) * (z + 0.03 - ROUND);
        else if (k < 18) { const t = ((k - 8) / 9) * (Math.PI / 2); back = ROUND * (1 - Math.sin(t)); y = top - ROUND * (1 - Math.cos(t)); }
        else if (k < 24) { const t = ((k - 18) / 5) * (Math.PI / 2); back = 0.012 * (1 - Math.cos(t)); y = -THICK + 0.012 * (1 - Math.sin(t)); }
        else { back = k === 24 ? 0.03 : 0.2; y = -THICK; }
        const edgeward = k < 9 ? Math.max(0, 1 - (back - ROUND) / 0.06) : 1;
        // Rounding is square to the edge, so its points slide sideways where the edge runs aslant.
        pos.push(x + Math.min(back, ROUND) * slope * n * n * edgeward, y, z - back * (k < 9 ? 1 : n * n));
        uv.push(x, z - back + y);
        if (i && k) { const d = i * across + k, a = d - across; index.push(a - 1, a, d - 1, a, d, d - 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index); g.computeVertexNormals();
    mesh(g, M.desk);
  }

  // The left facet ends in a cheek along the car; the ledge between it and the wall is an estimate.
  {
    const [top, foot] = [LEFT.at(-0.0805, 0.27), LEFT.at(-0.162, 0)], x = foot[0];
    const cheek = new THREE.Shape([[foot[2], -0.03], [foot[2], 0], [top[2], top[1]], [-0.2, top[1] - 0.012], [-0.2, -0.03]].map(([z, y]) => new THREE.Vector2(-z, y)));
    mesh(new THREE.ExtrudeGeometry(cheek, { depth: 0.006, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 3 }).rotateY(Math.PI / 2), M.desk, [x - 0.008, 0, 0]);
    mesh(block(x - 0.011 - WALL[0], 0.26, 0.34, 0.012), M.wall, [(x - 0.011 + WALL[0]) / 2, 0.09, -0.035]);
  }

  // ── Labels: engraved plates, blank where they could not be read ────────
  const blank = printed(painted(480, 198, (c) => tagFace(c)), 0.1);
  function tagFace(c: Ctx, text = "", chevron = false) {
    c.fillStyle = "#e6e6df"; c.fillRect(0, 0, 480, 198);
    c.fillStyle = "#0b0c0e"; c.fillRect(11, 11, 458, 176);
    c.fillStyle = "#b9bab4";
    for (const x of [34, 446]) { c.beginPath(); c.arc(x, chevron ? 120 : 99, 13, 0, 7); c.fill(); }
    if (!text) return;
    c.fillStyle = c.strokeStyle = "#e9e9e2"; c.textAlign = "center"; c.textBaseline = "middle";
    fillText(c, `600 50px ${DIN}`, text, 240, chevron ? 58 : 101, 370);
    if (chevron) { c.lineWidth = 9; stroke(c, [180, 98], [240, 146], [300, 98]); }
  }
  const tag = (parent: THREE.Object3D, x: number, y: number, turn = 0, text = "", chevron = false) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0); g.rotation.z = turn;
    parent.add(g);
    mesh(block(TAG.w, TAG.h, 0.0016, 0.0004), M.white, [0, 0, 0.0006], g);
    mesh(plate(TAG.w - 0.0004, TAG.h - 0.0004), text ? printed(painted(480, 198, (c) => tagFace(c, text, chevron)), 0.1) : blank, [0, 0, 0.0015], g);
  };
  tag(LEFT.frame, -0.0229, 0.1566, 0, "CILINDROS DE FREIO"); tag(LEFT.frame, 0.1143, 0.1567);
  tag(LEFT.frame, -0.0723, 0.1573, 0, "DESAPERTO", true); tag(LEFT.frame, -0.0727, 0.0986, 0, "FREIO DE PARQUE"); tag(LEFT.frame, -0.0665, 0.0335, 0, "LIMPA VIDROS");
  for (const [x, y] of [[0.676, 0.2117], [0.741, 0.1427], [0.743, 0.0737], [0.676, 0.0877], [0.743, 0.0097], [0.6797, 0.01]]) tag(MAIN.frame, x, y);
  for (const [x, y] of [[0.7476, 0.1617], [0.7147, 0.1019], [0.7819, 0.1014], [0.8506, 0.1002], [0.9203, 0.0993], [0.7293, 0.0368], [0.7977, 0.0362], [0.8651, 0.0352], [0.9353, 0.0346]]) tag(RIGHT.frame, x, y);
  const desk = flat(0, 0, 0.0002);
  /** On the desk, by the corner measured far left and the turn. */
  for (const [x, z, t] of [[0.05, 0.268, 0], [0.17, 0.184, -0.03], [0.195, 0.1127, -0.1], [0.067, 0.157, 0.506], [-0.066, 0.262, 0.581], [0.616, 0.092, 0], [0.69, 0.092, 0], [0.674, 0.185, 0.03], [0.604, 0.182, 0.018], [0.781, 0.147, -0.485], [0.855, 0.244, -0.533]]) {
    tag(desk, x + Math.cos(t) * TAG.w / 2 + Math.sin(t) * TAG.h / 2, -(z - Math.sin(t) * TAG.w / 2 + Math.cos(t) * TAG.h / 2), t);
  }

  // ── Air gauges, set back in deep black rims ────────────────────────────
  const gauge = ([x, y]: Pt, f: DialFace, reach: number, step: number) => {
    const g = new THREE.Group(), to = Math.round(f.to);
    g.position.set(x, y, 0);
    LEFT.frame.add(g);
    lathe(g, [[0.0352, -0.011], [0.0358, 0.0015], [0.0372, 0.0042], [0.0392, 0.0046], [RIM, 0.003], [RIM, -0.001]], M.gloss, [0, 0, 0], 72);
    mesh(new THREE.CircleGeometry(0.0355, 64), printed(painted(900, 900, (c) => {
      c.fillStyle = "#0e0f11"; c.fillRect(0, 0, 900, 900);
      c.setTransform(450 / 0.0355, 0, 0, 450 / 0.0355, 450, 450);
      c.strokeStyle = c.fillStyle = "#e9ecee";
      for (let i = 0; i <= to * step; i++) {
        const a = angleOf(f, i / step), big = i % step === 0;
        c.lineWidth = big ? 0.0011 : 0.0007;
        stroke(c, [Math.cos(a) * (reach - (big ? 0.0062 : 0.0036)), Math.sin(a) * (reach - (big ? 0.0062 : 0.0036))], [Math.cos(a) * reach, Math.sin(a) * reach]);
        if (big) write(c, String(i / step), Math.cos(a) * (reach - 0.0098), Math.sin(a) * (reach - 0.0098), 0.0036, 600, DIN);
      }
      write(c, "bar", 0, 0.0155, 0.0032, 500);
      // The brake maker's mark, too small in the photograph to be drawn as more than its outline.
      c.lineWidth = 0.0009;
      for (const dx of [-0.0036, 0, 0.0036]) { c.beginPath(); c.arc(dx, 0.0255 - (dx ? 0 : 0.0006), 0.0024, 0, 7); c.stroke(); }
    }), 0.22), [0, 0, -0.0105], g);
    const arms = [M.redHand, M.hand].map((m, i) => {
      const arm = new THREE.Group();
      arm.position.z = -0.0085 + i * 0.0016;
      mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.0145, -0.0028], [-0.004, -0.0019], [0.004, -0.0015], [reach - 0.006, -0.0005], [reach - 0.003, 0], [reach - 0.006, 0.0005], [0.004, 0.0015], [-0.004, 0.0019], [-0.0145, 0.0028]].map(([a, b]) => new THREE.Vector2(a, b)))), m, [0, 0, 0], arm);
      mesh(disc(0.003, 0.0012), m, [0, 0, 0], arm);
      g.add(arm);
      return arm;
    });
    mesh(new THREE.CircleGeometry(0.0358, 48), M.glass, [0, 0, 0.001], g);
    return (red: number, white: number) => { arms[0].rotation.z = -angleOf(f, red); arms[1].rotation.z = -angleOf(f, white); };
  };
  const cylinders = gauge(CYL, CYLINDERS, 0.0346, 5), pipes = gauge(PIPE, PIPES, 0.031, 5);

  // ── Speedometer: a square black face sunk behind its frame ─────────────
  const speedo = new THREE.Group();
  speedo.position.set(...SPEEDO, 0);
  MAIN.frame.add(speedo);
  {
    const H = 0.072, square = (r: number) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => new THREE.Vector2(x, y));
    const rim = new THREE.Shape(square(H));
    rim.holes.push(new THREE.Path(square(0.0675).reverse()));
    mesh(new THREE.ExtrudeGeometry(rim, { depth: 0.002, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2 }), M.black, [0, 0, 0], speedo);
    for (const [x, y, w, h] of [[-0.0675, 0, 0.0006, 0.135], [0.0675, 0, 0.0006, 0.135], [0, 0.0675, 0.135, 0.0006], [0, -0.0675, 0.135, 0.0006]]) mesh(new THREE.BoxGeometry(w, h, 0.011), M.black, [x, y, -0.0035], speedo);
  }
  const DIAL_X = -0.0022;                                // its scale sits a little left of the frame's middle
  mesh(plate(0.1355, 0.1355), printed(painted(1355, 1355, (c) => {
    c.fillStyle = "#141516"; c.fillRect(0, 0, 1355, 1355);
    c.setTransform(1e4, 0, 0, 1e4, 677.5 + DIAL_X * 1e4, 677.5);
    c.strokeStyle = c.fillStyle = "#eef0ee";
    for (let n = 0; n <= 140; n += 5) {
      const a = angleOf(SPEED, n), big = n % 10 === 0;
      c.lineWidth = big ? 0.0016 : 0.0013;
      stroke(c, [Math.cos(a) * (big ? 0.0417 : 0.0458), Math.sin(a) * (big ? 0.0417 : 0.0458)], [Math.cos(a) * 0.0515, Math.sin(a) * 0.0515]);
      if (n % 20 === 0) write(c, String(n), Math.cos(a) * 0.0355, Math.sin(a) * 0.0355 + (n === 0 || n === 140 ? -0.001 : 0), 0.0074, 700, DIN);
    }
    write(c, "km/h", -0.0028, 0.0375, 0.0096, 700, DIN);
    // Maker's name over the hub and three small marks, none legible.
    c.fillStyle = "#b9bcbc"; c.fillRect(-0.0048, -0.0213, 0.0106, 0.0021); c.fillRect(-0.0046, 0.0532, 0.0044, 0.0013); c.fillRect(0.0225, 0.0407, 0.0068, 0.0014);
    c.lineWidth = 0.0005; c.beginPath(); c.arc(-0.014, 0.0005, 0.0018, 0, 7); c.stroke();
  }), 0.24), [0, 0, -0.0075], speedo);
  const pointer = new THREE.Group();
  pointer.position.set(DIAL_X, 0, -0.0045);
  mesh(new THREE.ShapeGeometry(new THREE.Shape([[0.012, -0.0018], [0.0405, -0.0018], [0.043, -0.0007], [0.0512, -0.0005], [0.0512, 0.0005], [0.043, 0.0007], [0.0405, 0.0018], [0.012, 0.0018]].map(([a, b]) => new THREE.Vector2(a, b)))), M.hand, [0, 0, 0], pointer);
  speedo.add(pointer);
  mesh(disc(0.0135, 0.0035, 0.013), M.matt, [DIAL_X, 0, -0.0035], speedo);
  mesh(plate(0.135, 0.135), M.glass, [0, 0, 0], speedo);

  // ── The desk terminal: a display over eleven columns of keys ───────────
  const terminal = new THREE.Group();
  terminal.position.set(0.3798, 0.2033, 0);
  MAIN.frame.add(terminal);
  mesh(block(0.2529, 0.1957, 0.0036, 0.0008), standard(0xd2d5d8, 0.5), [0.12645, -0.09785, 0.0018], terminal);
  mesh(plate(0.252, 0.1948), printed(painted(2016, 1558, (c) => {
    c.fillStyle = "#dde0e2"; c.fillRect(0, 0, 2016, 1558);
    c.scale(8, 8);                                       // millimetres from the plate's corner
    const box = (x: number, y: number, w: number, h: number, fill: string) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
    box(27, 8.2, 197, 78.6, "#b3b7bf"); box(45.6, 22.6, 160.4, 44, "#8d93a2");
    box(45.6, 73.4, 25.4, 8, "#8b8c90"); box(47.6, 75, 21.4, 4.8, "#c79a5a");
    [["#26282c", 108], ["#2f5a68", 126.2], ["#b88f3c", 144.4]].forEach(([fill, x]) => { c.fillStyle = fill as string; c.beginPath(); c.arc(x as number, 77.2, 1.7, 0, 7); c.fill(); });
    box(181, 73, 24.6, 8.4, "#f1eeee");
    c.fillStyle = "#c73043"; c.textAlign = "center"; c.textBaseline = "middle"; fillText(c, `700 7.4px ${DIN}`, "EMEF", 193.3, 77.6);
    const X = (i: number) => 34.6 + i * 18.27, key = (i: number, y: number, fill: string, h = 14) => box(X(i) - 6.9, y, 13.8, h, fill);
    const YELLOW = "#e9c23a", BLUE = "#2e74cf", CYAN = "#a4ecd9", DARK = "#1c2130", PALE = "#f2efef", GREY = "#bcbfc6";
    for (let i = 0; i < 11; i++) for (const y of [92.8, 115.6]) {
      box(X(i) - 6.9, y, 13.8, 3.6, "#aeb3bb");
      c.fillStyle = "#2c2e33"; for (const s of [-5, 5]) { c.beginPath(); c.arc(X(i) + s, y + 1.8, 1.3, 0, 7); c.fill(); }
      const lower = y > 100;
      key(i, y + 4.4, lower && i < 9 ? DARK : PALE, lower ? 14 : 13.4);
      // Pictograms too small to read stay as the faint marks they are.
      if (!lower && i !== 5) box(X(i) - 3.4, y + 12.6, 6.8, 1.1, "#a9a0a2");
    }
    c.strokeStyle = "#26282c"; c.lineWidth = 1.6; c.beginPath(); c.arc(X(5), 103.8, 4.1, 0, 7); c.stroke();
    const rows = [138, 155.3, 172.6];
    key(0, rows[0], GREY); key(1, rows[0], GREY);
    c.fillStyle = "#2a2c30"; const font = `500 7.4px ${SANS}`; fillText(c, font, "A1", X(0) + 0.6, rows[0] + 7.6); fillText(c, font, "A2", X(1) + 0.6, rows[0] + 7.6);
    for (const r of [1, 2]) for (const i of [0, 1]) { key(i, rows[r], YELLOW); box(X(i) - 4, rows[r] + 6.4, 8, 1.4, "#8a6d1c"); }
    [["", "7", "8", "9"], ["", "4", "5", "6"], ["0", "1", "2", "3"]].forEach((line, r) => line.forEach((t, i) => {
      key(3 + i, rows[r], CYAN);
      if (!(r === 1 && i === 0)) { c.fillStyle = "#ecca58"; c.beginPath(); c.moveTo(X(3 + i) + 6.9, rows[r]); c.lineTo(X(3 + i) + 6.9, rows[r] + 14); c.lineTo(X(3 + i) - 2.4, rows[r] + 14); c.lineTo(X(3 + i) + 3, rows[r]); c.fill(); }
      c.fillStyle = "#6a5316"; fillText(c, font, t, X(3 + i) + 3.2, rows[r] + 7.6);
    }));
    for (const [r, i, fill] of [[0, 8, YELLOW], [0, 9, BLUE], [0, 10, BLUE], [1, 8, BLUE], [1, 9, YELLOW], [1, 10, BLUE], [2, 8, YELLOW], [2, 9, BLUE], [2, 10, BLUE]] as [number, number, string][]) key(i, rows[r], fill);
    c.fillStyle = "#10234a";
    for (const [r, i, turn] of [[0, 9, 0], [1, 8, -90], [1, 10, 90], [2, 9, 180]]) {
      c.save(); c.translate(X(i), rows[r] + 7.2); c.rotate(deg(turn)); c.beginPath(); c.moveTo(0, -3.4); c.lineTo(3, 2.8); c.lineTo(-3, 2.8); c.fill(); c.restore();
    }
  }), 0.1), [0.12645, -0.09785, 0.00372], terminal);
  // Its green screen, empty in the photograph; the two messages are the simulator's own.
  const LCD = { w: 0.147, h: 0.0293 }, lcd = painted(1176, 234, () => {}), lcdCtx = (lcd.image as HTMLCanvasElement).getContext("2d")!;
  mesh(plate(LCD.w, LCD.h), new THREE.MeshStandardMaterial({ map: lcd, emissiveMap: lcd, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.25 }), [0.0517 + LCD.w / 2, -0.0303 - LCD.h / 2, 0.0041], terminal);
  let shown: string | null = null;
  const message = (doors: boolean, device: boolean) => {
    const text = `${doors ? "PORTAS ABERTAS" : ""}|${device ? "HOMEM-MORTO" : ""}`;
    if (text === shown) return;
    shown = text;
    lcdCtx.fillStyle = text === "|" ? "#0b4a30" : "#3f9a5c"; lcdCtx.fillRect(0, 0, 1176, 234);
    lcdCtx.fillStyle = "#04130c"; lcdCtx.textBaseline = "middle";
    text.split("|").forEach((line, i) => fillText(lcdCtx, "700 74px ui-monospace, Menlo, monospace", line, 48, 70 + i * 96));
    lcd.needsUpdate = true;
  };

  // ── Switches and buttons, 22 mm in their metal collars ─────────────────
  const collar = (parent: THREE.Object3D, x: number, y: number, high: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    parent.add(g);
    lathe(g, [[0.0115, high - 0.0012], [0.0125, high], [0.0137, high - 0.0006], [0.0152, high * 0.35], [0.0155, 0]], M.collar, [0, 0, 0], 40);
    return g;
  };
  const button = (parent: THREE.Object3D, x: number, y: number, m: THREE.Material, high = 0.0085) => {
    const g = collar(parent, x, y, high);
    lathe(g, [[0, high + 0.0062], [0.006, high + 0.0058], [0.0098, high + 0.0044], [0.0115, high + 0.0015], [0.0115, 0]], m, [0, 0, 0], 40);
    return g;
  };
  /** A turn-switch: a barrel with a raised grip and a white line at its tip. */
  const turnSwitch = (parent: THREE.Object3D, x: number, y: number, turn: number, m: THREE.Material = M.black, high = 0.006) => {
    const g = collar(parent, x, y, high);
    const knob = new THREE.Group();
    knob.rotation.z = turn;
    g.add(knob);
    lathe(knob, [[0, high + 0.004], [0.0112, high + 0.004], [0.0122, high + 0.003], [0.0122, 0]], m, [0, 0, 0], 40);
    mesh(block(0.0074, 0.0246, 0.0105, 0.0025), m, [0, 0, high + 0.0085], knob);
    mesh(block(0.0016, 0.0095, 0.0006, 0.0002), M.hand, [0, 0.0072, high + 0.0139], knob);
    return g;
  };
  turnSwitch(MAIN.frame, 0.676, 0.2385, -0.05); turnSwitch(MAIN.frame, 0.6797, 0.0398, -0.05);
  button(MAIN.frame, 0.741, 0.1675, standard(0x0b6a42, 0.35)); button(MAIN.frame, 0.743, 0.1013, standard(0xc41d10, 0.3)); button(MAIN.frame, 0.743, 0.0372, standard(0x0a5f9e, 0.35));
  mesh(block(0.0175, 0.0062, 0.005, 0.002), M.steel, [0.7478, 0.2356, 0.003], MAIN.frame).rotation.z = 0.32;
  for (const [x, y, t] of [[0.7147, 0.1315, -0.42], [0.7819, 0.1315, -0.42], [0.9203, 0.1315, 0.12], [0.7977, 0.0682, 0.1], [0.8651, 0.0682, 0.1], [0.9353, 0.0682, 0.12]]) turnSwitch(RIGHT.frame, x, y, t);
  turnSwitch(RIGHT.frame, 0.8506, 0.1315, 0.22, standard(0x5a8f94, 0.3, 0.2));
  turnSwitch(RIGHT.frame, 0.7293, 0.0692, -0.02, lamp(0xe04808, 0.35));
  {
    // Stuck on beside the lit switch: D, L and their marks.
    const letters = mesh(plate(0.09, 0.02), printed(painted(900, 200, (c) => {
      c.setTransform(1e4, 0, 0, 1e4, 450, 100); c.fillStyle = c.strokeStyle = WHITE;
      write(c, "D", -0.0315, 0, 0.011, 700); write(c, "L", 0.0275, -0.003, 0.0095, 700);
      c.beginPath(); c.arc(-0.0415, 0, 0.0022, 0, 7); c.fill();
      c.beginPath(); c.moveTo(0.035, -0.0065); c.lineTo(0.041, -0.0035); c.lineTo(0.035, 0); c.fill();
    }), 0.12, true), [0.7293, 0.0775, 0.0008], RIGHT.frame);
    letters.castShadow = false;
  }
  {
    // The large selector right of the terminal, its pointer to the lower right.
    const g = new THREE.Group();
    g.position.set(0.683, 0.139, 0);
    MAIN.frame.add(g);
    mesh(block(0.068, 0.062, 0.005, 0.004), M.black, [0, 0, 0.0025], g);
    lathe(g, [[0, 0.0135], [0.0205, 0.0135], [0.0245, 0.0115], [0.026, 0.005]], M.white, [-0.004, 0.002, 0], 56);
    const grip = new THREE.ExtrudeGeometry(new THREE.Shape().moveTo(-0.018, -0.0125).lineTo(0.026, -0.0085).lineTo(0.026, 0.0085).lineTo(-0.018, 0.0125).absarc(-0.018, 0, 0.0125, Math.PI / 2, Math.PI * 1.5, false), { depth: 0.012, bevelEnabled: true, bevelSize: 0.0016, bevelThickness: 0.0016, bevelSegments: 3, curveSegments: 16 });
    mesh(grip, M.white, [-0.002, 0.001, 0.013], g).rotation.z = -0.38;
  }

  // Left facet: the parking brake's square lamp, the wiper switch and a small round lamp.
  const parking = lamp(0xd01524, 0.2);
  {
    const g = collar(LEFT.frame, -0.0727, 0.1255, 0.009);
    mesh(block(0.0232, 0.0255, 0.009, 0.0016), parking, [0, 0, 0.0125], g);
    const ring = mesh(plate(0.0222, 0.0245), printed(painted(490, 530, (c) => {
      c.strokeStyle = "#ffe9e6"; c.lineWidth = 26; c.beginPath(); c.arc(245, 285, 178, 0, 7); c.stroke();
      c.fillStyle = "rgba(255,240,225,0.75)"; c.beginPath(); c.arc(245, 285, 92, 0, 7); c.fill();
    }), 0.25, true), [0, 0, 0.0172], g);
    ring.castShadow = false;
    turnSwitch(LEFT.frame, -0.1025, 0.06, -0.55, standard(0x2c323a, 0.45), 0.009);
    lathe(LEFT.frame, [[0, 0.0225], [0.0055, 0.0215], [0.0072, 0.0185], [0.0072, 0.003]], standard(0xc9ccd0, 0.3), [-0.0425, 0.0595, 0], 32);
    lathe(LEFT.frame, [[0.0072, 0.0035], [0.0092, 0.003], [0.0098, 0]], M.steel, [-0.0425, 0.0595, 0], 32);
  }

  // ── The radio, on a facet of its own that steps towards the Driver ─────
  {
    const f = RADIO.frame;
    mesh(plate(0.197, 0.059), M.matt, [1.165, 0.221, 0.0008], f);
    mesh(block(0.182, 0.1075, 0.005, 0.001), M.black, [1.16, 0.1045, 0.002], f);
    for (const [x, y] of [[1.0745, 0.1525], [1.2455, 0.1525], [1.0745, 0.0565], [1.2455, 0.0565]]) screw(f, x, y, 0.0045);
    mesh(plate(0.0675, 0.019), printed(painted(810, 228, (c) => {
      c.fillStyle = "#c9cac6"; c.fillRect(0, 0, 810, 228);
      c.fillStyle = "#74767a"; for (const [y, w] of [[42, 610], [96, 700], [150, 660]]) c.fillRect(56, y, w, 22);
    }), 0.05), [1.118, 0.1702, 0.0012], f);
    mesh(plate(0.051, 0.0165), standard(0x3c4210, 0.3, 0, { emissive: 0x4a5212, emissiveIntensity: 0.4 }), [1.13, 0.1123, 0.0048], f);
    for (const x of [1.087, 1.116]) lathe(f, [[0, 0.014], [0.0062, 0.0135], [0.0072, 0.0115], [0.0078, 0.004]], M.gloss, [x, 0.0803, 0], 28);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) mesh(block(0.0092, 0.0112, 0.0025, 0.0008), M.steel, [1.1875 + k * 0.0148, 0.125 - r * 0.0151, 0.0055], f);
  }

  // ── On the desk ────────────────────────────────────────────────────────
  const standing = (x: number, z: number) => { const g = new THREE.Group(); g.position.set(x, -z, 0); desk.add(g); return g; };
  // The emergency brake: a wide red mushroom over a rubber boot, with its three screws.
  const mushroom = standing(0.0555, 0.1155), head = new THREE.Group();
  lathe(mushroom, [[0.0125, 0.0185], [0.0165, 0.0165], [0.0172, 0.013], [0.0205, 0.0115], [0.0215, 0.008], [0.02, 0.0055], [0.02, 0]], M.rubber);
  mushroom.add(head);
  lathe(head, [[0, 0.0535], [0.009, 0.0525], [0.022, 0.05], [0.0325, 0.047], [0.0352, 0.0445], [0.034, 0.042], [0.0195, 0.0385], [0.0122, 0.034], [0.0105, 0.026], [0.0105, 0.005]], M.red, [0, 0, 0], 72);
  for (const [x, z] of [[0.037, 0.08], [0.0943, 0.1135], [0.0404, 0.1431]]) {
    lathe(desk, [[0, 0.0036], [0.0035, 0.0034], [0.0052, 0.002], [0.0062, 0.0008], [0.0066, 0]], M.steel, [x, -z, 0], 28);
    mesh(block(0.0068, 0.0011, 0.0008, 0.0002), M.rubber, [x, -z, 0.0035], desk).rotation.z = x * 40;
  }
  lathe(standing(0.0641, 0.2538), [[0.0155, 0.0135], [0.0168, 0.012], [0.0178, 0]], M.steel);
  lathe(standing(0.0641, 0.2538), [[0, 0.0378], [0.0165, 0.0372], [0.0205, 0.0352], [0.0213, 0.0332], [0.0195, 0.0312], [0.0168, 0.0285], [0.0163, 0.0145], [0.0152, 0.0135]], M.black);

  // The cab key's lock on its square plate, and the lever beside it.
  {
    const g = standing(0.2143, 0.0622);
    mesh(new THREE.ExtrudeGeometry(turned([[-0.0432, -0.0435], [0.0432, -0.0435], [0.0432, 0.0435], [-0.0432, 0.0435]], 0.009), { depth: 0.0022, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2 }), M.gloss, [0, 0, 0], g);
    mesh(plate(0.082, 0.082), printed(painted(820, 820, (c) => {
      c.fillStyle = "#9b9e9e";
      for (const t of [0, 1, 2, 3]) { c.save(); c.translate(410, 410); c.rotate((t * Math.PI) / 2); c.fillRect(-105, -318, 210, 13); c.restore(); }
    }), 0.05, true), [0, 0, 0.003], g);
    for (const [x, y] of [[-0.036, 0.0365], [0.036, 0.0365], [-0.036, -0.0365], [0.036, -0.0365]]) screw(g, x, y, 0.0028);
    lathe(g, [[0.0125, 0.0055], [0.0205, 0.0055], [0.0222, 0.0028]], M.black, [0, 0, 0]);
    lathe(g, [[0, 0.0265], [0.0078, 0.0265], [0.0085, 0.0255], [0.0112, 0.0255], [0.012, 0.0245], [0.0125, 0.003]], M.steel, [0, 0, 0], 40);
    mesh(block(0.0022, 0.0105, 0.001, 0.0003), M.rubber, [0, 0, 0.0267], g);
  }
  /** A short lever in a turned metal boss, thickening into its handle. */
  const toggle = (x: number, z: number, boss: number, high: number, lean = 0) => {
    const g = standing(x, z);
    lathe(g, [[0.004, 0.0238], [0.0085, 0.0226], [0.0128, 0.0195], [boss - 0.0028, 0.0145], [boss - 0.0012, 0.0085], [boss - 0.002, 0.0045], [boss, 0.0035], [boss, 0]], M.chrome);
    const stick = new THREE.Group();
    stick.position.z = 0.008; stick.rotation.y = lean;
    g.add(stick);
    lathe(stick, [[0, high - 0.008], [0.0048, high - 0.0092], [0.0064, high - 0.0135], [0.0062, high - 0.026], [0.0042, high - 0.036], [0.0036, 0.004]], M.gloss, [0, 0, 0], 28);
  };
  toggle(0.1767, 0.1768, 0.0185, 0.09); toggle(0.6902, 0.1619, 0.0185, 0.076, 0.07);
  {
    // A thin chrome lever in a ribbed rubber gaiter.
    const g = standing(0.7849, 0.1575);
    lathe(g, [[0.0028, 0.036], [0.0052, 0.034], [0.0046, 0.031], [0.0074, 0.028], [0.0064, 0.0245], [0.0098, 0.021], [0.0086, 0.0175], [0.0125, 0.0135], [0.0112, 0.0095], [0.0112, 0.0065]], M.rubber);
    lathe(g, [[0.011, 0.0065], [0.0135, 0.006], [0.0155, 0.004], [0.0155, 0]], M.chrome);
    mesh(new THREE.CylinderGeometry(0.0021, 0.0024, 0.045, 16).rotateX(Math.PI / 2), M.chrome, [0.0015, 0, 0.056], g);
    lathe(g, [[0, 0.092], [0.0038, 0.0905], [0.0042, 0.084], [0.0028, 0.078]], M.gloss, [0.002, 0, 0], 24);
  }
  lathe(standing(0.8709, 0.1582), [[0.0085, 0.02], [0.0092, 0.0175], [0.0105, 0.0025], [0.0135, 0.0015], [0.0135, 0]], M.chrome);
  lathe(standing(0.8709, 0.1582), [[0, 0.033], [0.0092, 0.0325], [0.0112, 0.0305], [0.0112, 0.0215], [0.0088, 0.0195]], M.black);
  mesh(new THREE.SphereGeometry(0.0105, 32, 20), M.gloss, [0.876, -0.243, 0.0145], desk);
  lathe(standing(0.876, 0.243), [[0.0062, 0.006], [0.0085, 0.0045], [0.0095, 0]], M.steel, [0, 0, 0], 32);
  // A yellow push-button on a tall chrome neck.
  lathe(standing(0.6054, 0.1743), [[0.0105, 0.0145], [0.0118, 0.0135], [0.0118, 0.004], [0.0142, 0.0025], [0.0142, 0]], M.chrome);
  lathe(standing(0.6054, 0.1743), [[0, 0.0212], [0.0105, 0.0207], [0.0132, 0.0192], [0.0136, 0.0175], [0.0118, 0.0155], [0.0118, 0.0135]], standard(0xb9a80c, 0.4));

  // Two large white selectors on black plates.
  for (const [x, z] of [[0.6385, 0.0585], [0.7139, 0.0545]]) {
    const g = standing(x, z);
    mesh(block(0.067, 0.058, 0.005, 0.002), M.black, [0, 0, 0.0025], g);
    lathe(g, [[0, 0.0215], [0.0215, 0.0215], [0.0232, 0.02], [0.0235, 0.0135], [0.0262, 0.0115], [0.027, 0.005]], M.white, [0, 0, 0], 56);
    const grip = new THREE.ExtrudeGeometry(new THREE.Shape().moveTo(-0.0215, 0).lineTo(0.022, 0).lineTo(0.0215, 0.0205).quadraticCurveTo(0.0213, 0.0233, 0.0185, 0.0231).lineTo(-0.0105, 0.0203).quadraticCurveTo(-0.0138, 0.0198, -0.0152, 0.0165), { depth: 0.011, bevelEnabled: true, bevelSize: 0.0014, bevelThickness: 0.0014, bevelSegments: 3 });
    mesh(grip.translate(0, 0, -0.0055).rotateX(Math.PI / 2), M.white, [0, 0, 0.021], g).rotation.z = 0.08;
  }

  // The notice in its plastic pocket, its print too small to read, and the loose sheet at the left.
  {
    const quad = (p: Pt[], y: number, m: THREE.Material) => {
      const g = new THREE.ShapeGeometry(new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, -z)))), uv = g.getAttribute("uv");
      p.forEach((_, i) => uv.setXY(i, i === 1 || i === 2 ? 1 : 0, i < 2 ? 1 : 0));
      mesh(g, m, [0, 0, y], desk);
    };
    quad([[0.3396, 0.057], [0.5735, 0.0605], [0.571, 0.1875], [0.3425, 0.1905]], RECESS_Y + 0.0006, new THREE.MeshPhysicalMaterial({ color: 0x2f353c, roughness: 0.18, transparent: true, opacity: 0.55 }));
    quad([[0.3526, 0.0593], [0.5578, 0.0615], [0.5571, 0.1809], [0.3449, 0.1824]], RECESS_Y + 0.0011, printed(painted(1640, 960, (c) => {
      c.fillStyle = "#dcdddd"; c.fillRect(0, 0, 1640, 960);
      c.fillStyle = "#6b6e74"; c.fillRect(720, 128, 160, 18);
      const lines: [number, number, number][] = [[230, 300, 1330], [292, 300, 760], [380, 330, 1180], [468, 330, 1330], [522, 370, 980], [610, 330, 1330], [664, 370, 720], [752, 330, 1330], [806, 370, 640]];
      lines.forEach(([y, a, b], i) => { for (let x = a; x < b; x += 62) c.fillRect(x, y, 34 + ((x * 7 + i * 13) % 23), 13); });
      c.strokeStyle = "rgba(120,124,130,0.35)"; c.lineWidth = 4; stroke(c, [850, 0], [842, 960]);
    }), 0.06));
    quad([[-0.225, 0.08], [-0.115, 0.099], [-0.0805, 0.252], [-0.2, 0.31]], 0.0016, standard(0xe6e8e8, 0.75));
  }

  // ── The lever in its slot at the left hand ─────────────────────────────
  // Its slot runs square to the left facet: away from the Driver in the photograph, where the unit stands braked.
  const lever = new THREE.Group(), LEVER: Pt = [-0.0825, -0.21], PIVOT_Y = -0.1, SLOT = deg(30.2);
  {
    const g = new THREE.Group();
    g.position.set(...LEVER, 0); g.rotation.z = SLOT;
    desk.add(g);
    mesh(block(0.026, 0.057, 0.0014, 0.0006), M.chrome, [0, -0.0065, 0.0003], g);
    mesh(block(0.0205, 0.0515, 0.0008, 0.0003), M.rubber, [0, -0.0065, 0.0008], g);
  }
  const yoke = new THREE.Group();
  yoke.position.set(LEVER[0], PIVOT_Y, -LEVER[1]); yoke.rotation.y = SLOT;
  root.add(yoke);
  yoke.add(lever);
  mesh(new THREE.CylinderGeometry(0.0072, 0.0085, 0.166, 24), standard(0x23272a, 0.38, 0.3), [0, 0.085, 0], lever);
  mesh(new THREE.SphereGeometry(0.0178, 48, 32), M.gloss, [0, 0.1755, 0], lever);

  // ── Windscreen: three rounded openings, the outer two turned back ──────
  {
    const wallShape = (x0: number, x1: number, y0: number, y1: number, o: [number, number, number, number]) => {
      const s = new THREE.Shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => new THREE.Vector2(x, y)));
      s.holes.push(turnedPath(o, 0.055));
      return s;
    };
    const turnedPath = ([a, b, c, d]: [number, number, number, number], r: number) => new THREE.Path()
      .moveTo(a + r, b).absarc(a + r, b + r, r, Math.PI * 1.5, Math.PI, true).lineTo(a, d - r).absarc(a + r, d - r, r, Math.PI, Math.PI / 2, true)
      .lineTo(c - r, d).absarc(c - r, d - r, r, Math.PI / 2, 0, true).lineTo(c, b + r).absarc(c - r, b + r, r, 0, -Math.PI / 2, true);
    const [low, high] = [GLASS.low, GLASS.high], side = (1.4 - GLASS.kink) / Math.cos(GLASS.turn);
    const pane = (origin: Vec, turn: number, x0: number, x1: number, hole_: [number, number, number, number]) => {
      const g = new THREE.Group();
      g.position.set(...origin); g.rotation.order = "YXZ"; g.rotation.set(Math.atan(GLASS.lean), turn, 0);
      root.add(g);
      const at: [number, number, number, number] = [hole_[0], 0, hole_[1], high - low];
      mesh(new THREE.ExtrudeGeometry(wallShape(x0, x1, -0.25, high - low + 0.2, at), { depth: 0.03, bevelEnabled: false }), M.frame, [0, 0, -0.03], g);
      const seal = new THREE.Shape(turnedPath([at[0] - 0.012, -0.012, at[2] + 0.012, at[3] + 0.012], 0.066).getPoints(10));
      seal.holes.push(turnedPath([at[0] + 0.003, 0.003, at[2] - 0.003, at[3] - 0.003], 0.053));
      mesh(new THREE.ExtrudeGeometry(seal, { depth: 0.022, bevelEnabled: false }), M.rubber, [0, 0, -0.053], g);
      return g;
    };
    const mid = pane([CENTRE_X, low, GLASS.z], 0, -GLASS.kink, GLASS.kink, [-0.222, 0.222] as never);
    pane([CENTRE_X - GLASS.kink, low, GLASS.z], GLASS.turn, -side, 0, [-side + 0.07, -0.032] as never);
    pane([CENTRE_X + GLASS.kink, low, GLASS.z], -GLASS.turn, 0, side, [0.032, side - 0.07] as never);
    // The posts, layer by layer as photographed: painted plate, cream strip, black gap.
    for (const s of [-1, 1]) {
      mesh(new THREE.BoxGeometry(0.036, 1.2, 0.004), M.cream, [s * 0.392, 0.45, 0.004], mid);
      mesh(new THREE.BoxGeometry(0.003, 1.2, 0.005), M.rubber, [s * 0.383, 0.45, 0.005], mid);
      mesh(new THREE.BoxGeometry(0.115, 1.2, 0.004), M.rubber, [s * 0.313, 0.45, 0.003], mid);
    }
    // A rod hangs by the first post, hooked in towards it.
    rod([0.622, 1.1, GLASS.z + 0.07], [0.622, 0.262, GLASS.z + 0.012], 0.004, M.rubber); rod([0.622, 0.262, GLASS.z + 0.012], [0.686, 0.266, GLASS.z + 0.012], 0.004, M.rubber);
    mesh(block(0.018, 0.018, 0.016, 0.003), M.black, [0.69, 0.267, GLASS.z + 0.012]);
  }

  // ── Side walls, bulkhead, ceiling, floor and what stands on it ─────────
  const NEAR = paneZ(WALL[0]) - 0.06;
  WALL.forEach((x, i) => {
    const wall = new THREE.Shape([[NEAR, -0.75], [BULKHEAD_Z, -0.75], [BULKHEAD_Z, CEILING_Y + 0.02], [NEAR, CEILING_Y + 0.02]].map(([z, y]) => new THREE.Vector2(z, y)));
    const openings = [turned([[0.62, -1.06], [0.95, -1.06], [0.95, -0.2], [0.62, -0.2]], 0.15), turned([[-0.06, -1.06], [0.34, -1.06], [0.34, -0.2], [-0.06, -0.2]], 0.04)];
    for (const o of openings) wall.holes.push(new THREE.Path(o.getPoints(10)));
    mesh(new THREE.ExtrudeGeometry(wall, { depth: 0.05, bevelEnabled: false }).rotateY(-Math.PI / 2), M.wall, [i ? x + 0.05 : x, 0, 0]);
    for (const o of openings) {
      const line = new THREE.CatmullRomCurve3(o.getSpacedPoints(80).map((p) => new THREE.Vector3(x + (i ? -0.002 : 0.002), p.y, p.x)), true);
      mesh(new THREE.TubeGeometry(line, 160, 0.009, 8, true), M.rubber);
    }
  });
  const wide = WALL[1] - WALL[0], midX = (WALL[0] + WALL[1]) / 2, long = BULKHEAD_Z + 0.5, midZ = BULKHEAD_Z - long / 2;
  mesh(new THREE.PlaneGeometry(wide, 2).rotateY(Math.PI), M.wall, [midX, 0.25, BULKHEAD_Z]);
  mesh(new THREE.PlaneGeometry(wide, long).rotateX(Math.PI / 2), M.ceiling, [midX, CEILING_Y, midZ]);
  mesh(new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2), M.carpet, [midX, FLOOR_Y, midZ]);
  // The knee hole ends at a cupboard's side, with its lock; a ribbed footrest stands beside it.
  mesh(new THREE.BoxGeometry(WALL[1] - 0.75, 0.6, 0.6), M.under, [(WALL[1] + 0.75) / 2, FLOOR_Y + 0.3, 0.005]);
  for (const z of [0.262, -0.17]) mesh(new THREE.BoxGeometry(0.0015, 0.52, 0.002), M.rubber, [0.7495, FLOOR_Y + 0.33, z]);
  mesh(disc(0.012, 0.006).rotateY(-Math.PI / 2), M.gloss, [0.748, -0.198, 0.221]);
  mesh(disc(0.0075, 0.009).rotateY(-Math.PI / 2), M.steel, [0.748, -0.198, 0.221]);
  mesh(new THREE.PlaneGeometry(0.75 - WALL[0], 0.6), M.under, [(0.75 + WALL[0]) / 2, FLOOR_Y + 0.3, -0.2]);
  {
    const g = new THREE.Group();
    g.position.set(0.62, FLOOR_Y, -0.045);
    root.add(g);
    mesh(block(0.1, 0.05, 0.19, 0.004), M.pedal, [0, 0.025, 0], g);
    for (let i = 0; i < 6; i++) mesh(block(0.094, 0.006, 0.006, 0.0015), M.pedal, [0, 0.052, 0.005 + i * 0.016], g);
  }
  mesh(block(0.52, 0.1, 0.46, 0.03), M.seat, [0.48, -0.3, 0.575]);
  mesh(block(0.3, 0.3, 0.3, 0.03), M.seat, [0.48, -0.5, 0.6]);

  /** Degrees from upright, positive towards the Driver: at the slot's far end at full brake, as the photograph shows the parked unit. */
  const NOTCH_AT = (notch: number) => 2.6 * (notch + 4) - 4.6;
  let leverAt = NOTCH_AT(0), pressed = 0, blink = 0;
  return {
    group: cab,
    seat: { behind: 0.62 + EYE[2] - GLASS.z, up: EYE[1] - RAIL_Y, right: EYE[0] - CENTRE_X },
    update(s, dt) {
      const i = read(s, dt);
      pointer.rotation.z = -angleOf(SPEED, i.kmh);
      cylinders(i.cylinderRed, i.cylinderWhite); pipes(i.reservoir, i.pipe);
      // ASSUMED: that its ring and dot mean the parking brake, and that it burns at every stand.
      parking.emissiveIntensity = s.kmh < 0.1 && s.notch <= 0 ? 0.75 : 0.03;
      blink += dt;
      message(s.doorsOpen, s.vigilance && blink % 0.5 < 0.25);

      const notch = Math.max(-5, Math.min(4, s.notch)), to = NOTCH_AT(Math.max(-4, notch)), down = notch <= -5 ? 1 : 0;
      const moving = Math.abs(to - leverAt) > 0.15 || Math.abs(down - pressed) > 0.02;
      leverAt += (to - leverAt) * (1 - Math.exp(-dt * 12));
      pressed += (down - pressed) * (1 - Math.exp(-dt * 18));
      lever.rotation.x = deg(leverAt);
      head.position.z = -0.008 * pressed;
      return moving;
    },
  };
};
