// PROTOTYPE — how dark it is in tunnels, and how near to platform lamps: the corners' part of tunnels.ts's `shutOut`, in TSL.

import { lampsHere, trainInDark } from "../route/tunnels.ts";
import { T } from "./tsl.ts";
import { depthOfFog, everywhere } from "./values.ts";

import type { N } from "./tsl.ts";
import type { Kind } from "./values.ts";

/** As in tunnels.ts, where it is not exported. */
const CARRIED = 0.001;

export interface Gone { dark: N; lamp: N; /** how much of the daylight is gone, where it is looked at */ fragment: N }

const made = new Map<Kind, Gone>();
export function darkness(kind: Kind): Gone {
  if (!made.has(kind)) made.set(kind, work(kind));
  return made.get(kind)!;
}

/** An attribute that a geometry may do without. */
const maybe = (name: string): N => T.Fn((builder: N) => (builder.geometry.hasAttribute(name) ? T.attribute(name, "float") : T.float(0)))();

function work(kind: Kind): Gone {
  const place = (T.modelWorldMatrix).mul(T.vec4(T.positionLocal, 1)).xz;
  let dark: N, lamp: N;
  if (kind === "train") {
    const steps = trainInDark.along.value.length - 1, behind: N = T.min((T.length(place)).div(everywhere(trainInDark.lengthM)), 0.999).mul(steps), i = T.int(behind);
    const along = (held: { value: number[] }) => { const v = everywhere(held); return T.mix(v.element(i), v.element(i.add(1)), T.fract(behind)); };
    dark = along(trainInDark.along); lamp = along(trainInDark.lamp);
  } else if (kind === "other") {
    dark = T.clamp((T.length((T.modelWorldMatrix).element(0).xyz)).sub(1).div(CARRIED), 0, 1);
    lamp = everywhere(lampsHere).mul(T.smoothstep(60, 220, T.length(place)).oneMinus());
  } else {
    dark = maybe("dark"); lamp = maybe("lamp");
  }
  dark = T.varying(dark); lamp = T.varying(lamp);
  return { dark, lamp, fragment: kind === "ground" ? T.select(T.frontFacing, dark, T.smoothstep(200, 300, depthOfFog()).oneMinus()) : dark };
}
