// FILM WAY — which trains run on the rails a Recording was shot on, and which moment of it
// shows a place there.
//
// A film has three measures. Its seconds; the Route's own metres, which are its telemetry
// summed and up to a third too long or too short in places; and the metres of the track it was
// shot on, along its way in network/films.json. That file joins the first and the last.
//
// Pure: no file is read here.

import type { EngineCoordinate } from "../engine/engine-coordinate.ts";
import type { NetworkFilms } from "../../schemas/types.js";
import type { ServiceRun, Stretch } from "./timetabled-service.ts";

export type FilmWay = NetworkFilms["films"][number];

/** Part of a run that a film shows. */
export interface FilmedStretch extends Stretch {
  /** Seconds of the film at which its train had its nose at a place on the run. */
  momentAt(posM: number): number;
}

/** A shorter stretch is over before it is worth a change of view (m). */
const WORTH_M = 1000;
/** Between two marks that join the Route's metres to the track's (m): closer together they show the jitter of both. */
const MARK_M = 50;

/** The value beside `v`, where a list of pairs rises in both. Past its ends, that of the end. */
function beside(pairs: number[][], v: number, given: 0 | 1): number {
  let lo = 0, hi = pairs.length - 1;
  while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (pairs[mid][given] <= v) lo = mid; else hi = mid; }
  const a = pairs[lo], b = pairs[hi], span = b[given] - a[given], f = span ? Math.max(0, Math.min(1, (v - a[given]) / span)) : 1;
  return a[1 - given] + f * (b[1 - given] - a[1 - given]);
}

/** The longest part of a run over the very track the film was shot on, in the same direction: a train one track over sees other platforms and crosses other switches. Null if there is none worth a view. */
export function filmedStretch({ sections, at }: FilmWay, run: Pick<ServiceRun, "sections">): FilmedStretch | null {
  const begins = new Map(sections.map(([id, m]) => [id, m]));
  const shared: (Stretch & { aheadM: number })[] = [];
  let goesOn = false;
  for (const { id, fromM, toM } of run.sections) {
    const m = begins.get(id);
    if (m !== undefined) {
      if (!goesOn) shared.push({ fromM: Math.max(fromM, at[0][1] - m + fromM), toM, aheadM: m - fromM });
      const here = shared.at(-1)!;
      here.toM = Math.min(toM, at.at(-1)![1] - here.aheadM);
    }
    goesOn = m !== undefined;
  }
  const best = shared.filter((s) => s.toM - s.fromM > WORTH_M).sort((a, b) => (b.toM - b.fromM) - (a.toM - a.fromM))[0];
  if (!best) return null;
  const { fromM, toM, aheadM } = best;
  return { fromM, toM, momentAt: (posM) => beside(at, posM + aheadM, 1) };
}

/** The Route's own metres, each beside those along the film's way: what a `fit` is made from. */
export function filmMarks({ at }: FilmWay, coord: Pick<EngineCoordinate, "totalM" | "distToFrame" | "fps">): number[][] {
  const steps = Math.floor(coord.totalM / MARK_M);
  return Array.from({ length: steps + 1 }, (_, i) => (i * coord.totalM) / steps).map((own) => [own, beside(at, coord.distToFrame(own) / coord.fps, 0)]);
}
