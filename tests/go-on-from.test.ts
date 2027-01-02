// What of going on from another stop can be told without a browser: what is said of it, where the train is among its stops, the address of the drive, its keys, and that a filmed ride takes every one of them.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, test } from "vitest";

import { clocksOf } from "../src/content/timetable.ts";
import { createServiceRunner } from "../src/engine/service-runner.ts";
import { amongCalls, bookedOf, bookedOn, endFrom, goneOnFrom, wayBetween } from "../src/route/booked.ts";
import { deedOf, SAID } from "../src/shell/keys.ts";

import type { RouteMeta } from "../schemas/types.js";
import type { Call } from "../src/content/timetable.ts";

const ROUTES = readdirSync(new URL("../routes", import.meta.url)).filter((d) => existsSync(new URL(`../routes/${d}/meta.json`, import.meta.url)));

/** Every ten minutes and 10 km it calls, and stands for a minute: Alfa 10:00, Bravo 10:10 to 10:11, and so on. */
const NAMES = ["Alfa", "Bravo", "Charlie", "Delta", "Eco"], MIN = 60_000, began = Date.parse("2027-01-12T10:00:00Z");
const calls = bookedOf(NAMES.map((name, i) => ({
  station: { id: `s${i}`, name, lat: 39, lon: -8 }, m: i * 10_000, arr: i ? new Date(began + i * 10 * MIN) : null, dep: i < NAMES.length - 1 ? new Date(began + (i * 10 + (i ? 1 : 0)) * MIN) : null,
})) as Pick<Call, "station" | "arr" | "dep" | "m">[], clocksOf({} as Parameters<typeof clocksOf>[0]));

test("it says how long it takes from a stop, how far it is and how often it stops", () => {
  assert.equal(wayBetween(calls, 0, 4), "40 min, 40.0 km, 3 stops on the way");
  assert.equal(wayBetween(calls, 1, 2), "9 min, 10.0 km, no stop on the way");
  assert.deepEqual([calls[1].arr, calls[1].dep, calls[0].arr, calls[4].dep], ["10:10", "10:11", null, null]);
});

test("the address keeps the end, unless one goes on from there or beyond it", () => {
  assert.deepEqual([0, 1, 2, 3].map((call) => goneOnFrom(calls, call, 2)), [{ from: null, to: "Charlie" }, { from: "Bravo", to: "Charlie" }, { from: "Charlie", to: null }, { from: "Delta", to: null }]);
  assert.deepEqual(goneOnFrom(calls, 3, 4), { from: "Delta", to: null });
  assert.deepEqual([1, 2, 3].map((call) => endFrom(call, 2, 4)), [2, 4, 4]);
});

test("the train is between the stop it comes to and the one before, whatever the metres say", () => {
  assert.equal(amongCalls(calls, 3, 5000), 2.5);
  assert.deepEqual([[3, 0], [3, 10_400], [3, -4], [0, 0]].map(([next, m]) => amongCalls(calls, next, m)), [3, 2, 3, 0]);
});

test("keys: a stop on, a stop back, go and back, and nothing else but the sound", () => {
  assert.deepEqual(["ArrowRight", "ArrowLeft", "Enter", " ", "Escape", "m"].map((key) => deedOf("go-on", key)), ["next", "before", "open", "open", "leave", "music"]);
  for (const key of ["ArrowUp", "ArrowDown", "s", "p", "g", "c", "Tab"]) assert.equal(deedOf("go-on", key), null);
  assert.match(SAID["go-on"], /^← → stop .* esc back$/);
});

describe("a filmed ride goes on from every one of its stops, to every later one", () => {
  for (const id of ROUTES) test(id, () => {
    const meta = JSON.parse(readFileSync(new URL(`../routes/${id}/meta.json`, import.meta.url), "utf8")) as RouteMeta, booked = bookedOn(meta), last = booked.length - 1;
    assert.deepEqual([booked[0].name, booked[last].name], [meta.stations[0].name, meta.stations.at(-1)!.name]);
    for (let at = 0; at < last; at++) for (let to = at + 1; to <= last; to++) {
      const { stations } = createServiceRunner({ stations: meta.stations, anchor: meta.anchor, posAtSourceT: (t) => 10 * t, startAt: booked[at].name, endAt: booked[to].name }).scorecard();
      assert.deepEqual([stations[0].name, stations.at(-1)!.name], [booked[at].name, booked[to].name]);
      assert.equal(stations[0].dep!.scheduledClock!.slice(0, 5), booked[at].dep);
      assert.equal(stations.at(-1)!.arr!.scheduledClock!.slice(0, 5), booked[to].arr);
    }
  });
});
