// PICTURE SERVICE — keeps browsers open with the game in them, and takes the pictures that anybody on this computer asks for, one job
// after the other. pictures.ts starts it and talks to it, a line of JSON each way; it ends by itself when nothing has been asked for a while.

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

import { browse, complaints } from "./game-page.ts";
import { arrive, passing, settle, steady } from "./steady.ts";

import type { Browser, Page, Request } from "playwright-core";
import type { Place } from "./places.ts";
import type { Told } from "./steady.ts";

export type BrowserName = "chrome" | "firefox";
export type Ask = { tool: string; who: string } & (
  | { what: "take"; url: string; browser: BrowserName; size: [width: number, height: number]; ratio: number; places: Place[]; out: string }
  | { what: "alone"; minutes: number });
export type Taken = { name: string; files: string[]; ms: number; said: string[] } & (Told | { failed: string });
export type Answer =
  | { waits: number; for: string }
  | { begins: true; folder: string | null; version: string }
  | { taken: Taken }
  | { done: true }
  | { refused: string }
  /** It was started by another version of these tools, and makes room for yours. */
  | { again: true };

const [tool, port] = process.argv.slice(2), IDLE_MS = 10 * 60_000;
/** Drives that are made ready side by side, pages that are kept, and how much memory is left to others (bytes). */
const AT_ONCE = 3, MOST_PAGES = 8, LEAVES = 6 * 2 ** 30;
/** The longest that a page may take to open, and that a picture may (ms). */
const OPENS_MS = 60_000, TAKES_MS = 90_000;
/** What day it is in every page. */
const DAY = Date.parse("2026-12-28T13:10:00Z");

interface Kept { key: string; origin: string; version: string; page: Page; said: string[]; /** Code on its way; of other files the page knows itself. */ asked: Map<Request, number>; loads: number; usedMs: number; busy: boolean }
interface Turn { ask: Ask; socket: net.Socket; gone: boolean }

const browsers = new Map<BrowserName, Promise<Browser>>(), pages = new Map<string, Kept>(), queue: Turn[] = [];
let now: Turn | null = null, idle = setTimeout(end, IDLE_MS);

// ── The queue ───────────────────────────────────────────────────────────────
const tell = (turn: Turn, answer: Answer) => { if (!turn.gone) turn.socket.write(`${JSON.stringify(answer)}\n`); };

const server = net.createServer((socket) => {
  let text = "", turn: Turn | null = null;
  const leave = () => { if (turn) turn.gone = true; };
  socket.on("error", leave).on("close", leave).on("data", (data) => {
    text += data;
    if (turn || !text.includes("\n")) return;
    try { turn = { ask: JSON.parse(text.split("\n")[0]), socket, gone: false }; } catch { socket.destroy(); return; }
    const before = [...(now ? [now] : []), ...queue.filter((t) => !t.gone)];
    if (before.length) tell(turn, { waits: before.length, for: before[0].ask.who });
    queue.push(turn);
    void next();
  });
});

async function next(): Promise<void> {
  if (now) return;
  clearTimeout(idle);
  do now = queue.shift() ?? null; while (now?.gone);
  if (!now) { idle = setTimeout(end, IDLE_MS); return; }
  const turn = now, { ask } = turn;
  if (ask.tool !== tool) { for (const t of [turn, ...queue]) tell(t, { again: true }); await end(); return; }
  try {
    if (ask.what === "take") await take(turn, ask); else await alone(turn, ask.minutes);
    tell(turn, { done: true });
  } catch (err) { tell(turn, { refused: short(err) }); }
  turn.socket.end();
  now = null;
  void next();
}

async function end(): Promise<void> {
  server.close();
  await closeAll();
  process.exit(0);
}

/** Nobody else's pages work meanwhile. It is over when the one who asked says so, dies, or has had it long enough. */
async function alone(turn: Turn, minutes: number): Promise<void> {
  await closeAll();
  tell(turn, { begins: true, folder: null, version: "" });
  await new Promise<void>((done) => { const most = setTimeout(done, minutes * 60_000); turn.socket.once("close", () => { clearTimeout(most); done(); }); });
}

// ── Versions of the game ────────────────────────────────────────────────────
const run = (command: string, ...args: string[]) => execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const short = (err: unknown) => (err instanceof Error ? err.message : String(err)).split("\n")[0].replace(/^page\.\w+: /, "").slice(0, 400);

/** The folder whose game is served at an address. */
function folderAt(url: string): string | null {
  try {
    const [pid] = run("lsof", "-nP", `-iTCP:${new URL(url).port}`, "-sTCP:LISTEN", "-t").split("\n");
    return /^n(.*)$/m.exec(run("lsof", "-a", "-p", pid, "-d", "cwd", "-Fn"))?.[1] ?? null;
  } catch { return null; }
}
/** Another one for every change to its files. Of a folder that git does not know nothing changes (compare.ts). */
function versionOf(folder: string | null): string {
  if (!folder) return crypto.randomUUID();
  const git = (...args: string[]) => run("git", "--no-optional-locks", "-C", folder, ...args);
  let commit: string;
  try { commit = git("rev-parse", "HEAD").trim(); } catch { return folder; }
  const changed = git("status", "--porcelain", "-z", "--no-renames").split("\0").filter(Boolean).map((l) => { const s = fs.statSync(path.join(folder, l.slice(3)), { throwIfNoEntry: false }); return `${l} ${s?.mtimeMs} ${s?.size}`; });
  return `${commit} ${crypto.createHash("sha1").update(changed.join("\n")).digest("hex").slice(0, 8)}`;
}

// ── Pages ───────────────────────────────────────────────────────────────────
async function closePage(kept: Kept): Promise<void> {
  pages.delete(kept.key);
  await Promise.race([kept.page.context().close().catch(() => {}), rest(5000)]);
}
async function closeAll(): Promise<void> {
  pages.clear();
  const all = [...browsers.values()];
  browsers.clear();
  await Promise.race([Promise.all(all.map(async (b) => (await b).close().catch(() => {}))), rest(5000)]);
}
const rest = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

async function opened(name: BrowserName): Promise<Browser> {
  const there = browsers.get(name) ?? browse({ firefox: name === "firefox" });
  browsers.set(name, there);
  try {
    const browser = await there;
    if (browser.isConnected()) return browser;
  } catch (err) { browsers.delete(name); throw err; }
  browsers.delete(name);
  return opened(name);
}

/** A page with this address open in it. What nobody has used for longest goes if there is no room. */
async function pageOf(key: string, ask: Ask & { what: "take" }, version: string, address: string): Promise<{ kept: Kept; fresh: boolean }> {
  const had = pages.get(key);
  // A server of `pnpm dev` loads its pages again by itself when a file changes.
  if (had && had.loads === 1 && !had.page.isClosed()) { had.busy = true; return { kept: had, fresh: false }; }
  if (had) await closePage(had);
  while (pages.size >= MOST_PAGES || process.availableMemory() < LEAVES) {
    const old = [...pages.values()].filter((p) => !p.busy).sort((a, b) => a.usedMs - b.usedMs)[0];
    if (!old) break;
    await closePage(old);
  }
  const browser = await opened(ask.browser), [width, height] = ask.size, page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: ask.ratio });
  const kept: Kept = { key, origin: ask.url, version, page, said: complaints(page), asked: new Map(), loads: 0, usedMs: Date.now(), busy: true };
  pages.set(key, kept);
  page.on("request", (r) => { if (["script", "stylesheet"].includes(r.resourceType()) && !r.url().startsWith("blob:")) kept.asked.set(r, Date.now()); });
  for (const over of ["requestfinished", "requestfailed"] as const) page.on(over as "requestfinished", (r) => kept.asked.delete(r));
  page.on("domcontentloaded", () => { kept.loads++; });
  await page.addInitScript(`(${steady})(${DAY})`);
  // The air in a cab's pipes leaks and is pumped up again for as long as the page is open.
  await page.route(/\/src\/hud-skins\/[\w-]+\.ts/, async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replace(/(reservoir -= .*) \+ [\d.]+ \* dt;/g, "$1;").replace(/if \(pumping\) [^;]+;/g, "") });
  });
  await page.goto(ask.url + address, { waitUntil: "domcontentloaded", timeout: 20_000 });
  const has = () => page.evaluate(() => (document.querySelector("vite-error-overlay")?.shadowRoot?.textContent ?? document.querySelector<HTMLElement>(".not-yet")?.innerText ?? "").trim().replace(/\s+/g, " ").slice(0, 300) || "__ensen" in window);
  for (const from = Date.now(); address.startsWith("route.html");) {
    const got = await has();
    if (got === true) break;
    if (got) throw new Error(`the page says: ${got}`);
    if (Date.now() - from > OPENS_MS || (Date.now() - from > 5000 && kept.said.some((s) => s.startsWith("page error")))) throw new Error(`no drive has come after ${Math.round((Date.now() - from) / 1000)} s`);
    await rest(30);
  }
  return { kept, fresh: true };
}

// ── Pictures ────────────────────────────────────────────────────────────────
/** What is done to a drive that it does not get over: such a page shows one thing only, and is not kept. */
const doneTo = ({ at, doors, drive, keys, run }: Place) => (doors || drive || keys || run ? JSON.stringify([at, doors, drive, keys, run]) : "");

async function take(turn: Turn, ask: Ask & { what: "take" }): Promise<void> {
  const there = await fetch(`${ask.url}route.html`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!there) throw new Error(`no server answers at ${ask.url}`);
  if (!there.ok || !(await there.text()).includes("/src/route/")) throw new Error(`what answers at ${ask.url} is not this game`);
  const folder = folderAt(ask.url), version = versionOf(folder);
  tell(turn, { begins: true, folder, version });
  await Promise.all([...pages.values()].filter((p) => p.origin === ask.url && p.version !== version).map(closePage));
  const keyOf = (p: Place) => [ask.url, version, ask.browser, ask.size, ask.ratio, p.page, doneTo(p)].join(" ");
  const groups = [...Map.groupBy(ask.places, keyOf)].sort(([a], [b]) => Number(pages.has(b)) - Number(pages.has(a)));
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let group = groups.shift(); group && !turn.gone; group = groups.shift()) {
      const [key, places] = group;
      for (const place of places) if (!turn.gone) tell(turn, { taken: await taken(key, ask, version, place) });
      const kept = pages.get(key);
      if (kept) { kept.busy = false; kept.usedMs = Date.now(); if (doneTo(places[0])) await closePage(kept); }
    }
  }));
}

async function taken(key: string, ask: Ask & { what: "take" }, version: string, place: Place): Promise<Taken> {
  const from = Date.now(), file = path.join(ask.out, `${place.name}.png`);
  let kept: Kept | null = null;
  const said = () => [...new Set(kept?.said.splice(0) ?? [])];
  for (let tries = 1; ; tries++) {
    let late: NodeJS.Timeout | undefined;
    try {
      const it = async (): Promise<Taken> => {
        const got = await pageOf(key, ask, version, place.page), { page, asked } = got.kept, loads = () => [...asked.values()].some((ms) => Date.now() - ms < 5000);
        kept = got.kept;
        let told: Told, { fresh } = got;
        do {
          await page.evaluate(`(${arrive})(${JSON.stringify(place)}, ${fresh})`);
          fresh = false;
          while (loads()) await rest(20);
          told = await page.evaluate(`(${settle})(${JSON.stringify(place)})`) as Told;
        } while (loads());
        const files = [file];
        if (place.passing) (await page.evaluate(passing, place.passing)).forEach((data, i) => { files.push(file.replace(/\.png$/, `-${String(i).padStart(2, "0")}.png`)); fs.writeFileSync(files.at(-1)!, Buffer.from(data, "base64")); });
        else await page.screenshot({ path: file, animations: "disabled" });
        return { name: place.name, files, ms: Date.now() - from, said: said(), ...told };
      };
      return await Promise.race([it(), new Promise<never>((_, no) => { late = setTimeout(() => no(new Error("late")), TAKES_MS); })]);
    } catch (err) {
      const last = kept as Kept | null ?? pages.get(key) ?? null;
      let why = short(err);
      if (why === "late") {
        const lacks = last && await Promise.race([last.page.evaluate("window.__steady?.lacks()").catch(() => ""), rest(2000)]);
        why = `not there after ${TAKES_MS / 1000} s, still waiting for ${[lacks, ...[...(last?.asked.keys() ?? [])].slice(0, 3).map((r) => r.url().replace(ask.url, ""))].filter(Boolean).join(", ") || "the page"}`;
      }
      kept = last;
      const reloaded = last && (last.loads > 1 || /Execution context was destroyed|Target.* closed|crashed/.test(why));
      const complained = said();
      if (last) await closePage(last);
      kept = null;
      if (reloaded && tries < 3 && !why.startsWith("not there")) continue;
      return { name: place.name, files: [], ms: Date.now() - from, said: complained, failed: why };
    } finally { clearTimeout(late); }
  }
}

process.on("SIGTERM", () => void end());
// Two that start at once: the one that comes second leaves the work to the first.
server.on("error", () => process.exit(0));
server.listen(Number(port), "127.0.0.1");
