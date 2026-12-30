// BACKDROP WORKER — one train of the timetable in the game's own world, behind the menu, on a
// thread of its own: however long it takes to make, no key of the menu waits for it. It draws
// only while something in it moves.

import { asElement, page, surface as standIn } from "./page-stand-in.ts";
import { parseClock } from "../engine/service-runner.ts";
import { eased, SETTLED_S } from "../route/camera-views.ts";
import { glideAt } from "../route/glide.ts";
import { hear } from "../route/start-steps.ts";
import { timetabledDrive } from "../route/timetabled-drive.ts";
import { PLAIN_EYE } from "../route/view-3d.ts";
import { saloonNight } from "../unit-models/saloon.ts";
import { runningAt } from "./by-the-clock.ts";
import { atWindow, between, poseOf, SWAP_MS } from "./looks.ts";

import type { PerspectiveCamera, Scene } from "three";
import type { CabView } from "../route/cab-view.ts";
import type { ViewName } from "../route/camera-views.ts";
import type { Drive, Leg } from "../route/drive.ts";
import type { Glide } from "../route/glide.ts";
import type { OutsideView } from "../route/outside-view.ts";
import type { TimedCall } from "./by-the-clock.ts";
import type { Look } from "./looks.ts";

/** A train, and when it comes and goes at each of its calls (ms). */
export interface Shown { number: number; date: string; times: Pick<TimedCall, "arr" | "dep">[] }
export type Size = [width: number, height: number, ratio: number];
export type ToBackdrop =
  /** Comes first. `shift` is how far the menu's clock is from the real one (ms). */
  | { open: Shown; look: Look; canvas: OffscreenCanvas; cab: OffscreenCanvas; base: string; still: boolean; shift: number; size: Size }
  | { size: Size }
  | { go: Look; ms: number }
  /** One of the game's own views of the train, instead of a look of the menu's. */
  | { along: ViewName }
  /** Not to be seen for now, or again. */
  | { rest: boolean }
  /** Has the cab made, so that the way into it is there when it is wanted. */
  | { cab: true }
  /** Along the train and into its cab, as far as the drive has come with loading. */
  | { enter: Glide };
export type FromBackdrop =
  | { share: number } | { ready: true } | { failed: string }
  /** It is seen from the cab now, in a picture of 16 to 9. `last` is what was seen before. */
  | { inside: ImageBitmap }
  /** And from outside again. */
  | { outside: ImageBitmap }
  /** The view along the train that is shown: in a tunnel it can be another than was asked for. */
  | { sees: ViewName }
  /** The train has changed ends, and goes on another way: it has to be made anew. */
  | { turned: true }
  /** How far apart its pictures are while the camera moves (ms). */
  | { every: number };

const post = (message: FromBackdrop, give: Transferable[] = []) => (self as unknown as Worker).postMessage(message, give);
/** The least from one picture to the next, and how long nothing is drawn before it is looked again whether something moves (ms). */
const PICTURE_MS = 15, LOOK_MS = 500;
/** On the way in every other picture is left out beside a train that goes, and in Firefox, which draws for a page and for its workers one after the other: the drive would come later for it. */
const HALF_MS = 31, ENTERING_MS = navigator.userAgent.includes("Firefox") ? HALF_MS : PICTURE_MS;
/** How near another train is seen to move (m), and after what jump of the clock the others are placed afresh (s). */
const NEAR_M = 420, JUMP_S = 8;
/** How much of the way in is outside the train; and where the Driver looks who comes in at the side: at the desk. */
const OUTSIDE = 0.62, COMING_IN = { yaw: 0.62, pitch: -0.38, wider: 5 }, FOV = 58;
/** So many pictures more after something has changed: shadows and mirrors take a few to follow. */
const SETTLES = 40;
/** Where along the train it is looked for a roof, from its nose to its end. */
const ROOF_AT = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95];
const ASIDE = { wide: 0.07, high: 0.12 };

const surface = standIn();
let shift = 0, view: OutsideView, cabCanvas: OffscreenCanvas, size: Size, drive: Drive, leg: Leg, legAt = 0, calls: TimedCall[] = [], leaves = 0;
let cab: CabView | null = null, cabAsked = false, goingIn = false, inside = false, resting = false, entering: { glide: Glide; since: number; from: Look } | null = null;
let look: Look, before: Look, movedAt = 0, moveMs = 0, settle = SETTLES, lastTick = 0, lastPicture = 0, toldLight = 0;
/** The view along the train that was asked for, if one was; the one that was told of since; and whether a roof is in the way of Above. */
let along: ViewName | null = null, sees: ViewName | null = null, under = false, turns = Infinity;
const every: number[] = [];

const now = () => Date.now() + shift;
const clockS = () => parseClock(drive.legs[0].runner.anchor.wallClock) + (now() - leaves) / 1000;
const train = () => runningAt(calls, now());
const looking = () => between(before, look, moveMs ? eased((performance.now() - movedAt) / moveMs) : 1);

function fit([width, height, ratio]: Size) {
  size = [width, height, ratio];
  (globalThis as { devicePixelRatio: number }).devicePixelRatio = ratio;
  // From the cab it is what a drive shows, which is always 16 to 9.
  surface.size = inside ? [Math.min(width, (height * 16) / 9), Math.min(height, (width * 9) / 16)] : [width, height];
  if (along && view) standAside();
  settle = SETTLES;
}

function go(to: Look, ms: number) {
  before = looking();
  look = to;
  movedAt = performance.now();
  moveMs = page.still ? 0 : ms;
  settle = SETTLES;
}

/** To a view along the train: by a flight, but from or to the cab, or from the menu's own camera, at once. */
function goAlong(to: ViewName) {
  const cut = along === null || inside;
  along = to;
  sees = null;
  movedAt = performance.now();
  moveMs = SETTLED_S * 1000;
  if (!view) return;
  if (to === "driver") void makeCab().catch(failed); else see(to, cut);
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
  if (to === "above" && (under = roofed())) to = "ahead";
  view.go(to, m, vel, cab?.eye ?? PLAIN_EYE, cut);
  standAside();
}
/** The words take the left of a wide window and the foot of a high one: along a train the middle of the picture is that much further off. */
function standAside() {
  const [w, h] = size, [x, y] = w > h ? [ASIDE.wide * w, 0] : [0, ASIDE.high * h];
  (view.stands.camera as PerspectiveCamera).setViewOffset(w, h, -x, y, w, h);
}

async function open({ open: shown, look: first, canvas, cab: forCab, ...o }: Extract<ToBackdrop, { open: Shown }>) {
  Object.assign(page, { base: o.base, still: o.still });
  shift = o.shift;
  cabCanvas = forCab;
  look = before = first;
  fit(o.size);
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
  legAt = Math.max(0, halves.findLastIndex((h) => now() >= h[0].dep!));
  [leg, calls] = [drive.legs[legAt], halves[legAt]];
  turns = halves[legAt + 1]?.[0].dep ?? Infinity;
  const { m, vel } = train();
  view = await leg.outside(surface, m, clockS(), asElement(canvas));
  view.setActive(true);
  view.inCab(false);
  drive.traffic?.begin(clockS(), { leg: legAt, posM: m, vel });
  lastTick = now();
  if (along) see(along === "driver" ? "ahead" : along, true);
  while (!view.readyAt(train().m)) {
    draw(0);
    await new Promise((r) => setTimeout(r, 8));
  }
  draw(0);
  hear(null);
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
    toldLight = performance.now();
    settle = Math.max(settle, 8);
    leg.tellTime?.(view, clockS(), m);
  }
}

function draw(dt: number) {
  const { m, vel, standing } = train(), share = entering ? glideAt(entering.glide, performance.now() - entering.since) : 0;
  view.pass(dt);
  view.doors(standing);
  settle--;
  if (inside && cab) {
    const left = along === "driver" ? 0 : (1 - Math.max(0, share - OUTSIDE) / (1 - OUTSIDE)) ** 2.4;
    cab.face(COMING_IN.yaw * left, COMING_IN.pitch * left, FOV + COMING_IN.wider * left);
    view.daylightAt(m, cab.outside);
    cab.into = view.intoCab;
    cab.render(null, { kmh: vel * 3.6, notch: -2, atEnd: false, vigilance: false, doorsOpen: standing }, dt);
    view.renderFrom(m, vel, cab.eye, entering !== null);
    if (along && along !== "driver") goOut(along);
    return;
  }
  if (along) {
    moonlight(true);
    view.render(m, vel, cab?.eye ?? PLAIN_EYE, dt);
    if (goingIn) return;
    lookFromAbove();
    tellView(view.shown.view);
    if ((along === "driver" || share > OUTSIDE) && cab) { tellView("driver"); void goIn(cab); }
    return;
  }
  const { line } = view.stands.world;
  if (entering) look = before = wayIn(entering.from, share / OUTSIDE);
  view.renderPosed(m, vel, poseOf(line, line.fromEngine(m), looking(), size[0] / size[1]), entering !== null);
  if (share > OUTSIDE && cab && !goingIn) void goIn(cab);
}

/** The game's nights have no moon. Who only looks on has to see the train, and is lent one: so much more light from the sky. */
const moonlight = (on: boolean) => { (view.stands.cars[0].object.parent as Scene).environmentIntensity = on ? 1 + (MOON - 1) * saloonNight.value ** 3 : 1; };
const MOON = 45;

function tellView(now: ViewName) { if (now !== sees) post({ sees: sees = now }); }

/** Out of the cab again, to a view of the train. The page shows the last of the cab until that is there. */
function goOut(to: ViewName) {
  const last = new OffscreenCanvas(view.canvas.width, view.canvas.height), ctx = last.getContext("2d")!;
  for (const it of [view.canvas, cabCanvas]) ctx.drawImage(it, 0, 0, last.width, last.height);
  const picture = last.transferToImageBitmap();
  post({ outside: picture }, [picture]);
  inside = goingIn = false;
  fit(size);
  cab!.setActive(false);
  view.setActive(true);
  view.inCab(false);
  see(to, true);
}

/** First up to the train and then along it, between it and the posts of the platform. */
const wayIn = (from: Look, f: number) => between(from, atWindow(from), eased(f * 1.3), eased((f - 0.3) / 0.7));

/** From the window into the cab. The page shows the last of the one until the first of the other is there. */
async function goIn(cab: CabView) {
  goingIn = true;
  const last = await createImageBitmap(view.canvas);
  post({ inside: last }, [last]);
  await new Promise((r) => setTimeout(r, SWAP_MS));
  inside = true;
  moonlight(false);
  fit(size);
  view.setActive(false);
  view.inCab(true);
  cab.setActive(true);
}

function loop(t: number) {
  if (resting) return;
  requestAnimationFrame(loop);
  const since = t - lastPicture;
  if (since < (entering ? (along ? HALF_MS : ENTERING_MS) : PICTURE_MS)) return;
  if (!moves()) {
    if (since > LOOK_MS) { tick(); lastPicture = t; }
    return;
  }
  if (moveMs && since < LOOK_MS) every.push(since);
  if (every.length === 60) post({ every: every.sort((a, b) => a - b).splice(0)[30] });
  lastPicture = t;
  tick();
  draw(Math.min(0.05, since / 1000));
}

async function makeCab() {
  const make = drive.train.hud?.cab;
  if (cabAsked || !make) return;
  cabAsked = true;
  const [{ createCabView }, model] = await Promise.all([import("../route/cab-view.ts"), make(drive.trip)]);
  const made = createCabView(surface, model, asElement(cabCanvas));
  made.clearGlass(true);
  cab = made;
}

const failed = (err: unknown) => post({ failed: err instanceof Error ? err.stack ?? err.message : String(err) });
self.addEventListener("unhandledrejection", (e) => failed(e.reason));
self.onmessage = ({ data }: MessageEvent<ToBackdrop>) => {
  if ("open" in data) void open(data).catch(failed);
  else if ("size" in data) fit(data.size);
  else if ("go" in data) go(data.go, data.ms);
  else if ("along" in data) goAlong(data.along);
  else if ("cab" in data) void makeCab().catch(failed);
  else if ("enter" in data && page.still) return;            // who wants less to move stays where they are until the drive is there
  else if ("enter" in data) entering = { glide: data.enter, since: performance.now(), from: entering?.from ?? looking() };
  else if (resting !== data.rest) {
    resting = data.rest;
    settle = SETTLES;
    if (!resting && view) requestAnimationFrame(loop);
  }
};
