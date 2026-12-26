// ─────────────────────────────────────────────────────────────────────────
//  TRAFFIC — the other trains of the timetable, and the signals between them.
//
//  Runs every train of CP's timetable on its path: standing at its platforms to
//  the booked minute, running between them as fast as its Unit and the line let it
//  and no faster than the timetable needs, and stopping for signals like anyone
//  else. The Player's own train is told, not driven: where it is comes in on every
//  tick, it holds track like the others, and they wait for it.
//
//  An empty train stands at its first platform for a while before it leaves, and
//  at its last for a while after, and is then gone: no timetable says where to.
//
//  Pure, like the physics and the runner: seconds in, places on the track out.
// ─────────────────────────────────────────────────────────────────────────

import { createInterlocking } from "./interlocking.ts";
import { teFactor } from "./train-physics.ts";

import type { Aspect, Loop, Movement, Round, Way } from "./interlocking.ts";
import type { TrainPhysics } from "./train-physics.ts";
import type { NetworkSignals } from "../../schemas/types.js";

export interface TrafficCall {
  stop: string;
  name: string;
  /** Metres along the run: the middle of the platform. */
  atM: number;
  /** Where along the run the platform begins and ends. */
  platform?: number[];
  /** Seconds on the traffic's clock; null at the first and at the last. */
  arrS: number | null;
  depS: number | null;
}

export interface TrafficService {
  number: number;
  category: string;
  /** The Unit's id. */
  train: string;
  coupledUnits: number;
  lengthM: number;
  physics: TrainPhysics;
  tilts: boolean;
  /** One, unless it changes ends on the way. */
  runs: { sections: number[]; calls: TrafficCall[] }[];
}

/** Where the Player's train is: metres from the start of the first section of the run it is on. */
export interface PlayerInput {
  run: number;
  noseM: number;
  /** m/s */
  vel: number;
}

/** The next signal ahead of the Player. */
export interface SignalAhead {
  /** Its place in the list in network/signals.json. */
  id: number;
  /** What its plate says, where that is known. */
  name: string | null;
  kind: NetworkSignals["signals"][number]["kind"];
  /** Placed by rule: no source has it here. */
  assumed: boolean;
  aspect: Aspect;
  /** Metres to it; negative where the train has run past it at danger. */
  distanceM: number;
  /** Metres to the signal at danger that the Driver knows of, from this one or from Convel. Null while there is none. */
  stopM: number | null;
}

/** A place on the network: metres from the start of a section, and which way along it. */
export interface Spot { section: number; at: number; facing: 1 | -1 }

export interface OtherTrain {
  service: TrafficService;
  /** m/s */
  vel: number;
  /** The track `backM` metres behind its nose. Off the end of its section where its path begins under it. */
  spot(backM: number): Spot;
}

const KMH = 3.6;
/** Seconds that an empty train stands at its first platform before it leaves, and at its last after it arrives. ASSUMED. */
export const READY_S = 300, GONE_S = 180;
/** Seconds before a train leaves that its starting signal is asked for. ASSUMED. */
const ROUTE_S = 45;
/** Seconds of running, beyond what it needs to stop, for which a train asks for clear signals. ASSUMED. */
const SIGHT_S = 30;
/** Shortest stop of a late train, as the Service runner's. */
const BOARDING_S = 20;
/** Where a train stands before a signal at danger (m). */
const SHORT_M = 10;
/** Seconds early that a train aims to be, and the share of its brake it uses: as the autopilot. */
const EARLY_S = 5, EASY = 0.5;
/** Seconds between two tries for what is not to be had yet. */
const RETRY_S = 2;
/** m/s² that a train asks for clear signals by, as tools/signals.py places distants. */
const BRAKING = 0.5;
/** Signals ahead that Convel tells the Driver of. */
const CONVEL_AHEAD = 5;
const GRID_M = 25, BUFFER_M = 5, UNPOSTED_KMH = 30;

/** Where a train's nose comes to a stand: centred on the platform, or at its far end if the train is longer. */
export function noseAt([lo, hi]: number[], lengthM: number): number {
  return Math.max(lo, Math.min((lo + hi + lengthM) / 2, hi - 2));
}

export interface TrafficOpts {
  signals: NetworkSignals;
  /** Every train there is while this runs, the Player's own among them. */
  services: TrafficService[];
  /** The clock at the start (s): the one the calls are timed by. */
  startS: number;
  /** The train the Player drives, one of `services`. It is never sent another way than its booked one. */
  player?: TrafficService;
}

/** What became of a train. */
export interface TrainRecord {
  service: TrafficService;
  arrivals: { name: string; lateS: number }[];
  /** Where it stood at a signal, and for how long (s). */
  held: { before: string; signal: number; at: number; seconds: number }[];
}

export class Train implements Movement {
  readonly id: number;
  readonly service: TrafficService;
  readonly driven: boolean;
  readonly record: TrainRecord;
  run = 0;
  way!: Way;
  later: Way[] = [];
  rounds: Round[] = [];
  rear = 0; front = 0; stopAt = 0;
  /** The platforms it calls at, along the way it is on, and where its nose stands at each. */
  platforms: number[][] = [];
  noses: number[] = [];
  /** The speed it may do (m/s) every GRID_M, with the braking for what is slower ahead; and the way that is for. */
  allowed: Float32Array = new Float32Array();
  allowedOn: Way | null = null;
  /** The call it is at, or left last. */
  call = 0;
  standing = true;
  leavesS: number;
  noseM = 0;
  /** A second ago. */
  wasM = 0;
  vel = 0;
  /** The speed that uses up the time it has (m/s). */
  cap = Infinity;
  /** A signal has kept it from running as it wanted. */
  checked = false;
  askS = -Infinity;
  private readonly onRound: (t: Train, was: Way, round: Round) => () => void;

  constructor(id: number, service: TrafficService, driven: boolean, onRound: Train["onRound"]) {
    this.id = id;
    this.service = service;
    this.driven = driven;
    this.onRound = onRound;
    this.leavesS = service.runs[0].calls[0].depS!;
    this.record = { service, arrivals: [], held: [] };
  }

  get calls(): TrafficCall[] { return this.service.runs[this.run].calls; }
  get lengthM(): number { return this.service.lengthM; }
  get atEnd(): boolean { return this.call === this.noses.length - 1; }
  get tailM(): number { return this.noseM - this.lengthM; }
  reroute(was: Way, round: Round): () => void { return this.onRound(this, was, round); }
}

export type Traffic = ReturnType<typeof createTraffic>;

export function createTraffic({ signals: plan, services, startS, player }: TrafficOpts) {
  const lock = createInterlocking(plan, services.flatMap((s) => s.runs.map((r) => r.sections)));
  const trains = services.map((s, i) => new Train(i + 1, s, s === player, sentRound));
  const mine = trains.find((t) => t.driven) ?? null;
  let clockS = startS, steppedS = startS;
  const running: Train[] = [];
  /** Still to come, the next one last; and those the start found no room for where they should be. */
  const due = trains.filter((t) => t.service.runs.at(-1)!.calls.at(-1)!.arrS! + GONE_S > startS).sort((a, b) => b.leavesS - a.leavesS);
  let adrift: Train[] = [];

  // ── A train's way ───────────────────────────────────────────────────────
  const laid = new Map<number[], { way: Way; allowed: Map<string, Float32Array> }>();
  function booked(sections: number[]) {
    let known = laid.get(sections);
    if (!known) laid.set(sections, known = { way: lock.lay(sections), allowed: new Map() });
    return known;
  }

  /** Puts the run it is on, over its booked track, in front of it. */
  function takeRun(t: Train): void {
    const { runs, train } = t.service, { sections, calls } = runs[t.run], { way, allowed } = booked(sections);
    if (!allowed.has(train)) allowed.set(train, allowedOver(way, t.service));
    t.way = way;
    t.allowed = allowed.get(train)!;
    t.allowedOn = way;
    t.later = runs.slice(t.run + 1).map((r) => booked(r.sections).way);
    callAt(t, calls.map((c) => c.platform ?? [c.atM, c.atM]));
  }

  const calls = new WeakMap<Way, Map<string, Pick<Train, "platforms" | "noses" | "rounds">>>();
  /** Trains of one Unit on one path call at the same places, so this is worked out once for them all. */
  function callAt(t: Train, platforms: number[][]): void {
    const { train, coupledUnits } = t.service, key = `${train} ${coupledUnits} ${t.run} ${t.later.length}`;
    let known = calls.get(t.way);
    if (!known) calls.set(t.way, known = new Map());
    if (!known.has(key)) known.set(key, callsAt(t, platforms));
    Object.assign(t, known.get(key));
  }

  function callsAt(t: Train, platforms: number[][]): Pick<Train, "platforms" | "noses" | "rounds"> {
    const endM = t.way.begins.at(-1)!, { lengthM } = t.service;
    const noses = platforms.map((p) => Math.min(noseAt(p, lengthM), endM - BUFFER_M));
    const rounds = lock.rounds(t.way, (loop, fromM, toM) => {
      if (loop.before == null && (t.later.length || !platformOn(loop, t, t.calls.length - 1))) return false;
      return platforms.every(([a, b], i) => (a + b) / 2 < fromM || (a + b) / 2 > toM || platformOn(loop, t, i));
    });
    return { platforms, noses, rounds };
  }

  /** The platform a loop has for a call, if it is as good as the booked one. */
  function platformOn(loop: Loop, t: Train, call: number): number[] | null {
    const c = t.calls[call], p = loop.platforms?.find((v) => v.stop === c.stop), need = c.platform ? Math.min(t.service.lengthM, c.platform[1] - c.platform[0]) : 0;
    return p && p.to - p.from > 0.8 * need ? [p.from, p.to] : null;
  }

  /** The signalman has sent it round: what lies beyond is nearer or further by what the loop is shorter or longer. */
  function sentRound(t: Train, was: Way, { after, before, loop }: Round): () => void {
    const { platforms, noses, rounds } = t;
    const fromM = was.begins[after + 1], toM = was.begins[before], shift = (t.way.begins[after + 1 + loop.over.length] ?? Infinity) - toM;
    callAt(t, platforms.map((p, i) => {
      const middle = (p[0] + p[1]) / 2;
      if (middle < fromM) return p;
      return middle > toM ? p.map((m) => m + shift) : platformOn(loop, t, i)!.map((m) => m + fromM);
    }));
    return () => Object.assign(t, { platforms, noses, rounds });
  }

  function allowedOver(way: Way, { physics, tilts }: TrafficService): Float32Array {
    const n = Math.ceil(way.begins.at(-1)! / GRID_M) + 2, v = new Float32Array(n).fill(physics.maxSpeed / KMH);
    way.sections.forEach((i, k) => {
      const s = lock.sections.get(Math.abs(i))!, limits = s.limits ?? [[0, null, null, null]];
      limits.forEach(([from, on, back, slow], j) => {
        const to = limits[j + 1]?.[0] ?? s.lengthM, kmh = (tilts ? null : slow) ?? (i > 0 ? on : back) ?? UNPOSTED_KMH;
        const a = way.begins[k] + (i > 0 ? from! : s.lengthM - to), b = way.begins[k] + (i > 0 ? to : s.lengthM - from!);
        for (let g = Math.floor(a / GRID_M); g <= Math.ceil(b / GRID_M); g++) v[g] = Math.min(v[g], (kmh - 1) / KMH);
      });
    });
    const gain = 2 * EASY * physics.maxBrake * GRID_M;
    for (let g = n - 2; g >= 0; g--) v[g] = Math.min(v[g], Math.sqrt(v[g + 1] ** 2 + gain));
    return v;
  }

  function allowedAt(t: Train, m: number): number {
    if (t.allowedOn !== t.way) { t.allowed = allowedOver(t.way, t.service); t.allowedOn = t.way; }
    const g = Math.max(0, Math.min(t.allowed.length - 1.001, m / GRID_M)), i = Math.floor(g);
    return t.allowed[i] + (g - i) * (t.allowed[i + 1] - t.allowed[i]);
  }

  // ── Speed ───────────────────────────────────────────────────────────────
  const pull = (p: TrainPhysics, v: number) => Math.max(0.03, p.maxAccel * teFactor(p, v * KMH) - p.rolling);

  /** Seconds to its next call at no more than `cap`; or, stopping the clock at `untilS`, where it is then. */
  function runTo(t: Train, cap: number, untilS = Infinity): { s: number; noseM: number; vel: number } {
    const { physics } = t.service, brake = 2 * EASY * physics.maxBrake, toM = t.noses[t.call + 1];
    let v = t.vel, s = 0;
    for (let m = t.noseM; m < toM;) {
      const ds = Math.min(GRID_M, toM - m);
      const next = Math.min(allowedAt(t, m + ds), cap, Math.sqrt(v * v + 2 * pull(physics, v) * ds), Math.sqrt(brake * (toM - m - ds)));
      const dt = (2 * ds) / Math.max(0.5, v + next);
      if (s + dt >= untilS) return { s: untilS, noseM: m + ds * ((untilS - s) / dt), vel: v + (next - v) * ((untilS - s) / dt) };
      s += dt; m += ds; v = next;
    }
    return { s, noseM: toM, vel: 0 };
  }

  /** The speed that brings it to its next call on time; no limit if it is late. */
  function pace(t: Train, nowS: number): void {
    const left = t.calls[t.call + 1].arrS! - EARLY_S - nowS;
    t.cap = Infinity;
    if (runTo(t, Infinity).s >= left) return;
    let lo = 3, hi = t.service.physics.maxSpeed / KMH;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (runTo(t, mid).s > left) lo = mid; else hi = mid;
    }
    t.cap = hi;
  }

  // ── Coming, turning and going ───────────────────────────────────────────
  const startLoops = new Map<number, Loop[]>();
  for (const l of plan.loops) if (l.after == null) startLoops.set(l.before!, [...startLoops.get(l.before!) ?? [], l]);

  const put = (t: Train): boolean => {
    if (!lock.place(t, t.tailM, t.noseM)) return false;
    t.wasM = t.noseM;
    running.push(t);
    return true;
  };

  /** An empty train comes to its first platform, or to another that is free. */
  function comes(t: Train): boolean {
    takeRun(t);
    t.noseM = t.noses[0];
    if (put(t)) return true;
    if (t.driven) return false;
    const { sections, calls } = t.service.runs[0], own = t.platforms;
    for (let k = 1; k < sections.length && t.way.begins[k] < own[0][1] + 3500; k++) {
      for (const loop of startLoops.get(sections[k]) ?? []) {
        const platform = platformOn(loop, t, 0);
        if (!platform || (calls[1] && t.noses[1] < t.way.begins[k])) continue;
        const was = t.way;
        t.way = lock.lay([...loop.over, ...sections.slice(k)]);
        const shift = t.way.begins[loop.over.length] - was.begins[k];
        callAt(t, own.map((p, i) => (i ? p.map((m) => m + shift) : platform)));
        t.noseM = t.noses[0];
        if (put(t)) return true;
        t.way = was;
      }
    }
    return false;
  }

  /** Puts a train where the timetable has it at a moment in the middle of its run. */
  function joins(t: Train, nowS: number): boolean {
    const { runs } = t.service;
    t.run = Math.max(0, runs.findLastIndex((r) => r.calls[0].arrS != null && nowS >= r.calls[0].arrS));
    takeRun(t);
    t.call = Math.max(0, t.calls.findLastIndex((c) => c.arrS != null && nowS >= c.arrS));
    t.noseM = t.noses[t.call];
    t.vel = 0;
    t.leavesS = t.calls[t.call].depS ?? nowS + GONE_S;
    t.standing = t.atEnd || nowS < t.leavesS;
    if (!t.standing) {
      pace(t, t.leavesS);
      const { noseM, vel } = runTo(t, t.cap, nowS - t.leavesS);
      Object.assign(t, { noseM, vel });
    }
    return put(t);
  }

  /** Changes ends: what was its tail now leads. False while the track that way is not free. */
  function turns(t: Train, nowS: number): boolean {
    const was = { run: t.run, noseM: t.noseM };
    lock.leave(t);
    const face = (run: number) => { t.run = run; takeRun(t); };
    face(t.run + 1);
    t.noseM = t.noses[0];
    const done = lock.place(t, t.tailM, t.noseM);
    if (done) {
      Object.assign(t, { call: 0, leavesS: Math.max(t.calls[0].depS!, nowS + BOARDING_S) });
    } else {
      face(was.run);
      t.noseM = was.noseM;
      lock.place(t, t.tailM, t.noseM);
    }
    t.wasM = t.noseM;
    return done;
  }

  // ── Signals ─────────────────────────────────────────────────────────────
  /** Whether it is time to ask for the signal a train may run up to. */
  function asks(t: Train, nowS: number): boolean {
    const g = t.way.main[t.stopAt];
    if (!g || nowS < t.askS) return false;
    const v = allowedAt(t, t.noseM);
    if (g.atM - t.noseM > (v * v) / (2 * BRAKING) + v * SIGHT_S) return false;
    for (let c = t.standing ? t.call : t.call + 1; c < t.noses.length && t.noses[c] <= g.atM; c++) {
      if (c === t.noses.length - 1) return false;
      const leavesS = c === t.call ? t.leavesS : t.calls[c].depS!;
      if (plan.signals[g.id].kind === "starting" && nowS < leavesS - ROUTE_S) return false;
    }
    return true;
  }

  function askFor(t: Train, nowS: number): void {
    while (asks(t, nowS)) if (!lock.clear(t)) t.askS = nowS + RETRY_S;
  }

  // ── One second ──────────────────────────────────────────────────────────
  function step(nowS: number): void {
    adrift = adrift.filter((t) => !joins(t, nowS));
    for (let i = due.length - 1; i >= 0 && due[i].leavesS - READY_S <= nowS; i--) {
      if (nowS >= due[i].askS) { if (comes(due[i])) due.splice(i, 1); else due[i].askS = nowS + RETRY_S; }
    }
    for (let i = running.length - 1; i >= 0; i--) {
      const t = running[i];
      askFor(t, nowS);
      if (!t.driven && !goes(t, nowS)) { lock.leave(t); running.splice(i, 1); }
    }
  }

  /** Moves a train on by a second. False once it is gone. */
  function goes(t: Train, nowS: number): boolean {
    t.wasM = t.noseM;
    if (t.standing) {
      if (t.atEnd && !t.later.length) return nowS < t.leavesS;
      if (t.atEnd && !turns(t, nowS)) return true;
      if (nowS < t.leavesS) return true;
    }
    const { physics } = t.service, brake = EASY * physics.maxBrake, g = t.way.main[t.stopAt], stop = t.noses[t.call + 1];
    const toM = g && g.atM < stop ? g.atM - SHORT_M : stop, left = toM - t.noseM;
    if (toM !== stop && t.vel ** 2 / (2 * brake) > left - 3 * t.vel) t.checked = true;
    if (t.vel === 0 && left < 1) {
      waits(t, g.id);
      return true;
    }
    if (t.standing || (t.checked && toM === stop)) { t.standing = false; t.checked = false; pace(t, nowS); }
    // The speed from which the braking it plans still stops it there, a second from now.
    const stopping = -brake / 2 + Math.sqrt(Math.max(0, brake ** 2 / 4 + 2 * brake * (left - t.vel / 2)));
    const v = Math.max(0, t.vel - physics.maxBrake, Math.min(t.vel + pull(physics, t.vel), t.cap, allowedAt(t, t.noseM + t.vel), stopping));
    t.noseM += (t.vel + v) / 2;
    t.vel = v;
    if (t.noseM > toM - 0.3 || (toM - t.noseM < 1 && v < 0.5)) { t.noseM = toM; t.vel = 0; }
    lock.moved(t, t.tailM, t.noseM);
    if (t.noseM === stop) {
      t.call++;
      t.standing = true;
      const { name, arrS, depS } = t.calls[t.call];
      t.record.arrivals.push({ name, lateS: nowS - arrS! });
      t.leavesS = t.atEnd ? nowS + GONE_S : Math.max(depS!, nowS + BOARDING_S);
    }
    return true;
  }

  function waits(t: Train, signal: number): void {
    const { held } = t.record, last = held.at(-1);
    if (last?.signal === signal && last.at + last.seconds >= steppedS - 1) last.seconds++;
    else held.push({ before: t.calls[t.call + 1].name, signal, at: steppedS, seconds: 1 });
  }

  // ── The Player ──────────────────────────────────────────────────────────
  function follow({ run, noseM, vel }: PlayerInput): void {
    const t = mine;
    if (!t || !running.includes(t)) return;
    if (run !== t.run) { t.noseM = t.noses.at(-1)!; turns(t, clockS); if (run !== t.run) return; }
    const back = noseM < t.noseM - 0.5;
    t.noseM = noseM;
    t.vel = vel;
    if (back) lock.setBack(t, t.tailM);
    const at = t.noses.findLastIndex((m) => noseM > m - 5), stands = at >= 0 && vel < 0.05 && noseM < t.noses[at] + 5;
    if (stands && !(t.standing && t.call === at)) t.leavesS = Math.max(t.calls[at].depS ?? Infinity, clockS + BOARDING_S);
    t.call = Math.max(0, at);
    t.standing = stands;
    const g = t.way.main[t.stopAt];
    if (g && noseM > g.atM) lock.trespass(t, noseM);
    lock.moved(t, t.tailM, noseM);
  }

  function signalAhead(): SignalAhead | null {
    const t = mine;
    if (!t || !running.includes(t)) return null;
    const { main, distant } = t.way, end = main[t.stopAt];
    const past = end && t.noseM > end.atM ? end : null;
    const g = past ?? [main.find((v) => v.atM > t.noseM), distant.find((v) => v.atM > t.noseM)].filter((v) => v != null).sort((a, b) => a.atM - b.atM)[0];
    if (!g) return null;
    const { name = null, kind, assumed = false, system } = plan.signals[g.id], aspect = lock.aspect(g.id);
    const between = main.filter((v) => v.atM > t.noseM && v.atM < (end?.atM ?? 0)).length;
    const told = aspect !== "green" || (plan.systems[system].protection === "convel" && between < CONVEL_AHEAD);
    return { id: g.id, name, kind, assumed, aspect, distanceM: g.atM - t.noseM, stopM: end && told ? end.atM - t.noseM : null };
  }

  // ── From outside ────────────────────────────────────────────────────────
  function spot(t: Train, backM: number): Spot {
    const m = t.wasM + (t.noseM - t.wasM) * Math.min(1, clockS - steppedS) - backM, { begins, sections } = t.way;
    let k = sections.length - 1;
    while (k > 0 && begins[k] > m) k--;
    const i = sections[k], at = m - begins[k];
    return { section: Math.abs(i), at: i > 0 ? at : lock.sections.get(Math.abs(i))!.lengthM - at, facing: i > 0 ? 1 : -1 };
  }

  /** Metres on the network's grid, true to within the bend of a section. */
  function place({ section, at }: Spot): [number, number] {
    const { ends: [ax, ay, bx, by], lengthM } = lock.sections.get(section)!, f = at / lengthM;
    return [ax + f * (bx - ax), ay + f * (by - ay)];
  }

  if (mine && startS > mine.leavesS - READY_S) { due.splice(due.indexOf(mine), 1); if (!comes(mine)) throw new Error(`no room for train ${mine.service.number} at its own platform`); }
  while (due.length && due.at(-1)!.leavesS <= startS) { const t = due.pop()!; if (!joins(t, startS)) adrift.push(t); }

  return {
    /** `dt` seconds on. The Player's train goes in as it is at the end of them. */
    tick(dt: number, me?: PlayerInput): void {
      clockS += dt;
      if (me) follow(me);
      while (steppedS + 1 <= clockS) step(++steppedS);
    },
    signalAhead,
    /** What any signal shows, by its place in the list in network/signals.json. */
    aspect: lock.aspect,
    /** The trains within some metres of a place on the network's grid, without the Player's. */
    near(x: number, y: number, withinM: number): OtherTrain[] {
      return running.filter((t) => {
        if (t.driven) return false;
        const [px, py] = place(spot(t, t.service.lengthM / 2));
        return Math.hypot(px - x, py - y) < withinM;
      }).map((t) => ({ service: t.service, vel: t.vel, spot: (backM) => spot(t, backM) }));
    },
    clockS: () => clockS,
    /** For whoever checks it: every train on the track, and those that have not found room. */
    running: running as readonly Train[],
    waitsFor: lock.waitsFor,
    waiting: () => [...adrift, ...due.filter((t) => t.leavesS < clockS)],
    trains: trains as readonly Train[],
  };
}
