// Works a train's sounds out, out of the page's way.

import { makeBank, makeKit } from "./bank.ts";

import type { SoundTrain } from "./scene.ts";

export interface Wanted { train: SoundTrain; rate: number; /** All of it for the train that is driven, or what is heard of another. */ whole: boolean }

addEventListener("message", ({ data: { train, rate, whole } }: MessageEvent<Wanted>) => { postMessage(whole ? makeBank(train, rate) : makeKit(train, rate)); });
