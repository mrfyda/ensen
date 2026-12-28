// Electric motors, their gears, and what feeds them.
//
// An inverter that cuts at a beat of its own makes the motor sing at that, at twice it, and at
// both sides of them by the motor's own frequency, so that the notes spread like a fan as the
// train gathers speed. Faster it cuts a fixed number of times a turn, and the notes climb with the
// train. A chopper keeps to its beat at every speed. Rectified mains hums at twice its 50 Hz.
// The teeth of the gears sing through it all, whether the motors pull or not.

import { clamp, dice, ease, follow, Player, Tone, wander } from "./parts.ts";

import type { Loud } from "./bank.ts";
import type { SoundTrain, Voice as Profile } from "./scene.ts";
import type { Doing, Outlet, Voice } from "./voice.ts";

type Motored = NonNullable<Profile["motors"]>;
/** How the motor and the body answer, MEASURED on a 3500: loudest around this pitch (Hz). */
const ANSWERS_HZ = 560;
/** At once in the cab: those of the first Unit's bogies that are not too far behind. */
const NEAR = 0.1;

/** From one tap of the transformer to the next. ASSUMED (s). */
const TAP_S = 0.17;

interface Choir { source: number; behindM: number; tones: Tone[]; /** No two run quite alike. */ off: number }

export class Motors implements Voice {
  private readonly choirs: Choir[]; private readonly motors: Motored; private readonly loud: Loud; private readonly rate: number;
  private readonly player = new Player(); private readonly click: Float32Array; private pull = 0; private tap = 0; private rest = 0; private r = dice(22);
  /** `click`: what a tap changer makes at every step. */
  constructor(click: Float32Array, loud: Loud, train: SoundTrain, rate: number, motors: Motored) {
    this.click = click; this.loud = loud; this.rate = rate; this.motors = motors;
    const r = dice(21), notes = 10 + motors.gears.length;
    this.choirs = train.bogies.flatMap((b, source) => (b.driven ? [{ source, behindM: b.behindM, tones: Array.from({ length: notes }, () => new Tone()), off: 1 + 0.006 * (r() - 0.5) }] : []));
  }

  private answers(hz: number): number { return 1 / (1 + (Math.log2(hz / (this.motors.answersHz ?? ANSWERS_HZ)) / 1.15) ** 2); }

  run(d: Doing, stage: Outlet, n: number): void {
    const { motors: m, rate, choirs } = this, { gain, cabGain } = this.loud;
    this.pull = follow(this.pull, d.pull, 0.18, d.dt);
    if (m.taps) this.tapChanger(m.taps, d, stage, n);
    const p = Math.abs(this.pull), { kmh } = d, still = p < 0.004 && kmh < 0.3;
    // Teeth under load are louder than teeth that run along.
    const load = m.coasting + (1 - m.coasting) * p, gearing = load * ease(kmh, 3, 22);
    for (let c = 0; c < choirs.length; c++) {
      const { source, behindM, tones, off } = choirs[c], near = Math.exp(-behindM / 14), out = stage.outsideHeard ? stage.sources[source].buf : null, cab = stage.cabHeard && near > NEAR ? stage.cab.rear : null;
      let i = 0;
      const tone = (hz: number, g: number, inside = 1) => tones[i++].run(Math.max(20, hz), !still && hz > 18 && hz < 7000 ? g * gain * 0.1 : 0, rate, out, cab, inside * near * cabGain / gain / (1 + (hz / m.muffledHz) ** 2.4), n);
      const v = off * kmh, f1 = (m.hzPerKmh ?? 0) * v + 1.4 * this.pull, hard = p ** 0.7;
      if (m.kind === "inverter") this.inverter(tone, c, f1, kmh, hard);
      else this.steady(tone, c, kmh, hard);
      i = 10;
      const shake = 1 + 0.18 * wander(d.posM + c * 50, 0.9, 40 + c);
      for (const g of m.gears) { const hz = g.perKmh * v; tone(hz, g.loud * gearing * shake * this.answers(hz) * (g.fromKmh ? ease(kmh, g.fromKmh, g.fromKmh * 1.3) : 1)); }
    }
  }

  private inverter(tone: (hz: number, g: number, inside?: number) => void, c: number, f1: number, kmh: number, hard: number): void {
    const { beat, pulses = [] } = this.motors, at = beat?.toKmh ?? 0, free = beat ? hard * (1 - ease(kmh, at - 1.5, at + 1.5)) : 0, hz = (beat?.hz ?? 0) * (c & 1 ? 1.0009 : 1);
    tone(2 * hz, 0.95 * free); tone(2 * hz + 2 * f1, 0.26 * free); tone(2 * hz - 2 * f1, 0.26 * free);
    tone(hz + 3 * f1, 0.52 * free); tone(hz - 3 * f1, 0.6 * free); tone(hz + f1, 0.2 * free); tone(4 * hz, 0.2 * free, 0.3);
    // It draws breath as it goes from one number of cuts to the next.
    let turns = pulses.at(-1)?.turns ?? 0, edge = Infinity;
    for (let i = pulses.length - 1; i >= 0; i--) { const to = pulses[i].toKmh; if (to === undefined) continue; if (kmh < to) turns = pulses[i].turns; edge = Math.min(edge, Math.abs(kmh - to)); }
    const locked = turns ? hard * ease(kmh, at - 1, at + 2) * ease(edge, 0, 0.8) * (1 - 0.6 * ease(kmh, 60, 130)) : 0;
    tone((turns - 1) * f1, 0.5 * locked * this.answers((turns - 1) * f1)); tone((turns + 1) * f1, 0.42 * locked * this.answers((turns + 1) * f1)); tone(2 * turns * f1, 0.3 * locked, 0.6);
  }

  /** A chopper, or rectified mains: the pitch stays, and the loudness is the current's, which falls off as the motors pull less. */
  private steady(tone: (hz: number, g: number, inside?: number) => void, c: number, kmh: number, hard: number): void {
    const { beat } = this.motors, hz = (beat?.hz ?? 0) * (c & 1 ? 1.0006 : 1), g = beat && kmh > 0.2 ? hard : 0;
    tone(hz, 0.9 * g); tone(2 * hz, 0.55 * g); tone(3 * hz, 0.3 * g); tone(4 * hz, 0.16 * g, 0.6); tone(6 * hz, 0.08 * g, 0.4);
  }

  /** A switch on the transformer goes round step by step as power is asked for, and back. */
  private tapChanger(taps: number, d: Doing, stage: Outlet, n: number): void {
    const at = Math.round(clamp(Math.max(0, this.pull), 0, 1) * taps);
    this.rest -= d.dt;
    if (at !== this.tap && this.rest < 0) {
      this.tap += Math.sign(at - this.tap); this.rest = TAP_S;
      this.player.play({ of: this.click, rate: 1.5 + 0.2 * this.r(), gain: 0.5, cabGain: 0.35, to: stage.outsideHeard ? stage.sources[this.choirs[0].source].buf : null, cab: stage.cabHeard ? stage.cab.rear : null });
    }
    this.player.run(n);
  }
}
