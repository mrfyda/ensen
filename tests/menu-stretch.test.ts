// What of a stretch can be told without a browser: which calls it can go from and to, what is
// said of it, the address of the drive, its line on the map, and that the drive takes it.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, test } from "vitest";

import { PORTUGAL } from "../src/content/countries.ts";
import { bookedOn, comingOf } from "../src/content/route-package.ts";
import { clocksOf } from "../src/content/timetable.ts";
import { createServiceRunner } from "../src/engine/service-runner.ts";
import { deedOf, SAID, SAID_IN } from "../src/shell/keys.ts";
import { bookedOf, endFrom, goneOnFrom, openTo, stretchNamed, wayBetween } from "../src/shell/stretch.ts";
import { wayTo } from "../src/shell/to-the-cab.ts";
import { cut, from, unstepped } from "../src/shell/ways.ts";

import type { RouteMeta } from "../schemas/types.js";
import type { Train } from "../src/shell/railway.ts";

const read = <T>(file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8")) as T;
const ROUTES = readdirSync(new URL("../routes", import.meta.url)).filter((d) => existsSync(new URL(`../routes/${d}/meta.json`, import.meta.url)));

/** Every ten minutes and 10 km it calls, and stands for a minute: Alfa 10:00, Bravo 10:10 to 10:11, and so on. */
const NAMES = ["Alfa", "Bravo", "Charlie", "Delta", "Eco"], MIN = 60_000, began = Date.parse("2027-01-12T10:00:00Z");
const train = {
  number: 7, date: "2027-01-12", category: "R", rail: { country: PORTUGAL, clocks: clocksOf({}) },
  calls: NAMES.map((name, i) => ({ station: { id: `s${i}`, name, lat: 39, lon: -8 }, m: i * 10_000, arr: i ? new Date(began + i * 10 * MIN) : null, dep: i < NAMES.length - 1 ? new Date(began + (i * 10 + (i ? 1 : 0)) * MIN) : null })),
} as unknown as Train;
const calls = bookedOf(train.calls, train.rail.clocks);

describe("a stretch", () => {
  test("always goes from a call to a later one", () => {
    assert.deepEqual(openTo("on", { at: 1, to: 3 }, 5), [0, 3]);
    assert.deepEqual(openTo("off", { at: 1, to: 3 }, 5), [2, 5]);
  });
  test("is read from an address only if the train can be driven so", () => {
    assert.deepEqual(stretchNamed(NAMES, "Bravo", "Delta"), { at: 1, to: 3 });
    assert.deepEqual(stretchNamed(NAMES), { at: 0, to: 4 });
    for (const [a, b] of [["Delta", "Bravo"], ["Bravo", "Bravo"], ["Foxtrot", "Delta"], ["Alfa", "Foxtrot"], ["Eco", undefined]]) assert.equal(stretchNamed(NAMES, a, b), null, `${a} to ${b}`);
  });
  test("says how long it takes, how far it is and how often it stops", () => {
    assert.equal(wayBetween(calls, 0, 4), "40 min, 40.0 km, 3 stops on the way");
    assert.equal(wayBetween(calls, 1, 2), "9 min, 10.0 km, no stop on the way");
    assert.deepEqual([calls[1].arr, calls[1].dep, calls[0].arr, calls[4].dep], ["10:10", "10:11", null, null]);
  });
});

describe("the address of a drive", () => {
  const PLAIN = "route.html?service=7&date=2027-01-12", BACK = "&back=drive%2Fs";
  test("names where one gets off only if that is before the last stop, and so does the way back", () => {
    assert.equal(wayTo(train, 0).href, `${PLAIN}${BACK}0%2F7%2F2027-01-12`);
    assert.equal(wayTo(train, 1, undefined, 4).href, `${PLAIN}&from=Bravo${BACK}1%2F7%2F2027-01-12`);
    const way = wayTo(train, 1, undefined, 3);
    assert.equal(way.href, `${PLAIN}&from=Bravo&to=Delta${BACK}1%2F7%2F2027-01-12%2Fs3`);
    assert.equal(way.back, "index.html#drive/s1/7/2027-01-12/s3");
    assert.equal(way.coming.title, "10:11 Delta");
  });
  test("from another stop keeps the end, unless one goes on from there or beyond it", () => {
    assert.deepEqual([0, 1, 2, 3].map((call) => goneOnFrom(calls, call, 2)), [{ from: null, to: "Charlie" }, { from: "Bravo", to: "Charlie" }, { from: "Charlie", to: null }, { from: "Delta", to: null }]);
    assert.deepEqual(goneOnFrom(calls, 3, 4), { from: "Delta", to: null });
    assert.equal(endFrom(3, 2, 4), 4);
  });
});

test("keys: minus chooses less of a way, and nothing else does", () => {
  for (const screen of ["drive", "cab-rides"] as const) assert.equal(deedOf(screen, "-"), "part");
  assert.deepEqual(["ArrowLeft", "ArrowRight"].map((key) => deedOf("cab-rides", key)), ["earlier", "later"]);
  assert.match(SAID.drive, /− get off sooner/);
  assert.match(SAID_IN.ride, /− part of it/);
});

test("the line on the map ends where one gets off", () => {
  const way = { lon: [0, 1, 2, 3, 4], lat: [0, 0, 0, 0, 0], m: [0, 10, 20, 30, 40], at: [0, 20, 40] };
  assert.deepEqual(from(way, 5, 25), { lon: [0.5, 1, 2, 2.5], lat: [0, 0, 0, 0] });
  assert.deepEqual(from(way, 12, 18), { lon: [1.2, 1.8], lat: [0, 0] });
  assert.deepEqual(from(way, 30), { lon: [3, 4], lat: [0, 0] });
  const pieces = cut(way, { lon: 0.5, lat: 0.1 }, { lon: 2.5, lat: -0.1 });
  assert.deepEqual(pieces.map(({ lon }) => lon), [[0, 0.5], [0.5, 1, 2, 2.5], [2.5, 3, 4]]);
});

describe("a stretch of a filmed ride", () => {
  const lines = read<Record<string, [number[], number[]]>>("assets/map/films.json");
  for (const id of ROUTES) test(`${id}: every two of its calls make a drive that ends at the second`, () => {
    const meta = read<RouteMeta>(`routes/${id}/meta.json`), calls = bookedOn(meta), last = calls.length - 1;
    assert.deepEqual([calls[0].name, calls[last].name], [meta.stations[0].name, meta.stations.at(-1)!.name]);
    for (let at = 0; at < last; at++) for (let to = at + 1; to <= last; to++) {
      const runner = createServiceRunner({ stations: meta.stations, anchor: meta.anchor, posAtSourceT: (t) => 10 * t, startAt: calls[at].name, endAt: calls[to].name }), { stations } = runner.scorecard();
      assert.deepEqual([stations[0].name, stations.at(-1)!.name], [calls[at].name, calls[to].name]);
      assert.equal(stations[0].dep!.scheduledClock!.slice(0, 5), calls[at].dep);
      assert.equal(stations.at(-1)!.arr!.scheduledClock!.slice(0, 5), calls[to].arr);
    }
    // And its piece of the line is about as long as it. Campolide is 1.4 km on in the stop table, and 3.6 on the map.
    const line = { lon: unstepped(lines[id][0], 1e-5), lat: unstepped(lines[id][1], 1e-5) }, place = (name: string) => { const { lat, lon } = meta.stations.find((s) => s.name === name)!; return { lat: lat!, lon: lon! }; };
    for (let at = 0; at < last; at++) {
      const [, piece] = cut(line, place(calls[at].name), place(calls[at + 1].name)), km = Array.from(piece.lon).slice(1).reduce((sum, lon, i) => sum + Math.hypot((lon - piece.lon[i]) * 111.3 * Math.cos((piece.lat[i] * Math.PI) / 180), (piece.lat[i + 1] - piece.lat[i]) * 111.3), 0);
      assert.ok(Math.abs(km - (calls[at + 1].m - calls[at].m) / 1000) < 2.5, `${calls[at].name} to ${calls[at + 1].name}: ${km.toFixed(1)} km of line, ${(calls[at + 1].m - calls[at].m) / 1000} of way`);
    }
  });
  test("is called by its own ends on the way in", () => {
    const meta = read<RouteMeta>("routes/alcantara-castanheira/meta.json");
    assert.equal(comingOf(meta, "it").title, "Alcântara-Terra – Castanheira do Ribatejo");
    assert.equal(comingOf(meta, "it", { from: "Oriente" }).title, "Oriente – Castanheira do Ribatejo");
  });
});
