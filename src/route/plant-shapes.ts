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

/** Cards to a shape, and to a low one: the rest of those are empty. */
export const CARDS = 96, LOW_CARDS = 30;
/** The cells of a sheet, in the order of blender/plants/sprays.py, eight to a row and four rows. */
const CELLS = ["bark", "eucalyptus", "eucalyptus2", "maritime", "umbrella", "cork", "holm", "olive", "olive2", "citrus", "fruit", "broadleaf", "riverside", "poplar", "acacia", "cypress", "frond", "cane", "broom", "heath", "bramble", "evergreen", "reed", "maritime2", "vine"] as const;
type Cell = (typeof CELLS)[number];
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
}

/** A place on the sheet, turned over or not. */
function onSheet(cell: Cell, flip = false, wide = 1): Card["uv"] {
  const k = CELLS.indexOf(cell), u = (k % COLS) / COLS, w = 1 - (Math.floor(k / COLS) + 1) / ROWS, [a, b] = [u + RIM / COLS, u + (wide - RIM) / COLS];
  return [flip ? b : a, w + 0.002, flip ? a : b, w + (1 - RIM) / ROWS];
}
function ofBark(strip: number): Card["uv"] { const w = 1 / COLS / 4; return [(strip + 0.12) * w, 1 - 1 / ROWS + 0.004, (strip + 0.88) * w, 1 - 0.004]; }

class Shape {
  readonly cards: Card[] = [];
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
        const turn = k * (sides < 3 ? Math.PI / 2 : (2 * Math.PI) / sides), face = out.clone().applyAxisAngle(way, turn), wide = sides < 3 ? 1 : Math.sqrt(3) * 1.02, deep = sides < 3 ? 0 : 0.5;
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
  leaves(cells: Cell[], n: number, at: V, r: V, size: number, about: V, wide: V, { rise = 0.45, inner = 0.3, below = 0.55 } = {}): void {
    for (let i = 0; i < n; i++) {
      // Spread evenly over the ball, few of them underneath.
      const y = 1 - ((i + 0.5) / n) * (1 + below), a = i * 2.39996 + 0.7 * this.off(), h = Math.sqrt(Math.max(0, 1 - y * y)), d = v(Math.cos(a) * h, y, Math.sin(a) * h);
      const foot = at.clone().add(d.clone().multiply(r).multiplyScalar(inner + 0.2 * this.rnd())), up = d.clone().multiply(v(1, 0.8, 1)).add(v(0.25 * this.off(), rise, 0.25 * this.off())).normalize(), side = up.clone().cross(v(this.off(), this.off(), this.off() + 0.01)).normalize();
      const long = size * (0.85 + 0.35 * this.rnd()), head = foot.clone().addScaledVector(up, long);
      // Inside and underneath a crown it is dark.
      const lit = (p: V) => { const q = p.clone().sub(about).divide(wide); return Math.min(1, 0.5 + 0.4 * Math.min(1, q.length()) + 0.16 * q.y); };
      this.cards.push({ foot, up: up.multiplyScalar(long), side: side.multiplyScalar(long * 0.5), taper: 1, uv: onSheet(cells[Math.floor(this.rnd() * cells.length)], this.rnd() < 0.5), about, light: [lit(foot) * 0.88, lit(head)] });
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
function tree(s: Shape, t: Tree, budget = CARDS): void {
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
    s.stem(s.bent(from, at.clone().add(v(0, -0.2 * t.ball, 0)), 0.1, 1), (t.thick * 0.5) / (stems > 1 ? 1.35 : 1), t.thick * 0.16, t.limbBark ?? t.bark, 2);
  }
  const left = budget - s.cards.length;
  balls.forEach((at, k) => s.leaves(t.cells, Math.floor((left * (k + 1)) / t.balls) - Math.floor((left * k) / t.balls), at, v(t.ball, t.ball * t.flat, t.ball), t.spray, middle, wide, { rise: t.rise, inner: t.inner }));
}

/** A slender trunk with leaves all along it. */
function column(s: Shape, { cells, bark, thick, from, wide, spray, rise, balls }: { cells: Cell[]; bark: number; thick: number; from: number; wide: number; spray: number; rise: number; balls: number }): void {
  const lean = v(0.03 * s.off(), 0.93, 0.03 * s.off());
  s.stem([v(0, 0, 0), lean.clone().multiplyScalar(0.35).add(v(0.008 * s.off(), 0, 0.008 * s.off())), lean.clone().multiplyScalar(0.7), lean], thick, thick * 0.25, bark);
  const left = CARDS - s.cards.length, middle = v(0, (1 + from) / 2, 0), size = v(wide + spray * 0.5, (1 - from) / 2, wide + spray * 0.5);
  for (let k = 0; k < balls; k++) {
    const f = (k + 0.5) / balls, a = k * 2.39996 + 0.3 * s.off(), broad = wide * Math.sin(Math.PI * (0.16 + 0.76 * f)) ** 0.8, at = v(Math.cos(a) * broad, from + (0.97 - from - spray * 0.35) * f, Math.sin(a) * broad);
    s.leaves(cells, Math.floor((left * (k + 1)) / balls) - Math.floor((left * k) / balls), at, v(spray * 0.55, spray * 0.6, spray * 0.55), spray, middle, size, { rise });
  }
}

/** Cards of one whole shrub each, across each other and leaning out. */
function shrub(s: Shape, cells: Cell[], n: number, wide: number, spread: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / Math.min(n, 7) + 0.3 * s.off(), far = i < 3 ? 0 : spread * (0.55 + 0.45 * s.rnd()), foot = v(Math.cos(a) * far, 0, Math.sin(a) * far), size = i < 3 ? 1 : 0.62 + 0.3 * s.rnd(), face = i < 3 ? (i * Math.PI) / 3 : a + Math.PI / 2 + 0.6 * s.off();
    s.cards.push({ foot, up: v(Math.cos(a) * far * 0.35, 1, Math.sin(a) * far * 0.35).multiplyScalar(size), side: v(Math.cos(face), 0, Math.sin(face)).multiplyScalar(wide * size), taper: 1, uv: onSheet(cells[i % cells.length], s.rnd() < 0.5), about: v(0, 0.1, 0), light: [0.5, 1] });
  }
}

const MAKES: Record<Plant, (s: Shape, k: number) => void> = {
  eucalyptus: (s, k) => column(s, { cells: ["eucalyptus", "eucalyptus2"], bark: BARK.pale, thick: 0.011, from: [0.36, 0.45, 0.3][k], wide: [0.09, 0.075, 0.1][k], spray: 0.2, rise: 0.75, balls: 11 }),
  maritime: (s, k) => tree(s, { cells: ["maritime", "maritime2"], bark: BARK.pine, fork: [0.72, 0.66, 0.78][k], thick: 0.0115, lean: 0.09, balls: [7, 8, 6][k], out: [0.15, 0.17, 0.13][k], from: [0.6, 0.54, 0.66][k], to: 0.9, ball: 0.085, flat: 0.75, spray: 0.14, rise: 0.8 }),
  umbrella: (s, k) => tree(s, { cells: ["umbrella"], bark: BARK.pine, fork: [0.48, 0.42][k], thick: 0.022, lean: 0.05, balls: 11, out: 0.42, from: 0.7, to: 0.86, ball: 0.12, flat: 0.5, spray: 0.17, rise: 1.3 }),
  cork: (s, k) => tree(s, { cells: ["cork"], bark: BARK.cork, limbBark: BARK.grey, fork: [0.3, 0.26, 0.34][k], thick: 0.036, lean: 0.08, balls: [8, 7, 9][k], out: [0.36, 0.32, 0.38][k], from: 0.52, to: 0.84, ball: 0.15, flat: 0.72, spray: 0.23 }),
  holm: (s, k) => tree(s, { cells: ["holm"], bark: BARK.grey, fork: 0.24, thick: 0.032, lean: 0.05, balls: [8, 9][k], out: 0.31, from: 0.42, to: 0.8, ball: 0.17, flat: 0.85, spray: 0.24 }),
  olive: (s, k) => tree(s, { cells: ["olive", "olive2"], bark: BARK.grey, fork: 0.24, thick: 0.052, lean: 0.1, stems: [1, 2, 3][k], balls: [7, 8, 7][k], out: 0.3, from: 0.45, to: 0.76, ball: 0.17, flat: 0.8, spray: 0.27 }),
  citrus: (s) => tree(s, { cells: ["citrus"], bark: BARK.grey, fork: 0.16, thick: 0.035, balls: 8, out: 0.26, from: 0.3, to: 0.74, ball: 0.18, flat: 1, spray: 0.27 }),
  fruit: (s) => tree(s, { cells: ["fruit"], bark: BARK.grey, fork: 0.22, thick: 0.034, balls: 8, out: 0.27, from: 0.44, to: 0.7, ball: 0.13, flat: 1, spray: 0.32, rise: 0.9, inner: 0.1 }),
  broadleaf: (s, k) => tree(s, { cells: ["broadleaf"], bark: BARK.grey, fork: [0.3, 0.24][k], thick: 0.021, lean: 0.05, balls: [9, 10][k], out: [0.25, 0.28][k], from: 0.4, to: 0.84, ball: 0.15, flat: 0.9, spray: 0.24, rise: 0.6, inner: 0.15 }),
  riverside: (s, k) => tree(s, { cells: ["riverside"], bark: BARK.grey, fork: 0.2, thick: 0.019, lean: 0.08, stems: [2, 3][k], balls: [9, 8][k], out: [0.2, 0.24][k], from: 0.34, to: 0.8, ball: 0.13, flat: 1.1, spray: 0.27, rise: 0.9, inner: 0.1 }),
  poplar: (s) => column(s, { cells: ["poplar"], bark: BARK.pale, thick: 0.014, from: 0.13, wide: 0.05, spray: 0.17, rise: 2.4, balls: 13 }),
  acacia: (s) => tree(s, { cells: ["acacia"], bark: BARK.grey, fork: 0.34, thick: 0.024, lean: 0.08, balls: 9, out: 0.28, from: 0.46, to: 0.84, ball: 0.14, flat: 0.8, spray: 0.23 }),
  cypress: (s) => column(s, { cells: ["cypress"], bark: BARK.grey, thick: 0.016, from: 0.05, wide: 0.035, spray: 0.17, rise: 3, balls: 15 }),
  palm(s) {
    s.stem([v(0, 0, 0), v(0.01, 0.3, 0), v(0, 0.6, 0.01), v(0, 0.86, 0)], 0.03, 0.024, BARK.grey);
    for (let i = 0; i < 40; i++) {
      const a = i * 2.39996, f = i / 40, out = v(Math.cos(a), 0, Math.sin(a)), size = 0.33 + 0.04 * s.off(), tilt = 0.85 - 1.7 * f, way = out.clone().multiplyScalar(Math.cos(tilt)).add(v(0, Math.sin(tilt), 0)), up = out.clone().multiplyScalar(-Math.sin(tilt)).add(v(0, Math.cos(tilt), 0));
      const foot = v(0, 0.86, 0).addScaledVector(way, 0.47 * size).addScaledVector(up, -0.2 * size);
      s.cards.push({ foot, up: up.multiplyScalar(size), side: way.multiplyScalar(size * 0.5), taper: 1, uv: onSheet("frond"), about: v(0, 0.75, 0), light: [0.95 - 0.35 * f, 1 - 0.3 * f] });
    }
  },
  cane: (s) => shrub(s, ["cane"], 13, 0.36, 0.3),
  broom: (s) => shrub(s, ["broom"], 9, 0.55, 0.32),
  heath: (s) => shrub(s, ["heath"], 10, 0.6, 0.36),
  bramble: (s) => shrub(s, ["bramble"], 13, 0.72, 0.55),
  evergreen: (s) => shrub(s, ["evergreen"], 12, 0.6, 0.36),
  reed: (s) => shrub(s, ["reed"], 7, 0.36, 0.25),
  vine(s) {
    for (const lean of [0.03, -0.03]) s.cards.push({ foot: v(0, 0, -lean), up: v(0, 1, 2 * lean), side: v(0.94, 0, 0), taper: 1, uv: onSheet("vine", lean < 0, 2), about: v(0, -4, 0), light: [0.75, 1] });
  },
};

/** How far a shape reaches to its sides, and in how many pictures it is seen from all round. */
export interface Extent { reach: number; views: number }
/** Of a shape's row in the table: texels to a corner. */
export const PER_CORNER = 2;

/** All shapes, as a picture that shaders read: a row for each, and for every corner of a card its place and light, then the way it faces, packed, and its place on the sheet. */
export function shapeTable(): { data: Float32Array<ArrayBuffer>; width: number; height: number; extents: Extent[] } {
  const width = 4 * CARDS * PER_CORNER, data = new Float32Array(width * SHAPES * 4), extents: Extent[] = [];
  for (const kind of PLANTS) for (let k = 0; k < LOOKS[kind].shapes; k++) {
    const s = new Shape(977 * FIRST[kind] + 31 * k + 5), row = FIRST[kind] + k;
    MAKES[kind](s, k);
    const corners = s.cards.slice(0, LOOKS[kind].low ? LOW_CARDS : CARDS).flatMap(({ foot, up, side, taper, uv: [u0, v0, u1, v1], about, light }) => [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([a, b]) => ({ at: foot.clone().addScaledVector(up, b).addScaledVector(side, a * (b ? taper : 1)), about, light: light[b], u: a < 0 ? u0 : u1, v: b ? v1 : v0 })));
    // One metre tall, whatever became of it.
    const top = Math.max(...corners.map((c) => c.at.y)), reach = Math.max(...corners.map((c) => Math.hypot(c.at.x, c.at.z))) / top;
    corners.forEach((c, i) => {
      const n = c.at.clone().sub(c.about).normalize().addScaledVector(UP, 0.35).normalize(), at = 4 * (row * width + PER_CORNER * i);
      data.set([c.at.x / top, c.at.y / top, c.at.z / top, c.light, n.x, n.z, c.u, c.v], at);
    });
    extents.push({ reach, views: kind === "vine" ? 1 : LOOKS[kind].low ? 4 : 8 });
  }
  return { data, width, height: SHAPES, extents };
}
