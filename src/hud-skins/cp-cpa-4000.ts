// CP CPA 4000 — what the desk's instruments read, and the cab they sit in.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 4000 - Ficha Técnica"):
// 210 kN starting effort; 165 kN of dynamic braking between 15 and 92 km/h and 72 kN at
// 220; 1.15 m/s² mean service braking; two transformers on a 25 kV line; a 127 V charger.
// The display names its own columns: efforts in per cent, line voltage and current by
// transformer. Photographed standing with the brake column at 44 %, the train had 1.8 bar
// in the cylinders and 4.1 in the pipe, so the brake column shows what the lever asks for.
//
// The simulator's own readings: traction as a share of the starting effort; which air hand
// is which; the efficiency behind the current; how far the line sags; when the compressor
// cuts in; and three lamps of the panel (red: brakes on, amber: the safety device, green:
// doors closed). The set-speed lever stays at rest, as nothing here holds a speed.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

export const DYNAMIC_KN = 165, FULL_CYLINDER_BAR = 4;
const FADES_FROM_KMH = 15, FULL_TO_KMH = 92, SERVICE_MS2 = 1.15, SEATS_FULL_T = 25;
const LINE_KV = 25, TRANSFORMERS = 2, EFFICIENCY = 0.85, AT_REST_A = 3, CHARGING_V = 126, PIPE_BAR = 5;
const COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [8.5, 10];

export interface Readings {
  kmh: number;
  /** Per cent of the starting effort, and of a full service brake. */
  traction: number; braking: number;
  /** Line voltage (kV), and the current each transformer draws or returns (A). */
  kilovolts: number; amps: number; battery: number;
  /** Brake cylinders, brake pipe and main reservoir (bar). */
  cylinder: number; pipe: number; reservoir: number;
}

/** The dynamic brake's best at a speed: fading out near a stand, held to its power above 92 km/h. */
export const dynamicKN = (kmh: number) => DYNAMIC_KN * Math.min(1, kmh / FADES_FROM_KMH, (FULL_TO_KMH / Math.max(kmh, 1)) ** 0.95);

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(P: TrainProfile): (s: HudState, dt?: number) => Readings {
  const curve = P.physics.teCurve, { startingTE_kN: startKN, massT } = P.spec;
  if (!curve?.length || !startKN || !massT) throw new Error(`${P.id}: this cab reads physics.teCurve, spec.startingTE_kN and spec.massT, which the profile does not carry`);
  const pulling = (kmh: number) => {
    const i = curve.findIndex((c) => c.kmh >= kmh);
    if (i <= 0) return curve[i < 0 ? curve.length - 1 : 0].kN;
    const [a, b] = [curve[i - 1], curve[i]];
    return a.kN + ((kmh - a.kmh) / (b.kmh - a.kmh)) * (b.kN - a.kN);
  };
  const serviceKN = (massT + SEATS_FULL_T) * SERVICE_MS2;

  const now: Readings = { kmh: 0, traction: 0, braking: 0, kilovolts: LINE_KV, amps: AT_REST_A, battery: CHARGING_V, cylinder: 0, pipe: PIPE_BAR, reservoir: 9.3 };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: keyof Readings, to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, demand = Math.min(1, Math.max(0, -s.notch) / 4), kN = (Math.max(0, s.notch) / 4) * pulling(s.kmh);
    // Air makes up what the motors do not; an emergency brakes on air alone.
    const wanted = demand * serviceKN, dynamic = emergency ? 0 : Math.min(wanted, dynamicKN(s.kmh));
    ease("kmh", s.kmh, 0.12);
    ease("traction", (100 * kN) / startKN, 0.09);
    ease("braking", 100 * demand, 0.12);

    const lineKW = (kN * s.kmh) / 3.6 / EFFICIENCY - ((dynamic * s.kmh) / 3.6) * EFFICIENCY;
    ease("amps", Math.abs(lineKW / LINE_KV / TRANSFORMERS + AT_REST_A), 0.1);
    ease("kilovolts", LINE_KV - (1.3 * lineKW) / 4000, 0.1);
    const before = now.cylinder;
    ease("cylinder", emergency ? FULL_CYLINDER_BAR : (FULL_CYLINDER_BAR * (wanted - dynamic)) / serviceKN, 0.07);
    ease("pipe", emergency ? 0 : demand ? PIPE_BAR - 0.4 - 1.1 * demand : PIPE_BAR, emergency ? 0.12 : 0.05);

    now.reservoir -= Math.max(0, now.cylinder - before) * 0.12 + 0.0015 * dt;
    if (now.reservoir < COMPRESSOR_BAR[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_BAR[1]) pumping = false;
    if (pumping) now.reservoir += 0.05 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-cpa-4000-cab.ts")).default(P),
});
