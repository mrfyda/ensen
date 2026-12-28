// The horn on the roof, and what hums while the train stands and goes on while it runs.

import { goRound } from "./parts.ts";

import type { Bank } from "./bank.ts";
import type { SoundTrain } from "./scene.ts";
import type { Outlet } from "./voice.ts";

/** It speaks, holds, and dies away. */
export class Horn {
  private at = 0; private gain = 0; private held = false; private readonly bank: Bank; private readonly rate: number; private readonly source: number;
  constructor(bank: Bank, rate: number, source: number) { this.bank = bank; this.rate = rate; this.source = source; }
  hold(on: boolean): void { if (on && !this.held && this.gain < 0.05) this.at = 0; this.held = on; }
  run(stage: Outlet, n: number): void {
    const { horn } = this.bank;
    if (!this.held && this.gain < 1e-4) { this.gain = 0; return; }
    const { of } = horn, from = horn.from * this.rate, to = horn.to * this.rate, out = stage.sources[this.source].buf, cab = stage.cab.roof, over = 0.08 * this.rate;
    const up = 1 / (0.012 * this.rate), down = 1 / (0.09 * this.rate);
    for (let i = 0; i < n; i++) {
      this.gain = this.held ? Math.min(1, this.gain + up) : Math.max(0, this.gain - down);
      let v = of[this.at];
      // Where it goes round, its end is faded into its beginning.
      const left = to - this.at;
      if (left < over) { const f = left / over; v = v * Math.sin(f * Math.PI / 2) + of[Math.floor(from - left)] * Math.cos(f * Math.PI / 2); }
      if (++this.at >= to) this.at = Math.floor(from);
      v *= this.gain;
      out[i] += v * horn.gain; cab[i] += v * horn.cabGain;
    }
  }
}

/** Fans, converters and transformer, car by car. */
export class Idle {
  private readonly at: number[]; private readonly was: number[]; private cabAt = 0; private cabWas = 0; private readonly bank: Bank; private readonly from: number;
  /** `from`: the first car's source. */
  constructor(bank: Bank, train: SoundTrain, from: number) { this.bank = bank; this.from = from; this.at = train.cars.map((_, i) => (i * 7919 * 13) % bank.idle.out.length); this.was = this.at.map(() => 0); }
  run(stage: Outlet, n: number): void {
    const { idle } = this.bank;
    if (stage.outsideHeard) for (let i = 0; i < this.at.length; i++) { this.at[i] = goRound(idle.out, this.at[i], 0.985 + 0.01 * (i % 4), idle.gain, this.was[i], stage.sources[this.from + i].buf, n); this.was[i] = idle.gain; }
    if (stage.cabHeard) { this.cabAt = goRound(idle.cab, this.cabAt, 1, idle.cabGain, this.cabWas, stage.cab.roof, n); this.cabWas = idle.cabGain; }
  }
}
