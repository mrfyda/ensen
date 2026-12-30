// EARTH — the geometry of the menu's map: a globe in kilometres, y to the north pole, with
// the land raised on it, and a camera that looks at a place. Pure arithmetic.

import { mix, RAD } from "../route/camera-views.ts";
import { sunAt } from "../route/sun.ts";

export const R = 6371;
/** The land stands so much higher than it is, or none of it would be seen from so far. */
const RAISED = 1.9;
export type Vec = [x: number, y: number, z: number];
export interface Place { lat: number; lon: number }
/** The camera: the place it looks at, how far off it is (km), how far down from straight above it is tilted and which way it is turned (degrees). */
export interface Aim extends Place { range: number; tilt: number; turn: number }

/** Straight up at a place; and the ways east and north there. */
export const upAt = (lat: number, lon: number): Vec => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.sin(lat * RAD), -Math.cos(lat * RAD) * Math.sin(lon * RAD)];
export const eastAt = (lon: number): Vec => [-Math.sin(lon * RAD), 0, -Math.cos(lon * RAD)];
export const northAt = (lat: number, lon: number): Vec => [-Math.sin(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD), Math.sin(lat * RAD) * Math.sin(lon * RAD)];

export const sum = (...parts: [Vec, number][]): Vec => [0, 1, 2].map((i) => parts.reduce((v, [p, k]) => v + p[i] * k, 0)) as Vec;

/** A moment of the same day when it is this hour by the sun at a place so far east (ms). */
export const hourAt = (ms: number, lon: number, hour: number) => Math.floor(ms / DAY_MS) * DAY_MS + (hour - lon / 15) * (DAY_MS / 24);
const DAY_MS = 86_400_000;

/** Which way the sun is from everywhere on earth: it is far. */
export function sunFrom(ms: number): Vec {
  const { height, bearing } = sunAt(new Date(ms), 0, 0), flat = Math.cos(height * RAD);
  return sum([upAt(0, 0), Math.sin(height * RAD)], [eastAt(0), flat * Math.sin(bearing * RAD)], [northAt(0, 0), flat * Math.cos(bearing * RAD)]);
}

/** The heights of a piece of country (km), row by row from its north-west corner. `box`: its west, south, east and north. */
export interface Heights { box: number[]; z: Float32Array; w: number; h: number }

export function heightAt({ box: [west, south, east, north], z, w, h }: Heights, lat: number, lon: number): number {
  const within = (v: number, most: number) => Math.max(0, Math.min(most - 1.001, v * most - 0.5));
  const x = within((lon - west) / (east - west), w), y = within((north - lat) / (north - south), h), i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * w + i;
  return (z[k] * (1 - u) + z[k + 1] * u) * (1 - v) + (z[k + w] * (1 - u) + z[k + w + 1] * u) * v;
}

/** How high the ground of a place is drawn (km). */
export const raisedAt = (land: Heights | null, lat: number, lon: number) => (land ? heightAt(land, lat, lon) * RAISED : 0);
/** A place on the ground, `lift` km over it. */
export function onGround(land: Heights | null, lat: number, lon: number, lift = 0): Vec {
  return sum([upAt(lat, lon), R + raisedAt(land, lat, lon) + lift]);
}

export interface Line { lon: ArrayLike<number>; lat: ArrayLike<number> }
const KM_LON = 85, KM_LAT = 111;
/** Lines laid on the ground in straight pieces of at most `stepKm`, both ends of each, about a point. */
export function laid(lines: Line[], land: Heights, about: Vec, stepKm: number, lift: number): Float32Array {
  const out: number[] = [];
  for (const { lon, lat } of lines) {
    let last: Vec | null = null;
    for (let i = 0; i < lon.length; i++) {
      const from = Math.max(0, i - 1), n = Math.max(1, Math.ceil(Math.hypot((lon[i] - lon[from]) * KM_LON, (lat[i] - lat[from]) * KM_LAT) / stepKm));
      for (let k = i ? 1 : n; k <= n; k++) {
        const p = sum([onGround(land, lat[from] + (k / n) * (lat[i] - lat[from]), lon[from] + (k / n) * (lon[i] - lon[from]), lift), 1], [about, -1]);
        if (last) out.push(...last, ...p);
        last = p;
      }
    }
  }
  return Float32Array.from(out);
}

/** The camera's angle from the foot of the picture to its top (degrees). */
export const FOV = 32;
/** From where so many places fill the picture as far as `room` allows, in shares of its height and width. */
export function framing(places: Place[], aspect: number, [wide, high]: [number, number], nearest: number): Pick<Aim, "lat" | "lon" | "range"> {
  const span = (v: number[]) => [Math.min(...v), Math.max(...v)], [south, north] = span(places.map((p) => p.lat)), [west, east] = span(places.map((p) => p.lon));
  const lat = (south + north) / 2, tall = (north - south) * KM_LAT, broad = (east - west) * KM_LAT * Math.cos(lat * RAD), one = 2 * Math.tan((FOV / 2) * RAD);
  return { lat, lon: (west + east) / 2, range: Math.max(nearest, tall / one / high, broad / one / aspect / wide) };
}

/** The whole earth, turned to a place, as large as the share of the picture that is free lets it be. */
export function whole({ lat, lon }: Place, aspect: number, [wide, high]: [number, number]): Aim {
  const half = Math.atan(Math.tan((FOV / 2) * RAD) * Math.min(high, wide * aspect));
  return { lat: lat * TOWARDS, lon, range: R / Math.sin(half) - R, tilt: 0, turn: 0 };
}
/** A place is held so far up from the middle of the earth that its pole is not lost. */
const TOWARDS = 0.7;

export const inBox = ([west, south, east, north]: number[], { lat, lon }: Place) => lon >= west && lon <= east && lat >= south && lat <= north;

/** On the way from one aim to another, `f` from 0 to 1: up first and down again where it is far. `gone`: how far the place has come by then. */
export function flown(a: Aim, b: Aim, f: number, gone = f): Aim {
  const short = (p: number, q: number, f: number) => p + ((((q - p) % 360) + 540) % 360 - 180) * f;
  const [p, q] = [upAt(a.lat, a.lon), upAt(b.lat, b.lon)], km = Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])) * R, over = Math.max(0, Math.log((km * 1.3) / Math.max(a.range, b.range)));
  return { lat: mix(a.lat, b.lat, gone), lon: short(a.lon, b.lon, gone), tilt: mix(a.tilt, b.tilt, f), turn: short(a.turn, b.turn, f), range: a.range * (b.range / a.range) ** f * Math.exp(over * Math.sin(Math.PI * f)) };
}
/** How far the place has to have come for the picture to grow about one point of itself: else what is come near to leaves the picture on the way. */
export function grown(a: Aim, b: Aim, f: number): number {
  const by = b.range / a.range;
  return Math.abs(by - 1) < 0.02 ? f : (by ** f - 1) / (by - 1);
}
