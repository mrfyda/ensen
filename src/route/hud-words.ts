// HUD WORDS: what the display while driving says, as text and figures. service-hud.ts puts it on the page.

import { PENALTY_LABELS, RULES } from "../engine/service-runner.ts";
import { shows } from "./drive-traffic.ts";
import { CALLED, COMING } from "./windscreen.ts";

import type { Protection } from "../engine/protection.ts";
import type { LimitView, ServiceEvent, ServiceView } from "../engine/service-runner.ts";
import type { SlopeTold } from "../engine/slopes.ts";
import type { SignalAhead } from "../engine/traffic.ts";
import type { Sight } from "./windscreen.ts";

export type Sheet = "timetable" | "about" | "keys" | "paused" | "debug";
/** Something to be said once, until a moment of performance.now(). */
export interface News { text: string; bad: boolean; until: number }
/** What the score did, and why. */
export interface Scored { why: string[]; from: number; to: number }

export interface Look {
  view: ServiceView;
  /** Null where the signals are in the film. */
  signal: SignalAhead | null;
  /** Null where no height is known. */
  slope: SlopeTold | null;
  /** drive-traffic.ts's: why the train has to wait, and what it may do at sight. */
  wait: string[];
  news: News[];
  scored: Scored | null;
  kmh: number;
  notch: number;
  nowMs: number;
  paused: boolean;
  asks: Question | null;
  /** The other view ahead that there is, and whether it is on its way. */
  other: { sight: Sight; coming: boolean } | null;
}

/** What a key asks before it does it. */
export type Question = "restart" | "leave";
export interface Asked { what: Question; seen: boolean }

/** A press of its key asks, or answers the same question once that has been on the screen. */
export const askFirst = (was: Asked | null, what: Question): Asked | "yes" => (was?.what === what && was.seen ? "yes" : { what, seen: false });

export type Tone = "" | "act" | "stop";

export function distance(m: number): string {
  const far = Math.abs(m);
  return far >= 10_000 ? `${(far / 1000).toFixed(1)} km` : far >= 1000 ? `${(far / 1000).toFixed(2)} km` : far >= 10 ? `${Math.round(far)} m` : `${far.toFixed(1)} m`;
}

function span(seconds: number): string {
  const two = (n: number) => String(n).padStart(2, "0"), h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60;
  return `${h ? `${h}:${two(m)}` : m}:${two(seconds % 60)}`;
}

// ── The six rows ───────────────────────────────────────────────────────────
/** What is left until the next booked time, or how late it has become. */
export function timeLeft({ nextEvents: [next], clockS }: ServiceView): { text: string; late: boolean } | null {
  if (!next) return null;
  const left = Math.ceil(next.scheduledS - clockS);
  return left < 0 ? { text: `${span(-left)} late`, late: -left > RULES.punctualFullS } : { text: `in ${span(left)}`, late: false };
}

/** A row for something that comes. */
export interface Coming {
  word: string;
  note: string;
  figure: string;
  tone: Tone;
  /** Metres to it, for its bar; null where there is nothing, or the train is past it. */
  farM: number | null;
}
const NOTHING: Coming = { word: "", note: "", figure: "", tone: "", farM: null };

export function stopRow({ nextStop: s, station }: ServiceView): Coming {
  if (!s) return { ...NOTHING, word: station };
  const past = s.distanceM < 0;
  return { word: s.name, note: "", figure: `${past ? "past " : ""}${distance(s.distanceM)}`, tone: past && !s.inBand ? "stop" : "", farM: past ? null : s.distanceM };
}

export function limitRow({ limitAhead: a }: ServiceView): Coming {
  if (!a) return NOTHING;
  return { word: a.brake === "harder" ? "Brake harder" : a.brake ? "Brake" : "", note: a.assumed ? "assumed" : "", figure: distance(a.distanceM), tone: a.brake === "harder" ? "stop" : a.brake ? "act" : "", farM: a.distanceM };
}

export function signalRow(g: SignalAhead | null): Coming {
  if (!g) return NOTHING;
  const past = g.distanceM < 0;
  return { word: g.order ? (g.aspect === "red" ? "No order yet" : "Order given") : shows(g), note: past ? "past" : g.kind === "distant" ? "distant" : "", figure: distance(g.distanceM), tone: "", farM: past ? null : g.distanceM };
}

/** The one that the train comes to first. */
export function first(rows: Coming[]): Coming | null {
  return rows.reduce<Coming | null>((least, r) => (r.farM !== null && r.farM < (least?.farM ?? Infinity) ? r : least), null);
}

/** How long a bar is (0 to 1): near things take more of it than far ones. */
const FULL_M = 5000, NEAR_M = 80;
export const bar = (farM: number) => Math.min(1, Math.log1p(farM / NEAR_M) / Math.log1p(FULL_M / NEAR_M));

/** What there is to know of the limit that holds. */
export function limitNote(l: LimitView | null): string {
  if (!l) return "";
  return l.over ? "over" : l.tailM !== null ? `${distance(l.tailM)} more` : l.assumed ? "assumed" : l.why === "sight" ? "at sight" : l.warn ? "at limit" : "";
}

/** Level track has no figure. */
export const slopeRow = (s: SlopeTold | null) => (s?.perMille ? `${Math.abs(s.perMille)} ‰` : "");

export const notchName = (n: number) => (n > 0 ? `P${n}` : n <= -5 ? "EB" : n < 0 ? `B${-n}` : "N");

// ── The one message ────────────────────────────────────────────────────────
export interface Message {
  text: string;
  /** act and stop ask something of the Driver, go lets the train go, bad went wrong. */
  tone: "info" | "bad" | "go" | "act" | "stop";
  key?: string;
  /** How much is left of the time to answer, 0 to 1. */
  left?: number;
}

export const NO_LIMIT = (kmh: number) => `No source has a limit here. ${kmh} km/h is assumed, and is not scored.`;

/** What the train's own protection does, where the line has it too. */
export const protectionNote = ({ name, warnsOverKmh, brakesOverKmh }: Omit<Protection, "at">) =>
  `This train has ${name}. Where the line has it too, it sounds above ${warnsOverKmh} km/h over the limit and brakes at ${brakesOverKmh} over. Once the speed is right, press Enter to take the brake back, unless the settings leave that to the game. Assumed: that it puts in the full service brake.`;

const QUESTIONS = { restart: { text: "Restart the service? Any other key: no", key: "R" }, leave: { text: "End the drive? Any other key: no", key: "Esc" } };

/** One thing at a time, and the one that matters most. */
export function message({ view: v, signal, wait, news, nowMs, asks, other }: Look): Message | null {
  const { confirm: c, limit, protection: p } = v, told = news.filter((n) => nowMs < n.until), bad = told.findLast((n) => n.bad);
  if (asks) return { ...QUESTIONS[asks], tone: "act" };
  if (v.ebLock.active) return { text: `Emergency brake: released in ${Math.ceil(v.ebLock.remainS)} s`, tone: "stop" };
  if (c) return { text: c.ebOnMiss ? `${c.label}: answer, or it brakes` : c.label, tone: c.ebOnMiss ? "stop" : "act", key: "Enter", left: Math.min(1, c.remainS / c.windowS) };
  if (p?.brake === "free") return { text: `${p.name}: take the brake back`, tone: "act", key: "Enter" };
  if (p?.brake) return { text: `${p.name} brakes: down to ${limit!.kmh} km/h`, tone: "stop" };
  if (p?.brakesAtKmh) return { text: `Over the limit: ${p.name} brakes at ${p.brakesAtKmh} km/h`, tone: "stop" };
  if (limit?.over) return { text: limit.brakesInS === null ? "Over the limit" : `Over the limit: brakes in ${Math.ceil(limit.brakesInS)} s`, tone: "stop" };
  if (bad) return { text: bad.text, tone: "bad" };
  if (wait.length) {
    const free = signal?.aspect === "red" && signal.standS !== null && signal.leftS === 0 && signal.distanceM >= 0;
    return free ? { text: wait.at(-1)!, tone: "go" } : { text: wait.join(". "), tone: "info" };
  }
  if (told.length) return { text: told.at(-1)!.text, tone: "info" };
  if (other?.coming) return { text: COMING[other.sight], tone: "info" };
  if (v.phase !== "hold") return null;
  if (!v.departWindowOpen) return { text: `Doors ${v.doorsOpen ? "open" : "closed"}, departure at ${v.scheduledClock}`, tone: "info" };
  return v.objective === "Depart" ? { text: "Doors closed: depart", tone: "go" } : { text: v.objective, tone: "info" };
}

/** The same while the display is hidden: what asks something of the Driver or went wrong, and a brake that has to come. */
export function whileHidden(look: Look): Message | null {
  const m = message(look), { stopAhead, limitAhead } = look.view;
  if (m && ["act", "stop", "bad"].includes(m.tone)) return m;
  const [next] = [stopAhead?.brake ? stopAhead : null, limitAhead?.brake === "harder" ? limitAhead : null].filter((a) => a !== null).sort((a, b) => a.distanceM - b.distanceM);
  if (!next) return null;
  const harder = next.brake === "harder", far = distance(Math.round(next.distanceM / 10) * 10);
  return { text: `${next.kmh ? `${next.kmh} km/h` : "Red signal"} in ${far}: brake${harder ? " harder" : ""}`, tone: harder ? "stop" : "act" };
}

/** What F does now. */
export const filmKey = ({ sight, coming }: NonNullable<Look["other"]>) => (coming ? `Keep the ${CALLED[sight === "film" ? "world" : "film"]}` : `Show the ${CALLED[sight]}`);

// ── The score ──────────────────────────────────────────────────────────────
const inTime = (deltaS: number) => Math.abs(deltaS) <= RULES.punctualFullS;
const off = (what: string, deltaS: number) => (inTime(deltaS) ? `${what} on time` : `${what} ${Math.abs(deltaS)} s ${deltaS > 0 ? "late" : "early"}`);

function reason(e: ServiceEvent): string | null {
  if (e.type === "stop") return `Stopped ${e.errorM ? `${Math.round(Math.abs(e.errorM) * 100)} cm ${e.errorM > 0 ? "past" : "short"}` : "on the mark"}${e.score === null ? "" : `: ${Math.round(e.score)} points`}`;
  if (e.type === "arrival") return inTime(e.deltaS) ? null : off("Arrived", e.deltaS);
  if (e.type === "departure") return e.deltaS === null || e.early ? null : `${off("Departed", e.deltaS)}${e.keptS && !inTime(e.deltaS) ? `, ${e.keptS} s of it kept by a signal` : ""}`;
  if (e.type === "overrun") return `Ran past the stop at ${e.station}`;
  if (e.type === "confirm") return e.ok ? null : `${e.label}: not answered`;
  if (e.type === "signal-passed") return `Passed ${e.name ? `signal ${e.name}` : "a signal"} at danger: put back before it`;
  if (e.type === "system-brake") return `${e.cause} braked`;
  if (e.type === "penalty") return ["overrun", "missed-confirm", "signal-at-danger", "system-brake"].includes(e.reason) ? null : PENALTY_LABELS[e.reason] ?? e.reason;
  return null;
}

/** Tells what the score did on a tick; null where it did nothing that shows. */
export function createScoreWatch(): (v: ServiceView, events: ServiceEvent[]) => Scored | null {
  let score = 100;
  return (v, events) => {
    const why = events.flatMap((e) => reason(e) ?? []), from = score, stopped = events.some((e) => e.type === "stop");
    if (Math.round(v.score) === Math.round(score) && !stopped) return null;
    if (!why.length) why.push(v.overspeed.active ? "Over the limit" : "Rough handling");
    score = v.score;
    return { why, from, to: score };
  };
}

/** Two changes of which the first is still being read are told as one, the newest reason first. */
export function together(before: Scored | null, { why, from, to }: Scored): Scored {
  return before ? { why: [...why, ...before.why.filter((w) => !why.includes(w))], from: before.from, to } : { why, from, to };
}
