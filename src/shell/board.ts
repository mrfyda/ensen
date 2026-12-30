// ─────────────────────────────────────────────────────────────────────────
//  BOARD — the stations a name can mean and how much of a main station each is, and the
//  words for times, days and distances. Every clock reading here is Lisbon's.
// ─────────────────────────────────────────────────────────────────────────

import type { Call, Station, TimetabledTrain } from "../content/timetable.ts";
import type { Timetable } from "../../schemas/types.js";

export type TrainWithCalls = TimetabledTrain & { calls: Call[] };

export interface Board {
  /** The stations a Player can mean by what they typed, the likeliest first; with nothing typed, the ones to start from. */
  find(typed: string): Station[];
  station(id: string): Station | undefined;
  /** How much of a main station it is: how many trains start or end there, and how many places they go to. */
  weight(id: string): number;
}

/** CP's own names for its categories. */
export const CATEGORIES: Record<string, string> = {
  AP: "Alfa Pendular", IC: "Intercidades", IR: "InterRegional", R: "Regional", U: "Urbano",
};

const MINUTE = 60_000, DAY = 86_400_000, FOUND = 10;

const words = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Every word of `typed` starts a word of `name`: "sao ben" finds Porto São Bento. */
const means = (typed: string[], name: string[]) => typed.every((t) => name.some((w) => w.startsWith(t)));

export function openBoard(tt: Timetable, _?: []): Board {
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
    find,
    station: (id) => tt.stations[byId.get(id) ?? -1],
    weight: (id) => weight[byId.get(id) ?? -1] ?? 0,
  };
}

// ── Words for times, days and distances ───────────────────────────────────
const LISBON = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Lisbon's clock at a moment. CP times trains to the half minute. */
export function lisbonClock(at: Date): { hm: string; half: boolean } {
  const [h, m, s] = lisbonTimeOf(at).split(":");
  return { hm: `${h}:${m}`, half: s === "30" };
}

/** The same with seconds. */
export const lisbonTimeOf = (at: Date) => LISBON.format(at);

const DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const DATE_YEAR = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const dayName = (date: string, withYear = false) => (withYear ? DATE_YEAR : DATE).format(Date.parse(date)).replace(",", "");

export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

/** A real date, written as the timetable's are. Date.parse takes 30 February for 2 March. */
export const isDate = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) && addDays(text, 0) === text;

/** How long it still is to a moment. */
export function until(at: Date, now: Date): string {
  const min = Math.floor(at.getTime() / MINUTE) - Math.floor(now.getTime() / MINUTE);
  return min < 0 ? `left ${duration(-min * 60)} ago` : min === 0 ? "now" : `in ${duration(min * 60)}`;
}

export function duration(seconds: number): string {
  const min = Math.round(seconds / 60), h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, "0")} min` : `${min} min`;
}

export const km = (m: number) => (m / 1000).toFixed(1);

/** How long a way takes, how far it is and how often it stops. */
export const wayOf = (seconds: number, m: number, stops: number) => `${duration(seconds)}, ${km(m)} km, ${stops ? `${stops} ${stops === 1 ? "stop" : "stops"}` : "no stop"} on the way`;
/** The way of a train from one of its calls to the last. */
export function wayFrom({ calls }: TrainWithCalls, at: number): string {
  const last = calls[calls.length - 1];
  return wayOf((last.arr!.getTime() - calls[at].dep!.getTime()) / 1000, last.m - calls[at].m, calls.length - 2 - at);
}
