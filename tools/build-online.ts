// ─────────────────────────────────────────────────────────────────────────
//  pnpm build:online — the whole game in one folder, dist/online/, to be served as plain files.
//
//  Vite's build goes in first, all of it that has a hash in its name into built/. Beside it come
//  the files that the game asks for while it runs, by the list below and by what the indexes of
//  the network and the land name: nothing else gets in, so a new kind of content has to be added
//  here (tests/build-online.test.ts says when one is missing). Films are left out on purpose.
//
//  Fails where scenery/ or the timetable is missing, where Cloudflare would not take the folder,
//  and where something of this computer got into it. It publishes nothing: `npx wrangler dev`
//  serves the folder here, as Cloudflare would (wrangler.jsonc, _headers, _redirects).
// ─────────────────────────────────────────────────────────────────────────

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

import YAML from "yaml";

import { COUNTRIES, PORTUGAL } from "../src/content/countries.ts";
import { versionOf } from "./version.ts";

import type { Country } from "../src/content/countries.ts";
import type { Version } from "../src/shell/version.ts";

const ROOT = path.join(import.meta.dirname, ".."), OUT = path.join(ROOT, "dist/online"), BUILT = "built";
/** What Cloudflare takes of a version on the free plan. */
const MOST_FILES = 20_000, MOST_BYTES = 25 * 2 ** 20;
/** What tells Cloudflare how to serve the rest. */
const RULES = ["_headers", "_redirects"];
/** What Cloudflare packs for the journey. Pictures, models and .woff2 are packed already, and YAML is sent as it is. */
const PACKED = /\.(html|js|css|json|ttf|woff)$/;

/** What the letters may be passed on under, with whose they are. */
export const LICENCE = "assets/fonts/OFL.txt";

const MADE_BY: [RegExp, string][] = [
  [/(^|\/)timetable\//, "pnpm timetable ~/Downloads/gtfs.zip makes it: README.md, Run"],
  [/(^|\/)scenery\//, "tools/scenery.py makes it: README.md, The land beside it"],
];
const why = (file: string) => MADE_BY.find(([of]) => of.test(file))?.[1] ?? "it is committed, so this checkout is not whole";

/** Every file that the page can ask for while it runs and that is there to be had. Throws, with all that is missing, where there is too little. */
export function contentFiles(root = ROOT): string[] {
  const missing: string[] = [], files = new Set<string>(), has = (file: string) => fs.existsSync(path.join(root, file));
  const needs = (...all: string[]) => { for (const file of all) if (has(file)) files.add(file); else missing.push(file); };
  /** What the game does without where it is not there. */
  const may = (...all: string[]) => { for (const file of all) if (has(file)) files.add(file); return all.every(has); };
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));

  needs("lines.yaml");
  if (has("lines.yaml")) for (const id of (YAML.parse(fs.readFileSync(path.join(root, "lines.yaml"), "utf8")).lines as { services: string[] }[]).flatMap((line) => line.services)) {
    needs(...["route.yaml", "meta.json", "telemetry.json"].map((name) => `routes/${id}/${name}`));
    may(`routes/${id}/track.json`);
  }
  for (const dir of fs.globSync("trains/*/", { cwd: root })) needs(path.posix.join(dir, "profile.yaml"));
  // The pictures and letters that Vite does not know of: src/unit-models names them by their address.
  needs(...fs.globSync("assets/models/*.{glbz,webp}", { cwd: root }), "assets/fonts/zen-kiha-700.ttf", "assets/fonts/noto-cab.woff");
  // Nothing asks for it: the licence of the letters has to go with every copy of them, those in built/ too.
  needs(LICENCE);
  for (const country of COUNTRIES) railway(country);

  function railway({ folder, id }: Country) {
    const at = (name: string) => folder + name, home = id === PORTUGAL.id, squares = (book: string) => { const index = at(`network/${book}.json`); if (may(index)) needs(...(read(index).squares as string[]).map((s) => at(`network/${book}/${s}.json`))); };
    needs(...["network/index.json", "network/paths.json", "network/signals.json", "timetable/timetable.json"].map(at));
    if (has(at("network/index.json"))) needs(...(read(at("network/index.json")).pieces as { id: string }[]).map((p) => at(`network/pieces/${p.id}.json`)));
    may(...["films", "rock", "bridges", "tunnels", "canopies"].map((book) => at(`network/${book}.json`)));
    squares("plants");
    squares("roads");
    const land = at("scenery/index.json");
    if (home) needs(land); else may(land);
    if (has(land)) for (const { id, things } of read(land).pieces as { id: string; things: boolean }[]) needs(at(`scenery/ground/${id}.json`), ...(things ? [at(`scenery/things/${id}.json`)] : []));
  }

  if (missing.length) throw new Error(`The game is not whole without these files:\n${missing.slice(0, 8).map((file) => `  ${file}: ${why(file)}`).join("\n")}${missing.length > 8 ? `\n  and ${missing.length - 8} more` : ""}`);
  return [...files].sort();
}

/** What is written for the folder alone: version.json, to ask a site what it runs. Nothing where git could not say. */
export const madeFiles = (version: Version | null): Record<string, string> => (version ? { "version.json": `${JSON.stringify(version)}\n` } : {});

/** What is wrong with a folder that is to be published, file by file. */
export function faultsOf(folder: string, files: string[]): string[] {
  const faults = files.length > MOST_FILES ? [`${files.length} files: Cloudflare takes ${MOST_FILES}`] : [], here = [os.homedir(), ROOT];
  for (const file of files) {
    const at = path.join(folder, file), { size } = fs.statSync(at);
    if (size > MOST_BYTES) faults.push(`${file} has ${(size / 2 ** 20).toFixed(1)} MiB: Cloudflare takes ${MOST_BYTES / 2 ** 20}`);
    if (file.endsWith(".map")) faults.push(`${file} is a source map`);
    if (file.startsWith(`${BUILT}/`) && !/-[\w-]{8}\.\w+$/.test(file)) faults.push(`${file} has no hash in its name, and _headers has it kept without asking`);
    const text = fs.readFileSync(at);
    // Safari would run it twice: vite.config.ts.
    for (const [, worker] of file.startsWith(`${BUILT}/`) && file.endsWith(".js") ? text.toString().matchAll(/(?:from|import)\s*\(?\s*["'`]\.\/([\w.-]*-worker-[\w-]{8}\.js)["'`]/g) : []) faults.push(`${file} imports a worker's own file, ${worker}`);
    for (const word of here) if (text.includes(word)) faults.push(`${file} names a folder of this computer: ${word}`);
  }
  return faults;
}

async function main() {
  const content = contentFiles();
  const { build } = await import("vite");
  // Its own folder for what has a hash in its name: assets/ has files without.
  await build({ root: ROOT, configFile: path.join(ROOT, "vite.config.ts"), logLevel: "warn", build: { outDir: OUT, emptyOutDir: true, assetsDir: BUILT } });
  for (const file of [...content, ...RULES]) {
    const to = path.join(OUT, file);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(ROOT, file), to, fs.constants.COPYFILE_FICLONE);
  }
  for (const [file, text] of Object.entries(madeFiles(versionOf(ROOT)))) fs.writeFileSync(path.join(OUT, file), text);

  const files = fs.globSync("**/*", { cwd: OUT, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(OUT, path.join(f.parentPath, f.name)).split(path.sep).join("/"));
  const faults = faultsOf(OUT, files);
  if (faults.length) throw new Error(`This folder cannot be published:\n${faults.map((f) => `  ${f}`).join("\n")}`);

  const sums = new Map<string, [files: number, bytes: number, sent: number]>(), all: [number, number, number] = [0, 0, 0];
  let largest = { file: "", bytes: 0 };
  for (const file of files) {
    const data = fs.readFileSync(path.join(OUT, file)), sent = PACKED.test(file) ? zlib.zstdCompressSync(data).length : data.length;
    const part = file.includes("/") ? file.split("/")[0] : "(beside them)", sum = sums.get(part) ?? [0, 0, 0];
    sums.set(part, sum);
    for (const it of [sum, all]) { it[0]++; it[1] += data.length; it[2] += sent; }
    if (data.length > largest.bytes) largest = { file, bytes: data.length };
  }
  const MB = (bytes: number) => (bytes / 1e6).toFixed(1).padStart(8), row = (name: string, [n, bytes, sent]: [number, number, number]) => console.log(`${name.padEnd(14)}${String(n).padStart(6)}${MB(bytes)}${MB(sent)}`);
  console.log(`${"".padEnd(14)}${"files".padStart(6)}${"MB".padStart(8)}${"packed".padStart(8)}`);
  for (const [name, sum] of [...sums].sort((a, b) => b[1][1] - a[1][1])) row(name, sum);
  row("all", all);
  console.log(`The largest is ${largest.file}, ${(largest.bytes / 1e6).toFixed(1)} MB. The folder is ${path.relative(process.cwd(), OUT) || "."}; npx wrangler dev serves it here.`);
}

if (import.meta.main) await main().catch((err: unknown) => { console.error(err instanceof Error ? err.message : err); process.exitCode = 1; });
