import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "vitest";

import { SKY_KINDS, skyOf } from "../src/route/skies.ts";
import { runWater, WAVES, waves } from "../src/route/water.ts";

const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 86_400_000));
const share = (when: Date[], is: (kind: string) => boolean) => when.filter((d) => is(skyOf(d, 38.7, -9.1))).length / when.length;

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

/** How far each wave gets past one place on earth while a train goes by at 25 m/s with so many pictures a second. */
function run(seconds: number, fps: number): number[] {
  const from = 151_234.5, y = 471_002.25;
  runWater(0, { x: from, y });
  const before = [...waves.waveAt.value], gone = 25 * seconds;
  for (let i = 1; i <= seconds * fps; i++) runWater(1 / fps, { x: from + (gone * i) / (seconds * fps), y });
  return waves.waveAt.value.map((v, i) => { const on = (before[i] + WAVES[i].x * gone - v) % (2 * Math.PI); return (on + 2 * Math.PI) % (2 * Math.PI); });
}

test("waves run past a place as fast however many pictures are drawn and wherever the train is, and stand while no time passes", () => {
  const slow = run(1, 60), quick = run(1, 120);
  WAVES.forEach(({ speed }, i) => { for (const v of [slow[i], quick[i]]) assert.ok(Math.abs(v - (speed % (2 * Math.PI))) < 1e-6, `wave ${i}: ${v}, not ${speed}`); });
  const nose = { x: 151_234.5, y: 471_002.25 };
  runWater(0, nose);
  const before = [...waves.waveAt.value];
  runWater(0, nose);
  assert.deepEqual(waves.waveAt.value, before);
});
