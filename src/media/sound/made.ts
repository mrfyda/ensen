// Single sounds, each worked out from what makes it: blows, air, squeals, pumps, trumpets.
//
// ASSUMED, but for what is marked MEASURED: how a wheel, a rail and a bogie ring, and all of the air.

import { TAU, between, dice, peaked, scaled, soft } from "./parts.ts";

/** What a blow sets ringing: [Hz, how much, seconds to die to a third]. */
type Modes = [number, number, number][];

function ring(rate: number, longS: number, modes: Modes, thump: Modes[number], crunch: Modes[number], blowS: number, r: () => number): Float32Array {
  const n = Math.round(longS * rate), out = new Float32Array(n), own = modes.map(([hz, g, s]) => [hz * (0.955 + 0.09 * r()), g * (0.6 + 0.8 * r()), s * (0.8 + 0.4 * r()), r() * TAU]);
  let low = 0, high = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, on = 1 - Math.exp(-t / blowS);
    let v = thump[1] * Math.exp(-t / thump[2]) * Math.sin(TAU * thump[0] * t * (1 + 0.25 * Math.exp(-t / 0.02)));
    for (const [hz, g, s, ph] of own) v += on * g * Math.exp(-t / s) * Math.sin(TAU * hz * t + ph);
    const w = r() * 2 - 1;
    low += (w - low) * Math.min(1, TAU * crunch[0] / rate); high += (low - high) * Math.min(1, TAU * crunch[0] * 0.2 / rate);
    out[i] = v + on * (low - high) * crunch[1] * 3 * Math.exp(-t / crunch[2]);
  }
  return soft(out, rate, 0.0006, 0.05);
}

export interface Strikes { joint: Float32Array[]; frog: Float32Array[]; jointCab: Float32Array[]; frogCab: Float32Array[] }
/** An axle over a gap in the rail, or over the frog of a switch: eight of each, so that no two in a row are the same. */
export function strikes(rate: number): Strikes {
  const r = dice(44), some = (make: () => Float32Array, peak: number) => Array.from({ length: 8 }, () => peaked(make(), peak));
  // Outside: the bogie frame, the wheel's own notes, and the rail, which is held fast and dies at once.
  const frame: Modes = [[172, 0.55, 0.045], [265, 0.6, 0.038], [412, 0.55, 0.030], [585, 0.5, 0.022], [905, 0.5, 0.018], [1080, 0.55, 0.012], [1720, 0.34, 0.016], [2650, 0.22, 0.018], [3780, 0.12, 0.014]];
  // In the cab: MEASURED on six such blows in a 3500, most of it between 100 and 400 Hz, gone in 20 to 60 ms.
  const floor: Modes = [[88, 0.7, 0.050], [128, 0.9, 0.048], [176, 1.0, 0.045], [243, 0.8, 0.036], [330, 0.55, 0.028], [470, 0.26, 0.020], [760, 0.1, 0.012]];
  return {
    joint: some(() => ring(rate, 0.3, frame, [66, 0.75, 0.032], [2400, 0.55, 0.012], 0.0005, r), 0.5),
    frog: some(() => ring(rate, 0.36, frame.map(([hz, g, s]) => [hz * 0.93, g * 1.15, s * 1.25]), [58, 1.0, 0.04], [3000, 0.8, 0.016], 0.0004, r), 0.6),
    jointCab: some(() => ring(rate, 0.32, floor, [58, 0.7, 0.04], [700, 0.35, 0.014], 0.0016, r), 0.5),
    frogCab: some(() => ring(rate, 0.38, floor.map(([hz, g, s]) => [hz * 0.95, g, s * 1.2]), [52, 0.95, 0.05], [900, 0.5, 0.02], 0.0012, r), 0.6),
  };
}

/** Air let out: a hiss that falls as the pressure does. */
export function hiss(rate: number, longS: number, hz: number, q: number, fall: number, startS: number, seed: number, thud = 0): Float32Array {
  const n = Math.round(longS * rate), out = new Float32Array(n), r = dice(seed);
  let a = 0, b = 0, pink = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, p = Math.exp(-t / (longS * fall)), w = r() * 2 - 1, f = Math.tan(Math.PI * Math.min(0.4, hz * (0.45 + 0.55 * p) / rate)), k = 1 / q;
    const v3 = w - b, c = 1 / (1 + f * (f + k)), v1 = c * (a + f * v3), v2 = b + f * v1;
    a = 2 * v1 - a; b = 2 * v2 - b;
    pink += (w - pink) * 0.05;
    const on = 1 - Math.exp(-t / startS);
    // It never comes out quite evenly.
    out[i] = on * p * (v1 * k + pink * 0.6) * (1 + 0.12 * Math.sin(TAU * 23 * t + 3 * Math.sin(9 * t))) + thud * Math.exp(-t / 0.018) * Math.sin(TAU * 118 * t);
  }
  return scaled(soft(out, rate, 0.002, 0.2), 0.1);
}

function squeal(rate: number, tones: [number, number][], seed: number): Float32Array {
  const longS = 4.5, n = Math.round(longS * rate), out = new Float32Array(n), r = dice(seed), ph = tones.map(() => r() * TAU);
  let wob = 0, wobTo = 0, amp = 0, ampTo = 0, air = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    if (i % 900 === 0) { wobTo = (r() * 2 - 1) * 0.0035; ampTo = 0.55 + 0.45 * r(); }
    wob += (wobTo - wob) * 0.0008; amp += (ampTo - amp) * 0.0012;
    const drift = 1 - 0.018 * (t / longS), up = Math.min(1, t / 0.9) ** 1.5;
    air += ((r() * 2 - 1) - air) * 0.25;
    let v = 0;
    for (let k = 0; k < tones.length; k++) { ph[k] += TAU * tones[k][0] * drift * (1 + wob) / rate * (1 + air * 0.004); v += tones[k][1] * Math.sin(ph[k]); }
    out[i] = v * up * amp;
  }
  return scaled(soft(out, rate, 0.05, 0.3), 0.1);
}
export const squeals = (rate: number, blocks: boolean): Float32Array[] => (blocks
  ? [squeal(rate, [[1840, 1], [3685, 0.5], [2790, 0.35], [5530, 0.14]], 71), squeal(rate, [[2310, 1], [4625, 0.4], [3420, 0.3]], 72), squeal(rate, [[1420, 0.8], [2950, 0.7], [4300, 0.3]], 73)]
  : [squeal(rate, [[3140, 1], [6290, 0.2], [4410, 0.25]], 71), squeal(rate, [[2620, 1], [5240, 0.25]], 72)]);
/** Of flanges in a tight switch. MEASURED on a 3500 in the throat of Campolide at 30 km/h: 2850 Hz for 0.6 s. */
export const flange = (rate: number): Float32Array => soft(squeal(rate, [[2850, 1], [5700, 0.15]], 74).slice(Math.round(0.8 * rate), Math.round(1.5 * rate)), rate, 0.12, 0.25);

/** The last jerk: the shoe sticks and lets go a few times, and the frame gives a knock. */
export function lurch(rate: number): Float32Array {
  const n = Math.round(0.55 * rate), out = new Float32Array(n), r = dice(5);
  let low = 0;
  for (const [at, g] of [[0.0, 0.5], [0.05, 0.42], [0.112, 0.35], [0.19, 0.24], [0.29, 0.12]]) for (let i = Math.round(at * rate); i < n; i++) { const t = i / rate - at; out[i] += g * (Math.exp(-t / 0.03) * Math.sin(TAU * 96 * t) + 0.5 * Math.exp(-t / 0.02) * Math.sin(TAU * 231 * t) + 0.22 * Math.exp(-t / 0.008) * Math.sin(TAU * 640 * t)); }
  for (let i = 0; i < n; i++) { low += ((r() * 2 - 1) - low) * 0.08; out[i] += low * 0.25 * Math.exp(-i / rate / 0.12); }
  return peaked(soft(out, rate, 0.002, 0.1), 0.5);
}

const RUNS_S = 26;
/** An air compressor on its motor, which lets go of what is left in the pipe at the end. */
export function compressor(rate: number, kind: "piston" | "screw", turnsHz: number, humTurns: number): Float32Array {
  const n = Math.round(RUNS_S * rate), out = new Float32Array(n), r = dice(6);
  let ph = 0, low = 0, mid = 0, hum = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, up = Math.min(1, t / 0.7), hz = turnsHz * up ** 0.6 * (1 - 0.03 * t / RUNS_S);
    ph += hz / rate; hum += hz * humTurns / rate;
    const turn = ph % 1, second = (ph * 2) % 1, w = r() * 2 - 1, press = 0.8 + 0.2 * t / RUNS_S;
    low += (w - low) * 0.09; mid += (w - mid) * 0.35;
    if (kind === "piston") {
      // It labours a little more as the pressure rises.
      const knock = Math.exp(-turn / 0.10) * Math.sin(TAU * turn * 5.5) + 0.55 * Math.exp(-second / 0.12) * Math.sin(TAU * second * 4.1);
      out[i] = up * (0.6 * knock + (0.25 + 0.9 * Math.exp(-second / 0.18)) * (low * 0.9 + (mid - low) * 0.22) + 0.11 * Math.sin(TAU * hum) + 0.06 * Math.sin(TAU * 2 * hum + 1)) * press;
    } else {
      // Two rotors in mesh, `humTurns` lobes a turn: a whine with the breath of the intake over it, and no knock.
      const whine = 0.30 * Math.sin(TAU * hum) + 0.17 * Math.sin(TAU * 2 * hum + 1) + 0.08 * Math.sin(TAU * 3 * hum + 2);
      out[i] = up * (whine + 0.10 * Math.sin(TAU * ph) + low * 0.9 + (mid - low) * 0.30) * press;
    }
  }
  const all = scaled(soft(out, rate, 0.02, 0.02), 0.1), end = hiss(rate, 0.8, 2600, 0.8, 0.22, 0.004, 8), both = new Float32Array(all.length + end.length);
  both.set(all); both.set(end, all.length);
  return both;
}

/** dB at each pitch of an engine that idles, and of one that pulls: thirds of an octave MEASURED on recordings of a Dr16, a pair of NS 2400 and a 2TE116. */
const IDLES = between([[45, -13], [63, -11], [90, -10], [125, -6], [160, -7], [250, -9], [400, -11], [630, -16], [1000, -20], [1600, -24], [3200, -38], [6000, -48]]), PULLS = between([[45, -21], [63, -16], [90, -14], [125, -11], [160, -9], [250, -10], [400, -9], [500, -7], [800, -9], [1250, -11], [1600, -15], [2500, -21], [4500, -28]]);
/** Of each cylinder's bang, so that it does not repeat itself. */
export const TAKES = 3;

/**
 * What comes out of the chimney at one bang: a blow with every pitch in it that pipes, silencer and
 * bonnet let through, each dying in its own time. The lower a pitch, the more alike it is from bang
 * to bang. A smaller engine is `higher` in everything.
 */
function bang(rate: number, hard: boolean, own: number, higher: number, r: () => number, alike: () => number): Float32Array {
  const n = Math.round(0.12 * rate), out = new Float32Array(n), late = r() * 0.003, level = hard ? PULLS : IDLES, MODES = 27, front = hard ? 0.0007 : 0.0014;
  for (let k = 0; k < MODES; k++) {
    const at = 45 * 2 ** (k / 4.1), hz = at * higher, wild = Math.min(1, 0.12 + k / MODES * 1.1), g = 10 ** (level(at) / 20) * (0.7 + 0.6 * r()) * own, ph = TAU * (alike() + wild * (r() - 0.5)), s = 0.021 * (200 / hz) ** 0.42, f = hz * (1 + 0.03 * wild * (r() - 0.5));
    for (let i = Math.round(late * rate); i < n; i++) { const t = i / rate - late; out[i] += g * (1 - Math.exp(-t / front)) * Math.exp(-t / s) * Math.sin(TAU * f * t + ph); }
  }
  for (let i = n - 400; i < n; i++) out[i] *= (n - i) / 400;
  return out;
}

export interface Bang { soft: Float32Array; hard: Float32Array }
/** Of every cylinder in turn, TAKES times over: idling, and pulling. */
export function bangs(rate: number, cylinders: number, higher: number): Bang[] {
  const order = dice(61), strong = Array.from({ length: cylinders }, () => 0.78 + 0.44 * order());
  return Array.from({ length: TAKES * cylinders }, (_, i) => ({ soft: bang(rate, false, strong[i % cylinders], higher, order, dice(17)), hard: bang(rate, true, strong[i % cylinders], higher, order, dice(18)) }));
}

export interface HornSound { of: Float32Array; /** Seconds that go round while it is held. */ from: number; to: number }
/** Trumpets blown by air, all at once or, where they are sounded so, one after the other. */
export function horn(rate: number, notes: number[], inTurn = false): HornSound {
  const longS = 3, n = Math.round(longS * rate), out = new Float32Array(n), r = dice(12);
  let w = 0;
  for (const [j, hz] of notes.entries()) {
    const ph = Array.from({ length: 16 }, () => r() * TAU), own = 1 + (j ? 0.0012 : -0.0008);
    for (let i = 0; i < n; i++) {
      const t = i / rate - j * (inTurn ? 0.45 : 0.018), over = inTurn && j < notes.length - 1 ? t - 0.45 : -1;
      if (t < 0 || over > 0.12) continue;
      // The reed starts flat and dull, and is up to its note in a tenth of a second.
      const up = (1 - Math.exp(-t / 0.045)) * (over > 0 ? 1 - over / 0.12 : 1), f = hz * own * (1 - 0.055 * Math.exp(-t / 0.05)) * (1 + 0.0011 * Math.sin(TAU * 5.3 * t + j));
      let v = 0;
      for (let k = 1; k <= 16 && f * k < 9000; k++) {
        ph[k - 1] += TAU * f * k / rate;
        const mouth = 1 + 1.6 * Math.exp(-((Math.log2(f * k / 1250) / 0.55) ** 2)) + 0.7 * Math.exp(-((Math.log2(f * k / 2700) / 0.4) ** 2));
        v += Math.sin(ph[k - 1]) * k ** -1.05 * mouth * up ** (0.6 + k * 0.22);
      }
      if (!j) w += ((r() * 2 - 1) - w) * 0.35;
      out[i] += v * 0.5 + (j ? 0 : w * 0.22 * up);
    }
  }
  return { of: scaled(out, 0.1), from: 0.9, to: 2.9 };
}

/** Notes of an instrument that is not of the train: [Hz, second it begins, seconds long, how loud]. */
export function tune(rate: number, notes: [number, number, number, number?][]): Float32Array {
  const out = new Float32Array(Math.round((Math.max(...notes.map(([, at, long]) => at + long)) + 0.02) * rate));
  for (const [hz, at, long, g = 1] of notes) for (let i = Math.round(at * rate); i < out.length; i++) {
    const t = i / rate - at;
    if (t < long) out[i] += 0.3 * g * Math.sin(TAU * hz * t) * Math.min(1, t / 0.008, (long - t) / 0.02);
  }
  return out;
}

/** Of ATS-SW, a bell and a chime at once (docs/signalling-japan.md). ASSUMED: how each sounds, and that they ring for three seconds. */
export function bellAndChime(rate: number): Float32Array {
  const out = new Float32Array(3 * rate);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, struck = t % 0.05, rung = t % 1.2, low = rung >= 0.5;
    out[i] = Math.min(1, (3 - t) / 0.05) * (Math.exp(-struck * 30) * (0.16 * Math.sin(TAU * 2150 * t) + 0.09 * Math.sin(TAU * 3470 * t))
      + 0.24 * Math.exp(-(low ? rung - 0.5 : rung) * 4) * Math.sin(TAU * (low ? 523 : 659) * t));
  }
  return out;
}

/** Of the device that watches the Driver. ASSUMED: hoarse, twice, and most of it from 1 to 2 kHz; UIC 641 only asks for a buzzer, horn or bell. */
export const buzzer = (rate: number): Float32Array => peaked(tune(rate, [0, 0.5].flatMap((at) =>
  Array.from({ length: 24 }, (_, k): [number, number, number, number] => [155 * (k + 1), at, 0.38, 1 / (1 + (Math.abs(k - 9) / 4) ** 2)]))), 0.6);
