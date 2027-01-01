// LOOKS — how the menu holds its camera about a train: round a place on it, as one walks round
// a thing, and not by compass or map; and which of the places one could stand at shows it
// best, by what is in the way there. Pure arithmetic, like src/route/camera-views.ts.

import { aimed, eased, mix, NOTHING, RAD, smooth, turn } from "../route/camera-views.ts";

import type { Alignment } from "../route/alignment.ts";
import type { Point, Pose, Sighting } from "../route/camera-views.ts";
import type { BySide } from "../unit-models/doors.ts";

export interface Look {
  /** What is looked at: metres behind the train's nose, and over the rail. */
  behind: number;
  up: number;
  /** From where: degrees clockwise from straight ahead of the train, degrees over the level, and metres away. */
  round: number;
  high: number;
  away: number;
  /** What has to have room there (m), where the look does not hold the whole train. */
  wide: number;
  tall: number;
  /** 1 has what is looked at in the middle of what the words leave free of the window, 0 in the middle of the window. */
  beside: number;
  /** 1 holds the train from end to end there, 0 only what is looked at. */
  whole: number;
}

/** A train where it stands: its line, where on that its nose is, and its length (m). */
export interface Stood { line: Pick<Alignment, "at">; s: number; trainM: number }

/** The window: how much wider than high it is, and what of it is free of words, in shares from its left and top. */
export interface Frame { aspect: number; free: [left: number, top: number, right: number, bottom: number] }

/** Where one stands who walks round a train: degrees from straight ahead of it, degrees up, and metres away. */
export interface Stroll { round: number; high: number; away: number }
/** A step of it: so many metres along the way round, so many degrees up, and so many times as far away; or in the cab, degrees to the left and up. */
export interface Step { along?: number; lift?: number; nearer?: number; turn?: number }
/** So near its ends what is looked at comes (m); how high, how near and how far one can go. */
const ENDS_M = 3, STROLL = { high: [0.5, 62], away: [4.8, 60] } as const;
const onAxis = (trainM: number) => trainM / 2 - Math.min(ENDS_M, trainM / 4);
/** What one looks at goes along the train as one goes round it, from its nose to its tail. */
export const strollLook = ({ round, high, away }: Stroll, trainM: number): Look => ({ behind: trainM / 2 - onAxis(trainM) * Math.cos(round * RAD), up: 2, round, high, away, wide: 0.9 * away, tall: 0.6 * away, beside: 1, whole: 0 });
export function strolled({ round, high, away }: Stroll, trainM: number, { along = 0, lift = 0, nearer = 1 }: Step): Stroll {
  const between = (v: number, [least, most]: readonly [number, number]) => Math.min(most, Math.max(least, v));
  return { round: round + along / RAD / Math.hypot(onAxis(trainM) * Math.sin(round * RAD), away), high: between(high + lift, STROLL.high), away: between(away * nearer, STROLL.away) };
}

/** Beside the menu's words, and by each of them: what is looked at, or none for who walks round the train; and from where, first as one would if nothing were in the way. */
export type LookName = "drive" | "watch" | "depot" | "cab-rides" | "walk";
interface Places { at?: Pick<Look, "behind" | "up">; round: number[]; high: number[]; away: number[] }
const BIG = { wide: 9, tall: 7, beside: 1, whole: 1 }, PLACES: Record<LookName, Places> = {
  drive: { at: { behind: 3, up: 2 }, round: [25, 30, 21], high: [3, 9, 15], away: [16, 12, 21] },
  watch: { at: { behind: 16, up: 2 }, round: [30, 22, 40, 150, 160, 60, 90], high: [30, 22, 44, 60, 12, 5], away: [56, 44, 26] },
  depot: { at: { behind: 0.5, up: 2.1 }, round: [18, 23, 29], high: [1, 7, 14], away: [11.5, 14.5] },
  walk: { round: [33, 24, 45, 60], high: [5, 10, 17], away: [21, 16, 12] },
  "cab-rides": { at: { behind: 0, up: 2.5 }, round: [11, 7, 16, 22], high: [11, 16, 6, 2], away: [30, 24, 38] },
};
/** From nearer than this one sees no more than a piece of its side (m). */
const PIECE_M = 9;
/** The same place, and those about it that will do where something hides the train from it, the likest first. */
export function yielding(it: Stroll, trainM: number): { to: Stroll; cost: number }[] {
  const all = [0, 14, -14, 32, -30].flatMap((lift) => [1, 0.7, 0.45, 0.28].flatMap((nearer) => [0, 4, -4].map((along) => {
    const to = strolled(it, trainM, { along, lift, nearer });
    return { to, cost: Math.abs(lift) / 90 + 1 - nearer + Math.abs(along) / 60 + (nearer < 1 ? 0.5 * Math.max(0, 1 - to.away / PIECE_M) : 0) };
  })));
  return all.sort((a, b) => a.cost - b.cost);
}

export const LOOKS = Object.keys(PLACES) as LookName[];
/** What it costs to stand on the other side, or at the last of the places of a kind and not at the first. */
const OTHER_SIDE = 0.03, LAST = { round: 0.16, high: 0.22, away: 0.16 };

export interface Place { look: Look; cost: number }
/** All places of a look at a train so long, those first where one would rather stand. */
export function placesOf(name: LookName, trainM: number): Place[] {
  const { at, ...others } = PLACES[name], share = (i: number, of: number[]) => i / (of.length - 1);
  return others.round.flatMap((round, i) => others.high.flatMap((high, j) => others.away.flatMap((away, k) => [1, -1].map((side) => ({
    look: at ? { ...at, ...BIG, round: side * round, high, away } : strollLook({ round: side * round, high, away }, trainM),
    cost: (side < 0 ? OTHER_SIDE : 0) + share(i, others.round) * LAST.round + share(j, others.high) * LAST.high + share(k, others.away) * LAST.away,
  }))))).sort((a, b) => a.cost - b.cost);
}

/** At the side window of the cab. That is on a line beside the track where a platform has nothing standing yet. */
const WINDOW_M = 3, atWindow = (side: 1 | -1): Look => ({ behind: 2.6, up: 2.7, round: side * 60, high: 1, away: WINDOW_M, wide: 5.2, tall: 3.2, beside: 0, whole: 0 });
export const sideOf = ({ round }: Look): 1 | -1 => (turn(0, round * RAD) < 0 ? -1 : 1);
/** The ways to that line and then along the train to the window: `along` is how much of the way ahead or behind is left where one comes to it. */
export interface WayIn { side: 1 | -1; along: number }
export const WAYS_IN = [0.55, 0.4, 0.75];
/** Where on the way it is dark: from the window one steps in, so much nearer. */
export const DARK_BY = 1.25;
const STEPS_IN = 0.68;
/** Who goes round before a train stays so far ahead of it; and so far before and after a corner one turns (m). */
const BEFORE_M = 6, TURNS_M = 3;

/** Metres ahead of the nose by the track, which can lie in a curve, to its right and over the rail. */
interface Spot { x: number; y: number; z: number }
function spotOf(train: Stood, look: Look): Spot {
  const eye = eyeOf(train, look), { line, s } = train;
  let x = Math.cos(look.round * RAD) * look.away - look.behind, y = 0, z = 0;
  // Along the track to where it is straight beside one: so near to it a few steps find that.
  for (let i = 0; i < 8; i++) {
    const p = line.at(s + x), [dx, dy] = [eye.x - p.x, eye.y - p.y], [cos, sin] = [Math.cos(p.heading), Math.sin(p.heading)];
    x += dx * cos + dy * sin; y = dx * sin - dy * cos; z = eye.z - p.z;
  }
  return { x, y, z };
}

/** The corners of a way: before the nose, or behind the tail, one goes over to the other side. */
function cornersOf(from: Spot, end: Spot, { side, along }: WayIn, trainM: number): Spot[] {
  const beside = (x: number, y = end.y) => ({ ...end, x, y }), x = end.x + (from.x - end.x) * along, isBehind = from.x < -trainM;
  if (from.y * side >= 0 || isBehind) return [from, ...(from.x < 0 && from.y * side < end.y * side ? [beside(from.x)] : []), beside(x), end];
  return [from, ...(from.x < BEFORE_M ? [beside(BEFORE_M, -end.y)] : []), beside(Math.max(BEFORE_M, x)), end];
}
/** The place `m` along a line of corners, which are rounded: the middle of the line about there. */
function placeOn(corners: Spot[], m: number): Pick<Spot, "x" | "y"> {
  const far = corners.map((c, i) => (i ? Math.hypot(c.x - corners[i - 1].x, c.y - corners[i - 1].y) : 0)), whole = far.reduce((a, b) => a + b), half = Math.max(1e-3, Math.min(TURNS_M, m, whole - m));
  let x = 0, y = 0, sum = 0;
  for (let i = 1, at = 0; i < corners.length; at += far[i++]) {
    const [from, to] = [Math.max(m - half, at), Math.min(m + half, at + far[i])];
    if (to <= from) continue;
    const f = ((from + to) / 2 - at) / far[i];
    x += mix(corners[i - 1].x, corners[i].x, f) * (to - from); y += mix(corners[i - 1].y, corners[i].y, f) * (to - from); sum += to - from;
  }
  return sum ? { x: x / sum, y: y / sum } : m > 0 ? corners.at(-1)! : corners[0];
}

/** Where one is on such a way, 1 at the window: the nearer to it the slower. */
export function onWayIn(train: Stood, from: Look, way: WayIn, f: number): Look {
  const { line, s } = train, window = atWindow(way.side), [start, end] = [from, window].map((look) => spotOf(train, look)), corners = cornersOf(start, end, way, train.trainM), whole = corners.reduce((sum, c, i) => sum + (i ? Math.hypot(c.x - corners[i - 1].x, c.y - corners[i - 1].y) : 0), 0), g = Math.min(1, f);
  const left = (whole + WINDOW_M) * (WINDOW_M / (whole + WINDOW_M)) ** g - WINDOW_M, gone = whole ? 1 - left / whole : 1, down = eased(gone / (1 - way.along));
  const at = placeOn(corners, whole - left), by = between(from, window, g), behind = mix(from.behind, window.behind, gone), on = line.at(s + at.x), p = line.at(s - behind, 8);
  const [x, y, z] = [on.x + Math.sin(on.heading) * at.y - p.x, on.y - Math.cos(on.heading) * at.y - p.y, on.z + mix(start.z, end.z, down) - p.z - by.up], away = Math.hypot(x, y, z);
  return { ...by, behind, round: -turn(p.heading, Math.atan2(y, x)) / RAD, high: Math.asin(z / away) / RAD, away: away * STEPS_IN ** ((Math.max(1, f) - 1) / (DARK_BY - 1)) };
}
/** How dark it is there, 0 to 1. */
export const darkAt = (f: number): number => smooth((f - 1) / (DARK_BY - 1));

/** What a way may cost more than one on the other side of the train before one goes there: little where neither is better, and where only the first has a platform as much as if half of it were hidden. */
const ROUND = 0.12, NO_PLATFORM = 0.5;
/** The side to go on by itself: that of the platform, or if there is none or one on either side the `own`, on which one is. */
export const sideBy = (own: 1 | -1, { right, left }: BySide): { side: 1 | -1; most: number } => (right === left ? { side: own, most: ROUND } : { side: right ? 1 : -1, most: NO_PLATFORM });

/** From one look to another, by the short way round, which can be gone sooner or later than the rest of it. */
export function between(a: Look, b: Look, f: number, round = f): Look {
  const by = (key: keyof Look) => mix(a[key], b[key], f), evenly = (key: "away" | "wide" | "tall") => a[key] * (b[key] / a[key]) ** f;
  return {
    behind: by("behind"), up: by("up"), high: by("high"), beside: by("beside"), whole: by("whole"), away: evenly("away"), wide: evenly("wide"), tall: evenly("tall"),
    round: a.round + (turn(a.round * RAD, b.round * RAD) / RAD) * round,
  };
}

/** A lens by half of what it sees up and down, as a tangent: the longest and the widest there may be, and half of the most it may see to the sides. */
const LEAST_UP = 0.11, MOST_UP = 0.7, MOST_ASIDE = 1.25;
/** A train is told by so many points along it, as high as these over the rail and so far to either side (m), and has a little air round it. */
const ALONG = 8, HEIGHTS = [0.2, 4.4], HALF_WIDE = 1.5, AIR = 0.92;

/** Where a camera sees a place: how far off straight ahead, and how far right and up of the middle, as tangents. */
function seenAt({ x, y, z, yaw, pitch }: Pose, at: Point): { deep: number; right: number; up: number } {
  const [dx, dy, dz] = [at.x - x, at.y - y, at.z - z], ahead = dx * Math.cos(yaw) + dy * Math.sin(yaw), deep = ahead * Math.cos(pitch) + dz * Math.sin(pitch);
  return { deep, right: (dx * Math.sin(yaw) - dy * Math.cos(yaw)) / deep, up: (dz * Math.cos(pitch) - ahead * Math.sin(pitch)) / deep };
}
/** The edges of the train from its nose to its tail. */
const pointsOf = ({ line, s, trainM }: Stood): Point[] => Array.from({ length: ALONG + 1 }, (_, i) => line.at(s - (i / ALONG) * trainM))
  .flatMap(({ x, y, z, heading }) => HEIGHTS.flatMap((up) => [-HALF_WIDE, HALF_WIDE].map((off) => ({ x: x + Math.sin(heading) * off, y: y - Math.cos(heading) * off, z: z + up }))));
const lens = (half: number) => (2 * Math.atan(half)) / RAD;

/** Where one looks from. */
function eyeOf({ line, s }: Stood, { behind, up, round, high, away }: Look): Point {
  const p = line.at(s - behind, 8), way = p.heading - round * RAD, flat = Math.cos(high * RAD) * away;
  return { x: p.x + Math.cos(way) * flat, y: p.y + Math.sin(way) * flat, z: p.z + up + Math.sin(high * RAD) * away };
}

/** The camera of a look at a train. */
export function poseOf(train: Stood, look: Look, frame: Frame): Pose {
  const { line, s } = train, { behind, up, away, wide, tall, beside, whole } = look, { aspect, free: [left, top, right, bottom] } = frame, p = line.at(s - behind, 8);
  const eye = eyeOf(train, look), near = Math.min(MOST_UP, MOST_ASIDE / aspect, Math.max(tall / mix(1, bottom - top, beside), wide / mix(1, right - left, beside) / aspect) / 2 / away);
  // Where in the picture it is to be, as tangents, and how the camera has to be turned to have it there.
  const x = (left + right - 1) * beside * near * aspect, y = (1 - top - bottom) * beside * near, one = aimed(eye, { x: p.x, y: p.y, z: p.z + up }, lens(near));
  one.pitch = Math.asin(Math.max(-1, Math.min(1, (Math.hypot(1, x, y) * Math.sin(one.pitch)) / Math.hypot(1, y)))) - Math.atan(y);
  one.yaw += Math.atan2(x, Math.cos(one.pitch) - y * Math.sin(one.pitch));
  if (!whole) return one;
  const all = holding(one, pointsOf(train), frame);
  return { ...one, yaw: one.yaw + turn(one.yaw, all.yaw) * whole, pitch: mix(one.pitch, all.pitch, whole), fov: mix(one.fov, all.fov, whole) };
}

/** The same camera, turned and with a lens so that it has a train in the middle of what is free, and as large as it can be there. */
function holding(pose: Pose, points: Point[], { aspect, free: [left, top, right, bottom] }: Frame): Pose {
  const size = [(right - left) * aspect * 2 * AIR, (bottom - top) * 2 * AIR], held = { ...pose };
  // Turning a camera moves what is far from its middle by more: a few turns settle it.
  for (let again = 0; again < 6; again++) {
    const seen = points.map((at) => seenAt(held, at)).filter(({ deep }) => deep > 1), x = seen.map((at) => at.right), y = seen.map((at) => at.up), [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    const half = Math.max(LEAST_UP, Math.min(MOST_UP, MOST_ASIDE / aspect, Math.max((x1 - x0) / size[0], (y1 - y0) / size[1]))), over = x1 - x0 - size[0] * half;
    // One that is too long for it has its nose in the picture.
    const middle = (x0 + x1) / 2 + (over > 0 ? (Math.sign(x[0] - (x0 + x1) / 2) * over) / 2 : 0);
    held.yaw += Math.atan((left + right - 1) * half * aspect) - Math.atan(middle);
    held.pitch -= Math.atan((1 - top - bottom) * half) - Math.atan((y0 + y1) / 2);
    held.fov = lens(half);
  }
  return held;
}

/** How much of a train's length is in what is free of words, from its nose on. */
export function lengthIn(train: Stood, pose: Pose, { aspect, free: [left, top, right, bottom] }: Frame): number {
  const half = Math.tan((pose.fov * RAD) / 2), inside = pointsOf(train).map((at) => { const { deep, right: x, up: y } = seenAt(pose, at), u = 0.5 + x / half / aspect / 2, v = 0.5 - y / half / 2; return deep > 0 && u > left && u < right && v > top && v < bottom; });
  return inside.filter(Boolean).length / inside.length;
}

/** What is lower than this over the rail is ground, or platform (m). */
const FLOOR_M = 1.3;
/** What is nearer than this (m) counts so much wherever in the picture it is. */
const CLOSE_M = 4, CLOSE = 0.6;
/** Where the train has to fill so much of what is free, and what the parts of what is wrong with a picture cost. */
const FILLS = 0.16, COSTS = { hidden: 2, before: 1.1, small: 0.5, aside: 0.5 };

export interface Seen {
  /** How much of the train, as far as it is in the picture, is behind something; more by what is in the middle of what is free. */
  hidden: number;
  /** How much stands before the train, whether it hides it or not. */
  before: number;
  /** How much of what is free the train fills. */
  fills: number;
  /** How far what is seen of it lies from the middle of that, 1 at its edge. */
  aside: number;
}
/** What a sighting from a pose is worth, where the rail is at height `rail`. */
export function seenIn({ columns, rows, far }: Sighting, { z, pitch, fov, far: away }: Pose, { free: [left, top, right, bottom] }: Frame, rail: number): Seen {
  const half = Math.tan((fov * RAD) / 2), middle = [(left + right) / 2, 1 - (top + bottom) / 2], size = [(right - left) / 2, (bottom - top) / 2];
  let train = 0, hidden = 0, before = 0, all = 0, inside = 0, filled = 0, x = 0, y = 0;
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < columns; c++, i += 2) {
    const u = (c + 0.5) / columns, v = (r + 0.5) / rows, d2 = ((u - middle[0]) / size[0]) ** 2 + ((v - middle[1]) / size[1]) ** 2, weight = Math.max(0.12, 1 - d2 / 1.6);
    const world = far[i], own = far[i + 1], free = u > left && u < right && 1 - v > top && 1 - v < bottom, isHidden = own !== NOTHING && world < own;
    const over = z - rail + (world / 10) * (Math.sin(pitch) + (2 * v - 1) * half * Math.cos(pitch));
    all += weight;
    if (own !== NOTHING) train += weight;
    if (isHidden) hidden += weight;
    if (world < own && world < away * 10 * 0.8 && over > FLOOR_M) before += world < CLOSE_M * 10 ? Math.max(weight, CLOSE) : weight;
    if (free) inside++;
    if (free && own !== NOTHING && !isHidden) { filled++; x += (u - middle[0]) / size[0]; y += (v - middle[1]) / size[1]; }
  }
  return { hidden: train ? hidden / train : 1, before: before / all, fills: filled / inside, aside: filled ? Math.hypot(x, y) / filled : 1 };
}
/** What is in the way costs. */
export const wayCost = ({ hidden, before }: Seen): number => COSTS.hidden * hidden + COSTS.before * before;
export const costOf = (seen: Seen): number => wayCost(seen) + COSTS.small * Math.max(0, 1 - seen.fills / FILLS) + COSTS.aside * seen.aside;
