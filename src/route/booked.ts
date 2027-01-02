// BOOKED — the calls of a train that is driven, each as it is booked, and what of them says how a drive goes on from another.

import { formatClock, normaliseStations, parseClock } from "../engine/service-runner.ts";
import { clockAt, wayOf } from "../shell/board.ts";

import type { Call, Clocks } from "../content/timetable.ts";
import type { RouteMeta } from "../../schemas/types.js";

/** What clocks read then, the same in seconds, and how far along the way it is (m). Null where there is no arrival or no departure. */
export interface Booked { name: string; arr: string | null; dep: string | null; arrS: number | null; depS: number | null; m: number }

export const bookedOf = (calls: Pick<Call, "station" | "arr" | "dep" | "m">[], clocks: Clocks): Booked[] => calls.map(({ station, arr, dep, m }) => {
  const clock = (at: Date | null) => at && clockAt(clocks, at), seconds = (at: Date | null) => at && at.getTime() / 1000;
  return { name: station.name, m, arr: clock(arr), dep: clock(dep), arrS: seconds(arr), depS: seconds(dep) };
});

/** Those of the train of a film, as the drive has them. */
export function bookedOn({ stations, anchor }: Pick<RouteMeta, "stations" | "anchor">): Booked[] {
  const calls = normaliseStations(stations, () => 0).filter((s) => s.stops), began = parseClock(anchor.wallClock) - (anchor.sourceT ?? calls[0].dep ?? 0), clock = (s: number | null) => (s === null ? null : formatClock(s).slice(0, 5));
  return calls.map(({ name, km, ...at }) => { const [arrS, depS] = [at.arr, at.dep].map((s) => (s === null ? null : began + s)); return { name, m: km * 1000, arrS, depS, arr: clock(arrS), dep: clock(depS) }; });
}

/** How long it takes from one call to another, how far that is and how often it stops between. */
export const wayBetween = (calls: readonly Booked[], at: number, to: number) => wayOf(calls[to].arrS! - calls[at].depS!, calls[to].m - calls[at].m, to - at - 1);

/** Where a drive ends that goes on from one of the calls: where it would have, or from there and beyond it at the last. */
export const endFrom = (call: number, end: number, last: number) => (call < end ? end : last);
/** The same by the names an address has. */
export function goneOnFrom(calls: readonly Booked[], call: number, end: number): { from: string | null; to: string | null } {
  const last = calls.length - 1, to = endFrom(call, end, last);
  return { from: call ? calls[call].name : null, to: to < last ? calls[to].name : null };
}

/** Where a train is that still has so far (m) to one of the calls, counted in calls: at 2.5 it is halfway from the third to the fourth. */
export function amongCalls(calls: readonly Booked[], next: number, distanceM: number): number {
  return next && next - Math.max(0, Math.min(1, distanceM / (calls[next].m - calls[next - 1].m || 1)));
}
