// CP LE 2600 — what the desk's instruments read, and the cab they sit in.
//
// The wheel is not a throttle. Its scale reads "0", "–", "STOP" and on, under
// "TRACÇÃO", and CP's drawing of the cab calls it "volante de manipulador" and the dial
// beside it "repetidor de posições": it tells a 32-step tap changer to run down, hold or
// run up. So a power step here asks for an effort, the tap changer climbs to it, and the
// wheel goes back to STOP. The rim of the wheel is the dead-man's ring.
//
// Limits from the series' datasheet (trainlogistic.com, "Série 2600 - Ficha Técnica"):
// two motors, 1600 A starting, 32 taps, 25 kV, no electric brake; pull from the profile.
// Volts at the motor then follow from pull and speed, and reach the top tap at 90 km/h,
// where the datasheet has the motors at their continuous rating (89 km/h).
//
// The simulator's own: how fast the taps change; that current goes with pull until the
// top tap and with power above it, where the field is weakened; how far line and battery
// sag; the battery's 72 V; the air pressures, though the photo's needles agree with them;
// and when the compressor cuts in.

import type { TrainProfile } from "../../schemas/types.js";
import type { HudSkin, HudState } from "../content/trains.ts";

export const TAPS = 32, START_KA = 1.6, TOP_TAP_KV = 1.65;
const MOTORS = 2, MOTOR_OHMS = 0.04, LINE_KV = 25, BATTERY_V = 72, TAPS_PER_S = 4;
const PIPE_BAR = 5, FULL_SERVICE_DROP_BAR = 1.5, FULL_CYLINDER_BAR = 3.8, COMPRESSOR_BAR: [cutIn: number, cutOut: number] = [7.2, 9];

/** Where the wheel stands: off, taps running down, holding, taps running up. */
export type Wheel = "0" | "-" | "stop" | "+";

export interface Readings {
  kmh: number;
  /** Where the tap changer is, 0 to 32. */
  tap: number;
  /** Line and traction motor volts (kV), each motor's current (kA), battery (V). */
  lineKv: number; motorKv: number; motorKa: number; battery: number;
  /** Brake pipe, equalising reservoir, main reservoir, brake cylinders (bar). */
  pipe: number; equalising: number; reservoir: number; cylinder: number;
  /** How much the field is weakened, 0 to 1. */
  shunt: number;
  wheel: Wheel;
  /** The brake lever: 1 letting air out to brake, -1 releasing, 0 let go. */
  brakeLever: -1 | 0 | 1;
}

/** Smoothed as the real needles are, whatever the frame rate. */
export function createInstruments(P: TrainProfile): (s: HudState, dt?: number) => Readings {
  const curve = P.physics.teCurve, startKN = P.spec.startingTE_kN;
  if (!curve?.length || !startKN) throw new Error(`${P.id}: this cab reads physics.teCurve and spec.startingTE_kN, which the profile does not carry`);
  const pulling = (kmh: number) => {
    const i = curve.findIndex((c) => c.kmh >= kmh);
    if (i < 0) return curve[curve.length - 1].kN;
    if (i === 0) return curve[0].kN;
    const [a, b] = [curve[i - 1], curve[i]];
    return a.kN + ((kmh - a.kmh) / (b.kmh - a.kmh)) * (b.kN - a.kN);
  };

  const now: Readings = {
    kmh: 0, tap: 0, lineKv: LINE_KV, motorKv: 0, motorKa: 0, battery: BATTERY_V,
    pipe: PIPE_BAR, equalising: PIPE_BAR, reservoir: 8.4, cylinder: 0, shunt: 0, wheel: "0", brakeLever: 0,
  };
  let pumping = false;
  return (s, dt = 1 / 60) => {
    /** `k` is the share of the gap closed in a sixtieth of a second. */
    const ease = (key: "kmh" | "lineKv" | "motorKv" | "motorKa" | "pipe" | "equalising" | "cylinder" | "shunt", to: number, k: number) => { now[key] += (to - now[key]) * (1 - (1 - k) ** (dt * 60)); };
    const emergency = s.notch <= -5, brake = Math.min(1, Math.max(0, -s.notch) / 4), power = Math.max(0, s.notch) / 4;
    ease("kmh", s.kmh, 0.12);

    const kN = power * pulling(s.kmh), ms = s.kmh / 3.6;
    let kA = (START_KA * kN) / startKN, kV = MOTOR_OHMS * kA + (startKN / (MOTORS * START_KA)) * ms / 1000;
    const weak = kV > TOP_TAP_KV;
    if (weak) { kV = TOP_TAP_KV; kA = Math.max(kA, (kN * ms) / (MOTORS * 1000 * (TOP_TAP_KV - MOTOR_OHMS * START_KA))); }
    const wanted = kN ? Math.max(1, Math.ceil((TAPS * kV) / TOP_TAP_KV - 1e-6)) : 0;
    const step = Math.min(Math.abs(wanted - now.tap), TAPS_PER_S * dt);
    // Going down waits for a whole tap, so that a steady speed does not make it hunt.
    if (now.tap < wanted) { now.tap += step; now.wheel = "+"; }
    else if (now.tap >= wanted + 1 || (!wanted && now.tap > 0)) { now.tap -= step; now.wheel = "-"; }
    else now.wheel = wanted ? "stop" : "0";

    const reached = wanted ? Math.min(1, now.tap / wanted) : 0;
    ease("motorKa", kA * reached, 0.09);
    ease("motorKv", kN ? kV * reached : 0, 0.09);
    ease("shunt", weak && kN ? Math.min(1, (ms - 25) / 19.4) : 0, 0.05);
    ease("lineKv", LINE_KV - 0.4 * now.motorKv * now.motorKa, 0.1);
    now.battery = BATTERY_V;

    // The lever empties a small reservoir, and the pipe down the train follows it.
    const asked = emergency ? 0 : PIPE_BAR - FULL_SERVICE_DROP_BAR * brake;
    ease("equalising", asked, emergency ? 0.12 : 0.06);
    ease("pipe", now.equalising, emergency ? 0.12 : 0.05);
    now.brakeLever = Math.abs(now.equalising - asked) < 0.06 ? 0 : now.equalising > asked ? 1 : -1;
    const before = now.cylinder;
    ease("cylinder", FULL_CYLINDER_BAR * Math.min(1, Math.max(0, PIPE_BAR - now.pipe) / FULL_SERVICE_DROP_BAR), 0.06);

    now.reservoir -= Math.max(0, now.cylinder - before) * 0.12 + 0.0015 * dt;
    if (now.reservoir < COMPRESSOR_BAR[0]) pumping = true;
    if (now.reservoir > COMPRESSOR_BAR[1]) pumping = false;
    if (pumping) now.reservoir += 0.05 * dt;
    return now;
  };
}

export default (P: TrainProfile): HudSkin => ({
  cab: async () => (await import("../unit-models/cp-le-2600-cab.ts")).default(P),
});
