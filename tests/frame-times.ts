// ─────────────────────────────────────────────────────────────────────────
//  node tests/frame-times.ts <service/date …> [options]
//
//  What a frame takes while the autopilot drives, in a browser of its own for every run:
//  how often a picture is late, the work on the page and on the graphics card, and what
//  it all holds. Give two addresses to time two versions of the game by turns.
//
//    --url A,B      where the game is served           (http://localhost:5173/)
//    --runs N       of each                            (3)
//    --seconds N    timed, after two to settle         (15)
//    --speed N      steps of 50 ms a frame, 0 for real time       (0)
//    --from M       metres from the start to begin at  (0)
//    --ratio N      pixels of the screen to one of the page       (1)
//    --free         do not wait for the screen: what a frame really takes
//    --firefox      in this browser instead
//
//  Over 10 ms is one picture missed on a screen of 120 a second, and over 17 is two. `--from` is of no use on a Service: a few
//  seconds after such a jump it puts the train back at its first stop. Give `service=19221&date=2026-12-30&from=Algés` instead.
// ─────────────────────────────────────────────────────────────────────────

import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

import { browse, open } from "./game-page.ts";
import { alone } from "./pictures.ts";

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: {
  url: { type: "string", default: "http://localhost:5173/" }, runs: { type: "string", default: "3" }, seconds: { type: "string", default: "15" }, speed: { type: "string", default: "0" },
  from: { type: "string", default: "0" }, ratio: { type: "string", default: "1" }, free: { type: "boolean", default: false }, firefox: { type: "boolean", default: false },
} });

/** Put in the page before its own scripts: times every frame, on the page and on each canvas's card. */
const TIMER = `{
  const T = window.__times = { frames: [], gpu: new Map(), seen: null, bytes: 0 }, own = requestAnimationFrame.bind(window), get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
    const gl = get.call(this, kind, ...more);
    if (kind === "webgl2" && gl && !T.gpu.has(gl)) T.gpu.set(gl, { ext: gl.getExtension("EXT_disjoint_timer_query_webgl2"), asked: [], took: [] });
    return gl;
  };
  window.requestAnimationFrame = (run) => own((now) => {
    const on = [...T.gpu].filter(([, g]) => g.ext && g.asked.length < 8);
    for (const [gl, g] of on) { const q = gl.createQuery(); gl.beginQuery(g.ext.TIME_ELAPSED_EXT, q); g.asked.push(q); }
    const from = performance.now();
    run(now);
    T.frames.push({ at: now, cpu: performance.now() - from });
    for (const [gl, g] of on) {
      gl.endQuery(g.ext.TIME_ELAPSED_EXT);
      while (g.asked.length && gl.getQueryParameter(g.asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = g.asked.shift(); g.took.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
    }
  });
}`;

const at = (v: number[], f: number) => (v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(f * v.length))] : NaN), r = (v: number) => Math.round(v * 100) / 100;

await alone(120);
for (const drive of positionals) {
  const rows = new Map<string, Record<string, number>[]>();
  for (let run = 0; run < Number(o.runs); run++) for (const url of o.url.split(",")) {
    const browser = await browse({ free: o.free, firefox: o.firefox }), began = performance.now();
    try {
      const { page, said } = await open(browser, url, drive, { ratio: Number(o.ratio), before: TIMER }), ready = performance.now() - began;
      const got = await page.evaluate(async ({ from, speed, seconds }) => {
        const e = (window as any).__ensen, t = (window as any).__times, rest = (s: number) => new Promise((done) => setTimeout(done, s * 1000));
        if (from) { e.seekTo(from); dispatchEvent(new KeyboardEvent("keydown", { key: "p" })); }
        e.autopilot(speed);
        await rest(2);
        const first = t.frames.length, asked = [...t.gpu.values()].map((g: any) => g.took.length);
        await rest(seconds);
        const f = t.frames.slice(first), pictures = performance.getEntriesByType("resource").filter((p) => p.name.includes("/surfaces/")) as PerformanceResourceTiming[];
        return { gaps: f.slice(1).map((v: any, i: number) => v.at - f[i].at), cpu: f.map((v: any) => v.cpu), gpu: [...t.gpu.values()].map((g: any, i: number) => g.took.slice(asked[i])), kB: pictures.reduce((sum, p) => sum + p.encodedBodySize, 0) / 1024, last: Math.max(0, ...pictures.map((p) => p.responseEnd)) };
      }, { from: Number(o.from), speed: Number(o.speed), seconds: Number(o.seconds) });
      let card = NaN;
      if (!o.firefox && process.platform === "darwin") {
        const { processInfo } = await (await browser.newBrowserCDPSession()).send("SystemInfo.getProcessInfo"), size = /Footprint: ([\d.]+) ([KMG])B/.exec(execFileSync("footprint", ["-p", String(processInfo.find((p) => p.type === "GPU")!.id)], { encoding: "utf8" }));
        if (size) card = Number(size[1]) * { K: 1e-3, M: 1, G: 1024 }[size[2] as "K" | "M" | "G"];
      }
      const { gaps, cpu, gpu } = got, both = (f: number) => gpu.reduce((sum: number, v: number[]) => sum + (v.length ? at(v, f) : 0), 0);
      const row = { frames: gaps.length, gap: at(gaps, 0.5), gap99: at(gaps, 0.99), over10: (100 * gaps.filter((g: number) => g > 10).length) / gaps.length, over17: (100 * gaps.filter((g: number) => g > 17).length) / gaps.length, worst: Math.max(...gaps), page: at(cpu, 0.5), page99: at(cpu, 0.99), card: both(0.5), card99: both(0.99), readyS: ready / 1000, cardMB: card, picturesKB: got.kB, picturesByS: got.last / 1000 };
      rows.set(url, [...(rows.get(url) ?? []), row]);
      if (said.length) console.log(url, said[0].slice(0, 200));
    } catch (e) { console.log(url, String(e).slice(0, 200)); }
    await browser.close();
  }
  for (const [url, list] of rows) console.log(drive, url.slice(-6), Object.keys(list[0]).map((k) => `${k} ${r(at(list.map((v) => v[k]), 0.5))}`).join(", "), `| over17 of each ${list.map((v) => r(v.over17)).join(" ")}`);
}
