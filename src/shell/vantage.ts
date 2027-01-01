// VANTAGE — finds the place from which a look shows a train best where it stands: tries them
// against what is really there, and against the trains that stand or pass beside it.

import { platformsBeside } from "../unit-models/doors.ts";
import { costOf, lengthIn, LOOKS, onWayIn, placesOf, poseOf, seenIn, sideBy, sideOf, strollLook, WAYS_IN, wayCost, yielding } from "./looks.ts";

import type { OutsideView } from "../route/outside-view.ts";
import type { Frame, Look, LookName, Seen, Stroll, WayIn } from "./looks.ts";

/** So many are tried at a time, and one that costs so little more than the next could is taken without trying it. */
const AT_ONCE = 12, GOOD = 0.05;
/** So near a track a train on it would run into a camera that is lower than its roof (m), and what that costs on the train's own track and on another. */
const ON_OWN_M = 3.1, ON_OTHER_M = 2.3, ROOF_M = 5.5, RUN_OVER = 2, MAY_BE_RUN_OVER = 0.3;
/** What it costs to have none of the train's length in the picture. */
const LENGTH = 0.6;
/** What may be in the way of who walks round a train. */
const IN_THE_WAY = 0.14;
/** On the way to the cab: at so many places it is looked what is seen from there, and at so many whether that is in the train. */
const SEEN_AT = 10, GONE_AT = 50;
/** No way goes through the train itself, which is so wide to either side and so high over the rail (m). */
const HALF_WIDE_M = 1.55, HIGH_M = 4.6, THROUGH_IT = 5;
/** From one look to another: so many places on the way; nothing may be nearer than this there (m), but for a small part of what is seen; and so much of the train hidden is too much. */
const FLIGHT = 9, NEAR_M = 1.6, NEAR_PART = 0.15, LOST = 0.4;

export interface Found { look: Look; cost: number; seen: Seen }
/** Where the nose of the train is, and of what train the places are: one that has just left is looked after from where it stood (m). */
export interface Where { m: number; about: number }

export class Vantage {
  private readonly view: OutsideView;
  private readonly found = new Map<LookName, Found>();
  constructor(view: OutsideView) { this.view = view; }

  /** What was found is kept until this is called: the window is another, or what stands there. */
  forget(): void { this.found.clear(); }

  private poses({ about }: Where, frame: Frame, looks: Look[]) {
    const { line } = this.view.stands.world, s = line.fromEngine(about), train = { line, s, trainM: this.view.trainM };
    return { s, line, train, poses: looks.map((look) => poseOf(train, look, frame)) };
  }
  seen(at: Where, frame: Frame, looks: Look[]): Seen[] {
    const { s, line, poses } = this.poses(at, frame, looks);
    return this.view.sightings(at.m, 0, poses).map((it, i) => seenIn(it, poses[i], frame, line.at(s - looks[i].behind).z));
  }

  /** The best place for a look. */
  find(name: LookName, at: Where, frame: Frame): Found {
    const places = placesOf(name, this.view.trainM);
    let best: Found | null = this.found.get(name) ?? null;
    if (best) return best;
    for (let from = 0; from < places.length && !(best && best.cost <= places[from].cost + GOOD); from += AT_ONCE) {
      const some = places.slice(from, from + AT_ONCE), looks = some.map(({ look }) => look);
      for (const [i, seen] of this.seen(at, frame, looks).entries()) {
        const cost = some[i].cost + costOf(seen) + this.unfit(at, frame, looks[i]);
        if (!best || cost < best.cost) best = { look: looks[i], cost, seen };
      }
    }
    // By the mouth of a tunnel a look can have no place from which the train is seen: Drive's will do.
    if (best!.seen.hidden > LOST && name !== "drive") best = this.find("drive", at, frame);
    this.found.set(name, best!);
    return best!;
  }
  /** Looks for one that has not been looked for yet, while there is time. */
  prepare(at: Where, frame: Frame): void {
    const next = LOOKS.find((name) => !this.found.has(name));
    if (next) this.find(next, at, frame);
  }

  /** What a place costs whatever is seen from it. */
  private unfit(where: Where, frame: Frame, look: Look): number {
    const { s, line, train, poses: [pose] } = this.poses(where, frame, [look]), at = line.locate(pose.x, pose.y, line.indexAt(s), 120), cost = LENGTH * (1 - lengthIn(train, pose, frame));
    if (pose.z > line.at(at.s).z + ROOF_M) return cost;
    if (Math.abs(at.off) < ON_OWN_M) return cost + RUN_OVER;
    return cost + (this.view.stands.world.tracksAt(at.s).some((off) => Math.abs(off - at.off) < ON_OTHER_M) ? MAY_BE_RUN_OVER : 0);
  }

  /** Where one stands who wants to be at a place round the train: there, or close by where something would hide the train. */
  clearOf(wanted: Stroll, at: Where, frame: Frame): Stroll {
    const { trainM } = this.view, places = yielding(wanted, trainM);
    let best = { to: wanted, cost: Infinity };
    for (let from = 0, some = 1; from < places.length && best.cost > places[from].cost + IN_THE_WAY; from += some, some = AT_ONCE) {
      const tried = places.slice(from, from + some);
      for (const [i, seen] of this.seen(at, frame, tried.map(({ to }) => strollLook(to, trainM))).entries()) {
        const cost = tried[i].cost + wayCost(seen);
        if (cost < best.cost) best = { to: tried[i].to, cost };
      }
    }
    return best.to;
  }

  /** The way from a look into the cab: along the platform beside which the train is, if one can go there, and of those the one on which most is seen of the train. */
  wayIn(from: Look, at: Where, frame: Frame): WayIn {
    const { cars, world } = this.view.stands, { side, most } = sideBy(sideOf(from), platformsBeside(cars.map(({ object, centreM = 0 }) => ({ on: object, x: centreM })), world.root)), one = this.wayOn(side, from, at, frame);
    if (one.cost <= most) return one.way;
    const other = this.wayOn(-side as 1 | -1, from, at, frame);
    return other.cost + most < one.cost ? other.way : one.way;
  }
  private wayOn(side: 1 | -1, from: Look, at: Where, frame: Frame): { way: WayIn; cost: number } {
    const { s, line, train } = this.poses(at, frame, []), along = (way: WayIn, n: number) => Array.from({ length: n }, (_, i) => onWayIn(train, from, way, (i + 1) / n)), ways = WAYS_IN.map((it): WayIn => ({ side, along: it }));
    const seen = this.seen(at, frame, ways.flatMap((way) => along(way, SEEN_AT)));
    const costs = ways.map((way, k) => seen.slice(k * SEEN_AT, (k + 1) * SEEN_AT).reduce((sum, { hidden, before }) => sum + hidden + before, 0) / SEEN_AT + (this.poses(at, frame, along(way, GONE_AT)).poses.some(({ x, y, z }) => {
      const on = line.locate(x, y, line.indexAt(s), 250);
      return Math.abs(on.off) < HALF_WIDE_M && z < line.at(on.s).z + HIGH_M && on.s < s && on.s > s - this.view.trainM;
    }) ? THROUGH_IT : 0)), cost = Math.min(...costs);
    return { way: ways[costs.indexOf(cost)], cost };
  }

  /** Whether a camera can go such a way from look to look and see the train all along, with nothing too near it. */
  clear(way: (f: number) => Look, at: Where, frame: Frame): boolean {
    const { s, line, poses } = this.poses(at, frame, Array.from({ length: FLIGHT }, (_, i) => way((i + 1) / (FLIGHT + 1))));
    return this.view.sightings(at.m, 0, poses).every((it, i) => {
      let near = 0;
      for (let k = 0; k < it.far.length; k += 2) if (Math.min(it.far[k], it.far[k + 1]) < NEAR_M * 10) near++;
      return near < (NEAR_PART * it.far.length) / 2 && seenIn(it, poses[i], frame, line.at(s).z).hidden < LOST;
    });
  }
}
