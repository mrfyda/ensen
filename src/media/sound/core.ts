// The whole sound of one train and what is around it, block by block. It is told where the train
// is with every picture, and goes on by itself in between.

import { Beside } from "./others.ts";
import { Brakes } from "./brakes.ts";
import { Diesel } from "./diesel.ts";
import { Hits, Rolling } from "./rolling.ts";
import { Horn, Idle } from "./horn.ts";
import { Motors } from "./motors.ts";
import { clamp, db, follow, lerp, Player, slew } from "./parts.ts";
import { BLOCK, limit, Stage } from "./stage.ts";

import type { Bank, Kit } from "./bank.ts";
import type { Alert, Ear, Room, Shot, SoundWorld, Tick } from "./scene.ts";
import type { Doing } from "./voice.ts";

export interface Setup { rate: number; bank: Bank; world: SoundWorld; ear: Ear; posM: number }

/** Not told anything for so long, the page is hidden or has stopped (s). */
const LOST_S = 0.4;
/** Nothing drives so far between two pictures: it was put there (m). */
const PUT_M = 12;
/** How loud the game's own voice is, wherever it is heard from. */
const ALERTS: Record<Alert, number> = { warn: 0.25, over: 0.3, brake: 0.35, emergency: 0.4, chime: 0.3 };
const isAlert = (kind: Shot): kind is Alert => kind in ALERTS;

export class Core {
  readonly stage: Stage; readonly brakes: Brakes; readonly hits: Hits; readonly diesel: Diesel | null;
  private readonly rolling: Rolling; private readonly motors: Motors | null; private readonly idle: Idle; private readonly horn: Horn; private readonly desk = new Player(); private readonly beside: Beside;
  private readonly rate: number; private readonly bank: Bank; private readonly world: SoundWorld;
  private told: Tick; private fed = false; private settling = false; private posM: number; private velMs = 0; private sinceS = 0; private pull = 0; private halted = 0; private begun = 0; private boom = 0;
  private readonly doing: Doing = { posM: 0, velMs: 0, kmh: 0, notch: 0, pull: 0, movedM: 0, dt: 0 };
  /** For whoever measures it: the most there has been in the block, before the limit. */
  peak = 0;

  constructor({ rate, bank, world, ear, posM }: Setup) {
    const { train } = bank, { voice } = train, cars = train.bogies.length, roof = cars + train.cars.length;
    this.rate = rate; this.bank = bank; this.world = world; this.posM = posM;
    this.stage = new Stage(rate, world.rooms, [
      ...train.bogies.map((b) => ({ behindM: b.behindM, rightM: 0, upM: 0.5, sides: true })),
      ...train.cars.map((c) => ({ behindM: c.behindM, rightM: 0, upM: voice.hum.upM, sides: false })),
      { behindM: 2.5, rightM: 0, upM: 4, sides: false },                                // the horn
      { behindM: train.cars[0].behindM + 3, rightM: 0.7, upM: 0.9, sides: false },      // the compressor
      ...train.enginesM.map((m) => ({ behindM: m, rightM: 0, upM: voice.engine!.upM, sides: false })),
    ], ear);
    this.rolling = new Rolling(bank, train, rate); this.hits = new Hits(bank, train, world, rate);
    this.motors = voice.motors ? new Motors(bank.hits.jointCab[2], bank.motors, train, rate, voice.motors) : null;
    this.diesel = voice.engine ? new Diesel(bank.bangs, bank.engine, train, rate, roof + 2, voice.engine) : null;
    this.idle = new Idle(bank, train, cars); this.horn = new Horn(bank, rate, roof); this.brakes = new Brakes(bank, train, rate, roof + 1); this.beside = new Beside(bank, rate);
    this.told = { posM, velMs: 0, notch: 0, ear, live: false };
  }

  tell(t: Tick): void {
    const since = this.sinceS;
    this.sinceS = 0;
    if (!this.fed || Math.abs(t.posM - this.posM) > PUT_M) this.put(t.posM);
    if (this.settling) { this.settling = false; this.fed = true; this.velMs = t.velMs; this.brakes.settle(); }
    this.told = t;
    this.stage.everywhere = t.room ?? null;
    this.beside.tell(t.others ?? [], since);
  }
  /** The train was put somewhere else: it struck nothing on the way there, and its brakes are as they are found. */
  put(posM: number): void { this.posM = posM; this.velMs = 0; this.settling = true; this.told = { ...this.told, posM, velMs: 0 }; }
  /** What is known of cuttings grows as the land comes into view. */
  rooms(rooms: Room[]): void { this.world.rooms = rooms; this.stage.setRooms(rooms); }
  know(unit: string, kit: Kit): void { this.beside.know(unit, kit); }

  shot(kind: Shot): void {
    const { stage, brakes, hits, bank } = this;
    if (kind === "horn" || kind === "hornOff") this.horn.hold(kind === "horn");
    else if (kind === "switch" || kind === "joint") hits.over(kind, this.velMs, stage);
    else if (isAlert(kind)) this.desk.play({ of: bank.alerts[kind], cab: stage.game, cabGain: ALERTS[kind] });
    else brakes.shot(kind, stage);
    if (kind === "doorsClose") for (let c = 0; c < bank.train.cars.length; c++) this.desk.play({ of: bank.beeps, to: stage.sources[bank.train.bogies.length + c].buf, gain: 0.3, cab: c ? null : stage.cab.roof, cabGain: 0.08 });
    if (kind === "emergency") brakes.shot("dump", stage);
  }

  /** Fills up to BLOCK samples. */
  run(l: Float32Array, r: Float32Array, n: number): void {
    if (!this.fed) { l.fill(0); r.fill(0); return; }
    const { told, stage, bank: { train }, doing: d } = this, dt = n / this.rate, { voice } = train;
    // ── Go on from where it was told to be ──
    this.sinceS += dt;
    const halt = !told.live || this.sinceS > LOST_S;
    this.halted = slew(this.halted, halt ? 1 : 0, 1 / 0.12, 1 / 0.12, dt);
    this.begun = Math.min(1, this.begun + dt / 0.15);
    this.velMs = told.velMs < 0.02 && this.velMs < 0.08 ? 0 : follow(this.velMs, told.velMs, 0.05, dt);
    const should = told.posM + told.velMs * Math.min(this.sinceS, 0.1), movedM = halt || this.velMs === 0 ? 0 : Math.max(0, this.velMs * dt + (should - this.posM) * Math.min(0.5, dt / 0.35));
    this.posM += movedM;
    const kmh = this.velMs * 3.6, there = 0.25 + 0.75 * train.pulls[Math.min(train.pulls.length - 1, Math.round(kmh / 5))];
    const want = told.notch > 0 ? told.notch / 4 * Math.min(1, there) : told.notch < 0 && voice.electricBrake ? Math.max(-1, told.notch / 4) * clamp((kmh - 6) / 6, 0, 1) * 0.8 : 0;
    this.pull = slew(this.pull, want, 1.1, 1.6, dt);
    d.posM = this.posM; d.velMs = movedM > 0 ? movedM / dt : 0; d.kmh = kmh; d.notch = told.notch; d.pull = this.pull; d.movedM = movedM; d.dt = dt;

    this.rolling.run(d, stage, n); this.hits.run(d, stage, n); this.motors?.run(d, stage, n);
    this.idle.run(stage, n); this.diesel?.run(d, stage, n); this.brakes.run(d, stage, n); this.horn.run(stage, n); this.desk.run(n);
    // A bridge gives back the bottom of what runs over it.
    const { bridge } = stage.around;
    if (bridge > 0.01 && movedM > 0) for (let i = 0, { floor } = stage.cab; i < n; i++) { this.boom += (floor[i] - this.boom) * 0.02; floor[i] += this.boom * 1.4 * bridge; }
    this.beside.bells(this.world.bells, this.posM, stage, n); this.beside.run(d, stage, n);

    stage.mix(l, r, n, this.posM, told.ear, dt);
    const { cab, outside } = voice.level, on = this.begun * (1 - this.halted), gain = lerp(db(outside), db(cab), stage.cabShare) * on;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      l[i] = l[i] * gain + stage.game[i] * on; r[i] = r[i] * gain + stage.game[i] * on;
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    }
    stage.game.fill(0);
    this.peak = peak;
    limit(l, r, n);
  }

  stats() { return { posM: this.posM, kmh: this.velMs * 3.6, pull: this.pull, hits: this.hits.count, trig: this.hits.last || "—", bar: this.brakes.bar, revs: this.diesel?.revs ?? 0, inCab: this.stage.cabShare, room: this.stage.around.wet, others: this.beside.count }; }
}
export { BLOCK };
