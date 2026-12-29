// BRIDGE BOOK — which bridge a stretch of track lies on, and what that one is built of (network/bridges.json).

import { unstep } from "../content/packed.ts";
import { BridgeBody } from "./bridge-body.ts";
import { supportsOf } from "./bridges.ts";
import { ROAD_UP } from "./hung-bridge.ts";

import type { NetworkBridges } from "../../schemas/types.js";
import type { Carried } from "./bridge-body.ts";
import type { Below, BridgePlan } from "./bridges.ts";

type Known = NetworkBridges["bridges"][number];
interface Entry { axis: number[]; known: Known | null; box: [number, number, number, number] }

/** From a bridge's middle line to a track on it, at most (m). */
const ON_IT_M = 24, HUNG_M = 22;

export class BridgeBook {
  private readonly entries: Entry[];
  constructor(data?: NetworkBridges) {
    this.entries = (data?.bridges ?? []).map((known) => { const x = unstep(known.x), y = unstep(known.y); return entry(Array.from(x).flatMap((v, i) => [v, y[i]]), known); });
  }

  /** The bridges under some tracks, each with all of those it carries. */
  under(tracks: Carried[], below: Below, others: Carried[] = []): (BridgePlan & { tracks: Carried[] })[] {
    const on = new Map<Entry, Carried[]>();
    for (const t of tracks) {
      const n = t.z.length;
      if (n < 2) continue;
      // One track can run from one part of a bridge onto the next.
      const found = Array.from({ length: n - 1 }, (_, i) => this.at((t.points[2 * i] + t.points[2 * i + 2]) / 2, (t.points[2 * i + 1] + t.points[2 * i + 3]) / 2, t.points)), none = found.every((e) => !e) ? entry(t.points, null) : null;
      for (let i = 0, j; i < n - 1; i = j) {
        for (j = i + 1; j < n - 1 && found[j] === found[i];) j++;
        const e = found[i] ?? none;
        if (e) on.set(e, [...(on.get(e) ?? []), { points: t.points.slice(2 * i, 2 * j + 2), z: t.z.slice(i, j + 1) }]);
      }
    }
    return [...on].map(([{ axis, known }, all]) => {
      const body = new BridgeBody(axis, all, ON_IT_M), kind = known?.kind ?? (body.lengthM < 16 ? "slab" : "beams"), { paint, arched, haunch, depth, after, before } = known ?? {};
      body.among(others);
      const frames = new Map<number, number[]>();
      return { body, kind, frames, paint, arched, haunch, depth, after, before, seed: Math.abs(Math.round(axis[0] + axis[1])) % 97, supports: supportsOf(body, kind, known?.high ?? 8, below, known?.spans, frames), tracks: all };
    });
  }

  /** Whether a place is on or under a bridge hung from cables. */
  hung(x: number, y: number): boolean { return this.hungRoad(x, y) !== null; }

  /** How high the road of such a bridge lies at a place on it (m above the sea); null anywhere else. */
  hungRoad(x: number, y: number): number | null {
    for (const { axis, known, box } of this.entries) {
      if (!known?.towers || !known.z || x < box[0] || y < box[1] || x > box[2] || y > box[3]) continue;
      const z = unstep(known.z), near = nearestOn(x, y, axis);
      if (near.away < HUNG_M) return z[near.i] + near.f * (z[near.i + 1] - z[near.i]) + ROAD_UP;
    }
    return null;
  }

  /** Those hung from cables whose middle is in a part of the map. */
  hungIn(x: number, y: number, sizeM: number): { body: BridgeBody; towers: [number, number] }[] {
    return this.entries.flatMap(({ axis, known, box }) => {
      const [mx, my] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
      if (!known?.towers || !known.z || mx < x || my < y || mx >= x + sizeM || my >= y + sizeM) return [];
      return [{ body: new BridgeBody(axis, [{ points: axis, z: [...unstep(known.z)] }], 5), towers: known.towers as [number, number] }];
    });
  }

  /** The nearest bridge that runs the same way as a track there. */
  private at(x: number, y: number, along: number[]): Entry | null {
    let best: Entry | null = null, least = ON_IT_M;
    const n = along.length, [dx, dy] = unit(along[n - 2] - along[0], along[n - 1] - along[1]);
    for (const e of this.entries) {
      if (x < e.box[0] || y < e.box[1] || x > e.box[2] || y > e.box[3]) continue;
      for (let i = 0; i + 3 < e.axis.length; i += 2) {
        const [ax, ay, bx, by] = e.axis.slice(i, i + 4), l = Math.hypot(bx - ax, by - ay) || 1, f = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l * l))), d = Math.hypot(ax + f * (bx - ax) - x, ay + f * (by - ay) - y);
        if (d < least && Math.abs((dx * (bx - ax) + dy * (by - ay)) / l) > 0.86) { least = d; best = e; }
      }
    }
    return best;
  }
}

/** The nearest place on a line that is not past its ends: after which point, how far on to the next, and how far away. */
function nearestOn(x: number, y: number, p: number[]): { i: number; f: number; away: number } {
  let best = { i: 0, f: 0, away: Infinity };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], t = ((x - p[i]) * dx + (y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1), f = Math.max(0, Math.min(1, t)), away = Math.hypot(p[i] + f * dx - x, p[i + 1] + f * dy - y);
    if (away < best.away && !(t < 0 && !i) && !(t > 1 && i + 4 >= p.length)) best = { i: i / 2, f, away };
  }
  return best;
}
const unit = (x: number, y: number) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
function entry(axis: number[], known: Known | null): Entry {
  const box: Entry["box"] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < axis.length; i += 2) { box[0] = Math.min(box[0], axis[i] - ON_IT_M); box[1] = Math.min(box[1], axis[i + 1] - ON_IT_M); box[2] = Math.max(box[2], axis[i] + ON_IT_M); box[3] = Math.max(box[3], axis[i + 1] + ON_IT_M); }
  return { axis, known, box };
}
