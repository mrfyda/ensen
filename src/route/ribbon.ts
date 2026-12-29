// Surfaces swept along a line on the ground, and thin bars between two points.

import * as THREE from "three";

export interface Place { x: number; y: number; z: number }
export type Section = [right: number, height: number][];
/** What a swept surface wears instead of a texture that lies still on the ground: one that runs along with it, `v` across at each point of its section, repeating every `tileM` from `from` metres on. */
export interface Along { v: number[]; tileM: number; from: number }
/** The colour of a swept surface at a place, beside point `i` of the line and at point `k` of the section. */
export type Paint = (x: number, y: number, i: number, k: number) => number[];

/** Surfaces swept along a line on the ground: ballast, rails, wires, platform edges. */
export class Ribbon {
  private pos: number[] = [];
  private nor: number[] = [];
  private world: number[] = [];
  private dark: number[] = [];
  private lamp: number[] = [];
  private uv: number[] = [];
  private tint: number[] = [];
  private index: number[] = [];
  private centre: Place;
  constructor(centre: Place) { this.centre = centre; }

  /** `z` is the height at each point, which the section stands on, `dark` how far daylight is shut out there (tunnels.ts), and `lamp` how much a platform's lamps light it. */
  lay(p: number[], z: number[], section: Section, { dark, lamp, along, paint }: { dark?: number[]; lamp?: number[]; along?: Along; paint?: Paint } = {}): void {
    const n = p.length / 2;
    if (n < 2) return;
    const run = [along?.from ?? 0], tints: number[][] = [];                // two faces share the points between them
    if (along) for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]));
    for (let e = 0; e + 1 < section.length; e++) {
      const [o1, y1] = section[e], [o2, y2] = section[e + 1], l = Math.hypot(o2 - o1, y2 - y1) || 1;
      const across = -(y2 - y1) / l, upward = (o2 - o1) / l, base = this.pos.length / 3;
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
        const dx = p[2 * b] - p[2 * a], dy = p[2 * b + 1] - p[2 * a + 1], d = Math.hypot(dx, dy) || 1;
        const rx = dy / d, ry = -dx / d, h = z[i] - this.centre.z;       // to the right of travel
        for (const [o, y, k] of [[o1, y1, e], [o2, y2, e + 1]]) {
          const wx = p[2 * i] + rx * o, wy = p[2 * i + 1] + ry * o;
          this.pos.push(wx - this.centre.x, y + h, -(wy - this.centre.y));
          this.nor.push(rx * across, upward, -ry * across);
          this.world.push(wx, wy);
          this.dark.push(dark?.[i] ?? 0);
          this.lamp.push(lamp?.[i] ?? 0);
          if (along) this.uv.push(run[i] / along.tileM, along.v[k]);
          if (paint) this.tint.push(...(tints[k * n + i] ??= paint(wx, wy, i, k).map((v) => Math.max(0, Math.min(255, Math.round(255 * v))))));
        }
        if (i) {
          const k = base + 2 * i;
          this.index.push(k - 2, k - 1, k, k - 1, k + 1, k);
        }
      }
    }
  }

  /** `tileM` is what the texture repeats in, where it lies still on the ground. */
  geometry(tileM = 1): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    // Texture by place, not by track, so overlapping beds agree where they meet.
    // Taken from a whole number of tiles away, to stay precise 20 km from the origin.
    const [ox, oy] = [Math.round(this.centre.x / tileM) * tileM, Math.round(this.centre.y / tileM) * tileM];
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv.length ? this.uv : this.world.map((v, i) => (v - (i % 2 ? oy : ox)) / tileM), 2));
    if (this.tint.length) g.setAttribute("color", new THREE.Uint8BufferAttribute(this.tint, (3 * this.tint.length) / this.pos.length, true));
    if (this.dark.some((d) => d > 0)) g.setAttribute("dark", new THREE.Float32BufferAttribute(this.dark, 1));
    if (this.lamp.some((d) => d > 0)) g.setAttribute("lamp", new THREE.Float32BufferAttribute(this.lamp, 1));
    g.setIndex(this.index);
    return g;
  }
}

export type Vec = [x: number, y: number, z: number];
/** A colour, and how much of a metal it is: all of one, unless it says otherwise. */
export type Tint = readonly [r: number, g: number, b: number, metal?: number];

/** Many thin bars and beams as one mesh, each in its own colour, textured in metres round and along. Their ends are left open. */
export class Frame {
  private pos: number[] = [];
  private nor: number[] = [];
  private tint: number[] = [];
  private uv: number[] = [];
  private shade: number[] = [];
  private index: number[] = [];
  /** How far daylight is shut out of whatever is added next (tunnels.ts). */
  dark = 0;

  get empty(): boolean { return !this.index.length; }

  private corner(p: Vec, n: Vec, [r, g, b, metal = 1]: Tint, u: number, v: number) { this.pos.push(...p); this.nor.push(...n); this.tint.push(r, g, b, metal); this.uv.push(u, v); this.shade.push(this.dark); }

  /** A round bar, or a cone if `r1` differs. */
  bar(a: Vec, b: Vec, r: number, c: Tint, sides = 5, r1 = r): void {
    const d: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, first = this.pos.length / 3;
    // Any direction square to the bar, and the one square to both.
    const up = Math.abs(d[1]) < 0.9 * l, m = up ? Math.hypot(d[0], d[2]) : Math.hypot(d[0], d[1]);
    const u: Vec = up ? [d[2] / m, 0, -d[0] / m] : [d[1] / m, -d[0] / m, 0];
    const v: Vec = [(d[1] * u[2] - d[2] * u[1]) / l, (d[2] * u[0] - d[0] * u[2]) / l, (d[0] * u[1] - d[1] * u[0]) / l];
    for (let i = 0; i <= sides; i++) {
      const cos = Math.cos((i / sides) * 2 * Math.PI), sin = Math.sin((i / sides) * 2 * Math.PI);
      const n: Vec = [u[0] * cos + v[0] * sin, u[1] * cos + v[1] * sin, u[2] * cos + v[2] * sin];
      this.corner([a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r], n, c, (i / sides) * 2 * Math.PI * r, 0);
      this.corner([b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1], n, c, (i / sides) * 2 * Math.PI * r, l);
      const k = first + 2 * i;
      if (i) this.index.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  }

  /** A square beam: `u` and `v` reach from its middle line to its faces. */
  beam(a: Vec, b: Vec, u: Vec, v: Vec, c: Tint): void {
    const flip = (p: Vec): Vec => [-p[0], -p[1], -p[2]];
    // Faces look outwards only if u, v and the beam make a right-handed set.
    const turn = (u[1] * v[2] - u[2] * v[1]) * (b[0] - a[0]) + (u[2] * v[0] - u[0] * v[2]) * (b[1] - a[1]) + (u[0] * v[1] - u[1] * v[0]) * (b[2] - a[2]);
    if (turn < 0) v = flip(v);
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    for (const [n, w] of [[u, v], [v, flip(u)], [flip(u), flip(v)], [flip(v), u]]) {
      const l = Math.hypot(...n) || 1, k = this.pos.length / 3, out: Vec = [n[0] / l, n[1] / l, n[2] / l];
      for (const [p, s] of [[a, -1], [a, 1], [b, -1], [b, 1]] as const) {
        this.corner([p[0] + n[0] + s * w[0], p[1] + n[1] + s * w[1], p[2] + n[2] + s * w[2]], out, c, s * Math.hypot(...w), p === b ? long : 0);
      }
      this.index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.tint, 4));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.shade.some((d) => d > 0)) g.setAttribute("dark", new THREE.Float32BufferAttribute(this.shade, 1));
    g.setIndex(this.index);
    return g;
  }
}
