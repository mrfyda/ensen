// READY CAR — a car of a train as it is drawn, whoever's train it is: the glare on its lamps, and what never moves by itself in few meshes.

import { isLeaf } from "./doors.ts";
import { joinCar } from "./joining.ts";
import { addGlare } from "./lamps.ts";
import { foldMirrors, isMirror } from "./mirrors.ts";

import type { UnitCar } from "../content/trains.ts";

/** `leads`: its mirrors can come out. `opens`: its doors can open. */
export function readyCar({ object, leans }: UnitCar, leads: boolean, opens: boolean): void {
  addGlare(object, leans);
  joinCar(object, (it) => it === leans || (opens && isLeaf(it)) || (leads && isMirror(it)));
  if (leads) foldMirrors(object);
}
