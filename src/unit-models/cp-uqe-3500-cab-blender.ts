// CAB MODEL — CP UQE 3500, the driving position as modelled in Blender: blender/cp-uqe-3500/cab.py makes the
// shapes, with their sources; here its dials and labels are drawn, its lamps lit and its hands and levers moved.

import { createInstruments } from "../hud-skins/cp-uqe-3500.ts";
import { bakedCab } from "./baked-cab.ts";
import { angleOf, SANS, say } from "./cab-kit.ts";
import { DESK, inBlenderTray, leversAt, PAPER } from "./cp-uqe-3500-cab.ts";
import { AIR, arrow, effortAngle, glowOf, LAMPS, paintAir, paintBlind, paintEffort, paintMaker, paintMenu, paintNotice, paintRadio, paintSpeed, paintVolts, SPEED, triangle, VOLTS } from "./cp-uqe-3500-faces.ts";
import { cpMark } from "./shapes.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { Paper, Print } from "./baked-cab.ts";
import type { Paint } from "./cab-kit.ts";

const FILE = "assets/models/cp-uqe-3500-cab.glbz", LIGHT = "assets/models/cp-uqe-3500-cab.webp";
const { at, size: [W, H], turn, form, lean } = PAPER;
/** Its light is the light map's there. */
const CARD: Paper = { at, form, lean, x: [W / 2, 0, (-turn * W) / 2], y: [(-turn * H) / 2, 0, -H / 2], light: [0.114, 0.11, 0.107, 0.11] };
/** Points a metre of what is printed on the desk. */
const FINE = 6000;

/** Legends on a field of keys, whose lower left corner is at `x0`, `y0`: each at its key, by the key's own metres. */
const legends = (x0: number, y1: number, list: [x: number, y: number, legend: string | Paint, ink?: string][]): Paint => (c) => {
  c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round"; c.lineWidth = 0.06;
  for (const [x, y, legend, ink = "#20242a"] of list) {
    c.save();
    c.translate((x - x0) * FINE, (y1 - y) * FINE); c.scale(0.0125 * FINE, 0.0125 * FINE);
    c.fillStyle = c.strokeStyle = ink;
    if (typeof legend === "string") say(c, legend, 0, 0.03, legend.length > 1 ? 0.3 : 0.62, 700, SANS); else legend(c);
    c.restore();
  }
};

const row = (n: number) => 0.2035 - n * 0.019, GREEN = "#14521c";
const DISPLAY_KEYS = legends(0.09 - 0.0335 / 2, 0.118 + 0.094, [
  ...["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((t, i): [number, number, string] => [i % 2 ? 0.0995 : 0.0805, row(Math.floor(i / 2)), t]),
  [0.0805, row(5), arrow(0), GREEN], [0.0995, row(5), arrow(2), GREEN], [0.0805, row(6), arrow(3), GREEN], [0.0995, row(6), arrow(1), GREEN], [0.0805, row(7), "MENU"],
]);
const RADIO_KEYS = legends(-0.0605, 0.207, [[0.0745, 0.191, triangle(true)], [0.0745, 0.1715, triangle(false)], [0.0655, 0.1, "1"], [0.0845, 0.1, "2"], [0.0649, 0.08, "4"], [0.0643, 0.06, "7"]]);
const dial = (paint: Paint, size: number): Print => ({ wide: size, high: size, paint, glow: 0.26, rough: 0.6 }), SPEED_LIGHT = { lights: [0.16, 0.16, 0.13] as [number, number, number] };

const PRINTS: Record<string, Print> = {
  "dial-speed": { ...dial(paintSpeed, 896), ...SPEED_LIGHT }, "dial-effort": { ...dial(paintEffort, 896), ...SPEED_LIGHT }, "dial-volts": dial(paintVolts, 512), "dial-blind": dial(paintBlind, 512),
  "dial-cylinders": dial(paintAir, 512), "dial-supply": dial(paintAir, 512),
  menu: { wide: 1056, high: 792, paint: paintMenu, glow: 0.52, matt: 0.4, rough: 0.2, lights: [0.62, 0.72, 0.42] },
  maker: { wide: 416, high: 104, paint: (c) => { c.scale(0.5, 0.5); paintMaker(c); }, glow: 0.2 },
  notice: { wide: 472, high: 368, paint: paintNotice, glow: 0.04, rough: 0.7 },
  "lamp-vigilance": LAMPS.vigilance.print, "lamp-open": LAMPS.open.print, "lamp-shut": LAMPS.shut.print,
  "keys-display": { wide: Math.round(0.0335 * FINE), high: Math.round(0.188 * FINE), paint: DISPLAY_KEYS, glow: 0.05 },
  "keys-radio": { wide: Math.round(0.198 * FINE), high: Math.round(0.193 * FINE), paint: RADIO_KEYS, glow: 0.05 },
  radio: {
    wide: Math.round(0.198 * FINE), high: Math.round(0.193 * FINE), glow: 0.02,
    paint(c) {
      c.save(); c.scale(FINE / 8000, FINE / 8000); paintRadio(c); c.restore();
      c.save(); c.translate((0.0605 + 0.0875 - 0.01125) * FINE, (0.207 - 0.1475 - 0.00705) * FINE); c.scale(0.0225 * FINE, 0.0225 * FINE);
      c.fillStyle = "#101418"; cpMark(c, 0.5, 0.31, 0.9); c.restore();
    },
  },
};

export default async (P: TrainProfile): Promise<CabModel> => {
  const cab = await bakedCab(FILE, LIGHT, PRINTS, CARD), read = createInstruments(P), levers = leversAt(), [x, y, z] = cab.eye;
  const hand = (name: string, angle: number, i = 0) => cab.turn(`hand-${name}-${i}`, "z", -angle);
  hand("blind", (150 * Math.PI) / 180);
  return {
    group: cab.group,
    seat: { behind: DESK.behind + z, up: DESK.up + y, right: DESK.right + x },
    light: cab.light,
    openings: cab.openings,
    card: cab.card,
    convel: inBlenderTray(),
    update(s, dt) {
      const i = read(s, dt);
      hand("speed", angleOf(SPEED, i.kmh));
      hand("effort", effortAngle(i.effort));
      hand("volts", angleOf(VOLTS, i.kilovolts));
      hand("cylinders", angleOf(AIR, i.cylinderA)); hand("cylinders", angleOf(AIR, i.cylinderB), 1);
      hand("supply", angleOf(AIR, i.reservoir)); hand("supply", angleOf(AIR, i.pipe), 1);
      cab.shine("lamp-vigilance", glowOf(s.vigilance)); cab.shine("lamp-open", glowOf(s.doorsOpen)); cab.shine("lamp-shut", glowOf(!s.doorsOpen));
      const { moving, brake, traction } = levers(s.notch, dt);
      cab.turn("lever-brake", "x", brake);
      cab.turn("lever-traction", "x", traction);
      return moving;
    },
  };
};
