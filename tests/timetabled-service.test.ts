// A train of the timetable over the network's track, and the autopilot at its
// controls: on a small made-up railway, and on one short real path.
//
// The made-up one is 6 km due east, over three squares of the grid, and stops
// dead at both ends. Platforms: Alfa 0-200 m, Bravo 2400-2500, Charlie 5900-6000.

import { describe, test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { timetabledService } from "../src/content/timetabled-service.ts";
import { createAutopilot } from "../src/engine/autopilot.ts";
import { createServiceRunner, joinScorecards } from "../src/engine/service-runner.ts";
import { validate } from "../tools/schema-validate.ts";
import { drive } from "./drive.ts";
import { loadProfile, must, ROOT } from "./helpers.ts";

import type { ServiceRun, ServiceSources, UnitFacts } from "../src/content/timetabled-service.ts";
import type { ServiceEvent } from "../src/engine/service-runner.ts";
import type { Driven } from "./drive.ts";
import type { NetworkPiece, Timetable } from "../schemas/types.js";

type Section = NonNullable<NetworkPiece["sections"]>[number];
type Path = ServiceSources<UnitFacts>["paths"]["paths"][number];

// ── the made-up railway ───────────────────────────────────────────────────
const NORTH = 500;
/** Level, then 10 per thousand up between 2 and 3 km. */
const height = (x: number) => 50 + Math.max(0, Math.min(1000, x - 2000)) * 0.01;

/** Whole millimetres as the network stores them: the first, the first step, then the change in each step. */
function pack(metres: number[]): number[] {
  const mm = metres.map((v) => Math.round(v * 1000)), steps = mm.map((v, i) => (i ? v - mm[i - 1] : v));
  return steps.map((v, i) => (i > 1 ? v - steps[i - 1] : v));
}

function section(id: number, joints: [number, number], from: number, to: number, more: Partial<Section> = {}): Section {
  const n = Math.abs(to - from) / 5, x = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  return { id, joints, x: pack(x), y: pack(x.map(() => NORTH)), z: pack(x.map(height)), kind: "running", ...more };
}

const platform = (stop: string, from: number, to: number, on: number, at: [number, number]) => ({
  stop, x: pack([from, to]), y: pack([NORTH + 3, NORTH + 3]), z: pack([51, 51]), aboveRailM: 0.9,
  edges: [{ section: on, from: at[0], to: at[1], side: "left" as const }],
});

const PIECES: Record<string, NetworkPiece> = {
  "0_0": { id: "0_0", lines: [], sections: [section(1, [1, 2], 0, 1500, { limits: [[0, 80, 80, null]] })], platforms: [platform("a", 0, 200, 1, [0, 200])] },
  // One way 100 and then 60, the other 90 all along; trains that do not tilt do 70 on the first part.
  "1_0": { id: "1_0", lines: [], sections: [section(2, [2, 3], 1500, 3500, { limits: [[0, 100, 90, 70], [1500, 60, 90, null]] })], platforms: [platform("b", 2400, 2500, 2, [900, 1000])] },
  // Section 3 is drawn from its far end, and nobody has posted its limit.
  "2_0": {
    id: "2_0", lines: [], sections: [section(3, [4, 3], 5000, 3500, { coarse: [[100, 300]] }), section(4, [4, 5], 5000, 6000, { limits: [[0, 80, 80, null]] })],
    platforms: [platform("c", 5900, 6000, 4, [900, 1000])],
  },
};
const A = { stop: "a", at: 100, platform: [0, 200] }, B = { stop: "b", at: 2450, platform: [2400, 2500], ref: "1" }, C = { stop: "c", at: 5950, platform: [5900, 6000] };
const PATHS: Path[] = [
  { id: "a-c", train: "R", cpM: 6000, trips: ["1"], runs: [{ sections: [1, 2, -3, 4], lengthM: 6000, calls: [A, B, { ...C, trackAssumed: true }] }] },
  { id: "a-c-2", train: "IC", cpM: 6000, trips: ["2"], runs: [{ sections: [1, 2, -3, 4], lengthM: 6000, calls: [A, C] }] },
  {
    id: "a-b-c", train: "R", cpM: 6000, trips: ["3"],
    runs: [{ sections: [1, 2], lengthM: 3500, calls: [A, B] }, { sections: [-2, -1], lengthM: 3500, calls: [{ stop: "b", at: 1050, platform: [1000, 1100] }, { stop: "d", at: 3400, platform: [3300, 3500] }] }],
  },
];
const TIMETABLE: Timetable = {
  feed: { date: "2027-01-01", url: "https://example.org/", from: "2027-01-01", to: "2027-01-02" },
  credits: "made up",
  stations: [["a", "Alfa"], ["b", "Bravo"], ["c", "Charlie"], ["d", "Alfa-Norte"]].map(([id, name]) => ({ id, name, lat: 39, lon: -8 })),
  patterns: [{ stations: [0, 1, 2], m: [0, 2400, 5900] }, { stations: [0, 2], m: [0, 5900] }, { stations: [0, 1, 3], m: [0, 2400, 4700] }],
  timings: [{ pattern: 0, arr: [0, 6, 17], dep: [0, 7, 17] }, { pattern: 1, arr: [0, 14], dep: [0, 14] }, { pattern: 2, arr: [0, 6, 22], dep: [0, 16, 22] }],
  calendars: ["10"],
  assignments: [{ id: "it", train: "it", assumed: true, bus: false }, { id: "bus", train: "it", units: 2, assumed: true, bus: true }],
  trips: [
    { number: 1, category: "R", start: 2874, timing: 0, calendar: 0, assignment: 0 },       // 23:57
    { number: 2, category: "IC", start: 960, timing: 1, calendar: 0, assignment: 0 },       // 08:00
    { number: 3, category: "R", start: 960, timing: 2, calendar: 0, assignment: 0 },
    { number: 4, category: "R", start: 960, timing: 0, calendar: 0, assignment: 1 },
  ],
};
const UNIT: UnitFacts = {
  name: "It", spec: { maxSpeedKmh: 120, lengthM: 80 },
  physics: { maxAccel: 0.8, maxBrake: 1, ebBrake: 1.3, rolling: 0.05, maxSpeed: 120, teCurve: [{ kmh: 0, kN: 100 }, { kmh: 40, kN: 100 }, { kmh: 120, kN: 35 }] },
};

const railway = (over: Partial<ServiceSources<UnitFacts>> = {}): ServiceSources<UnitFacts> => ({
  timetable: TIMETABLE,
  index: {
    source: { data: "made up", licence: "", url: "", asOf: "", tool: "", heights: [{ credit: "", licence: "" }], timetable: "" }, grid: "EPSG:3763", cellM: 2000,
    pieces: [{ id: "0_0", first: 1, sections: 1 }, { id: "1_0", first: 2, sections: 1 }, { id: "2_0", first: 3, sections: 2 }], stops: [{ id: "a", name: "Alfa" }],
  },
  paths: { paths: PATHS },
  piece: async (id) => PIECES[id],
  unit: async () => UNIT,
  ...over,
});
const service = async (number: number, over?: Partial<ServiceSources<UnitFacts>>) => must(await timetabledService(railway(over), number, "2027-01-01"), "the train");
const near = (got: number, want: number, within = 0.01) => assert.ok(Math.abs(got - want) <= within, `${got}, expected ${want}`);

const events = (d: Driven, type: ServiceEvent["type"]) => d.events.filter((e) => e.type === type);

describe("a train of the timetable", () => {
  test("stops with its middle at the platform's, clear of the buffers", async () => {
    const { runs: [run], lengthM } = await service(1);
    assert.equal(lengthM, 80);
    // Noses at 140, 2490 and 5990 m along the track, the last brought back to 5 m from its end.
    assert.deepEqual(run.calls.map((c) => Math.round(c.posM)), [0, 2350, 5850]);
    near(run.runner.totalM!, 5860);
    assert.deepEqual(run.calls.map((c) => c.fits), [true, true, true]);
    assert.equal(run.calls[1].platform?.ref, "1");
  });

  test("that is longer than its platform stops at the far end of it, and says so", async () => {
    const { runs: [run], coupledUnits, couplingAssumed, bus } = await service(4);
    assert.deepEqual([coupledUnits, couplingAssumed, bus], [2, false, true]);
    assert.deepEqual(run.calls.map((c) => c.fits), [true, false, false]);
    near(run.calls[1].posM, 2498 - 180);
  });

  test("has a runner's timetable, past midnight, that places it at its stops", async () => {
    const { runs: [run], assumed, couplingAssumed } = await service(1);
    assert.deepEqual([assumed, couplingAssumed], [true, true]);
    assert.equal(run.runner.anchor.wallClock, "23:57:00");
    assert.deepEqual(run.runner.stations.map((s) => [s.name, s.arr, s.dep]), [["Alfa", null, 0], ["Bravo", 180, 210], ["Charlie", 510, null]]);
    near(run.runner.posAtSourceT(195), run.calls[1].posM);
    near(run.runner.posAtSourceT(90), run.calls[1].posM / 2);
    const rows = createServiceRunner(run.runner).scorecard().stations;
    assert.deepEqual(rows.map((r) => r.arr?.scheduledClock ?? r.dep?.scheduledClock), ["23:57:00", "00:00:00", "00:05:30"]);
    assert.equal(run.calls[2].arr?.toISOString(), "2027-01-02T00:05:30.000Z");
  });

  test("knows the posted limits of its own direction, and what is only assumed", async () => {
    const { runs: [run] } = await service(1), limits = (r: ServiceRun) => r.limits.map((l) => [Math.round(l.fromM + 140), l.kmh, l.assumed]);
    assert.deepEqual(limits(run), [[0, 80, false], [1500, 70, false], [3000, 60, false], [3500, 30, true], [5000, 80, false]]);
    assert.deepEqual(run.runner.limits?.map((l) => [l.kmh, l.assumed ?? false]), [[80, false], [70, false], [60, false], [30, true], [80, false]]);
    assert.deepEqual([run.runner.limits?.[0].fromKm, run.runner.limits?.[4].toKm], [-run.runner.lengthM! / 1000, run.calls[2].posM / 1000]);
    const tilting = await service(1, { unit: async () => ({ ...UNIT, spec: { ...UNIT.spec, tilts: true } }) });
    assert.equal(tilting.runs[0].limits[1].kmh, 100);
    const [, back] = (await service(3)).runs;
    assert.deepEqual(back.limits.map((l) => l.kmh), [30, 90, 70, 80]);
  });

  test("feels the slope under its whole length, and marks poor heights and guessed track", async () => {
    const { runs: [run] } = await service(1);
    near(run.gradient(0), 0, 1e-6);
    near(run.gradient(2040 - 140), 0.005, 1e-4);      // half of it on the climb
    near(run.gradient(2500 - 140), 0.01, 1e-4);
    near((await service(3)).runs[1].gradient(300), -0.01, 1e-4);
    assert.deepEqual(run.coarse.map((c) => [Math.round(c.fromM + 140), Math.round(c.toM + 140)]), [[4700, 4900]]);
    assert.deepEqual(run.trackAssumed.map((c) => [Math.round(c.fromM), Math.round(c.toM)]), [[2350, 5850]]);
  });

  test("knows what its track sounds like: switches, bells and tunnels, whichever way each section is drawn", async () => {
    const [first, second, third] = ["0_0", "1_0", "2_0"].map((id) => PIECES[id]);
    const { runs: [run] } = await service(1, { piece: async (id) => ({
      "0_0": first, "1_0": { ...second, switches: [3], crossings: [{ section: 2, at: 700, for: "road" as const, has: ["bell" as const] }, { section: 2, at: 800, for: "foot" as const }] },
      "2_0": { ...third, sections: [{ ...third.sections![0], tunnels: [[100, 300]] }, third.sections![1]] },
    })[id]! });
    // The nose starts at 140 m; section 3 runs back from 5000 m.
    const { switches, bells, tunnels, bridges, diamonds } = run.heard;
    assert.deepEqual([switches, bells, tunnels].map((v) => JSON.stringify(v)), ['[{"atM":3360,"facing":true}]', "[2060]", '[{"fromM":4560,"toM":4760}]']);
    assert.deepEqual([bridges, diamonds], [[], []]);
    assert.deepEqual(run.sections.map((v) => [v.id, Math.round(v.fromM), Math.round(v.toM)]), [[1, -140, 1360], [2, 1360, 3360], [-3, 3360, 4860], [4, 4860, 5860]]);
  });

  test("lists a station it runs through, with no time, and the pieces it needs in order", async () => {
    const { runs: [run] } = await service(2);
    assert.deepEqual(run.runner.stations.map((s) => [s.name, s.stop]), [["Alfa", true], ["Bravo", false], ["Charlie", true]]);
    assert.equal(run.runner.stations[1].t, null);
    assert.deepEqual(run.pieces.map((p) => p.id), ["0_0", "1_0", "2_0"]);
    near(run.pieces[1].fromM, 1500 - 140);
  });

  test("runs on over bare ground past either end of the track, as a Route's path does", async () => {
    const { runs: [run] } = await service(1), { path: p, pathZ, railed: [from, to], fit } = run.track;
    assert.equal(p.length, 2 * pathZ.length);
    near(p[2 * from], 0); near(p[2 * to], 6000);
    assert.ok(p[0] <= 140 - 420 && p.at(-2)! >= 5990 + 900);
    near(p[0] + fit[0][1], 140);
  });

  test("that changes ends is two runs, and stands in the same place for both", async () => {
    const { runs } = await service(3);
    assert.deepEqual(runs.map((r) => r.calls.map((c) => c.station.name)), [["Alfa", "Bravo"], ["Bravo", "Alfa-Norte"]]);
    const [x0, x1] = runs.map((r) => r.track.path[0] + (r.track.path[2] > r.track.path[0] ? 1 : -1) * r.track.fit[0][1]);
    near(x0 + runs[0].calls[1].posM, 2490);
    near(x1, 2410);
    assert.equal(runs[1].runner.anchor.wallClock, "08:00:00");
    assert.equal(runs[1].runner.stations[0].dep, 480);
  });

  test("is refused where the track is broken, and shown without a platform that is not there", async () => {
    const broken = { ...PIECES["1_0"], sections: [{ ...PIECES["1_0"].sections![0], joints: [2, 9] }] };
    await assert.rejects(service(1, { piece: async (id) => (id === "1_0" ? broken : PIECES[id]) }), /track 2 does not lead into track -3/);
    const bare = await service(1, { piece: async (id) => (id === "1_0" ? { ...PIECES["1_0"], platforms: [] } : PIECES[id]) });
    assert.deepEqual(bare.runs[0].calls.map((c) => c.platform != null), [true, false, true]);
    assert.equal(await timetabledService(railway(), 1, "2027-01-02"), null);
  });
});

describe("the autopilot", () => {
  test("brings a Service home on time, inside every limit, with the brake it should", async () => {
    const { runs: [run] } = await service(1), driven = drive(run, UNIT.physics);
    assert.ok(driven.finished);
    assert.deepEqual(events(driven, "stop").map((e) => e.station), ["Bravo", "Charlie"]);
    for (const e of events(driven, "stop")) near(e.errorM, 0, 0.5);
    for (const type of ["overrun", "overspeed", "eb", "penalty"] as const) assert.deepEqual(events(driven, type), []);
    for (const e of events(driven, "departure")) assert.ok(!e.early && e.deltaS <= 3, `${e.station} left ${e.deltaS} s late`);
    assert.ok(driven.scorecard.total > 90, `scored ${driven.scorecard.total}`);
  });

  test("runs through a station where the train does not call", async () => {
    const { runs: [run] } = await service(2), driven = drive(run, UNIT.physics);
    assert.deepEqual(events(driven, "stop").map((e) => e.station), ["Charlie"]);
  });

  test("leaves late after coming in late from the other direction", async () => {
    const { runs: [, back] } = await service(3), booked = 8 * 3600 + 480;
    const [inTime, late] = [booked - 300, booked + 100].map((readyS) => events(drive(back, UNIT.physics, readyS), "departure")[0].deltaS);
    near(inTime, 1, 2);
    near(late, 121, 2);
  });

  test("is debriefed once for a train that changes ends", async () => {
    const { runs, unit } = await service(3), there = drive(runs[0], unit.physics), back = drive(runs[1], unit.physics, there.clockS), one = joinScorecards([there.scorecard, back.scorecard]);
    assert.deepEqual(one.stations.map((s) => s.name), ["Alfa", "Bravo", "Alfa-Norte"]);
    const [, turn, end] = one.stations;
    assert.deepEqual([turn.arr, turn.dep, turn.stopErrorM], [there.scorecard.stations[1].arr, back.scorecard.stations[0].dep, there.scorecard.stations[1].stopErrorM]);
    near(end.km, there.scorecard.stations[1].km + back.scorecard.stations[1].km);
    assert.deepEqual([one.service.from, one.service.to], [there.scorecard.service.from, back.scorecard.service.to]);
    assert.equal(one.axes.punctuality.samples, there.scorecard.axes.punctuality.samples + back.scorecard.axes.punctuality.samples);
    near(one.penaltyTotal, there.scorecard.penaltyTotal + back.scorecard.penaltyTotal);
    assert.equal(joinScorecards([there.scorecard]), there.scorecard);
  });

  test("does not take the brake off a train standing on a slope", () => {
    const hands = createAutopilot(UNIT.physics, [{ fromM: 0, kmh: 80 }]);
    const view = { phase: "hold", departWindowOpen: false, nextStop: null, confirm: null, nextEvents: [] } as never;
    let notch = 0;
    for (let i = 0; i < 5; i++) ({ notch } = hands({ posM: 0, vel: 0, notch, gradient: -0.02, view }));
    assert.equal(notch, -3);
  });

  test("overruns, and so is seen to fail, with a brake too weak for the hill", async () => {
    const { runs: [, back] } = await service(3);
    assert.ok(drive(back, { ...UNIT.physics, maxBrake: 0.05, rolling: 0 }).overruns.length > 0);
  });
});

// The Leixões line's trains, over the real track. The times are invented.
test("a real path is driven from end to end", async () => {
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, "network", file), "utf8"));
  const stops: [string, string][] = [["94_2006", "Porto-Campanhã"], ["94_3004", "Contumil"], ["94_21006", "São Gemil"], ["94_21030", "Hospital São João"], ["94_21048", "São Mamede de Infesta"], ["94_21055", "Arroteia"], ["94_21071", "Leça do Balio"]];
  const arr = [0, 7, 15, 22, 28, 34, 41];
  const timetable: Timetable = {
    ...TIMETABLE, stations: stops.map(([id, name]) => ({ id, name, lat: 41, lon: -8 })),
    patterns: [{ stations: stops.map((_, i) => i), m: stops.map((_, i) => i * 2000) }],
    timings: [{ pattern: 0, arr, dep: arr.map((t, i) => (i && i < 6 ? t + 1 : t)) }],
    assignments: [{ id: "porto", train: "cp-ume-3400", assumed: false, bus: false }],
    trips: [{ number: 1, category: "U", start: 960, timing: 0, calendar: 0, assignment: 0 }],
  };
  assert.deepEqual(validate("timetable", timetable), []);
  const train = must(await timetabledService(
    { timetable, index: read("index.json"), paths: read("paths.json"), piece: async (id) => read(`pieces/${id}.json`), unit: async (id) => loadProfile(id) }, 1, "2027-01-01",
  ), "the train");
  assert.equal(train.path, "porto-campanha-leca-do-balio");
  const [run] = train.runs, driven = drive(run, train.unit.physics);
  assert.ok(run.calls.every((c) => c.platform && c.fits));
  assert.deepEqual(events(driven, "stop").map((e) => e.station), stops.slice(1).map(([, name]) => name));
  assert.deepEqual([...events(driven, "overrun"), ...events(driven, "overspeed"), ...events(driven, "eb")], []);
});
