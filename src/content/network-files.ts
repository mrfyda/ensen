// A country's network as a browser fetches it: what a timetabled Service is built from.

import { PORTUGAL } from "./countries.ts";
import { assertContent, networkFilmsProblems, networkPathsProblems, networkPieceProblems, networkProblems, networkSignalsProblems } from "./content-invariants.ts";
import { MissingFile, fetchJson } from "./fetch-json.ts";
import { loadTrain } from "./trains.ts";

import type { ServiceSources } from "./timetabled-service.ts";
import type { Train } from "./trains.ts";
import type { NetworkFilms, NetworkPaths, NetworkPiece, NetworkSignals, RailwayNetwork, Timetable } from "../../schemas/types.js";

async function load<T>(url: string, problems: (data: T) => string[]): Promise<T> {
  const data = await fetchJson<T>(url);
  assertContent(url, problems(data));
  return data;
}

/** What the other trains and the signals run on: src/engine/traffic.ts. */
export const loadSignals = ({ folder } = PORTUGAL) => load<NetworkSignals>(`${folder}network/signals.json`, networkSignalsProblems);

/** Where the filmed Routes lie on it: none in a copy of the game without the network. */
export const loadFilms = ({ folder } = PORTUGAL) => load<NetworkFilms>(`${folder}network/films.json`, networkFilmsProblems).then((f) => f.films, (err: unknown) => { if (err instanceof MissingFile) return []; throw err; });

/** Its track, each piece as it is asked for. */
export async function networkTrack({ folder } = PORTUGAL): Promise<Pick<ServiceSources<Train>, "index" | "piece">> {
  const index = await load<RailwayNetwork>(`${folder}network/index.json`, networkProblems);
  const pieces = new Map<string, Promise<NetworkPiece>>();
  return {
    index,
    piece(id) {
      let piece = pieces.get(id);
      if (!piece) pieces.set(id, piece = load<NetworkPiece>(`${folder}network/pieces/${encodeURIComponent(id)}.json`, (p) => networkPieceProblems(p, { id })));
      return piece;
    },
  };
}

export async function networkSources(timetable: Timetable, country = PORTUGAL): Promise<ServiceSources<Train>> {
  const [track, paths] = await Promise.all([networkTrack(country), load<NetworkPaths>(`${country.folder}network/paths.json`, networkPathsProblems)]);
  return { ...track, timetable, paths, unit: loadTrain };
}
