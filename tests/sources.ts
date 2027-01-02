// What the commands that drive the national network read, from the files on disk.

import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { countryOf } from "../src/content/countries.ts";
import { trainsAround } from "../src/content/traffic-services.ts";
import { createTraffic } from "../src/engine/traffic.ts";

import type { ServiceSources, TimetabledService } from "../src/content/timetabled-service.ts";
import type { Traffic, TrafficService } from "../src/engine/traffic.ts";
import type { NetworkSignals, TrainProfile } from "../schemas/types.js";

export const ROOT = path.join(import.meta.dirname, "..");
export const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));

export interface Files { network: string; trains: string; timetable: string }
/** A country's, by its name in an address. */
export const filesOf = (country: string | null): Files => { const { folder } = countryOf(country); return { network: path.join(ROOT, folder, "network"), trains: path.join(ROOT, "trains"), timetable: path.join(ROOT, folder, "timetable/timetable.json") }; };
export const FILES = filesOf(null);

export function openSources({ network, trains, timetable: file }: Files = FILES): ServiceSources<TrainProfile> {
  if (!fs.existsSync(file)) throw new Error(`no ${path.relative(ROOT, file)}: README.md says how to make it`);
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

/** The paths that a train of the timetable runs over. The network has one for every stopping pattern of the feed, the timetable only trains that trains/assignments.yaml has a Unit for. */
export function pathsInUse({ paths }: ServiceSources<TrainProfile>["paths"], tt: ServiceSources<TrainProfile>["timetable"]): ServiceSources<TrainProfile>["paths"]["paths"] {
  const run = new Set(tt.trips.map((t) => tt.timings[t.timing].pattern)), stops = new Set([...run].map((i) => tt.patterns[i].stations.map((s) => tt.stations[s].id).join()));
  const used = paths.filter((p) => stops.has(p.runs.flatMap((r, i) => r.calls.slice(i && 1)).map((c) => c.stop).join()));
  if (used.length < paths.length) console.log(`left out, for want of a train in the timetable: ${paths.filter((p) => !used.includes(p)).map((p) => p.id).join(", ")}`);
  return used;
}

export const openSignals = ({ network }: Pick<Files, "network"> = FILES): NetworkSignals => readJson(path.join(network, "signals.json"));

/** The other trains around one that the Player drives. `midnight` is the moment both clocks count from. */
export async function trafficFor(
  sources: ServiceSources<TrainProfile>, signals: NetworkSignals, service: TimetabledService<TrainProfile>, { leadS = 60, earlyS = 0 } = {},
): Promise<{ traffic: Traffic; player: TrafficService; midnight: Date }> {
  const { services, player, midnight } = await trainsAround(sources, signals, service);
  if (earlyS) for (const r of player.runs) for (const c of r.calls) { if (c.arrS != null) c.arrS -= earlyS; if (c.depS != null) c.depS -= earlyS; }
  return { traffic: createTraffic({ signals, services, startS: player.runs[0].calls[0].depS! - leadS, player }), player, midnight };
}
