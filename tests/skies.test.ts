import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, test, vi } from "vitest";

import { SKY_KINDS, skyOf } from "../src/route/skies.ts";
import { runWater, waves } from "../src/route/water.ts";

const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 86_400_000));
const share = (when: Date[], is: (kind: string) => boolean) => when.filter((d) => is(skyOf(d, 38.7, -9.1))).length / when.length;

afterEach(() => { vi.restoreAllMocks(); });

test("a day has one sky, whatever the hour, and so has the country around", () => {
  assert.equal(skyOf(new Date("2026-12-30T07:00Z"), 38.71, -9.14), skyOf(new Date("2026-12-30T21:00Z"), 38.95, -9.02));
});

test("every kind of sky comes, and clouds more often in winter", () => {
  const all = days("2026-01-01T12:00Z", 1500);
  for (const kind of Object.keys(SKY_KINDS)) assert.ok(share(all, (k) => k === kind) > 0.02, kind);
  const winter = [2026, 2027, 2028, 2029].flatMap((y) => days(`${y}-12-01T12:00Z`, 80)), summer = [2026, 2027, 2028, 2029].flatMap((y) => days(`${y}-06-10T12:00Z`, 80));
  assert.ok(share(winter, (k) => k === "clear") < share(summer, (k) => k === "clear") - 0.08);
});

test("clouds have their picture, and it its credit", () => {
  const made = fs.readFileSync("tools/skies.py", "utf8"), credits = JSON.parse(fs.readFileSync("assets/skies/credits.json", "utf8")) as { licence: string; link: string }[];
  for (const { clouds } of Object.values(SKY_KINDS)) if (clouds) { assert.ok(fs.existsSync(`assets/skies/${clouds}.webp`), clouds); assert.match(made, new RegExp(`"${clouds}": dict`)); }
  assert.ok(credits.every((c) => c.licence === "CC0 1.0" && c.link.startsWith("https://")));
});

/** Runs the water for some seconds at so many pictures a second, the drive's clock going so much faster. */
function run(seconds: number, fps: number, faster = 1): number[] {
  const nose = { x: 151_234.5, y: 471_002.25 };
  let now = performance.now();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  runWater(now, nose);
  const before = [...waves.waveAt.value];
  let clock = now;
  for (let i = 0; i < seconds * fps; i++) { now += 1000 / fps; clock += (1000 / fps) * faster; runWater(clock, nose); }
  vi.restoreAllMocks();
  return waves.waveAt.value.map((v, i) => (((v - before[i]) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
}

test("waves run as far in a second at 60 pictures as at 120, stand while the clock does, and never race it", () => {
  const slow = run(1, 60), quick = run(1, 120);
  slow.forEach((v, i) => assert.ok(Math.abs(v - quick[i]) < 1e-6, `wave ${i}: ${v} and ${quick[i]}`));
  assert.ok(run(1, 60, 0).every((v) => v === 0));
  run(1, 60, 20).forEach((v, i) => assert.ok(Math.abs(v - slow[i]) < 1e-6));
});
