// ─────────────────────────────────────────────────────────────────────────
//  node tests/pictures.ts <out dir> <place …> --port N [options]
//
//  Pictures of the game, the same to the last pixel from one visit to the next, by a service that
//  all who work on this computer share (picture-service.ts). It starts by itself, keeps the drives
//  open that were asked for last, and takes one job after the other. The command ends when the
//  pictures are there; of each <out dir>/pictures.json says what the page complained of, its draws
//  and triangles, and what the world lacks.
//
//  places.ts has the names of places, and how any other is written: 19221/2026-12-30@9000,left,night
//
//    --port N       of the server with the version to look at
//    --times a,b    of day, late, dusk, night, or any moment as 2027-01-12T03:10:00Z, where a place has none of its own   (day)
//    --size WxH     of the window                              (1280x720)
//    --ratio N      pixels of the screen to one of the page    (1)
//    --firefox      instead of Chrome
//    --json FILE    places as a list of Place (places.ts), for what no word says
//
//  node tests/pictures.ts --alone "<command>"   runs something that measures speed while nobody takes pictures
// ─────────────────────────────────────────────────────────────────────────

import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { parseArgs } from "node:util";

import { KEPT } from "./game-page.ts";
import { placesOf } from "./places.ts";

import type { Answer, Ask, Taken } from "./picture-service.ts";

const PORT = Number(process.env.ENSEN_PICTURES_PORT ?? 47_829), STARTS_MS = 10_000;
/** What takes the pictures: with another of these they can differ. */
export const TOOL = crypto.createHash("sha1").update(["picture-service.ts", "steady.ts", "game-page.ts", "versions.ts"].map((f) => fs.readFileSync(path.join(import.meta.dirname, f), "utf8")).join("")).digest("hex").slice(0, 12);

type Asked = Ask extends infer A ? A extends Ask ? Omit<A, "tool" | "who"> : never : never;

const connected = () => new Promise<net.Socket | null>((done) => { const s = net.connect(PORT, "127.0.0.1"); s.once("connect", () => done(s)).once("error", () => done(null)); });

async function reached(): Promise<net.Socket> {
  let socket = await connected();
  for (const from = Date.now(); !socket; socket = await connected()) {
    if (Date.now() - from > STARTS_MS) throw new Error(`the picture service does not start: see ${path.join(KEPT, "service.log")}`);
    fs.mkdirSync(KEPT, { recursive: true });
    const log = fs.openSync(path.join(KEPT, "service.log"), "a");
    spawn(process.execPath, [path.join(import.meta.dirname, "picture-service.ts"), TOOL, String(PORT)], { detached: true, stdio: ["ignore", log, log], cwd: KEPT }).unref();
    fs.closeSync(log);
    for (let i = 0; i < 20 && !(socket = await connected()); i++) await new Promise((r) => setTimeout(r, 100));
    if (socket) break;
  }
  return socket;
}

/** Asks the service for something, hears its answers as they come, and ends with the last. */
async function talk(ask: Asked, heard: (answer: Answer, socket: net.Socket) => void): Promise<void> {
  for (let end = "again"; end === "again";) {
    const socket = await reached();
    end = await new Promise<string>((done) => {
      let text = "";
      socket.setEncoding("utf8").on("error", () => done("cut")).on("close", () => done("cut")).on("data", (data) => {
        const lines = (text += data).split("\n");
        text = lines.pop()!;
        for (const answer of lines.map((l) => JSON.parse(l) as Answer)) { if ("again" in answer) done("again"); else heard(answer, socket); if ("done" in answer || "refused" in answer) done("over"); }
      });
      socket.write(`${JSON.stringify({ ...ask, tool: TOOL, who: `${path.basename(process.cwd())}, ${process.argv.slice(1).join(" ").replace(/.*\//, "").slice(0, 80)}` })}\n`);
    });
    if (end === "cut") throw new Error("the picture service ended in the middle of it: ask again, and it starts anew");
  }
}

export interface Job { url: string; version?: string; places: ReturnType<typeof placesOf>; out: string; browser?: "chrome" | "firefox"; size?: [number, number]; ratio?: number }

/** Takes pictures, and ends when they are there. */
export async function take({ url, version: known, places, out, browser = "chrome", size = [1280, 720], ratio = 1 }: Job): Promise<{ all: Taken[]; folder: string | null; version: string; waitedMs: number }> {
  out = path.resolve(out);
  fs.mkdirSync(out, { recursive: true });
  const all: Taken[] = [], from = Date.now();
  let folder: string | null = null, version = "", waitedMs = 0;
  let refused = "";
  await talk({ what: "take", url, version: known, browser, size, ratio, places, out }, (answer) => {
    if ("begins" in answer) { ({ folder, version } = answer); waitedMs = Date.now() - from; }
    if ("taken" in answer) all.push(answer.taken);
    if ("refused" in answer) ({ refused } = answer);
  });
  if (refused) throw new Error(refused);
  const order = new Map(places.map((p, i) => [p.name, i]));
  all.sort((a, b) => order.get(a.name)! - order.get(b.name)!);
  return { all, folder, version, waitedMs };
}

/** Waits until no one takes pictures, and has the computer for itself until the process ends or calls what this returns. */
export function alone(minutes = 30): Promise<() => void> {
  if (process.env.ENSEN_ALONE) return Promise.resolve(() => {});
  return new Promise((go, no) => { talk({ what: "alone", minutes }, (answer, socket) => { if ("begins" in answer) { socket.unref(); go(() => socket.destroy()); } }).catch(no); });
}

/** One line for each picture that there is something to say of, and one for all in which the same still moved. */
export function faults(all: Taken[]): string[] {
  const moved = Map.groupBy(all.filter((t) => !("failed" in t) && t.moves), (t) => (t as { moves: string }).moves);
  return [
    ...all.flatMap((t) => [..."failed" in t ? [`${t.name}: NO PICTURE, ${t.failed}`] : t.lacks ? [`${t.name}: lacks ${t.lacks}`] : [], ...t.said.slice(0, 3).map((s) => `${t.name}: ${s}`)]),
    ...[...moved].map(([what, of]) => `taken while it moved: ${what}, in ${of[0].name}${of.length > 1 ? ` and ${of.length - 1} more` : ""}`),
  ];
}

async function main(): Promise<void> {
  const { values: o, positionals: [out, ...words] } = parseArgs({ allowPositionals: true, options: {
    port: { type: "string" }, times: { type: "string", default: "day" }, size: { type: "string", default: "1280x720" }, ratio: { type: "string", default: "1" }, firefox: { type: "boolean", default: false }, json: { type: "string" }, alone: { type: "string" },
  } });
  if (o.alone) { const over = await alone(); process.exitCode = spawnSync(o.alone, { shell: true, stdio: "inherit", env: { ...process.env, ENSEN_ALONE: "1" } }).status ?? 1; over(); return; }
  if (!out || !o.port || (!words.length && !o.json)) throw new Error("node tests/pictures.ts <out dir> <place …> --port N: the head of this file says more");
  const from = Date.now(), places = [...placesOf(words, o.times.split(",")), ...(o.json ? JSON.parse(fs.readFileSync(o.json, "utf8")) : [])];
  const { all, folder, waitedMs } = await take({ url: `http://localhost:${o.port}/`, places, out, browser: o.firefox ? "firefox" : "chrome", size: o.size.split("x").map(Number) as [number, number], ratio: Number(o.ratio) });
  fs.writeFileSync(path.join(out, "pictures.json"), JSON.stringify(all, null, 1));
  for (const line of faults(all)) console.log(line);
  const failed = all.filter((t) => "failed" in t).length;
  console.log(`${all.length - failed} pictures of ${folder ?? "an unknown folder"} in ${path.resolve(out)}, ${((Date.now() - from) / 1000).toFixed(1)} s${waitedMs > 2000 ? `, ${(waitedMs / 1000).toFixed(0)} s of it behind others` : ""}`);
  process.exitCode = failed ? 1 : 0;
}

if (import.meta.main) await main().catch((err: unknown) => { console.error(err instanceof Error ? err.message : err); process.exitCode = 1; });
