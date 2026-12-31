// ─────────────────────────────────────────────────────────────────────────
//  pnpm schema:check — validate every content file in the repo.
//
//  Reports what it checked AND what does not exist yet: silence about a missing
//  file would read as a pass. Since ensen#9 step 7 there is nothing outstanding
//  — every Route package, every Unit profile and the lines catalogue is data on
//  disk — but the "not present yet" list stays, because that is what a
//  half-added Route package looks like.
// ─────────────────────────────────────────────────────────────────────────

import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { validate, ROOT } from "./schema-validate.ts";

import type { ContentKind } from "../src/content/content-invariants.ts";
import type { TrainAssignments } from "../schemas/types.js";
import type { ValidateOpts } from "./schema-validate.ts";

// Authored content is YAML (its annotation is load-bearing — ensen#9 D3);
// generated content is JSON. Both validate against the same schemas.
const readData = (p: string): unknown =>
  p.endsWith(".yaml") || p.endsWith(".yml")
    ? YAML.parse(fs.readFileSync(p, "utf8"))
    : JSON.parse(fs.readFileSync(p, "utf8"));
const dirsIn = (rel: string): string[] => {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) return [];
  return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
};

const filesIn = (rel: string): string[] => (fs.existsSync(path.join(ROOT, rel)) ? fs.readdirSync(path.join(ROOT, rel)).sort() : []);

let failed = 0;
let checked = 0;
const pending: string[] = [];

function check(kind: ContentKind, file: string, opts: ValidateOpts = {}): void {
  const abs = path.join(ROOT, file);
  if (!fs.existsSync(abs)) { pending.push(`${file} (${kind})`); return; }
  checked++;
  let errs;
  try {
    errs = validate(kind, readData(abs), opts);
  } catch (e) {
    errs = [`could not be parsed: ${e instanceof Error ? e.message : String(e)}`];
  }
  if (errs.length) {
    failed++;
    console.log(`FAIL  ${file}`);
    for (const e of errs) console.log(`        ${e}`);
  } else {
    console.log(`ok    ${file}`);
  }
}

for (const id of dirsIn("routes")) {
  const dir = path.join(ROOT, "routes", id);
  check("meta", `routes/${id}/meta.json`, { dir });
  check("telemetry", `routes/${id}/telemetry.json`, { id });
  check("route", `routes/${id}/route.yaml`, { dir });
  if (fs.existsSync(path.join(dir, "track.json"))) check("track", `routes/${id}/track.json`, { dir });   // optional
}
for (const id of dirsIn("trains")) {
  check("profile", `trains/${id}/profile.yaml`, { dir: path.join(ROOT, "trains", id) });
}
check("lines", "lines.yaml");
check("network", "network/index.json");
check("network-paths", "network/paths.json");
check("network-signals", "network/signals.json");
check("network-films", "network/films.json");
check("network-rock", "network/rock.json");
check("network-plants", "network/plants.json");
for (const f of fs.readdirSync(path.join(ROOT, "network/plants")).sort()) check("network-plants-square", `network/plants/${f}`);
check("network-bridges", "network/bridges.json");
check("network-tunnels", "network/tunnels.json");
check("network-canopies", "network/canopies.json");
check("network-roads", "network/roads.json");
for (const f of fs.readdirSync(path.join(ROOT, "network/roads")).sort()) check("network-roads-square", `network/roads/${f}`);
check("limit-corrections", "network/limit-corrections.yaml");
for (const f of fs.existsSync(path.join(ROOT, "network/pieces")) ? fs.readdirSync(path.join(ROOT, "network/pieces")).sort() : []) {
  check("network-piece", `network/pieces/${f}`, { id: path.basename(f, ".json") });
}
function checkScenery(folder: string): void {                    // generated, not committed
  if (!fs.existsSync(path.join(ROOT, folder, "index.json"))) return;
  check("scenery", `${folder}/index.json`);
  for (const kind of ["ground", "things"] as const) {
    for (const f of filesIn(`${folder}/${kind}`)) check(`scenery-${kind}`, `${folder}/${kind}/${f}`, { id: path.basename(f, ".json") });
  }
}
checkScenery("scenery");
for (const id of dirsIn("countries")) {                          // the other countries: what they have of the same
  const dir = `countries/${id}`;
  check("network", `${dir}/network/index.json`);
  check("network-paths", `${dir}/network/paths.json`);
  check("network-signals", `${dir}/network/signals.json`);
  for (const f of filesIn(`${dir}/network/pieces`)) check("network-piece", `${dir}/network/pieces/${f}`, { id: path.basename(f, ".json") });
  checkScenery(`${dir}/scenery`);
  if (fs.existsSync(path.join(ROOT, dir, "timetable/timetable.json"))) check("timetable", `${dir}/timetable/timetable.json`);
}
check("assignments", "trains/assignments.yaml");
const { rules } = readData(path.join(ROOT, "trains/assignments.yaml")) as TrainAssignments;
for (const id of new Set(rules.map((r) => r.train))) {
  const profile = `trains/${id}/profile.yaml`;
  if (!fs.existsSync(path.join(ROOT, profile))) pending.push(`${profile} (named in trains/assignments.yaml)`);
}
if (fs.existsSync(path.join(ROOT, "timetable/timetable.json"))) check("timetable", "timetable/timetable.json");   // generated, not committed

console.log(`\n${checked} file(s) checked, ${failed} failed`);
if (pending.length) {
  console.log(`\nnot present yet:`);
  for (const p of pending) console.log(`  - ${p}`);
}
process.exit(failed ? 1 : 0);
