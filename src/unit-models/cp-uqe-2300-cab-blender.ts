// CAB MODEL — CP UQE 2300, the driving position as modelled in Blender: blender/cp-uqe-2300/cab.py makes the
// shapes, with their sources; here its dials and labels are drawn, its lamps lit, its screen written and its hands and levers moved.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/cp-uqe-2300.ts";
import { bakedCab } from "./baked-cab.ts";
import { angleOf, FIGURES } from "./cab-kit.ts";
import { displaysUnder } from "./convel-displays.ts";
import { CYLINDER, EFFORT, FIGURE_LIT, LAMP, LIT, PIPE, PRINTS, saying, SPEED, UNLIT, VOLTS } from "./cp-uqe-2300-faces.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { Paper } from "./baked-cab.ts";

const FILE = "assets/models/cp-uqe-2300-blender-cab.glbz", LIGHT = "assets/models/cp-uqe-2300-blender-cab.webp", deg = THREE.MathUtils.degToRad;
/** Under the clip, where a sheet lies in the photograph of 2025; the desk slopes by 2 degrees. */
const W = 0.150, H = 0.212, SLOPE = deg(2), AWAY = 0.594;
export const PAPER: Paper = {
  form: { wide: 1280, high: 1809, clear: 255 }, lean: [0, -0.05, -0.24], at: [-0.0200, 0.0009 + AWAY * Math.sin(SLOPE), -AWAY * Math.cos(SLOPE)],
  x: [W / 2, 0, 0], y: [0, (H / 2) * Math.sin(SLOPE), (-H / 2) * Math.cos(SLOPE)], light: [0.11, 0.11, 0.11, 0.11],
};
/** How far each lever is tipped for a notch (degrees, towards the Driver): the brake from where it was photographed let off to the end of its slot, the other from its 0 to the far end of its drum. */
const BRAKE: Record<number, number> = { 0: 0, [-1]: 17, [-2]: 27, [-3]: 37, [-4]: 47, [-5]: 50.4 }, TRACTION: Record<number, number> = { 0: 37.8, 1: 20, 2: 2, 3: -15, 4: -33 };

export default async (P: TrainProfile): Promise<CabModel> => {
  const cab = await bakedCab(FILE, LIGHT, PRINTS, PAPER), read = createInstruments(P);
  const hand = (name: string, angle: number, i = 0) => cab.turn(`hand-${name}-${i}`, "z", -angle);
  const lamp = (i: number, on: boolean) => cab.shine(`lamp-${i}`, on ? LIT : UNLIT);
  let brakeAt = 0, tractionAt = TRACTION[0], due = 0;
  for (let i = 0; i < 15; i++) lamp(i, i === LAMP.convel);   // a Service runs under train protection
  cab.turn("lever-reverser", "z", deg(45));                  // from 0 to A, ahead
  return {
    group: cab.group,
    seat: { behind: 1.1, up: 2.83, right: -0.3 },            // where the Recording's own camera sat
    light: cab.light,
    openings: cab.openings,
    card: cab.card,
    convel: displaysUnder(cab.place("strip")),
    update(s, dt) {
      const i = read(s), kmh = Math.round(i.kmh), kn = Math.round(Math.abs(i.kn));
      hand("speed", angleOf(SPEED, i.kmh)); hand("effort", angleOf(EFFORT, i.kn)); hand("volts", angleOf(VOLTS, 25 - Math.max(0, i.kn) * 0.006));
      hand("cylinder", angleOf(CYLINDER, i.cf * 0.97)); hand("cylinder", angleOf(CYLINDER, i.cf), 1);
      hand("pipe", angleOf(PIPE, 8.2)); hand("pipe", angleOf(PIPE, i.cg), 1);
      [...String(kmh).padStart(3, "0")].forEach((f, n) => [...FIGURES[Number(f)]].forEach((on, k) => cab.shine(`figure-${n}-${k}`, on === "1" ? FIGURE_LIT : 0)));
      lamp(LAMP.vigilance, s.vigilance); lamp(LAMP.doors, s.doorsOpen); lamp(LAMP.brake, s.notch < 0);

      due -= dt;
      if (due <= 0) {
        due = 0.25;
        const now = { asked: s.notch > 0 ? `Tracção ${s.notch}/4` : s.notch <= -5 ? "Freio emergência" : s.notch < 0 ? `Freio ${-s.notch}/4` : "Marcha", effort: `Esforço ${String(kn).padStart(4)} kN`, speed: `Veloc.  ${String(kmh).padStart(4)} km/h` };
        if (now.asked !== saying.asked || now.effort !== saying.effort || now.speed !== saying.speed) { Object.assign(saying, now); cab.redraw("screen"); }
      }

      const k = 1 - Math.exp(-dt * 12), notch = Math.max(-5, Math.min(4, Math.round(s.notch))), brakeTo = BRAKE[Math.min(0, notch)], tractionTo = TRACTION[Math.max(0, notch)];
      const moving = Math.abs(brakeTo - brakeAt) + Math.abs(tractionTo - tractionAt) > 0.15;
      brakeAt += (brakeTo - brakeAt) * k; tractionAt += (tractionTo - tractionAt) * k;
      cab.turn("lever-brake", "x", deg(brakeAt)); cab.turn("lever-traction", "x", deg(tractionAt));
      return moving;
    },
  };
};
