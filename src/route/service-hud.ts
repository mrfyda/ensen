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

import { shows } from "./drive-traffic.ts";
import { headOf, litOf } from "./signal-forms.ts";

import type { LimitAhead } from "../engine/limits-ahead.ts";
import type { ServiceView } from "../engine/service-runner.ts";
import type { SignalAhead } from "../engine/traffic.ts";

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
  /** Whether what is behind the panels can be as bright as a midday sky: text with no panel of its own then gets a shadow. */
  bright?: boolean;
  /** The next signal, where the line has working ones; why it keeps the Player waiting, and what there is to do at sight. */
  signal?: SignalAhead | null;
  wait?: string[];
}

const MONO = (w: number | string, px: number) => `${w} ${px}px ui-monospace, "SF Mono", Menlo, monospace`;

// Layout. The corners are shared: the engine's own chrome (help line, audio
// status, pause and debug readouts) owns the top-left down to y≈100, and the
// cab HUD skin owns the bottom strip. The Service panels hug what is left, so
// nothing ever draws over the instruments or over the footage's centre.
const PAD = 28;
// 620 wide because the panel has to hold its own longest line, and it did not:
// "Drive to Castanheira do Ribatejo" measures 585 px from the panel's text
// origin against an inner edge at 480, so on the first target Route's own
// terminus the objective ran out of the panel and onto the footage. Measured in
// the browser with the real context, not estimated (G3 verification pass).
const TASK_Y = 110, TASK_W = 620, TASK_H = 128;
/** One more line in it: why the train has to wait, or what it may do at sight. */
const WAIT_H = 32;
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

/** As much of a text as fits, and a sign that there is more. */
function cut(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  while (text && ctx.measureText(`${text}…`).width > width) text = text.slice(0, -1);
  return `${text.trimEnd()}…`;
}

// ── Task panel: what the Service asks of you next ──────────────────────
function drawTask(ctx: CanvasRenderingContext2D, v: ServiceView, wait: string[]) {
  const x = PAD, y = TASK_Y, w = TASK_W;
  const showCountdown = v.phase === "hold" && !v.departWindowOpen;
  // The panel is tall whenever a THIRD line will be drawn, which is any hold and
  // any approach — not just the ones with a countdown. It used to shrink to 86
  // the moment the depart window opened, while the station line kept drawing at
  // +100: the words "· window open" appeared 14 px below the panel, on bare
  // footage, at exactly the moment the Player is being told to go.
  const thirdLine = v.phase === "hold" || v.nextStop != null;
  const h = (thirdLine ? TASK_H : 86) + wait.length * WAIT_H;
  panel(ctx, x, y, w, h);
  ctx.font = MONO(500, LABEL);
  ctx.fillStyle = WARN;
  wait.forEach((line, i) => ctx.fillText(line, x + 18, y + h - 20 - (wait.length - 1 - i) * WAIT_H, w - 36));

  ctx.font = MONO(500, LABEL);
  ctx.fillStyle = DIM;
  ctx.fillText(v.serviceLabel || "SERVICE", x + 18, y + 30);

  ctx.font = MONO(700, 28);
  ctx.fillStyle = INK;
  ctx.fillText(v.objective, x + 18, y + 68, w - 36);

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
    ctx.fillText(cut(ctx, `${e.kind === "arr" ? "arr" : "dep"} ${e.station}`, w - 48 - ctx.measureText(e.clock).width), x + 18, ry);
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

let shade = false;
/** Text with no panel under it, that has to read over whatever there is. */
function bare(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  if (shade) { ctx.shadowColor = "rgba(0,0,0,0.9)"; ctx.shadowBlur = 7; }
  ctx.fillText(text, x, y);
  ctx.shadowColor = "transparent";
}

// ── Sourced limit badge. Nothing sourced → nothing shown. ──────────────
// The word under the roundel carries the state as well as the colour does —
// and an overspeed flashes, which is what the spec asks for. No information
// by colour alone (PRODUCT.md).
function drawLimit(ctx: CanvasRenderingContext2D, v: ServiceView, W: number, nowMs: number) {
  if (!v.limit) return;
  if (v.limit.assumed) { drawAssumed(ctx, v.limit.kmh, W); return; }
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
  const more = v.limit.brakesInS != null ? `brakes in ${Math.ceil(v.limit.brakesInS)} s` : v.limit.tailM != null ? `${fmtDist(v.limit.tailM)} more` : null;
  if (more) panel(ctx, W - PAD - 142, cy + r + 18, 142, 43);
  ctx.fillStyle = v.limit.over ? ALERT : v.limit.warn ? WARN : more ? INK : DIM;
  bare(ctx, v.limit.over ? "OVER" : v.limit.why === "sight" ? "AT SIGHT" : v.limit.warn ? "AT LIMIT" : "LIMIT", more ? W - PAD - 71 : cx, cy + r + (more ? 35 : 24));
  if (more) bare(ctx, more, W - PAD - 71, cy + r + 54);
  ctx.restore();
}

// ── The next signal: a small head with its lit lamp in its place, and in words ──
const LIT = { red: "#FF5B4D", yellow: "#FFC83D", green: "#46E08A" }, ORANGE = "#FF9A2E", PLATE = "#2A62C4", CHEVRON = "#A8202A";

function drawSignal(ctx: CanvasRenderingContext2D, g: SignalAhead, W: number, nowMs: number) {
  const x = W - PAD - CLOCK_W, y = CLOCK_Y + CLOCK_H + 16, w = 224, h = 92, headW = 26, headH = 72, hx = x + 14, hy = y + 10;
  panel(ctx, x, y, w, h);
  ctx.save();
  if (g.aspect === "sight") {
    const mid = hx + headW / 2, at = hy + headH / 2;
    ctx.fillStyle = "#e8e8e4"; ctx.fillRect(mid - 17, at - 17, 34, 34);
    ctx.lineWidth = 6; ctx.strokeStyle = CHEVRON;
    ctx.beginPath(); ctx.moveTo(mid - 12, at - 6); ctx.lineTo(mid, at + 5); ctx.lineTo(mid + 12, at - 6); ctx.stroke();
  } else if (g.order && g.block === "simplified") {
    // The black box: a level red bar is closed, an upright white one is open.
    const at = hy + (headH - 34) / 2, given = g.aspect !== "red";
    ctx.fillStyle = "#0b0d0f"; ctx.fillRect(hx - 4, at, 34, 34);
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(236,242,247,0.5)"; ctx.strokeRect(hx - 4, at, 34, 34);
    ctx.fillStyle = given ? "#fff4e0" : LIT.red;
    if (given) ctx.fillRect(hx + 10, at + 5, 6, 24); else ctx.fillRect(hx + 1, at + 14, 24, 6);
  } else if (g.order) {
    // A person's lantern: its light is green when the train may go.
    const mid = hx + headW / 2;
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(236,242,247,0.85)";
    ctx.beginPath(); ctx.arc(mid, hy + 18, 9, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(hx, hy + 20, headW, 38, 5); ctx.fillStyle = "#0b0d0f"; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(mid, hy + 39, 8, 0, Math.PI * 2); ctx.fillStyle = g.aspect === "red" ? "rgba(236,242,247,0.14)" : LIT.green; ctx.fill();
  } else {
    const head = headOf(g.kind, g.block, g.cascais), n = head.lenses.length, tall = head.round ? 38 : 8 + 16 * n, wide = head.round ? 38 : headW, at = hy + (headH - tall - (g.standS === null ? 0 : 8)) / 2;
    const lit = litOf(head, g.aspect, { cascais: g.cascais, passable: g.cascais && g.standS !== null }, nowMs);
    ctx.beginPath(); ctx.roundRect(hx + (headW - wide) / 2, at, wide, tall, wide / 2);
    ctx.fillStyle = "#0b0d0f"; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(236,242,247,0.85)"; ctx.stroke();
    head.lenses.forEach((lens, i) => {
      ctx.beginPath(); ctx.arc(hx + headW / 2, at + tall / 2 + (i - (n - 1) / 2) * 16, 6, 0, Math.PI * 2);
      ctx.fillStyle = !lit.includes(i) ? "rgba(236,242,247,0.14)" : g.cascais && lens === "yellow" ? ORANGE : LIT[lens];
      ctx.fill();
    });
    if (g.standS !== null) {
      ctx.fillStyle = PLATE; ctx.fillRect(hx + 5, at + tall + 1, 16, 13);
      if (!g.cascais) { ctx.fillStyle = "#fff"; ctx.font = MONO(700, 12); ctx.textAlign = "center"; ctx.fillText("P", hx + 13, at + tall + 12); ctx.textAlign = "left"; }
    }
  }
  const tx = hx + headW + 14, room = x + w - 12 - tx;
  ctx.font = MONO(500, 15);
  ctx.fillStyle = DIM;
  ctx.fillText(cut(ctx, g.order ? "ORDER TO GO" : `${g.aspect === "sight" ? "HOME BOARD" : g.kind === "distant" ? "DISTANT" : "SIGNAL"}${g.name ? ` ${g.name}` : ""}`, room), tx, y + 26);
  ctx.font = MONO(700, 21);
  ctx.fillStyle = INK;
  ctx.fillText(g.order ? (g.aspect === "red" ? "Not yet" : "Given") : shows(g), tx, y + 52, room);
  ctx.font = MONO(500, BODY);
  ctx.fillStyle = g.aspect === "green" ? DIM : INK;
  ctx.fillText(g.distanceM < 0 ? `${fmtDist(-g.distanceM)} past` : fmtDist(g.distanceM), tx, y + 78, room);
  ctx.restore();
}

// ── The next lower limit: a board like the one that warns of it beside the track, and how far it is ──
// Higher ones are left out: there is nothing to do before the train is there. One that is
// assumed has nothing solid about it, as below.
const AHEAD = { x: PAD + CLOCK_W, y: CLOCK_Y + CLOCK_H + 156, w: CLOCK_W, h: 96, half: 44, tall: 70 };

function drawLimitAhead(ctx: CanvasRenderingContext2D, a: LimitAhead, W: number) {
  const { y, w, h, half, tall } = AHEAD, x = W - AHEAD.x, dark = "#14100a";
  panel(ctx, x, y, w, h);
  if (a.brake) { ctx.fillStyle = a.brake === "harder" ? ALERT : WARN; ctx.fillRect(x, y, w, h); }
  ctx.save();
  const cx = x + 16 + half, top = y + (h - tall) / 2;
  ctx.beginPath(); ctx.moveTo(cx - half, top); ctx.lineTo(cx + half, top); ctx.lineTo(cx, top + tall); ctx.closePath();
  ctx.fillStyle = a.assumed ? dark : "rgba(250,250,250,0.96)"; ctx.fill();
  ctx.lineWidth = a.assumed ? 3 : 5; ctx.strokeStyle = a.assumed ? INK : "#111";
  if (a.assumed) ctx.setLineDash([9, 7]);
  ctx.stroke();
  ctx.fillStyle = a.assumed ? INK : "#111"; ctx.font = MONO(700, 27); ctx.textAlign = "center";
  ctx.fillText(String(a.kmh), cx, top + 33);
  ctx.textAlign = "left";
  const tx = cx + half + 18, room = x + w - 12 - tx;
  ctx.fillStyle = a.brake ? dark : INK;
  ctx.font = a.brake ? MONO(700, 24) : MONO(500, LABEL);
  ctx.fillText(a.brake === "harder" ? "BRAKE HARDER" : a.brake ? "BRAKE NOW" : "LIMIT AHEAD", tx, y + 32, room);
  ctx.font = MONO(700, 28);
  ctx.fillText(fmtDist(a.distanceM), tx, y + 64, room);
  if (a.assumed) { ctx.font = MONO(500, LABEL); ctx.fillText("assumed, not scored", tx, y + 86, room); }
  ctx.restore();
}

// ── Where none is posted: the same roundel with nothing solid about it ──
function drawAssumed(ctx: CanvasRenderingContext2D, kmh: number, W: number) {
  const r = LIMIT_R, cx = W - PAD - r, cy = CLOCK_Y + CLOCK_H + 20 + r;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 7]);
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = MONO(700, 30);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(kmh), cx, cy + 1);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "right";
  ctx.font = MONO(700, LABEL);
  ctx.fillStyle = INK;
  bare(ctx, "ASSUMED", W - PAD, cy + r + 24);
  bare(ctx, "not scored", W - PAD, cy + r + 46);
  ctx.restore();
}

// ── Score counter + one quiet toast per completed event ────────────────
function drawScore(ctx: CanvasRenderingContext2D, v: ServiceView, down: number) {
  const y = TASK_Y + TASK_H + 34 + down;
  ctx.font = MONO(500, LABEL);
  ctx.fillStyle = DIM;
  bare(ctx, "SCORE", PAD, y);
  ctx.font = MONO(700, 28);
  ctx.fillStyle = v.score >= 85 ? ACCENT : v.score >= 50 ? WARN : ALERT;
  bare(ctx, v.score.toFixed(0), PAD + 82, y + 2);
}

function drawToasts(ctx: CanvasRenderingContext2D, toasts: Toast[], nowMs: number, down: number) {
  const live = toasts.filter((t) => nowMs < t.until);
  live.slice(-3).forEach((t, i) => {
    const alpha = Math.min(1, (t.until - nowMs) / 600);
    const y = TASK_Y + TASK_H + 80 + i * 34 + down;
    ctx.globalAlpha = alpha;
    ctx.font = MONO(500, BODY);
    ctx.fillStyle = t.tone === "bad" ? ALERT : t.tone === "warn" ? WARN : INK;
    bare(ctx, t.text, 28, y);
    ctx.globalAlpha = 1;
  });
}

// ── The confirm prompt (G3) ────────────────────────────────────────────
// A call to answer, on the one key. It sits in clear air above the stop gauge —
// the Player is looking down the line, not at the corners, and a confirm has
// about five seconds to be noticed.
//
// The window is drawn as a rule that drains, because a number counting down
// from 5 is read too late to act on. The label says what is being confirmed and
// the hint says which key, so nothing here is carried by colour alone
// (PRODUCT.md) — the tint only sharpens what the words already say.
function drawConfirm(ctx: CanvasRenderingContext2D, v: ServiceView, W: number, H: number) {
  const c = v.confirm;
  if (!c) return;
  const w = 560, h = 92, x = (W - w) / 2, y = H - 420;
  const urgent = c.ebOnMiss;
  const tint = urgent ? ALERT : WARN;

  ctx.save();
  panel(ctx, x, y, w, h);
  // A stripe on the leading edge, so the panel reads as a demand rather than
  // one more readout.
  ctx.fillStyle = tint;
  ctx.fillRect(x, y, 4, h);

  ctx.font = MONO(500, LABEL);
  ctx.fillStyle = tint;
  ctx.fillText(urgent ? "SAFETY DEVICE — ANSWER OR IT BRAKES" : "CONFIRM", x + 20, y + 30);

  ctx.font = MONO(700, 26);
  ctx.fillStyle = INK;
  ctx.fillText(c.label, x + 20, y + 62);

  ctx.font = MONO(700, LABEL);
  ctx.fillStyle = ACCENT;
  ctx.textAlign = "right";
  ctx.fillText("↵ ENTER", x + w - 20, y + 62);
  ctx.textAlign = "left";

  // The draining window. Full width at the moment of asking, gone at the
  // deadline — the whole point is that it is legible peripherally.
  const left = c.windowS > 0 ? Math.max(0, Math.min(1, c.remainS / c.windowS)) : 0;
  ctx.fillStyle = "rgba(236,242,247,0.16)";
  ctx.fillRect(x + 20, y + h - 20, w - 40, 4);
  ctx.fillStyle = tint;
  ctx.fillRect(x + 20, y + h - 20, (w - 40) * left, 4);
  ctx.restore();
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
    const wait = o.wait ?? [], down = wait.length * WAIT_H;
    drawTask(ctx, v, wait);
    drawClock(ctx, v, W);
    drawStopGauge(ctx, v, W, H);
    shade = !!o.bright;
    drawLimit(ctx, v, W, o.nowMs || 0);
    if (v.limitAhead) drawLimitAhead(ctx, v.limitAhead, W);
    if (o.signal) drawSignal(ctx, o.signal, W, o.nowMs || 0);
    drawScore(ctx, v, down);
    drawToasts(ctx, o.toasts || [], o.nowMs || 0, down);
    drawConfirm(ctx, v, W, H);
    drawEb(ctx, v, W);
  }
  ctx.restore();
}

export { draw, fmtDist };
