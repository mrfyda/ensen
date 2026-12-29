// BRIDGE BOOK — which bridge a stretch of track lies on, and what that one is built of (network/bridges.json).

import { unstep } from "../content/packed.ts";
import { BridgeBody } from "./bridge-body.ts";
import { supportsOf } from "./bridges.ts";

import type { NetworkBridges } from "../../schemas/types.js";
import type { Carried } from "./bridge-body.ts";
import type { Below, BridgePlan } from "./bridges.ts";

type Known = NetworkBridges["bridges"][number];
interface Entry { axis: number[]; known: Known | null; box: [number, number, number, number] }

/** From a bridge's middle line to a track on it, at most (m). */
const ON_IT_M = 24;

export class BridgeBook {
  private readonly entries: Entry[];
  constructor(data?: NetworkBridges) {
    this.entries = (data?.bridges ?? []).map((known) => { const x = unstep(known.x), y = unstep(known.y); return entry(Array.from(x).flatMap((v, i) => [v, y[i]]), known); });
  }

  /** The bridges under some tracks, each with all of those it carries. */
  under(tracks: Carried[], below: Below): (BridgePlan & { tracks: Carried[] })[] {
    const on = new Map<Entry, Carried[]>();
    for (const t of tracks) {
      if (t.z.length < 2) continue;
      const mid = 2 * (t.z.length >> 1), found = this.at(t.points[mid], t.points[mid + 1], t.points) ?? entry(t.points, null);
      on.set(found, [...(on.get(found) ?? []), t]);
    }
    return [...on].map(([{ axis, known }, all]) => {
      const body = new BridgeBody(axis, all, ON_IT_M), kind = known?.kind ?? (body.lengthM < 16 ? "slab" : "beams");
      return { body, kind, paint: known?.paint, haunch: known?.haunch, depth: known?.depth, seed: Math.abs(Math.round(axis[0] + axis[1])) % 97, supports: supportsOf(body, kind, known?.high ?? 8, below, known?.spans), tracks: all };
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

const unit = (x: number, y: number) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
function entry(axis: number[], known: Known | null): Entry {
  const box: Entry["box"] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < axis.length; i += 2) { box[0] = Math.min(box[0], axis[i] - ON_IT_M); box[1] = Math.min(box[1], axis[i + 1] - ON_IT_M); box[2] = Math.max(box[2], axis[i] + ON_IT_M); box[3] = Math.max(box[3], axis[i + 1] + ON_IT_M); }
  return { axis, known, box };
}
