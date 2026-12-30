// HOME'S TRAIN — which train stands behind the first screen: at random one that begins its run
// somewhere in the country soon. First its Unit is chosen and then where, so that the few of a
// rare one are seen as often as the many of the suburbs. Pure.

import type { TrainWithCalls } from "./board.ts";

/** It leaves within this, and not before it could be looked at (ms). */
export const SOON_MS = 3_600_000;
const LEAST_MS = 60_000;
/** Under the great roofs of these a train is hardly seen by day. */
const DARK = ["Aveiro", "Lisboa Oriente", "Lisboa Rossio"];
const leaves = (t: TrainWithCalls) => t.calls[0].dep!.getTime();

/** What is kept of a train so that the next one is another, from somewhere else. */
export const markOf = ({ train, calls }: TrainWithCalls) => `${train}/${calls[0].station.id}`;

/** One of `trains`; when none leaves soon it is the first that does. `chance` gives a number from 0 to 1, like Math.random. */
export function homeTrain(trains: readonly TrainWithCalls[], now: number, last: string | null, chance: () => number): TrainWithCalls | null {
  const any = <T>(of: T[]) => of[Math.floor(chance() * of.length)], stationOf = (t: TrainWithCalls) => t.calls[0].station.id, [unit, station] = last?.split("/") ?? [];
  const toCome = trains.filter((t) => leaves(t) >= now + LEAST_MS && !DARK.includes(t.calls[0].station.name)), soon = toCome.filter((t) => leaves(t) <= now + SOON_MS), others = soon.filter((t) => t.train !== unit && stationOf(t) !== station), some = others.length ? others : soon;
  if (!some.length) return toCome.reduce<TrainWithCalls | null>((first, t) => (first && leaves(first) <= leaves(t) ? first : t), null);
  const one = any([...new Set(some.map((t) => t.train))]), own = some.filter((t) => t.train === one), from = any([...new Set(own.map(stationOf))]);
  return any(own.filter((t) => stationOf(t) === from));
}
