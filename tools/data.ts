// ─────────────────────────────────────────────────────────────────────────
//  pnpm data:fetch [--replace]   the land and the timetable that go with this commit, from GitHub
//  pnpm data:pack DAY            packs those that are here, and names them in data.json
//
//  scenery/ and timetable/timetable.json are made on somebody's computer and are not in git. They
//  lie as one archive on a release of the repo, and data.json says which one goes with a commit:
//  the sections of network/ have to be the ones that the land and the trains were made for.
//
//  Fetching puts nothing in the place of what is there, but with --replace. Packing publishes
//  nothing: it says how. An archive that was published is never changed: pack one of a new day.
// ─────────────────────────────────────────────────────────────────────────

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, ".."), NAMED = path.join(ROOT, "data.json"), TAKEN = ["scenery", "timetable/timetable.json"], REPO = "mrfyda/ensen";

interface Named { release: string; file: string; sha256: string }

const sumOf = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
function stop(why: string): never { console.error(why); process.exit(1); }

async function fetchData(replace: boolean): Promise<void> {
  const { release, file, sha256 } = JSON.parse(fs.readFileSync(NAMED, "utf8")) as Named, there = TAKEN.filter((it) => fs.existsSync(path.join(ROOT, it)));
  if (there.length && !replace) stop(`${there.join(" and ")} would be replaced: add --replace if that is meant`);
  const answer = await fetch(`https://github.com/${REPO}/releases/download/${release}/${file}`);
  if (!answer.ok) stop(`${file} of ${release}: ${answer.status}`);
  const data = new Uint8Array(await answer.arrayBuffer());
  if (sumOf(data) !== sha256) stop(`${file} is not the one that data.json names`);
  // Unpacked beside them first, so that nothing is half replaced.
  const aside = fs.mkdtempSync(path.join(ROOT, ".data-"));
  try {
    fs.writeFileSync(path.join(aside, file), data);
    execFileSync("tar", ["-xzf", file], { cwd: aside });
    for (const it of TAKEN) {
      const to = path.join(ROOT, it);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.rmSync(to, { recursive: true, force: true });
      fs.renameSync(path.join(aside, it), to);
    }
  } finally { fs.rmSync(aside, { recursive: true, force: true }); }
  console.log(`${TAKEN.join(" and ")} are those of ${release}`);
}

function pack(day: string): void {
  if (!/^\d{4}-\d\d-\d\d(-\d+)?$/.test(day)) stop("which day? 2027-01-02, or 2027-01-02-2 for a second one");
  for (const it of TAKEN) if (!fs.existsSync(path.join(ROOT, it))) stop(`there is no ${it} to pack`);
  const release = `data-${day}`, file = `ensen-${release}.tar.gz`, out = path.join(ROOT, "dist", file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // Without whose computer it was.
  execFileSync("tar", ["--uid", "0", "--gid", "0", "--uname", "", "--gname", "", "--no-xattrs", "--exclude", ".DS_Store", "-czf", out, ...TAKEN], { cwd: ROOT, env: { ...process.env, COPYFILE_DISABLE: "1" } });
  const data = fs.readFileSync(out), named: Named = { release, file, sha256: sumOf(data) };
  fs.writeFileSync(NAMED, `${JSON.stringify(named, null, 2)}\n`);
  console.log(`dist/${file}, ${(data.length / 1e6).toFixed(1)} MB, is named in data.json. To publish it, before the commit that names it is pushed:\n  gh release create ${release} dist/${file} --latest=false --title "Land and timetable, ${day}"`);
}

const [what, ...rest] = process.argv.slice(2);
if (what === "fetch") await fetchData(rest.includes("--replace"));
else if (what === "pack") pack(rest[0] ?? "");
else stop("pnpm data:fetch [--replace], or pnpm data:pack DAY");
