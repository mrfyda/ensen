// COACH MODEL — CP's Schindler second-class coach of 1949, with doors at both ends and
// in the middle, in the red and white it carries on the MiraDouro. In metres.
//
// Sourced: length over buffers and of the body, bogie spacing, axle spacing, width,
// height, floor, buffers and window size, as written on the dimensioned drawing
// (trainlogistic.com, C-Schindler2). Doors, window places, ventilators and the ends are
// SCALED off it (±0.05 m). Livery, lamps, doors and running gear are ESTIMATED off
// photographs of the coaches at Pinhão, Porto and Entroncamento.
// No coach number is shown: none could be read on a second-class one.
//
// Coach-local axes: x from the rear coupling plane forwards, y up from the rail head, z right.

import * as THREE from "three";

import { box, canvasTexture, flank, lerpTable, merge, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { cpRibbon } from "./cp-logo.ts";
import { brakeHoses, buffers, coachBogie, endWall, gangway, screwCoupling } from "./drawgear.ts";
import { weather } from "./weathering.ts";

import type { Pair, Parts, Put, Side } from "./shapes.ts";

export const LENGTH_M = 23.64, BODY_M = 22.34, PIVOTS_M = 16.24, AXLES_M = 2.7, WIDTH_M = 2.97, ROOF_M = 3.75, VENT_TOP_M = 3.922;
const BUFFER_Y = 1.06, FLOOR = 1.2, WHEEL_R = 0.425;
const ENDS: Pair = [(LENGTH_M - BODY_M) / 2, (LENGTH_M + BODY_M) / 2], MID = LENGTH_M / 2;
const LOW = 0.75, CANT = 3.18, BAND = 1.85;                 // foot of the side, gutter, and where red meets white
const WINDOWS = [3.13, 4.74, 6.35, 7.95, 9.55].flatMap((x) => [x, LENGTH_M - x]), GLASS: Pair = [2.0, 2.95], HALF_WINDOW = 0.55;
const END_DOOR: Pair = [0.9, 1.99], MID_DOOR = 1.09, DOOR: Pair = [0.88, 3.0], VENTS = [4.72, 7.95, MID, LENGTH_M - 7.95, LENGTH_M - 4.72];

function halfWidth(y: number): number {
  if (y <= CANT) return lerpTable([[LOW, 1.36], [0.88, 1.43], [1.1, 1.468], [1.5, WIDTH_M / 2], [2.6, WIDTH_M / 2], [CANT, 1.45]], y);
  return 1.45 * Math.sqrt(Math.max(0, 1 - Math.min(1, (y - CANT) / (ROOF_M - CANT)) ** 2.5));
}
const { onSide, rim } = flank(halfWidth);
/** How far the crown of the roof comes down towards each end. */
const droop = (x: number) => 0.09 * THREE.MathUtils.smoothstep(Math.abs(x - MID), BODY_M / 2 - 1.1, BODY_M / 2);

const RED = "#930f18", WHITE = "#d9dad5";
function paintSide(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(width / LENGTH_M, 0, 0, height / (CANT - LOW + 0.02), 0, 0);
  const Y = (y: number) => CANT + 0.02 - y;
  ctx.fillStyle = WHITE; ctx.fillRect(0, 0, LENGTH_M, 3);
  ctx.fillStyle = RED; ctx.fillRect(END_DOOR[1] + 0.02, Y(BAND), LENGTH_M - 2 * END_DOOR[1] - 0.04, 2);
}
function paintSoiling(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  ctx.fillStyle = "rgb(16,0,0)"; ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / LENGTH_M, 0, 0, height / (ROOF_M - LOW), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_M - y;
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, LENGTH_M, LOW, 1.3, 0.5); fade(0, LENGTH_M, ROOF_M, 3.3, 0.35);
  for (let i = 0; i < 170; i++) fade(rnd(0, LENGTH_M), rnd(0.01, 0.05), CANT, rnd(2.2, 3.0), rnd(0.03, 0.16));
  for (const w of WINDOWS) for (let i = 0; i < 7; i++) fade(w + rnd(-0.6, 0.6), rnd(0.01, 0.05), GLASS[0], rnd(1.0, 1.7), rnd(0.05, 0.22));
  ctx.fillStyle = "rgba(0,255,0,0.4)"; ctx.fillRect(0, Y(LOW + 0.33), LENGTH_M, 0.008);
}

const lit = (color: number, side: THREE.Side = THREE.FrontSide) => new THREE.MeshBasicMaterial({ color, side });
const occlusion = (y: number, z: number, ny: number) => (Math.abs(z) > 1.34 || y > FLOOR ? 0.75 + 0.25 * THREE.MathUtils.smoothstep(y, 0.3, 1.5) : (0.26 + 0.74 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1));

export function makeSchindler(gaugeM: number) {
  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const dirt = { soiling: canvasTexture(4096, 512, paintSoiling, false), lengthM: LENGTH_M, low: LOW, high: ROOF_M };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, colour = 0x4d443a) => weather(m, { ...dirt, grime, dust, wave, dirt: colour });
  const livery = canvasTexture(4096, 512, paintSide, true), span = CANT + 0.02 - LOW;
  livery.repeat.set(1 / LENGTH_M, 1 / span); livery.offset.set(0, -LOW / span);
  const two = { side: THREE.DoubleSide }, shaded = { vertexColors: true };
  const M = {
    skin: worn(standard(0xffffff, 0.34, 0, { map: livery, vertexColors: true }), 0.6, 0.3, 0.05),
    white: worn(standard(0xd9dad5, 0.4, 0, two), 0.5, 0.35),
    door: worn(standard(0xbd1017, 0.4, 0, two), 0.4, 0.3), red: worn(standard(0x930f18, 0.42, 0, two), 0.6, 0.3),
    roof: { brown: worn(standard(0x3a2d2b, 0.5, 0.05, two), 0.3, 0.35, 0.03, 0x6a625c), white: worn(standard(0xb9bcbb, 0.5, 0.05, two), 0.5, 0.4, 0.03, 0x4d443a) },
    end: worn(standard(0x2c201d, 0.6, 0, two), 0.5, 0.4), step: worn(standard(0xc98a1f, 0.7, 0.1), 0.6, 0.3), steel: worn(standard(0x9b9d9c, 0.35, 0.8), 0.4, 0.3),
    under: worn(standard(0x332d28, 0.85, 0.2, shaded), 0.85, 0.6, 0, 0x4a3c2e), wheel: worn(standard(0x5a4b3f, 0.6, 0.5, shaded), 0.6, 0.4, 0, 0x4a3a2c),
    cover: worn(standard(0xa7a59f, 0.7, 0.2), 0.6, 0.5), iron: worn(standard(0x3b322d, 0.6, 0.5), 0.6, 0.4), rubber: standard(0x101113, 0.8, 0, two),
    tapRed: standard(0xb01a18, 0.5), tapYellow: standard(0xc9a81c, 0.5), plate: worn(standard(0x55585a, 0.6, 0.5, two), 0.6, 0.5), dark: standard(0x101112, 0.95, 0, two),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x030405, roughness: 0.05, ior: 1.8, transparent: true, opacity: 0.62, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
    wall: lit(0x8a7c5c), ceiling: lit(0x8d8468, THREE.DoubleSide), floor: lit(0x2c2622), seat: standard(0x5a2c1c, 0.8, 0, { emissive: 0x5a2c1c, emissiveIntensity: 0.35 }), curtain: lit(0x7a3418),
    mark: standard(0xffffff, 0.5, 0, { transparent: true, map: canvasTexture(1536, 320, (c) => {
      c.scale(1536 / 2.95, 1536 / 2.95);
      c.fillStyle = "#f0f0ec"; cpRibbon(c, 0.02, 0.13, 0.68);
      c.textBaseline = "middle"; c.font = "500 0.24px 'DIN Condensed', 'Arial Narrow', Helvetica, sans-serif";
      c.fillText("COMBOIOS DE PORTUGAL", 0.8, 0.3, 2.05);
    }, true) }),
    two: standard(0xffffff, 0.6, 0, { transparent: true, map: canvasTexture(64, 96, (c) => { c.fillStyle = "#151515"; c.font = "500 92px Helvetica, Arial, sans-serif"; c.textAlign = "center"; c.fillText("2", 32, 80); }, true) }),
  };

  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
  const strip = (side: Side, x0: number, x1: number, y0: number, y1: number, proud = 0, rows = 2, cols = 2) => surface(rows, cols, (r, c) => {
    const y = y0 + (y1 - y0) * (r / (rows - 1)), x = x0 + (x1 - x0) * (c / (cols - 1));
    return [x, y, side * (halfWidth(y) + proud), x, y];
  }, side < 0);

  /** Folding leaves standing back in their opening, each with its narrow light. */
  function foldingDoor(parts: Parts, side: Side, x0: number, x1: number, leaves: number, m: (y: "high" | "low") => THREE.Material) {
    const w = (x1 - x0) / leaves, back = -0.07;
    for (let i = 0; i < leaves; i++) {
      const a = x0 + i * w + 0.008, b = a + w - 0.016, slot = roundRect((a + b) / 2 - 0.055, 2.12, (a + b) / 2 + 0.055, 2.88, 0.05);
      const high = roundRect(a, BAND, b, DOOR[1], 0.004);
      high.holes.push(slot);
      add(parts, m("high"), onSide(high, side, back)); add(parts, m("low"), strip(side, a, b, DOOR[0], BAND, back, 9));
      add(parts, M.glass, onSide(slot, side, back - 0.01));
      if (i % 2 === 0) add(parts, M.steel, rod([b - 0.03, 1.35, side * (halfWidth(1.4) - 0.045)], [b - 0.03, 1.75, side * (halfWidth(1.7) - 0.045)], 0.011));
    }
    add(parts, M.rubber, strip(side, x0, x1, DOOR[0], DOOR[1], back - 0.02, 8));
  }

  function bodySide(parts: Parts, side: Side) {
    const [from, to] = ENDS, doors: [number, number, number][] = [[...END_DOOR, 4], [LENGTH_M - END_DOOR[1], LENGTH_M - END_DOOR[0], 4], [MID - MID_DOOR, MID + MID_DOOR, 8]];
    // The drawing's side bends inwards at its foot, so it is built in bands that can follow.
    const cutAt = 1.1, upper = new THREE.Shape([[from, cutAt], [to, cutAt], [to, CANT], [from, CANT]].map(([x, y]) => new THREE.Vector2(x, y)));
    for (const x of WINDOWS) {
      const pane = roundRect(x - HALF_WINDOW, GLASS[0], x + HALF_WINDOW, GLASS[1], 0.1), edge = roundRect(x - HALF_WINDOW - 0.035, GLASS[0] - 0.035, x + HALF_WINDOW + 0.035, GLASS[1] + 0.035, 0.13);
      upper.holes.push(pane);
      const trim = edge.clone(); trim.holes.push(pane);
      add(parts, M.white, onSide(trim, side, 0.012), rim(edge, side, 0.012, 0)); add(parts, M.rubber, rim(pane, side, 0.012, -0.05));
      add(parts, M.glass, onSide(pane, side, -0.03));
      add(parts, M.steel, strip(side, x - HALF_WINDOW, x + HALF_WINDOW, 2.5, 2.525, -0.02));
    }
    for (const [a, b] of doors) upper.holes.push(roundRect(a, cutAt + 0.001, b, DOOR[1], 0.002));
    add(parts, M.skin, onSide(upper, side, 0));
    // Below: the runs between the doorways.
    for (const [a, b] of [[from, END_DOOR[0]], [END_DOOR[1], MID - MID_DOOR], [MID + MID_DOOR, LENGTH_M - END_DOOR[1]], [LENGTH_M - END_DOOR[0], to]]) add(parts, M.skin, strip(side, a, b, LOW, cutAt, 0, 8));
    for (const [a, b, n] of doors) {
      const middle = n === 8, edge = roundRect(a - 0.03, DOOR[0], b + 0.03, DOOR[1] + 0.03, 0.02);
      foldingDoor(parts, side, a, b, n, (y) => (middle ? (y === "high" ? M.white : M.door) : M.door));
      edge.holes.push(roundRect(a, DOOR[0] + 0.001, b, DOOR[1], 0.01));
      add(parts, M.rubber, onSide(edge, side, 0.004), rim(roundRect(a, DOOR[0], b, DOOR[1], 0.01), side, 0.004, -0.1));
      const z = side * 1.43, sill = middle ? 0.62 : 0.57;
      add(parts, M.step, box(a - 0.03, b + 0.03, sill - 0.02, sill + 0.02, side * 1.16, side * 1.5));
      if (middle) {
        // The step box under the middle doors, splayed at both ends.
        const apron = new THREE.Shape([[a - 0.42, LOW + 0.12], [b + 0.42, LOW + 0.12], [b + 0.02, 0.57], [a - 0.02, 0.57]].map(([x, y]) => new THREE.Vector2(x, y)));
        add(parts, M.red, new THREE.ShapeGeometry(apron).rotateY(side > 0 ? 0 : Math.PI).translate(side > 0 ? 0 : 2 * MID, 0, side * 1.41));
        add(parts, M.door, box(MID - 0.05, MID + 0.05, DOOR[0], DOOR[1], z - side * 0.08, z + side * 0.05));
      } else for (const x of [a + 0.12, b - 0.12]) add(parts, M.iron, box(x - 0.02, x + 0.02, 0.57, 0.95, z - side * 0.16, z - side * 0.12));
      for (const x of [a - 0.06, b + 0.06]) add(parts, middle ? M.white : M.steel, rod([x, 1.3, side * (halfWidth(1.3) + 0.045)], [x, 2.0, side * (halfWidth(2) + 0.045)], 0.013));
      // A rain strip bent over each doorway.
      add(parts, M.roof.brown, strip(side, a - 0.15, b + 0.15, 3.36, 3.385, 0.02));
    }
    add(parts, M.white, strip(side, from, to, CANT - 0.02, CANT + 0.015, 0.014));
    const flip = side > 0 ? 0 : Math.PI, face = (w: number, h: number, x: number, y: number, m: THREE.Material) => add(parts, m, new THREE.PlaneGeometry(w, h).rotateY(flip).translate(x, y, side * (halfWidth(y) + 0.006)));
    face(2.95, 0.615, MID + side * 3.1, 1.42, M.mark);
    for (const x of [END_DOOR[1] + 0.28, MID - MID_DOOR - 0.28, MID + MID_DOOR + 0.28, LENGTH_M - END_DOOR[1] - 0.28]) face(0.12, 0.18, x, 2.62, M.two);
  }

  const body: Parts = new Map(), put: Put = (m, ...g) => add(body, m, ...g);
  for (const side of [1, -1] as const) bodySide(body, side);
  // Saloons either side of the middle vestibule, seen through the windows.
  for (const [x0, x1] of [[END_DOOR[1] + 0.25, MID - 1.5], [MID + 1.5, LENGTH_M - END_DOOR[1] - 0.25]]) {
    for (const side of [1, -1] as const) {
      put(M.wall, surface(2, 2, (r, c) => [c ? x1 : x0, r ? 1.98 : FLOOR, side * 1.4, 0, 0], side > 0), surface(2, 2, (r, c) => [c ? x1 : x0, r ? 3.3 : 2.97, side * 1.38, 0, 0], side > 0));
      for (let x = x0; x < x1; x += 1.605) put(M.curtain, box(x - 0.09, x + 0.09, 2.0, 2.97, side * 1.33, side * 1.37));
      for (let x = x0 + 0.35; x < x1 - 0.3; x += 0.8) put(M.seat, box(x, x + 0.1, FLOOR + 0.4, FLOOR + 1.12, side * 0.34, side * 1.36), box(x + 0.04, x + 0.42, FLOOR + 0.35, FLOOR + 0.46, side * 0.34, side * 1.36));
    }
    put(M.ceiling, box(x0, x1, 3.32, 3.34, -1.36, 1.36)); put(M.floor, box(x0, x1, FLOOR - 0.03, FLOOR, -1.4, 1.4));
    for (const x of [x0, x1]) for (const s of [-1, 1]) put(M.ceiling, box(x - 0.01, x + 0.01, FLOOR, 3.33, s * 0.4, s * 1.38));
  }
  for (const c of [(LENGTH_M - PIVOTS_M) / 2, (LENGTH_M + PIVOTS_M) / 2]) coachBogie(put, M, { centre: c, axles: AXLES_M, wheelR: WHEEL_R, gaugeM, top: 0.78 });
  put(M.under, box(ENDS[0] + 0.1, ENDS[1] - 0.1, 0.86, 0.98, -1.3, 1.3), box(6.0, 17.6, 0.74, 0.86, -0.16, 0.16), box(14.95, 16.4, 0.3, 0.86, -1.22, -0.3), box(7.4, 9.0, 0.42, 0.86, 0.5, 1.15), rod([8.7, 0.62, -0.95], [10.3, 0.62, -0.95], 0.22, 20));
  for (const z of [-1.2, 1.2]) put(M.under, box(6.0, 17.6, 0.7, 0.8, z - 0.03, z + 0.03));
  for (const out of [1, -1] as const) {
    const x = out > 0 ? ENDS[1] : ENDS[0], plane = out > 0 ? LENGTH_M : 0;
    put(M.end, endWall(x, LOW, ROOF_M - 0.092, (y) => halfWidth(y + (y > CANT ? 0.09 * ((y - CANT) / (ROOF_M - CANT)) : 0)), out));
    put(M.dark, box(Math.min(x, x + out * 0.02), Math.max(x, x + out * 0.02), FLOOR, 3.12, -0.43, 0.43));
    gangway(put, M, x + out * 0.02, plane + out * 0.02, FLOOR, 3.35);
    buffers(put, M, x, plane, BUFFER_Y);
    put(M.end, box(Math.min(x, x + out * 0.06), Math.max(x, x + out * 0.06), 0.86, 1.2, -1.3, 1.3));
    for (const z of [-1.12, 1.12]) put(M.steel, new THREE.TorusGeometry(0.1, 0.014, 8, 28).rotateY(Math.PI / 2).translate(x + out * 0.05, 1.95, z), rod([x, 1.95, z], [x + out * 0.05, 1.95, z], 0.108, 24));
  }
  const common = merge(body, occlusion);

  const crown = (m: THREE.Material) => {
    const parts: Parts = new Map(), [from, to] = ENDS, cols = 60;
    for (const side of [1, -1] as const) add(parts, m, surface(16, cols, (r, c) => {
      const y = CANT + (ROOF_M - CANT) * Math.sin((Math.PI / 2) * (r / 15)), x = from + (to - from) * (c / (cols - 1));
      return [x, y - droop(x) * ((y - CANT) / (ROOF_M - CANT)), side * halfWidth(y), x, y];
    }, side < 0));
    for (const x of VENTS) add(parts, m, box(x - 0.13, x + 0.13, ROOF_M - 0.04, 3.86, -0.13, 0.13), new THREE.CylinderGeometry(0.17, 0.3, 0.06, 4, 1).rotateY(Math.PI / 4).scale(1.25, 1, 1).translate(x, VENT_TOP_M - 0.03, 0));
    return merge(parts, occlusion);
  };
  const roofs = { brown: crown(M.roof.brown), white: crown(M.roof.white) };
  const rear = (coupled: boolean) => {
    const parts: Parts = new Map(), at: Put = (m, ...g) => add(parts, m, ...g);
    screwCoupling(at, M, ENDS[0], 0, BUFFER_Y, coupled); brakeHoses(at, M, ENDS[0], 0, 0.98, coupled);
    return merge(parts, occlusion);
  };
  const front = (() => {
    const parts: Parts = new Map(), at: Put = (m, ...g) => add(parts, m, ...g);
    screwCoupling(at, M, ENDS[1], LENGTH_M, BUFFER_Y, true); brakeHoses(at, M, ENDS[1], LENGTH_M, 0.98, true);
    return merge(parts, occlusion);
  })();
  const joined = rear(true), hanging = rear(false);
  const off = standard(0x5a1416, 0.15), on = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff1408).multiplyScalar(1.6) }), lens = new THREE.CircleGeometry(0.095, 24);

  /** A coach facing +x. The last of a train carries the lit tail lamps and has nothing on its hook. */
  return (o: { roof: "brown" | "white"; last: boolean }): THREE.Group => {
    const coach = new THREE.Group().add(toGroup(common), toGroup(roofs[o.roof]), toGroup(front), toGroup(o.last ? hanging : joined));
    for (const out of [1, -1]) for (const z of [-1.12, 1.12]) {
      const it = new THREE.Mesh(lens, out < 0 && o.last ? on : off);
      it.position.set((out > 0 ? ENDS[1] : ENDS[0]) + out * 0.053, 1.95, z);
      it.rotation.y = out * Math.PI / 2;
      coach.add(it);
    }
    return coach;
  };
}
