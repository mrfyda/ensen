// What lights the world outside: the same dawn always (route-light.ts), or the sun and
// the night of a date and time (daylight.ts).

import type { Color, DirectionalLight, Object3D, Scene, Vector3, WebGLRenderer } from "three";
import type { Surfaces } from "./world-surfaces.ts";

export interface Stage {
  renderer: WebGLRenderer;
  scene: Scene;
  sun: DirectionalLight;
  surfaces: Surfaces;
  /** The land, the track and what is built on it. */
  ground: Object3D;
}

export interface Light {
  /** Towards the sun. */
  readonly sun: Vector3;
  /** 0 by day, 1 in the dark. */
  readonly night: number;
  /** How much of the headlight can be told from the daylight. */
  readonly headlight: number;
  /** What comes in through the windows of a cab. */
  readonly daylight: Color;
  /** The most display pixels drawn for each one of the page. */
  pixelRatio: number;
  /** Goes on to a moment, somewhere on earth. */
  at(moment: Date, lat: number, lon: number): void;
  /** For every picture: goes on with what comes up by itself. */
  tick(): void;
  /** Suits the light to a view from the cab, or from outside. */
  show(inCab: boolean): void;
}
