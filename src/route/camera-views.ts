// CAMERA VIEWS — the five places a train is seen from, and what there is to see from each:
// how a camera is held, what is in its way, and how it is carried from one to the next.
//
// How the views behave is after melb.now's, but for how Above is held. Pure arithmetic, in metres east (x), north (y)
// and up (z) and radians anticlockwise from east, as alignment.ts has it.

import type { Alignment } from "./alignment.ts";
import type { World } from "./world.ts";

export const VIEWS = ["behind", "ahead", "curb", "above", "driver"] as const;
export type ViewName = (typeof VIEWS)[number];
export const CALLED: Record<ViewName, string> = { behind: "Behind", ahead: "Ahead", curb: "Curb", above: "Above", driver: "Driver" };
export const NO_ROOM = "In a tunnel there is no place above the train or beside it, and no light behind it.";

/** The next of the views, or with -1 the one before, that `works`. */
export function viewAfter(now: ViewName, way: 1 | -1, works: (view: ViewName) => boolean): ViewName {
  for (let i = 1, k = VIEWS.indexOf(now); i < VIEWS.length; i++) {
    const next = VIEWS[(k + i * way + i * VIEWS.length) % VIEWS.length];
    if (works(next)) return next;
  }
  return now;
}

export interface Point { x: number; y: number; z: number }
/** A camera: where it is, which way it looks, how wide (degrees, up and down), how far off what it looks at is, and how it leans in a cab that does. */
export interface Pose extends Point { yaw: number; pitch: number; fov: number; far: number; roll?: number }
/** A small picture of how far off everything is that a camera sees, its rows from the foot up. */
export interface Sighting {
  columns: number;
  rows: number;
  /** For each point how far off the world is, and how far off the train: decimetres straight ahead, or NOTHING. */
  far: Uint16Array;
}
export const NOTHING = 65535;
export type Around = Pick<World, "line" | "standing" | "tunnels" | "groundAt" | "tracksAt" | "readyAt">;

export const RAD = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, f: number) => a + (b - a) * f;
export const smooth = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
/** From standing to standing: neither speed nor its change jumps at either end. */
export const eased = (v: number) => { const t = clamp(v, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
/** The short way round from one bearing to another. */
export const turn = (from: number, to: number) => { const d = (to - from) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };

export const aimed = (eye: Point, at: Point, fov: number): Pose => {
  const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z, flat = Math.hypot(dx, dy);
  return { ...eye, yaw: Math.atan2(dy, dx), pitch: Math.atan2(dz, flat), fov, far: Math.max(1, Math.hypot(flat, dz)) };
};
/** What a camera looks at. */
export const lookedAt = ({ x, y, z, yaw, pitch, far }: Pose): Point => ({ x: x + Math.cos(yaw) * Math.cos(pitch) * far, y: y + Math.sin(yaw) * Math.cos(pitch) * far, z: z + Math.sin(pitch) * far });

/** Follows a value without ever jumping or swinging past it. */
export class Spring {
  x: number;
  private v = 0;
  constructor(x: number) { this.x = x; }
  set(x: number): void { this.x = x; this.v = 0; }
  to(goal: number, dt: number, rate: number): number {
    const off = this.x - goal, k = (this.v + rate * off) * dt, fade = Math.exp(-rate * dt);
    this.v = (this.v - rate * k) * fade;
    return (this.x = goal + (off + k) * fade);
  }
}

// ── The line as a camera follows it ─────────────────────────────────────────
/** The mean direction of the line about a place, the middle counting most, so that no kink in it is copied; and how much it bends there. */
export function wayAt(line: Alignment, s: number, halfM: number): { way: number; bend: number } {
  const x = [0, 0], y = [0, 0];
  for (let i = -4; i <= 4; i++) {
    const { heading } = line.at(s + (i * halfM) / 5, 4), w = 1 + Math.cos((Math.PI * i) / 5);
    for (const k of i < 0 ? [0] : i > 0 ? [1] : [0, 1]) { x[k] += w * Math.cos(heading) * (i ? 1 : 0.5); y[k] += w * Math.sin(heading) * (i ? 1 : 0.5); }
  }
  return { way: Math.atan2(y[0] + y[1], x[0] + x[1]), bend: turn(Math.atan2(y[0], x[0]), Math.atan2(y[1], x[1])) };
}

/** A camera that goes along: it looks at a point so far `behind` the nose, and is held from there: along the line, to the right of it and above its rails, or `round` that point. */
export interface Arm { behind: number; along: number; right: number; up: number; round: number }
type Following = Exclude<ViewName, "curb" | "driver">;
/** `up` is from where the view is held of itself in Above. `less`: how much less it is liked than others with as little in the way. */
export type Lane = Pick<Arm, "right" | "up" | "round"> & { less: number };

const lane = (right: number, up: number, less = 0, round = 0): Lane => ({ right, up, round: round * RAD, less });
/** Where each can be held, the best first; the last two behind are for under the roof of a platform. What is in the way decides. */
export const LANES: Record<Following, Lane[]> = {
  behind: [lane(10, 9.5), lane(-10, 9.5), lane(6, 11), lane(-6, 11), lane(0, 13, 0.05), lane(4.6, 3.1, 0.3), lane(-4.6, 3.1, 0.3)],
  ahead: [lane(-6.5, 3.4), lane(-4.5, 3.4), lane(8, 3.4), lane(5.5, 3.4), lane(-6.5, 8.6, 0.05), lane(6.5, 8.6, 0.05), lane(0, 9.5, 0.05)],
  above: [lane(0, 0, 0, 8), lane(0, 0, 0, -8), lane(0, 0, 0.02, 25), lane(0, 0, 0.02, -25), lane(0, 0, 0.05, 50), lane(0, 0, 0.05, -50), lane(0, 30, 0.05, 8)],
};
/** Angle of view, and how far the look is turned towards where the train goes, and up, so that it does not stand in the middle (degrees). */
export const LENS: Record<ViewName, { fov: number; lead: number; tilt: number }> = {
  behind: { fov: 36.87, lead: 0, tilt: 0 }, ahead: { fov: 36.87, lead: 5, tilt: 3 }, curb: { fov: 44, lead: 6, tilt: 4 }, above: { fov: 46, lead: 0, tilt: 0 }, driver: { fov: 58, lead: 0, tilt: 0 },
};
/** Above the rail: what a camera looks at on the train. */
const LOOKED_AT_M = 3;

/** By then a view is held as it will be. */
export const SETTLED_S = 11;
/** How a view is held `seconds` after it was taken: two of them come nearer at first. */
export function armOf(view: Following, trainM: number, { right, up, round }: Omit<Lane, "less">, seconds = Infinity): Arm {
  if (view === "behind") return { behind: Math.min(0.45 * trainM, 16), along: -Math.min(trainM, 36) - 15, right, up, round };
  if (view === "ahead") return { behind: Math.min(0.3 * trainM, 7), along: 27 - 9 * smooth(seconds / 9), right, up, round };
  const far = Math.max(ABOVE_M[0], Math.min(ABOVE_M[1], 1.5 * trainM)) * (1.15 - 0.15 * smooth(seconds / SETTLED_S)), high = (DOWN + lower(trainM)) * RAD;
  return { behind: 0.3 * trainM, along: -far * Math.cos(high), right, up: up + LOOKED_AT_M + far * Math.sin(high), round };
}
/** From above one looks down so much that the horizon is just out of the picture, and the line ahead of the train in it; from so far, for a short train and a long one (degrees, m). */
const DOWN = 25, ABOVE_M = [130, 480];
/** How much lower than the middle of the picture a train is held in Above: a long one fills the lower half by itself (degrees). */
export const lower = (trainM: number): number => 8 * (1 - smooth(trainM / 120));

/** Where that puts the camera and what it looks at, with the train's nose at `s`. */
export function heldAt(line: Alignment, s: number, { behind, along, right, up, round }: Arm): { eye: Point; at: Point; way: number } {
  const { way, bend } = wayAt(line, s - behind + 0.4 * along, Math.abs(along) / 2 + 28), p = line.at(s - behind, 12), sharp = smooth(Math.abs(bend) / (80 * RAD));
  // In a sharp bend further off and higher, and on its outside.
  const out = along * (1 + 0.25 * sharp), off = right * (1 - (right * bend < 0 ? 1 : 0.2) * sharp), h = way + round, high = up + Math.abs(along) * Math.tan(8 * RAD * sharp);
  return { way, at: { x: p.x, y: p.y, z: p.z + LOOKED_AT_M }, eye: { x: p.x + Math.cos(h) * out + Math.sin(h) * off, y: p.y + Math.sin(h) * out - Math.cos(h) * off, z: p.z + high } };
}

/** Looks at a point from a place, a little ahead of it and over it. */
export function framed(view: ViewName, eye: Point, at: Point, way: number, tilt = LENS[view].tilt): Pose {
  const { fov, lead } = LENS[view], pose = aimed(eye, at, fov);
  return { ...pose, yaw: pose.yaw + lead * RAD * Math.sin(turn(pose.yaw, way)), pitch: pose.pitch + tilt * RAD };
}

// ── What is in the way ──────────────────────────────────────────────────────
/** Room a camera wants around it, and has at the least, and over the ground, and how near it is to another track when a train on that would run it over (m). */
const ROOM_M = 1.2, OVER_GROUND_M = 1, ON_TRACK_M = 2.5;
export const TIGHT_M = 0.5;
/** How near a mast is too near for one who stands and looks (m). */
const NEAR_M = 2.8;
/** Over the rail: as high as a camera has to be right over the train. */
const OVER_TRAIN_M = 6;
/** So far before the coupler nothing of the train is before a camera that looks ahead. */
export const WINDSCREEN_M = 0.4;

/** A place, and where along the path that is. */
export interface Spot extends Point { s: number; off: number }

export class Sight {
  private readonly o: Around;
  /** From one point of the path to the next (m). */
  private readonly stepM: number;
  constructor(o: Around) { this.o = o; this.stepM = (o.line.length - o.line.start) / (o.line.points.length / 2 - 1); }

  /** Where along the path a place is, and how far right of it. `near` is about how far along. */
  spot({ x, y, z }: Point, near: number): Spot {
    const { line } = this.o, i = line.indexAt(near), away = Math.hypot(line.points[2 * i] - x, line.points[2 * i + 1] - y), { s, off } = line.locate(x, y, i, 8 + Math.ceil((1.4 * away) / this.stepM));
    return { x, y, z, s, off };
  }

  ground({ s, off }: Spot): number { return this.o.groundAt(clamp(s, 0, this.o.line.length - 1), off); }

  /** The least height at which a camera at a place is in nothing: its own, if it is not. `thin` minds masts too. */
  clearAt(p: Spot, room = ROOM_M, thin = false): number {
    const { standing, tunnels } = this.o, { s, off } = p;
    let z = Math.max(p.z, this.ground(p) + OVER_GROUND_M);
    for (const b of tunnels.bores) {
      if (s < b.from - 1 || s > b.to + 1) continue;
      const a = tunnels.across(b, s);
      if (off > a.left - ROOM_M && off < a.right + ROOM_M && z < a.z + a.roof + 2 && z > a.z - 2) z = a.z + a.roof + 2;
    }
    for (let again = 0; again < 4; again++) {
      let top = -Infinity;
      for (const [a, b] of [[0, 0], [room, 0], [-room, 0], [0, room], [0, -room]]) top = Math.max(top, standing.topAt(p.x + a, p.y + b, z, room - 0.1, thin));
      if (top === -Infinity) break;
      z = top + room;
    }
    return z;
  }

  /** The least height at which a camera at a place is not in our own train, whose nose is at `s`. */
  overTrain(p: Spot, s: number, trainM: number): number {
    if (p.s > s + WINDSCREEN_M || p.s < s - trainM - 1) return p.z;
    return Math.max(p.z, this.o.line.at(p.s).z + OVER_TRAIN_M * (1 - smooth((Math.abs(p.off) - 2.6) / 1.6)));
  }

  /** Whether something, if only a mast, stands so near a place that it would fill the picture. */
  crowded({ x, y, z }: Spot): boolean {
    return Array.from({ length: 16 }, (_, i) => ({ a: (i * Math.PI) / 4, r: i < 8 ? NEAR_M : NEAR_M / 2 })).some(({ a, r }) => this.o.standing.topAt(x + r * Math.cos(a), y + r * Math.sin(a), z) > -Infinity);
  }

  /** Whether a place is where trains of another track run. */
  onTrack({ s, off }: Spot): boolean {
    return Math.abs(off) < ON_TRACK_M || this.o.tracksAt(s).some((v) => Math.abs(v - off) < ON_TRACK_M);
  }

  /** Whether one can be seen from the other. A mast hides nothing for long from who goes along: `thin` counts it. */
  free(from: Spot, to: Point, thin = false): boolean {
    const { line, standing, groundAt } = this.o, far = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), n = Math.ceil(far / 2), a = line.indexAt(from.s), b = line.indexAt(this.spot(to, from.s).s);
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      if (far * f < ROOM_M) continue;
      if (far * (1 - f) < 3.5) break;
      const x = mix(from.x, to.x, f), y = mix(from.y, to.y, f), z = mix(from.z, to.z, f);
      if (standing.topAt(x, y, z, 0, thin) > -Infinity) return false;
      const { s, off } = line.locate(x, y, Math.round(mix(a, b, f)), 5);
      if (groundAt(clamp(s, 0, line.length - 1), off) > z) return false;
    }
    return true;
  }
}
