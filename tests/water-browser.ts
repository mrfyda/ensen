// ─────────────────────────────────────────────────────────────────────────
//  node tests/water-browser.ts [service/date/metres …] [--url URL]
//
//  Whether water flows in the real page: while the autopilot drives past some, every
//  picture has to find each wave as much further on as the time since the last one says,
//  at the same place on earth, and a paused game has to find them where they were.
//
//  Needs a running dev server (`pnpm dev`).
// ─────────────────────────────────────────────────────────────────────────

import { parseArgs } from "node:util";

import { browse, open } from "./game-page.ts";
import { alone } from "./pictures.ts";

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { url: { type: "string", default: "http://localhost:5173/" } } });
await alone();
const browser = await browse();
let bad = 0;
for (const at of positionals.length ? positionals : ["19221/2026-12-30/9000", "993/2026-12-30/30000"]) {
  const [service, date, metres] = at.split("/"), { page } = await open(browser, o.url, `${service}/${date}`);
  const [driven, paused] = await page.evaluate(async (from) => {
    // The page's own: Vite gives a file another address once it has changed.
    const water = performance.getEntriesByType("resource").map((r) => r.name).findLast((n) => n.includes("/src/route/water.ts"))!, { waves, WAVES } = await import(/* @vite-ignore */ water) as { waves: { waveAt: { value: number[] } }; WAVES: { x: number; z: number; speed: number }[] };
    const e = (window as any).__ensen, view = e.outside, line = view.stands.world.line, own = view.renderFrom, full = 2 * Math.PI;
    const press = (key: string) => dispatchEvent(new KeyboardEvent("keydown", { key })), rest = (ms: number) => new Promise((done) => setTimeout(done, ms));
    /** For each picture: the time since the last one, and how much time the wave that is furthest from it has run in (ms). */
    async function watch(pictures: number) {
      const seen: { ms: number; run: number[] }[] = [];
      let origin: { x: number; y: number } | null = null;
      view.renderFrom = (posM: number, ...more: unknown[]) => {
        own.call(view, posM, ...more);
        const p = line.at(line.fromEngine(posM)), at = (origin ??= { x: p.x, y: p.y });
        seen.push({ ms: document.timeline.currentTime as number, run: WAVES.map((w, i) => waves.waveAt.value[i] + w.x * (at.x - p.x) - w.z * (at.y - p.y)) });
      };
      while (seen.length < pictures) await rest(100);
      view.renderFrom = own;
      return seen.slice(1).map(({ ms, run }, i) => {
        const passed = ms - seen[i].ms, ran = WAVES.map(({ speed }, k) => { const on = (((seen[i].run[k] - run[k]) % full) + full) % full; return (Math.min(on, full - on) / speed) * 1000; });
        return { passed, ran: ran.reduce((a, b) => (Math.abs(b - passed) > Math.abs(a - passed) ? b : a)) };
      });
    }
    e.seekTo(from);
    press("p");
    e.autopilot(0);
    await rest(4000);
    const driven = await watch(300);
    press("p");
    await rest(300);
    return [driven, await watch(60)];
  }, Number(metres));
  const off = driven.map(({ passed, ran }) => Math.abs(ran - Math.min(50, passed))), wrong = off.filter((v) => v > 3).length, moved = paused.filter(({ passed, ran }) => Math.abs(ran - passed) < passed - 0.01).length;
  console.log(`${wrong || moved ? "FAILED" : "ok    "} ${at}: ${driven.length} pictures, ${wrong} with waves that ran too far or not far enough, ${Math.max(...off).toFixed(1)} ms at worst; ${moved} of ${paused.length} moved while paused`);
  if (wrong || moved) bad++;
  await page.close();
}
await browser.close();
process.exitCode = bad ? 1 : 0;
