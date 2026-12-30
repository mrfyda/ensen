// BUILT WORLD — the Network and its Scenery along one run, with the train in it: what a
// train of the timetable is driven through, and what a filmed Route can show instead of
// its film.

import { SURFACE_CREDIT } from "./surface-credits.ts";

import type { ServiceRun } from "../content/timetabled-service.ts";
import type { Train, Trip } from "../content/trains.ts";
import type { NetworkSignals, RailwayNetwork, Scenery } from "../../schemas/types.js";
import type { Light, Stage } from "./light.ts";
import type { Living } from "./living.ts";
import type { OutsideView } from "./outside-view.ts";

/** Of network/rock.json, and of network/plants.json. */
const ROCK_CREDIT = "Rock: EuroGeoSurveys, BGR and IGME, by Macrostrat.org (CC BY 4.0)", PLANTS_CREDIT = "What grows: Carta de Uso e Ocupação do Solo 2023, Direção-Geral do Território (CC BY 4.0), in cells of 25 and 50 m";
export const BARE = "This copy of the game came without the land beside the line. The ground is drawn bare, and level with the track.";

interface BuiltWorldOpts {
  run: Pick<ServiceRun, "track" | "sections">;
  index: RailwayNetwork;
  unit: Train;
  coupledUnits: number;
  trip?: Trip;
  sleeperSpacingM: number;
  /** The date of the drive, as 2026-12-28: what grows is as it is then. */
  day?: string;
  /** Names of stations by their id, where they are spelled otherwise than on the map. */
  names?: Record<string, string>;
  /** The signals that work, which `living` puts up. */
  working?: NetworkSignals["signals"];
  living?(stage: Stage, light: Light): Living;
  /** Told whose data the land is, or null where there is none. */
  learnt(scenery: Scenery["source"] | null): void;
}

export async function openBuiltWorld(surface: HTMLCanvasElement, startM: number, o: BuiltWorldOpts): Promise<OutsideView> {
  const [{ createOutsideView }, { createNetworkWorld }, { createDaylight }, { runTrack, signalKey }, model] = await Promise.all([
    import("./outside-view.ts"), import("./network-world.ts"), import("./daylight.ts"), import("./near-track.ts"), o.unit.model?.() ?? null,
  ]);
  return createOutsideView({
    surface, startM, model, coupledUnits: o.coupledUnits, lengthM: o.unit.spec.lengthM, trip: o.trip, living: o.living,
    async world(_trainM, wireM) {
      const world = await createNetworkWorld({ track: { ...runTrack(o.run), working: o.working?.map(signalKey) }, names: o.names ?? {}, sleeperSpacingM: o.sleeperSpacingM, wireM, day: o.day }, o.index.cellM);
      o.learnt(world.scenery);
      return world;
    },
    light: (stage, world) => createDaylight(stage, world),
  });
}

/** Whose data is seen in it. */
export function builtCredits({ source }: RailwayNetwork, scenery: Scenery["source"] | null): string[] {
  const { heights = [], buildings = [], cover = [] } = scenery ?? {}, all = [...source.heights, ...heights, ...buildings, ...cover];
  return [...new Set([`Track and map: ${source.data}, ${source.licence}`, ...all.map((v) => `${v.credit} (${v.licence})`), ROCK_CREDIT, PLANTS_CREDIT, SURFACE_CREDIT])];
}
