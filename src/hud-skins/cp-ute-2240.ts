// CP UTE 2240 — what the desk's instruments read, and the cab they sit in.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 2240 - Ficha
// Técnica"): 106 kN starting; 75 kN of electric braking between 10 and 90 km/h and
// 50 kN at 120; 25 kV line; 72 V battery; 10 bar compressor. That the electric brake
// is blended with the air brake is from the accident report on 2284 (GPIAAF F2018/04).
//
// The simulator's own readings: how far the line voltage sags, the cylinder and pipe
// pressures, and that an emergency brake is air alone. The battery stands at the
// 81 V it shows in the photograph, on charge.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

const LINE_KV = 25, CHARGING_V = 81, PIPE_BAR = 5, RESERVOIR_BAR = 10;
const EMERGENCY = -5;
/** Electric braking effort by speed (km/h, kN). */
const ELECTRIC_BRAKE = [[0, 0], [10, 75], [90, 75], [120, 50]] as const;

export interface Readings { kmh: number; kn: number; kv: number; battery: number; cylinder: number; pipe: number; reservoir: number }

const along = (curve: readonly (readonly [number, number])[], kmh: number) => {
  const i = curve.findIndex(([at]) => at >= kmh);
  if (i <= 0) return curve[i < 0 ? curve.length - 1 : 0][1];
  const [[a, from], [b, to]] = [curve[i - 1], curve[i]];
  return from + ((kmh - a) / (b - a)) * (to - from);
};

/** Smoothed as the real ones are. Braking effort is negative: the ring's left half. */
export function createInstruments(P: TrainProfile): (s: HudState) => Readings {
  if (!P.physics.teCurve?.length) throw new Error(`${P.id}: this cab reads physics.teCurve, which the profile does not carry`);
  const pull = P.physics.teCurve.map((c) => [c.kmh, c.kN] as const);
  const now: Readings = { kmh: 0, kn: 0, kv: LINE_KV, battery: CHARGING_V, cylinder: 0, pipe: PIPE_BAR, reservoir: RESERVOIR_BAR };
  const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * k; };
  return (s) => {
    const power = Math.max(0, s.notch) / 4, brake = Math.min(1, Math.max(0, -s.notch) / 4), emergency = s.notch <= EMERGENCY;
    const electric = emergency ? 0 : brake * along(ELECTRIC_BRAKE, s.kmh);
    ease("kmh", s.kmh, 0.12);
    ease("kn", power ? power * along(pull, s.kmh) : -electric, 0.09);
    ease("kv", LINE_KV - now.kn * s.kmh * 0.00012, 0.1);          // sags with the power drawn, rises as it is returned
    ease("pipe", emergency ? 0 : PIPE_BAR - 1.5 * brake, emergency ? 0.12 : 0.05);
    // Air makes up what the electric brake does not give.
    ease("cylinder", 3.8 * brake * (1 - electric / 115), 0.07);
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-ute-2240-cab.ts")).default(P),
});
