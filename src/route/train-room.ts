// TRAIN ROOM — the room that a train takes up on every track of a plan, for whatever is put beside one.

import type { TrackPlan } from "./alignment.ts";

/** How high a train is over its rails, and a cell of ground in which track is looked up (m). */
export const TRAIN_M = 4.6;
const CELL_M = 10;

/** Tells whether something from one height to another is nearer than so many metres to the middle of a track that has a train at that height. */
export type InRoom = (x: number, y: number, low: number, high: number, nearM: number) => boolean;

export function trainRoom(tracks: { points: number[]; z: number[] }[]): InRoom {
  const cells = new Map<number, [track: number, point: number][]>(), key = (x: number, y: number) => Math.floor(x / CELL_M) * 1e6 + Math.floor(y / CELL_M);
  tracks.forEach(({ points: p, z }, t) => { for (let i = 0; i + 1 < z.length; i++) for (const k of new Set([key(p[2 * i], p[2 * i + 1]), key(p[2 * i + 2], p[2 * i + 3])])) { const list = cells.get(k); if (list) list.push([t, i]); else cells.set(k, [[t, i]]); } });
  return (x, y, low, high, nearM) => [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => cells.get(key(x + a * CELL_M, y + b * CELL_M))?.some(([t, i]) => {
    const { points: p, z } = tracks[t], ax = p[2 * i], ay = p[2 * i + 1], dx = p[2 * i + 2] - ax, dy = p[2 * i + 3] - ay, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), up = z[i] + f * (z[i + 1] - z[i]);
    return up + TRAIN_M > low && up < high && Math.hypot(ax + f * dx - x, ay + f * dy - y) < nearM;
  })));
}

/** The tracks of a plan, our own first. */
export const tracksOf = (plan: Pick<TrackPlan, "railed" | "pathZ" | "tracks">, points: number[]): { points: number[]; z: number[] }[] => [{ points: points.slice(2 * plan.railed[0], 2 * plan.railed[1] + 2), z: plan.pathZ.slice(plan.railed[0], plan.railed[1] + 1) }, ...plan.tracks];
