// Drives the core of the sound without a browser, for the tests.

import path from "node:path";

import { makeBank, makeKit } from "../src/media/sound/bank.ts";
import { BLOCK, Core } from "../src/media/sound/core.ts";
import { DRIVER, NOWHERE } from "../src/media/sound/scene.ts";
import { soundTrain } from "../src/media/sound/train.ts";
import { loadProfile, must } from "./helpers.ts";
import { FILES, readJson, ROOT } from "./sources.ts";

import type { Bank, Kit } from "../src/media/sound/bank.ts";
import type { SoundWorld, Tick } from "../src/media/sound/scene.ts";
import type { NetworkFilms } from "../schemas/types.js";

export { ROOT };
export const RATE = 48_000;

const made = new Map<string, { bank: Bank; kit: Kit }>();   // a second or two each
export function voiced(id: string): { bank: Bank; kit: Kit } {
  let it = made.get(id);
  if (!it) { const train = soundTrain(loadProfile(id)); made.set(id, it = { bank: makeBank(train, RATE), kit: makeKit(train, RATE) }); }
  return it;
}
export const engineOf = (id: string) => must(loadProfile(id).sound.engine, `${id}'s engine`);
export const world = (some: Partial<SoundWorld> = {}): SoundWorld => structuredClone({ ...NOWHERE, ...some });

/** dB of a stretch of one ear. */
export function level(c: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = Math.floor(from * RATE); i < Math.floor(to * RATE); i++) sum += c[i] * c[i];
  return 10 * Math.log10(sum / ((to - from) * RATE) + 1e-12);
}

type Now = { notch: number; velMs: number } & Partial<Pick<Tick, "ear" | "others" | "live">>;

/** Drives a core for some seconds: the handle, the speed and the listener by the second. `each` is called at every whole one. */
export function drive(id: string, w: SoundWorld, forS: number, at: (s: number) => Now, before?: (core: Core) => void, each?: (core: Core, s: number) => void) {
  const core = new Core({ rate: RATE, bank: voiced(id).bank, world: w, ear: at(0).ear ?? DRIVER, posM: 0 }), l: Float32Array = new Float32Array(Math.floor(forS * RATE / BLOCK) * BLOCK), r = new Float32Array(l.length);
  before?.(core);
  const play = (seconds: number, now: (s: number) => Now, fromM: number, outL: Float32Array, outR: Float32Array) => {
    let posM = fromM, whole = -1;
    for (let b = 0; b < Math.floor(seconds * RATE / BLOCK); b++) {
      const s = b * BLOCK / RATE, { live = true, ...it } = now(s);
      if (Math.floor(s) > whole) each?.(core, whole = Math.floor(s));
      if (b % 6 === 0) core.tell({ posM, ear: DRIVER, ...it, live });
      if (live) posM += it.velMs * BLOCK / RATE;
      core.run(outL.subarray(b * BLOCK, (b + 1) * BLOCK), outR.subarray(b * BLOCK, (b + 1) * BLOCK), BLOCK);
    }
  };
  play(forS, at, 0, l, r);
  return {
    core, l, r, both: (from: number, to: number) => (level(l, from, to) + level(r, from, to)) / 2,
    /** Goes on from a place, and lets what is heard of it go. */
    run(seconds: number, now: (s: number) => Now, fromM: number) { const n = Math.floor(seconds * RATE / BLOCK) * BLOCK; play(seconds, now, fromM, new Float32Array(n), new Float32Array(n)); },
  };
}

/** A filmed Route's way over the network, and the network, from the files. */
export function networkTrackOnDisk(route: string) {
  const { network } = FILES, { films } = readJson(path.join(network, "films.json")) as NetworkFilms;
  return { way: films.find((f) => f.route === route), from: { index: readJson(path.join(network, "index.json")), piece: async (id: string) => readJson(path.join(network, "pieces", `${id}.json`)) } };
}
