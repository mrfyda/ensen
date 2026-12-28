// PROTOTYPE — the same places and moments with each renderer: node tests/webgpu-shots.ts <out dir> [name …]

import path from "node:path";

import { browse, MODES, open } from "./webgpu-page.ts";

/** Which drive, where on it (metres), and what is pressed there. `clock` drives on to a time first, for a train that is met there. */
const PLACES: Record<string, { query: string; at: number; keys?: string; clip?: [number, number, number, number] }> = JSON.parse(process.env.PLACES ?? "null") ?? {
  night: { query: "service=18801&date=2026-12-30", at: 0 },
};
const [out, ...names] = process.argv.slice(2), modes = process.env.MODES?.split(",") ?? [...MODES];

const browser = await browse();
await Promise.all(modes.map(async (mode) => {
  for (const [name, { query, at, keys = "" }] of Object.entries(PLACES)) {
    if (names.length && !names.includes(name)) continue;
    const { page, said } = await open(browser, `${query}&renderer=${mode}`);
    await page.addStyleTag({ content: "body *:not(:has(canvas)):not(canvas) { visibility: hidden !important }" });
    await page.evaluate((m) => (window as any).__ensen.seekTo(m), at);
    for (const k of keys) await page.keyboard.press(k);
    await page.waitForFunction(() => { const e = (window as any).__ensen; return e.outside?.readyAt(e.pos) ?? true; }, null, { timeout: 30_000 }).catch(() => said.push("not ready"));
    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(out, `${name}-${mode}.png`) });
    if (said.length) console.log(name, mode, said.length, [...new Set(said)].slice(0, 3).join(" | ").slice(0, 700));
    await page.close();
  }
}));
await browser.close();
