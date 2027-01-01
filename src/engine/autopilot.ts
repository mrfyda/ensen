// ─────────────────────────────────────────────────────────────────────────
//  AUTOPILOT — drives a Service on the Player's own controls.
//
//  It is told what the Player can see: where the train is, its speed, the slope
//  under it, and the Service runner's own view (stop distance, clock, prompts).
//  It answers with the handle, one notch at a time, and the confirm key. It knows
//  its train and its line as a Driver does: the profile, and the speed boards.
//  It stops for signals at danger, goes on at sight where one lets it, and leaves no
//  platform against one.
//
//  Runs to the timetable: with time in hand it holds back, and late it goes as
//  hard as the limits let it.
//
//  Pure, like the physics and the runner: the caller steps all three.
// ─────────────────────────────────────────────────────────────────────────

import { brakeRate, teFactor } from "./train-physics.ts";

import type { ServiceView } from "./service-runner.ts";
import type { TrainPhysics } from "./train-physics.ts";

export interface Sight {
  posM: number;
  /** m/s */
  vel: number;
  notch: number;
  /** Rise per metre under the train. */
  gradient: number;
  view: ServiceView;
}

export interface Hands {
  notch: number;
  confirm: boolean;
}

/** From here on, this speed. */
export interface Board { fromM: number; kmh: number }

const KMH = 3.6, G = 9.81;
/** Kept under every limit (km/h). */
const MARGIN_KMH = 1;
/** Seconds over which it makes up a difference in speed. */
const EASE_S = 1.5;
/** Brake notch it plans with, on time and late. */
const EASY = 2, FIRM = 3;
/** The steepest descent it keeps braking in hand for: the most the broad gauge has. */
const STEEPEST = 0.025;
/** Seconds before time that it aims to arrive, and how often it works that out again. */
const EARLY_S = 5, REPLAN_S = 5;
/** Slowest it goes to use up time (km/h). */
const DAWDLE_KMH = 40;
/** Metres short of the marker from which it brakes to a stand, and how far past it still counts as there. */
const THERE_M = 0.3, PAST_M = 2;
/** Metres short of a signal at danger where it means to stand, and how near that is there. */
const SHORT_M = 15, NEAR_M = 2;
const HOLD_NOTCH = -3;

/** `boards` in order along the line, the first at or before the start. */
export function createAutopilot(phys: TrainPhysics, boards: Board[]): (see: Sight) => Hands {
  const allowed = boards.map((b) => (Math.min(b.kmh, phys.maxSpeed) - MARGIN_KMH) / KMH);
  let board = 0;                  // the one in force
  let braking = false, closing = false;      // `closing`: has braked for what is next, so no more power towards it
  let cap = Infinity, planAt = -Infinity;
  let dangerAt = Infinity;        // where the signal at danger is that it knows of (m)

  /** What `n` notches of brake do on this slope (m/s²). */
  const slowing = (n: number, gradient: number) => brakeRate(phys, n, gradient);

  /** Seconds to a stand `stopM` ahead, never faster than `top` (m/s). */
  function runTime({ posM, vel }: Sight, stopM: number, top: number): number {
    let t = 0, v = vel;
    const change = (to: number) => {
      const rate = to < v ? slowing(EASY, 0) : Math.max(0.03, phys.maxAccel * teFactor(phys, ((v + to) / 2) * KMH) - phys.rolling);
      t += (to - v) ** 2 / (2 * rate * Math.max(to, v, 0.1));
      v = to;
    };
    for (let i = board; i < boards.length && boards[i].fromM < posM + stopM; i++) {
      change(Math.min(top, allowed[i]));
      t += (Math.min(posM + stopM, boards[i + 1]?.fromM ?? Infinity) - Math.max(posM, boards[i].fromM)) / v;
    }
    change(0);
    return t;
  }

  /** The top speed that uses up the time there is; Infinity where there is none to spare. */
  function pace(see: Sight, stopM: number): number {
    const due = see.view.nextEvents[0];
    if (due?.kind !== "arr") return Infinity;
    const left = due.scheduledS - see.view.clockS - EARLY_S;
    let lo = DAWDLE_KMH / KMH, hi = phys.maxSpeed / KMH;
    if (runTime(see, stopM, hi) >= left) return Infinity;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      if (runTime(see, stopM, mid) > left) lo = mid; else hi = mid;
    }
    return hi;
  }

  /** The acceleration to ask for (m/s²). */
  function wanted(see: Sight, stopM: number): number {
    const { posM, vel, gradient, view } = see;
    const signalM = view.signal?.stopM ?? Infinity, danger = posM + signalM;
    if (danger > dangerAt + 1) { closing = false; planAt = -Infinity; }          // it has cleared
    dangerAt = danger;
    if (Math.abs(view.clockS - planAt) >= REPLAN_S) { planAt = view.clockS; cap = pace(see, stopM); }
    const planned = Math.max(0.1, Math.min(slowing(cap === Infinity ? FIRM : EASY, gradient), slowing(4, -STEEPEST) - 0.05));

    // The steady braking that would just do, for whichever thing ahead needs the most;
    // and the speed from which the planned braking would, or half of it once begun.
    let need = 0, near = Infinity;
    const heed = (metres: number, speed: number) => {
      need = Math.max(need, (vel ** 2 - speed ** 2) / (2 * metres));
      near = Math.min(near, Math.sqrt(speed ** 2 + (closing ? 1 : 2) * planned * metres));
    };
    heed(Math.max(0.1, stopM), 0);
    const shortM = signalM - SHORT_M;
    if (signalM < stopM) {
      if (shortM < NEAR_M) return -Math.max(slowing(EASY, gradient), vel ** 2 / (2 * Math.max(1, signalM - SHORT_M / 2)));
      heed(shortM, 0);
    }
    for (let i = board + 1; i < boards.length && boards[i].fromM - posM < vel ** 2 / planned; i++) {
      if (allowed[i] < allowed[board]) heed(Math.max(1, boards[i].fromM - posM - 2 * vel), allowed[i]);
    }
    let most = allowed[board];
    for (const { fromM, kmh } of view.ordered) {                 // by signals
      const speed = (kmh - MARGIN_KMH) / KMH;
      if (fromM <= posM) most = Math.min(most, speed); else if (speed < most) heed(Math.max(1, fromM - posM - 2 * vel), speed);
    }
    braking = need > planned * (braking ? 0.5 : 0.95);
    closing ||= braking;
    if (stopM < THERE_M) return -Math.max(slowing(EASY, gradient), vel ** 2 / (2 * Math.max(0.1, stopM + PAST_M)));
    if (braking) return -need;
    return (Math.min(cap, most, near) - vel) / EASE_S;
  }

  return (see) => {
    const { posM, vel, notch, gradient, view } = see;
    while (board < boards.length - 1 && boards[board + 1].fromM <= posM) { board++; closing = false; }
    let to: number;
    if (view.phase !== "running" || !view.nextStop) {
      closing = false; planAt = -Infinity;
      to = view.departWindowOpen && !(view.signal?.kind === "starting" && view.signal.aspect === "red") ? 4 : HOLD_NOTCH;
    } else {
      const a = wanted(see, view.nextStop.distanceM), coasting = -(vel > 0 ? phys.rolling : 0) - G * gradient;
      const full = a > coasting ? phys.maxAccel * teFactor(phys, vel * KMH) : phys.maxBrake;
      const exact = (4 * (a - coasting)) / full;
      to = exact < notch - 0.1 || exact > notch + 1.2 ? Math.max(-4, Math.min(4, Math.floor(exact))) : notch;      // rather too slow than too fast
    }
    if (view.confirm?.kind === "ats") to = Math.min(to, -1);     // it takes no answer without the brake
    return { notch: notch + Math.sign(to - notch), confirm: view.confirm != null || view.protection?.brake === "free" };
  };
}
