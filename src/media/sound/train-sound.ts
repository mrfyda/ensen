// The sound of a drive, as the page has it: it opens the browser's audio at the first key, makes
// the train's sounds out of the way, and tells the core in the audio thread what goes on.

import { DRIVER } from "./scene.ts";
import { PROCESSOR } from "./processor.ts";
import { soundTrain } from "./train.ts";
import workletUrl from "./worklet.ts?worker&url";

import type { Bank, Kit } from "./bank.ts";
import type { Wanted } from "./bank-worker.ts";
import type { Ear, Room, Shot, SoundWorld, Tick } from "./scene.ts";
import type { Sounding } from "./train.ts";
import type { ToCore } from "./worklet.ts";

/** Whatever the loudspeakers run at: every sound is made for this (Hz). */
export const RATE = 48_000;

const made = new Map<string, Promise<Bank | Kit>>();       // so that each is worked out once
function work<T extends Bank | Kit>(unit: Sounding, units: number, whole: boolean): Promise<T> {
  const key = `${unit.id} ${whole ? units : "beside"}`;
  let sounds = made.get(key);
  if (!sounds) made.set(key, sounds = new Promise((done, fail) => {
    const worker = new Worker(new URL("./bank-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => { done(data); worker.terminate(); };
    worker.onerror = (e) => { fail(new Error(e.message || `the sounds of ${unit.id} could not be made`)); worker.terminate(); };
    worker.postMessage({ train: soundTrain(unit, units), rate: RATE, whole } satisfies Wanted);
  }));
  return sounds as Promise<T>;
}

/** The node that sounds, in a context the caller owns. */
export async function createNode(ctx: BaseAudioContext, unit: Sounding, units: number, world: SoundWorld, ear: Ear, posM: number): Promise<AudioWorkletNode> {
  const [bank] = await Promise.all([work<Bank>(unit, units, true), ctx.audioWorklet.addModule(workletUrl)]);
  const node = new AudioWorkletNode(ctx, PROCESSOR, { numberOfInputs: 0, outputChannelCount: [2] });
  node.port.postMessage({ setup: { bank, world, ear, posM } } satisfies ToCore);
  return node;
}

export interface TrainSound {
  /** Browsers let nothing sound before the first key or click: call it from there. */
  start(): void;
  /** With every picture. */
  update(now: Tick): void;
  /** The train was put somewhere else: nothing on the way there sounds. */
  putAt(posM: number): void;
  horn(on: boolean): void;
  chime(): void;
  /** Asked for by the Service. A limit's two tones may be asked for on every tick: they keep their own pace. */
  serviceSound(kind: string): void;
  /** What is known of the land beside the line grows as it comes into view. */
  rooms(rooms: Room[]): void;
  /** Another kind of train is near: its motors or engine are made ready. */
  expect(unit: string): void;
  toggleMute(): boolean;
  stats(): Record<string, unknown>;
  /** Falls silent for good. */
  stop(): void;
  readonly started: boolean;
  readonly muted: boolean;
}

const SHOTS: Record<string, Shot> = { doors_open: "doorsOpen", doors_close: "doorsClose", limit_warn: "warn", limit_over: "over", limit_brake: "brake", eb: "emergency" };
/** The least between two of the tones of a limit (ms). */
const PACE: Record<string, number> = { limit_warn: 1400, limit_over: 700 };

/** `unit` finds the profile of another train that comes by. */
export function createTrainSound(train: Sounding, units: number, world: SoundWorld, unit: (id: string) => Promise<Sounding>): TrainSound {
  let ctx: AudioContext | null = null, node: AudioWorkletNode | null = null, master: GainNode | null = null, muted = false, stopped = false, blowing = false, spokeMs = -Infinity;
  let ear = DRIVER, posM = 0, rooms: Room[] | null = null, stats: Record<string, unknown> = {};
  const expected = new Set<string>(), kits: Kit[] = [], tell = (m: ToCore) => node?.port.postMessage(m), failed = (err: unknown) => console.error("[sound]", err);
  work(train, units, true).catch(failed);                  // begun before the first key: it takes a second or so

  async function open(ctx: AudioContext): Promise<void> {
    const it = await createNode(ctx, train, units, world, ear, posM);
    if (stopped) return;
    node = it;
    it.port.onmessage = ({ data }) => { stats = data; };
    it.connect(master!);
    if (rooms) tell({ rooms });
    for (const kit of kits) tell({ know: kit });
    if (blowing) tell({ shot: "horn" });
  }
  return {
    start() {
      if (ctx || stopped) return;
      ctx = new AudioContext({ sampleRate: RATE, latencyHint: "interactive" });
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
      void ctx.resume();
      // A page that is not served safely (https, or this computer) gets no audio thread.
      if (!ctx.audioWorklet) { console.warn("[sound] this address gives the page no audio thread: the drive is silent"); return; }
      open(ctx).catch(failed);
    },
    update(now) { ear = now.ear; posM = now.posM; tell({ tell: now }); },
    putAt(at) { posM = at; tell({ put: at }); },
    horn(on) { if (on !== blowing) { blowing = on; tell({ shot: on ? "horn" : "hornOff" }); } },
    chime() { tell({ shot: "chime" }); },
    serviceSound(kind) {
      const shot = SHOTS[kind], nowMs = performance.now();
      if (!shot || nowMs - spokeMs < (PACE[kind] ?? 0)) return;
      if (PACE[kind]) spokeMs = nowMs;
      tell({ shot });
    },
    rooms(all) { rooms = all; tell({ rooms: all }); },
    expect(id) {
      if (expected.has(id)) return;
      expected.add(id);
      unit(id).then((u) => work<Kit>(u, 1, false)).then((kit) => { kits.push(kit); tell({ know: kit }); }, failed);
    },
    toggleMute() { muted = !muted; if (ctx) master!.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.05); return muted; },
    stats: () => ({ state: ctx?.state ?? "not started", ...stats }),
    stop() { stopped = true; void ctx?.close(); },
    get started() { return ctx !== null; },
    get muted() { return muted; },
  };
}
