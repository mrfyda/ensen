// route.html?route=<id>: a filmed Route, driven over its own Recording.

import { createEngineCoordinate } from "../engine/engine-coordinate.ts";
import { evenSlopes } from "../engine/slopes.ts";
import { filmedWorld } from "../media/sound/world.ts";
import { VideoSource } from "../media/webcodec-source.ts";
import { filmMarks } from "../content/film-way.ts";
import { routeHref } from "../content/hrefs.ts";
import { loadFilms, networkTrack } from "../content/network-files.ts";
import { bookedOn, comingOf, loadRoutePackage, loadRouteTrack, routeDir } from "../content/route-package.ts";
import { filmedTrack } from "../content/timetabled-service.ts";
import { lisbonDate, lisbonTime } from "../content/timetable.ts";
import { loadTrain } from "../content/trains.ts";
import { dayName } from "../shell/board.ts";
import { goneOnFrom } from "../shell/stretch.ts";
import { Alignment } from "./alignment.ts";
import { BARE, builtCredits, openBuiltWorld } from "./built-world.ts";
import { filmCredit } from "./credit-links.ts";
import { told } from "./start-steps.ts";
import { SURFACE_CREDIT } from "./surface-credits.ts";
import { refuse } from "./way-in.ts";

import type { FilmWay } from "../content/film-way.ts";
import type { Heard, ServiceRun } from "../content/timetabled-service.ts";
import type { EngineCoordinate } from "../engine/engine-coordinate.ts";
import type { Drive } from "./drive.ts";
import type { OutsideView } from "./outside-view.ts";
import type { RouteWorld } from "./route-world.ts";

/** The film's own track, off the network, and what is heard of it in the metres the engine drives the film in. Null in a copy of the game that has the film but not its track. */
async function laidOnNetwork(way: FilmWay, coord: EngineCoordinate) {
  try {
    const from = await networkTrack(), marks = filmMarks(way, coord), run = await filmedTrack(from, way, marks), [[, first]] = marks;
    const own = (m: number) => { const i = Math.max(1, marks.findIndex(([, at]) => at - first >= m)), [[a, x], [b, y]] = [marks[i - 1], marks[i]]; return a + ((m + first - x) / (y - x || 1)) * (b - a); };
    const stretch = <T extends { fromM: number; toM: number }>({ fromM, toM, ...rest }: T) => ({ ...rest, fromM: own(fromM), toM: own(toM) }), { switches, diamonds, bells, tunnels, bridges, platforms } = run.heard;
    const heard: Heard = { switches: switches.map((s) => ({ ...s, atM: own(s.atM) })), diamonds: diamonds.map(own), bells: bells.map(own), tunnels: tunnels.map(stretch), bridges: bridges.map(stretch), platforms: platforms.map(stretch) };
    return { from, run, heard };
  } catch (err) {
    console.warn("the film's place on the network could not be had:", err);
    return null;
  }
}

const SLOPES = "The slopes are worked out from the land survey, on the track that the film was shot on. The train feels them.";

/** The drive an address asks for; or null, and the page says why there is none. */
export async function openFilmed(params: URLSearchParams, status: HTMLElement): Promise<Drive | null> {
  try {
    const drive = await filmedDrive(params);
    told("service");
    return drive;
  } catch (err) {
    console.error(err);
    refuse(status, "This ride cannot be driven", "What belongs to it does not come, or there is no such ride.", backOf(params));
    return null;
  }
}
/** The slope under a train so long, on the track that a film was shot on. */
function slopeOn(track: ServiceRun["track"], lengthM: number): (posM: number) => number {
  const line = new Alignment({ ...track, ground: { rowM: 1, across: [], z: [] } });
  return (posM) => Math.tan(line.at(line.fromEngine(posM) - lengthM / 2, lengthM / 2).pitch);
}
const backOf = (params: URLSearchParams) => `index.html#${params.get("back") ?? "cab-rides"}`;

async function filmedDrive(params: URLSearchParams): Promise<Drive> {
  const { id, cfg, meta } = await loadRoutePackage(params.get("route"));
  // Authentic pairing (ADR-0008): the Route declares its real unit and that is what you
  // drive. ?train=<id> remains as a dev/debug override only.
  const train = await loadTrain(params.get("train") || cfg.unit);
  const coord = createEngineCoordinate(cfg);                 // shared with the test suite, so that it drives the same arithmetic
  const way = (await loadFilms()).find((f) => f.route === id), day = meta.source.uploaded ?? lisbonDate(new Date()), midnight = lisbonTime(day, "00:00").getTime();
  const onNetwork = way && await laidOnNetwork(way, coord), lengthM = (train.spec.lengthM ?? 0) * (cfg.coupledUnits ?? 1);
  const gradient = onNetwork ? slopeOn(onNetwork.run.track, lengthM || 1) : () => 0;   // off the network the train drives as on the level
  const notes: string[] = onNetwork ? [SLOPES] : [], short = [...(meta.anchor.synthetic ? ["The times are reconstructed: no public path is published."] : []), ...notes];
  const from = params.get("from") ?? undefined, to = params.get("to") ?? undefined, calls = bookedOn(meta), end = to ? calls.findIndex((c) => c.name === to) : calls.length - 1;
  let world: RouteWorld | null = null, credits: string[] = [], built: OutsideView | null = null;

  return {
    title: `${meta.service.name} — ${from ?? meta.service.from} → ${to ?? meta.service.to}`,
    train, units: cfg.coupledUnits ?? 1,
    film: { coord, source: new VideoSource({ url: cfg.video, frameCount: cfg.frameCount }), frames: cfg.frameCount, frameAt: coord.frameAtPos },
    traffic: null,
    back: { href: backOf(params), label: "Back to the menu" },
    coming: comingOf(meta, train.name, { from, to }),
    calls, end,
    onFrom: (call) => routeHref(id, { ...goneOnFrom(calls, call, end), back: params.get("back") }),
    notes,
    about: `${meta.service.name}, ${meta.service.from} → ${meta.service.to}, with ${(cfg.coupledUnits ?? 1) === 1 ? "a" : cfg.coupledUnits} ${train.name}.`,
    assumed: () => short,
    credits: () => [filmCredit(meta), ...credits],
    prototype: import.meta.env.DEV && params.has("windscreen") ? { dir: routeDir(id), world: () => world! } : null,
    legs: [{
      runner: {
        // Where the Player books on and is brought to a stand (story 31): station NAMES, so the
        // URL says what it means. The runner refuses one it does not know, listing those it does.
        startAt: from, endAt: to,
        stations: meta.stations, anchor: meta.anchor, limits: meta.limits, service: meta.service,
        totalM: coord.totalM, unitMaxKmh: train.physics.maxSpeed, safety: train.safety, posAtSourceT: coord.posAtSourceT,
        lengthM, physics: train.physics, gradient,
      },
      totalM: coord.totalM,
      gradient,
      slopes: onNetwork ? evenSlopes(gradient, coord.posAtSourceT(meta.stations.at(-1)!.t!)) : null,
      // The dwell ritual owns the departure chime, so the Route's authored ones are left out:
      // otherwise the platform would chime twice, once for the Driver's schedule and once for the Player's.
      sounds: filmedWorld(cfg.environment ?? {}, coord.posAtSourceT, coord.totalM, onNetwork?.heard ?? null),
      async outside(surface, startM) {
        const { gaugeMm, supply } = train.spec;
        if (!gaugeMm) throw new Error(`${train.name} declares no gauge to lay its track to`);
        const [{ createOutsideView }, { createRouteWorld }, { createRouteLight }, { straightTrack }, model, track] = await Promise.all([
          import("./outside-view.ts"), import("./route-world.ts"), import("./route-light.ts"), import("./alignment.ts"), train.model?.() ?? null, loadRouteTrack(id),
        ]);
        credits = [...(track ? [`track plan ${track.source.data} · ${track.source.heights}`] : []), SURFACE_CREDIT];
        return createOutsideView({
          surface, startM, model, coupledUnits: cfg.coupledUnits ?? 1,
          world: (trainM, contactWireM) => (world = createRouteWorld({
            track: track ?? { ...straightTrack(coord.totalM), pathWires: /^none/.test(supply ?? "") ? [] : undefined }, gaugeM: gaugeMm / 1000, sleeperSpacingM: cfg.sleeperSpacingM, trainM, contactWireM, volts: Number(/^(\d+) V/.exec(supply ?? "")?.[1] ?? 0),
          })),
          light: (stage, { horizon }) => createRouteLight(stage, horizon),
        });
      },
      ...(onNetwork && {
        async built(surface, startM) {
          const { from, run } = onNetwork;
          return built = await openBuiltWorld(surface, startM, {
            run, index: from.index, unit: train, coupledUnits: cfg.coupledUnits ?? 1, sleeperSpacingM: cfg.sleeperSpacingM, day,
            learnt(scenery) {
              credits = builtCredits(from.index, scenery);
              short.push("Assumed in the built world: the sky, and the look of everything beside the line. Its signals stand dark, and no other train runs.");
              notes.push(
                "The built world is the same railway without the film: real track, land and buildings, from map and survey data.",
                `Assumed: the clouds, chosen by the date and not the day's weather, the look of everything beside the line, and the light of ${dayName(day, true)}, when the film was published.`,
                "On this Route the signals and the other trains are only in the film. In the built world the signals stand dark, and no other train runs.",
                ...(scenery ? [] : [BARE]),
              );
            },
          });
        },
        tellTime(view, clockS, posM) {
          if (view !== built) return;
          const { lat, lon } = meta.stations.reduce((a, b) => (Math.abs(b.km * 1000 - posM) < Math.abs(a.km * 1000 - posM) ? b : a));
          view.at(new Date(midnight + clockS * 1000), lat!, lon!);
        },
      }),
    }],
  };
}
