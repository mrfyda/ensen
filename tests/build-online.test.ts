// The list of what goes online beside the build (tools/build-online.ts): every file that an address
// in the game's code can mean has to be on it, and nothing on it that no address means, but for the licence of the letters.
//
// The addresses are read out of the code: every text in it that ends like a file of content, each
// ${…} in it standing for anything. What a browser asks for is counted by tests/online-browser.ts.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { parseAst } from "vite";

import { contentFiles, faultsOf, LICENCE, madeFiles } from "../tools/build-online.ts";
import { ROOT } from "./helpers.ts";

/** Where content lies that Vite does not bundle. */
const PLACES = ["lines.yaml", "{network,scenery,timetable,trains,routes}/**/*", "countries/*/{network,scenery,timetable}/**/*", "assets/{models,fonts}/*"];
/** Asked for, and not online: films, which are not published, and what only the dev server's page asks for. */
const LEFT_OUT = /\.mp4$|\/prototype-surroundings\.json$/;

interface Node { type: string; value?: unknown; quasis?: { value: { cooked: string } }[]; [key: string]: unknown }

/** The addresses in a piece of code, as texts in which a * stands for what is filled in. */
function addressesIn(code: string): string[] {
  const found: string[] = [];
  const look = (node: unknown): void => {
    if (Array.isArray(node)) { node.forEach(look); return; }
    if (!node || typeof node !== "object") return;
    const it = node as Node, text = it.type === "Literal" && typeof it.value === "string" ? it.value : it.type === "TemplateLiteral" ? it.quasis!.map((q) => q.value.cooked).join("*") : "";
    // What begins with a dot or a slash is a file that Vite knows of.
    if (/^(?![./])\S*\/\S*\.(json|yaml|glbz|webp|woff2?|ttf|mp4)$|^lines\.yaml$/.test(text)) found.push(text);
    Object.values(it).forEach(look);
  };
  look(parseAst(code, { lang: "ts" }));
  return found;
}
/** What an address can mean: from the game's own folder, or from a country's. What it begins with can be a path, what is filled in later is a name. */
const meaning = (address: string) => new RegExp(`^(countries/[^/]+/)?${address.split("*").map((part) => part.replace(/[.\\+?()[\]{}|^$]/g, "\\$&")).map((part, i, all) => (i === all.length - 1 ? part : `${part}${i === 0 && !part ? ".*" : "[^/]*"}`)).join("")}$`);

const there = ["scenery/index.json", "timetable/timetable.json"].every((file) => fs.existsSync(path.join(ROOT, file)));

test.skipIf(!there)("what goes online is what the code can ask for, no less and no more", () => {
  const addresses = [...new Set(fs.globSync("src/**/*.ts", { cwd: ROOT }).flatMap((file) => addressesIn(fs.readFileSync(path.join(ROOT, file), "utf8"))))];
  assert.ok(addresses.includes("scenery/ground/*.json") && addresses.includes("*/profile.yaml"), `the code's addresses are not found any more: ${addresses.join(", ")}`);
  const files = PLACES.flatMap((place) => fs.globSync(place, { cwd: ROOT })).filter((file) => !LEFT_OUT.test(file)), listed = new Set(contentFiles()), meant = addresses.filter((a) => !LEFT_OUT.test(a)).map(meaning);
  const asked = files.filter((file) => meant.some((m) => m.test(file)));
  assert.deepEqual(asked.filter((file) => !listed.has(file)), [], "the code can ask for these, and tools/build-online.ts leaves them out");
  assert.deepEqual([...listed].filter((file) => !asked.includes(file)), [LICENCE], "no code asks for these, and tools/build-online.ts puts them online");
  assert.deepEqual(addresses.filter((a) => !LEFT_OUT.test(a) && !files.some((file) => meaning(a).test(file))), [], "nothing is there for these addresses");
});

test("the licence of the letters names whose each of them is", () => {
  const text = fs.readFileSync(path.join(ROOT, LICENCE), "utf8");
  for (const said of ["Copyright 2022 The Zen Kaku Gothic Project Authors", "Copyright 2014-2021 Adobe", "SIL OPEN FONT LICENSE Version 1.1"]) assert.ok(text.includes(said), said);
});

test("the folder says which version it is, where that is known", () => {
  const version = { day: "2027-01-02", commit: "40f0b10aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", changed: false }, { "version.json": file, ...others } = madeFiles(version);
  assert.deepEqual(JSON.parse(file), version);
  assert.deepEqual([others, madeFiles(null)], [{}, {}]);
});

test("a checkout without its land and timetable is told what makes them", () => {
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), "ensen-"));
  try { assert.throws(() => contentFiles(bare), /timetable\/timetable\.json: pnpm timetable[^]*|scenery\/index\.json: tools\/scenery\.py/); } finally { fs.rmSync(bare, { recursive: true }); }
});

test("a folder is not for publishing with a file too large, a source map, a folder of this computer or a built file without a hash", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ensen-")), files = { "built/part-12345678.js": 'import{a}from"./some-worker-abcdefgh.js";', "large.json": Buffer.alloc(25 * 2 ** 20 + 1), "built/a-12345678.js.map": "{}", "built/plain.js": "", "told.yaml": `# ${os.homedir()}/Downloads`, "built/good-aB_45-78.js": "" };
  try {
    fs.mkdirSync(path.join(folder, "built"));
    for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), data);
    const faults = faultsOf(folder, Object.keys(files));
    for (const said of ["built/part-12345678.js imports a worker's own file, some-worker-abcdefgh.js", "large.json has 25.0 MiB", "is a source map", "built/plain.js has no hash", "told.yaml names a folder"]) assert.ok(faults.some((f) => f.includes(said)), said);
    assert.ok(!faults.some((f) => f.includes("good-aB_45-78")));
  } finally { fs.rmSync(folder, { recursive: true }); }
});
