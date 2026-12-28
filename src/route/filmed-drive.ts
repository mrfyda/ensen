// route.html?route=<id>: a filmed Route, driven over its own Recording.

import { createEngineCoordinate } from "../engine/engine-coordinate.ts";
import { VideoSource } from "../media/webcodec-source.ts";
import { loadRoutePackage, loadRouteTrack, routeDir } from "../content/route-package.ts";
import { loadTrain } from "../content/trains.ts";

import type { Drive } from "./drive.ts";
import type { RouteWorld } from "./route-world.ts";

export async function openFilmed(params: URLSearchParams): Promise<Drive> {
  const { id, cfg, meta } = await loadRoutePackage(params.get("route"));
  // Authentic pairing (ADR-0008): the Route declares its real unit and that is what you
  // drive. ?train=<id> remains as a dev/debug override only.
  const train = await loadTrain(params.get("train") || cfg.unit);
  const coord = createEngineCoordinate(cfg);                 // shared with the test suite, so that it drives the same arithmetic
  let world: RouteWorld | null = null, credit = "";

  return {
    title: `${meta.service.name} — ${meta.service.from} → ${meta.service.to}`,
    train,
    film: { coord, source: new VideoSource({ url: cfg.video, frameCount: cfg.frameCount }), frames: cfg.frameCount },
    traffic: null,
    back: { href: "index.html#routes", label: "Back to services" },
    notes: [],
    credits: () => (credit ? [credit] : []),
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
        credit = track ? `track plan ${track.source.data} · ${track.source.heights}` : "";
        return createOutsideView({
          surface, startM, model, coupledUnits: cfg.coupledUnits ?? 1,
          world: (trainM, contactWireM) => (world = createRouteWorld({
            track: track ?? straightTrack(coord.totalM), gaugeM: gaugeMm / 1000, sleeperSpacingM: cfg.sleeperSpacingM, trainM, contactWireM, volts: Number(/^(\d+) V/.exec(supply ?? "")?.[1] ?? 0),
          })),
          light: (stage, { horizon }) => createRouteLight(stage, horizon),
        });
      },
    }],
  };
}
