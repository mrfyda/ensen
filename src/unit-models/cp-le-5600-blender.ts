// UNIT MODEL — CP LE 5600 and its Intercidades with the coaches made in Blender; the locomotive is the one in code.

import { blenderCoaches } from "./coach-corail-blender.ts";
import intercidades, { COACHES } from "./cp-le-5600.ts";

import type { TrainProfile } from "../../schemas/types.js";
import type { UnitModel } from "../content/trains.ts";

export default async (profile: TrainProfile): Promise<UnitModel> => intercidades(profile, await blenderCoaches(COACHES));
