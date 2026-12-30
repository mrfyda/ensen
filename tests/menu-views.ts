// ─────────────────────────────────────────────────────────────────────────
//  node tests/menu-views.ts [http://localhost:5173/] [--trains 36] [--only number/date@HH:MM,…] [--pictures DIR] [--firefox FILE]
//
//  How well the menu shows trains: takes all that Home shows in a day, by their platforms, and
//  others from stations all over the country, stands each where it leaves from, a few minutes
//  before it does, and measures how much of it is seen from the place each look takes
//  (src/shell/vantage.ts), in windows of several shapes and on the way into the cab.
//  Fails where more than a part of it is hidden. Needs a server of `pnpm dev`, and the
//  timetable, the network and the scenery.
// ─────────────────────────────────────────────────────────────────────────

import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { browse } from "./game-page.ts";

import type { Browser } from "playwright-core";
import type { LookName } from "../src/shell/looks.ts";

const { values: o, positionals: [url = "http://localhost:5173/"] } = parseArgs({ allowPositionals: true, options: { trains: { type: "string", default: "36" }, only: { type: "string" }, pictures: { type: "string" }, looks: { type: "string" }, windows: { type: "string" }, firefox: { type: "string" } } });
/** The day whose trains are taken, how long before it leaves each is looked at, and how many pages work side by side. */
const DAY = "2026-12-30", BEFORE_MS = 240_000, PAGES = 4;
/** Windows, and the part of each that is free of the menu's words: those are as wide as shell.css has them. */
const WINDOWS: Record<string, { size: [number, number]; free: [number, number, number, number] }> = {
  "16:10": { size: [1440, 900], free: [0.39, 0.07, 0.97, 0.97] }, "16:9": { size: [1920, 1080], free: [0.39, 0.07, 0.97, 0.97] }, wide: { size: [1720, 720], free: [0.34, 0.07, 0.97, 0.97] },
  square: { size: [900, 860], free: [0.48, 0.07, 0.97, 0.97] }, phone: { size: [390, 800], free: [0, 0.07, 0.97, 0.52] },
};
/** The most that may be hidden of a train, and what the least is that it has to fill of what is free. */
const HIDDEN = 0.35, FILLS = 0.04;

interface Asked { number: number; date: string; at: number; where: string }
interface Told { look: LookName | "way in"; window: string; hidden: number; before: number; fills: number; aside: number; long: number; ms: number; place: string; picture?: string }

/** The trains to be looked at. */
async function chosen(browser: Browser): Promise<Asked[]> {
  const page = await browser.newPage();
  try {
    await page.goto(`${url}assets/fonts/OFL.txt`);
    await page.setContent(`<base href="${url}">`);
    return await page.evaluate(async ({ day, before, count, only }) => {
      const own = <T>(file: string) => import(file) as Promise<T>;
      const { homeTrain, loadRailway } = await own<typeof import("../src/shell/railway.ts")>("/src/shell/railway.ts"), { departures, lisbonTime, trainOn } = await own<typeof import("../src/content/timetable.ts")>("/src/content/timetable.ts");
      const rail = await loadRailway(), { timetable } = rail, from = lisbonTime(day, "05:00"), DAY_MS = 86_400_000, all: Asked[] = [];
      const add = (number: number, date: string, at?: number) => { const { calls } = trainOn(timetable, number, date)!, dep = calls[0].dep!.getTime(); all.push({ number, date, at: at ?? dep - before, where: calls[0].station.name }); return dep; };
      if (only) for (const it of only.split(",")) { const [, number, date, hour] = /^(\d+)\/([\d-]+)(?:@(.+))?$/.exec(it)!; add(Number(number), date, hour ? lisbonTime(date, hour).getTime() : undefined); }
      else {
        for (let at = from.getTime(); ;) { const t = homeTrain(rail, new Date(at)); if (!t || t.calls[0].dep!.getTime() > from.getTime() + DAY_MS) break; at = add(t.number, t.date) + 1; }
        // Stations evenly from the list, each with a train that begins there, at hours all over the day.
        const starts = timetable.stations.flatMap((s) => { const own = departures(timetable, s.id, from, new Date(from.getTime() + DAY_MS)).filter((d) => !d.bus && trainOn(timetable, d.number, d.date)!.calls[0].station.id === s.id); return own.length ? [own] : []; });
        const n = Math.min(count, starts.length);
        for (let i = 0; i < n; i++) { const own = starts[Math.floor((i * starts.length) / n)], d = own[(i * 7) % own.length]; add(d.number, d.date); }
      }
      return all;
    }, { day: DAY, before: BEFORE_MS, count: Number(o.trains), only: o.only });
  } finally { await page.close(); }
}

async function look(browser: Browser, it: Asked): Promise<Told[]> {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  try {
    await page.goto(`${url}assets/fonts/OFL.txt`);
    await page.setContent(`<base href="${url}">`);
    return await page.evaluate(async ({ it, windows, looks, pictures }) => {
      const own = <T>(file: string) => import(file) as Promise<T>;
      const { timetabledDrive } = await own<typeof import("../src/route/timetabled-drive.ts")>("/src/route/timetabled-drive.ts"), { parseClock } = await own<typeof import("../src/engine/service-runner.ts")>("/src/engine/service-runner.ts");
      const { Vantage } = await own<typeof import("../src/shell/vantage.ts")>("/src/shell/vantage.ts"), { lengthIn, LOOKS, onWayIn, poseOf } = await own<typeof import("../src/shell/looks.ts")>("/src/shell/looks.ts"), { trainOn } = await own<typeof import("../src/content/timetable.ts")>("/src/content/timetable.ts"), { loadRailway } = await own<typeof import("../src/shell/railway.ts")>("/src/shell/railway.ts");
      const { timetable } = await loadRailway(), dep = trainOn(timetable, it.number, it.date)!.calls[0].dep!.getTime();
      const surface = document.createElement("canvas"), size = [1440, 900];
      Object.defineProperties(surface, { clientWidth: { get: () => size[0] }, clientHeight: { get: () => size[1] } });
      const drive = await timetabledDrive(new URLSearchParams({ service: String(it.number), date: it.date })), leg = drive.legs[0], m = leg.runner.stations[0].km * 1000, clock = parseClock(leg.runner.anchor.wallClock) + (it.at - dep) / 1000;
      const view = await leg.outside(surface, m, clock);
      view.setActive(true); view.inCab(false);
      drive.traffic?.begin(clock, { leg: 0, posM: m, vel: 0 });
      const vantage = new Vantage(view), at = { m, about: m }, { line } = view.stands.world, train = { line, s: line.fromEngine(m), trainM: view.trainM }, told: Told[] = [], settle = async (n: number, pose: Parameters<typeof view.renderPosed>[2]) => { for (let i = 0; i < n || !view.readyAt(m); i++) { view.renderPosed(m, 0, pose); if (i % 4 === 3) await new Promise((r) => setTimeout(r, 8)); } };
      const taken = async (pose: Parameters<typeof view.renderPosed>[2]) => {
        await settle(24, pose);
        const small = new OffscreenCanvas(Math.round(Math.sqrt(230_400 * (size[0] / size[1]))), Math.round(Math.sqrt(230_400 / (size[0] / size[1]))));
        view.renderPosed(m, 0, pose);
        small.getContext("2d")!.drawImage(view.canvas, 0, 0, small.width, small.height);
        const bytes = new Uint8Array(await (await small.convertToBlob({ type: "image/jpeg", quality: 0.85 })).arrayBuffer());
        return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
      };
      await settle(4, poseOf(train, vantage.find("drive", at, { aspect: 1.6, free: [0, 0, 1, 1] }).look, { aspect: 1.6, free: [0, 0, 1, 1] }));
      for (const [window, { size: [w, h], free }] of Object.entries(windows)) {
        [size[0], size[1]] = [w, h];
        const frame = { aspect: w / h, free };
        for (const name of looks ?? LOOKS) {
          vantage.forget(); const began = performance.now(), { look, seen } = vantage.find(name as LookName, at, frame), ms = performance.now() - began;
          told.push({ look: name as LookName, window, ...seen, long: lengthIn(train, poseOf(train, look, frame), frame), ms, place: `${look.round}° ${look.high}° ${look.away} m`, picture: pictures ? await taken(poseOf(train, look, frame)) : undefined });
          if (name !== "drive") continue;
          const way = vantage.wayIn(look, at, frame), steps = [0.3, 0.55, 0.8, 1].map((f) => onWayIn(look, way, f)), all = vantage.seen(at, frame, steps), worst = all.reduce((a, b) => (b.hidden > a.hidden ? b : a));
          told.push({ look: "way in", window, ...worst, fills: 1, aside: 0, long: 1, ms: 0, place: `side ${way.side} along ${way.along}`, picture: pictures ? await taken(poseOf(train, steps[all.indexOf(worst)], frame)) : undefined });
        }
      }
      return told;
    }, { it, windows: Object.fromEntries(Object.entries(WINDOWS).filter(([name]) => !o.windows || o.windows.split(",").includes(name))), looks: o.looks?.split(","), pictures: !!o.pictures });
  } finally { await page.close(); }
}

const browser = await browse({ firefox: o.firefox });
let poor = 0;
try {
  const all = await chosen(browser), told: (Told & { of: Asked })[] = [], queue = [...all];
  if (o.pictures) mkdirSync(o.pictures, { recursive: true });
  await Promise.all(Array.from({ length: PAGES }, async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      try {
        for (const { picture, ...one } of await look(browser, it)) {
          told.push({ ...one, of: it });
          if (picture) writeFileSync(`${o.pictures}/${it.number}-${one.look.replace(" ", "-")}-${one.window.replace(":", "x")}.jpg`, Buffer.from(picture, "base64"));
        }
      } catch (err) { console.log(`${it.number} from ${it.where}: ${String(err).slice(0, 300)}`); poor++; }
    }
  }));
  const part = (v: number) => `${Math.round(v * 100)} %`, sorted = [...told].sort((a, b) => b.hidden - a.hidden), bad = sorted.filter(({ hidden, fills }) => hidden > HIDDEN || fills < FILLS);
  poor += bad.length;
  console.log(`${all.length} trains at ${new Set(all.map(({ where }) => where)).size} stations, ${told.length} looks`);
  for (const name of new Set(told.map(({ look }) => look))) {
    const some = sorted.filter(({ look }) => look === name), at = (share: number) => some[Math.floor(some.length * share)].hidden;
    console.log(`${name}: hidden in the middle ${part(at(0.5))}, 9 in 10 under ${part(at(0.1))}, most ${part(some[0].hidden)}; the least it fills ${part(Math.min(...some.map(({ fills }) => fills)))}; its length in the picture ${part(some.reduce((sum, { long }) => sum + long, 0) / some.length)}, least ${part(Math.min(...some.map(({ long }) => long)))}; from the middle ${part(some.reduce((sum, { aside }) => sum + aside, 0) / some.length)}, most ${part(Math.max(...some.map(({ aside }) => aside)))}; found in ${Math.round(some.reduce((sum, { ms }) => sum + ms, 0) / some.length)} ms, longest ${Math.round(Math.max(...some.map(({ ms }) => ms)))}`);
  }
  for (const { of, look: name, window, hidden, before, fills, long, aside, place } of [...bad, ...sorted.filter((it) => !bad.includes(it)).slice(0, 12)].slice(0, 40)) console.log(`${bad.some((b) => b.of === of && b.look === name && b.window === window) ? "POOR " : "     "}${of.number}/${of.date} ${of.where}, ${name}, ${window}: hidden ${part(hidden)}, before it ${part(before)}, fills ${part(fills)}, ${part(long)} of its length, ${part(aside)} from the middle (${place})`);
} finally { await browser.close(); }
process.exitCode = poor ? 1 : 0;
