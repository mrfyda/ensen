// CP LE 5600 — what the desk's instruments read, and the cab they sit in.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 5600 - Ficha Técnica"):
// 330 kN starting, 170 kN of electric braking from 10 to 118.6 km/h, 5600 kW, 25 kV line.
// The effort dial is marked to 320 kN pulling and 180 kN braking, and is read as the whole
// locomotive's. The air gauges stand in the photograph at 2.9 bar on both upper-left
// hands, 4.1 and 7.6 bar on the next pair, and 4.9 bar on the lower one.
//
// The simulator's own reading, as no source explains them: that those are the two bogies'
// brake cylinders, the brake pipe and main reservoir, and the driver's brake pressure; that
// the effort dial's red marker is the effort asked for; every pressure between empty and
// full; how far the line sags; and when the compressor cuts in. The speed dial's red
// marker, taken for a preset speed, stays at 0: no speed control is modelled.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

export const BRAKE_KN = 170;
const BRAKE_KMH: [from: number, to: number] = [10, 118.6];
const LINE_KV = 25, FULL_CYLINDER_BAR = 3.8, PIPE_BAR = 5, COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [7.5, 9];

export interface Readings {
  kmh: number;
  /** Effort of the whole locomotive, asked for and given (kN): positive pulling, negative braking. */
  asked: number; effort: number;
  kilovolts: number;
  /** Brake cylinders of the leading and trailing bogie, brake pipe, driver's brake, main reservoir (bar). */
  cylinderA: number; cylinderB: number; pipe: number; regulated: number; reservoir: number;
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
  const braking = (kmh: number) => BRAKE_KN * Math.min(1, kmh / BRAKE_KMH[0], BRAKE_KMH[1] / Math.max(kmh, 1));

  const now: Readings = { kmh: 0, asked: 0, effort: 0, kilovolts: LINE_KV, cylinderA: 0, cylinderB: 0, pipe: PIPE_BAR, regulated: PIPE_BAR, reservoir: 8.6 };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, brake = Math.min(1, Math.max(0, -s.notch) / 4), power = Math.max(0, s.notch) / 4;
    const electric = emergency ? 0 : braking(s.kmh) * brake;
    ease("kmh", s.kmh, 0.12);
    ease("asked", emergency ? 0 : power ? power * pulling(s.kmh) : -BRAKE_KN * brake, 0.25);
    ease("effort", power ? power * pulling(s.kmh) : -electric, 0.07);

    // The line sags as the locomotive draws power and rises as it returns it.
    ease("kilovolts", LINE_KV - (1.4 * now.effort * s.kmh) / 3.6 / powerKW, 0.1);

    // The locomotive's own cylinders fill only for what its motors do not brake; the pipe drops for the coaches.
    const air = emergency ? 1 : brake * (1 - 0.9 * (brake ? electric / (BRAKE_KN * brake) : 0)), before = now.cylinderA;
    ease("cylinderA", FULL_CYLINDER_BAR * air, 0.07);
    ease("cylinderB", FULL_CYLINDER_BAR * air * 0.97, 0.055);
    ease("regulated", emergency ? 0 : PIPE_BAR - 1.5 * brake, emergency ? 0.12 : 0.09);
    ease("pipe", emergency ? 0 : PIPE_BAR - 1.5 * brake, emergency ? 0.12 : 0.04);

    now.reservoir -= Math.max(0, now.cylinderA - before) * 0.12 + 0.002 * dt;
    if (now.reservoir < COMPRESSOR_BAR[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_BAR[1]) pumping = false;
    if (pumping) now.reservoir += 0.05 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-le-5600-cab.ts")).default(P),
});
