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

import { createInterlocking, isCascais, standFor } from "./interlocking.ts";
import { teFactor } from "./train-physics.ts";

import type { Aspect, Loop, Movement, Round, Way, WaySignal } from "./interlocking.ts";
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
  /** Stands for a person's order to go, given by telephone or to the train. */
  order: boolean;
  aspect: Aspect;
  /** Metres to it; negative where the train has run past it at danger. */
  distanceM: number;
  /** Metres to the signal at danger that the Driver knows of, from this one or from Convel; at sight, to where the train has to stand behind another. Null while there is none. */
  stopM: number | null;
  /** How many main signals stand before that one. */
  between?: number;
  /** Past one at danger, or at sight: metres to the next train on the way, if any. */
  roomM?: number | null;
  /** When it is at danger a train may go past at sight, once it has stood before it so long (s). Null where it may not. */
  standS: number | null;
  /** How much of that is still to come; 0 once the train may go on. */
  leftS: number;
  /** Metres before a signal at danger where the train itself rings, and the Driver has to brake and answer. Null where it does not. */
  ringsM: number | null;
  /** What keeps trains apart there; and whether that is the Cascais line, which has a code of its own. */
  block: NetworkSignals["systems"][number]["block"];
  cascais: boolean;
  /** A home signal to a track that ends. */
  bay?: boolean;
}

/** A speed that signals order, from place to place in metres from the train's nose. */
export interface OrderedSpeed {
  fromM: number; toM: number; kmh: number;
  /** From where on it only holds for the tail. */
  leftM: number;
  /** sight: able to stop within what is seen. caution: after a yellow signal. */
  why: "sight" | "caution";
}

/** Why the signal ahead of the Player is at danger. */
export interface Wait {
  /** Who has the track beyond it, or is to have it first. Null where nobody has: it is only not cleared yet. */
  train: TrafficService | null;
  /** It is not on that track yet, but is to come over it before the Player. */
  first: boolean;
  /** single: it comes the other way over a single line. ahead: it goes the same way. across: it only crosses or joins. */
  how: "single" | "ahead" | "across";
  /** The station it stands at. */
  standsAt: string | null;
  /** The Player's own next stop. */
  to: string;
}

/** A place on the network: metres from the start of a section, and which way along it. */
export interface Spot { section: number; at: number; facing: 1 | -1 }

export interface OtherTrain {
  service: TrafficService;
  /** m/s */
  vel: number;
  /** Metres to where it stops at a station next, and nought while it stands at one. */
  stopM: number;
  /** The track `backM` metres behind its nose. Off the end of its section where its path begins under it. */
  spot(backM: number): Spot;
}

const KMH = 3.6;
/** Seconds that an empty train stands at its first platform before it leaves, and at its last after it arrives. ASSUMED. */
export const READY_S = 300, GONE_S = 180;
/** Seconds before a train leaves that its starting signal is asked for; and in Japan, where it is to be green before the train is at the home signal, if the line is free. ASSUMED. */
const ROUTE_S = 45, SPECIAL_ROUTE_S = 120;
/** Seconds of running, beyond what it needs to stop, for which a train asks for clear signals. ASSUMED. */
const SIGHT_S = 30;
/** However slowly it goes, it asks for a signal this near (m). */
const NEXT_M = 700;
/** Seconds after a train's nose has left a section for its tail to be off it too, and the next one's signals to clear. ASSUMED. */
const CLEAR_S = 45;
/** Shortest stop of a late train, as the Service runner's. */
const BOARDING_S = 20;
/** Where a train stands before a signal at danger (m). */
const SHORT_M = 10;
/** How far before a signal the Player's train can be put back to, having run past it: more than the Service runner does (m). */
const BACK_M = 30;
/** Seconds early that a train aims to be, and the share of its brake it uses: as the autopilot. */
const EARLY_S = 5, EASY = 0.5;
/** Seconds between two tries for a signal, and for a platform to start from. */
const RETRY_S = 3, COME_S = 10;
/** Seconds before it leaves by which an empty train comes to its platform, however busy that is. */
const LATEST_S = 90;
/** m/s² that a train asks for clear signals by, as tools/signals.py places distants. */
const BRAKING = 0.5;
/** Seconds that a train gives way to one that is booked before it and late, before it goes first. ASSUMED. */
export const PATIENCE_S = 300;
/** Seconds after its time that the Player's train can stand with its signal cleared, before it is put back for another. ASSUMED. */
const TAKEN_BACK_S = 120;
/** Seconds that a train waits for a loop to be free rather than take the track that another will need. ASSUMED. */
const LOOP_S = 120;
/** A stop booked for longer than this (s) is there to let another train by; and how far out the time is that a train is reckoned to pass a place where it does not stop. ASSUMED. */
const LONG_S = 100, VAGUE_S = 240;
/** Share of the time between two stops that any train has to spare, and the most time it takes against the quickest. ASSUMED. */
const SPARE = 0.1, DAWDLE = 1.3;
/** However much time it has, a train goes this fast where it may (km/h). ASSUMED. */
const SLOWEST_KMH = 30;
/** Seconds between a train's arrival at its last stop and its leaving as another, for it to be the same train. ASSUMED. */
const TURN_S = [120, 1800];
/** Signals ahead that Convel tells the Driver of. */
const CONVEL_AHEAD = 5;
/** Share of a train that has to stand beside a platform: CP's own calls include platforms this much too short. */
const ENOUGH = 0.6;
/** Track shared with an opposing train that is longer than a station's (m): a single line. */
const SINGLE_M = 800;
/** How near a signal at danger a train stands that waits for it (m), and what it leaves to the train ahead when it comes up to that at sight (m). ASSUMED. */
const NEAR_M = 60, BEHIND_M = 30;
/** km/h at sight, RGS II, 4 and 1.2 of Annex 1. After caution where there is no Convel: at the signal after a yellow distant, and beyond a yellow home signal. 23.3.2 and 23.4. */
const SIGHT_KMH = 30, SIGHT_CASCAIS_KMH = 40, DISTANT_KMH = 45, HOME_KMH = 30;
/** km/h past a home signal at caution in Japan, and metres before a signal at danger where ATS-SW rings for it: docs/signalling-japan.md. */
const CAUTION_KMH = 45, RINGS_M = 500;
/** That a speed holds *at* a signal is taken as over the last metres before it. ASSUMED. */
const GATE_M = 20;
/** How far ahead of the train the speeds are told that signals order (m). */
const ORDERS_M = 4000;
/** Beyond the end of the single line, how far a train that has crossed is still worth a look (m); and how fast one is reckoned to come that has yet to gather speed (m/s). */
const STATION_M = 400, AT_LEAST = 15;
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
  /** The train the Player drives, one of `services`, and where it is if not at its first platform. It is never sent another way than its booked one. */
  player?: TrafficService;
  at?: PlayerInput;
}

/** Along a way, every GRID_M (m/s): what a train may do, with the braking for what is slower ahead; and as fast as CP has any train go there. */
interface Speeds { allowed: Float32Array; timed?: Float32Array }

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
  later: { way: Way; rounds: Round[] }[] = [];
  rounds: Round[] = [];
  rear = 0; front = 0; stopAt = 0;
  /** The platforms it calls at, along the way it is on, and where its nose stands at each. */
  platforms: number[][] = [];
  noses: number[] = [];
  speeds: Speeds = { allowed: new Float32Array() };
  speedsOn: Way | null = null;
  /** The call it is at, or left last. */
  call = 0;
  standing = true;
  leavesS: number;
  noseM = 0;
  /** A second ago. */
  wasM = 0;
  vel = 0;
  /** How many times the speed that CP has trains go it runs at, to use up the time it has. */
  pace = Infinity;
  /** A signal has kept it from running as it wanted. */
  checked = false;
  askS = -Infinity;
  /** Since when it gives way to another at the signal it is at. */
  gives: { signal: number; sinceS: number; to: Train } | null = null;
  /** Since when it waits for a loop, to leave the booked track to another. */
  spares: { signal: number; sinceS: number } | null = null;
  /** When the timetable has it come onto each section, and leave it; and the seconds to spare between one call of a run and the next. */
  times: Map<number, [number, number]> | null = null;
  slack: number[][] = [];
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

export function createTraffic({ signals: plan, services, startS, player, at: begun }: TrafficOpts) {
  const lock = createInterlocking(plan, services.flatMap((s) => s.runs.map((r) => r.sections)));
  const trains = services.map((s, i) => new Train(i + 1, s, s === player, sentRound));
  const mine = trains.find((t) => t.driven) ?? null;
  let clockS = startS, steppedS = startS;
  const running: Train[] = [];
  /** Still to come, the next one last; and those the start found no room for where they should be. */
  const due = trains.filter((t) => t.service.runs.at(-1)!.calls.at(-1)!.arrS! + GONE_S > startS).sort((a, b) => b.leavesS - a.leavesS);
  let adrift: Train[] = [];

  // ── A train's way ───────────────────────────────────────────────────────
  const laid = new Map<number[], { way: Way; speeds: Map<string, Speeds> }>();
  function booked(sections: number[]) {
    let known = laid.get(sections);
    if (!known) laid.set(sections, known = { way: lock.lay(sections), speeds: new Map() });
    return known;
  }

  /** Puts the run it is on in front of it, over its booked track or from another start. */
  function takeRun(t: Train, start?: { way: Way; platforms: number[][] }): void {
    const { runs, train } = t.service, { sections, calls } = runs[t.run], { way, speeds } = booked(sections);
    if (!speeds.has(train)) speeds.set(train, { allowed: allowedOver(way, t.service, callsAt(way, platformsOf(calls), t.service, t.run).noses) });
    t.way = way;
    t.speeds = speeds.get(train)!;
    t.speedsOn = way;
    t.later = runs.slice(t.run + 1).map((r, i) => {
      const other = booked(r.sections).way;
      return { way: other, rounds: callsAt(other, platformsOf(r.calls), t.service, t.run + 1 + i).rounds };
    });
    if (start) t.way = start.way;
    callAt(t, start?.platforms ?? platformsOf(calls));
  }

  interface Start { way: Way; platforms: number[][]; track: number }
  const starts = new Map<number[], Map<string, Start[]>>();
  /** Every track a run can start from, the booked one first; `track` is the section under the middle of the train there. */
  function startsOf(service: TrafficService, run: number): Start[] {
    const { sections, calls } = service.runs[run], { way } = booked(sections), own = platformsOf(calls);
    const key = `${service.train} ${service.coupledUnits}`;
    if (!starts.has(sections)) starts.set(sections, new Map());
    let known = starts.get(sections)!.get(key);
    if (known) return known;
    starts.get(sections)!.set(key, known = []);
    const add = (w: Way, platforms: number[][]) => {
      const middle = noseAt(platforms[0], service.lengthM) - service.lengthM / 2;
      known!.push({ way: w, platforms, track: w.sections[Math.max(0, w.begins.findLastIndex((m) => m <= middle))] });
    };
    add(way, own);
    for (let k = 1; k < sections.length && way.begins[k] < own[0][1] + 3500 && (own[1][0] + own[1][1]) / 2 > way.begins[k]; k++) {
      for (const loop of loopsBefore.get(sections[k]) ?? []) {
        // The file lists where a train can start; one that only changes ends here can go on from any loop.
        if (!run && loop.after != null) continue;
        const platform = platformOn(loop, service, calls[0]);
        if (!platform) continue;
        const other = lock.lay([...loop.over, ...sections.slice(k)]), shift = other.begins[loop.over.length] - way.begins[k];
        add(other, own.map((p, i) => (i ? p.map((m) => m + shift) : platform)));
      }
    }
    return known;
  }

  /** Where a run that ends on a loop goes on from after changing ends; undefined if it cannot. */
  function goesOnFrom(service: TrafficService, run: number, loop: Loop): Start | undefined {
    const p = platformOn(loop, service, service.runs[run].calls.at(-1)!);
    if (!p) return undefined;
    const { begins } = lock.lay(loop.over), track = -loop.over[Math.max(0, begins.findLastIndex((m) => m <= (p[0] + p[1]) / 2))];
    return startsOf(service, run + 1).find((v) => v.track === track);
  }

  const platformsOf = (calls: TrafficCall[]) => calls.map((c) => c.platform ?? [c.atM, c.atM]);

  type Halts = Pick<Train, "platforms" | "noses" | "rounds">;
  const halts = new WeakMap<Way, Map<string, Halts>>();
  const callAt = (t: Train, platforms: number[][]): void => { Object.assign(t, callsAt(t.way, platforms, t.service, t.run)); };

  /** Trains of one Unit on one path call at the same places, so this is worked out once for them all. */
  function callsAt(way: Way, platforms: number[][], service: TrafficService, run: number): Halts {
    const key = `${service.train} ${service.coupledUnits} ${run}`;
    let known = halts.get(way);
    if (!known) halts.set(way, known = new Map());
    let here = known.get(key);
    if (!here) {
      const { calls } = service.runs[run], endM = way.begins.at(-1)!;
      const noses = platforms.map((p) => Math.min(noseAt(p, service.lengthM), endM - BUFFER_M));
      const rounds = lock.rounds(way, (loop, fromM, toM) => {
        if (toM === endM && !(run < service.runs.length - 1 ? goesOnFrom(service, run, loop) : platformOn(loop, service, calls.at(-1)!))) return false;
        return platforms.every(([a, b], i) => (a + b) / 2 < fromM || (a + b) / 2 > toM || platformOn(loop, service, calls[i]));
      });
      known.set(key, here = { platforms, noses, rounds });
    }
    return here;
  }

  /** The platform a loop has for a call, if it is long enough. */
  function platformOn(loop: Loop, { lengthM }: TrafficService, c: TrafficCall): number[] | null {
    const p = loop.platforms?.find((v) => v.stop === c.stop), need = c.platform ? Math.min(lengthM, c.platform[1] - c.platform[0]) : 0;
    return p && p.to - p.from >= ENOUGH * need ? [p.from, p.to] : null;
  }

  /** The signalman has sent it round: what lies beyond is nearer or further by what the loop is shorter or longer. */
  function sentRound(t: Train, was: Way, { after, before, loop }: Round): () => void {
    const { platforms, noses, rounds, later } = t;
    const next = before === was.sections.length && later.length ? goesOnFrom(t.service, t.run, loop) : undefined;
    if (next) t.later = [{ way: next.way, rounds: callsAt(next.way, next.platforms, t.service, t.run + 1).rounds }, ...later.slice(1)];
    const fromM = was.begins[after + 1], toM = was.begins[before], shift = (t.way.begins[after + 1 + loop.over.length] ?? Infinity) - toM;
    callAt(t, platforms.map((p, i) => {
      const middle = (p[0] + p[1]) / 2;
      if (middle < fromM) return p;
      return middle > toM ? p.map((m) => m + shift) : platformOn(loop, t.service, t.calls[i])!.map((m) => m + fromM);
    }));
    t.checked = true;                                           // the loop can be slower
    return () => Object.assign(t, { platforms, noses, rounds, later });
  }

  function allowedOver(way: Way, { physics, tilts }: TrafficService, noses: number[]): Float32Array {
    const n = Math.ceil(way.begins.at(-1)! / GRID_M) + 2, v = new Float32Array(n).fill(physics.maxSpeed / KMH);
    for (const { fromM, toM } of boardsOn(way, noses)) for (let g = Math.floor(fromM / GRID_M); g <= Math.ceil(toM / GRID_M); g++) v[g] = Math.min(v[g], (SIGHT_KMH - 1) / KMH);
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

  /** Where trains go at sight into the stations of simplified lines: from the board to where they stand. RGS II, 22.2.6. */
  const boardsOn = ({ main, distant, begins }: Way, noses: number[]): { fromM: number; toM: number }[] => distant.filter(({ id }) => plan.signals[id].kind === "home")
    .map(({ atM }) => ({ fromM: atM, toM: noses.find((m) => m > atM) ?? main.find((g) => g.atM > atM)?.atM ?? begins.at(-1)! }));

  // ── Speed ───────────────────────────────────────────────────────────────
  /** How many times as long as it needs the quickest of CP's trains takes over a section. That tells of slow running that the map does not have. */
  const slower = new Map<number, number>();
  /** The pace that is as fast as any train may go anywhere. */
  let flatOut = 1;
  function compareTimes(): void {
    for (const s of services) for (const ghost of ghosts(s)) {
      const { way: { begins, sections }, noses, calls } = ghost, quickest = quickestOf(ghost);
      let k = 0;
      for (let c = 0; c < noses.length - 1; c++) {
        const times = Math.max(1, (calls[c + 1].arrS! - calls[c].depS!) / quickest[c]);
        while (begins[k + 1] <= noses[c]) k++;
        for (let n = k; n < sections.length && begins[n] < noses[c + 1]; n++) slower.set(sections[n], Math.min(slower.get(sections[n]) ?? Infinity, times));
      }
    }
    flatOut = Math.max(1, ...slower.values());
  }

  /** A train at the start of each of its runs in turn, to try things out with. */
  function* ghosts(service: TrafficService): Generator<Train> {
    const ghost = new Train(0, service, true, () => () => {});
    for (; ghost.run < service.runs.length; ghost.run++) { takeRun(ghost); yield ghost; }
  }

  const legs = new WeakMap<number[], number[]>();
  /** The least seconds from each call to the next. Trains of one Unit on one path share their `noses`, and so these. */
  function quickestOf(ghost: Train): number[] {
    const { noses } = ghost;
    let known = legs.get(noses);
    if (!known) legs.set(noses, known = noses.slice(1).map((_, call) => runTo(Object.assign(ghost, { call, noseM: noses[call], vel: 0 }), Infinity).s));
    return known;
  }

  function timedOver({ sections, begins }: Way, allowed: Float32Array): Float32Array {
    const v = allowed.slice();
    sections.forEach((i, k) => {
      for (let g = Math.floor(begins[k] / GRID_M); g <= Math.ceil(begins[k + 1] / GRID_M); g++) v[g] = Math.min(v[g], allowed[g] / (slower.get(i) ?? 1));
    });
    return v;
  }

  const between = (list: Float32Array, g: number): number => { const i = Math.floor(g); return list[i] + (g - i) * (list[i + 1] - list[i]); };

  /** The speed for a train at a place on its way, at so many times the one that CP has trains go there. */
  function speedAt(t: Train, m: number, pace: number): number {
    if (t.speedsOn !== t.way) { t.speeds = { allowed: allowedOver(t.way, t.service, t.noses) }; t.speedsOn = t.way; }
    const { speeds } = t, g = Math.max(0, Math.min(speeds.allowed.length - 1.001, m / GRID_M)), most = between(speeds.allowed, g);
    return pace === Infinity ? most : Math.min(most, Math.max(SLOWEST_KMH / KMH, pace * between(speeds.timed ??= timedOver(t.way, speeds.allowed), g)));
  }

  const pull = (p: TrainPhysics, v: number) => Math.max(0.03, p.maxAccel * teFactor(p, v * KMH) - p.rolling);

  /** Seconds to its next call at a `pace`; or, stopping the clock at `untilS`, where it is then. `passes` hears of every step. */
  function runTo(t: Train, pace: number, untilS = Infinity, passes?: (noseM: number, s: number) => void): { s: number; noseM: number; vel: number } {
    const { physics } = t.service, brake = 2 * EASY * physics.maxBrake, toM = t.noses[t.call + 1];
    let v = t.vel, s = 0;
    for (let m = t.noseM; m < toM;) {
      const ds = Math.min(GRID_M, toM - m);
      const next = Math.min(speedAt(t, m + ds, pace), Math.sqrt(v * v + 2 * pull(physics, v) * ds), Math.sqrt(brake * (toM - m - ds)));
      const dt = (2 * ds) / Math.max(0.5, v + next);
      if (s + dt >= untilS) return { s: untilS, noseM: m + ds * ((untilS - s) / dt), vel: v + (next - v) * ((untilS - s) / dt) };
      s += dt; m += ds; v = next;
      passes?.(m, s);
    }
    return { s, noseM: toM, vel: 0 };
  }

  const setPace = (t: Train, nowS: number): void => { t.pace = paced(t, t.calls[t.call + 1].arrS! - EARLY_S - nowS); };

  /** The pace that takes it to its next call in the seconds that are left; as fast as it may if there are too few. With far too many it goes on, and waits there if others can pass it. */
  function paced(t: Train, leftS: number): number {
    const quickest = runTo(t, Infinity).s, there = t.noses[t.call + 1], { begins } = t.way;
    const passable = t.call + 2 < t.noses.length && t.rounds.some((r) => begins[r.after + 1] < there && there < begins[r.before]);
    const left = passable ? Math.min(leftS, Math.max(quickest * DAWDLE, quickest + LONG_S)) : leftS;
    if (quickest >= left) return Infinity;
    let lo = 0, hi = flatOut;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      if (runTo(t, mid).s > left) lo = mid; else hi = mid;
    }
    return hi;
  }

  // ── Coming, turning and going ───────────────────────────────────────────
  const loopsBefore = new Map<number, Loop[]>();
  for (const l of plan.loops) if (l.before != null) loopsBefore.set(l.before, [...loopsBefore.get(l.before) ?? [], l]);

  const put = (t: Train): boolean => {
    if (!lock.place(t, t.tailM, t.noseM)) return false;
    t.wasM = t.noseM;
    running.push(t);
    timesOf(t);                                                 // now, one by one, rather than all when the first train asks
    return true;
  };

  /** An empty train comes to its first platform, or to another that is free. With `track`, only to the one on that section. */
  function comes(t: Train, nowS: number, track?: number): boolean {
    t.run = 0;
    const all = startsOf(t.service, 0).filter((v) => !track || v.track === track);
    // Rather to one that nobody else has to have meanwhile; or later, if whoever that is will be gone in time.
    const until = t.driven ? all.map(() => -Infinity) : all.map((v) => neededUntil(t, v.track, nowS, t.leavesS));
    const quiet = all.filter((_, i) => until[i] < nowS), later = until.some((s) => s < t.leavesS - LATEST_S);
    return (quiet.length || track || later ? quiet : all).some((start) => {
      takeRun(t, start);
      t.noseM = t.noses[0];
      return put(t);
    });
  }

  /** Until when trains that are booked over a track in the time, and have no way round it, need it. */
  function neededUntil(t: Train, track: number, fromS: number, toS: number): number {
    let until = -Infinity;
    for (const o of running) {
      const over = o === t ? null : comesOver(o, track, fromS);
      if (!over || over.inS > toS || over.offS < fromS) continue;
      const k = o.way.sections.findIndex((i) => i === track || i === -track);
      if (o.driven || !o.rounds.some((r) => r.fits && r.after < k && k < r.before)) until = Math.max(until, over.offS);
    }
    return until;
  }

  /** A train that has come to its last stop leaves again as the next one of its kind from there. */
  function turnsRound(t: Train, nowS: number): boolean {
    const { service } = t, { stop } = t.calls.at(-1)!;
    const next = due.findLastIndex(({ service: s, driven, leavesS }) => !driven && s.runs[0].calls[0].stop === stop && s.train === service.train
      && s.coupledUnits === service.coupledUnits && leavesS >= nowS + TURN_S[0] && leavesS <= nowS + TURN_S[1]);
    if (next < 0) return false;
    lock.leave(t);
    if (comes(due[next], nowS, -under(t))) { due.splice(next, 1); return true; }
    lock.place(t, t.tailM, t.noseM);
    return false;
  }

  /** An empty train that has ended, or has long to wait, goes from a track that another needs. */
  function makesRoom(t: Train, nowS: number): void {
    for (const o of lock.around(t) as Train[]) {
      const ended = o.atEnd && !o.later.length, waits = o.run === 0 && o.call === 0 && o.leavesS - nowS > READY_S;
      if (o.driven || !o.standing || !(ended || waits)) continue;
      lock.leave(o);
      running.splice(running.indexOf(o), 1);
      if (waits) due.splice(due.findLastIndex((d) => d.leavesS >= o.leavesS) + 1, 0, o);
    }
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
      setPace(t, t.leavesS);
      const { noseM, vel } = runTo(t, t.pace, nowS - t.leavesS);
      Object.assign(t, { noseM, vel });
    }
    return put(t);
  }

  /** A train that was put down in the middle of its run asks for its signals. It comes no faster than it can stop for the one at danger, or than the way it is sent allows. */
  function setsOff(t: Train, nowS: number): void {
    askFor(t, nowS);
    if (t.driven) return;
    const leftM = (t.way.main[t.stopAt]?.atM ?? Infinity) - SHORT_M - t.noseM;
    t.vel = Math.min(t.vel, speedAt(t, t.noseM, Infinity), Math.sqrt(2 * EASY * t.service.physics.maxBrake * Math.max(0, leftM)));
  }

  /** Changes ends: what was its tail now leads. False while the track that way is not free. */
  function turns(t: Train, nowS: number): boolean {
    const was = { run: t.run, way: t.way, platforms: t.platforms, noseM: t.noseM }, track = -under(t);
    lock.leave(t);
    t.run++;
    takeRun(t, startsOf(t.service, t.run).find((v) => v.track === track));
    t.noseM = t.noses[0];
    const done = lock.place(t, t.tailM, t.noseM);
    if (done) {
      Object.assign(t, { call: 0, leavesS: Math.max(t.calls[0].depS!, nowS + BOARDING_S) });
    } else {
      t.run = was.run;
      takeRun(t, was);
      t.noseM = was.noseM;
      lock.place(t, t.tailM, t.noseM);
    }
    t.wasM = t.noseM;
    return done;
  }

  // ── Signals ─────────────────────────────────────────────────────────────
  /** Whether a signal is the starting signal of the station a train stands at, and not of a later one. */
  const isStarting = (t: Train, g: WaySignal): boolean => plan.signals[g.id].kind === "starting" && t.way.main.find((v) => v.atM > t.noseM) === g;

  const isSpecial = ({ id }: Pick<WaySignal, "id">): boolean => plan.systems[plan.signals[id].system].block === "special-automatic";

  /** Whether it is time to ask for the signal a train may run up to. */
  function asks(t: Train, nowS: number): boolean {
    const g = t.way.main[t.stopAt];
    if (!g || nowS < t.askS) return false;
    // How fast the Player will be is not known. It is not to see a signal that holds it back only because the next has not been asked for.
    const v = Math.min(speedAt(t, t.noseM, t.pace), t.driven ? Infinity : t.vel + 10), starts = t.standing && isStarting(t, g);
    const far = g.atM - t.noseM > Math.max(NEXT_M, (v * v) / (2 * BRAKING) + v * SIGHT_S);
    if (!starts && far && !(t.driven && lock.toldFrom(t) - t.noseM < v * SIGHT_S)) return false;
    for (let c = t.standing ? t.call : t.call + 1; c < t.noses.length && t.noses[c] <= g.atM; c++) {
      if (c === t.noses.length - 1) return false;
      const leavesS = c === t.call ? t.leavesS : t.calls[c].depS!;
      if ((!t.driven || plan.signals[g.id].kind === "starting") && nowS < leavesS - (isSpecial(g) ? SPECIAL_ROUTE_S : ROUTE_S)) return false;
    }
    return true;
  }

  function askFor(t: Train, nowS: number): void {
    const spare = (way: Way, fromM: number, toM: number, round?: Round): boolean => {
      if (!isWanted(t, way, fromM, toM, nowS, round)) return false;
      const signal = t.way.main[t.stopAt].id;
      if (t.spares?.signal !== signal) t.spares = { signal, sinceS: nowS };
      makesRoom(t, nowS);
      return nowS - t.spares.sinceS < LOOP_S;
    };
    while (asks(t, nowS)) {
      if (givesWay(t, nowS)) t.askS = nowS + RETRY_S;
      else if (!lock.clear(t, spare)) {
        makesRoom(t, nowS);
        if (!takesBack(t, nowS) || !lock.clear(t, spare)) t.askS = nowS + RETRY_S;
      }
    }
  }

  /** Whether the Player's train, which was given the track ahead and does not leave, has to give it up for this one. */
  function takesBack(t: Train, nowS: number): boolean {
    if (!mine || t === mine || !mine.standing || nowS < mine.leavesS + TAKEN_BACK_S) return false;
    const { on, lockedIn } = lock.waitsFor(t);
    return (on.includes(mine) || lockedIn.includes(mine)) && lock.takeBack(mine, mine.noseM);
  }

  // ── The booked order ────────────────────────────────────────────────────
  /** When the timetable has a train on each section it runs over: the same running as `pace` would have. */
  function timesOf(t: Train): Map<number, [number, number]> {
    if (t.times) return t.times;
    const times = t.times = new Map<number, [number, number]>();
    for (const ghost of ghosts(t.service)) {
      const { way: { begins, sections }, noses, calls } = ghost, at: number[] = [calls[0].depS!], quickest = quickestOf(ghost);
      t.slack[ghost.run] = quickest.map((s, c) => calls[c + 1].arrS! - calls[c].depS! - s);
      let k = 1;
      for (let c = 0; c < noses.length - 1; c++) {
        const leavesS = calls[c].depS!, left = calls[c + 1].arrS! - leavesS;
        Object.assign(ghost, { call: c, noseM: noses[c], vel: 0 });
        const marks: number[] = [];
        const { s } = runTo(ghost, paced(ghost, left), Infinity, (m, s) => { while (k + marks.length < begins.length && begins[k + marks.length] <= m) marks.push(s); });
        for (const m of marks) at[k++] = leavesS + m * Math.min(1, left / s);
      }
      while (k < begins.length) at[k++] = calls.at(-1)!.arrS! + GONE_S;
      sections.forEach((i, n) => times.set(i, [at[n], at[n + 1]]));
    }
    return times;
  }

  /** How late a train is where it is now (s); early is 0. */
  function lateBy(t: Train, nowS: number): number {
    if (t.standing) return Math.max(0, nowS - t.calls[t.call].depS!);
    const { begins, sections } = t.way, k = sectionAt(t, t.noseM), on = timesOf(t).get(sections[k]);
    if (!on) return 0;
    return Math.max(0, nowS - on[0] - ((t.noseM - begins[k]) / (begins[k + 1] - begins[k])) * (on[1] - on[0]));
  }

  /** Whether a train has still to come over a section, in either direction, and when it will be off it. One that changes ends there comes over it both ways, and stands on it in between. */
  function comesOver(t: Train, section: number, nowS: number): { bookedS: number; inS: number; offS: number; against: boolean } | null {
    let first: ReturnType<typeof comesOver> = null;
    for (const i of [section, -section]) {
      const on = timesOf(t).get(i), k = on ? t.way.sections.indexOf(i) : -1;
      if (!on || (k >= 0 ? t.way.begins[k] < t.noseM : !t.later.some(({ way }) => way.sections.includes(i)))) continue;
      const late = lateBy(t, nowS);
      const here = { bookedS: on[i === section ? 0 : 1], inS: on[0] + late, offS: on[1] + late, against: i !== section };
      first = first ? { ...(here.inS < first.inS ? here : first), offS: Math.max(here.offS, first.offS) } : here;
    }
    return first;
  }

  /** The sections of a way beyond the first switch between two places on it. */
  function beyondSwitch({ begins, sections }: Way, fromM: number, toM: number): number[] {
    const first = begins.findIndex((m) => m > fromM + 0.1);
    return sections.slice(first, begins.findIndex((m) => m >= toM));
  }

  /**
   * Whether a train is booked to wait for another at or after the last stop it makes by a moment: it stands longer than its
   * passengers need, or has more time to the next than it can use. If so, how much longer it could stand there (s); else 0.
   */
  function standsLong(t: Train, byS: number): number {
    timesOf(t);
    const c = t.calls.findLastIndex(({ depS }) => depS !== null && depS <= byS), next = t.calls[c + 1];
    if (c < 0 || !next) return 0;
    const { arrS, depS } = t.calls[c], spare = Math.max(1, t.slack[t.run][c] - SPARE * (next.arrS! - depS!));
    return (arrS === null ? 0 : depS! - arrS) + spare > LONG_S ? spare : 0;
  }

  /** When it is booked to leave the last stop it makes before a place on its way. */
  const leftS = (t: Train, m: number): number => t.calls[Math.max(0, t.noses.findLastIndex((n) => n <= m))].depS ?? -Infinity;

  /** Whether another is ahead at the last place that both run over. */
  function aheadInTheEnd(o: Train, t: Train): boolean {
    const mineS = timesOf(t), theirs = timesOf(o), last = t.way.sections.findLast((i) => mineS.has(i) && theirs.has(i));
    return last !== undefined && theirs.get(last)![0] < mineS.get(last)![0];
  }

  /** Whether the timetable has one train over a place before another, by the times it is reckoned to have them there. */
  function isFirst(o: Train, oS: number, t: Train, tS: number, against: boolean): boolean {
    const mine = standsLong(t, tS + 1), theirs = standsLong(o, oS + 1);
    if (mine && oS >= tS && oS - tS < VAGUE_S + mine && (against || aheadInTheEnd(o, t))) return true;
    if (theirs && tS >= oS && tS - oS < VAGUE_S + theirs && (against || aheadInTheEnd(t, o))) return false;
    return oS < tS;
  }

  /** Whether a train is kept at a signal itself, and not about to come. */
  function isHeld(t: Train, nowS: number): boolean {
    const last = t.record.held.at(-1);
    return !!last && last.seconds >= 10 && last.at + last.seconds >= nowS - 2;
  }

  /** How long the Player's train can wait at a signal and still be at the next stop beyond it on time (s). */
  function timeInHand(t: Train, g: WaySignal, nowS: number): number {
    const c = Math.max(t.call, t.noses.findLastIndex((m) => m <= g.atM)), next = t.calls[c + 1];
    if (!next) return 0;
    const quickest = c === t.call ? runTo(t, Infinity).s : next.arrS! - t.calls[c].depS! - t.slack[t.run][c];
    return next.arrS! - nowS - (1 + SPARE) * quickest;
  }

  /** Whether another train is booked before this one over the track it asks for, and close enough to be let go first. */
  function givesWay(t: Train, nowS: number): boolean {
    const g = t.way.main[t.stopAt];
    if (plan.signals[g.id].kind === "block") return false;
    const patience = t.driven ? timeInHand(t, g, nowS) : PATIENCE_S + standsLong(t, leftS(t, g.atM));
    if (t.driven) t.gives = null;
    else if (t.gives && t.gives.signal === g.id && nowS - t.gives.sinceS > patience) return false;
    // Each is judged where it leaves the track they share: an opposing one has then come through all of it.
    const mineS = timesOf(t), judged = new Set<Train>();
    for (const i of beyondSwitch(t.way, g.atM, t.way.main[t.stopAt + 1]?.atM ?? t.way.begins.at(-1)!)) {
      const on = mineS.get(i);
      if (!on) continue;
      for (const o of running) {
        if (o === t || (o.atEnd && !o.later.length) || isHeld(o, nowS) || judged.has(o)) continue;
        const over = comesOver(o, i, nowS);
        if (!over) continue;
        judged.add(o);
        if (over.offS - nowS > patience) continue;
        if (!isFirst(o, over.bookedS, t, on[0], over.against) || !lock.getsPast(o, t) || isGoneBefore(t, o, i, nowS)) continue;
        t.gives = { signal: g.id, sinceS: t.gives?.signal === g.id ? t.gives.sinceS : nowS, to: o };
        return true;
      }
    }
    return false;
  }

  /** Whether a train that goes now is off the track it shares with another before that one comes to it: from a section on, to the next place where that one gets by. */
  function isGoneBefore(t: Train, o: Train, section: number, nowS: number): boolean {
    const mineS = timesOf(t), theirs = timesOf(o), way = t.way.sections, late = lateBy(t, nowS), behind = lateBy(o, nowS), sign = theirs.has(section) ? 1 : -1;
    for (let k = way.indexOf(section); k < way.length && theirs.has(sign * way[k]) && mineS.has(way[k]); k++) {
      if (letsBy(t, k, sign < 0)) return true;
      if (mineS.get(way[k])![1] + late + CLEAR_S > theirs.get(sign * way[k])![0] + behind) return false;
    }
    return true;
  }

  /** Whether another can get by a train on a section ahead: an opposing one at any loop, one that follows only where the train is booked to stand for long. */
  function letsBy(t: Train, k: number, against: boolean): boolean {
    const { begins } = t.way, stands = t.calls.some(({ arrS, depS }, c) => arrS !== null && depS! - arrS > LONG_S && t.noses[c] > begins[k] && t.noses[c] <= begins[k + 1]);
    return (against || stands) && t.rounds.some((r) => r.fits && r.from >= t.front && r.after < k && k < r.before);
  }

  /** Whether the Player, who keeps to the booked track, or a train that runs through without a stop, will want a block while this train is on it. A loop is only left to the Player, and only if it would stand where the Player has to run. */
  function isWanted(t: Train, way: Way, fromM: number, toM: number, nowS: number, round?: Round): boolean {
    const { begins } = t.way, onLoop = round ? t.platforms.findIndex(([a, b]) => (a + b) / 2 > begins[round.after + 1] && (a + b) / 2 < begins[round.before]) : -1;
    const call = onLoop < 0 ? t.noses.findLastIndex((m) => m > fromM && m <= toM) : onLoop, stop = t.calls[call], leavesS = stop ? stop.depS ?? nowS + GONE_S : nowS;
    const standsM = onLoop < 0 ? toM : begins[round!.after + 1] + noseAt(platformOn(round!.loop, t.service, stop)!, t.lengthM);
    // It can also have the time to wait where it does not call: some passing loops have no platform.
    const spare = standsLong(t, stop ? leavesS : leftS(t, fromM)), untilS = Math.max(nowS + 60, leavesS) + (spare ? VAGUE_S + spare : 30);
    // On a simplified line it is given its track in a station when it sets out for there: a Player who comes the other way finds its own free, however late.
    const early = plan.systems[plan.signals[t.way.main[t.stopAt].id].system].block === "simplified";
    const track = round ? way.sections.filter((_, k) => way.begins[k + 1] > Math.min(standsM, toM) - t.lengthM && way.begins[k] < Math.max(standsM, toM)) : beyondSwitch(way, fromM, toM);
    return track.some((i) => running.some((o) => {
      if (o === t || (!o.driven && (round || (stop ? o.calls.some((c) => c.stop === stop.stop) : !spare)))) return false;
      const over = comesOver(o, i, nowS);
      return over !== null && (over.inS < untilS || (o.driven && over.against && early)) && over.offS > nowS && (!!stop || over.against || aheadInTheEnd(o, t));
    }));
  }

  // ── One second ──────────────────────────────────────────────────────────
  function step(nowS: number): void {
    adrift = adrift.filter((t) => { if (!joins(t, nowS)) return true; setsOff(t, nowS); return false; });
    // One new train a second: laying its way is the longest thing done here.
    const next = due.findLastIndex((t) => t.leavesS - READY_S > nowS) + 1, i = due.findLastIndex((t, k) => k >= next && nowS >= t.askS);
    if (i >= next && i >= 0) { if (comes(due[i], nowS)) due.splice(i, 1); else due[i].askS = nowS + COME_S; }
    for (const t of [...running]) {
      if (!running.includes(t)) continue;                       // it has just made room
      askFor(t, nowS);
      if (!t.driven && !goes(t, nowS)) { lock.leave(t); running.splice(running.indexOf(t), 1); }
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
    // Nobody leaves a platform while the starting signal is at danger.
    if (t.standing && toM !== stop && isStarting(t, g)) {
      waits(t, g.id);
      return true;
    }
    const slows = toM !== stop && t.vel ** 2 / (2 * brake) > left - 3 * t.vel;
    if (slows) t.checked = true;
    if (t.vel === 0 && left < 1 && toM !== stop) {
      waits(t, g.id);
      return true;
    }
    if (t.standing || (t.checked && !slows)) { t.standing = false; t.checked = false; setPace(t, nowS); }
    // The speed from which the braking it plans still stops it there, a second from now.
    const stopping = -brake / 2 + Math.sqrt(Math.max(0, brake ** 2 / 4 + 2 * brake * (left - t.vel / 2)));
    const v = Math.max(0, t.vel - physics.maxBrake, Math.min(t.vel + pull(physics, t.vel), speedAt(t, t.noseM + t.vel, t.pace), stopping));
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
      if (t.atEnd && !t.later.length && turnsRound(t, nowS)) return false;
    }
    return true;
  }

  function waits(t: Train, signal: number): void {
    const { held } = t.record, last = held.at(-1);
    if (last?.signal === signal && last.at + last.seconds >= steppedS - 1) last.seconds++;
    else held.push({ before: t.calls[t.call + 1].name, signal, at: steppedS, seconds: 1 });
  }

  // ── The Player ──────────────────────────────────────────────────────────
  /** How long the Player's train has stood at the signal at danger ahead of it, and whether it may go past at sight. */
  let waited = { signal: -1, s: 0, goes: false };
  /** It runs at sight since one signal and until its tail is past another (m). */
  let sight: { fromM: number; toM: number; kmh: number } | null = null;
  /** The distant signal it passed at caution last, and the main signal that one spoke of (m). */
  let warnedAtM = -1;
  /** From a home signal that it passed at caution in Japan to where it stands next (m). */
  let slowed: { fromM: number; toM: number } | null = null;

  function standsAt(t: Train, g: WaySignal, dt: number): void {
    if (waited.signal !== g.id) waited = { signal: g.id, s: 0, goes: false };
    const needS = standNow(g);
    if (needS === null || (waited.goes && waited.s >= needS)) return;
    const stands = t.vel < 0.05 && g.atM - t.noseM < NEAR_M && lock.aspect(g.id) === "red";
    waited.s = stands ? waited.s + dt : 0;
    waited.goes = waited.s >= needS && (stands || needS === 0) && lock.canFollow(t);
  }
  /** Whether it is on the block of another at sight. */
  const isBehind = (t: Train): boolean => sight !== null && sight.fromM === t.way.main[t.stopAt]?.atM;
  const mayGo = (t: Train): boolean => waited.goes && waited.signal === t.way.main[t.stopAt]?.id;
  const sightFrom = (t: Train, g: WaySignal) => ({ fromM: g.atM, toM: nextMain(t, g.atM) + t.lengthM, kmh: isCascais(plan, plan.signals[g.id]) ? SIGHT_CASCAIS_KMH : SIGHT_KMH });
  /** On the Cascais line a train that runs at sight already need not stand again: 3.4.3 of Annex 1. */
  const standNow = ({ id }: Pick<WaySignal, "id">): number | null => (sight && standFor(plan, plan.signals[id]) !== null && isCascais(plan, plan.signals[id]) ? 0 : standFor(plan, plan.signals[id]));

  /** The Player has changed ends, but the track that way is still somebody else's. */
  let turning: PlayerInput | null = null;
  function follow({ run, noseM, vel }: PlayerInput, dt: number): void {
    const t = mine;
    if (!t || !running.includes(t)) return;
    turning = null;
    if (run !== t.run) {
      t.noseM = t.noses.at(-1)!;
      if (!turns(t, clockS)) { turning = { run, noseM, vel }; return; }
      sight = null; warnedAtM = -1; slowed = null;
    }
    const back = noseM < t.noseM - 0.5;
    for (const d of t.way.distant) if (d.atM >= t.noseM && d.atM < noseM && isCaution(d)) warnedAtM = nextMain(t, d.atM);
    for (const v of t.way.main) if (v.atM >= t.noseM && v.atM < noseM && slowsPast(v)) slowed = slowFrom(t, v);
    t.noseM = noseM;
    t.vel = vel;
    if (back) lock.setBack(t, t.tailM);
    const at = t.noses.findLastIndex((m) => noseM > m - 5), stands = at >= 0 && vel < 0.05 && noseM < t.noses[at] + 5;
    if (stands && !(t.standing && t.call === at)) t.leavesS = Math.max(t.calls[at].depS ?? Infinity, clockS + BOARDING_S);
    // In the last metres before a stop it has not been there yet.
    t.call = Math.max(0, stands || t.call === at || noseM > t.noses[at] ? at : at - 1);
    t.standing = stands;
    const g = t.way.main[t.stopAt], past = g && noseM > g.atM;
    if (g && !past) standsAt(t, g, dt);
    if (sight && noseM > sight.toM) sight = null;
    if (past && mayGo(t)) { sight = sightFrom(t, g); waited.goes = false; }
    // It keeps the track that it can be put back on: before a signal it has run past, and a little of what is behind it at sight.
    const keptM = past && !isBehind(t) ? Math.min(t.tailM, g.atM - BACK_M - t.lengthM) : sight ? t.tailM - BACK_M : t.tailM;
    if (past && isBehind(t)) lock.followOn(t); else if (past) lock.trespass(t, noseM);
    lock.moved(t, keptM, noseM);
  }

  const nextMain = (t: Train, m: number): number => t.way.main.find((v) => v.atM > m + 0.1)?.atM ?? t.way.begins.at(-1)!;
  /** Whether a distant signal orders a speed: where Convel does not. */
  const isCaution = ({ id }: WaySignal): boolean => plan.signals[id].kind === "distant" && !plan.systems[plan.signals[id].system].protection && lock.aspect(id) === "yellow";

  /** Whether a home signal orders a speed by itself, as Japan's do at caution; and from where to where. */
  const slowsPast = (v: WaySignal): boolean => isSpecial(v) && plan.signals[v.id].kind === "home" && lock.aspect(v.id) === "yellow";
  const slowFrom = (t: Train, { atM }: WaySignal) => ({ fromM: atM, toM: t.noses.find((n) => n > atM) ?? nextMain(t, atM) });

  /** The speeds that signals order of the Player's train, here and ahead, as far as its Driver knows of them. */
  function speeds(): OrderedSpeed[] {
    const t = mine, out: OrderedSpeed[] = [];
    if (!t || turning || !running.includes(t)) return out;
    const { main, distant } = t.way, add = (fromM: number, toM: number, kmh: number, why: OrderedSpeed["why"], leftM = toM) => {
      if (toM > t.noseM && fromM < t.noseM + ORDERS_M) out.push({ fromM: fromM - t.noseM, toM: toM - t.noseM, leftM: leftM - t.noseM, kmh, why });
    };
    for (const v of [sight, mayGo(t) ? sightFrom(t, main[t.stopAt]) : null]) if (v) add(v.fromM, v.toM, v.kmh, "sight", v.toM - t.lengthM);
    const ahead = distant.find((d) => d.atM >= t.noseM), warnedM = ahead && isCaution(ahead) ? nextMain(t, ahead.atM) : warnedAtM;
    if (warnedM > t.noseM) add(warnedM - GATE_M, warnedM, DISTANT_KMH, "caution");
    for (const { fromM, toM } of boardsOn(t.way, t.noses)) add(fromM, toM, SIGHT_KMH, "sight");
    const next = main.find((v) => v.atM >= t.noseM);
    for (const v of [slowed, next && slowsPast(next) ? slowFrom(t, next) : null]) if (v) add(v.fromM, v.toM, CAUTION_KMH, "caution");
    main.forEach((v, k) => {
      const { kind, system } = plan.signals[v.id], side = k < t.stopAt && kind === "home" && plan.systems[system].block === "telephone" ? lock.sidingAfter(t.way, k) : null;
      if (!side) return;
      const stop = t.noses.find((n) => n > side.fromM && n <= side.toM);
      add(side.fromM, stop ?? side.toM + t.lengthM, HOME_KMH, "caution", stop ?? side.toM);
    });
    return out;
  }

  function signalAhead(): SignalAhead | null {
    const t = mine;
    if (!t || !running.includes(t)) return null;
    if (turning) {
      const { noseM } = turning, first = booked(t.service.runs[turning.run].sections).way.main.find((v) => v.atM > noseM);
      return first ? told(first.id, "red", first.atM - noseM, first.atM - noseM) : null;
    }
    const { main, distant } = t.way, given = main[t.stopAt], past = given && t.noseM > given.atM;
    if (past && !isBehind(t)) return { ...told(given.id, "red", given.atM - t.noseM, given.atM - t.noseM), roomM: roomAhead(t) };
    const from = t.stopAt + (past || mayGo(t) ? 1 : 0), end = main[lock.danger(t, from + CONVEL_AHEAD, from)];
    const g = [main.find((v) => v.atM > t.noseM), distant.find((v) => v.atM > t.noseM)].filter((v) => v != null).sort((a, b) => a.atM - b.atM)[0];
    if (!g) return null;
    const aspect = lock.aspect(g.id), between = main.filter((v) => v.atM > t.noseM && v.atM < (end?.atM ?? 0)).length;
    const known = !mayGo(t) && (aspect !== "green" || (plan.systems[plan.signals[g.id].system].protection === "convel" && between < CONVEL_AHEAD)), stopM = end && known ? end.atM - t.noseM : null;
    if (!sight && !mayGo(t)) return { ...told(g.id, aspect, g.atM - t.noseM, stopM), between };
    const roomM = roomAhead(t);
    return { ...told(g.id, aspect, g.atM - t.noseM, roomM === null ? stopM : Math.min(stopM ?? Infinity, Math.max(0, roomM - BEHIND_M))), roomM };
  }

  /** Metres from a train's nose to the next one that stands or runs on its way. */
  function roomAhead(t: Train): number | null {
    const { begins, sections } = t.way;
    let least = Infinity;
    for (const o of running) for (const backM of o === t ? [] : [0, o.lengthM / 2, o.lengthM]) {
      const { section, at } = spot(o, backM), k = sections.findIndex((i) => Math.abs(i) === section);
      const m = k < 0 ? -1 : (sections[k] > 0 ? begins[k] + at : begins[k + 1] - at) - t.noseM;
      if (m >= 0) least = Math.min(least, m);
    }
    return least < Infinity ? least : null;
  }

  function told(id: number, aspect: Aspect, distanceM: number, stopM: number | null): SignalAhead {
    const { name = null, kind, assumed = false, system, bay } = plan.signals[id], { block, protection } = plan.systems[system];
    const standS = standNow({ id }), stood = waited.signal === id ? waited : null;
    return { id, name, kind, assumed, order: block === "unsigned" || (kind === "starting" && (block === "telephone" || block === "simplified")), aspect, distanceM, stopM,
      standS, leftS: standS === null || stood?.goes ? 0 : Math.max(1, standS - (stood?.s ?? 0)), ringsM: protection === "ats-sw" ? RINGS_M : null, block, cascais: isCascais(plan, plan.signals[id]), bay };
  }

  /** Why the Player has to stop at the next signal at danger. Null if it need not. */
  function waitsAt(): Wait | null {
    const t = mine, g = t?.way.main[t.stopAt];
    if (!t || !g || turning || !running.includes(t)) return null;
    const { on, lockedIn } = lock.waitsFor(t), goesFirst = t.gives?.signal === g.id ? t.gives.to : undefined, train = (on[0] ?? goesFirst ?? lockedIn.find((o) => o !== t)) as Train | undefined;
    const to = t.calls[Math.min(t.call + 1, t.calls.length - 1)].name;
    if (!train) return { train: null, first: false, how: "across", standsAt: null, to };
    const { begins, sections } = t.way, endM = t.way.main[t.stopAt + 1]?.atM ?? begins.at(-1)!;
    const shared = (sign: 1 | -1) => sections.reduce((sum, i, k) => sum + (begins[k + 1] > g.atM && begins[k] < endM && train.way.sections.includes(sign * i) ? begins[k + 1] - begins[k] : 0), 0);
    return { train: train.service, first: !on.length, how: shared(-1) > SINGLE_M ? "single" : shared(1) ? "ahead" : "across", standsAt: train.standing ? train.calls[train.call].name : null, to };
  }

  /** Seconds until an opposing train off the single line ahead comes by, where the Player stands: 0 while it does, null if none is to come. */
  let crossing: { lookedS: number; inS: number | null } = { lookedS: -Infinity, inS: null };
  function crossingS(): number | null {
    if (crossing.lookedS !== steppedS) crossing = { lookedS: steppedS, inS: mine?.standing && running.includes(mine) ? crossedIn(mine) : null };
    return crossing.inS;
  }
  function crossedIn(t: Train): number | null {
    const { begins, sections } = t.way, from = sectionAt(t, t.noseM);
    let soonest: number | null = null;
    for (const o of running) {
      const k = o === t ? -1 : sections.findIndex((i, n) => n >= from && begins[n + 1] - begins[n] > SINGLE_M / 2 && timesOf(o).has(-i));
      const there = k < 0 ? -1 : o.way.sections.indexOf(-sections[k]);
      if (there < 0) continue;
      const leftM = o.way.begins[there + 1] - o.noseM;
      if (leftM < -(o.lengthM + t.lengthM + STATION_M)) continue;
      const s = leftM <= 0 ? 0 : (o.standing ? Math.max(0, o.leavesS - clockS) : 0) + leftM / Math.max(o.vel, AT_LEAST);
      soonest = Math.min(soonest ?? Infinity, s);
    }
    return soonest;
  }

  // ── From outside ────────────────────────────────────────────────────────
  /** Which section of its way a place on it is on. */
  function sectionAt({ way: { begins } }: Train, m: number): number {
    let lo = 0, hi = begins.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (begins[mid] <= m) lo = mid; else hi = mid - 1; }
    return lo;
  }

  /** The section under its middle. */
  const under = (t: Train): number => t.way.sections[sectionAt(t, t.noseM - t.lengthM / 2)];

  function spot(t: Train, backM: number): Spot {
    const m = t.wasM + (t.noseM - t.wasM) * Math.min(1, clockS - steppedS) - backM, k = sectionAt(t, m);
    const i = t.way.sections[k], at = m - t.way.begins[k];
    return { section: Math.abs(i), at: i > 0 ? at : lock.sections.get(Math.abs(i))!.lengthM - at, facing: i > 0 ? 1 : -1 };
  }

  /** Metres on the network's grid, true to within the bend of a section. */
  function place({ section, at }: Spot): [number, number] {
    const { ends: [ax, ay, bx, by], lengthM } = lock.sections.get(section)!, f = at / lengthM;
    return [ax + f * (bx - ax), ay + f * (by - ay)];
  }

  compareTimes();
  if (mine) {                                                   // first, so that the others find their places around it
    due.splice(due.indexOf(mine), 1);
    mine.run = begun?.run ?? 0;
    takeRun(mine);
    mine.noseM = begun?.noseM ?? mine.noses[0];
    if (!put(mine)) throw new Error(`train ${mine.service.number} has no track to stand on`);
  }
  while (due.length && due.at(-1)!.leavesS <= startS) { const t = due.pop()!; if (!joins(t, startS)) adrift.push(t); }
  for (const t of [...running]) if (running.includes(t)) setsOff(t, startS);    // all at once only here, before anything is drawn

  return {
    /** `dt` seconds on. The Player's train goes in as it is at the end of them. */
    tick(dt: number, me?: PlayerInput): void {
      clockS += dt;
      if (me) follow(me, dt);
      while (steppedS + 1 <= clockS) step(++steppedS);
    },
    signalAhead,
    speeds,
    waitsAt,
    crossingS,
    /** What any signal shows, by its place in the list in network/signals.json. */
    aspect: lock.aspect,
    /** The trains within some metres of a place on the network's grid, without the Player's. */
    near(x: number, y: number, withinM: number): OtherTrain[] {
      return running.filter((t) => {
        if (t.driven) return false;
        const [px, py] = place(spot(t, t.service.lengthM / 2));
        return Math.hypot(px - x, py - y) < withinM;
      }).map((t) => ({ service: t.service, vel: t.vel, stopM: t.standing ? 0 : t.noses[t.call + 1] - t.noseM, spot: (backM) => spot(t, backM) }));
    },
    clockS: () => clockS,
    /** For whoever checks it: every train on the track, and those that have not found room. */
    running: running as readonly Train[],
    waitsFor: lock.waitsFor,
    waiting: () => [...adrift, ...due.filter((t) => t.leavesS < clockS)],
    trains: trains as readonly Train[],
  };
}
