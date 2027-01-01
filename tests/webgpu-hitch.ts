// PROTOTYPE — how long a frame takes when something new has to be made: node tests/webgpu-hitch.ts [mode …]

import { chromium } from "playwright-core";

import { CHROME, MODES, open } from "./webgpu-page.ts";

const modes = process.argv.slice(2);
for (const mode of modes.length ? modes : MODES) {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--enable-gpu", "--use-angle=metal", "--enable-unsafe-webgpu"] });
  const { page } = await open(browser, `service=18839&date=2026-12-30&renderer=${mode}`), rows: string[] = [];
  await page.waitForTimeout(2000);
  const after = (what: string, act: string, ms = 2500) => page.evaluate(async ({ what, act, ms }) => {
    const e = (window as any).__ensen, t = (window as any).__timing, from = t.frames.length;
    new Function("e", act)(e);
    await new Promise((r) => setTimeout(r, ms));
    const f = t.frames.slice(from), gaps = f.slice(1).map((v: any, i: number) => v.at - f[i].at), cpu = f.map((v: any) => v.cpu).sort((a: number, b: number) => b - a);
    return `${what}: longest frame ${Math.max(...gaps).toFixed(0)} ms, ${gaps.filter((g: number) => g > 17).length} over 17 ms; longest render calls ${cpu.slice(0, 3).map((v: number) => v.toFixed(0)).join(", ")} ms`;
  }, { what, act, ms });
  rows.push(await after("nothing", ""));
  // The sun a degree or so on, as every few minutes of a drive.
  rows.push(await after("the sun moves", "const { at } = e.outside; e.outside.at = (m, a, o) => at.call(e.outside, new Date(+m + 10 * 60_000), a, o);"));
  rows.push(await after("the sun moves again", "const { at } = e.outside; e.outside.at = (m, a, o) => at.call(e.outside, new Date(+m + 10 * 60_000), a, o);"));
  rows.push(await after("a cut to 11 km along", "e.seekTo(11013);", 6000));
  rows.push(await after("a cut to 5 km along", "e.seekTo(5031);", 6000));
  rows.push(await after("to the outside view", "dispatchEvent(new KeyboardEvent('keydown', { key: 'v' }));"));
  rows.push(await after("back to the cab", "dispatchEvent(new KeyboardEvent('keydown', { key: 'v' }));"));
  console.log(`${mode}\n  ${rows.join("\n  ")}`);
  await browser.close();
}
