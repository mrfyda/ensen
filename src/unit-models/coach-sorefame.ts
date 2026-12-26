// COACH MODEL — CP's stainless Sorefame coach of the 22-40 series, second class, as it
// runs with the MiraDouro. In metres.
//
// Sourced: 26.62 m over buffers and 19.00 m between bogie centres, painted on the side of
// the coaches themselves. No drawing was found. Everything else along and up the side is
// MEASURED off a photograph of 22-40 010 at Régua whose camera was solved from those
// lengths, the evenly spaced windows and the locomotive coupled behind (±0.05 m).
// ESTIMATED off that and other photographs: the ends, bogies, underframe and roof. The
// other side is taken as this one turned round.
//
// Coach-local axes: x from the rear coupling plane forwards, y up from the rail head, z right.

import * as THREE from "three";

import { box, canvasTexture, flank, lerpTable, merge, rod, roundRect, surface, toGroup } from "./shapes.ts";
import { cpRibbon } from "./cp-logo.ts";
import { brakeHoses, buffers, coachBogie, endWall, gangway, screwCoupling } from "./drawgear.ts";
import { weather } from "./weathering.ts";

import type { Pair, Parts, Put, Side } from "./shapes.ts";

export const LENGTH_M = 26.62, PIVOTS_M = 19.0, HALF_WIDTH_M = 1.46, ROOF_M = 4.05;
const AXLES_M = 2.6, WHEEL_R = 0.46, BUFFER_Y = 1.05, FLOOR = 1.22, NUMBER = "51 94 22-40 010-0";
const END = 0.55, CORNER = 0.95;                              // the end wall, and where its moulded corner meets the side
const SKIRT = 0.84, SOLE = 1.21, BELT = 2.0, CANT = 3.07;
const PITCH_M = 1.677, HALF_WINDOW = 0.53, GLASS: Pair = [2.08, 3.0], NARROW: Pair = [2.06, 2.67];
const WINDOWS = [0, 1, 2, 3, 4, 5].flatMap((i) => [3.728 + i * PITCH_M, 14.147 + i * PITCH_M]);
const DOORS: Pair[] = [[1.02, 1.72], [LENGTH_M - 1.72, LENGTH_M - 1.02]], DOOR: Pair = [1.25, 3.01], VENT: Pair = [12.92, 13.2];
const FLUTE_M = 0.052;                                        // from one corrugation to the next

function halfWidth(y: number): number {
  if (y <= CANT) return lerpTable([[0.62, 1.3], [0.84, 1.39], [1.05, 1.445], [SOLE, HALF_WIDTH_M]], y);
  return HALF_WIDTH_M * Math.sqrt(Math.max(0, 1 - Math.min(1, (y - CANT) / (ROOF_M - CANT)) ** 2.1));
}
const { onSide, rim } = flank(halfWidth);

/** Pressed flutes, as a normal map: one of them, tiled up the side. */
function fluteMap(): THREE.Texture {
  const t = canvasTexture(8, 64, (c) => {
    for (let i = 0; i < 64; i++) {
      const lean = Math.sin((i / 64) * Math.PI * 2) * 0.62;
      c.fillStyle = `rgb(128,${Math.round(128 + lean * 127)},${Math.round(128 + Math.sqrt(1 - lean * lean) * 127)})`;
      c.fillRect(0, i, 8, 1);
    }
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 1 / FLUTE_M);
  return t;
}
function paintSoiling(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas, rnd = (a: number, b: number) => a + Math.random() * (b - a);
  ctx.fillStyle = "rgb(26,0,0)"; ctx.fillRect(0, 0, width, height);
  ctx.setTransform(width / LENGTH_M, 0, 0, height / (ROOF_M - 0.6), 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const Y = (y: number) => ROOF_M - y;
  const fade = (x: number, w: number, from: number, to: number, strength: number) => {
    const g = ctx.createLinearGradient(0, Y(from), 0, Y(to));
    g.addColorStop(0, `rgba(255,0,0,${strength})`); g.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(x, Math.min(Y(from), Y(to)), w, Math.abs(from - to));
  };
  fade(0, LENGTH_M, 0.6, 1.4, 0.55); fade(0, LENGTH_M, ROOF_M, 3.1, 0.5);
  for (let i = 0; i < 200; i++) fade(rnd(0, LENGTH_M), rnd(0.02, 0.12), BELT, rnd(0.9, 1.6), rnd(0.03, 0.16));
  for (const w of WINDOWS) for (let i = 0; i < 6; i++) fade(w + rnd(-0.55, 0.55), rnd(0.01, 0.05), GLASS[0], rnd(1.3, 1.8), rnd(0.05, 0.2));
  ctx.fillStyle = "rgba(0,255,0,0.35)";
  for (const x of [5.4, 7.6, 10.2, 13.3, 16.4, 19.2, 21.2]) ctx.fillRect(x, Y(SOLE), 0.02, SOLE - SKIRT);
}

const lit = (color: number, side: THREE.Side = THREE.FrontSide) => new THREE.MeshBasicMaterial({ color, side });
const occlusion = (y: number, z: number, ny: number) => (Math.abs(z) > 1.27 || y > FLOOR ? 0.72 + 0.28 * THREE.MathUtils.smoothstep(y, 0.3, 1.5) : (0.26 + 0.74 * Math.min(1, Math.abs(z) / 1.25) ** 2) * (ny < -0.5 ? 0.5 : 1));

export function makeSorefame(gaugeM: number) {
  const standard = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const dirt = { soiling: canvasTexture(4096, 512, paintSoiling, false), lengthM: LENGTH_M, low: 0.6, high: ROOF_M };
  const worn = <T extends THREE.MeshStandardMaterial>(m: T, grime: number, dust: number, wave = 0, colour = 0x4d443a) => weather(m, { ...dirt, grime, dust, wave, dirt: colour });
  const two = { side: THREE.DoubleSide }, shaded = { vertexColors: true }, flutes = fluteMap();
  const M = {
    fluted: worn(standard(0xa3a7a8, 0.36, 0.72, { normalMap: flutes, vertexColors: true, ...two }), 0.55, 0.3),
    roof: worn(standard(0x8d9090, 0.42, 0.6, { normalMap: flutes, ...two }), 0.6, 0.45, 0, 0x57504a),
    flat: worn(standard(0x93999d, 0.42, 0.55, { vertexColors: true, ...two }), 0.45, 0.3, 0.02),
    moulded: worn(standard(0x8b8f90, 0.4, 0.4, two), 0.55, 0.35, 0.02), bright: worn(standard(0xd4d7d8, 0.25, 0.9, two), 0.25, 0.2),
    end: worn(standard(0x6d6f70, 0.55, 0.3, two), 0.6, 0.5), steel: worn(standard(0x9b9d9c, 0.35, 0.8), 0.4, 0.3),
    under: worn(standard(0x332d28, 0.85, 0.2, shaded), 0.85, 0.6, 0, 0x4a3c2e), wheel: worn(standard(0x5a4b3f, 0.6, 0.5, shaded), 0.6, 0.4, 0, 0x4a3a2c),
    cover: worn(standard(0xb4b3ad, 0.7, 0.2), 0.5, 0.5), iron: worn(standard(0x3b322d, 0.6, 0.5), 0.6, 0.4), rubber: standard(0x101113, 0.8, 0, two),
    tapRed: standard(0xb01a18, 0.5), tapYellow: standard(0xc9a81c, 0.5), plate: worn(standard(0x55585a, 0.6, 0.5, two), 0.6, 0.5), dark: standard(0x101112, 0.95, 0, two),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x030405, roughness: 0.05, ior: 1.8, transparent: true, opacity: 0.68, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
    wall: lit(0x77766c), ceiling: lit(0x8a8a80, THREE.DoubleSide), floor: lit(0x26282a), seat: standard(0x40241b, 0.8, 0, { emissive: 0x40241b, emissiveIntensity: 0.35 }), curtain: lit(0x7d1f14),
    mark: standard(0xffffff, 0.5, 0, { transparent: true, map: canvasTexture(512, 260, (c) => { c.fillStyle = "#17191b"; cpRibbon(c, 2, 1, 508); }, true) }),
    number: standard(0xffffff, 0.5, 0, { map: canvasTexture(1024, 184, (c) => {
      c.fillStyle = "#12509a"; c.fillRect(0, 0, 1024, 184); c.fillStyle = "#e9ecd8"; c.font = "700 128px 'DIN Condensed', 'Arial Narrow', Helvetica, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(NUMBER, 512, 100, 940);
    }, true) }),
    // What could be read on this coach and a sister of the same size; the rest is left as empty boxes.
    panel: standard(0xffffff, 0.5, 0, { map: canvasTexture(2048, 90, (c) => {
      c.fillStyle = "#12509a"; c.fillRect(0, 0, 2048, 90); c.strokeStyle = c.fillStyle = "#dfe3c6"; c.lineWidth = 3; c.textBaseline = "middle";
      const say = (t: string, x: number, y: number, h: number) => { c.font = `600 ${h}px 'Arial Narrow', Helvetica, sans-serif`; c.fillText(t, x, y); };
      for (const [x, w] of [[14, 74], [92, 62], [158, 150], [312, 90], [406, 34], [720, 108], [1340, 150], [1496, 140], [1640, 74], [1718, 130]]) c.strokeRect(x, 10, w, 70);
      say("140", 20, 47, 44); say("CP", 212, 28, 28); say("RENFE", 172, 62, 28); say("Freio  KE-P", 866, 47, 40); say("26.62 m", 1362, 28, 28); say("19.00 m", 1362, 62, 28);
    }, true) }),
  };

  const add = (parts: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g]); };
  const strip = (side: Side, x0: number, x1: number, y0: number, y1: number, proud = 0, rows = 2) => surface(rows, 2, (r, c) => {
    const y = y0 + (y1 - y0) * (r / (rows - 1)), x = c ? x1 : x0;
    return [x, y, side * (halfWidth(y) + proud), x, y];
  }, side < 0);
  /** Along the coach as this side's onlooker reads it, from its left; the other side is this one turned round. */
  const along = (side: Side, x: number) => (side > 0 ? x : LENGTH_M - x);
  const span = (side: Side, a: number, b: number): Pair => (side > 0 ? [a, b] : [LENGTH_M - b, LENGTH_M - a]);

  function bodySide(parts: Parts, side: Side) {
    const flat = roundRect(CORNER, BELT, LENGTH_M - CORNER, CANT, 0.002), glaze = (a: number, b: number) => {
      const pane = roundRect(a, GLASS[0], b, GLASS[1], 0.055), edge = roundRect(a - 0.045, GLASS[0] - 0.045, b + 0.045, GLASS[1] + 0.045, 0.09), trim = edge.clone();
      trim.holes.push(pane);
      flat.holes.push(pane);
      add(parts, M.bright, onSide(trim, side, 0.014), rim(edge, side, 0.014, 0), rim(pane, side, 0.014, -0.03), strip(side, a, b, 2.5, 2.535, 0.002));
      add(parts, M.glass, onSide(pane, side, -0.02));
    };
    for (const x of WINDOWS) glaze(along(side, x) - HALF_WINDOW, along(side, x) + HALF_WINDOW);
    glaze(...span(side, ...NARROW));
    for (const [a, b] of DOORS) flat.holes.push(roundRect(a, BELT + 0.001, b, DOOR[1], 0.02));
    add(parts, M.flat, onSide(flat, side, 0));
    const [f0, f1] = [DOORS[0][1] + 0.12, LENGTH_M - DOORS[0][1] - 0.12];
    add(parts, M.fluted, strip(side, f0, f1, SOLE + 0.03, BELT - 0.02, 0.012, 2), strip(side, f0, f1, SKIRT + 0.06, SOLE - 0.02, 0.004, 6), strip(side, 5.4, LENGTH_M - 5.4, SKIRT, SKIRT + 0.06, 0.004));
    for (const y of [BELT, SOLE]) add(parts, M.bright, strip(side, f0, f1, y - 0.025, y + 0.02, 0.022));
    // Beside the doors the lower side is plain.
    for (const [a, b] of [[CORNER, DOORS[0][0]], [DOORS[0][1], DOORS[0][1] + 0.12], [DOORS[1][0] - 0.12, DOORS[1][0]], [DOORS[1][1], LENGTH_M - CORNER]]) add(parts, M.flat, strip(side, a, b, 0.66, BELT, 0, 8));
    add(parts, M.bright, strip(side, CORNER, LENGTH_M - CORNER, CANT - 0.02, CANT + 0.02, 0.016));
    const [v0, v1] = span(side, ...VENT);
    add(parts, M.dark, strip(side, v0, v1, 2.13, 2.94, 0.004));
    for (let y = 2.14; y < 2.93; y += 0.045) add(parts, M.bright, strip(side, v0 - 0.01, v1 + 0.01, y, y + 0.022, 0.016));
    for (const [a, b] of DOORS) {
      const mid = (a + b) / 2, light = roundRect(mid - 0.17, 2.1, mid + 0.17, 2.88, 0.07), leaf = roundRect(a, DOOR[0], b, DOOR[1], 0.04), frame = roundRect(a - 0.05, DOOR[0] - 0.02, b + 0.05, DOOR[1] + 0.05, 0.07);
      frame.holes.push(leaf.clone()); leaf.holes.push(light);
      add(parts, M.bright, onSide(frame, side, 0.012), rim(leaf, side, 0.012, -0.05)); add(parts, M.flat, onSide(leaf, side, -0.04));
      add(parts, M.rubber, rim(light, side, -0.035, -0.06)); add(parts, M.glass, onSide(light, side, -0.05)); add(parts, M.bright, strip(side, mid - 0.17, mid + 0.17, 2.47, 2.5, -0.045));
      // The well under the door with its two treads.
      add(parts, M.end, box(a, b, 0.66, DOOR[0], side * 1.0, side * 1.03));
      add(parts, M.bright, box(a, b, 0.62, 0.66, side * 1.0, side * 1.4), box(a, b, 0.92, 0.95, side * 1.0, side * 1.36), box(a - 0.02, a, 0.63, DOOR[0], side * 1.0, side * 1.42), box(b, b + 0.02, 0.63, DOOR[0], side * 1.0, side * 1.42));
      for (const x of [a - 0.075, b + 0.075]) add(parts, M.bright, rod([x, 1.34, side * 1.525], [x, 2.36, side * 1.525], 0.014), rod([x, 1.34, side * 1.525], [x, 1.32, side * 1.46], 0.012), rod([x, 2.36, side * 1.525], [x, 2.38, side * 1.46], 0.012));
    }
    const face = (w: number, h: number, x: number, y: number, m: THREE.Material) => add(parts, m, new THREE.PlaneGeometry(w, h).rotateY(side > 0 ? 0 : Math.PI).translate(along(side, x), y, side * (HALF_WIDTH_M + 0.02)));
    face(0.78, 0.396, 3.76, 1.6, M.mark); face(1.0, 0.18, 13.11, 1.8, M.number); face(3.67, 0.16, 13.04, 1.41, M.panel);
    // The roof: fluted flanks and a plain crown.
    const from = CORNER, to = LENGTH_M - CORNER, crown = 3.93;
    add(parts, M.roof, surface(14, 2, (r, c) => { const y = CANT + (crown - CANT) * Math.sin((Math.PI / 2) * (r / 13)), x = c ? to : from; return [x, y, side * halfWidth(y), x, r * 0.13]; }, side < 0));
    add(parts, M.end, surface(6, 2, (r, c) => { const y = crown + (ROOF_M - crown) * Math.sin((Math.PI / 2) * (r / 5)), x = c ? to : from; return [x, y, side * halfWidth(y), x, y]; }, side < 0));
  }

  const body: Parts = new Map(), put: Put = (m, ...g) => add(body, m, ...g);
  for (const side of [1, -1] as const) bodySide(body, side);
  {
    const [x0, x1] = [1.9, LENGTH_M - 1.9];
    for (const side of [1, -1] as const) {
      put(M.wall, surface(2, 2, (r, c) => [c ? x1 : x0, r ? 2.06 : FLOOR, side * 1.37, 0, 0], side > 0), surface(2, 2, (r, c) => [c ? x1 : x0, r ? 3.4 : 3.02, side * 1.34, 0, 0], side > 0));
      for (const w of WINDOWS) for (const s of [-1, 1]) put(M.curtain, box(along(side, w) + s * 0.47 - 0.08, along(side, w) + s * 0.47 + 0.08, 2.08, 3.0, side * 1.3, side * 1.34));
      for (let x = 3.3; x < LENGTH_M - 3.3; x += PITCH_M / 2) put(M.seat, box(x, x + 0.1, FLOOR + 0.4, FLOOR + 1.16, side * 0.34, side * 1.33), box(x + 0.04, x + 0.42, FLOOR + 0.35, FLOOR + 0.46, side * 0.34, side * 1.33));
    }
    put(M.ceiling, box(x0, x1, 3.42, 3.44, -1.33, 1.33)); put(M.floor, box(x0, x1, FLOOR - 0.03, FLOOR, -1.38, 1.38));
    for (const x of [x0, x1, 13.1]) for (const s of [-1, 1]) put(M.ceiling, box(x - 0.01, x + 0.01, FLOOR, 3.42, s * 0.42, s * 1.35));
  }
  for (const c of [(LENGTH_M - PIVOTS_M) / 2, (LENGTH_M + PIVOTS_M) / 2]) coachBogie(put, M, { centre: c, axles: AXLES_M, wheelR: WHEEL_R, gaugeM, top: 0.86 });
  put(M.under, box(1.8, LENGTH_M - 1.8, 0.92, 1.08, -1.32, 1.32), box(6.2, LENGTH_M - 6.2, 0.74, 0.92, -0.14, 0.14), box(8.0, 9.9, 0.38, 0.92, 0.35, 1.22), box(11.2, 12.4, 0.46, 0.92, 0.5, 1.2), box(9.2, 11.0, 0.4, 0.92, -1.22, -0.4), rod([14.4, 0.62, -0.7], [16.6, 0.62, -0.7], 0.25, 22), rod([13.4, 0.62, 0.85], [14.9, 0.62, 0.85], 0.2, 22));
  for (const out of [1, -1] as const) {
    const at = (d: number) => (out > 0 ? LENGTH_M - d : d), plane = at(0);
    // The moulded corner, turning from the side to the end wall and up over the roof.
    for (const side of [1, -1] as const) {
      const turn = (y0: number, y1: number, rows: number) => surface(rows, 9, (r, c) => {
        const y = y0 + (y1 - y0) * Math.sin((Math.PI / 2) * (r / (rows - 1))), a = (c / 8) * (Math.PI / 2), R = 0.3, w = halfWidth(y);
        return [at(END + R - R * Math.sin(a) + (CORNER - END - R) * (1 - c / 8)), y, side * Math.max(0, w - R * Math.min(1, w) * (1 - Math.cos(a))), c * 0.06, y];
      }, side * out > 0);
      put(M.moulded, turn(0.64, CANT, 10), turn(CANT, ROOF_M - 0.004, 18));
      for (const y of [CANT, SOLE]) put(M.bright, surface(2, 9, (r, c) => { const a = (c / 8) * (Math.PI / 2), w = halfWidth(y) + 0.014; return [at(END + 0.3 - 0.312 * Math.sin(a) + (CORNER - END - 0.3) * (1 - c / 8)), y + (r ? 0.02 : -0.02), side * (w - 0.3 * (1 - Math.cos(a))), 0, 0]; }, side * out > 0));
    }
    put(M.end, endWall(at(END), 0.95, ROOF_M - 0.004, (y) => Math.max(0, halfWidth(y) - 0.3 * Math.min(1, halfWidth(y))), out));
    put(M.dark, box(Math.min(at(END), at(END - 0.02)), Math.max(at(END), at(END - 0.02)), FLOOR, 3.2, -0.45, 0.45));
    gangway(put, M, at(END - 0.02), plane + out * 0.02, FLOOR, 3.42, 0.66);
    buffers(put, M, at(END), plane, BUFFER_Y);
    put(M.end, box(Math.min(at(END + 0.1), at(END - 0.03)), Math.max(at(END + 0.1), at(END - 0.03)), 0.84, 1.22, -1.2, 1.2));
    for (const z of [-1.0, 1.0]) put(M.steel, new THREE.TorusGeometry(0.105, 0.016, 8, 28).rotateY(Math.PI / 2).translate(at(END - 0.045), 2.07, z), rod([at(END), 2.07, z], [at(END - 0.045), 2.07, z], 0.11, 24));
  }
  const common = merge(body, occlusion);
  const hook = (out: Side, coupled: boolean) => {
    const parts: Parts = new Map(), at: Put = (m, ...g) => add(parts, m, ...g), [from, to] = out > 0 ? [LENGTH_M - END, LENGTH_M] : [END, 0];
    screwCoupling(at, M, from, to, BUFFER_Y, coupled); brakeHoses(at, M, from, to, 0.96, coupled);
    return merge(parts, occlusion);
  };
  const joined = { [1]: hook(1, true), [-1]: hook(-1, true) }, hanging = { [1]: hook(1, false), [-1]: hook(-1, false) };
  const off = standard(0x5a1416, 0.15), on = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff1408).multiplyScalar(1.6) }), lens = new THREE.CircleGeometry(0.095, 24);

  /** `tail` is the end that closes the train, if either does: it has the lit tail lamps, and nothing on its hook. */
  return (o: { tail: Side | null }): THREE.Group => {
    const coach = new THREE.Group().add(toGroup(common));
    for (const out of [1, -1] as const) coach.add(toGroup((out === o.tail ? hanging : joined)[out]));
    for (const out of [1, -1]) for (const z of [-1.0, 1.0]) {
      const it = new THREE.Mesh(lens, out === o.tail ? on : off);
      it.position.set(out > 0 ? LENGTH_M - END + 0.048 : END - 0.048, 2.07, z);
      it.rotation.y = out * Math.PI / 2;
      coach.add(it);
    }
    return coach;
  };
}
