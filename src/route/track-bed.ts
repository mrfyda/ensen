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

/** A length of one track. `lamp` is how much a platform's lamps light it, and `dark` how far a tunnel shuts the daylight out. */
export interface Piece { points: number[]; z: number[]; along: number; covered: boolean; dark?: number[]; lamp?: number[]; gaugeM: number; bed: Bed }

/** The picture of the ballast repeats in this. */
export const BALLAST_TILE_M = 4;
const RAIL_TILE_M = 4, BROAD_M = 1.668;
const BALLAST_Y = -0.2, GROUND_Y = -BED_M;

// Cross-sections, [metres right of the centre line, height], drawn left to right.
const RAIL: Section = [[-0.07, -0.17], [-0.07, -0.155], [-0.012, -0.13], [-0.012, -0.045], [-0.036, -0.035], [-0.036, -0.004],
  [0.036, -0.004], [0.036, -0.035], [0.012, -0.045], [0.012, -0.13], [0.07, -0.155], [0.07, -0.17]];
const HEAD: Section = [[-0.034, -0.004], [-0.027, 0], [0.027, 0], [0.034, -0.004]];
/** The right half of the ballast: points enough across it for the dirt to fade. */
const HALF_BED: Section = [[0, BALLAST_Y], [0.5, BALLAST_Y], [0.72, BALLAST_Y], [1.02, BALLAST_Y], [1.3, BALLAST_Y], [1.6, BALLAST_Y], [2.2, BALLAST_Y], [2.4, -0.225], [2.62, -0.33], [3.2, -0.68]];
/** Its foot, where stones lie singly on the ground, and how much of the ground they hide there. */
const FOOT: Section = [[3.2, -0.68], [3.5, GROUND_Y + 0.02], [4, GROUND_Y + 0.02]], COVER = [1, 0.72, 0.49];

/** Over all of it lies what is seen of it at speed: just above the sleepers, and down to the shoulder. */
const HALF_SMEAR: Section = [[0, -0.158], [0.5, -0.158], [0.72, -0.158], [1.02, -0.158], [1.29, -0.158], [1.31, -0.158], [1.6, -0.19], [2.2, -0.19], [2.62, -0.32], [3.25, -0.7]];
/** Mean colours of the pictures, over the 0.6 that the streaks are of white. */
const SMEARED = { stone: [0.49, 0.42, 0.345], concrete: [0.385, 0.31, 0.235], timber: [0.15, 0.105, 0.075] };

const mirrored = (half: Section): Section => half.map(([x, y]): [number, number] => [-x, y]).reverse();
const BED: Section = [...mirrored(HALF_BED), ...HALF_BED.slice(1)];
const SMEAR: Section = [...mirrored(HALF_SMEAR), ...HALF_SMEAR.slice(1)];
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

/** What dirt leaves of the light, as red, green and blue: grease between the rails, most where trains stand, rust and brake dust at them, the damp of ages everywhere, and earth on the last stones. */
const GREASE = [0.36, 0.30, 0.25], DUST = [0.50, 0.33, 0.21], AGE = [0.74, 0.66, 0.56], EARTH = [0.8, 0.72, 0.6], TAN = [1, 0.88, 0.72];
const old = patches(130), worn = patches(11);

/** How dirty ballast is at a place, `off` metres from the middle of the nearest track. */
function dirt(x: number, y: number, off: number, gaugeM: number, brown: boolean, atPlatform: number): number[] {
  const { smoothstep, lerp } = THREE.MathUtils, age = brown ? 1 : 0.35 + 0.65 * old(x, y), patch = brown ? 0.65 + 0.35 * worn(x, y) : worn(x, y);
  const near = 1 - smoothstep(off, railAt(gaugeM) + 0.1, railAt(gaugeM) + 0.72), rail = Math.exp(-(((off - railAt(gaugeM)) / 0.26) ** 2));
  const much = near * Math.min(1, 0.45 + 0.4 * age + 0.25 * patch + 0.25 * atPlatform);
  const black = 1 - 0.3 * atPlatform * near * (1 - rail);
  return [0, 1, 2].map((k) => black * (1 - much * (1 - lerp(GREASE[k], DUST[k], rail))) * (1 - (0.25 + 0.75 * age * patch) * (1 - AGE[k])) * (brown ? TAN[k] : 1));
}

/** Ballast, rails and their heads, for some lengths of track among `all` that are near. No stones lie beside the ballast where a bridge has its walls. */
export function beds(laid: Piece[], all: Piece[], onBridge: (x: number, y: number) => boolean, centre: Place): Part[] {
  const bed = new Ribbon(centre), foot = new Ribbon(centre), smear = new Ribbon(centre), rust = new Ribbon(centre), head = new Ribbon(centre);
  for (const { points: p, z, dark, lamp, along, gaugeM, bed: { timber, brown } } of laid) {
    // Where tracks come together their beds overlap, and have to be as dirty as each other there.
    const beside: number[][] = [], near = (i: number) => (beside[i] ??= all.flatMap(({ points: q }) => {
      const found: number[] = [];
      for (let k = 0; k + 3 < q.length; k += 2) if (Math.min(Math.hypot(q[k] - p[2 * i], q[k + 1] - p[2 * i + 1]), Math.hypot(q[k + 2] - p[2 * i], q[k + 3] - p[2 * i + 1])) < 14) found.push(q[k], q[k + 1], q[k + 2], q[k + 3]);
      return found;
    }));
    const paint = (x: number, y: number, i: number): number[] => {
      const s = near(i);
      let least = 9e9;
      for (let k = 0; k < s.length; k += 4) {
        const dx = s[k + 2] - s[k], dy = s[k + 3] - s[k + 1], t = Math.max(0, Math.min(1, ((x - s[k]) * dx + (y - s[k + 1]) * dy) / (dx * dx + dy * dy || 1)));
        least = Math.min(least, (s[k] + t * dx - x) ** 2 + (s[k + 1] + t * dy - y) ** 2);
      }
      return dirt(x, y, Math.sqrt(least), gaugeM, brown, lamp?.[i] ?? 0);
    };
    bed.lay(p, z, narrowed(BED, gaugeM), { dark, lamp, paint: (x, y, i, k) => { const at = Math.max(0, Math.abs(BED[k][0]) - 2.4) / 0.8; return paint(x, y, i).map((v, c) => v * (1 - at * (1 - EARTH[c]))); } });
    for (const [side, cover] of [[mirrored(FOOT), [...COVER].reverse()], [FOOT, COVER]] as const) foot.lay(p, z, narrowed(side, gaugeM), { dark, lamp, paint: (x, y, i, k) => [...paint(x, y, i).map((v, c) => v * EARTH[c]), cover[k] === COVER[2] && onBridge(p[2 * i], p[2 * i + 1]) ? 0 : cover[k]] });
    const [stone, sleeper] = timber ? [SMEARED.stone, SMEARED.timber] : [SMEARED.stone, SMEARED.concrete];
    smear.lay(p, z, narrowed(SMEAR, gaugeM), {
      dark, lamp, along: { v: SMEAR.map(([x]) => x / 4), tileM: 8, from: along }, paint: (x, y, i, k) => {
        const [right] = SMEAR[k], share = Math.abs(right) < SLEEPER_M / 2 ? 0.45 : 0;
        return [...paint(x, y, i).map((v, c) => (1 - share) * v * stone[c] + share * sleeper[c]), Math.abs(right) < 3 ? 1 : 0];
      },
    });
    for (const side of [-1, 1]) {
      const at = side * railAt(gaugeM), on = (v: number[]): Along => ({ v, tileM: RAIL_TILE_M, from: along + (side > 0 ? 1.7 : 0) });
      rust.lay(p, z, shifted(RAIL, at), { dark, lamp, along: on(SIDE_V) });
      head.lay(p, z, shifted(HEAD, at), { dark, lamp, along: on(headV(-side)) });
    }
  }
  return [
    { surface: "ballast", geometry: bed.geometry(BALLAST_TILE_M) }, { surface: "scatter", geometry: foot.geometry(BALLAST_TILE_M) }, { surface: "smear", geometry: smear.geometry() },
    { surface: "rust", geometry: rust.geometry() }, { surface: "polished", geometry: head.geometry() },
  ];
}

// ── Sleepers ─────────────────────────────────────────────────────────────────
const SLEEPER_M = 2.6, TOPS = 8;
/** Its height under the rails, at its ends and in the middle, where concrete dips; and half its width on top and at its foot. */
const SEAT_Y = 0.06, FOOT_Y = 0.01, FORMS = { concrete: { END_Y: 0.052, DIP_Y: 0.038, HALF_M: 0.1, FOOT_M: 0.142 }, timber: { END_Y: 0.06, DIP_Y: 0.06, HALF_M: 0.11, FOOT_M: 0.132 } };
const CLIP: readonly number[] = [0.42, 0.31, 0.25];

/** A sleeper lying across x, wearing one of the tops in their picture, with the clips that hold both rails. */
export function sleeperShape(gaugeM: number, top: number): THREE.BufferGeometry {
  const { END_Y, DIP_Y, HALF_M, FOOT_M } = FORMS[top < TOPS / 2 ? "concrete" : "timber"];
  const pos: number[] = [], uv: number[] = [], tint: number[] = [], rail = railAt(gaugeM), end = SLEEPER_M / 2 - Math.max(0, BROAD_M - gaugeM) / 2;
  const quad = (corners: [number, number, number][], at: (c: [number, number, number]) => [number, number], colour: readonly number[]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...corners[k]); uv.push(...at(corners[k])); tint.push(...colour); }
  };
  // Stains in the picture are where rails of the broad gauge lie.
  const broad = railAt(BROAD_M), across = (z: number) => Math.sign(z) * (Math.abs(z) < rail ? (Math.abs(z) / rail) * broad : broad + ((Math.abs(z) - rail) / (end - rail)) * (SLEEPER_M / 2 - broad));
  const on = ([x, , z]: [number, number, number]): [number, number] => [across(z) / SLEEPER_M + 0.5, 1 - (top + 0.5 - (x / 0.142) * 0.47) / TOPS];
  const stops: [number, number][] = [[-end, END_Y], [-rail - 0.17, SEAT_Y], [-rail + 0.17, SEAT_Y], [0, DIP_Y], [rail - 0.17, SEAT_Y], [rail + 0.17, SEAT_Y], [end, END_Y]], white = [1, 1, 1];
  for (let i = 0; i + 1 < stops.length; i++) {
    const [[a, h], [b, j]] = [stops[i], stops[i + 1]];
    quad([[-HALF_M, h, a], [-HALF_M, j, b], [HALF_M, j, b], [HALF_M, h, a]], on, white);
    for (const s of [-1, 1]) {
      const face: [number, number, number][] = [[s * HALF_M, h, a], [s * HALF_M, j, b], [s * FOOT_M, FOOT_Y, b], [s * FOOT_M, FOOT_Y, a]];
      quad(s > 0 ? face : face.reverse(), on, white);
    }
  }
  for (const s of [-1, 1]) {
    const face: [number, number, number][] = [[-HALF_M, END_Y, s * end], [HALF_M, END_Y, s * end], [FOOT_M, FOOT_Y, s * end], [-FOOT_M, FOOT_Y, s * end]];
    quad(s > 0 ? face.reverse() : face, on, white);
  }
  const bare = (): [number, number] => [0.5, 1 - (top + 0.5) / TOPS];
  for (const s of [-1, 1]) for (const out of [-1, 1]) {
    // A wedge beside the foot of the rail, high at the rail.
    const z0 = s * rail + out * 0.055, z1 = s * rail + out * 0.135, [hi, lo, w] = [SEAT_Y + 0.04, SEAT_Y + 0.012, 0.045];
    const face: [number, number, number][] = [[-w, hi, z0], [w, hi, z0], [w, lo, z1], [-w, lo, z1]], [a, b, c, d] = face, down = (v: [number, number, number]): [number, number, number] => [v[0], SEAT_Y - 0.01, v[2]];
    for (const f of [[d, c, b, a], [a, d, down(d), down(a)], [c, b, down(b), down(c)], [d, c, down(c), down(d)]]) quad(out > 0 ? f : [...f].reverse(), bare, CLIP);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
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
