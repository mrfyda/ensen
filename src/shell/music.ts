// MUSIC — plays the menu's tune (tune.ts), made in code: an electric piano in a large soft
// room. It begins with the first key or click, as browsers want it, and M turns it off.

import { now } from "./clock.ts";
import { onSet, settings } from "./settings.ts";
import { beat, BEAT_S, leaving } from "./tune.ts";

import type { Timetable } from "../../schemas/types.js";
import type { Leaving, Note } from "./tune.ts";

const KEPT = "ensen-music", RATE = 44_100, ROOM_S = 4.2;
/** So long before they are heard notes are handed to the browser, and how often (s). */
const AHEAD_S = 1.2, EVERY_S = 0.25;
/** The trains are looked up for so long at a time (ms). */
const LOOKS_MS = 3_600_000;

let timetable: Timetable | null = null, wanted = localStorage.getItem(KEPT) !== "off", touched = false, playing: { ctx: AudioContext; out: GainNode; timer: number } | null = null;

export const isOn = () => wanted;
export function useTimetable(tt: Timetable): void { timetable = tt; if (touched) void play(); }

export function toggle(): boolean {
  wanted = !wanted;
  localStorage.setItem(KEPT, wanted ? "on" : "off");
  if (wanted) void play(); else fadeOut();
  return wanted;
}

/** To be called on every key and click, for not each of them is one after which a page may sound. */
export function touch(): void {
  if (touched) return;
  touched = true;
  void play();
}

/** A drive has sounds of its own. */
export function end(): void { wanted = false; fadeOut(); }

onSet(() => { playing?.out.gain.setTargetAtTime(settings.gain, playing.ctx.currentTime, 0.05); });

function fadeOut(seconds = 1.2): void {
  if (!playing) return;
  const { ctx, out, timer } = playing;
  playing = null;
  clearInterval(timer);
  out.gain.setTargetAtTime(0, ctx.currentTime, seconds / 3);
  setTimeout(() => void ctx.close(), 2000 * seconds);
}

async function play() {
  if (!wanted || !timetable || playing) return;
  if (!(await wakeSound())) { touched = false; return; }
  const echo = await roomEcho();
  if (!wanted || playing) return;
  const ctx = new AudioContext({ sampleRate: RATE }), out = ctx.createGain(), from = ctx.currentTime + 0.3, wall = now() - ctx.currentTime * 1000;
  out.gain.value = 0;
  out.gain.setTargetAtTime(settings.gain, from, 1.1);
  out.connect(ctx.destination);
  playing = { ctx, out, timer: window.setInterval(ahead, EVERY_S * 1000) };
  const into = room(ctx, out, echo);
  let n = 0, last = 0, trains: Leaving[] = [], known = wall + from * 1000;
  function ahead() {
    const until = ctx.currentTime + AHEAD_S;
    // The page was asleep: what it missed is not played after it.
    if (from + n * BEAT_S < ctx.currentTime) n = Math.ceil((ctx.currentTime - from) / BEAT_S);
    for (; from + n * BEAT_S < until; n++) {
      const t = from + n * BEAT_S, moment = wall + t * 1000;
      if (moment > known - LOOKS_MS / 60) { trains.push(...leaving(timetable!, known, known + LOOKS_MS)); known += LOOKS_MS; }
      const k = trains.findIndex((l) => l.at > moment), left = trains.splice(0, k < 0 ? trains.length : k);
      const { keys, breath, breathS } = beat(n, left.filter((l) => l.at > moment - BEAT_S * 1000), last);
      for (const key of keys) { strike(ctx, into, t + 0.016 * Math.random(), key); last = key.midi; }
      for (const midi of breath) breathe(ctx, into, t, midi, breathS);
    }
  }
}

/** The first sound of a page makes it wait for the system's sound service, half a second and more. A silent clip starts that service beside the page. */
let awake: Promise<boolean> | null = null, clip: HTMLAudioElement | null = null;
/** Has the clip read before the first key: that alone can hold a page for 60 ms. */
export function prepare(): void { clip ??= Object.assign(new Audio(), { preload: "auto", src: URL.createObjectURL(silence()) }); }
/** Whether the browser lets the page sound. */
function wakeSound(): Promise<boolean> {
  return awake ??= (async () => {
    prepare();
    try { await clip!.play(); } catch (err) { if ((err as Error).name === "NotAllowedError") { awake = null; return false; } }
    await new Promise((r) => setTimeout(r, 1000));
    return true;
  })();
}
function silence(): Blob {
  const head = new DataView(new ArrayBuffer(44)), text = (at: number, s: string) => [...s].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0))), long = 2 * RATE;
  text(0, "RIFF"); head.setUint32(4, 36 + long, true); text(8, "WAVEfmt "); head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true);
  head.setUint32(24, RATE, true); head.setUint32(28, 2 * RATE, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true); text(36, "data"); head.setUint32(40, long, true);
  return new Blob([head, new Uint8Array(long)], { type: "audio/wav" });
}

/** What a room gives back of a sound, its high notes dying first: to the left and to the right. Made in pieces, or the page would wait for it. */
async function roomEcho(): Promise<Float32Array<ArrayBuffer>[]> {
  const sides = [0, 1].map(() => new Float32Array(Math.floor(RATE * ROOM_S)));
  for (const side of sides) for (let i = 0, low = 0; i < side.length;) {
    await new Promise((r) => setTimeout(r));
    for (const end = Math.min(side.length, i + PIECE); i < end; i++) {
      const t = i / RATE;
      low += (Math.random() * 2 - 1 - low) * (0.05 + 0.5 * Math.exp(-1.5 * t));
      side[i] = low * Math.exp(-1.25 * t) * Math.min(1, t * 60);
    }
  }
  return sides;
}
const PIECE = 24_000;

/** What the instruments play into: straight on, and by way of that room. */
function room(ctx: AudioContext, out: AudioNode, sides: Float32Array<ArrayBuffer>[]): AudioNode {
  const warm = ctx.createBiquadFilter(), dry = ctx.createGain(), send = ctx.createGain(), echo = ctx.createConvolver(), answer = ctx.createBuffer(2, sides[0].length, RATE);
  sides.forEach((side, i) => answer.copyToChannel(side, i));
  echo.buffer = answer;
  warm.type = "lowpass";
  warm.frequency.value = 3400;
  warm.Q.value = 0.3;
  dry.gain.value = 1.45;
  send.gain.value = 1.5;
  warm.connect(dry).connect(out);
  warm.connect(send).connect(echo).connect(out);
  return warm;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** An electric piano: a tone that another bends, strongly while the hammer strikes and then hardly, and the ring of its tine. */
function strike(ctx: AudioContext, into: AudioNode, t: number, { after, midi, loud, side, long }: Note) {
  t += after;
  const f = hz(midi), tone = ctx.createOscillator(), bend = ctx.createOscillator(), tine = ctx.createOscillator(), depth = ctx.createGain(), ring = ctx.createGain(), level = ctx.createGain(), pan = ctx.createStereoPanner();
  tone.frequency.value = bend.frequency.value = f;
  tone.detune.value = 4 * Math.random() - 2;
  tine.frequency.value = f * 6.98;
  depth.gain.setValueAtTime(f * (0.5 + 6 * loud), t);
  depth.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.9);
  ring.gain.setValueAtTime(loud * 0.1, t);
  ring.gain.exponentialRampToValueAtTime(1e-4, t + 0.14);
  level.gain.setValueAtTime(0, t);
  level.gain.linearRampToValueAtTime(loud, t + 0.006);
  level.gain.exponentialRampToValueAtTime(loud * 0.32, t + 0.7);
  level.gain.exponentialRampToValueAtTime(1e-4, t + long);
  pan.pan.value = side;
  bend.connect(depth).connect(tone.frequency);
  tine.connect(ring).connect(pan);
  tone.connect(level).connect(pan).connect(into);
  for (const o of [tone, bend, tine]) { o.start(t); o.stop(t + long + 0.05); }
}

/** Breath under a chord. */
function breathe(ctx: AudioContext, into: AudioNode, t: number, midi: number, long: number) {
  const level = ctx.createGain(), dark = ctx.createBiquadFilter();
  dark.type = "lowpass";
  dark.frequency.setValueAtTime(320, t);
  dark.frequency.linearRampToValueAtTime(760, t + long / 2);
  dark.frequency.linearRampToValueAtTime(320, t + long + 2);
  level.gain.setValueAtTime(0, t);
  level.gain.linearRampToValueAtTime(0.016, t + long * 0.45);
  level.gain.linearRampToValueAtTime(0, t + long + 2.2);
  for (const beside of [-7, 6]) {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = hz(midi);
    o.detune.value = beside;
    o.connect(dark);
    o.start(t);
    o.stop(t + long + 2.3);
  }
  dark.connect(level).connect(into);
}
