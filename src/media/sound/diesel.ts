// Diesel engines: one bang after another, no two cylinders alike, so that it chops as it does. The
// revs follow the handle and the gear, not the train; the load comes on after them, and the
// turbocharger, where there is one, behind both.

import { TAKES } from "./made.ts";
import { clamp, dice, Filter, follow, lerp, Player, slew, Tone, wander } from "./parts.ts";

import type { Loud } from "./bank.ts";
import type { Bang } from "./made.ts";
import type { SoundTrain, Voice as Profile } from "./scene.ts";
import type { Doing, Outlet, Voice } from "./voice.ts";

type Engine = NonNullable<Profile["engine"]>;

/** How fast an engine turns: by the handle, and where a gearbox has stages, by how far the train is through one. */
export function revsAt({ rpm, stages }: Pick<Engine, "rpm" | "stages">, notch: number, kmh: number): number {
  const step = clamp(notch, 0, 4), i = Math.min(3, Math.floor(step)), asked = lerp(rpm[i], rpm[i + 1], step - i);
  if (!stages || step === 0) return asked;
  const at = stages.findIndex((s) => kmh < s.toKmh), k = at < 0 ? stages.length - 1 : at, from = k ? stages[k - 1].toKmh : 0, { toKmh, share: [a, b] } = stages[k];
  return rpm[0] + (asked - rpm[0]) * lerp(a, b, clamp((kmh - from) / (toKmh - from), 0, 1));
}

/** What a bonnet and a bulkhead let through (Hz). */
const BONNET_HZ = 430;

/** Around what valves and injectors clatter (Hz). */
const VALVES_HZ = 1700;

class One {
  revs: number; load = 0;
  private due = 0; private cylinder = 0; private spool = 0; private clock = 0;
  private readonly player = new Player(); private readonly r: () => number; private readonly noise: () => number; private readonly bangs: Bang[]; private readonly off: number;
  private readonly jet = new Filter(); private readonly hiss = new Filter(); private readonly valves = new Filter(); private readonly whistle = new Tone(); private readonly over = new Tone(); private readonly fan = new Tone(); private readonly throbs: Tone[]; private readonly cabLow = new Filter(); private readonly cabMid = new Filter(); private readonly tmp = new Float32Array(128);
  private readonly e: Engine; private readonly loud: Loud; private readonly rate: number; private readonly source: number; private readonly near: number;
  constructor(e: Engine, bangs: Bang[], loud: Loud, rate: number, source: number, k: number, near: number) {
    this.e = e; this.throbs = e.throbs.map(() => new Tone()); this.bangs = bangs; this.loud = loud; this.rate = rate; this.source = source; this.near = near;
    this.r = dice(77 + 10 * k); this.noise = dice(78 + 10 * k); this.off = 1 + 0.012 * k; this.revs = e.rpm[0] * this.off;
  }
  run(d: Doing, stage: Outlet, n: number): void {
    const { e, rate, tmp } = this, step = clamp(d.notch, 0, 4), { loud } = this, inside = stage.cabHeard && this.near > 0.1;
    if (!inside && !stage.outsideHeard) return;
    this.revs = slew(this.revs, revsAt(e, d.notch, d.kmh) * this.off, e.up, e.down, d.dt);
    // The regulator lets the load on after the revs, and takes it off at once.
    this.load = slew(this.load, d.notch > 0 ? 0.25 + 0.75 * step / 4 : 0, 0.35, 1.4, d.dt);
    this.clock += d.dt;
    const revs = this.revs * (1 + 0.004 * wander(this.clock * 1.3, 1, 3)), up = clamp((this.revs - e.rpm[0]) / (e.rpm[4] - e.rpm[0]), 0, 1);
    this.spool = follow(this.spool, 0.18 + 0.45 * up + 0.37 * this.load * up, this.load > this.spool ? 2.2 : 3.2, d.dt);
    tmp.fill(0);
    // ── The bangs: every cylinder once in two turns ──
    const every = rate * 60 / (revs * e.cylinders / 2);
    this.due -= n;
    while (this.due <= 0) {
      const b = this.bangs[this.cylinder + e.cylinders * Math.floor(this.r() * TAKES)], wait = Math.max(0, Math.round(n + this.due)), g = 0.8 + 0.22 * this.r();
      this.cylinder = (this.cylinder + 1) % e.cylinders;
      this.player.play({ of: b.soft, to: tmp, wait, gain: g * 0.24 * (1 - 0.8 * this.load) });
      if (this.load > 0.02 || up > 0.02) this.player.play({ of: b.hard, to: tmp, wait, gain: g * (0.14 * up + 0.6 * this.load) });
      this.due += every;
    }
    this.player.run(n);
    // ── The air through it, the turbocharger, the fan and the dynamo ──
    const turbine = 700 + 3100 * this.spool, blow = 0.05 + 0.75 * this.spool * (0.3 + 0.7 * this.load), sings = e.turbo ? 1 : 0;
    const clatter = e.clatter * (1 + 1.5 * up);
    this.jet.set(620 + 900 * this.load, 0.6, rate); this.hiss.set(turbine * 1.02, 5, rate); this.valves.set(VALVES_HZ, 0.35, rate);
    for (let i = 0; i < n; i++) {
      const w = this.noise() * 2 - 1, beat = Math.min(1, Math.abs(tmp[i]) * 1.4);
      tmp[i] += this.jet.run(w).low * blow * (0.3 + 1.1 * beat) + this.hiss.run(w).band * blow * 0.12 * sings + this.valves.run(w).band * clatter * (0.5 + beat);
    }
    const note = sings * (0.012 + 0.10 * this.spool ** 1.6 * (0.4 + 0.6 * this.load));
    this.whistle.run(turbine, note, rate, tmp, null, 0, n);
    this.over.run(turbine * 1.503, note * 0.32, rate, tmp, null, 0, n);
    this.fan.run(this.revs / 60 * e.fanTurns, 0.05 + 0.05 * up, rate, tmp, null, 0, n);
    // What of it shakes the cab.
    for (let i = 0; i < this.throbs.length; i++) this.throbs[i].run(this.revs / 60 * e.throbs[i][0], e.throbs[i][1] * (0.05 + 0.07 * this.load), rate, null, inside ? stage.cab.floor : null, loud.cabGain * 0.8 * this.near ** 2, n);
    if (stage.outsideHeard) { const { buf } = stage.sources[this.source]; for (let i = 0; i < n; i++) buf[i] += tmp[i] * loud.gain; }
    if (inside) {
      // A bonnet or a floor, a bulkhead and a door between: the bottom comes through, and some of the middle.
      const thick = e.muffledHz / BONNET_HZ, g = loud.cabGain * this.near, { rear } = stage.cab;
      this.cabLow.set(e.muffledHz, 0.75, rate); this.cabMid.set(1100, 0.5, rate);
      for (let i = 0; i < n; i++) rear[i] += (this.cabLow.run(tmp[i]).low * 0.95 + this.cabMid.run(tmp[i]).band * 0.10 * thick * thick) * g;
    }
  }
}

export class Diesel implements Voice {
  private readonly engines: One[];
  /** `source`: the first chimney, in the stage's order. */
  constructor(bangs: Bang[], loud: Loud, train: SoundTrain, rate: number, source: number, e: Engine) {
    this.engines = train.enginesM.map((m, k) => new One(e, bangs, loud, rate, source + k, k, Math.min(1, Math.exp(-(m - train.enginesM[0]) / 14))));
  }
  get revs() { return this.engines[0].revs; }
  run(d: Doing, stage: Outlet, n: number): void { for (const e of this.engines) e.run(d, stage, n); }
}
