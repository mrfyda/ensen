// Which train stands behind the menu's first screen.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "vitest";

import { PORTUGAL } from "../src/content/countries.ts";
import { lisbonTime, trainsOn } from "../src/content/timetable.ts";
import { homeTrain, markOf, SOON_MS } from "../src/shell/home-train.ts";
import { openRailway, shownOf, trainsAbout } from "../src/shell/railway.ts";

import type { Timetable } from "../schemas/types.js";
import type { TrainWithCalls } from "../src/shell/board.ts";

const FILE = new URL("../timetable/timetable.json", import.meta.url), HAS = existsSync(FILE), DAY = "2026-12-30";
const open = () => openRailway(PORTUGAL, JSON.parse(readFileSync(FILE, "utf8")) as Timetable);
/** Numbers from 0 to 1, the same ones every time. */
function chances(): () => number { let a = 7; return () => (a = (a * 16_807) % 2_147_483_647) / 2_147_483_647; }

test.skipIf(!HAS)("Home shows a train that begins its run soon, and each time another Unit from somewhere else", () => {
  const rail = open(), chance = chances();
  for (let hour = 5; hour < 24; hour++) {
    const now = lisbonTime(DAY, `${String(hour).padStart(2, "0")}:20`).getTime(), trains = trainsAbout(rail, now + SOON_MS), units = new Set<string>(), stations = new Set<string>();
    let last = null as string | null;
    for (let i = 0; i < 40; i++) {
      const train: TrainWithCalls = homeTrain(trains, now, last, chance)!, { dep, station } = train.calls[0], wait = dep!.getTime() - now;
      assert.ok(!train.bus && wait >= 60_000 && wait <= SOON_MS, `${train.number} at ${hour}`);
      const before: string[] = last?.split("/") ?? [];
      assert.ok(train.train !== before[0] && station.id !== before[1]);
      last = markOf(train);
      units.add(train.train);
      stations.add(station.id);
    }
    assert.ok(units.size >= 4 && stations.size >= 8, `${units.size} Units from ${stations.size} stations at ${hour}`);
  }
});

test.skipIf(!HAS)("in the small hours it is the first train of the morning, and there is always one", () => {
  const rail = open(), now = lisbonTime(DAY, "02:30").getTime(), train = homeTrain(trainsAbout(rail, now + SOON_MS), now, null, () => 0.5)!, dep = train.calls[0].dep!.getTime();
  assert.ok(dep > now + SOON_MS);
  assert.ok(trainsOn(rail.timetable, DAY).every((t) => t.bus || t.calls[0].station.name === "Lisboa Oriente" || t.calls[0].dep!.getTime() < now || t.calls[0].dep!.getTime() >= dep));
  const { times } = shownOf(train);
  assert.ok(times[0].arr === null && times.at(-1)!.dep === null && times[1].arr! > times[0].dep!);
});

test("one that leaves in a moment is not taken, and the last one only if there is no other", () => {
  const now = Date.parse(`${DAY}T10:00Z`), at = (min: number, train: string, id: string) => ({ train, calls: [{ station: { id }, dep: new Date(now + min * 60_000) }] }) as unknown as TrainWithCalls;
  const [gone, first, other] = [at(0.5, "a", "1"), at(20, "a", "1"), at(30, "b", "2")];
  assert.equal(homeTrain([gone], now, null, () => 0), null);
  assert.equal(homeTrain([gone, first, other], now, "a/1", () => 0), other);
  assert.equal(homeTrain([gone, first, other], now, "b/2", () => 0.9), first);
  assert.equal(homeTrain([first], now, "a/1", () => 0), first);
});
