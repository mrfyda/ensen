// What the sound needs of a train: where every axle of every car is, which of them pull and which
// are braked on the tread, and what its profile says of its voice.

import { teFactor } from "../../engine/train-physics.ts";

import type { TrainProfile } from "../../../schemas/types.js";
import type { SoundTrain } from "./scene.ts";

export type Sounding = Pick<TrainProfile, "id" | "spec" | "physics" | "cars" | "sound">;

/** `units` of them, coupled one behind the other. */
export function soundTrain({ id, spec, physics, cars, sound }: Sounding, units = 1): SoundTrain {
  const train: SoundTrain = { id, lengthM: 0, gaugeM: (spec.gaugeMm ?? 1435) / 1000, topKmh: physics.maxSpeed, bogies: [], cars: [], voice: sound, enginesM: [], pulls: Array.from({ length: 50 }, (_, i) => teFactor(physics, i * 5)) };
  for (let unit = 0; unit < units; unit++) {
    for (const at of sound.engine?.atM ?? []) train.enginesM.push(train.lengthM + at);
    for (const { lengthM, brakes, bogies } of cars) {
      for (const { atM, axlesM, driven = false } of bogies) {
        const m = train.lengthM + atM;
        train.bogies.push({ behindM: m, axlesM: [m - axlesM / 2, m + axlesM / 2], driven, blocks: brakes === "blocks", car: train.cars.length });
      }
      train.cars.push({ behindM: train.lengthM + lengthM / 2, lengthM });
      train.lengthM += lengthM;
    }
  }
  return train;
}
