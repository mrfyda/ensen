// The timetable, its board and the Units that run it: loaded once, for the board and the train page.

import { MissingFile } from "../content/fetch-json.ts";
import { loadTimetable } from "../content/timetable.ts";
import { loadTrains } from "../content/trains.ts";
import { openBoard } from "./board.ts";

import type { Train } from "../content/trains.ts";
import type { Timetable } from "../../schemas/types.js";
import type { Board, Film } from "./board.ts";

export interface Railway {
  timetable: Timetable;
  board: Board;
  units: Map<string, Train>;
}

let loaded: Promise<Railway> | null = null;

export function loadRailway(films: Film[]): Promise<Railway> {
  loaded ??= load(films);
  loaded.catch(() => { loaded = null; });    // so that coming back tries again
  return loaded;
}

async function load(films: Film[]): Promise<Railway> {
  const timetable = await loadTimetable();
  const units = await loadTrains(timetable.assignments.map((a) => a.train));
  return { timetable, board: openBoard(timetable, films), units };
}

/** What a Unit has for a cab: a model of it, or its speed and notch in figures. */
export const cabOf = (rail: Railway, unit: string) => (rail.units.get(unit)?.hud?.cab ? "3D cab" : "Text dashboard");

/** What the screen says instead, and what to do about it. */
export function noRailway(err: unknown): string {
  const why = !(err instanceof MissingFile) ? `<p>The timetable could not be read.</p><p><code>${String(err instanceof Error ? err.message : err).replace(/</g, "&lt;")}</code></p>`
    : import.meta.env.DEV ? `<p>There is no timetable on this computer yet. It is not kept with the code.</p>
      <ol>
        <li>Download <a href="https://publico.cp.pt/gtfs/gtfs.zip">publico.cp.pt/gtfs/gtfs.zip</a> in a browser.</li>
        <li>Run <code>pnpm timetable ~/Downloads/gtfs.zip</code></li>
        <li>Reload this page.</li>
      </ol>`
    : "<p>This copy of the game came without a timetable, so it has no departures to show.</p>";
  return `<div class="no-railway"><h2>Departures</h2>${why}<p>The filmed routes do not need it. <a class="back-link" href="#routes">Filmed routes</a></p></div>`;
}
