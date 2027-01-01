// PICTURE SERVICE — keeps browsers open with the game in them, and takes the pictures that anybody on this computer asks for, a few
// drives at a time. pictures.ts starts it and talks to it, a line of JSON each way; it ends by itself when nothing has been asked for a while.

import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

import { browse, complaints } from "./game-page.ts";
import { arrive, passing, settle, steady } from "./steady.ts";
import { folderAt, versionOf } from "./versions.ts";

import type { Browser, Page, Request } from "playwright-core";
import type { Place } from "./places.ts";
import type { Told } from "./steady.ts";

export type BrowserName = "chrome" | "firefox";
export type Ask = { tool: string; who: string } & (
  | { what: "take"; url: string; /** Of a server that never changes: its commit. */ version?: string; browser: BrowserName; size: [width: number, height: number]; ratio: number; places: Place[]; out: string }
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
/** Drives that are worked on side by side, whoever asked for them, pages that are kept, and how much memory is left to others (bytes). */
const AT_ONCE = Math.max(1, Math.min(3, Math.floor(os.availableParallelism() / 4))), MOST_PAGES = 8, LEAVES = 6 * 2 ** 30;
/** A page is given up if nothing at all has come of it for so long, and in any case after the second (ms). A busy computer takes many times as long as a quiet one. */
const STUCK_MS = 45_000, MOST_MS = 300_000;
/** What day it is in every page. */
const DAY = Date.parse("2026-12-28T13:10:00Z");

interface Kept { key: string; origin: string; version: string; page: Page; said: string[]; /** Code on its way; of other files the page knows itself. */ asked: Map<Request, number>; came: number; loads: number; usedMs: number; busy: boolean }
/** `groups`: what is left of it, the places of one page together. */
interface Turn { ask: Ask; socket: net.Socket; gone: boolean; groups: Place[][]; running: number; servedMs: number; begun: boolean }

const browsers = new Map<BrowserName, Promise<Browser>>(), pages = new Map<string, Kept>(), worked = new Set<string>(), queue: Turn[] = [];
let idle = setTimeout(end, IDLE_MS);

// ── The queue ───────────────────────────────────────────────────────────────
const tell = (turn: Turn, answer: Answer) => { if (!turn.gone) turn.socket.write(`${JSON.stringify(answer)}\n`); };

const server = net.createServer((socket) => {
  let text = "", turn: Turn | null = null;
  const leave = () => { if (turn) turn.gone = true; };
  socket.on("error", leave).on("close", leave).on("data", (data) => {
    text += data;
    if (turn || !text.includes("\n")) return;
    try { turn = turnOf(JSON.parse(text.split("\n")[0]), socket); } catch { socket.destroy(); return; }
    if (queue.length) tell(turn, { waits: queue.length, for: queue[0].ask.who });
    queue.push(turn);
    next();
  });
});

/** What is done to a drive that it does not get over: such a page shows one thing only, and is not kept. */
const doneTo = ({ at, doors, drive, keys, run }: Place) => (doors || drive || keys || run ? JSON.stringify([at, doors, drive, keys, run]) : "");
const turnOf = (ask: Ask, socket: net.Socket): Turn => ({ ask, socket, gone: false, groups: ask.what === "take" ? [...Map.groupBy(ask.places, (p) => p.page + doneTo(p)).values()] : [], running: 0, servedMs: 0, begun: false });

/** Gives work to do: a drive of each job by turns, so that a short one does not wait for the end of a long one. Who wants to be alone, or brings other tools, waits for all before them and is waited for by all behind. */
function next(): void {
  clearTimeout(idle);
  for (const turn of queue.filter((t) => t.gone && !t.running && t.ask.what === "take")) queue.splice(queue.indexOf(turn), 1);
  if (!queue.length) { idle = setTimeout(end, IDLE_MS); return; }
  const bar = queue.findIndex(({ ask }) => ask.what === "alone" || ask.tool !== tool), open = bar < 0 ? queue : queue.slice(0, bar), running = queue.reduce((n, t) => n + t.running, 0);
  const turn = open.filter((t) => t.groups.length && !t.gone).sort((a, b) => a.running - b.running || a.servedMs - b.servedMs)[0];
  if (turn && running < AT_ONCE) { void work(turn, turn.ask as Ask & { what: "take" }); next(); return; }
  if (bar !== 0 || queue[0].running) return;
  if (queue[0].ask.tool !== tool) { for (const t of queue) tell(t, { again: true }); void end(); return; }
  void alone(queue[0]);
}

function over(turn: Turn, answer: Answer): void {
  tell(turn, answer);
  turn.socket.end();
  if (queue.includes(turn)) queue.splice(queue.indexOf(turn), 1);
}

const short = (err: unknown) => (err instanceof Error ? err.message : String(err)).split("\n")[0].replace(/^page\.\w+: /, "").slice(0, 400);

async function end(): Promise<void> {
  server.close();
  await closeAll();
  process.exit(0);
}

/** Nobody else's pages work meanwhile. It is over when the one who asked says so, dies, or has had it long enough. */
async function alone(turn: Turn): Promise<void> {
  turn.running = 1;
  await closeAll();
  if (!turn.gone) await new Promise<void>((done) => {
    const most = setTimeout(done, (turn.ask as Ask & { what: "alone" }).minutes * 60_000);
    turn.socket.once("close", () => { clearTimeout(most); done(); });
    tell(turn, { begins: true, folder: null, version: "" });
  });
  over(turn, { done: true });
  next();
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
async function pageOf(key: string, ask: Ask & { what: "take" }, version: string, { page: address, at }: Place): Promise<{ kept: Kept; fresh: boolean }> {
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
  const kept: Kept = { key, origin: ask.url, version, page, said: complaints(page), asked: new Map(), came: 0, loads: 0, usedMs: Date.now(), busy: true };
  pages.set(key, kept);
  page.on("request", (r) => { if (["script", "stylesheet"].includes(r.resourceType()) && !r.url().startsWith("blob:")) kept.asked.set(r, Date.now()); });
  for (const over of ["requestfinished", "requestfailed"] as const) page.on(over as "requestfinished", (r) => { kept.came++; kept.asked.delete(r); });
  page.on("domcontentloaded", () => { kept.loads++; });
  await page.addInitScript(`(${steady})(${DAY})`);
  // The air in a cab's pipes leaks and is pumped up again for as long as the page is open.
  await page.route(/\/src\/hud-skins\/[\w-]+\.ts/, async (route) => {
    try {
      const answer = await route.fetch();
      await route.fulfill({ response: answer, body: (await answer.text()).replace(/(reservoir -= .*) \+ [\d.]+ \* dt;/g, "$1;").replace(/if \(pumping\) [^;]+;/g, "") });
    } catch { /* The page was closed meanwhile. */ }
  });
  // So that the world is made where the picture is taken and not first where the train starts from.
  if (typeof at === "number" && address.includes("service=")) await page.route(/\/src\/route\/route-page\.ts/, async (route) => {
    try {
      const answer = await route.fetch();
      await route.fulfill({ response: answer, body: (await answer.text()).replace("pos = SERVICE.startPosM;", `pos = legAt ? SERVICE.startPosM : ${at};`) });
    } catch { /* The page was closed meanwhile. */ }
  });
  await page.goto(ask.url + address, { waitUntil: "domcontentloaded", timeout: 20_000 });
  const has = () => page.evaluate(() => (document.querySelector("vite-error-overlay")?.shadowRoot?.textContent ?? document.querySelector<HTMLElement>(".not-yet")?.innerText ?? "").trim().replace(/\s+/g, " ").slice(0, 300) || "__ensen" in window);
  for (const from = Date.now(); address.startsWith("route.html");) {
    const got = await has();
    if (got === true) break;
    if (got) throw new Error(`the page says: ${got}`);
    if (Date.now() - from > 5000 && kept.said.some((s) => s.startsWith("page error"))) throw new Error("the page broke before there was a drive");
    await rest(30);
  }
  return { kept, fresh: true };
}

// ── Pictures ────────────────────────────────────────────────────────────────
async function work(turn: Turn, ask: Ask & { what: "take" }): Promise<void> {
  // What is open already goes first, before something else takes its place.
  const open = turn.groups.findIndex(([p]) => [...pages.values()].some((k) => k.origin === ask.url && k.key.endsWith(` ${p.page} `)));
  const [places] = turn.groups.splice(Math.max(0, open), 1);
  let key = "";
  turn.running++;
  turn.servedMs = Date.now();
  try {
    const there = await fetch(`${ask.url}route.html`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (!there) throw new Error(`no server answers at ${ask.url}`);
    if (!there.ok || !(await there.text()).includes("/src/route/")) throw new Error(`what answers at ${ask.url} is not this game`);
    const folder = ask.version ? null : folderAt(ask.url), version = ask.version ?? versionOf(folder), page = [ask.url, version, ask.browser, ask.size, ask.ratio, places[0].page, doneTo(places[0])].join(" ");
    if (!turn.begun) { turn.begun = true; tell(turn, { begins: true, folder, version }); }
    await Promise.all([...pages.values()].filter((p) => p.origin === ask.url && p.version !== version && !p.busy).map(closePage));
    // Two jobs can want the same page.
    while (worked.has(page)) await rest(50);
    worked.add(key = page);
    for (const place of places) if (!turn.gone) tell(turn, { taken: await taken(key, ask, version, place) });
    const kept = pages.get(key);
    if (kept) { kept.busy = false; kept.usedMs = Date.now(); if (doneTo(places[0])) await closePage(kept); }
  } catch (err) { turn.groups = []; over(turn, { refused: short(err) }); }
  worked.delete(key);
  turn.running--;
  if (!turn.running && !turn.groups.length && !turn.gone && queue.includes(turn)) over(turn, { done: true });
  next();
}

/** What has come of a page: another word for each step that it goes on. */
async function stepOf(key: string): Promise<string> {
  const kept = pages.get(key);
  return kept ? `${kept.came} ${await Promise.race([kept.page.evaluate("window.__steady?.step()").catch(() => ""), rest(2000)])}` : "";
}

async function taken(key: string, ask: Ask & { what: "take" }, version: string, place: Place): Promise<Taken> {
  const from = Date.now(), file = path.join(ask.out, `${place.name}.png`);
  let kept: Kept | null = null;
  const said = () => [...new Set(kept?.said.splice(0) ?? [])];
  for (let tries = 1; ; tries++) {
    let over = false;
    const stuck = async (): Promise<never> => {
      for (let before = "", since = Date.now(); !over; await rest(1000)) {
        const now = await stepOf(key);
        if (now !== before) [before, since] = [now, Date.now()];
        if (Date.now() - since > STUCK_MS || Date.now() - from > MOST_MS) throw new Error("late");
      }
      return new Promise(() => {});
    };
    try {
      const it = async (): Promise<Taken> => {
        const got = await pageOf(key, ask, version, place), { page, asked } = got.kept, loads = () => [...asked.values()].some((ms) => Date.now() - ms < 5000);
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
      return await Promise.race([it(), stuck()]);
    } catch (err) {
      const last = kept as Kept | null ?? pages.get(key) ?? null;
      let why = short(err);
      if (why === "late") {
        const lacks = last && await Promise.race([last.page.evaluate("window.__steady?.lacks()").catch(() => ""), rest(2000)]);
        why = `not there after ${Math.round((Date.now() - from) / 1000)} s, still waiting for ${[lacks, ...[...(last?.asked.keys() ?? [])].slice(0, 3).map((r) => r.url().replace(ask.url, ""))].filter(Boolean).join(", ") || "the page"}`;
      }
      kept = last;
      const reloaded = last && (last.loads > 1 || /Execution context was destroyed|Target.* closed|crashed/.test(why));
      const complained = said();
      if (last) await closePage(last);
      kept = null;
      if (reloaded && tries < 3 && !why.startsWith("not there")) continue;
      return { name: place.name, files: [], ms: Date.now() - from, said: complained, failed: why };
    } finally { over = true; }
  }
}

process.on("SIGTERM", () => void end());
// What goes wrong in one page is no reason to leave everybody else without their pictures.
process.on("unhandledRejection", (err) => console.error(new Date().toISOString(), err));
// Two that start at once: the one that comes second leaves the work to the first.
server.on("error", () => process.exit(0));
server.listen(Number(port), "127.0.0.1");
