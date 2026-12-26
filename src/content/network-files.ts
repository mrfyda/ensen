// The national network as a browser fetches it: what a timetabled Service is built from.

import { assertContent, networkPathsProblems, networkPieceProblems, networkProblems, networkSignalsProblems } from "./content-invariants.ts";
import { fetchJson } from "./fetch-json.ts";
import { loadTrain } from "./trains.ts";

import type { ServiceSources } from "./timetabled-service.ts";
import type { Train } from "./trains.ts";
import type { NetworkPaths, NetworkPiece, NetworkSignals, RailwayNetwork, Timetable } from "../../schemas/types.js";

async function load<T>(url: string, problems: (data: T) => string[]): Promise<T> {
  const data = await fetchJson<T>(url);
  assertContent(url, problems(data));
  return data;
}

/** What the other trains and the signals run on: src/engine/traffic.ts. */
export const loadSignals = () => load<NetworkSignals>("network/signals.json", networkSignalsProblems);

export async function networkSources(timetable: Timetable): Promise<ServiceSources<Train>> {
  const [index, paths] = await Promise.all([
    load<RailwayNetwork>("network/index.json", networkProblems),
    load<NetworkPaths>("network/paths.json", networkPathsProblems),
  ]);
  const pieces = new Map<string, Promise<NetworkPiece>>();
  return {
    timetable, index, paths, unit: loadTrain,
    piece(id) {
      let piece = pieces.get(id);
      if (!piece) pieces.set(id, piece = load<NetworkPiece>(`network/pieces/${encodeURIComponent(id)}.json`, (p) => networkPieceProblems(p, { id })));
      return piece;
    },
  };
}
