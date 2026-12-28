// TRAIN PHYSICS — a point mass on the track, pulled and braked as its Train
// profile says (ADR-0007).
//
// Pure: everything it needs arrives as arguments and nothing is kept, so a run can
// be stepped once per drawn frame or as fast as the machine allows.

import type { TrainProfile } from "../../schemas/types.js";

export type TrainPhysics = TrainProfile["physics"];

/** Where the train is and how fast it goes: metres along the Route, and m/s. */
export interface Motion {
  pos: number;
  vel: number;
}

export interface StepInput {
  /** Seconds. */
  dt: number;
  /** Master controller: +4..-4, or EB_NOTCH. */
  notch: number;
  /** Rise per metre under the train; positive is uphill. */
  gradient: number;
  /** Where the line ends (m), and the train with it. */
  totalM: number;
}

const KMH = 3.6; // m/s → km/h
const G = 9.81;

/** One position below full service brake. */
export const EB_NOTCH = -5;
/** Where the handle is while a train stands and waits for its Driver: it holds every Unit on 35 in a thousand, the steepest line here. */
export const HOLD_NOTCH = -3;

/** Tractive effort at a speed, as a share of the starting effort; 1 throughout for a profile with no curve. */
export function teFactor(phys: TrainPhysics, kmh: number): number {
  const c = phys.teCurve;
  if (!c || !c.length) return 1;
  if (kmh <= c[0].kmh) return 1;
  for (let i = 1; i < c.length; i++) {
    if (kmh <= c[i].kmh) {
      const a = c[i - 1], b = c[i], f = (kmh - a.kmh) / (b.kmh - a.kmh);
      return (a.kN + f * (b.kN - a.kN)) / c[0].kN;
    }
  }
  return c[c.length - 1].kN / c[0].kN;
}

/** What a brake notch takes off the speed on a slope (m/s²). */
export const brakeRate = (phys: TrainPhysics, notch: number, gradient: number): number => (notch / 4) * phys.maxBrake + phys.rolling + G * gradient;

/** The train `dt` seconds on. */
export function step(phys: TrainPhysics, { pos, vel }: Motion, { dt, notch, gradient, totalM }: StepInput): Motion {
  let a = 0;
  if (notch > 0) a += (notch / 4) * phys.maxAccel * teFactor(phys, vel * KMH);
  else if (notch <= EB_NOTCH) a -= phys.ebBrake ?? phys.maxBrake;
  else if (notch < 0) a += (notch / 4) * phys.maxBrake;
  if (vel > 0) a -= phys.rolling;
  a -= G * gradient;
  vel += a * dt;
  if (vel < 0) vel = 0;                             // forward-only (ADR-0003)
  const vmax = (phys.maxSpeed || Infinity) / KMH;
  if (vel > vmax) vel = vmax;                       // unit service ceiling
  pos += vel * dt;
  if (pos >= totalM) return { pos: totalM, vel: 0 };
  return { pos, vel };
}
