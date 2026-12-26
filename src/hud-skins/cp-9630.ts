// CP 9630 — what the desk's instruments read, and the cab they sit in.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 9630 - Ficha Técnica"):
// 75 kN starting effort, a 10 bar compressor and no dynamic brake, so all braking is
// on air. In the cab photograph the brake pipe stands empty and the cylinders at
// 2.5 bar, which is taken as their full pressure.
//
// The simulator's own reading, as no source explains them: that the dial ahead shows
// speed and the one on the slanted panel tractive effort, from nothing to the
// datasheet's 75 kN; that the pipe runs at 5 bar and drops 1.5 in a full service
// brake; and when the compressor cuts in.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

const PIPE_BAR = 5, SERVICE_DROP_BAR = 1.5, COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [8, 10];
export const FULL_CYLINDER_BAR = 2.5;

export interface Readings {
  kmh: number;
  /** Tractive effort (kN). */
  effort: number;
  /** Brake cylinders, brake pipe, main reservoir (bar). */
  cylinder: number; pipe: number; reservoir: number;
}

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(P: TrainProfile): (s: HudState, dt?: number) => Readings {
  const curve = P.physics.teCurve;
  if (!curve?.length) throw new Error(`${P.id}: this cab reads physics.teCurve, which the profile does not carry`);
  const pulling = (kmh: number) => {
    const i = curve.findIndex((c) => c.kmh >= kmh);
    if (i < 0) return curve[curve.length - 1].kN;
    if (i === 0) return curve[0].kN;
    const [a, b] = [curve[i - 1], curve[i]];
    return a.kN + ((kmh - a.kmh) / (b.kmh - a.kmh)) * (b.kN - a.kN);
  };

  const now: Readings = { kmh: 0, effort: 0, cylinder: 0, pipe: PIPE_BAR, reservoir: 8.8 };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, brake = Math.min(1, Math.max(0, -s.notch) / 4);
    ease("kmh", s.kmh, 0.12);
    ease("effort", (pulling(s.kmh) * Math.max(0, s.notch)) / 4, 0.09);
    ease("pipe", emergency ? 0 : PIPE_BAR - SERVICE_DROP_BAR * brake, emergency ? 0.12 : 0.05);

    // Filling the cylinders draws on the reservoir until the compressor makes it up.
    const before = now.cylinder;
    ease("cylinder", FULL_CYLINDER_BAR * (emergency ? 1 : brake), emergency ? 0.1 : 0.06);
    now.reservoir -= Math.max(0, now.cylinder - before) * 0.14 + 0.0015 * dt;
    if (now.reservoir < COMPRESSOR_BAR[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_BAR[1]) pumping = false;
    if (pumping) now.reservoir += 0.05 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-9630-cab.ts")).default(P),
});
