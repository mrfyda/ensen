// Versions of the game: which one is served at an address, and how one of any commit is served beside it.

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { KEPT } from "./game-page.ts";

/** What the game reads and git does not have: a version of another commit reads the same. */
const DATA = ["route.mp4", "routes/*/recording.mp4", "scenery", "timetable", "countries/*/scenery", "prototype-lines/line-net-*"];
/** Pictures that nobody has asked for in so many days are taken away. */
const DAYS = 14;

const run = (command: string, args: string[], cwd?: string) => execFileSync(command, args, { encoding: "utf8", cwd, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 2 ** 30 });
export const git = (folder: string, ...args: string[]) => run("git", ["--no-optional-locks", "-C", folder, ...args]).trimEnd();

/** The folder whose game is served at an address. */
export function folderAt(url: string): string | null {
  try {
    const [pid] = run("lsof", ["-nP", `-iTCP:${new URL(url).port}`, "-sTCP:LISTEN", "-t"]).split("\n");
    return /^n(.*)$/m.exec(run("lsof", ["-a", "-p", pid, "-d", "cwd", "-Fn"]))?.[1] ?? null;
  } catch { return null; }
}

/** Another word for every change to what a page of the game is made of. */
export function versionOf(folder: string | null): string {
  // Of what git does not know nobody can say whether it is still the same.
  try { git(folder!, "rev-parse", "HEAD"); } catch { return crypto.randomUUID(); }
  const own = (line: string) => !/\t(tests|docs|tools|blender|\.\w+|\w+\.md)$/.test(line), paths = [".", ":!tests", ":!docs", ":!tools", ":!blender", ":!*.md"];
  const changed = git(folder!, "status", "--porcelain", "-z", "--no-renames", "--", ...paths).split("\0").filter(Boolean).map((l) => { const s = fs.statSync(path.join(folder!, l.slice(3)), { throwIfNoEntry: false }); return `${l} ${s?.mtimeMs} ${s?.size}`; });
  return crypto.createHash("sha1").update([...git(folder!, "ls-tree", "HEAD").split("\n").filter(own), ...changed].join("\n")).digest("hex").slice(0, 12);
}

/** What a folder has of the data, and where each really is. */
const dataOf = (folder: string) => DATA.flatMap((glob) => fs.globSync(glob, { cwd: folder })).map((name) => [name, fs.realpathSync(path.join(folder, name))] as const);
/** Another word for other data. */
export const dataWord = (folder: string) => crypto.createHash("sha1").update(dataOf(folder).map(([name, at]) => `${name} ${at} ${fs.statSync(at).mtimeMs}`).join("\n")).digest("hex").slice(0, 8);

/** Takes away what has not been used for long. What is used is marked with the day. */
export function used(folder: string): void {
  fs.mkdirSync(folder, { recursive: true });
  fs.utimesSync(folder, new Date(), new Date());
  const all = path.dirname(folder);
  for (const name of fs.readdirSync(all)) if (Date.now() - fs.statSync(path.join(all, name)).mtimeMs > DAYS * 86_400_000) fs.rmSync(path.join(all, name), { recursive: true, force: true });
}

/** Serves the game as it was at a commit, with the data of a folder, from this process. */
export async function serve(folder: string, commit: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const games = path.join(KEPT, "games"), home = path.join(games, `${commit.slice(0, 12)}-${process.pid}`), runs = (pid: number) => { try { return process.kill(pid, 0); } catch { return false; } };
  fs.mkdirSync(games, { recursive: true });
  // What was broken off could not tidy up.
  for (const name of fs.readdirSync(games)) if (!runs(Number(name.split("-")[1]))) fs.rmSync(path.join(games, name), { recursive: true, force: true });
  fs.mkdirSync(home);
  execFileSync("tar", ["-x", "-C", home], { input: execFileSync("git", ["-C", folder, "archive", commit], { maxBuffer: 2 ** 30 }) });
  run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], home);
  for (const [name, at] of dataOf(folder)) { const to = path.join(home, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.symlinkSync(at, to); }
  const { createServer } = await import(pathToFileURL(path.join(home, "node_modules/vite/dist/node/index.js")).href) as typeof import("vite");
  const server = await createServer({ root: home, configFile: path.join(home, "vite.config.ts"), logLevel: "silent", clearScreen: false, server: { port: 47_900, watch: null } });
  await server.listen();
  return { url: server.resolvedUrls!.local[0], async stop() { await server.close(); fs.rmSync(home, { recursive: true, force: true }); } };
}
