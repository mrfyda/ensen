// The boards of the speed limits: which ones a run has, by RGS II, and that each stands
// beside its track, clear of trains and of signals.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { timetabledService } from "../src/content/timetabled-service.ts";
import { boardsOn, standOf } from "../src/route/limit-boards.ts";
import { SectionTrack } from "../src/route/section-track.ts";
import { footOf } from "../src/route/signal-posts.ts";
import { openSignals, openSources, ROOT } from "./sources.ts";

import type { LimitBoard } from "../src/route/limit-boards.ts";
import type { NetworkPiece, NetworkSignals } from "../schemas/types.js";

type L = [fromM: number, kmh: number, assumed?: boolean];
/** One section 20 km long, with or without Convel. */
function on(limits: L[], protection?: "convel") {
  const plan = {
    systems: [{ block: "automatic", ...(protection ? { protection } : {}) }], signals: [{ section: 7, at: 19_000, facing: 1, kind: "block", system: 0 }],
    sections: [{ id: 7, lengthM: 20_000, joints: [1, 2], ends: [0, 0, 20_000, 0] }],
  } as unknown as NetworkSignals;
  return boardsOn({ sections: [{ id: 7, fromM: 0, toM: 20_000 }], limits: limits.map(([fromM, kmh, assumed], i) => ({ fromM, toM: limits[i + 1]?.[0] ?? 20_000, kmh, assumed: !!assumed })) }, plan);
}
const told = (boards: LimitBoard[]) => boards.map((b) => `${b.kind} ${b.says}${b.distance ? ` in ${b.distance}` : ""} at ${Math.round(b.posM)}`);

test("a lower limit is warned of where a train has to begin, and every limit has its board", () => {
  assert.deepEqual(told(on([[0, 90], [5000, 45], [5113, 90]])), ["warning 45 at 4531", "start 45 at 5000", "start 90 at 5113"]);
});
test("a warning further off than 800 m says how far", () => {
  assert.deepEqual(told(on([[0, 160], [5000, 60]])), ["warning 60 in 1700 at 3302", "start 60 at 5000"]);
});
test("a warning is for the very next board, and is left out where there is no room for it", () => {
  assert.deepEqual(told(on([[0, 90], [5000, 60], [5100, 30], [5130, 20], [5200, 90]])),
    ["warning 60 at 4653", "start 60 at 5000", "warning 30 at 5020", "start 30 at 5100", "start 20 at 5130", "start 90 at 5200"]);
});
test("with Convel, limits of 100 and more are left to the cab from a CNV board on", () => {
  const limits: L[] = [[0, 90], [3000, 120], [6000, 160], [9000, 120], [12_000, 60]];
  assert.deepEqual(told(on(limits, "convel")), ["start CNV at 3000", "warning 60 at 11167", "start 60 at 12000"].map((t) => t.replace("60 at 11167", "60 in 830 at 11167")));
  assert.deepEqual(told(on(limits)).filter((t) => t.startsWith("start")), ["start 120 at 3000", "start 160 at 6000", "start 120 at 9000", "start 60 at 12000"]);
});
test("a limit that no source has gets no board", () => {
  assert.deepEqual(told(on([[0, 90], [5000, 30, true], [5070, 90], [8000, 30, true], [8070, 60]])).map((t) => t.replace(/ at.*/, "")), ["warning 60", "start 60"]);
});

/** Half the widest train, half the board of a speed limit, and half that of a signal (m). */
const TRAIN_M = 1.45, BOARD_M = 0.42, SIGNAL_M = 0.31;
test.skipIf(!fs.existsSync(path.join(ROOT, "timetable/timetable.json")))("on every path of the network the boards stand clear of trains and of signals", async () => {
  const sources = openSources(), plan = openSignals(), tt = sources.timetable, loads: Promise<NetworkPiece>[] = [];
  const track = new SectionTrack(sources.index, (id) => { const piece = sources.piece(id); loads.push(piece); return piece; });
  const all = new Map<string, LimitBoard>();
  for (const [trip] of Map.groupBy(tt.trips, (t) => tt.timings[t.timing].pattern).values()) {
    const date = new Date(Date.parse(tt.feed.from) + tt.calendars[trip.calendar].indexOf("1") * 86_400_000).toISOString().slice(0, 10);
    for (const run of (await timetabledService(sources, trip.number, date))!.runs) for (const b of boardsOn(run, plan)) all.set(`${b.kind} ${b.says} ${b.spot.section} ${b.spot.facing} ${b.spot.at.toFixed(0)}`, b);
  }
  for (const b of all.values()) { track.at(b.spot); for (const g of b.signals) track.at(g); }
  for (const g of plan.signals) track.at(g);
  await Promise.all(loads);
  await new Promise((r) => setTimeout(r));

  const posts = Map.groupBy(plan.signals.map((g) => footOf(track, g)!), (p) => `${Math.floor(p.x / 50)} ${Math.floor(p.y / 50)}`);
  const signalsNear = (x: number, y: number) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => posts.get(`${Math.floor(x / 50) + i} ${Math.floor(y / 50) + j}`) ?? []));
  const near: string[] = [], out: string[] = [];
  let right = 0;
  for (const [name, b] of all) {
    const foot = standOf(track, b);
    assert.ok(foot, `${name} has a place`);
    if (!foot.room) { out.push(name); continue; }
    if (foot.left < 0) right++;
    if (foot.clearM < TRAIN_M + BOARD_M) near.push(`${name}: ${foot.clearM.toFixed(2)} m from a track`);
    const post = Math.min(...signalsNear(foot.x, foot.y).map((p) => Math.hypot(p.x - foot.x, p.y - foot.y)));
    if (post < SIGNAL_M + BOARD_M) near.push(`${name}: ${post.toFixed(2)} m from a signal`);
  }
  assert.ok(all.size > 1000, `${all.size} boards`);
  assert.deepEqual(near, []);
  assert.ok(out.length < 5, `no room for ${out.join(", ")}`);
  assert.ok(right < 0.2 * all.size, `${right} of ${all.size} stand on the right`);
}, 120_000);
