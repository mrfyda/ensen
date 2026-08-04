// ─────────────────────────────────────────────────────────────────────────
//  TRAIN REGISTRY — every Unit the build ships, by id.
//
//  Replaces the `window.TRAINS` global that each profile.js used to mutate on
//  load (ensen#9 D2). That arrangement made the set of available Units depend on
//  which <script> tags a page happened to list, so a Route whose unit was not
//  scripted in threw at boot — and the shell, which listed all four, silently
//  disagreed with the route pages, which listed two or three each.
//
//  HUD skins stay first-party CODE, attached here by id (D4). 238 and 197 lines
//  of ctx.* drawing cannot be data, and runtime-importing authored .js would be
//  arbitrary code execution. A contributed Unit picks from the shipped skins; a
//  novel HUD is an engine PR. A Unit with no skin falls back to the engine's
//  text HUD, which is what the two diesel/regional profiles do today.
// ─────────────────────────────────────────────────────────────────────────

import cpUqe2300 from "./cp-uqe-2300/profile.js";
import cpUqe3500 from "./cp-uqe-3500/profile.js";
import jrwKiha120 from "./jrw-kiha120/profile.js";
import rhbAbe812 from "./rhb-abe812/profile.js";

import cpUqe2300Hud from "./cp-uqe-2300/hud-skin.js";
import rhbAbe812Hud from "./rhb-abe812/hud-skin.js";

/** @type {Record<string, object>} */
export const TRAINS = {
  "cp-uqe-2300": { ...cpUqe2300, hud: cpUqe2300Hud },
  "cp-uqe-3500": cpUqe3500,
  "jrw-kiha120": jrwKiha120,
  "rhb-abe812": { ...rhbAbe812, hud: rhbAbe812Hud },
};

// The Route declares its authentic unit and that is what you drive (ADR-0008).
// Throwing here rather than falling back to some default is deliberate: a Route
// paired with a missing profile is a packaging error, and driving it as the
// wrong unit would silently mis-score every stop through the wrong physics.
export function trainById(id) {
  const train = TRAINS[id];
  if (!train) {
    throw new Error(
      `Unknown train id "${id}" — expected one of ${Object.keys(TRAINS).join(", ")}. `
      + "Add trains/<id>/profile.js and register it in trains/registry.js.",
    );
  }
  return train;
}
