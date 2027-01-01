// The game's page in a browser with no window: for what measures or works it (frame-times.ts, drive-browser.ts, menu.ts and others), and for the picture service.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { chromium, firefox } from "playwright-core";

import type { Browser, BrowserType, Page } from "playwright-core";

/** Where these tools keep what outlives a run: pictures, other versions of the game, the log of the service. */
export const KEPT = process.env.ENSEN_CHECKING ?? path.join(os.homedir(), ".cache/ensen-checking");

/** The build that Playwright asks for, or the newest there is beside it. */
function buildOf(type: BrowserType): string {
  const own = type.executablePath(), [, all, name, number, within] = /^(.*[\\/])(\w+)-(\d+)([\\/].*)$/.exec(own) ?? [];
  if (!all || fs.existsSync(own)) return own;
  const there = fs.existsSync(all) ? fs.readdirSync(all).filter((d) => new RegExp(`^${name}-\\d+$`).test(d) && fs.existsSync(all + d + within)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1])) : [];
  if (!there.length) throw new Error(`no ${type.name()} in ${all}: npx playwright-core install ${type.name()} (${number})`);
  return all + there[0] + within;
}

/** `free`: pictures do not wait for the screen. */
export async function browse(o: { free?: boolean; firefox?: boolean } = {}): Promise<Browser> {
  if (!o.firefox) return chromium.launch({ executablePath: process.env.CHROME ?? buildOf(chromium), args: ["--enable-gpu", ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), ...(o.free ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : [])] });
  // On a Mac it does not start beside a Firefox that is open, unless it has a home of its own.
  const home = path.join(KEPT, "firefox-home");
  fs.mkdirSync(home, { recursive: true });
  return firefox.launch({ executablePath: process.env.FIREFOX ?? buildOf(firefox), env: { ...process.env, CFFIXED_USER_HOME: home } as Record<string, string> });
}

/** What browsers say of every game: Chrome when a picture is taken of it, Firefox of how three.js works. */
const NO_FAULT = /GPU stall|KHR_parallel_shader_compile|execution of microtasks|lazy initialization|vertex attrib 0 array|Depth texture comparison|After reporting 32|prior to a partial upload/;
/** What a page complains of from now on. There is no favicon. */
export function complaints(page: Page): string[] {
  const said: string[] = [];
  page.on("pageerror", (e) => said.push(`page error: ${e.message.slice(0, 300)}`));
  page.on("console", (m) => {
    if (!["error", "warning"].includes(m.type()) || NO_FAULT.test(m.text()) || m.location().url.endsWith("/favicon.ico")) return;
    said.push(`${m.type()}: ${m.text().slice(0, 300)}${/status of/.test(m.text()) ? ` ${m.location().url}` : ""}`);
  });
  return said;
}

export const addressOf = (drive: string) => { const [service, date] = drive.split("/"); return `route.html?${drive.includes("=") ? drive : `service=${service}&date=${date}`}`; };

/** A drive that is ready, by its train and date or by its address, and what its page complained of. */
export async function open(browser: Browser, url: string, drive: string, { ratio = 1, before = "" } = {}): Promise<{ page: Page; said: string[] }> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: ratio }), said = complaints(page);
  // Grain, tufts and dirt fall where Math.random puts them.
  await page.addInitScript("{ let a = 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }");
  if (before) await page.addInitScript(before);
  await page.goto(url + addressOf(drive));
  await page.waitForFunction("'__ensen' in window && !__ensen.waiting", null, { timeout: 60_000 });
  return { page, said };
}
