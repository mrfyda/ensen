// How far a tilting train leans in the curves it runs through.

import type { Tilt } from "../content/trains.ts";
import type { Alignment } from "./alignment.ts";

/** Metres of track either side of a car that its lean is eased in and out over, and that a heading is taken over. */
const REACH_M = 50, CHORD_M = 20;
/**
 * Sideways acceleration (m/s²) at which the lean is full. The Alfa Pendular may run at 1.8 beyond
 * what the track's own cant balances (its datasheet). The map has no cant: ESTIMATED as another 1,
 * which 170 mm would balance, and in proportion below that.
 */
const FULL_AT = 2.8;
/** km/h over which it sets in, and the fastest it goes over (radians a second): both ESTIMATED. */
const EASED_KMH = 10, FASTEST = (4 * Math.PI) / 180;

/** Radians from upright of a car at `s`, positive to the right of travel. */
export function leanAt(line: Pick<Alignment, "at">, s: number, velMs: number, { upToDeg, fromKmh }: Tilt): number {
  const ease = Math.max(0, Math.min(1, (velMs * 3.6 - fromKmh) / EASED_KMH));
  if (!ease) return 0;
  const turned = line.at(s + REACH_M, CHORD_M / 2).heading - line.at(s - REACH_M, CHORD_M / 2).heading;
  // Headings grow to the left, and may pass from half a turn to minus half a turn.
  const sideways = (velMs ** 2 * Math.atan2(Math.sin(turned), Math.cos(turned))) / (2 * REACH_M);
  return ((-upToDeg * Math.PI) / 180) * ease * Math.max(-1, Math.min(1, sideways / FULL_AT));
}

/** From one lean towards another, as far as a car goes over in that many seconds. */
export const leanOver = (from: number, to: number, seconds: number) => from + Math.max(-FASTEST * seconds, Math.min(FASTEST * seconds, to - from));
