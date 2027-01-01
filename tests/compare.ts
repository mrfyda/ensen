// ─────────────────────────────────────────────────────────────────────────
//  node tests/compare.ts <out dir> [place …] --port N [options]
//
//  The same places in two versions of the game, compared by number: the one that is served at a
//  port, and the commit that its branch began from. Says which are the same, and puts before, after
//  and difference of the others on a sheet, so that only those have to be looked at.
//
//  Without a place it goes through `all`: every cab, every train, land, stations, tunnels, the
//  menu, the display, the debrief, Japan and a film. `train-3500` is for a change to that train
//  alone. places.ts has the names, and how any other place is written.
//
//    --port N       of the server with the version to look at
//    --base REF     another version to compare with, as git calls it      (where the branch left main)
//    --times a,b, --size WxH, --ratio N, --firefox      as in pictures.ts
//
//  Pictures of a commit are kept outside the repository and taken once for all who ask.
// ─────────────────────────────────────────────────────────────────────────

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { KEPT } from "./game-page.ts";
import { take, TOOL } from "./pictures.ts";
import { placesOf } from "./places.ts";
import { readPng, writePng } from "./png.ts";
import { dataWord, folderAt, git, serve, used } from "./versions.ts";

import type { Taken } from "./picture-service.ts";
import type { Place } from "./places.ts";
import type { Picture } from "./png.ts";

/**
 * Two visits to one version differ here and there in a single point, where two faces lie so near each other that either can be in front. So a point counts that is otherwise by more than
 * so many of 256 levels and has so many such points round it. More than `POINTS` of them are a change, as a lamp of three by three is that goes out. In the whole list, taken twice, there
 * was none; only among the stones behind the menu were there once thirty.
 */
const LEVELS = 4, ROUND_IT = 3, POINTS = 8, IN_MENU = 60;
/** The pictures can be the same and yet take some more to draw, by chance up to a twentieth: this share more or less is told. */
const COUNTS = 0.1;

export interface Change { points: number; most: number; box: [x0: number, y0: number, x1: number, y1: number] }
/** What differs between two pictures, or null if they are the same. */
export function changed(a: Picture, b: Picture, least = POINTS): Change | null {
  const { width, height } = a, off = new Uint8Array(width * height), box: Change["box"] = [width, height, 0, 0];
  if (width !== b.width || height !== b.height) return { points: Infinity, most: 255, box: [0, 0, b.width, b.height] };
  for (let i = 0, at = 0; i < a.rgb.length; i += 3, at++) off[at] = Math.max(Math.abs(a.rgb[i] - b.rgb[i]), Math.abs(a.rgb[i + 1] - b.rgb[i + 1]), Math.abs(a.rgb[i + 2] - b.rgb[i + 2]));
  const is = (x: number, y: number) => Number(x >= 0 && y >= 0 && x < width && y < height && off[y * width + x] > LEVELS);
  let points = 0, most = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!is(x, y)) continue;
    let round = -1;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) round += is(x + i, y + j);
    if (round < ROUND_IT) continue;
    points++; most = Math.max(most, off[y * width + x]);
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1);
  }
  return points > least ? { points, most, box } : null;
}

/** Of a sheet: how large each of the three pictures in a row is, how many rows it has, and how much is seen round what differs. */
const WIDE = 640, HIGH = 360, ROWS = 6, ROUND = 24;

/** A row for each pair: before, after, and what differs in yellow on the picture before. Small things are enlarged. */
export function sheet(pairs: { a: Picture; b: Picture; box: Change["box"] }[]): Picture {
  const out: Picture = { width: 3 * WIDE, height: pairs.length * HIGH, rgb: new Uint8Array(9 * WIDE * pairs.length * HIGH) };
  for (const [row, { a, b, box: [x0, y0, x1, y1] }] of pairs.entries()) {
    const wide = Math.max(x1 - x0 + 2 * ROUND, ((y1 - y0 + 2 * ROUND) * WIDE) / HIGH), scale = Math.min(4, Math.max(WIDE / wide, WIDE / b.width));
    const from = ([[x0 + x1, WIDE, b.width], [y0 + y1, HIGH, b.height]] as const).map(([sum, size, all]) => Math.max(0, Math.min(all - size / scale, sum / 2 - size / scale / 2)));
    const step = Math.max(1, Math.round(1 / scale));
    for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) for (let k = 0; k < 3; k++) {
      let was = 0, is = 0, most = 0;
      // Where the sheet is smaller than the picture, what differs least of all may not be lost.
      for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) {
        const at = (Math.min(b.height - 1, Math.floor(from[1] + y / scale) + j) * b.width + Math.min(b.width - 1, Math.floor(from[0] + x / scale) + i)) * 3;
        was += a.rgb[at + k] ?? 0; is += b.rgb[at + k];
        for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs((a.rgb[at + c] ?? 0) - b.rgb[at + c]));
      }
      const to = ((row * HIGH + y) * out.width + x) * 3 + k, n = step * step;
      out.rgb[to] = was / n; out.rgb[to + 3 * WIDE] = is / n;
      out.rgb[to + 6 * WIDE] = most > LEVELS ? [255, 220, 0][k] * Math.min(1, 0.4 + most / 100) : was / n / 4;
    }
  }
  return out;
}

async function main(): Promise<void> {
  const { values: o, positionals: [out, ...words] } = parseArgs({ allowPositionals: true, options: {
    port: { type: "string" }, base: { type: "string" }, times: { type: "string", default: "day" }, size: { type: "string", default: "1280x720" }, ratio: { type: "string", default: "1" }, firefox: { type: "boolean", default: false },
  } });
  if (!out || !o.port) throw new Error("node tests/compare.ts <out dir> [place …] --port N: the head of this file says more");
  const began = Date.now(), url = `http://localhost:${o.port}/`, folder = folderAt(url), places = placesOf(words.length ? words : ["all"], o.times.split(","));
  if (!folder) throw new Error(`no server answers at ${url}`);
  const base = o.base ? git(folder, "rev-parse", "--verify", `${o.base}^{commit}`) : git(folder, "merge-base", "HEAD", "main");
  const how = { browser: o.firefox ? "firefox" : "chrome", size: o.size.split("x").map(Number) as [number, number], ratio: Number(o.ratio) } as const;
  const kept = path.join(KEPT, "pictures", `${base.slice(0, 12)}-${TOOL}-${dataWord(folder)}`), fileOf = ({ name: _, ...p }: Place) => path.join(kept, crypto.createHash("sha1").update(JSON.stringify([p, how])).digest("hex").slice(0, 16));
  used(kept);

  /** Takes the pictures of the commit that nobody has asked for yet. */
  async function before(): Promise<number> {
    const missing = places.filter((p) => !fs.existsSync(`${fileOf(p)}.json`));
    if (!missing.length) return 0;
    const { url, stop } = await serve(folder!, base), into = fs.mkdtempSync(path.join(kept, "new-"));
    try {
      const { all } = await take({ url, version: base, places: missing, out: into, ...how }), by = new Map(missing.map((p) => [p.name, p]));
      for (const t of all) {
        if ("failed" in t) continue;
        fs.renameSync(t.files[0], `${fileOf(by.get(t.name)!)}.png`);
        fs.writeFileSync(`${fileOf(by.get(t.name)!)}.json`, JSON.stringify(t));
      }
    } finally { fs.rmSync(into, { recursive: true, force: true }); await stop(); }
    return missing.length;
  }
  const [{ all, waitedMs }, taken] = await Promise.all([take({ url, places, out, ...how }), before()]);

  const lines: string[] = [], differ: (Change & { name: string; a: Picture; b: Picture })[] = [], counts: string[] = [];
  let same = 0;
  for (const [i, now] of all.entries()) {
    const file = fileOf(places[i]), was = fs.existsSync(`${file}.json`) ? JSON.parse(fs.readFileSync(`${file}.json`, "utf8")) as Taken : null;
    if ("failed" in now) { lines.push(`${now.name}: NO PICTURE, ${now.failed}`); continue; }
    const fresh = now.said.filter((s) => !was?.said.includes(s)).slice(0, 2);
    for (const s of fresh) lines.push(`${now.name} says: ${s.slice(0, 200)}`);
    if (!was || "failed" in was) { lines.push(`${now.name}: no picture of it before`); continue; }
    if (now.lacks && now.lacks !== was.lacks) lines.push(`${now.name}: lacks ${now.lacks}`);
    // What a worker draws for the menu is as much as it had time for.
    if (places[i].page.startsWith("route.html") && (["draws", "triangles"] as const).some((k) => Math.abs(now[k] - was[k]) > COUNTS * was[k])) counts.push(`${now.name} ${was.draws} → ${now.draws} draws, ${(was.triangles / 1e6).toFixed(2)} → ${(now.triangles / 1e6).toFixed(2)} M triangles`);
    const a = readPng(fs.readFileSync(`${file}.png`)), b = readPng(fs.readFileSync(now.files[0])), change = changed(a, b, places[i].page.startsWith("route.html") ? POINTS : IN_MENU);
    if (!change) { same++; continue; }
    differ.push({ ...change, name: now.name, a, b });
    fs.copyFileSync(`${file}.png`, now.files[0].replace(/\.png$/, ".before.png"));
  }
  differ.sort((a, b) => b.points - a.points);
  for (const old of fs.readdirSync(out)) if (/^sheet-\d+\.png$/.test(old)) fs.rmSync(path.join(out, old));
  for (let n = 0; n * ROWS < differ.length; n++) {
    const rows = differ.slice(n * ROWS, (n + 1) * ROWS), file = path.resolve(out, `sheet-${n + 1}.png`);
    fs.writeFileSync(file, writePng(sheet(rows)));
    lines.push(`${file}, from the top:`, ...rows.map(({ name, points, most, box: [x0, y0, x1, y1] }) => `  ${name}: ${points} points, by up to ${most}, within ${x1 - x0}x${y1 - y0} at ${x0},${y0}`));
  }
  console.log(`${all.length} places, ${git(folder, "rev-parse", "--short=7", "HEAD")} as it is now against ${base.slice(0, 7)}: ${same} same, ${differ.length} differ${all.length - same - differ.length ? `, ${all.length - same - differ.length} without a pair` : ""}; ${((Date.now() - began) / 1000).toFixed(0)} s${taken ? `, ${taken} pictures of ${base.slice(0, 7)} taken` : ""}${waitedMs > 2000 ? `, ${(waitedMs / 1000).toFixed(0)} s of it behind others` : ""}`);
  for (const line of lines) console.log(line);
  for (const line of counts.slice(0, 8)) console.log(line);
  if (counts.length > 8) console.log(`and ${counts.length - 8} more whose draws or triangles differ`);
  process.exitCode = same === all.length ? 0 : 1;
}

if (import.meta.main) await main().catch((err: unknown) => { console.error(err instanceof Error ? err.message : err); process.exitCode = 2; });
