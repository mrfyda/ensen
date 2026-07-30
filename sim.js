// ─────────────────────────────────────────────────────────────────────────
//  Train-Sim engine — Approach A (free-driving warp).
//
//  NOT video.playbackRate. Seek-driven:
//    notched controller → inertial physics → position along route
//    → distance→frame lookup → draw the matching frame + HUD.
//  The player covers the real DISTANCES at their OWN speeds; that deviation is
//  the warp (slow → slow-mo, fast → fast-forward, stopped → frozen frame).
//
//  Frames come from a pluggable SOURCE (ROUTE.source):
//    'video'  → WebCodecs forward-streaming decode (webcodec-source.js) — scales
//               to full-length routes; needs an http(s) origin (fetch).
//    'frames' → JPEG-folder LRU window — simple, works under file://, short only.
// ─────────────────────────────────────────────────────────────────────────

const cfg = ROUTE;
const KMH = 3.6; // m/s → km/h

// ── Train: AUTHENTIC pairing (product call, 2026-07-19) — the Route declares
//    its real unit (ROUTE.unit) and that is what you drive. ?train=<id>
//    remains as a dev/debug override only. ─────────────────────────────────
const TRAIN_ID = new URLSearchParams(location.search).get("train") || cfg.unit || "cp-uqe-2300";
const TRAIN = (window.TRAINS || {})[TRAIN_ID];
if (!TRAIN) throw new Error(`Unknown train id "${TRAIN_ID}" — see trains/<id>/profile.js`);
const PHYS = TRAIN.physics;

// ── Telemetry: cumulative real-driver distance at each source frame ───────
function speedAt(t) {
  const k = cfg.keyframes;
  if (t <= k[0].t) return k[0].v / KMH;
  if (t >= k[k.length - 1].t) return k[k.length - 1].v / KMH;
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].t) {
      const a = k[i - 1], b = k[i];
      const f = (t - a.t) / (b.t - a.t);
      return (a.v + f * (b.v - a.v)) / KMH;
    }
  }
  return k[k.length - 1].v / KMH;
}

function buildDistanceTable() {
  const dt = 1 / cfg.fps;
  const dist = new Float64Array(cfg.frameCount);
  let d = 0;
  for (let i = 1; i < cfg.frameCount; i++) {
    const t0 = (i - 1) * dt, t1 = i * dt;
    d += 0.5 * (speedAt(t0) + speedAt(t1)) * dt; // trapezoid
    dist[i] = d;
  }
  return dist;
}

// position (m) → fractional source-frame index, via binary search + lerp.
function distToFrame(dist, pos) {
  const n = dist.length;
  if (pos <= 0) return 0;
  if (pos >= dist[n - 1]) return n - 1;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (dist[mid] <= pos) lo = mid; else hi = mid - 1;
  }
  const span = dist[lo + 1] - dist[lo];
  return lo + (span > 0 ? (pos - dist[lo]) / span : 0);
}

// ── Frame source: JPEG-folder LRU (fallback; file://-safe) ────────────────
function makeFramesSource() {
  const AHEAD = cfg.cacheAhead ?? 64, BEHIND = cfg.cacheBehind ?? 16;
  const CACHE = new Map();
  let lastImg = null;
  function load(idx) {
    if (idx < 0 || idx >= cfg.frameCount || CACHE.has(idx)) return;
    const img = new Image();
    const e = { img, ready: false };
    CACHE.set(idx, e);
    img.decoding = "async";
    img.onload = () => { e.ready = true; };
    img.src = cfg.frameUrl(idx);
  }
  return {
    frameCount: cfg.frameCount,
    async init() {
      this.ensure(0);
      await new Promise((res) => (function w() {
        const f = CACHE.get(0);
        if (f && f.ready) res(); else setTimeout(w, 30);
      })());
    },
    ensure(idx) {
      for (const k of CACHE.keys())
        if (k < idx - BEHIND || k > idx + AHEAD) { CACHE.get(k).img.src = ""; CACHE.delete(k); }
      for (let i = 0; i <= AHEAD; i++) load(idx + i);
      for (let i = 1; i <= BEHIND; i++) load(idx - i);
    },
    get(idx) {
      const e = CACHE.get(idx);
      if (e && e.ready) { lastImg = e.img; return e.img; }
      return lastImg;
    },
    seek() {}, // JPEG random access is free
  };
}

// ── State ─────────────────────────────────────────────────────────────────
const dist = buildDistanceTable();
const TOTAL = dist[cfg.frameCount - 1];
let pos = 0;      // m along route
let vel = 0;      // m/s
let notch = 0;    // master controller: +1..+4 power, 0 coast, -1..-4 brake, -5 EB
let debug = false;
let paused = false;
let last = null;
let prevTrig = "—", trigFlashUntil = 0, nowMs = 0; // on-screen trigger flash (debug)
const bootMs = performance.now();                  // help-line fade timing

// Scrub one or more source frames while paused (for pinning switch crossings).
function stepFrame(d) {
  const i = Math.round(distToFrame(dist, pos));
  const ni = Math.max(0, Math.min(cfg.frameCount - 1, i + d));
  pos = dist[ni]; vel = 0;
}

const source = cfg.source === "video"
  ? new VideoSource({ url: cfg.video, frameCount: cfg.frameCount })
  : makeFramesSource();

// ── Service layer (ensen#1): driving a Route IS running its scheduled
//    Service. The Route package's meta.json carries the stop table, the
//    wall-clock anchor and the sourced limits map; `service-runner.js` turns
//    them into the always-on scored run. A Route without meta.json (the POC
//    segment in config.js) still drives — engine-only, no Service. ───────────
const EB_NOTCH = -5;                       // one position below full service brake
const SERVICE_ACTIVE = !!cfg.meta;
let SERVICE = null, META = null;
let finished = false, confirmRestart = false;
let toasts = [], clockRoll = null, fade = null;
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

// Engine coordinate ← source time. The stop markers come from the Recording's
// own measured arr/dep offsets, so a marker sits exactly where the Driver stood
// — the marker and the Player share this coordinate, which is what makes the
// centimetre scoring internally exact whatever Telemetry's geographic error.
function posAtSourceT(t) {
  const i = Math.max(0, Math.min(cfg.frameCount - 1, Math.round(t * cfg.fps)));
  return dist[i];
}

// Put a fresh Service on the blocks. `rewind` is false at boot — the frame
// source is still initialising there and has no decoder to seek yet; it opens
// on frame 0 anyway. A restart does need the discrete seek back to the origin.
function startService({ rewind = true } = {}) {
  finished = false;
  confirmRestart = false;
  toasts = [];
  clockRoll = null;
  pos = 0; vel = 0; notch = 0;
  if (rewind) { source.seek(0); audio.rearmFrom(0); }
  if (!META) return;
  SERVICE = ServiceRunner.createServiceRunner({
    stations: META.stations,
    anchor: META.anchor,
    limits: META.limits,
    service: META.service,
    totalM: TOTAL,
    unitMaxKmh: PHYS.maxSpeed,
    posAtSourceT,
  });
}

function toast(text, tone) {
  toasts.push({ text, tone: tone || "ok", until: nowMs + 4200 });
  if (toasts.length > 8) toasts.shift();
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
  // Restart wipes the run in progress, so it asks first; anything else cancels.
  if (e.key.toLowerCase() === "r") {
    if (!SERVICE_ACTIVE) { startService(); return; }
    if (confirmRestart) startService();
    else confirmRestart = true;
    return;
  }
  if (confirmRestart) confirmRestart = false;
  if (e.key.toLowerCase() === "h") { audio.horn(true); }
  if (e.key.toLowerCase() === "m") { audio.toggleMute(); }
  if (e.key.toLowerCase() === "p") { paused = !paused; }   // freezes clock AND physics
  if (e.key.toLowerCase() === "d") { debug = !debug; }
  if (e.key === "Escape") { location.href = "index.html#routes"; } // abandon — records nothing
  // frame scrub while paused (for pinning switch crossings)
  if (paused && e.key === ".") { stepFrame(+1); e.preventDefault(); }
  if (paused && e.key === ",") { stepFrame(-1); e.preventDefault(); }
  if (paused && e.key === "]") { stepFrame(+10); e.preventDefault(); }
  if (paused && e.key === "[") { stepFrame(-10); e.preventDefault(); }
});
addEventListener("keyup", (e) => {
  if (e.key.toLowerCase() === "h") { audio.horn(false); }
});

// ── Physics: minimum-viable inertial point-mass in distance-space ─────────
// Real tractive-effort taper: pull falls off with speed (PHYS.teCurve, kN @ km/h),
// normalized to the starting TE → 1.0 at rest. Constant 1.0 if no curve given.
function teFactor(kmh) {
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
    + " Derive one in trains/<id>/profile.js.");
}
const EB_BRAKE = PHYS.ebBrake ?? PHYS.maxBrake;

function step(dt) {
  let a = 0;
  if (notch > 0) a += (notch / 4) * PHYS.maxAccel * teFactor(vel * KMH); // pull tapers w/ speed
  else if (notch <= EB_NOTCH) a -= EB_BRAKE;        // emergency
  else if (notch < 0) a += (notch / 4) * PHYS.maxBrake;  // notch<0 → decel
  if (vel > 0)   a -= PHYS.rolling;
  vel += a * dt;
  if (vel < 0) vel = 0;                             // forward-only (ADR-0003)
  const vmax = (PHYS.maxSpeed || Infinity) / KMH;
  if (vel > vmax) vel = vmax;                       // unit service ceiling
  pos += vel * dt;
  if (pos >= TOTAL) { pos = TOTAL; vel = 0; }       // end of route
}

// ── Render ────────────────────────────────────────────────────────────────
const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");

// width/height across <img> (naturalWidth) and VideoFrame (displayWidth).
function srcW(s) { return s.displayWidth ?? s.naturalWidth ?? s.width ?? s.videoWidth; }
function srcH(s) { return s.displayHeight ?? s.naturalHeight ?? s.height ?? s.videoHeight; }

function drawCover(src) {
  const cw = canvas.width, ch = canvas.height;
  const ir = srcW(src) / srcH(src), cr = cw / ch;
  let w, h;
  if (ir > cr) { h = ch; w = ch * ir; } else { w = cw; h = cw / ir; }
  ctx.drawImage(src, (cw - w) / 2, (ch - h) / 2, w, h);
}

function hud(frameIdx) {
  // Cab instrument cluster: the TRAIN's hud skin if it provides one (ADR-0007,
  // trains/<id>/hud-skin.js), else the minimal text fallback.
  if (TRAIN.hud && TRAIN.hud.draw) {
    TRAIN.hud.draw(ctx, { kmh: vel * KMH, notch, atEnd: pos >= TOTAL });
  } else {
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

    const label = notch > 0 ? "POWER " + notch : notch < 0 ? "BRAKE " + -notch : "COAST";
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
  const helpAlpha = debug ? 1 : Math.max(0, Math.min(1, 1 - (nowMs - bootMs - 9000) / 1500));
  if (helpAlpha > 0) {
    ctx.fillStyle = `rgba(255,255,255,${0.75 * helpAlpha})`;
    const help = SERVICE_ACTIVE
      ? "↑/↓ notch (↓ past B4 = EB)   space coast   H horn   P pause   R restart   M mute   D debug   esc abandon"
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
    ctx.fillText(`frame ${frameIdx}   ·   src t=${(frameIdx / cfg.fps).toFixed(2)} s`, 16, 70);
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
    const realKmh = Math.round(speedAt(frameIdx / cfg.fps) * KMH);
    const a = audio.stats();
    const lines = [
      `train  ${TRAIN.name}`,
      `src    ${cfg.source}`,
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
function serviceTick(dt) {
  if (!SERVICE) return;
  const { events, commands } = SERVICE.tick({ dt, pos, vel, notch });

  for (const c of commands) {
    if (c.cmd === "seek") {
      // Placed AT the stop position: a cut, never a reverse (ADR-0001/0003).
      pos = c.posM; vel = 0; notch = 0;
      source.seek(Math.round(distToFrame(dist, pos)));
      audio.rearmFrom(pos > 0 ? Math.round(distToFrame(dist, pos)) / cfg.fps : 0);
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
    else if (e.type === "stop") {
      const cm = Math.round(Math.abs(e.errorM) * 100);
      const err = `${e.errorM >= 0 ? "+" : "−"}${cm} cm`;
      toast(e.score == null ? `${e.station} — ${err}` : `${e.station} — ${err} · ${Math.round(e.score)} pts`);
    } else if (e.type === "departure" && e.deltaS != null) {
      toast(`Departed ${e.station} ${e.deltaS > 0 ? "+" : ""}${e.deltaS}s`, e.early ? "bad" : "ok");
    } else if (e.type === "overrun") {
      toast(`Overrun at ${e.station} — placed at the stop`, "bad");
    } else if (e.type === "penalty" && e.reason !== "overrun") {
      toast(`${ServiceRunner.PENALTY_LABELS[e.reason] || e.reason} −${e.points}`, "bad");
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

function frame(now) {
  if (last == null) last = now;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  nowMs = now;
  const live = !paused && !finished;
  if (live) { step(dt); serviceTick(dt); }
  const idx = Math.round(distToFrame(dist, pos));
  if (live) {
    audio.update(vel, notch, idx / cfg.fps); // srcTime drives position-linked env audio
    const astat = audio.stats();             // flash on screen whenever a trigger fires
    if (astat.trig && astat.trig !== prevTrig) { prevTrig = astat.trig; trigFlashUntil = now + 1800; }
  }
  source.ensure(idx);
  const fr = source.get(idx);
  if (fr) drawCover(fr);
  serviceHud();
  hud(idx);
  requestAnimationFrame(frame);
}

// The gameplay chrome, drawn under the cab HUD skin so the instruments stay on
// top. Nothing here mutates the runner.
function serviceHud() {
  if (!SERVICE || finished) return;
  const v = SERVICE.view();
  let shown = v;
  if (clockRoll) {
    const f = Math.min(1, (nowMs - clockRoll.t0) / clockRoll.durMs);
    if (f >= 1) clockRoll = null;
    else shown = Object.assign({}, v, {
      clock: ServiceRunner.formatClock(clockRoll.fromS + (clockRoll.toS - clockRoll.fromS) * f),
    });
  }
  let dip = null;
  if (fade) {
    const f = (nowMs - fade.t0) / fade.durMs;
    if (f >= 1) fade = null;
    else dip = { alpha: 0.75 * Math.sin(Math.PI * f) };   // in and back out
  }
  ServiceHud.draw(ctx, shown, { toasts, nowMs, fade: dip });
}

// ── Boot ────────────────────────────────────────────────────────────────
const status = document.getElementById("status");
status.textContent = "loading…";

// The Route package's meta.json carries the Service: stop table, wall-clock
// anchor, sourced limits (ADR-0004/ADR-0009). Without it the page is the POC
// segment — the engine still drives, there is simply no Service to run.
async function loadService() {
  if (!SERVICE_ACTIVE) return;
  try {
    META = await (await fetch(cfg.meta)).json();
    if (!META.anchor || !META.stations) throw new Error("meta.json carries no anchor / station table");
    startService({ rewind: false });
  } catch (err) {
    console.error("[service] could not start the Service layer:", err);
    META = null; SERVICE = null;
  }
}

Promise.all([loadService(), source.init((msg) => { status.textContent = msg; })])
  .then(() => { status.style.display = "none"; requestAnimationFrame(frame); })
  .catch((err) => { status.textContent = "ERROR: " + err.message; console.error(err); });
