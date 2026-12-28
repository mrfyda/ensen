// What every voice of a train is given for each block. It writes what its source gives off at a
// set distance into the stage's sources, and what of it reaches the Driver into the cab's places.

import type { CabPlace, Stage } from "./stage.ts";

/** Where a voice writes: the stage, or a corner of it for another train. */
export type Outlet = Pick<Stage, "outsideHeard" | "cabHeard" | "seatM" | "around"> & { sources: { buf: Float32Array }[]; cab: Record<CabPlace, Float32Array> };

/** What the train does now. */
export interface Doing {
  posM: number; velMs: number; kmh: number; notch: number;
  /** -1 to 1: how hard the motors pull, or hold back. */
  pull: number;
  /** Metres moved in the block, and its seconds. */
  movedM: number; dt: number;
}
export interface Voice { run(d: Doing, stage: Outlet, n: number): void }
