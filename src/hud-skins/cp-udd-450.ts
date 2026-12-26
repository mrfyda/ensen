// CP UDD 450 — what the desk's instruments read, and the cab they sit in.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 0450 - Ficha Técnica"):
// a speedometer to 140 km/h, electropneumatic brake, and a retarder in the transmission
// that gives at most 2250 kgf, at 70 km/h. The photograph shows the unit parked, its
// cylinders at 4.0 and 4.4 bar, its pipe empty and its reservoir at 9 bar.
//
// The simulator's own readings: that those are the full brake pressures; which gauge
// hand is which, and that the unnamed gauge shows pipe and reservoir; that a service
// brake leaves the pipe charged; how the retarder's effort rises and falls round its
// peak; and when the compressor cuts in.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

export const RETARDER_KN = 22.1, RETARDER_AT_KMH = 70, FULL_CYLINDER_BAR = [4.0, 4.4] as const;
const PIPE_BAR = 5, COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [8, 9.5], EMERGENCY = -5;

export interface Readings {
  kmh: number;
  /** The red and the white hand of the brake cylinder gauge (bar). */
  cylinderRed: number; cylinderWhite: number;
  pipe: number; reservoir: number;
}

/** The retarder's braking effort (kN): it needs speed to grip, and is held to its power above its peak. */
export const retarder = (kmh: number) => RETARDER_KN * (kmh < RETARDER_AT_KMH ? (kmh / RETARDER_AT_KMH) ** 2 : RETARDER_AT_KMH / kmh);

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(P: TrainProfile): (s: HudState, dt?: number) => Readings {
  if (!P.spec.massT) throw new Error(`${P.id}: this cab reads spec.massT, which the profile does not carry`);
  const fullBrakeKN = P.spec.massT * P.physics.maxBrake;
  const now: Readings = { kmh: 0, cylinderRed: 0, cylinderWhite: 0, pipe: PIPE_BAR, reservoir: 9 };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= EMERGENCY, brake = Math.min(1, Math.max(0, -s.notch) / 4);
    // Air makes up what the retarder does not give; an emergency is air alone.
    const air = emergency ? 1 : Math.max(0, 0.9 * brake - (brake * retarder(s.kmh)) / fullBrakeKN);
    const before = now.cylinderRed;
    ease("kmh", s.kmh, 0.12);
    ease("cylinderRed", FULL_CYLINDER_BAR[0] * air, 0.07);
    ease("cylinderWhite", FULL_CYLINDER_BAR[1] * air, 0.055);
    ease("pipe", emergency ? 0 : PIPE_BAR, emergency ? 0.12 : 0.03);

    now.reservoir -= Math.max(0, now.cylinderRed - before) * 0.12 + 0.0015 * dt;
    if (now.reservoir < COMPRESSOR_BAR[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_BAR[1]) pumping = false;
    if (pumping) now.reservoir += 0.05 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-udd-450-cab.ts")).default(P),
});
