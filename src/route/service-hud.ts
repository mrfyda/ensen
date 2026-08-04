// ─────────────────────────────────────────────────────────────────────────
//  SERVICE HUD — the gameplay chrome over the footage   (ensen#1)
//
//  Everything the Service runner asks the Player to know, drawn on the same
//  canvas as the frame and the cab HUD skin: the task panel, the 1:1 wall
//  clock, the next two timetable events, the distance countdown, the fine stop
//  gauge and its concentric rings, the sourced limit badge, the score, and one
//  quiet toast per completed stop or departure.
//
//  Chrome-restraint bar (PRODUCT.md): the footage is the hero. Thin rules,
//  translucent panels, one accent, monospace numerals in the precision culture
//  of railway operations. No bars, no combo counters, no arcade.
//
//  Pure drawing — it reads the runner's view object and never touches it.
// ─────────────────────────────────────────────────────────────────────────


const INK = "rgba(236,242,247,0.96)";
const DIM = "rgba(236,242,247,0.58)";
const ACCENT = "#9fe8d8";      // the shell's cool accent
const WARN = "#FFD479";
const ALERT = "#FF8A7A";
// Opaque enough to read over anything the Recording puts behind it — several
// of the ingested Routes carry the filmer's own bright station overlays and
// maps in exactly these corners.
const PANEL = "rgba(8,12,16,0.80)";
const RULE = "rgba(236,242,247,0.20)";

import type { ServiceView } from "../engine/service-runner.ts";

/** A scoring toast, as route-page.ts queues them. */
export interface Toast {
  text: string;
  tone: "ok" | "warn" | "bad";
  /** performance.now() ms after which it stops being drawn. */
  until: number;
}

/** The wait-compression dip: route-page.ts resolves the eased alpha, the HUD paints it. */
export interface CompressFade {
  alpha: number;
}

export interface HudChrome {
  toasts?: Toast[];
  nowMs?: number;
  fade?: CompressFade | null;
}

const MONO = (w: number | string, px: number) => `${w} ${px}px ui-monospace, "SF Mono", Menlo, monospace`;

// Layout. The corners are shared: the engine's own chrome (help line, audio
// status, pause and debug readouts) owns the top-left down to y≈100, and the
// cab HUD skin owns the bottom strip. The Service panels hug what is left, so
// nothing ever draws over the instruments or over the footage's centre.
const PAD = 28;
const TASK_Y = 110, TASK_W = 470, TASK_H = 128;
const CLOCK_Y = 28, CLOCK_W = 330, CLOCK_H = 132;
const LIMIT_R = 36;
// The canvas is authored at 1920×1080 but presented letterboxed at roughly
// half that, so nothing smaller than ~17 px here survives to the screen.
const LABEL = 17, BODY = 19;

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

const fmtDist = (m: number) =>
  m >= 1000 ? `${(m / 1000).toFixed(2)} km` : m >= 10 ? `${Math.round(m)} m` : `${m.toFixed(1)} m`;

// ── Task panel: what the Service asks of you next ──────────────────────
function drawTask(ctx: CanvasRenderingContext2D, v: ServiceView) {
  const x = PAD, y = TASK_Y, w = TASK_W;
  const showCountdown = v.phase === "hold" && !v.departWindowOpen;
  const h = showCountdown || v.nextStop ? TASK_H : 86;
  panel(ctx, x, y, w, h);

  ctx.font = MONO(500, LABEL);
  ctx.fillStyle = DIM;
  ctx.fillText(v.serviceLabel || "SERVICE", x + 18, y + 30);

  ctx.font = MONO(700, 28);
  ctx.fillStyle = INK;
  ctx.fillText(v.objective, x + 18, y + 68);

  ctx.font = MONO(500, BODY);
  ctx.fillStyle = DIM;
  if (v.phase === "hold") {
    const label = v.departWindowOpen
      ? `${v.station} · window open`
      : `${v.station} · departs ${v.scheduledClock}`;
    ctx.fillText(label, x + 18, y + 100);
    if (showCountdown && v.countdownS != null) {
      ctx.font = MONO(700, 24);
      ctx.fillStyle = v.countdownS <= 15 ? WARN : ACCENT;
      ctx.textAlign = "right";
      ctx.fillText(`T−${Math.max(0, Math.ceil(v.countdownS))}s`, x + w - 18, y + 100);
      ctx.textAlign = "left";
    }
  } else if (v.nextStop) {
    ctx.fillText(`${v.nextStop.name}`, x + 18, y + 100);
    ctx.font = MONO(700, 24);
    ctx.fillStyle = v.nextStop.fine ? ACCENT : INK;
    ctx.textAlign = "right";
    ctx.fillText(fmtDist(Math.max(0, v.nextStop.distanceM)), x + w - 18, y + 100);
    ctx.textAlign = "left";
  }
}

// ── Wall clock + the next two timetable events ─────────────────────────
function drawClock(ctx: CanvasRenderingContext2D, v: ServiceView, W: number) {
  const w = CLOCK_W, x = W - w - PAD, y = CLOCK_Y, h = CLOCK_H;
  panel(ctx, x, y, w, h);

  ctx.font = MONO(500, LABEL);
  ctx.fillStyle = DIM;
  ctx.fillText(v.syntheticAnchor ? "CLOCK · SYNTHETIC" : "CLOCK", x + 18, y + 30);

  ctx.font = MONO(700, 38);
  ctx.fillStyle = INK;
  ctx.fillText(v.clock, x + 18, y + 70);

  ctx.strokeStyle = RULE;
  ctx.beginPath(); ctx.moveTo(x + 18, y + 84.5); ctx.lineTo(x + w - 18, y + 84.5); ctx.stroke();

  ctx.font = MONO(500, LABEL);
  (v.nextEvents || []).slice(0, 2).forEach((e, i) => {
    const ry = y + 106 + i * 22;
    ctx.fillStyle = i === 0 ? INK : DIM;
    ctx.fillText(`${e.kind === "arr" ? "arr" : "dep"} ${e.station}`.slice(0, 22), x + 18, ry);
    ctx.textAlign = "right";
    ctx.fillText(e.clock, x + w - 18, ry);
    ctx.textAlign = "left";
  });
}

// ── The fine stop gauge: concentric rings under 100 m ──────────────────
// The only braking aid there is. No brake-now hint, no target speed.
function drawStopGauge(ctx: CanvasRenderingContext2D, v: ServiceView, W: number, H: number) {
  const s = v.nextStop;
  if (!s || !s.fine) return;
  const band = v.bandM || s.bandM;
  const halfW = 300, gh = 132;
  const cx = W / 2, top = H - 300, cy = top + 74;
  const scale = halfW / (band * 1.2);          // a little air outside the band

  ctx.save();
  // A plate behind it: the gauge has to read against ballast and rail, which
  // is exactly the busy ground it sits over.
  panel(ctx, cx - halfW - 30, top, (halfW + 30) * 2, gh);

  ctx.font = MONO(500, LABEL);
  ctx.fillStyle = DIM;
  ctx.textAlign = "center";
  ctx.fillText("STOP", cx, top + 26);

  // The rule, then the rings: bullseye at 50 cm, the 90 % ring at 1.5 m, the
  // band edge at 3 m. Height encodes which ring you are in, so the gauge is
  // never read by colour alone.
  ctx.strokeStyle = "rgba(236,242,247,0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx - halfW, cy); ctx.lineTo(cx + halfW, cy); ctx.stroke();
  const ring = (m: number, col: string, hgt: number, w: number) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    for (const sgn of [-1, 1]) {
      const rx = cx + sgn * m * scale;
      ctx.beginPath(); ctx.moveTo(rx, cy - hgt); ctx.lineTo(rx, cy + hgt); ctx.stroke();
    }
  };
  ring(band, "rgba(236,242,247,0.55)", 20, 2);
  ring(1.5, "rgba(159,232,216,0.65)", 14, 2);
  ring(0.5, ACCENT, 26, 3);

  // The train's own mark, clamped so it never leaves the plate.
  const lim = band * 1.2;
  const e = Math.max(-lim, Math.min(lim, -s.distanceM));
  const inBand = Math.abs(s.distanceM) <= band;
  ctx.fillStyle = inBand ? ACCENT : WARN;
  ctx.beginPath();
  ctx.moveTo(cx + e * scale, cy - 30);
  ctx.lineTo(cx + e * scale - 9, cy - 46);
  ctx.lineTo(cx + e * scale + 9, cy - 46);
  ctx.closePath();
  ctx.fill();

  // Metre-level readout inside 10 m; a plain countdown outside it.
  ctx.font = MONO(700, s.metres ? 34 : 24);
  ctx.fillStyle = s.metres ? INK : DIM;
  const d = s.distanceM;
  ctx.fillText(
    s.metres ? `${d >= 0 ? "" : "−"}${Math.abs(d).toFixed(1)} m` : `${Math.round(Math.abs(d))} m to run`,
    cx, top + gh - 14,
  );
  ctx.restore();
}

// ── Sourced limit badge. Nothing sourced → nothing shown. ──────────────
// The word under the roundel carries the state as well as the colour does —
// and an overspeed flashes, which is what the spec asks for. No information
// by colour alone (PRODUCT.md).
function drawLimit(ctx: CanvasRenderingContext2D, v: ServiceView, W: number, nowMs: number) {
  if (!v.limit) return;
  const r = LIMIT_R, cx = W - PAD - r, cy = CLOCK_Y + CLOCK_H + 20 + r;
  const flashOn = v.limit.over && Math.floor(nowMs / 350) % 2 === 0;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = flashOn ? ALERT : "rgba(250,250,250,0.94)";
  ctx.fill();
  ctx.lineWidth = v.limit.over ? 8 : 6;
  ctx.strokeStyle = v.limit.over ? ALERT : v.limit.warn ? WARN : "#C4303A";
  ctx.stroke();
  ctx.fillStyle = flashOn ? "#fff" : "#111";
  ctx.font = MONO(700, 30);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(v.limit.kmh), cx, cy + 1);

  ctx.textBaseline = "alphabetic";
  ctx.font = MONO(700, LABEL);
  ctx.fillStyle = v.limit.over ? ALERT : v.limit.warn ? WARN : DIM;
  ctx.fillText(v.limit.over ? "OVER" : v.limit.warn ? "AT LIMIT" : "LIMIT", cx, cy + r + 24);
  ctx.restore();
}

// ── Score counter + one quiet toast per completed event ────────────────
function drawScore(ctx: CanvasRenderingContext2D, v: ServiceView) {
  const y = TASK_Y + TASK_H + 34;
  ctx.font = MONO(500, LABEL);
  ctx.fillStyle = DIM;
  ctx.fillText("SCORE", PAD, y);
  ctx.font = MONO(700, 28);
  ctx.fillStyle = v.score >= 85 ? ACCENT : v.score >= 50 ? WARN : ALERT;
  ctx.fillText(v.score.toFixed(0), PAD + 82, y + 2);
}

function drawToasts(ctx: CanvasRenderingContext2D, toasts: Toast[], nowMs: number) {
  const live = toasts.filter((t) => nowMs < t.until);
  live.slice(-3).forEach((t, i) => {
    const alpha = Math.min(1, (t.until - nowMs) / 600);
    const y = TASK_Y + TASK_H + 80 + i * 34;
    ctx.globalAlpha = alpha;
    ctx.font = MONO(500, BODY);
    ctx.fillStyle = t.tone === "bad" ? ALERT : t.tone === "warn" ? WARN : INK;
    ctx.fillText(t.text, 28, y);
    ctx.globalAlpha = 1;
  });
}

// ── EB banner — the one piece of chrome allowed to shout ───────────────
function drawEb(ctx: CanvasRenderingContext2D, v: ServiceView, W: number) {
  if (!v.ebLock || !v.ebLock.active) return;
  ctx.save();
  ctx.fillStyle = "rgba(120,20,16,0.72)";
  ctx.fillRect(W / 2 - 210, CLOCK_Y + CLOCK_H + 24, 420, 46);
  ctx.font = MONO(700, 22);
  ctx.fillStyle = "#FFE9E5";
  ctx.textAlign = "center";
  ctx.fillText(`EMERGENCY BRAKE — released in ${Math.ceil(v.ebLock.remainS)}s`, W / 2, CLOCK_Y + CLOCK_H + 54);
  ctx.restore();
}

// The wait-compression fade: the world dips while the clock rolls forward.
// Reduced motion gets a hard cut instead (no dip is drawn at all).
function drawCompress(ctx: CanvasRenderingContext2D, fade: CompressFade | null | undefined, W: number, H: number) {
  if (!fade || fade.alpha <= 0) return;
  ctx.fillStyle = `rgba(4,6,8,${fade.alpha})`;
  ctx.fillRect(0, 0, W, H);
}

function draw(ctx: CanvasRenderingContext2D, v: ServiceView, opts: HudChrome = {}) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const o = opts || {};
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  drawCompress(ctx, o.fade, W, H);
  if (v) {
    drawTask(ctx, v);
    drawClock(ctx, v, W);
    drawStopGauge(ctx, v, W, H);
    drawLimit(ctx, v, W, o.nowMs || 0);
    drawScore(ctx, v);
    drawEb(ctx, v, W);
    drawToasts(ctx, o.toasts || [], o.nowMs || 0);
  }
  ctx.restore();
}

export { draw, fmtDist };
