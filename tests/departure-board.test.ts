// The departure board's logic on a small made-up timetable: 1 June 2027, a
// Tuesday, to 4 June, unless a test says otherwise.

import { afterEach, describe, test, vi } from "vitest";
import assert from "node:assert/strict";

import { MissingFile } from "../src/content/fetch-json.ts";
import { serviceHref } from "../src/content/hrefs.ts";
import { lisbonTime, loadTimetable } from "../src/content/timetable.ts";
import { duration, isDate, lisbonClock, minutesUntil, openBoard, ownClock } from "../src/shell/board.ts";
import { validate } from "../tools/schema-validate.ts";

import type { RouteMeta, Timetable } from "../schemas/types.js";
import type { Film } from "../src/shell/board.ts";

const NAMES = ["Porto São Bento", "Porto Campanhã", "Évora", "Vila Nova de Gaia - Devesas", "São Pedro do Estoril", "Alcântara - Terra", "Santos", "Lisboa Oriente", "São Bento de Cima"];
const [SBENTO, CAMPANHA, EVORA, GAIA, SPEDRO, ALCANTARA, SANTOS, ORIENTE] = NAMES.keys();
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
const numbers = (board: ReturnType<typeof openBoard>, station: number, date: string, time: string) =>
  board.rows(id(station), lisbonTime(date, time)).map((r) => r.train.number);

test("the made-up timetable is a valid one", () => {
  assert.deepEqual(validate("timetable", timetable(ALL_DAY)), []);
});

describe("what leaves next", () => {
  const board = openBoard(timetable(ALL_DAY), []);

  test("is in order of time, then of number, for 24 hours, without the trains that end there", () => {
    assert.deepEqual(numbers(board, SBENTO, "2027-06-01", "08:00"), [1, 2, 3, 4]);
    assert.deepEqual(numbers(board, GAIA, "2027-06-01", "08:00"), []);
  });

  test("moves on as time passes: a train stays through its own minute, and tomorrow's joins the end", () => {
    const rows = (time: string) => board.rows(id(SBENTO), new Date(`2027-06-01T${time}+01:00`)).map((r) => `${r.key.slice(0, 1)} ${r.day.slice(-2)}`);
    assert.deepEqual(rows("08:10:59"), ["1 01", "2 01", "3 01", "4 02"]);
    assert.deepEqual(rows("08:11:00"), ["3 01", "4 02", "1 02", "2 02"]);
    assert.deepEqual(rows("08:30:59"), ["3 01", "4 02", "1 02", "2 02"]);
    assert.deepEqual(rows("08:31:00"), ["4 02", "1 02", "2 02", "3 02"]);
  });

  test("after midnight belongs to the next day, under the date CP runs it", () => {
    const [night] = board.rows(id(SBENTO), lisbonTime("2027-06-01", "23:59"));
    assert.deepEqual([night.train.number, night.train.date, night.day, lisbonClock(night.at)], [4, "2027-06-01", "2027-06-02", { hm: "00:00", half: true }]);
    assert.equal(night.key, "4/2027-06-01");
  });

  test("gives the way from the station asked, not from the train's first", () => {
    const [row] = board.rows(id(CAMPANHA), lisbonTime("2027-06-01", "08:00"));
    assert.deepEqual([row.to.name, row.via, row.more, row.m, row.seconds], ["Vila Nova de Gaia - Devesas", [], 0, 10_000, 600]);
  });

  test("marks a bus", () => {
    assert.deepEqual(board.rows(id(SBENTO), lisbonTime("2027-06-01", "08:00")).map((r) => r.train.bus), [true, false, false, false]);
  });

  test("finds the next train however many days ahead, and says when there is none", () => {
    assert.deepEqual(numbers(board, EVORA, "2027-06-01", "12:01"), []);
    assert.equal(board.next(id(EVORA), lisbonTime("2027-06-01", "12:01"))?.toISOString(), "2027-06-04T11:00:00.000Z");
    assert.equal(board.next(id(EVORA), lisbonTime("2027-06-04", "12:01")), null);
    assert.deepEqual(numbers(board, SBENTO, "2028-01-05", "08:00"), [], "a day the timetable does not cover");
  });
});

describe("on the days the clocks change", () => {
  const trips: Trip[] = [{ number: 1, leaves: "00:30", stations: [SBENTO, GAIA] }, { number: 2, leaves: "03:00", stations: [SBENTO, GAIA] }, { number: 3, leaves: "23:30", stations: [SBENTO, GAIA] }];
  const shown = (from: string, date: string) => openBoard(timetable(trips, from), []).rows(id(SBENTO), lisbonTime(date, "00:00")).map((r) => `${r.day.slice(-2)} ${lisbonClock(r.at).hm}`);

  test("the March day has 23 hours, so the board reaches an hour into the next", () => {
    assert.deepEqual(shown("2027-03-27", "2027-03-28"), ["28 00:30", "28 03:00", "28 23:30", "29 00:30"]);
  });
  test("the October day has 25, so the board stops an hour short of its end", () => {
    assert.deepEqual(shown("2027-10-30", "2027-10-31"), ["31 00:30", "31 03:00"]);
  });
  test("the wait is in minutes that pass, not in clock readings", () => {
    assert.equal(minutesUntil(lisbonTime("2027-03-28", "03:00"), lisbonTime("2027-03-28", "00:30")), 90);
    assert.equal(minutesUntil(lisbonTime("2027-10-31", "03:00"), lisbonTime("2027-10-31", "00:30")), 210);
  });
});

describe("finding a station", () => {
  const board = openBoard(timetable(ALL_DAY), []), found = (typed: string) => board.find(typed).map((s) => s.name);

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

test("a long run names a few main stops, spread along the way, and counts the others", () => {
  const stations = [ORIENTE, SANTOS, ALCANTARA, SPEDRO, EVORA, GAIA, CAMPANHA, SBENTO];
  const [row] = openBoard(timetable([{ number: 9, leaves: "09:00", stations }]), []).rows(id(ORIENTE), lisbonTime("2027-06-01", "08:00"));
  assert.equal(row.via.length + row.more, 6);
  assert.equal(row.via.length, 3);
  const places = row.via.map((name) => stations.indexOf(NAMES.indexOf(name)));
  assert.deepEqual(places, [...places].sort(), "in the order they are called at");
  for (const [i, p] of places.entries()) assert.ok(!i || p - places[i - 1] >= 2, "not next to each other");
});

describe("films", () => {
  const film = (name: string, wallClock: string, synthetic: boolean, stations: [string, boolean][]): Film => ({
    id: name, line: "line", unit: "it",
    meta: {
      service: { name, from: stations[0][0], to: stations.at(-1)![0] }, anchor: { wallClock, sourceT: 7, synthetic, source: "" },
      stations: stations.map(([station, stop], i) => ({ name: station, km: i, dep: 7 + i * 600, stop })),
    } as unknown as RouteMeta,
  });
  const trips: Trip[] = [
    { number: 1, leaves: "19:26", stations: [ALCANTARA, ORIENTE, SANTOS] },
    { number: 2, leaves: "19:56", stations: [ALCANTARA, ORIENTE, SANTOS] },
    { number: 3, leaves: "19:26", stations: [ALCANTARA, SANTOS] },
  ];
  const real = film("filmed", "19:26:00", false, [["Alcântara-Terra", true], ["Oriente", true], ["Santos", true]]);
  const special = film("special", "05:35:00", true, [["Alcântara-Terra", false], ["Santos", false]]);
  const board = openBoard(timetable(trips), [real, special]);

  test("belong to the train with the same calls at the same time, and to no other", () => {
    const rows = board.rows(id(ALCANTARA), lisbonTime("2027-06-01", "19:00"));
    assert.deepEqual(rows.map((r) => [r.train.number, r.film?.id ?? null]), [[1, "filmed"], [3, null], [2, null]]);
  });
  test("of no train in the timetable are listed at the station they start from", () => {
    assert.deepEqual(board.specials(id(ALCANTARA)).map((f) => f.id), ["special"]);
    assert.deepEqual(board.specials(id(ORIENTE)), []);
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

test("the Player's own clock is only mentioned where it differs", () => {
  const now = new Date("2027-01-13T23:30:00Z");
  assert.equal(ownClock(now, "Europe/Lisbon"), null);
  assert.equal(ownClock(now, "Europe/London"), null, "the same reading by another name");
  assert.equal(ownClock(now, "America/New_York"), "18:30");
  assert.equal(ownClock(now, "Atlantic/Azores"), "22:30");
});

test("times and dates are written as a railway would", () => {
  assert.deepEqual(["0", "59", "3600", "11220"].map((s) => duration(Number(s))), ["0 min", "1 min", "1 h 00 min", "3 h 07 min"]);
  assert.deepEqual(["2027-02-28", "2027-02-30", "2027-2-3", "", "tomorrow"].map(isDate), [true, false, false, false, false]);
});

test("the address of a drive names the train, the date, and the stretch if there is one", () => {
  assert.equal(serviceHref(19229, "2026-12-28"), "route.html?service=19229&date=2026-12-28");
  assert.equal(serviceHref(19229, "2026-12-28", { from: "Paço de Arcos" }), "route.html?service=19229&date=2026-12-28&from=Pa%C3%A7o%20de%20Arcos");
});
