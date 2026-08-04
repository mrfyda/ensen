// ─────────────────────────────────────────────────────────────────────────
//  The real Route packages, driven headless through the Service runner.
//
//  The toy fixture in service-runner.test.js proves the RULES; this proves the
//  DATA — that every ingested Route's meta.json actually yields a runnable
//  Service: an anchor that parses, a stop table whose markers land in order
//  along the engine coordinate, a timetable that runs forwards, and a sourced
//  limits map that maps onto the line. Then one Route is driven end to end.
//
//  Same trace-driven philosophy as the ingestion-era headless replay
//  validation, but the engine's telemetry integration is now IMPORTED
//  (engine-coordinate.ts) rather than reproduced. It used to be copied in here
//  "exactly as route-page.ts does it", which meant this suite proved its own copy of
//  the trapezoid rule correct and would have passed just as happily had the
//  engine's own drifted (ensen#9 step 1).
// ─────────────────────────────────────────────────────────────────────────

import { test } from "vitest";
import assert from "node:assert/strict";
import path from "node:path";

import { createServiceRunner, parseClock } from "../src/engine/service-runner.ts";
import { createEngineCoordinate } from "../src/engine/engine-coordinate.ts";
import { validate } from "../tools/schema-validate.ts";
import {
  cab, allOf, penalty, loadRouteConfig, loadMeta, loadRouteYaml, loadTelemetry, loadProfile, must, ROOT,
} from "./helpers.ts";

import type { RouteMeta } from "../schemas/types.js";
import type { ServiceRunnerOpts, StationRow } from "../src/engine/service-runner.ts";

/** One ingested Route, with the Unit its authentic pairing brings. */
interface RouteSpec {
  id: string;
  unit: string;
  unitMaxKmh: number;
}

// Every ingested Route, addressed by id: its files follow from that, so the
// Campolide special case — a config that lived at the repo root rather than in
// its own package — is gone (ensen#9 D3).
//
// The Unit ceiling is READ from the Route's authentic pairing, not restated
// here: route.yaml names the unit, the unit's profile.yaml carries the ceiling
// (ensen#9 D3 made both data). A copy in this table would be a fifth place the
// number lives, free to disagree with the profile the engine actually clamps to.
const ROUTES: RouteSpec[] =
  ["alcantara-castanheira", "campolide-alverca", "st-moritz-tirano", "minami-otari-itoigawa"]
    .map((id) => {
      const unit = loadRouteYaml(id).unit;
      return { id, unit, unitMaxKmh: loadProfile(unit).physics.maxSpeed };
    });

// The lowest sourced limit anywhere over [fromM, toM] — what a Driver who
// keeps to the map may cruise at across the whole stretch. Unscored gaps
// impose nothing, so they return Infinity and let the caller's own cap bind.
function sourcedCapKmh(meta: RouteMeta, fromM: number, toM: number) {
  let cap = Infinity;
  for (const l of meta.limits ?? []) {
    if (l.toKm * 1000 > fromM && l.fromKm * 1000 < toM) cap = Math.min(cap, l.kmh);
  }
  return cap;
}

// Telemetry → engine coordinate: the ENGINE's own module, over the Route's own
// telemetry. Building it is the slow part (a Float64Array per source frame —
// 420 325 of them on the Bernina), so it is built once per Route.
const routeCache = new Map();

function buildRoute(id: string) {
  if (!routeCache.has(id)) routeCache.set(id, createEngineCoordinate(loadRouteConfig(id)));
  return routeCache.get(id);
}

function mkRouteRunner(spec: RouteSpec, over: Partial<ServiceRunnerOpts> = {}) {
  const meta = loadMeta(spec.id);
  const { totalM, posAtSourceT } = buildRoute(spec.id);
  const runner = createServiceRunner({
    stations: meta.stations,
    anchor: meta.anchor,
    limits: meta.limits,
    service: meta.service,
    totalM,
    unitMaxKmh: spec.unitMaxKmh,
    posAtSourceT,
    ...over,
  });
  return { meta, runner, totalM, posAtSourceT };
}

for (const spec of ROUTES) {
  // The data's own shape and self-consistency are the SCHEMA's job now
  // (ensen#9 D9) — anchor present and cited, limits ordered/non-overlapping/on
  // the line, station times running forwards, ids matching directories. This
  // used to be two dozen hand-written assertions here, which meant the rules
  // lived in the test file and nothing else could enforce them; the Python
  // emitters and the engine's load-time validator now check the same schema.
  test(`${spec.id}: the Route package validates against the schema`, () => {
    const dir = path.join(ROOT, "routes", spec.id);
    assert.deepEqual(validate("meta", loadMeta(spec.id), { dir }), []);
    assert.deepEqual(validate("route", loadRouteYaml(spec.id), { dir }), []);
    assert.deepEqual(validate("telemetry", loadTelemetry(spec.id), { id: spec.id }), []);
    // The Unit too: a Route is only runnable if the profile it pairs with is
    // (ADR-0008), and the profile is where the ceiling this suite clamps to and
    // the TE curve the HUD draws both live.
    assert.deepEqual(
      validate("profile", loadProfile(spec.unit), { dir: path.join(ROOT, "trains", spec.unit) }),
      [],
    );
  });

  test(`${spec.id}: the Route package yields a runnable Service`, () => {
    const meta = loadMeta(spec.id);
    assert.ok(Number.isFinite(parseClock(meta.anchor.wallClock)), "the anchor time parses");

    const { runner, totalM, posAtSourceT } = mkRouteRunner(spec);
    const v = runner.view();
    assert.equal(v.phase, "hold");
    assert.equal(v.objective, "Wait for departure");
    assert.equal(v.station, meta.stations[0].name);
    assert.equal(v.syntheticAnchor, meta.anchor.synthetic);

    // The anchor pins the origin's departure to the sourced wall-clock time.
    assert.equal(v.scheduledClock, meta.anchor.wallClock);

    // Stop markers must advance monotonically along the engine coordinate and
    // stay on the line — they are what the Player is scored against.
    const marks = meta.stations
      .map((s) => ({ name: s.name, t: s.arr != null ? s.arr : (s.dep != null ? s.dep : s.t) }))
      .filter((s) => s.t != null)
      .map((s) => ({ name: s.name, posM: posAtSourceT(s.t) }));
    assert.ok(marks.length >= 2, "a Service needs at least two stations");
    for (let i = 1; i < marks.length; i++) {
      assert.ok(marks[i].posM > marks[i - 1].posM,
        `${marks[i].name} must lie beyond ${marks[i - 1].name} (${marks[i - 1].posM.toFixed(1)} → ${marks[i].posM.toFixed(1)} m)`);
    }
    assert.ok(marks[marks.length - 1].posM <= totalM + 1, "the terminus lies on the recorded line");

    // The timetable must run forwards.
    const times = v.nextEvents.map((e) => e.scheduledS);
    if (times.length === 2) assert.ok(times[1] >= times[0], "timetable events are in order");
  });

  // The limits map's shape — ordered, non-overlapping, on the line, every entry
  // citing a real source — moved to the schema and its invariants. What CANNOT
  // move there is anything needing the integrated coordinate: the schema sees
  // meta.json alone and has no idea where a source time lands in metres.
  test(`${spec.id}: the sourced limits map is reachable on this Route`, () => {
    const meta = loadMeta(spec.id);
    const { totalM } = buildRoute(spec.id);
    const lastLimitM = meta.limits[meta.limits.length - 1].toKm * 1000;

    // The map is written in chainage; the engine scores in integrated metres.
    // If the two disagree badly, limits are being applied to the wrong stretch
    // of line — the sourcing is only as good as its registration to the warp.
    assert.ok(lastLimitM <= totalM * 1.05,
      `the limits map ends at ${(lastLimitM / 1000).toFixed(1)} km, `
      + `beyond the ${(totalM / 1000).toFixed(1)} km the telemetry integrates to`);
  });
}

test("alcantara-castanheira: the Unit ceiling never lets a sourced limit exceed it", () => {
  const { runner } = mkRouteRunner(ROUTES[0]);
  cab(runner).departOnTime({ kmh: 40 });
  const lim = must(runner.view().limit, "a sourced limit at the Cintura band");

  assert.equal(lim.kmh, 90, "the Cintura band ceiling, well under the 3500's 140");
  assert.equal(lim.clampedByUnit, false);
});

test("campolide-alverca: the non-stop Service reduces to a two-row timetable", () => {
  const { runner, meta } = mkRouteRunner(ROUTES[1]);
  const rows = runner.view().nextEvents.map((e) => `${e.station} ${e.kind}`);

  assert.deepEqual(rows, ["Campolide dep", "Alverca arr"]);
  assert.equal(runner.view().syntheticAnchor, true, "a dawn empty-stock move has no public path");
  assert.equal(meta.anchor.wallClock, "05:35:00");
});

// The full-length proof: drive the first target Route's whole Service to its
// timetable and read the debrief. 16 station stops over 38 km.
test("alcantara-castanheira: driving the whole Service to the timetable grades S", () => {
  const { runner, meta, posAtSourceT } = mkRouteRunner(ROUTES[0]);
  const c = cab(runner, { dt: 0.25 });

  const stops = meta.stations.map((s) => ({
    name: s.name,
    arr: s.arr,
    posM: posAtSourceT(s.arr != null ? s.arr : s.dep),
  }));

  for (let i = 1; i < stops.length; i++) {
    c.departOnTime({ kmh: 20, accel: 0.7 });
    const target = stops[i];
    const gap = target.posM - c.pos;
    // Pick a cruise the remaining gap can actually brake out of, and start
    // braking exactly one ramp-length short — driving is forward-only, so a
    // brake point behind the train is not a slower approach, it is a bug.
    // Held under whatever the sourced map says over the stretch about to be
    // driven — the Cintura steps 90/60/70/90 before opening to the vias
    // lentas' 160 — so the drive is scored the way a Driver keeping to the
    // limits would be. Read the limit rather than hardcoding it: the map is
    // sourced per segment and changes when the sourcing improves.
    const DECEL = 0.4, LEAD_M = 9;
    const capMs = Math.min(sourcedCapKmh(meta, c.pos, target.posM), 120) / 3.6;
    const vel = Math.min(capMs, Math.sqrt(2 * DECEL * (gap - LEAD_M) * 0.5));
    const rampM = (vel * vel) / (2 * DECEL);
    c.accelTo(vel * 3.6, { accel: 0.7, untilPos: target.posM - LEAD_M - rampM });
    c.brakeToStand({ targetPos: target.posM - LEAD_M, decel: DECEL, standS: 0.5 });
    // Wait out the schedule, then ease onto the mark 20 cm past it.
    const arrAt = runner.view().nextEvents.find((e) => e.kind === "arr");
    if (arrAt) c.standUntil((v) => v.clockS >= arrAt.scheduledS - 13, { budgetS: 3600 });
    c.creepTo(target.posM + 0.2, { standS: 1 });
  }

  const card = runner.scorecard();
  assert.equal(runner.view().phase, "finished", "the Service was brought home");
  assert.equal(card.stations.length, meta.stations.length);
  // 16 station stops are made; 15 are scored for accuracy. The Recording ends
  // 0.76 m past Castanheira's marker, so the engine's end-of-line clamp decides
  // where the train rests there, not the Player — that stop is measured but not
  // scored (three of the four ingested Routes are like this).
  assert.equal(card.stations.filter((s) => s.stopErrorM != null).length, 16);
  assert.equal(card.axes.stopping.samples, 15);
  assert.equal(card.stations[16].stopScore, null, "the terminus is measured, not scored");
  assert.equal(card.axes.stopping.score, 100, "every scored stop inside the 50 cm bullseye");
  assert.equal(card.axes.punctuality.samples, 32, "every arrival and departure scored");
  assert.equal(card.axes.safety.score, 100, "clean run — no overruns, no overspeed, no early starts");
  assert.equal(card.service.from, "Alcântara-Terra");

  // End-to-end proof of the anchor arithmetic, worked by hand from the sourced
  // departure: 19:26:00 + (3258 − 7) s of measured running = 20:20:11 at
  // Castanheira — which is the 20:20:11 the sourcing report measured against
  // CP 16454's scheduled 20:19.
  assert.equal(must(card.stations[0].dep, "the origin departure").scheduledClock, "19:26:00");
  assert.equal(must(card.stations[16].arr, "the terminus arrival").scheduledClock, "20:20:11");

  // Punctuality and ride quality are properties of how well this scripted
  // driver drives, not of the Route package, so they are bounded rather than
  // pinned: a competent run of the real timetable should grade well.
  const punctuality = must(card.axes.punctuality.score, "a punctuality score");
  const ride = must(card.axes.driving.score, "a ride-quality score");
  assert.ok(punctuality > 85, `punctuality ${punctuality}`);
  assert.ok(ride > 85, `ride quality ${ride}`);
  assert.ok(["S", "A"].includes(card.grade), `graded ${card.grade} on ${card.total}`);
});

// ── The Unit's real safety equipment (G3, story 29) ──────────────────────

test("every ingested Unit declares the safety equipment its real counterpart carries", () => {
  for (const spec of ROUTES) {
    const safety = must(loadProfile(spec.unit).safety, `${spec.unit} safety block`);
    assert.ok(safety.device.length > 0, `${spec.unit} names the device the cab calls it`);
    // The schema makes `source` mandatory; this asserts it is not a placeholder.
    // "If it isn't sourced, it isn't enforced" — the limits map's own rule.
    assert.ok(safety.source.length > 40, `${spec.unit}: the device must cite where it came from`);
    // Exactly one cadence, in exactly one unit. A device counting nothing never
    // alerts, which is indistinguishable from a Unit carrying no device at all.
    const byTime = safety.cadenceS != null, byDist = safety.cadenceM != null;
    assert.notEqual(byTime, byDist, `${spec.unit}: needs exactly one of cadenceS / cadenceM`);
    if (byTime) {
      assert.ok(safety.alertS < safety.cadenceS!, `${spec.unit}: the alert must fit inside the cadence`);
    }
  }
});

// The correction that came out of grilling the first G3 build: every device
// watches for an ABSENT DRIVER, so working the handle satisfies all of them.
// These two tests are the same assertion on the two Units that used to differ.
for (const [routeIdx, unit] of [
  // KiHa: the sourced 保安装置 row is ATS-SW + EB装置.
  // 3500: a homem-morto under UIC 641 measures the controls, not a separate channel.
  [3, "jrw-kiha120"],
  [0, "cp-uqe-3500"],
] as [number, string][]) {
  test(`${ROUTES[routeIdx].id}: ${unit}'s device stays quiet while the cab is worked`, () => {
    const safety = must(loadProfile(unit).safety, `${unit}'s device`);
    const { runner } = mkRouteRunner(ROUTES[routeIdx], { safety, rules: { approachConfirmM: 50 } });

    const c = cab(runner, { dt: 0.25 });
    c.departOnTime({ kmh: 30, accel: 0.5 });
    // Well over two full cadences of a worked handle. Nothing should ask: the
    // Driver is demonstrably present.
    for (let i = 0; i < 12; i++) c.cruise({ seconds: 8, notch: i % 2 === 0 ? 1 : 2 });

    assert.equal(allOf(c, "confirm-due").filter((e) => e.kind === "device").length, 0);
    assert.equal(penalty(c, "missed-confirm"), undefined);
  });
}

test("st-moritz-tirano: the Allegra's device is triggered by DISTANCE, at the same place at any speed", () => {
  const safety = must(loadProfile("rhb-abe812").safety, "the Allegra's device");
  assert.equal(safety.cadenceM, 1600, "the sourced AB-EBV band's upper bound");
  assert.equal(safety.cadenceS, undefined, "…and no time cadence to disagree with it");

  // The whole point of choosing the distance mode: the alert lands at the same
  // POSITION whatever the Player was doing with the speed. A time cadence would
  // put it at 552 m at this Route's average and 333 m on a slow climb — outside
  // the band the source permits.
  const alertPosAt = (kmh: number) => {
    const { runner } = mkRouteRunner(ROUTES[2], { safety, rules: { approachConfirmM: 50 } });
    const c = cab(runner, { dt: 0.25, confirms: () => false });
    c.departOnTime({ kmh, accel: 0.5 });
    c.cruise({ untilPos: 1700, notch: 1 });
    const due = allOf(c, "confirm-due").find((e) => e.kind === "device");
    return due ? Math.round(due.posM ?? -1) : null;
  };
  const slow = alertPosAt(25), fast = alertPosAt(50);
  // Asserted non-null first: two nulls compare equal, and a test that passes
  // because nothing ever alerted would be worse than no test.
  assert.ok(slow != null && slow > 0, `expected a device alert on the climb, got ${slow}`);
  assert.equal(slow, fast, "the same metre mark at either speed");
});

// ── Taking a real Service up part-way (G3, story 31) ────────────────────

test("alcantara-castanheira: the Service can be taken up at Oriente, on Oriente's clock", () => {
  const { runner, meta, posAtSourceT } = mkRouteRunner(ROUTES[0], { startAt: "Oriente" });
  const oriente = must(meta.stations.find((s) => s.name === "Oriente"), "Oriente");

  assert.equal(runner.startPosM, posAtSourceT(oriente.arr), "placed at Oriente's own marker");
  assert.equal(runner.view().station, "Oriente");
  // 19:26:00 + (1418 − 7) s = 19:49:31, which is the departure the in-frame
  // Oriente platform display pinned the whole schedule to.
  assert.equal(runner.view().scheduledClock, "19:49:31");
  assert.equal(runner.view().phase, "hold");

  const card = runner.scorecard();
  assert.equal(card.service.from, "Oriente");
  assert.equal(card.service.to, "Castanheira do Ribatejo");
  // Oriente is the eighth of seventeen calls, so ten rows remain to be worked.
  assert.equal(card.stations.length, 10, "Oriente through Castanheira, not the whole card");
});

test("a Service cannot be taken up at a station its Recording runs through", () => {
  // Campolide→Alverca is a non-stop working: Moscavide is passed, not called at,
  // and it is one of the four rows that carry no measured time at all.
  assert.throws(() => mkRouteRunner(ROUTES[1], { startAt: "Moscavide" }),
    /Moscavide|not a station on this Service/);
});

test("alcantara-castanheira: a Segment of the real Service drives only its own stretch", () => {
  // The story's own purpose: a 54-minute Route fitting a shorter session. Oriente
  // to Alverca is four calls out of seventeen.
  const { runner, meta, posAtSourceT } = mkRouteRunner(ROUTES[0], {
    startAt: "Oriente",
    endAt: "Alverca",
  });
  const oriente = must(meta.stations.find((s) => s.name === "Oriente"), "Oriente");

  assert.equal(runner.startPosM, posAtSourceT(oriente.arr), "placed at Oriente's marker");
  const card = runner.scorecard();
  assert.deepEqual(
    (card.stations as StationRow[]).map((s) => s.name),
    ["Oriente", "Moscavide", "Sacavém", "Bobadela", "Santa Iria", "Póvoa", "Alverca"],
  );
  assert.equal(card.service.from, "Oriente");
  assert.equal(card.service.to, "Alverca");
  // Alverca is 12 km short of the Recording's end, so the footage runs well past
  // it and the Player owns the stop — unlike Castanheira, which the Recording
  // ends on.
  assert.equal(card.stations[6].dep, null, "the Service ends on Alverca's arrival");
});
