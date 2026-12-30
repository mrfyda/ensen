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

/** An outline with fewer corners that has the same places `inside` it, for those up to so far from a place to each side. */
export function nearPart(p: number[], at: { x: number; y: number }, reachM: number): number[] {
  // Of corners in a row that all lie past the same side, only the ends tell how often the way between them is crossed.
  for (const [k, v] of [at.x, at.y].entries()) {
    const n = p.length / 2, past = Array.from({ length: n }, (_, i) => (p[2 * i + k] > v + reachM ? 1 : p[2 * i + k] < v - reachM ? -1 : 0));
    p = p.filter((_, i) => { const c = i >> 1; return !past[c] || past[(c + 1) % n] !== past[c] || past[(c + n - 1) % n] !== past[c]; });
  }
  return p;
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

/** Its top and its walls, in slices along the track, each corner at its own height, so that they keep to the grade. */
function slab(p: Platform, line: Alignment, rebuilt: boolean, centre: Place): [Patchwork, Patchwork] {
  const top = new Patchwork(), wall = new Patchwork(), [tileS, tileO] = rebuilt ? PAVING_M : CEMENT_M, up = new THREE.Vector3(0, 1, 0), [high, low] = row(!rebuilt, ...WALL);
  let index = line.locate(p.outline[0], p.outline[1]).index;
  const corners = p.z.map((z, i): Corner => {
    const at = line.locate(p.outline[2 * i], p.outline[2 * i + 1], index, 12);
    index = at.index;
    return { x: p.outline[2 * i] - centre.x, y: p.outline[2 * i + 1] - centre.y, z: z - centre.z, s: at.s, off: at.off };
  });
  /** The part of a polygon on one side of a distance along the line. */
  const cut = (poly: Corner[], at: number, side: number) => poly.flatMap((b, i) => {
    const a = poly.at(i - 1)!, inA = (a.s - at) * side >= 0, inB = (b.s - at) * side >= 0, t = (at - a.s) / (b.s - a.s), mix = (k: keyof Corner) => a[k] + t * (b[k] - a[k]);
    const edge: Corner = { x: mix("x"), y: mix("y"), z: mix("z"), s: at, off: mix("off") };
    return inA === inB ? (inB ? [b] : []) : inB ? [edge, b] : [edge];
  });
  const at = (c: Corner, down = 0) => new THREE.Vector3(c.x, c.z - down, -c.y), all = corners.map((c) => c.s), end = Math.max(...all) + 0.01;
  // Which way round the outline goes says which side of a wall is out.
  const round = Math.sign(corners.reduce((sum, b, i) => { const a = corners.at(i - 1)!; return sum + a.x * b.y - b.x * a.y; }, 0)) || 1;
  for (let s = Math.min(...all); s < end; s += SLICE_M) {
    const part = cut(cut(corners, s, 1), s + SLICE_M, -1);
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
