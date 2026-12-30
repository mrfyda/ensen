// RIDES — the filmed Routes, as the menu tells of them.

import { loadLines } from "../content/lines-catalogue.ts";
import { comingOf, loadRouteCard, routeDir } from "../content/route-package.ts";
import { loadTrain } from "../content/trains.ts";

import type { RouteCard } from "../content/route-package.ts";
import type { Coming } from "../route/way-in.ts";
import type { Place } from "./earth.ts";

export interface Ride {
  id: string;
  from: string;
  to: string;
  country: string;
  /** The names of its lines. */
  line: string;
  km: number;
  minutes: number;
  /** How often it stops on the way. */
  stops: number;
  /** The hour, the season and the weather it was filmed in. */
  light: string;
  unit: string;
  /** Who filmed it, and where it can be seen as it is. */
  by: string;
  url: string;
  stations: (Place & { name: string; end: boolean })[];
  /** The middle of its way. */
  at: Place;
  recording: string;
  coming: Coming;
  /** Whether the film itself is in this copy of the game, once that is known. */
  film?: boolean;
}

export function rideOf({ id, route, meta }: RouteCard, unit: string): Ride {
  const { railway, service, play, conditions, source } = meta, called = meta.stations.filter((s) => s.stop).length;
  const placed = meta.stations.flatMap(({ name, lat, lon }) => (lat == null || lon == null ? [] : [{ name, lat, lon }])), { lat, lon } = placed[placed.length >> 1];
  return {
    id, from: service.from, to: service.to, country: railway.country.replace(" → ", " – "), line: (railway.lines ?? []).join(", "),
    km: play.distanceKm, minutes: Math.round(play.durationS / 60), stops: Math.max(0, called - 2),
    light: [conditions?.timeOfDay, conditions?.weather?.toLowerCase()].filter(Boolean).join(", "), unit, by: source.channel, url: source.url,
    stations: placed.map((s, i) => ({ ...s, end: i === 0 || i === placed.length - 1 })), at: { lat, lon }, recording: route.video ?? `${routeDir(id)}/recording.mp4`, coming: comingOf(meta, unit),
  };
}

let loading: Promise<Ride[]> | null = null;
export const loadRides = (): Promise<Ride[]> => (loading ??= load().catch((err: unknown) => { loading = null; throw err; }));
async function load(): Promise<Ride[]> {
  const ids = (await loadLines()).flatMap((line) => line.services);
  return Promise.all(ids.map(async (id) => { const card = await loadRouteCard(id); return rideOf(card, (await loadTrain(card.route.unit)).name); }));
}

/** Asks whether its film is there. */
export async function lookForFilm(ride: Ride): Promise<void> {
  try {
    const answer = await fetch(ride.recording, { method: "HEAD" });
    // Vite answers for a missing file with index.html and a 200.
    ride.film = answer.ok && !answer.headers.get("content-type")?.startsWith("text/html");
  } catch { ride.film = undefined; }
}
