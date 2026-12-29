// PROTOTYPE — times the same drive with one renderer after the other: node tests/webgpu-measure.ts <service or route query> [options]
//   --modes a,b   --runs N
//   --phases 0:20,1:20   steps of 50 ms a frame, or 0 for real time, and for how many seconds; each is timed by itself
//   --clock S     driven to that time of day first (s)
//   --from M      metres from the start to begin at      --keys v   pressed first
//   --free        without waiting for the screen, to see what a frame really takes      --gpu   times the graphics card too
//   --out FILE    adds each run to it as a line of JSON

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { parseArgs } from "node:util";

import { chromium } from "playwright-core";

import { CHROME, MODES, open } from "./webgpu-page.ts";

const { values: o, positionals: [query] } = parseArgs({ allowPositionals: true, options: {
  modes: { type: "string", default: MODES.join() }, runs: { type: "string", default: "1" }, phases: { type: "string", default: "0:20" }, clock: { type: "string" }, from: { type: "string" },
  keys: { type: "string", default: "" }, free: { type: "boolean", default: false }, gpu: { type: "boolean", default: false }, out: { type: "string" }, tell: { type: "string", default: "" },
} });

const at = (v: number[], f: number) => (v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(f * v.length))] : NaN);
const r1 = (v: number) => Math.round(v * 100) / 100;

for (let run = 0; run < Number(o.runs); run++) for (const mode of o.modes.split(",")) {
  // A browser of its own each time: nothing is kept from the run before, shaders least of all.
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--enable-gpu", "--use-angle=metal", "--enable-unsafe-webgpu", "--enable-precise-memory-info", ...(o.gpu ? ["--enable-webgpu-developer-features"] : []), ...(o.free ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : [])] });
  try {
    const { page, said } = await open(browser, `${query}&renderer=${mode}${o.gpu ? "&gpu" : ""}`);
    if (o.from) await page.evaluate((m) => { const e = (window as any).__ensen; e.seekTo(m); dispatchEvent(new KeyboardEvent("keydown", { key: "p" })); }, Number(o.from));
    if (o.clock) await page.evaluate(async (clock) => {
      const e = (window as any).__ensen;
      e.autopilot(20);
      for (let i = 0; i < 2; i++) dispatchEvent(new KeyboardEvent("keydown", { key: "r" }));
      while (e.service.view().clockS < clock) await new Promise(requestAnimationFrame);
      e.autopilot(0);
    }, Number(o.clock));
    for (const k of o.keys) await page.keyboard.press(k);
    await page.waitForTimeout(2500);
    for (const [speed, seconds] of o.phases.split(",").map((v) => v.split(":").map(Number))) {
    const got = await page.evaluate(async ({ seconds, speed }) => {
      const e = (window as any).__ensen, t = (window as any).__timing, from = t.frames.length, gpuFrom = Object.fromEntries(Object.entries(t.gpu).map(([k, v]: any) => [k, v.length])), pos = e.pos;
      e.autopilot(speed);
      await new Promise((r) => setTimeout(r, seconds * 1000));
      const f = t.frames.slice(from), gaps = f.slice(1).map((v: any, i: number) => v.at - f[i].at), info = t.renderers.world?.info;
      return { first: t.first, gaps, cpu: f.map((v: any) => v.cpu), gpu: Object.entries(t.gpu).map(([k, v]: any) => v.slice(gpuFrom[k])), went: e.pos - pos, calls: info?.render.drawCalls ?? info?.render.calls, triangles: info?.render.triangles, held: { ...info?.memory }, shows: e.shows };
    }, { seconds, speed });
    const cdp = await browser.newBrowserCDPSession(), { processInfo } = await cdp.send("SystemInfo.getProcessInfo"), pid = processInfo.find((p) => p.type === "GPU")!.id;
    const feet = execFileSync("footprint", ["-p", String(pid)], { encoding: "utf8" }), gpuMB = /Footprint: ([\d.]+ [KMG]B)/.exec(feet)?.[1];
    const own = await page.context().newCDPSession(page);
    await own.send("HeapProfiler.collectGarbage");
    const jsMB = await page.evaluate(() => (performance as any).memory.usedJSHeapSize / 1e6);
    const { gaps, cpu, gpu } = got as { gaps: number[]; cpu: number[]; gpu: number[][] }, sum = (f: number) => gpu.reduce((all, v) => all + (v.length ? at(v, f) : 0), 0);
    const row = {
      query, mode, tell: o.tell, from: o.from, clock: o.clock, speed, keys: o.keys, free: o.free, frames: gaps.length, median: r1(at(gaps, 0.5)), p99: r1(at(gaps, 0.99)), over17: r1((100 * gaps.filter((g) => g > 17).length) / gaps.length),
      over50: gaps.filter((g) => g > 50).length, worst: r1(Math.max(...gaps)), cpu: r1(at(cpu, 0.5)), cpu99: r1(at(cpu, 0.99)), cpuWorst: r1(Math.max(...cpu)), gpu: r1(sum(0.5)) || null, gpu99: r1(sum(0.99)) || null, gpuN: gpu.map((v) => v.length),
      cab: Math.round(got.first.cab), world: Math.round(got.first.world), ready: Math.round(got.first.ready), jsMB: Math.round(jsMB), gpuMB, went: Math.round(got.went), calls: got.calls, triangles: got.triangles, held: got.held, shows: got.shows, said: said.length, one: said[0]?.slice(0, 120),
    };
    if (o.out) fs.appendFileSync(o.out, `${JSON.stringify(row)}\n`);
    const { query: _q, held: _h, shows: _s, free: _f, tell: _t, ...short } = row;
    console.log(JSON.stringify(short).replaceAll('"', ""));
    }
  } catch (e) { console.log(mode, String(e).slice(0, 200)); }
  await browser.close();
}
