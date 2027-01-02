// ─────────────────────────────────────────────────────────────────────────
//  ROUTE PAGE — the host for route.html, whether a filmed Route (?route=<id>) or a
//  train of the timetable (?service=<number>&date=<date>): boot, the rAF loop, input,
//  and the canvas. What it drives is drive.ts's. Formerly `sim.ts`, renamed with the src/ split
//  because the SIMULATION is not here: the DOM-free half lives in src/engine/
//  (engine-coordinate.ts, service-runner.ts, train-physics.ts) and is what the
//  test suite drives.
//  What is here is everything that needs a browser.
//
//  The driving model — Approach A (free-driving warp).
//
//  NOT video.playbackRate. Seek-driven:
//    notched controller → inertial physics → position along route
//    → distance→frame lookup → draw the matching frame + HUD.
//  The player covers the real DISTANCES at their OWN speeds; that deviation is
//  the warp (slow → slow-mo, fast → fast-forward, stopped → frozen frame).
//
//  Frames come from the WebCodecs streaming decoder (webcodec-source.ts): exact
//  frames out of the compressed Recording, bounded memory, any length. Needs an
//  http(s) origin, since it fetches.
//
//  There used to be a second source — a JPEG-folder LRU that worked under
//  file:// — from before WebCodecs was proven. It is gone (ensen#9 D10): a 1 h
//  Route is ~160k JPEGs / ~30 GB against ~1-2 GB as video, so it could never
//  carry a real Route, and keeping it meant every frame the renderer touched was
//  an <img>-or-VideoFrame union that no type could pin down.
// ─────────────────────────────────────────────────────────────────────────

import { createTrainSound } from "../media/sound/train-sound.ts";
import { loadTrain } from "../content/trains.ts";
import { convelPanel, DARK } from "../engine/convel.ts";
import { createServiceRunner, joinScorecards, formatClock } from "../engine/service-runner.ts";
import { slopeAt } from "../engine/slopes.ts";
import { EB_NOTCH, HOLD_NOTCH, step } from "../engine/train-physics.ts";
import { onSet, setDisplay, settings, toggleSound } from "../shell/settings.ts";
import { CALLED, NO_ROOM, viewAfter, VIEWS } from "./camera-views.ts";
import { askFirst, createScoreWatch, NO_LIMIT, together } from "./hud-words.ts";
import { createListener } from "./listener.ts";
import { createHud } from "./service-hud.ts";
import { told } from "./start-steps.ts";
import { cardOf, onPaper } from "./timetable-card.ts";
import { PLAIN_EYE } from "./view-3d.ts";
import * as WayIn from "./way-in.ts";
import * as Windscreen from "./windscreen.ts";

import type { Scorecard, ServiceEvent, ServiceRunner, ServiceView } from "../engine/service-runner.ts";
import type { Hands, Sight } from "../engine/autopilot.ts";
import type { Debrief } from "./debrief.ts";
import type { Drive, Film, Leg } from "./drive.ts";
import type { Asked, News, Scored, Sheet } from "./hud-words.ts";
import type { CabView } from "./cab-view.ts";
import type { ViewName } from "./camera-views.ts";
import type { OutsideView } from "./outside-view.ts";
import type { WindscreenPrototype } from "./windscreen-prototype.ts";
import type { View3D } from "./view-3d.ts";

const KMH = 3.6; // m/s → km/h
/** How long something said stays up, a word on what was just asked for, and what the score did (ms). */
const READ_MS = 8000, SHORT_MS = 4200, SCORED_MS = 6000;

const params = new URLSearchParams(location.search);
// route.html is first-party markup shipped with this engine, so a missing
// element is a broken build rather than a state to handle.
function need<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`sim: route.html has no #${id}`);
  return el;
}
const status = need<HTMLDivElement>("status");
WayIn.begin({ film: !params.has("service") });

// Content arrives at run time, so the engine cannot be configured before it does.
// Top-level await rather than wrapping the whole module in an async function:
// everything below is unchanged, and a failure here belongs on screen anyway.
const DRIVE: Drive = params.has("service")
  ? await (await import("./timetabled-drive.ts")).openTimetabled(params, status) ?? await new Promise<never>(() => {})
  : await (await import("./filmed-drive.ts")).openFilmed(params, status) ?? await new Promise<never>(() => {});
const { train: TRAIN, film: FILM, traffic: TRAFFIC } = DRIVE, PHYS = TRAIN.physics;
WayIn.tell(DRIVE.coming, DRIVE.back.href);

// ── State ─────────────────────────────────────────────────────────────────
let legAt = 0, LEG = DRIVE.legs[0];     // a train that changes ends on the way is driven as two
let pos = 0;      // m along route
let vel = 0;      // m/s
let notch = HOLD_NOTCH;    // master controller: +1..+4 power, 0 coast, -1..-4 brake, -5 EB
let paused = false, setting = false;
const halted = () => paused || setting;
/** While the settings are open: whether the train sounds as if it went on, and where it would be. */
let hearing = false, soundM = 0;
let convel = DARK;
let last: number | null = null;
/**
 * On a screen of 120 pictures a second, where two are never further apart than this (ms) if all is well, the cab is drawn in
 * every other picture, and what else can wait is done in those between: all of it in one would take longer than such a screen waits.
 */
const QUICK_MS = 10;
const CAB_EVERY = 3;
let quickMs = -Infinity, cabAgo = CAB_EVERY;
let nowMs = 0;

// Scrub one or more source frames while paused (for pinning switch crossings).
function stepFrame(d: number) {
  if (!FILM) return;
  pos = FILM.coord.distAtFrame(FILM.coord.frameAtPos(pos) + d);
  vel = 0;
}

// ── Service layer (ensen#1): driving a Route IS running its scheduled
//    Service: `service-runner.ts` turns the stop table, the wall-clock anchor and
//    the sourced limits map into the always-on scored run. ─────────────────────
let SERVICE: ServiceRunner;
let finished = false, asking: Asked | null = null;
/** Runs already brought home, where the train has changed ends. */
let home: Scorecard[] = [];
let debrief: Debrief | null = null;
/** It is loaded on the way to the last station. */
const debriefs = () => import("./debrief.ts");

// The confirm key is an EDGE, not a state: it is consumed by exactly one tick,
// so holding Enter cannot answer a prompt that has not been asked yet. Same for
// the horn, which the EB device counts as the Driver being present.
let confirmEdge = false, hornEdge = false;
let news: News[] = [], scored: (Scored & { until: number }) | null = null, watchScore = createScoreWatch();
/** What is written on the card has changed. */
let cardDue = true, toldAssumed = false;
let clockRoll: { fromS: number; toS: number; t0: number; durMs: number } | null = null;
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Worked out, and heard from where the picture is taken (ADR-0012). Unlocked on 1st keydown.
function soundOf({ sounds }: Leg) {
  const made = createTrainSound(TRAIN, DRIVE.units, sounds, loadTrain);
  made.level(settings.gain);
  return made;
}
onSet(() => audio.level(settings.gain));
let audio = soundOf(LEG), listener = createListener(LEG.sounds.rooms);

// Put a fresh Service on the blocks. `rewind` is false at boot — the frame
// source is still initialising there and has no decoder to seek yet; it opens
// on frame 0 anyway. A restart does need the discrete seek back to the origin.
function startService({ rewind = true } = {}) {
  home = [];
  if (legAt) { void changeEnds(0); return; }
  putOnBlocks();
  beginTraffic();
  // A part-way start is a real position, so the world has to be moved to it —
  // and through the same discrete seek an overrun uses, never a bypass of it.
  if (rewind || pos > 0) placeAt(pos);
}

function putOnBlocks(readyS?: number) {
  finished = false;
  debrief = null;
  asking = null;
  confirmEdge = false;
  hornEdge = false;
  news = [];
  scored = null;
  watchScore = createScoreWatch();
  cardDue = true;
  clockRoll = null;
  hud.close();
  vel = 0; notch = HOLD_NOTCH;
  SERVICE = createServiceRunner({ ...LEG.runner, readyS });
  pos = SERVICE.startPosM;
}

const standing = () => ({ leg: legAt, posM: pos, vel });
function beginTraffic() { TRAFFIC?.begin(SERVICE.view().clockS, standing()); }

/** The Driver walks to the other cab: the next run, or for a restart the first, in a world of its own. */
async function changeEnds(to: number, readyS?: number) {
  waiting = true;
  say(to ? `Changing ends at ${SERVICE.view().station}…` : "Back to the first cab…");
  legAt = to;
  LEG = DRIVE.legs[to];
  const heard = audio.started;
  audio.stop();
  audio = soundOf(LEG);
  listener = createListener(LEG.sounds.rooms);
  if (heard) audio.start();
  outside?.dispose();
  outside = null;
  outsideLoad = null;
  leaveFilm();
  ahead = Windscreen.createWindscreen("world");
  putOnBlocks(readyS);
  if (to) TRAFFIC?.goOn(SERVICE.view().clockS, standing()); else beginTraffic();
  placeAt(pos);
  try {
    await openWorld();
  } catch (err) {
    console.error(err);
    WayIn.refuse(status, "The drive cannot go on", err instanceof Error ? err.message : String(err), DRIVE.back.href);
  }
}

// Put the world where `pos` already is. At BOOT there is no decoder to seek yet
// (source.seek throws before init configures one) and the stream opens on frame
// 0 — so a boot-time part-way start defers its seek to the init handler below,
// which is the only place that knows the decoder exists.
let sourceReady = false;
function placeAt(posM: number) {
  if (film && sourceReady) film.source.seek(film.frameAt(posM));
  audio.putAt(posM);
}

/** The scorecard of the whole Service: what is done, what is being done, and what is still to come. */
function wholeCard(): Scorecard {
  const ahead = DRIVE.legs.slice(legAt + 1).map((leg) => createServiceRunner(leg.runner).scorecard());
  return joinScorecards([...home, SERVICE.scorecard(), ...ahead]);
}

function tell(text: string, forMs = READ_MS, bad = false) {
  news = [...news.filter((n) => n.until > nowMs), { text, bad, until: nowMs + forMs }];
}
const refuse = (text: string) => tell(text, SHORT_MS, true);

// ── Outside view: the same drive, seen from the lineside. Built on first use ──
let outsideOn = false;
/** The view that was asked for, and the last that was shown: a tunnel can show another. */
let view: ViewName = "driver", seen: ViewName = "driver";
let outside: OutsideView | null = null;
let outsideLoad: Promise<OutsideView> | null = null;
let noCab: string | null = null;                   // why there is no Recording to go back to

async function loadOutside(make: Leg["outside"]): Promise<OutsideView> {
  const made = await make(canvas, pos, SERVICE.view().clockS);
  canvas.parentElement!.prepend(made.canvas);      // behind the cab, which fades away before it
  return made;
}

// Without a Recording the windscreen shows the built world, cab or no cab. It is behind
// this canvas and the cab's, and the drive waits until it is there to be seen.
const BUILT = !FILM;
let waiting = BUILT;
function say(text: string | null) {
  status.textContent = text;
  status.style.display = text ? "" : "none";
}

async function openWorld() {
  outside = await (outsideLoad ??= loadOutside(LEG.outside));
  outside.onTrouble = refuse;
  LEG.tellTime?.(outside, SERVICE.view().clockS, pos);
  if (outsideOn) goTo(view, true); else showView();
}

// ── The cab in 3D, where the Unit's skin models one. Until it has loaded, or if
//    it cannot, the cab is the footage with the flat skin over it. ───────────
let cab: CabView | null = null;

async function loadCab() {
  try {
    if (!TRAIN.hud?.cab) return;
    const [{ createCabView }, model] = await Promise.all([import("./cab-view.ts"), TRAIN.hud.cab(DRIVE.trip)]);
    cab = createCabView(canvas, model);
    canvas.before(cab.canvas);
    writeCard(SERVICE.view());
    showView();
  } catch (err) {
    console.error("3D cab unavailable, keeping the flat HUD:", err);
    if (!TRAIN.hud?.draw) tell("The cab of this train did not come. The box at the right says how fast it goes and what is ahead", READ_MS, true);
  } finally {
    told("cab");
  }
}

// ── What is seen ahead: the film or the built world, and the change from one to the other ──
let ahead = Windscreen.createWindscreen(BUILT ? "world" : "film");
let film = FILM;                                   // the Route's own, or while it is on the way, that of a part of it
let built = BUILT;                                 // whether `outside` is the built world, which it is from the start or once asked for
let building: Promise<void> | null = null, cautioned = false, brought: Windscreen.Sight | null = null;
const filmHere = () => FILM !== null || (!!LEG.filmed && pos >= LEG.filmed.fromM && pos < LEG.filmed.toM);
/** The view that F brings, if there is another. */
function other(): Windscreen.Sight | null {
  if (waiting || finished) return null;
  if (ahead.shows === "film") return built || LEG.built ? "world" : null;
  return filmHere() && !noCab ? "film" : null;
}

async function changeAhead() {
  if (!other()) { refuse(ahead.shows === "film" ? "No built world of this line yet" : noCab ? `No film: ${noCab}` : "No film shows this part of the way"); return; }
  ahead.ask();
  const { coming } = ahead;
  if (!coming) return;
  try {
    if (coming === "world" && !built) await (building ??= buildWorld());
    if (coming === "film" && !film) await takeFilm(LEG.filmed!.open());
  } catch (err) {
    if (coming === "film") leaveFilm(); else building = null;
    if (ahead.coming !== coming) return;           // asked for no longer
    console.error(err);
    ahead.stay();
    tell(`There is no ${Windscreen.CALLED[coming]} to show: ${err instanceof Error ? err.message : err}`, READ_MS, true);
  }
}

/** On a filmed Route: makes the built world, which from then on is what is seen from outside too. */
async function buildWorld() {
  const own = outsideLoad;
  outsideLoad = loadOutside(LEG.built!);
  try {
    await outsideLoad;
    built = true;
    await openWorld();
    (await own)?.dispose();
  } catch (err) {
    outsideLoad = own;
    throw err;
  }
}

async function takeFilm(part: Film) {
  film = part;
  await part.source.init();
  if (film !== part) return;                       // left behind meanwhile
  sourceReady = true;
  part.source.seek(part.frameAt(pos));
}

/** The film of a part of the way is let go of once the train is past it. */
function leaveFilm() {
  if (!film || film === FILM) return;
  film.source.close();
  film = null;
  sourceReady = false;
}

/** Brings up what was asked for as soon as it can be seen, and the built world where the film ends. */
function lookAhead() {
  const here = filmHere();
  const now = ahead.look(here ? sourceReady && film!.source.decoded.has(film!.frameAt(pos)) : null, built && (outside?.readyAt(pos) ?? false));
  if (!here) leaveFilm();
  if (now) {
    if (now !== "over" && outsideOn) goTo("driver", true); else showView();
    if (now === "over") tell("No film shows this part of the way. This is the built world.");
    else {
      const first = !cautioned && now === (BUILT ? "film" : "world");
      cautioned ||= first;
      tell(`This is the ${Windscreen.CALLED[now]}.${first ? ` ${Windscreen.CAUTION[now]}` : ""}`, first ? 2 * READ_MS : SHORT_MS);
    }
  }
  const brings = other();
  if (BUILT && brings && !brought) tell("From here there is a film of the line.");
  brought = brings;
}

const view3d = (): View3D | null => (outsideOn ? outside : cab);
const overWorld = () => ahead.shows === "world" || proto !== null;

let proto: WindscreenPrototype | null = null;

function showView() {
  cab?.setActive(!outsideOn);
  if (cab) cab.canvas.style.opacity = "";
  outside?.setActive(outsideOn);
  if (built) {
    cab?.clearGlass(ahead.shows === "world");
    outside?.inCab(!outsideOn);
    if (outside) outside.canvas.style.display = outsideOn || ahead.shows === "world" ? "block" : "none";
  }
  proto?.show(!outsideOn);
  canvas.classList.toggle("over-3d", view3d() !== null);
  if (overWorld()) canvas.style.background = "none";         // the world is drawn behind this canvas, cab or no cab
}

const seated = () => cab?.eye ?? PLAIN_EYE;

/** The view that is on: the one that was asked for, or in a tunnel perhaps another. */
const viewOn = (): ViewName => (outsideOn && outside ? outside.shown.view : "driver");
const has = (v: ViewName) => (v === "driver" ? !(noCab && ahead.shows === "film") : outside!.works(v, pos)), lacks = (v: ViewName) => (v === "driver" ? `No cab view: ${noCab}` : NO_ROOM);

/** Makes ready what the train is seen from outside with. */
async function readyOutside(): Promise<boolean> {
  if (!TRAIN.model) { refuse("No 3D model of this train yet"); return false; }
  try {
    await (outsideLoad ??= loadOutside(LEG.outside));
    outside = await outsideLoad;                 // the built world may have been asked for in its place meanwhile
  } catch (err) {
    console.error(err);
    refuse("Outside view unavailable");
    return false;
  }
  return true;
}

/** Goes on to the next view of the train, or with -1 to the one before. */
async function changeView(way: 1 | -1, cut = false) {
  if (!await readyOutside()) return;
  const now = viewOn(), left = viewAfter(now, way, () => true), next = viewAfter(now, way, has);
  goTo(next, cut);
  if (next !== left) tell(lacks(left));
}

async function pickView(v: ViewName) {
  if (v === viewOn() || !await readyOutside()) return;
  if (has(v)) goTo(v); else tell(lacks(v));
}

function goTo(next: ViewName, cut = false) {
  if (!outside) return;
  view = seen = next;
  outside.go(next, pos, halted() ? 0 : vel, seated(), cut);
  outsideOn = next !== "driver" || outside.shown.flying;
  showView();
}

// ── Input: single combined power/brake handle (P0–4 / coast / B0–4 / EB) ──
const pressed = (e: KeyboardEvent) => {
  audio.start(); // first user gesture unlocks Web Audio (browser autoplay policy)
  if (finished || setting) return;           // the debrief owns the keyboard, or the settings do
  const key = e.key.toLowerCase(), once = !e.repeat && !e.metaKey && !e.ctrlKey;   // with those it is the browser's
  const was = asking;
  if (key === "escape" || key === "r") {
    if (!once) return;
    asking = null;
    if (key === "escape" && hud.sheet) { hud.close(); return; }
    if (key === "escape" && paused) { paused = false; return; }
    const now = askFirst(was, key === "r" ? "restart" : "leave");
    if (now !== "yes") asking = now; else if (key === "r") startService(); else location.href = DRIVE.back.href;   // records nothing
    return;
  }
  asking = null;
  if (waiting) return;
  if (e.key === "Enter" && e.target instanceof HTMLAnchorElement) return;   // a link of the sheet that is open
  const held = SERVICE.view().held !== null;
  // A brake that the system put in, or the release lockout of EB, holds the handle — the
  // one input the Player does not get back on demand.
  if (e.key === "ArrowUp" && !held)   { notch = Math.min(4, notch + 1); e.preventDefault(); }
  if (e.key === "ArrowDown") { notch = Math.max(EB_NOTCH, notch - 1); e.preventDefault(); }
  if (e.key === " " && !held) { notch = 0; e.preventDefault(); }
  // The one key that answers everything the Service or the Unit asks (G3).
  // Enter, because Space is already coast — a Player reaching for the obvious
  // acknowledge key must not coast the train by accident.
  if (e.key === "Enter") { confirmEdge = true; e.preventDefault(); }
  if (key === "h") { audio.horn(true); hornEdge = true; }
  if (key === "m") { toggleSound(); }
  if (key === "v" && once) setDisplay(!settings.display);
  if (key === "s" && once) { void openSettings(); }
  if (once && SHEETS[key]) hud.toggle(SHEETS[key]);
  if (key === "g" && once && paused && canGoOn) { void openElsewhere(); return; }
  if (key === "p" && once) {                 // freezes clock AND physics
    paused = !paused;
    if (hud.sheet !== "debug") hud.close();
  }
  if (key === "c" && once) { void changeView(e.shiftKey ? -1 : 1); }
  if (key === "f" && once) { void changeAhead(); }
  const looks = view3d();
  if (looks) {
    if (e.key === "ArrowLeft") { looks.turn(-1); e.preventDefault(); }
    if (e.key === "ArrowRight") { looks.turn(1); e.preventDefault(); }
    if (e.key === "+" || e.key === "=") looks.zoom(0.9);
    if (e.key === "-") looks.zoom(1 / 0.9);
  }
  // frame scrub while paused (for pinning switch crossings)
  if (paused && e.key === ".") { stepFrame(+1); e.preventDefault(); }
  if (paused && e.key === ",") { stepFrame(-1); e.preventDefault(); }
  if (paused && e.key === "]") { stepFrame(+10); e.preventDefault(); }
  if (paused && e.key === "[") { stepFrame(-10); e.preventDefault(); }
};
async function openSettings() {
  setting = true;
  soundM = pos;
  hud.close();
  try {
    (await import("./settings-over.ts")).openSettings({ system: LEG.runner.protection?.name, hears(on) { hearing = on; } }, () => { setting = false; if (soundM !== pos) audio.putAt(pos); });
  } catch (err) {
    console.error(err);
    setting = false;
    refuse("The settings cannot be shown");
  }
}
/** Whether there is another stop to go on from. */
const canGoOn = DRIVE.calls.length > 2;
/** Over a pause, which is as it was if none is chosen. */
async function openElsewhere() {
  setting = true;
  soundM = pos;
  hud.close();
  const { nextStop, station } = SERVICE.view();
  try {
    (await import("./go-on-from.ts")).openGoOnFrom(DRIVE, nextStop?.name ?? station, () => { setting = false; }, nextStop?.distanceM ?? 0);
  } catch (err) {
    console.error(err);
    setting = false;
    refuse("The stops cannot be shown");
  }
}
// PROTOTYPE
if (import.meta.env.DEV) void import("../shell/prototype-stops/variant.ts").then(({ switcher }) => switcher(() => {
  const back = document.querySelector<HTMLElement>("#menu.driving #back");
  if (back && document.querySelector(".elsewhere")) { back.click(); void openElsewhere(); }
}));
const SHEETS: Record<string, Sheet> = { t: "timetable", i: "about", k: "keys", d: "debug" };
addEventListener("keydown", pressed);
addEventListener("keyup", (e) => {
  if (e.key.toLowerCase() === "h") { audio.horn(false); }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") view3d()?.turn(0);
});

// EB deceleration comes from the Train profile (derived and flagged there, like
// the rest of the profile physics). The engine invents no number of its own
// (ADR-0007): a profile without one falls back to full service brake and says so.
if (PHYS.ebBrake == null) {
  console.warn(`[train] ${TRAIN.name} declares no ebBrake — falling back to full service brake.`
    + " Derive one in trains/<id>/profile.yaml.");
}

// ── Render ────────────────────────────────────────────────────────────────
const canvas = need<HTMLCanvasElement>("view");
const ctx = context2d(canvas);
function context2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const got = c.getContext("2d");
  if (!got) throw new Error("sim: no 2D context — every frame is drawn through one");
  return got;
}

// Every frame is a VideoFrame now that the JPEG source is gone, so these are
// its own two properties rather than a four-way guess across image types.
function srcW(f: VideoFrame) { return f.displayWidth; }
function srcH(f: VideoFrame) { return f.displayHeight; }

function drawCover(src: VideoFrame) {
  const cw = canvas.width, ch = canvas.height;
  const ir = srcW(src) / srcH(src), cr = cw / ch;
  let w, h;
  if (ir > cr) { h = ch; w = ch * ir; } else { w = cw; h = cw / ir; }
  ctx.drawImage(src, (cw - w) / 2, (ch - h) / 2, w, h);
}

// ── The display ───────────────────────────────────────────────────────────
const hud = createHud(document.body, { title: DRIVE.about, assumed: DRIVE.assumed, credits: DRIVE.credits, goesOn: canGoOn }, (key) => pressed(new KeyboardEvent("keydown", { key })), (i) => void pickView(VIEWS[i]));
const VIEW_NAMES = TRAIN.model ? VIEWS.map((v) => CALLED[v]) : [];

/** Writes the card, on the screen and in the cab. */
function writeCard(v: ServiceView) {
  cardDue = false;
  const now = cardOf(wholeCard(), v);
  hud.card(now);
  cab?.card?.write(onPaper(now, cab.card.form));
}

/** The clock as it is shown: it rolls over a wait that is cut short. */
function clockShown(v: ServiceView): ServiceView {
  if (!clockRoll) return v;
  const f = Math.min(1, (nowMs - clockRoll.t0) / clockRoll.durMs), clockS = clockRoll.fromS + (clockRoll.toS - clockRoll.fromS) * f;
  if (f >= 1) clockRoll = null;
  return { ...v, clockS, clock: formatClock(clockS) };
}

function display(frameIdx: number) {
  if (finished || waiting) { hud.hide(); return; }
  const v = SERVICE.view(), instruments = !outsideOn && !cab && TRAIN.hud?.draw ? TRAIN.hud : null, card = cab?.card, reads = hud.sheet === "timetable" && !outsideOn;
  if (instruments) { instruments.draw!(ctx, { kmh: vel * KMH, notch, atEnd: pos >= LEG.totalM }); drawnOver = true; }
  if (cardDue) writeCard(v);
  card?.read(reads);
  const brings = other();
  hud.show({
    view: clockShown(v), signal: TRAFFIC?.signal ?? null, slope: LEG.slopes && slopeAt(LEG.slopes, pos), wait: TRAFFIC?.wait(nowMs, v) ?? [], news, scored: scored && nowMs < scored.until ? scored : null,
    kmh: vel * KMH, notch, nowMs, paused: paused && !setting, asks: asking?.what ?? null, other: brings && { sight: brings, coming: ahead.coming !== null },
  }, {
    panel: instruments?.panel ?? null, paper: card && reads ? card.place : null, views: { names: VIEW_NAMES, now: VIEWS.indexOf(viewOn()) }, hidden: !settings.display, outside: outsideOn || (!BUILT && ahead.shows === "world"),
    sound: !audio.started ? "none yet" : settings.volume ? "on" : "off", dip: clockRoll ? 0.75 * Math.sin((Math.PI * (nowMs - clockRoll.t0)) / clockRoll.durMs) : 0, debug: () => debugLines(v, frameIdx),
  });
  if (asking) asking.seen = true;
}

/** The authoring aids: which frame of the Recording is shown, and what the parts of the drive make of it. */
function debugLines(v: ServiceView, frameIdx: number): string[] {
  const a = audio.stats(), { safety } = TRAIN;
  return [
    ...(paused ? ["PAUSED  , .  one frame   [ ]  ten"] : []),
    `train  ${TRAIN.name}`,
    ...(film ? [`frame  ${frameIdx} / ${film.frames - 1}   src t=${film.coord.frameToSrcT(frameIdx).toFixed(2)} s`] : []),
    `pos    ${pos.toFixed(1)} / ${LEG.totalM.toFixed(1)} m`,
    `you    ${(vel * KMH).toFixed(1)} km/h`,
    ...(film ? [`driver ${Math.round(film.coord.speedAt(film.coord.frameToSrcT(frameIdx)) * KMH)} km/h @ this frame`] : []),
    `audio  ${a.state}${a.state === "running" ? `  pull ${Number(a.pull).toFixed(2)}  revs ${Math.round(Number(a.revs))}  ${Number(a.bar).toFixed(1)} bar  others ${a.others}  trig ${a.trig}` : ""}`,
    `svc    ${v.phase}  ${v.clock}  score ${v.score}`,
    `next   ${v.nextStop ? `${v.nextStop.name} ${v.nextStop.distanceM.toFixed(1)} m` : v.station}`,
    `signal ${TRAFFIC?.signal ? `${TRAFFIC.signal.name ?? TRAFFIC.signal.id} ${TRAFFIC.signal.kind} ${TRAFFIC.signal.aspect} ${TRAFFIC.signal.distanceM.toFixed(0)} m` : "—"}`,
    `limit  ${v.limit ? `${v.limit.kmh} km/h${v.limit.over ? " OVER" : v.limit.warn ? " warn" : ""}` : "unsourced"}  ahead ${v.limitAhead ? `${v.limitAhead.kmh} in ${v.limitAhead.distanceM.toFixed(0)} m ${v.limitAhead.brake ?? ""}` : "—"}`,
    `ride   jerk ${v.driving.jerk}  notch ${v.driving.notch}  jolt ${v.driving.jolt}`,
    `ask    ${v.confirm ? `${v.confirm.kind} ${v.confirm.remainS.toFixed(1)}s` : "—"}  device ${safety ? `${safety.device} ${safety.cadenceM != null ? `${safety.cadenceM}m` : `${safety.cadenceS}s`}/${safety.alertS}s` : "none"}`,
  ];
}

// ── The Service tick ─────────────────────────────────────────────────────
// The runner is pure: it gets the Player's world and hands back objectives,
// scoring events and its two engine commands. Everything with a side effect —
// the discrete seek, the clock roll, the audio, the debrief — happens
// here, so the runner stays testable and the engine stays generic.
function serviceTick(dt: number) {
  const { events, commands } = SERVICE.tick({
    dt, pos, vel, notch,
    confirm: confirmEdge,
    horn: hornEdge,
    automatic: settings.automatic,
    signal: TRAFFIC?.tick(dt, standing()),
    speeds: TRAFFIC?.speeds,
    crossingS: TRAFFIC?.crossingS,
  });
  // Consumed by exactly one tick, whatever it did or did not answer.
  confirmEdge = false;
  hornEdge = false;

  for (const c of commands) {
    if (c.cmd === "seek") {
      // Placed AT the stop position: a cut, never a reverse (ADR-0001/0003).
      pos = c.posM; vel = 0; notch = HOLD_NOTCH;
      placeAt(pos);
    } else if (c.cmd === "compress") {
      TRAFFIC?.tick(c.jumpS, standing());
      // The clock has already rolled inside the runner; show it rolling.
      if (!REDUCED_MOTION) clockRoll = { fromS: SERVICE.view().clockS - c.jumpS, toS: SERVICE.view().clockS, t0: nowMs, durMs: c.fadeS * 1000 };
    } else notch = 0;
  }

  for (const e of events) {
    if (e.type === "doors") audio.serviceSound(e.open ? "doors_open" : "doors_close");
    else if (e.type === "chime") audio.chime();
    else if (e.type === "eb") audio.serviceSound("eb");
    else if (e.type === "limit-brake") audio.serviceSound("limit_brake");
    // The device has a buzzer; the Service's own ritual calls are asked for quietly, on
    // screen only. A confirm answered needs no sound at all — the prompt
    // clearing IS the feedback.
    else if (e.type === "confirm-due" && (e.kind === "device" || e.kind === "ats")) audio.serviceSound(e.kind);
    else if (e.type === "finished") {
      home.push(e.scorecard);
      if (legAt < DRIVE.legs.length - 1) { void changeEnds(legAt + 1, SERVICE.view().clockS); return; }
      finished = true;
      void showDebrief(joinScorecards(home));
    } else if (e.type === "departure" && legAt === DRIVE.legs.length - 1 && SERVICE.view().nextEvents.length === 1) debriefs().catch(() => {});
  }

  const v = SERVICE.view();
  toldOf(v, events);
  if (v.held !== null) notch = Math.min(notch, v.held);
  convel = LEG.convel?.(pos) ? convelPanel(v, vel * KMH, convel) : DARK;
  // One tone close under a sourced limit, and another over it, for as long as it is. Train protection has the second alone, and by its own rule.
  if (v.protection ? v.protection.brakesAtKmh !== null : v.limit?.over) audio.serviceSound("limit_over");
  else if (v.limit?.warn && !v.protection) audio.serviceSound("limit_warn");
}

async function showDebrief(card: Scorecard) {
  try {
    const { openDebrief } = await debriefs();
    debrief = await openDebrief({ card, drive: DRIVE, params, outside: built ? outside : null, posM: pos, again() { if (outside) goTo(view, true); startService(); } });
  } catch (err) {
    console.error(err);
    WayIn.refuse(status, "The debrief cannot be shown", err instanceof Error ? err.message : String(err), DRIVE.back.href);
  }
}

/** What the display has to say of a tick. */
function toldOf(v: ServiceView, events: ServiceEvent[]) {
  if (events.some((e) => ["departure", "stop", "overrun", "arrival"].includes(e.type))) cardDue = true;
  const did = watchScore(v, events);
  if (did) scored = { ...together(scored && nowMs < scored.until ? scored : null, did), until: nowMs + SCORED_MS };
  if (v.limit?.assumed && !toldAssumed) { toldAssumed = true; tell(NO_LIMIT(v.limit.kmh)); }
}

function tick(dt: number) {
  ({ pos, vel } = step(PHYS, { pos, vel }, { dt, notch, gradient: proto?.gradient(pos) ?? LEG.gradient(pos), totalM: LEG.totalM }));
  serviceTick(dt);
}

let toldMs = 0, drawnOver = false;
/** The canvas lies over the worlds in 3D, and is wiped only if something was drawn on it. */
function wipe() {
  if (drawnOver) ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawnOver = false;
}
function frame(now: number) {
  if (last == null) last = now;
  if (now - last < QUICK_MS) quickMs = now;
  const dt = Math.min(0.05, (now - last) / 1000), quick = now - quickMs < 1000;
  last = now;
  nowMs = now;
  // The built world is made ahead of the train. Should it ever fall behind, clock and train wait for it.
  const there = ahead.shows === "film" || (outside?.readyAt(pos) ?? false);
  if (waiting && there && outside) { waiting = false; WayIn.arrive(); say(null); }
  const live = !halted() && !finished && !waiting && there;
  if (live) {
    if (hands) drivenByHands(dt); else tick(dt);
  }
  if (hearing) soundM += vel * dt;
  const idx = film ? film.frameAt(pos) : 0;
  listener.tell(audio, { posM: setting ? soundM : pos, velMs: vel, notch, live: live || hearing }, { outside, outsideOn: outsideOn && !outside?.shown.aboard, eye: seated() });
  if (sourceReady) film?.source.ensure(idx);  // keeps decoding, so the cab is there to cut back to
  lookAhead();
  const world = ahead.shows === "world", due = now - toldMs > 500;
  outside?.pass(live ? dt : 0);
  const { doorsOpen, nextStop } = SERVICE.view();
  outside?.calls({ doorsOpen, stopM: nextStop?.distanceM ?? 0, velMs: vel });
  if (outside && due) { toldMs = now; LEG.tellTime?.(outside, SERVICE.view().clockS, pos); }
  if (debrief) {
    if (debrief.draw()) {
      wipe();
      if (!outsideOn) { outsideOn = true; showView(); }
    }
    requestAnimationFrame(frame);
    return;
  }
  if (outsideOn && outside) {
    wipe();
    outside.render(pos, halted() ? 0 : vel, seated(), dt);
    const { shown } = outside;
    if (cab) {
      if (shown.cab) drawCab(cab, film?.source.get(idx) ?? null, world, dt, false);
      Object.assign(cab.canvas.style, { display: shown.cab ? "block" : "none", opacity: String(shown.cab) });
    }
    if (viewOn() !== seen) { seen = viewOn(); if (seen !== view) tell(NO_ROOM); }
    if (shown.view === "driver" && !shown.flying) { outsideOn = false; showView(); }
  } else {
    const fr = film?.source.get(idx) ?? null;
    if (cab) {
      wipe();
      cabAgo = drawCab(cab, fr, world, dt, quick && cabAgo < CAB_EVERY) ? 1 : cabAgo + 1;
    } else if (world || proto?.world()) {
      wipe();
    } else if (fr) {
      drawCover(fr);
      drawnOver = true;
    }
    // Behind the film the built world goes along, and is drawn now and then, so that what is new in it is on the graphics card.
    if (world || (built && due)) outside?.renderFrom(pos, halted() ? 0 : vel, seated(), quick && cabAgo === 1);
    else if (built) outside?.follow(pos, vel);
    proto?.render(pos, halted() ? 0 : vel);
  }
  display(idx);
  requestAnimationFrame(frame);
}

/** The cab, lit by what is before its windows: the film, or the built world. Returns whether it was drawn anew. */
function drawCab(cab: CabView, fr: VideoFrame | null, world: boolean, dt: number, rests: boolean): boolean {
  cab.into = world && outside ? outside.intoCab : null;
  if (world && outside) outside.daylightAt(pos, cab.outside);
  return cab.render(fr, {
    kmh: vel * KMH, notch, atEnd: pos >= LEG.totalM,
    vigilance: SERVICE.view().confirm?.kind === "device",
    doorsOpen: SERVICE.view().doorsOpen,
    clockS: SERVICE.view().clockS,
    convel,
  }, dt, rests);
}

// ── The autopilot, for the checks that drive the page (tests/drive-browser.ts) ──
let hands: ((see: Sight) => Hands) | null = null, warp = 0, looks = 0, handed: unknown = null;
/** Seconds: as the checks without a screen have it (tests/drive.ts), and every how many of them it looks up. */
const HAND_DT = 0.05, LOOKS = 4;
function drivenByHands(dt: number) {
  const leg = LEG;
  if (handed !== leg) { handed = leg; looks = 0; }
  for (let n = Math.max(1, warp); n > 0 && !finished && !waiting && leg === LEG; n--) {
    if (looks++ % (warp ? LOOKS : 1) === 0) {
      const did = hands!({ posM: pos, vel, notch, gradient: LEG.gradient(pos), view: SERVICE.view() });
      if (SERVICE.view().held === null) notch = did.notch;
      confirmEdge ||= did.confirm;
    }
    tick(warp ? HAND_DT : dt);
    if (n % 20 === 0 && BUILT && !outside?.readyAt(pos)) break;
  }
}

// ── Boot ────────────────────────────────────────────────────────────────
// The Service arrived with the content, so there is nothing left to fetch. It is put
// on the blocks without a rewind: the frame source is still initialising and has no
// decoder to seek yet.
document.title = `${DRIVE.title} · 沿線 ENSEN`;
startService({ rewind: false });
// The key that led here from the menu lets the page sound already.
if (navigator.userActivation?.hasBeenActive) audio.start();

// ── Dev-only inspection handle ───────────────────────────────────────────
// ES module scope is not reachable from the console, unlike the classic scripts
// this replaced — and the frame-exact spot checks (D5, tools/spot_check.py) work
// by driving the engine to a given frame and reading back what it DECODED, which
// is the one thing no headless test can do. Vite strips this from a production
// build, so it cannot become a back door into a shipped engine.
if (import.meta.env.DEV) {
  const { createAutopilot } = await import("../engine/autopilot.ts");
  let made: unknown = null;
  (window as unknown as { __ensen: unknown }).__ensen = {
    COORD: FILM?.coord, TRAIN, source: FILM?.source, DRIVE,
    srcW, srcH,
    get pos() { return pos; },
    get vel() { return vel; },
    get frameIdx() { return FILM?.coord.frameAtPos(pos); },
    get service() { return SERVICE; },
    get audio() { return audio; },
    get outside() { return outside; },
    get cab() { return cab; },
    get shows() { return ahead.shows; },
    get view() { return viewOn(); },
    get film() { return film; },
    get traffic() { return TRAFFIC; },
    get waiting() { return waiting; },
    get leg() { return legAt; },
    get finished() { return finished; },
    get home() { return home; },
    /** Drives by itself: in real time at 0, else so many steps of 50 ms a frame. Null hands the controls back. */
    autopilot(speed: number | null) {
      warp = speed ?? 0;
      made = null;
      hands = speed === null ? null : (see) => {
        if (made !== LEG) { made = LEG; pilot = createAutopilot(PHYS, LEG.boards ?? [{ fromM: -1e6, kmh: PHYS.maxSpeed }]); }
        return pilot(see);
      };
      let pilot: (see: Sight) => Hands;
    },
    // Teleport by the engine's OWN discrete-seek path (ADR-0003) — a cut, never
    // a reverse — so what gets verified is the real seek, not a bypass of it.
    seekTo(posM: number) {
      pos = posM; vel = 0; notch = 0; paused = true;
      if (!FILM) return pos;
      const idx = FILM.coord.frameAtPos(pos);
      if (sourceReady) FILM.source.seek(idx);
      return idx;
    },
    async awaitFrame(idx: number, tries = 900) {
      if (!FILM) return false;
      for (let i = 0; i < tries && !FILM.source.decoded.has(idx); i++) {
        FILM.source.ensure(idx);
        await new Promise((r) => requestAnimationFrame(r));
      }
      return FILM.source.decoded.has(idx);
    },
  };
}

const cabLoad = loadCab();     // alongside the Recording, so both tend to be ready together
// PROTOTYPE - wipe me: route.html?route=campolide-alverca&variant=built, or a line with no Recording at all
async function loadProto(recording: boolean) {
  const { dir, world } = DRIVE.prototype!;
  const [m, view] = await Promise.all([import("./windscreen-prototype.ts"), outsideLoad ??= loadOutside(LEG.outside), cabLoad]);
  outside = view;
  proto = await m.createWindscreenPrototype({ dir, recording, cab, outside, world: world() });
  showView();
}

async function openFilm({ source, coord }: NonNullable<Drive["film"]>) {
  try {
    source.onTrouble = refuse;
    await source.init((share) => told("film", share));
    await cabLoad;
    sourceReady = true;
    if (DRIVE.prototype) void loadProto(true);
    // A Service taken up part-way was placed before there was a decoder to
    // place it with; now there is one.
    if (pos > 0) source.seek(coord.frameAtPos(pos));
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    if (DRIVE.prototype) await loadProto(false);
    else {
      console.error(err);
      // The simulation needs no footage, so a Unit with a model can still be driven.
      if (!outsideOn) await changeView(1, true);
      if (!outsideOn) { WayIn.refuse(status, "This ride cannot be driven", why, DRIVE.back.href); return; }
      noCab = why;
      nowMs = performance.now();             // no frame has set it yet, and news goes by it
      tell(`${why} This is the train from outside.`, READ_MS, true);
    }
  }
  WayIn.arrive();
  requestAnimationFrame(frame);
}

if (FILM) void openFilm(FILM);
else {
  try {
    await Promise.all([openWorld(), cabLoad]);
    showView();
    requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    WayIn.refuse(status, "This train cannot be driven", err instanceof Error ? err.message : String(err), DRIVE.back.href);
  }
}
