// The page's own loop without the page: the physics, then the Service runner,
// with the autopilot's hands on the controls.

import { createAutopilot } from "../src/engine/autopilot.ts";
import { createServiceRunner } from "../src/engine/service-runner.ts";
import { step } from "../src/engine/train-physics.ts";

import type { ServiceRun } from "../src/content/timetabled-service.ts";
import type { Scorecard, ServiceEvent } from "../src/engine/service-runner.ts";
import type { Motion, TrainPhysics } from "../src/engine/train-physics.ts";

/** Seconds: the longest step the page takes, and how often the autopilot looks up. */
const DT = 0.05, LOOKS = 4;
/** Seconds without moving after which a train is stuck: longer than any wait in the timetable. */
const STUCK_S = 1800;

export interface Driven {
  finished: boolean;
  events: ServiceEvent[];
  /** How the train was moving when it ran past a stop. */
  overruns: { station: string; kmh: number; notch: number; gradient: number }[];
  scorecard: Scorecard;
  posM: number;
  clockS: number;
}

/** `readyS` is the clock at the end of the run before, where the train changed ends. */
export function drive(run: ServiceRun, phys: TrainPhysics, readyS?: number): Driven {
  const runner = createServiceRunner({ ...run.runner, readyS }), hands = createAutopilot(phys, run.limits);
  const totalM = run.runner.totalM!, events: ServiceEvent[] = [], overruns: Driven["overruns"] = [];
  let at: Motion = { pos: runner.startPosM, vel: 0 }, notch = -3, still = 0, finished = false;
  for (let tick = 0; !finished && still < STUCK_S; tick++) {
    const gradient = run.gradient(at.pos);
    let confirm = false;
    if (tick % LOOKS === 0) {
      const view = runner.view();
      ({ notch, confirm } = hands({ posM: at.pos, vel: at.vel, notch, gradient, view }));
      if (view.ebLock.active) notch = -5;
    }
    at = step(phys, at, { dt: DT, notch, gradient, totalM });
    const out = runner.tick({ dt: DT, pos: at.pos, vel: at.vel, notch, confirm });
    for (const e of out.events) {
      events.push(e);
      if (e.type === "finished") finished = true;
      if (e.type === "overrun") overruns.push({ station: e.station, kmh: at.vel * 3.6, notch, gradient });
    }
    for (const c of out.commands) if (c.cmd === "seek") at = { pos: c.posM, vel: 0 };
    still = at.vel > 0 ? 0 : still + DT;
  }
  return { finished, events, overruns, scorecard: runner.scorecard(), posM: at.pos, clockS: runner.view().clockS };
}
