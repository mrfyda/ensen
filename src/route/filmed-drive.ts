// route.html?route=<id>: a filmed Route, driven over its own Recording.

import { createEngineCoordinate } from "../engine/engine-coordinate.ts";
import { VideoSource } from "../media/webcodec-source.ts";
import { filmMarks } from "../content/film-way.ts";
import { loadFilms, networkTrack } from "../content/network-files.ts";
import { loadRoutePackage, loadRouteTrack, routeDir } from "../content/route-package.ts";
import { filmedTrack } from "../content/timetabled-service.ts";
import { lisbonDate, lisbonTime } from "../content/timetable.ts";
import { loadTrain } from "../content/trains.ts";
import { dayName } from "../shell/board.ts";
import { BARE, builtCredits, openBuiltWorld } from "./built-world.ts";

import type { Drive } from "./drive.ts";
import type { OutsideView } from "./outside-view.ts";
import type { RouteWorld } from "./route-world.ts";

export async function openFilmed(params: URLSearchParams): Promise<Drive> {
  const { id, cfg, meta } = await loadRoutePackage(params.get("route"));
  // Authentic pairing (ADR-0008): the Route declares its real unit and that is what you
  // drive. ?train=<id> remains as a dev/debug override only.
  const train = await loadTrain(params.get("train") || cfg.unit);
  const coord = createEngineCoordinate(cfg);                 // shared with the test suite, so that it drives the same arithmetic
  const way = (await loadFilms()).find((f) => f.route === id), day = meta.source.uploaded ?? lisbonDate(new Date()), midnight = lisbonTime(day, "00:00").getTime();
  const notes: string[] = [];
  let world: RouteWorld | null = null, credits: string[] = [], built: OutsideView | null = null;

  return {
    title: `${meta.service.name} — ${meta.service.from} → ${meta.service.to}`,
    train,
    film: { coord, source: new VideoSource({ url: cfg.video, frameCount: cfg.frameCount }), frames: cfg.frameCount, frameAt: coord.frameAtPos },
    traffic: null,
    back: { href: "index.html#routes", label: "Back to services" },
    notes,
    credits: () => credits,
    prototype: import.meta.env.DEV && params.has("variant") ? { dir: routeDir(id), world: () => world! } : null,
    legs: [{
      runner: {
        // Where the Player books on and is brought to a stand (story 31): station NAMES, so the
        // URL says what it means. The runner refuses one it does not know, listing those it does.
        startAt: params.get("from") ?? undefined, endAt: params.get("to") ?? undefined,
        stations: meta.stations, anchor: meta.anchor, limits: meta.limits, service: meta.service,
        totalM: coord.totalM, unitMaxKmh: train.physics.maxSpeed, safety: train.safety, posAtSourceT: coord.posAtSourceT,
        lengthM: (train.spec.lengthM ?? 0) * (cfg.coupledUnits ?? 1), physics: train.physics,
      },
      totalM: coord.totalM,
      gradient: () => 0,                                     // the film was shot on real ones; the train drives as if on the level
      // The dwell ritual owns the departure chime, so the Route's authored ones stand down:
      // otherwise the platform would chime twice, once for the Driver's schedule and once for the Player's.
      sounds: { ...cfg, environment: { ...cfg.environment, triggers: (cfg.environment?.triggers ?? []).filter((t) => t.kind !== "departure_chime") } },
      heardAt: (posM) => coord.frameToSrcT(coord.frameAtPos(posM)),
      async outside(surface, startM) {
        const { gaugeMm, supply } = train.spec;
        if (!gaugeMm) throw new Error(`${train.name} declares no gauge to lay its track to`);
        const [{ createOutsideView }, { createRouteWorld }, { createRouteLight }, { straightTrack }, model, track] = await Promise.all([
          import("./outside-view.ts"), import("./route-world.ts"), import("./route-light.ts"), import("./alignment.ts"), train.model?.() ?? null, loadRouteTrack(id),
        ]);
        credits = track ? [`track plan ${track.source.data} · ${track.source.heights}`] : [];
        return createOutsideView({
          surface, startM, model, coupledUnits: cfg.coupledUnits ?? 1,
          world: (trainM, contactWireM) => (world = createRouteWorld({
            track: track ?? straightTrack(coord.totalM), gaugeM: gaugeMm / 1000, sleeperSpacingM: cfg.sleeperSpacingM, trainM, contactWireM, volts: Number(/^(\d+) V/.exec(supply ?? "")?.[1] ?? 0),
          })),
          light: (stage, { horizon }) => createRouteLight(stage, horizon),
        });
      },
      ...(way && {
        async built(surface, startM) {
          const from = await networkTrack(), run = await filmedTrack(from, way, filmMarks(way, coord));
          return built = await openBuiltWorld(surface, startM, {
            run, index: from.index, unit: train, coupledUnits: cfg.coupledUnits ?? 1, sleeperSpacingM: cfg.sleeperSpacingM,
            learnt(scenery) {
              credits = builtCredits(from.index, scenery);
              notes.push(
                "The built world is the same railway without the film: real track, land and buildings, from map and survey data.",
                `Assumed: a clear sky, the look of everything beside the line, and the light of ${dayName(day, true)}, when the film was published.`,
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
