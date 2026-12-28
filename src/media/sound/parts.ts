// The small parts the sounds are made of. Nothing here knows of a browser: it runs in the audio
// thread, and in Node for the tests and the measuring.

export const TAU = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
export const ease = (v: number, lo: number, hi: number) => { const f = clamp((v - lo) / (hi - lo), 0, 1); return f * f * (3 - 2 * f); };
export const db = (v: number) => 10 ** (v / 20);
/** Goes towards what it is told at most so fast. */
export const slew = (now: number, to: number, up: number, down: number, dt: number) => (to > now ? Math.min(to, now + up * dt) : Math.max(to, now - down * dt));
export const follow = (now: number, to: number, overS: number, dt: number) => to + (now - to) * Math.exp(-dt / overS);

/** Numbers that look random and are the same every time. */
export function dice(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const hash = (n: number, salt: number) => { let v = Math.imul(n ^ salt, 0x27d4eb2d); v ^= v >>> 15; v = Math.imul(v, 0x85ebca6b); v ^= v >>> 13; return ((v >>> 0) / 4294967296) * 2 - 1; };
/** A value for every place, smooth over about `overM`, between -1 and 1. */
export function wander(at: number, overM: number, salt: number): number {
  const x = at / overM, i = Math.floor(x), f = x - i;
  return lerp(hash(i, salt), hash(i + 1, salt), f * f * (3 - 2 * f));
}

/** Straight lines between points, over the logarithm of the pitch. */
export const between = (points: [number, number][]) => (hz: number): number => {
  if (hz <= points[0][0]) return points[0][1] - 14 * Math.log2(points[0][0] / hz);
  for (let i = 1; i < points.length; i++) if (hz <= points[i][0]) { const [a, x] = points[i - 1], [b, y] = points[i]; return x + (y - x) * Math.log(hz / a) / Math.log(b / a); }
  const [hzEnd, end] = points[points.length - 1];
  return end - 12 * Math.log2(hz / hzEnd);
};

/** Second-order filter whose pitch can move (Simper's state variable). */
export class Filter {
  private a = 0; private b = 0; private g = 0; private k = 1; private c = 1;
  low = 0; band = 0; high = 0;
  set(hz: number, q: number, rate: number): this {
    this.g = Math.tan(Math.PI * Math.min(hz, rate * 0.45) / rate);
    this.k = 1 / q;
    this.c = 1 / (1 + this.g * (this.g + this.k));
    return this;
  }
  run(x: number): this {
    const v3 = x - this.b, v1 = this.c * (this.a + this.g * v3), v2 = this.b + this.g * v1;
    this.a = 2 * v1 - this.a + 1e-20; this.b = 2 * v2 - this.b;
    this.band = v1 * this.k; this.low = v2; this.high = x - this.k * v1 - v2;
    return this;
  }
}

/** Reads a loop on and on, a little faster or slower, its loudness going from `was` to `gain`. Returns where it stopped. */
export function goRound(of: Float32Array, at: number, rate: number, gain: number, was: number, out: Float32Array, n: number): number {
  const m = of.length, step = (gain - was) / n;
  let g = was;
  for (let i = 0; i < n; i++, g += step) {
    const j = at | 0, f = at - j, a = of[j], b = of[j + 1 === m ? 0 : j + 1];
    out[i] += (a + (b - a) * f) * g;
    at += rate; if (at >= m) at -= m;
  }
  return at;
}

/** One steady tone: its pitch and loudness move without a step. */
export class Tone {
  private x = 1; private y = 0; private gain = 0;
  run(hz: number, gain: number, rate: number, out: Float32Array | null, cab: Float32Array | null, cabGain: number, n: number): void {
    if (gain < 1e-6 && this.gain < 1e-6) { this.gain = 0; return; }
    const a = TAU * hz / rate, c = Math.cos(a), s = Math.sin(a), dg = (gain - this.gain) / n;
    let { x, y, gain: g } = this;
    for (let i = 0; i < n; i++, g += dg) {
      const t = x * c - y * s;
      y = x * s + y * c; x = t;
      const v = y * g;
      if (out) out[i] += v;
      if (cab) cab[i] += v * cabGain;
    }
    // Turning again and again would let it grow or die by rounding.
    const r = 1 / Math.hypot(x, y);
    this.x = x * r; this.y = y * r; this.gain = g;
  }
}

/** A stretch of sound played once, to one or two places at once. */
export interface Playing { of: Float32Array; at: number; rate: number; gain: number; bright: number; mem: number; to: Float32Array | null; cab: Float32Array | null; cabOf: Float32Array | null; cabGain: number; wait: number; fade: number; fadeBy: number }
/** More at once than this are not told apart. */
const MOST = 90;

/** Plays stretches of sound, begun at the very sample they are due. */
export class Player {
  private playing: Playing[] = [];
  play(p: Partial<Playing> & { of: Float32Array }): Playing {
    const it: Playing = { at: 0, rate: 1, gain: 1, bright: 1, mem: 0, to: null, cab: null, cabOf: null, cabGain: 1, wait: 0, fade: 1, fadeBy: 0, ...p };
    if (this.playing.length < MOST) this.playing.push(it);
    return it;
  }
  run(n: number): void {
    let kept = 0;
    for (const p of this.playing) {
      let i = 0;
      if (p.wait > 0) { i = Math.min(n, p.wait); p.wait -= i; }
      const { of, to, cab, rate, gain, bright, cabGain } = p, inside = p.cabOf ?? of, last = Math.max(to ? of.length : 0, cab ? inside.length : 0) - 1;
      let { at, mem, fade } = p;
      for (; i < n && at < last && fade > 0; i++, at += rate, fade += p.fadeBy) {
        const j = at | 0, f = at - j;
        if (to && j < of.length - 1) { mem += (of[j] + (of[j + 1] - of[j]) * f - mem) * bright; to[i] += mem * gain * fade; }
        if (cab && j < inside.length - 1) cab[i] += (inside[j] + (inside[j + 1] - inside[j]) * f) * cabGain * fade;
      }
      p.at = at; p.mem = mem; p.fade = fade;
      if (at < last && fade > 0) this.playing[kept++] = p;
    }
    this.playing.length = kept;
  }
}

/** The same sound with its ends made soft. */
export function soft(of: Float32Array, rate: number, inS: number, outS: number): Float32Array {
  const i = inS * rate, o = outS * rate;
  return of.map((v, k) => v * Math.min(1, k / i, (of.length - 1 - k) / o));
}
export function rms(of: Float32Array): number { let s = 0; for (const v of of) s += v * v; return Math.sqrt(s / of.length); }
export function scaled(of: Float32Array, to: number): Float32Array { const g = to / (rms(of) || 1); return of.map((v) => v * g); }
export function peaked(of: Float32Array, to: number): Float32Array { let m = 0; for (const v of of) m = Math.max(m, Math.abs(v)); return of.map((v) => v * to / (m || 1)); }
