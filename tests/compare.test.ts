import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "vitest";

import { changed, sheet } from "./compare.ts";
import { placesOf, UNITS } from "./places.ts";
import { readPng, writePng } from "./png.ts";

import type { Picture } from "./png.ts";

/** Grey, with one white box in it. */
const picture = (x0: number, y0: number, wide = 40, high = 12): Picture => {
  const width = 1280, height = 720, rgb = new Uint8Array(width * height * 3).fill(90);
  for (let y = y0; y < y0 + high; y++) rgb.fill(255, (y * width + x0) * 3, (y * width + x0 + wide) * 3);
  return { width, height, rgb };
};

test("a picture comes back from a file as it was", () => {
  const it = picture(300, 200), back = readPng(writePng(it));
  assert.deepEqual([back.width, back.height], [1280, 720]);
  assert.ok(Buffer.from(back.rgb).equals(Buffer.from(it.rgb)));
});

test("a label that moved by two pixels is a change, and so is a small lamp that went out; single points are none", () => {
  const was = picture(300, 200), noise = picture(300, 200), dark = picture(300, 200);
  for (let i = 0; i < 300; i++) noise.rgb[i * 5003] += 60;
  for (let y = 400; y < 403; y++) dark.rgb.fill(70, (y * 1280 + 600) * 3, (y * 1280 + 603) * 3);
  assert.equal(changed(was, was), null);
  assert.equal(changed(was, noise), null);
  assert.deepEqual(changed(was, picture(302, 200)), { points: 48, most: 165, box: [300, 200, 342, 212] });
  assert.deepEqual(changed(was, dark), { points: 9, most: 20, box: [600, 400, 603, 403] });
});

test("the sheet shows what differs enlarged, beside what was there before", () => {
  const a = picture(300, 200), b = picture(302, 200), made = sheet([{ a, b, box: [300, 200, 342, 212] }, { a, b: picture(0, 0, 1280, 720), box: [0, 0, 1280, 720] }]);
  assert.deepEqual([made.width, made.height], [1920, 720]);
  const white = (x0: number) => { let n = 0; for (let y = 0; y < 360; y++) for (let x = x0; x < x0 + 640; x++) if (made.rgb[(y * 1920 + x) * 3] === 255) n++; return n; };
  assert.equal(white(0), 40 * 4 * 12 * 4);
  assert.equal(white(640), 40 * 4 * 12 * 4);
});

test("every train with a model has its places, and every list can be read", () => {
  const models = fs.readdirSync(new URL("../src/unit-models", import.meta.url)), trains = fs.readdirSync(new URL("../trains", import.meta.url)).filter((id) => models.some((f) => f === `${id}.ts` || f === `${id}-blender.ts`));
  assert.deepEqual(trains.filter((id) => !Object.values(UNITS).includes(id)), []);
  for (const type of Object.keys(UNITS)) assert.ok(placesOf([`train-${type}`]).length > 10);
  const all = placesOf(["all"]);
  for (const type of Object.keys(UNITS)) for (const light of ["day", "night"]) assert.ok(all.some(({ name }) => name === `seat-${type}-${light}`), `${type} by ${light}`);
});

test("a word says a place, its hour and how it is looked at", () => {
  const [it] = placesOf(["19221/2026-12-30@Estoril,left,night,doors:open"]);
  assert.deepEqual([it.page, it.at, it.doors, it.moment], ["route.html?service=19221&date=2026-12-30", "Estoril", "open", "2026-12-28T21:00:00Z"]);
  assert.deepEqual(placesOf(["seat-3500"], ["day", "night"]).map(({ name }) => name), ["seat-3500-day", "seat-3500-night"]);
  assert.throws(() => placesOf(["seat-9999"]), /no place is called seat-9999/);
});
