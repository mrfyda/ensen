// LOSSES — what each thing on a drive cost, in points of the total, and at which station or on the way to which. They add up
// to what is missing from 100. Lateness is carried from station to station: what it costs is put down to where it arose.

import { RULES } from "./service-runner.ts";

import type { Fault, Scorecard } from "./service-runner.ts";

export type Axis = keyof Scorecard["axes"];
/** In the order they are shown. */
export const AXES: Axis[] = ["punctuality", "stopping", "safety", "driving"];

/**
 * `stood`: it could have left sooner. `doors`: it came in too late for them. `way`: lost since the station before. `early`: came, or left, before its time.
 * `stop`: off the mark. `rough` and `jolt`: of the ride. `fault`: a penalty, or a time over a limit.
 */
export type Cause = "stood" | "doors" | "way" | "early" | "stop" | "rough" | "jolt" | "fault";
export interface Loss {
  cause: Cause;
  /** The row of the station it was at, or on the way to. */
  station: number;
  points: number;
  /** Of which axes those points are: a stop that is run past costs of two. */
  of: Partial<Record<Axis, number>>;
  /** Seconds lost, or too early; and the last row at which they were felt. */
  s?: number;
  felt?: number;
  /** Too early as it left, and not as it came. */
  leaving?: boolean;
  fault?: Fault;
}
export interface Reckoning {
  /** Station by station, and there the dearest first. */
  losses: Loss[];
  /** What is left of each axis, and the most there is of it, in points of the total. */
  axes: { axis: Axis; won: number; most: number }[];
  /** For each row which of its times tells more, that it left at or, where that was in time and the other was not, that it came at; and the row where most of its lateness arose. */
  late: { cell: "arr" | "dep"; from: number }[];
}

const clock = (hms: string) => hms.split(":").reduce((sum, n) => sum * 60 + Number(n), 0), DAY = 86400;

export function reckon({ stations, axes, faults, total }: Scorecard): Reckoning {
  const live = AXES.filter((axis) => axes[axis].score != null), all = live.reduce((sum, axis) => sum + axes[axis].weight, 0), losses: Loss[] = [];
  const lose = (axis: Axis, loss: Omit<Loss, "of" | "points">, points: number) => { losses.push({ ...loss, points: 0, of: { [axis]: points } }); };

  // ── Time ──
  const times = stations.flatMap(({ arr, dep }, station) => [{ kind: "arr" as const, cell: arr }, { kind: "dep" as const, cell: dep }].flatMap(({ kind, cell }) => (cell?.deltaS == null ? [] : [{ station, kind, s: cell.deltaS - cell.keptS!, off: 100 - cell.score!, cell }])));
  const inTime = (s: number) => Math.abs(s) <= RULES.punctualFullS, arose = new Map<number, { s: number; points: number }>(), from = new Map<number, number>();
  let carried: { at: number; s: number; lost: number }[] = [], was = 0;
  times.forEach(({ s, off }, n) => {
    const change = s - Math.max(0, was);
    was = s;
    if (inTime(s)) { carried = []; return; }
    if (s < 0) { carried = []; arose.set(n, { s, points: off }); return; }
    const had = carried.reduce((sum, c) => sum + c.s, 0);
    if (change > 0) carried.push({ at: n, s: had ? change : s, lost: change }); else carried = carried.map((c) => ({ ...c, s: (c.s * s) / had }));
    const sum = carried.reduce((t, c) => t + c.s, 0);
    for (const c of carried) { const own = arose.get(c.at) ?? { s: c.lost, points: 0 }; arose.set(c.at, { ...own, points: own.points + (off * c.s) / sum }); }
    from.set(n, times[carried.reduce((a, b) => (b.s > a.s ? b : a)).at].station);
  });
  for (const [n, { s, points }] of arose) {
    const { station, kind, cell } = times[n], after = times.slice(n + 1), again = after.findIndex((t) => t.s <= RULES.punctualFullS), felt = (again < 0 ? after : after.slice(0, again)).at(-1)?.station;
    const came = stations[station].arr?.actualClock, sinceBooked = (hms: string) => { const d = clock(hms) - clock(cell.scheduledClock); return d - DAY * Math.round(d / DAY); };
    // What the doors need however late it comes, and what signals kept it for, is not the Player's.
    const stoodS = kind === "dep" ? sinceBooked(cell.actualClock!) - Math.max(0, came ? sinceBooked(came) + RULES.minRitualS : 0) - (cell.keptS! - (stations[station].arr?.keptS ?? 0)) : 0;
    const cause = s < 0 ? "early" : kind === "arr" ? "way" : stoodS < s / 2 ? "doors" : "stood";
    lose("punctuality", { cause, station, s: cause === "stood" ? stoodS : s, ...(felt != null && felt > station && { felt }), ...(cause === "early" && kind === "dep" && { leaving: true }) }, points);
  }

  // ── Stops, and the ride ──
  stations.forEach(({ stopScore, overrun, way }, station) => {
    if (stopScore != null && stopScore < 100 && !overrun) lose("stopping", { cause: "stop", station }, 100 - stopScore);
    for (const cause of ["rough", "jolt"] as const) if (way[cause]) lose("driving", { cause, station }, way[cause]);
  });

  // ── Safety: what comes after the hundredth point costs nothing more ──
  let left = 100;
  for (const fault of faults) {
    const points = Math.min(left, fault.points);
    left -= points;
    losses.push({ cause: "fault", station: fault.station, points: 0, of: { safety: points, ...(fault.reason === "overrun" && { stopping: 100 }) }, fault });
  }

  // ── Into points of the total ──
  for (const axis of AXES) {
    const sum = losses.reduce((t, l) => t + (l.of[axis] ?? 0), 0), lost = live.includes(axis) ? ((100 - axes[axis].score!) * axes[axis].weight) / all : 0;
    for (const l of losses) if (l.of[axis] != null) { l.of[axis] = sum ? (l.of[axis]! * lost) / sum : 0; l.points += l.of[axis]!; }
  }
  losses.sort((a, b) => a.station - b.station || b.points - a.points);
  const most = live.map((axis) => (100 * axes[axis].weight) / all), won = tenths(live.map((axis, i) => (most[i] * axes[axis].score!) / 100), total);
  return {
    losses, axes: live.map((axis, i) => ({ axis, won: won[i], most: most[i] })),
    late: stations.map((_, station) => {
      const [came, left] = (["arr", "dep"] as const).map((kind) => times.findIndex((t) => t.station === station && t.kind === kind)), off = (n: number) => n >= 0 && !inTime(stations[station][times[n].kind]!.deltaS!);
      const told = left < 0 || (off(came) && !off(left)) ? came : left;
      return { cell: times[told]?.kind ?? "dep", from: from.get(told) ?? station };
    }),
  };
}

/** What each station cost, in tenths that add up to what is missing from 100. */
export const lostAt = ({ losses }: Reckoning, { stations, total }: Scorecard): number[] => tenths(stations.map((_, i) => losses.reduce((sum, l) => sum + (l.station === i ? l.points : 0), 0)), 100 - total);

/** Parts in tenths, so that they add up to what the whole is in tenths. */
function tenths(parts: number[], whole: number): number[] {
  const all = parts.map((p) => Math.floor(p * 10 + 1e-6)), order = parts.map((p, i) => ({ i, rest: p * 10 - all[i] })).sort((a, b) => b.rest - a.rest);
  let left = Math.round(whole * 10) - all.reduce((a, b) => a + b, 0);
  for (const { i } of order) if (left > 0) { all[i]++; left--; }
  return all.map((n) => n / 10);
}
