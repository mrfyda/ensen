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
import { createServiceRunner, joinScorecards, PENALTY_LABELS, formatClock } from "../engine/service-runner.ts";
import { EB_NOTCH, HOLD_NOTCH, step } from "../engine/train-physics.ts";
import { viewAfter } from "./camera-views.ts";
import * as DriveNotes from "./drive-notes.ts";
import { createListener } from "./listener.ts";
import * as ServiceHud from "./service-hud.ts";
import * as ServiceResults from "./service-results.ts";
import * as TimetableCard from "./timetable-card.ts";
import { PLAIN_EYE } from "./view-3d.ts";
import * as ViewButton from "./view-button.ts";
import * as Windscreen from "./windscreen.ts";

import type { Scorecard, ServiceRunner, ServiceView } from "../engine/service-runner.ts";
import type { Hands, Sight } from "../engine/autopilot.ts";
import type { Drive, Film, Leg } from "./drive.ts";
import type { Toast, CompressFade } from "./service-hud.ts";
import type { CabView } from "./cab-view.ts";
import type { ViewName } from "./camera-views.ts";
import type { OutsideView } from "./outside-view.ts";
import type { WindscreenPrototype } from "./windscreen-prototype.ts";
import type { View3D } from "./view-3d.ts";

const KMH = 3.6; // m/s → km/h
/** How long something said of the view stays up (ms). */
const READ_MS = 8000;

const params = new URLSearchParams(location.search);
// route.html is first-party markup shipped with this engine, so a missing
// element is a broken build rather than a state to handle.
function need<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`sim: route.html has no #${id}`);
  return el;
}
const status = need<HTMLDivElement>("status");
status.textContent = "loading…";

// Content arrives at run time, so the engine cannot be configured before it does.
// Top-level await rather than wrapping the whole module in an async function:
// everything below is unchanged, and a failure here belongs on screen anyway.
const DRIVE: Drive = params.has("service")
  ? await (await import("./timetabled-drive.ts")).openTimetabled(params, status) ?? await new Promise<never>(() => {})
  : await (await import("./filmed-drive.ts")).openFilmed(params);
const { train: TRAIN, film: FILM, traffic: TRAFFIC } = DRIVE, PHYS = TRAIN.physics;

// ── State ─────────────────────────────────────────────────────────────────
let legAt = 0, LEG = DRIVE.legs[0];     // a train that changes ends on the way is driven as two
let pos = 0;      // m along route
let vel = 0;      // m/s
let notch = HOLD_NOTCH;    // master controller: +1..+4 power, 0 coast, -1..-4 brake, -5 EB
let debug = false;
let paused = false;
let last: number | null = null;
/**
 * On a screen of 120 pictures a second, where two are never further apart than this (ms) if all is well, the cab is drawn in
 * every other picture, and what else can wait is done in those between: all of it in one would take longer than such a screen waits.
 */
const QUICK_MS = 10;
const CAB_EVERY = 3;
let quickMs = -Infinity, cabAgo = CAB_EVERY;
let prevTrig = "—", trigFlashUntil = 0, nowMs = 0; // on-screen trigger flash (debug)
const bootMs = performance.now();                  // help-line fade timing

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
let finished = false, confirmRestart = false;
/** Runs already brought home, where the train has changed ends. */
let home: Scorecard[] = [];

// The confirm key is an EDGE, not a state: it is consumed by exactly one tick,
// so holding Enter cannot answer a prompt that has not been asked yet. Same for
// the horn, which the EB device counts as the Driver being present.
let confirmEdge = false, hornEdge = false;
let cardPaintedMs = 0;              // the card repaints on a timer, not per frame
let toasts: Toast[] = [];
let clockRoll: { fromS: number; toS: number; t0: number; durMs: number } | null = null;
let fade: { t0: number; durMs: number } | null = null;
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Worked out, and heard from where the picture is taken (ADR-0012). Unlocked on 1st keydown.
const soundOf = ({ sounds }: Leg) => createTrainSound(TRAIN, DRIVE.units, sounds, loadTrain);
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
  confirmRestart = false;
  confirmEdge = false;
  hornEdge = false;
  toasts = [];
  clockRoll = null;
  TimetableCard.hide();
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
  const heard = audio.started, muted = audio.muted;
  audio.stop();
  audio = soundOf(LEG);
  listener = createListener(LEG.sounds.rooms);
  if (muted) audio.toggleMute();
  if (heard) audio.start();
  outside?.dispose();
  outside = null;
  outsideLoad = null;
  leaveFilm();
  ahead = Windscreen.createWindscreen("world");
  putOnBlocks(readyS);
  if (to) TRAFFIC?.goOn(SERVICE.view().clockS, standing()); else beginTraffic();
  placeAt(pos);
  await openWorld();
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

function toast(text: string, tone?: Toast["tone"]) {
  toasts.push({ text, tone: tone || "ok", until: nowMs + 4200 });
  if (toasts.length > 8) toasts.shift();
}

// ── Outside view: the same drive, seen from the lineside. Built on first use ──
let outsideOn = false, outsideSinceMs = 0;
/** The view that was asked for, and the last that was named: a tunnel can show another. */
let view: ViewName = "driver", named: ViewName = "driver";
let outside: OutsideView | null = null;
let outsideLoad: Promise<OutsideView> | null = null;
let noCab: string | null = null;                   // why there is no Recording to go back to

async function loadOutside(make: Leg["outside"]): Promise<OutsideView> {
  const made = await make(canvas, pos);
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
  outside.onTrouble = (message) => toast(message, "bad");
  LEG.tellTime?.(outside, SERVICE.view().clockS, pos);
  if (outsideOn) goTo(view, true); else showView();
}

// ── The cab in 3D, where the Unit's skin models one. Until it has loaded, or if
//    it cannot, the cab is the footage with the flat skin over it. ───────────
let cab: CabView | null = null;

async function loadCab() {
  if (!TRAIN.hud?.cab) return;
  try {
    const [{ createCabView }, model] = await Promise.all([import("./cab-view.ts"), TRAIN.hud.cab(DRIVE.trip)]);
    cab = createCabView(canvas, model);
    canvas.before(cab.canvas);
    showView();
  } catch (err) {
    console.error("3D cab unavailable, keeping the flat HUD:", err);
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
  if (!other()) { toast(ahead.shows === "film" ? "No built world of this line yet" : noCab ? `No film: ${noCab}` : "No film shows this part of the way", "bad"); return; }
  ahead.ask();
  const { coming } = ahead;
  if (!coming) { Windscreen.tell("", Infinity); return; }
  try {
    if (coming === "world" && !built) await (building ??= buildWorld());
    if (coming === "film" && !film) await takeFilm(LEG.filmed!.open());
  } catch (err) {
    if (coming === "film") leaveFilm(); else building = null;
    if (ahead.coming !== coming) return;           // asked for no longer
    console.error(err);
    ahead.stay();
    Windscreen.tell(`There is no ${Windscreen.CALLED[coming]} to show: ${err instanceof Error ? err.message : err}`, nowMs + READ_MS);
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
    if (now === "over") Windscreen.tell("No film shows this part of the way. This is the built world.", nowMs + READ_MS);
    else {
      const first = !cautioned && now === (BUILT ? "film" : "world");
      cautioned ||= first;
      Windscreen.tell(`This is the ${Windscreen.CALLED[now]}. ${first ? Windscreen.CAUTION[now] : ""}`, nowMs + (first ? 2 * READ_MS : READ_MS / 2));
    }
  }
  const brings = other();
  Windscreen.offer(brings, ahead.coming !== null, () => void changeAhead());
  if (BUILT && brings && !brought) Windscreen.tell("From here there is a film of the line.", nowMs + READ_MS);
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
  DriveNotes.credit(DRIVE, outsideOn || (!BUILT && ahead.shows === "world"), performance.now());
}

const seated = () => cab?.eye ?? PLAIN_EYE;

/** The view that is on: the one that was asked for, or in a tunnel perhaps another. */
const viewOn = (): ViewName => (outsideOn && outside ? outside.shown.view : "driver");

/** Goes on to the next view of the train, or with -1 to the one before. */
async function changeView(way: 1 | -1, cut = false) {
  if (!TRAIN.model) { toast("No 3D model of this train yet", "bad"); return; }
  try {
    await (outsideLoad ??= loadOutside(LEG.outside));
    outside = await outsideLoad;                 // the built world may have been asked for in its place meanwhile
  } catch (err) {
    console.error(err);
    toast("Outside view unavailable", "bad");
    return;
  }
  const { works } = outside, now = viewOn(), left = viewAfter(now, way, () => true);
  const next = viewAfter(now, way, (v) => (v === "driver" ? !(noCab && ahead.shows === "film") : works(v, pos)));
  if (!outsideOn) outsideSinceMs = performance.now();
  goTo(next, cut, next === left ? "" : left === "driver" ? `No cab view: ${noCab}` : NO_ROOM);
}
const NO_ROOM = "In a tunnel there is no place above the train or beside it, and no light behind it.";

function goTo(next: ViewName, cut = false, why = "") {
  if (!outside) return;
  view = named = next;
  outside.go(next, pos, paused ? 0 : vel, seated(), cut);
  outsideOn = next !== "driver" || outside.shown.flying;
  ViewButton.name(next, why);
  showView();
}

// ── Input: single combined power/brake handle (P0–4 / coast / B0–4 / EB) ──
addEventListener("keydown", (e) => {
  audio.start(); // first user gesture unlocks Web Audio (browser autoplay policy)
  if (finished) return;                      // the debrief owns the keyboard
  if (e.key === "Escape") { location.href = DRIVE.back.href; return; } // abandon — records nothing
  if (waiting) return;
  const ebLocked = SERVICE.view().ebLock.active;
  // The release lockout holds the handle in EB for its full period — the one
  // input the Player does not get back on demand.
  if (e.key === "ArrowUp" && !ebLocked)   { notch = Math.min(4, notch + 1); e.preventDefault(); }
  if (e.key === "ArrowDown") { notch = Math.max(EB_NOTCH, notch - 1); e.preventDefault(); }
  if (e.key === " " && !ebLocked) { notch = 0; e.preventDefault(); }
  // The one key that answers everything the Service or the Unit asks (G3).
  // Enter, because Space is already coast — a Player reaching for the obvious
  // acknowledge key must not coast the train by accident.
  if (e.key === "Enter") { confirmEdge = true; e.preventDefault(); }
  // Restart wipes the run in progress, so it asks first; anything else cancels.
  if (e.key.toLowerCase() === "r") {
    if (confirmRestart) startService();
    else confirmRestart = true;
    return;
  }
  if (confirmRestart) confirmRestart = false;
  if (e.key.toLowerCase() === "h") { audio.horn(true); hornEdge = true; }
  if (e.key.toLowerCase() === "m") { audio.toggleMute(); }
  // The paper card, lifted into view and put away again (story 30). It takes no
  // focus, so the handle still answers while it is up.
  if (e.key.toLowerCase() === "t") TimetableCard.toggle(wholeCard(), SERVICE.view(), DRIVE.notes);
  if (e.key.toLowerCase() === "i") DriveNotes.toggle(DRIVE);
  if (e.key.toLowerCase() === "p") { paused = !paused; }   // freezes clock AND physics
  if (e.key.toLowerCase() === "d") { debug = !debug; }
  if (["c", "v"].includes(e.key.toLowerCase()) && !e.repeat && !e.metaKey && !e.ctrlKey) { void changeView(e.shiftKey ? -1 : 1); }
  if (e.key.toLowerCase() === "f" && !e.repeat && !e.metaKey && !e.ctrlKey) { void changeAhead(); }   // with those it is the browser's Find
  const seen = view3d();
  if (seen) {
    if (e.key === "ArrowLeft") { seen.turn(-1); e.preventDefault(); }
    if (e.key === "ArrowRight") { seen.turn(1); e.preventDefault(); }
    if (e.key === "+" || e.key === "=") seen.zoom(0.9);
    if (e.key === "-") seen.zoom(1 / 0.9);
  }
  // frame scrub while paused (for pinning switch crossings)
  if (paused && e.key === ".") { stepFrame(+1); e.preventDefault(); }
  if (paused && e.key === ",") { stepFrame(-1); e.preventDefault(); }
  if (paused && e.key === "]") { stepFrame(+10); e.preventDefault(); }
  if (paused && e.key === "[") { stepFrame(-10); e.preventDefault(); }
});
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

function hud(frameIdx: number) {
  // Cab instrument cluster: the TRAIN's hud skin if it provides one (ADR-0007,
  // src/hud-skins/<id>.ts), else the minimal text fallback — which is also what
  // the outside view gets, since a cab desk there would cover the train.
  if (!outsideOn && !cab && TRAIN.hud && TRAIN.hud.draw) {
    TRAIN.hud.draw(ctx, { kmh: vel * KMH, notch, atEnd: pos >= LEG.totalM });
  } else {
    // The 3D cab has its own speedometer, but its levers can be out of sight.
    if (outsideOn || !cab) {
      const kmh = Math.round(vel * KMH);
      ctx.font = "700 64px ui-monospace, Menlo, monospace";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(24, canvas.height - 104, 280, 80);
      ctx.fillStyle = "#fff";
      ctx.fillText(String(kmh).padStart(3, " "), 36, canvas.height - 40);
      ctx.font = "600 22px ui-monospace, Menlo, monospace";
      ctx.fillStyle = "#9fe";
      ctx.fillText("km/h", 210, canvas.height - 40);
    }

    const label = notch > 0 ? "POWER " + notch : notch <= EB_NOTCH ? "EMERGENCY" : notch < 0 ? "BRAKE " + -notch : "COAST";
    const col = notch > 0 ? "#7CFC9B" : notch < 0 ? "#FF8A7A" : "#FFD479";
    ctx.font = "700 28px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(canvas.width - 220, canvas.height - 72, 196, 48);
    ctx.fillStyle = col;
    ctx.fillText(label, canvas.width - 204, canvas.height - 38);
  }
  // Engine chrome: product view stays clean — the help line fades out after
  // ~10 s, audio status only shows when actionable, and the authoring aids
  // (frame counter, trigger flash) live behind the D debug toggle.
  ctx.font = "500 15px ui-monospace, Menlo, monospace";
  const helpAlpha = debug ? 1 : Math.max(0, Math.min(1, 1 - (nowMs - Math.max(bootMs, outsideSinceMs, shownMs) - 9000) / 1500));
  if (built) { ctx.shadowColor = "rgba(0,0,0,0.9)"; ctx.shadowBlur = 5; }
  if (helpAlpha > 0) {
    // White on a bright sky could not be read.
    if (outsideOn) { ctx.fillStyle = `rgba(8,10,12,${0.5 * helpAlpha})`; ctx.fillRect(0, 0, canvas.width, 40); }
    ctx.fillStyle = `rgba(255,255,255,${0.75 * helpAlpha})`;
    const help = view3d()
      ? `↑/↓ notch   space coast   ↵ confirm   H horn   T card   ${DRIVE.notes.length ? "I about this drive   " : ""}P pause   R restart   M mute   esc abandon   ·   ${TRAIN.model ? "C view   " : ""}${Windscreen.keyFor(other())}←/→ or drag look   +/− or scroll zoom`
      : `↑/↓ notch (↓ past B4 = EB)   space coast   ↵ confirm   T card   ${DRIVE.notes.length ? "I about this drive   " : ""}H horn   P pause   R restart   M mute   D debug   esc abandon`
        + (TRAIN.model ? "   C view" : "") + `   ${Windscreen.keyFor(other())}`;
    ctx.fillText(help, 16, 26);
  }
  // Restarting wipes the run, so it asks first.
  if (confirmRestart) {
    ctx.font = "700 22px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "rgba(255,210,90,0.96)";
    ctx.textAlign = "center";
    ctx.fillText("Restart the service? R again to confirm — any other key cancels.", canvas.width / 2, canvas.height / 2);
    ctx.textAlign = "left";
    ctx.font = "500 15px ui-monospace, Menlo, monospace";
  }
  if (!audio.started) {
    ctx.fillStyle = "rgba(159,255,238,0.9)";
    ctx.fillText("♪ press any key", 16, 48);
  } else if (audio.muted) {
    ctx.fillStyle = "rgba(255,138,122,0.9)";
    ctx.fillText("♪ muted (M)", 16, 48);
  }
  ctx.shadowColor = "transparent";
  if (debug && film) {
    // Live frame + source-time readout (pause over a switch and read off the frame).
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(`frame ${frameIdx}   ·   src t=${film.coord.frameToSrcT(frameIdx).toFixed(2)} s`, 16, 70);
  }
  if (paused) {
    ctx.fillStyle = "rgba(255,210,90,0.96)";
    ctx.fillText(debug ? "⏸ PAUSED    , / .  step ±1 frame    [ / ]  step ±10" : "⏸ PAUSED", 16, 92);
  }

  // Trigger flash (chime / switch / …) — authoring aid for pinning event
  // timestamps; debug only.
  if (debug && nowMs < trigFlashUntil) {
    ctx.font = "700 38px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "rgba(124,252,155,0.96)";
    ctx.textAlign = "center";
    ctx.fillText("⚙ " + prevTrig, canvas.width / 2, 76);
    ctx.textAlign = "left";
  }

  if (debug) {
    ctx.font = "500 16px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "rgba(255,255,0,0.9)";
    const a = audio.stats();
    const lines: string[] = [
      `train  ${TRAIN.name}`,
      ...(film ? [`frame  ${frameIdx} / ${film.frames - 1}`] : []),
      `pos    ${pos.toFixed(1)} / ${LEG.totalM.toFixed(1)} m`,
      `you    ${(vel * KMH).toFixed(1)} km/h`,
      ...(film ? [`driver ${Math.round(film.coord.speedAt(film.coord.frameToSrcT(frameIdx)) * KMH)} km/h @ this frame`] : []),
      `audio  ${a.state}${a.state === "running"
        ? `  pull ${Number(a.pull).toFixed(2)}  revs ${Math.round(Number(a.revs))}  ${Number(a.bar).toFixed(1)} bar  others ${a.others}  trig ${a.trig}`
        : ""}`,
    ];
    const v = SERVICE.view();
    lines.push(
        `svc    ${v.phase}  ${v.clock}  score ${v.score}`,
        `next   ${v.nextStop ? `${v.nextStop.name} ${v.nextStop.distanceM.toFixed(1)} m` : v.station}`,
        `limit  ${v.limit ? `${v.limit.kmh} km/h${v.limit.over ? " OVER" : v.limit.warn ? " warn" : ""}` : "unsourced"}  ahead ${v.limitAhead ? `${v.limitAhead.kmh} in ${v.limitAhead.distanceM.toFixed(0)} m ${v.limitAhead.brake ?? ""}` : "—"}`,
        `ride   jerk ${v.driving.jerk}  notch ${v.driving.notch}  jolt ${v.driving.jolt}`,
        `ask    ${v.confirm ? `${v.confirm.kind} ${v.confirm.remainS.toFixed(1)}s` : "—"}`
        + `  device ${TRAIN.safety
          ? `${TRAIN.safety.device} ${TRAIN.safety.cadenceM != null
            ? `${TRAIN.safety.cadenceM}m` : `${TRAIN.safety.cadenceS}s`}/${TRAIN.safety.alertS}s`
          : "none"}`,
    );
    // Drop below the Service clock panel so the two never overlap.
    const dbgY = 260;
    lines.forEach((s, i) => ctx.fillText(s, canvas.width - 340, dbgY + i * 22));
  }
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
      if (!REDUCED_MOTION) {
        clockRoll = { fromS: SERVICE.view().clockS - c.jumpS, toS: SERVICE.view().clockS, t0: nowMs, durMs: c.fadeS * 1000 };
        fade = { t0: nowMs, durMs: c.fadeS * 1000 };
      }
    }
  }

  for (const e of events) {
    if (e.type === "doors") audio.serviceSound(e.open ? "doors_open" : "doors_close");
    else if (e.type === "chime") audio.chime();
    else if (e.type === "eb") audio.serviceSound("eb");
    else if (e.type === "limit-brake") audio.serviceSound("limit_brake");
    // The device has a buzzer; the Service's own ritual calls are asked for quietly, on
    // screen only. A confirm answered needs no sound at all — the prompt
    // clearing IS the feedback.
    else if (e.type === "confirm-due" && e.kind === "device") audio.serviceSound("device");
    else if (e.type === "confirm" && !e.ok) {
      // Named, because "Missed confirmation" alone does not say WHICH — and the
      // generic penalty toast below stands down for exactly this reason.
      toast(`${e.label} — not answered −${SERVICE.rules.penMissedConfirm}`, "bad");
    } else if (e.type === "stop") {
      const cm = Math.round(Math.abs(e.errorM) * 100);
      const err = `${e.errorM >= 0 ? "+" : "−"}${cm} cm`;
      toast(e.score == null ? `${e.station} — ${err}` : `${e.station} — ${err} · ${Math.round(e.score)} pts`);
    } else if (e.type === "departure" && e.deltaS != null) {
      toast(`Departed ${e.station} ${e.deltaS > 0 ? "+" : ""}${e.deltaS}s${e.keptS ? `, ${e.keptS}s of it kept by a signal` : ""}`, e.early ? "bad" : "ok");
    } else if (e.type === "overrun") {
      toast(`Overrun at ${e.station} — placed at the stop`, "bad");
    } else if (e.type === "signal-passed") {
      toast(`Passed ${e.name ? `signal ${e.name}` : "a signal"} at danger −${SERVICE.rules.penSignal} — put back before it`, "bad");
    } else if (e.type === "penalty" && !["overrun", "missed-confirm", "signal-at-danger"].includes(e.reason)) {
      toast(`${PENALTY_LABELS[e.reason] || e.reason} −${e.points}`, "bad");
    } else if (e.type === "finished") {
      home.push(e.scorecard);
      if (legAt < DRIVE.legs.length - 1) { void changeEnds(legAt + 1, SERVICE.view().clockS); return; }
      finished = true;
      ServiceResults.show(joinScorecards(home), { onAgain: startService, back: DRIVE.back, notes: DRIVE.notes, credits: DRIVE.credits() });
    }
  }

  const v = SERVICE.view();
  // The system holds the handle in EB for the release lockout.
  if (v.ebLock.active) notch = EB_NOTCH;
  // One tone close under a sourced limit, and another over it, for as long as it is.
  if (v.limit?.over) audio.serviceSound("limit_over");
  else if (v.limit?.warn) audio.serviceSound("limit_warn");
}

function tick(dt: number) {
  ({ pos, vel } = step(PHYS, { pos, vel }, { dt, notch, gradient: proto?.gradient(pos) ?? LEG.gradient(pos), totalM: LEG.totalM }));
  serviceTick(dt);
}

if (TRAIN.model) ViewButton.offer(() => { if (!waiting && !finished) void changeView(1); });

let shownMs = 0, toldMs = 0;
function frame(now: number) {
  if (last == null) last = now;
  if (now - last < QUICK_MS) quickMs = now;
  const dt = Math.min(0.05, (now - last) / 1000), quick = now - quickMs < 1000;
  last = now;
  nowMs = now;
  // The built world is made ahead of the train. Should it ever fall behind, clock and train wait for it.
  const there = ahead.shows === "film" || (outside?.readyAt(pos) ?? false);
  if (waiting && there && outside) { waiting = false; say(null); shownMs = now; if (BUILT) DriveNotes.open(DRIVE, now); }
  const live = !paused && !finished && !waiting && there;
  if (live) {
    if (hands) drivenByHands(dt); else tick(dt);
  }
  const idx = film ? film.frameAt(pos) : 0;
  if (live) {
    const astat = audio.stats();             // flash on screen whenever a trigger fires
    // stats() is a debug bag of mixed types; the trigger label is the one field
    // the engine reads back out of it.
    const trig = String(astat.trig ?? "");
    if (trig && trig !== prevTrig) { prevTrig = trig; trigFlashUntil = now + 1800; }
  }
  listener.tell(audio, { posM: pos, velMs: vel, notch, live }, { outside, outsideOn: outsideOn && !outside?.shown.aboard, eye: seated() });
  if (sourceReady) film?.source.ensure(idx);  // keeps decoding, so the cab is there to cut back to
  lookAhead();
  const world = ahead.shows === "world", due = now - toldMs > 500;
  outside?.pass(live ? dt : 0);
  outside?.doors(SERVICE.view().doorsOpen);
  if (outside && due) { toldMs = now; LEG.tellTime?.(outside, SERVICE.view().clockS, pos); }
  if (outsideOn && outside) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    outside.render(pos, paused ? 0 : vel, seated(), dt);
    const { shown } = outside;
    if (cab) {
      if (shown.cab) drawCab(cab, film?.source.get(idx) ?? null, world, dt, false);
      Object.assign(cab.canvas.style, { display: shown.cab ? "block" : "none", opacity: String(shown.cab) });
    }
    if (viewOn() !== named) ViewButton.name(named = viewOn(), named === view ? "" : NO_ROOM);
    if (shown.view === "driver" && !shown.flying) { outsideOn = false; showView(); }
  } else {
    const fr = film?.source.get(idx) ?? null;
    if (cab) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      cabAgo = drawCab(cab, fr, world, dt, quick && cabAgo < CAB_EVERY) ? 1 : cabAgo + 1;
    } else if (world || proto?.world()) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    } else if (fr) {
      drawCover(fr);
    }
    // Behind the film the built world goes along, and is drawn now and then, so that what is new in it is on the graphics card.
    if (world || (built && due)) outside?.renderFrom(pos, paused ? 0 : vel, seated(), quick && cabAgo === 1);
    else if (built) outside?.follow(pos, vel);
    proto?.render(pos, paused ? 0 : vel);
  }
  serviceHud();
  hud(idx);
  // The card is paper, but the times on it are live: it fills in as the run is
  // worked. Only while it is actually up, and only twice a second — building a
  // scorecard means walking every station, and rewriting the card's markup at
  // frame rate would also throw away the scroll position of a 17-stop table on
  // every frame.
  if (live && TimetableCard.shown() && now - cardPaintedMs > 500) {
    cardPaintedMs = now;
    TimetableCard.update(wholeCard(), SERVICE.view(), DRIVE.notes);
  }
  DriveNotes.tick(DRIVE, now);
  Windscreen.tick(now);
  ViewButton.tick(now);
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
  }, dt, rests);
}

// The gameplay chrome, drawn under the cab HUD skin so the instruments stay on
// top. Nothing here mutates the runner.
function serviceHud() {
  if (finished || waiting) return;
  const v = SERVICE.view();
  let shown: ServiceView = v;
  if (clockRoll) {
    const f = Math.min(1, (nowMs - clockRoll.t0) / clockRoll.durMs);
    if (f >= 1) clockRoll = null;
    else shown = Object.assign({}, v, {
      clock: formatClock(clockRoll.fromS + (clockRoll.toS - clockRoll.fromS) * f),
    });
  }
  let dip: CompressFade | null = null;
  if (fade) {
    const f = (nowMs - fade.t0) / fade.durMs;
    if (f >= 1) fade = null;
    else dip = { alpha: 0.75 * Math.sin(Math.PI * f) };   // in and back out
  }
  ServiceHud.draw(ctx, shown, { toasts, nowMs, fade: dip, bright: built, signal: TRAFFIC?.signal, wait: TRAFFIC?.wait(nowMs, v) });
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
      if (!SERVICE.view().ebLock.active) notch = did.notch;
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
    await source.init((msg: string) => { status.textContent = msg; });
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
      if (!outsideOn) { say("ERROR: " + why); return; }
      noCab = why;
      nowMs = performance.now();             // no frame has set it yet, and toasts expire by it
      toast(why, "bad");
    }
  }
  say(null);
  requestAnimationFrame(frame);
}

if (FILM) void openFilm(FILM);
else {
  say("Laying the track…");
  try {
    await Promise.all([openWorld(), cabLoad]);
    showView();
    requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    (await import("./timetabled-drive.ts")).refuse(status, "This train cannot be driven", err instanceof Error ? err.message : String(err), DRIVE.back.href);
  }
}
