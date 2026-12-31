// ─────────────────────────────────────────────────────────────────────────
//  CP's timetable — the importer and the module that reads its output, together.
//
//  The feed here is made up: real station names, so that the real rules in
//  trains/assignments.yaml have something to fit, and invented trains. It goes
//  through tools/cp_timetable.py as a zip, exactly as CP's does.
// ─────────────────────────────────────────────────────────────────────────

import { afterAll, beforeAll, describe, test } from "vitest";
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import YAML from "yaml";

import { clocksOf, departures, lisbonDate, lisbonTime, trainOn } from "../src/content/timetable.ts";
import { validate } from "../tools/schema-validate.ts";
import { must, ROOT } from "./helpers.ts";

import type { Timetable, TrainAssignments } from "../schemas/types.js";

const VENV_PY = path.join(ROOT, "venv/bin/python");
const PY = fs.existsSync(VENV_PY) ? VENV_PY : "python3";
const hasPython = spawnSync(PY, ["-c", "import jsonschema, yaml"]).status === 0;
const run = promisify(execFile);

const TRAINS = new Set([
  "cp-ute-3150", "cp-uqe-2300", "cp-uqe-2400", "cp-uqe-3500", "cp-ume-3400", "cp-ute-2240", "cp-cpa-4000",
  "cp-utd-592", "cp-udd-450", "cp-0350", "cp-9630", "cp-le-5600", "cp-le-2600", "cp-ld-1400",
]);

// ── the made-up feed ──────────────────────────────────────────────────────
const STATIONS: Record<string, [name: string, lat: number, lon: number]> = {
  ori: ["Lisboa Oriente", 38.768, -9.099],
  cac: ["Agualva -  Cacem", 38.767, -9.298],
  sin: ["Sintra", 38.799, -9.386],
  cam: ["Porto Campanha", 41.149, -8.585],
  mar: ["Marco de Canaveses", 41.185, -8.148],
  reg: ["Regua", 41.157, -7.788],
  cab: ["Casa Branca", 38.499, -8.149],
  bej: ["Beja", 38.022, -7.862],
  far: ["Faro", 37.019, -7.94],
  olh: ["Olhao", 37.03, -7.84],
  sod: ["Cais do Sodre", 38.706, -9.145],
  cas: ["Cascais", 38.7, -9.418],
};
const DAILY = "1111111", WEEKDAYS = "1111100", SUNDAYS = "0000001", NEVER = "0000000";

interface MadeUpTrip {
  number: number;
  category: string;
  week: string;
  from?: string;
  to?: string;
  except?: string[];
  also?: string[];
  /** station, arrival, departure */
  stops: [string, string, string][];
}
const TRIPS: MadeUpTrip[] = [
  { number: 101, category: "AP", week: WEEKDAYS, except: ["20270610"], stops: [["ori", "08:09", "08:09"], ["cam", "10:58", "10:58"]] },
  { number: 529, category: "IC", week: DAILY, stops: [["ori", "22:30", "22:30"], ["cam", "25:55", "25:55"]] },
  { number: 581, category: "IC", week: DAILY, stops: [["cab", "10:20", "10:20"], ["bej", "11:12", "11:12"]] },
  { number: 777, category: "R", week: NEVER, also: ["20270610"], stops: [["far", "09:00", "09:00"], ["olh", "09:09", "09:09"]] },
  { number: 40891, category: "IR", week: DAILY, stops: [["mar", "08:40", "08:40"], ["reg", "11:00", "11:00"]] },
  { number: 18900, category: "U", week: DAILY, stops: [["ori", "00:20", "00:20"], ["cac", "00:50:30", "00:51:30"], ["sin", "01:05", "01:05"]] },
  { number: 18901, category: "U", week: DAILY, stops: [["sin", "23:50", "23:50"], ["cac", "24:03:30", "24:04"], ["ori", "24:35", "24:35"]] },
  { number: 18903, category: "U", week: SUNDAYS, stops: [["ori", "12:00", "12:00"], ["sin", "12:47", "12:47"]] },
  { number: 19001, category: "U", week: WEEKDAYS, to: "20270630", stops: [["sod", "07:30", "07:30"], ["cas", "08:10", "08:10"]] },
  { number: 19001, category: "U", week: WEEKDAYS, from: "20270701", stops: [["sod", "07:40", "07:40"], ["cas", "08:20", "08:20"]] },
];

const csv = (rows: Record<string, string | number>[]) =>
  [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).join(","))].join("\n");
const clock = (t: string) => (t.length === 5 ? `${t}:00` : t);

function writeFeed(dir: string, trips: MadeUpTrip[]): void {
  const id = (t: MadeUpTrip) => `${t.number}_${t.from ?? "20270301"}`;
  const files = {
    stops: csv(Object.entries(STATIONS).map(([k, [stop_name, stop_lat, stop_lon]]) => ({ stop_id: k, stop_name, stop_lat, stop_lon }))),
    routes: csv([...new Set(trips.map((t) => t.category))].map((c) => ({ route_id: c, route_short_name: c }))),
    trips: csv(trips.map((t) => ({ route_id: t.category, service_id: id(t), trip_id: id(t), trip_short_name: t.number }))),
    stop_times: csv(trips.flatMap((t) => t.stops.map(([stop_id, arr, dep], i) => ({
      trip_id: id(t), arrival_time: clock(arr), departure_time: clock(dep), stop_id, stop_sequence: i, shape_dist_traveled: i * 1200,
    })))),
    calendar: csv(trips.map((t) => {
      const [monday, tuesday, wednesday, thursday, friday, saturday, sunday] = t.week;
      return { service_id: id(t), monday, tuesday, wednesday, thursday, friday, saturday, sunday, start_date: t.from ?? "20270301", end_date: t.to ?? "20271130" };
    })),
    calendar_dates: csv(trips.flatMap((t) => [
      ...(t.except ?? []).map((date) => ({ service_id: id(t), date, exception_type: 2 })),
      ...(t.also ?? []).map((date) => ({ service_id: id(t), date, exception_type: 1 })),
    ])),
  };
  const names = Object.entries(files).map(([name, text]) => {
    fs.writeFileSync(path.join(dir, `${name}.txt`), text);
    return `${name}.txt`;
  });
  const zipped = spawnSync(PY, ["-m", "zipfile", "-c", "gtfs.zip", ...names], { cwd: dir });
  assert.equal(zipped.status, 0, String(zipped.stderr));
  const near = (name: string, lat: number, lon: number) => ({ lat, lon, tags: { name } });
  fs.writeFileSync(path.join(dir, "osm-stations.json"), JSON.stringify({
    elements: [near("Agualva-Cacém", 38.767, -9.2981), near("Porto - Campanhã", 41.1491, -8.585), near("Régua", 41.157, -7.788), near("Olhão", 37.03, -7.84),
      near("Lisboa - Oriente", 38.768, -9.099), near("Sintra", 38.799, -9.386), near("Marco de Canaveses", 41.185, -8.148), near("Casa Branca", 38.499, -8.149),
      near("Beja", 38.022, -7.862), near("Faro", 37.019, -7.94), near("Cais do Sodré", 38.706, -9.145)],   // no Cascais
  }));
}

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "cp-timetable-"));
// No test may reach CP: the address is a dead one unless a test gives its own.
const importFeed = (dir: string, ...given: string[]) => run(PY, ["tools/cp_timetable.py", ...given, "--dir", dir], { cwd: ROOT });
const at = (d: Date | null) => must(d, "a time").toISOString();

test("the assignment rules are valid, and name only known trains", () => {
  const rules: TrainAssignments = YAML.parse(fs.readFileSync(path.join(ROOT, "trains/assignments.yaml"), "utf8"));
  assert.deepEqual(validate("assignments", rules), []);
  for (const r of rules.rules) assert.ok(TRAINS.has(r.train), `rule "${r.id}" names ${r.train}`);
});

test("Lisbon time holds through the year and on the days the clocks change", () => {
  assert.equal(at(lisbonTime("2027-01-13", "08:00")), "2027-01-13T08:00:00.000Z");
  assert.equal(at(lisbonTime("2027-07-14", "08:00")), "2027-07-14T07:00:00.000Z");
  assert.equal(at(lisbonTime("2027-03-28", "00:59")), "2027-03-28T00:59:00.000Z");
  assert.equal(at(lisbonTime("2027-03-28", "02:00")), "2027-03-28T01:00:00.000Z");
  assert.equal(at(lisbonTime("2027-03-28", "01:30")), at(lisbonTime("2027-03-28", "02:30")), "the skipped hour reads as the hour after");
  assert.equal(at(lisbonTime("2027-10-31", "01:30")), "2027-10-31T00:30:00.000Z", "the repeated hour reads as the first");
  assert.equal(at(lisbonTime("2027-10-31", "02:00")), "2027-10-31T02:00:00.000Z");
  assert.equal(lisbonDate(new Date("2027-07-13T23:30:00Z")), "2027-07-14");

  const tokyo = clocksOf({ timeZone: "Asia/Tokyo" });
  assert.equal(at(tokyo.moment("2027-01-13", "07:35")), "2027-01-12T22:35:00.000Z");
  assert.equal(tokyo.date(new Date("2027-01-12T15:00:00Z")), "2027-01-13");
  assert.equal(tokyo.time(new Date("2027-01-12T22:35:20Z")), "07:35:20");
});

describe.skipIf(!hasPython)("a made-up feed", () => {
  const dir = temp();
  let tt: Timetable, printed: string;
  beforeAll(async () => {
    writeFeed(dir, TRIPS);
    printed = (await importFeed(dir)).stdout;
    tt = JSON.parse(fs.readFileSync(path.join(dir, "timetable.json"), "utf8"));
  });
  afterAll(() => fs.rmSync(dir, { recursive: true }));

  const board = (station: string, date: string, from = "00:00", next = "24:00") => {
    const end = next === "24:00" ? lisbonTime(new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10), "00:00") : lisbonTime(date, next);
    return departures(tt, station, lisbonTime(date, from), end).map((d) => d.number);
  };

  test("the output is valid and says which day's feed it is", () => {
    assert.deepEqual(validate("timetable", tt), []);
    assert.match(tt.feed.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(printed.includes(`feed of ${tt.feed.date}`));
    assert.deepEqual([tt.feed.from, tt.feed.to], ["2027-03-01", "2027-11-30"]);
  });

  test("every trip has a known train, and a bus is marked as one", () => {
    assert.equal(tt.trips.length, TRIPS.length);
    const got = Object.fromEntries(tt.trips.map((t) => [t.number, tt.assignments[t.assignment]]));
    for (const a of Object.values(got)) assert.ok(TRAINS.has(a.train), a.train);
    assert.deepEqual(Object.entries(got).map(([n, a]) => [Number(n), a.train, a.assumed, a.bus]), [
      [101, "cp-cpa-4000", false, false],
      [529, "cp-le-5600", false, false],
      [581, "cp-udd-450", false, false],
      [777, "cp-ute-2240", false, false],
      [18900, "cp-uqe-2300", true, false],
      [18901, "cp-uqe-2300", true, false],
      [18903, "cp-uqe-2300", true, false],
      [19001, "cp-ute-3150", true, false],
      [40891, "cp-utd-592", true, true],
    ]);
  });

  test("station names get their accents from the map, and one it lacks is named", () => {
    const names = Object.fromEntries(tt.stations.map((s) => [s.id, s.name]));
    assert.equal(names.cac, "Agualva - Cacém");
    assert.equal(names.cam, "Porto Campanhã");
    assert.equal(names.cas, "Cascais");
    assert.deepEqual(printed.split("\n").filter((l) => l.startsWith("not on the map")), ["not on the map, so without accents: Cascais in Cascais"]);
  });

  test("a calendar exception removes a train, and another adds one", () => {
    assert.ok(trainOn(tt, 101, "2027-06-09"));
    assert.equal(trainOn(tt, 101, "2027-06-10"), null, "Portugal Day, a Thursday");
    assert.equal(trainOn(tt, 101, "2027-06-12"), null, "a Saturday");
    assert.deepEqual(board("far", "2027-06-09"), []);
    assert.deepEqual(board("far", "2027-06-10"), [777]);
    assert.equal(trainOn(tt, 101, "2028-01-05"), null, "past the end of the feed");
  });

  test("a train number finds the version that runs on the day", () => {
    assert.equal(at(must(trainOn(tt, 19001, "2027-06-30"), "June's").calls[0].dep), "2027-06-30T06:30:00.000Z");
    assert.equal(at(must(trainOn(tt, 19001, "2027-07-01"), "July's").calls[0].dep), "2027-07-01T06:40:00.000Z");
  });

  test("the board lists what leaves, in order, and not what only arrives", () => {
    assert.deepEqual(board("ori", "2027-06-09"), [18900, 101, 529]);
    assert.deepEqual(board("ori", "2027-06-13"), [18900, 18903, 529], "a Sunday");
    assert.deepEqual(board("ori", "2027-06-09", "08:09", "22:30"), [101], "the first moment counts and the last does not");
    assert.deepEqual(board("bej", "2027-06-09"), []);
    assert.throws(() => board("nowhere", "2027-06-09"), /no station "nowhere"/);
  });

  test("a train that calls after midnight is on the next day's board", () => {
    const [first] = departures(tt, "cac", lisbonTime("2027-06-10", "00:00"), lisbonTime("2027-06-10", "00:30"));
    assert.deepEqual([first.number, first.date, at(first.at), first.to.name], [18901, "2027-06-09", "2027-06-09T23:04:00.000Z", "Lisboa Oriente"]);
    assert.deepEqual(board("cac", "2027-03-01"), [18900], "nothing runs the night before the feed starts");
  });

  test("one train gives its calls, with arrivals and departures to the half minute", () => {
    const { calls } = must(trainOn(tt, 18900, "2027-04-05"), "18900");
    assert.deepEqual(calls.map((c) => [c.station.name, c.m, c.arr?.toISOString().slice(11, 19) ?? null, c.dep?.toISOString().slice(11, 19) ?? null]), [
      ["Lisboa Oriente", 0, null, "23:20:00"],
      ["Agualva - Cacém", 1200, "23:50:30", "23:51:30"],
      ["Sintra", 2400, "00:05:00", null],
    ]);
  });

  test("a run keeps its length across a clock change, and the small hours leave by the clock", () => {
    const span = (n: number, date: string) => {
      const { calls } = must(trainOn(tt, n, date), `${n} on ${date}`);
      return [at(calls[0].dep), at(calls[calls.length - 1].arr)];
    };
    assert.deepEqual(span(529, "2027-03-27"), ["2027-03-27T22:30:00.000Z", "2027-03-28T01:55:00.000Z"]);
    assert.deepEqual(span(529, "2027-10-30"), ["2027-10-30T21:30:00.000Z", "2027-10-31T00:55:00.000Z"]);
    assert.deepEqual(span(18900, "2027-03-28"), ["2027-03-28T00:20:00.000Z", "2027-03-28T01:05:00.000Z"]);
    assert.deepEqual(span(18900, "2027-10-31"), ["2027-10-30T23:20:00.000Z", "2027-10-31T00:05:00.000Z"]);
    assert.deepEqual(board("ori", "2027-03-28"), [18900, 18903, 529]);
    assert.deepEqual(board("ori", "2027-10-31"), [18900, 18903, 529]);
  });
});

test.skipIf(!hasPython)("a trip that no rule fits is left out and named", async () => {
  const dir = temp();
  writeFeed(dir, [...TRIPS, { number: 5, category: "U", week: DAILY, stops: [["far", "09:00", "09:00"], ["olh", "09:09", "09:09"]] }]);
  await assert.rejects(importFeed(dir), (e: { code: number; stdout: string }) =>
    e.code === 1 && e.stdout.includes("U 5 09:00:00 Faro - Olhao: no rule in trains/assignments.yaml fits it"));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "timetable.json"), "utf8")).trips.length, TRIPS.length);
  fs.rmSync(dir, { recursive: true });
});

test.skipIf(!hasPython)("a downloaded feed replaces the copy, unless it is broken, and is asked for when there is none", async () => {
  const dir = temp();
  writeFeed(dir, TRIPS);
  const copy = path.join(dir, "gtfs.zip"), given = path.join(dir, "download.zip"), broken = path.join(dir, "broken.zip");
  fs.renameSync(copy, given);
  fs.writeFileSync(broken, "<html>");

  await assert.rejects(importFeed(dir), (e: { stderr: string }) => e.stderr.includes("download https://publico.cp.pt/gtfs/gtfs.zip in a browser"));
  await importFeed(dir, given);
  assert.deepEqual(fs.readFileSync(copy), fs.readFileSync(given));
  await assert.rejects(importFeed(dir, broken), (e: { stderr: string }) => e.stderr.includes("is not a timetable feed"));
  assert.deepEqual(fs.readFileSync(copy), fs.readFileSync(given));
  await importFeed(dir);
  fs.rmSync(dir, { recursive: true });
});
