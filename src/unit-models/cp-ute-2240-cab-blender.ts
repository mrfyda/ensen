// CAB MODEL — CP UTE 2240, the driving position as modelled in Blender: blender/cp-ute-2240/cab.py makes the
// shapes, with their sources; here its dials and labels are drawn, its lamps lit and its hands and lever moved.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-ute-2240.ts";
import { bakedCab } from "./baked-cab.ts";
import { angleOf, FIGURES } from "./cab-kit.ts";
import { displaysUnder } from "./convel-displays.ts";
import { AIR, BARS, LIT, PRINTS, SPEED } from "./cp-ute-2240-faces.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { Paper } from "./baked-cab.ts";

const FILE = "assets/models/cp-ute-2240-cab.glbz", LIGHT = "assets/models/cp-ute-2240-cab.webp", deg = THREE.MathUtils.degToRad;
/** The seat, as the cab's file has the car: its middle at x 1.04, the rail 2.077 m under the desk, and the coupler's end 1.145 m before z 0. */
const CAR = { middle: 1.04, desk: 2.077, ahead: 1.145 };
/** Under the clip on the plate in the middle of the desk, which slopes by 2.02 degrees. */
const W = 0.150, H = 0.212, SLOPE = deg(2.02);
export const PAPER: Paper = {
  form: { wide: 1280, high: 1809, clear: 215 }, lean: [0, -0.05, -0.24], at: [0.1625, 0.0016 - 0.2310 * Math.sin(SLOPE), 0.2310],
  x: [W / 2, 0, 0], y: [0, (H / 2) * Math.sin(SLOPE), (-H / 2) * Math.cos(SLOPE)], light: [0.11, 0.11, 0.11, 0.11],
};
/** How the handle leans for each notch (degrees, towards the Driver). At 0 as both photographs have it; braking, by the bands of the drum beside it; ahead, ASSUMED. */
const NOUGHT = -9.2, NOTCH_AT: Record<number, number> = { 4: -33, 3: -27, 2: -21, 1: -15, 0: 0, [-1]: 11, [-2]: 18, [-3]: 25, [-4]: 32, [-5]: 40 };

export default async (P: TrainProfile): Promise<CabModel> => {
  const cab = await bakedCab(FILE, LIGHT, PRINTS, PAPER), read = createInstruments(P), [x, y, z] = cab.eye;
  const hand = (name: string, angle: number, i = 0) => cab.turn(`hand-${name}-${i}`, "z", -angle);
  /** Lights the bars from one on to before another. */
  const bars = (name: keyof typeof BARS, from: number, to: number) => { for (let i = 0; i < BARS[name]; i++) cab.shine(`bar-${name}-${i}`, i >= from && i < to ? LIT : 0); };
  const lamp = (name: string, on: boolean, glow = LIT) => cab.shine(name, on ? glow : 0);
  let leverAt = 0, blink = 0;
  lamp("lamp-convel", true);
  return {
    group: cab.group,
    seat: { behind: CAR.ahead + z, up: CAR.desk + y, right: x - CAR.middle },
    light: cab.light,
    openings: cab.openings,
    card: cab.card,
    convel: displaysUnder(cab.place("strip")),
    update(s, dt) {
      const i = read(s), kmh = Math.round(i.kmh);
      hand("speed", angleOf(SPEED, i.kmh));
      [...String(kmh).padStart(3, "0")].forEach((f, n) => [...FIGURES[Number(f)]].forEach((on, k) => lamp(`figure-${n}-${k}`, on === "1")));
      // Bars light outwards from the zero: 5 kN each from 10 when braking, 8 kN each pulling.
      if (i.kn < 0) bars("effort", 15 - (i.kn > -9 ? 0 : Math.min(15, Math.round((-i.kn - 10) / 5) + 1)), 15);
      else bars("effort", 15, 15 + Math.min(15, Math.round(i.kn / 8)));
      // The numerals are not legible: 25 kV is taken as the mark at the top, half a kilovolt each.
      bars("line", 0, Math.max(0, Math.min(21, Math.round((i.kv - 25) / 0.5) + 11)));
      bars("battery", 0, Math.round((i.battery - 42) / 3) + 1);
      hand("pipes", angleOf(AIR, i.pipe)); hand("pipes", angleOf(AIR, i.reservoir), 1); hand("cylinder", angleOf(AIR, i.cylinder));
      blink += dt;
      // ASSUMED: that the red lamp with the round sign, lit at a stand in the older photograph, is the brake's, and the amber button the vigilance device's, whose label cannot be read.
      lamp("push-alert", s.vigilance && blink % 0.5 < 0.25);
      lamp("lamp-doors", s.doorsOpen); lamp("lamp-brake", i.cylinder > 0.3);

      const to = NOTCH_AT[Math.max(-5, Math.min(4, Math.round(s.notch)))], moving = Math.abs(to - leverAt) > 0.15;
      leverAt += (to - leverAt) * (1 - Math.exp(-dt * 12));
      cab.turn("lever-controller", "x", deg(NOUGHT + leverAt));
      return moving;
    },
  };
};
