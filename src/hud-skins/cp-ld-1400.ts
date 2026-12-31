// CP LD 1400 — what the desk's instruments read, and the cab they sit in.
//
// Off the photograph: the speed dial runs to 120 km/h with its red line at 105, the
// ammeter to 1000 A in green, yellow and red, the air gauges to 10 and to 6 kg/cm², and the
// vacuum gauge to 76 cm. Off the datasheet (trainlogistic.com, "Série 1400 - Ficha
// Técnica"): 105 km/h, the pull at rest, at 19 km/h and at 105, no electric brake, and a
// brake that works on air or on vacuum. The photograph's six-bar gauge stands at 3.5, which
// is what a brake pipe falls to at full service, so that is the gauge it is taken for.
//
// The simulator's own readings, as no source explains them: the current for a given pull,
// fixed so that the datasheet's continuous 139 kN sits at the end of the green; which of the
// two ten-bar gauges is the brake cylinder's (the upper) and which the main reservoir's; the
// cylinder pressures between empty and full; and when the compressor cuts in. The vacuum
// hands rest at nothing, as photographed, because these coaches brake on air.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

export const PIPE_BAR = 5, SERVICE_BAR = 3.5, CONTINUOUS_KN = 139.3, GREEN_TO_A = 620;
const FULL_CYLINDER_BAR = 3.8, COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [7, 8.5];

export interface Readings {
  kmh: number;
  /** Traction current (A). */
  amps: number;
  /** Brake pipe, the locomotive's brake cylinders and its main reservoir (bar). */
  pipe: number; cylinder: number; reservoir: number;
}

/** A series motor pulls with rather more than the current, until its iron fills. */
export const ampsFor = (kN: number) => GREEN_TO_A * (Math.max(0, kN) / CONTINUOUS_KN) ** 0.75;

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(P: TrainProfile): (s: HudState, dt?: number) => Readings {
  const curve = P.physics.teCurve;
  if (!curve?.length) throw new Error(`${P.id}: this cab reads physics.teCurve, which the profile does not carry`);
  const pulling = (kmh: number) => {
    const i = curve.findIndex((c) => c.kmh >= kmh);
    if (i <= 0) return curve[i < 0 ? curve.length - 1 : 0].kN;
    const [a, b] = [curve[i - 1], curve[i]];
    return a.kN + ((kmh - a.kmh) / (b.kmh - a.kmh)) * (b.kN - a.kN);
  };
  const now: Readings = { kmh: 0, amps: 0, pipe: PIPE_BAR, cylinder: 0, reservoir: 8 };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, brake = Math.min(1, Math.max(0, -s.notch) / 4);
    ease("kmh", s.kmh, 0.12);
    ease("amps", s.notch > 0 ? ampsFor((pulling(s.kmh) * Math.min(4, s.notch)) / 4) : 0, 0.06);
    ease("pipe", emergency ? 0 : PIPE_BAR - (PIPE_BAR - SERVICE_BAR) * brake, emergency ? 0.12 : 0.05);
    const before = now.cylinder;
    ease("cylinder", FULL_CYLINDER_BAR * brake, emergency ? 0.09 : 0.05);

    now.reservoir -= Math.max(0, now.cylinder - before) * 0.15 + 0.002 * dt;
    if (now.reservoir < COMPRESSOR_BAR[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_BAR[1]) pumping = false;
    if (pumping) now.reservoir += 0.05 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async (trip) => (await import("../unit-models/cp-ld-1400-cab.ts")).default(P, trip),
  cabKind: async (trip) => ((await import("../unit-models/cp-ld-1400.ts")).longHoodLeads(trip) ? "-turned" : ""),
});
