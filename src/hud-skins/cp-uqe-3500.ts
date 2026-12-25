// CP UQE 3500 — what the desk's instruments read, and the cab they sit in.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 3500 - Ficha
// Técnica"): 305.6 kN starting effort, 187.2 kN electric braking from 95 down to
// 10 km/h, 25 kV line, 10 bar compressors. The effort dial's red marks, 76 and
// 47 kN, are a quarter of those two efforts: it shows one of the four motor bogies.
//
// The simulator's own reading, as no source explains them: that the lever beside the
// yellow and red wedge brakes and the other one pulls; which air hand is which (at rest
// in the photo the upper pair stand at 2.4 and 3.3 bar, the lower at 2.6 and 8.5); the
// cylinder pressures between empty and full; how far the line sags; and when the
// compressor cuts in.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

export const MOTOR_BOGIES = 4, BRAKE_KN = 187.2;
const REGEN_FROM_KMH = 10, REGEN_FULL_TO_KMH = 95, LINE_KV = 25, FULL_CYLINDER_BAR = 3.8, PIPE_BAR = 5, COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [8, 10];

export interface Readings {
  kmh: number;
  /** One motor bogie's effort (kN): positive pulling, negative braking. */
  effort: number;
  kilovolts: number;
  /** Brake cylinders of the leading and trailing bogie, brake pipe, main reservoir (bar). */
  cylinderA: number; cylinderB: number; pipe: number; reservoir: number;
}

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(P: TrainProfile): (s: HudState, dt?: number) => Readings {
  const curve = P.physics.teCurve, powerKW = P.spec.powerKW;
  if (!curve?.length || !powerKW) throw new Error(`${P.id}: this cab reads physics.teCurve and spec.powerKW, which the profile does not carry`);
  const pulling = (kmh: number) => {
    const i = curve.findIndex((c) => c.kmh >= kmh);
    if (i < 0) return curve[curve.length - 1].kN;
    if (i === 0) return curve[0].kN;
    const [a, b] = [curve[i - 1], curve[i]];
    return a.kN + ((kmh - a.kmh) / (b.kmh - a.kmh)) * (b.kN - a.kN);
  };
  /** Full electric braking: level between its two speeds, held to that power above, fading out below. */
  const braking = (kmh: number) => BRAKE_KN * Math.min(1, kmh / REGEN_FROM_KMH, REGEN_FULL_TO_KMH / Math.max(kmh, 1));

  const now: Readings = { kmh: 0, effort: 0, kilovolts: LINE_KV, cylinderA: 0, cylinderB: 0, pipe: PIPE_BAR, reservoir: 9.4 };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, brake = Math.min(1, Math.max(0, -s.notch) / 4);
    const electric = emergency ? 0 : braking(s.kmh) * brake;
    ease("kmh", s.kmh, 0.12);
    ease("effort", (s.notch > 0 ? (pulling(s.kmh) * s.notch) / 4 : -electric) / MOTOR_BOGIES, 0.09);

    // The line sags as the train draws power and rises as it returns it.
    const drawn = (now.effort * MOTOR_BOGIES * s.kmh) / 3.6 / powerKW;
    ease("kilovolts", LINE_KV - 1.2 * drawn, 0.1);

    // Air makes up what the motors do not; an emergency vents the pipe and brakes on air alone.
    const air = emergency ? 1 : brake * (1 - 0.8 * (brake ? electric / (BRAKE_KN * brake) : 0));
    const before = now.cylinderA;
    ease("cylinderA", FULL_CYLINDER_BAR * air, 0.07);
    ease("cylinderB", FULL_CYLINDER_BAR * air * 0.95, 0.055);
    ease("pipe", emergency ? 0 : PIPE_BAR - 1.5 * brake, emergency ? 0.12 : 0.05);

    now.reservoir -= Math.max(0, now.cylinderA - before) * 0.12 + 0.0015 * dt;
    if (now.reservoir < COMPRESSOR_BAR[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_BAR[1]) pumping = false;
    if (pumping) now.reservoir += 0.05 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-uqe-3500-cab.ts")).default(P),
});
