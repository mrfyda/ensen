// FACES — flat faces of stone or concrete as one mesh, textured in metres and shaded corner by corner.
//
// For a worker: geometry only.

import * as THREE from "three";

import type { Vec } from "./ribbon.ts";

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const middle = (p: Vec[]): Vec => [0, 1, 2].map((k) => p.reduce((sum, v) => sum + v[k], 0) / p.length) as Vec;

export class Faces {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly shade: number[] = [];
  private readonly index: number[] = [];
  /** How light whatever is added next is. */
  paint = 1;

  get empty(): boolean { return !this.index.length; }

  /** Corners a and b, and the same two further on. The face looks `out`; `uv` in metres. */
  quad(p: [Vec, Vec, Vec, Vec], uv: [number, number][], shade: number[], out: Vec): void {
    const k = this.pos.length / 3;
    let n = cross(minus(p[1], p[0]), minus(p[2], p[0]));
    if (dot(n, n) < 1e-10) n = cross(minus(p[3], p[1]), minus(p[2], p[1]));
    const l = Math.hypot(...n);
    if (l < 1e-6) return;
    const turned = dot(n, out) < 0, f = (turned ? -1 : 1) / l;
    p.forEach((c, i) => { this.pos.push(...c); this.nor.push(n[0] * f, n[1] * f, n[2] * f); this.uv.push(...uv[i]); this.shade.push((shade[i] ?? shade[0]) * this.paint); });
    this.index.push(...(turned ? [k, k + 2, k + 1, k + 1, k + 2, k + 3] : [k, k + 1, k + 2, k + 1, k + 3, k + 2]));
  }

  /** A column or pier: the same corners round its foot and round its head, one after another. */
  prism(foot: Vec[], head: Vec[], [low, high]: [number, number], lid: number | null = null): void {
    const n = foot.length, c = middle(foot);
    let run = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, l = Math.hypot(...minus(foot[j], foot[i])), out = minus(middle([foot[i], foot[j]]), c), tall = head[i][1] - foot[i][1];
      this.quad([foot[i], head[i], foot[j], head[j]], [[run, 0], [run, tall], [run + l, 0], [run + l, tall]], [low, high, low, high], [out[0], 0, out[2]]);
      run += l;
    }
    if (lid === null) return;
    for (const [ring, up] of [[head, 1], [foot, -1]] as [Vec[], number][]) for (let i = 1; i + 1 < n; i += 2) {
      const four: [Vec, Vec, Vec, Vec] = [ring[0], ring[i], ring[Math.min(n - 1, i + 2)], ring[i + 1]];
      this.quad([four[0], four[1], four[2], four[3]], four.map((v): [number, number] => [v[0], v[2]]), [lid], [0, up, 0]);
    }
  }

  geometry(): THREE.BufferGeometry | null {
    if (this.empty) return null;
    const g = new THREE.BufferGeometry(), color = new Uint8Array(3 * this.shade.length);
    this.shade.forEach((v, i) => color.fill(Math.max(0, Math.min(255, Math.round(170 * v))), 3 * i, 3 * i + 3));
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Uint8BufferAttribute(color, 3, true));
    g.setIndex(this.index);
    return g;
  }
}
