// DRIVE TRAFFIC — the other trains around the train that is driven, and what the signals
// tell its Driver: kept in step with the Service's clock, and put into words.
//
// The trains and the signals themselves are src/engine/traffic.ts's.

import { trafficAt } from "../content/traffic-services.ts";

import type { AllTrains } from "../content/traffic-services.ts";
import type { ServiceView } from "../engine/service-runner.ts";
import type { OrderedSpeed, SignalAhead, Traffic, Wait } from "../engine/traffic.ts";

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
  /** The speeds that signals order of it. */
  readonly speeds: OrderedSpeed[];
  /** Seconds until a train that is crossed here comes by. */
  readonly crossingS: number | null;
  /** Why the Player has to wait at the next signal, and what it may do at sight, line by line. */
  wait(nowMs: number, view: Pick<ServiceView, "phase" | "departWindowOpen" | "nextStop">): string[];
  /** The trains and signals now, for whoever draws them. */
  now(): Traffic | null;
}

/** How near a signal at danger its reason is given, and how often it is looked up again. */
const TOLD_M = 2500, ASK_MS = 500;
/** How near the train ahead is told of at sight (m). */
const SEEN_M = 500;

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
export function shows({ aspect, cascais, standS }: Pick<SignalAhead, "aspect" | "cascais" | "standS">): string {
  if (cascais && aspect !== "green") return aspect === "yellow" ? "Orange" : aspect === "double-yellow" ? "Flashing orange" : standS === null ? "Red" : "Flashing red";
  return { red: "Red", sight: "Go in at sight", yellow: "Yellow", "double-yellow": "Double yellow", "yellow-green": "Yellow and green", green: "Green" }[aspect];
}

/** What there is to do about a signal at danger that can be passed at sight, and while the train runs at sight. */
export function atSight({ aspect, standS, leftS, roomM }: Pick<SignalAhead, "aspect" | "standS" | "leftS" | "roomM">, speeds: OrderedSpeed[]): string | null {
  const now = speeds.find((s) => s.why === "sight" && s.fromM <= 0);
  if (now && roomM != null && roomM < SEEN_M) return `At sight: the next train is ${Math.round(roomM)} m ahead. Stop 30 m short of it`;
  if (now) return `At sight: ${now.kmh} km/h at most, able to stop within what you see`;
  if (aspect !== "red" || standS === null) return null;
  if (!leftS) return `Go on at sight: ${speeds.find((s) => s.why === "sight")?.kmh ?? 30} km/h at most`;
  return leftS < standS ? `Stand ${Math.ceil(leftS)} s more, then go on at sight` : `Stand ${standS} s before it, then go on at sight`;
}

/** `runs`: for each leg of the drive, which of the Service's runs it is, and where that starts along its path. */
export function createDriveTraffic(all: AllTrains, runs: { run: number; originM: number }[]): DriveTraffic {
  const place = ({ leg, posM, vel }: Standing) => ({ run: runs[leg].run, noseM: runs[leg].originM + posM, vel });
  let traffic: Traffic | null = null, signal: SignalAhead | null = null, speeds: OrderedSpeed[] = [], why: Wait | null = null, askedMs = -Infinity, askedOf: number | null = null;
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
      speeds = traffic!.speeds();
      return signal = traffic!.signalAhead();
    },
    get signal() { return signal; },
    get speeds() { return speeds; },
    get crossingS() { return traffic?.crossingS() ?? null; },
    wait(nowMs, { phase, departWindowOpen, nextStop }) {
      if (!traffic || !signal) return [];
      // One beyond the next stop is no matter yet; and before the time to go it is no news that nobody has cleared it.
      const near = signal.aspect === "red" && signal.distanceM < TOLD_M && !(nextStop && nextStop.distanceM < signal.distanceM);
      const sight = near || speeds.some((s) => s.fromM <= 0) ? atSight(signal, speeds) : null;
      if (!near) return sight ? [sight] : [];
      if (nowMs - askedMs > ASK_MS || askedOf !== signal.id) {
        askedMs = nowMs; askedOf = signal.id;
        why = traffic.waitsAt();
      }
      return [why && (why.train || phase === "running" || departWindowOpen) ? reason(why, signal) : null, sight].filter((line) => line != null);
    },
    now: () => traffic,
  };
}
