// ─────────────────────────────────────────────────────────────────────────
//  ROUTE PACKAGE LOADER — content in, at runtime.
//
//  A Route is a DIRECTORY, not a module (ensen#9 D2). Its files are named by
//  convention and fetched at run time rather than bundled:
//
//      routes/<id>/route.yaml       authored  — frame metadata, unit, environment
//      routes/<id>/telemetry.json   generated — the measured speed series
//      routes/<id>/meta.json        authored  — stop table, anchor, limits
//      routes/<id>/recording.mp4              — the media (gitignored)
//
//  Why not import them? Two reasons, and the second is the real one. Bundling a
//  420 000-sample series into the app is silly; but content that arrives as
//  authored `.js` is arbitrary code execution, and the whole point of ADR-0004's
//  self-contained package is that adding a Route should one day not mean shipping
//  a new build. Data cannot execute.
//
//  Paths are derived from the id, so there is exactly one place a Route's own
//  name is written down — its directory.
// ─────────────────────────────────────────────────────────────────────────

import { parse as parseYaml } from "yaml";

import { formatClock, normaliseStations, parseClock } from "../engine/service-runner.ts";
import { assertContent, metaProblems, routeProblems, telemetryProblems, trackProblems } from "./content-invariants.ts";

import type { CoordinateInput } from "../engine/engine-coordinate.ts";
import type { Booked } from "../shell/stretch.ts";
import type { RouteConfig, RouteMeta, RouteTelemetry, RouteTrack } from "../../schemas/types.js";

/** The authored config with the measured series merged in — what the engine drives. */
export type EngineConfig = RouteConfig & CoordinateInput & { video: string };

export interface RouteCard {
  id: string;
  route: RouteConfig;
  meta: RouteMeta;
}

export interface RoutePackage extends RouteCard {
  cfg: EngineConfig;
  telemetry: RouteTelemetry;
}

/** What is said of a ride on the way to it, or of a stretch of it. */
export const comingOf = ({ service }: Pick<RouteMeta, "service">, unit: string, { from, to }: { from?: string; to?: string } = {}) => ({ title: `${from ?? service.from} – ${to ?? service.to}`, under: `${service.name}, on film, with a ${unit}` });

/** Where the train of a film calls, and when, as the drive has it. */
export function bookedOn({ stations, anchor }: Pick<RouteMeta, "stations" | "anchor">): Booked[] {
  const calls = normaliseStations(stations, () => 0).filter((s) => s.stops), began = parseClock(anchor.wallClock) - (anchor.sourceT ?? calls[0].dep ?? 0), clock = (s: number | null) => (s === null ? null : formatClock(s).slice(0, 5));
  return calls.map(({ name, km, ...at }) => { const [arrS, depS] = [at.arr, at.dep].map((s) => (s === null ? null : began + s)); return { name, m: km * 1000, arrS, depS, arr: clock(arrS), dep: clock(depS) }; });
}

const KNOWN_ROUTES = ["campolide-alverca", "alcantara-castanheira", "st-moritz-tirano", "minami-otari-itoigawa"];

export function routeDir(id: string): string {
  if (import.meta.env?.DEV && id.startsWith("line-")) return `prototype-lines/${encodeURIComponent(id)}`;   // PROTOTYPE - wipe me
  return `routes/${encodeURIComponent(id)}`;
}

async function fetchText(url: string, what: string): Promise<string> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`${what}: ${url} → HTTP ${resp.status}`);
  return resp.text();
}

// Load and assemble one Route package. Returns the engine's `cfg` — the authored
// config with the measured series merged in — plus the raw parts for anything
// that wants them.
// The shell's needs are lighter: it lists Routes, so it wants the authored
// config and meta but NOT the measured series — that is 105 000 samples on the
// Bernina, and a menu has no use for a single one of them.
export async function loadRouteCard(id: string): Promise<RouteCard> {
  const dir = routeDir(id);
  const [routeYaml, metaJson] = await Promise.all([
    fetchText(`${dir}/route.yaml`, "route config"),
    fetchText(`${dir}/meta.json`, "meta"),
  ]);
  const route = parseYaml(routeYaml);
  const meta = JSON.parse(metaJson);
  assertContent(`${dir}/route.yaml`, routeProblems(route, { id }));
  assertContent(`${dir}/meta.json`, metaProblems(meta, { id }));
  return { id, route, meta };
}

/** The real track plan, where the Route has one. Fetched only by the outside view. */
export async function loadRouteTrack(id: string): Promise<RouteTrack | null> {
  const url = `${routeDir(id)}/track.json`;
  const resp = await fetch(url);
  // Vite answers a missing file with index.html and a 200, not a 404.
  if (!resp.ok || !resp.headers.get("content-type")?.includes("json")) return null;
  const track: RouteTrack = await resp.json();
  assertContent(url, trackProblems(track));
  return track;
}

export async function loadRoutePackage(id: string | null): Promise<RoutePackage> {
  if (!id) {
    throw new Error(
      `no Route requested — open route.html?route=<id> (have: ${KNOWN_ROUTES.join(", ")})`,
    );
  }
  const dir = routeDir(id);

  const [routeYaml, telemetryJson, metaJson] = await Promise.all([
    fetchText(`${dir}/route.yaml`, "route config"),
    fetchText(`${dir}/telemetry.json`, "telemetry"),
    fetchText(`${dir}/meta.json`, "meta"),
  ]);

  const route = parseYaml(routeYaml);
  const telemetry = JSON.parse(telemetryJson);
  const meta = JSON.parse(metaJson);

  // Validate at LOAD time, not only in CI. Content is fetched now (D2), so a
  // contributed Route reaches the engine without passing through a build — and
  // the failures that matter here are silent ones: a series that runs backwards
  // still integrates, to a wrong distance. Fail loudly, naming the file.
  assertContent(`${dir}/route.yaml`, routeProblems(route, { id }));
  assertContent(`${dir}/telemetry.json`, telemetryProblems(telemetry));
  assertContent(`${dir}/meta.json`, metaProblems(meta, { id }));

  const cfg: EngineConfig = {
    ...route,
    keyframes: telemetry.keyframes,
    // By convention, overridable only while a Recording has not been moved into
    // its package yet.
    video: route.video ?? `${dir}/recording.mp4`,
  };

  return { id, cfg, route, telemetry, meta };
}
