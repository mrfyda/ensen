// ─────────────────────────────────────────────────────────────────────────
//  SERVICE RUNNER — the gameplay seam   (ensen#1, ADR-0009)
//
//  Driving a Route IS running the scheduled Service its Recording captured.
//  This module is that Service as a pure state machine: no DOM, no engine
//  internals, no audio. Per tick it takes the Player's world —
//
//      { dt, pos, vel, notch }
//
//  — plus the Route package's stop table, schedule anchor and limits map, and
//  returns what the Service asks of the Player next (the task panel), the
//  scoring events worth a toast, and the (deliberately tiny) command
//  vocabulary the engine must execute: a discrete seek, and a wait-compression
//  clock jump. Nothing else. The engine stays generic.
//
//  The warp bends footage time, not wall time: the clock runs 1:1 in real
//  seconds against the measured timetable, whatever the Player does.
//
//  An ES module with no DOM, which is what lets the whole
//  gameplay layer be driven headlessly by scripted traces.
// ─────────────────────────────────────────────────────────────────────────

import { feltBy, lookAhead } from "./limits-ahead.ts";

import type { RouteMeta, TrainProfile } from "../../schemas/types.js";
import type { LimitAhead, LimitStretch } from "./limits-ahead.ts";
import type { Protection } from "./protection.ts";
import type { TrainPhysics } from "./train-physics.ts";

const KMH = 3.6; // m/s → km/h

/** A stop-table row as a Route package publishes it (meta.json). */
export type MetaStation = RouteMeta["stations"][number];
/** `assumed` where no source has one: told to the Player, and never scored. */
export type Limit = NonNullable<RouteMeta["limits"]>[number] & { assumed?: boolean };
/** The Unit's real safety equipment, as its Train profile publishes it (G3). */
export type SafetyDevice = NonNullable<TrainProfile["safety"]>;

/** What a Driver does, and a Player can leave to the game. */
export type Procedure = "vigilance" | "protection";

/** What the Player's world looks like on one tick. */
export interface TickInput {
  /** Seconds of WALL time since the last tick — the clock runs 1:1. */
  dt: number;
  /** Position along the engine coordinate (m). */
  pos: number;
  /** Speed (m/s). */
  vel: number;
  /** Master controller: +4..-4, or -5 for EB. */
  notch: number;
  /**
   * The confirm key was pressed since the last tick — an EDGE, never a held
   * key. Every confirm in the game is answered with this one input, so the
   * ritual is one reflex rather than four (G3, ensen#1 story 28).
   */
  confirm?: boolean;
  /**
   * The horn was sounded since the last tick. A driving action in its own
   * right: the JR EB device's sourced reset list is mascon, brake AND horn.
   */
  horn?: boolean;
  /** What the game does in the Player's place. */
  automatic?: ReadonlySet<Procedure>;
  /** The next signal ahead, where the line has working ones. Absent on a filmed Route: its signals are in the film. */
  signal?: SignalInput | null;
  /** The speeds that signals order, in metres from the nose. */
  speeds?: SpeedInput[];
  /** Seconds until a train that crosses this one here comes by, 0 while it does: the wait is not cut past that. */
  crossingS?: number | null;
}

/** A signal as the Driver knows it. */
export interface SignalInput {
  /** Tells it from every other. */
  id: number;
  /** What its plate says, where that is known. */
  name: string | null;
  kind: "home" | "starting" | "block" | "distant";
  aspect: "red" | "sight" | "yellow" | "double-yellow" | "yellow-green" | "green";
  /** Metres to it; negative where the train has run past it at danger. */
  distanceM: number;
  /** Metres to the signal at danger that this one, or Convel, tells of; null while there is none. */
  stopM: number | null;
  /** How many main signals stand before that one. */
  between?: number;
  /** It stands for a person's order to go. */
  order?: boolean;
  /** Metres before a signal at danger where the train itself rings, and the Driver has to brake and answer. */
  ringsM?: number | null;
  /** Past one at danger, or at sight: metres to the next train on the way, if any. */
  roomM?: number | null;
}

/** A speed ordered by a signal: from where to where, and from where on it only holds for the tail (m). */
export interface SpeedInput { fromM: number; toM: number; leftM: number; kmh: number; why: "sight" | "caution" }

export interface ServiceRunnerOpts {
  stations: MetaStation[];
  anchor: { wallClock: string; sourceT?: number | null; synthetic?: boolean };
  posAtSourceT: (t: number) => number;
  limits?: Limit[];
  service?: { name?: string; from?: string; to?: string };
  /** Total recorded distance (m) — what decides whether a terminus can be scored. */
  totalM?: number;
  /** The Unit's service ceiling, which clamps any sourced limit above it. */
  unitMaxKmh?: number;
  /** The whole train's length: a higher limit counts once its tail is past the board. */
  lengthM?: number;
  /** How it brakes, and the slope under it, to tell the Player of a lower limit in time. Without them none is told ahead. */
  physics?: TrainPhysics;
  gradient?(posM: number): number;
  /** The Unit's real safety equipment (Train profile). Absent → none modelled. */
  safety?: SafetyDevice;
  /** What watches its speed where the line has the same. Absent: the rule for every other train holds everywhere. */
  protection?: Protection;
  /**
   * Take up the Service at this station instead of its origin, so a long Route
   * fits a shorter session (story 31). The station's NAME — not its row number:
   * the published stop table carries rows with no measured time at all (four of
   * Campolide's thirteen), those rows are dropped before anything is scheduled,
   * and an index would therefore mean different stations on either side of that
   * filter. Names survive it, are unique within a stop table, and are already
   * what the debrief and the approach ritual key on.
   *
   * It must be a station the Service calls at, and not the terminus.
   */
  startAt?: string;
  /**
   * Bring the Service to a stand here instead of at its terminus (story 31,
   * the Segment). A station NAME, for the same reason `startAt` is one; it must
   * be a station the Service calls at, and it must lie beyond `startAt`.
   *
   * A chosen end is scored for accuracy where the real terminus often is not:
   * the terminus rule exists because the Recording stops ON its own last marker,
   * so the engine's end-of-line clamp decides where the train rests. Any station
   * short of that has footage running past it, so the Player owns the stop.
   */
  endAt?: string;
  /**
   * What the clock read when the train came in here from an earlier run. A train
   * that changes ends on the way is two runs, and a late first one makes the
   * second late: its hold opens at this reading if that is past the usual lead.
   */
  readyS?: number;
  rules?: Partial<Rules>;
}

/** A station once both table dialects have been reduced to one shape. */
interface Station {
  name: string;
  km: number;
  stops: boolean;
  arr: number | null;
  dep: number | null;
  posM: number;
  /** False where the Recording ends too close to the marker to score the stop. */
  scored: boolean;
}

export type ServiceEventType =
  | "penalty" | "compress" | "doors" | "chime" | "depart-window" | "departure"
  | "stop" | "overrun" | "arrival" | "finished" | "eb" | "system-brake" | "overspeed" | "limit-brake" | "signal-passed"
  | "confirm" | "confirm-due";

/**
 * What is being confirmed. The first two are operational ritual — the Driver's
 * point-and-call, which the Service asks for; the third is the Unit's own
 * equipment asking (G3, stories 28 and 29), and the last ATS-SW before a signal
 * at danger (docs/signalling-japan.md): it takes the answer only with the brake on.
 */
export type ConfirmKind = "departure-check" | "approach" | "device" | "ats";

// The event payload is deliberately permissive: this is a message bus with a
// dozen shapes on it, read by the in-cab toast, the debrief and the test suite.
// The NAME is what must not drift, so that is the part the type pins.
export type ServiceEvent = { type: ServiceEventType; clock: string; clockS: number } & Record<string, any>;

/** The whole command vocabulary the engine must execute. Deliberately three. */
export type ServiceCommand =
  | { cmd: "seek"; posM: number }
  | { cmd: "compress"; jumpS: number; fadeS: number; toClock: string }
  /** The handle goes to coasting. */
  | { cmd: "coast" };

export interface TickResult {
  events: ServiceEvent[];
  commands: ServiceCommand[];
}

export interface AxisScore {
  score: number | null;
  weight: number;
  samples: number;
}

export interface TimingCell {
  scheduledClock: string;
  actualClock: string | null;
  deltaS: number | null;
  score: number | null;
  /** How many of those seconds signals at danger kept it, which are not scored. */
  keptS: number | null;
}

/** What the run to a station was like, for the debrief to say why. */
export interface Way {
  /** The most it was over a limit that is scored (km/h). */
  overKmh: number;
  /** Points off the ride for the handle and the pull, and how far before the station the worst of it was; and for the jolt at the end. */
  rough: number;
  roughM: number;
  jolt: number;
  /** How fast it came by INBOUND_M before the mark (km/h), and how long the last LAST_M took (s). */
  inKmh: number | null;
  lastS: number;
  /** Seconds given away below the limit with the handle neither braking nor pulling away: at about what speed, and under which limit, most of them. */
  slow: { s: number; kmh: number; limitKmh: number } | null;
  /** The emergency brake was put in, by whomever. */
  eb: boolean;
  /** The train protection that braked it, by its name. */
  braked: string | null;
}

/** One penalty, or one time over a limit: what it took off safety, and where. */
export interface Fault {
  reason: string;
  points: number;
  clockS: number;
  /** The row of the station it was at, or on the way to; how far before that, and how fast. */
  station: number;
  beforeM: number;
  kmh: number;
  /** What the system braked for; the signal's name; what was asked and not answered. */
  cause?: string;
  name?: string;
  label?: string;
  /** Over which limit and by how much at the most (km/h); whether that had just come down, or power was on. */
  over?: { limitKmh: number; mostKmh: number; lower: boolean; power: boolean };
}

export interface StationRow {
  name: string;
  km: number;
  arr: TimingCell | null;
  dep: TimingCell | null;
  stopErrorM: number | null;
  stopScore: number | null;
  overrun: boolean;
  way: Way;
}

export interface Scorecard {
  service: { name?: string; from?: string; to?: string };
  syntheticAnchor: boolean;
  grade: string;
  total: number;
  axes: Record<"driving" | "stopping" | "punctuality" | "safety", AxisScore>;
  penalties: { reason: string; points: number; count: number }[];
  penaltyTotal: number;
  /** Each of them by itself, in the order they came. */
  faults: Fault[];
  driving: { jerk: number; notch: number; jolt: number };
  /** Signals passed at danger, and seconds kept waiting at others. Null where the line has no working signals. */
  signals: { passed: number; heldS: number } | null;
  stations: StationRow[];
}

export interface LimitView {
  kmh: number;
  sourcedKmh: number;
  clampedByUnit: boolean;
  source: string;
  /** No source has it: it is neither scored nor enforced, so never `over`. */
  assumed: boolean;
  over: boolean;
  warn: boolean;
  /** Metres until the tail is past it too, where the nose already is; else null. */
  tailM: number | null;
  /** Seconds until the system brakes, if the train stays over it; null while it is slowing down, and where train protection watches. */
  brakesInS: number | null;
  /** What signal it is from, where it is not from a board: one that lets the train go on at sight, or a yellow one. */
  why: SpeedInput["why"] | null;
}

export interface NextStopView {
  name: string;
  distanceM: number;
  fine: boolean;
  metres: boolean;
  bandM: number;
  inBand: boolean;
  errorM: number;
}

/** A confirm standing over the cab, waiting on the one key. */
export interface ConfirmView {
  kind: ConfirmKind;
  /** What the Player is answering — "Departure check", or the device's own name. */
  label: string;
  /** Seconds left to answer. */
  remainS: number;
  /** The full window, so the HUD can draw how much of it is gone. */
  windowS: number;
  /** True where letting this one lapse puts the brake in by itself. */
  ebOnMiss: boolean;
}

/** What the train protection does, where the train and the line have it. */
export interface ProtectionView {
  name: string;
  /** It warns: it brakes from this speed on. Null while it has nothing to say. */
  brakesAtKmh: number | null;
  /** Its brake is in: `held` until the speed is right, then `free` for the Driver to take back. */
  brake: "held" | "free" | null;
}

export interface ServiceView {
  phase: "hold" | "running" | "finished";
  objective: string;
  station: string;
  clock: string;
  clockS: number;
  scheduledClock: string | null;
  countdownS: number | null;
  departWindowOpen: boolean;
  serviceLabel: string;
  syntheticAnchor: boolean;
  bandM: number;
  doorsOpen: boolean;
  nextStop: NextStopView | null;
  /** The confirm being asked for, if any. Nothing asking → nothing drawn. */
  confirm: ConfirmView | null;
  ebLock: { active: boolean; remainS: number };
  protection: ProtectionView | null;
  /** The notch at which a brake that the Driver did not put in holds the handle, at least; null while it is theirs to move. */
  held: number | null;
  limit: LimitView | null;
  /** The next lower limit, once it is near enough to matter to this train. */
  limitAhead: LimitAhead | null;
  /** The signal at danger that the Driver is told of, as a limit of nought. */
  stopAhead: LimitAhead | null;
  /** The next signal, as it came in. */
  signal: SignalInput | null;
  /** The speeds that signals order, along the engine coordinate. */
  ordered: LimitStretch[];
  overspeed: { active: boolean; points: number; sustainedS: number };
  score: number;
  driving: { jerk: number; notch: number; jolt: number; score: number };
  nextEvents: { station: string; kind: "arr" | "dep"; clock: string; scheduledS: number }[];
}

export interface ServiceRunner {
  view(): ServiceView;
  tick(input: TickInput): TickResult;
  scorecard(): Scorecard;
  rules: Rules;
  /**
   * Where the engine must place the train before the first tick. Zero for a
   * Service taken up at its origin; the chosen station's position otherwise
   * (story 31) — the runner owns the stop table, so it owns this answer.
   */
  startPosM: number;
}

// ── v1 rules ───────────────────────────────────────────────────────────
// Committed defaults from the spec, tuned forgiving-first. Retuning these
// from real runs is balancing, not redesign — so they live in one table.
const RULES = {
  // Stop band — ±3 m centred on the stop, scored on concentric rings.
  bandM: 3,
  ringFullM: 0.5,          // |e| ≤ 50 cm  → 100 %
  ringMidM: 1.5,           // |e| ≤ 1.5 m  →  90 %
  ringMidPct: 90,          // …then a linear taper 90 → 40 % out to the band edge
  ringEdgePct: 40,
  restSpeedMps: 0.05,      // speed below which the train counts as at rest (m/s)

  // Punctuality — per arrival AND departure event.
  punctualFullS: 15,       // |Δ| ≤ 15 s → 100 %
  punctualZeroS: 120,      // linear taper to zero at ±120 s

  // Waits. A hold with real dead time in it compresses rather than becoming
  // dead screen time; a late arrival gets the minimum boarding ritual.
  preDepartureLeadS: 60,   // the run opens this far before scheduled departure
  compressMinDeadS: 30,    // only waits longer than this compress
  compressLiveS: 10,       // …after this much lived time
  compressToS: 15,         // clock rolls to T−15 s
  compressSightS: 20,      // …or to so long before a train that is to be crossed comes by
  compressFadeS: 1,        // presentation only (hard cut under reduced motion)
  chimeLeadS: 8,           // doors close / departure chime at T−8 s
  minRitualS: 20,          // late arrival: minimum boarding ritual

  // Emergency brake — a handle position below full service brake.
  ebNotch: -5,
  serviceNotch: -4,        // full service brake, which train protection puts in
  ebLockoutS: 10,
  departMoveM: 0.5,        // rolling this far clear of the platform is "departed"

  // Approach aids.
  fineGaugeM: 100,         // fine stop gauge under 100 m
  metreReadoutM: 10,       // metre-level readout under 10 m

  // The ritual (G3). One key answers everything; the window is the same
  // whoever is asking, so the reflex is one reflex.
  confirmWindowS: 5,       // answer inside this or it counts as missed
  atsWindowS: 5,           // ATS-SW: seconds from its bell to the emergency brake
  approachConfirmM: 600,   // the approach confirm, at the real board distance
  confirmMissEb: 2,        // this many missed IN A ROW and the system brakes

  // Speed limits (G2).
  limitWarnKmh: 3,         // warning tone this far below the limit
  limitEbOverKmh: 20,      // gross overspeed → system EB
  limitEbSustainS: 5,      // …or this long over the limit without slowing down

  // Penalties, all against the safety axis (which floors at 0).
  penOverspeedPerS: 1,
  penSystemEb: 50,
  penSystemBrake: 25,      // train protection: the service brake, and not the emergency one
  penOverrun: 100,
  penEarlyDeparture: 100,
  penMissedConfirm: 10,
  penSignal: 100,

  // Signals.
  signalSetBackM: 10,      // a train that ran past one at danger is put back this far short of it
  signalRoomM: 30,         // …at once, and not at rest, if it comes so near another train there
  signalHeldM: 60,         // standing this near one at danger is waiting for it
  sightRoomM: 30,          // at sight, a train that is still moving this near another has not stopped in time

  // Ride quality. In this engine acceleration steps only when the Notch
  // moves, so "jerk" is measured as that step in m/s² (frame-rate
  // independent), not as a per-second derivative.
  jerkFreeMs2: 0.25,       // a single-notch move is free
  jerkWeight: 3,
  notchJumpWeight: 2,      // per extra step in a multi-notch slam
  joltFreeMs2: 0.5,        // cushion-stop tolerance
  joltWeight: 25,

  axes: { driving: 0.20, stopping: 0.25, punctuality: 0.30, safety: 0.25 },
  difficulty: 1.0,
  grades: [[95, "S"], [85, "A"], [70, "B"], [50, "C"], [0, "D"]] as [number, string][],
};

/** The tuning table's own shape — overridable per runner via `opts.rules`. */
export type Rules = typeof RULES;

// ── Clock helpers ──────────────────────────────────────────────────────
const DAY = 86400;
/** How far before its mark a train's speed tells whether it can stop there, and what is the last of the way in (m). */
const INBOUND_M = 250, LAST_M = 100;
// Wall time accumulates as a sum of frame deltas, so every threshold gets a
// microsecond of slack rather than tripping a frame late on float drift.
const EPS = 1e-6;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

function parseClock(hms: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(hms || "").trim());
  if (!m) throw new Error(`service-runner: bad wall-clock anchor "${hms}"`);
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
}

function formatClock(s: number): string {
  const t = Math.floor((((s + EPS) % DAY) + DAY) % DAY);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(t / 3600))}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}`;
}

// ── Route normalisation ────────────────────────────────────────────────
// Two station-table dialects ship in the Route packages: stopping services
// carry {arr, dep, stop}, the non-stop run carries {t, kind}. Both reduce to
// the same thing — a source-time offset per event, and whether the Service
// stands there.
function stationSourceT(s: MetaStation): number | null {
  return s.arr != null ? s.arr : (s.dep != null ? s.dep : s.t ?? null);
}

function normaliseStations(stations: MetaStation[], posAtSourceT: (t: number) => number): Omit<Station, "scored">[] {
  const list = stations.filter((s) => stationSourceT(s) != null);
  return list.map((s, i) => {
    const first = i === 0, last = i === list.length - 1;
    // Termini always bookend the Service: the origin is where it departs
    // from, the terminus where it comes to a stand. Everything between is a
    // stop only if the Recording's own run stood there.
    const stops = first || last || s.stop === true || s.kind === "arr";
    // A station the Service runs through has a passing time, not a scheduled
    // arrival and departure — there is nothing there to be punctual about.
    // Every station in `list` carries a source time — that is what it was
    // filtered on — so this is the one place the null is known to be gone.
    const sourceT = stationSourceT(s) as number;
    return {
      name: s.name,
      km: s.km,
      stops,
      arr: !stops || first ? null : (s.arr != null ? s.arr : s.t ?? null),
      dep: !stops || last ? null : (s.dep != null ? s.dep : s.t ?? null),
      posM: posAtSourceT(sourceT),
    };
  });
}

// ── Scoring primitives ─────────────────────────────────────────────────
// Punctuality is scored per timetable event — every arrival AND every
// departure — so the timetable is the game from end to end.
function punctualityScore(deltaS: number, rules: Rules): number {
  const a = Math.abs(deltaS);
  if (a <= rules.punctualFullS) return 100;
  if (a >= rules.punctualZeroS) return 0;
  return 100 * (1 - (a - rules.punctualFullS) / (rules.punctualZeroS - rules.punctualFullS));
}

// Stopping accuracy, on concentric rings around the marker. Beyond the band
// the stop was never committed, so it scores nothing.
function stopScore(errorM: number, rules: Rules): number {
  const e = Math.abs(errorM);
  if (e <= rules.ringFullM) return 100;
  if (e <= rules.ringMidM) return rules.ringMidPct;
  if (e <= rules.bandM) {
    const f = (e - rules.ringMidM) / (rules.bandM - rules.ringMidM);
    return rules.ringMidPct + f * (rules.ringEdgePct - rules.ringMidPct);
  }
  return 0;
}

// Route km ← → engine metres. The limits maps are published against the
// line's own chainage; the engine's coordinate is measured distance along the
// Recording. The station table anchors both, so re-base through it (piecewise
// linear, the end segments' scale extended past the termini).
function makeKmToM(stations: Station[]): (km: number) => number {
  const pts = stations
    .filter((s) => Number.isFinite(s.km) && Number.isFinite(s.posM))
    .sort((a, b) => a.km - b.km);
  if (pts.length < 2) return (km: number) => km * 1000;
  return (km: number) => {
    if (km <= pts[0].km) {
      const scale = (pts[1].posM - pts[0].posM) / (pts[1].km - pts[0].km);
      return pts[0].posM + (km - pts[0].km) * scale;
    }
    for (let i = 1; i < pts.length; i++) {
      if (km <= pts[i].km) {
        const a = pts[i - 1], b = pts[i];
        return a.posM + ((km - a.km) / (b.km - a.km)) * (b.posM - a.posM);
      }
    }
    const a = pts[pts.length - 2], b = pts[pts.length - 1];
    return b.posM + (km - b.km) * ((b.posM - a.posM) / (b.km - a.km));
  };
}

// Human labels for the penalty reasons this module emits, next to the
// vocabulary itself: what the display says as one is given.
const PENALTY_LABELS: Record<string, string> = {
  "overspeed": "Overspeed",
  "system-eb": "Emergency brake applied by the system",
  "system-brake": "Brake applied by the train protection",
  "overrun": "Station overrun",
  "early-departure": "Departed before the ritual completed",
  "missed-confirm": "Missed confirmation",
  "signal-at-danger": "Passed a signal at danger",
  "too-near": "Ran up too near the train ahead, at sight",
};

const clamp100 = (x: number) => Math.max(0, Math.min(100, x));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round1 = (x: number) => Math.round(x * 10) / 10;

function gradeFor(total: number, rules: Rules): string {
  for (const [floor, letter] of rules.grades) if (total >= floor) return letter;
  return rules.grades[rules.grades.length - 1][1];
}

// Where the Player books on (story 31). Refusing loudly rather than falling back
// to the origin is the point: a start that silently slid back would hand a
// 54-minute run to someone who asked for the last three stops, and the only
// symptom would be a Service that felt long.
function resolveStartIdx(stations: Station[], want: string | undefined | null): number {
  if (want == null || want === "") return 0;
  const bookable = stations.slice(0, -1).filter((s) => s.stops && s.dep != null).map((s) => s.name);
  const idx = stations.findIndex((s) => s.name === want);
  if (idx < 0) {
    throw new Error(`service-runner: "${want}" is not a station on this Service.`
      + ` Take it up at one of: ${bookable.join(", ")}`);
  }
  if (idx === stations.length - 1) {
    throw new Error(`service-runner: cannot take up the Service at ${want} — it is the terminus,`
      + " so there would be nothing to drive");
  }
  if (!stations[idx].stops || stations[idx].dep == null) {
    throw new Error(`service-runner: cannot take up the Service at ${want} — it runs through without calling,`
      + ` so there is no departure to book on to. Try one of: ${bookable.join(", ")}`);
  }
  return idx;
}

// Where the Service is brought to a stand. Absent → its own terminus, which is
// the whole published run.
function resolveEndIdx(stations: Station[], want: string | undefined | null, startIdx: number): number {
  const last = stations.length - 1;
  if (want == null || want === "") return last;
  const idx = stations.findIndex((s) => s.name === want);
  if (idx < 0) {
    const callable = stations.slice(startIdx + 1).filter((s) => s.stops).map((s) => s.name);
    throw new Error(`service-runner: "${want}" is not a station on this Service.`
      + ` Finish at one of: ${callable.join(", ")}`);
  }
  if (idx <= startIdx) {
    throw new Error(`service-runner: cannot finish at ${want} — it is not beyond ${stations[startIdx].name},`
      + " so there would be nothing to drive");
  }
  if (!stations[idx].stops) {
    throw new Error(`service-runner: cannot finish at ${want} — this Service runs through without calling,`
      + " so there is no arrival to finish on");
  }
  return idx;
}

// A train that changes ends on the way is driven as two runs, each with a runner of
// its own, and debriefed as the one Service it is. The station it turns round at is
// the last row of one and the first of the next.
function joinScorecards(cards: Scorecard[]): Scorecard {
  if (cards.length === 1) return cards[0];
  const stations: StationRow[] = [], faults: Fault[] = [];
  for (const card of cards) {
    const last = stations.pop(), [first, ...rest] = card.stations, km = last?.km ?? 0;
    for (const f of card.faults) faults.push({ ...f, station: f.station + stations.length });
    stations.push(last ? { ...last, dep: first.dep } : first, ...rest.map((s) => ({ ...s, km: km + s.km })));
  }
  const penalties = new Map<string, { reason: string; points: number; count: number }>();
  for (const p of cards.flatMap((c) => c.penalties)) {
    const had = penalties.get(p.reason);
    penalties.set(p.reason, { reason: p.reason, points: round1(p.points + (had?.points ?? 0)), count: p.count + (had?.count ?? 0) });
  }
  const penaltyTotal = round1(cards.reduce((sum, c) => sum + c.penaltyTotal, 0));
  // Each axis counts for as much as there was of it: stops, times, and approaches for the riding.
  const joined = (name: keyof Scorecard["axes"], worth: (c: Scorecard) => number): AxisScore => {
    const judged = cards.filter((c) => c.axes[name].score != null), all = judged.reduce((sum, c) => sum + worth(c), 0);
    return { score: all ? round1(judged.reduce((sum, c) => sum + c.axes[name].score! * worth(c), 0) / all) : null, weight: RULES.axes[name], samples: cards.reduce((sum, c) => sum + c.axes[name].samples, 0) };
  };
  const axes: Scorecard["axes"] = {
    driving: joined("driving", (c) => c.stations.length - 1), stopping: joined("stopping", (c) => c.axes.stopping.samples),
    punctuality: joined("punctuality", (c) => c.axes.punctuality.samples), safety: { score: clamp100(round1(100 - penaltyTotal)), weight: RULES.axes.safety, samples: 1 },
  };
  const signals = cards.flatMap((c) => c.signals ?? []);
  const live = Object.values(axes).filter((a) => a.score != null), total = round1(live.reduce((sum, a) => sum + a.score! * a.weight, 0) / live.reduce((sum, a) => sum + a.weight, 0));
  return {
    service: { ...cards[0].service, to: cards[cards.length - 1].service.to }, syntheticAnchor: cards.some((c) => c.syntheticAnchor),
    grade: gradeFor(total, RULES), total, axes, penalties: [...penalties.values()], penaltyTotal, faults,
    driving: { jerk: 0, notch: 0, jolt: 0, ...Object.fromEntries((["jerk", "notch", "jolt"] as const).map((k) => [k, round1(cards.reduce((sum, c) => sum + c.driving[k], 0))])) },
    signals: signals.length ? { passed: signals.reduce((sum, g) => sum + g.passed, 0), heldS: signals.reduce((sum, g) => sum + g.heldS, 0) } : null,
    stations,
  };
}

// ── The runner ─────────────────────────────────────────────────────────
function createServiceRunner(opts: ServiceRunnerOpts): ServiceRunner {
  const rules: Rules = Object.assign({}, RULES, opts.rules || {});
  const limits = opts.limits ?? [];
  const normalised = normaliseStations(opts.stations, opts.posAtSourceT);
  if (normalised.length < 2) throw new Error("service-runner: a Service needs at least two stations");

  const anchorWallS = parseClock(opts.anchor.wallClock);
  const anchorSourceT = opts.anchor.sourceT != null
    ? opts.anchor.sourceT
    : stationSourceT(opts.stations[0]) ?? 0;
  const sched = (offset: number) => anchorWallS + (offset - anchorSourceT);

  // Most ingested Recordings end ON the terminus marker — the footage simply
  // stops where the Driver did. With less run-off than the stop band, the
  // engine's end-of-line clamp decides where the train comes to rest, not the
  // Player: scoring it would hand out a free bullseye and put the overrun out
  // of reach. So that stop goes unscored for accuracy, the same discipline
  // the limits map applies to line speed nobody has published. Its
  // punctuality still counts — the terminal scoring the Service asks for.
  const published: Station[] = normalised.map((s, i) => ({
    ...s,
    scored: !s.stops || i < normalised.length - 1
      || (opts.totalM == null ? Infinity : opts.totalM - s.posM) > rules.bandM,
  }));

  // ── Taking the Service up part-way (story 31) ─────────────────────────
  // A long Route fits a shorter session by starting at a chosen station. The
  // whole implementation is this slice: from here down, `stations` is the run,
  // its first entry is where the Player books on, and every derived thing —
  // the timetable, the debrief rows, the ride-quality divisor, the terminus
  // rule — follows without knowing a start was chosen. The one thing that must
  // NOT move is the schedule anchor, which is the real service's real departure
  // time and is already resolved above against the published table.
  const startIdx = resolveStartIdx(published, opts.startAt);
  const endIdx = resolveEndIdx(published, opts.endAt, startIdx);
  const stations = published.slice(startIdx, endIdx + 1);
  // No arrival is scored at the station the Player books on at: they did not
  // run to it. Same shape the origin already has, for the same reason.
  if (startIdx > 0) stations[0] = { ...stations[0], arr: null };
  // …and no departure is scored at a chosen end: the Service ends on the
  // arrival, so its booked departure is somebody else's problem. Mirrors what
  // the published terminus already looks like.
  const lastRow = stations.length - 1;
  if (endIdx < published.length - 1) stations[lastRow] = { ...stations[lastRow], dep: null };

  // The station the run departs from has a departure time by construction — but
  // a Route package that manages to publish one without is a Service with no
  // schedule at all, and that must not read as 05:35 on a NaN.
  const originDep = stations[0].dep;
  if (originDep == null) {
    throw new Error(`service-runner: ${stations[0].name} carries no departure time — nothing to schedule against`);
  }
  const readyS = opts.readyS ?? -Infinity;
  let clockS = Math.max(sched(originDep) - rules.preDepartureLeadS, readyS);

  // The timetable as a flat event list in schedule order — every arrival and
  // every departure. The strip shows the next two; punctuality scores them
  // one by one as the Service passes them.
  const timetable: { station: string; stationIdx: number; kind: "arr" | "dep"; scheduledS: number }[] = [];
  stations.forEach((s, i) => {
    if (s.arr != null) timetable.push({ station: s.name, stationIdx: i, kind: "arr", scheduledS: sched(s.arr) });
    if (s.dep != null) timetable.push({ station: s.name, stationIdx: i, kind: "dep", scheduledS: sched(s.dep) });
  });
  timetable.sort((a, b) => a.scheduledS - b.scheduledS);
  let timetableCursor = 0;

  // ── state ────────────────────────────────────────────────────────────
  let phase: ServiceView["phase"] = "hold";
  let stationIdx = 0;          // the station being held at, or approached
  let departAt: number | null = Math.max(sched(originDep), readyS + rules.minRitualS);
  let departWindowOpen = false;
  let holdEnteredAt = clockS;  // wall time the current hold began
  let holdPosM = stations[0].posM; // where the train stands during this hold
  let keptS = 0;               // …and how long a signal has kept it there since it could go
  let signalLateS = 0;         // how much of its lateness is from standing at signals at danger
  let compressed = false;      // this hold has already had its dead time cut
  let chimed = false;
  let doorsOpen = true;
  let lastPos = stations[0].posM;
  let lastVel = 0;
  let prevNotch = 0;
  let ebUntil = -Infinity;     // wall time the EB release lockout expires

  // ── The ritual (G3) ──────────────────────────────────────────────────
  // One confirm stands at a time. The cab panel is narrow and two prompts at
  // once would be unreadable, so a second one waits its turn — and its window
  // starts when it is SHOWN, never while it queues, or a confirm could be
  // failed for being asked at a busy moment.
  interface Prompt {
    kind: ConfirmKind;
    label: string;
    windowS: number;
    deadline: number;
    /** The device's own alert IS its last warning, so letting it lapse brakes. */
    ebOnMiss: boolean;
  }
  let confirmActive: Prompt | null = null;
  let confirmQueued: Prompt | null = null;
  let missStreak = 0;               // consecutive, whoever was asking
  const askedApproach = new Set<string>();   // one approach confirm per station

  // The Unit's own equipment (story 29). Every device watches for the same
  // thing — an ABSENT DRIVER — and they differ only in their numbers. See the
  // profile schema for why the earlier per-Unit behaviour switch was wrong: a
  // real vigilance pedal is released unconsciously and never fires for an
  // attentive driver, so modelling it as a periodic prompt was less faithful
  // than modelling what it does.
  const device = opts.safety ?? null;
  // A device counts EITHER seconds or metres, never both — the profile
  // invariants refuse anything else, so this resolves once and cannot be
  // ambiguous. Distance is the Swiss Sicherheitssteuerung's own unit.
  const deviceByDistance = device?.cadenceM != null;
  const deviceCadence = device == null ? 0 : (device.cadenceM ?? device.cadenceS ?? 0);
  let deviceIdle = 0;               // seconds or metres, per deviceByDistance
  let deviceAlerting = false;

  // Ride quality, accumulated as deductions off 100. Acceleration in this
  // engine only steps when the handle moves, so "jerk" is that step in m/s².
  const drivePen = { jerk: 0, notch: 0, jolt: 0 };
  let prevVel = 0, prevAccel = 0, wasMoving = false, restDecel = 0;

  interface TimingEntry {
    station: string;
    kind: "arr" | "dep";
    scheduledS: number;
    actualS: number;
    deltaS: number;
    score: number;
    keptS: number;
  }
  interface StopEntry {
    station: string;
    errorM: number | null;
    score: number | null;
    overrun: boolean;
  }

  // The scorecard, accumulated as the Service is run. Overspeed is a time,
  // not an event — it ticks per second and lands as one debrief line.
  const ledger: {
    timing: TimingEntry[];
    stops: StopEntry[];
    penalties: Fault[];
    overspeedS: number;
    /** Each time over a limit, with its seconds for points. */
    spells: Fault[];
  } = { timing: [], stops: [], penalties: [], overspeedS: 0, spells: [] };
  const ways = stations.map(() => ({ overKmh: 0, rough: 0, roughM: 0, roughest: 0, jolt: 0, inKmh: null as number | null, lastS: 0, slow: new Map<number, { s: number; forS: number; m: number }>(), eb: false, braked: null as string | null }));
  let limitWas = Infinity;

  // Sourced limits, re-based onto the engine coordinate once, up front. The
  // Unit's own service ceiling is a hard clamp on whatever the line allows.
  const kmToM = makeKmToM(stations);
  const limitSegments = limits.map((l) => ({
    fromM: kmToM(l.fromKm),
    toM: kmToM(l.toKm),
    kmh: opts.unitMaxKmh != null ? Math.min(l.kmh, opts.unitMaxKmh) : l.kmh,
    sourcedKmh: l.kmh,
    clampedByUnit: opts.unitMaxKmh != null && l.kmh > opts.unitMaxKmh,
    source: l.source,
    assumed: !!l.assumed,
    why: null as SpeedInput["why"] | null,
  }));
  // A limits map authored from the start of the line must be in force from
  // pos 0, and one authored to the end must hold to the last recorded metre —
  // the termini's markers sit a little inside the engine coordinate, and a
  // sourced limit should not lapse in those few metres. Interior gaps are
  // untouched: an unsourced stretch stays unscored.
  if (limitSegments.length) {
    const firstKm = stations[0].km, lastKm = stations[stations.length - 1].km;
    const head = limitSegments[0], tail = limitSegments[limitSegments.length - 1];
    if (limits[0].fromKm <= firstKm + EPS) head.fromM = Math.min(head.fromM, 0);
    if (limits[limitSegments.length - 1].toKm >= lastKm - EPS && opts.totalM != null) {
      tail.toM = Math.max(tail.toM, opts.totalM);
    }
  }
  const felt = feltBy(limitSegments, opts.lengthM ?? 0), scored = feltBy(limitSegments.filter((l) => !l.assumed), opts.lengthM ?? 0);
  // The posted ones are watched by themselves too: a Player need not mind one that is only assumed before them.
  const lookout = <L extends LimitStretch>(limits: L[]) => ({ limits, next: lookAhead(limits, opts.physics!, opts.gradient ?? (() => 0)), told: null as LimitAhead | null });
  const lookouts = opts.physics ? [scored, felt, []].map(lookout) : [];
  /** What signals order, which comes and goes on the way: the last of the lookouts is for that. */
  let ordered: typeof felt = [];
  let limitAhead: LimitAhead | null = null;
  let stopping: ReturnType<typeof lookout> | null = null;
  let overspeedOn = false, overspeedSustainedS = 0, slowing = false;
  let braked: ProtectionView["brake"] = null;

  let signal: SignalInput | null = null;
  let passedId: number | null = null;          // the signal run past at danger, until the train is back before it
  let dangerM: number | null = null;           // how far the signal at danger ahead was a tick ago
  const signalled = { seen: false, passed: 0, heldS: 0 };

  const limitAt = (posM: number, among = scored) => {
    const here = (s: typeof felt[number]) => posM >= s.fromM - EPS && posM < s.toM;
    return ordered.filter(here).reduce((least, s) => (!least || s.kmh <= least.kmh ? s : least), among.find(here) ?? null);
  };
  const overspeedPoints = () => ledger.overspeedS * rules.penOverspeedPerS;

  let out: TickResult | null = null;              // per-tick collector
  const emit = (type: ServiceEventType, extra?: Record<string, unknown>) =>
    collect().events.push(Object.assign({ type, clock: formatClock(clockS), clockS }, extra));
  const command = (command: ServiceCommand) => collect().commands.push(command);
  // Every emit happens inside a tick, and saying so out loud beats a `!`: an
  // event raised outside one would otherwise vanish rather than fail.
  function collect(): TickResult {
    if (!out) throw new Error("service-runner: events can only be raised inside a tick");
    return out;
  }

  function penalise(reason: string, points: number, more: Partial<Fault> = {}) {
    ledger.penalties.push(faultHere(reason, points, more));
    emit("penalty", { reason, points });
  }
  function faultHere(reason: string, points: number, more: Partial<Fault>): Fault {
    const station = phase === "hold" ? stationIdx : nextStopIdx();
    return { reason, points, clockS, station, beforeM: Math.max(0, stations[station].posM - lastPos), kmh: lastVel * KMH, ...more };
  }

  // Record one timetable event (an arrival or a departure) against schedule.
  // Time that a signal at danger kept it is no fault of the Player's: that is not scored, until the train has caught up.
  function scoreTiming(station: Station, kind: "arr" | "dep", scheduledS: number): TimingEntry {
    const lateS = clockS - scheduledS, deltaS = Math.round(lateS);
    signalLateS = Math.max(0, Math.min(signalLateS, lateS));
    const ownS = Math.round(lateS - signalLateS), score = punctualityScore(ownS, rules);
    const entry = { station: station.name, kind, scheduledS, actualS: clockS, deltaS, score, keptS: deltaS - ownS };
    ledger.timing.push(entry);
    while (timetableCursor < timetable.length
      && !(timetable[timetableCursor].station === station.name && timetable[timetableCursor].kind === kind)) {
      timetableCursor++;   // a skipped-over row can only be one already behind us
    }
    timetableCursor++;
    return entry;
  }

  // A hold with real dead time in it is cut down rather than left as dead
  // screen time: live the first stretch, then roll the clock to just before
  // departure. Timetable arithmetic is untouched — only lived time is.
  function maybeCompress(departS: number, crossingS: number | null) {
    if (compressed) return;
    if (departS - holdEnteredAt < rules.compressMinDeadS - EPS) { compressed = true; return; }
    if (clockS - holdEnteredAt < rules.compressLiveS - EPS) return;
    let target = departS - rules.compressToS;
    if (crossingS != null && clockS + crossingS - rules.compressSightS < target) {
      target = clockS + crossingS - rules.compressSightS;
      if (target < clockS + rules.compressToS) return;       // it is about to come: the rest of the wait is cut once it has
    } else compressed = true;
    if (target <= clockS + EPS) return;
    const jumpS = round3(target - clockS);
    clockS = target;
    command({ cmd: "compress", jumpS, fadeS: rules.compressFadeS, toClock: formatClock(clockS) });
    emit("compress", { jumpS, toClock: formatClock(clockS) });
  }

  function tickHold(input: TickInput) {
    // A hold is only ever entered at a station the Service departs from, so this
    // is set. Saying so beats letting it through: with departAt null every
    // comparison below is against NaN, and the Service sits in the dwell for
    // ever — no chime, no depart window, no clue why.
    const departS = departAt;
    if (departS == null) {
      throw new Error(`service-runner: holding at ${stations[stationIdx].name} with no scheduled departure`);
    }
    maybeCompress(departS, input.crossingS ?? null);
    // Doors close and the chime rings shortly before the off — the ritual
    // that makes a dwell read as railway operation rather than a pause.
    if (!chimed && clockS >= departS - rules.chimeLeadS - EPS) {
      chimed = true;
      doorsOpen = false;
      emit("doors", { open: false, station: stations[stationIdx].name });
      emit("chime", { station: stations[stationIdx].name });
      // The departure check rides the chime: doors shut, the call made, and the
      // window opens after it — the real sequence, and the confirm never
      // competes with the instruction to go.
      ask("departure-check", "Departure check", rules.confirmWindowS);
    }
    if (!departWindowOpen && clockS >= departS - EPS) {
      departWindowOpen = true;
      emit("depart-window", { station: stations[stationIdx].name });
    }
    // The departure is the moment the train starts to move, whether or not
    // the Service was ready for it. (The distance test is a backstop for a
    // roll that creeps below the rest threshold between ticks.)
    if (input.vel > rules.restSpeedMps || input.pos > holdPosM + rules.departMoveM) depart();
  }

  function depart() {
    const station = stations[stationIdx];
    const early = !departWindowOpen;
    if (early) penalise("early-departure", rules.penEarlyDeparture);
    const t = station.dep == null ? null : scoreTiming(station, "dep", sched(station.dep));
    emit("departure", {
      station: station.name,
      early,
      deltaS: t ? t.deltaS : null,
      score: t ? t.score : null,
      keptS: Math.round(keptS),
    });
    if (!doorsOpen) { /* already closed by the ritual */ } else {
      doorsOpen = false;
      emit("doors", { open: false, station: station.name });
    }
    stationIdx += 1;
    phase = "running";
    departWindowOpen = false;
  }

  // Enter a hold at `idx`: doors open, boarding runs, and the depart window
  // opens at the scheduled minute — or, for a late arrival, after the minimum
  // ritual, so lateness costs schedule rather than boredom.
  function enterHold(idx: number, posM: number) {
    const station = stations[idx];
    stationIdx = idx;
    holdPosM = posM;
    keptS = 0;
    holdEnteredAt = clockS;
    compressed = false;
    chimed = false;
    departWindowOpen = false;
    departAt = station.dep == null ? null : Math.max(sched(station.dep), clockS + rules.minRitualS);
    phase = "hold";
    doorsOpen = true;
    emit("doors", { open: true, station: station.name });
  }

  function tickRunning(input: TickInput) {
    const idx = nextStopIdx();
    const station = stations[idx];
    const errorM = input.pos - station.posM;
    const atRest = input.vel <= rules.restSpeedMps;
    askApproachIfDue(station, -errorM);

    // Crossing the band's far edge still moving is an overrun — which is why
    // a scheduled stop can never simply be skipped. Where the Recording ends
    // on the marker there is nowhere to overrun to, so the test is skipped.
    if (station.scored && errorM > rules.bandM + EPS && !atRest) { overrun(idx, station); return; }
    // Commit is the first rest inside the band. Resting short of it commits
    // nothing: the Player inches up, paying only in schedule seconds.
    if (atRest && Math.abs(errorM) <= rules.bandM + EPS) commit(idx, station, errorM);
  }

  function commit(idx: number, station: Station, rawErrorM: number) {
    const errorM = Math.round(rawErrorM * 100) / 100;   // scored in centimetres
    const score = station.scored ? stopScore(errorM, rules) : null;
    if (station.scored) drivePen.jolt += ways[idx].jolt = rules.joltWeight * Math.max(0, restDecel - rules.joltFreeMs2);
    ledger.stops.push({ station: station.name, errorM, score, overrun: false });
    emit("stop", { station: station.name, errorM, score });
    arriveAt(idx, station);
  }

  function overrun(idx: number, station: Station) {
    ledger.stops.push({ station: station.name, errorM: null, score: 0, overrun: true });
    penalise("overrun", rules.penOverrun);
    emit("overrun", { station: station.name });
    // JR East's actual behaviour: the train is placed at the stop position —
    // a cut, never a reverse (ADR-0001/0003) — boarding runs, clock running.
    command({ cmd: "seek", posM: station.posM });
    lastPos = station.posM;
    arriveAt(idx, station, station.posM);
  }

  function arriveAt(idx: number, station: Station, atPosM?: number) {
    if (station.arr != null) {
      const t = scoreTiming(station, "arr", sched(station.arr));
      emit("arrival", { station: station.name, deltaS: t.deltaS, score: t.score });
    }
    if (idx >= stations.length - 1) finish();
    else enterHold(idx, atPosM != null ? atPosM : lastPos);
  }

  // ── The debrief ──────────────────────────────────────────────────────
  // Four axes. An axis with nothing to say (no stops on a non-stop Service)
  // drops out and its weight is shared across the rest, rather than scoring
  // the Player zero for something the Service never asked of them.
  function axisScores(): Scorecard["axes"] {
    const safety = clamp100(100 - ledger.penalties.reduce((a, p) => a + p.points, 0) - overspeedPoints());
    return {
      driving: { score: drivingScore(), weight: rules.axes.driving, samples: 1 },
      stopping: (() => {
        const judged = ledger.stops.filter((s): s is StopEntry & { score: number } => s.score != null);
        return {
          score: judged.length ? mean(judged.map((s) => s.score)) : null,
          weight: rules.axes.stopping,
          samples: judged.length,
        };
      })(),
      punctuality: {
        score: ledger.timing.length ? mean(ledger.timing.map((t) => t.score)) : null,
        weight: rules.axes.punctuality,
        samples: ledger.timing.length,
      },
      safety: { score: safety, weight: rules.axes.safety, samples: 1 },
    };
  }

  function weightedTotal(axes: Scorecard["axes"]) {
    const live = Object.values(axes).filter((a): a is AxisScore & { score: number } => a.score != null);
    const w = live.reduce((a, x) => a + x.weight, 0) || 1;
    return live.reduce((a, x) => a + x.score * x.weight, 0) / w * rules.difficulty;
  }

  // One row per station: what the timetable asked, what the Player did.
  function stationRows(): StationRow[] {
    const timingFor = (name: string, kind: "arr" | "dep") =>
      ledger.timing.find((t) => t.station === name && t.kind === kind);
    const stopFor = (name: string) => ledger.stops.find((s) => s.station === name);
    return stations.map((s, i) => {
      const row: StationRow = { name: s.name, km: s.km, arr: null, dep: null, stopErrorM: null, stopScore: null, overrun: false, way: wayOf(i) };
      for (const kind of ["arr", "dep"] as const) {
        const offset = s[kind];
        if (offset == null) continue;
        const t = timingFor(s.name, kind);
        row[kind] = {
          scheduledClock: formatClock(sched(offset)),
          actualClock: t ? formatClock(t.actualS) : null,
          deltaS: t ? t.deltaS : null,
          score: t ? round1(t.score) : null,
          keptS: t ? t.keptS : null,
        };
      }
      const st = stopFor(s.name);
      if (st) {
        row.stopErrorM = st.errorM;
        row.stopScore = st.score == null ? null : round1(st.score);
        row.overrun = st.overrun;
      }
      return row;
    });
  }

  function wayOf(i: number): Way {
    const { overKmh, rough, roughM, jolt, inKmh, lastS, slow, eb, braked } = ways[i], [most] = [...slow].sort(([, a], [, b]) => b.s - a.s);
    return {
      overKmh: round1(overKmh), rough: round1(rough), roughM: Math.round(roughM), jolt: round1(jolt), inKmh: inKmh && round1(inKmh), lastS: round1(lastS), eb, braked,
      slow: most ? { s: round1(most[1].s), kmh: round1((most[1].m / most[1].forS) * KMH), limitKmh: most[0] } : null,
    };
  }

  const faults = () => [...ledger.penalties, ...ledger.spells].sort((a, b) => a.clockS - b.clockS).map((f) => ({ ...f, points: round1(f.points), clockS: round1(f.clockS), beforeM: Math.round(f.beforeM), kmh: round1(f.kmh), ...(f.over && { over: { ...f.over, mostKmh: round1(f.over.mostKmh) } }) }));

  function scorecard(): Scorecard {
    const axes = axisScores();
    const total = weightedTotal(axes);
    const byReason = new Map<string, { reason: string; points: number; count: number }>();
    for (const p of ledger.penalties) {
      const e = byReason.get(p.reason) || { reason: p.reason, points: 0, count: 0 };
      e.points += p.points; e.count += 1;
      byReason.set(p.reason, e);
    }
    if (ledger.overspeedS > 0) {
      byReason.set("overspeed", {
        reason: "overspeed",
        points: round1(overspeedPoints()),
        count: Math.round(ledger.overspeedS),
      });
    }
    for (const axis of Object.values(axes)) if (axis.score != null) axis.score = round1(axis.score);
    return {
      // A part-run reports the span actually driven, not the whole published
      // Service — but only then, because the published wording is the better
      // wording where it applies.
      service: startIdx > 0 || endIdx < published.length - 1
        ? { ...(opts.service || {}), from: stations[0].name, to: stations[stations.length - 1].name }
        : opts.service || { from: stations[0].name, to: stations[stations.length - 1].name },
      syntheticAnchor: !!opts.anchor.synthetic,
      grade: gradeFor(total, rules),
      total: round1(total),
      axes,
      penalties: [...byReason.values()],
      penaltyTotal: round1(ledger.penalties.reduce((a, p) => a + p.points, 0) + overspeedPoints()),
      faults: faults(),
      driving: { jerk: round1(drivePen.jerk), notch: round1(drivePen.notch), jolt: round1(drivePen.jolt) },
      signals: signalled.seen ? { passed: signalled.passed, heldS: Math.round(signalled.heldS) } : null,
      stations: stationRows(),
    };
  }

  function finish() {
    phase = "finished";
    doorsOpen = true;
    emit("finished", { scorecard: scorecard() });
  }

  function nextStopIdx(from = stationIdx) {
    for (let i = from; i < stations.length; i++) if (stations[i].stops) return i;
    return stations.length - 1;
  }

  // The EB sits below full service brake on the same handle. A Player who
  // calls it is doing their job — it costs ride quality and nothing else;
  // only an EB the system had to apply carries the safety penalty. Either
  // way the handle is locked in for the release period.
  function engageEb(reason: "player" | "system", cause?: string) {
    ebUntil = clockS + rules.ebLockoutS;
    overspeedSustainedS = 0;
    if (phase === "running") ways[nextStopIdx()].eb = true;
    if (reason === "system" && cause !== "signal") penalise("system-eb", rules.penSystemEb, { cause });   // a signal has its own price
    emit("eb", { reason, cause: cause || null, posM: lastPos });
  }

  // ── The ritual: confirms, and the Unit's equipment (G3) ──────────────
  //
  // Operational ritual and safety equipment are different things and they are
  // priced differently, each from its own source:
  //
  //   • ritual (the departure check, the 600 m approach) — a missed call is a
  //     deduction, and two missed IN A ROW hand the brake to the system. That
  //     is the spec's rule (ensen#1 story 28).
  //   • equipment — a missed EB-device alert brakes on the spot, because the
  //     buzzer WAS the warning: the sourced device is 60 s, then 5 s, then the
  //     brake, with no third chance. A missed vigilance acknowledgement takes
  //     the ritual's two strikes instead, and that is a DELIBERATE softening:
  //     the real device is a held pedal, and one dropped keystroke is not the
  //     same event as a foot coming off a pedal. Flagged in ADR-0009.
  function ask(kind: ConfirmKind, label: string, windowS: number, ebOnMiss = false) {
    const prompt: Prompt = { kind, label, windowS, deadline: 0, ebOnMiss };
    if (!confirmActive) {
      confirmActive = prompt;
      confirmActive.deadline = clockS + windowS;
      emit("confirm-due", { kind, label, windowS, posM: lastPos });
      return;
    }
    // Already asking this? Then it is already on screen. Otherwise it waits —
    // one deep, because a third confirm inside five seconds does not happen
    // without something else already being wrong.
    if (confirmActive.kind === kind || confirmQueued) return;
    confirmQueued = prompt;
  }

  function showQueued() {
    if (!confirmQueued) return;
    confirmActive = confirmQueued;
    confirmQueued = null;
    confirmActive.deadline = clockS + confirmActive.windowS;
    emit("confirm-due", {
      kind: confirmActive.kind,
      label: confirmActive.label,
      windowS: confirmActive.windowS,
      posM: lastPos,
    });
  }

  // Resolve whatever is standing BEFORE anything new is raised, so a keypress
  // can never answer a prompt that did not exist when the key went down.
  function tickConfirms(input: TickInput) {
    const p = confirmActive;
    if (!p) return;
    if (input.confirm && (p.kind !== "ats" || input.notch < 0)) {
      confirmActive = null;
      missStreak = 0;
      if (p.kind === "device") settleDevice();
      emit("confirm", { kind: p.kind, label: p.label, ok: true });
      showQueued();
      return;
    }
    if (clockS >= p.deadline - EPS) {
      confirmActive = null;
      missStreak += 1;
      if (p.kind === "device") settleDevice();
      emit("confirm", { kind: p.kind, label: p.label, ok: false });
      penalise("missed-confirm", rules.penMissedConfirm, { label: p.label });
      if (p.ebOnMiss || missStreak >= rules.confirmMissEb) {
        engageEb("system", p.kind === "device" || p.kind === "ats" ? p.kind : "confirm");
      }
      showQueued();
    }
  }

  function settleDevice() {
    deviceAlerting = false;
    deviceIdle = 0;
  }

  // The equipment. `armAboveKmh` is the device's own threshold, so a station
  // stand never trips one — and a train that slows back below it drops the
  // alert rather than being penalised for an alarm it has already answered by
  // stopping.
  //
  // Any control input is the Driver being present. That is the JR EB device's
  // own sourced reset list (mascon, brake, horn) and it is also what UIC 641
  // measures — "none of the controls are in operation" — so the same rule
  // serves both. A device left unanswered brakes on the FIRST miss, because
  // every source says so: its alert is already the last warning before the
  // brake, with no third chance in it.
  function tickDevice(input: TickInput, notchMoved: boolean, movedM: number) {
    if (!device) return;
    if (input.confirm || notchMoved || input.horn) settleDevice();
    if (input.automatic?.has("vigilance") || input.vel * KMH <= device.armAboveKmh + EPS) {
      settleDevice();
      if (confirmActive?.kind === "device") confirmActive = null;
      if (confirmQueued?.kind === "device") confirmQueued = null;
      return;
    }
    deviceIdle += deviceByDistance ? movedM : input.dt;
    if (!deviceAlerting && deviceIdle >= deviceCadence - EPS) {
      deviceAlerting = true;
      ask("device", device.device, device.alertS, true);
    }
  }

  // The ritual the Service itself asks for. The departure check rides the
  // chime — doors closed, the call made, and the window is open 8 s later, so
  // answering it is part of getting away rather than a competing demand. The
  // approach confirm fires at the real board distance out from the stop.
  function askApproachIfDue(station: Station, distanceM: number) {
    if (askedApproach.has(station.name)) return;
    if (distanceM > rules.approachConfirmM || distanceM <= 0) return;
    askedApproach.add(station.name);
    ask("approach", `Stop position — ${station.name}`, rules.confirmWindowS);
  }

  function confirmView(): ConfirmView | null {
    if (!confirmActive) return null;
    return {
      kind: confirmActive.kind,
      label: confirmActive.label,
      remainS: Math.max(0, round3(confirmActive.deadline - clockS)),
      windowS: confirmActive.windowS,
      ebOnMiss: confirmActive.ebOnMiss,
    };
  }

  const watching = (posM: number) => (opts.protection?.at(posM) ? opts.protection : null);

  // Speed limits (G2). Over a sourced limit the penalty ticks per second;
  // gross or sustained overspeed hands the brake to the system, or train
  // protection puts it in by its own rule. Where no limit is sourced, nothing
  // is claimed and nothing is scored.
  function tickLimits(input: TickInput) {
    const seg = limitAt(input.pos);
    if (braked) braked = seg && watching(input.pos) && input.vel * KMH > seg.kmh + EPS ? "held" : "free";
    if (braked === "free" && input.automatic?.has("protection")) { braked = null; command({ cmd: "coast" }); }
    if (!seg) {
      overspeedSustainedS = 0;
      if (overspeedOn) { overspeedOn = false; emit("overspeed", { over: false }); }
      return;
    }
    const kmh = input.vel * KMH;
    if (kmh <= seg.kmh + EPS) {
      overspeedSustainedS = 0;
      if (overspeedOn) { overspeedOn = false; emit("overspeed", { over: false, limitKmh: seg.kmh }); }
      return;
    }
    ledger.overspeedS += input.dt;
    const way = ways[rideTo()], overKmh = kmh - seg.kmh;
    way.overKmh = Math.max(way.overKmh, overKmh);
    if (!overspeedOn) ledger.spells.push(faultHere("overspeed", 0, { over: { limitKmh: seg.kmh, mostKmh: overKmh, lower: seg.kmh < limitWas, power: input.notch > 0 } }));
    const spell = ledger.spells.at(-1)!;
    spell.points += input.dt * rules.penOverspeedPerS;
    spell.over!.mostKmh = Math.max(spell.over!.mostKmh, overKmh);
    if (!overspeedOn) { overspeedOn = true; emit("overspeed", { over: true, limitKmh: seg.kmh, kmh }); }
    if (ebLockView().active) return;
    const guard = watching(input.pos);
    if (guard) {
      if (!braked && overKmh >= guard.brakesOverKmh - EPS) protect(guard.name, { ...spell.over! });
      return;
    }
    if (!slowing) overspeedSustainedS += input.dt;
    if (kmh > seg.kmh + rules.limitEbOverKmh) engageEb("system", "gross");
    else if (overspeedSustainedS >= rules.limitEbSustainS - EPS) engageEb("system", "sustained");
  }

  /** Train protection brakes, until the Driver takes the brake back. */
  function protect(name: string, over: Fault["over"]) {
    braked = "held";
    ways[rideTo()].braked = name;
    penalise("system-brake", rules.penSystemBrake, { cause: name, over });
    emit("system-brake", { cause: name, posM: lastPos });
  }

  function protectionView(): ProtectionView | null {
    const guard = watching(lastPos), seg = guard && limitAt(lastPos);
    if (!guard && !braked) return null;
    return { name: opts.protection!.name, brake: braked, brakesAtKmh: guard && seg && lastVel * KMH > seg.kmh + guard.warnsOverKmh + EPS ? seg.kmh + guard.brakesOverKmh : null };
  }

  // The one that is scored is shown first while the train is over it, even where a
  // lower one is assumed.
  function limitView(posM: number, velMs: number): LimitView | null {
    const kmh = velMs * KMH, posted = limitAt(posM), over = posted != null && kmh > posted.kmh + EPS;
    const seg = over ? posted : limitAt(posM, felt);
    if (!seg) return null;
    return {
      kmh: seg.kmh,
      sourcedKmh: seg.sourcedKmh,
      clampedByUnit: seg.clampedByUnit,
      source: seg.source,
      assumed: seg.assumed,
      over,
      warn: !over && !seg.assumed && kmh >= seg.kmh - rules.limitWarnKmh,
      why: seg.why,
      tailM: posM >= seg.leftM && seg.toM > posM ? seg.toM - posM : null,
      brakesInS: over && !slowing && !ebLockView().active && !watching(posM) ? Math.max(0, rules.limitEbSustainS - overspeedSustainedS) : null,
    };
  }

  function tickOrdered({ pos, speeds = [] }: TickInput) {
    const now = speeds.map(({ fromM, toM, leftM, kmh, why }) => ({ fromM: pos + fromM, toM: pos + toM, leftM: pos + leftM, kmh, why, sourcedKmh: kmh, clampedByUnit: false, source: "signal", assumed: false }));
    if (now.length === ordered.length && now.every((s, i) => s.kmh === ordered[i].kmh && Math.abs(s.fromM - ordered[i].fromM) < 1 && Math.abs(s.toM - ordered[i].toM) < 1)) return;
    ordered = now;
    if (opts.physics) lookouts[lookouts.length - 1] = lookout(ordered);
  }

  function tickLimitAhead(input: TickInput) {
    const before = limitAhead, call = phase === "finished" ? undefined : stations.slice(phase === "hold" ? stationIdx + 1 : stationIdx).find((s) => s.stops), gaining = input.dt > 0 ? (input.vel - prevVel) / input.dt : 0;
    for (const l of lookouts) {
      l.told = l.next({
        posM: input.pos, vel: input.vel, gaining,
        kmh: limitAt(input.pos, l.limits === ordered ? felt : l.limits)?.kmh ?? opts.physics!.maxSpeed, stopM: call?.posM ?? -Infinity,
      }, l.told);
    }
    const stopM = input.signal?.stopM, atM = input.pos + (stopM ?? NaN);
    if (!opts.physics || stopM == null) stopping = null;
    else {
      if (!stopping || Math.abs(stopping.limits[0].fromM - atM) >= 1) stopping = lookout([{ fromM: atM, toM: Infinity, kmh: 0 }]);
      // Once told it stays, though a lower limit has begun from which there is more time to brake.
      stopping.told = stopping.next({ posM: input.pos, vel: input.vel, gaining, kmh: limitAt(input.pos, felt)?.kmh ?? opts.physics.maxSpeed, stopM: Infinity }, stopping.told) ?? (stopping.told && { ...stopping.told, distanceM: stopM, brake: null });
    }
    limitAhead = lookouts.find((l) => l.told?.brake)?.told ?? lookouts.slice(1).flatMap((l) => l.told ?? []).sort((a, b) => a.distanceM - b.distanceM)[0] ?? null;
    const told = before?.kmh === limitAhead?.kmh ? before?.brake : null;
    if (limitAhead?.brake && limitAhead.brake !== told && told !== "harder") emit("limit-brake", { ...limitAhead });
  }

  // At sight a train has to stop short of the one ahead. One that does not is stopped at once: the game shows no collision.
  // A signal at danger is a stop. Running past one puts the emergency brake in, as
  // Convel does, and keeps it in until the train stands. Then, like an overrun, it is
  // placed back where it should have stopped: the track beyond is somebody else's.
  function tickSignal(input: TickInput) {
    signal = input.signal ?? null;
    if (!signal) return;
    signalled.seen = true;
    const atRest = input.vel <= rules.restSpeedMps;
    // It rings as the train runs over a place, and not when a signal further on becomes the one at danger.
    const { stopM, ringsM } = signal, wasM = dangerM;
    dangerM = stopM;
    if (ringsM && stopM !== null && wasM !== null && wasM > ringsM && stopM <= ringsM && wasM - stopM < 2 * input.vel * input.dt + 1) ask("ats", "Red signal ahead, brake first", rules.atsWindowS, true);
    if (signal.distanceM >= 0) {
      passedId = null;
      const waiting = phase === "running" || (phase === "hold" && departWindowOpen && signal.kind === "starting");
      if (atRest && waiting && signal.aspect === "red" && (phase === "hold" || signal.distanceM <= rules.signalHeldM)) {
        signalled.heldS += input.dt;
        signalLateS += input.dt;
        if (phase === "hold") keptS += input.dt;
      }
      if (!atRest && (signal.roomM ?? Infinity) < rules.sightRoomM) {
        penalise("too-near", rules.penSignal);
        lastPos = input.pos - (rules.sightRoomM + rules.signalSetBackM - signal.roomM!);
        command({ cmd: "seek", posM: lastPos });
      }
      return;
    }
    if (passedId !== signal.id) {
      passedId = signal.id;
      signalled.passed += 1;
      penalise("signal-at-danger", rules.penSignal, { name: signal.name ?? undefined });
      emit("signal-passed", { name: signal.name, kmh: input.vel * KMH });
      engageEb("system", "signal");
    }
    if (!atRest) ebUntil = clockS + rules.ebLockoutS;
    if (!atRest && (signal.roomM ?? Infinity) > rules.signalRoomM) return;
    lastPos = input.pos + signal.distanceM - rules.signalSetBackM;
    command({ cmd: "seek", posM: lastPos });
  }

  function tickEb(input: TickInput) {
    const wasEb = prevNotch <= rules.ebNotch;
    const isEb = input.notch <= rules.ebNotch;
    if (isEb && !wasEb) engageEb("player");
    // A single-step handle move is free, and any while the train stands; slamming across the scale on the move is not.
    const steps = Math.abs(input.notch - prevNotch);
    if (steps > 1 && input.vel > rules.restSpeedMps) { const off = rules.notchJumpWeight * (steps - 1); drivePen.notch += off; rough(off); }
    prevNotch = input.notch;
  }

  /** The station the train is going to, or will as soon as it moves. */
  const rideTo = () => nextStopIdx(phase === "hold" ? stationIdx + 1 : stationIdx);
  function rough(points: number) {
    const to = rideTo(), way = ways[to];
    way.rough += points;
    if (points > way.roughest) { way.roughest = points; way.roughM = Math.max(0, stations[to].posM - lastPos); }
  }

  /** How it gets on between stations. What is given away below the limit is not looked at where the train has to brake, or still gains. */
  function tickWay({ pos, vel, notch, dt }: TickInput, gaining: boolean) {
    const limitKmh = limitAt(pos)?.kmh ?? Infinity;
    limitWas = limitKmh;
    if (phase !== "running" || vel <= rules.restSpeedMps) return;
    const to = nextStopIdx(), way = ways[to], leftM = stations[to].posM - pos, kmh = vel * KMH;
    if (leftM <= INBOUND_M) way.inKmh ??= kmh;
    if (leftM <= LAST_M) way.lastS += dt;
    else if (kmh < limitKmh && limitKmh < Infinity && notch >= 0 && !(notch > 1 && gaining)) {
      const had = way.slow.get(limitKmh) ?? { s: 0, forS: 0, m: 0 };
      way.slow.set(limitKmh, { s: had.s + dt * (1 - kmh / limitKmh), forS: had.forS + dt, m: had.m + vel * dt });
    }
  }

  // Ride quality: the cushion-stop art matters, so watch the acceleration
  // steps while running and the deceleration still in hand at the moment the
  // train comes to rest.
  function tickRide(input: TickInput) {
    const moving = input.vel > rules.restSpeedMps;
    const accel = input.dt > 0 ? (input.vel - prevVel) / input.dt : 0;
    if (moving && wasMoving) {
      const off = rules.jerkWeight * Math.max(0, Math.abs(accel - prevAccel) - rules.jerkFreeMs2);
      drivePen.jerk += off;
      rough(off);
      prevAccel = accel;
    } else if (moving) {
      prevAccel = accel;                      // first moving tick: no step to measure yet
    } else if (wasMoving) {
      restDecel = Math.max(0, -prevAccel);    // the brake rate still on as it stopped
    }
    wasMoving = moving;
    prevVel = input.vel;
  }

  // Ride quality is a RATE, not a running total: deductions are shared across
  // the Service's station approaches. Otherwise a
  // 16-stop, 54-minute Route would score an order of magnitude worse than a
  // 3-stop one for identical driving, and every long Route would floor at 0.
  // The divisor is fixed up front so the live counter does not jump as stops
  // are made.
  const approachCount = Math.max(1, stations.filter((s) => s.stops).length - 1);

  function drivingScore() {
    return clamp100(100 - (drivePen.jerk + drivePen.notch + drivePen.jolt) / approachCount);
  }

  function ebLockView() {
    const remainS = ebUntil - clockS;
    return { active: remainS > 0, remainS: Math.max(0, remainS) };
  }

  // Kept to the Service's name alone: the task panel is narrow, and the
  // stations are already on its own third row and in the clock's event strip.
  // The full from → to belongs on the debrief.
  function serviceLabel() {
    return String((opts.service && opts.service.name) || "Service").toUpperCase();
  }

  // Live countdown to the stop being approached: the only braking aid the
  // Player gets (no brake-now hints, no target-speed overlay — ADR-0009).
  function nextStopView(): NextStopView | null {
    if (phase !== "running") return null;
    const s = stations[nextStopIdx()];
    const distanceM = s.posM - lastPos;
    return {
      name: s.name,
      distanceM,
      fine: distanceM <= rules.fineGaugeM,
      metres: distanceM <= rules.metreReadoutM,
      bandM: rules.bandM,
      inBand: Math.abs(distanceM) <= rules.bandM,
      errorM: -distanceM,           // signed: negative short of the marker
    };
  }

  function view(): ServiceView {
    const target = stations[Math.min(stationIdx, stations.length - 1)];
    return {
      phase,
      objective: phase === "hold"
        ? (!departWindowOpen ? "Wait for departure" : signal?.kind === "starting" && signal.aspect === "red" ? (signal.order ? "Wait for the order to go" : "Wait for the signal") : "Depart")
        : phase === "running" ? `Drive to ${stations[nextStopIdx()].name}`
        : "Service complete",
      station: target.name,
      clock: formatClock(clockS),
      clockS,
      scheduledClock: departAt == null ? null : formatClock(departAt),
      countdownS: departAt == null ? null : departAt - clockS,
      departWindowOpen,
      serviceLabel: serviceLabel(),
      syntheticAnchor: !!opts.anchor.synthetic,
      bandM: rules.bandM,
      doorsOpen,
      nextStop: nextStopView(),
      confirm: confirmView(),
      ebLock: ebLockView(),
      protection: protectionView(),
      held: ebLockView().active ? rules.ebNotch : braked ? rules.serviceNotch : null,
      limit: limitView(lastPos, lastVel),
      limitAhead,
      stopAhead: stopping?.told ?? null,
      signal,
      ordered,
      overspeed: { active: overspeedOn, points: round1(overspeedPoints()), sustainedS: round1(overspeedSustainedS) },
      score: round1(weightedTotal(axisScores())),
      driving: {
        jerk: round1(drivePen.jerk),
        notch: round1(drivePen.notch),
        jolt: round1(drivePen.jolt),
        score: round1(drivingScore()),
      },
      nextEvents: timetable.slice(timetableCursor, timetableCursor + 2)
        .map((e) => ({ station: e.station, kind: e.kind, clock: formatClock(e.scheduledS), scheduledS: e.scheduledS })),
    };
  }

  function tick(input: TickInput): TickResult {
    out = { events: [], commands: [] };
    clockS += input.dt;
    // Both read BEFORE the accumulators below are overwritten: the device counts
    // a handle move as the Driver being present, and a distance-triggered device
    // needs the ground covered on this tick. A backward jump is the overrun
    // seek, which is not running — hence the clamp at zero.
    const notchMoved = input.notch !== prevNotch;
    const movedM = Math.max(0, input.pos - lastPos);
    const gaining = input.vel > lastVel + EPS;
    slowing = input.vel < lastVel - EPS;
    lastPos = input.pos;
    lastVel = input.vel;
    // What is asked on the screen is answered first.
    if (input.confirm && !confirmActive && braked === "free") braked = null;
    tickConfirms(input);
    tickEb(input);
    tickOrdered(input);
    tickLimitAhead(input);
    tickRide(input);
    tickLimits(input);
    tickWay(input, gaining);
    tickSignal(input);
    tickDevice(input, notchMoved, movedM);
    if (phase === "hold") tickHold(input);
    else if (phase === "running") tickRunning(input);
    const result = out;
    out = null;
    return result;
  }

  return { view, tick, scorecard, rules, startPosM: stations[0].posM };
}

export { createServiceRunner, joinScorecards, RULES, PENALTY_LABELS, INBOUND_M, formatClock, normaliseStations, parseClock };
