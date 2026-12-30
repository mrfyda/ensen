// TUNNEL FRONTS — the wall round a mouth: cut stone with a ring of voussoirs, quoins, a cornice and a parapet, or
// plain concrete with a coping; and the wing walls that hold the cutting on either side.
//
// For a worker: geometry only. ASSUMED: every shape, after that of Campolide of 1887 and the one of Santinho on the Douro.

import { Faces } from "./faces.ts";
import { FLOOR_M, Tunnels } from "./tunnels.ts";

import type { Alignment } from "./alignment.ts";
import type { Place, Vec } from "./ribbon.ts";
import type { TunnelLook } from "./tunnel-lining.ts";
import type { Mouth } from "./tunnels.ts";

/** Of the voussoirs: how deep they are, how long along the ring, how far they stand out, and the joint between two (m). */
const RING = { deep: 0.62, long: 0.5, out: 0.08, joint: 0.022 }, QUOIN_M = 0.46;
const FOOT_M = FLOOR_M - 1.2;
/** Wing walls: as long as this at most, falling so much a metre, spreading so much, and as thick as this. */
const WING = { longM: 13, falls: 0.52, spreads: 0.2, thickM: 0.5, stepM: 1.3 };

/** What is outside a mouth: the ground at a place (m above the sea), and whether anything may be built there from one height to another. */
export interface Outside { ground(x: number, y: number): number; free(x: number, y: number, low: number, high: number): boolean }

export function frontOf(line: Alignment, m: Mouth, look: TunnelLook, centre: Place, outside: Outside, all: Mouth[]): { wall: Faces; trim: Faces } {
  const wall = new Faces(), trim = new Faces(), SPRING_M = Tunnels.spring(m), { beside, top, thick } = Tunnels.front(m), pose = line.at(m.s), cos = Math.cos(pose.heading), sin = Math.sin(pose.heading), stone = look.front === "stone";
  let f = wall;
  /** Metres right of our path, above the rail, and out of the hill. */
  const map = (x: number, z: number) => ({ x: pose.x + sin * x + cos * z * m.out, y: pose.y - cos * x + sin * z * m.out });
  const at = (x: number, up: number, z: number): Vec => { const p = map(x, z); return [p.x - centre.x, m.z + up - centre.z, -(p.y - centre.y)]; };
  const way = (x: number, up: number, z: number): Vec => [sin * x + cos * z * m.out, up, cos * x - sin * z * m.out];
  /** A face across the way in, or any other that is given by its corners, textured by two of its measures. */
  const quad = (c: [number, number, number][], out: [number, number, number], shade: number | number[], by: (v: [number, number, number]) => [number, number] = ([x, y]) => [x, y]) =>
    f.quad(c.map((v) => at(...v)) as [Vec, Vec, Vec, Vec], c.map(by), Array.isArray(shade) ? shade : [shade, shade, shade, shade], way(...out));
  const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, shade: number, turn = 0) => {
    const on = ([x, y]: [number, number, number]): [number, number] => [x + turn, y + turn * 1.7], beside_ = ([, y, z]: [number, number, number]): [number, number] => [z + turn, y + turn * 1.7], over = ([x, , z]: [number, number, number]): [number, number] => [x + turn, z + turn];
    quad([[x0, y0, z1], [x0, y1, z1], [x1, y0, z1], [x1, y1, z1]], [0, 0, 1], shade, on);
    for (const [x, o] of [[x0, -1], [x1, 1]] as const) quad([[x, y0, z0], [x, y1, z0], [x, y0, z1], [x, y1, z1]], [o, 0, 0], shade * 0.92, beside_);
    quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z0], [x1, y1, z1]], [0, 1, 0], shade, over);
    quad([[x0, y0, z0], [x0, y0, z1], [x1, y0, z0], [x1, y0, z1]], [0, -1, 0], shade * 0.55, over);
  };
  const tint = (i: number) => { const v = Math.sin((i + 1) * 91.7 + m.s) * 4373.1; return 0.9 + 0.3 * (v - Math.floor(v)); };

  const [L, R] = [m.left - beside, m.right + beside], middle = (m.left + m.right) / 2, half = (m.right - m.left) / 2, arch = m.bore.kind === "arch", ring = arch && stone;
  const others = all.filter((o) => o !== m && o.out === m.out && Math.abs(o.s - m.s) < 12 && Math.abs(o.z - m.z) < 4);
  /** Another mouth stands on that side, and the two fronts are one wall. */
  const joined = (side: number) => others.some((o) => (side < 0 ? o.right > L - 4 && o.left < m.left : o.left < R + 4 && o.right > m.right));

  // ── The wall, from the opening out to its edges, and what shows of its thickness in the way in ──
  const ceiling = (x: number) => Tunnels.ceiling(m.bore.kind, m, x), over = arch ? Math.max(12, Math.round(half * 4)) : 1;
  const shaded = (y: number) => 0.72 + 0.28 * Math.min(1, Math.max(0, (y + 0.8) / 2.6));
  for (const [x0, x1] of [[L, m.left], [m.right, R]]) for (const [y0, y1] of [[FOOT_M, 1.6], [1.6, top]]) quad([[x0, y0, thick], [x0, y1, thick], [x1, y0, thick], [x1, y1, thick]], [0, 0, 1], [shaded(y0), shaded(y1), shaded(y0), shaded(y1)]);
  for (let i = 0; i < over; i++) {
    // Closer together where the arch is steep.
    const [x0, x1] = [i, i + 1].map((k) => middle - half * Math.cos((Math.PI * k) / over)), [y0, y1] = arch ? [x0, x1].map((x) => (Math.abs(x - middle) > half - 1e-6 ? SPRING_M : ceiling(x))) : [m.roof, m.roof], h = Math.min(top, 1e9);
    quad([[x0, y0, thick], [x0, h, thick], [x1, y1, thick], [x1, h, thick]], [0, 0, 1], [0.82, 1, 0.82, 1]);
    quad([[x0, y0, 0], [x1, y1, 0], [x0, y0, thick], [x1, y1, thick]], [middle - (x0 + x1) / 2, -0.6, 0], [0.4, 0.4, 0.75, 0.75], ([x, , z]) => [z, x * 1.2]);
  }
  for (const [x, o] of [[m.left, 1], [m.right, -1]] as const) quad([[x, FOOT_M, 0], [x, arch ? SPRING_M : m.roof, 0], [x, FOOT_M, thick], [x, arch ? SPRING_M : m.roof, thick]], [o, 0, 0], [0.4, 0.4, 0.7, 0.7], ([, y, z]) => [z, y]);
  for (const [x, o] of [[L, -1], [R, 1]] as const) quad([[x, FOOT_M, 0], [x, top, 0], [x, FOOT_M, thick], [x, top, thick]], [o, 0, 0], 0.85, ([, y, z]) => [z, y]);
  quad([[L, top, 0], [L, top, thick], [R, top, 0], [R, top, thick]], [0, 1, 0], 1, ([x, , z]) => [x, z]);

  // Rough stone fills it; what frames it is cut smooth.
  f = stone ? trim : wall;
  if (ring) {
    // ── Voussoirs round the arch, a keystone, and quoins under them ────────
    const high = m.roof - SPRING_M, run = Math.PI * Math.sqrt((half ** 2 + high ** 2) / 2), n = 2 * Math.round(run / RING.long / 2) + 1, front = thick + RING.out;
    const point = (a: number, deep: number): [number, number] => {
      const [x, y] = [-Math.cos(a) * half, Math.sin(a) * high], [nx, ny] = [x / half ** 2, y / high ** 2], l = Math.hypot(nx, ny) || 1;
      return [middle + x + (nx / l) * deep, SPRING_M + y + (ny / l) * deep];
    };
    for (let i = 0; i < n; i++) {
      const key = i === (n - 1) / 2, deep = RING.deep + (key ? 0.2 : i % 2 ? 0 : 0.05), z = front + (key ? 0.07 : 0), gap = RING.joint / RING.long / 2, [a, b] = [(i + gap) / n, (i + 1 - gap) / n].map((v) => v * Math.PI), shade = tint(i) * (key ? 1.08 : 1);
      const [p, q, r, s] = [point(a, 0), point(b, 0), point(a, deep), point(b, deep)], turn = i * 0.61, along = (i / n) * run;
      quad([[...p, z], [...r, z], [...q, z], [...s, z]], [0, 0, 1], [shade * 0.92, shade, shade * 0.92, shade], ([x, y]) => { const inner = Math.hypot(x - middle, y - SPRING_M); return [inner + turn, along + (Math.abs(x - p[0]) + Math.abs(y - p[1]) < Math.abs(x - q[0]) + Math.abs(y - q[1]) ? 0 : RING.long)]; });
      // Its edges, towards the way in and away from it, and the joints on both sides.
      quad([[...p, thick - 0.02], [...q, thick - 0.02], [...p, z], [...q, z]], [middle - p[0], -1, 0], shade * 0.6, ([x, , w]) => [w, x]);
      quad([[...r, thick - 0.02], [...s, thick - 0.02], [...r, z], [...s, z]], [r[0] - middle, 1, 0], shade * 0.95, ([x, , w]) => [w, x]);
      for (const [u, v, o] of [[p, r, -1], [q, s, 1]] as const) quad([[...u, thick - 0.02], [...v, thick - 0.02], [...u, z], [...v, z]], [o * Math.sin(a), o * Math.cos(a), 0], shade * 0.4, ([x, , w]) => [w, x]);
    }
    const rows = Math.round((SPRING_M - FLOOR_M) / QUOIN_M), tall = (SPRING_M - FLOOR_M) / rows;
    for (const side of [-1, 1]) for (let i = 0; i < rows; i++) {
      const wide = i % 2 ? RING.deep : RING.deep * 1.45, inner = side < 0 ? m.left : m.right, y = FLOOR_M + i * tall;
      block(Math.min(inner, inner + side * wide), Math.max(inner, inner + side * wide), y + RING.joint / 2, y + tall - RING.joint / 2, thick - 0.02, front, tint(i * 3 + side), i * 0.47);
    }
  }

  // ── What crowns it ───────────────────────────────────────────────────────
  if (m.bore.kind === "slab") {
    block(L - 0.25, R + 0.25, m.roof - 0.05, top + 0.25, thick - 0.05, thick + 0.18, 1);
    return { wall, trim };
  }
  const [cl, cr] = [L - (joined(-1) ? 0 : 0.18), R + (joined(1) ? 0 : 0.18)];
  if (stone) {
    block(cl, cr, top - 0.42, top - 0.27, thick - 0.02, thick + 0.12, 0.98); block(cl, cr, top - 0.27, top - 0.08, thick - 0.02, thick + 0.26, 1.08);
    f = wall; block(L, R, top - 0.08, top + 0.42, 0.05, thick, 1); f = trim; block(cl, cr, top + 0.42, top + 0.58, -0.05, thick + 0.1, 1.1);
  } else block(cl, cr, top - 0.02, top + 0.24, -0.1, thick + 0.14, 1.06);

  if (m.day[0] > m.day[1]) return { wall, trim };

  // ── Wing walls, as long as there is a bank to hold ───────────────────────
  for (const side of [-1, 1]) {
    if (joined(side)) continue;
    const edge = side < 0 ? L : R, crest = top - (stone ? 0.42 : 0.1), face = (z: number) => edge - side * 0.25 + side * (z - thick) * WING.spreads;
    let last: { z: number; high: number } | null = null, run = 0;
    for (let z = thick - 0.12; z < WING.longM; z += WING.stepM) {
      const x = face(z), behind = [0.9, 2.2].map((d) => map(x + side * d, z)).map((p) => outside.ground(p.x, p.y) - m.z), high = Math.min(last?.high ?? Infinity, crest - Math.max(0, z - thick - 1) * WING.falls, Math.max(...behind) + 0.4), p = map(x, z);
      if (!(high >= 0.7) || !outside.free(p.x, p.y, m.z + FOOT_M, m.z + high)) break;
      if (last) {
        const [x0, x1, b0, b1] = [face(last.z), x, face(last.z) + side * WING.thickM, x + side * WING.thickM], on = ([, y, w]: [number, number, number]): [number, number] => [w, y];
        f = wall;
        quad([[x0, FOOT_M, last.z], [x0, last.high, last.z], [x1, FOOT_M, z], [x1, high, z]], [-side, 0, 0], [0.7, 0.98, 0.7, 0.98], on);
        quad([[b0, FOOT_M, last.z], [b0, last.high, last.z], [b1, FOOT_M, z], [b1, high, z]], [side, 0, 0], 0.9, on);
        // Its coping, a little wider than the wall.
        f = stone ? trim : wall;
        const c = 0.1, h = 0.16, flat = ([x_, , w]: [number, number, number]): [number, number] => [x_, w];
        quad([[x0 - side * c, last.high + h, last.z], [b0 + side * c, last.high + h, last.z], [x1 - side * c, high + h, z], [b1 + side * c, high + h, z]], [0, 1, 0], 1.12, flat);
        quad([[x0 - side * c, last.high - 0.02, last.z], [x0 - side * c, last.high + h, last.z], [x1 - side * c, high - 0.02, z], [x1 - side * c, high + h, z]], [-side, 0, 0], 1.05, on);
        quad([[x0 - side * c, last.high - 0.02, last.z], [x0, last.high - 0.02, last.z], [x1 - side * c, high - 0.02, z], [x1, high - 0.02, z]], [0, -1, 0], 0.5, flat);
      }
      last = { z, high }; run++;
    }
    // Its end.
    if (last && run > 1) { f = wall; const x = face(last.z), b = x + side * WING.thickM; quad([[x, FOOT_M, last.z], [x, last.high + 0.16, last.z], [b, FOOT_M, last.z], [b, last.high + 0.16, last.z]], [0, 0, 1], [0.7, 1, 0.7, 1]); }
  }
  return { wall, trim };
}
