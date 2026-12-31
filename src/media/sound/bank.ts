// Every sound of one kind of train, worked out from what its profile says of it. No recording is
// in it: the profile's figures were read off some, and it says which.
//
// It takes a second or so, and is made out of the page's way (bank-worker.ts).

import { bangs, bellAndChime, buzzer, compressor, flange, hiss, horn, lurch, squeals, strikes, tune } from "./made.ts";
import { noise, rollingInside, rollingOutside, thirds } from "./noise.ts";
import { between, db } from "./parts.ts";

import type { Bang, HornSound, Strikes } from "./made.ts";
import type { Loop } from "./noise.ts";
import type { Alert, SoundTrain, Voice } from "./scene.ts";

/** How loud a sound is beside the train, and in its cab. */
export interface Loud { gain: number; cabGain: number }

/** What is needed of a train that is not driven here: its engine or motors, and its hum. */
export interface Kit { train: SoundTrain; motors: Loud; engine: Loud; bangs: Bang[]; hum: Loud & { of: Float32Array } }

export interface Bank extends Omit<Kit, "hum"> {
  /** Smooth wheels, and those that blocks have roughened: each only where the train has some. */
  rolling: Loud & { smooth: Loop[]; rough: Loop[]; cab: Loop[] };
  hits: Loud & Strikes & { flange: Float32Array };
  /** What hums while it stands. */
  idle: Loud & { out: Float32Array; cab: Float32Array };
  air: Loud & { apply: Float32Array; release: Float32Array; dump: Float32Array; doors: Float32Array };
  brake: Loud & { rub: Float32Array; squeals: Float32Array[]; stop: Float32Array };
  compressor: Loud & { of: Float32Array };
  horn: Loud & HornSound;
  /** Of the doors as they close. */
  beeps: Float32Array;
  alerts: Record<Alert, Float32Array>;
}

/** Shoes on the tread, and pads on discs. */
const RUBS = { blocks: between([[80, -14], [250, -4], [600, 0], [1500, -1], [3000, -5], [5000, -12], [9000, -26]]), discs: between([[90, -16], [400, -6], [1100, 0], [2200, -3], [4000, -12], [9000, -30]]) };
/** Beside a train that stands: the fans and converters of an electric one; what is left of a diesel's without its engine. */
const HUMS = { electric: between([[90, -6], [250, 0], [600, -3], [1500, -10], [4000, -22], [9000, -40]]), diesel: between([[60, -8], [200, -10], [900, -24], [4000, -46]]) };

const loudness = (voice: Voice): Pick<Kit, "motors" | "engine"> => ({
  motors: { gain: 0.36 * db(voice.motors?.db ?? 0), cabGain: 0.7 * db(voice.motors?.cabDb ?? 0) },
  engine: { gain: 1.1 * db(voice.engine?.db ?? 0), cabGain: 0.85 * db(voice.engine?.cabDb ?? 0) },
});
const engineOf = ({ engine }: Voice, rate: number) => (engine ? bangs(rate, engine.cylinders, engine.higher) : []);
const humOf = ({ engine, hum }: Voice, rate: number) => ({ of: noise(rate, engine ? HUMS.diesel : HUMS.electric, 51, 17, hum.outside), gain: (engine ? 0.02 : 0.3) * db(hum.outsideDb ?? 0) });

export function makeKit(train: SoundTrain, rate: number): Kit {
  const { voice } = train;
  return { train, ...loudness(voice), bangs: engineOf(voice, rate), hum: { ...humOf(voice, rate), cabGain: 0 } };
}

export function makeBank(train: SoundTrain, rate: number): Bank {
  const { voice, bogies, topKmh } = train, { cab, hum, compressor: pump } = voice, pipe = voice.air === "pipe", stands = humOf(voice, rate);
  const blocks = bogies.some((b) => b.blocks), front = bogies[0].blocks;
  return {
    train, ...loudness(voice), bangs: engineOf(voice, rate),
    rolling: {
      smooth: bogies.some((b) => !b.blocks) ? rollingOutside(rate, false, topKmh) : [], rough: blocks ? rollingOutside(rate, true, topKmh) : [],
      cab: rollingInside(rate, front, topKmh, thirds(cab.running), cab.runningKmh), gain: 1, cabGain: 2,
    },
    hits: { ...strikes(rate), flange: flange(rate), gain: 1.2, cabGain: 1.5 },
    idle: { out: stands.of, cab: noise(rate, thirds(cab.standing), 52, 18, hum.cab), gain: stands.gain, cabGain: 2 * db(cab.standingDb) },
    // The long pipe of a train with a locomotive takes its time; the valves of a multiple unit are told by wire.
    air: {
      apply: hiss(rate, pipe ? 0.9 : 0.42, 3400, 0.6, 0.3, 0.006, 3, 0.9), release: hiss(rate, pipe ? 2.6 : 1.5, 2500, 0.6, 0.32, 0.03, 4), dump: hiss(rate, 3.2, 1700, 0.45, 0.3, 0.004, 5, 2),
      doors: hiss(rate, 0.8, 2900, 0.8, 0.35, 0.02, 7, 0.5), gain: 0.85, cabGain: pipe ? 0.5 : 0.26,
    },
    brake: { rub: noise(rate, blocks ? RUBS.blocks : RUBS.discs, 31, 17), squeals: squeals(rate, blocks), stop: lurch(rate), gain: blocks ? 0.9 : 0.5, cabGain: blocks ? 0.5 : 0.28 },
    compressor: { of: compressor(rate, pump.kind, pump.turnsHz, pump.humTurns), gain: 0.36, cabGain: 0.24 },
    horn: { ...horn(rate, voice.horn.hz, voice.horn.inTurn), gain: 3.4, cabGain: 1.5 },
    beeps: tune(rate, [0, 1, 2, 3].map((i) => [voice.doors.beepHz, i * 0.22, 0.12])),
    alerts: {
      warn: tune(rate, [[880, 0, 0.14]]), over: tune(rate, [[990, 0, 0.12], [990, 0.17, 0.12]]),
      brake: tune(rate, [[1175, 0, 0.16], [784, 0.18, 0.3]]), emergency: tune(rate, [[660, 0, 0.22], [1980, 0, 0.22, 0.3], [495, 0.24, 0.4], [1485, 0.24, 0.4, 0.3]]),
      chime: tune(rate, [[784, 0, 0.5], [1047, 0.2, 0.6]]), buzzer: buzzer(rate), ats: bellAndChime(rate),
    },
  };
}
