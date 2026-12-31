// ─────────────────────────────────────────────────────────────────────────
//  INTERLOCKING — which train may be on which track, and what the signals show.
//
//  The network is cut into parts: track between one main signal and the next, and
//  every switch. A part is held by one train at a time, from when a signal is
//  cleared for it until its tail is off it.
//
//  A signal is cleared when two things are true:
//    1. every part up to the next main signal is free, and
//    2. afterwards every train could still get home, one after another, over the
//       track that is free then.
//  The second is what keeps opposing trains off a single line and never lets them
//  lock each other in: whoever is first in that order can always go on. A train may
//  wait for others on the way, but only in a loop that leaves them a way past.
//
//  Where the booked track is taken, the signalman sends a train round by another.
//
//  Pure: no clock and no motion. The rules are in docs/signalling.md.
// ─────────────────────────────────────────────────────────────────────────

import type { NetworkSignals } from "../../schemas/types.js";

/** From most to least restrictive. A distant signal shows only yellow or green, and in Japan both at once before a home signal at caution. `sight` is the home board of a simplified line, which never changes. */
export type Aspect = "red" | "sight" | "yellow" | "double-yellow" | "yellow-green" | "green";

export interface WaySignal {
  /** Its place in `NetworkSignals.signals`. */
  id: number;
  /** Metres along the way. */
  atM: number;
  /** The first part beyond it. */
  part: number;
}

/** A run over the network's sections, in metres from the start of the first. */
export interface Way {
  sections: number[];
  /** Where each section begins, and where the last ends. */
  begins: number[];
  parts: number[];
  /** Where each part ends. */
  toM: number[];
  /** The first part of each section. */
  firstPart: number[];
  /** Those a train can be held at. */
  main: WaySignal[];
  /** The others: distants, and the home boards of simplified lines. */
  distant: WaySignal[];
}

/** Another way through a station, on a way that is booked over its own track. */
export interface Round {
  /** Leaves after this section of the way, and is back before that one; past the last if the way ends beside it. */
  after: number;
  before: number;
  loop: Loop;
  parts: number[];
  /** The parts of the way that it leaves out: from one up to another. */
  from: number;
  to: number;
  /** Whether this train can be sent over it. If not, others still can, past where it stands. */
  fits: boolean;
}

export type Loop = NetworkSignals["loops"][number];

/** A train as the signalman sees it. */
export interface Movement {
  /** Its own number, from 1. */
  readonly id: number;
  way: Way;
  /** What it runs over afterwards, having changed ends. */
  later: { way: Way; rounds: Round[] }[];
  lengthM: number;
  /** It keeps to its way, whatever other there is: the Player's train. */
  readonly driven: boolean;
  rounds: Round[];
  /** Where its nose stands at each of its calls, along the way. */
  noses: number[];
  /** The first part it holds, and the first beyond those. */
  rear: number;
  front: number;
  /** The main signal it may run up to, by its place in `way.main`; past the last where there is none. */
  stopAt: number;
  /** It is on another way now, round by a loop of the one it was on: works out its `noses` and `rounds` there. What it returns takes that back. */
  reroute(was: Way, round: Round): () => void;
}

/** m/s², as tools/signals.py sets distant signals by. */
const BRAKING = 0.5;
const EDGE_M = 0.05;
/** Metres of track that one station can have, as tools/signals.py. */
const STATION_M = 3500;
const UNPOSTED_KMH = 30;

type Section = NetworkSignals["sections"][number];
type Signal = NetworkSignals["signals"][number];

/** The Cascais line has a code of its own: RGS II, Annex 1. */
export const isCascais = ({ systems }: NetworkSignals, { system }: Signal): boolean => systems[system].protection === "brake";
/** Seconds that a train has to stand at a signal at danger before it may go past at sight, or null where it may not: RGS II, 21.3.1, and 3.4 of Annex 1. Block signals alone are such, and their names have no S (16). */
export function standFor(plan: NetworkSignals, g: Signal): number | null {
  if (g.kind !== "block" || !plan.systems[g.system].block.startsWith("automatic") || g.name?.startsWith("S")) return null;
  return isCascais(plan, g) ? 5 : 30;
}

export type Interlocking = ReturnType<typeof createInterlocking>;

/** `booked`: the sections of every run there can be, from which it is seen which track is used one way only. */
export function createInterlocking(plan: NetworkSignals, booked: Iterable<number[]>) {
  const { signals } = plan;
  const sections = new Map<number, Section>(plan.sections.map((s) => [s.id, s]));
  const switches = new Set(plan.switches);
  /** The signals for a train on a section, in the order it meets them. */
  const facing = new Map<number, number[]>();
  const cuts = new Map<number, number[]>();
  const blockOn = (id: number) => plan.systems[signals[id].system].block;
  const isBoard = (id: number) => signals[id].kind === "home" && blockOn(id) === "simplified", holds = (id: number) => signals[id].kind !== "distant" && !isBoard(id);
  const push = (map: Map<number, number[]>, key: number, value: number) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };
  signals.forEach((g, id) => {
    push(facing, g.section * g.facing, id);
    if (holds(id)) push(cuts, g.section, g.at);
  });
  for (const [i, ids] of facing) ids.sort((a, b) => (signals[a].at - signals[b].at) * Math.sign(i));

  // ── The parts ───────────────────────────────────────────────────────────
  let count = 0;
  /** Where a section is cut, its ends included, and the number of its first part. */
  const cut = new Map<number, { at: number[]; first: number }>();
  for (const s of plan.sections) {
    const at = [0];
    for (const m of (cuts.get(s.id) ?? []).sort((a, b) => a - b)) if (m > at.at(-1)! + EDGE_M && m < s.lengthM - EDGE_M) at.push(m);
    at.push(s.lengthM);
    cut.set(s.id, { at, first: count });
    count += at.length - 1;
  }
  /** From here on they are switches. */
  const switchesFrom = count, ofSwitch = new Map<number, number>();
  for (const j of plan.switches) ofSwitch.set(j, count++);
  /** Parts that trains run over in both directions. */
  const bothWays = new Uint8Array(count);
  {
    const taken = new Set<number>();
    for (const run of booked) for (const i of run) taken.add(i);
    for (const l of plan.loops) for (const i of l.over) taken.add(i);
    for (const { id, joints } of plan.sections) {
      if (!taken.has(id) || !taken.has(-id)) continue;
      const { at, first } = cut.get(id)!;
      bothWays.fill(1, first, first + at.length - 1);
      for (const j of joints) if (ofSwitch.has(j)) bothWays[ofSwitch.get(j)!] = 1;
    }
  }
  /** Who a signal is cleared for. */
  const cleared: (Movement | null)[] = Array(signals.length).fill(null);
  /** Who was last told that it cannot have a signal yet. */
  const refused: (Movement | null)[] = Array(signals.length).fill(null);

  const joint = (i: number) => sections.get(Math.abs(i))!.joints[i > 0 ? 1 : 0];

  function lay(run: number[]): Way {
    const way: Way = { sections: run, begins: [0], parts: [], toM: [], firstPart: [], main: [], distant: [] };
    let m = 0;
    run.forEach((i, k) => {
      const s = sections.get(Math.abs(i));
      if (!s) throw new Error(`track ${Math.abs(i)} is not in network/signals.json`);
      const { at, first } = cut.get(s.id)!, n = at.length - 1;
      way.firstPart.push(way.parts.length);
      for (let p = 0; p < n; p++) {
        way.parts.push(first + (i > 0 ? p : n - 1 - p));
        way.toM.push(m + (i > 0 ? at[p + 1] : s.lengthM - at[n - 1 - p]));
      }
      for (const id of facing.get(i) ?? []) {
        const atM = m + (i > 0 ? signals[id].at : s.lengthM - signals[id].at);
        let part = way.firstPart[k];
        while (part < way.parts.length && way.toM[part] <= atM + EDGE_M) part++;
        way[holds(id) ? "main" : "distant"].push({ id, atM, part });
      }
      m += s.lengthM;
      way.begins.push(m);
      const j = joint(i);
      if (k < run.length - 1 && ofSwitch.has(j)) { way.parts.push(ofSwitch.get(j)!); way.toM.push(m); }
    });
    return way;
  }

  // ── Ways round ──────────────────────────────────────────────────────────
  const loopsAfter = new Map<number, Loop[]>();
  for (const l of plan.loops) if (l.after != null) loopsAfter.set(l.after, [...loopsAfter.get(l.after) ?? [], l]);

  const loopParts = new Map<Loop, number[]>();
  const partsOf = (l: Loop): number[] => {
    let parts = loopParts.get(l);
    if (!parts) loopParts.set(l, parts = lay(l.over).parts);
    return parts;
  };

  /** Every way round on this way. `fits` is asked with the loop and the metres of the booked track it leaves out. */
  function rounds(way: Way, fits: (loop: Loop, fromM: number, toM: number) => boolean): Round[] {
    const found: Round[] = [];
    way.sections.forEach((i, after) => {
      for (const l of loopsAfter.get(i) ?? []) {
        const back = l.before == null ? -1 : way.sections.indexOf(l.before, after + 2), before = back < 0 ? way.sections.length : back;
        // One that does not come back to this way is only a way round where the way itself ends, at that station.
        if (back < 0 && way.begins.at(-1)! - way.begins[after + 1] > STATION_M) continue;
        if (way.sections.slice(after + 1, Math.min(before, after + 1 + l.over.length)).every((v, k) => v === l.over[k])) continue;
        found.push({ fits: fits(l, way.begins[after + 1], way.begins[before]), after, before, loop: l, parts: partsOf(l), from: way.firstPart[after + 1], to: way.firstPart[before] ?? way.parts.length });
      }
    });
    return found;
  }

  const sentRound = new WeakMap<Way, Map<Loop, Way>>();
  function byRound(way: Way, r: Round): Way {
    let kept = sentRound.get(way);
    if (!kept) sentRound.set(way, kept = new Map());
    let other = kept.get(r.loop);
    if (!other) kept.set(r.loop, other = lay([...way.sections.slice(0, r.after + 1), ...r.loop.over, ...way.sections.slice(r.before)]));
    return other;
  }

  // ── Who holds what ──────────────────────────────────────────────────────
  /** The id of the train that holds each part; 0 for none. */
  const holder = new Int32Array(count);
  /** And of the train that runs at sight behind it, whose it is next. */
  const heir = new Int32Array(count);
  const trains = new Map<number, Movement>();

  function canHold({ id }: Movement, way: Way, from: number, to: number): boolean {
    for (let p = from; p < to; p++) { const h = holder[way.parts[p]]; if (h && h !== id) return false; }
    return true;
  }

  function hold(m: Movement, way: Way, from: number, to: number): boolean {
    if (!canHold(m, way, from, to)) return false;
    for (let p = from; p < to; p++) holder[way.parts[p]] = m.id;
    return true;
  }

  const free = (part: number): void => { holder[part] = heir[part]; heir[part] = 0; };
  function release(way: Way, from: number, to: number): void {
    for (let p = from; p < to; p++) free(way.parts[p]);
  }

  // Rule 2 is tried out on paper. `aside` is who stands on a part there, `came` how far each train has come: its first part beyond, and the signal it stands at.
  const gone = new Set<number>(), came = new Map<number, { front: number; at: number }>();
  const aside = new Int32Array(count);
  let asides: number[] = [];
  function fresh(): void {
    gone.clear(); came.clear();
    for (const part of asides) aside[part] = 0;
    asides = [];
  }
  /** Who is on a part, on paper. */
  function on(part: number): number {
    const a = aside[part];
    if (a && !gone.has(a)) return a;
    const h = holder[part];
    return h && (gone.has(h) || came.has(h)) ? 0 : h;
  }
  const freeFor = (id: number, parts: number[]): boolean => {
    for (const part of parts) { const h = on(part); if (h && h !== id) return false; }
    return true;
  };
  const roundAt = (m: Movement, rounds: Round[], p: number, front: number): Round | undefined =>
    (m.driven ? undefined : rounds.find((r) => r.fits && r.from <= p && p < r.to && r.from >= front && freeFor(m.id, r.parts)));

  /** The first train in the way of one that would run on to its end now; 0 if there is none. */
  function inTheWay(m: Movement): number {
    const over = ({ parts }: Way, rounds: Round[], front: number): number => {
      for (let p = front; p < parts.length; p++) {
        const h = on(parts[p]);
        if (!h || h === m.id) continue;
        const round = roundAt(m, rounds, p, front);
        if (!round) return h;
        p = round.to - 1;
      }
      return 0;
    };
    const h = over(m.way, m.rounds, came.get(m.id)?.front ?? m.front);
    if (h) return h;
    for (const { way, rounds } of m.later) { const then = over(way, rounds, 0); if (then) return then; }
    return 0;
  }

  /** Track used both ways that the Player's train will run over: it has no way round anyone who waits there. */
  const kept = new Set<number>();
  /** Whom the last trial found locked in; and whether a train has run past a signal, after which anyone can be. */
  let stuck: Movement[] = [];
  let locked = false;

  /** Rule 2. It was true before `asking` moved. The trial can miss a way out, so those for whom it found none before either are no reason to hold up a train that gets home itself. */
  function locksNobodyIn(asking: Movement, withIt: () => void, without: () => void): boolean {
    withIt();
    if (allGetHome(asking)) return true;
    const now = stuck;
    without();
    if (locked || !now.includes(asking)) {
      const before = allGetHome(asking) ? [] : stuck;
      if (now.every((m) => before.includes(m))) { withIt(); return true; }
    }
    stuck = now;
    return false;
  }

  /** Whether everyone that `asking` can meet gets home. */
  function allGetHome(asking: Movement): boolean {
    fresh();
    if (!trains.has(asking.id)) return true;
    // Mostly one can run home at once, or once those in its way have, and those in theirs.
    const line = [asking.id];
    while (line.length) {
      const id = line.at(-1)!, h = inTheWay(trains.get(id)!);
      if (!h) { gone.add(id); line.pop(); } else if (line.includes(h)) return crossing(asking); else line.push(h);
    }
    return true;
  }

  /** Where trains are in each other's way: whether all get home if each first runs to where it stands clear of the others, and on from there, over and over. */
  function crossing(asking: Movement): boolean {
    fresh();
    const met = new Set([asking.id]);
    const meet = (parts: number[], from = 0) => { for (let p = from; p < parts.length; p++) { const h = holder[parts[p]]; if (h) met.add(h); } };
    for (const id of met) {                                     // it grows as it goes
      const m = trains.get(id)!;
      meet(m.way.parts, m.front);
      for (const r of m.rounds) if (r.from >= m.front) meet(r.parts);
      for (const { way, rounds } of m.later) { meet(way.parts); for (const r of rounds) meet(r.parts); }
    }
    let left = [...met].map((id) => trains.get(id)!);
    kept.clear();
    for (const m of left) if (m.driven) for (let p = m.front; p < m.way.parts.length; p++) if (bothWays[m.way.parts[p]]) kept.add(m.way.parts[p]);
    while (left.length) {
      stuck = left.filter((m) => { if (inTheWay(m)) return true; gone.add(m.id); return false; });
      let moved = stuck.length < left.length;
      left = stuck;
      if (!moved) for (const m of left) moved = runsOn(m) || moved;
      if (!moved) return false;
    }
    return true;
  }

  /** Runs a train on paper to the nearest main signal where it stands clear, and from there to the furthest it can reach. False if it is there. */
  function runsOn(m: Movement): boolean {
    const { way, id } = m, here = came.get(id);
    const from = here?.front ?? m.front;
    let p = from, best = -1, loop: Round | undefined, straight = true;
    for (let g = here ? here.at : m.stopAt; ; g++) {
      if (straight && (!here || g > here.at)) {
        const round = standsClear(m, g) ? undefined : loopBeside(m, g, from);
        if (round || standsClear(m, g)) {
          best = g;
          loop = round;
          if (!here) break;
        }
      }
      if (g >= way.main.length) break;
      const end = way.main[g + 1]?.part ?? way.parts.length;
      straight = true;
      for (; p < end; p++) {
        const h = on(way.parts[p]);
        if (!h || h === id) continue;
        const round = roundAt(m, m.rounds, p, from);
        if (!round) { p = Infinity; break; }
        straight = false;                                       // it would be on the other track here
        p = round.to - 1;
      }
      if (p === Infinity) break;
    }
    if (best < 0) {
      if (here) return false;
      best = m.stopAt;                                          // it has the track to there, and leaves what is behind it
    }
    const to = way.main[best]?.part ?? way.parts.length;
    for (const part of asides) if (aside[part] === id) aside[part] = 0;
    for (const part of loop ? loop.parts : way.parts.slice(standsFrom(m, best, to), to)) { aside[part] = id; asides.push(part); }
    came.set(id, { front: loop ? loop.to - 1 : to, at: best });
    return true;
  }

  /** The loop where a train can wait instead of on its booked track beside it, if both are free. */
  function loopBeside(m: Movement, g: number, front: number): Round | undefined {
    const { parts } = m.way, to = m.way.main[g]?.part ?? parts.length, from = standsFrom(m, g, to);
    return m.driven ? undefined : m.rounds.find((r) => r.fits && r.from >= front && r.from <= from && to <= r.to && r.to < parts.length
      && freeFor(m.id, r.parts) && !r.parts.some((part) => kept.has(part)) && freeFor(m.id, parts.slice(r.from, r.to)));
  }

  /** Whether a train that waits at a main signal leaves opposing trains a way past: no train runs against it there, or there is a free track beside it. */
  function standsClear(m: Movement, g: number): boolean {
    const { parts } = m.way, to = m.way.main[g]?.part ?? parts.length, from = standsFrom(m, g, to);
    let oneWay = true;
    for (let p = from; p < to; p++) {
      if (!m.driven && kept.has(parts[p])) return false;
      oneWay &&= !bothWays[parts[p]];
    }
    return oneWay || m.rounds.some((r) => r.from <= from && to <= r.to && r.parts.every((part) => !on(part)));
  }

  /** The first part under a train that waits at a main signal, or at its platform before it. */
  function standsFrom({ way, noses, lengthM }: Movement, g: number, to: number): number {
    const signalM = way.main[g]?.atM ?? way.begins.at(-1)!, backM = way.main[g - 1]?.atM ?? 0;
    const tailM = (noses.findLast((n) => n > backM && n <= signalM) ?? signalM) - lengthM;
    let p = to - 1;
    while (p > 0 && way.toM[p - 1] > tailM) p--;
    return p;
  }

  /** Puts a train on the track, with everything up to the next main signal. False if it does not fit there now. */
  function place(m: Movement, tailM: number, noseM: number): boolean {
    const { way } = m;
    const rear = Math.max(0, way.toM.findIndex((to) => to > tailM + EDGE_M)), stopAt = way.main.findIndex((g) => g.atM > noseM - EDGE_M);
    const front = stopAt < 0 ? way.parts.length : way.main[stopAt].part;
    if (!canHold(m, way, rear, front)) return false;
    return locksNobodyIn(m, () => {
      hold(m, way, rear, front);
      Object.assign(m, { rear, front, stopAt: stopAt < 0 ? way.main.length : stopAt });
      trains.set(m.id, m);
    }, () => leave(m));
  }

  function leave(m: Movement): void {
    release(m.way, m.rear, m.front);
    for (let g = 0; g < m.way.main.length; g++) if (cleared[m.way.main[g].id] === m) cleared[m.way.main[g].id] = null;
    trains.delete(m.id);
    if (heir[m.way.parts[m.front]] === m.id) heir[m.way.parts[m.front]] = 0;
    m.rear = m.front;
  }

  /** Whether there is a way for a train past where another waits at the signal it may run up to, whoever else is on it now. */
  function getsPast(m: Movement, waits: Movement): boolean {
    const under = waits.way.parts.slice(standsFrom(waits, waits.stopAt, waits.front), waits.front);
    for (let p = m.front; p < m.way.parts.length; p++) {
      if (!under.includes(m.way.parts[p])) continue;
      const round = m.driven ? undefined : m.rounds.find((r) => r.fits && r.from <= p && p < r.to && r.from >= m.front && !r.parts.some((part) => under.includes(part)));
      if (!round) return false;
      p = round.to - 1;
    }
    return true;
  }

  /** The ways round it could be sent over from the signal it may run up to. */
  function roundsAhead(m: Movement): Round[] {
    const fromM = m.way.main[m.stopAt]?.atM ?? Infinity, toM = m.way.main[m.stopAt + 1]?.atM ?? m.way.begins.at(-1)!;
    return m.driven ? [] : m.rounds.filter((r) => r.fits && m.way.begins[r.after + 1] >= fromM && m.way.begins[r.after + 1] <= toM);
  }

  /** Every other train on the block it asks for, or on another way through it. */
  function around(m: Movement): Movement[] {
    const to = m.way.main[m.stopAt + 1]?.part ?? m.way.parts.length, ids = new Set<number>();
    for (let p = m.front; p < to; p++) ids.add(holder[m.way.parts[p]]);
    for (const r of roundsAhead(m)) for (const part of r.parts) ids.add(holder[part]);
    ids.delete(m.id);
    return [...ids].flatMap((id) => trains.get(id) ?? []);
  }

  /**
   * Clears the signal a train may run up to, if the rules allow it, by another way round if need be.
   * `spare` says of a block, on the way it is booked over or on a way round, that it is to be left to somebody else.
   */
  function clear(m: Movement, spare?: (way: Way, fromM: number, toM: number, round?: Round) => boolean): boolean {
    const g = m.way.main[m.stopAt];
    if (!g) return false;
    const take = (way: Way, round?: Round): boolean => {
      const end = way.main[m.stopAt + 1]?.part ?? way.parts.length, { front, stopAt, way: was } = m;
      if (!canHold(m, way, front, end)) return false;
      let undo: (() => void) | undefined;
      const given = locksNobodyIn(m, () => {
        hold(m, way, front, end);
        Object.assign(m, { way, front: end, stopAt: stopAt + 1 });
        undo = round && m.reroute(was, round);
      }, () => {
        undo?.();
        Object.assign(m, { way: was, front, stopAt });
        release(way, front, end);
      });
      if (given) cleared[g.id] = m;
      return given;
    };
    const end = m.way.main[m.stopAt + 1]?.atM ?? m.way.begins.at(-1)!;
    const there = roundsAhead(m), spared = (way: Way, round?: Round): boolean => there.length > 0 && !!spare?.(way, g.atM, way.main[m.stopAt + 1]?.atM ?? end, round);
    if (!spared(m.way) && take(m.way)) return true;
    const given = there.some((r) => {
      const way = byRound(m.way, r);
      return r.parts.every((p) => !holder[p] || holder[p] === m.id) && !spared(way, r) && take(way, r);
    });
    if (!given) refused[g.id] = m;
    return given;
  }

  /** Puts the signals ahead of a standing train back to danger. False if none was cleared. */
  function takeBack(m: Movement, noseM: number): boolean {
    const at = m.way.main.findIndex((g) => g.atM > noseM);
    if (at < 0 || at >= m.stopAt) return false;
    for (let g = at; g < m.stopAt; g++) cleared[m.way.main[g].id] = null;
    release(m.way, m.way.main[at].part, m.front);
    Object.assign(m, { front: m.way.main[at].part, stopAt: at });
    return true;
  }

  /** The train has moved: signals behind its nose go back to danger, and the track behind its tail is free. */
  function moved(m: Movement, tailM: number, noseM: number): void {
    const { way } = m;
    for (let g = m.stopAt - 1; g >= 0 && cleared[way.main[g].id] === m; g--) if (way.main[g].atM < noseM) cleared[way.main[g].id] = null;
    while (m.rear < m.front && way.toM[m.rear] < tailM) free(way.parts[m.rear++]);
  }

  /** A train has run past the signal it had to stop at: it is on that track, whatever the rules say. */
  function trespass(m: Movement, noseM: number): void {
    locked = true;
    for (let p = m.front; p < m.way.parts.length && (p ? m.way.toM[p - 1] : 0) < noseM; p++) {
      if (!hold(m, m.way, p, p + 1)) return;
      m.front = p + 1;
    }
  }

  /** Whether a train can run at sight behind whoever keeps its signal at danger: they all go its way, with no switch in between. */
  function canFollow(m: Movement): boolean {
    const { main, parts, sections: run, begins } = m.way, g = main[m.stopAt], end = main[m.stopAt + 1];
    const ahead = g && end ? parts.slice(m.front, end.part) : [], on = new Set(ahead.map((p) => holder[p]).filter((h) => h && h !== m.id));
    if (!on.size || ahead.some((p) => p >= switchesFrom)) return false;
    const block = run.filter((_, k) => begins[k + 1] > g.atM + EDGE_M && begins[k] < end.atM);
    return [...on].every((id) => { const { sections: theirs } = trains.get(id)!.way; return block.some((i) => theirs.includes(i)) && !block.some((i) => theirs.includes(-i)); });
  }

  /** A train is past a signal at danger at sight: the block is its own bit by bit, as the one ahead gets off it. */
  function followOn(m: Movement): void {
    const end = m.way.main[m.stopAt + 1].part;
    while (m.front < end && hold(m, m.way, m.front, m.front + 1)) m.front++;
    if (m.front === end) m.stopAt++; else heir[m.way.parts[m.front]] = m.id;
  }

  /** A train has been set back. */
  function setBack(m: Movement, tailM: number): void {
    const g = m.way.main[m.stopAt], front = g?.part ?? m.way.parts.length;
    if (m.front > front && tailM + m.lengthM < g.atM) { release(m.way, front, m.front); m.front = front; }
    while (m.rear > 0 && m.way.toM[m.rear - 1] > tailM && hold(m, m.way, m.rear - 1, m.rear)) m.rear--;
  }

  // ── What the signals show ───────────────────────────────────────────────
  /** The only track that leads on from a section, or none at a switch. */
  const leads = new Map<number, number[]>();
  for (const s of plan.sections) { push(leads, s.joints[0], s.id); push(leads, s.joints[1], -s.id); }
  const next = (i: number): number | null => {
    const j = joint(i), on = switches.has(j) ? [] : (leads.get(j) ?? []).filter((v) => v !== -i);
    return on.length === 1 ? on[0] : null;
  };
  const after: ({ parts: number[]; main: number | null; metres: number } | undefined)[] = [];
  /** The parts from a signal to the next main one, as far as there is no switch. */
  function beyond(id: number): { parts: number[]; main: number | null; metres: number } {
    const g = signals[id];
    const run = [g.section * g.facing];
    for (let i = next(run[0]); i !== null && run.length < 40 && !run.includes(i); i = next(i)) run.push(i);
    const way = lay(run), at = g.facing > 0 ? g.at : sections.get(g.section)!.lengthM - g.at;
    const main = way.main.find((v) => v.atM > at + EDGE_M && v.id !== id), first = way.toM.findIndex((to) => to > at + EDGE_M);
    return { parts: first < 0 ? [] : way.parts.slice(first, main ? main.part : way.parts.length), main: main?.id ?? null, metres: (main?.atM ?? way.begins.at(-1)!) - at };
  }
  const blockOf = (id: number) => after[id] ??= beyond(id);

  /** Track used both ways, where an automatic signal stays at danger until a train is let onto the line. */
  const single = (i: number) => {
    for (let at: number | null = i, n = 0; at !== null && n < 40; at = next(at), n++) if (facing.get(-at)?.some((id) => signals[id].kind !== "distant")) return true;
    return false;
  };
  const isSingle = new Map<number, boolean>();

  const braking = signals.map((g) => {
    const limits = sections.get(g.section)!.limits ?? [], row = limits.findLast((l) => l[0]! <= g.at);
    return ((row?.[g.facing > 0 ? 1 : 2] ?? UNPOSTED_KMH) / 3.6) ** 2 / (2 * BRAKING);
  });
  const automatic = (id: number) => blockOn(id) === "automatic";
  /** On Japan's special automatic lines a starting signal has two positions, and tells nothing of the next. */
  const tellsNothing = (id: number) => blockOn(id) === "special-automatic" && signals[id].kind === "starting";
  /** Whether caution shows two blocks ahead: where the last one is short; and always on the Cascais line, where the flashing orange tells what the next signal shows. */
  const shows2 = (id: number, lastM: number) => automatic(id) && (lastM < braking[id] || isCascais(plan, signals[id]));
  /** The siding that a train turns off to between a signal and the next, from end to end (m): track whose speed is posted nowhere. */
  function sidingAfter({ main, begins, sections: run }: Way, g: number): { fromM: number; toM: number } | null {
    const unposted = (i: number) => sections.get(Math.abs(i))!.limits?.[0]?.[i > 0 ? 1 : 2] == null, endM = main[g + 1]?.atM ?? Infinity;
    const first = run.findIndex((i, k) => begins[k + 1] > main[g].atM + EDGE_M && begins[k] < endM && unposted(i));
    if (first < 0) return null;
    let last = first;
    while (last + 1 < run.length && unposted(run[last + 1])) last++;
    return { fromM: Math.max(begins[first], main[g].atM), toM: begins[last + 1] };
  }

  /** Whether a main signal is at danger: unless it is cleared for a train, or it is an automatic one on a double line whose block is free. */
  function isRed(id: number): boolean {
    if (cleared[id]) return false;
    const g = signals[id], no = refused[id], i = g.section * g.facing;
    if (g.kind !== "block" || !automatic(id) || (no && trains.has(no.id) && no.way.main[no.stopAt]?.id === id)) return true;
    if (!isSingle.has(i)) isSingle.set(i, single(i));
    return isSingle.get(i)! || blockOf(id).parts.some((p) => holder[p]);
  }

  /** The first signal at danger on a train's way beyond those it was given, by its place in `way.main`; looks no further than `to`. */
  function danger(m: Movement, to: number, from = m.stopAt): number {
    let g = from;
    while (g < to && g < m.way.main.length && !isRed(m.way.main[g].id)) g++;
    return g;
  }

  function aspect(id: number): Aspect {
    if (isBoard(id)) return "sight";
    if (signals[id].kind === "distant") {
      const { main } = blockOf(id);
      if (main === null || isRed(main)) return "yellow";
      return blockOn(id) === "special-automatic" && aspect(main) === "yellow" ? "yellow-green" : "green";
    }
    if (isRed(id)) return "red";
    if (tellsNothing(id)) return "green";
    const m = cleared[id];
    if (!m) {
      const { main } = blockOf(id);
      if (main === null || isRed(main)) return "yellow";
      const then = blockOf(main);
      return (then.main === null || isRed(then.main)) && shows2(id, then.metres) ? "double-yellow" : "green";
    }
    const at = m.way.main.findIndex((v) => v.id === id), stop = Math.max(danger(m, at + 3), at + 1), endM = m.way.main[stop]?.atM ?? m.way.begins.at(-1)!;
    if (signals[id].kind === "home" && blockOn(id) === "telephone") return sidingAfter(m.way, at) ? "yellow" : "green";      // no signal stands at the end of the station for it to tell of
    if (stop === at + 1) return m.way.distant.some((d) => d.atM > m.way.main[at].atM && d.atM < endM) ? "green" : "yellow";      // where a distant tells, this one does not
    return stop === at + 2 && shows2(id, endM - m.way.main[at + 1].atM) ? "double-yellow" : "green";
  }

  /** Where a train is first told of the signal it may run up to, if that stays at danger: metres along its way. */
  function toldFrom({ way: { main, distant }, stopAt }: Movement): number {
    const endM = main[stopAt].atM, last = main[stopAt - 1], before = main[stopAt - 2];
    if (!last) return endM;
    const by = distant.find((d) => d.atM > last.atM && d.atM < endM);
    if (by) return by.atM;
    if (tellsNothing(last.id)) return endM;
    return before && shows2(before.id, endM - last.atM) ? before.atM : last.atM;
  }

  /** Why a train's signal is at danger: who is on the block it protects, or, if that is free, whom letting it on would lock in. */
  function waitsFor(m: Movement): { on: Movement[]; lockedIn: Movement[] } {
    const g = m.way.main[m.stopAt], to = m.way.main[m.stopAt + 1]?.part ?? m.way.parts.length, there = new Set<Movement>();
    for (let p = m.front; g && p < to; p++) { const h = holder[m.way.parts[p]]; if (h && h !== m.id) there.add(trains.get(h)!); }
    if (there.size || !g) return { on: [...there], lockedIn: [] };
    const { front, stopAt } = m;
    hold(m, m.way, front, to);
    Object.assign(m, { front: to, stopAt: stopAt + 1 });
    const lockedIn = allGetHome(m) ? [] : [...stuck];
    Object.assign(m, { front, stopAt });
    release(m.way, front, to);
    return { on: [], lockedIn };
  }

  return { lay, rounds, place, leave, clear, takeBack, moved, trespass, canFollow, followOn, setBack, getsPast, around, waitsFor, aspect, danger, toldFrom, sidingAfter, sections };
}
