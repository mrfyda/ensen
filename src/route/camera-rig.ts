// CAMERA RIG — holds the camera outside in the view the Player chose (camera-views.ts):
// picks the side where nothing will hide the train in the seconds to come, moves over
// before something does, goes through tunnels with the train, and flies from view to view.
//
// What is looked for ahead is kept for every few metres, so that a frame has only what is new to look at.

import { aimed, armOf, eased, framed, heldAt, LANES, LENS, lookedAt, lower, mix, RAD, SETTLED_S, Sight, smooth, Spring, TIGHT_M, turn, wayAt, WINDSCREEN_M } from "./camera-views.ts";

import type { Around, Lane, Point, Pose, Spot, ViewName } from "./camera-views.ts";

/** What the Player's hand does to a view: turns it round and up (radians), and brings it so much nearer. */
export interface Hand { spin: number; lift: number; scale: number }
/** The train as the camera follows it: its nose along the path. */
export interface Followed { s: number; velMs: number }
/** Where the cars of others are. */
type Trains = () => { x: number; y: number }[];

/** The way ahead is looked at every so many metres, for as many seconds, between a least and a most (m). */
const LOOK_M = 4, LOOK_S = 9, LOOKED_M = [8, 260];
/** How often it is thought over, and how long a side is kept (s). */
const THINK_S = 0.25, KEPT_S = 4;
/** What a side may cost that is taken without looking at the next, and how much better another has to be to go over to it. */
const GOOD = 0.15, BETTER = 0.15;
/** What it costs that the point looked at is hidden, or the end of the train that is further off, or that it runs where other trains do, or goes up by a metre, or through a mast; and to be in something. */
const HIDDEN = 0.7, HIDDEN_END = 0.3, IN_THE_WAY = 0.12, RISES = 0.05, IN_A_MAST = 0.5, BLIND = 1.5;
/** The most a camera is raised over what is in its way, and one that is held low, which may have a roof over it (m). */
const RAISED_M = 8, RAISED_LOW_M = 0.4, LOW_M = 5;
/** The most it is brought nearer instead, and by how much at a time, as a share of how far off it is. */
const PULLED = 0.4, PULL = 0.025;
/** Behind the last car in a tunnel, and before the nose; and from how far before a mouth it goes over to that (m). */
const TAIL_M = 14, BEFORE_M = 8, MOUTH_M = 40;
/** In the hall of a station, no further from the middle of our track than this: before the columns along its middle. */
const BY_EDGE_M = 4;
/** So far inside a mouth there is still daylight on the last car (m). */
const LIT_M = 12;
/** Without a train to be seen for longer than this, no view but the one ahead is kept (s). */
const HIDDEN_S = 8;
/** Where to stand by the line: so much of how far ahead it can be, metres right of it, and above the rail. The first are the best, and the last over the wires of other tracks. */
const PLACES = [[1, -12, 2.6], [1, -7, 2.6], [1, 12, 2.6], [1.2, -9, 2.6], [0.85, 8, 2.6], ...[2.6, 9].flatMap((up) => [0.7, 0.45].flatMap((far) => [-6, 6.5, -4.6, 5, -12, 12].map((off) => [far, off, up])))];
/** How far ahead that is of a train that stands, for every m/s it runs, and at most (m). */
const PLACE_M = [26, 5, 62];
/** The train has gone by once its last car is this far past, or what is looked at this far off (m), for so long (s). */
const PAST_M = 42, AWAY_M = 150, GONE_S = 0.5;
const DRIVER_S = 1.7, OUTSIDE_S = 1.2;
/** Less of a turn than this is made the short way, whichever that is (radians). */
const SHORT_WAY = 1.2;

/** `pull`: so much of the way to what is looked at the camera has to come nearer. */
interface Look { cost: number; lift: number; pull: number }
type Path = (f: number, from: Pose, to: Pose, nose: Point & { way: number }) => Pose;
/** `free`: from when to when, of all of it, the camera is in no cab, and can go higher than its path. */
interface Flight { from: Pose; moving: Point; path: Path; raisedM: number; free: [number, number]; t: number; lastsS: number }
const higher = ({ raisedM, free: [from, to] }: Flight, f: number) => raisedM * humped((f - from) / (to - from));
const humped = (f: number) => (f <= 0 || f >= 1 ? 0 : Math.sin(Math.PI * f) ** 1.4);

export class CameraRig {
  /** The one the Player chose, and the one that is shown, which is another in a tunnel. */
  view: ViewName = "driver";
  shown: ViewName = "driver";
  /** Whether the camera is inside the train. */
  aboard = true;
  /** How much of the cab is to be seen round it: 1 in the seat. */
  cab = 1;
  /** How many views and places it has taken: with each of them the Player's hand starts anew. */
  taken = 0;
  private readonly around: Around;
  private readonly sight: Sight;
  private readonly trainM: number;
  /** For a Player who asked for less motion: every change is a cut. */
  private readonly calm: boolean;
  private lane = 0;
  private looks = new Map<number, Look>();
  private round = 0;
  private thinkS = 0;
  private keptS = 0;
  private seconds = 0;
  private readonly right = new Spring(0);
  private readonly up = new Spring(0);
  private readonly turned = new Spring(0);
  private readonly lift = new Spring(0);
  private readonly pull = new Spring(0);
  private stand: Point | null = null;
  private goneS = 0;
  private lag = 0;
  private flight: Flight | null = null;
  private last: Pose | null = null;
  private moving: Point = { x: 0, y: 0, z: 0 };
  private nose: Point = { x: 0, y: 0, z: 0 };
  private s = 0;
  private v = 0;

  constructor(around: Around, trainM: number, calm: boolean) {
    this.around = around; this.sight = new Sight(around); this.trainM = trainM; this.calm = calm;
  }

  get flying(): boolean { return this.flight !== null; }
  /** Whether a view shows the train where it is. */
  works(view: ViewName, { s }: Followed): boolean {
    return view === "ahead" || view === "driver" || !this.boreAt(view === "behind" ? this.behindTail(s) - LIT_M : s);
  }

  /** Goes to a view: by a flight from where the camera is, or with `cut` at once. */
  go(view: ViewName, train: Followed, seat: Pose, cut = false): void {
    if (this.shown === "driver" && !this.flight) this.sit(train, seat);
    this.view = view;
    this.show(this.kept(view, train) ? view : "behind", train, seat, cut);
  }

  /** In the seat nothing is asked of it, and so it does not know where the train has come to. */
  private sit({ s, velMs }: Followed, seat: Pose): void {
    const { x, y, z } = this.around.line.at(s);
    this.s = s; this.v = velMs; this.last = seat; this.nose = { x, y, z }; this.moving = { x: 0, y: 0, z: 0 };
  }

  private show(view: ViewName, train: Followed, seat: Pose, cut: boolean): void {
    const from = this.last;
    this.shown = view;
    this.taken++;
    this.seconds = this.keptS = this.goneS = this.lag = this.round = 0;
    this.looks.clear();
    this.flight = null;
    if (view === "curb") {
      this.stand = this.place(train, cut || this.calm || !from ? 0 : OUTSIDE_S);
      const [{ right, up }] = LANES.ahead;
      this.right.set(right); this.up.set(up); this.turned.set(0); this.lift.set(0); this.pull.set(0);
    }
    else if (view !== "driver") this.take(this.choose(train), train);
    if (!cut && !this.calm && from) this.flight = this.plan(from, train, seat);
    if (this.flight) return;
    this.aboard = view === "driver";
    this.cab = this.aboard ? 1 : 0;
  }

  private take(lane: number, train: Followed): void {
    const { right, up, round } = this.lanes[lane];
    this.lane = lane;
    this.right.set(right); this.up.set(up); this.turned.set(round);
    this.lift.set(this.near(train, "lift")); this.pull.set(this.near(train, "pull"));
  }
  /** Where the camera behind the train is in a tunnel. */
  private behindTail(s: number): number { return s - this.trainM - TAIL_M; }
  /** Whether a side is held so low that a roof can be over it, and a train come through it. */
  private low({ up }: Pick<Lane, "up">): boolean { return this.shown !== "above" && up < LOW_M; }
  private get lanes(): Lane[] { return LANES[this.shown as keyof typeof LANES]; }

  /** One picture on. `seat` is how the Driver looks out. */
  step(train: Followed, dt: number, hand: Hand, seat: Pose, trains: Trains = () => []): Pose {
    const nose = this.around.line.at(train.s);
    if (Math.abs(train.s - this.s) > 100) this.jump(train, seat);
    this.s = train.s; this.v = train.velMs;
    if (this.seconds < SETTLED_S && this.seconds + dt >= SETTLED_S) this.looks.clear();
    this.seconds += dt;
    this.throughTunnels(train, seat);
    let pose = this.held(train, dt, hand, seat, trains);
    const flight = this.flight;
    if (flight) {
      flight.t += dt;
      const f = flight.t / flight.lastsS;
      if (f >= 1) this.flight = null;
      else pose = this.clear(this.flown(flight, f, pose, train.s), train);
    }
    const at = this.sight.spot(pose, train.s);
    this.aboard = this.inTrain(at, train.s);
    // The cab fades on the way to the windscreen.
    const from = this.aboard ? this.sight.spot(seat, train.s).s : 0;
    this.cab = this.aboard ? 1 - smooth((at.s - from) / (train.s + WINDSCREEN_M - from)) : 0;
    if (this.last && dt > 0) for (const k of ["x", "y", "z"] as const) this.moving[k] = Math.abs(nose[k] - this.nose[k]) < 20 ? (pose[k] - nose[k] - this.last[k] + this.nose[k]) / dt : 0;
    this.nose = { x: nose.x, y: nose.y, z: nose.z };
    return (this.last = pose);
  }

  /** The train is somewhere else at once: so is the camera. */
  private jump(train: Followed, seat: Pose): void { this.last = null; this.show(this.kept(this.view, train) ? this.view : "behind", train, seat, true); }

  // ── Each view as it is held ────────────────────────────────────────────────
  private held(train: Followed, dt: number, hand: Hand, seat: Pose, trains: Trains): Pose {
    if (this.shown === "driver") return seat;
    if (this.shown === "curb") {
      const pose = this.standing(train, dt, hand);
      if (pose) return pose;
    }
    const own = Math.abs(hand.spin) + Math.abs(hand.lift) + Math.abs(hand.scale - 1) > 0.02;
    if (this.shown !== "curb") {
      this.look(train);
      if (this.seconds < 3) this.look(train);
      this.keptS += dt; this.thinkS += dt;
      if (this.thinkS > THINK_S && !own) { this.thinkS = 0; this.think(train, trains); }
      const to = this.lanes[this.lane], rate = 1.3;
      if (this.calm) { this.right.set(to.right); this.up.set(to.up); this.turned.set(to.round); this.lift.set(this.near(train, "lift")); this.pull.set(this.near(train, "pull")); }
      else { this.right.to(to.right, dt, rate); this.up.to(to.up, dt, rate); this.turned.to(to.round, dt, rate); this.lift.to(this.near(train, "lift"), dt, 2.2); this.pull.to(this.near(train, "pull"), dt, 2.2); }
    }
    return this.along(train, hand, this.seconds, true);
  }

  /** A view that goes along with the train, as its side, its height and the Player's hand have it. `now` it is there, and not just asked where it would be. */
  private along(train: Followed, hand: Hand, seconds: number, now = false): Pose {
    const { line } = this.around, view = this.shown === "curb" ? "ahead" : this.shown as keyof typeof LANES, lane = { right: this.right.x, up: this.up.x + this.lift.x, round: this.turned.x }, waits = view === "behind" ? this.waitsAt(train.s) : null;
    const { eye, at, way } = heldAt(line, waits ?? train.s, armOf(view, this.trainM, lane, this.calm ? Infinity : seconds));
    const dx = eye.x - at.x, dy = eye.y - at.y, dz = eye.z - at.z, flat = Math.hypot(dx, dy), out = Math.hypot(flat, dz) * hand.scale;
    const round = Math.atan2(dy, dx) + hand.spin, high = Math.max(-4 * RAD, Math.min(86 * RAD, Math.atan2(dz, flat) + hand.lift));
    const place = (pull: number): Point => ({ x: at.x + Math.cos(round) * Math.cos(high) * out * (1 - pull), y: at.y + Math.sin(round) * Math.cos(high) * out * (1 - pull), z: at.z + Math.sin(high) * out * (1 - pull) });
    let pull = this.pull.x, to = place(pull);
    const under = view === "above" ? null : this.inBore(train.s, view, out * Math.cos(high));
    if (under?.share !== 1) {
      // It has come nearer by now where it would be in something too high to go over, unless that was not to be seen before.
      const most = this.low({ up: this.up.x }) ? 3 * RAISED_LOW_M : RAISED_M;
      while (pull < PULLED && this.sight.clearAt(this.sight.spot(to, train.s), TIGHT_M) > to.z + most) to = place(pull += PULL);
      if (now && pull > this.pull.x) this.pull.set(pull);          // and does not come and go
      to = this.clear(to, train);
    }
    const pose = framed(view, to, at, way, view === "above" ? lower(this.trainM) : undefined);
    return under ? between(pose, under.pose, under.share) : pose;
  }

  /** The same place, as high as it has to be there. */
  private clear<P extends Point>(p: P, { s }: Followed): P {
    const at = this.sight.spot(p, s);
    if ((this.flight && this.inTrain(at, s)) || this.around.tunnels.at(at.s, 0, p.z - 2)) return p;
    return { ...p, z: Math.max(this.sight.clearAt(at, TIGHT_M), this.sight.overTrain(at, s, this.trainM)) };
  }

  /** Whether a place is inside the train, or right before its windscreen. */
  private inTrain(p: Spot, s: number): boolean {
    if (p.s > s + WINDSCREEN_M || p.s < s - this.trainM || Math.abs(p.off) > 1.9) return false;
    const rail = this.around.line.at(p.s).z;
    return p.z < rail + 4.6 && p.z > rail;
  }

  // ── By the line, while the train goes past ─────────────────────────────────
  private standing(train: Followed, dt: number, hand: Hand): Pose | null {
    const { line } = this.around, tail = line.at(train.s - this.trainM);
    if (this.stand) {
      const on = { x: tail.x - this.stand.x, y: tail.y - this.stand.y }, focus = this.passing(train.s);
      const past = on.x * Math.cos(tail.heading) + on.y * Math.sin(tail.heading) > 0 && Math.hypot(on.x, on.y) > PAST_M;
      if (!this.flight) this.goneS = past || Math.hypot(focus.x - this.stand.x, focus.y - this.stand.y) > AWAY_M ? this.goneS + dt : 0;
    }
    if (!this.stand || this.goneS > GONE_S) {
      // It is looked for again a little further on where there is none.
      if (this.stand || this.thinkS > 1) { this.stand = this.place(train, 0); this.goneS = this.thinkS = this.lag = 0; this.last = null; this.taken++; }
      this.thinkS += dt;
      if (!this.stand) return null;
    }
    const { yaw, pitch, fov, ...rest } = framed("curb", this.stand, this.passing(train.s), wayAt(line, train.s, 24).way);
    // As one who turns to look at a train is a little late where it goes by.
    const before = this.last && !this.flight ? this.last.yaw - this.gaze.yaw : yaw;
    this.lag = this.calm ? 0 : Math.max(-14 * RAD, Math.min(14 * RAD, turn(yaw, before))) * Math.exp(-8 * dt);
    this.gaze = { yaw: -hand.spin * 0.5, pitch: -hand.lift * 0.5 };
    return { ...rest, yaw: yaw + this.lag + this.gaze.yaw, pitch: Math.max(-1.2, Math.min(1.2, pitch + this.gaze.pitch)), fov: Math.max(12, Math.min(62, fov * hand.scale)) };
  }
  private gaze = { yaw: 0, pitch: 0 };

  /** What is looked at of a train that passes. */
  private passing(s: number): Point { const p = this.around.line.at(s - Math.min(0.45 * this.trainM, 12), 8); return { x: p.x, y: p.y, z: p.z + 2.6 }; }

  /** A place by the line that the train will come to, once it is seen from there: the best of a few. */
  private place(train: Followed, inS: number): Point | null {
    const { line } = this.around, { s, velMs } = train, flown = velMs * inS, ahead = Math.min(PLACE_M[2], PLACE_M[0] + PLACE_M[1] * velMs);
    let best: Point | null = null, least = 0.75;
    for (const [far, off, up] of PLACES) {
      let at = s + flown + far * ahead;
      const bore = this.boreAt(at + 3);
      if (bore) { if (bore.to + 18 - at > Math.max(60, HIDDEN_S * velMs)) continue; at = bore.to + 18; }
      const p = line.at(at), eye = this.sight.spot({ x: p.x + Math.sin(p.heading) * off, y: p.y - Math.cos(p.heading) * off, z: p.z + up }, at);
      eye.z = Math.max(eye.z, this.sight.ground(eye) + 1.7);
      if (eye.z > p.z + 11 || this.sight.clearAt(eye, undefined, true) > eye.z || (up < LOW_M && this.sight.onTrack(eye))) continue;
      let hidden = 0, all = 0;
      // One that stands may stand for long: what counts is what is seen of it now.
      for (let nose = s + flown, w = velMs < 3 ? 12 : 2; nose < at + 0.6 * this.trainM + 20; nose += Math.max(8, (at + 0.6 * this.trainM - s - flown) / 8), all += w, w = 1) if (!this.sight.free(eye, this.passing(nose), true)) hidden += w;
      const cost = hidden / all + (this.sight.crowded(eye) ? 0.25 : 0);
      if (cost < least) { best = eye; least = cost; }
      if (cost <= 0.2) break;
    }
    return best;
  }

  // ── Which side ─────────────────────────────────────────────────────────────
  private span({ s, velMs }: Followed): [number, number] { return [Math.floor(s / LOOK_M), Math.floor((s + Math.max(LOOKED_M[0], Math.min(LOOKED_M[1], velMs * LOOK_S))) / LOOK_M)]; }

  /** What there is to see from a side where the train is `n` looks along; null where the world is still being made. */
  private lookFrom(lane: number, n: number): Look | null {
    const key = n * 16 + lane, known = this.looks.get(key);
    if (known) return known;
    if (!this.around.readyAt(Math.min(this.around.line.length, n * LOOK_M))) return null;
    const look = this.lookAt(lane, n * LOOK_M);
    if (this.looks.size > 600) this.looks.clear();
    this.looks.set(key, look);
    return look;
  }

  private lookAt(lane: number, s: number): Look {
    const { line } = this.around, view = this.shown as keyof typeof LANES, way = this.lanes[lane];
    const held = heldAt(line, s, armOf(view, this.trainM, way, this.seconds + Math.max(0, s - this.s) / Math.max(1, this.v))), low = this.low(way), most = low ? RAISED_LOW_M : RAISED_M;
    let cost = way.less, pull = 0, eye = this.sight.spot(held.eye, s), high = this.sight.clearAt(eye);
    while (high - eye.z > most && pull < PULLED) {
      pull += PULL;
      eye = this.sight.spot({ x: mix(held.eye.x, held.at.x, pull), y: mix(held.eye.y, held.at.y, pull), z: mix(held.eye.z, held.at.z, pull) }, s);
      high = this.sight.clearAt(eye);
    }
    const lift = high - eye.z;
    if (!this.boreAt(s) && !this.boreAt(eye.s)) {
      const other = line.at(s - (view === "ahead" ? Math.min(this.trainM - 4, 24) : 2));
      if (lift > most) { cost = BLIND; pull = 0; }
      else {
        eye.z = high;
        cost += (this.sight.free(eye, held.at) ? 0 : HIDDEN) + (this.sight.free(eye, { x: other.x, y: other.y, z: other.z + 2.6 }) ? 0 : HIDDEN_END) + (low && this.sight.onTrack(eye) ? IN_THE_WAY : 0) + RISES * lift + pull + (this.sight.clearAt(eye, TIGHT_M, true) > high ? IN_A_MAST : 0);
      }
    }
    return { cost, lift: Math.min(lift, RAISED_M), pull };
  }

  /** What a side costs over the way ahead, the nearest counting most; NaN where too little of it has been looked at. */
  private costOf(lane: number, [from, to]: [number, number]): number {
    let sum = 0, all = 0, seen = 0;
    for (let n = from; n <= to; n++) {
      const look = this.looks.get(n * 16 + lane), w = 1 - (0.7 * (n - from)) / (to - from + 1);
      if (look) { sum += w * look.cost; all += w; seen++; }
    }
    return seen * 4 > to - from ? sum / all : NaN;
  }

  /** The first side that is good, or the least bad. */
  private choose(train: Followed): number {
    const [from, to] = this.span(train), step = Math.ceil((to - from + 1) / 7);
    let best = 0, least = Infinity;
    for (let lane = 0; lane < this.lanes.length; lane++) {
      let sum = this.lookAt(lane, train.s).cost, n = 1;
      for (let k = from + 1; k <= to; k += step, n++) sum += this.lookFrom(lane, k)?.cost ?? 0;
      if (sum / n < least) { best = lane; least = sum / n; }
      if (least <= GOOD) break;
    }
    return best;
  }

  /** One more look at the way ahead: from the side it is on first, then from the others by turns. */
  private look(train: Followed): void {
    const [from, to] = this.span(train), all = this.lanes.length;
    const next = (lane: number, step: number) => { for (let n = step * Math.ceil(from / step); n <= to; n += step) if (!this.looks.has(n * 16 + lane)) return this.lookFrom(lane, n) !== null; return false; };
    if (next(this.lane, 1)) return;
    for (let k = 0; k < all; k++, this.round = (this.round + 1) % all) if (next(this.round, 3)) return;
  }

  private think(train: Followed, trains: Trains): void {
    const [from, to] = this.span(train), near: [number, number] = [from, Math.min(to, from + 1 + Math.ceil((2.5 * train.velMs) / LOOK_M))];
    const cost = (lane: number) => { const v = Math.max(this.costOf(lane, [from, to]), 0.7 * this.costOf(lane, near)); return Number.isNaN(v) ? Infinity : v + (this.meets(lane, train, trains) ? 1 : 0); };
    // At speed what is right there is gone in a moment.
    const now = Math.max(cost(this.lane), train.velMs < 3 ? this.lookAt(this.lane, train.s).cost : 0);
    if (now <= GOOD || now === Infinity || (this.keptS < KEPT_S && now < 0.7)) return;
    let best = this.lane, least = now - BETTER;
    this.lanes.forEach((_, lane) => { const c = cost(lane); if (c < least) { best = lane; least = c; } });
    if (best !== this.lane) { this.lane = best; this.keptS = 0; }
  }

  /** Whether another train is about to come through where the camera goes along. */
  private meets(lane: number, train: Followed, trains: Trains): boolean {
    const way = this.lanes[lane];
    if (!this.low(way)) return false;
    const { eye, way: h } = heldAt(this.around.line, train.s, armOf(this.shown as keyof typeof LANES, this.trainM, way));
    return trains().some((t) => { const x = t.x - eye.x, y = t.y - eye.y, on = x * Math.cos(h) + y * Math.sin(h); return on > -30 && on < 60 + 7 * train.velMs && Math.abs(x * Math.sin(h) - y * Math.cos(h)) < 3; });
  }

  /** How much higher, or nearer, it has to be where it is and just ahead. */
  private near(train: Followed, what: "lift" | "pull"): number {
    const n = Math.floor(train.s / LOOK_M), to = n + 1 + Math.ceil((1.6 * train.velMs) / LOOK_M);
    let most = 0;
    for (let k = n; k <= to; k++) most = Math.max(most, this.looks.get(k * 16 + this.lane)?.[what] ?? 0);
    return most;
  }

  // ── Tunnels ────────────────────────────────────────────────────────────────
  private boreAt(s: number) { return this.around.tunnels.at(s, 0, this.around.line.at(s).z); }

  /** Whether a view can go on where the train is: from above and beside, a short tunnel is waited out. */
  private kept(view: ViewName, { s, velMs }: Followed): boolean {
    if (view !== "above" && view !== "curb") return true;
    const bore = this.boreAt(s);
    return !bore || bore.to - s < HIDDEN_S * velMs;
  }

  /** Where the train goes into a long tunnel the camera sees it in from behind, is before it as long as it is dark there, and goes back to where it was after it. */
  private throughTunnels(train: Followed, seat: Pose): void {
    if (this.flight || this.shown === "driver") return;
    const { s, velMs } = train, bore = this.boreAt(s), out = this.behindTail(s) - MOUTH_M;
    if (this.shown === "behind" && bore && bore.to - s > HIDDEN_S * velMs && !this.works("behind", train)) { this.show("ahead", train, seat, true); return; }
    if (this.shown === this.view) { if (!this.kept(this.view, train)) this.show("behind", train, seat, false); return; }
    if (bore || this.boreAt(s + HIDDEN_S * velMs) || this.around.tunnels.bores.some((b) => b.to > out && b.from < s && this.boreAt(Math.min(s, b.to - 1)) === b)) return;
    this.show(this.view, train, seat, false);
  }

  /** Where the train goes into a tunnel the camera waits before the mouth until the last car is in. */
  private waitsAt(s: number): number | null {
    const b = this.around.tunnels.bores.find((b) => b.from < s - 10 && b.from > this.behindTail(s) && this.boreAt(b.from + 1) === b);
    return b ? b.from + 10 : null;
  }

  /** On the line's axis with the train, where a tunnel would hide it: before it or after it. */
  private inBore(s: number, view: "ahead" | "behind", awayM: number): { pose: Pose; share: number } | null {
    const { line, tunnels } = this.around, { behind } = armOf(view, this.trainM, LANES[view][0]);
    const at = view === "ahead" ? s - behind + Math.max(behind + BEFORE_M, awayM) : s - behind - Math.max(this.trainM - behind + TAIL_M, awayM), p = line.at(at);
    const share = smooth(tunnels.underCover(at, p.z, MOUTH_M));
    if (!share) return null;
    const bore = tunnels.at(at, 0, p.z), wall = bore && tunnels.across(bore, at);
    const middle = wall && wall.right - wall.left > 7 ? (wall.left + wall.right) / 2 : 0;       // between two tracks; on the only one
    const off = bore?.stop ? Math.max(-BY_EDGE_M, Math.min(BY_EDGE_M, middle)) : middle;
    const end = line.at(view === "ahead" ? s - 3 : s - this.trainM + 3), eye = { x: p.x + Math.sin(p.heading) * off, y: p.y - Math.cos(p.heading) * off, z: p.z + 2.6 };
    return { pose: aimed(eye, { x: end.x, y: end.y, z: end.z + 2 }, LENS[view].fov), share };
  }

  // ── From one view to another ───────────────────────────────────────────────
  private flown(flight: Flight, f: number, to: Pose, s: number): Pose {
    const { from, moving, path, lastsS } = flight;
    // It leaves at the speed it had, and has the train's before long.
    const still = 0.6 * lastsS, t = Math.min(f * lastsS, still), on = t - (t * t) / (2 * still), { x, y, z, heading: way } = this.around.line.at(s);
    const nose = { x, y, z, way }, pose = path(f, { ...from, x: from.x + x + moving.x * on, y: from.y + y + moving.y * on, z: from.z + z + moving.z * on }, to, nose);
    return { ...pose, z: pose.z + higher(flight, f) };
  }

  /** The way there that goes through nothing, and over the least; null where there is none. */
  private plan(last: Pose, train: Followed, seat: Pose): Flight | null {
    const { nose } = this, from = { ...last, x: last.x - nose.x, y: last.y - nose.y, z: last.z - nose.z }, moving = { ...this.moving };
    const still: Hand = { spin: 0, lift: 0, scale: 1 }, inCab = this.shown === "driver" || this.inTrain(this.sight.spot(last, train.s), train.s);
    const place = this.around.line.at(train.s), seated = { x: seat.x - place.x, y: seat.y - place.y, z: seat.z - place.z };
    const to = (s: number, t: number): Pose => {
      if (this.shown === "driver") { const p = this.around.line.at(s); return { ...seat, x: p.x + seated.x, y: p.y + seated.y, z: p.z + seated.z }; }
      return this.shown === "curb" && this.stand ? framed("curb", this.stand, this.passing(s), wayAt(this.around.line, s, 24).way) : this.along({ ...train, s }, still, t);
    };
    const way = Math.sign(turn(last.yaw, to(train.s + train.velMs * OUTSIDE_S, OUTSIDE_S).yaw)) || 1;
    const paths = inCab ? [byWindscreen(this.shown === "driver", 13), byWindscreen(this.shown === "driver", 2)] : [round(way, 0.6), round(-way, 0.6), round(way, 0)];
    if (inCab && (this.shown === "ahead" || this.shown === "curb")) paths.reverse();
    let best: Flight | null = null, least = Infinity;
    const goal = to(train.s, 0), longS = (inCab ? DRIVER_S : OUTSIDE_S + 0.5 * (Math.abs(turn(last.yaw, goal.yaw)) / Math.PI)) + Math.hypot(goal.x - last.x, goal.y - last.y) / 250;
    // A slower one may let a bridge go by first.
    for (const slower of [1, 1.4]) for (const path of best ? [] : paths) {
      const flight: Flight = { from, moving, path, raisedM: 0, free: [0, 1], t: 0, lastsS: slower * longS };
      if (inCab) flight.free = this.outOfCab(flight, train, to);
      const raised = this.raisedBy(flight, train, to);
      if (raised === null || raised >= least) continue;
      best = { ...flight, raisedM: raised, lastsS: flight.lastsS + raised / 60 };
      least = raised - 4;
      if (raised < 6) break;
    }
    return best;
  }

  /** From when to when of a flight, as a share of it, the camera is not in the cab. */
  private outOfCab(flight: Flight, train: Followed, to: (s: number, t: number) => Pose): [number, number] {
    const free: [number, number] = [0, 1], in_ = (f: number) => { const t = f * flight.lastsS, s = train.s + train.velMs * t; return this.inTrain(this.sight.spot(this.flown(flight, f, to(s, t), s), s), s); };
    while (free[0] < 0.6 && in_(free[0])) free[0] += 0.02;
    while (free[1] > 0.4 && in_(free[1])) free[1] -= 0.02;
    return free;
  }

  /** How much higher a flight has to go in its middle to be clear all the way; null where that does not help. */
  private raisedBy(flight: Flight, train: Followed, to: (s: number, t: number) => Pose): number | null {
    const STEPS = 24, at = Array.from({ length: STEPS - 1 }, (_, i) => { const f = (i + 1) / STEPS, t = f * flight.lastsS, s = train.s + train.velMs * t; return { f, s, to: to(s, t) }; });
    for (let again = 0; again < 4; again++) {
      let more = 0, before: Spot | null = null, inside = false;
      for (const { f, s, to } of at) {
        const p = this.sight.spot(this.flown(flight, f, to, s), s), under = this.underground(p), least = under || this.inTrain(p, s) ? p.z : Math.max(this.sight.clearAt(p, TIGHT_M), this.sight.overTrain(p, s, this.trainM));
        const raise = Math.max(0.02, higher({ ...flight, raisedM: 1 }, f));
        if (least > p.z + 0.3) more = Math.max(more, (least - p.z) / raise);
        // Nothing thin is flown through between two of them.
        for (const k of before ? [0.25, 0.5, 0.75] : []) {
          const x = mix(before!.x, p.x, k), y = mix(before!.y, p.y, k), z = mix(before!.z, p.z, k), top = this.around.standing.topAt(x, y, z, 0.3, false);
          if (top > -Infinity) more = Math.max(more, (top + 0.6 - z) / raise);
        }
        if (before && under !== inside && !this.around.tunnels.mouths.some((m) => Math.abs(m.s - p.s) < 12)) return null;
        before = p; inside = under;
      }
      if (!more) return flight.raisedM;
      flight = { ...flight, raisedM: flight.raisedM + more };
      if (flight.raisedM > 45) return null;
    }
    return null;
  }

  private underground({ s, off, z }: Spot): boolean {
    const rail = this.around.line.at(s).z, bore = this.around.tunnels.at(s, 0, rail);
    if (!bore) return false;
    const wall = this.around.tunnels.across(bore, s);
    return off > wall.left + 0.4 && off < wall.right - 0.4 && z > rail && z < rail + wall.roof - 0.4;
  }
}

/** From one way a camera is held to another. */
function between(a: Pose, b: Pose, f: number): Pose {
  const p = lookedAt(a), q = lookedAt(b), eye = { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), z: mix(a.z, b.z, f) };
  return aimed(eye, { x: mix(p.x, q.x, f), y: mix(p.y, q.y, f), z: mix(p.z, q.z, f) }, mix(a.fov, b.fov, f));
}

/** Round the train: always looking at it, a little nearer half-way, and from `high` up (radians). `way` is which way round, 1 or -1, unless the other is so much shorter that it is no matter. */
function round(way: number, high: number): Path {
  return (f, from, to) => {
    const e = eased(f), p = lookedAt(from), q = lookedAt(to), at = { x: mix(p.x, q.x, e), y: mix(p.y, q.y, e), z: mix(p.z, q.z, e) };
    // Seen from what is looked at, the camera is where the look comes from.
    let by = turn(from.yaw, to.yaw);
    if (by * way < -SHORT_WAY) by += 2 * Math.PI * way;
    const much = Math.min(1, Math.abs(by) / Math.PI), middle = Math.sin(Math.PI * e) * much, up = mix(-from.pitch, -to.pitch, e) + Math.max(0, high + (from.pitch + to.pitch) / 2) * middle, yaw = from.yaw + by * e;
    const far = Math.exp(mix(Math.log(from.far), Math.log(to.far), e)) * (1 - 0.3 * middle);
    const eye = { x: at.x - Math.cos(yaw) * Math.cos(up) * far, y: at.y - Math.sin(yaw) * Math.cos(up) * far, z: at.z + Math.sin(up) * far };
    return aimed(eye, at, mix(from.fov, to.fov, e));
  };
}

/** Out by the windscreen and over the train, or in by it: never through a wall of the cab. `overM` is how high it goes before the nose. */
function byWindscreen(into: boolean, overM: number): Path {
  return (f, from, to, nose) => {
    const e = eased(into ? 1 - f : f), seat = into ? to : from, out = into ? from : to, cos = Math.cos(nose.way), sin = Math.sin(nose.way);
    const local = (p: Point) => { const x = p.x - nose.x, y = p.y - nose.y; return { a: x * cos + y * sin, r: x * sin - y * cos, u: p.z - nose.z }; };
    const p0 = local(seat), p3 = local(out), before = Math.max(p3.a, 5) + 3;
    const p1 = { a: 12, r: p0.r, u: p0.u + 0.15 * overM }, p2 = overM > 5 ? { a: 9, r: 0.35 * p3.r, u: Math.max(overM, 0.6 * p3.u) } : { a: before, r: p3.r, u: p3.u };
    const w = [(1 - e) ** 3, 3 * e * (1 - e) ** 2, 3 * e * e * (1 - e), e ** 3], sum = (k: "a" | "r" | "u") => w[0] * p0[k] + w[1] * p1[k] + w[2] * p2[k] + w[3] * p3[k], a = sum("a"), r = sum("r");
    // It has left the cab before it turns round.
    const g = smooth((e - 0.1) / 0.9);
    return { x: nose.x + a * cos + r * sin, y: nose.y + a * sin - r * cos, z: nose.z + sum("u"), yaw: seat.yaw + turn(seat.yaw, out.yaw) * g, pitch: mix(seat.pitch, out.pitch, g), fov: mix(seat.fov, out.fov, g), far: mix(seat.far, out.far, g), roll: (seat.roll ?? 0) * (1 - g) };
  };
}
