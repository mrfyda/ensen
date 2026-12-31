// The trains of the timetable as the traffic runs them: every one that is out between two moments, on its path and in its Unit.

import { parseClock } from "../engine/service-runner.ts";
import { createTraffic } from "../engine/traffic.ts";
import { clocksOf, trainsOn } from "./timetable.ts";

import { unitM } from "./timetabled-service.ts";

import type { ServiceSources, TimetabledService, UnitFacts } from "./timetabled-service.ts";
import type { PlayerInput, Traffic, TrafficService } from "../engine/traffic.ts";
import type { NetworkSignals } from "../../schemas/types.js";

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** Hours after its booked end for which the other trains are there for a late Player. */
const AFTER_H = 1.5;

/** All the trains there are while the Player drives one of them. */
export interface AllTrains {
  signals: NetworkSignals;
  services: TrafficService[];
  /** The one the Player drives. */
  player: TrafficService;
  /** What the traffic's clock counts from: midnight on the train's date, by the timetable's clocks. */
  midnight: Date;
  /** The traffic's clock when the Service runner's reads 00:00 (s). */
  offsetS: number;
}

export async function trainsAround<U extends UnitFacts>(sources: ServiceSources<U>, signals: NetworkSignals, service: TimetabledService<U>): Promise<AllTrains> {
  const midnight = clocksOf(sources.timetable).moment(service.date, "00:00"), leaves = service.runs[0].calls[0].dep!, ends = service.runs.at(-1)!.calls.at(-1)!.arr!;
  const services = await trafficServices(sources, new Date(leaves.getTime() - HOUR / 4), new Date(ends.getTime() + AFTER_H * HOUR), midnight, service.number);
  const depS = (leaves.getTime() - midnight.getTime()) / 1000, player = services.find((s) => s.number === service.number && s.runs[0].calls[0].depS === depS)!;
  return { signals, services, player, midnight, offsetS: depS - parseClock(service.runs[0].runner.anchor.wallClock) };
}

/** Sets them all going at a moment of the Service runner's clock, with the Player's train where it is then. */
export const trafficAt = ({ signals, services, player, offsetS }: AllTrains, runnerS: number, at: PlayerInput): Traffic =>
  createTraffic({ signals, services, startS: runnerS + offsetS, player, at });

/** Times are in seconds since `since`. CP's replacement buses are left out, as they are not on the track, but for one that the Player drives as a train. */
export async function trafficServices<U extends UnitFacts>(
  { timetable, paths, unit }: Pick<ServiceSources<U>, "timetable" | "paths" | "unit">, from: Date, to: Date, since: Date, driven?: number,
): Promise<TrafficService[]> {
  const seconds = (at: Date | null) => (at ? (at.getTime() - since.getTime()) / 1000 : null);
  const byStops = new Map(paths.paths.map((p) => [p.runs.flatMap((r, i) => r.calls.slice(i && 1)).map((c) => c.stop).join(), p]));
  const found: TrafficService[] = [], dateOf = clocksOf(timetable).date;
  // A train of the day before can still be out after midnight.
  for (let day = Date.parse(dateOf(from)) - DAY; day <= Date.parse(dateOf(to)); day += DAY) {
    for (const { number, category, train, units, bus, calls } of trainsOn(timetable, new Date(day).toISOString().slice(0, 10))) {
      if ((bus && number !== driven) || calls.at(-1)!.arr! < from || calls[0].dep! > to) continue;
      const path = byStops.get(calls.map((c) => c.station.id).join());
      if (!path) throw new Error(`the network has no path for train ${number}`);
      const facts = await unit(train), { spec, physics } = facts, coupledUnits = units ?? 1, lengthM = unitM(facts) * coupledUnits;
      let first = 0;
      const runs = path.runs.map((r) => {
        const mine = calls.slice(first, first + r.calls.length);
        first += r.calls.length - 1;
        return {
          sections: r.sections,
          calls: r.calls.map((c, i) => ({ stop: c.stop, name: mine[i].station.name, atM: c.at, platform: c.platform, arrS: seconds(mine[i].arr), depS: seconds(mine[i].dep) })),
        };
      });
      found.push({ number, category, train, coupledUnits, lengthM, physics, tilts: !!spec.tilts, runs });
    }
  }
  return found;
}
