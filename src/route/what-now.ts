// WHAT NOW — where a drive can be gone on from: the same train beyond a stretch, or the next one that leaves where it stands.

import { placeIn } from "../content/countries.ts";
import { serviceHref } from "../content/hrefs.ts";
import { departures, trainOn } from "../content/timetable.ts";
import { hashOf } from "../shell/addresses.ts";

import type { Country } from "../content/countries.ts";
import type { Clocks } from "../content/timetable.ts";
import type { Timetable } from "../../schemas/types.js";

export interface Way { word: string; href: string }
/** The time it takes to change trains; how soon one of the same kind is preferred to the next that leaves; and how far ahead is looked (ms). */
const MINUTE = 60_000, CHANGE = 4 * MINUTE, SOON = 45 * MINUTE, AHEAD = 26 * 60 * MINUTE;

/** From where train `number` of `date` was brought to, so many seconds late. `others` is the menu with the trains from there. */
export function whatNow({ timetable, clocks, country }: { timetable: Timetable; clocks: Clocks; country: Country }, number: number, date: string, end: string, lateS: number): { on: Way | null; others: Way } | null {
  const own = trainOn(timetable, number, date), call = own?.calls.find((c) => c.station.name === end);
  if (!own || !call) return null;
  const hour = (d: Date) => clocks.time(d).slice(0, 5), land = placeIn(country)[0], at = new Date((call.arr ?? call.dep!).getTime() + lateS * 1000);
  const others = { word: "Another train", href: `index.html#${hashOf("drive", ...placeIn(country), call.station.id, `${clocks.date(at)}T${hour(at)}`)}` };
  if (call.dep) return { on: { word: `Drive on to ${own.calls.at(-1)!.station.name}`, href: serviceHref(number, date, { country: land, from: end }) }, others };
  const leaves = departures(timetable, call.station.id, new Date(at.getTime() + CHANGE), new Date(at.getTime() + AHEAD)).filter((d) => !d.bus && d.number !== number);
  const next = leaves.find((d) => d.train === own.train && d.at.getTime() - at.getTime() < SOON) ?? leaves[0];
  return { on: next ? { word: `${hour(next.at)} to ${next.to.name}`, href: serviceHref(next.number, next.date, { country: land, from: end }) } : null, others };
}
