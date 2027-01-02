// ─────────────────────────────────────────────────────────────────────────
//  node tests/online-browser.ts [--firefox] [--shots DIR] [--port 5330] [--json FILE] [--only "home;drive"] [--drive 150]
//
//  Walks through the finished game, dist/online/ (`pnpm build:online`), by its keys: every screen
//  of the menu, a drive in each country, and one to its debrief. The folder is served by Cloudflare's
//  own `wrangler dev`, on this computer alone, and everything that is asked of it, by workers too,
//  goes through here and is counted as it was sent.
//
//  `--only` names steps, and `--drive` says how many seconds train 19033 is driven.
//
//  Fails where anything is asked for that is not there, but for what is known to be missing (KNOWN),
//  where the page complains, and where a screen does not say what it should. What the walk fetched
//  is told step by step.
// ─────────────────────────────────────────────────────────────────────────

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { parseArgs } from "node:util";

import { versionLine } from "../src/shell/version.ts";
import { browse, complaints } from "./game-page.ts";
import { alone } from "./pictures.ts";
import { ROOT } from "./sources.ts";

import type { Version } from "../src/shell/version.ts";

const { values: o } = parseArgs({ options: { firefox: { type: "boolean", default: false }, shots: { type: "string" }, port: { type: "string", default: "5330" }, json: { type: "string" }, only: { type: "string" }, drive: { type: "string", default: "150" } } });
const PORT = Number(o.port), READY_MS = 90_000, DRIVE = "route.html?service=19033&date=2027-01-12";
/** What is asked for and is not there, and the game does without. */
const KNOWN: [RegExp, string][] = [
  [/^\/(routes\/[^/]+\/recording|route)\.mp4$/, "films are not published: Cab rides says so"],
  [/^\/routes\/[^/]+\/track\.json$/, "only Campolide to Alverca has its track plan"],
  [/^\/countries\/[^/]+\/(network\/(films|rock|bridges|tunnels|canopies|plants|roads)|scenery\/index)\.json$/, "a country without that book"],
  [/^\/favicon\.ico$/, "there is no favicon"],
];
/** What is said on the dev server too, and why. */
const KNOWN_FAULTS: [RegExp, string][] = [
  [/can't access property "(asked|id)"|undefined \(reading '(asked|id)'\)/, "the map is asked for a country's trains a moment before it is told of the country (src/shell/watch.ts), and then shows them"],
  [/BiquadFilterNode channel count/, "what Firefox says of the menu's music"],
  [/AbortError: Shutdown/, "Firefox: a worker of the menu ended while it was decoding"],
];
const known = (at: string) => KNOWN.find(([of]) => of.test(at))?.[1];

interface Asked { step: string; at: string; status: number; bytes: number; type: string }
const asked: Asked[] = [], faults: string[] = [];
let step = "";

/** Wrangler, and before it what counts. */
async function serve(): Promise<() => void> {
  const wrangler = spawn("npx", ["-y", "wrangler@4", "dev", "--port", String(PORT + 1), "--ip", "127.0.0.1"], { cwd: ROOT, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" } });
  let log = "";
  for (const it of [wrangler.stdout, wrangler.stderr]) it.on("data", (d) => { log += d; });
  const counting = http.createServer((ask, answer) => {
    const from = step, pass = http.request({ host: "127.0.0.1", port: PORT + 1, path: ask.url, method: ask.method, headers: ask.headers }, (got) => {
      const it = { step: from, at: new URL(ask.url!, "http://x").pathname, status: got.statusCode!, bytes: 0, type: got.headers["content-type"] ?? "" };
      asked.push(it);
      answer.writeHead(got.statusCode!, got.headers);
      got.on("data", (d: Buffer) => { it.bytes += d.length; }).pipe(answer);
    });
    pass.on("error", () => answer.destroy());
    answer.on("close", () => pass.destroy());
    ask.pipe(pass);
  }).listen(PORT, "127.0.0.1");
  const stop = () => { counting.close(); counting.closeAllConnections(); try { process.kill(-wrangler.pid!); } catch { /* It has ended by itself. */ } };
  for (const began = Date.now(); ; await new Promise((r) => setTimeout(r, 200))) {
    if (await fetch(`http://127.0.0.1:${PORT + 1}/index.html`, { method: "HEAD" }).then((r) => r.ok, () => false)) return stop;
    if (wrangler.exitCode !== null || Date.now() - began > READY_MS) { stop(); throw new Error(`wrangler does not serve:\n${log.slice(-1500)}`); }
  }
}

if (!fs.existsSync(path.join(ROOT, "dist/online/index.html"))) throw new Error("no dist/online: pnpm build:online makes it");
if (o.shots) fs.mkdirSync(o.shots, { recursive: true });
await alone();
const stop = await serve(), url = `http://127.0.0.1:${PORT}/`, browser = await browse({ firefox: o.firefox });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), said = complaints(page);
  const keys = async (...all: string[]) => { for (const key of all) { await page.keyboard.press(key); await page.waitForTimeout(350); } };
  const text = (at: string) => page.innerText(at), shows = async (at: string, what: RegExp) => { await page.waitForFunction(([at, what]) => [...document.querySelectorAll(at)].some((it) => new RegExp(what).test(it.textContent!)), [at, what.source], { timeout: READY_MS }); };
  /** One after the other; what one fetched late counts for it, as long as the next has not begun. */
  const does = async (name: string, what: () => Promise<unknown>) => {
    if (o.only && !o.only.split(";").includes(name)) return;
    step = name;
    const from = said.length, began = Date.now();
    let told: unknown;
    try { told = await what(); await page.waitForTimeout(1500); } catch (err) { faults.push(`${name}: ${(err instanceof Error ? err.message : String(err)).split("\n")[0]}`); }
    if (o.shots) await page.screenshot({ path: path.join(o.shots, `${name.replace(/\W+/g, "-")}.jpg`), type: "jpeg", quality: 85 });
    // That a file is not there is counted where it is served.
    for (const s of new Set(said.slice(from).filter((s) => !/status of 404/.test(s)))) {
      const why = KNOWN_FAULTS.find(([of]) => of.test(s))?.[1];
      if (why) console.log(`known  ${name}: ${s.split("\n")[0].slice(0, 90)}: ${why}`); else faults.push(`${name}: ${s}`);
    }
    const mine = asked.filter((a) => a.step === name);
    console.log(`${name.padEnd(28)}${String(mine.length).padStart(5)} files ${(mine.reduce((sum, a) => sum + a.bytes, 0) / 1e6).toFixed(2).padStart(7)} MB  ${((Date.now() - began) / 1000).toFixed(0).padStart(4)} s${typeof told === "string" ? `  ${told}` : ""}`);
  };
  const ready = () => page.waitForFunction("document.querySelector('#hud b.speed')?.textContent && (!document.getElementById('way-in') || document.querySelector('#way-in.gone'))", null, { timeout: READY_MS });
  const menuAt = async (hash: string) => { await page.goto(`${url}index.html#${hash}`); await page.waitForSelector("#words button"); };

  await does("home", async () => { await page.goto(url); await shows(".next", /\d/); await page.waitForTimeout(10_000); return (await text(".next")).replaceAll("\n", " "); });
  await does("settings", async () => { await keys("s"); await shows(".settings li", /Volume/); const n = await page.locator(".settings li").count(); await keys("s"); return `${n} settings`; });
  await does("about", async () => {
    await keys("i");
    // Enter closes it, and does not follow a link.
    if (!await page.evaluate("document.activeElement.matches('.about button') && document.querySelector('.about').scrollTop === 0")) faults.push("about: it does not open at its top with the keys on Close");
    await shows(".about li", /EUBUCCO/);
    const lines = await page.locator(".about li").allInnerTexts();
    for (const whose of ["CP - Comboios", "Nagano", "OpenStreetMap", "Direção-Geral", "Zen Kaku", "Noto Sans"]) if (!lines.some((line) => line.includes(whose))) faults.push(`about: no credit for ${whose}`);
    const file = await fetch(`${url}version.json`).then((r) => (r.ok ? r.json() as Promise<Version> : null)), version = versionLine(file).replace(/<[^>]+>/g, "");
    if (await text(".about .version").catch(() => "") !== version) faults.push(`about: it does not say "${version}", as version.json does`);
    await page.locator(".about .version").scrollIntoViewIfNeeded();
    return `${lines.length} credits; ${version}`;
  });
  await does("depot", async () => { await menuAt("depot"); await page.waitForTimeout(3000); await keys("ArrowDown", "Enter"); await page.waitForSelector(".depot.walk.there", { timeout: READY_MS }); });
  await does("depot, its cab", async () => { await keys("c"); await page.waitForSelector(".depot.sitting", { timeout: READY_MS }); await page.waitForTimeout(3000); });
  await does("watch", async () => { await menuAt("watch/portugal"); await shows(".watching h2", /./); await page.waitForTimeout(3000); await keys("Enter"); await shows("#words", /Go along beside it/); await page.waitForTimeout(3000); });
  await does("watch, beside it", async () => { await keys("Enter"); await page.waitForFunction("!document.querySelector('#words').textContent.includes('a moment')", null, { timeout: READY_MS }); await page.waitForTimeout(8000); });
  await does("watch, Japan", async () => { await menuAt("watch/japan"); await page.waitForTimeout(6000); return (await text("#words")).replaceAll("\n", " ").slice(0, 90); });
  await does("cab rides", async () => { await menuAt("cab-rides"); await shows("#words li", /./); await page.waitForTimeout(3000); });
  await does("a ride without its film", async () => { await keys("Enter"); await shows("#words .go", /came without its film/); });
  await does("drive", async () => { await menuAt("drive/94_69005"); await page.waitForSelector(".drive .trains li", { timeout: READY_MS }); await page.waitForTimeout(3000); });
  await does("drive, from the menu", async () => { await keys("Enter"); await ready(); await page.waitForTimeout(5000); return page.url().split("/").at(-1); });
  await does("a drive in Japan", async () => { await menuAt("drive/japan/nechi"); await page.waitForSelector(".drive .trains li", { timeout: READY_MS }); await keys("Enter"); await ready(); await page.waitForTimeout(5000); return page.url().split("/").at(-1); });
  await does("train 19033", async () => { await page.goto(url + DRIVE); await ready(); await page.waitForTimeout(3000); });
  await does("train 19033, driven", () => byHand(Number(o.drive)));
  await does("train 19033, from outside", async () => { await keys("c"); await page.waitForTimeout(3000); });
  await does("on from another stop", async () => {
    await page.goto(url + DRIVE); await ready(); await page.waitForTimeout(2500);
    await keys("p", "g", "ArrowRight", "ArrowRight");
    const to = await text(".elsewhere .from-here b");
    await Promise.all([page.waitForEvent("load"), page.keyboard.press("Enter")]);
    await ready();
    if (new URL(page.url()).searchParams.get("from") !== to) throw new Error(`it went on at ${page.url()}, not from ${to}`);
    return `from ${to}`;
  });
  await does("to a debrief", async () => { await page.goto(`${url}${DRIVE}&to=Santos`); await ready(); const how = await byHand(240); await page.waitForSelector("#menu.debrief", { timeout: 20_000 }); return `${how}; ${(await text("#menu.debrief")).replaceAll("\n", " ").slice(0, 120)}`; });

  /** Drives by what the display says and the keys alone, for there is no autopilot in the finished game. Ends with the drive, or after so long. */
  async function byHand(mostS: number): Promise<string> {
    let fastest = 0, was = "";
    for (const began = Date.now(); Date.now() - began < mostS * 1000; await page.waitForTimeout(200)) {
      const now = await page.evaluate(() => {
        const row = (n: number) => document.querySelector(`#hud li:nth-child(${n})`), metres = (s = "") => { const [, past, n, unit] = /(past )?([\d.]+) (k?m)/.exec(s) ?? []; return n ? Number(n) * (unit === "km" ? 1000 : 1) * (past ? -1 : 1) : null; };
        const said = [...document.querySelectorAll<HTMLElement>("#hud kbd")].some((k) => k.textContent === "Enter" && k.checkVisibility());
        return { over: !!document.querySelector("#menu.debrief"), kmh: parseFloat(document.querySelector("#hud b.speed")?.textContent ?? "0"), notch: document.querySelector("#hud b.notch")?.textContent ?? "N", limit: parseFloat(document.querySelector("#hud li.now svg text")?.textContent ?? "40"), stop: metres(row(2)?.querySelector(".figure")?.textContent ?? ""), next: row(2)?.querySelector(".word")?.textContent ?? "", signal: row(4)?.textContent ?? "", asks: said, departs: [...document.querySelectorAll("#hud p")].some((p) => p.textContent!.startsWith("Doors closed: depart")) };
      });
      if (now.over) break;
      fastest = Math.max(fastest, now.kmh);
      was = `${now.kmh} km/h, ${now.stop} m to ${now.next}, ${now.signal}`;
      if (now.asks) await page.keyboard.press("Enter");
      const notch = now.notch === "EB" ? -5 : Number(now.notch.replace("N", "0").replace("P", "").replace("B", "-")), left = now.departs ? Infinity : now.stop ?? 0;
      const most = left > 0.8 ? Math.min(now.limit - 4, Math.sqrt(2 * 0.4 * (left - 0.5)) * 3.6) : 0, more = most - now.kmh;
      const wants = left <= 0.8 ? -4 : more > 6 ? 3 : more > 2 ? 1 : more > -1 ? 0 : more > -3 ? -2 : -3;
      if (wants !== notch) await page.keyboard.press(wants > notch ? "ArrowUp" : "ArrowDown");
    }
    return `up to ${fastest} km/h, last ${was}`;
  }
} finally { await browser.close(); stop(); }

const missing = Map.groupBy(asked.filter((a) => ![200, 304].includes(a.status)), (a) => `${a.status} ${a.at}`);
for (const [what, all] of missing) {
  const why = known(all[0].at);
  console.log(`${why ? "known " : "FAILED"} ${what}, ${all.length} times: ${why ?? `asked in ${all[0].step}`}`);
  if (!why) faults.push(`${what} is not there`);
}
if (o.json) fs.writeFileSync(o.json, JSON.stringify(asked));
for (const fault of [...new Set(faults)]) console.log(`FAILED ${fault}`);
console.log(`${asked.length} files asked for; ${faults.length ? `${faults.length} faults` : "all is well"}`);
process.exitCode = faults.length ? 1 : 0;
