// The trains of the timetable as the traffic runs them: every one that is out between two moments, on its path and in its Unit.

import { lisbonDate, trainsOn } from "./timetable.ts";

import type { ServiceSources, UnitFacts } from "./timetabled-service.ts";
import type { TrafficService } from "../engine/traffic.ts";

const DAY = 86_400_000;

/** Times are in seconds since `since`. CP's replacement buses are left out, as they are not on the track, but for one that the Player drives as a train. */
export async function trafficServices<U extends UnitFacts>(
  { timetable, paths, unit }: Pick<ServiceSources<U>, "timetable" | "paths" | "unit">, from: Date, to: Date, since: Date, driven?: number,
): Promise<TrafficService[]> {
  const seconds = (at: Date | null) => (at ? (at.getTime() - since.getTime()) / 1000 : null);
  const byStops = new Map(paths.paths.map((p) => [p.runs.flatMap((r, i) => r.calls.slice(i && 1)).map((c) => c.stop).join(), p]));
  const found: TrafficService[] = [];
  // A train of the day before can still be out after midnight.
  for (let day = Date.parse(lisbonDate(from)) - DAY; day <= Date.parse(lisbonDate(to)); day += DAY) {
    for (const { number, category, train, units, bus, calls } of trainsOn(timetable, new Date(day).toISOString().slice(0, 10))) {
      if ((bus && number !== driven) || calls.at(-1)!.arr! < from || calls[0].dep! > to) continue;
      const path = byStops.get(calls.map((c) => c.station.id).join());
      if (!path) throw new Error(`the network has no path for train ${number}`);
      const { spec, physics } = await unit(train), coupledUnits = units ?? 1;
      if (!spec.lengthM) throw new Error(`${train} gives no length`);
      let first = 0;
      const runs = path.runs.map((r) => {
        const mine = calls.slice(first, first + r.calls.length);
        first += r.calls.length - 1;
        return {
          sections: r.sections,
          calls: r.calls.map((c, i) => ({ stop: c.stop, name: mine[i].station.name, atM: c.at, platform: c.platform, arrS: seconds(mine[i].arr), depS: seconds(mine[i].dep) })),
        };
      });
      found.push({ number, category, train, coupledUnits, lengthM: spec.lengthM * coupledUnits, physics, tilts: !!spec.tilts, runs });
    }
  }
  return found;
}
