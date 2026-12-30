// The timetable and its board, for every screen that has to do with trains.

import { MissingFile } from "../content/fetch-json.ts";
import { departures, lisbonDate, loadTimetable, trainOn, trainsOn } from "../content/timetable.ts";
import { addDays, openBoard } from "./board.ts";

import type { Station } from "../content/timetable.ts";
import type { Timetable } from "../../schemas/types.js";
import type { Shown } from "./backdrop-worker.ts";
import type { Board, TrainWithCalls } from "./board.ts";

export interface Railway { timetable: Timetable; board: Board }

export async function loadRailway(): Promise<Railway> {
  const timetable = await loadTimetable();
  return { timetable, board: openBoard(timetable, []) };
}

/** Where the menu's own picture was taken: the train of this Unit that leaves there next. */
const HOME = { station: "Lisboa Santa Apolónia", unit: "cp-uqe-3500" }, DAY = 86_400_000, LOOKS_DAYS = 7;
export const homeStation = ({ timetable }: Railway): Station | undefined => timetable.stations.find((s) => s.name === HOME.station);
export function homeTrain(rail: Railway, after: Date): TrainWithCalls | null {
  const { timetable } = rail, station = homeStation(rail);
  if (!station) return null;
  for (let day = 0; day < LOOKS_DAYS; day++) {
    const from = after.getTime() + day * DAY;
    for (const { train, bus, number, date } of departures(timetable, station.id, new Date(from), new Date(from + DAY))) {
      if (train !== HOME.unit || bus) continue;
      const it = trainOn(timetable, number, date)!;
      if (it.calls[0].station.id === station.id) return it;
    }
  }
  return null;
}

/** The train of a Unit that can be looked at where it begins: of those of the next day that has any, the first from the least of their stations, which have the sky over them. A Unit that buses stand in for all these days stands where it would run. */
export function trainOf({ timetable, board }: Railway, unit: string, after: Date): TrainWithCalls | null {
  const numbers = new Set(timetable.trips.filter((t) => timetable.assignments[t.assignment].train === unit).map((t) => t.number));
  for (const buses of [false, true]) for (let day = 0; day < LOOKS_DAYS; day++) {
    const date = lisbonDate(new Date(after.getTime() + day * DAY)), own = [...numbers].flatMap((number) => trainOn(timetable, number, date) ?? []).filter((t) => t.train === unit && t.bus === buses && t.calls[0].dep! > after);
    if (own.length) return own.sort((a, b) => board.weight(a.calls[0].station.id) - board.weight(b.calls[0].station.id) || a.calls[0].dep!.getTime() - b.calls[0].dep!.getTime())[0];
  }
  return null;
}

const days = new Map<string, TrainWithCalls[]>();
/** Every train that can be on its way on the day of a moment; the last ones of the day before are still out after midnight. */
export function trainsAbout({ timetable }: Railway, ms: number): TrainWithCalls[] {
  const day = lisbonDate(new Date(ms));
  let all = days.get(day);
  if (!all) days.set(day, all = [addDays(day, -1), day].flatMap((date) => trainsOn(timetable, date)).filter((t) => !t.bus));
  return all;
}

export const keyOf = ({ number, date }: { number: number; date: string }) => `${number}/${date}`;
/** What the world behind the menu has to know of a train. */
export const shownOf = ({ number, date, calls }: TrainWithCalls): Shown => ({ number, date, times: calls.map((c) => ({ arr: c.arr?.getTime() ?? null, dep: c.dep?.getTime() ?? null })) });

/** Why there are no trains, for who can do something about it and for who cannot. */
export function whyNone(err: unknown): string {
  if (!(err instanceof MissingFile)) return `The timetable could not be read: ${err instanceof Error ? err.message : err}`;
  if (import.meta.env.DEV) return "There is no timetable on this computer yet: it is not kept with the code. Download gtfs.zip from publico.cp.pt/gtfs in a browser, run pnpm timetable ~/Downloads/gtfs.zip, and load this page again.";
  return "This copy of the game came without a timetable, so it has no trains to drive or to watch.";
}
