// CP 0350 — what the Allan railcar's desk reads, and the cab it sits in.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 0350 - Ficha
// Técnica"): an electric brake of 146 kW at most, blended with SAB-WABCO's
// electropneumatic one, and 52.8 t in working order.
//
// The simulator's own, as nothing names the gauges: that they read, left to right, the
// brake cylinders, the brake pipe and the main reservoir, a bar to each mark; the
// pressures between empty and full; the speed below which the electric brake lets go;
// and when the compressor cuts in. In the photograph they stand at 0, 4 and 7½ bar.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

export const ELECTRIC_BRAKE_KW = 146, FULL_CYLINDER_BAR = 3.8, PIPE_BAR = 5, COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [7, 8.5];
const FADES_BELOW_KMH = 15;

/** Speed (km/h), then brake cylinders, brake pipe and main reservoir (bar). */
export interface Readings { kmh: number; cylinder: number; pipe: number; reservoir: number }

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(P: TrainProfile): (s: HudState, dt?: number) => Readings {
  const { massT } = P.spec, { maxBrake } = P.physics;
  if (!massT) throw new Error(`${P.id}: this cab reads spec.massT, which the profile does not carry`);
  /** Share of a braking force (kN) that the motors can give at this speed. */
  const electricShare = (kmh: number, wanted: number) =>
    Math.min(1, (ELECTRIC_BRAKE_KW * Math.min(1, kmh / FADES_BELOW_KMH) ** 2) / (Math.max(kmh, 1) / 3.6) / wanted);

  const now: Readings = { kmh: 0, cylinder: 0, pipe: PIPE_BAR, reservoir: 7.6 };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, brake = Math.min(1, Math.max(0, -s.notch) / 4);
    ease("kmh", s.kmh, 0.12);
    // Air makes up what the motors do not; an emergency vents the pipe and brakes on air alone.
    const air = emergency ? 1 : brake && brake * (1 - electricShare(s.kmh, massT * maxBrake * brake));
    const before = now.cylinder;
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
  cab: async () => (await import("../unit-models/cp-0350-cab.ts")).default(P),
});
