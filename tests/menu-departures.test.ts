// What leaves a station next, the stations a name can mean and the words for times, on a
// small made-up timetable: 1 June 2027, a Tuesday, to 4 June, unless a test says otherwise.

import { afterEach, describe, test, vi } from "vitest";
import assert from "node:assert/strict";

import { MissingFile } from "../src/content/fetch-json.ts";
import { serviceHref } from "../src/content/hrefs.ts";
import { clocksOf, departures, lisbonDate, lisbonTime, loadTimetable, nextDeparture, trainOn } from "../src/content/timetable.ts";
import { clockAt, duration, isDate, openBoard, until, wayFrom } from "../src/shell/board.ts";
import { validate } from "../tools/schema-validate.ts";

import type { Timetable } from "../schemas/types.js";

const NAMES = ["Porto São Bento", "Porto Campanhã", "Évora", "Vila Nova de Gaia - Devesas", "São Pedro do Estoril", "Alcântara - Terra", "Santos", "Lisboa Oriente", "São Bento de Cima"];
const [SBENTO, CAMPANHA, EVORA, GAIA, , , SANTOS, ORIENTE] = NAMES.keys();
const id = (station: number) => `s${station}`;

/** Half minutes since midnight. */
const at = (clock: string) => { const [h, m, s = 0] = clock.split(":").map(Number); return h * 120 + m * 2 + s / 30; };

interface Trip { number: number; category?: string; leaves: string; stations: number[]; days?: string; bus?: boolean }

/** Every train takes ten minutes and 10 km from call to call, and stands for half a minute. */
function timetable(trips: Trip[], from = "2027-06-01", days = 4): Timetable {
  return {
    feed: { date: "2027-05-31", url: "https://example.org/", from, to: new Date(Date.parse(from) + (days - 1) * 86_400_000).toISOString().slice(0, 10) },
    credits: "made up",
    stations: NAMES.map((name, i) => ({ id: id(i), name, lat: 39, lon: -8 })),
    patterns: trips.map((t) => ({ stations: t.stations, m: t.stations.map((_, i) => i * 10_000) })),
    timings: trips.map((t, pattern) => ({ pattern, arr: t.stations.map((_, i) => i * 21 - (i ? 1 : 0)), dep: t.stations.map((_, i) => i * 21 - (i === t.stations.length - 1 ? 1 : 0)) })),
    calendars: trips.map((t) => t.days ?? "1".repeat(days)),
    assignments: [{ id: "train", train: "it", assumed: true, bus: false }, { id: "bus", train: "it", assumed: true, bus: true }],
    trips: trips.map((t, i) => ({ number: t.number, category: (t.category ?? "R") as "R", start: at(t.leaves), timing: i, calendar: i, assignment: t.bus ? 1 : 0 })),
  };
}

const ALL_DAY: Trip[] = [
  { number: 3, leaves: "08:30:30", stations: [SBENTO, CAMPANHA] },
  { number: 1, leaves: "08:10", stations: [SBENTO, CAMPANHA, GAIA], bus: true },
  { number: 2, leaves: "08:10", stations: [SBENTO, GAIA] },
  { number: 4, leaves: "23:50", stations: [ORIENTE, SBENTO, CAMPANHA] },
  { number: 5, leaves: "12:00", stations: [EVORA, SANTOS], days: "1001" },
];
const DAY = 86_400_000, lisbonClock = (at: Date) => clockAt(clocksOf({}), at);
/** What leaves in the day from a moment on, as Drive lists it. */
const leaving = (tt: Timetable, station: number, from: Date) => departures(tt, id(station), from, new Date(from.getTime() + DAY));

test("the made-up timetable is a valid one", () => {
  assert.deepEqual(validate("timetable", timetable(ALL_DAY)), []);
});

describe("what leaves next", () => {
  const tt = timetable(ALL_DAY), numbers = (station: number, date: string, time: string) => leaving(tt, station, lisbonTime(date, time)).map((d) => d.number);

  test("is in order of time, then of number, for 24 hours, without the trains that end there", () => {
    assert.deepEqual(numbers(SBENTO, "2027-06-01", "08:00"), [1, 2, 3, 4]);
    assert.deepEqual(numbers(GAIA, "2027-06-01", "08:00"), []);
  });

  test("moves on as time passes, and tomorrow's joins the end", () => {
    const rows = (time: string) => leaving(tt, SBENTO, new Date(`2027-06-01T${time}+01:00`)).map((d) => `${d.number} ${lisbonDate(d.at).slice(-2)}`);
    assert.deepEqual(rows("08:10:00"), ["1 01", "2 01", "3 01", "4 02"]);
    assert.deepEqual(rows("08:10:01"), ["3 01", "4 02", "1 02", "2 02"]);
    assert.deepEqual(rows("08:31:00"), ["4 02", "1 02", "2 02", "3 02"]);
  });

  test("after midnight belongs to the next day, under the date CP runs it", () => {
    const [night] = leaving(tt, SBENTO, lisbonTime("2027-06-01", "23:59"));
    assert.deepEqual([night.number, night.date, lisbonDate(night.at), lisbonClock(night.at)], [4, "2027-06-01", "2027-06-02", "00:00"]);
  });

  test("gives the way from the station asked, not from the train's first", () => {
    const train = trainOn(tt, 1, "2027-06-01")!;
    assert.equal(wayFrom(train, 0), "21 min, 20.0 km, 1 stop on the way");
    assert.equal(wayFrom(train, 1), "10 min, 10.0 km, no stop on the way");
  });

  test("marks a bus", () => {
    assert.deepEqual(leaving(tt, SBENTO, lisbonTime("2027-06-01", "08:00")).map((d) => d.bus), [true, false, false, false]);
  });

  test("finds the next train however many days ahead, and says when there is none", () => {
    const next = (date: string) => nextDeparture(tt, id(EVORA), lisbonTime(date, "12:01"))?.toISOString() ?? null;
    assert.deepEqual(numbers(EVORA, "2027-06-01", "12:01"), []);
    assert.equal(next("2027-06-01"), "2027-06-04T11:00:00.000Z");
    assert.equal(next("2027-06-04"), null);
    assert.deepEqual(numbers(SBENTO, "2028-01-05", "08:00"), [], "a day the timetable does not cover");
  });
});

describe("on the days the clocks change", () => {
  const trips: Trip[] = [{ number: 1, leaves: "00:30", stations: [SBENTO, GAIA] }, { number: 2, leaves: "03:00", stations: [SBENTO, GAIA] }, { number: 3, leaves: "23:30", stations: [SBENTO, GAIA] }];
  const shown = (from: string, date: string) => leaving(timetable(trips, from), SBENTO, lisbonTime(date, "00:00")).map((d) => `${lisbonDate(d.at).slice(-2)} ${lisbonClock(d.at)}`);

  test("the March day has 23 hours, so the list reaches an hour into the next", () => {
    assert.deepEqual(shown("2027-03-27", "2027-03-28"), ["28 00:30", "28 03:00", "28 23:30", "29 00:30"]);
  });
  test("the October day has 25, so the list stops an hour short of its end", () => {
    assert.deepEqual(shown("2027-10-30", "2027-10-31"), ["31 00:30", "31 03:00"]);
  });
  test("the wait is in minutes that pass, not in clock readings", () => {
    assert.equal(until(lisbonTime("2027-03-28", "03:00"), lisbonTime("2027-03-28", "00:30")), "in 1 h 30 min");
    assert.equal(until(lisbonTime("2027-10-31", "03:00"), lisbonTime("2027-10-31", "00:30")), "in 3 h 30 min");
  });
});

describe("finding a station", () => {
  const board = openBoard(timetable(ALL_DAY)), found = (typed: string) => board.find(typed).map((s) => s.name);

  test("works with accents, without them, and in capitals", () => {
    for (const typed of ["evora", "Évora", "ÉVORA", "  evo "]) assert.deepEqual(found(typed), ["Évora"], typed);
    assert.deepEqual(found("campanha"), ["Porto Campanhã"]);
  });
  test("takes the start of any words of the name, in any order", () => {
    assert.deepEqual(found("bento porto"), ["Porto São Bento"]);
    assert.deepEqual(found("v n gaia"), ["Vila Nova de Gaia - Devesas"]);
    assert.deepEqual(found("alcantara-terra"), ["Alcântara - Terra"]);
    assert.deepEqual(found("ento"), [], "the middle of a word is not a start");
  });
  test("puts a name that starts with it before one that only has it", () => {
    assert.deepEqual(found("Sao Bento"), ["São Bento de Cima", "Porto São Bento"]);
  });
  test("offers the main stations before anything is typed", () => {
    assert.equal(found("")[0], "Porto São Bento");
  });
  test("finds nothing for a name that is not there", () => {
    assert.deepEqual(found("Badajoz"), []);
  });
});

describe("a timetable that is not there", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const answer = (status: number, type: string, body = "") => vi.stubGlobal("fetch", async () => new Response(body, { status, headers: { "content-type": type } }));

  test("is told apart from one that is wrong", async () => {
    answer(404, "text/plain");
    await assert.rejects(loadTimetable(), MissingFile);
    answer(200, "text/html", "<!doctype html>");
    await assert.rejects(loadTimetable(), MissingFile, "as Vite answers");
    answer(500, "text/plain");
    await assert.rejects(loadTimetable(), (e: Error) => !(e instanceof MissingFile) && e.message.includes("HTTP 500"));
    const broken = timetable(ALL_DAY);
    broken.trips[0].timing = 99;
    answer(200, "application/json", JSON.stringify(broken));
    await assert.rejects(loadTimetable(), /timetable\.json is invalid/);
  });
});

test("times and dates are written as a railway would", () => {
  assert.deepEqual(["0", "59", "3600", "11220"].map((s) => duration(Number(s))), ["0 min", "1 min", "1 h 00 min", "3 h 07 min"]);
  assert.deepEqual(["2027-02-28", "2027-02-30", "2027-2-3", "", "tomorrow"].map(isDate), [true, false, false, false, false]);
});

test("the address of a drive names the train, the date, and the stretch if there is one", () => {
  assert.equal(serviceHref(19229, "2026-12-28"), "route.html?service=19229&date=2026-12-28");
  assert.equal(serviceHref(19229, "2026-12-28", { from: "Paço de Arcos" }), "route.html?service=19229&date=2026-12-28&from=Pa%C3%A7o%20de%20Arcos");
});
