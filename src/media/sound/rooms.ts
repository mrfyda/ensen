// What is around the train and gives its sound back: walls, roofs, a tunnel, a bridge under it.

import { ease, follow } from "./parts.ts";

import type { Room, RoomKind } from "./scene.ts";

/** `wet`: how much comes back; `decay`: over how many seconds; `damp`: how much of its top it loses; `loud`: how much more of the outside gets into the cab. */
interface Walls { wet: number; decay: number; damp: number; loud: number }
/** ASSUMED, every one. */
const WALLS: Record<RoomKind, Walls> = {
  open: { wet: 0, decay: 0.3, damp: 0.5, loud: 0 },
  urban: { wet: 0.06, decay: 0.5, damp: 0.5, loud: 0.06 },
  cutting: { wet: 0.10, decay: 0.55, damp: 0.45, loud: 0.12 },
  station: { wet: 0.13, decay: 0.8, damp: 0.4, loud: 0.10 },
  bridge: { wet: 0.05, decay: 0.4, damp: 0.5, loud: 0.15 },
  tunnel: { wet: 0.5, decay: 2.1, damp: 0.32, loud: 1 },
};
/** Over how far the mouth of a tunnel, or the end of a platform, is felt (m). */
const MOUTH_M = 9;

export interface Around extends Walls { bridge: number; tunnel: number }
export const openAir = (): Around => ({ ...WALLS.open, bridge: 0, tunnel: 0 });

/** What is around a place on the track. `everywhere` puts it in one kind of room whatever the world says. */
export function around(rooms: Room[], s: number, into: Around, everywhere: RoomKind | null = null): Around {
  Object.assign(into, WALLS[everywhere ?? "open"]);
  into.bridge = everywhere === "bridge" ? 1 : 0; into.tunnel = everywhere === "tunnel" ? 1 : 0;
  if (everywhere) return into;
  for (let i = 0; i < rooms.length; i++) {
    const { fromM, toM, kind } = rooms[i];
    if (s < fromM - MOUTH_M || s > toM + MOUTH_M || kind === "open") continue;
    const f = ease(s, fromM - MOUTH_M, fromM + MOUTH_M) * (1 - ease(s, toM - MOUTH_M, toM + MOUTH_M)), k = WALLS[kind];
    into.wet = Math.max(into.wet, f * k.wet); into.loud = Math.max(into.loud, f * k.loud);
    if (f > 0.02) { into.decay = Math.max(into.decay, k.decay); into.damp = Math.min(into.damp, k.damp); }
    if (kind === "bridge") into.bridge = Math.max(into.bridge, f);
    if (kind === "tunnel") into.tunnel = Math.max(into.tunnel, f);
  }
  return into;
}

/** Eight lines that feed each other, of lengths (s) with nothing in common. */
const LINES_S = [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617, 0.0713, 0.0797];
export class Echo {
  private readonly lines: Float32Array[]; private readonly at = new Int32Array(8); private readonly mem = new Float32Array(8); private readonly out = new Float32Array(8); private readonly gains = new Float32Array(8);
  private damp = 0.4; private decay = 1; private readonly rate: number;
  constructor(rate: number) { this.rate = rate; this.lines = LINES_S.map((s) => new Float32Array(Math.round(s * rate))); }
  set(decay: number, damp: number, dt: number): void {
    this.decay = follow(this.decay, decay, 0.15, dt); this.damp = follow(this.damp, damp, 0.15, dt);
    for (let k = 0; k < 8; k++) this.gains[k] = 10 ** (-3 * this.lines[k].length / this.rate / this.decay);
  }
  run(send: Float32Array, l: Float32Array, r: Float32Array, n: number, gain: number): void {
    const { lines, at, mem, out, gains, damp } = this;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = 0; k < 8; k++) { mem[k] += (lines[k][at[k]] - mem[k]) * (1 - damp); out[k] = mem[k] * gains[k]; sum += out[k]; }
      sum *= 0.25;
      for (let k = 0; k < 8; k++) { lines[k][at[k]] = out[k] - sum + send[i] * (k & 1 ? -0.35 : 0.35) + 1e-18; if (++at[k] >= lines[k].length) at[k] = 0; }
      l[i] += (out[0] + out[2] - out[4] - out[6]) * gain;
      r[i] += (out[1] + out[3] - out[5] - out[7]) * gain;
    }
  }
}
