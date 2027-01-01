// The page's own loop without the page: the physics, then the other trains and
// the signals, then the Service runner, with the autopilot's hands on the controls.

import { createAutopilot } from "../src/engine/autopilot.ts";
import { feltBy } from "../src/engine/limits-ahead.ts";
import { createServiceRunner, parseClock } from "../src/engine/service-runner.ts";
import { HOLD_NOTCH, step } from "../src/engine/train-physics.ts";

import type { ServiceRun } from "../src/content/timetabled-service.ts";
import type { Scorecard, ServiceEvent } from "../src/engine/service-runner.ts";
import type { SignalAhead, Traffic } from "../src/engine/traffic.ts";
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
  /** Every signal it went by, with what that showed as the train reached it; and those it stood at. */
  signals: (Pick<SignalAhead, "id" | "kind" | "name" | "aspect" | "assumed"> & { posM: number; clockS: number; stood: boolean; atSight: boolean })[];
}

/** The line it shares with other trains. */
export interface OnTheLine {
  traffic: Traffic;
  /** Which of the Service's runs this is. */
  run: number;
  /** The traffic's clock when the runner's reads 00:00 (s). */
  offsetS: number;
  /** Seconds that it stands at its first station after its time, doing nothing. */
  lingerS?: number;
}

/** `readyS` is the clock at the end of the run before, where the train changed ends. */
export function drive(run: ServiceRun, phys: TrainPhysics, readyS?: number, line?: OnTheLine, hands = createAutopilot(phys, feltBy(run.limits, run.runner.lengthM!))): Driven {
  const runner = createServiceRunner({ ...run.runner, readyS });
  const totalM = run.runner.totalM!, events: ServiceEvent[] = [], overruns: Driven["overruns"] = [], signals: Driven["signals"] = [];
  let at: Motion = { pos: runner.startPosM, vel: 0 }, notch = HOLD_NOTCH, still = 0, finished = false, ahead: SignalAhead | null = null, stood = false;
  const goesS = line?.lingerS ? parseClock(run.runner.anchor.wallClock) + line.lingerS : -Infinity;
  const others = (dt: number) => {
    line!.traffic.tick(dt, { run: line!.run, noseM: run.originM + at.pos, vel: at.vel });
    const next = line!.traffic.signalAhead();
    if (ahead && next?.id !== ahead.id) {
      signals.push({ id: ahead.id, kind: ahead.kind, name: ahead.name, aspect: ahead.aspect, assumed: ahead.assumed, posM: at.pos, clockS: runner.view().clockS, stood, atSight: ahead.aspect === "red" && ahead.standS !== null && !ahead.leftS });
      stood = false;
    }
    if (next && at.vel === 0 && next.aspect === "red" && next.distanceM < 60) stood = true;
    ahead = next;
  };
  if (line) others(Math.max(0, runner.view().clockS + line.offsetS - line.traffic.clockS()));
  for (let tick = 0; !finished && still < STUCK_S + (line?.lingerS ?? 0); tick++) {
    const gradient = run.gradient(at.pos);
    let confirm = false;
    if (tick % LOOKS === 0) {
      const view = runner.view();
      ({ notch, confirm } = hands({ posM: at.pos, vel: at.vel, notch, gradient, view }));
      if (view.held !== null) notch = Math.min(notch, view.held);
      if (view.clockS < goesS) notch = HOLD_NOTCH;
    }
    at = step(phys, at, { dt: DT, notch, gradient, totalM });
    if (line) others(DT);
    const out = runner.tick({ dt: DT, pos: at.pos, vel: at.vel, notch, confirm, signal: ahead, speeds: line?.traffic.speeds(), crossingS: line?.traffic.crossingS() });
    for (const e of out.events) {
      events.push(e);
      if (e.type === "finished") finished = true;
      if (e.type === "overrun") overruns.push({ station: e.station, kmh: at.vel * 3.6, notch, gradient });
    }
    for (const c of out.commands) {
      if (c.cmd === "seek") at = { pos: c.posM, vel: 0 };
      else if (c.cmd === "compress" && line) others(c.jumpS);
    }
    still = at.vel > 0 ? 0 : still + DT;
  }
  return { finished, events, overruns, scorecard: runner.scorecard(), posM: at.pos, clockS: runner.view().clockS, signals };
}
