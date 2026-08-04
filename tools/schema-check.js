// ─────────────────────────────────────────────────────────────────────────
//  pnpm schema:check — validate every content file in the repo.
//
//  Reports what it checked AND what does not exist yet: silence about a missing
//  file would read as a pass. The Route/Train content is mid-migration to data
//  (ensen#9 step 7), so route.yaml / telemetry.json / profile.yaml / lines.yaml
//  land later — until then this validates the meta.json files, which are
//  already the real thing.
// ─────────────────────────────────────────────────────────────────────────

const fs = require("node:fs");
const path = require("node:path");

const { validate, ROOT } = require("./schema-validate.js");

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const dirsIn = (rel) => {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) return [];
  return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
};

let failed = 0;
let checked = 0;
const pending = [];

function check(kind, file, opts = {}) {
  const abs = path.join(ROOT, file);
  if (!fs.existsSync(abs)) { pending.push(`${file} (${kind})`); return; }
  checked++;
  let errs;
  try {
    errs = validate(kind, readJson(abs), opts);
  } catch (e) {
    errs = [`could not be read as JSON: ${e.message}`];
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
  check("route", `routes/${id}/route.json`, { dir });     // YAML lands in step 7
}
for (const id of dirsIn("trains")) {
  check("profile", `trains/${id}/profile.json`, { dir: path.join(ROOT, "trains", id) });
}
check("lines", "lines.json");

console.log(`\n${checked} file(s) checked, ${failed} failed`);
if (pending.length) {
  console.log(`\nnot present yet (ensen#9 step 7 authors these):`);
  for (const p of pending) console.log(`  - ${p}`);
}
process.exit(failed ? 1 : 0);
