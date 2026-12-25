// CP UTE 3150 — what the desk's instruments read, and the cab they sit in.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 3250 - Ficha
// Técnica"): 320 A per motor bogie starting, 300 A braking; electric braking from
// 5 km/h up; 1500 V line; 10 bar compressor.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

const START_A = 320, BRAKE_A = 300, BRAKE_FROM_KMH = 5, LINE_V = 1500;

export interface Readings { kmh: number; amps: number; volts: number; cylinder: number; pipe: number; reservoir: number }

/** Smoothed as the real needles are. Braking current is negative: the meter's left half. */
export function createInstruments(P: TrainProfile): (s: HudState) => Readings {
  const curve = P.physics.teCurve;
  if (!curve?.length) throw new Error(`${P.id}: this cab reads physics.teCurve, which the profile does not carry`);
  /** Share of the starting effort still available. A series motor's current falls with its effort. */
  const share = (kmh: number) => {
    const i = curve.findIndex((c) => c.kmh >= kmh);
    if (i < 0) return curve[curve.length - 1].kN / curve[0].kN;
    if (i === 0) return 1;
    const [a, b] = [curve[i - 1], curve[i]];
    return (a.kN + ((kmh - a.kmh) / (b.kmh - a.kmh)) * (b.kN - a.kN)) / curve[0].kN;
  };
  const now: Readings = { kmh: 0, amps: 0, volts: LINE_V, cylinder: 0, pipe: 5, reservoir: 9 };
  const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * k; };
  return (s) => {
    const power = Math.max(0, s.notch) / 4, brake = Math.min(1, Math.max(0, -s.notch) / 4);
    const amps = power ? START_A * power * share(s.kmh) : s.kmh > BRAKE_FROM_KMH ? -BRAKE_A * brake : 0;
    ease("kmh", s.kmh, 0.12);
    ease("amps", amps, 0.09);
    ease("volts", LINE_V - now.amps * 0.25, 0.1);                 // sags as it draws, rises as it returns
    ease("pipe", 5 - 1.5 * brake, 0.05);
    ease("cylinder", 3.8 * brake * (s.kmh > BRAKE_FROM_KMH ? 0.35 : 1), 0.07);
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-ute-3150-cab.ts")).default(P),
});
