// DRAWGEAR — what holds a locomotive and its coaches together: side buffers, screw
// couplings, brake hoses, and the rubber tubes round a coach's gangway. Also the
// coil-sprung wheelsets under them. Dimensions are ESTIMATED off photographs of CP's
// 1400 and of its Schindler and Sorefame coaches; the buffers' spacing is from the
// Schindler's drawing.
//
// `out` is the way a vehicle's end faces: 1 at its leading end, -1 at the other.

import * as THREE from "three";

import { box, rod, surface } from "./shapes.ts";

import type { Pair, Put, Side, Vec } from "./shapes.ts";

export const BUFFER_Z = 1.0;                       // half the 2.000 m between buffer centres
type Finish = Record<"iron" | "rubber" | "tapRed" | "tapYellow", THREE.Material>;

/** A bent tube through points; `ribs` turns it into a corrugated vacuum hose. */
export function hose(points: Vec[], r: number, ribs = 0): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.5);
  const tube = new THREE.TubeGeometry(curve, ribs ? ribs * 4 : 28, r, 10);
  if (!ribs) return tube;
  const p = tube.getAttribute("position"), at = new THREE.Vector3(), centre = new THREE.Vector3(), steps = ribs * 4;
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, centre);
    for (let j = 0; j <= 10; j++) {
      const k = i * 11 + j;
      at.fromBufferAttribute(p, k).sub(centre).multiplyScalar(i % 4 < 2 ? 1.1 : 0.88).add(centre);
      p.setXYZ(k, at.x, at.y, at.z);
    }
  }
  tube.computeVertexNormals();
  return tube;
}

/** Two buffers reaching from a headstock at `from` to the coupling plane at `to`. */
export function buffers(put: Put, M: Finish, from: number, to: number, y: number, r = 0.24) {
  const out = Math.sign(to - from), at = (d: number) => to - out * d, reach = Math.abs(to - from);
  for (const z of [-BUFFER_Z, BUFFER_Z]) {
    // The head is slightly domed; its face is what the next vehicle's touches.
    const head = new THREE.LatheGeometry([[0, 0.05], [r * 0.55, 0.05], [r, 0.03], [r, 0.012], [r * 0.7, 0.003], [0, 0]].map(([a, b]) => new THREE.Vector2(a, -b)), 36)
      .rotateZ(-Math.PI / 2 * out).translate(to, y, z);
    put(M.iron, head, rod([at(0.03), y, z], [at(reach * 0.45), y, z], 0.075, 20), rod([at(reach * 0.36), y, z], [from, y, z], 0.115, 24), rod([at(reach * 0.36), y, z], [at(reach * 0.36 + 0.03), y, z], 0.125, 24),
      box(Math.min(from, from + out * 0.03), Math.max(from, from + out * 0.03), y - 0.17, y + 0.17, z - 0.19, z + 0.19));
    for (const a of [-0.13, 0.13]) for (const b of [-0.12, 0.12]) put(M.iron, rod([from + out * 0.03, y + b, z + a], [from + out * 0.055, y + b, z + a], 0.022, 6));
  }
}

/** The draw hook, with its screw link hanging or, `coupled`, drawn across to the next hook. */
export function screwCoupling(put: Put, M: Finish, from: number, to: number, y: number, coupled: boolean) {
  const out = Math.sign(to - from), hookAt = from + out * 0.3;
  put(M.iron, box(Math.min(from, from + out * 0.04), Math.max(from, from + out * 0.04), y - 0.13, y + 0.13, -0.19, 0.19),
    box(Math.min(from, hookAt), Math.max(from, hookAt), y - 0.045, y + 0.045, -0.03, 0.03),
    new THREE.TorusGeometry(0.075, 0.034, 10, 18, Math.PI * 1.25).rotateZ(out > 0 ? -Math.PI * 0.75 : Math.PI * 0.5).translate(hookAt + out * 0.03, y + 0.045, 0));
  const link = (a: Vec, b: Vec, w: number) => { for (const s of [-1, 1]) put(M.iron, rod([a[0], a[1], s * w], [b[0], b[1], s * w], 0.017, 8)); };
  if (coupled) {
    // Half of it: the vehicle in front draws the other.
    const mid: Vec = [to, y - 0.05, 0];
    link([hookAt, y, 0], [to - out * 0.09, y - 0.045, 0], 0.075);
    put(M.iron, rod([to - out * 0.1, y - 0.05, 0], mid, 0.025, 10), rod([to - out * 0.09, y - 0.05, -0.1], [to - out * 0.09, y - 0.05, 0.1], 0.032, 10));
    return;
  }
  const eye: Vec = [hookAt - out * 0.02, y - 0.02, 0], nut: Vec = [hookAt + out * 0.03, y - 0.27, 0], low: Vec = [hookAt - out * 0.02, y - 0.53, 0];
  link(eye, nut, 0.075); link(nut, low, 0.06);
  put(M.iron, rod([nut[0], nut[1], -0.12], [nut[0], nut[1], 0.12], 0.034, 10), rod([low[0], low[1], -0.09], [low[0], low[1], 0.09], 0.022, 8),
    rod([nut[0], nut[1] + 0.05, 0], [low[0], low[1] + 0.08, 0], 0.02, 8), rod([nut[0], nut[1] - 0.1, 0], [nut[0] + out * 0.04, nut[1] - 0.33, 0.11], 0.012, 8), new THREE.SphereGeometry(0.03, 12, 8).translate(nut[0] + out * 0.04, nut[1] - 0.35, 0.115));
}

/** Two air pipes with a red and a yellow tap each side of the hook. Hanging, or joined to the next vehicle's. */
export function brakeHoses(put: Put, M: Finish, from: number, to: number, y: number, coupled: boolean) {
  const out = Math.sign(to - from), x = (d: number) => from + out * d;
  for (const s of [-1, 1] as const) {
    for (const [z, tap] of [[0.36, M.tapRed], [0.56, M.tapYellow]] as const) {
      put(tap, rod([x(0.03), y, s * z], [x(0.16), y, s * z], 0.032, 10), new THREE.SphereGeometry(0.045, 12, 8).translate(x(0.13), y, s * z));
      if (tap === M.tapRed || s > 0) put(tap, box(Math.min(x(0.1), x(0.16)), Math.max(x(0.1), x(0.16)), y + 0.03, y + 0.17, s * z - 0.012, s * z + 0.012));
      const joined = coupled && s > 0;               // one side is in use, the other hangs on its dummy
      const run: Vec[] = joined
        ? [[x(0.15), y - 0.01, s * z], [x(0.27), y - 0.16, s * z], [to - out * 0.09, y - 0.36, s * z], [to, y - 0.4, s * z]]
        : [[x(0.15), y - 0.01, s * z], [x(0.24), y - 0.17, s * z], [x(0.21), y - 0.4, s * z], [x(0.1), y - 0.46, s * (z - 0.1)]];
      put(M.rubber, hose(run, 0.022));
      const end = run[run.length - 1];
      if (!joined) put(tap, new THREE.SphereGeometry(0.034, 10, 8).translate(...end));
    }
  }
}

/** The rubber cushions standing round a gangway door, rounded where they meet the next coach's. */
export function gangway(put: Put, M: { rubber: THREE.Material; plate: THREE.Material }, wall: number, plane: number, floor: number, top: number, halfW = 0.62) {
  const out = Math.sign(plane - wall), x = (a: number, b: number): Pair => (a < b ? [a, b] : [b, a]), r = 0.1, nose = plane - out * r;
  for (const s of [-1, 1]) put(M.rubber, box(...x(wall, nose), floor, top, s * (halfW - r), s * (halfW + r)), rod([nose, floor, s * halfW], [nose, top, s * halfW], r, 20));
  const w = halfW + 0.16, over = r + 0.04;
  put(M.rubber, box(...x(wall, plane - out * over), top - over, top + over, -w, w), rod([plane - out * over, top, -w], [plane - out * over, top, w], over, 20));
  put(M.plate, box(...x(wall, plane - out * 0.03), floor - 0.02, floor + 0.01, -0.5, 0.5), box(...x(wall, wall + out * 0.03), floor, floor + 0.62, -0.42, 0.42));
}

/** A turned solid from (radius, distance along) pairs, its axis across the track, centred at `x`, `y`. */
export const turned = (profile: Pair[], x: number, y: number, z: number, side: Side, sides = 40) =>
  new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)), sides).rotateX(side > 0 ? Math.PI / 2 : -Math.PI / 2).translate(x, y, z);

/** A wheelset: two wheels of radius `r` on their axle. */
export function wheelset(put: Put, m: THREE.Material, x: number, r: number, gaugeM: number) {
  // The section, from the hub's inner face round the flange and tread to its outer face.
  const section: Pair[] = [[0.09, -0.07], [0.2, -0.04], [r - 0.09, -0.05], [r - 0.07, -0.085], [r + 0.03, -0.08], [r + 0.03, -0.055], [r, -0.03], [r - 0.012, 0.05], [r - 0.06, 0.05], [r - 0.09, 0], [0.2, 0.02], [0.17, 0.07], [0.09, 0.07]];
  for (const s of [-1, 1] as const) put(m, turned(section, x, r, s * (gaugeM / 2 + 0.055), s, 48));
  put(m, rod([x, r, -gaugeM / 2], [x, r, gaugeM / 2], 0.085, 16));
}

/** A coil spring standing at (x, z) between two heights. */
export function coil(x: number, z: number, y0: number, y1: number, r: number, wire: number, turns: number) {
  const pts = Array.from({ length: turns * 10 + 1 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2, k = i / (turns * 10);
    return new THREE.Vector3(x + Math.cos(a) * r, y0 + wire + (y1 - y0 - 2 * wire) * k, z + Math.sin(a) * r);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 16, wire, 6);
}

/** A flat plate with a bevelled edge, standing along the track: `outline` is (x, y), its middle at `z`. */
export function sideplate(outline: Pair[], z: number, thick: number) {
  return new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), { depth: thick - 0.02, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 })
    .translate(0, 0, z - thick / 2 + 0.01);
}

/**
 * The bogie both coaches ride on, as photographed under them: axleboxes hung between two
 * coils each from a plain frame, and a leaf-sprung bolster in the middle.
 */
export function coachBogie(put: Put, M: { under: THREE.Material; wheel: THREE.Material; cover: THREE.Material }, o: { centre: number; axles: number; wheelR: number; gaugeM: number; top: number }) {
  const { centre, axles, wheelR, gaugeM, top } = o, half = axles / 2, z0 = 1.12;
  for (const s of [-1, 1] as const) {
    const z = s * z0, sole = top - 0.18;
    const frame: Pair[] = [[-half - 0.52, sole], [-half - 0.52, top], [half + 0.52, top], [half + 0.52, sole], [half - 0.45, sole], [half - 0.62, sole - 0.2], [-half + 0.62, sole - 0.2], [-half + 0.45, sole]];
    put(M.under, sideplate(frame.map(([x, h]): Pair => [centre + x, h]), z, 0.1));
    for (const e of [-1, 1]) {
      const x = centre + e * half;
      put(M.under, box(x - 0.45, x + 0.45, wheelR - 0.17, wheelR - 0.1, z - 0.13, z + 0.13), box(x - 0.13, x + 0.13, wheelR - 0.14, sole, z - 0.1, z + 0.1));
      put(M.cover, rod([x, wheelR, z], [x, wheelR, z + s * 0.17], 0.125, 24), rod([x, wheelR, z + s * 0.17], [x, wheelR, z + s * 0.2], 0.1, 24));
      for (const d of [-0.3, 0.3]) put(M.under, coil(x + d, z, wheelR - 0.1, sole, 0.105, 0.02, 4), rod([x + d, wheelR - 0.2, z], [x + d, sole, z], 0.03, 8));
      put(M.under, box(centre + e * (half - wheelR - 0.12), centre + e * (half - wheelR - 0.05), wheelR - 0.12, wheelR + 0.16, s * 0.86, s * 1.0));
    }
    // Leaf springs under the bolster, and the links they hang by.
    for (let i = 0; i < 5; i++) put(M.under, box(centre - 0.5 + i * 0.075, centre + 0.5 - i * 0.075, wheelR - 0.14 - i * 0.022, wheelR - 0.122 - i * 0.022, z - 0.06, z + 0.06));
    for (const d of [-0.52, 0.52]) put(M.under, rod([centre + d, wheelR - 0.16, z + s * 0.05], [centre + d * 0.92, sole - 0.05, z + s * 0.05], 0.028, 8));
  }
  put(M.under, box(centre - 0.2, centre + 0.2, wheelR, top + 0.02, -1.15, 1.15));
  for (const e of [-1, 1]) wheelset(put, M.wheel, centre + e * half, wheelR, gaugeM);
}

/** A dark wall closing a vehicle's end, following its half-width at each height. */
export function endWall(x: number, y0: number, y1: number, half: (y: number) => number, out: number, rows = 28) {
  return surface(rows, 2, (r, c) => {
    const y = y0 + (y1 - y0) * (1 - (1 - r / (rows - 1)) ** 1.6), z = (c ? 1 : -1) * half(y);
    return [x, y, z, z, y];
  }, out > 0);
}
