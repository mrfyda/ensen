// TRACK BED — ballast, rails and sleepers as geometry, and how the track dirties them.
//
// Wheels, brakes and motors leave rust and grease on what lies under them: ballast is as it
// was quarried only between the tracks and on its shoulders.
//
// ASSUMED: the size of everything here, that concrete sleepers are cast in one piece, and how dirty
// each place is.

import * as THREE from "three";

import { BED_M } from "./alignment.ts";
import { Ribbon } from "./ribbon.ts";

import type { Along, Place, Section } from "./ribbon.ts";
import type { Part } from "./world-parts.ts";

/** What a track lies on: sleepers of timber or of concrete, and ballast that is brown all over or as it comes. */
export interface Bed { timber: boolean; brown: boolean }
export const PLAIN_BED: Bed = { timber: false, brown: false };

/** A length of one track. `lamp` is how much a platform's lamps light it, `dark` how far a tunnel shuts the daylight out, `bare` where it lies on steel with no ballast, and `slab` where it is let into concrete. */
export interface Piece { points: number[]; z: number[]; along: number; covered: boolean; dark?: number[]; lamp?: number[]; bare?: boolean[]; gaugeM: number; bed: Bed; slab?: boolean }

/** The picture of the ballast repeats in this. */
export const BALLAST_TILE_M = 4;
const RAIL_TILE_M = 4, BROAD_M = 1.668;
/** The picture of the streaks that stones run into at speed: along the track, and across. */
const STREAKS_M = [8, 4] as const;
/** Another track further off than this changes nothing of a bed. */
const REACH_M = 6.5;
const BALLAST_Y = -0.2, GROUND_Y = -BED_M;

// Cross-sections, [metres right of the centre line, height], drawn left to right.
const RAIL: Section = [[-0.07, -0.17], [-0.07, -0.155], [-0.012, -0.13], [-0.012, -0.045], [-0.036, -0.035], [-0.036, -0.004],
  [0.036, -0.004], [0.036, -0.035], [0.012, -0.045], [0.012, -0.13], [0.07, -0.155], [0.07, -0.17]];
const HEAD: Section = [[-0.034, -0.004], [-0.027, 0], [0.027, 0], [0.034, -0.004]];
/** The right half of the ballast: points enough across it for the dirt to fade. */
const HALF_BED: Section = [[0, BALLAST_Y], [0.5, BALLAST_Y], [0.72, BALLAST_Y], [1.02, BALLAST_Y], [1.3, BALLAST_Y], [1.6, BALLAST_Y], [2.2, BALLAST_Y], [2.4, -0.225], [2.62, -0.33], [3.2, -0.68]];
/** Its foot, where stones lie singly on the ground, and how much of the ground they hide there. */
const FOOT: Section = [[3.2, -0.68], [3.5, GROUND_Y + 0.02], [4, GROUND_Y + 0.02]], COVER = [1, 0.72, 0.49];

const mirrored = (half: Section): Section => half.map(([x, y]): [number, number] => [-x, y]).reverse();
const BED: Section = [...mirrored(HALF_BED), ...HALF_BED.slice(1)];
const shifted = (section: Section, by: number): Section => section.map(([x, y]) => [x + by, y]);
/** The bed of a narrower gauge is narrower by as much. */
const narrowed = (section: Section, gaugeM: number): Section => section.map(([x, y]) => [x - (Math.sign(x) * Math.max(0, BROAD_M - gaugeM)) / 2, y]);
const railAt = (gaugeM: number) => gaugeM / 2 + 0.036;

// Where a rail's side, by height, and its head, across it, are in their picture (tools/surfaces.py).
const SIDE_V = RAIL.map(([, y]) => (0.72 * (y + 0.17)) / 0.166), headV = (inward: number) => HEAD.map(([x]) => 0.77 + (0.22 * (x * inward + 0.036)) / 0.072);

/** Soft patches some `size` metres across, from 0 to 1, always the same. */
export function patches(size: number): (x: number, y: number) => number {
  const corner = (i: number, j: number) => { const h = Math.imul(i, 374761393) + Math.imul(j, 668265263), k = Math.imul(h ^ (h >>> 13), 1274126177); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
  return (x, y) => {
    const i = Math.floor(x / size), j = Math.floor(y / size), f = x / size - i, g = y / size - j;
    return (corner(i, j) * (1 - f) + corner(i + 1, j) * f) * (1 - g) + (corner(i, j + 1) * (1 - f) + corner(i + 1, j + 1) * f) * g;
  };
}

/** The mean colour of the stones, clean, as in their picture. */
export const STONE = [0.294, 0.251, 0.207];
/** What dirt leaves of the light, as red, green and blue: grease between the rails, most where trains stand, rust and brake dust at them, the damp of ages everywhere, and earth on the last stones. */
const GREASE = [0.36, 0.30, 0.25], DUST = [0.50, 0.33, 0.21], AGE = [0.74, 0.66, 0.56], TAN = [1, 0.88, 0.72];
export const EARTH = [0.8, 0.72, 0.6];
const old = patches(130), worn = patches(11);

/** How dirty ballast is at a place, `off` metres from the middle of the nearest track. */
export function dirt(x: number, y: number, off: number, gaugeM: number, brown: boolean, atPlatform: number): number[] {
  const { smoothstep, lerp } = THREE.MathUtils, age = brown ? 1 : 0.35 + 0.65 * old(x, y), patch = brown ? 0.65 + 0.35 * worn(x, y) : worn(x, y);
  const near = 1 - smoothstep(off, railAt(gaugeM) + 0.1, railAt(gaugeM) + 0.72), rail = Math.exp(-(((off - railAt(gaugeM)) / 0.26) ** 2));
  const much = near * Math.min(1, 0.45 + 0.4 * age + 0.25 * patch + 0.25 * atPlatform);
  const black = 1 - 0.3 * atPlatform * near * (1 - rail);
  return [0, 1, 2].map((k) => black * (1 - much * (1 - lerp(GREASE[k], DUST[k], rail))) * (1 - (0.25 + 0.75 * age * patch) * (1 - AGE[k])) * (brown ? TAN[k] : 1));
}

const lumps = patches(2.3), pebbles = patches(0.9), heaps = patches(7.3);
/** The bed is made in steps of this, and is uneven from one to the next. */
const STEP_M = 1;

/**
 * How far ballast is from lying flat at a place, `off` metres from the middle of the nearest track: outward, and up. Low between
 * the rails and clear of them, heaped over the ends of the sleepers, and with a shoulder that was tipped and not drawn.
 */
export function relief(x: number, y: number, off: number, gaugeM: number): [out: number, up: number] {
  const o = off + Math.max(0, BROAD_M - gaugeM) / 2, a = lumps(x, y) - 0.5, b = pebbles(x, y) - 0.5, c = heaps(x, y) - 0.5, { smoothstep } = THREE.MathUtils;
  const atRail = 1 - smoothstep(Math.abs(o - railAt(BROAD_M)), 0.12, 0.3), beyond = smoothstep(o, 1.1, 1.5), edge = smoothstep(o, 1.9, 2.5);
  return [edge * (0.5 * c + 0.3 * a), (1 - atRail) * ((1 - beyond) * (0.03 * b - 0.01) + beyond * Math.min(0.06, 0.022 * (1 - edge) + 0.12 * a + 0.05 * b)) - 0.012 * atRail];
}

/** Height of a bed that lies flat, at a distance from the middle of its track. */
export function bedHeight(off: number, gaugeM: number): number {
  const o = off + Math.max(0, BROAD_M - gaugeM) / 2, all = [...HALF_BED, ...FOOT.slice(1)], k = Math.max(1, all.findIndex(([x]) => x >= o));
  if (o >= all.at(-1)![0]) return all.at(-1)![1];
  const [[x0, y0], [x1, y1]] = [all[k - 1], all[k]];
  return y0 + ((o - x0) / (x1 - x0)) * (y1 - y0);
}

/** What lies near a place on the tracks: the stretches between their points, as x, y, dx, dy, and how far off the nearest is. */
export function stretchesNear(all: Piece[], x: number, y: number, reachM: number): number[] {
  const found: number[] = [];
  for (const { points: q } of all) for (let k = 0; k + 3 < q.length; k += 2) {
    const dx = q[k + 2] - q[k], dy = q[k + 3] - q[k + 1];
    if (offFrom([q[k], q[k + 1], dx, dy], x, y) < reachM) found.push(q[k], q[k + 1], dx, dy);
  }
  return found;
}
export function offFrom(s: number[], x: number, y: number): number {
  let least = Infinity;
  for (let k = 0; k < s.length; k += 4) {
    const t = Math.max(0, Math.min(1, ((x - s[k]) * s[k + 2] + (y - s[k + 1]) * s[k + 3]) / (s[k + 2] ** 2 + s[k + 3] ** 2 || 1)));
    least = Math.min(least, (s[k] + t * s[k + 2] - x) ** 2 + (s[k + 1] + t * s[k + 3] - y) ** 2);
  }
  return Math.sqrt(least);
}

/** A surface laid over a line in rows of points, which share them. */
class Sheet {
  private at: Record<"position" | "uv" | "uv1" | "dark" | "lamp", number[]> = { position: [], uv: [], uv1: [], dark: [], lamp: [] };
  private tint: number[] = [];
  private index: number[] = [];
  private columns = 0;
  private centre: Place;
  constructor(centre: Place) { this.centre = centre; }
  /** Begins a new one with so many points to a row. */
  begin(columns: number): void { this.columns = -columns; }
  row(points: [x: number, y: number, z: number, along: number, right: number][], tints: number[][], dark: number, lamp: number): void {
    const n = Math.abs(this.columns), first = this.at.position.length / 3, { x: cx, y: cy, z: cz } = this.centre;
    const [ox, oy] = [Math.round(cx / BALLAST_TILE_M) * BALLAST_TILE_M, Math.round(cy / BALLAST_TILE_M) * BALLAST_TILE_M];
    points.forEach(([x, y, z, along, right], k) => {
      this.at.position.push(x - cx, z - cz, cy - y); this.at.uv.push((x - ox) / BALLAST_TILE_M, (y - oy) / BALLAST_TILE_M); this.at.uv1.push(along / STREAKS_M[0], right / STREAKS_M[1]);
      this.at.dark.push(dark); this.at.lamp.push(lamp);
      this.tint.push(...tints[k].map((v) => Math.max(0, Math.min(255, Math.round(255 * v)))));
    });
    if (this.columns > 0) for (let k = first; k < first + n - 1; k++) this.index.push(k - n, k - n + 1, k, k - n + 1, k + 1, k);
    this.columns = n;
  }
  get empty(): boolean { return !this.at.position.length; }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), { dark, lamp, ...always } = this.at;
    for (const [name, v] of Object.entries(always)) g.setAttribute(name, new THREE.Float32BufferAttribute(v, name === "position" ? 3 : 2));
    if (dark.some((v) => v > 0)) g.setAttribute("dark", new THREE.Float32BufferAttribute(dark, 1));
    if (lamp.some((v) => v > 0)) g.setAttribute("lamp", new THREE.Float32BufferAttribute(lamp, 1));
    g.setAttribute("color", new THREE.Uint8BufferAttribute(this.tint, (3 * this.tint.length) / this.at.position.length, true));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

/** Ballast, but none under track that is let into concrete, rails and their heads, for some lengths of track among `all` that are near. No stones lie beside the ballast where a bridge has its walls, nor `within` a tunnel beside it, lower or higher than a rail at `z`. */
export function beds(laid: Piece[], all: Piece[], onBridge: (x: number, y: number) => boolean, centre: Place, within?: (x: number, y: number, z: number) => boolean): Part[] {
  const bed = new Sheet(centre), feet = new Sheet(centre), rust = new Ribbon(centre), head = new Ribbon(centre);
  for (const it of laid) {
    const { points: p, z, dark, lamp, bare, along, gaugeM, bed: { brown } } = it, others = all.filter((q) => q !== it);
    const section = narrowed(BED, gaugeM), sides = [mirrored(FOOT), FOOT].map((half) => narrowed(half, gaugeM));
    const rows = it.slab ? [] : rowsOf(it), made = rows.map(({ x, y, z: h, rx, ry, run, i, f }) => {
      const near = stretchesNear(others, x, y, REACH_M), mix = (v?: number[]) => (v ? v[i] + f * ((v[i + 1] ?? v[i]) - v[i]) : 0), shine = mix(lamp), bridge = onBridge(p[2 * i], p[2 * i + 1]);
      /** A point of the section moved to where the stones really lie there, and what they look like. */
      const place = (right: number, up: number): [[number, number, number, number, number], number[]] => {
        const off = Math.min(Math.abs(right), offFrom(near, x + rx * right, y + ry * right)), [out, lift] = relief(x + rx * right, y + ry * right, off, gaugeM), reach = right + (bridge ? 0 : Math.sign(right) * out);
        let r = reach;
        if (within) while (Math.abs(r) > 1.35 && within(x + rx * r, y + ry * r, h)) r -= 0.15 * Math.sign(r);
        return [[x + rx * r, y + ry * r, h + up + lift, run, right], dirt(x + rx * right, y + ry * right, off, gaugeM, brown, shine)];
      };
      const across = section.map(([right, up]) => place(right, up));
      across.forEach(([, tint], k) => { const earth = Math.max(0, Math.abs(BED[k][0]) - 2.4) / 0.8; tint.forEach((v, c) => { tint[c] = v * (1 - earth * (1 - EARTH[c])); }); });
      const foot = sides.map((side) => side.map(([right, up], k) => {
        const [at, tint] = place(right, up), cover = COVER[Math.sign(right) > 0 ? k : FOOT.length - 1 - k];
        return [at, [...tint.map((v, c) => v * EARTH[c]), bridge && cover === COVER[2] ? 0 : cover]] as const;
      }));
      return { across, foot, dark: mix(dark), shine, bare: !!bare?.[i] && !!bare[i + 1] };
    });
    bed.begin(section.length);
    for (const row of made) if (row.bare) bed.begin(section.length); else bed.row(row.across.map(([at]) => at), row.across.map(([, tint]) => tint), row.dark, row.shine);
    for (const side of [0, 1]) {
      feet.begin(FOOT.length);
      for (const row of made) if (row.bare) feet.begin(FOOT.length); else feet.row(row.foot[side].map(([at]) => at), row.foot[side].map(([, tint]) => [...tint]), row.dark, row.shine);
    }
    for (const side of [-1, 1]) {
      const at = side * railAt(gaugeM), on = (v: number[]): Along => ({ v, tileM: RAIL_TILE_M, from: along + (side > 0 ? 1.7 : 0) });
      rust.lay(p, z, shifted(RAIL, at), { dark, lamp, along: on(SIDE_V) });
      head.lay(p, z, shifted(HEAD, at), { dark, lamp, along: on(headV(-side)) });
    }
  }
  return [...(bed.empty ? [] : [{ surface: "ballast" as const, geometry: bed.geometry() }, { surface: "scatter" as const, geometry: feet.geometry() }]), { surface: "rust", geometry: rust.geometry() }, { surface: "polished", geometry: head.geometry() }];
}

/** Places along a length of track closer than its own points, the way to the right there, and between which points they are. */
function rowsOf({ points: p, z, along }: Piece) {
  const rows: { x: number; y: number; z: number; rx: number; ry: number; run: number; i: number; f: number }[] = [], n = z.length;
  let run = along;
  /** To the right at a point: square to the way past it. */
  const right = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = p[2 * b] - p[2 * a], dy = p[2 * b + 1] - p[2 * a + 1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };
  for (let i = 0; i + 1 < n; i++) {
    const dx = p[2 * i + 2] - p[2 * i], dy = p[2 * i + 3] - p[2 * i + 1], l = Math.hypot(dx, dy), steps = Math.max(1, Math.round(l / STEP_M)), [a, b] = [right(i), right(i + 1)];
    for (let k = 0; k < steps + (i + 2 === n ? 1 : 0); k++) {
      const f = k / steps;
      rows.push({ x: p[2 * i] + f * dx, y: p[2 * i + 1] + f * dy, z: z[i] + f * (z[i + 1] - z[i]), rx: a[0] + f * (b[0] - a[0]), ry: a[1] + f * (b[1] - a[1]), run: run + f * l, i, f });
    }
    run += l;
  }
  return rows;
}

// ── Sleepers ─────────────────────────────────────────────────────────────────
const SLEEPER_M = 2.6, TOPS = 8;
/** Its height under the rails, at its ends and in the middle, where concrete dips; and half its width on top and at its foot. */
const SEAT_Y = 0.06, FOOT_Y = 0.01, FORMS = { concrete: { END_Y: 0.052, DIP_Y: 0.038, HALF_M: 0.1, FOOT_M: 0.142 }, timber: { END_Y: 0.06, DIP_Y: 0.06, HALF_M: 0.11, FOOT_M: 0.132 } };
const CLIP: readonly number[] = [0.42, 0.31, 0.25];

/**
 * A sleeper lying across x, wearing one of the tops in their picture, with the clips that hold both rails. `blurM` is how far it
 * is carried along while one picture is taken: it is as much wider then, and softer at its edges, as a camera would show it.
 * `far`: as it is seen from far off, as high all along and with no clips.
 */
export function sleeperShape(gaugeM: number, top: number, blurM = 0, far = false): THREE.BufferGeometry {
  const { END_Y, DIP_Y, HALF_M, FOOT_M } = FORMS[top < TOPS / 2 ? "concrete" : "timber"], { smoothstep, lerp } = THREE.MathUtils;
  const pos: number[] = [], uv: number[] = [], tint: number[] = [], rail = railAt(gaugeM), end = SLEEPER_M / 2 - Math.max(0, BROAD_M - gaugeM) / 2;
  // Something `wide` moved on by `blurM` is there all the time only in its middle, and nowhere if it is moved on further than that.
  const wide = 2 * HALF_M + 0.03, soft = smoothstep(blurM, 0, 0.06), there = Math.min(1, wide / (blurM || 1e-9));
  const half = blurM < wide ? Math.min(HALF_M, (wide - blurM) / 2) : (blurM - wide) / 2, foot = Math.max(FOOT_M, (wide + blurM) / 2), footY = lerp(FOOT_Y, END_Y - 0.006, soft);
  type Corner = [x: number, y: number, z: number, alpha: number];
  const quad = (corners: Corner[], at: (c: Corner) => [number, number], colour: readonly number[]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) { const [x, y, z, alpha] = corners[k]; pos.push(x, y, z); uv.push(...at(corners[k])); tint.push(...colour, alpha); }
  };
  // Stains in the picture are where rails of the broad gauge lie.
  const broad = railAt(BROAD_M), across = (z: number) => Math.sign(z) * (Math.abs(z) < rail ? (Math.abs(z) / rail) * broad : broad + ((Math.abs(z) - rail) / (end - rail)) * (SLEEPER_M / 2 - broad));
  const on = ([x, , z]: Corner): [number, number] => [across(z) / SLEEPER_M + 0.5, 1 - (top + 0.5 - (Math.abs(x) > half + 1e-6 ? Math.sign(x) * FOOT_M : (x / (half || 1)) * HALF_M) / 0.142 * 0.47) / TOPS];
  const stops: [number, number][] = far ? [[-end, END_Y], [end, END_Y]] : [[-end, END_Y], [-rail - 0.17, SEAT_Y], [-rail + 0.17, SEAT_Y], [0, DIP_Y], [rail - 0.17, SEAT_Y], [rail + 0.17, SEAT_Y], [end, END_Y]], white = [1, 1, 1], gone = there * (1 - soft);
  for (let i = 0; i + 1 < stops.length; i++) {
    const [[a, h], [b, j]] = [stops[i], stops[i + 1]], low = (y: number) => footY + soft * (y - END_Y);
    quad([[-half, h, a, there], [-half, j, b, there], [half, j, b, there], [half, h, a, there]], on, white);
    for (const s of [-1, 1]) {
      const face: Corner[] = [[s * half, h, a, there], [s * half, j, b, there], [s * foot, low(j), b, gone], [s * foot, low(h), a, gone]];
      quad(s > 0 ? face : face.reverse(), on, white);
    }
  }
  for (const s of [-1, 1]) {
    const face: Corner[] = [[-half, END_Y, s * end, there], [half, END_Y, s * end, there], [foot, footY, s * end, gone], [-foot, footY, s * end, gone]];
    quad(s > 0 ? face.reverse() : face, on, white);
  }
  const bare = (): [number, number] => [0.5, 1 - (top + 0.5) / TOPS], w = 0.045 + blurM / 2, held = 0.045 / w;
  if (!far) for (const s of [-1, 1]) for (const out of [-1, 1]) {
    // A wedge beside the foot of the rail, high at the rail.
    const z0 = s * rail + out * 0.055, z1 = s * rail + out * 0.135, [hi, lo] = [SEAT_Y + 0.04, SEAT_Y + 0.012];
    const face: Corner[] = [[-w, hi, z0, held], [w, hi, z0, held], [w, lo, z1, held], [-w, lo, z1, held]], [a, b, c, d] = face, down = (v: Corner): Corner => [v[0], SEAT_Y - 0.01, v[2], held];
    for (const f of [[d, c, b, a], [a, d, down(d), down(a)], [c, b, down(b), down(c)], [d, c, down(c), down(d)]]) quad(out > 0 ? f : [...f].reverse(), bare, CLIP);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 4));
  g.computeVertexNormals();
  return g;
}

/** For tracks of one gauge and kind; two tops for each length of the line. */
export function sleepers(laid: Piece[], spacingM: number, key: number, centre: Place): Part[] {
  const [{ gaugeM, bed: { timber, brown } }] = laid, tan = brown ? [0.86, 0.75, 0.62] : [1, 1, 1];
  const made = [0, 1].map((k) => ({ top: ((2 * Math.abs(key) + k) % 4) + (timber ? TOPS / 2 : 0), places: [] as number[], tint: [] as number[], dark: [] as number[], lamp: [] as number[] }));
  for (const { points: p, z, along, dark: shut, lamp: on } of laid) {
    let run = along;
    const between = (v: number[] | undefined, i: number, f: number) => (v ? v[i] + (v[i + 1] - v[i]) * f : 0);
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l = Math.hypot(dx, dy), turn = Math.atan2(dy, dx);
      for (let n = Math.ceil(run / spacingM), at = n * spacingM - run; at < l; at = ++n * spacingM - run) {
        const chance = Math.imul(n ^ (n >>> 7), 2654435761) >>> 0, by = (bit: number) => ((chance >>> bit) & 255) / 255, into = made[chance & 1];
        // Timber was laid by hand.
        const off = timber ? (by(3) - 0.5) * 0.09 : 0, skew = (by(11) - 0.5) * (timber ? 0.05 : 0.006), x = p[i] + (dx * at - dy * off) / l, y = p[i + 1] + (dy * at + dx * off) / l;
        into.places.push(x - centre.x, between(z, i / 2, at / l) - centre.z - 0.225, -(y - centre.y), turn + skew + (chance & 2 ? Math.PI : 0), 1);
        const pale = 1 - (timber ? 0.4 : 0.2) * by(19), soiled = 1 - 0.35 * old(x, y);
        into.tint.push(...[1, 0.965, 0.925].map((v, c) => 255 * pale * soiled * tan[c] * (soiled > 0.85 ? 1 : v)));
        into.dark.push(between(shut, i / 2, at / l));
        into.lamp.push(between(on, i / 2, at / l));
      }
      run += l;
    }
  }
  const some = (v: number[]) => (v.some((d) => d > 0) ? new Float32Array(v) : undefined);
  return made.filter((m) => m.places.length).map(({ top, places, tint, dark, lamp }) => ({
    surface: "sleeper", geometry: null, top, gaugeM, places: new Float32Array(places), tint: new Uint8Array(tint), dark: some(dark), lamp: some(lamp),
  }));
}

/** Ballast laid by itself, as under a tunnel, takes the colour of old dirt. */
export function soiledFloor(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute("position").count;
  return g.setAttribute("color", new THREE.Uint8BufferAttribute(Array.from({ length: 3 * n }, (_, i) => 255 * AGE[i % 3]), 3, true));
}
