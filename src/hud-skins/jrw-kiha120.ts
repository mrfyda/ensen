// JR West KiHa 120 — what the desk's instruments read, and the cab they sit in.
//
// An automatic air brake: letting air out of its pipe brakes, by two and a half times as much in the cylinders. The pipe stands at 490 kPa, where the
// photographs of the cab have it (blender/jrw-kiha120/cab.py), as do the coloured marks of its gauge; the reservoir's red mark is at 690 to 780.
// The names of the valve's five positions are a hobbyist's, who wrote a simulator's add-on of this train: https://kty-bvememo.hatenablog.jp/entry/dc120
//
// The simulator's own: how much air each notch lets out, how fast all this goes, and which lamps burn when.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

export const PIPE_KPA = 490, FULL_REDUCTION_KPA = 140, LEAST_REDUCTION_KPA = 50, CYLINDER_PER_PIPE = 2.5, EMERGENCY_CYLINDER_KPA = 440, COMPRESSOR_KPA: [cutIn: number, cutOut: number] = [690, 780];
/** How near the pipe has to be to what is asked before the handle is laid over to keep it there. */
const NEAR_KPA = 4;

export type Valve = "release" | "hold" | "lap" | "service" | "emergency";
export type Stage = "converter" | "neutral" | "direct";
export interface Readings {
  kmh: number;
  /** Pressures (kPa): main reservoir, equalising reservoir, brake pipe, brake cylinder. */
  reservoir: number; equalising: number; pipe: number; cylinder: number;
  /** Where the handle of the brake valve is laid to get there. */
  valve: Valve;
  stage: Stage;
}

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(P: TrainProfile): (s: HudState, dt?: number) => Readings {
  const converterTo = P.sound?.engine?.stages?.[0].toKmh;
  if (!converterTo) throw new Error(`${P.id}: this cab reads sound.engine.stages, which the profile does not carry`);
  const now: Readings = { kmh: 0, reservoir: 735, equalising: PIPE_KPA, pipe: PIPE_KPA, cylinder: 0, valve: "release", stage: "neutral" };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: "kmh" | "equalising" | "pipe" | "cylinder", to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, step = Math.min(4, Math.max(0, -s.notch));
    const asked = emergency ? 0 : PIPE_KPA - (step && LEAST_REDUCTION_KPA + ((step - 1) / 3) * (FULL_REDUCTION_KPA - LEAST_REDUCTION_KPA));
    now.valve = emergency ? "emergency" : now.equalising > asked + NEAR_KPA ? "service" : !step ? "release" : now.equalising < asked - NEAR_KPA ? "hold" : "lap";
    now.stage = s.notch <= 0 ? "neutral" : s.kmh < converterTo ? "converter" : "direct";
    ease("kmh", s.kmh, 0.12);
    ease("equalising", asked, emergency ? 0.1 : 0.045);
    const before = now.pipe;
    ease("pipe", emergency ? 0 : now.equalising, emergency ? 0.12 : 0.09);
    ease("cylinder", emergency ? EMERGENCY_CYLINDER_KPA : CYLINDER_PER_PIPE * (PIPE_KPA - now.pipe), 0.07);
    // Filling the pipe again takes its air from the reservoir.
    now.reservoir -= Math.max(0, now.pipe - before) * 0.08 + 0.12 * dt;
    if (now.reservoir < COMPRESSOR_KPA[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_KPA[1]) pumping = false;
    if (pumping) now.reservoir += 4 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/jrw-kiha120-cab-blender.ts")).default(P),
});
