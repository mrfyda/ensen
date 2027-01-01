// CONVEL: what the panel of the train protection system shows in the cab. docs/signalling.md has the sources.
//
// It shows only what the Service runner and the signals tell already. Pure.

import type { LimitAhead } from "./limits-ahead.ts";
import type { ServiceView } from "./service-runner.ts";
import type { NetworkSignals } from "../../schemas/types.js";

export interface ConvelPanel {
  /** The green display: the speed allowed now or, while it flashes, the one to brake for. Null while it is dark. */
  main: string | null;
  /** What the green display flashes for; null while it is steady. */
  brakesTo: Pick<LimitAhead, "kmh" | "distanceM"> | null;
  /** It flashes fast while the train is above that speed. */
  fast: boolean;
  /** The amber display: what comes next. Null while it is dark. */
  next: string | null;
  /** The green lamp: too fast. */
  over: boolean;
}
export const DARK: ConvelPanel = { main: null, brakesTo: null, fast: false, next: null, over: false };

/** km/h over the limit from which the lamp is lit. */
const OVER_KMH = 5;
/** For a signal at danger, by how many main signals stand before it. Further ones have no code. */
const CLOSED = ["00", "0d"], AT_SIGHT = "00";

/** What it shows now, given what it showed before. ASSUMED: it knows of everything as soon as the Service runner tells of it. */
export function convelPanel({ limit, limitAhead, stopAhead, signal }: Pick<ServiceView, "limit" | "limitAhead" | "stopAhead" | "signal">, kmh: number, before: ConvelPanel): ConvelPanel {
  if (!limit || limit.assumed) return DARK;
  const over = kmh > limit.kmh + OVER_KMH;
  if (limit.why === "sight" || (signal?.aspect === "red" && signal.stopM === null)) return { ...DARK, main: AT_SIGHT, over };
  const ahead: (LimitAhead & { says: string })[] = [], closed = CLOSED[signal?.between ?? 0];
  if (limitAhead && !limitAhead.assumed) ahead.push({ ...limitAhead, says: String(limitAhead.kmh) });
  if (stopAhead && closed) ahead.push({ ...stopAhead, says: closed });
  // Once it flashes it goes on until the lower speed holds, and of several the lowest counts.
  const was = before.brakesTo, now = ahead.filter((a) => a.brake || (was && a.kmh === was.kmh && a.distanceM <= was.distanceM)), braking = now.sort((a, b) => a.kmh - b.kmh)[0];
  // ASSUMED: a signal at danger stays on the amber display too, as in Sweden, and as a photograph of a CPA 4000's desk has both at 00.
  const next = ahead.filter((a) => !now.includes(a) || !a.kmh).sort((a, b) => a.distanceM - b.distanceM)[0];
  return { main: braking?.says ?? String(limit.kmh), brakesTo: braking ?? null, fast: !!braking && kmh > braking.kmh, next: next?.says ?? null, over };
}

interface Way { sections: { id: number; fromM: number; toM: number }[] }
type Signal = NetworkSignals["signals"][number];

/** The signals along a run, both ways, in order. */
export function signalsAlong({ sections }: Way, plan: NetworkSignals): (Signal & { posM: number })[] {
  const on = new Map(sections.map((s) => [Math.abs(s.id), s]));
  return plan.signals.flatMap((g) => { const s = on.get(g.section); return s ? [{ ...g, posM: s.id > 0 ? s.fromM + g.at : s.toM - g.at }] : []; }).sort((a, b) => a.posM - b.posM);
}

/** Whether a place on a run has Convel: as the next signal there, or the last of all. */
export function convelAlong(run: Way, plan: NetworkSignals): (posM: number) => boolean {
  const signals = signalsAlong(run, plan);
  return (posM) => { const g = signals.find((v) => v.posM >= posM) ?? signals.at(-1); return !!g && plan.systems[g.system].protection === "convel"; };
}
