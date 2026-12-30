// ─────────────────────────────────────────────────────────────────────────
//  HUD SKIN — CP UQE 2300   ·   ADR-0007
//
//  The footage has no cab interior, so the cab dashboard is synthesized —
//  SOURCED from photos of the real 2311/2300 driving desk (pt.wikipedia
//  "Cabine da CP 2311", trainlogistic.eu CP2300Cab — both already in
//  profile.yaml sources):
//    • ABB speedometer: black face, WHITE needle, 0–140 km/h dial (service
//      max 120 marked), red LED digital speed window set into the dial base
//    • Dinamómetro: centre-zero ±150 kN (traction right, brake left)
//    • Two red-tipped brake gauges (Pressão CF / RP·CG) — needle positions
//      approximate UIC air-brake behaviour, not sourced per-notch
//    • Colour fault/indicator lamp matrix (tile look sourced; the tiny
//      legends are NOT readable in the photos → tiles are semantic to the
//      sim: power / brake / moving / end-of-route)
//    • Anthracite angled fascia with micro-labels, master-controller gate
//      (P4..P1 · 0 · B1..B4 — matches the sim's combined handle)
//
//  Engine contract (route-page.ts): draw(ctx, { kmh, notch, atEnd }) paints the cab
//  over the already-drawn frame; engine chrome (help/debug/pause) stays in
//  the engine. Needle motion is smoothed here (instrument inertia).
// ─────────────────────────────────────────────────────────────────────────

//  A FACTORY, not a singleton: the profile is data now (ensen#9 D3), fetched at
//  run time, so the skin is handed its own unit's spec + TE curve rather than
//  importing them. trains/trains.ts builds it once per unit, by skin id (D4).
import type { HudSkin, HudState } from "../content/trains.ts";
import type { TrainProfile } from "../../schemas/types.js";

type TeCurve = NonNullable<TrainProfile["physics"]["teCurve"]>;

/** What the needles show: speed, effort (kN on the ±150 dial), brake cylinder and pipe (bar). */
export interface Instruments { kmh: number; kn: number; cf: number; cg: number }

/** The desk's needles with their inertia, for the flat skin and the 3D cab alike. */
export function createInstruments(P: TrainProfile): (s: HudState) => Instruments {
  // The effort dial is drawn from the UNIT's own tractive-effort curve. A profile
  // without one cannot drive it, and inventing a curve would paint a plausible
  // wrong number onto an instrument — so this fails at build-the-skin time
  // rather than at draw time.
  const TE: TeCurve = P.physics.teCurve ?? [];
  if (!TE.length) {
    throw new Error(`${P.id}: this HUD skin reads physics.teCurve, which the profile does not carry`);
  }

  const sm: Instruments = { kmh: 0, kn: 0, cf: 0, cg: 5.0 };
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

  // traction/brake effort for the dinamómetro, from the profile's own physics
  function effortKN(kmh: number, notch: number) {
    if (notch > 0) {
      const c = TE; let kn = c[c.length - 1].kN;
      if (kmh <= c[0].kmh) kn = c[0].kN;
      else for (let i = 1; i < c.length; i++)
        if (kmh <= c[i].kmh) { const a = c[i - 1], b = c[i]; kn = a.kN + (kmh - a.kmh) / (b.kmh - a.kmh) * (b.kN - a.kN); break; }
      return (notch / 4) * kn * (150 / TE[0].kN);  // scaled to the ±150 dial
    }
    if (notch < 0 && kmh > 0.3) return (notch / 4) * 150;
    return 0;
  }

  return (s) => {
    sm.kmh = lerp(sm.kmh, s.kmh, 0.12);
    sm.kn  = lerp(sm.kn, effortKN(s.kmh, s.notch), 0.09);
    sm.cg  = lerp(sm.cg, 5.0 - (s.notch < 0 ? -s.notch * 0.35 : 0), 0.05);  // brake pipe drops
    sm.cf  = lerp(sm.cf, s.notch < 0 ? -s.notch * 0.95 : 0, 0.07);          // cylinder fills
    return sm;
  };
}

export default (P: TrainProfile): HudSkin => {

  const STYLE = {
    fascia:  "#33373b",      // anthracite console (photo)
    fasciaEdge: "#222528",
    face:    "#0c0f14",      // dial faces
    bezel:   "#191c1f",
    tick:    "#e9eef5",
    needle:  "#f2f4f7",      // white needles (photo; was placeholder red)
    led:     "#ff3b2f",      // digital speed window
    label:   "#b9c0c8",
    accentP: "#7CFC9B",
    accentB: "#FF8A7A",
  };
  const read = createInstruments(P);

  const DIAL_MAX = 140;       // real dial range; service max 120 (spec) marked
  const SERVICE_MAX = P.spec.maxSpeedKmh;


  function dial(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    ctx.beginPath(); ctx.arc(cx, cy, r + 6, 0, 7); ctx.fillStyle = STYLE.bezel; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = STYLE.face; ctx.fill();
  }

  function needleAt(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, ang: number, len = 0.86) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-r * 0.14, 0); ctx.lineTo(r * len, 0);
    ctx.lineWidth = 3.4; ctx.strokeStyle = STYLE.needle; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fillStyle = STYLE.needle; ctx.fill();
    ctx.restore();
  }

  // ── Velocímetro: 0–140, 270° sweep, red LED speed window in the base ─────
  function speedo(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, kmh: number) {
    dial(ctx, cx, cy, r);
    const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
    const angOf = (v: number) => a0 + (v / DIAL_MAX) * sweep;
    for (let v = 0; v <= DIAL_MAX; v += 10) {
      const maj = v % 20 === 0, a = angOf(v);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * (maj ? 0.78 : 0.84), cy + Math.sin(a) * r * (maj ? 0.78 : 0.84));
      ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
      ctx.lineWidth = maj ? 3 : 1.6;
      ctx.strokeStyle = v > SERVICE_MAX ? "#c8412f" : STYLE.tick;  // beyond 120 = red band
      ctx.stroke();
      if (maj) {
        ctx.font = `600 ${Math.round(r * 0.155)}px -apple-system, system-ui, Arial`;
        ctx.fillStyle = STYLE.tick; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(String(v), cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62);
      }
    }
    ctx.font = `500 ${Math.round(r * 0.13)}px -apple-system, system-ui, Arial`;
    ctx.fillStyle = STYLE.label; ctx.textAlign = "center";
    ctx.fillText("km/h", cx, cy - r * 0.32);
    // red LED window (photo: digital odometer/speed in the dial base)
    const w = r * 0.62, h = r * 0.26;
    ctx.fillStyle = "#1a0505"; ctx.fillRect(cx - w / 2, cy + r * 0.34, w, h);
    ctx.strokeStyle = "#000"; ctx.lineWidth = 2; ctx.strokeRect(cx - w / 2, cy + r * 0.34, w, h);
    ctx.font = `700 ${Math.round(h * 0.8)}px ui-monospace, Menlo, monospace`;
    ctx.fillStyle = STYLE.led; ctx.textAlign = "right"; ctx.textBaseline = "middle";
    ctx.fillText(String(Math.round(kmh)), cx + w / 2 - 8, cy + r * 0.34 + h / 2 + 1);
    needleAt(ctx, cx, cy, r, angOf(Math.min(kmh, DIAL_MAX)));
  }

  // ── Dinamómetro: centre-zero ±150 kN, traction right / brake left ────────
  function dyno(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, kn: number) {
    dial(ctx, cx, cy, r);
    const span = Math.PI * 0.66;               // ±120° about 12 o'clock
    const angOf = (f: number) => -Math.PI / 2 + f * span;   // f in [-1, 1]
    for (let v = -150; v <= 150; v += 50) {
      const a = angOf(v / 150), maj = v % 50 === 0;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.76, cy + Math.sin(a) * r * 0.76);
      ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
      ctx.lineWidth = maj ? 2.6 : 1.4; ctx.strokeStyle = STYLE.tick; ctx.stroke();
      ctx.font = `600 ${Math.round(r * 0.15)}px -apple-system, system-ui, Arial`;
      ctx.fillStyle = STYLE.tick; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(Math.abs(v)), cx + Math.cos(a) * r * 0.58, cy + Math.sin(a) * r * 0.58);
    }
    ctx.font = `500 ${Math.round(r * 0.14)}px -apple-system, system-ui, Arial`;
    ctx.fillStyle = STYLE.label; ctx.textAlign = "center";
    ctx.fillText("kN", cx, cy + r * 0.4);
    needleAt(ctx, cx, cy, r, angOf(Math.max(-1, Math.min(1, kn / 150))), 0.8);
  }

  // ── Pressure pair (Pressão CF / RP·CG), red-tipped needles ───────────────
  function airGauge(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, bar: number, maxBar: number) {
    dial(ctx, cx, cy, r);
    const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
    for (let i = 0; i <= 10; i++) {
      const a = a0 + (i / 10) * sweep;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
      ctx.lineTo(cx + Math.cos(a) * r * 0.88, cy + Math.sin(a) * r * 0.88);
      ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.1; ctx.strokeStyle = STYLE.tick; ctx.stroke();
    }
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(a0 + (Math.min(bar, maxBar) / maxBar) * sweep);
    ctx.beginPath(); ctx.moveTo(-r * 0.12, 0); ctx.lineTo(r * 0.7, 0);
    ctx.lineWidth = 2.6; ctx.strokeStyle = "#e04a3a"; ctx.stroke();     // red tip (photo)
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, 7); ctx.fillStyle = "#e04a3a"; ctx.fill();
  }

  // ── Indicator tile matrix (look sourced; semantics are the sim's) ────────
  function lamps(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, s: HudState) {
    const defs = [
      { c: "#35a854", lit: s.notch > 0 },                    // traction
      { c: "#e8c832", lit: s.kmh > 1 },                      // moving
      { c: "#e8c832", lit: s.notch < 0 },                    // brake demand
      { c: "#e07b28", lit: s.notch < 0 && s.kmh > 5 },       // regen active
      { c: "#2f7fd0", lit: true },                           // line volts OK
      { c: "#e8c832", lit: false },
      { c: "#c8412f", lit: s.atEnd },                        // end / alarm
      { c: "#35a854", lit: s.kmh < 0.5 },                    // standstill
    ];
    const tw = w / 4, th = h / 2;
    defs.forEach((d, i) => {
      const tx = x + (i % 4) * tw, ty = y + Math.floor(i / 4) * th;
      ctx.fillStyle = d.lit ? d.c : "#1b1e21";
      ctx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
      if (d.lit) { ctx.globalAlpha = 0.35; ctx.fillStyle = "#fff"; ctx.fillRect(tx + 2, ty + 2, tw - 4, (th - 4) * 0.4); ctx.globalAlpha = 1; }
    });
    ctx.strokeStyle = STYLE.fasciaEdge; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
  }

  // ── Master-controller gate: P4..P1 · 0 · B1..B4 (up = power, like ↑ key) ─
  function gate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, notch: number) {
    const steps = 9;                       // +4 .. -4
    ctx.fillStyle = "#26292c"; ctx.fillRect(x + w * 0.42, y, w * 0.16, h);
    for (let n = 4; n >= -4; n--) {
      const ty = y + ((4 - n) / (steps - 1)) * h;
      ctx.strokeStyle = "#4a4e52"; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x + w * 0.34, ty); ctx.lineTo(x + w * 0.66, ty); ctx.stroke();
      ctx.font = "600 15px -apple-system, system-ui, Arial";
      ctx.fillStyle = n === notch ? (n > 0 ? STYLE.accentP : n < 0 ? STYLE.accentB : "#FFD479") : "#7a8087";
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(n > 0 ? "P" + n : n < 0 ? "B" + -n : "0", x + w * 0.72, ty);
    }
    const hy = y + ((4 - notch) / (steps - 1)) * h;
    ctx.fillStyle = "#111"; ctx.fillRect(x + w * 0.18, hy - 7, w * 0.5, 14);   // handle bar
    ctx.beginPath(); ctx.arc(x + w * 0.18, hy, 11, 0, 7);
    ctx.fillStyle = notch > 0 ? STYLE.accentP : notch < 0 ? STYLE.accentB : "#c8cdd2";
    ctx.fill();
  }

  function microLabel(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number) {
    ctx.font = "500 12px -apple-system, system-ui, Arial";
    ctx.fillStyle = STYLE.label; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillText(text, cx, y);
  }

  const PANEL = { x: 14, y: 880, w: 806, h: 190 };

  const hud = {
    panel: PANEL,

    // The same desk in 3D. It brings three.js with it, so it loads on demand.
    cab: async () => (await import("../unit-models/cp-uqe-2300-cab.ts")).default(P),

    speedo: { dialMax: DIAL_MAX, serviceMax: SERVICE_MAX, face: STYLE.face, needle: STYLE.needle, text: STYLE.tick },
    handle: { powerNotches: 4, brakeNotches: 4, accent: STYLE.accentP },

    draw(ctx: CanvasRenderingContext2D, s: HudState) {
      const sm = read(s);

      // anthracite fascia, slightly raked (echoes the real angled console)
      const { x: px, y: py, w: pw, h: ph } = PANEL;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(px, py + 26); ctx.lineTo(px + pw, py + 6);
      ctx.lineTo(px + pw, py + ph); ctx.lineTo(px, py + ph);
      ctx.closePath();
      ctx.fillStyle = STYLE.fascia; ctx.fill();
      ctx.strokeStyle = STYLE.fasciaEdge; ctx.lineWidth = 3; ctx.stroke();

      gate(ctx, px + 22, py + 44, 74, 118, s.notch);
      microLabel(ctx, "TRACÇÃO", px + 60, py + ph - 8);

      airGauge(ctx, px + 160, py + 84, 34, sm.cf, 6);
      airGauge(ctx, px + 240, py + 84, 34, sm.cg, 6);
      microLabel(ctx, "PRESSÃO CF · RP/CG", px + 200, py + ph - 8);

      lamps(ctx, px + 292, py + 52, 168, 66, { kmh: sm.kmh, notch: s.notch, atEnd: s.atEnd });

      speedo(ctx, px + 566, py + 96, 82, sm.kmh);
      microLabel(ctx, "VELOCÍMETRO", px + 566, py + ph - 8);

      dyno(ctx, px + 728, py + 96, 62, sm.kn);
      microLabel(ctx, "DINAMÓMETRO", px + 728, py + ph - 8);

      ctx.font = "600 13px -apple-system, system-ui, Arial";
      ctx.fillStyle = "#868d94"; ctx.textAlign = "left";
      ctx.fillText("UQE 2300", px + 292, py + 40);
      ctx.restore();
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";  // engine chrome expects defaults
    },
  };
  return hud;
};
