// Brakes and air. Air is heard when the handle moves and not while it stays: a short blow for
// every step of brake put on, a long breath when it is let go. Shoes or pads rub while the wheels
// turn, and squeal, if at all, in the last metres. A train that stands is silent but for its
// compressor, which from time to time fills up what the brakes have used.

import { clamp, dice, ease, goRound, lerp, Player, slew } from "./parts.ts";
import { EB_NOTCH } from "../../engine/train-physics.ts";

import type { Bank } from "./bank.ts";
import type { Playing } from "./parts.ts";
import type { Shot, SoundTrain } from "./scene.ts";
import type { Doing, Outlet, Voice } from "./voice.ts";

/** How much of the brake an emergency is, against full service. */
const EMERGENCY = 1.35;
/** Bar in the main reservoir. It starts nearly full. */
const FULL = 8.6;
/** After a run, the compressor rests for so long (s). */
const RESTS_S = 60;

export class Brakes implements Voice {
  bar = FULL;
  /** For whoever measures it: what has been heard of them, in order. */
  readonly told: string[] = [];
  private readonly bank: Bank; private readonly train: SoundTrain; private readonly rate: number; private readonly under: number;
  private readonly player = new Player(); private readonly r = dice(101); private readonly pipe: boolean; private readonly blocks: boolean; private readonly dynamic: boolean;
  private handle: number | null = null; private cylinder = 0; private standing = true; private asked = false; private squealing: Playing[] = [];
  private readonly rubAt: number[]; private readonly rubWas: number[]; private cabRubAt = 0; private cabRubWas = 0;
  private pump: Playing | null = null; private rest = 6;
  /** `under`: the stage's source for the compressor. */
  constructor(bank: Bank, train: SoundTrain, rate: number, under: number) {
    this.bank = bank; this.train = train; this.rate = rate; this.under = under;
    this.pipe = train.voice.air === "pipe"; this.dynamic = train.voice.electricBrake; this.blocks = train.bogies.some((b) => b.blocks);
    this.rubAt = train.bogies.map((_, i) => (i * 104729) % bank.brake.rub.length); this.rubWas = train.bogies.map(() => 0);
  }

  /** Put somewhere else, with the handle wherever it is: nothing of that is something that happened. */
  settle(): void {
    this.handle = null; this.standing = true; this.asked = false;
    for (const s of this.squealing) s.fadeBy = -1 / (0.05 * this.rate);
    this.squealing = [];
  }

  /** Sounds at one bogie, and as much of it in the cab as gets there. */
  private at(k: number, of: Float32Array, gain: number, cabGain: number, stage: Outlet, rate = 1, waitS = 0): Playing {
    const near = Math.exp(-Math.max(0, this.train.bogies[k].behindM - stage.seatM) / 9);
    return this.player.play({ of, gain, cabGain: cabGain * near, rate, wait: Math.round(waitS * this.rate), to: stage.sources[k].buf, cab: near > 0.05 ? stage.cab.floor : null });
  }
  /** Each car has its own valve, and the word reaches it a little later. */
  private everyCar(of: Float32Array, gain: number, stage: Outlet): void {
    const { air } = this.bank;
    for (let k = 0; k < this.train.bogies.length; k += 2) this.at(k, of, gain * air.gain * (0.8 + 0.4 * this.r()), gain * air.cabGain, stage, 0.95 + 0.1 * this.r(), k * (this.pipe ? 0.07 : 0.012));
  }

  shot(kind: Extract<Shot, "air" | "release" | "dump" | "squeal" | "stop" | "doorsOpen" | "doorsClose" | "compressor">, stage: Outlet, hard = 1): void {
    const { air, brake } = this.bank, { bogies, cars } = this.train;
    this.told.push(kind);
    if (kind === "air") this.everyCar(air.apply, hard, stage);
    else if (kind === "release") this.everyCar(air.release, hard, stage);
    else if (kind === "dump") this.everyCar(air.dump, 1.5 * hard, stage);
    else if (kind === "squeal") for (let i = 0; i < 2; i++) this.at(i * 3 % bogies.length, brake.squeals[Math.floor(this.r() * brake.squeals.length)], brake.gain * 0.8, brake.cabGain * 0.6, stage, 0.96 + 0.08 * this.r());
    else if (kind === "stop") for (const k of [0, 1]) this.at(k, brake.stop, brake.gain, brake.cabGain, stage);
    else if (kind === "compressor") { this.bar = 6.8; this.rest = 0; }
    else {
      const by = this.train.voice.doors.air ? 1 : 0.35;
      cars.forEach((_, c) => this.at(Math.min(bogies.length - 1, c * 2), air.doors, by * air.gain * 0.8, by * air.cabGain * 0.7, stage, 0.97 + 0.06 * this.r(), 0.03 * c));
    }
  }

  run(d: Doing, stage: Outlet, n: number): void {
    const { bank: { brake, compressor }, pipe, blocks } = this, eb = d.notch <= EB_NOTCH, now = d.notch < 0 ? (eb ? EMERGENCY : -d.notch / 4) : 0;
    // How it was found is not something that happened.
    if (this.handle === null) { this.handle = now; this.cylinder = now; }
    if (now !== this.handle) {
      const by = now - this.handle;
      if (eb) this.shot("dump", stage);
      // Motors do most of a modern train's braking: its air has little to do until it is slow.
      else if (by > 0) this.shot("air", stage, (0.35 + by) * (!this.dynamic || d.kmh < 12 ? 1 : 0.45));
      else if (now === 0) this.shot("release", stage, 0.45 + 0.55 * Math.min(1, this.handle));
      else this.shot("release", stage, 0.3 * -by + 0.1);
      this.bar -= Math.abs(by) * (pipe ? 0.5 : 0.3);
      this.handle = now;
    }
    const blend = this.dynamic ? lerp(0.12, 1, 1 - ease(d.kmh, 4, 12)) : 1;
    this.cylinder = slew(this.cylinder, now * blend, pipe ? 0.5 : 1.6, 1.2, d.dt);
    this.rubbing(d, stage, n, blocks, brake);
    this.lastMetres(d, stage, blocks, brake);
    this.compress(d.dt, stage, compressor);
    this.player.run(n);
  }

  /** Only while the wheels turn. */
  private rubbing(d: Doing, stage: Outlet, n: number, blocks: boolean, brake: Bank["brake"]): void {
    const rub = this.cylinder * ease(d.velMs, 0.02, 0.5) * (blocks ? clamp(d.velMs / 20, 0, 1) ** 0.45 : clamp(d.velMs / 9, 0, 1) ** 0.5), pitch = 0.75 + 0.3 * clamp(d.velMs / 25, 0, 1);
    if (stage.outsideHeard) for (let k = 0; k < this.rubAt.length; k++) {
      const g = rub * brake.gain * 0.55 * (1 + 0.35 * Math.sin((d.posM - this.train.bogies[k].behindM) / 0.46 + k)) * (0.8 + 0.4 * ((k * 37) % 10) / 10);
      if (g > 1e-5 || this.rubWas[k] > 1e-5) this.rubAt[k] = goRound(brake.rub, this.rubAt[k], pitch, g, this.rubWas[k], stage.sources[k].buf, n);
      this.rubWas[k] = g;
    }
    if (!stage.cabHeard) return;
    const g = rub * brake.cabGain * 0.3 * (1 + 0.3 * Math.sin(d.posM / 0.46));
    if (g > 1e-5 || this.cabRubWas > 1e-5) this.cabRubAt = goRound(brake.rub, this.cabRubAt, pitch * 0.8, g, this.cabRubWas, stage.cab.floor, n);
    this.cabRubWas = g;
  }

  private lastMetres(d: Doing, stage: Outlet, blocks: boolean, brake: Bank["brake"]): void {
    if (d.velMs > 4) this.asked = false;
    if (this.cylinder > 0.1 && d.velMs < (blocks ? 2.6 : 1.5) && d.velMs > 0.4 && !this.asked) {
      this.asked = true;
      // Not every wheel squeals, and not at every stop.
      const some = this.train.bogies.map((_, k) => k).filter(() => this.r() < (blocks ? 0.45 : 0.22)).slice(0, 4);
      this.squealing = some.map((k, i) => this.at(k, brake.squeals[(k + i) % brake.squeals.length], brake.gain * (0.25 + 0.45 * this.r()), brake.cabGain * 0.7, stage, 0.93 + 0.14 * this.r(), 0.35 * this.r()));
      if (some.length) this.told.push("squeal");
    }
    if (!this.standing && d.velMs < 0.05) {
      this.standing = true;
      // The wheels have stopped, and so does all that they did.
      for (const s of this.squealing) s.fadeBy = -1 / (0.05 * this.rate);
      this.squealing = [];
      if (this.cylinder > 0.05) this.shot("stop", stage);
    }
    if (d.velMs > 0.3) this.standing = false;
  }

  private compress(dt: number, stage: Outlet, { of, gain, cabGain }: Bank["compressor"]): void {
    this.bar = clamp(this.bar - 0.004 * dt, 6, 10);
    this.rest -= dt;
    if (!this.pump) {
      if (this.bar >= (this.standing ? 8.5 : 7.3) || this.rest > 0) return;
      this.told.push("compressor");
      this.pump = this.player.play({ of, gain, cabGain, to: stage.sources[this.under].buf, cab: stage.cab.floor });
    }
    this.bar += 0.11 * dt;
    if (this.bar > 9.2 || this.pump.at >= of.length - 2) { this.pump.fadeBy = -1 / (0.12 * this.rate); this.pump = null; this.rest = RESTS_S; }
  }
}
