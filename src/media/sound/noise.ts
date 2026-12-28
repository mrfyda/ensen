// Noise of any colour, and the colours of a wheel on a rail.
//
// ASSUMED: how rough rail and wheels are (the limit curve of ISO 3095, and more for wheels that
// cast-iron blocks have worked), and how sleepers, rail and wheel answer.

import { TAU, between, dice, scaled } from "./parts.ts";

/** The middles of the thirds of an octave that a profile gives its cab in (Hz). */
export const THIRDS = [40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000];
/** dB in each of those thirds, made into dB in each Hz. */
export const thirds = (levels: number[]) => between(levels.map((l, i) => [THIRDS[i], l - 10 * Math.log10(THIRDS[i] * 0.2316)]));

const turns = new Map<number, [Float64Array, Float64Array]>();
/** In place, for a power of two. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  let t = turns.get(n);
  if (!t) turns.set(n, t = [Float64Array.from({ length: n / 2 }, (_, k) => Math.cos(TAU * k / n)), Float64Array.from({ length: n / 2 }, (_, k) => Math.sin(TAU * k / n))]);
  const [cos, sin] = t;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let v = re[i]; re[i] = re[j]; re[j] = v; v = im[i]; im[i] = im[j]; im[j] = v; }
  }
  for (let half = 1, by = n / 2; half < n; half *= 2, by /= 2) for (let i = 0; i < n; i += 2 * half) for (let k = 0, w = 0; k < half; k++, w += by) {
    const p = i + k, q = p + half, c = cos[w], s = sin[w], xr = re[q] * c - im[q] * s, xi = re[q] * s + im[q] * c;
    re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
  }
}

/** Noise with a given level (dB in each Hz) at every pitch, that goes round without a seam, and steady tones (dB) in it. */
export function noise(rate: number, level: (hz: number) => number, seed: number, log2 = 18, tones: number[][] = []): Float32Array {
  const n = 1 << log2, re = new Float64Array(n), im = new Float64Array(n), r = dice(seed);
  for (let k = 1; k < n / 2; k++) {
    const hz = k * rate / n;
    if (hz < 18 || hz > 15000) continue;
    const a = 10 ** (level(hz) / 20) * Math.sqrt(-2 * Math.log(r() + 1e-12)), ph = TAU * r();
    re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph); re[n - k] = re[k]; im[n - k] = -im[k];
  }
  for (const [hz, lvl] of tones) { const k = Math.round(hz * n / rate), a = 10 ** (lvl / 20) * Math.sqrt(2 * n / rate), ph = TAU * r(); re[k] += a * Math.cos(ph); im[k] += a * Math.sin(ph); re[n - k] = re[k]; im[n - k] = -im[k]; }
  fft(re, im);
  return scaled(Float32Array.from(re), 0.1);
}

/** dB of roughness at a wavelength, less what the patch where the wheel touches is too long to feel. */
function rough(waveM: number, blocks: boolean): number {
  const k = TAU / waveM * 0.0055, worn = blocks ? 9 * Math.exp(-((Math.log2(waveM / 0.05) / 0.9) ** 2)) : 0;
  return 17 + 13.2 * Math.log10(waveM / 0.4) + worn - 10 * Math.log10(1 + Math.PI / 4 * k ** 3);
}
/** How well sleepers, rail and wheel, one above the other, make that into sound: so that 150 km/h has the colour MEASURED on a recording of one going by. */
const RADIATES = between([[31, 40], [63, 54], [125, 66], [250, 77], [400, 83], [630, 87], [1000, 91], [1600, 95.5], [2500, 98.5], [4000, 101], [6300, 102], [10000, 99]]);

/** A sound that goes round, at the speed it belongs to. */
export interface Loop { at: number; of: Float32Array }
const SPEEDS = [6, 14, 30, 60, 95, 140], FAST = 200;

/** Wheels on rails, heard from beside them. */
export const rollingOutside = (rate: number, blocks: boolean, topKmh: number): Loop[] =>
  speedsTo(topKmh).map((v, i) => ({ at: v, of: noise(rate, (hz) => rough(v / 3.6 / hz, blocks) + RADIATES(hz) - 5 * Math.log10(hz), 100 + i) }));
/** The same as it reaches the Driver: the colour MEASURED at one speed, moved by what the wheels do at another. */
export const rollingInside = (rate: number, blocks: boolean, topKmh: number, colour: (hz: number) => number, atKmh: number): Loop[] =>
  speedsTo(topKmh).map((v, i) => ({ at: v, of: noise(rate, (hz) => colour(hz) + 0.7 * (rough(v / 3.6 / hz, blocks) - rough(atKmh / 3.6 / hz, blocks)), 200 + i) }));
const speedsTo = (topKmh: number) => (topKmh > 160 ? [...SPEEDS, FAST] : SPEEDS);

/** How much of each loop there is at a speed. They are as loud as each other: how loud, is said apart. */
export function sharesAt(loops: Loop[], kmh: number, into: number[]): number[] {
  const v = Math.max(kmh, 1), last = loops.length - 1;
  into.length = loops.length; into.fill(0);
  if (v <= loops[0].at) { into[0] = 1; return into; }
  for (let i = 1; i <= last; i++) if (v <= loops[i].at) {
    const f = Math.log(v / loops[i - 1].at) / Math.log(loops[i].at / loops[i - 1].at) * Math.PI / 2;
    into[i - 1] = Math.cos(f); into[i] = Math.sin(f);
    return into;
  }
  into[last] = 1;
  return into;
}
