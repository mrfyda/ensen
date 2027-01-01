// ─────────────────────────────────────────────────────────────────────────
//  node tools/depot-pictures.ts [http://localhost:5173/] [--only cp-le-5600,…]
//
//  The Depot of the menu, assets/menu/depot: every Unit the game can drive, from its side,
//  all to one scale (*.webp), and what is said of each (depot.json), out of its
//  trains/<id>/profile.yaml. To be run when a model or a profile has changed. Needs a
//  server of `pnpm dev`.
// ─────────────────────────────────────────────────────────────────────────

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { browse } from "../tests/game-page.ts";
import { alone } from "../tests/pictures.ts";
import { inDepot } from "./depot-units.ts";

const SCALE = 32, QUALITY = 0.72;
const { values: o, positionals: [url = "http://localhost:5173/"] } = parseArgs({ allowPositionals: true, options: { only: { type: "string" } } });
const root = new URL("../", import.meta.url), dir = new URL("assets/menu/depot/", root);

const units = inDepot((path) => readFileSync(new URL(path, root), "utf8"), (path) => readdirSync(new URL(path, root)).filter((name) => existsSync(new URL(`${path}/${name}`, root))));
writeFileSync(new URL("depot.json", dir), `[\n${units.map((u) => JSON.stringify(u)).join(",\n")}\n]\n`);

await alone();
const browser = await browse();
let bytes = 0;
try {
  const page = await browser.newPage();
  // Any address will do that runs no code of its own.
  await page.goto(`${url}assets/fonts/OFL.txt`);
  await page.setContent(`<base href="${url}">`);
  for (const { id, modelled } of units) {
    const file = new URL(`${id}.webp`, dir);
    if (modelled && (!o.only || o.only.split(",").includes(id))) {
      writeFileSync(file, Buffer.from(await page.evaluate(async ([id, scale, quality]) => (await (import("/tools/side-view.ts" as string) as Promise<typeof import("./side-view.ts")>)).sideView(id, scale, quality), [id, SCALE, QUALITY] as const), "base64"));
    }
    if (modelled) { bytes += statSync(file).size; console.log(`${id} ${Math.round(statSync(file).size / 1000)} kB`); }
  }
} finally { await browser.close(); }
console.log(`${units.length} trains, ${Math.round(bytes / 1000)} kB`);
