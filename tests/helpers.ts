// ─────────────────────────────────────────────────────────────────────────
//  Test harness for the Service runner — scripted drive traces.
//
//  The runner is the ONE gameplay seam (ADR-0009): clock / position /
//  velocity / notch go in per tick, objectives + scoring events + engine
//  commands + a final scorecard come out. These helpers drive it exactly the
//  way route-page.ts does — including obeying the engine commands it hands back — so
//  every test asserts external behavior only.
//
//  Prior art: the headless replay validation used during Route ingestion —
//  driving measured Telemetry through the physics without a browser.
// ─────────────────────────────────────────────────────────────────────────

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { createServiceRunner } from "../src/engine/service-runner.ts";

import type {
  MetaStation, Procedure, ServiceCommand, ServiceEvent, ServiceRunner, ServiceRunnerOpts, ServiceView,
} from "../src/engine/service-runner.ts";
import type { LinesCatalogue, RouteMeta, RouteTelemetry, RouteConfig, TrainProfile } from "../schemas/types.js";
import type { UnitModel } from "../src/content/trains.ts";
import type { CoordinateInput } from "../src/engine/engine-coordinate.ts";

/** One scripted move's own output — the events and commands it alone produced. */
export interface Segment {
  events: ServiceEvent[];
  commands: ServiceCommand[];
  /** True once the runner asked for a seek during this move (an overrun). */
  seeked: boolean;
  readonly pos: number;
}

interface MoveOpts {
  accel?: number;
  notch?: number;
  seconds?: number;
  untilPos?: number;
}

/**
 * How the scripted driver handles a standing confirm (G3). Answering is the
 * DEFAULT, because answering is what a competent Driver does and every trace
 * written before the ritual existed is a trace of competent driving. A test
 * about missing one says so explicitly.
 *
 * Consulted ONCE PER PROMPT, at the moment it is asked — not once per tick. A
 * per-tick policy cannot express "miss this one": a counter would run at the
 * trace's tick rate and answer the same prompt it was meant to let lapse.
 */
export type ConfirmPolicy = (c: NonNullable<ServiceView["confirm"]>) => boolean;

/** The scripted driver: the moves a test can make, and the world they act on. */
export interface Cab {
  runner: ServiceRunner;
  dt: number;
  pos: number;
  vel: number;
  notch: number;
  events: ServiceEvent[];
  commands: ServiceCommand[];
  setNotch(n: number): Cab;
  /** Sound the horn on the next tick — a driving action the EB device accepts. */
  soundHorn(): Cab;
  accelTo(kmh: number, opts?: MoveOpts): Segment;
  cruise(opts?: { seconds?: number; untilPos?: number; notch?: number }): Segment;
  brakeToStand(opts: { targetPos: number; decel?: number; notch?: number; standS?: number }): Segment;
  creepTo(targetPos: number, opts?: { kmh?: number; accel?: number; notch?: number; standS?: number }): Segment;
  stand(opts: { seconds: number; notch?: number | null; seg?: Segment | null }): Segment;
  standUntil(pred: (v: ServiceView) => boolean, opts?: { budgetS?: number; notch?: number | null }): Segment;
  standUntilClock(hhmmss: string, opts?: { budgetS?: number; notch?: number | null }): Segment;
  departOnTime(opts?: { kmh?: number; accel?: number }): Segment;
}

const ROOT = path.join(import.meta.dirname, "..");
const readRepo = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

// The Python the repo's tooling runs in: uv's project env (pyproject.toml) when it
// has been synced, and the system python3 otherwise — a test whose deps are absent
// checks that itself and skips, rather than failing on a machine that never synced.
const PY = [path.join(ROOT, ".venv/bin/python"), path.join(ROOT, "venv/bin/python")]
  .find((p) => fs.existsSync(p)) ?? "python3";
/** True when that Python can import every module the tools need. */
const hasPython = (modules: string[]): boolean => {
  try {
    execFileSync(PY, ["-c", `import ${modules.join(", ")}`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

// ── Loading a real Route package ─────────────────────────────────────────
// Assembles a Route the same way route-package.ts does in the browser: the
// authored route.yaml with the generated telemetry.json merged in, paths derived
// from the id. Every Route loads identically now — the old loader took a path per
// Route and Campolide's was a special case, because its config lived at the repo
// root rather than in its own package.
function loadRouteConfig(id: string): CoordinateInput & RouteConfig & { video: string } {
  const route = YAML.parse(readRepo(`routes/${id}/route.yaml`));
  const telemetry = JSON.parse(readRepo(`routes/${id}/telemetry.json`));
  return {
    ...route,
    keyframes: telemetry.keyframes,
    video: route.video ?? `routes/${id}/recording.mp4`,
  };
}

const loadMeta = (id: string): RouteMeta => JSON.parse(readRepo(path.join("routes", id, "meta.json")));
const loadTelemetry = (id: string): RouteTelemetry => JSON.parse(readRepo(path.join("routes", id, "telemetry.json")));
const loadRouteYaml = (id: string): RouteConfig => YAML.parse(readRepo(path.join("routes", id, "route.yaml")));

// The Unit a Route is driven as, straight off disk — the same profile.yaml the
// engine fetches (ensen#9 D3). Read rather than restated: the tests need the
// unit's speed ceiling, and a copy of that number here would be one more mirror
// of the kind step 1 deleted.
const loadProfile = (id: string): TrainProfile => YAML.parse(readRepo(path.join("trains", id, "profile.yaml")));
const loadLines = (): LinesCatalogue["lines"] => YAML.parse(readRepo("lines.yaml")).lines;

// A 3-station toy Service. Deliberately small and round so expected values in
// the tests are worked by hand from the spec, never recomputed from the code.
//   A  dep 10:00:00              at    0 m   (source t=100)
//   B  arr 10:03:20 / dep 10:04:00  at 1000 m   (source t=300 / 340)
//   C  arr 10:08:20              at 2000 m   (source t=600, terminus)
const STATIONS: MetaStation[] = [
  { name: "A", km: 0.0, arr: null, dep: 100, stop: true },
  { name: "B", km: 1.0, arr: 300, dep: 340, stop: true },
  { name: "C", km: 2.0, arr: 600, dep: null, stop: true },
];

// Engine coordinate ← source time. Piecewise linear through the station
// anchors, with the dwell at B held flat (distance does not advance while the
// recorded train stands at the platform).
function posAtSourceT(t: number): number {
  if (t <= 100) return 0;
  if (t <= 300) return ((t - 100) / 200) * 1000;
  if (t <= 340) return 1000;
  if (t <= 600) return 1000 + ((t - 340) / 260) * 1000;
  return 2000;
}

function mkRunner(over: Partial<ServiceRunnerOpts> = {}): ServiceRunner {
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
function mkNonStopRunner(over: Partial<ServiceRunnerOpts> = {}): ServiceRunner {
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

function cab(
  runner: ServiceRunner,
  { from = 0, dt = DT, confirms = () => true, automatic }:
    { from?: number; dt?: number; confirms?: ConfirmPolicy; automatic?: ReadonlySet<Procedure> } = {},
): Cab {
  // One tick: feed the runner, collect its output, obey its commands. A seek
  // places the train at the stop position and cuts it to a stand — the engine
  // does exactly this, which is what ends an overrun.
  let lastPos = from;
  let hornOnce = false;
  // The standing decision: made when a prompt is asked, held until it resolves.
  let answering = false;
  function step(seg: Segment): boolean {
    // Driving is forward-only (ADR-0003): the only way back is a discrete
    // seek the runner asked for. A trace that drifts backwards is a broken
    // trace, and would otherwise quietly mis-score the run.
    if (c.pos < lastPos - 1e-9) {
      throw new Error(`trace went backwards: ${lastPos.toFixed(2)} → ${c.pos.toFixed(2)} m`);
    }
    lastPos = c.pos;
    // A confirm the runner raised on an EARLIER tick is what the Player can see
    // and answer, which is exactly what view() reports — so reading it here and
    // answering on this tick is a Driver reacting inside one frame, not a test
    // reaching into the runner's private state.
    const confirm = runner.view().confirm != null && answering;
    const horn = hornOnce;
    hornOnce = false;
    const out = runner.tick({ dt: c.dt, pos: c.pos, vel: c.vel, notch: c.notch, confirm, horn, automatic });
    // A prompt was raised on this tick — including one promoted out of the queue
    // as another resolved, which is why the decision is taken AFTER the tick,
    // against whatever is now standing.
    if (out.events.some((e) => e.type === "confirm-due")) {
      const asked = runner.view().confirm;
      answering = asked != null && confirms(asked);
    }
    for (const bucket of [c, seg]) {
      bucket.events.push(...out.events);
      bucket.commands.push(...out.commands);
    }
    const seek = out.commands.find((x): x is Extract<ServiceCommand, { cmd: "seek" }> => x.cmd === "seek");
    if (seek) { c.pos = seek.posM; lastPos = c.pos; c.vel = 0; seg.seeked = true; }
    return !seg.seeked;
  }

  const segment = (): Segment =>
    ({ events: [], commands: [], seeked: false, get pos() { return c.pos; } });

  // The moves live in the object rather than being bolted on afterwards, so the
  // Cab a test is handed is complete by construction — every method below is
  // part of the type above, and the `c` they close over is this same object.
  const c: Cab = {
    runner, dt,
    pos: from, vel: 0, notch: 0,
    events: [], commands: [],

    // Move the handle. Multi-notch jumps are what the ride-quality axis notices,
    // so tests that care set this explicitly.
    setNotch(n) { c.notch = n; return c; },

    soundHorn() { hornOnce = true; return c; },

    // Accelerate to `kmh` at `accel` m/s², then hold that speed for the rest of
    // the move (`seconds`, or until `untilPos`).
    accelTo(kmh, { accel = 0.6, notch = 1, seconds = Infinity, untilPos = Infinity } = {}) {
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
    },

    // Hold the current speed.
    cruise({ seconds = Infinity, untilPos = Infinity, notch = 0 } = {}) {
      const seg = segment();
      c.notch = notch;
      for (let t = 0; t < seconds - 1e-9 && c.pos < untilPos; t += c.dt) {
        c.pos += c.vel * c.dt;
        if (!step(seg)) break;
      }
      return seg;
    },

    // Coast up to the brake point, then a constant `decel` ramp laid so the
    // train rests exactly on `targetPos` — stop errors are asserted in
    // centimetres, so an approximate landing would make them meaningless.
    // `decel` is also the stop jolt the ride-quality axis sees.
    brakeToStand({ targetPos, decel = 0.4, notch = -1, standS = 1.5 }) {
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
    },

    // Creep forward onto the mark and stand — the recovery a Player makes after
    // stopping short of the band.
    creepTo(targetPos, { kmh = 3, accel = 0.3, notch = 1, standS = 1.5 } = {}) {
      const seg = segment();
      const creep = kmh / KMH;
      c.notch = notch;
      const rampDown: number[] = [];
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
    },

    stand({ seconds, notch = null, seg = null }) {
      const s = seg || segment();
      if (notch != null) c.notch = notch;
      c.vel = 0;
      for (let t = 0; t < seconds - 1e-9; t += c.dt) if (!step(s)) break;
      return s;
    },

    standUntil(pred, { budgetS = 900, notch = null } = {}) {
      const seg = segment();
      if (notch != null) c.notch = notch;
      c.vel = 0;
      for (let t = 0; t < budgetS; t += c.dt) {
        if (pred(runner.view())) return seg;
        if (!step(seg)) break;
      }
      throw new Error(`standUntil: predicate never held within ${budgetS} s`);
    },

    // Stand on the line until the Service clock reads `hhmmss` — lets a test
    // place an arrival exactly against the timetable regardless of how fast the
    // trace drove there.
    standUntilClock(hhmmss, opts) { return c.standUntil((v) => v.clock >= hhmmss, opts); },

    // Sit out the pre-departure hold and pull away on the minute.
    departOnTime({ kmh = 30, accel = 0.6 } = {}) {
      const seg = c.standUntil((v) => v.departWindowOpen);
      const away = c.accelTo(kmh, { accel });
      seg.events.push(...away.events);
      seg.commands.push(...away.commands);
      return seg;
    },
  };

  return c;
}

type Trace = Pick<Cab, "events" | "commands"> | Segment;

// "This event/row/view must be there, and the test is about what it CONTAINS."
// Reads as an assertion, and fails as one — a missing event says so by name
// instead of throwing on a property of undefined ten lines later.
function must<T>(value: T | null | undefined, what = "value"): T {
  if (value == null) throw new Error(`expected ${what} to be present`);
  return value;
}
const kinds = (tr: Trace) => tr.events.map((e) => e.type);
const firstOf = (tr: Trace, type: ServiceEvent["type"]) => tr.events.find((e) => e.type === type);
const allOf = (tr: Trace, type: ServiceEvent["type"]) => tr.events.filter((e) => e.type === type);
// Narrowed by the command name, so a test reading `.posM` off a seek gets the
// seek's own shape rather than the union of both commands.
const cmdsOf = <K extends ServiceCommand["cmd"]>(tr: Trace, cmd: K) =>
  tr.commands.filter((x): x is Extract<ServiceCommand, { cmd: K }> => x.cmd === cmd);
const penalty = (tr: Trace, reason: string) =>
  tr.events.find((e) => e.type === "penalty" && e.reason === reason);

export {
  STATIONS, posAtSourceT, mkRunner, mkNonStopRunner,
  DT, cab, kinds, firstOf, allOf, cmdsOf, penalty, must,
  ROOT, readRepo, loadRouteConfig, loadMeta, loadTelemetry, loadRouteYaml,
  loadProfile, loadLines, PY, hasPython,
};

/** Node has no canvas for the Unit models to paint their textures on, so one that paints nothing stands in. */
export function paintNothing(): void {
  (globalThis as { document?: unknown }).document = { createElement: () => blankCanvas() };
}
/** The model of a Unit as it is made in code; or as made in Blender, where there is no other. Wants `paintNothing` first. */
export async function modelOf(id: string): Promise<UnitModel> {
  const profile = YAML.parse(readRepo(`trains/${id}/profile.yaml`)) as TrainProfile;
  if (fs.existsSync(path.join(ROOT, `src/unit-models/${id}.ts`))) return (await import(`../src/unit-models/${id}.ts`)).default(profile);
  globalThis.fetch = async (url) => new Response(fs.readFileSync(path.join(ROOT, String(url))));
  return (await import(`../src/unit-models/${id}-blender.ts`)).default(profile);
}
/** One that paints nothing but what `own` does. */
export function blankCanvas(own: Record<string, unknown> = {}) {
  const canvas = { width: 1, height: 1, getContext: () => ctx };
  const state: Record<string | symbol, unknown> = { canvas, ...own };
  const ctx: unknown = new Proxy(state, {
    get: (target, key) => (key in target ? target[key]
      : key === "createImageData" || key === "getImageData" ? (...of: number[]) => ({ data: new Uint8ClampedArray(of.at(-2)! * of.at(-1)! * 4) })
        : () => ({ addColorStop() {}, setTransform() {} })),
    set: (target, key, value) => { target[key] = value; return true; },
  });
  return canvas;
}
