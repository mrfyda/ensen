// Wheels on rails, and what they strike.

import { goRound, Player, clamp, db, dice, ease, Filter, wander } from "./parts.ts";
import { sharesAt } from "./noise.ts";

import type { Bank } from "./bank.ts";
import type { Loop } from "./noise.ts";
import type { SoundTrain, SoundWorld } from "./scene.ts";
import type { Doing, Outlet, Voice } from "./voice.ts";

/** Wheels that blocks have worked are the louder. */
export const ROUGH = 1.2, SMOOTH = 0.8;
/** How loud wheels are outside at a speed, against 90 km/h: 30 dB for ten times the speed. */
export const loudAt = (velMs: number) => ease(velMs, 0.05, 1.2) * (velMs / 25) ** 1.45;

/** One place's share of every loop, and where each has got to. */
class Layer {
  private at: number[]; private was: number[]; private readonly loops: Loop[];
  constructor(loops: Loop[], r: () => number) { this.loops = loops; this.at = loops.map((l) => Math.floor(r() * l.of.length)); this.was = loops.map(() => 0); }
  get sounds() { return this.was.some((w) => w > 0); }
  run(shares: number[], gain: number, out: Float32Array, n: number): void {
    for (let i = 0; i < this.loops.length; i++) {
      const g = shares[i] * gain;
      if (g < 1e-5 && this.was[i] < 1e-5) { this.was[i] = 0; continue; }
      this.at[i] = goRound(this.loops[i].of, this.at[i], 1, g, this.was[i], out, n);
      this.was[i] = g;
    }
  }
}

/** Louder and brighter the faster, uneven with the rail, bogie by bogie. */
export class Rolling implements Voice {
  private readonly outside: Layer[]; private readonly cab: Layer; private readonly back: Layer;
  private readonly muffle = [new Filter(), new Filter()]; private readonly tmp = new Float32Array(128); private readonly shares: number[] = [];
  private readonly bank: Bank; private readonly train: SoundTrain; private readonly rate: number;
  constructor(bank: Bank, train: SoundTrain, rate: number) {
    this.bank = bank; this.train = train; this.rate = rate;
    const r = dice(5), wheels = (blocks: boolean) => (blocks ? bank.rolling.rough : bank.rolling.smooth);
    this.outside = train.bogies.map((b) => new Layer(wheels(b.blocks), r));
    this.cab = new Layer(bank.rolling.cab, r);
    this.back = new Layer(wheels(train.bogies[0].blocks), r);
  }
  run(d: Doing, stage: Outlet, n: number): void {
    const { rolling } = this.bank, { bogies } = this.train, v = d.velMs / 25, loud = loudAt(d.velMs), shares = sharesAt(rolling.cab, d.kmh, this.shares);
    if (stage.outsideHeard) for (let k = 0; k < bogies.length; k++) {
      const b = bogies[k], s = d.posM - b.behindM, rough = db(2.2 * wander(s, 5, 11) + 2.4 * wander(s, 27, 12) + 1.4 * wander(k * 7.3, 1, 13));
      this.outside[k].run(shares, loud * rough * rolling.gain * (b.blocks ? ROUGH : SMOOTH), stage.sources[k].buf, n);
    }
    if (!stage.cabHeard) return;
    // Less in the cab than outside, where the body gives way at the bottom of it.
    const s = d.posM - bogies[0].behindM, rough = db(1.6 * wander(s, 5, 11) + 2.2 * wander(s, 27, 12)), inside = ease(d.velMs, 0.05, 1.2) * v ** 1.05;
    this.cab.run(shares, inside * rough * rolling.cabGain, stage.cab.floor, n);
    // In a tunnel the outside comes back off the walls, and in at the windows.
    const { tmp, muffle: [top, bottom] } = this, walls = stage.around.loud;
    if (walls > 0.01 || this.back.sounds) {
      tmp.fill(0);
      this.back.run(shares, walls * loud * rough * rolling.cabGain * 0.8, tmp, n);
      top.set(950, 0.7, this.rate); bottom.set(160, 0.7, this.rate);
      for (let i = 0; i < n; i++) stage.cab.roof[i] += bottom.run(top.run(tmp[i]).low).high * 1.5;
    }
  }
}

/** The curve onto the other track at every switch of the network (tools/network_parts.py). */
const CURVE_M = 220;
/** Metres from the points of a switch to its frog: where that curve has gone aside by the gauge. */
export const frogM = (gaugeM: number) => Math.sqrt(2 * CURVE_M * gaugeM);
type Gap = "joint" | "frog" | "points";

/** Every axle strikes every gap it runs over, at the moment it does. */
export class Hits implements Voice {
  /** For whoever measures it. */
  count = 0;
  /** The last thing the leading axle struck. */
  last = "";
  private readonly player = new Player(); private readonly r = dice(9); private readonly frogs: number[]; private readonly points: { atM: number; squeal: boolean }[]; private readonly bank: Bank; private readonly train: SoundTrain; private readonly world: SoundWorld; private readonly rate: number;
  constructor(bank: Bank, train: SoundTrain, world: SoundWorld, rate: number) {
    this.bank = bank; this.train = train; this.world = world; this.rate = rate;
    const toFrog = frogM(train.gaugeM);
    this.points = world.switches.map(({ atM, squeal = false }) => ({ atM, squeal }));
    // Where two tracks cross, one rail has a gap ahead of the middle, one after it, and both in it. ASSUMED: at 1 in 9.
    const side = 9 * train.gaugeM;
    this.frogs = [...world.switches.map((s) => s.atM + (s.facing ? toFrog : -toFrog)), ...world.diamonds.flatMap((m) => [m - side, m, m + side])];
  }

  /** `afterS`: seconds into the block. */
  private strike(k: number, axle: number, gap: Gap, velMs: number, afterS: number, stage: Outlet): void {
    const { hits } = this.bank, { r } = this, b = this.train.bogies[k], frog = gap === "frog", v = clamp(velMs / 25, 0.04, 1.7);
    const hard = (frog ? 1.2 : gap === "points" ? 0.35 : 0.62) * v ** 0.75 * db(-2 + 4 * r()), out = frog ? hits.frog : hits.joint, cab = frog ? hits.frogCab : hits.jointCab;
    // What strikes far behind is hardly felt in the cab.
    const felt = Math.exp(-(b.behindM + (axle ? 1.2 : -1.2) - stage.seatM) / 11), to = stage.outsideHeard ? stage.sources[k].buf : null;
    this.count++;
    this.player.play({
      of: out[Math.floor(r() * out.length)], cabOf: cab[Math.floor(r() * cab.length)], rate: 0.94 + 0.12 * r(), wait: Math.round(afterS * this.rate),
      gain: hard * hits.gain, cabGain: hard * hits.cabGain * felt, bright: clamp(0.18 + 0.75 * v, 0.2, 1),
      to, cab: stage.cabHeard && felt > 0.02 ? stage.cab.floor : null,
    });
    // The wheel comes down on the far side of the gap.
    if (frog && velMs > 1) this.player.play({ of: out[Math.floor(r() * out.length)], rate: 1.05 + 0.1 * r(), wait: Math.round((afterS + 0.16 / velMs) * this.rate), gain: hard * hits.gain * 0.6, bright: 0.6, to, cabOf: cab[0], cabGain: hard * hits.cabGain * felt * 0.5, cab: stage.cabHeard && felt > 0.05 ? stage.cab.floor : null });
  }

  private flanges(stage: Outlet): void {
    const { hits: { flange } } = this.bank;
    this.player.play({ of: flange, gain: 0.8, cabGain: 0.35, wait: Math.round(0.05 * this.rate), to: stage.outsideHeard ? stage.sources[0].buf : null, cab: stage.cabHeard ? stage.cab.floor : null });
  }

  /** The whole train over one gap, as it would sound at this speed: for the page to listen to it. */
  over(what: "joint" | "switch", velMs: number, stage: Outlet): void {
    const v = Math.max(velMs, 8), toFrog = frogM(this.train.gaugeM);
    this.train.bogies.forEach((b, k) => b.axlesM.forEach((m, a) => {
      this.strike(k, a, what === "switch" ? "points" : "joint", v, m / v, stage);
      if (what === "switch") this.strike(k, a, "frog", v, (m + toFrog) / v, stage);
    }));
  }

  run(d: Doing, stage: Outlet, n: number): void {
    if (d.movedM > 0) {
      const { world: { joints }, points, frogs, train: { bogies } } = this;
      for (let k = 0; k < bogies.length; k++) for (let a = 0; a < 2; a++) {
        const to = d.posM - bogies[k].axlesM[a], from = to - d.movedM, first = !k && !a;
        for (const s of points) if (s.atM >= from && s.atM < to) {
          this.strike(k, a, "points", d.velMs, (s.atM - from) / d.velMs, stage);
          if (first) { this.last = `switch at ${Math.round(s.atM)} m`; if (s.squeal) this.flanges(stage); }
        }
        for (const m of frogs) if (m >= from && m < to) this.strike(k, a, "frog", d.velMs, (m - from) / d.velMs, stage);
        for (const j of joints) {
          if (to < j.fromM || from > j.toM) continue;
          const at = j.fromM + Math.ceil((from - j.fromM) / j.everyM) * j.everyM;
          if (at >= from && at < to && at <= j.toM) this.strike(k, a, "joint", d.velMs, (at - from) / d.velMs, stage);
        }
      }
    }
    this.player.run(n);
  }
}
