// DRIVE TRAFFIC — the other trains around the train that is driven, and what the signals
// tell its Driver: kept in step with the Service's clock, and put into words.
//
// The trains and the signals themselves are src/engine/traffic.ts's.

import { trafficAt } from "../content/traffic-services.ts";

import type { AllTrains } from "../content/traffic-services.ts";
import type { ServiceView } from "../engine/service-runner.ts";
import type { SignalAhead, Traffic, Wait } from "../engine/traffic.ts";

/** Where the Player's train is: its nose along the leg it is on, as the page has it. */
export interface Standing { leg: number; posM: number; vel: number }

export interface DriveTraffic {
  /** Sets the day going afresh, at a time on the Service's clock. */
  begin(clockS: number, at: Standing): void;
  /** Goes on to a time on that clock, where the Service skipped some: the train changes ends. */
  goOn(clockS: number, at: Standing): void;
  /** `dt` seconds on. Returns the next signal, as the Service runner wants it. */
  tick(dt: number, at: Standing): SignalAhead | null;
  readonly signal: SignalAhead | null;
  /** Seconds until a train that is crossed here comes by. */
  readonly crossingS: number | null;
  /** Why the Player has to wait at the next signal, for it to read. Null where it need not. */
  wait(nowMs: number, view: Pick<ServiceView, "phase" | "departWindowOpen" | "nextStop">): string | null;
  /** The trains and signals now, for whoever draws them. */
  now(): Traffic | null;
}

/** How near a signal at danger its reason is given, and how often it is looked up again. */
const TOLD_M = 2500, ASK_MS = 500;

const called = ({ category, number }: { category: string; number: number }) => `${category} ${number}`;

/** Says why a signal is at danger. */
export function reason({ train, first, how, standsAt, to }: Wait, { order }: Pick<SignalAhead, "order">): string {
  const sign = order ? "No order to go" : "Red signal";
  if (!train) return `${sign}: the way ahead is not set yet`;
  const who = called(train);
  if (how === "single") return `${sign}: ${who} ${first ? "comes first over" : "has"} the single line to ${to}`;
  if (first) return `${sign}: ${who} goes first`;
  if (standsAt) return `${sign}: ${who} stands at ${standsAt}`;
  return `${sign}: ${who} is ${how === "ahead" ? "on the track ahead" : "crossing ahead"}`;
}

/** What a signal shows, in words: none of it is told by colour alone. */
export const SHOWS: Record<SignalAhead["aspect"], string> = { red: "Red", yellow: "Yellow", "double-yellow": "Double yellow", green: "Green" };

/** `runs`: for each leg of the drive, which of the Service's runs it is, and where that starts along its path. */
export function createDriveTraffic(all: AllTrains, runs: { run: number; originM: number }[]): DriveTraffic {
  const place = ({ leg, posM, vel }: Standing) => ({ run: runs[leg].run, noseM: runs[leg].originM + posM, vel });
  let traffic: Traffic | null = null, signal: SignalAhead | null = null, why: Wait | null = null, askedMs = -Infinity, askedOf: number | null = null;
  return {
    begin(clockS, at) {
      traffic = trafficAt(all, clockS, place(at));
      traffic.tick(0, place(at));
      signal = traffic.signalAhead();
      askedMs = -Infinity;
    },
    goOn(clockS, at) { this.tick(Math.max(0, clockS + all.offsetS - traffic!.clockS()), at); },
    tick(dt, at) {
      traffic!.tick(dt, place(at));
      return signal = traffic!.signalAhead();
    },
    get signal() { return signal; },
    get crossingS() { return traffic?.crossingS() ?? null; },
    wait(nowMs, { phase, departWindowOpen, nextStop }) {
      // One beyond the next stop is no matter yet; and before the time to go it is no news that nobody has cleared it.
      if (!traffic || signal?.aspect !== "red" || signal.distanceM > TOLD_M || (nextStop && nextStop.distanceM < signal.distanceM)) return null;
      if (nowMs - askedMs > ASK_MS || askedOf !== signal.id) {
        askedMs = nowMs; askedOf = signal.id;
        why = traffic.waitsAt();
      }
      return why && (why.train || phase === "running" || departWindowOpen) ? reason(why, signal) : null;
    },
    now: () => traffic,
  };
}
