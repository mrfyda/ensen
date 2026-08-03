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
//  validation: the engine's telemetry integration is reproduced here (the
//  trapezoid rule over the keyframes, exactly as sim.js does it) so no browser
//  is needed.
// ─────────────────────────────────────────────────────────────────────────

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { createServiceRunner, parseClock } = require("../service-runner.js");
const { cab } = require("./helpers.js");

const ROOT = path.join(__dirname, "..");

// Each ingested Route, with the Unit ceiling its authentic pairing brings.
const ROUTES = [
  { id: "alcantara-castanheira", telemetry: "routes/alcantara-castanheira/telemetry.js", unitMaxKmh: 140 },
  { id: "campolide-alverca", telemetry: "telemetry-route.js", unitMaxKmh: 120 },
  { id: "st-moritz-tirano", telemetry: "routes/st-moritz-tirano/telemetry.js", unitMaxKmh: 100 },
  { id: "minami-otari-itoigawa", telemetry: "routes/minami-otari-itoigawa/telemetry.js", unitMaxKmh: 95 },
];

// The Route's telemetry.js is a browser script that assigns onto a global
// ROUTE; hand it a bare object and take what it wrote. In the browser the page
// loads config.js first, so the base defaults it sets are seeded here too —
// telemetry-route.js in particular inherits its fps from there.
const CONFIG_DEFAULTS = { fps: 30, sleeperSpacingM: 0.6 };

function loadTelemetry(rel) {
  const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
  const ROUTE = Object.assign({}, CONFIG_DEFAULTS);
  new Function("ROUTE", src)(ROUTE);
  return ROUTE;
}

const loadMeta = (id) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, "routes", id, "meta.json"), "utf8"));

// The lowest sourced limit anywhere over [fromM, toM] — what a Driver who
// keeps to the map may cruise at across the whole stretch. Unscored gaps
// impose nothing, so they return Infinity and let the caller's own cap bind.
function sourcedCapKmh(meta, fromM, toM) {
  let cap = Infinity;
  for (const l of meta.limits) {
    if (l.toKm * 1000 > fromM && l.fromKm * 1000 < toM) cap = Math.min(cap, l.kmh);
  }
  return cap;
}

// Telemetry → engine coordinate, as sim.js builds it: piecewise-linear speed
// over the keyframes, integrated by the trapezoid rule per source frame.
const routeCache = new Map();

function buildRoute(rel) {
  if (routeCache.has(rel)) return routeCache.get(rel);
  const cfg = loadTelemetry(rel);
  const k = cfg.keyframes;
  const speedAt = (t) => {
    if (t <= k[0].t) return k[0].v / 3.6;
    if (t >= k[k.length - 1].t) return k[k.length - 1].v / 3.6;
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i].t) {
        const a = k[i - 1], b = k[i];
        return (a.v + ((t - a.t) / (b.t - a.t)) * (b.v - a.v)) / 3.6;
      }
    }
    return k[k.length - 1].v / 3.6;
  };
  const dt = 1 / cfg.fps;
  const dist = new Float64Array(cfg.frameCount);
  let d = 0;
  for (let i = 1; i < cfg.frameCount; i++) {
    d += 0.5 * (speedAt((i - 1) * dt) + speedAt(i * dt)) * dt;
    dist[i] = d;
  }
  const posAtSourceT = (t) =>
    dist[Math.max(0, Math.min(cfg.frameCount - 1, Math.round(t * cfg.fps)))];
  const built = { cfg, dist, totalM: dist[cfg.frameCount - 1], posAtSourceT };
  routeCache.set(rel, built);
  return built;
}

function mkRouteRunner(spec) {
  const meta = loadMeta(spec.id);
  const { totalM, posAtSourceT } = buildRoute(spec.telemetry);
  const runner = createServiceRunner({
    stations: meta.stations,
    anchor: meta.anchor,
    limits: meta.limits,
    service: meta.service,
    totalM,
    unitMaxKmh: spec.unitMaxKmh,
    posAtSourceT,
  });
  return { meta, runner, totalM, posAtSourceT };
}

for (const spec of ROUTES) {
  test(`${spec.id}: the Route package yields a runnable Service`, () => {
    const meta = loadMeta(spec.id);

    assert.ok(meta.anchor, "meta.json carries a wall-clock anchor");
    assert.ok(Number.isFinite(parseClock(meta.anchor.wallClock)), "the anchor time parses");
    assert.equal(typeof meta.anchor.source, "string");
    assert.ok(meta.anchor.source.length > 40, "the anchor cites where it came from");
    assert.equal(typeof meta.anchor.synthetic, "boolean");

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

  test(`${spec.id}: every limits entry is sourced and lands on the line`, () => {
    const meta = loadMeta(spec.id);
    assert.ok(Array.isArray(meta.limits) && meta.limits.length, "a sourced limits map is present");
    assert.equal(typeof meta.limitsCoverage, "string", "coverage — including the gaps — is stated");

    const lastKm = meta.stations[meta.stations.length - 1].km;
    let prevToKm = -Infinity;
    for (const l of meta.limits) {
      assert.ok(l.toKm > l.fromKm, `${l.fromKm}–${l.toKm} runs forwards`);
      assert.ok(l.fromKm >= prevToKm - 1e-9, "limit segments do not overlap");
      prevToKm = l.toKm;
      assert.ok(l.toKm <= lastKm + 1e-9, `${l.toKm} km is on the line (ends at ${lastKm})`);
      assert.ok(Number.isFinite(l.kmh) && l.kmh > 0, "a numeric limit");
      // "If it isn't sourced, it isn't shown" — every entry cites its source.
      assert.equal(typeof l.source, "string");
      assert.ok(l.source.length > 30, `${l.kmh} km/h cites a real source, not a stub`);
    }
  });
}

test("alcantara-castanheira: the Unit ceiling never lets a sourced limit exceed it", () => {
  const { runner } = mkRouteRunner(ROUTES[0]);
  cab(runner).departOnTime({ kmh: 40 });
  const lim = runner.view().limit;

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
  assert.equal(card.stations[0].dep.scheduledClock, "19:26:00");
  assert.equal(card.stations[16].arr.scheduledClock, "20:20:11");

  // Punctuality and ride quality are properties of how well this scripted
  // driver drives, not of the Route package, so they are bounded rather than
  // pinned: a competent run of the real timetable should grade well.
  assert.ok(card.axes.punctuality.score > 85, `punctuality ${card.axes.punctuality.score}`);
  assert.ok(card.axes.driving.score > 85, `ride quality ${card.axes.driving.score}`);
  assert.ok(["S", "A"].includes(card.grade), `graded ${card.grade} on ${card.total}`);
});
