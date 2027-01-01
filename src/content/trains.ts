// ─────────────────────────────────────────────────────────────────────────
//  TRAINS — Units are CONTENT, fetched by id; HUD skins are CODE.
//
//  Formerly trains/registry.ts. It moved here with the src/ split:
//  it is code, and `trains/` is content. The skins moved with it, out of
//  trains/<id>/hud-skin.ts and into src/hud-skins/<id>.ts — which is what D4
//  said they were all along (first-party code named by id from data, not part
//  of the Unit package). `trains/` is now nothing but profile.yaml files.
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

import { assertContent, profileProblems } from "./content-invariants.ts";

import makeCp0350Hud from "../hud-skins/cp-0350.ts";
import makeCp9630Hud from "../hud-skins/cp-9630.ts";
import makeCpCpa4000Hud from "../hud-skins/cp-cpa-4000.ts";
import makeCpLd1400Hud from "../hud-skins/cp-ld-1400.ts";
import makeCpLe2600Hud from "../hud-skins/cp-le-2600.ts";
import makeCpLe5600Hud from "../hud-skins/cp-le-5600.ts";
import makeCpUdd450Hud from "../hud-skins/cp-udd-450.ts";
import makeCpUme3400Hud from "../hud-skins/cp-ume-3400.ts";
import makeCpUqe2300Hud from "../hud-skins/cp-uqe-2300.ts";
import makeCpUqe3500Hud from "../hud-skins/cp-uqe-3500.ts";
import makeCpUtd592Hud from "../hud-skins/cp-utd-592.ts";
import makeCpUte2240Hud from "../hud-skins/cp-ute-2240.ts";
import makeCpUte3150Hud from "../hud-skins/cp-ute-3150.ts";
import makeJrwKiha120Hud from "../hud-skins/jrw-kiha120.ts";
import makeRhbAbe812Hud from "../hud-skins/rhb-abe812.ts";

import type { ConvelPanel } from "../engine/convel.ts";
import type { ConvelPlace } from "../unit-models/convel-displays.ts";
import type { Color, Group, Object3D, Texture } from "three";
import type { CabLight, Opening } from "../route/cab-light.ts";
import type { Rect } from "../route/hud-layout.ts";
import type { TrainProfile } from "../../schemas/types.js";

/** What the engine hands a skin on every frame (route-page.ts). */
export interface HudState {
  kmh: number;
  notch: number;
  atEnd: boolean;
}

/** What route-page.ts asks of a cab skin — the whole engine contract (ADR-0007). */
export interface HudSkin {
  /** Where `draw` puts its instruments, in points of the 1920 x 1080 canvas. */
  panel?: Rect;
  draw?(ctx: CanvasRenderingContext2D, s: HudState): void;
  /** The cab in 3D that leads on this `trip`, where one is modelled. Without WebGL, `draw` or the text HUD stands in. */
  cab?: (trip?: Trip) => Promise<CabModel>;
  /** Of a train with several cabs, which of them that is: what the file of its light has after the train's name. */
  cabKind?: (trip?: Trip) => Promise<string>;
}

export interface CabState extends HudState {
  /** The Unit's safety device is asking for the Driver. */
  vigilance: boolean;
  doorsOpen: boolean;
  /** The time of day (s), for a cab with a watch in it. */
  clockS?: number;
  /** What the train protection panel shows. Left out, it is dark. */
  convel?: ConvelPanel;
}

/** A sheet of paper in points: across, down, and at its top what a clip hides. */
export interface CardForm { wide: number; high: number; clear: number }

/** The paper in a cab that the timetable is written on. Places are metres from the Driver's eye. */
export interface CabCard {
  form: CardForm;
  /** A canvas of that size. */
  sheet: Texture;
  /** Its middle, and from there to the middles of its right-hand and its upper edge. */
  at: Vec; right: Vec; up: Vec;
  /** How far the Driver bends over to read it. */
  lean: Vec;
  /** Lights it, to be read in the dark. */
  lamp(on: boolean): void;
}
type Vec = [x: number, y: number, z: number];

export interface CabModel {
  /** Metres, with the Driver's eye at the origin, looking along -z. */
  group: Group;
  /** Where that eye is on the Unit: metres behind the coupler, above the rail, right of centre. */
  seat: { behind: number; up: number; right: number };
  /** Move needles, lamps and levers. True while a lever is travelling. */
  update(s: CabState, dt: number): boolean;
  /** For a cab that brings how light falls in it, and so casts no shadows: what the sky sends in at its windows, what there is besides, and, with the world outside, the sun and the lamps. */
  light?(sky: Color, rest: number, into: CabLight | null): void;
  /** Its windows, for whoever finds out what comes in at them. */
  openings?: Opening[];
  /** Left out where the cab has no place for one. */
  card?: CabCard;
  /** Where the displays of the train protection panel are, if it has one. */
  convel?: ConvelPlace;
}

/** What the outside view asks of a Unit's exterior model. */
export interface UnitModel {
  /** Length over couplers (m). */
  lengthM: number;
  /** Height of the contact wire its pantographs reach (m above the rail head). */
  contactWireM: number;
  /** For a train whose bodies lean into curves. */
  tilt?: Tilt;
  /** The cars of Unit `index` of `count` coupled, front to back. Without a `trip` its signs say what they were photographed saying. */
  build(index: number, count: number, trip?: Trip): UnitCar[];
  /** What of a trip changes its looks: they are the same for trips of the same answer. Left out, the destination does, if `build` wants a trip at all. */
  variant?(trip: Trip): string;
}

/** What a Unit has to know of the Service it runs: what its signs say, and which way about a locomotive stands. */
export interface Trip {
  /** The first and the last station, as the timetable spells them. */
  origin: string;
  destination: string;
  /** Whether it calls at every station on the way. */
  everyStation: boolean;
}

/** The most a train leans, and the speed it starts to at. */
export interface Tilt { upToDeg: number; fromKmh: number }

/** One car, free to follow the track on its own two bogies. */
export interface UnitCar {
  /** Origin at rail height midway between the bogies, facing +x. */
  object: Group;
  /** Distance from the Unit's leading coupler back to that origin (m). */
  behind: number;
  /** Half the distance between the bogie centres (m). */
  pivot: number;
  /** The body's length, whose shade lies on the track under it (m). Left out, there is none. */
  lengthM?: number;
  /** How far the middle of the body is ahead of the origin (m), where it is not at it. */
  centreM?: number;
  /** The part of `object` that leans on a train that tilts, about its own x axis. */
  leans?: Object3D;
}

/** A Unit as the engine holds it: its profile data, with its skin built. */
export type Train = Omit<TrainProfile, "hud" | "model"> & {
  hud: HudSkin | null;
  /** Loads the exterior model on demand — it brings three.js with it. */
  model: (() => Promise<UnitModel>) | null;
};

const HUD_SKINS: Record<string, (profile: TrainProfile) => HudSkin> = {
  "cp-0350": makeCp0350Hud,
  "cp-9630": makeCp9630Hud,
  "cp-cpa-4000": makeCpCpa4000Hud,
  "cp-ld-1400": makeCpLd1400Hud,
  "cp-le-2600": makeCpLe2600Hud,
  "cp-le-5600": makeCpLe5600Hud,
  "cp-udd-450": makeCpUdd450Hud,
  "cp-ume-3400": makeCpUme3400Hud,
  "cp-uqe-2300": makeCpUqe2300Hud,
  "cp-uqe-3500": makeCpUqe3500Hud,
  "cp-utd-592": makeCpUtd592Hud,
  "cp-ute-2240": makeCpUte2240Hud,
  "cp-ute-3150": makeCpUte3150Hud,
  "jrw-kiha120": makeJrwKiha120Hud,
  "rhb-abe812": makeRhbAbe812Hud,
};

// Exported so `pnpm schema:check` can validate profiles against the skins this
// build actually ships: a profile naming a skin nobody bundled draws no cab at
// all, which is indistinguishable from `hud: null` unless something checks.
export const HUD_SKIN_IDS = new Set(Object.keys(HUD_SKINS));

const UNIT_MODELS: Record<string, () => Promise<{ default: (profile: TrainProfile) => UnitModel }>> = {
  "cp-0350": () => import("../unit-models/cp-0350.ts"),
  "cp-9630": () => import("../unit-models/cp-9630.ts"),
  "cp-cpa-4000": () => import("../unit-models/cp-cpa-4000.ts"),
  "cp-ld-1400": () => import("../unit-models/cp-ld-1400.ts"),
  "cp-le-2600": () => import("../unit-models/cp-le-2600.ts"),
  "cp-le-5600": () => import("../unit-models/cp-le-5600.ts"),
  "cp-udd-450": () => import("../unit-models/cp-udd-450.ts"),
  "cp-ume-3400": () => import("../unit-models/cp-ume-3400.ts"),
  "cp-uqe-2300": () => import("../unit-models/cp-uqe-2300.ts"),
  "cp-uqe-3500": () => import("../unit-models/cp-uqe-3500.ts"),
  "cp-utd-592": () => import("../unit-models/cp-utd-592.ts"),
  "cp-ute-2240": () => import("../unit-models/cp-ute-2240.ts"),
  "cp-ute-3150": () => import("../unit-models/cp-ute-3150.ts"),
};

/** Made in Blender, in place of those above, which stand in where the file does not come; `&model=code` shows them, dev only. One that is not above has nothing to stand in for it. */
const BLENDER_MODELS: Record<string, () => Promise<{ default: (profile: TrainProfile) => Promise<UnitModel> }>> = {
  "cp-le-5600": () => import("../unit-models/cp-le-5600-blender.ts"),
  "cp-ume-3400": () => import("../unit-models/cp-ume-3400-blender.ts"),
  "cp-uqe-3500": () => import("../unit-models/cp-uqe-3500-blender.ts"),
  "cp-ute-2240": () => import("../unit-models/cp-ute-2240-blender.ts"),
  "cp-ute-3150": () => import("../unit-models/cp-ute-3150-blender.ts"),
  "cp-uqe-2300": () => import("../unit-models/cp-uqe-2300-blender.ts"),
  "jrw-kiha120": () => import("../unit-models/jrw-kiha120-blender.ts"),
};
export const UNIT_MODEL_IDS = new Set([UNIT_MODELS, BLENDER_MODELS].flatMap(Object.keys));
const BLENDER_CABS: Record<string, () => Promise<{ default: (profile: TrainProfile) => Promise<CabModel> }>> = {
  "cp-uqe-2300": () => import("../unit-models/cp-uqe-2300-cab-blender.ts"),
  "cp-uqe-3500": () => import("../unit-models/cp-uqe-3500-cab-blender.ts"),
  "cp-ute-2240": () => import("../unit-models/cp-ute-2240-cab-blender.ts"),
};
/** Made in code, and drawn with their light worked out beforehand (tools/cab-shapes.ts, blender/from_code.py). */
export const LIT_CABS = new Set(["cp-0350", "cp-9630", "cp-cpa-4000", "cp-ld-1400", "cp-le-2600", "cp-le-5600", "cp-udd-450", "cp-ume-3400", "cp-uqe-2300", "cp-utd-592", "cp-ute-3150"]);
const inCode = () => import.meta.env?.DEV && typeof location !== "undefined" && new URLSearchParams(location.search).get("model") === "code";

async function makeModel(id: string, profile: TrainProfile): Promise<UnitModel> {
  const made = BLENDER_MODELS[id], coded = UNIT_MODELS[id];
  if (!coded) return (await made()).default(profile);
  if (made && !inCode()) {
    try { return await (await made()).default(profile); } catch (err) { console.warn(`${id}: the model made in Blender did not come`, err); }
  }
  return (await coded()).default(profile);
}

/** The skin with the cab made in Blender in place of its own, where there is one. */
function makeSkin(id: string, profile: TrainProfile): HudSkin {
  const skin = HUD_SKINS[id](profile), own = skin.cab, made = BLENDER_CABS[id];
  if (!own || inCode()) return skin;
  const coded = LIT_CABS.has(id) ? async (trip?: Trip) => (await import("../unit-models/baked-cab.ts")).litCab(id + (await skin.cabKind?.(trip) ?? ""), () => own(trip)) : own;
  if (!made) return { ...skin, cab: coded };
  return {
    ...skin,
    async cab(trip) {
      try { return await (await made()).default(profile); } catch (err) { console.warn(`${id}: the cab made in Blender did not come`, err); }
      return coded(trip);
    },
  };
}

export function trainDir(id: string): string {
  return `trains/${encodeURIComponent(id)}`;
}

const loaded = new Map<string, Promise<Train>>();   // so a Unit is fetched once

// The Route declares its authentic unit and that is what you drive (ADR-0008).
// Throwing rather than falling back to some default is deliberate: a Route
// paired with a missing profile is a packaging error, and driving it as the
// wrong unit would silently mis-score every stop through the wrong physics.
export function loadTrain(id: string): Promise<Train> {
  let train = loaded.get(id);
  if (!train) loaded.set(id, train = fetchTrain(id));
  return train;
}

async function fetchTrain(id: string): Promise<Train> {
  const url = `${trainDir(id)}/profile.yaml`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(
      `Unknown train id "${id}": ${url} → HTTP ${resp.status}. `
      + "Add trains/<id>/profile.yaml — a Route's authentic unit must ship a profile (ADR-0008).",
    );
  }
  const profile: TrainProfile = parseYaml(await resp.text());
  assertContent(url, profileProblems(profile, { id, skins: HUD_SKIN_IDS, models: UNIT_MODEL_IDS }));

  // `hud` is a skin ID in the data; the skin itself is bundled code.
  const makeHud = profile.hud == null ? null : HUD_SKINS[profile.hud];
  const model = profile.model;
  return {
    ...profile,
    hud: makeHud ? makeSkin(profile.hud!, profile) : null,
    model: model == null ? null : () => makeModel(model, profile),
  };
}
