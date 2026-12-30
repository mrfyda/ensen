// MAP TRAINS — the trains of the timetable on the map: where the clock has each of them, and
// behind it the way it has just come, the longer the faster it goes. Pure arithmetic.

import { runningAt } from "./by-the-clock.ts";
import { placeOn } from "./ways.ts";

import type { TimedCall } from "./by-the-clock.ts";
import type { Place } from "./earth.ts";
import type { Way, Ways } from "./ways.ts";

/** A train as the page tells of it, in few pieces, for there are thousands. `stops`: the ids of the stations it calls at, with commas between; `times`: when it comes to each and goes (ms), by turns. */
export interface Moving { key: string; says: string; colour: string; stops: string; times: Float64Array }
/** Where it is. `trail`: the places it has come by, from the nearest on. */
export interface Going { train: Moving; at: Place; vel: number; trail: Place[] }

const PIECES = 7, FAST = 33;

export class Trains {
  private readonly all: Map<string, { train: Moving; from: number; to: number; way: Way | null; calls: TimedCall[] | null }>;
  private readonly ways: Ways;
  constructor(trains: Moving[], ways: Ways) {
    this.ways = ways;
    this.all = new Map(trains.map((train) => [train.key, { train, from: train.times[1], to: train.times[train.times.length - 2], way: null, calls: null }]));
  }

  way(key: string): Way | null {
    const it = this.all.get(key);
    return it ? (it.way ??= this.ways.of(it.train.stops.split(","))) : null;
  }

  /** `trailM`: how long the way behind a fast train is (m). */
  one(key: string, ms: number, trailM = 0): Going | null {
    const it = this.all.get(key), way = this.way(key);
    if (!it || !way) return null;
    const { m, vel } = runningAt(it.calls ??= way.at.map((m, i) => ({ m, arr: it.train.times[2 * i], dep: it.train.times[2 * i + 1] })), ms), long = trailM * Math.min(1, vel / FAST);
    return { train: it.train, at: placeOn(way, m), vel, trail: long ? Array.from({ length: PIECES }, (_, i) => placeOn(way, Math.max(0, m - (long * (i + 1)) / PIECES))) : [] };
  }

  /** Those on their way at a moment, and `also` whether it is or not. */
  out(ms: number, trailM: number, also: string | null = null): Going[] {
    return [...this.all].flatMap(([key, { from, to }]) => ((ms >= from && ms < to) || key === also ? this.one(key, ms, trailM) ?? [] : []));
  }
}
