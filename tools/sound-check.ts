// ─────────────────────────────────────────────────────────────────────────
//  pnpm sound:check [train …] [--set]
//
//  Measures the sound of every train over the standard run (src/media/sound/standard-run.ts),
//  in the cab and from the first camera beside it, with no browser: how loud it is, whether
//  it clips, clicks or runs away, whether a stand is quiet and steady, and what it costs.
//  Every train is meant to be as loud as the others: --set writes what brings it there
//  into its profile.
//
//  How it SOUNDS, no number tells.
// ─────────────────────────────────────────────────────────────────────────

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

import { parse } from "yaml";

import { makeBank } from "../src/media/sound/bank.ts";
import { BLOCK, Core } from "../src/media/sound/core.ts";
import { DRIVER } from "../src/media/sound/scene.ts";
import { CAMERAS, standardRun } from "../src/media/sound/standard-run.ts";
import { soundTrain } from "../src/media/sound/train.ts";

import type { TrainProfile } from "../schemas/types.js";

const ROOT = path.join(import.meta.dirname, ".."), RATE = 48_000;
/** LUFS over the whole run, and how far off it a train may be. */
const TARGET = -21, NEAR = 0.7;
/** The most before the limiter, which rounds off what is over 0.7: beyond this it would be heard. */
const LOUDEST = 1.2;
/** Of one processor core, at least this fast (%). */
const COSTS = 12;
type View = "cab" | "outside";
interface Measured { train: string; view: View; lufs: number; peak: number; rounded: number; steps: number; bad: number; at90: number; stand: number; wanders: number; cost: number; madeMs: number; told: string; level: number }

const file = (id: string) => path.join(ROOT, "trains", id, "profile.yaml");

/** K-weighting of ITU-R BS.1770, at 48 kHz. */
function weighted(x: Float32Array): Float32Array {
  const y = new Float32Array(x.length);
  let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, d1 = 0, d2 = 0;
  for (let i = 0; i < x.length; i++) {
    const u = x[i], v = 1.53512485958697 * u - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - 0.73248077421585 * b2; a2 = a1; a1 = u; b2 = b1; b1 = v;
    const w = v - 2 * c1 + c2 + 1.99004745483398 * d1 - 0.99007225036621 * d2; c2 = c1; c1 = v; d2 = d1; d1 = w; y[i] = w;
  }
  return y;
}
/** Gated loudness of a stretch. */
function lufs(l: Float32Array, r: Float32Array): number {
  const a = weighted(l), b = weighted(r), long = 0.4 * RATE, loud = (v: number) => -0.691 + 10 * Math.log10(v + 1e-15), mean = (v: number[]) => v.reduce((p, q) => p + q, 0) / v.length, all: number[] = [];
  for (let i = 0; i + long <= a.length; i += long / 4) { let s = 0; for (let j = i; j < i + long; j++) s += a[j] * a[j] + b[j] * b[j]; all.push(s / long); }
  const heard = all.filter((v) => loud(v) > -70), gate = loud(mean(heard)) - 10;
  return loud(mean(heard.filter((v) => loud(v) > gate)));
}

function measure(id: string, view: View): Measured {
  const profile = parse(fs.readFileSync(file(id), "utf8")) as TrainProfile, train = soundTrain(profile), run = standardRun(profile.physics, train.lengthM), ear = view === "cab" ? DRIVER : CAMERAS.riding;
  const t0 = performance.now(), bank = makeBank(train, RATE), madeMs = performance.now() - t0, core = new Core({ rate: RATE, bank, world: structuredClone(run.world), ear, posM: 0 });
  const blocks = Math.floor(run.lengthS * RATE / BLOCK), l = new Float32Array(blocks * BLOCK), r = new Float32Array(blocks * BLOCK);
  let next = 0, blows = false, peak = 0;
  const c0 = process.threadCpuUsage();
  for (let b = 0; b < blocks; b++) {
    const s = b * BLOCK / RATE;
    if (s >= next) { next += 1 / 60; const { horn, ...m } = run.at(s); core.tell({ ...m, ear, live: true }); if (horn !== blows) core.shot((blows = horn) ? "horn" : "hornOff"); }
    core.run(l.subarray(b * BLOCK, (b + 1) * BLOCK), r.subarray(b * BLOCK, (b + 1) * BLOCK), BLOCK);
    peak = Math.max(peak, core.peak);
  }
  const cost = process.threadCpuUsage(c0).user / 1e4 / run.lengthS;
  let steps = 0, bad = 0, rounded = 0;
  for (const c of [l, r]) {
    let usual = 1e-4;
    for (let i = 2; i < c.length; i++) {
      if (!Number.isFinite(c[i])) bad++;
      if (Math.abs(c[i]) > 0.7) rounded++;
      // A click: a bend from one sample to the next far beyond those around it, at a stand, where nothing strikes.
      const bend = Math.abs(c[i] - 2 * c[i - 1] + c[i - 2]);
      if (bend > 0.02 && bend > 14 * usual && i < 8.9 * RATE) steps++;
      usual += (bend - usual) * 0.002;
    }
  }
  const level = (from: number, to: number) => { let s = 0; for (let i = Math.floor(from * RATE); i < to * RATE; i++) s += (l[i] ** 2 + r[i] ** 2) / 2; return 10 * Math.log10(s / ((to - from) * RATE) + 1e-12); };
  const mark = (what: string) => run.marks.find((m) => m.what.startsWith(what))!.atS, fast = run.marks[3].atS, quiet = [2, 3, 4, 5, 6, 7].map((s) => level(s, s + 1));
  return { train: id, view, lufs: lufs(l, r), peak, rounded: rounded / RATE * 500, steps, bad, at90: level(fast + 1, fast + 4), stand: level(mark("Stand"), 8), wanders: Math.max(...quiet) - Math.min(...quiet), cost, madeMs, told: core.brakes.told.join(" "), level: profile.sound.level[view] };
}

if (!isMainThread) {
  const { train, view } = workerData as Pick<Measured, "train" | "view">;
  parentPort!.postMessage(measure(train, view));
} else {
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { set: { type: "boolean", default: false } } });
  const trains = positionals.length ? positionals : fs.readdirSync(path.join(ROOT, "trains")).filter((id) => fs.existsSync(file(id))), jobs = trains.flatMap((train) => (["cab", "outside"] as const).map((view) => ({ train, view }))), all: Measured[] = [];
  const next = async (): Promise<void> => {
    const job = jobs.shift();
    if (!job) return;
    all.push(await new Promise<Measured>((done, fail) => new Worker(new URL(import.meta.url), { workerData: job }).once("message", done).once("error", fail)));
    return next();
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, os.availableParallelism() - 2)) }, next));
  let failed = 0;
  console.log("train          heard from   LUFS   most  rounded  clicks  at speed  stand  wanders  cost   made");
  for (const m of all.sort((a, b) => a.train.localeCompare(b.train) || a.view.localeCompare(b.view))) {
    const wrong = [
      m.bad && "not a number", m.steps && "clicks at a stand", m.peak > LOUDEST && "too loud before the limit", m.wanders > 3 && "a stand is not steady", m.cost > COSTS && "costs too much",
      !o.set && Math.abs(m.lufs - TARGET) > NEAR && "not as loud as the others (--set)", m.at90 - m.stand < 2 && "a stand is as loud as a run",
    ].filter(Boolean);
    if (wrong.length) failed++;
    console.log(`${m.train.padEnd(14)} ${m.view.padEnd(9)} ${m.lufs.toFixed(1).padStart(7)} ${m.peak.toFixed(2).padStart(6)} ${m.rounded.toFixed(0).padStart(5)} ms ${String(m.steps).padStart(6)} ${m.at90.toFixed(0).padStart(6)} dB ${m.stand.toFixed(0).padStart(4)} dB ${m.wanders.toFixed(1).padStart(5)} dB ${m.cost.toFixed(1).padStart(5)} % ${m.madeMs.toFixed(0).padStart(5)} ms${wrong.length ? `   ${wrong.join(", ")}` : ""}`);
  }
  if (o.set) for (const id of trains) {
    const to = (view: View) => { const m = all.find((v) => v.train === id && v.view === view)!; return (m.level + TARGET - m.lufs).toFixed(1); };
    fs.writeFileSync(file(id), fs.readFileSync(file(id), "utf8").replace(/^ {2}level: \{[^}]*\}/m, `  level: { cab: ${to("cab")}, outside: ${to("outside")} }`));
  }
  if (failed) process.exitCode = 1;
}
