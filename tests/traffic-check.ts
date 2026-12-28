// Watches the trains, second by second, and says what must never happen. It knows
// where the trains are, where the signals stand and what they show. It does not ask
// the interlocking who holds which track, so that it can catch the interlocking out.

import type { Traffic, Train } from "../src/engine/traffic.ts";
import type { NetworkSignals } from "../schemas/types.js";

export interface Fault { atS: number; kind: "shares a block" | "opposing on a single line" | "passed a red" | "jumped" | "too fast"; what: string }

interface Laid { begins: number[]; signals: { id: number; atM: number }[]; switches: number[] }
interface Body { train: Train; from: number; to: number; facing: number }

const name = ({ service }: Train) => `${service.category} ${service.number}`;

export function watch(plan: NetworkSignals) {
  const sections = new Map(plan.sections.map((s) => [s.id, s])), switches = new Set(plan.switches), ways = new WeakMap<number[], Laid>();
  const main = new Map<number, { id: number; at: number }[]>();
  plan.signals.forEach((g, id) => {
    if (g.kind === "distant" || (g.kind === "home" && plan.systems[g.system].block === "simplified")) return;
    const i = g.section * g.facing;
    main.set(i, [...main.get(i) ?? [], { id, at: g.at }]);
  });

  /** A run measured afresh from the file. */
  function lay(run: number[]): Laid {
    let laid = ways.get(run);
    if (laid) return laid;
    laid = { begins: [0], signals: [], switches: [] };
    let m = 0;
    for (const i of run) {
      const s = sections.get(Math.abs(i))!, start = m;
      for (const g of main.get(i) ?? []) laid.signals.push({ id: g.id, atM: start + (i > 0 ? g.at : s.lengthM - g.at) });
      m += s.lengthM;
      laid.begins.push(m);
      if (switches.has(s.joints[i > 0 ? 1 : 0])) laid.switches.push(m);
    }
    laid.signals.sort((a, b) => a.atM - b.atM);
    ways.set(run, laid);
    return laid;
  }

  /** Stretches of track between two places on a train's way, in each section's own metres. */
  function* track(t: Train, fromM: number, toM: number): Generator<[section: number, from: number, to: number, facing: number]> {
    const { sections: run } = t.way, { begins } = lay(run);
    for (let k = 0; k < run.length && begins[k] < toM; k++) {
      const a = Math.max(fromM, begins[k]) - begins[k], b = Math.min(toM, begins[k + 1]) - begins[k];
      if (b <= a) continue;
      const n = begins[k + 1] - begins[k];
      yield run[k] > 0 ? [run[k], a, b, 1] : [-run[k], n - b, n - a, -1];
    }
  }

  /** The Player alone may pass a block signal at danger at sight: how long it has stood there (s), and until where that lasts. RGS II, 21.3.1, and 3.4 of Annex 1. */
  const stood = new Map<Train, { id: number; s: number }>(), sight = new Map<Train, { run: number[]; toM: number; kmh: number }>();
  function maySee(t: Train, id: number): { needS: number; kmh: number } | null {
    const g = plan.signals[id], { block, protection } = plan.systems[g.system];
    if (!t.driven || g.kind !== "block" || !block.startsWith("automatic") || g.name?.startsWith("S")) return null;
    return protection === "brake" ? { needS: sight.has(t) ? 0 : 5, kmh: 40 } : { needS: 30, kmh: 30 };
  }

  const before = new Map<Train, { run: number[]; noseM: number; signal: { id: number; atM: number } | undefined; red: boolean }>();

  /** What is wrong a second after the last time it was asked. */
  function look(traffic: Traffic): Fault[] {
    const faults: Fault[] = [], atS = traffic.clockS(), bodies = new Map<number, Body[]>();
    const say = (kind: Fault["kind"], what: string) => faults.push({ atS, kind, what });
    for (const t of traffic.running) {
      for (const [i, from, to, facing] of track(t, t.noseM - t.service.lengthM, t.noseM)) {
        const here = { train: t, from, to, facing }, list = bodies.get(i);
        if (list) list.push(here); else bodies.set(i, [here]);
      }
    }
    for (const t of traffic.running) {
      const { signals, switches: points } = lay(t.way.sections), was = before.get(t);
      if (was && was.run === t.way.sections) {
        if (was.red && was.signal && t.noseM > was.signal.atM) {
          const may = maySee(t, was.signal.id), waited = stood.get(t), end = signals.find((g) => g.atM > was.signal!.atM + 0.1);
          // It looks once a second, so it can have missed the first and the last of them.
          if (may && end && (waited?.id === was.signal.id ? waited.s : 0) >= may.needS - 2) sight.set(t, { run: was.run, toM: end.atM + t.service.lengthM, kmh: may.kmh });
          else say("passed a red", `${name(t)}, ${(t.noseM - was.signal.atM).toFixed(0)} m past signal ${was.signal.id}`);
        }
        if (Math.abs(t.noseM - was.noseM) > t.service.physics.maxSpeed / 3.6 + 1) say("jumped", `${name(t)}, ${(t.noseM - was.noseM).toFixed(0)} m in a second`);
      }
      const next = signals.find((g) => g.atM > t.noseM), ends = lay(t.way.sections).begins.at(-1)!;
      if (next && stood.get(t)?.id !== next.id) stood.set(t, { id: next.id, s: 0 });
      if (next && t.vel < 0.05 && next.atM - t.noseM < 60 && traffic.aspect(next.id) === "red") stood.get(t)!.s++;
      const seen = sight.get(t);
      if (seen && (seen.run !== t.way.sections || t.noseM > seen.toM)) sight.delete(t);
      else if (seen && t.vel * 3.6 > seen.kmh + 1) say("too fast", `${name(t)}, ${(t.vel * 3.6).toFixed(0)} km/h at sight`);
      // The block it is in is its own: no other train between its tail and the next signal ahead. At sight, no other where it is itself.
      for (const [i, from, to] of track(t, t.noseM - t.service.lengthM, sight.has(t) ? t.noseM : Math.min(next?.atM ?? ends, ends))) {
        for (const o of bodies.get(i) ?? []) if (o.train !== t && o.from < to - 0.1 && o.to > from + 0.1) say("shares a block", `${name(t)} and ${name(o.train)} on section ${i}`);
      }
      // As far as the next switch nobody can get out of its way, so nobody may come towards it.
      for (const [i, from, to, facing] of track(t, t.noseM, points.find((m) => m > t.noseM) ?? ends)) {
        for (const o of bodies.get(i) ?? []) if (o.train !== t && o.facing !== facing && o.from < to && o.to > from) say("opposing on a single line", `${name(t)} and ${name(o.train)} on section ${i}`);
      }
      const k = t.way.begins.findLastIndex((m) => m <= t.noseM), i = t.way.sections[Math.min(k, t.way.sections.length - 1)], s = sections.get(Math.abs(i))!;
      const at = i > 0 ? t.noseM - t.way.begins[k] : s.lengthM - (t.noseM - t.way.begins[k]), row = s.limits?.findLast((l) => l[0]! <= at + 0.01);
      const kmh = (t.service.tilts ? null : row?.[3]) ?? row?.[i > 0 ? 1 : 2] ?? 30;
      if (!t.driven && t.vel * 3.6 > kmh + 3) say("too fast", `${name(t)}, ${(t.vel * 3.6).toFixed(0)} km/h where ${kmh} is posted, section ${i}`);
      before.set(t, { run: t.way.sections, noseM: t.noseM, signal: next, red: !!next && traffic.aspect(next.id) === "red" });
    }
    return faults;
  }

  return look;
}
