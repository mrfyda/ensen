import type { Opening } from "./cab-light.ts";
import type { CabOutline } from "./cab-mask.ts";

/** What the drive page asks of either 3D view, cab or outside. */
export interface View3D {
  /** Shown under the HUD canvas, at the display's own resolution. */
  canvas: HTMLCanvasElement;
  setActive(on: boolean): void;
  /** Step to the next preset camera. */
  nextShot(): void;
  /** Keyboard look: hold a direction until told 0. */
  turn(direction: -1 | 0 | 1): void;
  /** Below 1 is closer. */
  zoom(factor: number): void;
}

/** Where a Driver looks out from: metres from their usual place, how they hold their head, and where that place is on the Unit. */
export interface Eye {
  position: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  /** Degrees, up and down. */
  fov: number;
  seat: { behind: number; up: number; right: number };
  /** Where the cab round them is solid, if that is known (cab-mask.ts). */
  outline?(): CabOutline | null;
  /** The windows of a cab that is told what light comes in at them (cab-light.ts). */
  openings?: Opening[];
}

/** ESTIMATE, for a Unit with no cab modelled: between the two that are, 2.54 and 2.83 m above the rail. */
export const PLAIN_EYE: Eye = { position: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: -0.09, fov: 58, seat: { behind: 1.3, up: 2.7, right: 0 } };
