// A Player who does not know the line: all they have of the speed limits is what the
// screen tells them. They run as hard as the train goes, begin to brake a while after
// being told, and brake as gently as was reckoned with. Stops and signals they make as
// the autopilot does.

import { createAutopilot } from "../src/engine/autopilot.ts";

import type { Hands, Sight } from "../src/engine/autopilot.ts";
import type { TrainPhysics } from "../src/engine/train-physics.ts";

/** Seconds from being told to the hand on the brake, which then takes a second and more to move. */
const WAIT_S = 2.5;
/** Kept under a limit (km/h). */
const UNDER = 2;

export function createScreenDriver(phys: TrainPhysics): (see: Sight) => Hands {
  const stops = createAutopilot(phys, [{ fromM: -Infinity, kmh: phys.maxSpeed }]);
  let toldS = Infinity, slowTo = Infinity, handle = 0, was = 0;
  return (see) => {
    const { view, vel } = see, { limit, limitAhead: ahead, clockS } = view, kmh = vel * 3.6, gaining = vel >= was;
    was = vel;
    const hands = stops({ ...see, view: { ...view, nextEvents: [] } });         // no time in hand: as hard as it goes
    if (!ahead) toldS = slowTo = Infinity;
    else if (ahead.brake) { toldS = Math.min(toldS, clockS); if (clockS - toldS >= WAIT_S) slowTo = ahead.kmh; }
    else if (ahead.kmh !== slowTo) toldS = Infinity;
    const most = Math.min(limit?.kmh ?? Infinity, slowTo) - UNDER;
    if (kmh > most + 1) handle = Math.max(ahead?.brake === "harder" ? -4 : Math.min(-2, handle), handle - 1);
    else if (kmh > most - 1) handle -= gaining ? 1 : 0;
    else handle++;
    handle = Math.max(-4, Math.min(4, handle));
    if (hands.notch < handle) handle = hands.notch;
    return { ...hands, notch: handle };
  };
}
