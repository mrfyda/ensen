// TUNNEL LINING — a bore as one sees it from inside: walls and vault, refuges in them, cables along them,
// lamps on them, and what lies under the track. What each is made of comes from tunnel-book.ts, how it
// looks from lining-look.ts.
//
// For a worker: geometry only. ASSUMED: where refuges are and how the cables hang.

import * as THREE from "three";

import { roofOver } from "./bores.ts";
import { FLOOR_M, Tunnels } from "./tunnels.ts";

import type { Place } from "./ribbon.ts";
import type { Across, Bore } from "./tunnels.ts";

export const LININGS = ["ashlar", "brick", "concrete", "sprayed", "rock"] as const;
/** What a wall is made of: cut stone; brick; concrete cast against boards; concrete sprayed on; and the rock itself. */
export type Lining = (typeof LININGS)[number];
export interface TunnelLook {
  walls: Lining;
  vault: Lining;
  front: "stone" | "concrete";
  /** Rails let into a floor of concrete, with no ballast. */
  slab?: boolean;
  lamps?: LampKind;
  /** A pipe for the fire brigade, and a band that shows the way out. */
  main?: boolean;
}

/** Lamps on both walls by turns: how far apart on each (m), how high (m), and their light. */
export const TUNNEL_LAMPS = {
  white: { everyM: 10, upM: 2.75, sizeM: [1.2, 0.13, 0.12], light: [1.9, 1.75, 1.35] },
  sodium: { everyM: 90, upM: 3.3, sizeM: [0.34, 0.24, 0.2], light: [6.5, 2.9, 0.5] },
} as const;
export type LampKind = keyof typeof TUNNEL_LAMPS;

/** What a tunnel's lamps give the track under them, as a share of what a platform's do; below 0 where that is the light of sodium. */
export function lampsGive(look: TunnelLook, along: number, fromLeft: number, fromRight: number): number {
  if (!look.lamps) return 0;
  const { everyM, upM } = TUNNEL_LAMPS[look.lamps];
  let sum = 0;
  for (const [off, phase] of [[fromLeft, 0], [fromRight, 0.5]]) {
    const run = (((along / everyM + phase + 0.5) % 1) - 0.5) * everyM;
    for (const k of [-1, 0, 1]) sum += upM / Math.sqrt(off * off + upM * upM + (run + k * everyM) ** 2) / (off * off + upM * upM + (run + k * everyM) ** 2);
  }
  return look.lamps === "white" ? 2.1 * sum : -7 * sum;
}

/** From the outermost track to the wall, but for one that makes room for its neighbour. */
const SIDE_M = 2.6;
const ARC = 16, SLAB_FLOOR_M = -0.09;
/** How closely each is measured along the tunnel, and how far it bulges. */
const STEP_M: Record<Lining, number> = { ashlar: 5, brick: 5, concrete: 5, sprayed: 1.6, rock: 1.1 };
const BULGE_M: Partial<Record<Lining, number>> = { sprayed: 0.09, rock: 0.5 };
const REFUGE = { everyM: 50, wide: 1.3, top: 1.65, sill: -0.35, deep: 0.8, from: 80, frame: 0.1 };
const CASING = { beside: 0.5, above: 0.95 };
/** How far round a corner of a box its walls reach over the roof. */
const SLAB = { beside: 0.35, above: 0.6 };

type Rgba = [number, number, number, number];
/** The colour of what is painted. For a lining (last figure 1) instead: how much soot lies on it, and how light it is. */
const WHITE: Rgba = [0.27, 0.26, 0.235, 0], BLACK: Rgba = [0.02, 0.02, 0.022, 0], ZINC: Rgba = [0.055, 0.055, 0.052, 0], RED: Rgba = [0.3, 0.025, 0.02, 0], LEAD: Rgba = [0.36, 0.42, 0.06, 0];

/** A point round the section: metres right of our path and above the rail, which way it faces, and how far up from the nearer floor along the wall. */
interface Point { off: number; up: number; no: number; nu: number; v: number; soot: number; vault: boolean }

/** Faces of a lining, with what lining-look.ts needs to know of each corner. */
class Sheet {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly dark: number[] = [];
  private readonly cross: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];
  readonly lamps: number;
  constructor(lamps: LampKind | undefined) { this.lamps = lamps === "white" ? 1 : lamps ? 2 : 0; }

  get empty(): boolean { return !this.index.length; }
  /** `cross`: how far it is from the left wall, from the right one, and above the rail (m). */
  corner(p: THREE.Vector3, n: THREE.Vector3, uv: [number, number], dark: number, cross: [number, number, number], color: Rgba): number {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(...uv); this.dark.push(dark); this.cross.push(...cross, this.lamps); this.color.push(...color);
    return this.dark.length - 1;
  }
  /** Two corners and the same two further on, facing the way their normals do. */
  quad(a: number, b: number, c: number, d: number): void {
    const at = (list: number[], i: number) => new THREE.Vector3(list[3 * i], list[3 * i + 1], list[3 * i + 2]), p = at(this.pos, a), n = at(this.nor, a).add(at(this.nor, d));
    this.index.push(...(at(this.pos, b).sub(p).cross(at(this.pos, c).sub(p)).dot(n) > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
  }
  geometry(bulging: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [["position", this.pos, 3], ["uv", this.uv, 2], ["dark", this.dark, 1], ["cross", this.cross, 4]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    g.setAttribute("color", new THREE.Uint8BufferAttribute(Uint8Array.from(this.color, (v) => Math.round(255 * Math.max(0, Math.min(1, v)))), 4, true));
    g.setIndex(this.index);
    if (bulging) g.computeVertexNormals(); else {
      const nor = new Int8Array((4 * this.nor.length) / 3);                      // by fours, as the card likes them
      this.nor.forEach((v, i) => { nor[4 * Math.floor(i / 3) + (i % 3)] = Math.round(127 * v); });
      g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
    }
    return g;
  }
}

/** Lining by what it is made of, the floor, and the glass of the lamps. */
export interface Inside { linings: Map<Lining, THREE.BufferGeometry>; floor: THREE.BufferGeometry; glass: THREE.BufferGeometry[] }

export function lineTunnel(t: Tunnels, bore: Bore, look: TunnelLook, centre: Place, floorTileM: number): Inside {
  const sheets = new Map<Lining, Sheet>(), floor = new Sheet(look.lamps), glass: THREE.BufferGeometry[] = [], long = bore.to - bore.from;
  const sheet = (of: Lining) => { let s = sheets.get(of); if (!s) sheets.set(of, s = new Sheet(look.lamps)); return s; };
  const others = t.bores.filter((b) => b !== bore && b.from < bore.to && b.to > bore.from), rough = BULGE_M[look.walls] ?? BULGE_M[look.vault];
  const alone = (s: number, a: Across) => !others.some((o) => { const b = t.across(o, s); return s > o.from && s < o.to && b.left < a.right + 2 && b.right > a.left - 2 && Math.abs(b.z - a.z) < 6; });
  /** Where another bore comes in, its opening is left out of the wall. */
  const opens = (s: number, a: Across, off: number, up: number) => others.some((o) => {
    const b = t.across(o, s);
    return s > o.from && s < o.to && Math.abs(b.z - a.z) < 1.5 && off > b.left + 0.05 && off < b.right - 0.05 && up < Tunnels.ceiling(o.kind, b, off) - 0.05;
  });
  const under = look.slab ? SLAB_FLOOR_M - 0.02 : FLOOR_M;

  // ── Where sections are taken, with a refuge on one side or the other ─────
  const refuges: { from: number; to: number; side: 0 | 1 }[] = [];
  if (long > REFUGE.from && look.walls !== "rock") for (let k = 1; k * REFUGE.everyM / 2 < long - 10; k++) {
    const s = bore.from + (k * REFUGE.everyM) / 2;
    if ([-6, 0, 6].every((d) => alone(s + d, t.across(bore, s + d)))) refuges.push({ from: s - REFUGE.wide / 2, to: s + REFUGE.wide / 2, side: (k % 2) as 0 | 1 });
  }
  const step = Math.min(STEP_M[look.walls], STEP_M[look.vault]), n = Math.max(1, Math.round(long / step));
  const stops = [...Array.from({ length: n + 1 }, (_, i) => bore.from + (long * i) / n).filter((s) => !refuges.some((r) => s > r.from - 0.3 && s < r.to + 0.3)), ...refuges.flatMap((r) => [r.from, r.to])].sort((a, b) => a - b);

  // ── Walls and vault ──────────────────────────────────────────────────────
  const at = (s: number) => {
    const a = t.across(bore, s), place = t.placer(s, a.z, centre), origin = place(0, 0), dark = t.dark(s, (a.left + a.right) / 2, a.z);
    const way = (o: number, u: number) => place(o, u).sub(origin).normalize(), cross = (off: number, up: number): [number, number, number] => [off - a.left, a.right - off, up];
    return { s, a, place, way, cross, dark, ring: section(bore, a, under) };
  };
  type Row = ReturnType<typeof at>;
  const rows = stops.map(at);
  /** The corners of a row in the sheet of its walls or of its vault. */
  const corners = (row: Row, vault: boolean) => {
    const of = vault ? look.vault : look.walls, to = sheet(of), bulge = BULGE_M[of] ?? 0;
    return row.ring.map((p, i) => {
      if (look.walls !== look.vault && (vault ? !p.vault : p.vault && row.ring[i - 1].vault && row.ring[i + 1].vault)) return -1;
      const out = bulge && p.up > under + 0.1 ? bulge * lumps(row.s, p.v + (p.off > (row.a.left + row.a.right) / 2 ? 50 : 0), of === "rock" ? 2.4 : 0.9) : 0;
      return to.corner(row.place(p.off - p.no * out, p.up - p.nu * out), row.way(p.no, p.nu), [row.s - bore.from, p.v], row.dark, row.cross(p.off, p.up), [p.soot, 1, 0, 1]);
    });
  };
  let last: { row: Row; walls: number[]; vault: number[] } | null = null;
  for (const row of rows) {
    const walls = corners(row, false), now = { row, walls, vault: look.walls === look.vault ? walls : corners(row, true) };
    if (last) {
      const s = (last.row.s + row.s) / 2, a = t.across(bore, s), hole = refuges.find((r) => s > r.from && s < r.to);
      for (let i = 0; i + 1 < row.ring.length; i++) {
        const [p, q] = [row.ring[i], row.ring[i + 1]], off = (p.off + q.off) / 2, up = (p.up + q.up) / 2;
        if (p.off === q.off && p.up === q.up) continue;                                      // a corner, with one normal for each side of it
        if (hole && (hole.side ? off > a.right - 0.3 : off < a.left + 0.3) && up < REFUGE.top) continue;
        if (opens(s, a, off, up)) continue;
        const of = p.vault && q.vault, [k0, k1] = [of ? last.vault : last.walls, of ? now.vault : now.walls];
        sheet(of ? look.vault : look.walls).quad(k0[i], k0[i + 1], k1[i], k1[i + 1]);
      }
      if (hole) refuge(sheet(look.walls), at(hole.from), at(hole.to), hole.side);
      outside(sheet(look.walls), last.row, row, s, a);
      underfoot(last.row, row);
    }
    last = now;
  }

  /** A niche for whoever works in there when a train comes, with a white edge. */
  function refuge(to: Sheet, a: Row, b: Row, side: 0 | 1): void {
    const sign = side ? 1 : -1, wall = (r: Row) => (side ? r.a.right : r.a.left), { top, sill, deep, frame } = REFUGE;
    const along = b.place(0, 0).sub(a.place(0, 0)).normalize(), tint = (light: number): Rgba => [0.35, light, 0, 1];
    const face = (p: [Row, number, number][], n: THREE.Vector3, uv: [number, number][], color: Rgba) => {
      const k = p.map(([r, d, up], i) => to.corner(r.place(wall(r) + sign * d, up), n, uv[i], r.dark, r.cross(wall(r) + sign * d, up), color));
      to.quad(k[0], k[1], k[2], k[3]);
    };
    const u = a.s - bore.from, w = b.s - a.s, inward = a.way(-sign, 0);
    face([[a, deep, sill], [a, deep, top], [b, deep, sill], [b, deep, top]], inward, [[u, sill], [u, top], [u + w, sill], [u + w, top]], tint(0.6));
    for (const [r, n] of [[a, along], [b, along.clone().negate()]] as const) face([[r, 0, sill], [r, 0, top], [r, deep, sill], [r, deep, top]], n, [[u, sill], [u, top], [u + deep, sill], [u + deep, top]], tint(0.75));
    face([[a, 0, top], [a, deep, top], [b, 0, top], [b, deep, top]], a.way(0, -1), [[u, 0], [u, deep], [u + w, 0], [u + w, deep]], tint(0.5));
    face([[a, 0, sill], [a, deep, sill], [b, 0, sill], [b, deep, sill]], a.way(0, 1), [[u, 0], [u, deep], [u + w, 0], [u + w, deep]], tint(0.6));
    if (under < sill) face([[a, 0, under], [a, 0, sill], [b, 0, under], [b, 0, sill]], inward, [[u, 0], [u, sill - under], [u + w, 0], [u + w, sill - under]], tint(1));
    // Painted round it, a little before the wall.
    const paint = (s0: number, s1: number, low: number, high: number) => { const [p, q] = [at(s0), at(s1)]; face([[p, -0.012, low], [p, -0.012, high], [q, -0.012, low], [q, -0.012, high]], inward, [[0, 0], [0, 1], [1, 0], [1, 1]], WHITE); };
    paint(a.s - frame, a.s, Math.max(sill, -0.1), top + frame); paint(b.s, b.s + frame, Math.max(sill, -0.1), top + frame); paint(a.s, b.s, top, top + frame);
  }

  /** What shows where no ground lies over it; not where another bore runs beside it or into it. */
  function outside(to: Sheet, p: Row, q: Row, s: number, a: Across): void {
    if (bore.kind !== "slab" && !alone(s, a)) return;
    const { beside, above } = bore.kind === "slab" ? SLAB : CASING;
    // Under another one, or under track that has pressed its roof down (bores.ts), it is no thicker than there is room for.
    const over = Math.min(a.roof < roofOver(bore.kind, (a.right - a.left) / 2 - SIDE_M, bore.wired) - 0.05 ? 0.1 : above, ...others.filter((o) => s > o.from && s < o.to).map((o) => t.across(o, s)).filter((b) => b.z > a.z + 6 && b.left < a.right + 1 && b.right > a.left - 1).map((b) => Math.max(0.02, b.z + FLOOR_M - 0.05 - a.z - a.roof)));
    // Where one stands beside it, wall to wall, that one hides it.
    if (others.filter((o) => s > o.from && s < o.to).map((o) => t.across(o, s)).some((b) => b.z > a.z + 1.5 && b.left < a.right + beside && b.right > a.left - beside && b.z + FLOOR_M < a.z + a.roof + over)) return;
    const skin = (r: Row): [number, number][] => [[r.a.right + beside, FLOOR_M], [r.a.right + beside, r.a.roof + over], [r.a.left - beside, r.a.roof + over], [r.a.left - beside, FLOOR_M]];
    const [one, two] = [skin(p), skin(q)];
    for (let i = 0; i < 3; i++) {
      const n = p.way(i === 0 ? 1 : i === 2 ? -1 : 0, i === 1 ? 1 : 0);
      const k = ([[p, one[i]], [p, one[i + 1]], [q, two[i]], [q, two[i + 1]]] as [Row, [number, number]][]).map(([r, [off, up]], j) => to.corner(r.place(off, up), n, [r.s - bore.from, i * 6 + (j % 2) * 6], 0, [50, 50, up], [0, 1, 0, 1]));
      to.quad(k[0], k[1], k[2], k[3]);
    }
  }

  function underfoot(p: Row, q: Row): void {
    const up = look.slab ? SLAB_FLOOR_M : FLOOR_M, n = p.way(0, 1);
    const k = ([[p, p.a.left], [p, p.a.right], [q, q.a.left], [q, q.a.right]] as [Row, number][]).map(([r, off]) => floor.corner(r.place(off, up), n, [(r.s - bore.from) / floorTileM, off / floorTileM], r.dark, r.cross(off, up), [1, 1, 1, 1]));
    floor.quad(k[0], k[1], k[2], k[3]);
  }

  // ── An end inside another bore is closed but for that one's own opening ──
  const open = [t.opens(bore, 0), t.opens(bore, 1)];
  for (const end of [0, 1]) {
    if (open[end]) continue;
    const row = at(end ? bore.to : bore.from), { a } = row, CELL = 0.4, n = row.place(0, 0).sub(at(row.s + (end ? 1 : -1)).place(0, 0)).normalize(), to = sheet(look.walls);
    const next = t.bores.filter((b) => b !== bore && row.s > b.from - 6 && row.s < b.to + 6).map((b) => ({ kind: b.kind, ...t.across(b, row.s) })).filter((b) => Math.abs(b.z - a.z) < 1.5);
    for (let x = a.left; x < a.right; x += CELL) for (let y = FLOOR_M; y < Tunnels.ceiling(bore.kind, a, x + CELL / 2); y += CELL) {
      if (next.some((b) => x + CELL / 2 > b.left && x + CELL / 2 < b.right && y + CELL / 2 < Tunnels.ceiling(b.kind, b, x + CELL / 2))) continue;
      const k = [[x, y], [x, y + CELL], [x + CELL, y], [x + CELL, y + CELL]].map(([off, up]) => to.corner(row.place(off, up), n, [off, up], 1, row.cross(off, up), [0.5, 0.9, 0, 1]));
      to.quad(k[0], k[1], k[2], k[3]);
    }
  }
  // Panels do not meet an opening exactly: a casing round both bores keeps the sky out of the chinks.
  if (!open.every(Boolean)) {
    const [from, to] = [open[0] ? bore.from + 3 : bore.from, open[1] ? bore.to - 3 : bore.to], count = Math.max(1, Math.ceil((to - from) / 5)), into = sheet(look.walls);
    let ring: { p: THREE.Vector3; n: THREE.Vector3 }[] | null = null;
    for (let i = 0; i <= count; i++) {
      const row = at(from + ((to - from) * i) / count), all = [row.a, ...others.filter((b) => row.s > b.from && row.s < b.to).map((b) => t.across(b, row.s)).filter((a) => Math.abs(a.z - row.a.z) < 1.5)];
      const [left, right, roof] = [Math.min(...all.map((a) => a.left)) - 0.5, Math.max(...all.map((a) => a.right)) + 0.5, Math.max(...all.map((a) => a.roof)) + 0.5], [low, mid] = [FLOOR_M - 0.5, (left + right) / 2];
      const next = [[left, low], [left, roof], [right, roof], [right, low]].map(([off, up]) => ({ p: row.place(off, up), n: row.way(mid - off, roof / 2 - up) }));
      const before = ring;
      if (before) for (let k = 0; k < 4; k++) {
        const c = [before[k], before[(k + 1) % 4], next[k], next[(k + 1) % 4]].map(({ p, n }) => into.corner(p, n, [0, 0], 1, [50, 50, 0], [0.9, 0.3, 0, 1]));
        into.quad(c[0], c[1], c[2], c[3]);
      }
      ring = next;
    }
  }

  // ── What hangs on the walls ──────────────────────────────────────────────
  if (long > 30) {
    const lines: { side: 0 | 1; up: number; high: number; from: number; sag: number; color: Rgba }[] = [], add = (side: 0 | 1, up: number, high: number, color: Rgba, sag = 0.045, from = 0.11) => lines.push({ side, up, high, color, sag, from });
    if (look.main) { add(1, 2.28, 0.13, RED, 0, 0.12); for (const side of [0, 1] as const) add(side, 1.3, 0.14, LEAD, 0, 0.02); }
    add(0, 2.02, 0.055, BLACK); if (bore.wired) { add(0, 1.92, 0.04, BLACK); add(1, look.main ? 2.5 : 2.02, 0.06, BLACK, 0.03); if (look.walls === "concrete") add(0, 2.12, 0.05, ZINC, 0); }
    const HANG_M = 2.5, count = Math.round((long - 2) / (HANG_M / 2)), hung = Array.from({ length: count + 1 }, (_, i) => at(bore.from + 1 + ((long - 2) * i) / count)), to = sheet(look.walls);
    const side = (r: Row, s: 0 | 1, d: number) => (s ? r.a.right - d : r.a.left + d);
    for (const l of lines) {
      // One that does not sag needs no more corners than the tunnel's bends do.
      const each = l.sag ? 1 : 4, sign = l.side ? -1 : 1;
      let before: number[] | null = null, was = NaN;
      for (let i = 0; i <= count; i = i < count ? Math.min(count, i + each) : count + 1) {
        const r = hung[i], now = [0, 1].map((top) => { const up = l.up + (top ? l.high : 0) - (i % 2 ? l.sag : 0); return to.corner(r.place(side(r, l.side, l.from), up), r.way(sign, top ? 1.2 : -0.5), [0, 0], r.dark, r.cross(side(r, l.side, l.from), up), l.color); }), s = (r.s + was) / 2;
        if (before) { const a = t.across(bore, s); if (!opens(s, a, l.side ? a.right : a.left, l.up)) to.quad(before[0], before[1], now[0], now[1]); }
        before = now; was = r.s;
      }
    }
    // A bracket under them, where they do not sag.
    for (const s of [0, 1] as const) {
      const on = lines.filter((l) => l.side === s && l.color !== LEAD);
      if (!on.length) continue;
      const low = Math.min(...on.map((l) => l.up)) - 0.06, high = Math.max(...on.map((l) => l.up + l.high)) + 0.03;
      for (let i = 0; i < count; i += 2) {
        const r = hung[i], sign = s ? -1 : 1, wall = side(r, s, 0);
        if (opens(r.s, r.a, wall, low)) continue;
        const e = at(r.s + 0.045), n = r.place(0, 0).sub(e.place(0, 0)).normalize(), d = sign * 0.16;
        for (const [a, b, c, g, normal] of [[r.place(wall, low), r.place(wall, high), r.place(wall + d, low), r.place(wall + d, high), n], [r.place(wall + d, low), r.place(wall + d, high), e.place(wall + d, low), e.place(wall + d, high), r.way(sign, 0)]] as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3][]) {
          const k = [a, b, c, g].map((v) => to.corner(v, normal, [0, 0], r.dark, r.cross(wall, low), ZINC)); to.quad(k[0], k[1], k[2], k[3]);
        }
      }
    }
  }
  if (look.lamps) {
    const { everyM, upM, sizeM: [wide, high, deep] } = TUNNEL_LAMPS[look.lamps];
    for (let k = 0; (k * everyM) / 2 < long; k++) {
      const s = bore.from + (k * everyM) / 2, right = k % 2, r = at(s), off = (right ? r.a.right - deep : r.a.left + deep) - (right ? 1 : -1) * inwards(bore, r.a, upM);
      if (opens(s, r.a, off, upM)) continue;
      const p = r.place(off, upM), way = r.place(off + 1, upM).sub(p);
      glass.push(new THREE.BoxGeometry(wide, high, deep).rotateY(Math.atan2(way.x, way.z)).translate(p.x, p.y, p.z));
    }
  }

  return { linings: new Map([...sheets].filter(([, s]) => !s.empty).map(([of, s]) => [of, s.geometry(!!rough)])), floor: floor.geometry(false), glass };
}

/** How far a vault has leant in at a height. */
function inwards(bore: Bore, a: Across, up: number): number {
  const spring = Tunnels.spring(a);
  if (bore.kind !== "arch" || up <= spring) return 0;
  return ((a.right - a.left) / 2) * (1 - Math.sqrt(Math.max(0, 1 - ((up - spring) / (a.roof - spring)) ** 2)));
}

/** The wall from floor to floor, left to right. */
function section(bore: Bore, a: Across, under: number): Point[] {
  const { left, right, roof } = a, spring = Tunnels.spring(a), middle = (left + right) / 2, half = (right - left) / 2, out: Point[] = [], tracks = [left + 2.6, right - 2.6];
  /** Smoke rose over the tracks and hung under the roof. */
  const soot = (off: number, up: number) => Math.max(0.2, Math.min(1, (up - 0.6) / (roof - 1.8))) * (0.62 + 0.38 * Math.max(...tracks.map((v) => Math.exp(-(((off - v) / 1.3) ** 2)))));
  const add = (off: number, up: number, no: number, nu: number, vault: boolean) => {
    const was = out[out.length - 1], l = Math.hypot(no, nu);
    out.push({ off, up, no: no / l, nu: nu / l, v: was ? was.v + Math.hypot(off - was.off, up - was.up) : 0, soot: soot(off, up), vault });
  };
  const foot = [under, REFUGE.top];
  for (const up of foot) add(left, up, 1, 0, false);
  if (bore.kind === "arch") for (let i = 0; i <= ARC; i++) { const turn = Math.PI * (1 - i / ARC), x = Math.cos(turn), y = Math.sin(turn); add(middle + half * x, spring + (roof - spring) * y, -x / half, -y / (roof - spring), true); }
  else { add(left, roof, 1, 0, false); add(left, roof, 0, -1, false); add(middle, roof, 0, -1, false); add(right, roof, 0, -1, false); add(right, roof, -1, 0, false); }
  for (const up of foot.toReversed()) add(right, up, -1, 0, false);
  const round = out[out.length - 1].v;
  for (const p of out) p.v = p.off > middle ? round - p.v : p.v;
  return out;
}

/** Uneven, from 0 to 1, over a face so many metres along and up, in lumps of a size. */
function lumps(along: number, up: number, sizeM: number): number {
  const cell = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
  const one = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)], [f, g] = [x - i, y - j], [u, v] = [f * f * (3 - 2 * f), g * g * (3 - 2 * g)];
    return (cell(i, j) * (1 - u) + cell(i + 1, j) * u) * (1 - v) + (cell(i, j + 1) * (1 - u) + cell(i + 1, j + 1) * u) * v;
  };
  return 0.65 * one(along / sizeM, up / sizeM) + 0.35 * one(along / sizeM * 2.3 + 7, up / sizeM * 2.3);
}
