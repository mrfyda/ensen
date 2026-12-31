// ─────────────────────────────────────────────────────────────────────────
//  TIMETABLE — every train CP runs, from the file `pnpm timetable` writes; or those
//  of another country, from a file of the same shape.
//
//  Two questions: what leaves a station between two moments, and where and when
//  one train calls. Moments are `Date`s, so nothing outside this module has to
//  know that a train of one date can leave after midnight on the next, or that
//  Lisbon changes its clocks.
// ─────────────────────────────────────────────────────────────────────────

import { assertContent, timetableProblems } from "./content-invariants.ts";
import { PORTUGAL } from "./countries.ts";
import { fetchJson } from "./fetch-json.ts";

import type { Timetable } from "../../schemas/types.js";

export type Station = Timetable["stations"][number];
type Trip = Timetable["trips"][number];

/** One train on one date. The two name it: CP uses a number once a day. */
export interface TimetabledTrain {
  number: number;
  /** AP, IC, IR, R or U. */
  category: string;
  /** The date CP runs it under, which is the day before for a train that leaves late and calls after midnight. */
  date: string;
  /** The Unit id that runs it. */
  train: string;
  /** Coupled Units, or null where no source says. */
  units: number | null;
  /** No source settles the Unit; it is the likeliest one. */
  assumed: boolean;
  /** Not a train: CP's replacement bus. `train` is what runs here when the line is open. */
  bus: boolean;
}

export interface Departure extends TimetabledTrain {
  at: Date;
  to: Station;
}

export interface Call {
  station: Station;
  /** CP's distance from the first station (m). */
  m: number;
  /** Null at the first station. */
  arr: Date | null;
  /** Null at the last. */
  dep: Date | null;
}

const TIMETABLE = "timetable/timetable.json";
const HALF_MINUTE = 30_000, HOUR = 3_600_000, DAY = 24 * HOUR;

/** Throws MissingFile where `pnpm timetable` has not made it. */
export async function loadTimetable({ folder } = PORTUGAL): Promise<Timetable> {
  const file = folder + TIMETABLE, data = await fetchJson<Timetable>(file);
  assertContent(file, timetableProblems(data));
  return data;
}

// ── Clocks ────────────────────────────────────────────────────────────────
/** The clocks of one time zone. */
export interface Clocks {
  /** The moment they read `time` ("HH:MM") on `date` ("YYYY-MM-DD"). */
  moment(date: string, time: string): Date;
  date(at: Date): string;
  /** What they read, as "HH:MM:SS". */
  time(at: Date): string;
  /** `wall` is a reading of theirs written as if it were UTC. An hour they skip reads as the hour after; one they repeat, as the first. */
  fromWall(wall: number): number;
}

function clocksIn(timeZone: string): Clocks {
  const zone = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" }), day = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  /** Milliseconds ahead of UTC, by how it is written: GMT, or as GMT+09:00. */
  const read = (text: string) => { const v = /([+-])(\d\d):(\d\d)$/.exec(text); return v ? (v[1] === "-" ? -1 : 1) * (Number(v[2]) * HOUR + Number(v[3]) * 60_000) : 0; }, known = new Map<string, number>();
  const offset = (ms: number) => { const said = zone.format(ms), text = said.slice(said.indexOf("G")); let ahead = known.get(text); if (ahead === undefined) known.set(text, ahead = read(text)); return ahead; };
  // The furthest ahead they ever are: in summer on one side of the equator, in winter on the other.
  const most = Math.max(offset(Date.UTC(2027, 0)), offset(Date.UTC(2027, 6))), fromWall = (wall: number) => wall - offset(wall - most);
  return {
    fromWall,
    moment: (date, time) => new Date(fromWall(Date.parse(`${date}T${time}Z`))),
    date: (at) => new Date(at.getTime() + offset(at.getTime())).toISOString().slice(0, 10),
    time: (at) => day.format(at),
  };
}

const LISBON = "Europe/Lisbon", clocks = new Map<string, Clocks>();
/** The clocks a timetable's times are read on. */
export function clocksOf({ timeZone = LISBON }: Pick<Timetable, "timeZone">): Clocks {
  let found = clocks.get(timeZone);
  if (!found) clocks.set(timeZone, found = clocksIn(timeZone));
  return found;
}

export const lisbonTime = (date: string, time: string): Date => clocksOf({}).moment(date, time);
export const lisbonDate = (at: Date): string => clocksOf({}).date(at);

// ── The two questions ─────────────────────────────────────────────────────
function runsOn(tt: Timetable, trip: Trip, date: string): boolean {
  return tt.calendars[trip.calendar][(Date.parse(date) - Date.parse(tt.feed.from)) / DAY] === "1";
}

// GTFS counts from twelve hours before noon, which would shift the small hours of a
// clock-change day by one. CP lists those trains unshifted, so only the first departure
// is a clock reading and the rest is time elapsed since.
function firstDeparture(tt: Timetable, trip: Trip, date: string): number {
  return clocksOf(tt).fromWall(Date.parse(date) + trip.start * HALF_MINUTE);
}

function describe(tt: Timetable, trip: Trip, date: string): TimetabledTrain {
  const { train, units, assumed, bus } = tt.assignments[trip.assignment];
  return { number: trip.number, category: trip.category, date, train, units: units ?? null, assumed, bus };
}

/** What leaves a station from `from` up to but not including `to`, in order. Trains that end there are not in it. */
export function departures(tt: Timetable, stationId: string, from: Date, to: Date): Departure[] {
  const station = tt.stations.findIndex((s) => s.id === stationId);
  if (station < 0) throw new Error(`no station "${stationId}" in the timetable`);
  const found: Departure[] = [], dateOf = clocksOf(tt).date;
  const lastDay = Date.parse(dateOf(to));
  for (let day = Date.parse(dateOf(from)) - DAY; day <= lastDay; day += DAY) {
    const date = new Date(day).toISOString().slice(0, 10);
    for (const trip of tt.trips) {
      const { pattern, dep } = tt.timings[trip.timing];
      const { stations } = tt.patterns[pattern];
      const call = stations.indexOf(station);
      if (call < 0 || call === stations.length - 1 || !runsOn(tt, trip, date)) continue;
      const at = new Date(firstDeparture(tt, trip, date) + dep[call] * HALF_MINUTE);
      if (at >= from && at < to) found.push({ ...describe(tt, trip, date), at, to: tt.stations[stations[stations.length - 1]] });
    }
  }
  return found.sort((a, b) => a.at.getTime() - b.at.getTime() || a.number - b.number);
}

/** When the next train after a moment leaves, however many days ahead; null if the timetable has none. */
export function nextDeparture(tt: Timetable, stationId: string, from: Date): Date | null {
  for (let t = from.getTime(), end = Date.parse(tt.feed.to) + 2 * DAY; t < end; t += DAY) {
    const [first] = departures(tt, stationId, new Date(t), new Date(t + DAY));
    if (first) return first.at;
  }
  return null;
}

/** One train and its calls, or null if it does not run under that date. */
export function trainOn(tt: Timetable, number: number, date: string): (TimetabledTrain & { calls: Call[] }) | null {
  const trip = tt.trips.find((t) => t.number === number && runsOn(tt, t, date));
  return trip ? withCalls(tt, trip, date) : null;
}

/** Every train CP runs under a date, buses too. */
export function trainsOn(tt: Timetable, date: string): (TimetabledTrain & { calls: Call[] })[] {
  return tt.trips.filter((t) => runsOn(tt, t, date)).map((t) => withCalls(tt, t, date));
}

function withCalls(tt: Timetable, trip: Trip, date: string): TimetabledTrain & { calls: Call[] } {
  const { pattern, arr, dep } = tt.timings[trip.timing];
  const { stations, m } = tt.patterns[pattern];
  const start = firstDeparture(tt, trip, date), last = stations.length - 1;
  return {
    ...describe(tt, trip, date),
    calls: stations.map((s, i) => ({
      station: tt.stations[s],
      m: m[i],
      arr: i === 0 ? null : new Date(start + arr[i] * HALF_MINUTE),
      dep: i === last ? null : new Date(start + dep[i] * HALF_MINUTE),
    })),
  };
}
