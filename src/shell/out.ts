// OUT — the trains that are on their way at a moment: which they are, in an order to go
// through them, how many there are over a day, and what is said of one.

import { clockAt } from "./board.ts";
import { runningAt } from "./by-the-clock.ts";

import type { TrainWithCalls } from "./board.ts";
import type { Running, TimedCall } from "./by-the-clock.ts";
import type { Train } from "./railway.ts";

export const kindOf = ({ rail, category }: Pick<Train, "rail" | "category">) => rail.country.categories[category];
const rank = ({ rail, category }: Train) => Object.keys(rail.country.categories).indexOf(category);

const leaves = (t: TrainWithCalls) => t.calls[0].dep!.getTime(), ends = (t: TrainWithCalls) => t.calls[t.calls.length - 1].arr!.getTime();
export const isOut = (t: TrainWithCalls, ms: number) => leaves(t) <= ms && ends(t) > ms;

/** Those on their way at a moment, the last that left first. */
export const outAt = (trains: Train[], ms: number) =>
  trains.filter((t) => isOut(t, ms)).sort((a, b) => leaves(b) - leaves(a) || rank(a) - rank(b) || a.number - b.number);

/** How many are on their way at each of so many moments. */
export function countOver(trains: TrainWithCalls[], from: number, stepMs: number, steps: number): number[] {
  const change = new Array<number>(steps + 1).fill(0), at = (ms: number) => Math.max(0, Math.min(steps, Math.ceil((ms - from) / stepMs)));
  for (const t of trains) { change[at(leaves(t))]++; change[at(ends(t))]--; }
  let n = 0;
  return change.slice(0, steps).map((d) => (n += d));
}

/** The first that leaves after a moment. */
export const nextOut = (trains: Train[], ms: number): Train | null =>
  trains.filter((t) => leaves(t) > ms).reduce<Train | null>((first, t) => (first && leaves(first) <= leaves(t) ? first : t), null);

export const timed = ({ calls }: TrainWithCalls): TimedCall[] => calls.map(({ m, arr, dep }) => ({ m, arr: arr?.getTime() ?? null, dep: dep?.getTime() ?? null }));
export const whereIs = (train: TrainWithCalls, ms: number): Running => runningAt(timed(train), ms);

/** Not to be broken at the end of a line. */
const KMH = "\u00a0km/\u2060h";
/** Where it calls next, or stands, and how fast it is there by the timetable. */
export function doing(train: Train, ms: number): string {
  const { call, vel, standing } = whereIs(train, ms), { calls, rail } = train, at = (d: Date | null) => clockAt(rail.clocks, d!), here = calls[call];
  if (!standing) return `Next ${calls[call + 1].station.name} at ${at(calls[call + 1].arr)}. ${Math.round(vel * 3.6)}${KMH}.`;
  if (call === calls.length - 1) return `Arrived at ${here.station.name} at ${at(here.arr)}.`;
  return call || isOut(train, ms) ? `Stands at ${here.station.name} until ${at(here.dep)}.` : `Leaves ${here.station.name} at ${at(here.dep)}.`;
}

/** The call where one can still get in: the next one it leaves again, or its last but one. */
export function takenUpAt(train: TrainWithCalls, ms: number): number {
  const { call, standing } = whereIs(train, ms);
  return Math.min(train.calls.length - 2, standing ? call : call + 1);
}

export const nameOf = (train: Train) => `${kindOf(train).name} ${train.number}`;
