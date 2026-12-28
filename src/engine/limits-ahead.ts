// LIMITS AHEAD — the speed limits as a Driver has to keep them: where each holds for the
// whole train, which lower one comes next, and when braking for it has to begin.
//
// RGS II, 34 (docs/signalling.md): a limit holds from where the first vehicle reaches its
// board, and a higher one counts once the tail is past.
//
// Pure, like the physics it reckons with.

import { brakeRate } from "./train-physics.ts";

import type { TrainPhysics } from "./train-physics.ts";

/** From one place to another (m), this speed. `assumed` where no source has one. */
export interface LimitStretch { fromM: number; toM: number; kmh: number; assumed?: boolean }

export interface LimitAhead {
  kmh: number;
  assumed: boolean;
  /** Metres to where it holds. */
  distanceM: number;
  /** Braking has to begin now, or, once under way, is not enough. */
  brake: "now" | "harder" | null;
}

const KMH = 3.6;
/** The brake it is reckoned with: half of full service, so that whoever begins late has as much again. */
const EASY = 2;
/** Seconds the Driver has to begin once told to, and how long before that the limit is shown at the speed of the line. */
const REACT_S = 4, SHOWN_S = 20;
/** Seconds behind that braking before it is told that it is not enough. */
const LATE_S = 0.5;
const STEP_M = 10, FARTHEST_M = 8000;

/** Where each limit holds for the nose of a train so long: always the lowest that any part of it stands on. `leftM` is where the nose leaves it. */
export function feltBy<L extends LimitStretch>(limits: L[], lengthM: number): (L & { leftM: number })[] {
  const out: (L & { leftM: number })[] = [], edges = [...new Set(limits.flatMap((l) => [l.fromM, l.toM + lengthM]))].sort((a, b) => a - b);
  edges.slice(1).forEach((toM, i) => {
    const fromM = edges[i], last = out.at(-1);
    let least: L | undefined;
    for (const l of limits) if (l.fromM <= fromM && l.toM + lengthM > fromM && (!least || l.kmh < least.kmh || (l.kmh === least.kmh && !l.assumed))) least = l;
    if (!least) return;
    if (last?.toM === fromM && last.kmh === least.kmh && !last.assumed === !least.assumed) Object.assign(last, { toM, leftM: least.toM });
    else out.push({ ...least, fromM, toM, leftM: least.toM });
  });
  return out;
}

export interface Run {
  /** m/s, and m/s² where it speeds up. */
  posM: number; vel: number; gaining: number;
  /** The limit in force, or the most the Unit does. */
  kmh: number;
  /** Where it will stand next: what lies beyond is told there. */
  stopM: number;
}

/** Tells the next lower limit, given what was told before. `limits` as the whole train feels them, in order. */
export function lookAhead(limits: LimitStretch[], physics: TrainPhysics, gradient: (posM: number) => number): (at: Run, before: LimitAhead | null) => LimitAhead | null {
  /** For each limit, the speed squared from which easy braking brings the train down to it, every so many metres back. */
  const curves = new Map<LimitStretch, number[]>();

  /** Metres that easy braking takes from a speed down to a limit, over the slopes before it. */
  function metres(to: LimitStretch, vel: number): number {
    const from = vel * vel, end = (to.kmh / KMH) ** 2;
    if (from <= end) return 0;
    let v2 = curves.get(to);
    if (!v2) curves.set(to, v2 = [end]);
    while (v2.at(-1)! < from && v2.length * STEP_M < FARTHEST_M) v2.push(v2.at(-1)! + 2 * STEP_M * Math.max(0.05, brakeRate(physics, EASY, gradient(to.fromM - (v2.length - 0.5) * STEP_M))));
    const i = v2.findIndex((v) => v >= from);
    return i < 0 ? FARTHEST_M : STEP_M * (i - (v2[i] - from) / (v2[i] - v2[i - 1]));
  }

  return ({ posM, vel, gaining, kmh, stopM }, before) => {
    const top = Math.max(vel, kmh / KMH), soon = Math.min(top, vel + Math.max(0, gaining) * REACT_S), reactM = ((vel + soon) / 2) * REACT_S;
    let next: LimitAhead | null = null, least = Infinity;
    for (const l of limits) {
      const distanceM = l.fromM - posM;
      if (distanceM <= 0 || l.kmh >= kmh) continue;
      if (l.fromM >= stopM || distanceM > FARTHEST_M) break;
      const spareM = distanceM - metres(l, soon) - reactM;
      if (spareM >= least || distanceM - metres(l, top) > top * (REACT_S + SHOWN_S)) continue;
      least = spareM;
      // Once told, it stands until the train is down, or as far ahead of the braking as when it was first shown.
      const behindM = metres(l, vel) - distanceM, told = before?.brake && before.kmh === l.kmh;
      const brake = vel * KMH > l.kmh && (told ? behindM > -vel * SHOWN_S : spareM <= 0);
      next = { kmh: l.kmh, assumed: !!l.assumed, distanceM, brake: !brake ? null : behindM > vel * LATE_S ? "harder" : "now" };
    }
    return next;
  };
}
