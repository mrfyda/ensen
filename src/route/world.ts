// What the outside view asks of the world around the train, however that is come by:
// all of one line at once (route-world.ts), or piece by piece from the national
// network (network-world.ts).

import type { Camera, Group, Mesh, Scene, Vector3, WebGLRenderer } from "three";
import type { Alignment } from "./alignment.ts";
import type { Place } from "./ribbon.ts";
import type { Standing } from "./standing.ts";
import type { Tunnels } from "./tunnels.ts";
import type { Mesher } from "./world-surfaces.ts";

/** Something built, about a place of its own: single precision is only good near its origin. */
export interface Chunk extends Place { group: Group }

export interface World {
  /** The driven path. */
  readonly line: Alignment;
  /** Everything there is, to be put in the scene. */
  readonly root: Group;
  /** Those near the train, at least. */
  readonly tunnels: Tunnels;
  readonly mesher: Mesher;
  /** Whether the land is known as far as the horizon. */
  readonly horizon: boolean;
  /** Whether the train can come where daylight does not, or by the lamps of a platform. */
  readonly shades: boolean;
  /** How high what is beside the path stands. */
  readonly standing: Standing;
  groundAt(s: number, off: number): number;
  /** How far right of the path other tracks are at a distance along it. */
  tracksAt(s: number): readonly number[];
  /** How much platform lamps light the track at a distance along the path. */
  lampsAt(s: number): number;
  /** How much of what is over a place on the path and close beside it is roof. */
  roofedAt(s: number): number;
  /** Told from where it is looked at, and how far along the path that is: what is worth having only close to the eye goes along with it. */
  stand?(s: number, eye: Vector3): void;
  /** Builds what is near a distance along the path, and lets go of what is not. `ahead` is how far is seen; `jumped` that the train did not drive here. */
  keep(s: number, ahead: number, jumped: boolean): void;
  /** Whether all there is to see close to a distance along the path is there. */
  readyAt(s: number): boolean;
  /** Puts every kind of surface in the scene for `compile`, so that none has to be when it first comes into view. */
  prepare?(scene: Scene, compile: () => Promise<void>, renderer: WebGLRenderer): Promise<void>;
  /** Told which of the maps of the sun's shadows (sun-shadows.ts) is drawn next, to choose what throws shadows in it. */
  casts?(map: number): void;
  /** Lights windows, name boards and the like: 0 by day, 1 at night. */
  setNight?(night: number): void;
  /** The water nearest to a camera that it can see: its height in the scene, and how clearly it mirrors its banks (0 to 1). */
  waterSeen?(camera: Camera): { high: number; clear: number } | null;
  /** Told what of the world could not be had. */
  onTrouble?: (message: string) => void;
  /** Told where something was built, and how far it reaches from there. */
  onBuilt?: (x: number, y: number, radiusM: number) => void;
  /** Puts everything where it is as seen from the train's nose, which is the scene's origin. */
  place(nose: Place, velMs: number): void;
  dispose(): void;
}

/** What is worth drawing only near the train. */
export const GRASS_M = 450;
export const isGrass = (it: Mesh, mesher: Mesher) => it.material === mesher.surfaces.grass;
