// What the sound is told: the train, the track under it, what is around, and where it is heard from.
// All of it in the measures of the train that is driven: metres along its run, seconds, m/s.

import type { TrainProfile } from "../../../schemas/types.js";

/** m/s. */
export const SOUND_MS = 340;

/** A bogie: its middle and its two axles, metres behind the nose. */
export interface Bogie { behindM: number; axlesM: [number, number]; driven: boolean; /** Blocks on the tread roughen a wheel. */ blocks: boolean; car: number }

export type Voice = TrainProfile["sound"];

export interface SoundTrain {
  id: string;
  lengthM: number;
  gaugeM: number;
  topKmh: number;
  bogies: Bogie[];
  cars: { behindM: number; lengthM: number }[];
  voice: Voice;
  /** Engines of all its Units, metres behind the nose. */
  enginesM: number[];
  /** Pull left at every 5 km/h, as a share of the most there is. */
  pulls: number[];
}

export type RoomKind = "open" | "urban" | "cutting" | "station" | "bridge" | "tunnel";
export interface Room { fromM: number; toM: number; kind: RoomKind }
/** `atM` is where the points are. Met from behind, the frog comes before them. */
export interface Switch { atM: number; facing: boolean; /** Taken so tightly that the flanges squeal. */ squeal?: boolean }

export interface SoundWorld {
  switches: Switch[];
  /** Where two tracks cross on the level. */
  diamonds: number[];
  /** Rail joints, where there are any: every so many metres. Welded rail has none. */
  joints: { fromM: number; toM: number; everyM: number }[];
  rooms: Room[];
  /** Level crossings with a bell. */
  bells: number[];
}
export const NOWHERE: SoundWorld = { switches: [], diamonds: [], joints: [], rooms: [], bells: [] };

/**
 * Where it is heard from: metres ahead of the nose, to the right of the track, above the rail.
 * `yaw` is where the listener looks, to the right of straight ahead.
 */
export interface Ear { inCab: boolean; aheadM: number; rightM: number; upM: number; yaw: number; /** Stands beside the track here, and does not ride along. */ atM?: number }
export const DRIVER: Ear = { inCab: true, aheadM: -2, rightM: 0, upM: 2.6, yaw: 0 };

/** A part of another train, in the listener's measures: ahead of the nose, right, up. */
export interface Other { id: number; aheadM: number; rightM: number; upM: number; velMs: number; /** The Unit, by its profile. */ unit: string; /** Whether its motors or engine are here. */ drives: boolean }

/** `room` is what is around everywhere, whatever the world says. `live` is false while the drive is halted. */
export interface Tick { posM: number; velMs: number; notch: number; ear: Ear; live: boolean; others?: Other[]; room?: RoomKind | null }

/** Sounds asked for by name: by the game, by the Service, or one at a time on the page to listen to them. */
export type Shot = "air" | "release" | "dump" | "squeal" | "stop" | "switch" | "joint" | "horn" | "hornOff" | "doorsOpen" | "doorsClose" | "compressor" | Alert;
/** The game's own voice: heard the same from everywhere. */
export type Alert = "warn" | "over" | "brake" | "emergency" | "chime" | "buzzer" | "ats";
