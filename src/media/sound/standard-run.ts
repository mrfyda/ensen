// The same run for every train, to listen to it and to measure it: stand, pull away over the
// switches of a station, 90 km/h or as near as it gets, a crossover, a tunnel, a bridge, a level
// crossing, brake, stop, stand, horn. Driven by the train's own physics.

import { step } from "../../engine/train-physics.ts";

import type { TrainProfile } from "../../../schemas/types.js";
import type { Ear, SoundWorld } from "./scene.ts";

export interface Moment { posM: number; velMs: number; notch: number; horn: boolean }
export interface StandardRun {
  world: SoundWorld;
  /** 50 a second. */
  moments: Moment[];
  lengthS: number;
  /** What happens, to be told and jumped to. */
  marks: { atS: number; what: string }[];
  /** Where a listener beside the track stands, in turn. */
  posts: { atM: number; rightM: number }[];
  at(s: number): Moment;
}
const DT = 0.02, KMH = 3.6, HOLD = -3;

export function standardRun(physics: TrainProfile["physics"], lengthM: number): StandardRun {
  const slow = physics.maxAccel < 0.75, fast = Math.min(90, physics.maxSpeed * 0.9), moments: Moment[] = [], marks: StandardRun["marks"] = [];
  // A heavy train is helped down a slope of 8 in 1000 until it is up to speed.
  let pos = 0, vel = 0, notch = HOLD, t = 0, gradient = slow ? -0.008 : 0;
  const go = (n: number, until: () => boolean, horn = false) => {
    notch = n;
    while (!until() && t < 600) { ({ pos, vel } = step(physics, { pos, vel }, { dt: DT, notch, gradient: vel || notch > 0 ? gradient : 0, totalM: 1e6 })); moments.push({ posM: pos, velMs: vel, notch, horn }); t = moments.length * DT; }
  };
  const forS = (s: number) => { const to = t + s; return () => t >= to; }, mark = (what: string) => marks.push({ atS: t, what });
  mark("Stand, brakes on"); go(HOLD, forS(9));
  mark("Brakes off"); go(0, forS(2.5));
  mark("Pull away: jointed rail and two switches"); go(1, forS(1.5)); go(2, forS(1.5)); go(4, () => vel * KMH >= fast);
  mark(`${Math.round(fast)} km/h, welded rail`);
  gradient = 0;
  const cross = pos + 150, tunnel = cross + 260, bridge = tunnel + 520, crossing = bridge + 330, brakeAt = crossing + 160;
  const hold = (to: number) => { while (pos < to && t < 600) go(vel * KMH < fast - 0.5 ? (slow ? 3 : 2) : 0, forS(0.6)); };
  hold(cross); mark("Over a crossover");
  hold(tunnel); mark("Tunnel");
  hold(bridge - 120); mark("Out of the tunnel, and a bridge");
  hold(crossing - 170); mark("Horn, and a level crossing"); go(0, forS(1.2), true); hold(brakeAt);
  mark("Brake"); go(-1, forS(1.2)); go(-2, forS(1.2)); go(slow ? -4 : -3, () => vel * KMH < 32); go(-2, () => vel * KMH < 9); go(-1, () => vel <= 0);
  const stop = pos;
  mark("Stopped"); go(-1, forS(1)); go(HOLD, forS(15));
  mark("Horn at a stand"); go(HOLD, forS(1.8), true); go(HOLD, forS(4));
  return {
    moments, marks, lengthS: moments.length * DT,
    world: {
      switches: [{ atM: 72, facing: true }, { atM: 128, facing: false }, { atM: cross, facing: true }, { atM: cross + 60, facing: false }], diamonds: [], joints: [{ fromM: -300, toM: 260, everyM: 18 }], bells: [crossing],
      rooms: [{ fromM: -lengthM - 30, toM: 30, kind: "station" }, { fromM: tunnel - 90, toM: tunnel, kind: "cutting" }, { fromM: tunnel, toM: tunnel + 400, kind: "tunnel" }, { fromM: bridge, toM: bridge + 70, kind: "bridge" }, { fromM: stop - lengthM - 20, toM: stop + 40, kind: "station" }],
    },
    posts: [{ atM: -28, rightM: 5 }, { atM: 100, rightM: 7 }, { atM: cross + 12, rightM: 9 }, { atM: tunnel + 440, rightM: 8 }, { atM: crossing - 12, rightM: 9 }, { atM: stop - 34, rightM: 5 }],
    at(s) { const x = Math.max(0, Math.min(moments.length - 1.001, s / DT)), i = Math.floor(x), f = x - i, a = moments[i], b = moments[Math.min(i + 1, moments.length - 1)]; return { posM: a.posM + (b.posM - a.posM) * f, velMs: a.velMs + (b.velMs - a.velMs) * f, notch: a.notch, horn: a.horn }; },
  };
}

/** The post to listen from: the next one ahead once the last car has gone well past the one before. */
export function postAt({ posts }: Pick<StandardRun, "posts">, posM: number, lengthM: number): { atM: number; rightM: number } {
  return posts.find((p) => posM - lengthM < p.atM + 60) ?? posts.at(-1)!;
}

/** Beside the cab and looking at it, as one who rides along, and at the train from its side. */
export const CAMERAS: Record<"riding" | "side", Ear> = {
  riding: { inCab: false, aheadM: 9.5, rightM: 7.8, upM: 2.3, yaw: Math.atan2(-7.8, -14) },
  side: { inCab: false, aheadM: -10, rightM: 25, upM: 2.6, yaw: -Math.PI / 2 },
};
