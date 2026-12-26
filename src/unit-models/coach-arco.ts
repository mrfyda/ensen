// UNIT MODEL — CP's Arco coaches, exterior: first class, second class, and second class
// with a bar, bought from Renfe and refitted by CP. Metres.
//
// Sourced: 26.4 m over buffers, 2.867 m wide, 4.05 m high (es.wikipedia.org, "Arco
// (Renfe)" and "Serie 10000 de Renfe"). No drawing was found, so the rest was MEASURED off
// two photographs with those figures as the scale. Doors, windows, sills and the end come
// from Falk2's picture of a B11x-10200, the coach these were made from (0.5 px rms along
// the side; the roof then comes out at 4.05 m, though it was not put in); the paint, the
// black film and the lettering from CP's own pictures of a first and a second class coach.
//
// ESTIMATED: the bogie centres, 18.4 m apart as under the French coaches this body
// follows (the photograph gives 18.0 ± 0.4); the far end's door and paint, seen from far
// off; the mixed coach's side, taken as the second class one's; underframe and roof gear.
//
// Coach-local axes: x from the narrow end's buffers to the wide end's, y up from the rail
// head, z to the right when looking along +x.

import * as THREE from "three";

import { bogie, box, canvasTexture, cpMark, equipment, flank, merge, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { weather } from "./weathering.ts";

import type { Built, Pair, Parts, Put, Side, Vec } from "./shapes.ts";

export const COACH_M = 26.4, COACH_HALF_WIDTH_M = 2.867 / 2, COACH_ROOF_M = 4.05, COACH_PIVOT_M = 18.4 / 2;
/** The three kinds CP runs together. */
export type Arco = "first" | "second" | "mixed";

const END = 0.15;                                      // buffers stand this far out from the body's ends
const AXLES_M = 2.56, WHEEL_R = 0.46;
const SILL = 1.0, STEP = 0.69, FLAT = 3.1, EAVES = 3.31;
/** Windows: eleven on an even pitch, counted from the wide end; the first is behind the film. */
const PITCH = 1.965, WINDOW_W = 1.246, FIRST = 3.157, GLASS: Pair = [2.06, 3.03];
/** Each end's door: its two edges and its light, as distances from that end of the body. */
const DOORS = { wide: { at: [0.56, 1.704] as Pair, light: [0.775, 1.441] as Pair }, narrow: { at: [0.1, 1.0] as Pair, light: [0.25, 0.85] as Pair } };
const LIGHT: Pair = [2.05, 2.83];
/** How far each door bay's deeper side reaches from its end, down and up again. */
const BAY = { wide: [1.93, 2.2] as Pair, narrow: [1.1, 1.35] as Pair };

const WHITE = "#cdd2d1", PAINT: Record<Arco, string> = { first: "#0f73ad", second: "#c20a1c", mixed: "#c20a1c" };
/** The seats lettered by the photographed doors; none was seen on a mixed coach. */
const SEATS: Partial<Record<Arco, string>> = { first: "11 - 56", second: "61 - 108" };

function halfWidth(y: number): number {
  if (y < 1.0) return COACH_HALF_WIDTH_M - (1.0 - y) * 0.06;
  if (y <= FLAT) return COACH_HALF_WIDTH_M;
  return COACH_HALF_WIDTH_M * Math.sqrt(Math.max(0, 1 - ((y - FLAT) / (COACH_ROOF_M - FLAT)) ** 2));
}
const { onSide, rim } = flank(halfWidth);
const smooth = THREE.MathUtils.smoothstep;
/** Distance from the wide end of the body to x, and from the narrow one. */
const wide = (d: number) => COACH_M - END - d, narrow = (d: number) => END + d;

/**
 * One side as it is looked at, left to right. The coloured ends stop on lines that lean the
 * same way at both ends and on both sides, so the wide end's outline depends on which hand it is.
 */
function panelEdge(wideAtRight: boolean): Pair[] {
  return wideAtRight ? [[1.94, EAVES], [2.57, 1.68], [2.2, SILL], [2.007, STEP]] : [[2.24, EAVES], [2.87, 3.05], [2.0, SILL], [1.84, STEP]];
}
/** The slanted end of the black film: top, bottom. */
const filmEdge = (wideAtRight: boolean): Pair[] => (wideAtRight ? [[2.17, 3.09], [2.556, 1.98]] : [[2.931, 3.09], [2.491, 1.98]]);

function paintSide(c: CanvasRenderingContext2D, kind: Arco, side: Side) {
  const { width, height } = c.canvas;
  c.setTransform(width / COACH_M, 0, 0, height / (EAVES - STEP), 0, 0);
  const Y = (y: number) => EAVES - y;
  c.fillStyle = WHITE; c.fillRect(0, 0, COACH_M, 3);
  c.fillStyle = "#17171a"; c.fillRect(0, Y(1.09), COACH_M, 1);
  c.fillStyle = PAINT[kind];
  // Painted with x to the right; the far side's texture is read backwards.
  c.beginPath();
  c.moveTo(COACH_M, 0);
  for (const [d, y] of panelEdge(side > 0)) c.lineTo(wide(d), Y(y));
  c.lineTo(COACH_M, Y(STEP)); c.fill();
  c.fillRect(0, 0, narrow(1.02), 3);
  c.fillStyle = "#17171a";
  c.fillRect(0, 0, narrow(0.03), 3); c.fillRect(wide(0.03), 0, 1, 3);
  if (kind === "first" && side < 0) c.fillRect(wide(0.27), Y(1.735), 1, 3);
}

function paintSoiling(c: CanvasRenderingContext2D) {
  const { width, height } = c.canvas, low = 0.4;
  c.fillStyle = "rgb(12,0,0)"; c.fillRect(0, 0, width, height);
  c.setTransform(width / COACH_M, 0, 0, height / (COACH_ROOF_M - low), 0, 0);
  c.globalCompositeOperation = "lighter";
  const Y = (y: number) => COACH_ROOF_M - y, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = c.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    c.fillStyle = g; c.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, COACH_M, low, 1.3, 0.6); fade(0, COACH_M, COACH_ROOF_M, 3.3, 0.3);
  for (let i = 0; i < 200; i++) fade(rnd(0, COACH_M), rnd(0.01, 0.05), 3.3, rnd(2.0, 3.1), rnd(0.03, 0.12));
  for (let i = 0; i < 140; i++) fade(rnd(0, COACH_M), rnd(0.02, 0.2), 0.95, rnd(1.1, 1.7), rnd(0.05, 0.2));
  c.fillStyle = "rgba(0,255,0,0.5)";
  for (const y of [EAVES, 1.09]) c.fillRect(0, Y(y), COACH_M, 0.008);
}

/** Sky light does not reach under the floor. */
function occlusion(y: number, z: number, ny: number): number {
  if (Math.abs(z) > 1.38 || y > SILL) return 0.74 + 0.26 * smooth(y, 0.3, 1.5);
  return (0.24 + 0.76 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1);
}

/** Builds the coaches of a train; what they share is made once. */
export function arcoCoaches(gaugeM: number): (kind: Arco, tail: Side | null) => THREE.Group {
  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const soiling = { soiling: canvasTexture(2048, 256, paintSoiling, false), lengthM: COACH_M, low: 0.4, high: COACH_ROOF_M };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, dirt = 0x4d443a) => weather(m, { ...soiling, grime, dust, wave, dirt });
  const lit = (color: number) => new THREE.MeshBasicMaterial({ color });
  const M = {
    film: standard(0x06070a, 0.07, 0.2),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x030405, roughness: 0.05, ior: 1.9, transparent: true, opacity: 0.86, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
    roof: worn(standard(0x1f1f25, 0.7, 0, { vertexColors: true }), 0.3, 0.35, 0.02, 0x3a3632),
    black: standard(0x111113, 0.55, 0, { side: THREE.DoubleSide }),
    rubber: standard(0x0c0c0d, 0.85, 0, { side: THREE.DoubleSide }),
    under: worn(standard(0x2c2825, 0.85, 0.2, { vertexColors: true }), 0.85, 0.6, 0, 0x4a3c2e),
    wheel: worn(standard(0x5a4b3f, 0.6, 0.5, { vertexColors: true }), 0.6, 0.4, 0, 0x4a3a2c),
    steel: worn(standard(0x9a9b98, 0.38, 0.8), 0.4, 0.3),
    wall: lit(0x9a958a), floor: lit(0x3b3634), ceiling: new THREE.MeshBasicMaterial({ color: 0x9d998e, side: THREE.DoubleSide }),
    seat: standard(0x5b3a42, 0.95, 0, { emissive: 0x5b3a42, emissiveIntensity: 0.45 }),
    tubes: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3da).multiplyScalar(2.0) }),
  };
  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };

  const windows = Array.from({ length: 11 }, (_, i): Pair => [wide(FIRST + i * PITCH + WINDOW_W), wide(FIRST + i * PITCH)]);
  const outline = (pts: Pair[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const doorways = [
    { x: [wide(DOORS.wide.at[1]), wide(DOORS.wide.at[0])] as Pair, light: [wide(DOORS.wide.light[1]), wide(DOORS.wide.light[0])] as Pair, handle: wide(0.68) },
    { x: [narrow(DOORS.narrow.at[0]), narrow(DOORS.narrow.at[1])] as Pair, light: [narrow(DOORS.narrow.light[0]), narrow(DOORS.narrow.light[1])] as Pair, handle: narrow(0.19) },
  ];

  /** What carries a class's own paint: walls, door leaves and the upright's turn into the roof. */
  function painted(kind: Arco): Built {
    const parts: Parts = new Map();
    for (const side of [1, -1] as const) {
      const map = canvasTexture(3072, 320, (c) => paintSide(c, kind, side), true);
      map.repeat.set(1 / COACH_M, 1 / (EAVES - STEP)); map.offset.set(0, -STEP / (EAVES - STEP));
      const skin = worn(new THREE.MeshStandardMaterial({ map, roughness: 0.38, vertexColors: true }), 0.4, 0.3, 0.03);
      const wall = outline([
        [END, STEP], [narrow(BAY.narrow[0]), STEP], [narrow(BAY.narrow[1]), SILL], [wide(BAY.wide[1]), SILL], [wide(BAY.wide[0]), STEP], [wide(0), STEP], [wide(0), FLAT], [END, FLAT],
      ]);
      for (const [a, b] of windows) wall.holes.push(roundRect(a, GLASS[0], b, GLASS[1], 0.08));
      for (const { x: [a, b] } of doorways) wall.holes.push(roundRect(a, STEP + 0.02, b, 3.095, 0.02));
      add(parts, skin, onSide(wall, side, 0), surface(7, 2, (r, c) => {
        const y = FLAT + ((EAVES - FLAT) * r) / 6, x = c ? wide(0) : END;
        return [x, y, side * halfWidth(y), x, y];
      }, side < 0));
      for (const { x: [a, b], light } of doorways) {
        const leaf = roundRect(a + 0.05, STEP + 0.03, b - 0.05, 3.07, 0.02);
        leaf.holes.push(roundRect(...([light[0], LIGHT[0], light[1], LIGHT[1]] as const), 0.12));
        add(parts, skin, onSide(leaf, side, -0.012));
      }
    }
    return merge(parts, occlusion);
  }

  function body(): Built {
    const parts: Parts = new Map(), put: Put = (m, ...g) => add(parts, m, ...g);
    for (const side of [1, -1] as const) {
      const z = side * COACH_HALF_WIDTH_M;
      // The black film from end to end, cut round the windows it does not cover.
      const film = outline([[narrow(1.06), 1.98], [narrow(1.06), 3.09], ...filmEdge(side > 0).map(([d, y]): Pair => [wide(d), y])]);
      windows.slice(1).forEach(([a, b]) => {
        const hole = roundRect(a, GLASS[0], b, GLASS[1], 0.08), frame = roundRect(a - 0.03, GLASS[0] - 0.03, b + 0.03, GLASS[1] + 0.03, 0.11);
        film.holes.push(hole);
        frame.holes.push(hole);
        add(parts, M.rubber, onSide(frame, side, 0.007), rim(hole, side, 0.007, -0.03));
        add(parts, M.glass, onSide(hole, side, -0.012));
      });
      add(parts, M.film, onSide(film, side, 0.0035));
      add(parts, M.film, onSide(roundRect(...([windows[0][0], GLASS[0], windows[0][1], GLASS[1]] as const), 0.08), side, 0.003));

      for (const { x: [a, b], light: [la, lb], handle } of doorways) {
        const pane = roundRect(la, LIGHT[0], lb, LIGHT[1], 0.12), ring = roundRect(la - 0.025, LIGHT[0] - 0.025, lb + 0.025, LIGHT[1] + 0.025, 0.145);
        ring.holes.push(pane);
        add(parts, M.rubber, onSide(ring, side, -0.006), rim(pane, side, -0.006, -0.035)); add(parts, M.glass, onSide(pane, side, -0.022));
        // Seals either side and above, a rain strip, the handle and the step.
        for (const x of [a, b]) add(parts, M.rubber, box(x - (x === a ? 0 : 0.055), x + (x === a ? 0.055 : 0), STEP, 3.1, z - side * 0.03, z + side * 0.006));
        add(parts, M.rubber, box(a, b, 3.065, 3.105, z - side * 0.03, z + side * 0.006), box(a - 0.05, b + 0.05, 3.13, 3.145, z - side * 0.02, z + side * 0.02));
        add(parts, M.black, box(handle - 0.045, handle + 0.045, 1.43, 1.72, z - side * 0.02, z - side * 0.006));
        add(parts, M.steel, box(handle - 0.012, handle + 0.012, 1.46, 1.69, z - side * 0.015, z + side * 0.0));
        add(parts, M.under, box(a + 0.1, b - 0.1, 0.44, 0.47, side * 1.1, side * 1.42));
        for (const x of [a + 0.12, b - 0.12]) add(parts, M.under, rod([x, 0.45, side * 1.38], [x, 0.7, side * 1.3], 0.022));
      }
      // Door button, footboard, and the cream-coloured marker by the class.
      add(parts, M.black, rod([wide(0.355), 1.935, z - side * 0.01], [wide(0.355), 1.935, z + side * 0.012], 0.047, 24)); add(parts, M.steel, rod([wide(0.355), 1.935, z], [wide(0.355), 1.935, z + side * 0.016], 0.022, 20));
      add(parts, M.steel, box(wide(2.68), wide(1.76), 0.965, 1.055, z - side * 0.02, z + side * 0.05));

      // Roof, with three beads along each flank.
      add(parts, M.roof, surface(18, 2, (r, c) => {
        const y = EAVES + (COACH_ROOF_M - EAVES) * Math.sin((Math.PI / 2) * (r / 17)), x = c ? wide(0) : END;
        return [x, y, side * halfWidth(y), x, y];
      }, side < 0));
      for (const y of [3.5, 3.68, 3.83]) add(parts, M.roof, box(narrow(1.5), wide(2.35), y - 0.012, y + 0.012, side * (halfWidth(y) - 0.02), side * (halfWidth(y) + 0.02)));
      add(parts, M.rubber, box(END, wide(0), EAVES - 0.006, EAVES + 0.012, side * (halfWidth(EAVES) - 0.01), side * (halfWidth(EAVES) + 0.012)));

      // Boxes along the sill, and the panels that close the underframe between the bogies.
      add(parts, M.under, box(narrow(6.4), wide(6.4), 0.46, 0.95, side * 1.33, side * 1.37));
      for (let x = narrow(6.4); x < wide(6.4); x += 1.52) add(parts, M.black, box(x - 0.006, x + 0.006, 0.47, 0.94, side * 1.37, side * 1.374));
      add(parts, M.under, box(wide(5.0), wide(4.5), 0.78, 1.0, side * 1.2, side * 1.4));
    }

    // ── Both ends: wall, gangway, buffers, coupling ──
    for (const end of [1, -1] as const) {
      const face = end > 0 ? wide(0) : END, plane = end > 0 ? COACH_M : 0, out = (d: number) => face + end * d;
      // As many steps up the arch as the roof has, so that no light shows between them.
      const levels = [0.8, 1.0, FLAT, ...Array.from({ length: 6 }, (_, i) => FLAT + ((EAVES - FLAT) * (i + 1)) / 6), ...Array.from({ length: 17 }, (_, i) => EAVES + (COACH_ROOF_M - EAVES) * Math.sin((Math.PI / 2) * ((i + 1) / 17)))];
      add(parts, M.black, surface(levels.length, 2, (r, c) => [face, levels[r], (c ? 1 : -1) * halfWidth(levels[r]), 0, 0], end < 0));
      add(parts, M.rubber, box(out(0.002), out(0.012), 1.2, 3.2, -0.42, 0.42));
      for (const s of [-1, 1]) {
        add(parts, M.rubber, rod([out(0.05), 1.14, s * 0.6], [out(0.05), 3.2, s * 0.6], 0.098, 20), rod([out(0.03), 1.16, s * 0.45], [out(0.03), 3.1, s * 0.45], 0.05, 12));
        // Buffers with the wide clipped heads these carry.
        add(parts, M.under, rod([out(-0.12), 1.06, s * 0.975], [out(0.05), 1.06, s * 0.975], 0.115, 20));
        const head = outline([[-0.31, 0.02], [-0.31, 0.1], [-0.2, 0.17], [0.2, 0.17], [0.31, 0.1], [0.31, 0.02], [0.22, -0.17], [-0.22, -0.17]].map(([a, b]): Pair => [a * (s > 0 ? 1 : -1), b]));
        const plate = new THREE.ExtrudeGeometry(head, { depth: 0.03, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }).rotateY(Math.PI / 2);
        add(parts, M.black, (end > 0 ? plate : plate.rotateY(Math.PI)).translate(plane - end * 0.045, 1.06, s * 0.975));
        // Air hoses and the electric jumper, hanging in loops.
        for (const [z, d, drop] of [[0.28, 0.02, 0.42], [0.4, 0.03, 0.36], [0.74, 0.02, 0.5]]) {
          const path = new THREE.CatmullRomCurve3([[0, 0.98, z], [0.09, 0.86, z * 0.98], [0.1, 0.98 - drop, z * 0.8], [d, 0.62, z * 0.62]].map(([a, y, b]) => new THREE.Vector3(out(a), y, s * b)));
          add(parts, M.rubber, new THREE.TubeGeometry(path, 24, 0.021, 8));
        }
        add(parts, M.steel, rod([out(0.0), 2.35, s * 0.78], [out(0.03), 2.35, s * 0.78], 0.05, 16));
      }
      const cap = rod([out(0.04), 3.26, -0.78], [out(0.04), 3.26, 0.78], 0.108, 22);
      add(parts, M.rubber, cap); add(parts, M.under, box(out(-0.3), out(0.02), 0.74, 1.12, -1.3, 1.3));
      // Hook, and the screw coupling hanging from it.
      add(parts, M.under, box(out(0), out(0.12), 1.02, 1.1, -0.03, 0.03), rod([out(0.11), 1.02, 0], [out(0.1), 1.13, 0], 0.03, 12));
      for (const s of [-1, 1]) add(parts, M.under, rod([out(0.1), 1.04, s * 0.05], [out(0.12), 0.74, s * 0.05], 0.014), rod([out(0.12), 0.74, s * 0.05], [out(0.08), 0.52, s * 0.045], 0.014));
      add(parts, M.under, rod([out(0.12), 0.74, -0.09], [out(0.12), 0.74, 0.09], 0.024), rod([out(0.08), 0.52, -0.07], [out(0.08), 0.52, 0.07], 0.022));
    }

    // Roof casings, by the wide end.
    for (const [a, b, h, w] of [[1.0, 2.35, 0.12, 0.42], [3.0, 3.75, 0.07, 0.3]]) add(parts, M.black, box(wide(b), wide(a), COACH_ROOF_M - 0.08, COACH_ROOF_M + h - 0.02, -w, w), box(wide(b) + 0.08, wide(a) - 0.08, COACH_ROOF_M + h - 0.02, COACH_ROOF_M + h, -w * 0.85, w * 0.85));

    // ── Saloon, in the light of its own tubes ──
    const [x0, x1, half] = [narrow(1.7), wide(4.8), 1.36];
    for (const side of [1, -1] as const) {
      const wallAt = (lo: number, hi: number) => add(parts, M.wall, surface(2, 2, (r, c) => [c ? x1 : x0, r ? hi : lo, side * half, 0, 0], side > 0));
      wallAt(1.27, GLASS[0] - 0.02); wallAt(GLASS[1] + 0.02, 3.24);
      add(parts, M.tubes, box(x0, x1, 3.2, 3.23, side * 0.4, side * 0.47)); add(parts, M.wall, box(x0, x1, 2.9, 2.94, side * 0.95, side * 1.34));
    }
    add(parts, M.ceiling, box(x0, x1, 3.24, 3.26, -half, half)); add(parts, M.floor, box(x0, x1, 1.24, 1.27, -half, half));
    for (const x of [x0, x1]) add(parts, M.ceiling, box(x - 0.01, x + 0.01, 1.27, 3.24, -half, half));
    for (let x = x0 + 0.5; x < x1 - 0.7; x += PITCH / 2) for (const z of [-1.05, -0.56, 0.56, 1.05]) {
      add(parts, M.seat, box(x, x + 0.1, 1.68, 2.42, z - 0.21, z + 0.21), box(x, x + 0.46, 1.6, 1.73, z - 0.21, z + 0.21));
    }

    // ── Bogies, with the dampers and brackets photographed beside them ──
    for (const s of [-1, 1] as const) {
      const centre = COACH_M / 2 + s * COACH_PIVOT_M;
      bogie(put, M, { centre, axleGapM: AXLES_M, gaugeM, wheelR: WHEEL_R });
      for (const side of [-1, 1]) {
        const at = (dx: number, y: number, z: number): Vec => [centre + dx, y, side * z];
        add(parts, M.under, rod(at(0.2, 0.66, 1.3), at(1.1, 0.7, 1.3), 0.05, 14), rod(at(-0.1, 0.66, 1.3), at(1.35, 0.71, 1.3), 0.024), box(centre + 1.25, centre + 1.5, 0.6, 1.0, side * 1.2, side * 1.36), box(centre - 0.24, centre - 0.02, 0.56, 0.98, side * 1.2, side * 1.35));
        for (const a of [-AXLES_M / 2, AXLES_M / 2]) add(parts, M.wheel, rod(at(a, WHEEL_R, 1.2), at(a, WHEEL_R, 1.24), 0.1, 24));
      }
      for (const a of [-AXLES_M / 2, AXLES_M / 2]) for (const z of [-0.36, 0.36]) add(parts, M.wheel, rod([centre + a, WHEEL_R, z - 0.05], [centre + a, WHEEL_R, z + 0.05], 0.3, 28));
    }
    equipment(put, M, narrow(7.2), narrow(10.4), 0.42, 1.2); equipment(put, M, narrow(11.4), narrow(14.2), 0.5, 1.2); equipment(put, M, narrow(15.4), narrow(18.0), 0.42, 1.2);
    add(parts, M.under, box(END, wide(0), 0.96, 1.1, -1.38, 1.38));
    return merge(parts, occlusion);
  }

  /** The operator's mark and name, and the class by the door, as sheets laid on the side. */
  const black = (c: CanvasRenderingContext2D, draw: (c: CanvasRenderingContext2D) => void) => { draw(c); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-in"; c.fillStyle = "#1b1b1d"; c.fillRect(0, 0, c.canvas.width, c.canvas.height); };
  const decal = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const name = decal(canvasTexture(1792, 320, (ctx) => black(ctx, (c) => {
    c.scale(512, 512);
    cpMark(c, 0.46, 0.312, 0.88);
    c.fillStyle = "#fff"; c.textBaseline = "middle"; c.font = "500 0.21px 'Avenir Next Condensed', 'Arial Narrow', Helvetica, sans-serif"; c.fillText("COMBOIOS DE PORTUGAL", 1.02, 0.31, 2.44);
  }), true));
  const label = (kind: Arco) => decal(canvasTexture(512, 768, (c) => {
    c.setTransform(1024, 0, 0, 1024, 0, 0);
    c.fillStyle = "#f3f2ec"; c.textAlign = "center"; c.textBaseline = "alphabetic";
    c.beginPath(); c.roundRect(0.19, 0.02, 0.055, 0.135, 0.027); c.fill();
    c.fillRect(0.035, 0.172, 0.43, 0.011);
    c.font = "700 0.31px Helvetica, Arial, sans-serif"; c.fillText(kind === "first" ? "1" : "2", 0.255, 0.435);
    c.font = "700 0.068px Helvetica, Arial, sans-serif"; c.fillText("Classe", 0.25, 0.51);
    const seats = SEATS[kind];
    if (!seats) return;
    c.fillRect(0.035, 0.545, 0.43, 0.011); c.fillRect(0.035, 0.665, 0.43, 0.011);
    c.font = "700 0.082px Helvetica, Arial, sans-serif"; c.fillText(seats, 0.3, 0.64);
    c.strokeStyle = "#f3f2ec"; c.lineWidth = 0.014; c.beginPath(); c.moveTo(0.05, 0.575); c.lineTo(0.068, 0.637); c.lineTo(0.12, 0.637); c.moveTo(0.075, 0.612); c.lineTo(0.112, 0.612); c.stroke();
  }, true));

  const shared = body(), coats = new Map<Arco, { built: Built; label: THREE.Material }>();
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff1408).multiplyScalar(1.4) }), unlit = standard(0x7d1216, 0.15);
  const grille = standard(0x33332f, 0.6);

  return (kind, tail) => {
    let coat = coats.get(kind);
    if (!coat) coats.set(kind, coat = { built: painted(kind), label: label(kind) });
    const coach = toGroup(shared);
    coach.add(...toGroup(coat.built).children.slice());
    const sheet = (m: THREE.Material, w: number, h: number, x: number, y: number, side: Side) => {
      const it = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      it.position.set(x, y, side * (COACH_HALF_WIDTH_M + 0.004));
      it.rotation.y = side > 0 ? 0 : Math.PI;
      coach.add(it);
    };
    for (const side of [1, -1] as const) {
      // The name stands the same distance from the right-hand end of either side.
      sheet(name, 3.5, 0.625, side > 0 ? wide(6.57) : narrow(6.57), 1.45, side);
      sheet(coat.label, 0.5, 0.75, wide(0.285), 2.605, side);
    }
    if (kind === "first") {
      const vent = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.33).rotateY(Math.PI), grille);
      vent.position.set(wide(3.74), 1.755, -(COACH_HALF_WIDTH_M + 0.004));
      coach.add(vent);
    }
    // A red lens low on each end; `tail` is the end that closes the train, if either does.
    for (const end of [1, -1] as const) for (const s of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 12).scale(0.4, 1.25, 0.85), end === tail ? glow : unlit);
      lens.position.set(end > 0 ? wide(-0.01) : END - 0.01, 1.95, s * 1.24);
      coach.add(lens);
    }
    return coach;
  };
}
