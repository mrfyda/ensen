// PLANT SHAPES — every tree and shrub as a table of cards: a trunk and its limbs, and
// sprays of leaves (assets/plants/, made by blender/plants/sprays.py) hung about them.
//
// All shapes have the same number of cards, so that one draw can show any mixture of them.
// GENERIC: drawn after how these trees grow in Portugal, none after a tree that stands anywhere.
//
// Pure geometry: one metre tall, its foot at the origin, y up.

import * as THREE from "three";

import { mulberry } from "./land-things.ts";
import { FIRST, LOOKS, PLANTS, SHAPES } from "./plant-kinds.ts";

import type { Plant } from "./plant-kinds.ts";
import type { Season } from "./season.ts";

/** Cards to a tree, and as many again that it has quite near the eye; to a low plant, to a length of vines, and to a tuft of grass. The rest of a shape's row is empty. */
export const CARDS = 96, FINE_CARDS = 96, LOW_CARDS = 44, VINE_CARDS = 4, GRASS_CARDS = 3;
/** The cells of a sheet, in the order of blender/plants/sprays.py, eight to a row and four rows. */
const CELLS = ["bark", "eucalyptus", "eucalyptus2", "maritime", "umbrella", "cork", "holm", "olive", "olive2", "citrus", "fruit", "broadleaf", "riverside", "poplar", "acacia", "cypress", "frond", "cane", "broom", "heath", "bramble", "evergreen", "reed", "maritime2", "vine", "", "stalks", "grass", "straw", "herbs", "vine2"] as const;
type Cell = Exclude<(typeof CELLS)[number], "">;
const COLS = 8, ROWS = 4, RIM = 0.012;
/** The strips of the cell of barks. */
const BARK = { pale: 0, pine: 1, cork: 2, grey: 3 };

type V = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = v(0, 1, 0);

interface Card {
  /** The middle of its lower edge, from there to its upper one, and from its middle to its side; how wide it is above, to 1 below. */
  foot: V; up: V; side: V; taper: number;
  /** West, south, east and north on the sheet. */
  uv: [number, number, number, number];
  /** The middle of what it is part of: it is lit as if it lay on a ball round that. */
  about: V;
  /** How much light gets to its foot and its head. */
  light: [number, number];
  /** Leaves, which grow and shrink about their foot. */
  leaf?: true;
}

/** A place on the sheet, turned over or not. */
function onSheet(cell: Cell, flip = false, wide = 1): Card["uv"] {
  const k = CELLS.indexOf(cell), u = (k % COLS) / COLS, w = 1 - (Math.floor(k / COLS) + 1) / ROWS, [a, b] = [u + RIM / COLS, u + (wide - RIM) / COLS];
  return [flip ? b : a, w + 0.002, flip ? a : b, w + (1 - RIM) / ROWS];
}
function ofBark(strip: number): Card["uv"] { const w = 1 / COLS / 4; return [(strip + 0.12) * w, 1 - 1 / ROWS + 0.004, (strip + 0.88) * w, 1 - 0.004]; }

class Shape {
  readonly cards: Card[] = [];
  /** What it has besides quite near the eye. */
  readonly fine: Card[] = [];
  readonly rnd: () => number;
  constructor(seed: number) { this.rnd = mulberry(seed); }
  /** A number about 0, no more than 1 away. */
  off(): number { return this.rnd() + this.rnd() - 1; }

  /** A round of wood along places, from one thickness to another. */
  stem(points: V[], from: number, to: number, bark: number, sides = 3): void {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], up = points[i + 1].clone().sub(a), way = up.clone().normalize(), out = v(0, 0, 1).cross(way).lengthSq() > 0.01 ? v(0, 0, 1).cross(way).normalize() : v(1, 0, 0), n = points.length - 1;
      const [r0, r1] = [i / n, (i + 1) / n].map((f) => from + (to - from) * f);
      for (let k = 0; k < sides; k++) {
        const turn = k * (sides < 3 ? Math.PI / 2 : (2 * Math.PI) / sides), face = out.clone().applyAxisAngle(way, turn), wide = sides < 3 ? 1 : Math.sqrt(0.75) * 1.02, deep = sides < 3 ? 0 : 0.5;
        this.cards.push({ foot: a.clone().addScaledVector(face, r0 * deep), up: up.clone().addScaledVector(face, (r1 - r0) * deep), side: face.clone().cross(way).multiplyScalar(r0 * wide), taper: r1 / r0, uv: ofBark(bark), about: a.clone().addScaledVector(up, 0.5).addScaledVector(face, -0.4), light: [0.62 + 0.3 * Math.min(1, i), 0.92 - 0.25 * (i / n)] });
      }
    }
  }

  /** A bent line from one place to another. */
  bent(a: V, b: V, sag: number, n = 2): V[] {
    const aside = v(this.off(), 0, this.off()).multiplyScalar(sag * a.distanceTo(b));
    return Array.from({ length: n + 1 }, (_, i) => { const f = i / n; return a.clone().lerp(b, f).addScaledVector(aside, 4 * f * (1 - f)).add(v(0, sag * 0.8 * a.distanceTo(b) * 4 * f * (1 - f), 0)); });
  }

  /** So many sprays in a ball of leaves, their stems inside it. `rise` lifts them from straight outwards, `hang` lets them droop. */
  leaves(cells: Cell[], n: number, at: V, r: V, size: number, about: V, wide: V, { rise = 0.45, inner = 0.3, below = 0.55 } = {}, into = this.cards): void {
    for (let i = 0; i < n; i++) {
      // Spread evenly over the ball, few of them underneath.
      const y = 1 - ((i + 0.5) / n) * (1 + below), a = i * 2.39996 + 0.7 * this.off(), h = Math.sqrt(Math.max(0, 1 - y * y)), d = v(Math.cos(a) * h, y, Math.sin(a) * h);
      const foot = at.clone().add(d.clone().multiply(r).multiplyScalar(inner + 0.2 * this.rnd())), up = d.clone().multiply(v(1, 0.8, 1)).add(v(0.25 * this.off(), rise, 0.25 * this.off())).normalize(), side = up.clone().cross(v(this.off(), this.off(), this.off() + 0.01)).normalize();
      const long = size * (0.85 + 0.35 * this.rnd()), head = foot.clone().addScaledVector(up, long);
      // Inside and underneath a crown it is dark.
      const lit = (p: V) => { const q = p.clone().sub(about).divide(wide); return Math.min(1, 0.58 + 0.34 * Math.min(1, q.length()) + 0.14 * q.y); };
      into.push({ foot, up: up.multiplyScalar(long), side: side.multiplyScalar(long * 0.5), taper: 1, uv: onSheet(cells[Math.floor(this.rnd() * cells.length)], this.rnd() < 0.5), about, light: [lit(foot) * 0.9, lit(head)], leaf: true });
    }
  }
}

/** A trunk that forks into limbs, each with a ball of leaves at its end. */
interface Tree {
  cells: Cell[]; bark: number; limbBark?: number;
  /** Where the trunk forks, how thick it is at its foot, how much it leans and how many stems there are. */
  fork: number; thick: number; lean?: number; stems?: number;
  /** The balls of leaves: how many, how far out and how high from least to most, how large and how flat, and how large the sprays are. */
  balls: number; out: number; from: number; to: number; ball: number; flat: number; spray: number; rise?: number; inner?: number;
}
function tree(s: Shape, t: Tree): void {
  const stems = t.stems ?? 1, middle = v(0, (t.from + t.to) / 2, 0), wide = v(t.out + t.ball, (t.to - t.from) / 2 + t.ball * t.flat, t.out + t.ball), forks: V[] = [];
  for (let k = 0; k < stems; k++) {
    const a = (k * 2 * Math.PI) / stems + s.off(), top = v(Math.cos(a) * (stems > 1 ? 0.1 : 0) + (t.lean ?? 0.02) * s.off(), t.fork, Math.sin(a) * (stems > 1 ? 0.1 : 0) + (t.lean ?? 0.02) * s.off());
    s.stem([v(Math.cos(a) * (stems > 1 ? t.thick * 0.6 : 0), 0, Math.sin(a) * (stems > 1 ? t.thick * 0.6 : 0)), ...s.bent(v(0, 0, 0), top, 0.05).slice(1)], t.thick / (stems > 1 ? 1.35 : 1), t.thick * 0.5 / (stems > 1 ? 1.35 : 1), t.bark);
    forks.push(top);
  }
  const balls = Array.from({ length: t.balls }, (_, k) => {
    const a = k * 2.39996 + 0.4 * s.off(), f = Math.sqrt((k + 0.4) / t.balls), y = t.to - (t.to - t.from) * Math.min(1, f ** 1.5 + 0.12 * s.off());
    return v(Math.cos(a) * t.out * f, y, Math.sin(a) * t.out * f);
  });
  for (const at of balls) {
    const from = forks.reduce((p, q) => (q.distanceTo(at) < p.distanceTo(at) ? q : p));
    s.stem(s.bent(from, at.clone().add(v(0, -0.2 * t.ball, 0)), 0.1, 1), (t.thick * Math.min(0.5, 1.15 / Math.sqrt(t.balls))) / (stems > 1 ? 1.35 : 1), t.thick * 0.12, t.limbBark ?? t.bark, 2);
  }
  const share = (all: number, k: number) => Math.floor((all * (k + 1)) / t.balls) - Math.floor((all * k) / t.balls), left = CARDS - s.cards.length, size = v(t.ball, t.ball * t.flat, t.ball);
  balls.forEach((at, k) => s.leaves(t.cells, share(left, k), at, size, t.spray, middle, wide, { rise: t.rise, inner: t.inner }));
  balls.forEach((at, k) => s.leaves(t.cells, share(FINE_CARDS, k), at, size.clone().multiplyScalar(1.12), t.spray * FINER, middle, wide, { rise: t.rise, inner: 0.55 }, s.fine));
}

/** How large the sprays are that a tree has besides quite near the eye, to the others. */
const FINER = 0.68;

/** A slender trunk with leaves all along it. */
function column(s: Shape, { cells, bark, thick, from, wide, spray, rise, balls }: { cells: Cell[]; bark: number; thick: number; from: number; wide: number; spray: number; rise: number; balls: number }): void {
  const lean = v(0.03 * s.off(), 0.93, 0.03 * s.off());
  s.stem([v(0, 0, 0), lean.clone().multiplyScalar(0.35).add(v(0.008 * s.off(), 0, 0.008 * s.off())), lean.clone().multiplyScalar(0.7), lean], thick, thick * 0.25, bark);
  const left = CARDS - s.cards.length, middle = v(0, (1 + from) / 2, 0), size = v(wide + spray * 0.5, (1 - from) / 2, wide + spray * 0.5);
  for (let k = 0; k < balls; k++) {
    const f = (k + 0.5) / balls, a = k * 2.39996 + 0.3 * s.off(), broad = wide * Math.sin(Math.PI * (0.16 + 0.76 * f)) ** 0.8, at = v(Math.cos(a) * broad, from + (0.97 - from - spray * 0.35) * f, Math.sin(a) * broad);
    const share = (all: number) => Math.floor((all * (k + 1)) / balls) - Math.floor((all * k) / balls);
    s.leaves(cells, share(left), at, v(spray * 0.55, spray * 0.6, spray * 0.55), spray, middle, size, { rise });
    s.leaves(cells, share(FINE_CARDS), at, v(spray * 0.62, spray * 0.66, spray * 0.62), spray * FINER, middle, size, { rise, inner: 0.5 }, s.fine);
  }
}

/** Cards from one root or a few beside each other, leaning out and of all sizes. */
function tussock(s: Shape, cells: Cell[], n: number, { wide, spread, lean, least }: { wide: number; spread: number; lean: number; least: number }): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + 0.5 * s.off(), f = Math.sqrt(i / n), out = v(Math.cos(a), 0, Math.sin(a)), size = i ? 1 - (1 - least) * Math.min(1, f + 0.35 * s.off()) : 1, face = a + Math.PI / 2 + 0.9 * s.off();
    s.cards.push({ foot: out.clone().multiplyScalar(spread * f), up: UP.clone().addScaledVector(out, lean * f).normalize().multiplyScalar(size), side: v(Math.cos(face), 0, Math.sin(face)).multiplyScalar(wide * size), taper: 1, uv: onSheet(cells[i % cells.length], s.rnd() < 0.5), about: v(0, 0.05, 0), light: [0.62, 1], leaf: true });
  }
}

/** A shrub on several stems, each of its own height, with sprays about the upper part of every one. */
function shrub(s: Shape, cells: Cell[], { stems, spread, spray, from }: { stems: number; spread: number; spray: number; from: number }): void {
  const middle = v(0, 0.35, 0), size = v(spread + spray * 0.6, 0.6, spread + spray * 0.6), tops = Array.from({ length: stems }, (_, k) => {
    const a = k * 2.39996 + 0.6 * s.off(), f = Math.sqrt((k + 0.2) / stems), high = k ? 1 - spray * 0.75 - 0.42 * f * (0.6 + 0.8 * s.rnd()) : 1 - spray * 0.75;
    return v(Math.cos(a) * spread * f, Math.max(0.12, high), Math.sin(a) * spread * f);
  });
  for (const top of tops) s.stem(s.bent(v(top.x * 0.15, 0, top.z * 0.15), top, 0.12, 1), 0.016, 0.007, BARK.grey, 2);
  const left = LOW_CARDS - s.cards.length;
  tops.forEach((top, k) => {
    const n = Math.floor((left * (k + 1)) / stems) - Math.floor((left * k) / stems), high = Math.max(0.1, (top.y - from) / 2);
    s.leaves(cells, n, v(top.x * 0.85, from + high, top.z * 0.85), v(spray * 0.42, high + spray * 0.2, spray * 0.42), spray, middle, size, { rise: 0.55, inner: 0.35, below: 0.8 });
  });
}

/** Three cards across each other, wider than they are tall, so that many of them are a meadow. */
function tuft(s: Shape, cell: Cell): void {
  for (let i = 0; i < GRASS_CARDS; i++) {
    const a = (i * Math.PI) / GRASS_CARDS + 0.3 * s.off(), side = v(Math.cos(a), 0, Math.sin(a));
    s.cards.push({ foot: v(-side.z, 0, side.x).multiplyScalar(0.12 * s.off()), up: v(0.12 * s.off(), 1, 0.12 * s.off()), side: side.multiplyScalar(0.8), taper: 1, uv: onSheet(cell, s.rnd() < 0.5), about: v(0, -3, 0), light: [0.6, 1.05], leaf: true });
  }
}

const MAKES: Record<Plant, (s: Shape, k: number, bare: boolean) => void> = {
  eucalyptus: (s, k) => column(s, { cells: ["eucalyptus", "eucalyptus2"], bark: BARK.pale, thick: 0.0145, from: [0.36, 0.45, 0.3][k], wide: [0.09, 0.075, 0.1][k], spray: 0.2, rise: 0.75, balls: 11 }),
  maritime: (s, k) => tree(s, { cells: ["maritime", "maritime2"], bark: BARK.pine, fork: [0.72, 0.66, 0.78][k], thick: 0.0165, lean: 0.09, balls: [8, 9, 7][k], out: [0.15, 0.17, 0.13][k], from: [0.6, 0.54, 0.66][k], to: 0.91, ball: 0.09, flat: 0.8, spray: 0.125, rise: 0.5 }),
  umbrella: (s, k) => tree(s, { cells: ["umbrella"], bark: BARK.pine, fork: [0.48, 0.42][k], thick: 0.032, lean: 0.05, balls: 11, out: 0.42, from: 0.7, to: 0.86, ball: 0.12, flat: 0.5, spray: 0.17, rise: 1.3 }),
  cork: (s, k) => tree(s, { cells: ["cork"], bark: BARK.cork, limbBark: BARK.grey, fork: [0.3, 0.26, 0.34][k], thick: 0.05, lean: 0.08, balls: [8, 7, 9][k], out: [0.36, 0.32, 0.38][k], from: 0.52, to: 0.84, ball: 0.15, flat: 0.72, spray: 0.23 }),
  holm: (s, k) => tree(s, { cells: ["holm"], bark: BARK.grey, fork: 0.24, thick: 0.044, lean: 0.05, balls: [8, 9][k], out: 0.31, from: 0.42, to: 0.8, ball: 0.17, flat: 0.85, spray: 0.24 }),
  olive: (s, k) => tree(s, { cells: ["olive", "olive2"], bark: BARK.grey, fork: 0.24, thick: 0.075, lean: 0.1, stems: [1, 2, 3][k], balls: [7, 8, 7][k], out: 0.3, from: 0.45, to: 0.76, ball: 0.17, flat: 0.8, spray: 0.27 }),
  citrus: (s) => tree(s, { cells: ["citrus"], bark: BARK.grey, fork: 0.16, thick: 0.048, balls: 8, out: 0.26, from: 0.3, to: 0.74, ball: 0.18, flat: 1, spray: 0.27 }),
  fruit: (s) => tree(s, { cells: ["fruit"], bark: BARK.grey, fork: 0.22, thick: 0.045, balls: 8, out: 0.27, from: 0.44, to: 0.7, ball: 0.13, flat: 1, spray: 0.32, rise: 0.9, inner: 0.1 }),
  broadleaf: (s, k) => tree(s, { cells: ["broadleaf"], bark: BARK.grey, fork: [0.3, 0.24][k], thick: 0.029, lean: 0.05, balls: [9, 10][k], out: [0.25, 0.28][k], from: 0.4, to: 0.84, ball: 0.155, flat: 0.95, spray: 0.23, rise: 0.35, inner: 0.2 }),
  riverside: (s, k) => tree(s, { cells: ["riverside"], bark: BARK.grey, fork: 0.2, thick: 0.027, lean: 0.08, stems: [2, 3][k], balls: [9, 8][k], out: [0.2, 0.24][k], from: 0.34, to: 0.8, ball: 0.14, flat: 1.1, spray: 0.24, rise: 0.45, inner: 0.15 }),
  poplar: (s) => column(s, { cells: ["poplar"], bark: BARK.pale, thick: 0.014, from: 0.13, wide: 0.05, spray: 0.17, rise: 2.4, balls: 13 }),
  acacia: (s) => tree(s, { cells: ["acacia"], bark: BARK.grey, fork: 0.34, thick: 0.031, lean: 0.08, balls: 9, out: 0.28, from: 0.46, to: 0.84, ball: 0.14, flat: 0.8, spray: 0.23 }),
  cypress: (s) => column(s, { cells: ["cypress"], bark: BARK.grey, thick: 0.016, from: 0.05, wide: 0.035, spray: 0.17, rise: 3, balls: 15 }),
  palm(s) {
    s.stem([v(0, 0, 0), v(0.01, 0.3, 0), v(0, 0.6, 0.01), v(0, 0.86, 0)], 0.042, 0.034, BARK.grey);
    for (let i = 0; i < 40; i++) {
      const a = i * 2.39996, f = i / 40, out = v(Math.cos(a), 0, Math.sin(a)), size = 0.33 + 0.04 * s.off(), tilt = 0.85 - 1.7 * f, way = out.clone().multiplyScalar(Math.cos(tilt)).add(v(0, Math.sin(tilt), 0)), up = out.clone().multiplyScalar(-Math.sin(tilt)).add(v(0, Math.cos(tilt), 0));
      const foot = v(0, 0.86, 0).addScaledVector(way, 0.47 * size).addScaledVector(up, -0.2 * size);
      s.cards.push({ foot, up: up.multiplyScalar(size), side: way.multiplyScalar(size * 0.5), taper: 1, uv: onSheet("frond"), about: v(0, 0.75, 0), light: [0.95 - 0.35 * f, 1 - 0.3 * f] });
    }
  },
  cane: (s) => tussock(s, ["cane"], 13, { wide: 0.36, spread: 0.32, lean: 0.12, least: 0.6 }),
  broom: (s, k) => tussock(s, ["broom"], [12, 9][k], { wide: 0.5, spread: [0.3, 0.12][k], lean: [0.4, 0.6][k], least: 0.42 }),
  heath: (s) => tussock(s, ["heath"], 13, { wide: 0.55, spread: 0.55, lean: 0.35, least: 0.4 }),
  bramble: (s, k) => tussock(s, ["bramble"], [15, 11][k], { wide: 0.75, spread: [0.62, 0.35][k], lean: 0.35, least: 0.4 }),
  evergreen: (s, k) => shrub(s, ["evergreen"], [{ stems: 6, spread: 0.36, spray: 0.4, from: 0.12 }, { stems: 4, spread: 0.24, spray: 0.36, from: 0.3 }][k]),
  stalks: (s) => tussock(s, ["stalks"], 5, { wide: 0.5, spread: 0.18, lean: 0.12, least: 0.6 }),
  reed: (s) => tussock(s, ["reed"], 7, { wide: 0.36, spread: 0.26, lean: 0.1, least: 0.55 }),
  grass: (s) => tuft(s, "grass"),
  straw: (s) => tuft(s, "straw"),
  herbs: (s) => tuft(s, "herbs"),
  // Bare ones are two cards, one with leaves is as thick as four.
  vine(s, k, bare) {
    for (const [i, off] of (bare ? [0.012, -0.012] : [0.012, -0.012, 0.13, -0.13]).entries()) s.cards.push({ foot: v(0, 0, i < 2 ? off : 0), up: v(0, i < 2 ? 1 : 0.93, i < 2 ? -off : off), side: v(0.94, 0, 0), taper: 1, uv: onSheet(k ? "vine2" : "vine", i % 2 > 0, 2), about: v(0, -4, 0), light: [0.75, 1] });
  },
};

/** How far a shape reaches to its sides, and in how many pictures it is seen from all round. */
export interface Extent { reach: number; views: number }
/** Of a shape's row in the table: texels to a corner. */
export const PER_CORNER = 3;

/** All shapes, as a picture that shaders read: a row for each, and for every corner of a card its place and light, then the way it faces, packed, and its place on the sheet; and the foot of a card of leaves, with 1 for those there always are and 2 for the fine ones, or 0 for wood. */
export function shapeTable(season: Season): { data: Float32Array<ArrayBuffer>; width: number; height: number; extents: Extent[] } {
  const width = 4 * (CARDS + FINE_CARDS) * PER_CORNER, data = new Float32Array(width * SHAPES * 4), extents: Extent[] = [];
  for (const kind of PLANTS) for (let k = 0; k < LOOKS[kind].shapes; k++) {
    const s = new Shape(977 * FIRST[kind] + 31 * k + 5), row = FIRST[kind] + k;
    MAKES[kind](s, k, season === "winter");
    const most = kind === "vine" ? VINE_CARDS : FIRST[kind] >= FIRST.grass ? GRASS_CARDS : LOOKS[kind].low ? LOW_CARDS : CARDS, cornersOf = (cards: Card[], fine: boolean) => cards.flatMap(({ foot, up, side, taper, uv: [u0, v0, u1, v1], about, light, leaf }) => [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([a, b]) => ({ at: foot.clone().addScaledVector(up, b).addScaledVector(side, a * (b ? taper : 1)), foot, leaf: leaf ? 1 + Number(fine) : 0, about, light: light[b], u: a < 0 ? u0 : u1, v: b ? v1 : v0 })));
    if (s.cards.length > most || s.fine.length > FINE_CARDS) throw new Error(`${kind} has ${s.cards.length} and ${s.fine.length} cards`);
    const base = cornersOf(s.cards, false), top = Math.max(...base.map((c) => c.at.y)), reach = Math.max(...base.map((c) => Math.hypot(c.at.x, c.at.z))) / top;
    // One metre tall, whatever became of it.
    for (const [first, corners] of [[0, base], [4 * CARDS, cornersOf(s.fine, true)]] as const) corners.forEach((c, i) => {
      const n = c.at.clone().sub(c.about).normalize().addScaledVector(UP, 0.35).normalize(), at = 4 * (row * width + PER_CORNER * (first + i));
      data.set([c.at.x / top, c.at.y / top, c.at.z / top, c.light, n.x, n.z, c.u, c.v, c.foot.x / top, c.foot.y / top, c.foot.z / top, c.leaf], at);
    });
    extents.push({ reach, views: FIRST[kind] >= FIRST.grass ? 0 : kind === "vine" ? 1 : LOOKS[kind].low ? 4 : 8 });
  }
  return { data, width, height: SHAPES, extents };
}
