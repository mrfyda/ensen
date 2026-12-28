// Where everything is, and how it reaches one listener. Outside, each source goes through a line
// of air as long as its distance, so that what passes also changes pitch; it is louder near by,
// duller far off, and comes from its own side. In the cab there are only the places a Driver can
// tell apart: the floor, behind, and the roof. From one to the other, or from one camera to the
// next, it takes CROSS_S.

import { clamp, ease, follow, slew } from "./parts.ts";
import { around, Echo, openAir } from "./rooms.ts";
import { DRIVER, SOUND_MS } from "./scene.ts";

import type { Around } from "./rooms.ts";
import type { Ear, Room, RoomKind } from "./scene.ts";

/** Samples in a block, as in the browser's audio thread. */
export const BLOCK = 128;
export const CROSS_S = 0.16;
/** The distance the sources are given their loudness for (m). */
const REF_M = 7.5;
/** Of air kept: a second and a third, or 460 m. */
const LINE = 1 << 16, MASK = LINE - 1;
/** Rooms further off than this are left out until the train is nearer (m). */
const ROOMS_M = 900, LOOK_M = 200;
/** Of a sound from outside, what the body of the cab keeps out, and how dull it makes the rest. ASSUMED. */
const BODY_KEEPS = 0.45, BODY_DULLS = 0.78;
/** Parts of other trains, and bells, at once. */
const OTHERS = 10;

export interface Source { behindM: number; rightM: number; upM: number; buf: Float32Array; /** Radiates to its sides more than along the train. */ sides: boolean }
/** Something that is not of the train, from the listener's side of the measures (scene.ts, Other). */
export interface Spot { id: number; aheadM: number; rightM: number; upM: number }

interface Path { delay: number; l: number; r: number; low: number; memL: number; memR: number; fresh: boolean }
interface Seat { ear: Ear; weight: number; /** How far it was let through in the block before. */ was: number; offset: number; paths: Path[]; /** Where it is, eased. */ ahead: number; right: number; up: number; yaw: number }
const path = (): Path => ({ delay: 0, l: 0, r: 0, low: 1, memL: 0, memR: 0, fresh: true });

export type CabPlace = "floor" | "rear" | "roof";
/** From where in the cab each comes (radians, right of ahead), and how wide it is heard. */
const PLACES: [CabPlace, number, number][] = [["floor", 0.25, 0.35], ["rear", Math.PI - 0.35, 0.8], ["roof", -0.3, 0.45]];

export class Stage {
  /** What the voices write for the cab, for the next block. */
  readonly cab: Record<CabPlace, Float32Array>;
  /** The game's own voice: from no place, and as loud wherever it is heard from. */
  readonly game = new Float32Array(BLOCK);
  readonly sources: Source[];
  readonly rate: number;
  /** What is around, whatever the world says: for trying things by hand. */
  everywhere: RoomKind | null = null;
  /** How far behind the nose the Driver sits (m). */
  seatM = -DRIVER.aheadM;
  private rooms: Room[]; private near: Room[] = []; private lookedM = NaN;
  private readonly lines: Float32Array[]; private head = 0;
  private readonly seats: Seat[];
  private now = 0;                       // which of the two seats is listened from
  private inCab = 1;                     // 1 in the cab, 0 outside
  private readonly others: { id: number; spot: Spot; buf: Float32Array; line: Float32Array; path: Path; ahead: number; right: number; up: number; used: boolean }[];
  private readonly echo: Echo; private readonly send = new Float32Array(BLOCK);
  private readonly room = openAir(); private readonly scrap = openAir();
  private readonly box: Float32Array; private boxAt = 0; private boxMem = 0;
  private readonly bodyMem = new Float32Array(PLACES.length); private readonly pans = PLACES.map(() => [Math.SQRT1_2, Math.SQRT1_2]);
  private yaw = 0; private wasIn = true; private began = false;

  constructor(rate: number, rooms: Room[], sources: Omit<Source, "buf">[], ear: Ear) {
    const one = () => new Float32Array(BLOCK);
    this.rate = rate; this.rooms = rooms;
    this.cab = { floor: one(), rear: one(), roof: one() };
    this.sources = sources.map((s) => ({ ...s, buf: one() }));
    this.lines = sources.map(() => new Float32Array(LINE));
    const seat = (): Seat => ({ ear, weight: 0, was: 0, offset: 0, paths: sources.map(path), ahead: ear.aheadM, right: ear.rightM, up: ear.upM, yaw: ear.yaw });
    this.seats = [seat(), seat()];
    this.seats[0].weight = 1;
    this.others = Array.from({ length: OTHERS }, () => ({ id: -1, spot: { id: -1, aheadM: 0, rightM: 0, upM: 0 }, buf: one(), line: new Float32Array(LINE), path: path(), ahead: 0, right: 0, up: 0, used: false }));
    this.echo = new Echo(rate);
    this.box = new Float32Array(Math.round(0.02 * rate));
    this.inCab = ear.inCab ? 1 : 0;
  }

  /** Whether anything outside, or in the cab, can be heard now: what cannot need not be made. */
  get outsideHeard() { return this.inCab < 0.999; }
  get cabHeard() { return this.inCab > 0.001; }
  /** How far it has gone over to the cab. */
  get cabShare() { return this.inCab; }
  /** What is around where it is heard. */
  get around(): Readonly<Around> { return this.room; }

  setRooms(rooms: Room[]): void { this.rooms = rooms; this.lookedM = NaN; }

  /** Begins to write what something that is not of the train sounds like; null when there is no room for it. */
  other(spot: Spot): Float32Array | null {
    let o = this.others.find((v) => v.id === spot.id);
    if (!o) {
      o = this.others.find((v) => v.id < 0);
      if (!o) return null;
      o.id = spot.id; o.ahead = spot.aheadM; o.right = spot.rightM; o.up = spot.upM; o.path = path(); o.line.fill(0);
    }
    o.spot = spot; o.used = true;
    return o.buf;
  }

  /** Works out how a place `ahead`, `right` and `up` of the listener is heard. `rides`: it goes along with the listener. */
  private aim(p: Path, ahead: number, right: number, up: number, yaw: number, offset: number, sides: boolean, rides: boolean, dt: number, muffle: number): void {
    const flat = Math.hypot(ahead, right), d = Math.sqrt(flat * flat + up * up + 1.5), want = Math.min(LINE - 1000, Math.max(2, d / SOUND_MS * this.rate - offset));
    const az = Math.atan2(right, ahead) - yaw, s = Math.sin(az), front = Math.cos(az), g = REF_M / Math.max(d, 1.8) * (sides ? 0.42 + 0.58 * Math.abs(right) / (flat + 0.1) : 1) * muffle;
    const a = (0.86 * s + 1) * Math.PI / 4, l = g * Math.cos(a) * 1.2, r = g * Math.sin(a) * 1.2;
    const low = 1 - Math.exp(-2 * Math.PI * Math.min(0.45, (16000 / (1 + d / 70)) * (0.72 + 0.28 * front) / this.rate));
    if (p.fresh) { p.delay = want; p.l = l; p.r = r; p.low = low; p.fresh = false; }
    // A camera that is swung round the train must not bend its pitch: only what really passes does.
    const most = (rides ? 0.03 : 0.35) * this.rate * dt;
    p.delay += clamp(want - p.delay, -most, most);
    p.l = follow(p.l, l, 0.02, dt); p.r = follow(p.r, r, 0.02, dt); p.low = low;
  }

  /** Lets a line of air sound at the end of its path, and once more off the ground. */
  private carry(line: Float32Array, p: Path, was: number, wasL: number, wasR: number, outL: Float32Array, outR: Float32Array, sendGain: number, n: number, ground: number, w0 = 1, w1 = 1): void {
    const from = this.head, step = (p.delay - was) / n, stepL = (p.l * w1 - wasL * w0) / n, stepR = (p.r * w1 - wasR * w0) / n, sends = sendGain * w1, { low } = p, { send } = this;
    let d = was, gl = wasL * w0, gr = wasR * w0, { memL, memR } = p;
    for (let i = 0; i < n; i++, d += step, gl += stepL, gr += stepR) {
      const x = from + i - d, j = Math.floor(x), f = x - j, a = line[j & MASK], v = a + (line[(j + 1) & MASK] - a) * f + line[(j - ground) & MASK] * 0.3;
      memL += (v - memL) * low; memR += (v - memR) * low;
      outL[i] += memL * gl; outR[i] += memR * gr;
      send[i] += memL * sends;
    }
    p.memL = memL; p.memR = memR;
  }

  /** Mixes the block. The voices have filled `sources` and `cab`; both are empty again after it. */
  mix(outL: Float32Array, outR: Float32Array, n: number, posM: number, ear: Ear, dt: number): void {
    outL.fill(0); outR.fill(0); this.send.fill(0);
    if (!(Math.abs(posM - this.lookedM) < LOOK_M)) { this.lookedM = posM; this.near = this.rooms.filter((r) => r.toM > posM - ROOMS_M && r.fromM < posM + ROOMS_M); }
    if (ear.inCab) this.seatM = -ear.aheadM;
    const was = this.inCab, seat = this.takeSeat(ear, posM, dt);
    const at = ear.inCab ? posM - this.seatM : ear.atM ?? posM + ear.aheadM, here = around(this.near, at, this.scrap, this.everywhere), { room } = this;
    room.wet = follow(room.wet, here.wet, 0.1, dt); room.loud = follow(room.loud, here.loud, 0.06, dt);
    room.bridge = follow(room.bridge, here.bridge, 0.06, dt); room.tunnel = follow(room.tunnel, here.tunnel, 0.06, dt);
    this.echo.set(here.decay, here.damp, dt);
    if (this.outsideHeard) this.outside(outL, outR, n, posM, ear, seat, dt);
    this.world(outL, outR, n, ear, seat, dt);
    if (this.cabHeard || was > 0) this.inside(outL, outR, n, ear, was, dt); else for (const [name] of PLACES) this.cab[name].fill(0);
    this.echo.run(this.send, outL, outR, n, 0.55);
    for (const s of this.sources) s.buf.fill(0);
    this.head = (this.head + n) & MASK;
  }

  /** Which of the two seats outside is listened from: a new one for a new place, so that the old can fade. */
  private takeSeat(ear: Ear, posM: number, dt: number): Seat {
    let seat = this.seats[this.now];
    const moved = ear.atM !== seat.ear.atM || (ear.atM === undefined && Math.hypot(ear.aheadM - seat.ahead, ear.rightM - seat.right, ear.upM - seat.up) > 6);
    if (ear.inCab !== this.wasIn || !this.began) {
      this.wasIn = ear.inCab;
      if (!ear.inCab) { if (this.inCab > 0.98) seat.was = 0; this.sit(seat, ear, posM, this.inCab > 0.98 || !this.began); }
      this.began = true;
    } else if (!ear.inCab && moved) {
      this.now ^= 1;
      seat = this.seats[this.now];
      this.sit(seat, ear, posM, false);
    }
    this.inCab = slew(this.inCab, ear.inCab ? 1 : 0, 1 / CROSS_S, 1 / CROSS_S, dt);
    this.seats[0].weight = slew(this.seats[0].weight, this.now ? 0 : 1, 1 / CROSS_S, 1 / CROSS_S, dt);
    this.seats[1].weight = slew(this.seats[1].weight, this.now, 1 / CROSS_S, 1 / CROSS_S, dt);
    return seat;
  }

  private sit(seat: Seat, ear: Ear, posM: number, clean: boolean): void {
    // Straight out of the cab nothing has been written yet: what is there is from long ago.
    if (clean) for (const l of this.lines) l.fill(0);
    seat.ear = ear;
    seat.ahead = ear.atM === undefined ? ear.aheadM : ear.atM - posM; seat.right = ear.rightM; seat.up = ear.upM; seat.yaw = ear.yaw;
    for (const p of seat.paths) { p.fresh = true; p.memL = p.memR = 0; }
    const nearest = Math.min(...this.sources.map((s) => Math.hypot(-s.behindM - seat.ahead, s.rightM - seat.right, s.upM - seat.up)));
    seat.offset = ear.atM === undefined ? Math.max(0, nearest - 2) / SOUND_MS * this.rate : 0;
  }

  /** The train itself, from beside it. */
  private outside(outL: Float32Array, outR: Float32Array, n: number, posM: number, ear: Ear, seat: Seat, dt: number): void {
    const { sources, lines, head, room } = this, heard = Math.sin((1 - this.inCab) * Math.PI / 2);
    for (let k = 0; k < sources.length; k++) { const line = lines[k], { buf } = sources[k]; for (let i = 0; i < n; i++) line[(head + i) & MASK] = buf[i]; }
    for (const s of this.seats) {
      if (s.weight <= 0) { s.was = 0; continue; }
      if (s === seat) {
        s.ear = ear;
        s.ahead = ear.atM === undefined ? follow(s.ahead, ear.aheadM, 0.06, dt) : ear.atM - posM;
        s.right = follow(s.right, ear.rightM, 0.06, dt); s.up = follow(s.up, ear.upM, 0.06, dt);
        s.yaw += Math.atan2(Math.sin(ear.yaw - s.yaw), Math.cos(ear.yaw - s.yaw)) * (1 - Math.exp(-dt / 0.05));
      } else if (s.ear.atM !== undefined) s.ahead = s.ear.atM - posM;
      const w = Math.sin(s.weight * Math.PI / 2) * heard;
      for (let k = 0; k < sources.length; k++) {
        const src = sources[k], p = s.paths[k], { delay, l, r, fresh } = p;
        // A source in the tunnel is hardly heard from outside it.
        const theirs = around(this.near, posM - src.behindM, this.scrap, this.everywhere), blocked = 1 - 0.8 * Math.abs(theirs.tunnel - room.tunnel) * ease(Math.abs(src.behindM + s.ahead), 20, 70);
        this.aim(p, -src.behindM - s.ahead, src.rightM - s.right, src.upM - s.up, s.yaw, s.offset, src.sides, s.ear.atM === undefined, dt, blocked);
        this.carry(lines[k], p, fresh ? p.delay : delay, fresh ? p.l : l, fresh ? p.r : r, outL, outR, Math.max(room.wet, theirs.wet * 0.5) * 1.1, n, 11 + (k % 5) * 3, s.was, w);
      }
      s.was = w;
    }
  }

  /** What is not of the train: in the cab as well, through its body. */
  private world(outL: Float32Array, outR: Float32Array, n: number, ear: Ear, seat: Seat, dt: number): void {
    const { inCab } = ear, ahead = inCab ? ear.aheadM : seat.ahead, right = inCab ? ear.rightM : seat.right, up = inCab ? ear.upM : seat.up, yaw = inCab ? ear.yaw : seat.yaw;
    for (let k = 0; k < this.others.length; k++) {
      const o = this.others[k], p = o.path;
      if (o.id < 0) continue;
      if (!o.used && Math.abs(p.l) + Math.abs(p.r) < 1e-4) { o.id = -1; continue; }
      for (let i = 0; i < n; i++) o.line[(this.head + i) & MASK] = o.buf[i];
      o.ahead = follow(o.ahead, o.spot.aheadM, 0.05, dt); o.right = follow(o.right, o.spot.rightM, 0.05, dt); o.up = follow(o.up, o.spot.upM, 0.05, dt);
      const { delay, l, r, fresh } = p;
      this.aim(p, o.ahead - ahead, o.right - right, o.up - up, yaw, 0, false, false, dt, o.used ? 1 - BODY_KEEPS * this.inCab : 0);
      if (this.inCab > 0) p.low = Math.min(p.low, 1 - BODY_DULLS * this.inCab);
      this.carry(o.line, p, fresh ? p.delay : delay, fresh ? 0 : l, fresh ? 0 : r, outL, outR, this.room.wet, n, 13 + k);
      o.used = false; o.buf.fill(0);
    }
  }

  private inside(outL: Float32Array, outR: Float32Array, n: number, ear: Ear, was: number, dt: number): void {
    const g = Math.sin(this.inCab * Math.PI / 2), g0 = Math.sin(was * Math.PI / 2), { send, room, bodyMem } = this;
    this.yaw = follow(this.yaw, ear.inCab ? ear.yaw : 0, 0.05, dt);
    for (let q = 0; q < PLACES.length; q++) {
      const [name, az, wide] = PLACES[q], a = (Math.sin(az - this.yaw) * wide + 1) * Math.PI / 4, l = Math.cos(a), r = Math.sin(a), pan = this.pans[q], buf = this.cab[name];
      const dl = (l - pan[0]) / n, dr = (r - pan[1]) / n, back = 0.5 - 0.5 * Math.cos(az - this.yaw), low = 1 - 0.55 * back * 0.8;     // from behind it loses its top
      let gl = pan[0], gr = pan[1], mem = bodyMem[q];
      for (let i = 0; i < n; i++, gl += dl, gr += dr) {
        mem += (buf[i] - mem) * low;
        const v = mem * (g0 + (g - g0) * i / n);
        outL[i] += v * gl; outR[i] += v * gr;
        send[i] += v * room.loud * 0.09;
      }
      bodyMem[q] = mem; pan[0] = l; pan[1] = r;
      buf.fill(0);
    }
    // The cab itself: two walls close by.
    const { box } = this, m = box.length, a = Math.round(0.0031 * this.rate), b = Math.round(0.0053 * this.rate);
    for (let i = 0; i < n; i++) {
      const w = (this.boxAt + i) % m, x = (outL[i] + outR[i]) * 0.5, e1 = box[(w - a + m) % m], e2 = box[(w - b + m) % m];
      this.boxMem += (x + 0.22 * e2 - this.boxMem) * 0.35;
      box[w] = this.boxMem;
      outL[i] += e1 * 0.2 * this.inCab; outR[i] += e2 * 0.2 * this.inCab;
    }
    this.boxAt = (this.boxAt + n) % m;
  }
}

/** Rounds off what is too loud, and leaves the rest as it is. */
export function limit(l: Float32Array, r: Float32Array, n: number): void {
  const knee = 0.7, room = 0.98 - knee;
  for (const c of [l, r]) for (let i = 0; i < n; i++) {
    const v = c[i], a = Math.abs(v);
    if (a > knee) c[i] = Math.sign(v) * (knee + room * Math.tanh((a - knee) / room));
  }
}
