// What the commands that drive the national network read, from the files on disk.

import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { trafficServices } from "../src/content/traffic-services.ts";
import { lisbonTime } from "../src/content/timetable.ts";
import { createTraffic } from "../src/engine/traffic.ts";

import type { ServiceSources, TimetabledService } from "../src/content/timetabled-service.ts";
import type { Traffic, TrafficService } from "../src/engine/traffic.ts";
import type { NetworkSignals, TrainProfile } from "../schemas/types.js";

export const ROOT = path.join(import.meta.dirname, "..");
export const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));

export interface Files { network: string; trains: string }
export const FILES: Files = { network: path.join(ROOT, "network"), trains: path.join(ROOT, "trains") };

export function openSources({ network, trains }: Files = FILES): ServiceSources<TrainProfile> {
  const file = path.join(ROOT, "timetable/timetable.json");
  if (!fs.existsSync(file)) throw new Error("no timetable/timetable.json: run `pnpm timetable` to make it");
  const pieces = new Map<string, Promise<ReturnType<typeof readJson>>>(), units = new Map<string, TrainProfile>();
  return {
    timetable: readJson(file),
    index: readJson(path.join(network, "index.json")),
    paths: readJson(path.join(network, "paths.json")),
    piece(id) {
      if (!pieces.has(id)) pieces.set(id, Promise.resolve(readJson(path.join(network, "pieces", `${id}.json`))));
      return pieces.get(id)!;
    },
    async unit(id) {
      if (!units.has(id)) units.set(id, YAML.parse(fs.readFileSync(path.join(trains, id, "profile.yaml"), "utf8")));
      return units.get(id)!;
    },
  };
}

export const openSignals = ({ network }: Files = FILES): NetworkSignals => readJson(path.join(network, "signals.json"));

const HOUR = 3_600_000;
/** Hours after its booked end for which the other trains are there for a late Player. */
const AFTER_H = 1.5;

/** The other trains around one that the Player drives. `midnight` is the moment both clocks count from. */
export async function trafficFor(
  sources: ServiceSources<TrainProfile>, signals: NetworkSignals, service: TimetabledService<TrainProfile>, { leadS = 60, earlyS = 0 } = {},
): Promise<{ traffic: Traffic; player: TrafficService; midnight: Date }> {
  const midnight = lisbonTime(service.date, "00:00"), leaves = service.runs[0].calls[0].dep!, ends = service.runs.at(-1)!.calls.at(-1)!.arr!;
  const services = await trafficServices(sources, new Date(leaves.getTime() - HOUR / 4), new Date(ends.getTime() + AFTER_H * HOUR), midnight, service.number);
  const player = services.find((s) => s.number === service.number && s.runs[0].calls[0].depS === (leaves.getTime() - midnight.getTime()) / 1000)!;
  if (earlyS) for (const r of player.runs) for (const c of r.calls) { if (c.arrS != null) c.arrS -= earlyS; if (c.depS != null) c.depS -= earlyS; }
  return { traffic: createTraffic({ signals, services, startS: player.runs[0].calls[0].depS! - leadS, player }), player, midnight };
}
