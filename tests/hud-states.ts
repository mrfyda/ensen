// Every state of the display while driving, with figures of its own: for the tests of what it says and where, and for looking at it (hud-browser.ts).

import { formatClock } from "../src/engine/service-runner.ts";
import { slopeAt } from "../src/engine/slopes.ts";

import type { ServiceView } from "../src/engine/service-runner.ts";
import type { SignalAhead } from "../src/engine/traffic.ts";
import type { Look, Sheet } from "../src/route/hud-words.ts";

export interface State {
  name: string;
  look: Look;
  sheet?: Sheet;
  /** The pointer has moved, or the drive has just begun. */
  buttons?: boolean;
  hidden?: boolean;
}

const AT = 11 * 3600 + 210, NEXT = "Sete Rios";
/** The clock, so many seconds before the next stop is booked. */
const before = (leftS: number, station = NEXT, booked = AT): Partial<ServiceView> => ({
  clockS: booked - leftS, clock: formatClock(booked - leftS),
  nextEvents: [{ station, kind: "arr", clock: formatClock(booked), scheduledS: booked }, { station, kind: "dep", clock: formatClock(booked + 30), scheduledS: booked + 30 }],
});
const stop = (distanceM: number, name = NEXT): Partial<ServiceView> => ({ nextStop: { name, distanceM, fine: distanceM <= 100, metres: distanceM <= 10, bandM: 3, inBand: Math.abs(distanceM) <= 3, errorM: -distanceM } });
const limit = (kmh: number, more: Partial<NonNullable<ServiceView["limit"]>> = {}): Partial<ServiceView> => ({ limit: { kmh, sourcedKmh: kmh, clampedByUnit: false, source: "", assumed: false, over: false, warn: false, tailM: null, brakesInS: null, why: null, ...more } });
const convel = (brakesAtKmh: number | null, brake: "held" | "free" | null): Partial<ServiceView> => ({ protection: { name: "Convel", brakesAtKmh, brake } });
const ahead = (kmh: number, distanceM: number, brake: "now" | "harder" | null = null, assumed = false): Partial<ServiceView> => ({ limitAhead: { kmh, distanceM, brake, assumed } });
export const signal = (aspect: SignalAhead["aspect"], distanceM: number, more: Partial<SignalAhead> = {}): SignalAhead => ({ id: 0, name: null, kind: "block", assumed: false, order: false, aspect, distanceM, stopM: null, standS: null, leftS: 0, ringsM: null, block: "automatic", cascais: false, ...more });

export const RUNNING: ServiceView = {
  phase: "running", objective: "", station: "Campolide", clock: "", clockS: 0, scheduledClock: null, countdownS: null, departWindowOpen: false, serviceLabel: "U 16420", syntheticAnchor: false, bandM: 3, doorsOpen: false, nextStop: null,
  confirm: null, ebLock: { active: false, remainS: 0 }, protection: null, held: null, limit: null, limitAhead: null, stopAhead: null, signal: null, ordered: [], overspeed: { active: false, points: 0, sustainedS: 0 }, score: 100, driving: { jerk: 0, notch: 0, jolt: 0, score: 100 }, nextEvents: [],
  ...before(134), ...stop(1240), ...limit(90),
};
const HOLD: Partial<ServiceView> = {
  phase: "hold", objective: "Wait for departure", nextStop: null, doorsOpen: true, scheduledClock: "11:01:30", countdownS: 42, clockS: AT - 162, clock: "11:00:48", ...limit(30, { assumed: true }),
  nextEvents: [{ station: "Campolide", kind: "dep", clock: "11:01:30", scheduledS: AT - 120 }, { station: NEXT, kind: "arr", clock: "11:03:30", scheduledS: AT }],
};
const GO: Partial<ServiceView> = { ...HOLD, objective: "Depart", doorsOpen: false, departWindowOpen: true, clockS: AT - 118, clock: "11:01:32" };
/** On a way of stretches so long (m) and so steep, one after the other. */
const slope = (...way: [number, number][]): Pick<Look, "slope"> => { let toM = 0; return { slope: slopeAt(way.map(([m, perMille]) => ({ fromM: toM, toM: toM += m, perMille })), 0) }; };
const RED = "Red signal: U 16416 is on the track ahead", PLATE = { standS: 30, leftS: 30 }, LONG = "Vila Real de Santo António";
const HARDER: Partial<Look> = { kmh: 71, notch: -2 };

const state = (name: string, view: Partial<ServiceView> = {}, look: Partial<Look> = {}, more: Partial<State> = {}): State => ({
  name, ...more,
  look: { signal: signal("green", 820), ...slope([9000, 0]), wait: [], news: [], scored: null, kmh: 72, notch: 2, nowMs: 0, paused: false, asks: null, other: null, ...look, view: { ...RUNNING, ...view } },
});
const news = (text: string, bad = false) => ({ news: [{ text, bad, until: Infinity }] });
const lost = { why: ["Emergency brake applied by the system", "Homem-morto: not answered"], from: 94, to: 44 }, worst = { why: ["Passed signal S1202 at danger: put back before it", "Departed before the ritual completed", "Over the limit"], from: 100, to: 50 };

export const STATES: State[] = [
  state("waiting to depart", HOLD, { kmh: 0, notch: -3, signal: signal("red", 76) }, { buttons: true }),
  state("doors closed", { ...HOLD, doorsOpen: false, clockS: AT - 126, clock: "11:01:24" }, { kmh: 0, notch: -3, signal: signal("green", 76) }),
  state("you may depart", GO, { kmh: 0, notch: 0, signal: signal("green", 76) }),
  state("kept at the platform by a red signal", { ...GO, objective: "Wait for the signal" }, { kmh: 0, notch: -3, signal: signal("red", 76, { kind: "starting" }), wait: ["Red signal: IR 995 has the single line to Pinhão"] }),
  state("waiting for a person's order", { ...GO, objective: "Wait for the order to go" }, { kmh: 0, notch: -3, signal: signal("red", 0.5, { kind: "starting", order: true, block: "telephone" }) }),
  state("running"),
  state("limit ahead, braking is enough", { ...ahead(60, 640), ...stop(1040) }, { kmh: 71, notch: -2 }),
  state("limit ahead, brake now", { ...ahead(30, 420, "now"), ...stop(1040) }, { notch: 0 }),
  state("limit ahead, braking too weak", { ...ahead(30, 114, "harder"), ...stop(640) }, HARDER),
  state("over the limit", limit(90, { over: true, brakesInS: 4.2 }), { kmh: 96, notch: 1 }),
  state("train protection has nothing to say", { ...limit(90, { over: true }), ...convel(null, null) }, { kmh: 94, notch: 1 }),
  state("train protection warns", { ...limit(90, { over: true }), ...convel(100, null) }, { kmh: 97, notch: 1 }),
  state("train protection brakes", { ...limit(90, { over: true }), ...convel(100, "held"), held: -4 }, { kmh: 98, notch: -4, scored: { why: ["Convel braked", "Over the limit"], from: 97, to: 84 } }),
  state("train protection lets the brake go", { ...convel(null, "free"), held: -4 }, { kmh: 89, notch: -4 }),
  state("the tail is still in the limit", limit(40, { warn: true, tailM: 122 }), { kmh: 38, notch: 0 }),
  state("climbing", {}, slope([9000, 7])),
  state("falling steeply", {}, slope([9000, -25])),
  state("shortly before a steeper climb", {}, slope([400, 7], [9000, 18])),
  state("the last metres of the run", stop(260), slope([260, -3])),
  state("yellow signal ahead", {}, { kmh: 64, notch: -1, signal: signal("yellow", 410, { kind: "distant", block: "telephone" }) }),
  state("red signal ahead", { ...stop(930), ...ahead(30, 520) }, { kmh: 31, notch: -3, signal: signal("red", 180, PLATE), wait: [RED, "Stand 30 s before it, then go on at sight"] }),
  state("free to pass a red signal", { ...stop(770), ...ahead(30, 360) }, { kmh: 0, notch: -3, signal: signal("red", 22, { standS: 30, leftS: 0 }), wait: [RED, "Go on at sight: 30 km/h at most"] }),
  state("going on at sight", { ...stop(610), ...limit(30, { why: "sight" }) }, { kmh: 24, notch: 0, signal: signal("red", -140, { standS: 30, leftS: 0, roomM: 210 }), wait: ["At sight: the next train is 210 m ahead. Stop 30 m short of it"] }),
  state("a white board: go in at sight", {}, { kmh: 28, signal: signal("sight", 260, { kind: "home", block: "simplified" }) }),
  state("the last orange of the Cascais line", {}, { signal: signal("double-yellow", 1530, { cascais: true, standS: 5 }) }),
  state("asked to confirm", { ...before(38), ...stop(590), confirm: { kind: "approach", label: "Stop position — Sete Rios", remainS: 4.1, windowS: 5, ebOnMiss: false } }, { kmh: 68, notch: -1 }),
  state("stopping at a platform", { ...before(9), ...stop(46) }, { kmh: 27, notch: -3, signal: signal("yellow", 128) }),
  state("the last metres", { ...before(-3), ...stop(4.3) }, { kmh: 6, notch: -2, signal: signal("yellow", 84) }),
  state("in the band", { ...before(-3), ...stop(0.8) }, { kmh: 2, notch: -2, signal: signal("yellow", 81) }),
  state("stopped too far", { ...before(-11), ...stop(-3.6) }, { kmh: 0, notch: -4, signal: signal("yellow", 76.4), scored: { why: ["Ran past the stop at Sete Rios"], from: 98, to: 71 } }),
  state("doors open", { ...HOLD, station: NEXT, clockS: AT + 5, clock: "11:03:35", scheduledClock: "11:04:00", nextEvents: [{ station: NEXT, kind: "dep", clock: "11:04:00", scheduledS: AT + 30 }] }, { kmh: 0, notch: -3, signal: signal("red", 78), scored: { why: ["Stopped 34 cm short: 96 points"], from: 100, to: 99 } }),
  state("the vigilance device asks", { confirm: { kind: "device", label: "Homem-morto", remainS: 1.6, windowS: 2.5, ebOnMiss: true } }),
  state("emergency brake", { ebLock: { active: true, remainS: 8.4 } }, { kmh: 48, notch: -5, scored: lost }),
  state("late", { ...before(-72), ...stop(860) }),
  state("everything is assumed", { ...limit(60, { assumed: true }), ...ahead(40, 760, "now", true) }, { kmh: 47, signal: signal("double-yellow", 1530, { assumed: true }), ...news("No source has a limit here. 60 km/h is assumed, and is not scored.") }),
  state("a film can be had", {}, { other: { sight: "film", coming: false }, ...news("From here there is a film of the line.") }),
  state("a film is coming", {}, { other: { sight: "film", coming: true } }),
  state("on a filmed route", limit(90), { signal: null, slope: null, ...news("This is the film. It is a view only. Its signals and trains do not count. Go by the signal, the times and the distances on this screen.") }),
  state("restart?", {}, { asks: "restart" }),
  state("end the drive?", {}, { asks: "leave" }),
  state("timetable", {}, {}, { sheet: "timetable" }),
  state("about this drive", {}, {}, { sheet: "about" }),
  state("keys", {}, {}, { sheet: "keys" }),
  state("paused", {}, { paused: true }),
  state("debug", {}, {}, { sheet: "debug" }),
  state("hidden, a red signal", { ...stop(930), stopAhead: { kmh: 0, distanceM: 412, brake: "harder", assumed: false } }, { signal: signal("red", 412) }, { hidden: true, buttons: true }),
  state("hidden, the timetable", {}, {}, { hidden: true, sheet: "timetable" }),
  state("all at once", { ...before(-1272, LONG), ...stop(64, LONG), ...limit(120, { assumed: true, tailM: 122 }), ...ahead(30, 114, "harder", true) }, {
    ...HARDER, signal: signal("double-yellow", 1140, { standS: 30 }), ...slope([600, -25], [500, 0], [900, 25]), scored: worst, other: { sight: "world", coming: true }, wait: ["Red signal: AP 121 comes first over the single line to Santa Comba Dão", "Stand 30 s before it, then go on at sight"],
  }, { sheet: "timetable", buttons: true }),
];
