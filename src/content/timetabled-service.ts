// ─────────────────────────────────────────────────────────────────────────
//  TIMETABLED SERVICE — one train of a timetable on one date, as something to drive.
//
//  Joins the three things that each know a part of it: the timetable (which
//  stations, when, and in which Unit), the country's network (which track, how
//  high, how fast) and the Unit's profile (how long). What comes out is what a
//  Route package would have given: `runner` goes to the Service runner as it is,
//  and `track` has the shape of a Route's.
//
//  A train that changes ends on the way is two runs, each driven forwards.
//
//  Pure: the files arrive through `sources`, so a browser and Node both can.
// ─────────────────────────────────────────────────────────────────────────

import { noseAt } from "../engine/traffic.ts";
import { unpack } from "./packed.ts";
import { clocksOf, trainOn } from "./timetable.ts";

import type { FilmWay } from "./film-way.ts";
import type { Call, Clocks, TimetabledTrain } from "./timetable.ts";
import type { MetaStation, ServiceRunnerOpts } from "../engine/service-runner.ts";
import type { NetworkPaths, NetworkPiece, RailwayNetwork, RouteTrack, Timetable, TrainProfile } from "../../schemas/types.js";

export interface ServiceSources<U extends UnitFacts> {
  timetable: Timetable;
  index: RailwayNetwork;
  paths: NetworkPaths;
  piece(id: string): Promise<NetworkPiece>;
  unit(id: string): Promise<U>;
}

export type UnitFacts = Pick<TrainProfile, "name" | "spec" | "physics" | "safety"> & Partial<Pick<TrainProfile, "cars">>;

/** How long a Unit is over its couplers (m). */
export function unitM({ name, spec, cars }: UnitFacts): number {
  const lengthM = spec.lengthM ?? cars?.reduce((sum, c) => sum + c.lengthM, 0);
  if (!lengthM) throw new Error(`${name} gives no length, so it has no place along a platform`);
  return lengthM;
}

/** Metres along a run, from where the nose stands at its first call. */
export interface Stretch { fromM: number; toM: number }

export interface ServiceCall extends Call {
  /** Where the nose comes to a stand. */
  posM: number;
  /** Null where none stands beside the track. */
  platform: (Stretch & { ref: string | null }) | null;
  /** False where the train is longer than the platform. */
  fits: boolean;
}

/** What of the track is heard, in metres along it. */
export interface Heard {
  /** Where the points of each switch are. `facing`: they are met before the frog, not after it. */
  switches: { atM: number; facing: boolean }[];
  /** Where another track crosses on the level. */
  diamonds: number[];
  /** Level crossings with a bell or lights. */
  bells: number[];
  tunnels: Stretch[];
  bridges: Stretch[];
  /** Platforms beside it, whether it stops there or not. */
  platforms: Stretch[];
}

export interface ServiceRun {
  runner: ServiceRunnerOpts;
  calls: ServiceCall[];
  /** The speed posted at every place, all the way. `assumed` where none is: the runner does not score those. */
  limits: (Stretch & { kmh: number; assumed: boolean })[];
  /** Heights from the radar model, out by a few metres. */
  coarse: Stretch[];
  /** The map has no train route here, so the track is the likeliest one. */
  trackAssumed: Stretch[];
  /** As in a Route's track.json, but on the network's own grid, as the pieces are. */
  track: Pick<RouteTrack, "path" | "pathZ" | "railed" | "fit">;
  /** The track it runs over, in order, from the tail's end to past the last call. Negative: from the section's end to its start. */
  sections: (Stretch & { id: number })[];
  heard: Heard;
  /** The pieces whose track it runs over, in order, and where. What stands beside it can also be in the squares next to those. */
  pieces: (Stretch & { id: string })[];
  /** Rise per metre under the whole train, with its nose at `posM`. */
  gradient(posM: number): number;
  /** Where the run starts along its path in network/paths.json: add it to a place here to get the traffic's. */
  originM: number;
}

export interface TimetabledService<U extends UnitFacts> extends TimetabledTrain {
  /** The profile of `train`. */
  unit: U;
  coupledUnits: number;
  /** No source says how many are coupled; one is assumed. */
  couplingAssumed: boolean;
  lengthM: number;
  /** Its id in the network's paths. */
  path: string;
  runs: ServiceRun[];
}

/** km/h where the map has no limit: nearly all of it is loops and crossovers in stations. */
const CAUTIOUS_KMH = 30;
/** As tools/track_osm.py: path kept behind the first stop for the train's tail, and past the last for the view. */
const BEHIND_M = 420, BEYOND_M = 900;
const STEP_M = 5;
/** Nearest a train stands to the end of its track; the runner scores no stop within 3 m of it. */
const BUFFER_M = 5;
/** Degrees: track that goes on from another leaves its end within this. */
const STRAIGHT = 4;
const LIMIT_SOURCE = "OpenStreetMap maxspeed on the track taken, with network/limit-corrections.yaml, not checked against IP's tables", NO_SOURCE = "none on the map";

/** Null if the train does not run under that date. */
export async function timetabledService<U extends UnitFacts>(
  sources: ServiceSources<U>, number: number, date: string,
): Promise<TimetabledService<U> | null> {
  const found = trainOn(sources.timetable, number, date);
  if (!found) return null;
  const { calls, ...train } = found;
  const unit = await sources.unit(train.train);
  const coupledUnits = train.units ?? 1, lengthM = unitM(unit) * coupledUnits;

  const stops = calls.map((c) => c.station.id).join();
  const path = sources.paths.paths.find((p) => p.runs.flatMap((r, i) => r.calls.slice(i && 1)).map((c) => c.stop).join() === stops);
  if (!path) throw new Error(`the network has no path for train ${number}: ${calls.map((c) => c.station.name).join(", ")}`);

  const net = new Tracks(sources), runs: ServiceRun[] = [];
  const service = { name: `${train.category} ${number}`, from: calls[0].station.name, to: calls.at(-1)!.station.name };
  let first = 0;
  for (const run of path.runs) {
    runs.push(await layRun(net, run, calls.slice(first, first + run.calls.length), { unit, lengthM, service, startsAt: calls[0].dep!, clocks: clocksOf(sources.timetable) }));
    first += run.calls.length - 1;
  }
  return { ...train, unit, coupledUnits, couplingAssumed: train.units == null, lengthM, path: path.id, runs };
}

interface Train { unit: UnitFacts; lengthM: number; service: ServiceRunnerOpts["service"]; startsAt: Date; clocks: Clocks }

async function layRun(net: Tracks, run: Run, calls: Call[], { unit, lengthM, service, startsAt, clocks }: Train): Promise<ServiceRun> {
  await net.load(run.sections.map((i) => net.pieceOf(i)));
  const before = (await net.straightOn(-run.sections[0], BEHIND_M)).reverse().map((i) => -i);
  const sections = [...before, ...run.sections, ...await net.straightOn(run.sections.at(-1)!, BEYOND_M)];

  const { x, y, z, s, begins } = lay(net, sections);
  await net.load(x.map((_, i) => net.square(x[i], y[i])));       // a platform is filed by its own place, not its track's

  // Centred on the platform, as tools/network_line.py does; its far end if the train is longer.
  const zero = begins[before.length];
  const noses = run.calls.map((c) => {
    const nose = zero + noseAt(c.platform ?? [c.at, c.at], lengthM);
    return Math.max(lengthM, Math.min(nose, s.at(-1)! - BUFFER_M));
  });
  const start = noses[0], end = noses.at(-1)! - start;
  const along = placed(sections, begins, start);

  const beside = sections.flatMap((i, k) => net.platformsAt(i).map((p) => ({ stop: p.stop, ...along(k, p.from, p.to) })));
  const stands: ServiceCall[] = run.calls.map((c, i) => {
    const at = c.platform && { fromM: zero + c.platform[0] - start, toM: zero + c.platform[1] - start, ref: c.ref ?? null };
    const there = at && beside.some((p) => p.stop === c.stop && p.fromM < at.toM && p.toM > at.fromM);
    return { ...calls[i], posM: noses[i] - start, platform: there ? at : null, fits: !!at && lengthM <= at.toM - at.fromM };
  });

  const limits: ServiceRun["limits"] = [], coarse: Stretch[] = [], pieces = new Map<string, Stretch>();
  sections.forEach((i, k) => {
    const { limits: posted = [[0, null, null, null]], coarse: vague = [] } = net.section(i), length = begins[k + 1] - begins[k];
    const signs = posted.map(([from, on, back, slow], j) => {
      const kmh = (unit.spec.tilts ? null : slow) ?? (i > 0 ? on : back);
      return { ...along(k, from!, posted[j + 1]?.[0] ?? length), kmh: kmh ?? CAUTIOUS_KMH, assumed: kmh == null };
    });
    for (const sign of i > 0 ? signs : signs.reverse()) {
      const last = limits.at(-1);
      if (last?.kmh === sign.kmh && last.assumed === sign.assumed) last.toM = sign.toM;
      else limits.push(sign);
    }
    for (const [from, to] of i > 0 ? vague : vague.toReversed()) coarse.push(along(k, from, to));
    const piece = pieces.get(net.pieceOf(i)), here = along(k, 0, length);
    pieces.set(net.pieceOf(i), { fromM: piece?.fromM ?? here.fromM, toM: here.toM });
  });

  const times = stands.map((c) => ({ arr: seconds(c.arr, startsAt), dep: seconds(c.dep, startsAt) }));
  const passed = new Map<string, Stretch>();
  for (const p of beside) {
    if (p.fromM < 0 || p.toM > end || run.calls.some((c) => c.stop === p.stop)) continue;
    const had = passed.get(p.stop);
    passed.set(p.stop, { fromM: Math.min(p.fromM, had?.fromM ?? Infinity), toM: Math.max(p.toM, had?.toM ?? 0) });
  }
  const stations: MetaStation[] = [
    ...stands.map((c, i) => ({ name: c.station.name, km: c.posM / 1000, ...times[i], stop: true })),
    ...[...passed].map(([stop, p]) => ({ name: net.stationName(stop), km: (p.fromM + p.toM) / 2000, t: null, stop: false })),
  ].sort((a, b) => a.km - b.km);

  const track = cut({ x, y, z, s }, start - BEHIND_M, start + end + BEYOND_M, start), gradient = slope(z, s, start, lengthM);
  return {
    runner: {
      stations,
      anchor: { wallClock: clocks.time(startsAt), sourceT: 0, synthetic: false },
      posAtSourceT: placeAt(stands.flatMap((c, i) => [times[i].arr, times[i].dep].flatMap((t) => (t == null ? [] : [[t, c.posM]])))),
      limits: limits.filter((l) => l.toM > -lengthM && l.fromM < end)
        .map((l) => ({ fromKm: Math.max(-lengthM, l.fromM) / 1000, toKm: Math.min(end, l.toM) / 1000, kmh: l.kmh, source: l.assumed ? NO_SOURCE : net.limitSource, ...(l.assumed ? { assumed: true } : {}) })),
      service,
      totalM: Math.min(s.at(-1)! - start, end + BEYOND_M),
      unitMaxKmh: unit.physics.maxSpeed,
      safety: unit.safety,
      lengthM, physics: unit.physics, gradient,
    },
    calls: stands,
    limits,
    coarse,
    trackAssumed: run.calls.flatMap((c, i) => (c.trackAssumed && i ? [{ fromM: stands[i - 1].posM, toM: stands[i].posM }] : [])),
    track,
    heard: net.heard(sections, begins, start),
    sections: sections.map((id, k) => ({ id, ...along(k, 0, begins[k + 1] - begins[k]) })),
    pieces: [...pieces].map(([id, stretch]) => ({ id, ...stretch })),
    gradient,
    originM: start - zero,
  };
}

/** Gives part of section `k`, in the section's own metres, a place along the whole. */
const placed = (sections: number[], begins: number[], start: number) => (k: number, from: number, to: number): Stretch => (sections[k] > 0
  ? { fromM: begins[k] + from - start, toM: begins[k] + to - start }
  : { fromM: begins[k + 1] - to - start, toM: begins[k + 1] - from - start });

/** The track of a film's way, in the shape of a run's. Distances, and so its `fit`, are the Route's own; `marks` has them beside the way's. */
export async function filmedTrack(from: Pick<ServiceSources<UnitFacts>, "index" | "piece">, { sections: way }: FilmWay, marks: number[][]): Promise<Pick<ServiceRun, "track" | "sections" | "heard">> {
  const net = new Tracks(from), ids = way.map(([id]) => id), end = marks.at(-1)![1];
  await net.load(ids.map((i) => net.pieceOf(i)));
  const before = (await net.straightOn(-ids[0], BEHIND_M)).reverse().map((i) => -i);
  const sections = [...before, ...ids, ...await net.straightOn(ids.at(-1)!, BEYOND_M)], rails = lay(net, sections), { begins } = rails;
  const zero = begins[before.length] - way[0][1], start = zero + marks[0][1];
  const track = cut(rails, start - BEHIND_M, zero + end + BEYOND_M, start), nose = track.fit[0][1];
  return {
    track: { ...track, fit: marks.map(([own, m]) => [own, nose + m - marks[0][1]]) },
    sections: sections.map((id, k) => ({ id, fromM: begins[k] - start, toM: begins[k + 1] - start })),
    heard: net.heard(sections, begins, start),
  };
}

const seconds = (at: Date | null, since: Date) => (at ? (at.getTime() - since.getTime()) / 1000 : null);

/** Where the timetable has the train at a moment: from call to call at an even speed. */
function placeAt(marks: number[][]): (t: number) => number {
  return (t) => {
    let i = 1;
    while (i < marks.length - 1 && marks[i][0] < t) i++;
    const [[t0, m0], [t1, m1]] = [marks[i - 1], marks[i]];
    return t >= t1 ? m1 : t <= t0 ? m0 : m0 + ((t - t0) / (t1 - t0)) * (m1 - m0);
  };
}

/** Track from end to end: points, heights, and distance. */
interface Rails { x: number[]; y: number[]; z: number[]; s: number[] }

/** Lays sections end to end. Also where each one begins, and the last one ends. */
function lay(net: Tracks, sections: number[]): Rails & { begins: number[] } {
  const x: number[] = [], y: number[] = [], z: number[] = [], s: number[] = [], begins: number[] = [];
  sections.forEach((i, k) => {
    const way = net.way(i);
    if (k && net.joints(sections[k - 1])[1] !== net.joints(i)[0]) throw new Error(`track ${sections[k - 1]} does not lead into track ${i}`);
    begins.push(k ? s.at(-1)! : 0);
    for (let j = k ? 1 : 0; j < way.x.length; j++) {
      s.push(s.length ? s.at(-1)! + Math.hypot(way.x[j] - x.at(-1)!, way.y[j] - y.at(-1)!) : 0);
      x.push(way.x[j]); y.push(way.y[j]); z.push(way.z[j]);
    }
  });
  begins.push(s.at(-1)!);
  return { x, y, z, s, begins };
}

/** The rails from one distance to another; past where they stop, the path runs straight on without them. */
function cut({ x, y, z, s }: Rails, from: number, to: number, start: number): ServiceRun["track"] {
  const first = s.findIndex((v) => v >= from), last = s.findLastIndex((v) => v <= to);
  const path: number[] = [], pathZ: number[] = [];
  const onward = (end: number, inner: number, metres: number) => {
    const d = Math.hypot(x[end] - x[inner], y[end] - y[inner]), points: number[][] = [];
    for (let m = STEP_M; m < metres + STEP_M; m += STEP_M) points.push([x[end] + ((x[end] - x[inner]) / d) * m, y[end] + ((y[end] - y[inner]) / d) * m, z[end]]);
    return points;
  };
  const lead = onward(first, first + 1, s[first] - from > STEP_M ? s[first] - from : 0).reverse();
  const tail = onward(last, last - 1, to - s[last] > STEP_M ? to - s[last] : 0);
  for (const [px, py, pz] of [...lead, ...x.slice(first, last + 1).map((v, i) => [v, y[first + i], z[first + i]]), ...tail]) {
    path.push(px, py); pathZ.push(pz);
  }
  const nose = start - s[first] + lead.length * STEP_M;
  return { path, pathZ, railed: [lead.length, lead.length + last - first], fit: [[0, nose], [1000, nose + 1000]] };
}

/** The slope from the train's tail to its nose, off heights kept every few metres so that asking is cheap. */
function slope(z: number[], s: number[], start: number, lengthM: number): (posM: number) => number {
  const level = new Float64Array(Math.floor(s.at(-1)! / STEP_M) + 1);
  for (let i = 0, j = 0; i < level.length; i++) {
    while (j < s.length - 2 && s[j + 1] < i * STEP_M) j++;
    level[i] = z[j] + ((i * STEP_M - s[j]) / (s[j + 1] - s[j])) * (z[j + 1] - z[j]);
  }
  const height = (at: number) => {
    const v = Math.max(0, Math.min(level.length - 1.001, at / STEP_M)), i = Math.floor(v);
    return level[i] + (v - i) * (level[i + 1] - level[i]);
  };
  return (posM) => (height(start + posM) - height(start + posM - lengthM)) / lengthM;
}

type Run = NetworkPaths["paths"][number]["runs"][number];
type Section = NonNullable<NetworkPiece["sections"]>[number];

/** Without a timetable, stations go by the map's names. */
type TrackSources = Pick<ServiceSources<UnitFacts>, "index" | "piece"> & Partial<Pick<ServiceSources<UnitFacts>, "timetable">>;

/** The network, as much of it as has been needed. A section's number is negative where it is run from its end to its start. */
class Tracks {
  private readonly sections = new Map<number, Section>();
  private readonly platforms = new Map<number, { stop: string; from: number; to: number }[]>();
  /** Joint -> the sections that lead away from it. */
  private readonly away = new Map<number, number[]>();
  private readonly switches = new Set<number>();
  private readonly diamonds = new Set<number>();
  private readonly bells = new Map<number, number[]>();
  private readonly asked = new Map<string, Promise<void>>();
  private readonly from: TrackSources;
  private readonly known: Set<string>;

  constructor(from: TrackSources) {
    this.from = from;
    this.known = new Set(from.index.pieces.map((p) => p.id));
  }

  async load(ids: string[]): Promise<void> {
    await Promise.all([...new Set(ids)].filter((id) => this.known.has(id)).map((id) => {
      if (!this.asked.has(id)) this.asked.set(id, this.from.piece(id).then((p) => this.add(p)));
      return this.asked.get(id);
    }));
  }

  private add(piece: NetworkPiece): void {
    const file = <T>(map: Map<number, T[]>, key: number, value: T) => map.set(key, [...map.get(key) ?? [], value]);
    for (const s of piece.sections ?? []) {
      this.sections.set(s.id, s);
      file(this.away, s.joints[0], s.id);
      file(this.away, s.joints[1], -s.id);
    }
    for (const joint of piece.switches ?? []) this.switches.add(joint);
    for (const joint of piece.diamonds ?? []) this.diamonds.add(joint);
    for (const c of piece.crossings ?? []) if (c.has?.some((v) => v !== "barrier")) file(this.bells, c.section, c.at);
    for (const p of piece.platforms ?? []) for (const e of p.edges) file(this.platforms, e.section, { stop: p.stop, from: e.from, to: e.to });
  }

  pieceOf(i: number): string {
    const piece = this.from.index.pieces.find((p) => Math.abs(i) >= p.first && Math.abs(i) < p.first + p.sections);
    if (!piece) throw new Error(`the network has no track ${Math.abs(i)}`);
    return piece.id;
  }

  /** The square a place is in. */
  square(x: number, y: number): string {
    const { cellM } = this.from.index;
    return `${Math.floor(x / cellM)}_${Math.floor(y / cellM)}`;
  }

  section(i: number): Section {
    const section = this.sections.get(Math.abs(i));
    if (!section) throw new Error(`track ${Math.abs(i)} is not in piece ${this.pieceOf(i)}`);
    return section;
  }

  get limitSource(): string { return this.from.index.source.limits ?? LIMIT_SOURCE; }

  platformsAt(i: number) { return this.platforms.get(Math.abs(i)) ?? []; }

  /** What a train hears of these sections as it runs over them. */
  heard(sections: number[], begins: number[], start: number): Heard {
    const it: Heard = { switches: [], diamonds: [], bells: [], tunnels: [], bridges: [], platforms: [] }, along = placed(sections, begins, start), inOrder = (a: Stretch, b: Stretch) => a.fromM - b.fromM;
    sections.forEach((i, k) => {
      const { tunnels = [], bridges = [] } = this.section(i), joint = this.joints(i)[0], begin = begins[k] - start;
      if (this.switches.has(joint)) it.switches.push({ atM: begin, facing: this.splits(i, joint) });
      if (this.diamonds.has(joint)) it.diamonds.push(begin);
      for (const at of this.bells.get(Math.abs(i)) ?? []) it.bells.push(along(k, at, at).fromM);
      for (const [from, to] of tunnels) it.tunnels.push(along(k, from, to));
      for (const [from, to] of bridges) it.bridges.push(along(k, from, to));
      for (const { from, to } of this.platformsAt(i)) it.platforms.push(along(k, from, to));
    });
    it.tunnels.sort(inOrder); it.bridges.sort(inOrder); it.platforms.sort(inOrder);
    return it;
  }
  /** Whether the switch a section begins with leads on to another track, and not in from one. */
  private splits(i: number, joint: number): boolean {
    const off = (s: number) => { const { x, y } = this.way(s), n = Math.min(3, x.length - 1); return Math.atan2(y[n] - y[0], x[n] - x[0]); }, on = off(i);
    const others = (this.away.get(joint) ?? []).filter((s) => s !== i).map((s) => Math.cos(off(s) - on));
    return others.length < 2 || others.some((c) => c > 0);
  }

  stationName(stop: string): string {
    return this.from.timetable?.stations.find((s) => s.id === stop)?.name ?? this.from.index.stops.find((s) => s.id === stop)?.name ?? stop;
  }

  /** What it starts from and what it leads to. */
  joints(i: number): number[] {
    const { joints } = this.section(i);
    return i > 0 ? joints : joints.toReversed();
  }

  /** Its points in metres, in the order a train meets them. */
  way(i: number): { x: number[]; y: number[]; z: number[] } {
    const { x, y, z } = this.section(i);
    const [a, b, c] = [x, y, z].map((v) => (i > 0 ? unpack(v) : unpack(v).reverse()));
    return { x: a, y: b, z: c };
  }

  /** The sections straight on from the end of one, until there are `metres` of them or the track stops. */
  async straightOn(from: number, metres: number): Promise<number[]> {
    const on: number[] = [];
    for (let at = from, gone = 0; gone < metres;) {
      const { x, y } = this.way(at), n = x.length - 1, ux = x[n] - x[n - 1], uy = y[n] - y[n - 1];
      const reach = this.from.index.cellM / 4;                    // the longest section's half, and more
      await this.load([-1, 1].flatMap((a) => [-1, 1].map((b) => this.square(x[n] + a * reach, y[n] + b * reach))));
      const turns = (this.away.get(this.joints(at)[1]) ?? []).filter((i) => i !== -at).map((i) => {
        const { x: p, y: q } = this.way(i), vx = p[1] - p[0], vy = q[1] - q[0];
        return { i, turn: Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * (180 / Math.PI) };
      });
      const best = turns.sort((a, b) => a.turn - b.turn)[0];
      if (!best || best.turn >= STRAIGHT || on.includes(best.i)) break;
      on.push(at = best.i);
      const w = this.way(at);
      for (let j = 1; j < w.x.length; j++) gone += Math.hypot(w.x[j] - w.x[j - 1], w.y[j] - w.y[j - 1]);
    }
    return on;
  }
}
