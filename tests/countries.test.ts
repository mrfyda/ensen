// Another country's trains, by the same code as Portugal's: Japan's network as it is in the
// repo, under a made-up timetable, and by Japan's signals (docs/signalling-japan.md).

import path from "node:path";

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { countryOf, PORTUGAL } from "../src/content/countries.ts";
import { timetabledService } from "../src/content/timetabled-service.ts";
import { trafficServices } from "../src/content/traffic-services.ts";
import { clocksOf, trainOn } from "../src/content/timetable.ts";
import { createTraffic } from "../src/engine/traffic.ts";
import { parseClock } from "../src/engine/service-runner.ts";
import { signsOn } from "../src/route/line-signs.ts";
import { drive } from "./drive.ts";
import { loadProfile, must } from "./helpers.ts";
import { filesOf, openSignals, readJson, trafficFor } from "./sources.ts";
import { watch } from "./traffic-check.ts";

import type { ServiceSources } from "../src/content/timetabled-service.ts";
import type { Traffic } from "../src/engine/traffic.ts";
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

  const signals = openSignals(files);
  /** The two trains from 07:54 on, with the Player in one of them or in neither; `seen` hears of every second. */
  async function morning(number: number | null, seen: (traffic: Traffic) => void): Promise<unknown[]> {
    const midnight = clocksOf(TIMETABLE).moment(DAY, "00:00"), startS = 7.9 * 3600, services = await trafficServices(sources, new Date(midnight.getTime() + startS * 1000), new Date(midnight.getTime() + 10 * 3_600_000), midnight);
    const traffic = createTraffic({ signals, services, startS, player: services.find((s) => s.number === number) }), look = watch(signals), faults: unknown[] = [];
    for (let s = 0; s < 2.2 * 3600; s++) { traffic.tick(1); faults.push(...look(traffic)); seen(traffic); }
    return faults;
  }

  test("two trains come into Nechi at once and pass each other there, each past a home signal at caution", async () => {
    let together = false;
    const shown = new Map<number, Set<string>>(), homes = signals.signals.flatMap((g, id) => (g.kind === "home" && [24, 28].includes(g.section) ? [id] : []));
    const faults = await morning(null, (traffic) => {
      together ||= traffic.trains.length === 2 && traffic.trains.every((t) => t.standing && t.calls[t.call].name === "Nechi");
      for (const id of homes) shown.set(id, (shown.get(id) ?? new Set()).add(traffic.aspect(id)));
    });
    assert.deepEqual(faults, []);
    assert.ok(together, "they were never both at Nechi");
    assert.deepEqual([...shown.values()].map((v) => [...v].sort()), [["red", "yellow"], ["red", "yellow"]], "green, with the starting signal at danger");
  });

  test("a starting signal is green or red, a distant tells what its home signal shows, and the bay at Itoigawa is never green", async () => {
    const shown = new Map<string, Set<string>>();
    await morning(null, (traffic) => signals.signals.forEach(({ kind, bay }, id) => { const what = bay ? "bay" : kind; shown.set(what, (shown.get(what) ?? new Set()).add(traffic.aspect(id))); }));
    assert.deepEqual(Object.fromEntries([...shown].map(([k, v]) => [k, [...v].sort()])), { home: ["green", "red", "yellow"], starting: ["green", "red"], distant: ["green", "yellow", "yellow-green"], bay: ["red", "yellow"] });
  });

  test("past a yellow home signal it is 45 km/h to where the train stands, told ahead; and the train rings before a signal at danger", async () => {
    const service = must(await timetabledService(sources, 1, DAY), "the train"), [run] = service.runs, { traffic, player } = await trafficFor(sources, signals, service);
    const { finished, events, scorecard } = drive(run, service.unit.physics, undefined, { traffic, run: 0, offsetS: player.runs[0].calls[0].depS! - parseClock(run.runner.anchor.wallClock) });
    assert.ok(finished);
    assert.deepEqual(events.filter((e) => e.type === "confirm" && e.kind === "ats").map((e) => e.ok), [true], "once, before Nechi");
    assert.deepEqual([scorecard.signals!.passed, events.filter((e) => e.type === "eb").length], [0, 0]);
    const other = (await trafficFor(sources, signals, service)).traffic, nechi = run.calls.find((c) => c.station.id === "nechi")!, home = run.sections.map((s) => signals.signals.filter((g) => g.kind === "home" && g.section * g.facing === s.id).map((g) => s.fromM + g.at)).flat().find((m) => m > nechi.posM - 400 && m < nechi.posM)!;
    for (const m of [home - 600, home + 50]) {
      other.tick(1, { run: 0, noseM: run.originM + m, vel: 10 });
      const [slow] = other.speeds();
      assert.deepEqual([slow.kmh, slow.why, Math.round(slow.fromM), Math.round(slow.toM)], [45, "caution", Math.round(home - m), Math.round(nechi.posM - m)]);
    }
  });

  test("the signs of a run: where a limit begins, where to stand, and what is there whoever comes", async () => {
    const [run] = must(await timetabledService(sources, 1, DAY), "the train").runs, signs = signsOn(run, 1, signals), of = (kind: string) => signs.filter((g) => g.kind === kind);
    assert.deepEqual(of("limit").map((g) => g.says), [[85], [65]]);
    assert.deepEqual(of("stop").map((g) => [g.says[0], g.posM]), run.calls.map((c) => [1, c.posM]));
    assert.deepEqual(of("km").map((g) => g.says[0]), Array.from({ length: 35 }, (_, i) => 71 + i));
    assert.ok(of("slope").every((g) => g.says.every((v) => Math.abs(v) <= 26)), "steeper than the line");
    const count = (kind: string) => signals.signals.filter((g) => g.kind === kind).length;
    assert.ok(signals.signals.every((g) => g.assumed), "no source places one");
    assert.deepEqual([count("block"), count("home"), count("distant")], [0, 6, 6], "a distant for every home signal, and none between stations");
  });
});
