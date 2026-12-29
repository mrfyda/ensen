// HUNG BRIDGE — the 25 de Abril whole, as it is seen from all over Lisbon: two towers, the cables, and a stiff
// steel truss with the road on top and the railway inside. Built once, for near and far.
//
// Its towers are where the map has them. Heights and lengths after Wikipedia (1013 m between the towers, which are
// 190.5 m high) and photographs; ASSUMED: how the truss is divided, and how thick each piece is.
//
// For a worker: geometry only.

import { Frame } from "./ribbon.ts";

import type { BridgeBody } from "./bridge-body.ts";
import type { Place, Tint, Vec } from "./ribbon.ts";

/** From the rail up to the road, and to the foot and the head of the truss; and from the middle to its sides, to the cables and to the road's edge (m). */
export const ROAD_UP = 9.6;
const FOOT_UP = -1.5, HEAD_UP = 8.7, SIDE_M = 10.4, CABLE_M = 11.2, ROAD_M = 11.6;
/** From the middle to the inner and the outer edge of the walkways (m). */
const WALK_M = [5, 6.1] as const;
const TOWER_TOP_M = 190.5, PANEL_M = 11.6, HANGER_EVERY = 2, CABLE_R = 0.42;
/** The cable between the towers hangs so far over the road at its lowest (m). */
const LEAST_UP = 3;
const RED: Tint = [0.4, 0.065, 0.035, 0.12], ROAD: Tint = [0.075, 0.075, 0.08, 0], GRATING: Tint = [0.021, 0.022, 0.024, 0], WALK: Tint = [0.06, 0.06, 0.062, 0], RAILING: Tint = [0.24, 0.06, 0.04, 0.2], KERB: Tint = [0.42, 0.41, 0.38, 0];

/** `towers`: how far along the body each stands; the truss runs from one end of it to the other, as the cables do. */
export function hungBridge(body: BridgeBody, towers: [number, number], centre: Place): Frame {
  const f = new Frame(), L = body.lengthM, n = Math.round(L / PANEL_M), mid = (u: number) => (body.leftAt(u) + body.rightAt(u)) / 2, rail = (u: number) => body.topAt(u);
  const p = (u: number, off: number, up: number): Vec => body.at(u, mid(u) + off, rail(u) + up, centre), high = (h: number): Vec => [0, h, 0];
  const along = (u: number, m: number): Vec => { const [x, , z] = body.way(u); return [x * m, 0, z * m]; }, out = (u: number, m: number): Vec => { const [x, , z] = body.way(u); return [-z * m, 0, x * m]; };
  for (let i = 0; i < n; i++) {
    const a = (L * i) / n, b = (L * (i + 1)) / n, m = (a + b) / 2;
    for (const s of [-SIDE_M, SIDE_M]) {
      for (const h of [FOOT_UP, HEAD_UP]) f.beam(p(a, s, h), p(b, s, h), high(0.33), out(m, 0.33), RED);
      f.beam(p(a, s, FOOT_UP), p(a, s, HEAD_UP), along(a, 0.2), out(a, 0.25), RED);
      f.beam(p(a, s, i % 2 ? FOOT_UP : HEAD_UP), p(b, s, i % 2 ? HEAD_UP : FOOT_UP), along(m, 0.24), out(m, 0.24), RED);
      f.beam(p(a, s * (ROAD_M / SIDE_M), ROAD_UP + 0.45), p(b, s * (ROAD_M / SIDE_M), ROAD_UP + 0.45), high(0.42), out(m, 0.14), KERB);
    }
    f.beam(p(a, -SIDE_M, FOOT_UP), p(a, SIDE_M, FOOT_UP), along(a, 0.2), high(0.5), RED);
    f.beam(p(a, -SIDE_M, HEAD_UP), p(a, SIDE_M, HEAD_UP), along(a, 0.18), high(0.6), RED);
    f.beam(p(a, -SIDE_M, FOOT_UP), p(b, SIDE_M, FOOT_UP), along(m, 0.14), high(0.14), RED);
    f.beam(p(a, SIDE_M, FOOT_UP), p(b, -SIDE_M, FOOT_UP), along(m, 0.14), high(0.14), RED);
    // Under the tracks a dark grating, and beside them a walkway with its rails.
    f.beam(p(a, 0, -0.48), p(b, 0, -0.48), out(m, WALK_M[0]), high(0.05), GRATING);
    for (const s of [-1, 1]) {
      const middle = (s * (WALK_M[0] + WALK_M[1])) / 2;
      f.beam(p(a, middle, -0.4), p(b, middle, -0.4), out(m, (WALK_M[1] - WALK_M[0]) / 2), high(0.05), WALK);
      f.beam(p(a, s * WALK_M[0], -0.42), p(b, s * WALK_M[0], -0.42), high(0.09), out(m, 0.05), RAILING);
      for (const h of [0.2, 0.75]) f.bar(p(a, s * WALK_M[1], h), p(b, s * WALK_M[1], h), 0.025, RAILING, 4);
      for (const k of [0, 0.25, 0.5, 0.75]) { const u = a + (b - a) * k; f.beam(p(u, s * WALK_M[1], -0.4), p(u, s * WALK_M[1], 0.75), along(u, 0.03), out(u, 0.03), RAILING); }
    }
    f.beam(p(a, 0, ROAD_UP - 0.2), p(b, 0, ROAD_UP - 0.2), out(m, ROAD_M), high(0.2), ROAD);
  }
  // The cables: from tower to tower, down to the truss at the far ends of the side spans, and on to the ground in their line.
  const [t0, t1] = towers, top = TOWER_TOP_M - centre.z, over = (u: number) => rail(u) + ROAD_UP - centre.z, lowest = over((t0 + t1) / 2) + LEAST_UP;
  const height = (u: number): number => {
    if (u >= t0 && u <= t1) { const x = (2 * u - t0 - t1) / (t1 - t0); return lowest + (top - lowest) * x * x; }
    const [from, end] = u < t0 ? [t0, 0] : [t1, L], x = (u - from) / (end - from), sag = 34 * 4 * x * (1 - x) * 0.25;
    return top + (over(end) - 2 - top) * x - sag;
  };
  const cable = (u: number, s: number): Vec => { const v = p(u, s * CABLE_M, 0); return [v[0], height(u), v[2]]; };
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = (L * i) / n, b = (L * (i + 1)) / n;
    f.bar(cable(a, s), cable(b, s), CABLE_R, RED, 6);
    if (i % HANGER_EVERY === 0 && height(a) > over(a) + 1) f.bar(p(a, s * CABLE_M, HEAD_UP), cable(a, s), 0.07, RED, 3);
  }
  for (const t of towers) {
    const leg = (s: number, z: number): Vec => { const v = p(t, s * CABLE_M, 0); return [v[0], z - centre.z, v[2]]; }, deck = rail(t);
    for (const s of [-1, 1]) {
      f.beam(leg(s, -6), leg(s, 7), along(t, 6), out(t, 5), KERB);
      f.beam(leg(s, 7), leg(s, TOWER_TOP_M), along(t, 2.9), out(t, 1.9), RED);
      f.beam(leg(s, TOWER_TOP_M), leg(s, TOWER_TOP_M + 2.4), along(t, 3.4), out(t, 2.4), RED);
    }
    // Crossed between the legs, under the deck and over it.
    for (const [from, to, fields] of [[8, deck - 5, 2], [deck + ROAD_UP + 9, TOWER_TOP_M - 2, 4]]) {
      const h = (to - from) / fields;
      for (let i = 0; i <= fields; i++) f.beam(leg(-1, from + i * h), leg(1, from + i * h), along(t, 1.3), high(1.1), RED);
      for (let i = 0; i < fields; i++) for (const s of [-1, 1]) f.beam(leg(s, from + i * h), leg(-s, from + (i + 1) * h), along(t, 0.9), high(0.75), RED);
    }
  }
  return f;
}
