// BUILT WORLD — the Network and its Scenery along one run, with the train in it: what a
// train of the timetable is driven through, and what a filmed Route can show instead of
// its film.

import { SURFACE_CREDIT } from "./surface-credits.ts";

import type { ServiceRun } from "../content/timetabled-service.ts";
import type { Train, Trip } from "../content/trains.ts";
import type { NetworkSignals, RailwayNetwork, Scenery } from "../../schemas/types.js";
import type { Light, Stage } from "./light.ts";
import type { Living } from "./living.ts";
import type { NetworkWorld } from "./network-world.ts";
import type { OutsideView, OutsideViewOpts } from "./outside-view.ts";
import type { Maker } from "./world-makers.ts";

/** Of network/rock.json, and of network/plants.json. */
const ROCK_CREDIT = "Rock: EuroGeoSurveys, BGR and IGME, by Macrostrat.org (CC BY 4.0)", PLANTS_CREDIT = "What grows: Carta de Uso e Ocupação do Solo 2023, Direção-Geral do Território (CC BY 4.0), in cells of 25 and 50 m";
export const BARE = "This copy of the game came without the land beside the line. The ground is drawn bare, and level with the track.";

/** How high the wires hang (m): what the pantograph of every Unit's model reaches. */
const WIRE_M = 5.5;

interface WorldOpts {
  run: Pick<ServiceRun, "track" | "sections">;
  index: RailwayNetwork;
  sleeperSpacingM: number;
  /** The date of the drive, as 2026-12-28: what grows is as it is then. */
  day?: string;
  /** Names of stations by their id, where they are spelled otherwise than on the map. */
  names?: Record<string, string>;
  /** The signals that work, which `living` puts up. */
  working?: NetworkSignals["signals"];
}
interface BuiltWorldOpts extends WorldOpts {
  unit: Train;
  coupledUnits: number;
  trip?: Trip;
  /** The world, if it is on its way already. */
  world?: Promise<NetworkWorld>;
  moment?: Parameters<Light["at"]>;
  canvas?: OutsideViewOpts["canvas"];
  living?(stage: Stage, light: Light): Living;
  /** Told whose data the land is, or null where there is none. */
  learnt(scenery: Scenery["source"] | null): void;
}

/** The world of a run, which goes on being made about where the train starts while other things are made ready. */
export async function openNetworkWorld({ run, index, names = {}, sleeperSpacingM, day, working }: WorldOpts, startM: number, makers?: Maker[]): Promise<NetworkWorld> {
  const [{ createNetworkWorld }, { runTrack, signalKey }] = await Promise.all([import("./network-world.ts"), import("./near-track.ts")]);
  const world = await createNetworkWorld({ track: { ...runTrack(run), working: working?.map(signalKey) }, names, sleeperSpacingM, wireM: WIRE_M, day }, index.cellM, makers);
  world.keep(world.line.fromEngine(startM), 1300, true);
  return world;
}

export async function openBuiltWorld(surface: HTMLCanvasElement, startM: number, o: BuiltWorldOpts): Promise<OutsideView> {
  const coming = o.world ?? openNetworkWorld(o, startM);
  const [{ createOutsideView }, { createDaylight }, model] = await Promise.all([import("./outside-view.ts"), import("./daylight.ts"), o.unit.model?.() ?? null]);
  return createOutsideView({
    surface, canvas: o.canvas, startM, model, coupledUnits: o.coupledUnits, lengthM: o.unit.spec.lengthM, trip: o.trip, living: o.living, moment: o.moment,
    async world() {
      const world = await coming;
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
