// Another country's trains, by the same code as Portugal's: Japan's network as it is in the
// repo, under a made-up timetable, as JR West's own is not in the repo.

import path from "node:path";

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { countryOf, PORTUGAL } from "../src/content/countries.ts";
import { timetabledService } from "../src/content/timetabled-service.ts";
import { trafficServices } from "../src/content/traffic-services.ts";
import { clocksOf, trainOn } from "../src/content/timetable.ts";
import { createTraffic } from "../src/engine/traffic.ts";
import { formsOf } from "../src/route/signal-forms.ts";
import { drive } from "./drive.ts";
import { loadProfile, must } from "./helpers.ts";
import { filesOf, openSignals, readJson } from "./sources.ts";
import { watch } from "./traffic-check.ts";

import type { ServiceSources } from "../src/content/timetabled-service.ts";
import type { Timetable, TrainProfile } from "../schemas/types.js";

const DAY = "2027-01-12", files = filesOf("japan"), index = readJson(path.join(files.network, "index.json")) as ServiceSources<TrainProfile>["index"];
const LINE = ["minami-otari", "nakatsuchi", "kita-otari", "hiraiwa", "kotaki", "nechi", "kubiki-ono", "himekawa", "itoigawa"];
const NAMES = new Map(index.stops.map((s) => [s.id, s.name]));

/** Down from Minami-Otari at 08:00 and up from Itoigawa at 08:12: both are at Nechi at 08:44. Half minutes. */
const TIMETABLE: Timetable = {
  feed: { date: DAY, url: "https://example.org/", from: DAY, to: DAY }, timeZone: "Asia/Tokyo", credits: "made up",
  stations: LINE.map((id) => ({ id, name: NAMES.get(id)!, lat: 36.9, lon: 137.9 })),
  patterns: [{ stations: LINE.map((_, i) => i), m: LINE.map((_, i) => i * 4000) }, { stations: LINE.map((_, i) => 8 - i), m: LINE.map((_, i) => i * 4000) }],
  timings: [
    { pattern: 0, arr: [0, 15, 33, 51, 74, 87, 107, 119, 130], dep: [0, 16, 34, 52, 75, 94, 108, 120, 130] },
    { pattern: 1, arr: [0, 11, 23, 43, 71, 99, 123, 143, 157], dep: [0, 12, 24, 66, 72, 100, 124, 144, 157] },
  ],
  calendars: ["1"], assignments: [{ id: "it", train: "jrw-kiha120", units: 1, assumed: false, bus: false }],
  trips: [{ number: 1, category: "Local", start: 960, timing: 0, calendar: 0, assignment: 0 }, { number: 2, category: "Local", start: 984, timing: 1, calendar: 0, assignment: 0 }],
};
const sources: ServiceSources<TrainProfile> = {
  timetable: TIMETABLE, index, paths: readJson(path.join(files.network, "paths.json")),
  piece: async (id) => readJson(path.join(files.network, "pieces", `${id}.json`)), unit: async (id) => loadProfile(id),
};

test("an address without a country means Portugal, and one with a country that is not there is told what there is", () => {
  assert.equal(countryOf(null), PORTUGAL);
  assert.equal(PORTUGAL.folder, "");
  assert.equal(countryOf("japan").folder, "countries/japan/");
  assert.throws(() => countryOf("spain"), /no country "spain".*portugal and japan/);
});

describe("Japan", () => {
  test("a train leaves by the clocks of Tokyo", () => {
    assert.equal(trainOn(TIMETABLE, 1, DAY)!.calls[0].dep!.toISOString(), "2027-01-11T23:00:00.000Z");
  });

  test("its limits are the data book's, each with its source, and it stops at every platform both ways", async () => {
    for (const number of [1, 2]) {
      const service = must(await timetabledService(sources, number, DAY), "the train"), [run] = service.runs, posted = run.runner.limits!.filter((l) => !l.assumed);
      assert.equal(run.runner.anchor.wallClock, number === 1 ? "08:00:00" : "08:12:00");
      assert.ok(run.calls.every((c) => c.platform && c.fits), "a call without a platform, or too short a one");
      assert.ok(Math.abs(run.calls.at(-1)!.posM - 35_100) < 100, `${run.calls.at(-1)!.posM} m`);
      const at = (k: number) => posted.find((l) => l.fromKm * 1000 <= run.calls[k].posM + 400 && l.toKm * 1000 > run.calls[k].posM + 400)!.kmh, order = [0, 1, 2, 3, 4, 5, 6, 7].map(at);
      assert.deepEqual(order, number === 1 ? [65, 85, 85, 85, 65, 65, 65, 65] : [65, 65, 65, 65, 85, 85, 85, 65]);
      assert.ok(posted.every((l) => /Data Book 2025/.test(l.source!)));
      const { scorecard } = drive(run, service.unit.physics);
      assert.ok(scorecard.stations.every((s) => Math.abs(s.stopErrorM ?? 0) < 1), "a stop out of its place");
    }
  });

  test("two trains pass each other at Nechi, by orders and not by signals", async () => {
    const signals = openSignals(files), midnight = clocksOf(TIMETABLE).moment(DAY, "00:00"), startS = 7.9 * 3600;
    const services = await trafficServices(sources, new Date(midnight.getTime() + startS * 1000), new Date(midnight.getTime() + 10 * 3_600_000), midnight);
    const traffic = createTraffic({ signals, services, startS }), look = watch(signals), faults: unknown[] = [];
    let together = false;
    for (let s = 0; s < 2.2 * 3600; s++) {
      traffic.tick(1);
      faults.push(...look(traffic));
      together ||= traffic.trains.length === 2 && traffic.trains.every((t) => t.standing && t.calls[t.call].name === "Nechi");
    }
    assert.deepEqual(faults, []);
    assert.ok(together, "they were never both at Nechi");
    assert.deepEqual(new Set(signals.systems.map((s) => s.block)), new Set(["unsigned"]));
    const form = formsOf(signals);
    assert.ok(signals.signals.every((_, id) => form(id) === null), "a signal of Portugal's is drawn");
  });
});
