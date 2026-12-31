// CAB MODEL — JR West KiHa 120, series 300, as modelled in Blender: blender/jrw-kiha120/cab.py makes the shapes, with their
// sources; here its dials, lamps and signs are drawn and its hands and handles moved.

import * as THREE from "three";

import { createInstruments } from "../hud-skins/jrw-kiha120.ts";
import { bakedCab } from "./baked-cab.ts";
import { angleOf } from "./cab-kit.ts";
import { BRAKE, LAMPS, LIT, OUT, PRINTS, SPEED, SUPPLY } from "./jrw-kiha120-faces.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { CabModel } from "../content/trains.ts";
import type { Valve } from "../hud-skins/jrw-kiha120.ts";
import type { Paper } from "./baked-cab.ts";

const FILE = "assets/models/jrw-kiha120-cab.glbz", LIGHT = "assets/models/jrw-kiha120-cab.webp", LETTERS = "assets/fonts/noto-cab.woff";
const deg = THREE.MathUtils.degToRad;

/** In the case beside the windscreen, where such a paper stands in a Japanese cab; its light is the light map's there. */
export const PAPER: Paper = { at: [-0.4831, 2.35, 0.3188], x: [0.06325, 0, 0.04031], y: [0, 0.10641, 0], light: [0.1, 0.1, 0.1, 0.1], form: { wide: 1280, high: 1816, clear: 60 }, lean: [0.15, -0.08, -0.33] };
/** The front of the car is so far behind its coupler (m): 16.3 over the couplers, 15.8 over the body. */
const NOSE_M = 0.25;
/** So much higher than its file has it, the windscreen, the wiper and the window of its door are where the body has them, whose heights are the surer ones (blender/jrw-kiha120/plan.py). */
const HIGHER_M = 0.145;
/** The profile's five notches of power; the game has four. */
const POWER_NOTCHES = 5;
/** How far the power handle turns with each, as the drum behind its window is written (blender/jrw-kiha120/cab.py), and where the brake's handle is laid, to the right of pointing at the Driver. ASSUMED. */
const NOTCH = deg(13), LAID: Record<Valve, number> = { release: deg(-62), hold: deg(-42), lap: deg(-24), service: deg(4), emergency: deg(52) };
/** How fast a hand moves them, as the share of the way left that is gone after a second. */
const POWER_PACE = 9, BRAKE_PACE = 8;

export default async (P: TrainProfile): Promise<CabModel> => {
  const letters = new FontFace("Noto Cab", `url(${new URL(LETTERS, document.baseURI)})`).load().then((it) => { document.fonts.add(it); }).catch((err: unknown) => { console.warn(`${P.id}: the letters of its cab did not come`, err); });
  await letters;
  const cab = await bakedCab(FILE, LIGHT, PRINTS, PAPER), read = createInstruments(P), [x, y, z] = cab.eye;
  const hand = (name: string, angle: number, i = 0) => cab.turn(`hand-${name}-${i}`, "z", -angle);
  const lamp = (name: (typeof LAMPS)[number], on: boolean) => cab.shine(`lamp-${LAMPS.indexOf(name)}`, on ? LIT : OUT);
  let power = 0, brake = LAID.release;
  return {
    group: cab.group,
    seat: { behind: NOSE_M + z, up: y + HIGHER_M, right: x },
    light: cab.light,
    openings: cab.openings,
    card: cab.card,
    update(s, dt) {
      const i = read(s, dt);
      hand("speed", angleOf(SPEED, i.kmh));
      hand("supply", angleOf(SUPPLY, i.equalising)); hand("supply", angleOf(SUPPLY, i.reservoir), 1);
      hand("brake", angleOf(BRAKE, i.pipe)); hand("brake", angleOf(BRAKE, i.cylinder), 1);
      const now = s.clockS ?? 0, turn = (of: number) => ((now % of) / of) * 2 * Math.PI - Math.PI / 2;
      hand("watch", turn(43_200)); hand("watch", turn(3600), 1); hand("watch", (Math.floor(now % 60) / 60) * 2 * Math.PI - Math.PI / 2, 2);

      // Only their signs are known: when they burn is ASSUMED. The ones whose sign says no more, and the engine's, stay dark.
      lamp("doors", !s.doorsOpen);
      lamp("converter", i.stage === "converter"); lamp("neutral", i.stage === "neutral"); lamp("direct", i.stage === "direct");
      lamp("ats", true);
      lamp("eb", s.vigilance);
      cab.shine("eb-button", s.vigilance ? 1.6 : 0.16);

      const toPower = (Math.round((Math.max(0, s.notch) / 4) * POWER_NOTCHES)) * NOTCH, toBrake = LAID[i.valve];
      const moving = Math.abs(toPower - power) + Math.abs(toBrake - brake) > 0.004;
      power += (toPower - power) * (1 - Math.exp(-dt * POWER_PACE));
      brake += (toBrake - brake) * (1 - Math.exp(-dt * BRAKE_PACE));
      cab.turn("lever-power", "x", power);
      cab.turn("lever-brake", "z", brake);
      return moving;
    },
  };
};
