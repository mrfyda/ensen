// LOOKS — how the menu holds its camera about a train: round a place on it, as one walks round
// a thing, and not by compass or map. Pure arithmetic, like src/route/camera-views.ts.

import { aimed, RAD, turn } from "../route/camera-views.ts";

import type { Alignment } from "../route/alignment.ts";
import type { Pose } from "../route/camera-views.ts";

export interface Look {
  /** What is looked at: metres behind the train's nose, and over the rail. */
  behind: number;
  up: number;
  /** From where: degrees clockwise from straight ahead of the train, degrees over the level, and metres away. */
  round: number;
  high: number;
  away: number;
  /** Degrees from the foot of a picture of 16 to 9 to its top. */
  fov: number;
  /** Moves the train to the right in the picture, in shares of `away`. */
  aside: number;
}

/** Beside the menu's words, and by each of them. */
export const HOME: Record<"drive" | "watch" | "depot" | "cab-rides", Look> = {
  drive: { behind: 4, up: 1.9, round: 24, high: 3, away: 15, fov: 37, aside: 0.09 },
  watch: { behind: 25, up: 5, round: 150, high: 34, away: 105, fov: 42, aside: 0.1 },
  depot: { behind: 2, up: 2.1, round: 6, high: 0, away: 11, fov: 42, aside: 0.3 },
  "cab-rides": { behind: -34, up: 4.6, round: 180, high: 5, away: 36, fov: 42, aside: 0 },
};
export const BESIDE: Look = HOME.drive;
/** At the side window of the cab, on the side of the train where a look is already. */
export const atWindow = ({ round }: Look): Look => ({ behind: 2.6, up: 2.7, round: turn(0, round * RAD) < 0 ? -64 : 64, high: 1, away: 3.4, fov: 52, aside: 0 });

/** What the page takes to put up the last picture of one place before the next one is drawn (ms). */
export const SWAP_MS = 40;

/** From one look to another, by the short way round, which can be gone sooner or later than the rest of it. */
export function between(a: Look, b: Look, f: number, round = f): Look {
  const mix = (p: number, q: number) => p + (q - p) * f;
  return {
    behind: mix(a.behind, b.behind), up: mix(a.up, b.up), high: mix(a.high, b.high), fov: mix(a.fov, b.fov), aside: mix(a.aside, b.aside),
    round: a.round + (turn(a.round * RAD, b.round * RAD) / RAD) * round,
    away: a.away * (b.away / a.away) ** f,
  };
}

/** A window wider than 16 to 9 sees no more to the sides, and less above and below: as a picture that fills it does. */
export const lens = (fov: number, aspect: number) => (aspect > 16 / 9 ? (2 * Math.atan((Math.tan((fov * RAD) / 2) * (16 / 9)) / aspect)) / RAD : fov);

/** The camera of a look at a train whose nose is at `s`, in a window so much wider than high. */
export function poseOf(line: Pick<Alignment, "at">, s: number, { behind, up, round, high, away, fov, aside }: Look, aspect: number): Pose {
  const p = line.at(s - behind, 8), way = p.heading - round * RAD, flat = Math.cos(high * RAD) * away;
  // Square to the way the camera looks, to its left.
  const x = p.x + Math.sin(way) * aside * away, y = p.y - Math.cos(way) * aside * away;
  return aimed({ x: x + Math.cos(way) * flat, y: y + Math.sin(way) * flat, z: p.z + up + Math.sin(high * RAD) * away }, { x, y, z: p.z + up }, lens(fov, aspect));
}
