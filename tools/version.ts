// Which version of the game a folder holds, as git knows it: the same on every computer, for the day is
// written in the commit, and a clone of that one commit is enough. Null where git cannot say.

import { execFileSync } from "node:child_process";

import type { Version } from "../src/shell/version.ts";

export function versionOf(folder: string): Version | null {
  const git = (...args: string[]) => execFileSync("git", ["--no-optional-locks", "-C", folder, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    // A copy without git of its own can lie in a folder of something else.
    if (git("rev-parse", "--show-prefix")) return null;
    const [day, commit] = git("log", "-1", "--format=%cs %H").split(" ");
    return { day, commit, changed: git("status", "--porcelain", "--untracked-files=no") !== "" };
  } catch { return null; }
}
