// PLATFORM FORMS — platforms as geometry: what one walks on, the wall down to the track,
// the coping along the edge and the yellow strip behind it.
//
// Where a platform is, how high and which of its sides have a track come with the plan.
// ASSUMED: what it is made of, one way for a station that was rebuilt and another for one that was not.

import * as THREE from "three";

import { Ribbon } from "./ribbon.ts";

import type { Alignment, TrackPlan } from "./alignment.ts";
import type { Along, Place, Section } from "./ribbon.ts";
import type { Part } from "./world-parts.ts";

type Platform = TrackPlan["platforms"][number];

const SLICE_M = 10, DEPTH_M = 3;        // deep enough to reach the ground on a slope
/** The coping: how far it stands out, how wide and how thick it is; and where the strip is. */
const OUT_M = 0.04, COPING_M = 0.34, THICK_M = 0.15, STRIP_M = [0.62, 1.02] as const;

// The pictures of tools/surfaces.py. `edge` has two sets of rows from the top, for a rebuilt station and a country one.
const PAVING_M = [6.4, 3.2] as const, CEMENT_M = [4, 4] as const, EDGE_M = 8, WALL_M = 1.1, EDGE_PX = 1024;
const row = (country: boolean, from: number, to: number): [number, number] => [from + 1.5, to - 1.5].map((px) => 1 - (px + (country ? EDGE_PX / 2 : 0)) / EDGE_PX) as [number, number];
const WALL = [0, 256] as const, TOP = [256, 352] as const, FACE = [352, 392] as const, STRIP = [392, 496] as const;

export function inside(x: number, y: number, p: number[]): boolean {
  let within = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) within = !within;
  }
  return within;
}

/** For many places round one, up to so far to each side: whether there is an outline that something this wide there lies in, even in part. */
export function lyingIn(outlines: number[][], at: { x: number; y: number }, reachM: number, halfM: number): (x: number, y: number) => boolean {
  const CELL = 0.5, n = Math.ceil((2 * reachM) / CELL), OUT = 1, IN = 2, EDGE = 3, cells = new Uint8Array(n * n), x0 = at.x - reachM, y0 = at.y - reachM;
  const looked = (x: number, y: number, m: number) => outlines.some((o) => inside(x + m, y, o) || inside(x - m, y, o) || inside(x, y + m, o) || inside(x, y - m, o));
  // Away from every edge the answer is the same all over a cell.
  for (const o of outlines) for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) {
    const steps = Math.ceil((2 * Math.hypot(o[i] - o[j], o[i + 1] - o[j + 1])) / CELL) || 1;
    for (let k = 0; k <= steps; k++) {
      const c = Math.floor((o[j] + ((o[i] - o[j]) * k) / steps - x0) / CELL), r = Math.floor((o[j + 1] + ((o[i + 1] - o[j + 1]) * k) / steps - y0) / CELL);
      for (let b = Math.max(0, r - 1); b <= Math.min(n - 1, r + 1); b++) for (let a = Math.max(0, c - 1); a <= Math.min(n - 1, c + 1); a++) cells[b * n + a] = EDGE;
    }
  }
  return (x, y) => {
    const c = Math.floor((x - x0) / CELL), r = Math.floor((y - y0) / CELL), k = r * n + c;
    if (c < 0 || r < 0 || c >= n || r >= n || cells[k] === EDGE) return looked(x, y, halfM);
    return (cells[k] ||= looked(x0 + (c + 0.5) * CELL, y0 + (r + 0.5) * CELL, 0) ? IN : OUT) === IN;
  };
}

/** A place some way to the right of the middle of each step along an edge. */
const beside = (e: number[], offM: number) => Array.from({ length: e.length / 2 - 1 }, (_, i): [number, number] => {
  const [x, y, u, v] = e.slice(2 * i, 2 * i + 4), l = Math.hypot(u - x, v - y) || 1;
  return [(x + u) / 2 + ((v - y) / l) * offM, (y + v) / 2 - ((u - x) / l) * offM];
});

/** Whether a platform lies to the right of its edge, 1, or to the left, -1: most of the way, for near a corner or in a narrow place one step can say either. */
export function sideOf(e: number[], outline: number[]): 1 | -1 {
  const on = (offM: number) => beside(e, offM).filter(([x, y]) => inside(x, y, outline)).length;
  return on(0.3) >= on(-0.3) ? 1 : -1;
}

/** The parts of an edge, as [first, last] point, beside which there is platform for at least so far. */
export function roomFor(e: number[], right: number, wideM: number, outlines: number[][]): [number, number][] {
  const parts: [number, number][] = [];
  beside(e, right * wideM).forEach(([x, y], i) => {
    if (!outlines.some((o) => inside(x, y, o))) return;
    if (parts.at(-1)?.[1] === i) parts.at(-1)![1] = i + 1; else parts.push([i, i + 1]);
  });
  return parts;
}

/** Surfaces of triangles, with a texture by how far along and across they are. */
class Patchwork {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  add(corners: THREE.Vector3[], uv: [number, number][], normal: THREE.Vector3): void {
    corners.forEach((c, i) => { this.pos.push(c.x, c.y, c.z); this.nor.push(normal.x, normal.y, normal.z); this.uv.push(...uv[i]); });
  }
  get empty(): boolean { return !this.pos.length; }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

/** East, north and height about the centre, and where that is along the line and beside it. */
interface Corner { x: number; y: number; z: number; s: number; off: number }

/** `all` are the platforms there, itself among them: two can be halves of one. */
export function platformParts(p: Platform, all: Platform[], line: Alignment, rebuilt: boolean, centre: Place): Part[] {
  const [top, wall] = slab(p, line, rebuilt, centre), edge = new Ribbon(centre), country = !rebuilt;
  const [topIn, topOut] = row(country, ...TOP), [faceTop, faceFoot] = row(country, ...FACE), [stripIn, stripOut] = row(country, ...STRIP);
  for (const { points: e, z } of p.edges) {
    const right = sideOf(e, p.outline);
    /** Sections are drawn left to right. */
    const lay = (section: Section, v: number[], [from, to] = [0, z.length - 1]) => {
      const along: Along = { v: right > 0 ? v : [...v].reverse(), tileM: EDGE_M, from: line.locate(e[2 * from], e[2 * from + 1]).s % EDGE_M };
      edge.lay(e.slice(2 * from, 2 * to + 2), z.slice(from, to + 1), right > 0 ? section : section.map(([x, y]): [number, number] => [-x, y]).reverse(), { along });
    };
    lay([[-OUT_M, 0.03 - THICK_M], [-OUT_M, 0.03]], [faceFoot, faceTop]);
    lay([[-OUT_M, 0.03], [COPING_M, 0.03]], [topOut, topIn]);
    for (const on of roomFor(e, right, STRIP_M[1] + 0.1, all.map((q) => q.outline))) lay([[STRIP_M[0], 0.025], [STRIP_M[1], 0.025]], [stripOut, stripIn], on);
  }
  const strips = edge.geometry();
  return [
    ...(top.empty ? [] : [{ surface: rebuilt ? "paving" as const : "cement" as const, geometry: top.geometry() }]),
    ...(wall.empty ? [] : [{ surface: "edge" as const, geometry: wall.geometry() }]),
    ...(strips.getAttribute("position").count ? [{ surface: "edge" as const, geometry: strips }] : []),
  ];
}

/** An outline without the fins where it goes out and back on one line, no wider than this (m): they have no inside. */
const FIN_M = 0.15;
function unfinned(ring: Corner[]): Corner[] {
  const isFin = (b: Corner, i: number, all: Corner[]) => {
    const a = all.at(i - 1)!, c = all[(i + 1) % all.length], [ux, uy, vx, vy] = [a.x - b.x, a.y - b.y, c.x - b.x, c.y - b.y], far = Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy));
    return ux * vx + uy * vy >= 0 && Math.abs(ux * vy - uy * vx) < FIN_M * far;
  };
  for (let tip = ring.findIndex(isFin); tip >= 0 && ring.length > 2; tip = ring.findIndex(isFin)) ring = ring.filter((_, i) => i !== tip);
  return ring;
}

/** Its top and its walls, in slices along the track, each corner at its own height, so that they keep to the grade. */
function slab(p: Platform, line: Alignment, rebuilt: boolean, centre: Place): [Patchwork, Patchwork] {
  const top = new Patchwork(), wall = new Patchwork(), [tileS, tileO] = rebuilt ? PAVING_M : CEMENT_M, up = new THREE.Vector3(0, 1, 0), [high, low] = row(!rebuilt, ...WALL);
  let index = line.locate(p.outline[0], p.outline[1]).index;
  const corners = p.z.map((z, i): Corner => {
    const at = line.locate(p.outline[2 * i], p.outline[2 * i + 1], index, 12);
    index = at.index;
    return { x: p.outline[2 * i] - centre.x, y: p.outline[2 * i + 1] - centre.y, z: z - centre.z, s: at.s, off: at.off };
  });
  /** The parts of a polygon on one side of a distance along the line: of one that goes round the ends of tracks there can be several. */
  const cut = (poly: Corner[], at: number, side: number): Corner[][] => {
    const inside = (c: Corner) => (c.s - at) * side >= 0, ins: Corner[][] = [];
    const over = (a: Corner, b: Corner): Corner => { const t = (at - a.s) / (b.s - a.s), mix = (k: keyof Corner) => a[k] + t * (b[k] - a[k]); return { x: mix("x"), y: mix("y"), z: mix("z"), s: at, off: mix("off") }; };
    const first = poly.findIndex((c, i) => inside(c) && !inside(poly.at(i - 1)!));
    if (first < 0) return inside(poly[0]) ? [poly] : [];
    for (let k = 0; k < poly.length; k++) {
      const i = (first + k) % poly.length, a = poly.at(i - 1)!, b = poly[i];
      if (inside(b)) { if (inside(a)) ins.at(-1)!.push(b); else ins.push([over(a, b), b]); } else if (inside(a)) ins.at(-1)!.push(over(a, b));
    }
    // Along the cut it is platform from the first of its ends to the second, and from the third to the fourth.
    const ends = ins.flatMap((c, i) => [{ i, off: c[0].off, goesIn: true }, { i, off: c.at(-1)!.off, goesIn: false }]).sort((p, q) => p.off - q.off), whole: Corner[][] = [], used = new Set<number>();
    for (let i = 0; i < ins.length; i++) {
      const ring: Corner[] = [];
      for (let on = i; !used.has(on);) { used.add(on); ring.push(...ins[on]); const k = ends.findIndex((e) => e.i === on && !e.goesIn); on = ends[k ^ 1].i; }
      if (ring.length) whole.push(ring);
    }
    return whole;
  };
  const at = (c: Corner, down = 0) => new THREE.Vector3(c.x, c.z - down, -c.y), all = corners.map((c) => c.s), end = Math.max(...all) + 0.01;
  // Which way round the outline goes says which side of a wall is out.
  const round = Math.sign(corners.reduce((sum, b, i) => { const a = corners.at(i - 1)!; return sum + a.x * b.y - b.x * a.y; }, 0)) || 1;
  for (let s = Math.min(...all); s < end; s += SLICE_M) for (const part of cut(corners, s, 1).flatMap((p) => cut(p, s + SLICE_M, -1)).map(unfinned)) {
    if (part.length < 3) continue;
    for (const face of THREE.ShapeUtils.triangulateShape(part.map((c) => new THREE.Vector2(c.x, c.y)), [])) {
      const three = face.map((k) => part[k]), [a, b, c] = three;
      if ((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y) < 0) three.reverse();
      top.add(three.map((c) => at(c)), three.map((c): [number, number] => [c.s / tileS, c.off / tileO]), up);
    }
    part.forEach((b, i) => {
      const a = part.at(i - 1)!, l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l < 0.01 || [s, s + SLICE_M].some((v) => Math.abs(a.s - v) < 1e-6 && Math.abs(b.s - v) < 1e-6)) return;
      const out = new THREE.Vector3(((b.y - a.y) / l) * round, 0, ((b.x - a.x) / l) * round), ends = round > 0 ? [a, b] : [b, a], by = Math.abs(b.s - a.s) > Math.abs(b.off - a.off) ? "s" as const : "off" as const;
      // Deeper than the picture goes, on a slope, its lower half goes on.
      for (const [from, to, v0, v1] of [[0, WALL_M, high, low], [WALL_M, 2 * WALL_M, (high + low) / 2, low], [2 * WALL_M, DEPTH_M, (high + low) / 2, low]]) {
        const quad = [at(ends[0], to), at(ends[1], to), at(ends[1], from), at(ends[0], from)], uv = ([[0, v1], [1, v1], [1, v0], [0, v0]] as const).map(([k, v]): [number, number] => [ends[k][by] / EDGE_M, v]);
        for (const t of [[0, 1, 2], [0, 2, 3]]) wall.add(t.map((k) => quad[k]), t.map((k) => uv[k]), out);
      }
    });
  }
  return [top, wall];
}
