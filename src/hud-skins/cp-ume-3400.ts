// CP UME 3400 — what the desk's instruments read, and the cab they sit in.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 3400 - Ficha Técnica"):
// electric braking of 160 kN from 42.8 down to 10 km/h, falling to 48.9 kN at 140, which is
// the same power throughout. The motors brake first and air makes up the rest (the same
// site's PDF on the series). The desk has no dial for effort or line voltage.
//
// The simulator's own reading, as no source gives them: that full service asks for the
// electric brake's whole 160 kN, the cylinder pressures between empty and full, how far the
// brake pipe drops, and when the compressor cuts in. In the photo the train stands with
// 1.6 bar in its cylinders, 5 in the pipe and 9 in the reservoir.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

export const BRAKE_KN = 160;
const REGEN_FROM_KMH = 10, REGEN_FULL_TO_KMH = 42.8, FULL_CYLINDER_BAR = 3.8, PIPE_BAR = 5, COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [8, 9.5];

/** The most the motors can hold back at a speed (kN). */
export const electricBrake = (kmh: number) => BRAKE_KN * Math.min(1, kmh / REGEN_FROM_KMH, REGEN_FULL_TO_KMH / Math.max(kmh, 1));

export interface Readings {
  kmh: number;
  /** Brake cylinders, brake pipe ("conduta geral") and main reservoir ("conduta principal") (bar). */
  cylinder: number; pipe: number; reservoir: number;
}

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(): (s: HudState, dt?: number) => Readings {
  const now: Readings = { kmh: 0, cylinder: 0, pipe: PIPE_BAR, reservoir: 9 };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, brake = Math.min(1, Math.max(0, -s.notch) / 4);
    ease("kmh", s.kmh, 0.12);
    // An emergency vents the pipe and brakes on air alone.
    const asked = brake * BRAKE_KN, air = emergency ? 1 : (asked - Math.min(asked, electricBrake(s.kmh))) / BRAKE_KN, before = now.cylinder;
    ease("cylinder", FULL_CYLINDER_BAR * air, 0.07);
    ease("pipe", emergency ? 0 : PIPE_BAR - 1.5 * brake, emergency ? 0.12 : 0.05);

    now.reservoir -= Math.max(0, now.cylinder - before) * 0.12 + 0.0015 * dt;
    if (now.reservoir < COMPRESSOR_BAR[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_BAR[1]) pumping = false;
    if (pumping) now.reservoir += 0.05 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-ume-3400-cab.ts")).default(P),
});
