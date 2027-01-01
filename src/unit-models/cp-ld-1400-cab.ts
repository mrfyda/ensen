// CAB MODEL — CP LD 1400, the driving position in 3D: the desk used with the short hood
// leading, as towards Pocinho, or the one that faces the other way, as towards Porto.
//
// MEASURED off one photograph, trainlogistic.com's "CP1400cab" (T. Henriques & C.
// Amendoeira). Its camera was solved from the train-protection unit over the panel, which is
// the 0.603 m one measured in the 2240, from the square gauge plates and from the
// controller's cabinet. The plates then come out at 118 mm. Sliding the desk until the
// exterior's window edges fell on the photograph's put it in the cab (±0.1 m).
//
// Left blank, because the photograph does not show them clearly: the names on the air and
// vacuum gauges, the small bronze gauge's whole face, the instrument over the speed dial, the
// red labels, the controller's quadrant and most pictograms.
//
// ESTIMATED: the Driver's eye; how deep everything stands that faces the camera square on;
// the brake valve's lever between its stops, taken as photographed at full service; that the
// handwheel turns clockwise for power; which way the brake pillar's castings run at the back;
// the walls, floor and ceiling. Also how the second desk looks: that there is one is
// published, "one cab, controls left and right" (datasheet), but no photograph found shows
// it. It is taken for the first turned half round, as the drawing and photographs show the
// cab and its windows to be.
//
// Built in the panel's own metres: x right, y up, z towards the Driver, from the middle of
// the instrument panel at the height of its foot less 34 mm.

import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { createInstruments } from "../hud-skins/cp-ld-1400.ts";
import { angleOf, cabKit, grainMap, painted, printed, SANS, tile, wearMap } from "./cab-kit.ts";
import { displaysOn } from "./convel-displays.ts";
import { CAB_MID, CAB_WIDTH_M, HOOD_FACE_M, LOCO_M, longHood, longHoodLeads, longHoodTop, shortHood, WINDSCREEN, windscreenAt } from "./cp-ld-1400.ts";
import { fillText } from "./lettering.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel, Trip } from "../content/trains.ts";
import type { DialFace, Paint, Plan, Vec } from "./cab-kit.ts";

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;

const deg = THREE.MathUtils.degToRad;
/** Where the panel's origin is on the locomotive: right of its centre, above the rail, behind the short hood's buffers. */
export const PLACE = { right: -1.011, up: 3.118, behind: 2.645 };
const EYE: Vec = [0.03, 0.6, 0.69];
const LEAN = deg(18), TURN = deg(-4.3);                     // the panel leans back, and is turned a little to the right
const LEDGE = 0.0337, FLOOR = -1.36, CROWN = 1.2;
const LEFT = PLACE.right * -1 - (CAB_WIDTH_M / 2 - 0.04), RIGHT = LEFT + CAB_WIDTH_M - 0.08, BULKHEAD = -0.42;

/** Where a scale runs, in degrees clockwise from three o'clock; the faces are painted here, not by the kit. */
const scale = (from: number, to: number, start: number, sweep: number): DialFace => ({ from, to, start, sweep, major: 0, minor: 0, numeral: 0, text: String, size: 0, at: 0, extra: () => {} });
export const SPEED = scale(0, 120, 150, 240), TEN_BAR = scale(0, 10, 135, 270), SIX_BAR = scale(0, 6, 135, 270), AMPS = scale(0, 1000, -137, 94);
const VACUUM = scale(0, 76, 98, 152);                        // the left hand's; the right one mirrors it

const INK = "#e4e2d8";
const say = (c: Ctx, text: string, x: number, y: number, h: number, weight = 500, font = SANS) => {
  c.save(); c.translate(x, y); c.scale(h / 72, h / 72);
  c.textAlign = "center"; c.textBaseline = "alphabetic"; fillText(c, `${weight} 100px ${font}`, text, 0, 36); c.restore();
};
/** Lettering too small to read in the photograph: its place and length, not its words. */
const unread = (c: Ctx, x: number, y: number, w: number, h: number) => { c.save(); c.globalAlpha *= 0.4; for (let i = -w / 2; i < w / 2; i += h * 0.95) c.fillRect(x + i, y - h / 2, h * 0.62, h); c.restore(); };
const spoke = (c: Ctx, a: number, r0: number, r1: number) => { c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke(); };
/** A face as big as its canvas, drawn in units of its own radius, y down. */
const face = (ground: string, draw: Paint) => painted(768, 768, (c) => {
  c.fillStyle = ground; c.fillRect(0, 0, 768, 768);
  c.setTransform(384, 0, 0, 384, 384, 384);
  c.strokeStyle = c.fillStyle = INK;
  draw(c);
});

export default (P: TrainProfile, trip?: Trip): CabModel => {
  const long = longHoodLeads(trip), read = createInstruments(P);
  const cab = new THREE.Group(), root = new THREE.Group();
  root.position.set(-EYE[0], -EYE[1], -EYE[2]);
  cab.add(root);

  const grain = grainMap(), wear = wearMap();
  const standard = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  // Half a century of hands on gloss paint: stains, runs, and chips down to the red lead.
  const stains = painted(1024, 1024, (c) => {
    c.fillStyle = "#fff"; c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 120; i++) {
      const at = Math.random() * 1024, up = Math.random() * 1024, s = 20 + Math.random() * 150, dark = 0.03 + Math.random() * 0.1;
      // Again over each edge, so that the tiles meet.
      for (const x of [at - 1024, at, at + 1024]) for (const y of [up - 1024, up, up + 1024]) {
        if (x < -s || x > 1024 + s || y < -s || y > 1024 + s) continue;
        const g = c.createRadialGradient(x, y, 0, x, y, s);
        g.addColorStop(0, `rgba(96,70,40,${dark})`); g.addColorStop(1, "rgba(96,70,40,0)");
        c.fillStyle = g; c.fillRect(x - s, y - s, s * 2, s * 2);
      }
    }
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(80,58,34,${0.02 + Math.random() * 0.05})`; c.fillRect(Math.random() * 1024, Math.random() * 900, 1 + Math.random() * 3, 20 + Math.random() * 110); }
    for (let i = 0; i < 26; i++) { c.fillStyle = Math.random() < 0.4 ? "rgba(92,40,30,0.8)" : "rgba(60,48,34,0.65)"; c.beginPath(); c.ellipse(Math.random() * 1024, Math.random() * 1024, 1 + Math.random() * 3.5, 1 + Math.random() * 5, Math.random() * 3, 0, 7); c.fill(); }
  });
  const paint = (color: number, roughness: number, side: THREE.Side = THREE.FrontSide) => standard(color, roughness, 0, { map: tile(stains, 1.4), roughnessMap: tile(wear, 1.6), bumpMap: tile(grain, 5), bumpScale: 0.05, side });
  const M = {
    cream: paint(0xcbb68c, 0.48), wall: paint(0xb09b70, 0.6, THREE.DoubleSide), pale: paint(0xd3c7a8, 0.5), ceiling: paint(0xb9ab88, 0.75, THREE.DoubleSide), dark: standard(0x14110e, 0.95, 0, { side: THREE.DoubleSide }), floor: standard(0x2a2521, 0.95),
    plateBlack: standard(0x1d1d22, 0.5, 0.1, { roughnessMap: tile(wear, 6) }), black: standard(0x0c0c0e, 0.4), cabinet: standard(0x0d0c0c, 0.36, 0.1, { roughnessMap: tile(wear, 3) }), rubber: standard(0x08090a, 0.9, 0, { side: THREE.DoubleSide }), gloss: standard(0x08080a, 0.18, 0.1, { roughnessMap: tile(wear, 9) }),
    steel: standard(0xb4b5b2, 0.38, 0.6, { roughnessMap: tile(wear, 2.3) }), chrome: standard(0xd9dbdc, 0.14, 1), alloy: standard(0xb9bbbd, 0.34, 0.7, { roughnessMap: tile(wear, 5) }), top: standard(0x8d8674, 0.6, 0.1, { roughnessMap: tile(wear, 3) }), grey: standard(0x58625d, 0.62, 0.1), unit: standard(0x1b1c20, 0.82),
    bronze: standard(0x7c5a33, 0.45, 0.45, { roughnessMap: tile(wear, 6) }), brass: standard(0xb08d3a, 0.35, 0.8), blue: standard(0x163a8e, 0.36, 0.1, { roughnessMap: tile(wear, 5) }), maroon: standard(0x4a1a18, 0.55), wood: standard(0x3b1713, 0.2, 0, { roughnessMap: tile(wear, 6) }), red: standard(0xb3202a, 0.35), hose: standard(0x5e5a50, 0.7, 0.2),
    white: standard(0xefeee6, 0.6, 0, { emissive: 0xefeee6, emissiveIntensity: 0.25 }), hand: standard(0x141416, 0.5), redHand: standard(0xc4231f, 0.6, 0, { emissive: 0xc4231f, emissiveIntensity: 0.2 }),
    // Out in the open: these mirror nothing of the cab, and are darker than their paint, as its light is bright.
    hood: new THREE.MeshLambertMaterial({ color: 0xa83c06, side: THREE.DoubleSide }), hoodDark: new THREE.MeshLambertMaterial({ color: 0x2a1a16, side: THREE.DoubleSide }), fin: new THREE.MeshLambertMaterial({ color: 0x702408 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
  };
  const { v, mesh, block, plate, bar, rod, slab, flat, screw } = cabKit(root, M, { deskY: LEDGE });
  /** Turned about its own axis from (radius, height) pairs, listed from the foot up. Stands on y unless `out`. */
  const lathe = (pts: Pt[], m: THREE.Material, at: Vec, parent: THREE.Object3D = root, out = false, sides = 56) => {
    // Three takes corners within a centimetre for one, so the edges are found on a part a hundred times the size.
    const g = toCreasedNormals(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * 100, b * 100)), sides), 0.72).scale(0.01, 0.01, 0.01), uv = g.getAttribute("uv"), round = Math.PI * 2 * Math.max(...pts.map(([a]) => a)), tall = Math.max(...pts.map(([, b]) => b)) - Math.min(...pts.map(([, b]) => b));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, uv.getY(i) * tall);
    g.userData.metric = true;
    return mesh(out ? g.rotateX(Math.PI / 2) : g, m, at, parent);
  };
  const tube = (points: Vec[], r: number, m: THREE.Material, parent: THREE.Object3D = root, n = 60) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(v), false, "catmullrom", 0.5), n, r, 10), m, [0, 0, 0], parent);
  const cut = (parent: THREE.Object3D, shape: THREE.Shape, depth: number, m: THREE.Material, z: number, bevel = 0.0012) => mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 10 }), m, [0, 0, z], parent);
  const rounded = (w: number, h: number, r: number) => new THREE.Shape().moveTo(-w / 2 + r, -h / 2).lineTo(w / 2 - r, -h / 2).quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r).lineTo(w / 2, h / 2 - r).quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2).lineTo(-w / 2 + r, h / 2).quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r).lineTo(-w / 2, -h / 2 + r).quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  /** A slotted head, `r` across, standing on its parent. */
  const head = (parent: THREE.Object3D, x: number, y: number, z: number, r: number, m: THREE.Material = M.bronze) => {
    lathe([[r, 0], [r * 0.95, r * 0.35], [r * 0.5, r * 0.6], [0, r * 0.68]], m, [x, y, z], parent, true, 20);
    mesh(block(r * 1.7, r * 0.24, r * 0.2, 0.0001), M.rubber, [x, y, z + r * 0.62], parent).rotation.z = x * 31 + y * 57;
  };

  // ── Instrument panel ───────────────────────────────────────────────────
  const panel = new THREE.Group();
  panel.rotation.set(-LEAN, TURN, 0, "YXZ");
  root.add(panel);
  {
    const half: Pt[] = [[0.2378, 0.0354], [0.239, 0.186], [0.2, 0.3045], [0.181, 0.3445], [0.16, 0.3622]];
    const s = new THREE.Shape(); s.moveTo(-half[0][0], half[0][1]); s.lineTo(...half[0]); s.lineTo(...half[1]); s.lineTo(...half[2]);
    s.quadraticCurveTo(0.187, 0.36, 0.155, 0.3622); s.lineTo(-0.15, 0.3622); s.quadraticCurveTo(-0.189, 0.36, -0.2, 0.3045); s.lineTo(-0.239, 0.186); s.closePath();
    cut(panel, s, 0.012, M.cream, -0.015, 0.003);
    const back = new THREE.Shape(); back.moveTo(-0.225, 0.036); back.lineTo(0.225, 0.036); back.lineTo(0.226, 0.184); back.lineTo(0.185, 0.3); back.lineTo(0.15, 0.35); back.lineTo(-0.15, 0.35); back.lineTo(-0.185, 0.3); back.lineTo(-0.226, 0.184); back.closePath();
    cut(panel, back, 0.1, M.wall, -0.115, 0);
    mesh(block(0.263, 0.008, 0.03, 0.002), M.steel, [0, 0.366, -0.004], panel);
    mesh(block(0.476, 0.004, 0.006, 0.001), M.dark, [0, 0.0355, -0.004], panel);
    for (const [x, y] of [[-0.1496, 0.349], [-0.0046, 0.35], [0.1412, 0.35], [-0.2247, 0.1782], [0.2238, 0.1821]]) head(panel, x, y, -0.0005, 0.0062);
    lathe([[0.0065, 0], [0.0065, 0.001], [0.003, 0.0012]], M.dark, [0.2234, 0.0659, 0], panel, true, 20);
    // Paint gone from the right-hand edge.
    const chip = new THREE.Shape([[0.168, 0.2705], [0.176, 0.262], [0.1925, 0.238], [0.183, 0.243], [0.172, 0.254]].map(([x, y]) => new THREE.Vector2(x, y)));
    mesh(new THREE.ShapeGeometry(chip), M.maroon, [0, 0, 0.0006], panel);
  }
  const PLATE = 0.118;
  /** Pointers are drawn along +x and turned to the scale's angle. */
  const pointer = (parent: THREE.Object3D, outline: Pt[], m: THREE.Material, z: number, at: Pt = [0, 0], hub = 0.0032) => {
    const g = new THREE.Group();
    g.position.set(...at, z);
    mesh(new THREE.ShapeGeometry(new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)))), m, [0, 0, 0], g);
    mesh(new THREE.CircleGeometry(hub, 20), m, [0, 0, 0.0002], g);
    parent.add(g);
    return (angle: number) => { g.rotation.z = -angle; };
  };
  /** A round instrument set in its bezel; `r` is its glass. */
  const instrument = (x: number, y: number, r: number, outer: number, map: THREE.Texture, bezel: THREE.Material, high = 0.011, base = 0.004) => {
    const g = new THREE.Group();
    g.position.set(x, y, base);
    panel.add(g);
    lathe([[outer, 0], [outer, high * 0.55], [outer * 0.985, high * 0.85], [outer * 0.94, high], [r * 1.05, high], [r, high * 0.8], [r, 0.001]], bezel, [0, 0, 0], g, true, 72);
    mesh(new THREE.CircleGeometry(r, 64), printed(map, 0.2), [0, 0, 0.0014], g);
    mesh(new THREE.CircleGeometry(r * 0.99, 56), M.glass, [0, 0, high * 0.75], g);
    return g;
  };
  const gaugePlate = (x: number, y: number, m: THREE.Material) => {
    const it = cut(panel, rounded(PLATE, PLATE, 0.006), 0.004, m, 0, 0.0008);
    it.position.set(x, y, 0);
    for (const s of [-1, 1]) for (const t of [-1, 1]) head(panel, x + s * 0.0495, y + t * 0.0495, 0.004, 0.0052, m === M.plateBlack ? M.bronze : M.steel);
    return it.geometry;
  };

  /** One of the two ten-bar gauges: `at` is how far out its numerals stand. */
  const tenBar = () => face("#111113", (c) => {
    c.lineWidth = 0.01;
    for (const r of [0.86, 0.72]) { c.beginPath(); c.arc(0, 0, r, angleOf(TEN_BAR, 0), angleOf(TEN_BAR, 10)); c.stroke(); }
    for (let i = 0; i <= 50; i++) { const big = i % 5 === 0; c.lineWidth = big ? 0.026 : 0.012; spoke(c, angleOf(TEN_BAR, i / 5), big ? 0.68 : 0.72, big ? 0.93 : 0.86); }
    for (let n = 1; n <= 10; n++) { const a = angleOf(TEN_BAR, n); say(c, String(n), Math.cos(a) * 0.57, Math.sin(a) * 0.57, 0.1); }
    say(c, "C.P.", 0, -0.4, 0.105, 700); unread(c, 0, -0.27, 0.7, 0.05);
    for (const [y, w] of [[0.2, 0.86], [0.285, 0.52], [0.365, 0.36]]) unread(c, 0, y, w, 0.045);
    c.lineWidth = 0.02; c.beginPath(); c.ellipse(0, 0.5, 0.1, 0.05, 0, 0, 7); c.stroke();
    say(c, "kg/cm²", 0, 0.68, 0.085);
  });
  gaugePlate(-0.1242, 0.242, M.plateBlack); gaugePlate(0, 0.121, M.plateBlack); gaugePlate(0.145, 0.121, M.plateBlack);
  const slim: Pt[] = [[-0.017, -0.001], [0.028, -0.0008], [0.0325, 0], [0.028, 0.0008], [-0.017, 0.001]];
  const cylinderDial = instrument(-0.1264, 0.2425, 0.0395, 0.0465, tenBar(), M.gloss), reservoirDial = instrument(0, 0.1215, 0.0395, 0.0465, tenBar(), M.gloss);
  const cylinder = pointer(cylinderDial, slim, M.white, 0.0034), reservoir = pointer(reservoirDial, slim, M.white, 0.0034);
  {
    // The upper one's hand is balanced by a round weight, the lower one's by a fishtail.
    const weight = mesh(new THREE.CircleGeometry(0.0052, 24), M.white, [0, 0, 0], cylinderDial.children.at(-1) as THREE.Group); weight.position.set(-0.0118, 0, 0.0003);
    mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.009, 0], [-0.0165, 0.0042], [-0.0165, -0.0042]].map(([a, b]) => new THREE.Vector2(a, b)))), M.white, [0, 0, 0.0003], reservoirDial.children.at(-1) as THREE.Group);
  }
  // Two hands and two scales, each rising from the bottom of the dial.
  const vacuumDial = instrument(0.1437, 0.1215, 0.0395, 0.0465, face("#111113", (c) => {
    for (const s of [-1, 1]) {
      c.save(); c.scale(s, 1); c.translate(0.06, 0);           // the left scale; mirrored for the right
      const at = (n: number) => angleOf(VACUUM, n);
      c.lineWidth = 0.01;
      for (const r of [0.86, 0.74]) { c.beginPath(); c.arc(-0.02, 0, r, at(0), at(76)); c.stroke(); }
      for (let n = 0; n <= 76; n += 2) { c.save(); c.translate(-0.02, 0); c.lineWidth = n % 10 ? 0.01 : 0.022; spoke(c, at(n), 0.74, 0.86); c.restore(); }
      for (let n = 10; n <= 70; n += 10) { const a = at(n); c.save(); c.translate(-0.02 + Math.cos(a) * 0.62, Math.sin(a) * 0.62); c.scale(s, 1); say(c, String(n), 0, 0, 0.085); c.restore(); }
      c.restore();
      unread(c, s * 0.33, -0.05, 0.2, 0.05); unread(c, s * 0.33, 0.07, 0.2, 0.05);
    }
    say(c, "C.P.", 0, -0.24, 0.1, 700); for (const [y, w] of [[0.2, 0.52], [0.29, 0.5], [0.37, 0.46]]) unread(c, 0, y, w, 0.04);
  }), M.gloss);
  const vacuumHand: Pt[] = [[0, -0.0011], [0.0262, -0.0008], [0.0268, 0], [0.0262, 0.0008], [0, 0.0011]];
  pointer(vacuumDial, vacuumHand, M.white, 0.0034, [-0.0036, 0.001], 0.0034)(deg(96)); pointer(vacuumDial, vacuumHand, M.white, 0.0034, [0.0036, 0.001], 0.0034)(deg(84));

  // The six-bar gauge on its engine-turned plate, a later addition.
  const turnedPlate = gaugePlate(-0.147, 0.12, standard(0xffffff, 0.3, 0.75, { map: painted(512, 512, (c) => {
    c.fillStyle = "#b9b9bb"; c.fillRect(0, 0, 512, 512);
    for (let r = 7; r >= -1; r--) for (let k = -1; k < 8; k++) {
      const [x, y] = [k * 74 + 20, r * 74 + 20];
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; c.fillStyle = i % 2 ? "rgba(238,238,240,0.5)" : "rgba(120,120,126,0.42)"; c.beginPath(); c.moveTo(x, y); c.arc(x, y, 50, a, a + 0.46); c.fill(); }
    }
  }), side: THREE.DoubleSide }));
  {
    // Its texture runs in metres; bring one copy onto the square.
    const uv = turnedPlate.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / PLATE + 0.5, uv.getY(i) / PLATE + 0.5);
  }
  const pipeDial = instrument(-0.1464, 0.12, 0.033, 0.0418, face("#17181d", (c) => {
    for (let n = 0; n <= 6; n++) { const a = angleOf(SIX_BAR, n); c.lineWidth = 0.022; spoke(c, a, 0.8, 0.97); say(c, String(n), Math.cos(a) * 0.64, Math.sin(a) * 0.64, 0.14); }
    c.fillStyle = "#c9c8c0"; c.fillRect(-0.13, 0.66, 0.4, 0.15);                          // a pale box, its print too small to read
    c.fillStyle = INK; unread(c, 0.02, -0.5, 0.22, 0.06); unread(c, 0, 0.93, 0.34, 0.05);
  }), M.chrome, 0.009, 0.0045);
  const pipe = pointer(pipeDial, [[-0.0125, -0.0017], [0, -0.0011], [0.0275, -0.0004], [0.0275, 0.0004], [0, 0.0011], [-0.0125, 0.0017]], M.redHand, 0.0034);

  // ── Ammeter: its hand swings from low on the face ──
  const AMP_R = 0.0535, PIVOT = 0.58;                         // the pivot below the middle, in face radii
  const ammeter = instrument(-0.002, 0.2634, AMP_R, 0.0608, face("#101014", (c) => {
    c.save(); c.translate(0, PIVOT);
    const at = (a: number) => angleOf(AMPS, a);
    for (const [from, to, colour] of [[0, 620, "#4f8a1e"], [620, 640, "#8f9a2c"], [640, 780, "#c9b73a"], [780, 1000, "#b8323c"]] as const) { c.strokeStyle = colour; c.lineWidth = 0.075; c.beginPath(); c.arc(0, 0, 0.885, at(from), at(to)); c.stroke(); }
    c.strokeStyle = INK;
    for (let n = 0; n <= 1000; n += 50) { const big = n % 200 === 0; c.lineWidth = big ? 0.03 : 0.017; spoke(c, at(n), 0.93, big ? 1.09 : 1.03); if (big && n) { const a = at(n); c.save(); c.translate(Math.cos(a) * 1.165, Math.sin(a) * 1.165); c.rotate(a + Math.PI / 2); say(c, String(n), 0, 0, 0.085); c.restore(); } }
    // The maker's round mark over the pivot, its lettering not legible.
    c.lineWidth = 0.02; for (const r of [0.2, 0.13]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); } unread(c, 0, 0, 0.36, 0.09); c.restore();
    say(c, "A", 0, 0.1, 0.2, 400);
  }), M.gloss, 0.012, 0);
  for (const [x, y] of [[0, 0.041], [-0.0325, -0.0265], [0.0325, -0.0265]]) lathe([[0.0032, 0], [0.003, 0.001], [0, 0.0014]], M.steel, [x, y, 0.0016], ammeter, true, 16);
  const amps = pointer(ammeter, [[0.0145, -0.0009], [0.047, -0.0006], [0.05, 0], [0.047, 0.0006], [0.0145, 0.0009]], M.white, 0.0036, [0, -PIVOT * AMP_R], 0.0001);

  // ── The bronze gauge, the lamp and the labels, none of them legible ──
  cut(panel, rounded(0.073, 0.073, 0.008), 0.007, M.bronze, 0, 0.0012).position.set(0.1295, 0.2633, 0);
  for (const s of [-1, 1]) for (const t of [-1, 1]) head(panel, 0.1295 + s * 0.0295, 0.2633 + t * 0.0295, 0.007, 0.0034, s > 0 && t > 0 ? M.steel : M.black);
  lathe([[0.0345, 0], [0.0345, 0.009], [0.033, 0.0105], [0.0238, 0.0035], [0.0238, 0.001]], M.bronze, [0.1295, 0.2633, 0.007], panel, true, 64);
  mesh(new THREE.CircleGeometry(0.024, 40), standard(0x2a323c, 0.12, 0.2), [0.1295, 0.2633, 0.0092], panel);
  const alert = standard(0xcfd0cb, 0.25, 0, { emissive: 0xffb648, emissiveIntensity: 0 });
  lathe([[0.0136, 0], [0.0136, 0.005], [0.0122, 0.0062], [0.0112, 0.0055], [0.0112, 0.001]], M.chrome, [0.0758, 0.2241, 0], panel, true, 40);
  lathe([[0.0112, 0.0012], [0.0078, 0.002], [0.0078, 0.005]], M.black, [0.0758, 0.2241, 0], panel, true, 40); lathe([[0.0076, 0.004], [0.0066, 0.0068], [0, 0.0082]], alert, [0.0758, 0.2241, 0], panel, true, 32);
  mesh(block(0.0225, 0.0095, 0.0014, 0.0003), standard(0x7a3a34, 0.55), [0.0758, 0.2057, 0.0007], panel); mesh(block(0.0375, 0.0105, 0.0014, 0.0003), standard(0x7a3a34, 0.55), [0.0758, 0.1955, 0.0007], panel);
  mesh(block(0.049, 0.0245, 0.0016, 0.0004), M.maroon, [0.13, 0.2036, 0.0008], panel);

  // ── Speed indicator on its stalk ───────────────────────────────────────
  const speedo = new THREE.Group();
  speedo.position.set(0.283, 0.4095, 0.053); speedo.rotation.y = deg(1.4);
  root.add(speedo);
  mesh(block(0.134, 0.191, 0.1, 0.006), M.grey, [0, 0, -0.05], speedo);
  const DIAL: Pt = [0.0015, 0.0245];
  lathe([[0.0558, 0], [0.0558, 0.005], [0.0545, 0.0065], [0.0524, 0.0058], [0.0518, 0.001]], M.gloss, [...DIAL, 0], speedo, true, 72);
  mesh(new THREE.CircleGeometry(0.0522, 64), printed(face("#d9d5c2", (c) => {
    c.strokeStyle = c.fillStyle = "#26241f";
    for (let n = 0; n <= 120; n += 5) { const big = n % 10 === 0, a = angleOf(SPEED, n); c.lineWidth = big ? 0.034 : 0.022; spoke(c, a, big ? 0.88 : 0.915, big ? 0.965 : 0.94); if (n % 20 === 0) say(c, String(n), Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.125, 400); }
    say(c, "km/h", -0.01, 0.29, 0.115, 400);
    c.strokeStyle = "#b8332c"; c.lineWidth = 0.02; spoke(c, angleOf(SPEED, 105), 0.33, 0.965);
  }), 0.2), [...DIAL, 0.0012], speedo);
  const kmh = pointer(speedo, [[-0.011, -0.0009], [0.012, -0.0013], [0.012, -0.0024], [0.034, -0.0013], [0.043, 0], [0.034, 0.0013], [0.012, 0.0024], [0.012, 0.0013], [-0.011, 0.0009]], M.hand, 0.0042, DIAL, 0.0038);
  mesh(new THREE.CircleGeometry(0.0515, 56), M.glass, [...DIAL, 0.0052], speedo);
  lathe([[0.0092, 0], [0.0092, 0.008], [0.007, 0.0115], [0, 0.013]], M.chrome, [0, 0.0875, 0.001], speedo, true, 32);
  for (const x of [-0.034, 0.034]) lathe([[0.0046, 0], [0.004, 0.003], [0, 0.0045]], M.chrome, [x, 0.077, 0], speedo, true, 20);
  mesh(block(0.081, 0.0125, 0.006, 0.0025), M.black, [0.007, -0.0365, 0.003], speedo); mesh(block(0.012, 0.022, 0.007, 0.003), M.black, [0.041, -0.031, 0.003], speedo);
  mesh(block(0.0445, 0.0212, 0.0012, 0.0008), M.steel, [0.002, -0.0745, 0.0004], speedo);
  mesh(plate(0.041, 0.0178), printed(painted(410, 178, (c) => { c.fillStyle = "#0d0d0f"; c.fillRect(0, 0, 410, 178); c.fillStyle = "#b9bab6"; for (const [x, w] of [[52, 130], [216, 104]]) { c.globalAlpha = 0.8; c.fillRect(x, 14, w, 18); c.globalAlpha = 0.35; for (let i = 0; i < 3; i++) c.fillRect(x, 52 + i * 40, w, 22); } }), 0.1), [0.002, -0.0745, 0.0014], speedo);
  for (const x of [-0.0385, 0.0445]) mesh(block(0.014, 0.0035, 0.002, 0.0005), M.black, [x, -0.092, 0.0004], speedo);
  // Above it another housing of the same width, cut off by the photograph; its face is left blank.
  mesh(block(0.046, 0.05, 0.03, 0.004), M.grey, [-0.006, 0.12, -0.045], speedo); mesh(block(0.127, 0.15, 0.1, 0.005), M.grey, [0, 0.2125, -0.05], speedo);
  lathe([[0.0558, 0], [0.0558, 0.005], [0.0545, 0.0065], [0.0524, 0.0058], [0.0518, 0.001]], M.gloss, [0, 0.202, 0], speedo, true, 72); mesh(new THREE.CircleGeometry(0.0522, 56), standard(0x0f1218, 0.12, 0.2), [0, 0.202, 0.001], speedo);
  for (const [x, y] of [[-0.02, 0.112], [0.006, 0.108], [0.005, 0.124]]) head(speedo, x, y, -0.03, 0.005, M.steel);
  // The drive below: a metal cylinder, its plug and cable, and a black flexible lead beside it.
  lathe([[0.0335, 0], [0.036, 0.008], [0.036, 0.1], [0.037, 0.112]], M.alloy, [0.287, 0.195, 0]); lathe([[0.02, 0], [0.024, 0.03], [0.022, 0.055], [0.026, 0.058], [0.026, 0.068]], M.rubber, [0.291, 0.128, 0]);
  tube([[0.291, 0.13, 0], [0.289, 0.09, 0], [0.278, 0.05, -0.02], [0.262, 0.01, -0.06], [0.25, -0.1, -0.09]], 0.012, M.rubber);
  tube([[0.345, 0.3, 0], [0.341, 0.27, 0], [0.336, 0.2, -0.01], [0.33, 0.12, -0.02], [0.318, 0.03, -0.05]], 0.0035, M.rubber); { const g = lathe([[0.0045, -0.05], [0.0125, 0], [0.0125, 0.022], [0.009, 0.03]], M.black, [0.341, 0.285, 0.002]); g.rotation.z = -0.08; }

  // ── Train-protection unit across the top, 0.603 m long ─────────────────
  const unit = new THREE.Group();
  {
    const x = new THREE.Vector3(0.984, 0.033, 0.173).normalize(), z = x.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), y = z.clone().cross(x);
    unit.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z));
    unit.position.set(-0.399, 0.39, -0.152);
    root.add(unit);
    mesh(block(0.606, 0.042, 0.12, 0.0012), M.unit, [0.2935, 0.0036, -0.0612], unit);
    mesh(block(0.603, 0.0335, 0.004, 0.0008), M.pale, [0.2935, -0.0005, 0], unit);
    mesh(block(0.598, 0.034, 0.1, 0.003), M.cream, [0.2965, -0.036, -0.062], unit);
    const part = (x0: number, x1: number, h0: number, h1: number, m: THREE.Material, d = 0.0015) => mesh(block(x1 - x0, h1 - h0, d, 0.0006), m, [(x0 + x1) / 2, (h0 + h1) / 2, 0.002 + d / 2], unit);
    for (const [a, b, m] of [[0.014, 0.03, M.black], [0.199, 0.2145, M.black], [0.225, 0.2405, M.black], [0.251, 0.267, M.black], [0.277, 0.2935, M.red], [0.356, 0.3705, M.black]] as const) { part(a, b, -0.014, 0.0145, M.black); part(a + 0.002, b - 0.002, -0.012, 0.002, m, 0.006); }
    part(0.046, 0.0768, -0.01, 0.0105, standard(0x1a2028, 0.15)); part(0.1525, 0.1885, -0.01, 0.0105, standard(0x0d2a22, 0.15));
    for (const a of [0.097, 0.115, 0.133]) { lathe([[0.005, 0], [0.005, 0.003], [0.003, 0.0038], [0.003, 0.001]], M.steel, [a, 0, 0.002], unit, true, 24); mesh(new THREE.CircleGeometry(0.003, 16), M.black, [a, 0, 0.0036], unit); }
    for (const a of [0.3105, 0.337]) { lathe([[0.0115, 0], [0.0112, 0.007], [0.0085, 0.012], [0, 0.013]], M.black, [a, -0.001, 0.002], unit, true, 32); }
    part(0.3815, 0.5565, -0.0125, 0.0125, M.black);
    for (const a of [0.396, 0.408, 0.4335, 0.458, 0.47, 0.495, 0.507, 0.5195, 0.546]) { mesh(block(0.0085, 0.017, 0.004, 0.0015), M.gloss, [a, 0, 0.0045], unit); mesh(block(0.0042, 0.0052, 0.0004, 0.0002), M.white, [a, 0, 0.0067], unit); }
    screw(unit, 0.5705, -0.0005, 0.002);
    // The pictograms on the dark strip above, as blurs of the right size.
    mesh(plate(0.6, 0.0065), printed(painted(2400, 26, (c) => { c.fillStyle = "#c7cacc"; c.globalAlpha = 0.5; for (const [a, w] of [[18, 5], [88, 5], [106, 3], [124, 6], [203, 11], [230, 9], [252, 26], [283, 10], [308, 5], [334, 4], [360, 7], [392, 3], [425, 10], [457, 12], [502, 12], [571, 9]]) c.fillRect(a * 4, 8, w * 4, 9); }), 0.15, true), [0.2935, 0.0203, 0.0004], unit);
    for (const a of [0.03, 0.19, 0.31, 0.45, 0.58]) screw(unit, a, -0.044, -0.0115);
    // Its small companion with the red button, standing on the left end.
    const box = new THREE.Group(); box.position.set(0.066, 0.0825, 0.09); box.rotation.x = deg(-16); unit.add(box);
    mesh(block(0.113, 0.05, 0.13, 0.002), M.cream, [0, 0, -0.065], box); mesh(block(0.1135, 0.0085, 0.131, 0.0015), M.unit, [0, 0.0215, -0.0648], box);
    for (const a of [-0.0465, -0.0285, -0.0115]) { lathe([[0.0062, 0], [0.0062, 0.003], [0.0045, 0.0036], [0.0045, 0.0005]], M.steel, [a, -0.0075, 0], box, true, 24); mesh(new THREE.CircleGeometry(0.0045, 18), M.black, [a, -0.0075, 0.0008], box); }
    lathe([[0.017, 0], [0.017, 0.004], [0.0135, 0.0065]], M.chrome, [0.0165, 0.0015, 0], box, true, 36); lathe([[0.013, 0.004], [0.013, 0.011], [0.0105, 0.014], [0, 0.0148]], M.red, [0.0165, 0.0015, 0], box, true, 36);
    for (const a of [-0.05, 0.05]) screw(box, a, 0.0215, 0.0008);
    for (const [zz, yy] of [[-0.035, -0.002], [-0.08, -0.008]]) { const g = new THREE.Group(); g.position.set(0.0566, yy, zz); g.rotation.y = Math.PI / 2; box.add(g); head(g, 0, 0, 0, 0.004); }
  }

  // ── Desk: a ledge under the panel, a wing to the left, a tongue at the right ──
  const EDGE: Plan = [[0.26, -0.02], [0.2514, 0.3], [0.244, 0.307], [0.217, 0.2985], [0.199, 0.274], [0.1955, 0.192], [0.186, 0.185], [0.0254, 0.1508], [-0.16, 0.1335], [-0.176, 0.143], [-0.187, 0.194], [-0.192, 0.288], [-0.197, 0.365], [-0.208, 0.394], [-0.235, 0.414], [-0.28, 0.428], [-0.33, 0.43], [LEFT, 0.43], [LEFT, -0.3], [0.26, -0.3]];
  slab(EDGE, LEDGE, 0.03, 0.003, M.cream, undefined, 0.004);
  tube(EDGE.slice(1, 17).map(([x, z]): Vec => [x, LEDGE - 0.004, z + 0.001]), 0.0042, M.steel, root, 160);
  mesh(block(0.1, 0.032, 0.05, 0.004), M.cream, [-0.13, -0.012, 0.09]);
  const desk = flat(0, 0);
  lathe([[0.0165, 0], [0.0155, 0.018], [0.0125, 0.0215], [0, 0.022]], M.black, [-0.1454, LEDGE, 0.0514]);
  lathe([[0.0135, 0], [0.0135, 0.008], [0.0115, 0.009], [0.0115, 0.019], [0.0165, 0.021], [0.0172, 0.027], [0.014, 0.0315], [0, 0.033]], M.chrome, [-0.0738, LEDGE, 0.0427]);
  lathe([[0.038, 0], [0.036, 0.003], [0.017, 0.0065], [0.0125, 0.008], [0.0125, 0.02], [0.011, 0.0225], [0, 0.023]], M.alloy, [0.1168, LEDGE, 0.0546]);
  for (const [x, z] of [[-0.0796, 0.0895], [0.1168, 0.0835]]) { mesh(block(0.052, 0.0062, 0.0014, 0.0004), M.brass, [x, -z, 0.0005], desk); mesh(block(0.036, 0.0042, 0.0004, 0.0001), standard(0x2c6a4e, 0.4), [x, -z, 0.0014], desk); }
  for (const [x, z] of [[-0.118, 0.073], [-0.045, 0.072], [0.055, 0.082]]) mesh(new THREE.CircleGeometry(0.0022, 12), M.dark, [x, -z, 0.0003], desk);
  // Brass lever on the tongue, a dark strip before it, and the blue valve it works underneath.
  mesh(block(0.03, 0.014, 0.022, 0.002), M.brass, [0.2195, LEDGE + 0.007, 0.176]); { const g = mesh(block(0.0155, 0.007, 0.062, 0.002), M.brass, [0.2175, LEDGE + 0.013, 0.206]); g.rotation.x = 0.16; }
  mesh(block(0.036, 0.0042, 0.0006, 0.0002), M.maroon, [0.227, -0.244, 0.0003], desk);
  lathe([[0.0145, -0.056], [0.016, -0.05], [0.0168, 0.0]], M.blue, [0.2225, 0.003, 0.25], root, false, 8); lathe([[0, -0.079], [0.0125, -0.074], [0.0165, -0.063], [0.0135, -0.051]], M.blue, [0.2225, 0.0, 0.25]); rod([0.2225, -0.075, 0.25], [0.219, -0.16, 0.25], 0.0035, M.hose);
  // Under the desk: dark, with its pipes.
  mesh(new THREE.BoxGeometry(0.72, 1.4, 0.02), M.dark, [-0.09, -0.69, -0.12]); mesh(new THREE.BoxGeometry(0.02, 1.36, 0.42), M.dark, [0.262, -0.68, 0.06]);
  mesh(block(0.045, 1.35, 0.03, 0.003), M.wall, [0.232, -0.69, 0.04]); mesh(new THREE.BoxGeometry(0.03, 1.38, 0.62), M.dark, [-0.36, -0.68, 0.13]);
  for (const [x, z, y] of [[-0.14, -0.05, -0.2], [-0.1, -0.04, -0.28], [0.02, -0.06, -0.24]]) tube([[x, 0, z], [x + 0.02, y, z], [x - 0.09, y - 0.13, z + 0.02], [x - 0.22, y - 0.2, z]], 0.007, standard(0x1f3029, 0.6));
  rod([0.09, 0, -0.07], [0.09, -1.3, -0.07], 0.013, M.hose); rod([0.13, 0, -0.06], [0.135, -1.3, -0.06], 0.01, M.hose);

  // ── Controller: black cabinet, reverser drum, handwheel on its cone ────
  mesh(block(0.276, 1.32, 0.226, 0.008), M.cabinet, [0.4085, -0.669, 0.051]);
  mesh(block(0.262, 0.005, 0.213, 0.0015), M.top, [0.4085, -0.0065, 0.0525]);
  mesh(block(0.222, 0.6, 0.006, 0.002), M.cabinet, [0.41, -0.34, 0.165]);
  const lid = flat(0, 0, -0.004);
  for (const [x, z] of [[0.2909, 0.1422], [0.531, 0.1394], [0.5338, -0.0398], [0.3009, -0.0403]]) head(lid, x, -z, 0, 0.0066, M.steel);
  for (const x of [0.327, 0.5]) { const g = new THREE.Group(); g.position.set(x, -0.066, 0.168); root.add(g); head(g, 0, 0, 0, 0.0058, M.steel); }
  const CONE: Pt = [0.446, 0.041];
  {
    // The quadrant under the wheel: a dark arc with a few marks, none legible, and a red ring by its end.
    const arc = new THREE.Shape(); arc.absarc(0, 0, 0.0745, deg(-188), deg(-84), false); arc.absarc(0, 0, 0.0655, deg(-84), deg(-188), true); arc.closePath();
    mesh(new THREE.ShapeGeometry(arc, 40), standard(0x24231f, 0.6), [CONE[0], -CONE[1], 0.0005], lid);
    for (const a of [-181, -172, -100, -90]) { const m = mesh(block(0.0012, 0.0058, 0.0003, 0.0001), M.steel, [CONE[0] + Math.cos(deg(a)) * 0.07, -CONE[1] + Math.sin(deg(a)) * 0.07, 0.0008], lid); m.rotation.z = deg(a) - Math.PI / 2; }
    mesh(new THREE.RingGeometry(0.0028, 0.0052, 24), M.red, [CONE[0] - 0.002, -CONE[1] - 0.087, 0.0006], lid);
  }
  lathe([[0.0495, 0], [0.0495, 0.009], [0.047, 0.014], [0.0262, 0.074], [0.0225, 0.0775]], M.alloy, [CONE[0], -0.004, CONE[1]], root, false, 72);
  head(lid, CONE[0] - 0.006, -CONE[1] - 0.0495, 0.012, 0.003, M.black);
  const wheel = new THREE.Group();
  wheel.position.set(CONE[0], 0, CONE[1]);
  root.add(wheel);
  mesh(new THREE.TorusGeometry(0.1195, 0.0102, 20, 96).rotateX(Math.PI / 2), M.wood, [0, 0.136, 0], wheel);
  lathe([[0.0225, 0.0735], [0.0225, 0.09], [0.018, 0.096], [0, 0.097]], standard(0x3a2a22, 0.5, 0.2), [0, 0, 0], wheel);
  for (const a of [78, 205, 332]) {
    // Flat spokes from the hub up to the rim.
    const [cx, cz] = [Math.cos(deg(a)), -Math.sin(deg(a))], s = new THREE.Group();
    const it = new THREE.Mesh(block(0.019, 0.098, 0.005, 0.002), M.alloy), from = v([cx * 0.018, 0.088, cz * 0.018]), to = v([cx * 0.112, 0.132, cz * 0.112]);
    it.position.copy(from).lerp(to, 0.5); it.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize()); it.castShadow = it.receiveShadow = true; s.add(it); wheel.add(s);
    lathe([[0.004, 0], [0.0036, 0.002], [0, 0.003]], M.steel, [cx * 0.1195, 0.1455, cz * 0.1195], wheel, false, 12);
  }
  // The reverser: a drum with its handle to the left and a key in its right side.
  lathe([[0.0385, 0], [0.0385, 0.005], [0.036, 0.012], [0.0345, 0.062], [0.033, 0.0655], [0, 0.0665]], M.alloy, [0.347, -0.004, -0.013], root, false, 64);
  bar([0.315, 0.056, -0.008], [0.236, 0.0535, 0.004], 0.0172, 0.0172, M.black, 0.008); lathe([[0.0042, 0], [0.0042, 0.001], [0, 0.0011]], M.dark, [0.338, 0.0155, 0.0238], root, true, 16);
  bar([0.381, 0.038, -0.014], [0.411, 0.036, -0.012], 0.013, 0.012, M.black, 0.003); for (const [x, z] of [[0.3, -0.017], [0.303, 0.012], [0.311, -0.034]]) head(lid, x, -z, 0, 0.0045, M.black);

  // ── Brake pillar at the left ───────────────────────────────────────────
  mesh(new THREE.ExtrudeGeometry(new THREE.Shape(([[-0.43, 0.2], [-0.33, 0.268], [-0.29, 0.262], [-0.189, 0.2], [-0.172, 0.12], [-0.2, 0.02], [-0.43, 0.0]] as Pt[]).map(([x, z]) => new THREE.Vector2(x, -z))), { depth: 0.009, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.001, bevelSegments: 2 }).rotateX(-Math.PI / 2), M.cream, [0, LEDGE, 0]);
  const pillar = new THREE.Group();
  pillar.position.set(-0.3145, 0, 0.084); pillar.rotation.y = deg(-13);
  root.add(pillar);
  const PAD = LEDGE + 0.01, own = (g: THREE.BufferGeometry, m: THREE.Material, at: Vec) => mesh(g, m, at, pillar);
  own(block(0.174, 0.006, 0.158, 0.0025), M.cream, [0, 0.197, 0]);
  for (const [x, z] of [[-0.06, 0.073], [0.076, 0.073], [-0.06, -0.06], [0.076, -0.06]]) lathe([[0.0095, PAD], [0.0095, 0.194]], M.cream, [x, 0, z], pillar, false, 24);
  lathe([[0.0605, 0.2], [0.0615, 0.203], [0.0615, 0.23], [0.058, 0.2375], [0.041, 0.24], [0.041, 0.2585], [0.038, 0.2625], [0.032, 0.264], [0.032, 0.284], [0.03, 0.286]], M.cream, [0.008, 0, 0.01], pillar, false, 64);
  lathe([[0.0305, 0.286], [0.031, 0.288], [0.031, 0.314], [0.0285, 0.3175], [0, 0.3185]], M.alloy, [0.008, 0, 0.01], pillar, false, 56); mesh(block(0.02, 0.003, 0.008, 0.001), M.steel, [0.008, 0.3195, 0.01], pillar);
  const lever = new THREE.Group();
  lever.position.set(0.008, 0.252, 0.01);
  pillar.add(lever);
  {
    // Lies along its own +x, rising to the ball.
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0058, 0.0068, 0.086, 20), M.chrome); arm.position.set(0.076, 0.029, 0); arm.rotation.z = -Math.PI / 2 + Math.atan2(0.046, 0.072); arm.castShadow = true; lever.add(arm);
    mesh(new THREE.SphereGeometry(0.0192, 40, 28), M.gloss, [0.1215, 0.058, 0], lever);
  }
  // The valve's castings: a drum with its domed cover to the Driver, a foot, and the boxes at its side.
  const valve = new THREE.Group();
  valve.position.set(-0.29, 0, 0.09); valve.rotation.y = deg(-6);
  root.add(valve);
  lathe([[0.043, -0.02], [0.047, -0.012], [0.05, 0], [0.05, 0.118], [0.0475, 0.127], [0.039, 0.136], [0.022, 0.141], [0, 0.1425]], M.cream, [-0.002, 0.143, 0.01], valve, true, 64);
  lathe([[0.0125, 0], [0.012, 0.003], [0.0095, 0.004], [0.009, 0.002]], M.cream, [-0.01, 0.137, 0.1505], valve, true, 32);
  for (const [x, y] of [[-0.038, 0.153], [0.033, 0.149]]) lathe([[0.0058, 0], [0.0058, 0.0008], [0, 0.0009]], M.dark, [x, y, 0.1465], valve, true, 20);
  lathe([[0.033, PAD], [0.0315, PAD + 0.006], [0.029, PAD + 0.012], [0.029, 0.12]], M.cream, [0.004, 0, 0.112], valve, false, 40);
  own(block(0.09, 0.13, 0.1, 0.008), M.cream, [0.03, 0.112, 0.0]); own(block(0.05, 0.05, 0.06, 0.01), M.cream, [0.075, 0.165, -0.01]);
  own(block(0.072, 0.09, 0.064, 0.007), M.cream, [0.139, 0.112, 0.03]); own(block(0.004, 0.094, 0.068, 0.001), M.pale, [0.107, 0.112, 0.03]); for (const y of [0.09, 0.125]) own(block(0.074, 0.0022, 0.066, 0.0008), M.wall, [0.139, y, 0.03]);
  lathe([[0.0135, PAD], [0.0135, 0.07], [0.0105, 0.071], [0.0105, 0.079], [0, 0.08]], M.cream, [0.119, 0, 0.06], pillar, false, 28); tube([[0.14, 0.07, 0.02], [0.163, 0.058, 0.03], [0.16, 0.045, 0.045]], 0.013, M.black, pillar, 20);

  // ── The blue valve for the locomotive's own brake ──────────────────────
  {
    const g = new THREE.Group(); g.position.set(-0.325, LEDGE, 0.352); g.rotation.y = deg(-6); root.add(g);
    mesh(block(0.102, 0.011, 0.106, 0.003), M.blue, [0, 0.0055, 0.004], g); for (const [x, z] of [[0.034, -0.032], [0.034, 0.041]]) lathe([[0.0062, 0.011], [0.0058, 0.0125], [0, 0.013]], M.steel, [x, 0, z], g, false, 20);
    lathe([[0.034, 0.011], [0.032, 0.02], [0.032, 0.052], [0.0365, 0.055], [0.0365, 0.074], [0.034, 0.0775], [0, 0.079]], M.blue, [-0.0115, 0, -0.012], g, false, 48);
    lathe([[0.012, 0.079], [0.012, 0.081], [0.0072, 0.0812], [0.0072, 0.087], [0, 0.0875]], M.steel, [-0.0115, 0, -0.012], g, false, 6);
const handle = new THREE.Group(); handle.position.set(-0.0115, 0.063, -0.012); handle.rotation.y = deg(29); g.add(handle);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.011, 0.075, 28), M.chrome); arm.rotation.x = Math.PI / 2; arm.position.z = 0.06; arm.castShadow = true; handle.add(arm); mesh(new THREE.CylinderGeometry(0.0128, 0.0128, 0.014, 28).rotateX(Math.PI / 2), M.black, [0, 0, 0.104], handle);
  }

  // ── Behind the panel: a bracket, conduits, and the wiper's motor on the sill ──
  {
    const tab = new THREE.Shape().moveTo(-0.027, -0.04).lineTo(0.027, -0.04).lineTo(0.027, 0.004).absarc(0, 0.004, 0.027, 0, Math.PI, false).closePath();
    cut(root, tab, 0.005, M.cream, -0.07, 0.001).position.set(-0.2445, 0.219, -0.072); mesh(block(0.022, 0.034, 0.014, 0.005), M.steel, [-0.247, 0.217, -0.06]); mesh(block(0.022, 0.014, 0.01, 0.003), M.alloy, [-0.23, 0.215, -0.058]);
    tube([[-0.165, 0.37, -0.1], [-0.18, 0.335, -0.09], [-0.216, 0.275, -0.085], [-0.262, 0.23, -0.09], [-0.3, 0.19, -0.1], [-0.31, 0.06, -0.12]], 0.0095, M.hose); tube([[-0.26, 0.2, -0.06], [-0.25, 0.17, -0.05], [-0.247, 0.13, -0.05], [-0.25, 0.05, -0.05]], 0.0095, M.hose);
    mesh(block(0.05, 0.045, 0.02, 0.002), M.cream, [-0.33, 0.345, -0.17]);
    const motor = new THREE.Group(); motor.position.set(0.085, 0.47, -0.33); motor.rotation.z = deg(17); root.add(motor);
    mesh(block(0.115, 0.075, 0.05, 0.006), M.grey, [-0.005, -0.005, -0.02], motor); lathe([[0.034, 0], [0.036, 0.005], [0.036, 0.085], [0.029, 0.095], [0, 0.097]], M.grey, [0.05, 0.004, -0.018], motor).rotation.z = -Math.PI / 2;
    for (const [x, y, r] of [[0.02, -0.03, 0.017], [0.02, -0.03, 0.011], [-0.018, 0.01, 0.005], [0.045, -0.008, 0.005], [-0.045, -0.028, 0.005]] as const) lathe([[r, 0], [r, 0.004], [r * 0.6, 0.005], [0, 0.0052]], r === 0.017 ? M.grey : M.black, [x, y, 0.005], motor, true, 28);
    for (const y of [-0.03, 0.028]) tube([[-0.055, y, 0], [-0.085, y - 0.004, 0.004], [-0.11, y - 0.03, 0.004]], 0.004, standard(0x1d5a48, 0.5), motor, 24);
  }

  // ── Walls. The windows are the exterior's own, seen from within ─────────
  /** From the locomotive's own (right, up, behind) to the panel's metres. */
  const inCab = (right: number, up: number, behind: number): Vec => [right - PLACE.right, up - PLACE.up, behind - PLACE.behind];
  const ceilingAt = (z: number) => 4.3 - 0.19 * z * z;
  for (const rear of [false, true]) for (const s of [-1, 1]) {
    const turn = (ps: Pt[]) => (s > 0 ? ps : ps.map(([a, b]): Pt => [-a, b]).reverse()), wall = new THREE.Shape(turn([[0, 3.42], [1.47, 3.42], [1.47, 3.9], [1.1, ceilingAt(1.1)], [0.6, ceilingAt(0.6)], [0, 4.3]]).map((p) => new THREE.Vector2(...p)));
    const pane = new THREE.Shape(), ps = turn(WINDSCREEN), n = ps.length;
    ps.forEach((p, i) => { const a = ps[(i + n - 1) % n], b = ps[(i + 1) % n], q = (o: Pt): Pt => [p[0] + (o[0] - p[0]) * 0.32, p[1] + (o[1] - p[1]) * 0.32], [ax, ay] = q(a), [bx, by] = q(b); if (i) pane.lineTo(ax, ay); else pane.moveTo(ax, ay); pane.quadraticCurveTo(p[0], p[1], bx, by); });
    pane.closePath();
    wall.holes.push(pane);
    const lay = (g: THREE.BufferGeometry, m: THREE.Material, back: number) => {
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) { const at = windscreenAt(p.getY(i), p.getX(i)) + back - p.getZ(i); p.setXYZ(i, ...inCab(p.getX(i), p.getY(i), rear ? 6.38 - at : at)); }
      g.computeVertexNormals();
      mesh(g, m);
    };
    lay(new THREE.ShapeGeometry(wall, 6), M.wall, 0.045); lay(new THREE.PlaneGeometry(1.47, 1.67).translate((s * 1.47) / 2, 2.585, 0), M.wall, 0.045);
    // The rubber round the glass, as deep as the wall.
    const rimPts = pane.getPoints(6), rim = new THREE.BufferGeometry(), pos: number[] = [], index: number[] = [];
    rimPts.forEach((p, i) => { pos.push(p.x, p.y, 0.05, p.x, p.y, -0.012); if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i); });
    rim.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); rim.setAttribute("uv", new THREE.Float32BufferAttribute(pos.slice(0, (pos.length / 3) * 2), 2)); rim.setIndex(index);
    lay(rim, M.rubber, 0.045);
    if (!rear) { const c = new THREE.CatmullRomCurve3(rimPts.slice(0, -1).map((p) => v(inCab(p.x, p.y, windscreenAt(p.y, p.x) + 0.052))), true, "catmullrom", 0.1); mesh(new THREE.TubeGeometry(c, 140, 0.011, 8, true), M.rubber); }
  }
  // The wiper, its arm rising to the left outside the glass.
  bar(inCab(-0.968, 3.603, windscreenAt(3.6, 0.97) - 0.03), inCab(-1.05, 3.637, windscreenAt(3.64, 1.05) - 0.03), 0.016, 0.008, M.steel, 0.003); bar(inCab(-1.05, 3.637, windscreenAt(3.64, 1.05) - 0.035), inCab(-1.31, 3.73, windscreenAt(3.73, 1.31) - 0.035), 0.007, 0.005, M.steel, 0.002);
  for (const side of [-1, 1]) {
    // The Driver's window on the left is by this desk; the one opposite belongs to the other desk.
    const x = side < 0 ? LEFT : RIGHT, z = (s: number) => (side < 0 ? s : 6.38 - s) - PLACE.behind, y = (up: number) => up - PLACE.up, order = (a: number, b: number): Pt => (z(a) < z(b) ? [z(a), z(b)] : [z(b), z(a)]);
    const [w0, w1] = order(2.36, 3.35), wall = new THREE.Shape([[z(2.27), y(1.75)], [z(4.11), y(1.75)], [z(4.11), y(3.95)], [z(2.27), y(3.95)]].map(([a, b]) => new THREE.Vector2(a, b)));
    // Its front edge leans back with the windscreen.
    const hole = new THREE.Path([[2.36, 3.14], [2.36, 3.5], [2.47, 3.87], [3.35, 3.87], [3.35, 3.14]].map(([a, b]) => new THREE.Vector2(z(a), y(b))));
    wall.holes.push(hole);
    mesh(new THREE.ExtrudeGeometry(wall, { depth: 0.035, bevelEnabled: false }).rotateY(-Math.PI / 2), M.wall, [side < 0 ? x : x + 0.035, 0, 0]);
    const mid = (w0 + w1) / 2 + 0.02 * side;
    const sash = standard(0x4b463a, 0.5, 0.3), across = order(2.48, 3.35), back = z(3.35);
    for (const [a, b, c, d] of [[w0, w1, 3.125, 3.15], [...across, 3.86, 3.88], [back - 0.012, back + 0.012, 3.14, 3.87], [mid - 0.018, mid + 0.018, 3.14, 3.87]]) mesh(new THREE.BoxGeometry(0.045, d - c, b - a), sash, [x + side * 0.012, y((c + d) / 2), (a + b) / 2]);
    rod([x + side * 0.012, y(3.14), z(2.36)], [x + side * 0.012, y(3.5), z(2.36)], 0.012, sash); rod([x + side * 0.012, y(3.5), z(2.36)], [x + side * 0.012, y(3.87), z(2.47)], 0.012, sash);
    // The post at the corner, and the cab door behind it.
    mesh(block(0.05, 0.42, 0.06, 0.006), M.cream, [x - side * 0.02, y(3.3), z(2.325)]);
    const [d0, d1] = order(3.47, 4.02); for (const [a, b, c, d] of [[d0, d0 + 0.02, 1.75, 3.45], [d1 - 0.02, d1, 1.75, 3.45], [d0, d1, 3.43, 3.45]]) mesh(new THREE.BoxGeometry(0.012, d - c, b - a), M.cream, [x - side * 0.004, y((c + d) / 2), (a + b) / 2]);
  }
  {
    // Bulkhead right of the desk: a cupboard front with a bead, two doors and a framed recess.
    const wide = 1.5, x0 = 0.3, front = new THREE.Group(); front.position.set(0, 0, BULKHEAD); root.add(front);
    const put = (x: number, y: number, w: number, h: number, d: number, m: THREE.Material, r = 0.003) => mesh(block(w, h, d, r), m, [x, y, d / 2], front);
    mesh(block(wide, 1.92, 0.04, 0.003), M.wall, [x0 + wide / 2, -0.4, -0.02], front);
    { const sill = mesh(block(wide, 0.012, 0.16, 0.003), M.wall, [x0 + wide / 2, 0.585, -0.075], front); sill.rotation.x = 0.6; }
    put(x0 + wide / 2, 0.1875, wide, 0.009, 0.008, M.wall); for (let x = 0.446; x < x0 + wide; x += 0.126) head(front, x, 0.2105, 0, 0.005);
    for (const a of [0.5875, 0.84]) { put(a, -0.01, 0.233, 0.33, 0.006, M.cream, 0.012); for (const d of [-0.079, 0.079]) head(front, a + d, 0.133, 0.006, 0.0062); }
    lathe([[0.0122, -0.3], [0.0122, 0.09], [0.008, 0.1], [0, 0.102]], M.cream, [0.712, 0, 0.012], front, false, 20); for (const y of [0.058, 0.083]) { const it = mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.22, 8), M.cream, [0.83, y, 0.012], front); it.rotation.z = Math.PI / 2; }
    // The recess, open to the Driver, its frame standing off the wall.
    const [rx, ry, rw, rh] = [0.775, 0.43, 0.62, 0.212];
    for (const [x, y, w, h] of [[rx, ry - rh / 2 - 0.008, rw + 0.036, 0.024], [rx, ry + rh / 2 + 0.006, rw + 0.036, 0.018], [rx - rw / 2 - 0.007, ry, 0.02, rh + 0.03], [rx + rw / 2 + 0.007, ry, 0.02, rh + 0.03]]) put(x, y, w, h, 0.05, M.cream, 0.006);
    mesh(new THREE.PlaneGeometry(rw, rh), standard(0x7d6a4a, 0.7), [rx, ry, 0.004], front);
    put(0.423, 0.153, 0.075, 0.048, 0.02, standard(0x8f6a4a, 0.6)); put(0.426, 0.07, 0.086, 0.11, 0.05, M.black, 0.006);
    mesh(block(0.41, 0.11, 0.012, 0.004), M.cream, [0.486, -0.087, -0.2]); mesh(block(0.018, 0.045, 0.0008, 0.0003), M.dark, [0.675, -0.1, -0.1935]);
  }
  {
    // Ceiling in its arch, floor, and the pillar between the windscreens.
    const cols = 24, g = new THREE.PlaneGeometry(2.94, 1.85, cols, 1).rotateX(Math.PI / 2), p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...inCab(p.getX(i), ceilingAt(p.getX(i)), 3.19 + p.getZ(i)));
    g.computeVertexNormals();
    mesh(g, M.ceiling);
    mesh(new THREE.PlaneGeometry(3.1, 2.6).rotateX(-Math.PI / 2), M.floor, inCab(0, FLOOR + PLACE.up, 3.19));
    mesh(block(0.55, 0.12, 0.5, 0.03), M.dark, [EYE[0], EYE[1] - 0.98, 0.95]);
    // The sun visor the photographs of the front show, folded up under the roof.
    { const it = mesh(block(0.42, 0.012, 0.2, 0.004), standard(0xc9b684, 0.6), [0.02, CROWN - 0.11, -0.05]); it.rotation.set(0.12, 0, 0.3); }
  }
  {
    // Outside: the hood the Driver looks along, and the back of its headlamp.
    const hood = new THREE.Group(), face = long ? 2 * CAB_MID - (LOCO_M - HOOD_FACE_M) : HOOD_FACE_M; hood.rotation.y = Math.PI / 2; hood.position.set(...inCab(0, 0, face)); root.add(hood);
    const show = (m: THREE.Material, g: THREE.BufferGeometry) => { hood.add(new THREE.Mesh(g, m)); };
    for (const g of long ? longHood() : shortHood()) show(M.hood, g);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.3, 32).rotateZ(-Math.PI / 2), standard(0xd8d8d2, 0.4)); lamp.position.set(-0.1, 3.5, 0); hood.add(lamp);
    // The exterior is drawn from the short hood's buffers, so its parts are turned about here.
    if (long) longHoodTop((m, ...parts) => { for (const g of parts) show(m, g.rotateY(Math.PI).translate(HOOD_FACE_M, 0, 0)); }, { orange: M.hood, dark: M.dark, fin: M.fin, brown: M.hoodDark, roof: M.hoodDark });
    else for (const z of [-0.66, -0.22, 0.22, 0.66]) { const it = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.28), M.hoodDark); it.position.set(-1.11, 3.66 - 0.32 * z * z, z); it.rotation.x = 0.62 * z; hood.add(it); }
  }

  // The paint's stains are a metre across on everything, however small the part.
  for (const m of [M.cream, M.wall, M.pale]) root.traverse((it) => {
    if (!(it instanceof THREE.Mesh) || it.material !== m || it.geometry.userData.metric) return;
    const g = it.geometry as THREE.BufferGeometry, p = g.getAttribute("position"), n = g.getAttribute("normal"), uv = g.getAttribute("uv"), off = it.id * 0.37;
    for (let i = 0; i < p.count; i++) {
      const [a, b, c] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
      uv.setXY(i, off + (a > b && a > c ? p.getZ(i) : p.getX(i)), off + (b > a && b > c ? p.getZ(i) : p.getY(i)));
    }
  });

  /** Degrees of handwheel for full power, and of brake lever at each notch, swung towards the Driver. */
  const WHEEL_SWEEP = 100, LEVER: Record<number, number> = { 0: 62, [-1]: 46, [-2]: 34, [-3]: 22, [-4]: 10, [-5]: -32 };
  let wheelAt = 0, leverAt = LEVER[0], blink = 0;
  wheel.rotation.y = 0; lever.rotation.y = deg(leverAt);
  return {
    group: cab,
    convel: displaysOn(unit, { main: [0.1525, 0.1885, -0.01, 0.0105], next: [0.046, 0.0768, -0.01, 0.0105], over: [0.133, 0], glass: 0.0035, lamp: 0.0058 }),
    seat: { behind: long ? LOCO_M - 2 * CAB_MID + PLACE.behind + EYE[2] : PLACE.behind + EYE[2], up: PLACE.up + EYE[1], right: PLACE.right + EYE[0] },
    update(s, dt) {
      const i = read(s, dt);
      kmh(angleOf(SPEED, i.kmh)); amps(angleOf(AMPS, i.amps)); pipe(angleOf(SIX_BAR, i.pipe)); cylinder(angleOf(TEN_BAR, i.cylinder)); reservoir(angleOf(TEN_BAR, i.reservoir));

      blink += dt;
      // ASSUMED: that it is the vigilance device's. It is the only lamp on the desk, and its two labels cannot be read.
      alert.emissiveIntensity = s.vigilance && blink % 0.5 < 0.25 ? 1.8 : 0;

      const notch = Math.max(-5, Math.min(4, Math.round(s.notch))), wheelTo = (-WHEEL_SWEEP * Math.max(0, notch)) / 4, leverTo = LEVER[Math.min(0, notch)], k = 1 - Math.exp(-dt * 9);
      const moving = Math.abs(wheelTo - wheelAt) > 0.3 || Math.abs(leverTo - leverAt) > 0.3;
      wheelAt += (wheelTo - wheelAt) * k; leverAt += (leverTo - leverAt) * k;
      wheel.rotation.y = deg(wheelAt); lever.rotation.y = deg(leverAt);
      return moving;
    },
  };
};
