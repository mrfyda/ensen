// ─────────────────────────────────────────────────────────────────────────
//  node tests/drive-browser.ts [train/date[/from[/to]] | route …] [options]
//
//  The autopilot at the controls of the real page: it opens route.html in a browser,
//  drives the train home among the other trains, and compares every stop, and the
//  waiting at signals, with what the same autopilot does without a screen
//  (tests/drive.ts). It fails on a page error, on a stop that differs, and on a train
//  that does not get home.
//
//    --url URL        where the game is served   (http://localhost:5173/)
//    --chrome FILE    the browser to use         ($CHROME, or the Chrome that is installed)
//    --country japan  another country's trains
//    --speed N        steps of 50 ms a frame, 0 for real time        (20)
//    --change S       drive each twice, the second time with F pressed every so many seconds: the film,
//                     the built world, and back. The two scorecards must be the same to the last figure.
//                     A film cannot be decoded at 20 steps a frame, so with --speed 1
//    --metres M       stop after so many, and leave the comparison out
//    --shots DIR      keep a picture of the start, of every --every metres, and of the debrief
//
//  Needs a running dev server (`pnpm dev`), whose page has the test handle, the
//  timetable, and playwright-core.
// ─────────────────────────────────────────────────────────────────────────

import path from "node:path";
import { parseArgs } from "node:util";

import { timetabledService } from "../src/content/timetabled-service.ts";
import { trafficAt, trainsAround } from "../src/content/traffic-services.ts";
import { createServiceRunner } from "../src/engine/service-runner.ts";
import { drive } from "./drive.ts";
import { filesOf, openSignals, openSources } from "./sources.ts";

import type { Scorecard } from "../src/engine/service-runner.ts";
import type { Traffic } from "../src/engine/traffic.ts";

/** What the two may differ by at a stop (m): the page prints what the runner rounds to a centimetre. */
const SAME_M = 0.02;
/** One of each kind of drive there is. */
const DEFAULT = [
  "19221/2026-12-28",          // Cascais, all stations
  "18801/2026-12-26",          // Rossio to Sintra, just after midnight
  "15703/2026-12-14",          // São Bento to Aveiro: changes ends, tunnels, before dawn
  "5200/2026-12-26",           // the Vouga: metre gauge
  "995/2026-12-28",            // the Douro: crosses another train on a single line
];

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: "string", default: "http://localhost:5173/" }, chrome: { type: "string", default: process.env.CHROME }, speed: { type: "string", default: "20" },
    metres: { type: "string" }, shots: { type: "string" }, every: { type: "string", default: "0" }, outside: { type: "boolean", default: false }, change: { type: "string" }, country: { type: "string" },
  },
});

const files = filesOf(o.country ?? null), sources = openSources(files), signals = openSignals(files);

/** Each leg's scorecard, as the same autopilot among the same trains makes it with no page. */
async function withoutScreen(number: number, date: string, from?: string, to?: string): Promise<Scorecard[]> {
  const service = (await timetabledService(sources, number, date))!, all = await trainsAround(sources, signals, service), cards: Scorecard[] = [];
  let readyS: number | undefined, traffic: Traffic | null = null;
  for (const [i, run] of service.runs.entries()) {
    const names = run.calls.map((c) => c.station.name), startAt = from && names.slice(0, -1).includes(from) ? from : undefined, endAt = to && names.slice(1).includes(to) ? to : undefined;
    if (from && !startAt && !cards.length) continue;
    const runner = { ...run.runner, startAt, endAt }, first = createServiceRunner({ ...runner, readyS });
    traffic ??= trafficAt(all, first.view().clockS, { run: i, noseM: run.originM + first.startPosM, vel: 0 });
    const driven = drive({ ...run, runner }, service.unit.physics, readyS, { traffic, run: i, offsetS: all.offsetS });
    readyS = driven.clockS;
    cards.push(driven.scorecard);
    if (endAt) break;
  }
  return cards;
}

const { chromium } = await import("playwright-core");
const browser = await chromium.launch({ ...(o.chrome ? { executablePath: o.chrome } : { channel: "chrome" }), args: ["--enable-gpu", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] });
let bad = 0, leftAlone = "";
for (const train of positionals.length ? positionals : DEFAULT) for (const changing of o.change ? [false, true] : [false]) {
  const [number, date, from, to] = train.split("/"), filmed = !date, problems: string[] = [], began = performance.now();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/GPU stall|status of 404/.test(m.text())) problems.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
  const shot = async (what: string) => { if (o.shots) await page.screenshot({ path: path.join(o.shots, `${number}-${what}.jpg`), type: "jpeg", quality: 85 }); };
  try {
    const query = new URLSearchParams({ ...(o.country ? { country: o.country } : {}), ...(filmed ? { route: number } : { service: number, date }), ...(from ? { from } : {}), ...(to ? { to } : {}) });
    await page.goto(new URL(`route.html?${query}`, o.url).href);
    await page.waitForFunction(() => "__ensen" in window || document.querySelector(".not-yet"), null, { timeout: 60_000 });
    if (await page.$(".not-yet")) throw new Error((await page.innerText(".not-yet")).replaceAll("\n", " "));
    // A drive that did not wait for this starts again.
    await page.evaluate((speed) => { (window as any).__ensen.autopilot(speed); for (let i = 0; i < 2; i++) dispatchEvent(new KeyboardEvent("keydown", { key: "r" })); }, Number(o.speed));
    await page.waitForFunction(() => !(window as any).__ensen.waiting, null, { timeout: 90_000 });
    const readyS = (performance.now() - began) / 1000;
    if (o.outside) await page.keyboard.press("c");
    await page.waitForTimeout(1500);
    await shot("start");

    const see = () => page.evaluate(() => { const e = (window as any).__ensen; return { pos: e.pos as number, leg: e.leg as number, finished: e.finished as boolean, shows: e.shows as string, clock: e.service.view().clock as string }; });
    let last = await see(), still = 0, next = Number(o.every), gone = 0, changes = 0, askedMs = 0;
    while (!last.finished && still < 60 && !(o.metres && gone > Number(o.metres))) {
      await page.waitForTimeout(500);
      const now = await see();
      still = now.pos === last.pos && now.clock === last.clock ? still + 0.5 : 0;
      gone += now.leg === last.leg ? Math.max(0, now.pos - last.pos) : now.pos;
      if (now.shows !== last.shows) changes++;
      last = now;
      if (changing && performance.now() - askedMs > Number(o.change) * 1000 && await page.$("#hud [aria-keyshortcuts=F]:not([hidden])")) { askedMs = performance.now(); await page.keyboard.press("f"); }
      if (next && gone > next) { await shot(`${Math.round(gone / 1000)}km`); next += Number(o.every); }
    }
    if (still >= 60) problems.push(`stands still at ${last.pos.toFixed(0)} m, ${last.clock}`);
    let verdict = `${(gone / 1000).toFixed(1)} km`;
    if (last.finished) {
      await shot("debrief");
      const seen = await page.evaluate(() => (window as any).__ensen.home) as Scorecard[], alone = filmed ? seen : await withoutScreen(Number(number), date, from, to), rows = seen.flatMap((c) => c.stations), plain = alone.flatMap((c) => c.stations);
      if (rows.length !== plain.length) problems.push(`${rows.length} stations, ${plain.length} without a screen`);
      rows.forEach((r, i) => {
        const p = plain[i];
        if (p && (r.name !== p.name || Math.abs((r.stopErrorM ?? 0) - (p.stopErrorM ?? 0)) > SAME_M)) problems.push(`${r.name}: stopped ${r.stopErrorM} m off, ${p.stopErrorM} m at ${p.name} without a screen`);
      });
      const told = (cards: Scorecard[]) => cards.map((c) => (c.signals ? `${c.signals.passed} passed at danger, ${c.signals.heldS} s kept waiting` : "none")).join(", then ");
      if (told(seen) !== told(alone)) problems.push(`signals: ${told(seen)}; without a screen ${told(alone)}`);
      const errors = rows.flatMap((r) => (r.stopErrorM == null ? [] : [Math.abs(r.stopErrorM)]));
      verdict += `, ${errors.length} stops, worst ${Math.max(...errors).toFixed(2)} m off, ${filmed ? "" : "the same as without a screen; "}signals: ${told(seen)}; grade ${seen.map((c) => c.grade).join(" and ")}`;
      if (!changing) leftAlone = JSON.stringify(seen);
      else if (JSON.stringify(seen) !== leftAlone) problems.push(`the scorecard is not the one of the drive left alone: ${JSON.stringify(seen)}, ${leftAlone}`);
      else verdict += `; ${changes} changes of view, and the very same scorecard`;
    }
    console.log(`${problems.length ? "FAILED" : "ok    "} ${train}: ${verdict}; ready in ${readyS.toFixed(1)} s, ${((performance.now() - began) / 1000).toFixed(0)} s in all`);
  } catch (err) {
    problems.push(err instanceof Error ? err.message.split("\n")[0] : String(err));
    console.log(`FAILED ${train}`);
  }
  for (const p of [...new Set(problems)].slice(0, 8)) console.log(`         ${p}`);
  if (problems.length) bad++;
  await page.close();
}
await browser.close();
process.exitCode = bad ? 1 : 0;
