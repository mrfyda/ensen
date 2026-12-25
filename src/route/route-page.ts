// ─────────────────────────────────────────────────────────────────────────
//  ROUTE PAGE — the host for route.html?route=<id>: boot, the rAF loop, input,
//  and the canvas. Formerly `sim.ts`, renamed with the src/ split
//  because the SIMULATION is not here: the DOM-free half lives in src/engine/
//  (engine-coordinate.ts, service-runner.ts) and is what the test suite drives.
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

import { createEngineCoordinate } from "../engine/engine-coordinate.ts";
import { VideoSource } from "../media/webcodec-source.ts";
import { createAudioEngine } from "../media/audio.ts";
import { loadRoutePackage, loadRouteTrack, routeDir } from "../content/route-package.ts";
import { loadTrain } from "../content/trains.ts";
import { createServiceRunner, PENALTY_LABELS, formatClock } from "../engine/service-runner.ts";
import * as ServiceHud from "./service-hud.ts";
import * as ServiceResults from "./service-results.ts";
import * as TimetableCard from "./timetable-card.ts";

import type { ServiceRunner, ServiceView } from "../engine/service-runner.ts";
import type { Toast, CompressFade } from "./service-hud.ts";
import type { CabView } from "./cab-view.ts";
import type { OutsideView } from "./outside-view.ts";
import type { WindscreenPrototype } from "./windscreen-prototype.ts";
import type { View3D } from "./view-3d.ts";

const KMH = 3.6; // m/s → km/h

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
const PKG = await loadRoutePackage(params.get("route"));
const cfg = PKG.cfg;

// ── Train: AUTHENTIC pairing (product call, 2026-07-19) — the Route declares
//    its real unit (route.yaml `unit`) and that is what you drive. ?train=<id>
//    remains as a dev/debug override only. ─────────────────────────────────
const TRAIN_ID = params.get("train") || cfg.unit;
const TRAIN = await loadTrain(TRAIN_ID);
const PHYS = TRAIN.physics;

// ── Telemetry → the engine coordinate (engine-coordinate.ts) ──────────────
// Cumulative real-driver distance at each source frame, plus the frame⇄time
// and distance⇄frame mappings. Pure and shared with the test suite, so the
// suite drives the same arithmetic the engine does.
const COORD = createEngineCoordinate(cfg);
const speedAt = COORD.speedAt;

// ── State ─────────────────────────────────────────────────────────────────
const TOTAL = COORD.totalM;
let pos = 0;      // m along route
let vel = 0;      // m/s
let notch = 0;    // master controller: +1..+4 power, 0 coast, -1..-4 brake, -5 EB
let debug = false;
let paused = false;
let last: number | null = null;
let prevTrig = "—", trigFlashUntil = 0, nowMs = 0; // on-screen trigger flash (debug)
const bootMs = performance.now();                  // help-line fade timing

// Scrub one or more source frames while paused (for pinning switch crossings).
function stepFrame(d: number) {
  pos = COORD.distAtFrame(COORD.frameAtPos(pos) + d);
  vel = 0;
}

const source = new VideoSource({ url: cfg.video, frameCount: cfg.frameCount });

// ── Service layer (ensen#1): driving a Route IS running its scheduled
//    Service. The Route package's meta.json carries the stop table, the
//    wall-clock anchor and the sourced limits map; `service-runner.ts` turns
//    them into the always-on scored run. A Route without meta.json (the POC
//    segment in config.js) still drives — engine-only, no Service. ───────────
const EB_NOTCH = -5;                       // one position below full service brake
const META = PKG.meta;
const SERVICE_ACTIVE = true;               // every Route package carries a Service
let SERVICE: ServiceRunner | null = null;
let finished = false, confirmRestart = false;

// Where the Player books on (story 31) — a station NAME, so the URL says what
// it means and survives the stop table's untimed rows being filtered out. The
// runner validates it and throws, listing the bookable stations, rather than
// silently handing back the full 54-minute run.
const START_AT = params.get("from") ?? undefined;
// …and where it is brought to a stand. Absent → its own terminus.
const END_AT = params.get("to") ?? undefined;

// The confirm key is an EDGE, not a state: it is consumed by exactly one tick,
// so holding Enter cannot answer a prompt that has not been asked yet. Same for
// the horn, which the EB device counts as the Driver being present.
let confirmEdge = false, hornEdge = false;
let cardPaintedMs = 0;              // the card repaints on a timer, not per frame
let toasts: Toast[] = [];
let clockRoll: { fromS: number; toS: number; t0: number; durMs: number } | null = null;
let fade: { t0: number; durMs: number } | null = null;
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Synthesized cab + environment audio (ADR-0005). Unlocked on 1st keydown.
// With a Service running, the dwell ritual owns the departure chime, so the
// Route's authored departure_chime triggers stand down — otherwise the platform
// would chime twice, once for the Driver's schedule and once for the Player's.
const audioRoute = SERVICE_ACTIVE
  ? Object.assign({}, cfg, {
      environment: Object.assign({}, cfg.environment, {
        triggers: (cfg.environment?.triggers || []).filter((t) => t.kind !== "departure_chime"),
      }),
    })
  : cfg;
const audio = createAudioEngine(TRAIN, audioRoute);

// Engine coordinate ← source time (engine-coordinate.ts). The stop markers come
// from the Recording's own measured arr/dep offsets, so a marker sits exactly
// where the Driver stood — the marker and the Player share this coordinate,
// which is what makes the centimetre scoring internally exact whatever
// Telemetry's geographic error.
const posAtSourceT = COORD.posAtSourceT;

// Put a fresh Service on the blocks. `rewind` is false at boot — the frame
// source is still initialising there and has no decoder to seek yet; it opens
// on frame 0 anyway. A restart does need the discrete seek back to the origin.
function startService({ rewind = true } = {}) {
  finished = false;
  confirmRestart = false;
  confirmEdge = false;
  hornEdge = false;
  toasts = [];
  clockRoll = null;
  TimetableCard.hide();
  pos = 0; vel = 0; notch = 0;
  if (!META) {
    if (rewind) { source.seek(0); audio.rearmFrom(0); }
    return;
  }
  SERVICE = createServiceRunner({
    stations: META.stations,
    anchor: META.anchor,
    limits: META.limits,
    service: META.service,
    totalM: TOTAL,
    unitMaxKmh: PHYS.maxSpeed,
    // The Unit's REAL safety equipment, from its own profile (story 29) — the
    // engine models what the unit carries and nothing where a profile declares
    // none, rather than inventing a nag of its own.
    safety: TRAIN.safety,
    startAt: START_AT,
    endAt: END_AT,
    posAtSourceT,
  });
  // A part-way start is a real position, so the world has to be moved to it —
  // and through the same discrete seek an overrun uses, never a bypass of it.
  pos = SERVICE.startPosM;
  if (rewind || pos > 0) placeAt(pos);
}

// Put the world where `pos` already is. At BOOT there is no decoder to seek yet
// (source.seek throws before init configures one) and the stream opens on frame
// 0 — so a boot-time part-way start defers its seek to the init handler below,
// which is the only place that knows the decoder exists.
let sourceReady = false;
function placeAt(posM: number) {
  const idx = COORD.frameAtPos(posM);
  if (sourceReady) source.seek(idx);
  audio.rearmFrom(posM > 0 ? COORD.frameToSrcT(idx) : 0);
}

function toast(text: string, tone?: Toast["tone"]) {
  toasts.push({ text, tone: tone || "ok", until: nowMs + 4200 });
  if (toasts.length > 8) toasts.shift();
}

// ── Outside view: the same drive, seen from the lineside. Built on first use ──
let outsideOn = false, outsideSinceMs = 0;
let outside: OutsideView | null = null;
let outsideLoad: Promise<OutsideView> | null = null;
let noCab: string | null = null;                   // why there is no Recording to go back to
let mapCredit = "";                                // the map licence asks for it wherever the map is seen

async function loadOutside(): Promise<OutsideView> {
  if (!TRAIN.model || !TRAIN.spec.gaugeMm) throw new Error(`${TRAIN.name} has no outside view`);
  const [{ createOutsideView }, { straightTrack }, model, track] = await Promise.all([
    import("./outside-view.ts"), import("./alignment.ts"), TRAIN.model(), loadRouteTrack(PKG.id),
  ]);
  mapCredit = track ? `${track.source.data} · ${track.source.heights}` : "";
  const view = createOutsideView({
    surface: canvas,
    model,
    coupledUnits: cfg.coupledUnits ?? 1,
    gaugeM: TRAIN.spec.gaugeMm / 1000,
    sleeperSpacingM: cfg.sleeperSpacingM,
    track: track ?? straightTrack(TOTAL),
  });
  canvas.before(view.canvas);
  return view;
}

// ── The cab in 3D, where the Unit's skin models one. Until it has loaded, or if
//    it cannot, the cab is the footage with the flat skin over it. ───────────
let cab: CabView | null = null;
const footageFree = import.meta.env.DEV && params.has("variant");       // PROTOTYPE - wipe me

async function loadCab() {
  if (!TRAIN.hud?.cab) return;
  try {
    const [{ createCabView }, model] = await Promise.all([import("./cab-view.ts"), TRAIN.hud.cab()]);
    cab = createCabView(canvas, model);
    canvas.before(cab.canvas);
    showView();
  } catch (err) {
    console.error("3D cab unavailable, keeping the flat HUD:", err);
  }
}

const view3d = (): View3D | null => (outsideOn ? outside : cab);

let proto: WindscreenPrototype | null = null;

function showView() {
  cab?.setActive(!outsideOn);
  outside?.setActive(outsideOn);
  proto?.show(!outsideOn);
  canvas.classList.toggle("over-3d", view3d() !== null);
}

async function toggleOutside() {
  if (!TRAIN.model) return;
  if (outsideOn && noCab) { toast(`No cab view: ${noCab}`, "bad"); return; }
  try {
    outside = await (outsideLoad ??= loadOutside());
  } catch (err) {
    console.error(err);
    toast("Outside view unavailable", "bad");
    return;
  }
  outsideOn = !outsideOn;
  outsideSinceMs = performance.now();
  showView();
}

// ── Input: single combined power/brake handle (P0–4 / coast / B0–4 / EB) ──
addEventListener("keydown", (e) => {
  audio.start(); // first user gesture unlocks Web Audio (browser autoplay policy)
  if (finished) return;                      // the debrief owns the keyboard
  const ebLocked = !!SERVICE?.view().ebLock.active;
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
    if (!SERVICE_ACTIVE) { startService(); return; }
    if (confirmRestart) startService();
    else confirmRestart = true;
    return;
  }
  if (confirmRestart) confirmRestart = false;
  if (e.key.toLowerCase() === "h") { audio.horn(true); hornEdge = true; }
  if (e.key.toLowerCase() === "m") { audio.toggleMute(); }
  // The paper card, lifted into view and put away again (story 30). It takes no
  // focus, so the handle still answers while it is up.
  if (e.key.toLowerCase() === "t" && SERVICE) {
    TimetableCard.toggle(SERVICE.scorecard(), SERVICE.view());
  }
  if (e.key.toLowerCase() === "p") { paused = !paused; }   // freezes clock AND physics
  if (e.key.toLowerCase() === "d") { debug = !debug; }
  if (e.key.toLowerCase() === "v" && !e.repeat) { void toggleOutside(); }
  const view = view3d();
  if (view) {
    if (e.key.toLowerCase() === "c" && !e.repeat) view.nextShot();
    if (e.key === "ArrowLeft") { view.turn(-1); e.preventDefault(); }
    if (e.key === "ArrowRight") { view.turn(1); e.preventDefault(); }
    if (e.key === "+" || e.key === "=") view.zoom(0.9);
    if (e.key === "-") view.zoom(1 / 0.9);
  }
  if (e.key === "Escape") { location.href = "index.html#routes"; } // abandon — records nothing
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

// ── Physics: minimum-viable inertial point-mass in distance-space ─────────
// Real tractive-effort taper: pull falls off with speed (PHYS.teCurve, kN @ km/h),
// normalized to the starting TE → 1.0 at rest. Constant 1.0 if no curve given.
function teFactor(kmh: number) {
  const c = PHYS.teCurve;
  if (!c || !c.length) return 1;
  if (kmh <= c[0].kmh) return 1;
  for (let i = 1; i < c.length; i++) {
    if (kmh <= c[i].kmh) {
      const a = c[i - 1], b = c[i], f = (kmh - a.kmh) / (b.kmh - a.kmh);
      return (a.kN + f * (b.kN - a.kN)) / c[0].kN;
    }
  }
  return c[c.length - 1].kN / c[0].kN;
}

// EB deceleration comes from the Train profile (derived and flagged there, like
// the rest of the profile physics) — one position below full service brake. The
// engine invents no number of its own (ADR-0007): a profile without one falls
// back to full service brake and says so.
if (PHYS.ebBrake == null) {
  console.warn(`[train] ${TRAIN_ID} declares no ebBrake — falling back to full service brake.`
    + " Derive one in trains/<id>/profile.yaml.");
}
const EB_BRAKE = PHYS.ebBrake ?? PHYS.maxBrake;

function step(dt: number) {
  let a = 0;
  if (notch > 0) a += (notch / 4) * PHYS.maxAccel * teFactor(vel * KMH); // pull tapers w/ speed
  else if (notch <= EB_NOTCH) a -= EB_BRAKE;        // emergency
  else if (notch < 0) a += (notch / 4) * PHYS.maxBrake;  // notch<0 → decel
  if (vel > 0)   a -= PHYS.rolling;
  a -= proto?.gradientPull(pos) ?? 0;
  vel += a * dt;
  if (vel < 0) vel = 0;                             // forward-only (ADR-0003)
  const vmax = (PHYS.maxSpeed || Infinity) / KMH;
  if (vel > vmax) vel = vmax;                       // unit service ceiling
  pos += vel * dt;
  if (pos >= TOTAL) { pos = TOTAL; vel = 0; }       // end of route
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
    TRAIN.hud.draw(ctx, { kmh: vel * KMH, notch, atEnd: pos >= TOTAL });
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
  if (outsideOn && mapCredit) {
    ctx.font = "500 15px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.textAlign = "center";
    ctx.fillText(`track plan ${mapCredit}`, canvas.width / 2, canvas.height - 30);
    ctx.textAlign = "left";
  }

  // Engine chrome: product view stays clean — the help line fades out after
  // ~10 s, audio status only shows when actionable, and the authoring aids
  // (frame counter, trigger flash) live behind the D debug toggle.
  ctx.font = "500 15px ui-monospace, Menlo, monospace";
  const helpAlpha = debug ? 1 : Math.max(0, Math.min(1, 1 - (nowMs - Math.max(bootMs, outsideSinceMs) - 9000) / 1500));
  if (helpAlpha > 0) {
    ctx.fillStyle = `rgba(255,255,255,${0.75 * helpAlpha})`;
    const help = view3d()
      ? `↑/↓ notch   space coast   ↵ confirm   H horn   T card   P pause   R restart   M mute   esc abandon   ·   V ${outsideOn ? "cab" : "outside"}   C camera   ←/→ or drag look   +/− or scroll zoom`
      : SERVICE_ACTIVE
      ? "↑/↓ notch (↓ past B4 = EB)   space coast   ↵ confirm   T card   H horn   P pause   R restart   M mute   D debug   esc abandon"
        + (TRAIN.model ? "   V outside view" : "")
      : "↑/↓ notch   space coast   H horn   P pause   R reset   M mute   D debug   esc menu";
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
  if (debug) {
    // Live frame + source-time readout (pause over a switch and read off the frame).
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(`frame ${frameIdx}   ·   src t=${COORD.frameToSrcT(frameIdx).toFixed(2)} s`, 16, 70);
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

  // Engine-only fallback (no Service): the run has nowhere else to end.
  if (pos >= TOTAL && !SERVICE) {
    ctx.font = "700 40px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "#fff";
    ctx.fillText("— END OF ROUTE (R to reset) —", 16, 64);
  }

  if (debug) {
    ctx.font = "500 16px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "rgba(255,255,0,0.9)";
    const realKmh = Math.round(speedAt(COORD.frameToSrcT(frameIdx)) * KMH);
    const a = audio.stats();
    const lines: string[] = [
      `train  ${TRAIN.name}`,
      `frame  ${frameIdx} / ${cfg.frameCount - 1}`,
      `pos    ${pos.toFixed(1)} / ${TOTAL.toFixed(1)} m`,
      `you    ${(vel * KMH).toFixed(1)} km/h`,
      `driver ${realKmh} km/h @ this frame`,
      `audio  ${a.state}${a.state === "running"
        ? `  whine ${a.whineHz}Hz/${a.whineG}  wind ${a.windG}  amb ${a.ambG}  horn ${a.horn}  trig ${a.trig}`
        : ""}`,
    ];
    if (SERVICE) {
      const v = SERVICE.view();
      lines.push(
        `svc    ${v.phase}  ${v.clock}  score ${v.score}`,
        `next   ${v.nextStop ? `${v.nextStop.name} ${v.nextStop.distanceM.toFixed(1)} m` : v.station}`,
        `limit  ${v.limit ? `${v.limit.kmh} km/h${v.limit.over ? " OVER" : v.limit.warn ? " warn" : ""}` : "unsourced"}`,
        `ride   jerk ${v.driving.jerk}  notch ${v.driving.notch}  jolt ${v.driving.jolt}`,
        `ask    ${v.confirm ? `${v.confirm.kind} ${v.confirm.remainS.toFixed(1)}s` : "—"}`
        + `  device ${TRAIN.safety
          ? `${TRAIN.safety.device} ${TRAIN.safety.cadenceM != null
            ? `${TRAIN.safety.cadenceM}m` : `${TRAIN.safety.cadenceS}s`}/${TRAIN.safety.alertS}s`
          : "none"}`,
      );
    }
    // Drop below the Service clock panel so the two never overlap.
    const dbgY = SERVICE ? 260 : 28;
    lines.forEach((s, i) => ctx.fillText(s, canvas.width - 340, dbgY + i * 22));
  }
}

// ── The Service tick ─────────────────────────────────────────────────────
// The runner is pure: it gets the Player's world and hands back objectives,
// scoring events and its two engine commands. Everything with a side effect —
// the discrete seek, the clock roll, the audio, the debrief — happens
// here, so the runner stays testable and the engine stays generic.
function serviceTick(dt: number) {
  if (!SERVICE) return;
  const { events, commands } = SERVICE.tick({
    dt, pos, vel, notch,
    confirm: confirmEdge,
    horn: hornEdge,
  });
  // Consumed by exactly one tick, whatever it did or did not answer.
  confirmEdge = false;
  hornEdge = false;

  for (const c of commands) {
    if (c.cmd === "seek") {
      // Placed AT the stop position: a cut, never a reverse (ADR-0001/0003).
      pos = c.posM; vel = 0; notch = 0;
      placeAt(pos);
    } else if (c.cmd === "compress") {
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
    else if (e.type === "overspeed" && e.over) audio.serviceSound("limit_over");
    // The device's own alert is a buzzer in the real cab, so it gets the cab's
    // alert sound; the Service's own ritual calls are asked for quietly, on
    // screen only. A confirm answered needs no sound at all — the prompt
    // clearing IS the feedback.
    else if (e.type === "confirm-due" && e.kind === "device") audio.serviceSound("limit_warn");
    else if (e.type === "confirm" && !e.ok) {
      // Named, because "Missed confirmation" alone does not say WHICH — and the
      // generic penalty toast below stands down for exactly this reason.
      toast(`${e.label} — not answered −${SERVICE.rules.penMissedConfirm}`, "bad");
    } else if (e.type === "stop") {
      const cm = Math.round(Math.abs(e.errorM) * 100);
      const err = `${e.errorM >= 0 ? "+" : "−"}${cm} cm`;
      toast(e.score == null ? `${e.station} — ${err}` : `${e.station} — ${err} · ${Math.round(e.score)} pts`);
    } else if (e.type === "departure" && e.deltaS != null) {
      toast(`Departed ${e.station} ${e.deltaS > 0 ? "+" : ""}${e.deltaS}s`, e.early ? "bad" : "ok");
    } else if (e.type === "overrun") {
      toast(`Overrun at ${e.station} — placed at the stop`, "bad");
    } else if (e.type === "penalty" && e.reason !== "overrun" && e.reason !== "missed-confirm") {
      toast(`${PENALTY_LABELS[e.reason] || e.reason} −${e.points}`, "bad");
    } else if (e.type === "finished") {
      finished = true;
      ServiceResults.show(e.scorecard, { onAgain: startService });
    }
  }

  const v = SERVICE.view();
  // The system holds the handle in EB for the release lockout.
  if (v.ebLock.active) notch = EB_NOTCH;
  // Warning tone on the approach to a sourced limit.
  if (v.limit && v.limit.warn) audio.serviceSound("limit_warn");
}

function frame(now: number) {
  if (last == null) last = now;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  nowMs = now;
  const live = !paused && !finished;
  if (live) { step(dt); serviceTick(dt); }
  const idx = COORD.frameAtPos(pos);
  if (live) {
    audio.update(vel, notch, COORD.frameToSrcT(idx)); // srcTime drives position-linked env audio
    const astat = audio.stats();             // flash on screen whenever a trigger fires
    // stats() is a debug bag of mixed types; the trigger label is the one field
    // the engine reads back out of it.
    const trig = String(astat.trig ?? "");
    if (trig && trig !== prevTrig) { prevTrig = trig; trigFlashUntil = now + 1800; }
  }
  if (sourceReady) source.ensure(idx);       // keeps decoding, so the cab is there to cut back to
  if (outsideOn && outside) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    outside.render(pos, paused ? 0 : vel, dt);
  } else if (cab) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    cab.render(source.get(idx), {
      kmh: vel * KMH, notch, atEnd: pos >= TOTAL,
      vigilance: SERVICE?.view().confirm?.kind === "device",
      doorsOpen: SERVICE?.view().doorsOpen ?? false,
    }, dt);
    proto?.render(pos, paused ? 0 : vel);
  } else {
    const fr = source.get(idx);
    if (fr) drawCover(fr);
  }
  serviceHud();
  hud(idx);
  // The card is paper, but the times on it are live: it fills in as the run is
  // worked. Only while it is actually up, and only twice a second — building a
  // scorecard means walking every station, and rewriting the card's markup at
  // frame rate would also throw away the scroll position of a 17-stop table on
  // every frame.
  if (SERVICE && live && TimetableCard.shown() && now - cardPaintedMs > 500) {
    cardPaintedMs = now;
    TimetableCard.update(SERVICE.scorecard(), SERVICE.view());
  }
  requestAnimationFrame(frame);
}

// The gameplay chrome, drawn under the cab HUD skin so the instruments stay on
// top. Nothing here mutates the runner.
function serviceHud() {
  if (!SERVICE || finished) return;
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
  ServiceHud.draw(ctx, shown, { toasts, nowMs, fade: dip });
}

// ── Boot ────────────────────────────────────────────────────────────────
// The Route package's meta.json carries the Service — stop table, wall-clock
// anchor, sourced limits (ADR-0004/ADR-0009) — and arrived with the package, so
// there is nothing left to fetch. It is put on the blocks without a rewind: the
// frame source is still initialising and has no decoder to seek yet.
document.title = `${META.service.name} — ${META.service.from} → ${META.service.to} · 沿線 ENSEN`;
startService({ rewind: false });

// ── Dev-only inspection handle ───────────────────────────────────────────
// ES module scope is not reachable from the console, unlike the classic scripts
// this replaced — and the frame-exact spot checks (D5, tools/spot_check.py) work
// by driving the engine to a given frame and reading back what it DECODED, which
// is the one thing no headless test can do. Vite strips this from a production
// build, so it cannot become a back door into a shipped engine.
if (import.meta.env.DEV) {
  (window as unknown as { __ensen: unknown }).__ensen = {
    COORD, TRAIN, source, meta: META,
    srcW, srcH,
    get pos() { return pos; },
    get vel() { return vel; },
    get frameIdx() { return COORD.frameAtPos(pos); },
    get service() { return SERVICE; },
    // Teleport by the engine's OWN discrete-seek path (ADR-0003) — a cut, never
    // a reverse — so what gets verified is the real seek, not a bypass of it.
    seekTo(posM: number) {
      pos = posM; vel = 0; notch = 0; paused = true;
      const idx = COORD.frameAtPos(pos);
      if (sourceReady) source.seek(idx);
      return idx;
    },
    async awaitFrame(idx: number, tries = 900) {
      for (let i = 0; i < tries && !source.decoded.has(idx); i++) {
        source.ensure(idx);
        await new Promise((r) => requestAnimationFrame(r));
      }
      return source.decoded.has(idx);
    },
  };
}

const cabLoad = loadCab();     // alongside the Recording, so both tend to be ready together
// PROTOTYPE - wipe me: route.html?route=campolide-alverca&variant=built, or a line with no Recording at all
async function loadProto(recording: boolean) {
  const [m, view] = await Promise.all([import("./windscreen-prototype.ts"), outsideLoad ??= loadOutside(), cabLoad]);
  outside = view;
  if (cab) proto = await m.createWindscreenPrototype({ dir: routeDir(PKG.id), recording, cab, outside });
  showView();
}
source.init((msg: string) => { status.textContent = msg; })
  .then(() => {
    sourceReady = true;
    if (footageFree) void loadProto(true);
    // A Service taken up part-way was placed before there was a decoder to
    // place it with; now there is one.
    if (pos > 0) source.seek(COORD.frameAtPos(pos));
    status.style.display = "none";
    requestAnimationFrame(frame);
  })
  .catch(async (err: unknown) => {
    const why = err instanceof Error ? err.message : String(err);
    if (footageFree) {
      await loadProto(false);
      status.style.display = "none";
      requestAnimationFrame(frame);
      return;
    }
    console.error(err);
    // The simulation needs no footage, so a Unit with a model can still be driven.
    if (!outsideOn) await toggleOutside();
    if (outsideOn) {
      noCab = why;
      status.style.display = "none";
      nowMs = performance.now();             // no frame has set it yet, and toasts expire by it
      toast(why, "bad");
      requestAnimationFrame(frame);
    } else {
      status.textContent = "ERROR: " + why;
    }
  });
