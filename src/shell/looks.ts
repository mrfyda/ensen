// LOOKS — how the menu holds its camera about a train: round a place on it, as one walks round
// a thing, and not by compass or map; and which of the places one could stand at shows it
// best, by what is in the way there. Pure arithmetic, like src/route/camera-views.ts.

import { aimed, eased, mix, NOTHING, RAD, turn } from "../route/camera-views.ts";

import type { Alignment } from "../route/alignment.ts";
import type { Point, Pose, Sighting } from "../route/camera-views.ts";

export interface Look {
  /** What is looked at: metres behind the train's nose, and over the rail. */
  behind: number;
  up: number;
  /** From where: degrees clockwise from straight ahead of the train, degrees over the level, and metres away. */
  round: number;
  high: number;
  away: number;
  /** What has to have room there, in what the words leave free of the window (m). */
  wide: number;
  tall: number;
  /** 1 has it in the middle of what is free, 0 in the middle of the window. */
  beside: number;
}

/** The window: how much wider than high it is, and what of it is free of words, in shares from its left and top. */
export interface Frame { aspect: number; free: [left: number, top: number, right: number, bottom: number] }
export const WHOLE: Frame = { aspect: 16 / 9, free: [0, 0, 1, 1] };

/** Beside the menu's words, and by each of them: where one would stand if nothing were in the way, and where else. */
export type LookName = "drive" | "watch" | "depot" | "cab-rides";
interface Places { first: Look; round: number[]; high: number[]; away: number[] }
const PLACES: Record<LookName, Places> = {
  drive: { first: { behind: 3, up: 2, round: 24, high: 3, away: 15, wide: 9, tall: 7.2, beside: 1 }, round: [24, 32, 17, 42, 55], high: [3, 9, 15], away: [15, 11.5, 20] },
  watch: { first: { behind: 16, up: 2, round: 36, high: 32, away: 56, wide: 32, tall: 22, beside: 1 }, round: [36, 146, 22, 158, 62, 118, 90], high: [32, 22, 46, 62, 12, 5], away: [56, 42, 26] },
  depot: { first: { behind: 0.5, up: 2.1, round: 18, high: 1, away: 11.5, wide: 5.6, tall: 5.4, beside: 1 }, round: [18, 24, 31], high: [1, 7, 14], away: [11.5, 14.5] },
  "cab-rides": { first: { behind: 3, up: 2.7, round: 160, high: 6, away: 17, wide: 9, tall: 6.5, beside: 1 }, round: [160, 167, 152, 141, 128], high: [6, 11, 17], away: [17, 13, 23] },
};
export const LOOKS = Object.keys(PLACES) as LookName[];
/** What it costs to stand on the other side, or at the last of the places of a kind and not at the first. */
const OTHER_SIDE = 0.03, LAST = { round: 0.16, high: 0.22, away: 0.16 };

export interface Place { look: Look; cost: number }
/** All places of a look, those first where one would rather stand. */
export function placesOf(name: LookName): Place[] {
  const { first, ...others } = PLACES[name], share = (i: number, of: number[]) => i / (of.length - 1);
  return others.round.flatMap((round, i) => others.high.flatMap((high, j) => others.away.flatMap((away, k) => [1, -1].map((side) => ({
    look: { ...first, round: side * round, high, away },
    cost: (side < 0 ? OTHER_SIDE : 0) + share(i, others.round) * LAST.round + share(j, others.high) * LAST.high + share(k, others.away) * LAST.away,
  }))))).sort((a, b) => a.cost - b.cost);
}

/** At the side window of the cab. */
const atWindow = (side: 1 | -1): Look => ({ behind: 2.6, up: 2.7, round: side * 64, high: 1, away: 3.4, wide: 5.2, tall: 3.2, beside: 0 });
export const sideOf = ({ round }: Look): 1 | -1 => (turn(0, round * RAD) < 0 ? -1 : 1);
/** The ways up to the train and then along it to that window: `along` is when it begins to go along it. */
export interface WayIn { side: 1 | -1; along: number }
export const WAYS_IN = [0.3, 0.1, 0.5];
/** Where one is on such a way, 0 to 1. */
export const onWayIn = (from: Look, { side, along }: WayIn, f: number): Look => between(from, atWindow(side), eased(f * 1.3), eased((f - along) / (1 - along)));

/** What the page takes to put up the last picture of one place before the next one is drawn (ms). */
export const SWAP_MS = 40;

/** From one look to another, by the short way round, which can be gone sooner or later than the rest of it. */
export function between(a: Look, b: Look, f: number, round = f): Look {
  const by = (key: keyof Look) => mix(a[key], b[key], f), evenly = (key: "away" | "wide" | "tall") => a[key] * (b[key] / a[key]) ** f;
  return {
    behind: by("behind"), up: by("up"), high: by("high"), beside: by("beside"), away: evenly("away"), wide: evenly("wide"), tall: evenly("tall"),
    round: a.round + (turn(a.round * RAD, b.round * RAD) / RAD) * round,
  };
}

/** The widest a lens may be: half of what it sees up and down, and to the sides, as tangents. */
const MOST_UP = 0.7, MOST_ASIDE = 1.25;

/** The camera of a look at a train whose nose is at `s`. */
export function poseOf(line: Pick<Alignment, "at">, s: number, { behind, up, round, high, away, wide, tall, beside }: Look, { aspect, free: [left, top, right, bottom] }: Frame): Pose {
  const p = line.at(s - behind, 8), way = p.heading - round * RAD, flat = Math.cos(high * RAD) * away, eye = { x: p.x + Math.cos(way) * flat, y: p.y + Math.sin(way) * flat, z: p.z + up + Math.sin(high * RAD) * away };
  const half = Math.min(MOST_UP, MOST_ASIDE / aspect, Math.max(tall / (bottom - top), wide / (right - left) / aspect) / 2 / away);
  // Where in the picture it is to be, as tangents, and how the camera has to be turned to have it there.
  const x = (left + right - 1) * beside * half * aspect, y = (1 - top - bottom) * beside * half, pose = aimed(eye, { x: p.x, y: p.y, z: p.z + up }, (2 * Math.atan(half)) / RAD);
  const pitch = Math.asin(Math.max(-1, Math.min(1, (Math.hypot(1, x, y) * Math.sin(pose.pitch)) / Math.hypot(1, y)))) - Math.atan(y);
  return { ...pose, pitch, yaw: pose.yaw + Math.atan2(x, Math.cos(pitch) - y * Math.sin(pitch)) };
}

/** What is lower than this over the rail is ground, or platform (m). */
const FLOOR_M = 1.3;
/** What is nearer than this (m) counts so much wherever in the picture it is. */
const CLOSE_M = 4, CLOSE = 0.6;
/** Where the train has to fill so much of what is free, and what the parts of what is wrong with a picture cost. */
const FILLS = 0.2, COSTS = { hidden: 2, before: 1.1, small: 0.5 };

export interface Seen {
  /** How much of the train, as far as it is in the picture, is behind something; more by what is in the middle of what is free. */
  hidden: number;
  /** How much stands before the train, whether it hides it or not. */
  before: number;
  /** How much of what is free the train fills. */
  fills: number;
}
/** What a sighting from a pose is worth, where the rail is at height `rail`. */
export function seenIn({ columns, rows, far }: Sighting, { z, pitch, fov, far: away }: Pose, { free: [left, top, right, bottom] }: Frame, rail: number): Seen {
  const half = Math.tan((fov * RAD) / 2), middle = [(left + right) / 2, 1 - (top + bottom) / 2], size = [(right - left) / 2, (bottom - top) / 2];
  let train = 0, hidden = 0, before = 0, all = 0, inside = 0, filled = 0;
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < columns; c++, i += 2) {
    const u = (c + 0.5) / columns, v = (r + 0.5) / rows, d2 = ((u - middle[0]) / size[0]) ** 2 + ((v - middle[1]) / size[1]) ** 2, weight = Math.max(0.12, 1 - d2 / 1.6);
    const world = far[i], own = far[i + 1], free = u > left && u < right && 1 - v > top && 1 - v < bottom, isHidden = own !== NOTHING && world < own;
    const over = z - rail + (world / 10) * (Math.sin(pitch) + (2 * v - 1) * half * Math.cos(pitch));
    all += weight;
    if (own !== NOTHING) train += weight;
    if (isHidden) hidden += weight;
    if (world < own && world < away * 10 * 0.8 && over > FLOOR_M) before += world < CLOSE_M * 10 ? Math.max(weight, CLOSE) : weight;
    if (free) { inside++; if (own !== NOTHING && !isHidden) filled++; }
  }
  return { hidden: train ? hidden / train : 1, before: before / all, fills: filled / inside };
}
/** Whether a place is seen in what is free of words. */
export function holds({ x, y, z, yaw, pitch, fov }: Pose, { aspect, free: [left, top, right, bottom] }: Frame, at: Point): boolean {
  const [dx, dy, dz] = [at.x - x, at.y - y, at.z - z], ahead = dx * Math.cos(yaw) + dy * Math.sin(yaw), deep = 2 * Math.tan((fov * RAD) / 2) * (ahead * Math.cos(pitch) + dz * Math.sin(pitch));
  const u = 0.5 + (dx * Math.sin(yaw) - dy * Math.cos(yaw)) / deep / aspect, v = 0.5 - (dz * Math.cos(pitch) - ahead * Math.sin(pitch)) / deep;
  return deep > 0 && u > left && u < right && v > top && v < bottom;
}
export const costOf = ({ hidden, before, fills }: Seen): number => COSTS.hidden * hidden + COSTS.before * before + COSTS.small * Math.max(0, 1 - fills / FILLS);
