// ─────────────────────────────────────────────────────────────────────────
//  DEPARTURE BOARD — what a station's board shows, without the page that shows
//  it: the trains that leave next, the stations a name can mean, and the words
//  for times and days. Every clock reading here is Lisbon's.
// ─────────────────────────────────────────────────────────────────────────

import { departures, lisbonDate, trainOn } from "../content/timetable.ts";

import type { Call, Station, TimetabledTrain } from "../content/timetable.ts";
import type { RouteMeta, Timetable } from "../../schemas/types.js";

/** A filmed Route, the line it is listed under, and its Unit. */
export interface Film { id: string; line: string; unit: string; meta: RouteMeta }

export type TrainWithCalls = TimetabledTrain & { calls: Call[] };

export interface BoardRow {
  /** Its number and date, which name it. */
  key: string;
  train: TrainWithCalls;
  at: Date;
  /** Lisbon's date when it leaves here; `train.date` can be the day before. */
  day: string;
  to: Station;
  /** The main stations it still calls at before the last, in order. */
  via: string[];
  /** How many others it calls at. */
  more: number;
  /** From here to the last station. */
  m: number;
  seconds: number;
  film: Film | null;
}

export interface Board {
  /** What leaves in the 24 hours from the minute of `from`. */
  rows(stationId: string, from: Date): BoardRow[];
  /** The first train after `from`, however many days ahead. */
  next(stationId: string, from: Date): Date | null;
  /** The stations a Player can mean by what they typed, the likeliest first; with nothing typed, the ones to start from. */
  find(typed: string): Station[];
  station(id: string): Station | undefined;
  /** How much of a main station it is: how many trains start or end there, and how many places they go to. */
  weight(id: string): number;
  /** The film of a train, if a Route has it. */
  filmOf(calls: Call[]): Film | null;
  /** Routes that start here and are no train of the timetable. */
  specials(stationId: string): Film[];
}

/** CP's own names for its categories. */
export const CATEGORIES: Record<string, string> = {
  AP: "Alfa Pendular", IC: "Intercidades", IR: "InterRegional", R: "Regional", U: "Urbano",
};

const MINUTE = 60_000, DAY = 86_400_000;
const MAIN_STOPS = 3, FOUND = 10;

const words = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Every word of `typed` starts a word of `name`: "sao ben" finds Porto São Bento. */
const means = (typed: string[], name: string[]) => typed.every((t) => name.some((w) => w.startsWith(t)));

export function openBoard(tt: Timetable, films: Film[]): Board {
  const names = tt.stations.map((s) => words(s.name));
  const byId = new Map(tt.stations.map((s, i) => [s.id, i]));

  // How much of a main station each one is: the trains that start or end there, times the places they go.
  const ends = tt.stations.map(() => 0), places = tt.stations.map(() => new Set<number>());
  for (const trip of tt.trips) {
    const { stations } = tt.patterns[tt.timings[trip.timing].pattern], last = stations[stations.length - 1];
    ends[stations[0]]++; ends[last]++;
    for (const s of stations) places[s].add(last);
  }
  const weight = ends.map((n, i) => (n + 1) * places[i].size);

  /** The weightiest calls, spread out along the way; all of them if they are few. */
  function mainStops(calls: Call[], metres: number): Call[] {
    if (calls.length <= MAIN_STOPS) return calls;
    const main: Call[] = [], apart = metres / (MAIN_STOPS + 2);
    for (const c of [...calls].sort((a, b) => weight[byId.get(b.station.id)!] - weight[byId.get(a.station.id)!])) {
      if (main.length < MAIN_STOPS && main.every((o) => Math.abs(o.m - c.m) >= apart)) main.push(c);
    }
    return main.sort((a, b) => a.m - b.m);
  }

  const filmed = films.filter((f) => !f.meta.anchor.synthetic).map((film) => {
    const stops = film.meta.stations.filter((s) => s.stop), { wallClock, sourceT } = film.meta.anchor;
    const [h, min, s] = wallClock.split(":").map(Number);
    return { film, stops: stops.map((x) => words(x.name)), leaves: h * 3600 + min * 60 + (s || 0) + (stops[0]?.dep ?? sourceT) - sourceT };
  });
  /** The same calls, leaving the first at the same time of day. */
  const filmLike = (calls: string[][], leaves: number): Film | null => filmed.find((f) =>
    Math.abs(f.leaves - leaves) < 30 && f.stops.length === calls.length && f.stops.every((s, i) => means(s, calls[i])))?.film ?? null;

  const inTimetable = new Set(tt.trips.map((trip) =>
    filmLike(tt.patterns[tt.timings[trip.timing].pattern].stations.map((s) => names[s]), trip.start * 30)));

  const filmOf = (calls: Call[]) => filmLike(calls.map((c) => names[byId.get(c.station.id)!]), secondsOfDay(calls[0].dep!));

  function rows(stationId: string, from: Date): BoardRow[] {
    const start = Math.floor(from.getTime() / MINUTE) * MINUTE;
    return departures(tt, stationId, new Date(start), new Date(start + DAY)).map(({ at, to, number, date }) => {
      const train = trainOn(tt, number, date)!, last = train.calls[train.calls.length - 1];
      const here = train.calls.findIndex((c) => c.station.id === stationId), between = train.calls.slice(here + 1, -1);
      const main = mainStops(between, last.m - train.calls[here].m);
      return {
        key: `${number}/${date}`, train, at, day: lisbonDate(at), to,
        via: main.map((c) => c.station.name), more: between.length - main.length,
        m: last.m - train.calls[here].m, seconds: (last.arr!.getTime() - at.getTime()) / 1000,
        film: filmOf(train.calls),
      };
    });
  }

  function next(stationId: string, from: Date): Date | null {
    for (let t = from.getTime(), end = Date.parse(tt.feed.to) + 2 * DAY; t < end; t += DAY) {
      const [first] = departures(tt, stationId, new Date(t), new Date(t + DAY));
      if (first) return first.at;
    }
    return null;
  }

  function find(typed: string): Station[] {
    const asked = words(typed), whole = asked.join(" ");
    const rank = (i: number) => {
      const name = names[i].join(" ");
      return name === whole ? 0 : name.startsWith(whole) ? 1 : 2;
    };
    return tt.stations.map((_, i) => i).filter((i) => means(asked, names[i]))
      .sort((a, b) => (asked.length ? rank(a) - rank(b) : 0) || weight[b] - weight[a])
      .slice(0, FOUND).map((i) => tt.stations[i]);
  }

  return {
    rows, next, find, filmOf,
    station: (id) => tt.stations[byId.get(id) ?? -1],
    weight: (id) => weight[byId.get(id) ?? -1] ?? 0,
    specials(stationId) {
      const here = names[byId.get(stationId)!];
      return films.filter((f) => !inTimetable.has(f) && means(words(f.meta.service.from), here));
    },
  };
}

// ── Words for times, days and distances ───────────────────────────────────
const reading = (timeZone?: string) => new Intl.DateTimeFormat("en-GB", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const LISBON = reading("Europe/Lisbon");
const clock = (f: Intl.DateTimeFormat, at: Date) => f.format(at).split(", ")[1];
const secondsOfDay = (at: Date) => clock(LISBON, at).split(":").reduce((a, v) => a * 60 + Number(v), 0);

/** Lisbon's clock at a moment. CP times trains to the half minute. */
export function lisbonClock(at: Date): { hm: string; half: boolean } {
  const [h, m, s] = clock(LISBON, at).split(":");
  return { hm: `${h}:${m}`, half: s === "30" };
}

/** The same with seconds. */
export const lisbonTimeOf = (at: Date) => clock(LISBON, at);

/** What the Player's own clock reads, or null if it agrees with Lisbon's. */
export function ownClock(now: Date, timeZone?: string): string | null {
  const own = reading(timeZone);
  return own.format(now) === LISBON.format(now) ? null : clock(own, now).slice(0, 5);
}

const DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const DATE_YEAR = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const dayName = (date: string, withYear = false) => (withYear ? DATE_YEAR : DATE).format(Date.parse(date)).replace(",", "");

export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

/** A real date, written as the timetable's are. Date.parse takes 30 February for 2 March. */
export const isDate = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) && addDays(text, 0) === text;

/** How long it still is to a moment. */
export function until(at: Date, now: Date): string {
  const min = minutesUntil(at, now);
  return min < 0 ? `left ${duration(-min * 60)} ago` : min === 0 ? "now" : `in ${duration(min * 60)}`;
}

export const minutesUntil = (at: Date, now: Date) => Math.floor(at.getTime() / MINUTE) - Math.floor(now.getTime() / MINUTE);

export function duration(seconds: number): string {
  const min = Math.round(seconds / 60), h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, "0")} min` : `${min} min`;
}

export const km = (m: number) => (m / 1000).toFixed(1);
