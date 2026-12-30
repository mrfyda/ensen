// The game's page in a browser with no window, the same on every visit: for pictures (looks.ts) and timing (frame-times.ts).

import path from "node:path";

import { chromium, firefox } from "playwright-core";

import type { Browser, Page } from "playwright-core";

const CHROME = process.env.CHROME ?? path.join(process.env.HOME!, "Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");

export const browse = (o: { free?: boolean; firefox?: string } = {}): Promise<Browser> => (o.firefox
  ? firefox.launch({ executablePath: o.firefox })
  : chromium.launch({ executablePath: CHROME, args: ["--enable-gpu", "--use-angle=metal", ...(o.free ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : [])] }));

/** A drive that is ready, by its train and date or by its address, and what its page complained of. */
export async function open(browser: Browser, url: string, drive: string, { ratio = 1, before = "" } = {}): Promise<{ page: Page; said: string[] }> {
  const [service, date] = drive.split("/"), page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: ratio }), said: string[] = [];
  page.on("pageerror", (e) => said.push(`page error: ${e.message.slice(0, 300)}`));
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/GPU stall|status of 404/.test(m.text())) said.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
  // Grain, tufts and dirt fall where Math.random puts them.
  await page.addInitScript("{ let a = 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }");
  if (before) await page.addInitScript(before);
  await page.goto(`${url}route.html?${drive.includes("=") ? drive : `service=${service}&date=${date}`}`);
  await page.waitForFunction("'__ensen' in window && !__ensen.waiting", null, { timeout: 60_000 });
  return { page, said };
}
