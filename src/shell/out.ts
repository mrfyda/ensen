// OUT — the trains that are on their way at a moment: which they are, in an order to go
// through them, how many there are over a day, and what is said of one.

import { CATEGORIES, lisbonClock } from "./board.ts";
import { runningAt } from "./by-the-clock.ts";

import type { TrainWithCalls } from "./board.ts";
import type { Running, TimedCall } from "./by-the-clock.ts";

/** CP's categories, the furthest going first, and the colour each has on the map. */
export const KINDS: Record<string, string> = { AP: "#ff6a58", IC: "#ffd166", IR: "#7ed3ff", R: "#9be28f", U: "#f4f1ea" };
const RANK = Object.keys(KINDS);

const leaves = (t: TrainWithCalls) => t.calls[0].dep!.getTime(), ends = (t: TrainWithCalls) => t.calls[t.calls.length - 1].arr!.getTime();
export const isOut = (t: TrainWithCalls, ms: number) => leaves(t) <= ms && ends(t) > ms;

/** Those on their way at a moment, by their category and then by when they left. */
export const outAt = (trains: TrainWithCalls[], ms: number) =>
  trains.filter((t) => isOut(t, ms)).sort((a, b) => RANK.indexOf(a.category) - RANK.indexOf(b.category) || leaves(a) - leaves(b) || a.number - b.number);

/** How many are on their way at each of so many moments. */
export function countOver(trains: TrainWithCalls[], from: number, stepMs: number, steps: number): number[] {
  const change = new Array<number>(steps + 1).fill(0), at = (ms: number) => Math.max(0, Math.min(steps, Math.ceil((ms - from) / stepMs)));
  for (const t of trains) { change[at(leaves(t))]++; change[at(ends(t))]--; }
  let n = 0;
  return change.slice(0, steps).map((d) => (n += d));
}

/** The first that leaves after a moment. */
export const nextOut = (trains: TrainWithCalls[], ms: number): TrainWithCalls | null =>
  trains.filter((t) => leaves(t) > ms).reduce<TrainWithCalls | null>((first, t) => (first && leaves(first) <= leaves(t) ? first : t), null);

export const timed = ({ calls }: TrainWithCalls): TimedCall[] => calls.map(({ m, arr, dep }) => ({ m, arr: arr?.getTime() ?? null, dep: dep?.getTime() ?? null }));
export const whereIs = (train: TrainWithCalls, ms: number): Running => runningAt(timed(train), ms);

/** Not to be broken at the end of a line. */
const KMH = "\u00a0km/\u2060h";
/** Where it calls next, or stands, and how fast it is there by the timetable. */
export function doing(train: TrainWithCalls, ms: number): string {
  const { call, vel, standing } = whereIs(train, ms), { calls } = train, at = (d: Date | null) => lisbonClock(d!), here = calls[call];
  if (!standing) return `Next ${calls[call + 1].station.name} at ${at(calls[call + 1].arr)}. ${Math.round(vel * 3.6)}${KMH}.`;
  if (call === calls.length - 1) return `Arrived at ${here.station.name} at ${at(here.arr)}.`;
  return call || isOut(train, ms) ? `Stands at ${here.station.name} until ${at(here.dep)}.` : `Leaves ${here.station.name} at ${at(here.dep)}.`;
}

/** The call where one can still get in: the next one it leaves again, or its last but one. */
export function takenUpAt(train: TrainWithCalls, ms: number): number {
  const { call, standing } = whereIs(train, ms);
  return Math.min(train.calls.length - 2, standing ? call : call + 1);
}

export const nameOf = ({ category, number }: TrainWithCalls) => `${CATEGORIES[category]} ${number}`;
