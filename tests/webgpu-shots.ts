// PROTOTYPE — the same places and moments with each renderer: node tests/webgpu-shots.ts <out dir> [name …]

import path from "node:path";

import { browse, MODES, open } from "./webgpu-page.ts";

const DAY = "service=18839&date=2026-12-30", DUSK = "service=18703&date=2026-12-30", NIGHT = "service=18801&date=2026-12-30", COAST = "service=19221&date=2026-12-30";
/** Which drive, how far the autopilot takes it (to a time in seconds) or where it is put down (m), and what is pressed there. */
const PLACES: Record<string, { query: string; clock?: number; at?: number; keys?: string }> = {
  "day-platform": { query: DAY, at: 0 },
  "day-tunnel": { query: DAY, at: 1300 },
  "day-mouth": { query: DAY, at: 2630 },
  "day-open": { query: DAY, at: 11013 },
  "day-train-far": { query: DAY, clock: 43627 },
  "day-train-near": { query: DAY, clock: 43772 },
  "day-outside": { query: DAY, at: 5031, keys: "v" },
  "day-outside-tunnel": { query: DAY, at: 1300, keys: "v" },
  "dusk-signals": { query: DUSK, clock: 62945 },
  "dusk-train": { query: DUSK, clock: 63223 },
  "dusk-outside": { query: DUSK, clock: 63223, keys: "v" },
  "night-platform": { query: NIGHT, at: 0 },
  "night-open": { query: NIGHT, at: 5031 },
  "coast-cab": { query: COAST, at: 9000 },
  "coast-outside": { query: COAST, at: 9000, keys: "vc" },
};
const [out, ...names] = process.argv.slice(2), modes = process.env.MODES?.split(",") ?? [...MODES];

const browser = await browse();
await Promise.all(modes.map(async (mode) => {
  for (const [name, { query, at, clock, keys = "" }] of Object.entries(PLACES)) {
    if (names.length && !names.includes(name)) continue;
    const { page, said } = await open(browser, `${query}&renderer=${mode}`);
    await page.addStyleTag({ content: "body *:not(:has(canvas)):not(canvas) { visibility: hidden !important }" });
    await page.evaluate(async ({ at, clock }) => {
      const e = (window as any).__ensen;
      if (clock) {
        // The same steps of the same length, so that both come to the same moment.
        e.autopilot(20);
        for (let i = 0; i < 2; i++) dispatchEvent(new KeyboardEvent("keydown", { key: "r" }));
        while (e.service.view().clockS < clock) await new Promise(requestAnimationFrame);
      }
      e.seekTo(at ?? e.pos);
    }, { at, clock });
    for (const k of keys) await page.keyboard.press(k);
    await page.waitForFunction(() => { const e = (window as any).__ensen; return e.outside?.readyAt(e.pos) ?? true; }, null, { timeout: 30_000 }).catch(() => said.push("not ready"));
    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(out, `${name}-${mode}.png`) });
    if (said.length) console.log(name, mode, said.length, [...new Set(said)].slice(0, 3).join(" | ").slice(0, 700));
    await page.close();
  }
}));
await browser.close();
