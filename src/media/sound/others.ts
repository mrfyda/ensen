// What sounds beside the train: other trains, each from where its cars are and with its own kind
// of motor or engine, and the bells of level crossings.

import { Diesel } from "./diesel.ts";
import { Motors } from "./motors.ts";
import { loudAt, ROUGH, SMOOTH } from "./rolling.ts";
import { clamp, follow, goRound, TAU } from "./parts.ts";
import { sharesAt } from "./noise.ts";
import { openAir } from "./rooms.ts";
import { BLOCK } from "./stage.ts";

import type { Bank, Kit } from "./bank.ts";
import type { Other } from "./scene.ts";
import type { Stage } from "./stage.ts";
import type { Doing, Outlet, Voice } from "./voice.ts";

/** Trains whose motors are heard at once, the nearest first. */
const MOTORED = 3;
/** One part stands for a few cars. */
const PART = 1.5;
const BELL_M = 400;
/** Nobody is in the cab of another train. */
const SILENT = new Float32Array(BLOCK);
/** Over how long it is seen whether a train gathers speed (s). */
const SEEN_S = 0.8;

interface Part { told: Other; /** How fast it comes nearer and aside. */ vA: number; vR: number; ahead: number; right: number; roll: number; rolled: number; hum: number; hummed: number; pull: number; vel: number; drive: Voice | null }

export class Beside {
  private readonly parts = new Map<number, Part>(); private readonly kits = new Map<string, Kit>(); private readonly bank: Bank; private readonly rate: number; private readonly outlet: Outlet; private rung = 0; private readonly shares: number[] = [];
  constructor(bank: Bank, rate: number) {
    this.bank = bank; this.rate = rate;
    this.outlet = { outsideHeard: true, cabHeard: false, seatM: 0, around: openAir(), sources: [{ buf: new Float32Array(BLOCK) }], cab: { floor: SILENT, rear: SILENT, roof: SILENT } };
  }
  get count() { return this.parts.size; }
  know(id: string, kit: Kit): void { this.kits.set(id, kit); }

  /** `sinceS`: since it was told last. How fast each comes nearer is worked out from one picture to the next, and evened out. */
  tell(others: Other[], sinceS: number): void {
    const k = sinceS > 0.004 ? 1 / sinceS : 0;
    for (const o of others) {
      const p = this.parts.get(o.id);
      if (!p) { this.parts.set(o.id, { told: o, vA: 0, vR: 0, ahead: o.aheadM, right: o.rightM, roll: (o.id * 9973) % 200_000, rolled: 0, hum: (o.id * 7919) % 100_000, hummed: 0, pull: 0, vel: o.velMs, drive: null }); continue; }
      p.vA = clamp(p.vA + ((o.aheadM - p.told.aheadM) * k - p.vA) * 0.3, -120, 120); p.vR = clamp(p.vR + ((o.rightM - p.told.rightM) * k - p.vR) * 0.3, -60, 60);
      p.ahead += (o.aheadM - p.ahead) * 0.35; p.right += (o.rightM - p.right) * 0.35;
      p.told = o;
    }
    for (const id of this.parts.keys()) if (!others.some((o) => o.id === id)) this.parts.delete(id);
  }

  run(d: Doing, stage: Stage, n: number): void {
    const { rolling } = this.bank;
    let motored = 0;
    for (const [id, p] of this.parts) {
      const { told } = p, kit = this.kits.get(told.unit);
      p.ahead += p.vA * d.dt; p.right += p.vR * d.dt;
      const buf = stage.other({ id, aheadM: p.ahead, rightM: p.right, upM: told.upM });
      if (!buf) continue;
      const blocks = kit?.train.bogies.some((b) => b.blocks) ?? false, loops = (blocks && rolling.rough.length) || !rolling.smooth.length ? rolling.rough : rolling.smooth;
      const kmh = told.velMs * 3.6, shares = sharesAt(loops, kmh, this.shares), { of } = loops[shares.indexOf(Math.max(...shares))], g = PART * rolling.gain * (blocks ? ROUGH : SMOOTH) * Math.min(2, loudAt(told.velMs));
      p.roll = goRound(of, p.roll % of.length, 1, g, p.rolled, buf, n); p.rolled = g;
      if (!kit) continue;
      const h = kit.hum.gain * PART;
      p.hum = goRound(kit.hum.of, p.hum % kit.hum.of.length, 1, h, p.hummed, buf, n); p.hummed = h;
      if (!told.drives || ++motored > MOTORED) continue;
      p.drive ??= this.driveOf(kit);
      // Whether it pulls is seen from whether it gathers speed. A little is always asked to keep it going.
      const gathers = (told.velMs - p.vel) / SEEN_S;
      p.vel = follow(p.vel, told.velMs, SEEN_S, d.dt);
      p.pull = follow(p.pull, told.velMs < 0.3 ? 0 : clamp(0.25 + gathers, -0.6, 1), 0.6, d.dt);
      this.outlet.sources[0].buf = buf;
      p.drive?.run({ posM: d.posM, velMs: told.velMs, kmh, notch: Math.max(0, p.pull) * 4, pull: p.pull, movedM: told.velMs * d.dt, dt: d.dt }, this.outlet, n);
    }
  }

  /** All its motors, or engines, in the one place. */
  private driveOf({ train, motors, engine, bangs }: Kit): Voice | null {
    const { voice } = train, one = { ...train, bogies: train.bogies.filter((b) => b.driven).slice(0, 1).map((b) => ({ ...b, behindM: 0 })), enginesM: [0] };
    if (voice.engine) return new Diesel(bangs, engine, one, this.rate, 0, voice.engine);
    return voice.motors ? new Motors(this.bank.hits.jointCab[2], motors, one, this.rate, voice.motors) : null;
  }

  /** Electric bells of two strokes a second and a half beside the track. ASSUMED. */
  bells(atM: number[], posM: number, stage: Stage, n: number): void {
    const every = 0.36 * this.rate;
    for (let b = 0; b < atM.length; b++) {
      if (Math.abs(atM[b] - posM) > BELL_M) continue;
      const buf = stage.other({ id: 1e9 + b, aheadM: atM[b] - posM, rightM: 4.5, upM: 2.8 });
      if (buf) for (let k = 0; k < n; k++) {
        const t = ((this.rung + k + b * 700) % every) / this.rate;
        buf[k] += 0.16 * (Math.exp(-t / 0.16) * (Math.sin(TAU * 1480 * t) + 0.55 * Math.sin(TAU * 2213 * t)) + 0.5 * Math.exp(-t / 0.05) * Math.sin(TAU * 3890 * t)) * Math.min(1, t / 0.001);
      }
    }
    this.rung += n;
  }
}
