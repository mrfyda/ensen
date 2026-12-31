// DEPOT UNITS — what the menu's Depot says of each Unit, out of its profile: those with an
// exterior model, and those whose rides are filmed. For tools/depot-pictures.ts and its test.

import { parse as parseYaml } from "yaml";

import type { TrainProfile } from "../schemas/types.js";
import type { DepotUnit } from "../src/shell/depot-line.ts";

/** Whose trains they are, by how their ids begin. */
const RAILWAYS: Record<string, [railway: string, country: string]> = {
  cp: ["CP – Comboios de Portugal", "Portugal"], rhb: ["Rhaetian Railway (RhB)", "Switzerland – Italy"], jrw: ["JR West", "Japan"],
};

export function inDepot(read: (path: string) => string, list: (dir: string) => string[]): DepotUnit[] {
  const films = new Map<string, string>();
  for (const id of list("routes")) films.set(parseYaml(read(`routes/${id}/route.yaml`)).unit, id);
  return list("trains").filter((id) => !id.includes(".")).flatMap((id): DepotUnit[] => {
    const { name, unitClass, spec, model, cars } = parseYaml(read(`trains/${id}/profile.yaml`)) as TrainProfile, film = films.get(id), whose = RAILWAYS[id.split("-")[0]];
    if (!model && !film) return [];
    if (!whose) throw new Error(`trains/${id}: whose train is it? RAILWAYS in tools/depot-units.ts does not say`);
    const [railway, country] = whose, lengthM = spec.lengthM ?? (cars ?? []).reduce((sum, c) => sum + c.lengthM, 0);
    return [{ id, name, what: unitClass, railway, country, builder: spec.builder, since: spec.introduced, kw: spec.powerKW, kmh: spec.maxSpeedKmh, lengthM, modelled: !!model, ...(model ? {} : { cars: (cars ?? []).map((c) => c.lengthM) }), film }];
  });
}
