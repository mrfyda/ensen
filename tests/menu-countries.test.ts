// The menu with more than one country: a station of any of them by either of its names, trains
// by the clocks of their own country, whatever the date is there, and their ways on the map.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, test, vi } from "vitest";

import { COUNTRIES, countryOf, PORTUGAL } from "../src/content/countries.ts";
import { departures } from "../src/content/timetable.ts";
import { clockAt } from "../src/shell/board.ts";
import { doing, isOut, nameOf, nextOut, outAt, whereIs } from "../src/shell/out.ts";
import { found, loadRailway, openRailway, railwayOf, trainIn, trainsAbout } from "../src/shell/railway.ts";
import { wayTo } from "../src/shell/to-the-cab.ts";
import { placeOn, Ways } from "../src/shell/ways.ts";

import type { NetworkPaths, Timetable } from "../schemas/types.js";
import type { Railway } from "../src/shell/railway.ts";
import type { Track } from "../src/shell/ways.ts";

const text = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), read = <T>(file: string) => JSON.parse(text(file)) as T;
const JAPAN = countryOf("japan"), at = (time: string) => Date.parse(time);

/** Portugal's, with two stations and one train, which leaves at 21:00. */
const HERE = openRailway(PORTUGAL, {
  feed: { date: "2026-12-31", url: "https://example.org/", from: "2026-12-31", to: "2027-01-01" }, credits: "made up",
  stations: [{ id: "itaqua", name: "Ítaca do Sul", lat: 39, lon: -8 }, { id: "nelas", name: "Nelas", lat: 40, lon: -8 }],
  patterns: [{ stations: [0, 1], m: [0, 9000] }], timings: [{ pattern: 0, arr: [0, 20], dep: [0, 20] }], calendars: ["11"],
  assignments: [{ id: "it", train: "it", units: 1, assumed: false, bus: false }], trips: [{ number: 420, category: "R", start: 2520, timing: 0, calendar: 0, assignment: 0 }],
} satisfies Timetable);

let japan: Railway;
beforeAll(async () => {
  vi.stubGlobal("fetch", async (file: string) => new Response(text(file), { headers: { "content-type": "application/json" } }));
  assert.equal(railwayOf(JAPAN), null, "nothing of it is there before it is asked for");
  japan = await loadRailway(JAPAN);
  vi.unstubAllGlobals();
});
afterEach(() => { vi.useRealTimers(); });

describe("finding a station", () => {
  const names = (here: Railway, typed: string) => found(here, typed).map(({ station }) => station.name);

  test("of Japan by its name in Latin letters, with the long mark and without, and in Japanese", () => {
    for (const typed of ["Itoigawa", "itoi", "ITOIGAWA ", "糸魚川", "糸"]) assert.deepEqual(names(HERE, typed), ["Itoigawa"], typed);
    for (const typed of ["Kubiki-Ono", "kubiki ono", "Kubiki-Ōno", "Kubiki-O\u0304no", "頸城大野"]) assert.deepEqual(names(HERE, typed), ["Kubiki-Ōno"], typed);
    assert.deepEqual(names(HERE, "otari").sort(), ["Kita-Otari", "Minami-Otari"]);
    assert.deepEqual(names(HERE, "東京"), []);
  });
  test("those of the country one is in come first, and all of them before anything is typed", () => {
    assert.deepEqual(names(HERE, "it"), ["Ítaca do Sul", "Itoigawa"]);
    assert.deepEqual(names(japan, "it"), ["Itoigawa"], "Portugal's are not read here");
    assert.deepEqual(names(HERE, "ne"), ["Nelas", "Nechi"]);
    assert.deepEqual(names(HERE, "").slice(0, 2).sort(), ["Nelas", "Ítaca do Sul"]);
    assert.equal(names(japan, "").length, 9);
  });
});

describe("a moment on two dates: 31 December in Lisbon, 1 January in Japan", () => {
  const now = at("2026-12-31T16:30:00Z");

  test("what leaves next is by the clocks and the date of its own country", () => {
    const [first] = departures(japan.timetable, "itoigawa", new Date(now), new Date(now + 86_400_000));
    assert.deepEqual([first.number, first.date, clockAt(japan.clocks, first.at), first.at.toISOString()], [420, "2027-01-01", "06:00", "2026-12-31T21:00:00.000Z"]);
    assert.equal(clockAt(HERE.clocks, first.at), "21:00");
    assert.equal(japan.clocks.date(new Date(now)), "2027-01-01");
    assert.equal(HERE.clocks.date(new Date(now)), "2026-12-31");
  });
  test("two trains of one number at one moment are told apart, and lead into a drive each in its country", () => {
    const [here, there] = [trainIn(HERE, 420, "2026-12-31")!, trainIn(japan, 420, "2027-01-01")!];
    assert.equal(here.calls[0].dep!.getTime(), there.calls[0].dep!.getTime());
    assert.deepEqual([here, there].map((t) => `${nameOf(t)}. ${doing(t, now)}`), ["Regional 420. Leaves Ítaca do Sul at 21:00.", "Local 420. Leaves Itoigawa at 06:00."]);
    assert.deepEqual([here, there].map((t) => wayTo(t, 0)).map(({ href, back }) => [href, back]), [
      ["route.html?service=420&date=2026-12-31&back=drive%2Fitaqua%2F420%2F2026-12-31", "index.html#drive/itaqua/420/2026-12-31"],
      ["route.html?service=420&date=2027-01-01&country=japan&back=drive%2Fjapan%2Fitoigawa%2F420%2F2027-01-01", "index.html#drive/japan/itoigawa/420/2027-01-01"],
    ]);
    assert.equal(wayTo(there, 0).coming.title, "06:00 Hiraiwa");
  });
  test("nothing is out there, and the first that will be is told also late in the evening", () => {
    assert.deepEqual(outAt(trainsAbout(japan, now), now), []);
    assert.equal(nextOut(trainsAbout(japan, now), now)!.number, 420);
    const late = at("2027-01-12T14:00:00Z");
    assert.equal(nextOut(trainsAbout(japan, late), late), null, "none of that day is left");
    assert.equal(nextOut(trainsAbout(japan, late + 86_400_000), late)!.date, "2027-01-13");
  });
  test("Japan has no summer time", () => {
    for (const date of ["2027-01-12", "2027-07-12"]) assert.equal(trainIn(japan, 420, date)!.calls[0].dep!.toISOString().slice(11, 16), "21:00", date);
  });
});

test("Japan's trains by the diagram: nineteen a day, and two that meet stand at Nechi together", () => {
  const day = trainsAbout(japan, at("2027-01-12T03:00:00Z")).filter((t) => t.date === "2027-01-12"), ends = (t: (typeof day)[number], from: string, to: string) => [from, to].map((id) => t.calls.find((c) => c.station.id === id));
  assert.equal(day.length, 19);
  let met = 0;
  for (const a of day) for (const b of day) {
    const [aFrom, aTo] = ends(a, "hiraiwa", "itoigawa"), [bFrom, bTo] = ends(b, "itoigawa", "hiraiwa");
    // Northbound with southbound, both of them between Hiraiwa and Itoigawa at some moment.
    if (!aFrom?.dep || !aTo?.arr || !bFrom?.dep || !bTo?.arr || aFrom.dep > aTo.arr || bFrom.dep > bTo.arr || aFrom.dep >= bTo.arr || bFrom.dep >= aTo.arr) continue;
    met++;
    const [x, y] = [a, b].map((t) => t.calls.find((c) => c.station.id === "nechi")!), together = Math.max(x.arr!.getTime(), y.arr!.getTime());
    assert.ok(together < Math.min(x.dep!.getTime(), y.dep!.getTime()), `${a.number} and ${b.number}`);
    assert.ok([a, b].every((t) => isOut(t, together) && whereIs(t, together).standing));
  }
  assert.equal(met, 4);
});

test("every country says what the menu needs of it, and has its track on the map", () => {
  for (const c of COUNTRIES) {
    assert.ok(c.times && Object.values(c.categories).every(({ name, colour }) => name && /^#[0-9a-f]{6}$/.test(colour)), c.id);
    const file = c === PORTUGAL ? "track.json" : `track-${c.id}.json`, ways = new Ways(read<NetworkPaths>(`${c.folder}network/paths.json`), read<Track>(`assets/map/${file}`));
    assert.ok(ways.all().every(({ lon, lat }) => lon.length > 1 && lon.length === lat.length), file);
    if (c !== JAPAN) continue;
    for (const t of trainsAbout(japan, at("2027-01-12T03:00:00Z"))) {
      const way = ways.of(t.calls.map((call) => call.station.id))!;
      assert.equal(way.at.length, t.calls.length, String(t.number));
      for (const [i, { station }] of t.calls.entries()) {
        const { lat, lon } = placeOn(way, way.at[i]);
        assert.ok(Math.hypot((lat - station.lat) * 111, (lon - station.lon) * 89) < 0.2, `${t.number} at ${station.name}`);
      }
    }
  }
});
