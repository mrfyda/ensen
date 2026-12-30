// ─────────────────────────────────────────────────────────────────────────
//  HUD SKIN — RhB ABe 8/12 "Allegra"   ·   ADR-0007
//
//  The footage is a forward Driver's-Eye view (no cab interior), so the cab
//  display is synthesized. Unlike the CP 2300's ANALOG desk, the Allegra is a
//  modern (2010) Stadler unit: a CENTRAL driving console with a combined
//  proportional power/brake lever and TFT screens (de.wikipedia RhB ABe 8/12:
//  "Führerpult mittig", "Zugkraft/Bremskraft-Hebel", speed-setpoint
//  regulation). So this skin is a DIGITAL TFT panel: big numeric speed + thin
//  arc, a segmented combined power/brake lever, and a tractive/brake-effort
//  bar driven by the profile's own teCurve.
//  ⚠ STYLIZED, NOT photo-faithful: no CC-licensed Allegra cab image exists
//  (Commons has exterior shots only), so the exact layout/colours are a
//  plausible modern-Stadler synthesis, not a sourced reproduction.
//
//  Engine contract (route-page.ts): draw(ctx, { kmh, notch, atEnd }) paints over the
//  already-drawn frame; notch is the sim's combined handle (-4..+4). Needle/
//  bar motion is smoothed here (instrument inertia).
// ─────────────────────────────────────────────────────────────────────────

//  A FACTORY, not a singleton: the profile is data now (ensen#9 D3), fetched at
//  run time, so the skin is handed its own unit's spec + TE curve rather than
//  importing them. trains/trains.ts builds it once per unit, by skin id (D4).
import type { HudSkin, HudState } from "../content/trains.ts";
import type { TrainProfile } from "../../schemas/types.js";

type TeCurve = NonNullable<TrainProfile["physics"]["teCurve"]>;

export default (P: TrainProfile): HudSkin => {

  const STYLE = {
    bezel:   "#151a1f",      // dark plastic console
    bezelHi: "#242b32",
    screen:  "#080c10",      // TFT glass
    grid:    "#12191f",
    ink:     "#eaf2ff",      // cool-white digits
    dim:     "#8b97a5",      // labels
    accent:  "#35c8e0",      // TFT cyan trim
    power:   "#3ddc84",      // traction green
    brake:   "#ff5a52",      // brake red
    brakeAmb:"#ffb02e",      // brake amber (regen)
    off:     "#1b232b",      // unlit tile
  };
  // The effort dial is drawn from the UNIT's own tractive-effort curve. A profile
  // without one cannot drive it, and inventing a curve would paint a plausible
  // wrong number onto an instrument — so this fails at build-the-skin time
  // rather than at draw time.
  const TE: TeCurve = P.physics.teCurve ?? [];
  if (!TE.length) {
    throw new Error(`${P.id}: this HUD skin reads physics.teCurve, which the profile does not carry`);
  }

  const DIAL_MAX = P.spec.maxSpeedKmh;   // 100 km/h ceiling → arc full-scale
  const DYN_MAX  = 300;                  // ±kN effort scale (teCurve starts 280)

  const sm = { kmh: 0, kn: 0 };
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // tractive/brake effort (kN) from the profile's teCurve, signed by notch
  function effortKN(kmh: number, notch: number) {
    if (notch > 0) {
      const c = TE; let kn = c[c.length - 1].kN;
      if (kmh <= c[0].kmh) kn = c[0].kN;
      else for (let i = 1; i < c.length; i++)
        if (kmh <= c[i].kmh) { const a = c[i - 1], b = c[i]; kn = a.kN + (kmh - a.kmh) / (b.kmh - a.kmh) * (b.kN - a.kN); break; }
      return (notch / 4) * kn;
    }
    if (notch < 0 && kmh > 0.3) return (notch / 4) * 280;   // brake effort (regen+air), full ~280 kN
    return 0;
  }

  // ── Central digital speedo: huge number + thin 270° arc (0..DIAL_MAX) ─────
  function speedo(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, kmh: number) {
    const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
    // track
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + sweep);
    ctx.lineWidth = 9; ctx.strokeStyle = STYLE.grid; ctx.lineCap = "round"; ctx.stroke();
    // fill
    const frac = Math.max(0, Math.min(1, kmh / DIAL_MAX));
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + sweep * frac);
    ctx.lineWidth = 9; ctx.strokeStyle = STYLE.accent; ctx.lineCap = "round"; ctx.stroke();
    // minor ticks every 10
    for (let v = 0; v <= DIAL_MAX; v += 10) {
      const a = a0 + (v / DIAL_MAX) * sweep, maj = v % 20 === 0;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 15), cy + Math.sin(a) * (r - 15));
      ctx.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
      ctx.lineWidth = maj ? 2.4 : 1.2; ctx.strokeStyle = STYLE.dim; ctx.stroke();
    }
    // big number
    ctx.fillStyle = STYLE.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `700 ${Math.round(r * 0.92)}px ui-monospace, "SF Mono", Menlo, monospace`;
    ctx.fillText(String(Math.round(kmh)), cx, cy - r * 0.06);
    ctx.font = `600 ${Math.round(r * 0.19)}px -apple-system, system-ui, Arial`;
    ctx.fillStyle = STYLE.dim;
    ctx.fillText("km/h", cx, cy + r * 0.42);
  }

  // ── Combined power/brake lever: vertical, P4..P1 · 0 · B1..B4 ─────────────
  function lever(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, notch: number) {
    const steps = 9, mid = y + h / 2;
    // track
    roundRect(ctx, x + w * 0.30, y, w * 0.40, h, w * 0.18); ctx.fillStyle = STYLE.grid; ctx.fill();
    // centre (0) line
    ctx.strokeStyle = STYLE.dim; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, mid); ctx.lineTo(x + w, mid); ctx.stroke();
    // filled segment from centre toward the notch
    const segH = h / steps;
    for (let n = 4; n >= -4; n--) {
      const ty = y + ((4 - n) / (steps - 1)) * h;
      const on = (n > 0 && notch >= n) || (n < 0 && notch <= n) || (n === 0 && notch === 0);
      ctx.fillStyle = on ? (n > 0 ? STYLE.power : n < 0 ? STYLE.brake : STYLE.accent) : STYLE.off;
      roundRect(ctx, x + w * 0.32, ty - segH * 0.32, w * 0.36, segH * 0.6, 2); ctx.fill();
      ctx.font = "600 13px -apple-system, system-ui, Arial";
      ctx.fillStyle = n === notch ? STYLE.ink : STYLE.dim;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(n > 0 ? "P" + n : n < 0 ? "B" + -n : "0", x + w * 0.74, ty);
    }
    // handle knob
    const hy = y + ((4 - notch) / (steps - 1)) * h;
    ctx.beginPath(); ctx.arc(x + w * 0.50, hy, 9, 0, 7);
    ctx.fillStyle = notch > 0 ? STYLE.power : notch < 0 ? STYLE.brake : STYLE.ink; ctx.fill();
    ctx.strokeStyle = "#0009"; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = "600 12px -apple-system, system-ui, Arial";
    ctx.fillStyle = STYLE.dim; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillText("TRACTION / BRAKE", x + w / 2, y + h + 18);
  }

  // ── Effort bar: centre-zero, traction up (green) / brake down (red) ───────
  function effortBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, kn: number) {
    const mid = y + h / 2;
    roundRect(ctx, x, y, w, h, 4); ctx.fillStyle = STYLE.grid; ctx.fill();
    const frac = Math.max(-1, Math.min(1, kn / DYN_MAX));
    const barH = Math.abs(frac) * (h / 2);
    ctx.fillStyle = kn >= 0 ? STYLE.power : STYLE.brake;
    if (kn >= 0) roundRect(ctx, x, mid - barH, w, barH, 3);
    else roundRect(ctx, x, mid, w, barH, 3);
    ctx.fill();
    ctx.strokeStyle = STYLE.dim; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x - 2, mid); ctx.lineTo(x + w + 2, mid); ctx.stroke();
    ctx.font = "700 15px ui-monospace, Menlo, monospace";
    ctx.fillStyle = STYLE.ink; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillText(String(Math.round(Math.abs(kn))), x + w / 2, y - 8);
    ctx.font = "600 11px -apple-system, system-ui, Arial";
    ctx.fillStyle = STYLE.dim;
    ctx.fillText("kN", x + w / 2, y + h + 15);
  }

  // ── Status tiles (semantics are the sim's) ───────────────────────────────
  function tiles(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, s: HudState) {
    const defs = [
      { t: "TRACT",  c: STYLE.power,    lit: s.notch > 0 },
      { t: "BRAKE",  c: STYLE.brake,    lit: s.notch < 0 },
      { t: "REGEN",  c: STYLE.brakeAmb, lit: s.notch < 0 && s.kmh > 5 },
      { t: "1 kV DC",c: STYLE.accent,   lit: true },
      { t: "STOP",   c: STYLE.power,    lit: s.kmh < 0.5 },
      { t: "TERM",   c: STYLE.brake,    lit: s.atEnd },
    ];
    const cols = 3, rows = 2, tw = w / cols, th = h / rows;
    defs.forEach((d, i) => {
      const tx = x + (i % cols) * tw, ty = y + Math.floor(i / cols) * th;
      roundRect(ctx, tx + 3, ty + 3, tw - 6, th - 6, 4);
      ctx.fillStyle = d.lit ? d.c : STYLE.off; ctx.fill();
      ctx.font = "700 11px -apple-system, system-ui, Arial";
      ctx.fillStyle = d.lit ? "#04121a" : STYLE.dim;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(d.t, tx + tw / 2, ty + th / 2 + 1);
    });
  }

  const PANEL = { x: 16, y: 858, w: 880, h: 208 };

  const hud = {
    panel: PANEL,
    speedo: { dialMax: DIAL_MAX, serviceMax: DIAL_MAX, face: STYLE.screen, needle: STYLE.accent, text: STYLE.ink },
    handle: { powerNotches: 4, brakeNotches: 4, accent: STYLE.power },

    draw(ctx: CanvasRenderingContext2D, s: HudState) {
      sm.kmh = lerp(sm.kmh, s.kmh, 0.14);
      sm.kn  = lerp(sm.kn, effortKN(s.kmh, s.notch), 0.10);

      const { x: px, y: py, w: pw, h: ph } = PANEL;
      ctx.save();
      // console bezel + TFT screen
      roundRect(ctx, px, py, pw, ph, 16); ctx.fillStyle = STYLE.bezel; ctx.fill();
      ctx.strokeStyle = STYLE.bezelHi; ctx.lineWidth = 2; ctx.stroke();
      roundRect(ctx, px + 12, py + 12, pw - 24, ph - 24, 10); ctx.fillStyle = STYLE.screen; ctx.fill();

      // header
      ctx.font = "700 14px -apple-system, system-ui, Arial";
      ctx.fillStyle = STYLE.dim; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText("RhB ABe 8/12  «ALLEGRA»", px + 30, py + 34);
      ctx.strokeStyle = STYLE.accent; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px + 30, py + 42); ctx.lineTo(px + 232, py + 42); ctx.stroke();

      lever(ctx, px + 36, py + 56, 92, 112, s.notch);
      speedo(ctx, px + 330, py + ph / 2 + 6, 74, sm.kmh);
      effortBar(ctx, px + 476, py + 66, 26, 104, sm.kn);
      tiles(ctx, px + 560, py + 60, 300, 116, { kmh: sm.kmh, notch: s.notch, atEnd: s.atEnd });

      ctx.restore();
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";   // engine chrome expects defaults
    },
  };
  return hud;
};
