// PROTOTYPE — opens the game with one renderer or the other, for the test in docs/webgpu-test.md.

import { chromium } from "playwright-core";

import type { Browser, Page } from "playwright-core";

export const CHROME = process.env.CHROME ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
export const GAME = process.env.GAME ?? "http://localhost:5227/";
export const MODES = ["webgl", "webgpu", "webgpu-gl"] as const;

export const browse = (headless = true): Promise<Browser> =>
  chromium.launch({ executablePath: CHROME, headless, args: ["--enable-gpu", "--use-angle=metal", "--enable-unsafe-webgpu", "--enable-precise-memory-info", "--window-size=1300,860"] });

/** The page, ready to drive, and what it complained of. */
export async function open(browser: Browser, query: string, wait = true): Promise<{ page: Page; said: string[] }> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), said: string[] = [];
  page.on("pageerror", (e) => said.push(`page error: ${e.message.slice(0, 400)}`));
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/GPU stall|status of 404/.test(m.text())) said.push(`${m.type()}: ${m.text().slice(0, 400)}`); });
  // Blinds, dirt and stones fall where Math.random puts them: the same for every page.
  await page.addInitScript(() => { let a = 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
  await page.goto(`${GAME}route.html?${query}`);
  await page.waitForFunction(() => "__ensen" in window, null, { timeout: 60_000 });
  if (wait) await page.waitForFunction(() => !(window as any).__ensen.waiting, null, { timeout: 60_000 });
  return { page, said };
}
