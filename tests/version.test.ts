// The version of the game: what git says of a folder, and how About says it.

import { test } from "vitest";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { versionLine } from "../src/shell/version.ts";
import { versionOf } from "../tools/version.ts";

const commit = "40f0b10aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", plain = (html: string) => html.replace(/<[^>]+>/g, "");

test("the line has the commit's day and the beginning of its hash, which leads to it", () => {
  const line = versionLine({ day: "2027-01-02", commit, changed: false });
  assert.equal(plain(line), "Version 2027.01.02 (40f0b10)");
  assert.ok(line.includes(`href="https://github.com/mrfyda/ensen/commit/${commit}"`));
  assert.equal(plain(versionLine({ day: "2027-01-02", commit, changed: true })), "Version 2027.01.02 (40f0b10, with changes)");
});

test("the dev server says that it is one, and a build without git says nothing", () => {
  assert.equal(versionLine(undefined), "Development version");
  assert.equal(versionLine(null), "");
});

test("git tells the day as the commit has it, from a shallow clone too, and whether files it knows were changed", () => {
  const all = fs.mkdtempSync(path.join(os.tmpdir(), "ensen-")), own = path.join(all, "own"), clone = path.join(all, "clone");
  // Just after midnight in Lisbon's summer: the day before by UTC.
  const env = { ...process.env, GIT_AUTHOR_DATE: "2026-07-02T00:30:00+0100", GIT_COMMITTER_DATE: "2026-07-02T00:30:00+0100" };
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8", env, stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    fs.mkdirSync(path.join(own, "within"), { recursive: true });
    assert.equal(versionOf(own), null);
    git("init", own);
    assert.equal(versionOf(own), null, "no commit yet");
    for (const text of ["one", "two"]) { fs.writeFileSync(path.join(own, "file"), text); git("-C", own, "add", "file"); git("-C", own, "commit", "-m", text); }
    const head = { day: "2026-07-02", commit: git("-C", own, "rev-parse", "HEAD"), changed: false };
    git("clone", "--depth", "1", `file://${own}`, clone);
    fs.writeFileSync(path.join(own, "unknown"), "");
    assert.deepEqual(versionOf(own), head);
    assert.deepEqual(versionOf(clone), head);
    assert.equal(versionOf(path.join(own, "within")), null, "a folder in something else's git");
    fs.writeFileSync(path.join(own, "file"), "three");
    assert.deepEqual(versionOf(own), { ...head, changed: true });
  } finally { fs.rmSync(all, { recursive: true }); }
});
