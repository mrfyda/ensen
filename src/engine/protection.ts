// TRAIN PROTECTION: the systems that watch a train's speed by themselves. One does where the train and the line both have it.
// docs/signalling.md has the sources.

import { CONVEL } from "./convel.ts";

import type { NetworkSignals, TrainProfile } from "../../schemas/types.js";

export interface Protection {
  name: string;
  /** km/h over the limit: above the first it warns, from the second on it puts the full service brake in. */
  warnsOverKmh: number;
  brakesOverKmh: number;
  /** Whether it watches at a place (m along the run). */
  at(posM: number): boolean;
}

type System = NonNullable<TrainProfile["protection"]>["system"];
const SYSTEMS: Record<System, Omit<Protection, "at">> = { convel: CONVEL };

interface Way { sections: { id: number; fromM: number; toM: number }[] }
type Signal = NetworkSignals["signals"][number];

/** The signals along a run, both ways, in order. */
export function signalsAlong({ sections }: Way, plan: NetworkSignals): (Signal & { posM: number })[] {
  const on = new Map(sections.map((s) => [Math.abs(s.id), s]));
  return plan.signals.flatMap((g) => { const s = on.get(g.section); return s ? [{ ...g, posM: s.id > 0 ? s.fromM + g.at : s.toM - g.at }] : []; }).sort((a, b) => a.posM - b.posM);
}

/** Whether the line has a system at a place on a run: as the next signal there, or the last of all. */
export function protectedAlong(run: Way, plan: NetworkSignals, system: string): (posM: number) => boolean {
  const parts: { toM: number; has: boolean }[] = [];
  for (const g of signalsAlong(run, plan)) {
    const has = plan.systems[g.system].protection === system, last = parts.at(-1);
    if (last?.has === has) last.toM = g.posM; else parts.push({ toM: g.posM, has });
  }
  return (posM) => (parts.find((p) => p.toM >= posM) ?? parts.at(-1))?.has ?? false;
}

/** The train's own, if it has one, and where on a run the line has it too. */
export function protectionOn({ protection }: Pick<TrainProfile, "protection">, run: Way, plan: NetworkSignals): Protection | undefined {
  return protection && { ...SYSTEMS[protection.system], at: protectedAlong(run, plan, protection.system) };
}
