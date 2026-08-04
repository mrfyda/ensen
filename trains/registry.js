// ─────────────────────────────────────────────────────────────────────────
//  TRAIN REGISTRY — Units are CONTENT, fetched by id; HUD skins are CODE.
//
//  A Unit is trains/<id>/profile.yaml, loaded at run time (ensen#9 D3) — the
//  same treatment the Route packages get, for the same reason: authored `.js`
//  arriving as content is arbitrary code execution, and a profile is pure data
//  (spec figures, physics numbers, audio voicings). 76 of the 123 lines in the
//  file this replaced were the SOURCING of those numbers, which is why the data
//  is YAML and the annotation came with it.
//
//  Before that it was worse: each profile.js mutated a `window.TRAINS` global on
//  load, so the set of available Units depended on which <script> tags a page
//  happened to list — the shell listed all four, the route pages two or three
//  each, and a Route whose unit was not scripted in threw at boot.
//
//  HUD skins stay first-party CODE, keyed by skin id (D4). 238 and 197 lines of
//  ctx.* drawing cannot be data, and runtime-importing authored .js would be
//  that same arbitrary-code hole. Each skin is a FACTORY taking the profile, so
//  it reads its own unit's spec and TE curve without importing anything. A
//  contributed Unit picks from the shipped skins; a novel HUD is an engine PR.
//  A Unit with no skin falls back to the engine's text HUD, which is what the
//  two diesel/regional profiles do today.
// ─────────────────────────────────────────────────────────────────────────

import { parse as parseYaml } from "yaml";

import { assertContent, profileProblems } from "../content-invariants.js";

import makeCpUqe2300Hud from "./cp-uqe-2300/hud-skin.js";
import makeRhbAbe812Hud from "./rhb-abe812/hud-skin.js";

const HUD_SKINS = {
  "cp-uqe-2300": makeCpUqe2300Hud,
  "rhb-abe812": makeRhbAbe812Hud,
};

// Exported so `pnpm schema:check` can validate profiles against the skins this
// build actually ships: a profile naming a skin nobody bundled draws no cab at
// all, which is indistinguishable from `hud: null` unless something checks.
export const HUD_SKIN_IDS = new Set(Object.keys(HUD_SKINS));

export function trainDir(id) {
  return `trains/${encodeURIComponent(id)}`;
}

const loaded = new Map();   // id → Promise<train>, so a Unit is fetched once

// The Route declares its authentic unit and that is what you drive (ADR-0008).
// Throwing rather than falling back to some default is deliberate: a Route
// paired with a missing profile is a packaging error, and driving it as the
// wrong unit would silently mis-score every stop through the wrong physics.
export function loadTrain(id) {
  if (!loaded.has(id)) loaded.set(id, fetchTrain(id));
  return loaded.get(id);
}

async function fetchTrain(id) {
  const url = `${trainDir(id)}/profile.yaml`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(
      `Unknown train id "${id}": ${url} → HTTP ${resp.status}. `
      + "Add trains/<id>/profile.yaml — a Route's authentic unit must ship a profile (ADR-0008).",
    );
  }
  const profile = parseYaml(await resp.text());
  assertContent(url, profileProblems(profile, { id, skins: HUD_SKIN_IDS }));

  // `hud` is a skin ID in the data; the skin itself is bundled code.
  const makeHud = profile.hud == null ? null : HUD_SKINS[profile.hud];
  return { ...profile, hud: makeHud ? makeHud(profile) : null };
}

// Every Unit a set of Routes is driven as, in one await — what the shell needs:
// it paints unit names, specs and photo credits for a whole line at once.
export async function loadTrains(ids) {
  const unique = [...new Set(ids)];
  const trains = await Promise.all(unique.map((id) => loadTrain(id)));
  return new Map(unique.map((id, i) => [id, trains[i]]));
}
