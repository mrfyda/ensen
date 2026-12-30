// TUNE — what the menu's music plays, note by note: a slow piece over eight chords, whose
// left hand is written down and whose right hand is the railway. Every departure in the
// country is a note, the further north the higher; at three in the morning hardly one is.

import { addDays } from "./board.ts";
import { lisbonDate, trainsOn } from "../content/timetable.ts";

import type { Timetable } from "../../schemas/types.js";

/** A departure: when (ms), where, and how far its train goes in all (m). */
export interface Leaving { at: number; lat: number; lon: number; far: number }
/** A note for the piano: seconds after its beat, as MIDI counts them, how loud (0 to 1), from which side (-1 to 1) and how long it sounds (s). */
export interface Note { after: number; midi: number; loud: number; side: number; long: number }

/** Every departure of a stretch of time. */
export function leaving(timetable: Timetable, from: number, to: number): Leaving[] {
  const day = lisbonDate(new Date(from)), out: Leaving[] = [];
  for (const date of new Set([addDays(day, -1), day, lisbonDate(new Date(to))])) for (const { bus, calls } of trainsOn(timetable, date)) {
    if (bus || calls[0].dep!.getTime() > to) continue;
    for (const { dep, station: { lat, lon } } of calls) if (dep && dep.getTime() >= from && dep.getTime() < to) out.push({ at: dep.getTime(), lat, lon, far: calls.at(-1)!.m });
  }
  return strung(out);
}

/** CP's times are in half minutes, so that all that leave together would strike together: they are strung out over it, once from south to north and once back. */
const HALF_MINUTE = 30_000;
export function strung(all: Leaving[]): Leaving[] {
  return [...Map.groupBy(all, (l) => Math.floor(l.at / HALF_MINUTE))].flatMap(([k, together]) =>
    together.sort((a, b) => (k % 2 ? a.lat - b.lat : b.lat - a.lat)).map((l, i) => ({ ...l, at: HALF_MINUTE * (k + (i + 0.35 + 0.3 * chance(k * 31 + i)) / together.length) })),
  ).sort((a, b) => a.at - b.at);
}
/** The same for the same number, from 0 to 1. */
const chance = (n: number) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

/** The root of each chord, and the notes that are sweet over it, in semitones from it. */
const CHORDS: [root: number, over: number[]][] = [
  [38, [0, 4, 7, 11, 14, 16, 18]],      // D major 9, with its raised fourth far up
  [35, [0, 3, 7, 10, 14, 17]],          // B minor 11
  [43, [0, 4, 7, 11, 14, 18]],          // G major 9, raised eleventh
  [33, [0, 5, 7, 10, 14, 16]],          // A, waiting
  [42, [0, 3, 7, 10, 14, 17]],          // F sharp minor 11
  [35, [0, 3, 7, 10, 14]],              // B minor 9
  [40, [0, 3, 7, 10, 14, 17]],          // E minor 11
  [33, [0, 4, 7, 10, 14, 21]],          // A 9, thirteenth: home again
];
/** Seconds from one beat to the next, eighths at 63 crotchets a minute; so many to a bar, and to a chord. */
export const BEAT_S = 60 / 63 / 2;
const BAR = 8, HOLD = 3 * BAR;
/** The right hand's keys, and Portugal from south to north. */
const LOW = 58, HIGH = 89, FROM = { midi: 60, lat: 37 }, KEYS_A_DEGREE = 27 / 5.1, WEST = -8.2, FAR_M = 150_000, AT_ONCE = 2;

export interface Beat { keys: Note[]; /** Held under the whole chord, if this beat begins one. */ breath: number[]; breathS: number }

/** What sounds on the `n`th beat, with the trains that left since the one before. */
export function beat(n: number, left: Leaving[], before: number): Beat {
  const at = n % HOLD, bar = Math.floor(at / BAR), [root, over] = CHORDS[Math.floor(n / HOLD) % CHORDS.length], keys: Note[] = [];
  if (at === 0) keys.push({ after: 0, midi: root, loud: 0.21, side: -0.1, long: 6.5 });
  // A broken chord that breathes, and rests in every third bar.
  const broken = bar < 2 ? [null, null, 7, null, over[1] + 12, null, over[3], null][at % BAR] : null;
  if (broken != null) keys.push({ after: 0, midi: root + 12 + broken, loud: at % BAR === 4 ? 0.095 : 0.075, side: -0.18, long: 3 });
  const sweet = [...new Set([0, 12, 24, 36, 48].flatMap((up) => over.map((o) => root + o + up)))].filter((m) => m >= LOW && m <= HIGH).sort((a, b) => a - b);
  let last = before;
  for (const [i, { lat, lon, far }] of left.slice(-AT_ONCE).entries()) {
    const high = FROM.midi + (lat - FROM.lat) * KEYS_A_DEGREE;
    let midi = sweet.reduce((best, m) => (Math.abs(m - high) < Math.abs(best - high) ? m : best));
    if (midi === last) midi = sweet[Math.max(0, sweet.indexOf(midi) - 1)] === midi ? sweet[1] : sweet[sweet.indexOf(midi) - 1];
    last = midi;
    keys.push({ after: (i * BEAT_S) / 2, midi, loud: (far > FAR_M ? 0.15 : 0.1) * (0.8 + 0.4 * chance(n + i)), side: Math.max(-0.75, Math.min(0.75, (lon - WEST) * 0.62)), long: far > FAR_M ? 5 : 3.4 });
  }
  return { keys, breath: at === 0 ? over.slice(1, 4).map((o) => root + 12 + o) : [], breathS: HOLD * BEAT_S };
}
