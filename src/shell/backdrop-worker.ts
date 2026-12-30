// BACKDROP WORKER — one train of the timetable in the game's own world, behind the menu, on a
// thread of its own: however long it takes to make, no key of the menu waits for it. It draws
// only while something in it moves.

import { asElement, page, surface as standIn } from "./page-stand-in.ts";
import { parseClock } from "../engine/service-runner.ts";
import { eased, mix, RAD } from "../route/camera-views.ts";
import { glideAt } from "../route/glide.ts";
import { hear } from "../route/start-steps.ts";
import { timetabledDrive } from "../route/timetabled-drive.ts";
import { runningAt } from "./by-the-clock.ts";
import { between, costOf, onWayIn, poseOf, strolled, strollLook, SWAP_MS } from "./looks.ts";
import { Vantage } from "./vantage.ts";

import type { CabView } from "../route/cab-view.ts";
import type { Drive, Leg } from "../route/drive.ts";
import type { Glide } from "../route/glide.ts";
import type { OutsideView } from "../route/outside-view.ts";
import type { TimedCall } from "./by-the-clock.ts";
import type { Frame, Look, LookName, Step, Stroll, WayIn } from "./looks.ts";
import type { Running } from "./by-the-clock.ts";
import type { Where } from "./vantage.ts";

/** A train, and when it comes and goes at each of its calls (ms). */
export interface Shown { number: number; date: string; times: Pick<TimedCall, "arr" | "dep">[] }
/** The window, and what of it is free of words, in shares from its left and top. */
export interface Window { size: [width: number, height: number, ratio: number]; free: Frame["free"] }
export type ToBackdrop =
  /** Comes first. `shift` is how far the menu's clock is from the real one (ms). */
  | { open: Shown; look: LookName; canvas: OffscreenCanvas; cab: OffscreenCanvas; base: string; still: boolean; shift: number; window: Window }
  | { window: Window }
  | { go: LookName; ms: number; window: Window }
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
  /** Has the cab made, so that the way into it is there when it is wanted. */
  | { cab: true }
  /** Along the train and into its cab, as far as the drive has come with loading. */
  | { enter: Glide };
export type FromBackdrop =
  | { share: number } | { ready: true } | { failed: string }
  /** It is seen from somewhere else now, or from the cab, in a picture of 16 to 9. `last` is what was seen before. */
  | { last: ImageBitmap; inside: boolean }
  /** How far apart its pictures are while the camera moves (ms). */
  | { every: number };

const post = (message: FromBackdrop, give: Transferable[] = []) => (self as unknown as Worker).postMessage(message, give);
/** The least from one picture to the next, and how long nothing is drawn before it is looked again whether something moves (ms). */
const PICTURE_MS = 15, LOOK_MS = 500;
/** On the way in every other picture is left out in Firefox, which draws for a page and for its workers one after the other: the drive would come later for it. */
const ENTERING_MS = navigator.userAgent.includes("Firefox") ? 31 : PICTURE_MS;
/** In its cab the head soon stops turning, and the drive to come needs the graphics card more: drawn at full pace a cab has held it up for a quarter of a minute. */
const TURNS_MS = 900, IN_CAB_MS = [31, 90];
/** How near another train is seen to move (m), and after what jump of the clock the others are placed afresh (s). */
const NEAR_M = 420, JUMP_S = 8;
/** How much of the way in is outside the train; and where the Driver looks who comes in at the side: at the desk. */
const OUTSIDE = 0.62, COMING_IN = { yaw: 0.62, pitch: -0.38, wider: 5 }, FOV = 58;
/** How often it is looked whether another train has come before this one (ms), and what a place may cost more for it. */
const LOOK_AGAIN_MS = 2500, WORSE = 0.3, FLIGHT_MS = 2400, RESIZED_MS = 160;
/** The camera stays where it is while the train leaves, for so long (m). */
const STAYS_M = 220;
/** So many pictures more after something has changed: shadows and mirrors take a few to follow. */
const SETTLES = 40;

const surface = standIn();
let shift = 0, view: OutsideView, vantage: Vantage, cabCanvas: OffscreenCanvas, frame: Frame, size: Window["size"], drive: Drive, leg: Leg, legAt = 0, calls: TimedCall[] = [], leaves = 0;
let cab: CabView | null = null, cabMade: Promise<void> | null = null, goingIn = false, inside = false, insideAt = 0, resting = false, entering: { glide: Glide; since: number; from: Look; way: WayIn } | null = null;
let named: LookName, look: Look, before: Look, cost = 0, blocked = 0, goes = 0, way: WayIn | null = null, resized = 0, lookedAgain = 0, movedAt = 0, moveMs = 0, settle = SETTLES, lastTick = 0, lastPicture = 0, toldLight = 0;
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
  settle = SETTLES;
}

function resize(window: Window) {
  const was = frame;
  fit(window);
  // The best place can be another in a window of another shape.
  if (frame === was) return;
  clearTimeout(resized);
  if (view && !inside && !entering) resized = setTimeout(() => go(named, 0), RESIZED_MS) as unknown as number;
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
  if (flies && !vantage.clear((f) => between(from, to.look, f), at, frame)) return void swap(to.look, asked);
  look = to.look;
  if (flies) [movedAt, moveMs] = [performance.now(), ms];
}
/** One place gives way to another. */
async function swap(to: Look, asked: number) {
  draw(0);
  await leave(false);
  if (asked !== goes) return;
  [look, settle] = [to, SETTLES];
}
/** The page shows the last of what was seen until the first of what comes is there. */
async function leave(into: boolean) {
  const last = inside ? fromCab() : await createImageBitmap(view.canvas);
  post({ last, inside: into }, [last]);
  await new Promise((r) => setTimeout(r, SWAP_MS));
}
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
  go(named, FLIGHT_MS);
}

async function open({ open: shown, look: first, canvas, cab: forCab, ...o }: Extract<ToBackdrop, { open: Shown }>) {
  Object.assign(page, { base: o.base, still: o.still });
  shift = o.shift;
  cabCanvas = forCab;
  named = first;
  fit(o.window);
  hear(({ share }) => post({ share }));
  drive = await timetabledDrive(new URLSearchParams({ service: String(shown.number), date: shown.date }));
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
  const { m, vel } = train();
  view = await leg.outside(surface, m, clockS(), asElement(canvas));
  view.setActive(true);
  view.inCab(false);
  drive.traffic?.begin(clockS(), { leg: legAt, posM: m, vel });
  tellLight();
  lastTick = now();
  vantage = new Vantage(view);
  look = before = vantage.find(named, where(), frame).look;
  while (!view.readyAt(train().m)) {
    draw(0);
    await new Promise((r) => setTimeout(r, 8));
  }
  vantage.forget();
  go(named, 0);
  draw(0);
  hear(null);
  begun = true;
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
  if (performance.now() - toldLight > 15_000) {
    settle = Math.max(settle, 8);
    tellLight();
  }
}
function tellLight() {
  toldLight = performance.now();
  leg.tellTime?.(view, lightAt === null ? clockS() : clockAt(lightAt), train().m);
}
async function light(at: number | null) {
  if (at === lightAt) return;
  if (begun) { draw(0); await leave(inside); }
  lightAt = at;
  if (view) tellLight();
  settle = 2 * SETTLES;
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

/** Goes into the cab or out of it until one is where one was last asked to be. */
async function seat() {
  if (seating || !begun) return;
  seating = true;
  while (inside !== sitting) {
    if (sitting) await makeCab();
    if (sitting && !cab) break;
    if (inside === sitting) break;
    const to = sitting;
    draw(0);
    await leave(to);
    put(to);
  }
  seating = false;
}
function put(on: boolean) {
  [inside, insideAt] = [on, performance.now()];
  fit({ size, free: frame.free });
  view.setActive(!on);
  view.inCab(on);
  cab?.setActive(on);
}

function draw(dt: number) {
  const { m, vel, standing } = train(), share = entering ? glideAt(entering.glide, performance.now() - entering.since) : 0;
  view.pass(dt);
  view.doors(standing);
  settle--;
  if (inside && cab) {
    const left = sitting ? 0 : (1 - Math.max(0, share - OUTSIDE) / (1 - OUTSIDE)) ** 2.4, f = 1 - Math.exp(-REACHES * dt);
    for (const key of ["yaw", "pitch"] as const) turned[key] = mix(turned[key], entering ? 0 : gaze[key], f);
    if (Math.abs(turned.yaw - gaze.yaw) + Math.abs(turned.pitch - gaze.pitch) > 0.001) settle = Math.max(settle, 8);
    cab.face(COMING_IN.yaw * left + turned.yaw, COMING_IN.pitch * left + turned.pitch, FOV + COMING_IN.wider * left);
    view.daylightAt(m, cab.outside);
    cab.into = view.intoCab;
    cab.render(null, { kmh: vel * 3.6, notch: -2, atEnd: false, vigilance: false, doorsOpen: standing }, dt);
    view.renderFrom(m, vel, cab.eye, entering !== null);
    return;
  }
  const { line } = view.stands.world;
  walkOn(dt);
  if (entering) look = before = onWayIn(entering.from, entering.way, share / OUTSIDE);
  const s = line.fromEngine(entering ? mix(where().about, m, Math.min(1, share / OUTSIDE)) : where().about);
  view.renderPosed(m, vel, poseOf({ line, s, trainM: view.trainM }, looking(), frame), entering !== null);
  if (share > OUTSIDE && cab && !goingIn) void goIn();
}

/** From the window into the cab. */
async function goIn() {
  goingIn = true;
  await leave(true);
  put(true);
}

function loop(t: number) {
  if (resting) return;
  requestAnimationFrame(loop);
  const since = t - lastPicture;
  if (since < (!entering ? PICTURE_MS : !inside ? ENTERING_MS : IN_CAB_MS[t - insideAt < TURNS_MS ? 0 : 1])) return;
  const flying = moveMs > 0 && performance.now() - movedAt < moveMs;
  if (!moves()) {
    if (since <= LOOK_MS) return;
    tick();
    lastPicture = t;
    if (inside) return;
    if (cab) way ??= vantage.wayIn(look, where(), frame);
    if (way) vantage.prepare(where(), frame);
    return;
  }
  if (!flying && !entering && !inside && !wanted && t - lookedAgain > LOOK_AGAIN_MS && train().standing) { lookedAgain = t; lookAgain(); }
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
  else if ("go" in data) { fit(data.window); go(data.go, data.ms); }
  else if ("window" in data) resize(data.window);
  else if ("cab" in data) void makeCab().catch(failed);
  else if ("stays" in data) stays = data.stays;
  else if ("stroll" in data) step(data.stroll);
  else if ("sit" in data) { sitting = data.sit; gaze.yaw = gaze.pitch = 0; void seat().catch(failed); }
  else if ("light" in data) void light(data.light).catch(failed);
  else if ("enter" in data && page.still) return;            // who wants less to move stays where they are until the drive is there
  else if ("enter" in data && inside) entering = { glide: data.enter, since: performance.now(), from: look, way: { side: 1, along: 0 } };
  else if ("enter" in data) entering = { glide: data.enter, since: performance.now(), ...(entering ? { from: entering.from, way: entering.way } : { from: looking(), way: way ?? vantage.wayIn(looking(), where(), frame) }) };
  else if (resting !== data.rest) {
    resting = data.rest;
    settle = SETTLES;
    if (!resting && view) requestAnimationFrame(loop);
  }
};
