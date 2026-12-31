// WAYS — the track that a train of the timetable runs over, from its calls: the paths over
// the network (network/paths.json) and the shape of their track (assets/map/track.json).

import type { NetworkPaths } from "../../schemas/types.js";
import type { Line, Place } from "./earth.ts";

/** A section's points: degrees east and north in 1e-5, and metres along it, each but the first as a step. */
export type Track = Record<string, [lon: number[], lat: number[], m: number[]]>;
/** One way from its first section to its last. `at`: how far along it (m) each call is. */
export interface Way { lon: number[]; lat: number[]; m: number[]; at: number[] }

export const unstepped = (steps: number[], unit: number) => { let v = 0; return steps.map((d) => (v += d) * unit); };

export class Ways {
  private readonly paths: Map<string, NetworkPaths["paths"][number]>;
  private readonly made = new Map<string, Way>();
  private readonly track: Track;
  constructor({ paths }: Pick<NetworkPaths, "paths">, track: Track) {
    this.track = track;
    // Where a train changes ends, the call is the last of one run and the first of the next.
    this.paths = new Map(paths.map((p) => [p.runs.flatMap((r, i) => r.calls.slice(i && 1)).map((c) => c.stop).join(), p]));
  }

  section(id: string): Line & { m: number[] } {
    const [lon, lat, m] = this.track[id];
    return { lon: unstepped(lon, 1e-5), lat: unstepped(lat, 1e-5), m: unstepped(m, 1) };
  }
  /** All there is, section by section. */
  all(): Line[] { return Object.keys(this.track).map((id) => this.section(id)); }

  /** The way of a train that calls at these stations, or null where the network has none. */
  of(stations: string[]): Way | null {
    const key = stations.join(), path = this.paths.get(key);
    if (!path) return null;
    let way = this.made.get(key);
    if (way) return way;
    way = { lon: [], lat: [], m: [], at: [] };
    let done = 0;
    for (const [r, { sections, calls }] of path.runs.entries()) {
      const begin = done;
      for (const id of sections) {
        const { lon, lat, m } = this.section(String(Math.abs(id))), n = m.length, whole = m[n - 1];
        for (let i = way.m.length ? 1 : 0; i < n; i++) {
          const k = id > 0 ? i : n - 1 - i;
          way.lon.push(lon[k]); way.lat.push(lat[k]); way.m.push(done + (id > 0 ? m[k] : whole - m[k]));
        }
        done += whole;
      }
      calls.forEach((c, i) => { if (!r || i) way!.at.push(begin + (c.platform ? (c.platform[0] + c.platform[1]) / 2 : c.at)); });
    }
    this.made.set(key, way);
    return way;
  }
}

/** The part of a way from one metre of it on. */
export function from(way: Way, at: number): Line {
  const { lon, lat, m } = way, begins = placeOn(way, at), after = m.filter((v) => v <= at).length;
  return { lon: [begins.lon, ...lon.slice(after)], lat: [begins.lat, ...lat.slice(after)] };
}

/** Where one is on a way so many metres along it. */
export function placeOn({ lon, lat, m }: Way, at: number): Place {
  let a = 0, b = m.length - 1;
  while (b - a > 1) { const mid = (a + b) >> 1; if (m[mid] <= at) a = mid; else b = mid; }
  const f = Math.max(0, Math.min(1, (at - m[a]) / (m[b] - m[a] || 1)));
  return { lon: lon[a] + (lon[b] - lon[a]) * f, lat: lat[a] + (lat[b] - lat[a]) * f };
}
