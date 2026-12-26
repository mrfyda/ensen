// CP UTD 592 — what the desk's instruments read, and the cab they sit in.
//
// No datasheet was found. The two speedometers' scales, 0 to 140 and 0 to 150 km/h, are
// read off the cab photograph, and the series is limited to 140 km/h by CP. That the
// brake is air alone is from the Spanish Wikipedia's account of the rebuild.
//
// The simulator's own readings, as no source explains them: that the second large dial
// counts the engines' revolutions (another 592 cab, drawn for a simulator, has a rev
// counter, but does not say where) and that they follow the handle; that the small
// gauges are the two bogies' cylinders above, brake pipe and main reservoir below; the
// pressures; and when the compressor cuts in.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

/** Where the second dial's hand stands in the photograph, the train at a platform with its engines running. */
export const IDLE = 0.37;
const FULL = 0.92, FULL_CYLINDER_BAR = 3.8, PIPE_BAR = 5, COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [7.5, 9];

export interface Readings {
  kmh: number;
  /** Engine speed as a share of the dial. */
  revs: number;
  /** Brake cylinders of the leading and trailing bogie, brake pipe, main reservoir (bar). */
  cylinderA: number; cylinderB: number; pipe: number; reservoir: number;
}

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(P: TrainProfile): (s: HudState, dt?: number) => Readings {
  const top = P.physics.maxSpeed;
  const now: Readings = { kmh: 0, revs: IDLE, cylinderA: 0, cylinderB: 0, pipe: PIPE_BAR, reservoir: 8.4 };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, brake = Math.min(1, Math.max(0, -s.notch) / 4), power = Math.min(1, Math.max(0, s.notch) / 4);
    ease("kmh", Math.min(s.kmh, top + 10), 0.12);
    // Heavy flywheels: they gain speed slowly and lose it more slowly still.
    const want = IDLE + (FULL - IDLE) * power;
    ease("revs", want, want > now.revs ? 0.015 : 0.012);

    const before = now.cylinderA, air = emergency ? 1 : brake;
    ease("cylinderA", FULL_CYLINDER_BAR * air, emergency ? 0.09 : 0.05);
    ease("cylinderB", FULL_CYLINDER_BAR * air * 0.95, emergency ? 0.08 : 0.042);
    ease("pipe", emergency ? 0 : PIPE_BAR - 1.5 * brake, emergency ? 0.12 : 0.05);

    now.reservoir -= Math.max(0, now.cylinderA - before) * 0.12 + 0.0015 * dt;
    if (now.reservoir < COMPRESSOR_BAR[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_BAR[1]) pumping = false;
    if (pumping) now.reservoir += 0.05 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-utd-592-cab.ts")).default(P),
});
