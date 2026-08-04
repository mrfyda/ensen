// ─────────────────────────────────────────────────────────────────────────
//  Test harness for the Service runner — scripted drive traces.
//
//  The runner is the ONE gameplay seam (ADR-0009): clock / position /
//  velocity / notch go in per tick, objectives + scoring events + engine
//  commands + a final scorecard come out. These helpers drive it exactly the
//  way sim.js does — including obeying the engine commands it hands back — so
//  every test asserts external behavior only.
//
//  Prior art: the headless replay validation used during Route ingestion —
//  driving measured Telemetry through the physics without a browser.
// ─────────────────────────────────────────────────────────────────────────

import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { createServiceRunner } from "../service-runner.js";

const ROOT = path.join(import.meta.dirname, "..");
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

// ── Loading a real Route package ─────────────────────────────────────────
// Assembles a Route the same way route-package.js does in the browser: the
// authored route.yaml with the generated telemetry.json merged in, paths derived
// from the id. Every Route loads identically now — the old loader took a path per
// Route and Campolide's was a special case, because its config lived at the repo
// root rather than in its own package.
function loadRouteConfig(id) {
  const route = YAML.parse(readRepo(`routes/${id}/route.yaml`));
  const telemetry = JSON.parse(readRepo(`routes/${id}/telemetry.json`));
  return {
    ...route,
    keyframes: telemetry.keyframes,
    video: route.video ?? `routes/${id}/recording.mp4`,
  };
}

const loadMeta = (id) => JSON.parse(readRepo(path.join("routes", id, "meta.json")));
const loadTelemetry = (id) => JSON.parse(readRepo(path.join("routes", id, "telemetry.json")));
const loadRouteYaml = (id) => YAML.parse(readRepo(path.join("routes", id, "route.yaml")));

// The Unit a Route is driven as, straight off disk — the same profile.yaml the
// engine fetches (ensen#9 D3). Read rather than restated: the tests need the
// unit's speed ceiling, and a copy of that number here would be one more mirror
// of the kind step 1 deleted.
const loadProfile = (id) => YAML.parse(readRepo(path.join("trains", id, "profile.yaml")));
const loadLines = () => YAML.parse(readRepo("lines.yaml")).lines;

// A 3-station toy Service. Deliberately small and round so expected values in
// the tests are worked by hand from the spec, never recomputed from the code.
//   A  dep 10:00:00              at    0 m   (source t=100)
//   B  arr 10:03:20 / dep 10:04:00  at 1000 m   (source t=300 / 340)
//   C  arr 10:08:20              at 2000 m   (source t=600, terminus)
const STATIONS = [
  { name: "A", km: 0.0, arr: null, dep: 100, stop: true },
  { name: "B", km: 1.0, arr: 300, dep: 340, stop: true },
  { name: "C", km: 2.0, arr: 600, dep: null, stop: true },
];

// Engine coordinate ← source time. Piecewise linear through the station
// anchors, with the dwell at B held flat (distance does not advance while the
// recorded train stands at the platform).
function posAtSourceT(t) {
  if (t <= 100) return 0;
  if (t <= 300) return ((t - 100) / 200) * 1000;
  if (t <= 340) return 1000;
  if (t <= 600) return 1000 + ((t - 340) / 260) * 1000;
  return 2000;
}

function mkRunner(over = {}) {
  return createServiceRunner({
    stations: STATIONS,
    totalM: 2100,          // the Recording runs 100 m past the terminus marker
    posAtSourceT,
    anchor: { wallClock: "10:00:00", sourceT: 100 },
    unitMaxKmh: 100,
    ...over,
  });
}

// A non-stop Service over the same ground: the Player runs through the middle
// station and comes to a stand only at the terminus.
function mkNonStopRunner(over = {}) {
  return mkRunner({
    stations: [
      { name: "A", km: 0.0, t: 100, kind: "dep" },
      { name: "B", km: 1.0, t: 300, kind: "pass" },
      { name: "C", km: 2.0, t: 600, kind: "arr" },
    ],
    ...over,
  });
}

// ── The Cab: a scripted driver ───────────────────────────────────────────
// Tests drive the runner the way a Player would — pull away, cruise, brake to
// a stand, wait — and read back the events and commands each move produced.
// Velocity is continuous across moves, so the ride-quality accumulators see a
// plausible drive rather than step functions.

const DT = 0.1;      // trace tick — 10 Hz; the runner is dt-agnostic
const KMH = 3.6;

function cab(runner, { from = 0, dt = DT } = {}) {
  const c = {
    runner, dt,
    pos: from, vel: 0, notch: 0,
    events: [], commands: [],
  };

  // One tick: feed the runner, collect its output, obey its commands. A seek
  // places the train at the stop position and cuts it to a stand — the engine
  // does exactly this, which is what ends an overrun.
  let lastPos = c.pos;
  function step(seg) {
    // Driving is forward-only (DESIGN.md D7): the only way back is a discrete
    // seek the runner asked for. A trace that drifts backwards is a broken
    // trace, and would otherwise quietly mis-score the run.
    if (c.pos < lastPos - 1e-9) {
      throw new Error(`trace went backwards: ${lastPos.toFixed(2)} → ${c.pos.toFixed(2)} m`);
    }
    lastPos = c.pos;
    const out = runner.tick({ dt: c.dt, pos: c.pos, vel: c.vel, notch: c.notch });
    for (const bucket of [c, seg]) {
      bucket.events.push(...out.events);
      bucket.commands.push(...out.commands);
    }
    const seek = out.commands.find((x) => x.cmd === "seek");
    if (seek) { c.pos = seek.posM; lastPos = c.pos; c.vel = 0; seg.seeked = true; }
    return !seg.seeked;
  }

  const segment = () => ({ events: [], commands: [], seeked: false, get pos() { return c.pos; } });

  // Move the handle. Multi-notch jumps are what the ride-quality axis notices,
  // so tests that care set this explicitly.
  c.setNotch = (n) => { c.notch = n; return c; };

  // Accelerate to `kmh` at `accel` m/s², then hold that speed for the rest of
  // the move (`seconds`, or until `untilPos`).
  c.accelTo = (kmh, { accel = 0.6, notch = 1, seconds = Infinity, untilPos = Infinity } = {}) => {
    const seg = segment();
    const target = kmh / KMH;
    c.notch = notch;
    for (let t = 0; t < seconds - 1e-9 && c.pos < untilPos; t += c.dt) {
      c.vel = Math.min(target, c.vel + accel * c.dt);
      c.pos += c.vel * c.dt;
      if (!step(seg)) break;
      if (c.vel >= target && seconds === Infinity && untilPos === Infinity) break;
    }
    return seg;
  };

  // Hold the current speed.
  c.cruise = ({ seconds = Infinity, untilPos = Infinity, notch = 0 } = {}) => {
    const seg = segment();
    c.notch = notch;
    for (let t = 0; t < seconds - 1e-9 && c.pos < untilPos; t += c.dt) {
      c.pos += c.vel * c.dt;
      if (!step(seg)) break;
    }
    return seg;
  };

  // Coast up to the brake point, then a constant `decel` ramp laid so the
  // train rests exactly on `targetPos` — stop errors are asserted in
  // centimetres, so an approximate landing would make them meaningless.
  // `decel` is also the stop jolt the ride-quality axis sees.
  c.brakeToStand = ({ targetPos, decel = 0.4, notch = -1, standS = 1.5 } = {}) => {
    const seg = segment();
    const brakePoint = targetPos - (c.vel * c.vel) / (2 * decel);

    // Coast up to the brake point without ever passing it.
    while (c.pos + c.vel * c.dt <= brakePoint) {
      c.pos += c.vel * c.dt;
      if (!step(seg)) return seg;
    }
    if (c.pos < brakePoint) { c.pos = brakePoint; if (!step(seg)) return seg; }

    // Brake at the rate that actually lands on targetPos from where the train
    // is. With room to spare that is exactly `decel`; entering late it is a
    // little harder — which is what a real approach does, and keeps the trace
    // forward-only rather than snapping backwards to an ideal brake point.
    const remaining = Math.max(1e-9, targetPos - c.pos);
    const rate = c.vel > 0 ? (c.vel * c.vel) / (2 * remaining) : decel;
    c.notch = notch;
    while (c.vel > 0) {
      c.vel = Math.max(0, c.vel - rate * c.dt);
      c.pos = Math.min(targetPos, c.pos + c.vel * c.dt);
      if (!step(seg)) return seg;
    }
    c.pos = targetPos;                          // clear the discretisation residue
    c.vel = 0;
    c.stand({ seconds: standS, seg });
    return seg;
  };

  // Creep forward onto the mark and stand — the recovery a Player makes after
  // stopping short of the band.
  c.creepTo = (targetPos, { kmh = 3, accel = 0.3, notch = 1, standS = 1.5 } = {}) => {
    const seg = segment();
    const creep = kmh / KMH;
    c.notch = notch;
    const rampDown = [];
    for (let v = creep; v > 0; ) { v = Math.max(0, v - accel * c.dt); rampDown.push(v); }
    const stopDist = rampDown.reduce((a, v) => a + v * c.dt, 0);
    while (c.pos < targetPos - stopDist - creep * c.dt) {
      c.vel = Math.min(creep, c.vel + accel * c.dt);
      c.pos += c.vel * c.dt;
      if (!step(seg)) return seg;
    }
    c.pos = targetPos - stopDist;
    c.vel = creep;
    if (!step(seg)) return seg;
    c.notch = 0;
    for (const v of rampDown) {
      c.vel = v;
      c.pos += v * c.dt;
      if (!step(seg)) return seg;
    }
    c.pos = targetPos;
    c.vel = 0;
    c.stand({ seconds: standS, seg });
    return seg;
  };

  c.stand = ({ seconds, notch = null, seg = null } = {}) => {
    const s = seg || segment();
    if (notch != null) c.notch = notch;
    c.vel = 0;
    for (let t = 0; t < seconds - 1e-9; t += c.dt) if (!step(s)) break;
    return s;
  };

  c.standUntil = (pred, { budgetS = 900, notch = null } = {}) => {
    const seg = segment();
    if (notch != null) c.notch = notch;
    c.vel = 0;
    for (let t = 0; t < budgetS; t += c.dt) {
      if (pred(runner.view())) return seg;
      if (!step(seg)) break;
    }
    throw new Error(`standUntil: predicate never held within ${budgetS} s`);
  };

  // Stand on the line until the Service clock reads `hhmmss` — lets a test
  // place an arrival exactly against the timetable regardless of how fast the
  // trace drove there.
  c.standUntilClock = (hhmmss, opts) => c.standUntil((v) => v.clock >= hhmmss, opts);

  // Sit out the pre-departure hold and pull away on the minute.
  c.departOnTime = ({ kmh = 30, accel = 0.6 } = {}) => {
    const seg = c.standUntil((v) => v.departWindowOpen);
    const away = c.accelTo(kmh, { accel });
    seg.events.push(...away.events);
    seg.commands.push(...away.commands);
    return seg;
  };

  return c;
}

const kinds = (tr) => tr.events.map((e) => e.type);
const firstOf = (tr, type) => tr.events.find((e) => e.type === type);
const allOf = (tr, type) => tr.events.filter((e) => e.type === type);
const cmdsOf = (tr, cmd) => tr.commands.filter((x) => x.cmd === cmd);
const penalty = (tr, reason) => tr.events.find((e) => e.type === "penalty" && e.reason === reason);

export {
  STATIONS, posAtSourceT, mkRunner, mkNonStopRunner,
  DT, cab, kinds, firstOf, allOf, cmdsOf, penalty,
  ROOT, readRepo, loadRouteConfig, loadMeta, loadTelemetry, loadRouteYaml,
  loadProfile, loadLines,
};
