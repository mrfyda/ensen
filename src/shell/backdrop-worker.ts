// BACKDROP WORKER — one train of the timetable in the game's own world, behind the menu, on a
// thread of its own: however long it takes to make, no key of the menu waits for it. It draws
// only while something in it moves.

import { asElement, page, surface as standIn } from "./page-stand-in.ts";
import { parseClock } from "../engine/service-runner.ts";
import { eased, mix, RAD, SETTLED_S } from "../route/camera-views.ts";
import { walked } from "../route/glide.ts";
import { hear, startsAs } from "../route/start-steps.ts";
import { timetabledDrive } from "../route/timetabled-drive.ts";
import { PLAIN_EYE } from "../route/view-3d.ts";
import { saloonNight } from "../unit-models/saloon.ts";
import { runningAt } from "./by-the-clock.ts";
import { between, costOf, darkAt, DARK_BY, onWayIn, poseOf, strolled, strollLook } from "./looks.ts";
import { Vantage } from "./vantage.ts";

import type { PerspectiveCamera, Scene } from "three";
import type { CabView } from "../route/cab-view.ts";
import type { ViewName } from "../route/camera-views.ts";
import type { Drive, Leg } from "../route/drive.ts";
import type { Walk } from "../route/glide.ts";
import type { OutsideView } from "../route/outside-view.ts";
import type { Running, TimedCall } from "./by-the-clock.ts";
import type { Frame, Look, LookName, Step, Stroll, WayIn } from "./looks.ts";
import type { Where } from "./vantage.ts";

/** A train, and when it comes and goes at each of its calls (ms). */
export interface Shown { country: string; number: number; date: string; times: Pick<TimedCall, "arr" | "dep">[] }
/** The window, and what of it is free of words, in shares from its left and top. */
export interface Window { size: [width: number, height: number, ratio: number]; free: Frame["free"] }
export type ToBackdrop =
  /** Comes first. `shift` is how far the menu's clock is from the real one (ms). */
  | { open: Shown; look: LookName | null; canvas: OffscreenCanvas; cab: OffscreenCanvas; base: string; still: boolean; shift: number; window: Window }
  | { window: Window }
  | { go: LookName; ms: number; window: Window }
  /** One of the game's own views of the train, instead of a look of the menu's. */
  | { along: ViewName; window: Window }
  /** Not to be seen for now, or again. */
  | { rest: boolean }
  /** To be looked at: it stands where it begins whatever the hour, or goes by its timetable again. */
  | { stays: boolean }
  /** Round the train by hand, or in its cab round the head. */
  | { stroll: Step }
  /** Into its cab, or out again. */
  | { sit: boolean }
  /** By the light of another moment (ms), or of this one. */
  | { light: number | null }
  /** What was seen last is before it all, and the next may be drawn. */
  | { covered: true }
  /** Has the cab made, for who wants to sit in it: a drive reads the same files. */
  | { cab: true }
  /** Along the train and into its cab, for a drive that is thought to take so much longer to load (ms). Said again whenever there is news of that. */
  | { enter: number };
export type FromBackdrop =
  | { share: number; said: string } | { ready: true } | { failed: string }
  /** It will be seen from somewhere else. `last` is what was seen until now. */
  | { last: ImageBitmap }
  /** The first picture from there is drawn, or from the cab, and that is one of 16 to 9. */
  | { next: true; inside: boolean }
  /** The view along the train that is shown: in a tunnel it can be another than was asked for. */
  | { sees: ViewName }
  /** The train has changed ends, and goes on another way: it has to be made anew. */
  | { turned: true }
  /** How far apart its pictures are while the camera moves (ms). */
  | { every: number };

const post = (message: FromBackdrop, give: Transferable[] = []) => (self as unknown as Worker).postMessage(message, give);
/** The least from one picture to the next, and how long nothing is drawn before it is looked again whether something moves (ms). */
const PICTURE_MS = 15, LOOK_MS = 500;
/** On the way in every other picture is left out beside a train that goes, and in Firefox, which draws for a page and for its workers one after the other: the drive would come later for it. However far apart they are, one walks on meanwhile, but no more than for so long (s). */
const HALF_MS = 31, MOST_S = 0.25, ENTERING_MS = navigator.userAgent.includes("Firefox") ? HALF_MS : PICTURE_MS;
/** In its cab little moves, and the drive to come needs the graphics card more: drawn at full pace a cab has held it up for a quarter of a minute. */
const IN_CAB_MS = 90;
/** How near another train is seen to move (m), and after what jump of the clock the others are placed afresh (s). */
const NEAR_M = 420, JUMP_S = 8;
const FOV = 58;
/** How often it is looked whether another train has come before this one (ms), and what a place may cost more for it. */
const LOOK_AGAIN_MS = 2500, WORSE = 0.3, FLIGHT_MS = 2400, RESIZED_MS = 160;
/** The camera stays where it is while the train leaves, for so long (m). */
const STAYS_M = 220;
/** So many pictures more after something has changed: shadows and mirrors take a few to follow. */
const SETTLES = 40;
/** Where along the train it is looked for a roof, from its nose to its end. */
const ROOF_AT = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95];

const surface = standIn();
let shift = 0, view: OutsideView, vantage: Vantage, cabCanvas: OffscreenCanvas, frame: Frame, size: Window["size"], drive: Drive, leg: Leg, legAt = 0, calls: TimedCall[] = [], leaves = 0;
let cab: CabView | null = null, cabMade: Promise<void> | null = null, inside = false, resting = false;
/** On the way into the cab: when that is thought to end, how far one has come and when that was, and by which way, if by one. */
let entering: { endsAt: number; walk: Walk; walkedAt: number; way: { from: Look; by: WayIn } | null } | null = null;
let named: LookName | null, look: Look, before: Look, cost = 0, blocked = 0, goes = 0, way: WayIn | null = null, resized = 0, lookedAgain = 0, movedAt = 0, moveMs = 0, settle = SETTLES, lastTick = 0, lastPicture = 0, toldLight = 0;
/** The view along the train that was asked for, if one was; the one that was told of since; and whether a roof is in the way of Above. */
let along: ViewName | null = null, sees: ViewName | null = null, under = false, turns = Infinity;
const every: number[] = [];
/** The train stands to be looked at; by the light of which moment; and whether one sits in its cab, and is on the way in or out. */
let stays = false, lightAt: number | null = null, sitting = false, seating = false, begun = false;
/** Where one wants to be about the train, how near to that one can be for what is in the way, and where one is. */
let wanted: Stroll | null = null, clear: Stroll | null = null, held: Stroll | null = null, clearFor: Stroll | null = null, clearedAt = 0;
/** How often what is in the way is looked for, how soon a place or a turn of the head is reached (a second), and how far a head turns (radians). */
const CLEAR_MS = 110, REACHES = 7, HEAD = { yaw: [-1.2, 1.2], pitch: [-0.7, 0.4] };
const gaze = { yaw: 0, pitch: 0 }, turned = { yaw: 0, pitch: 0 };

const now = () => Date.now() + shift;
const clockAt = (ms: number) => parseClock(drive.legs[0].runner.anchor.wallClock) + (ms - leaves) / 1000, clockS = () => clockAt(now());
const train = (): Running => (stays ? { m: calls[0].m, vel: 0, call: 0, standing: true } : runningAt(calls, now()));
const looking = () => between(before, look, moveMs ? eased((performance.now() - movedAt) / moveMs) : 1);

function fit(window: Window) {
  const [width, height, ratio] = size = window.size;
  const now: Frame = { aspect: width / height, free: window.free };
  if (JSON.stringify(now) !== JSON.stringify(frame)) { frame = now; vantage?.forget(); }
  (globalThis as { devicePixelRatio: number }).devicePixelRatio = ratio;
  // From the cab it is what a drive shows, which is always 16 to 9.
  surface.size = inside ? [Math.min(width, (height * 16) / 9), Math.min(height, (width * 9) / 16)] : [width, height];
  if (along && view) standAside();
  settle = SETTLES;
}

function resize(window: Window) {
  const was = frame;
  fit(window);
  // The best place can be another in a window of another shape.
  if (frame === was) return;
  clearTimeout(resized);
  if (view && named && !inside && !entering) resized = self.setTimeout(() => go(named!, 0), RESIZED_MS);
}

/** Where the train is, and what a camera is held about: one that leaves goes, and is looked after. */
function where(): Where {
  const { m, call } = train(), from = calls[call].m;
  return { m, about: m - from < STAYS_M ? from : m };
}

/** Takes the best place there is for a look now: by a flight, or if something is in the way of that, or for `ms` 0, at once. */
function go(name: LookName, ms: number) {
  named = name;
  if (!view) return;
  const from = looking(), at = where(), to = vantage.find(name, at, frame), asked = ++goes, flies = ms > 0 && !page.still;
  cost = costOf(to.seen);
  [before, look, moveMs, way, settle, blocked] = [from, from, 0, null, SETTLES, 0];
  wanted = clear = held = null;
  if (flies && !vantage.clear((f) => between(from, to.look, f), at, frame)) return void give(() => { if (asked === goes) [look, settle] = [to.look, SETTLES]; }).catch(failed);
  look = to.look;
  if (flies) [movedAt, moveMs] = [performance.now(), ms];
}
/** What is seen gives way to what is there after `then`, one change after the other: the page shows the last of the one until the first of the other is there. */
function give(then: () => void): Promise<void> {
  return (giving = giving.then(async () => {
    draw(0);
    const last = inside ? fromCab() : await createImageBitmap(view.canvas);
    post({ last }, [last]);
    await new Promise<void>((r) => { covered = r; });
    then();
    draw(0);
    await Promise.all((inside ? [view.canvas, cabCanvas] : [view.canvas]).map(drawn));
    post({ next: true, inside });
  }));
}
let giving = Promise.resolve(), covered = () => {};
/** When all that was handed to the graphics for this canvas is done. */
const drawn = (canvas: HTMLCanvasElement | OffscreenCanvas) => new Promise<void>((done) => {
  const gl = canvas.getContext("webgl2") as WebGL2RenderingContext, fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  (function look() { if (fence && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) setTimeout(look, 4); else done(); })();
});
/** What is seen from the cab: the world, and the cab over it. */
function fromCab(): ImageBitmap {
  const { width, height } = view.canvas, both = new OffscreenCanvas(width, height), on = both.getContext("2d")!;
  on.drawImage(view.canvas, 0, 0);
  on.drawImage(cabCanvas, 0, 0, width, height);
  return both.transferToImageBitmap();
}
/** Other trains come and stand before this one. */
function lookAgain() {
  blocked = costOf(vantage.seen(where(), frame, [look])[0]) > cost + WORSE ? blocked + 1 : 0;
  if (blocked < 2) return;
  vantage.forget();
  go(named!, FLIGHT_MS);
}

/** To a view along the train: by a flight, but from or to the cab at once. */
function goAlong(to: ViewName) {
  along = to;
  sees = null;
  movedAt = performance.now();
  moveMs = SETTLED_S * 1000;
  sit(to === "driver");
  if (view && !inside && !sitting) see(to, !begun);
}
/** Under the roof of a station nothing of the train is seen from above: it is shown from ahead until it is out. */
function roofed(): boolean {
  const { world } = view.stands, { line } = world, nose = line.fromEngine(train().m);
  const share = ROOF_AT.reduce((sum, f) => sum + world.roofedAt(nose - f * view.trainM), 0) / ROOF_AT.length;
  return share > (under ? 0.2 : 0.5);
}
function lookFromAbove() {
  if (along !== "above" || roofed() === under) return;
  under = !under;
  see(under ? "ahead" : "above", false);
}
function see(to: ViewName, cut: boolean) {
  const { m, vel } = train();
  // Until its cab is made it is seen from ahead.
  if (to === "driver" || (to === "above" && (under = roofed()))) to = "ahead";
  view.go(to, m, vel, cab?.eye ?? PLAIN_EYE, cut);
  standAside();
}
/** Along a train the middle of the picture is the middle of what the words leave free. */
function standAside() {
  const [w, h] = size, [left, top, right, bottom] = frame.free;
  (view.stands.camera as PerspectiveCamera).setViewOffset(w, h, ((1 - left - right) / 2) * w, ((1 - top - bottom) / 2) * h, w, h);
}

/** The letters of a country's own names, which a page has by its style sheet (type.css). */
const OWN_TYPE = import.meta.glob<string>("../../assets/fonts/zen-*-700.ttf", { query: "?url&no-inline", import: "default", eager: true });

async function open({ open: shown, look: first, canvas, cab: forCab, ...o }: Extract<ToBackdrop, { open: Shown }>) {
  const letters = OWN_TYPE[`../../assets/fonts/zen-${shown.country}-700.ttf`];
  if (letters) document.fonts?.add(new FontFace("Zen", `url(${letters})`, { weight: "700" }));
  Object.assign(page, { base: o.base, still: o.still });
  shift = o.shift;
  cabCanvas = forCab;
  named = first;
  fit(o.window);
  startsAs(first ? "platform" : "beside");
  hear(({ share, said }) => post({ share, said }));
  drive = await timetabledDrive(new URLSearchParams({ country: shown.country, service: String(shown.number), date: shown.date }));
  // To make it holds the graphics up, and a train that goes would stand still meanwhile.
  const hasCab = along && makeCab().catch(() => {});
  // A train that changes ends is there on the half of its way that it is on.
  let done = 0;
  const halves = drive.legs.map(({ runner }) => {
    const stops = runner.stations.filter((s) => s.stop), times = shown.times.slice(done, done + stops.length);
    done += stops.length - 1;
    return times.map((t, i) => ({ ...t, m: stops[i].km * 1000 }));
  });
  leaves = halves[0][0].dep!;
  legAt = stays ? 0 : Math.max(0, halves.findLastIndex((h) => now() >= h[0].dep!));
  [leg, calls] = [drive.legs[legAt], halves[legAt]];
  turns = halves[legAt + 1]?.[0].dep ?? Infinity;
  const { m, vel } = train();
  view = await leg.outside(surface, m, clockS(), asElement(canvas), named !== null);
  view.setActive(true);
  view.inCab(false);
  drive.traffic?.begin(clockS(), { leg: legAt, posM: m, vel });
  tellLight();
  lastTick = now();
  if (named) {
    vantage = new Vantage(view);
    look = before = vantage.find(named, where(), frame).look;
  } else see(along!, true);
  while (!view.readyAt(train().m)) {
    draw(0);
    await new Promise((r) => setTimeout(r, 8));
  }
  if (named) {
    vantage.forget();
    go(named, 0);
  }
  draw(0);
  // A map that moves gives way to it: it has to go on evenly from the first picture that is seen.
  await hasCab;
  if (along) for (let i = 0; i < 2; i++) { await drawn(view.canvas); tick(); draw(0); }
  hear(null);
  begun = true;
  if (sitting) void seat().catch(failed);
  post({ ready: true });
  requestAnimationFrame(loop);
}

function moves(): boolean {
  if (entering || settle > 0 || (moveMs && performance.now() - movedAt < moveMs + 50)) return true;
  const { m, vel } = train(), { line } = view.stands.world, { x, y } = line.at(line.fromEngine(m));
  return vel > 0 || (drive.traffic?.now()?.near(x, y, NEAR_M).some((o) => o.vel > 0.05) ?? false);
}

function tick() {
  const { m, vel } = train(), dt = (now() - lastTick) / 1000, at = { leg: legAt, posM: m, vel };
  if (dt > JUMP_S) { drive.traffic?.begin(clockS(), at); settle = SETTLES; } else drive.traffic?.tick(dt, at);
  lastTick = now();
  if (lastTick >= turns) { turns = Infinity; post({ turned: true }); }
  if (performance.now() - toldLight > 15_000) {
    settle = Math.max(settle, 8);
    tellLight();
  }
}
function tellLight() {
  toldLight = performance.now();
  leg.tellTime?.(view, lightAt === null ? clockS() : clockAt(lightAt), train().m);
}
function light(at: number | null) {
  if (at === lightAt) return;
  lightAt = at;
  if (begun) void give(() => { tellLight(); settle = 2 * SETTLES; }).catch(failed);
}

function step(by: Step) {
  settle = SETTLES;
  if (sitting) for (const [key, deg] of [["yaw", by.turn], ["pitch", by.lift]] as const) gaze[key] = Math.max(HEAD[key][0], Math.min(HEAD[key][1], gaze[key] + (deg ?? 0) * RAD));
  else if (begun && named === "walk") {
    held ??= wanted = { round: looking().round, high: looking().high, away: looking().away };
    [wanted, moveMs] = [strolled(wanted!, view.trainM, by), 0];
    way = null;
  }
}
/** Goes on to where one wants to be, or as near to that as one sees the train from. */
function walkOn(dt: number) {
  if (!wanted || !held || inside || entering) return;
  if (performance.now() - clearedAt > (clearFor === wanted ? LOOK_AGAIN_MS : CLEAR_MS)) {
    [clearedAt, clearFor] = [performance.now(), wanted];
    clear = vantage.clearOf(wanted, where(), frame);
  }
  const f = 1 - Math.exp(-REACHES * dt), { round, high, away } = clear ?? wanted, was = held;
  held = { round: was.round + (round - was.round) * f, high: mix(was.high, high, f), away: mix(was.away, away, f) };
  if (Math.abs(held.round - round) + Math.abs(held.high - high) + Math.abs(held.away - away) > 0.02) settle = Math.max(settle, 8);
  look = before = strollLook(held, view.trainM);
}

function sit(on: boolean) {
  sitting = on;
  gaze.yaw = gaze.pitch = 0;
  void seat().catch(failed);
}
/** Goes into the cab or out of it until one is where one was last asked to be. */
async function seat() {
  if (seating || !begun) return;
  seating = true;
  while (inside !== sitting) {
    if (sitting) await makeCab();
    if (sitting && !cab) break;
    if (inside === sitting) break;
    const to = sitting;
    await give(() => put(to));
  }
  seating = false;
}
function put(on: boolean) {
  inside = on;
  fit({ size, free: frame.free });
  view.setActive(!on);
  view.inCab(on);
  cab?.setActive(on);
  if (!along) return;
  moonlight(!on);
  if (!on) see(along, true);
}

function draw(dt: number) {
  const { m, vel, call, standing } = train();
  view.pass(dt);
  view.calls({ doorsOpen: standing, stopM: standing ? 0 : calls[call + 1].m - m, velMs: vel });
  settle--;
  if (inside && cab) {
    const f = 1 - Math.exp(-REACHES * dt);
    for (const key of ["yaw", "pitch"] as const) turned[key] = mix(turned[key], entering ? 0 : gaze[key], f);
    if (Math.abs(turned.yaw - gaze.yaw) + Math.abs(turned.pitch - gaze.pitch) > 0.001) settle = Math.max(settle, 8);
    cab.face(turned.yaw, turned.pitch, FOV);
    view.daylightAt(m, cab.outside);
    cab.into = view.intoCab;
    cab.render(null, { kmh: vel * 3.6, notch: -2, atEnd: false, vigilance: false, doorsOpen: standing }, dt);
    view.renderFrom(m, vel, cab.eye, entering !== null);
    if (along) tellView("driver");
    return;
  }
  if (along) {
    moonlight(true);
    view.render(m, vel, cab?.eye ?? PLAIN_EYE, dt);
    lookFromAbove();
    tellView(view.shown.view);
  } else {
    const { line } = view.stands.world, { about } = where();
    walkOn(dt);
    const stood = () => ({ line, s: line.fromEngine(mix(about, m, Math.min(1, entering?.walk.at ?? 0))), trainM: view.trainM });
    if (entering?.way) {
      const at = performance.now();
      entering.walk = walked(entering.walk, (entering.endsAt - at) / 1000, Math.min(MOST_S, (at - entering.walkedAt) / 1000));
      entering.walkedAt = at;
      look = before = onWayIn(stood(), entering.way.from, entering.way.by, entering.walk.at);
    }
    view.renderPosed(m, vel, poseOf(stood(), looking(), frame), entering !== null, entering ? darkAt(entering.walk.at) : undefined);
    // In the dark there is nothing to draw until the drive is there.
    if (entering && entering.walk.at >= DARK_BY) resting = true;
  }
}

/** The game's nights have no moon. Who only looks on has to see the train, and is lent one: so much more light from the sky. */
const moonlight = (on: boolean) => { (view.stands.cars[0].object.parent as Scene).environmentIntensity = on ? 1 + (MOON - 1) * saloonNight.value ** 3 : 1; };
const MOON = 45;

function tellView(now: ViewName) { if (now !== sees) post({ sees: sees = now }); }

/** On the way into the cab. Who sits in it, or goes along with the train, is there without a way of their own; and who wants less to move stays where they are until the drive is there. */
function enter(leftMs: number) {
  if (page.still) return;
  const endsAt = performance.now() + leftMs;
  if (entering) { entering.endsAt = endsAt; return; }
  light(null);
  const { call, standing } = train();
  // The drive begins with the train at its first platform: it does not leave before one is there.
  if (standing && !call) stays = true;
  entering = { endsAt, walk: { at: 0, vel: 0 }, walkedAt: performance.now(), way: inside || along ? null : { from: looking(), by: way ?? vantage.wayIn(looking(), where(), frame) } };
}

function loop(t: number) {
  if (resting) return;
  requestAnimationFrame(loop);
  const since = t - lastPicture;
  if (since < (!entering ? PICTURE_MS : along ? HALF_MS : inside ? IN_CAB_MS : ENTERING_MS)) return;
  const flying = moveMs > 0 && performance.now() - movedAt < moveMs;
  if (!moves()) {
    if (since <= LOOK_MS) return;
    tick();
    lastPicture = t;
    if (inside || along) return;
    if (way) vantage.prepare(where(), frame); else way = vantage.wayIn(look, where(), frame);
    return;
  }
  if (!flying && !entering && !inside && !along && !wanted && t - lookedAgain > LOOK_AGAIN_MS && train().standing) { lookedAgain = t; lookAgain(); }
  if (moveMs && since < LOOK_MS) every.push(since);
  if (every.length === 60) post({ every: every.sort((a, b) => a - b).splice(0)[30] });
  lastPicture = t;
  tick();
  draw(Math.min(0.05, since / 1000));
}

const makeCab = () => (cabMade ??= buildCab());
async function buildCab() {
  const make = drive.train.hud?.cab;
  if (!make) return;
  const [{ createCabView }, model] = await Promise.all([import("../route/cab-view.ts"), make(drive.trip)]);
  const made = createCabView(surface, model, asElement(cabCanvas));
  made.clearGlass(true);
  cab = made;
}

const failed = (err: unknown) => post({ failed: err instanceof Error ? err.stack ?? err.message : String(err) });
self.addEventListener("unhandledrejection", (e) => failed(e.reason));
self.onmessage = ({ data }: MessageEvent<ToBackdrop>) => {
  if ("open" in data) void open(data).catch(failed);
  else if ("go" in data) {
    // Only who walks round a train sits in it, or sees it by another light.
    if (data.go !== "walk") { sit(false); light(null); }
    fit(data.window);
    go(data.go, data.ms);
  }
  else if ("along" in data) { fit(data.window); goAlong(data.along); }
  else if ("window" in data) resize(data.window);
  else if ("cab" in data) void makeCab().catch(failed);
  else if ("covered" in data) covered();
  else if ("stays" in data) stays = data.stays;
  else if ("stroll" in data) step(data.stroll);
  else if ("sit" in data) sit(data.sit);
  else if ("light" in data) light(data.light);
  else if ("enter" in data) enter(data.enter);
  else if (resting !== data.rest) {
    resting = data.rest;
    settle = SETTLES;
    if (!resting && view) requestAnimationFrame(loop);
  }
};
