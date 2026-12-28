// Runs the core in the browser's audio thread.

import { BLOCK, Core } from "./core.ts";
import { PROCESSOR } from "./processor.ts";

import type { Kit } from "./bank.ts";
import type { Setup } from "./core.ts";
import type { Room, Shot, Tick } from "./scene.ts";

export type ToCore = { setup: Omit<Setup, "rate"> } | { tell: Tick } | { shot: Shot } | { put: number } | { rooms: Room[] } | { know: Kit };

declare const sampleRate: number;
declare function registerProcessor(name: string, of: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort }
/** How often it says how it is doing: ten times a second. */
const SAY = 38;

class TrainSound extends AudioWorkletProcessor {
  private core: Core | null = null; private n = 0;
  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<ToCore>) => {
      if ("setup" in data) this.core = new Core({ ...data.setup, rate: sampleRate });
      else if ("tell" in data) this.core?.tell(data.tell);
      else if ("shot" in data) this.core?.shot(data.shot);
      else if ("put" in data) this.core?.put(data.put);
      else if ("rooms" in data) this.core?.rooms(data.rooms);
      else this.core?.know(data.know.train.id, data.know);
    };
  }
  process(_in: Float32Array[][], [[l, r]]: Float32Array[][]): boolean {
    if (!this.core || !r) return true;
    for (let i = 0; i < l.length; i += BLOCK) this.core.run(l.subarray(i, i + BLOCK), r.subarray(i, i + BLOCK), Math.min(BLOCK, l.length - i));
    if (++this.n % SAY === 0) this.port.postMessage(this.core.stats());
    return true;
  }
}
registerProcessor(PROCESSOR, TrainSound);
