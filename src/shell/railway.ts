// The railway of a country, for every screen that has to do with trains: its timetable, the
// board of its stations and its clocks. Each is read when it is first asked for.

import { COUNTRIES, PORTUGAL } from "../content/countries.ts";
import { MissingFile } from "../content/fetch-json.ts";
import { clocksOf, loadTimetable, trainOn, trainsOn } from "../content/timetable.ts";
import { addDays, FOUND, openBoard } from "./board.ts";
import { timed } from "./out.ts";

import type { Timetable } from "../../schemas/types.js";
import type { Country } from "../content/countries.ts";
import type { Clocks, Station } from "../content/timetable.ts";
import type { Shown } from "./backdrop-worker.ts";
import type { Board, TrainWithCalls } from "./board.ts";

export interface Railway { country: Country; timetable: Timetable; board: Board; clocks: Clocks }
/** A train that knows whose it is. */
export type Train = TrainWithCalls & { rail: Railway };

export const openRailway = (country: Country, timetable: Timetable): Railway => ({ country, timetable, board: openBoard(timetable), clocks: clocksOf(timetable) });

const loading = new Map<Country, Promise<Railway>>(), read = new Map<Country, Railway>();
export function loadRailway(country = PORTUGAL): Promise<Railway> {
  let rail = loading.get(country);
  if (!rail) {
    loading.set(country, rail = loadTimetable(country).then((timetable) => openRailway(country, timetable)));
    rail.then((it) => read.set(country, it), () => loading.delete(country));
  }
  return rail;
}
/** Those that have been read. */
export const railways = (): Railway[] => COUNTRIES.flatMap((c) => read.get(c) ?? []);
export const railwayOf = (country: Country): Railway | null => read.get(country) ?? null;
export const countryNamed = (id?: string): Country | null => COUNTRIES.find((c) => c.id === id) ?? null;

/** One train on one date, if it runs. */
export function trainIn(rail: Railway, number: number, date: string): Train | null {
  const train = trainOn(rail.timetable, number, date);
  return train && { ...train, rail };
}

/** The stations a Player can mean, of all that have been read: those of the country they are in before the others. */
export const found = (here: Railway, typed: string): { rail: Railway; station: Station }[] =>
  [here, ...railways().filter((it) => it !== here)].flatMap((rail) => rail.board.find(typed).map((station) => ({ rail, station }))).slice(0, FOUND);

const DAY = 86_400_000, LOOKS_DAYS = 7;

/** The train of a Unit that can be looked at where it begins: of those of the next day that has any, the first from the least of their stations, which have the sky over them. A Unit that buses stand in for all these days stands where it would run. */
export function trainOf(rail: Railway, unit: string, after: Date): Train | null {
  const { timetable, board, clocks } = rail, numbers = new Set(timetable.trips.filter((t) => timetable.assignments[t.assignment].train === unit).map((t) => t.number));
  for (const buses of [false, true]) for (let day = 0; day < LOOKS_DAYS; day++) {
    const date = clocks.date(new Date(after.getTime() + day * DAY)), own = [...numbers].flatMap((number) => trainIn(rail, number, date) ?? []).filter((t) => t.train === unit && t.bus === buses && t.calls[0].dep! > after);
    if (own.length) return own.sort((a, b) => board.weight(a.calls[0].station.id) - board.weight(b.calls[0].station.id) || a.calls[0].dep!.getTime() - b.calls[0].dep!.getTime())[0];
  }
  return null;
}

const days = new WeakMap<Railway, Map<string, Train[]>>();
/** Every train that can be on its way on the day of a moment; the last ones of the day before are still out after midnight. */
export function trainsAbout(rail: Railway, ms: number): Train[] {
  const day = rail.clocks.date(new Date(ms)), own = days.get(rail) ?? new Map<string, Train[]>();
  let all = own.get(day);
  if (!all) days.set(rail, own.set(day, all = [addDays(day, -1), day].flatMap((date) => trainsOn(rail.timetable, date)).flatMap((t) => (t.bus ? [] : { ...t, rail }))));
  return all;
}

/** A train among those of its country, and among all. */
export const keyOf = ({ number, date }: { number: number; date: string }) => `${number}/${date}`;
export const markIn = ({ country, ...train }: Shown) => `${country}/${keyOf(train)}`;
/** What the world behind the menu has to know of a train. */
export const shownOf = (train: Train): Shown => ({ country: train.rail.country.id, number: train.number, date: train.date, times: timed(train) });

/** Why there are no trains, for who can do something about it and for who cannot. */
export function whyNone(err: unknown): string {
  if (!(err instanceof MissingFile)) return `The timetable could not be read: ${err instanceof Error ? err.message : err}`;
  if (import.meta.env.DEV) return "There is no timetable on this computer yet: it is not kept with the code. Download gtfs.zip from publico.cp.pt/gtfs in a browser, run pnpm timetable ~/Downloads/gtfs.zip, and load this page again.";
  return "This copy of the game came without a timetable, so it has no trains to drive or to watch.";
}
