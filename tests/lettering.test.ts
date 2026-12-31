// Letters on trains, in cabs and beside the line: all through one place, which has every browser put them alike.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { test } from "vitest";

import { fillText, measureText } from "../src/unit-models/lettering.ts";

const SRC = path.join(import.meta.dirname, "../src");

test("no letters are written but by src/unit-models/lettering.ts", () => {
  const files = ["unit-models", "route"].flatMap((dir) => fs.readdirSync(path.join(SRC, dir)).filter((f) => f.endsWith(".ts") && f !== "lettering.ts").map((f) => `${dir}/${f}`));
  const own = files.flatMap((f) => fs.readFileSync(path.join(SRC, f), "utf8").split("\n").flatMap((line, i) => (/\.(fillText|strokeText|measureText)\b|\.font\s*=/.test(line) ? [`${f}:${i + 1}`] : [])));
  assert.deepEqual(own, [], "Firefox shifts and cuts letters of a small font on a scaled canvas: use fillText, strokeText and measureText of lettering.ts");
});

/** A context that only counts: its text is half as wide as its font is high a letter. */
function counting(textBaseline: string) {
  const wrote: unknown[] = [], c = {
    font: "", letterSpacing: "0.01px", lineWidth: 1, textBaseline, at: [0, 0], by: 1,
    save() {}, restore() {}, translate(x: number, y: number) { c.at = [c.at[0] + x * c.by, c.at[1] + y * c.by]; }, scale(k: number) { c.by *= k; },
    fillText(text: string, _x: number, _y: number, most: number) { wrote.push([c.font, text, c.at.map((v) => Number(v.toFixed(6))), Number((most * c.by).toFixed(6)), Number((parseFloat(c.letterSpacing) * c.by).toFixed(6))]); },
    measureText: (text: string) => ({ width: text.length * parseFloat(/[\d.]+(?=px)/.exec(c.font)![0]) / 2, actualBoundingBoxAscent: 70, actualBoundingBoxDescent: 0 }),
  };
  return { c: c as unknown as CanvasRenderingContext2D, wrote };
}

test("letters of a font far below a pixel are set large and scaled down, about the same place", () => {
  const { c, wrote } = counting("middle");
  fillText(c, "italic 700 0.2px Helvetica, Arial, sans-serif", "2253", 0.3, 0.1, 0.43);
  assert.deepEqual(wrote, [["italic 700 100px Helvetica, Arial, sans-serif", "2253", [0.3, 0.16306], 0.43, 0.01]]);
});

test("a text is measured in the units of the font asked for", () => {
  const { width, above } = measureText(counting("alphabetic").c, "0.2px Helvetica", "2253");
  assert.ok(Math.abs(width - 0.4) < 1e-9 && Math.abs(above - 0.14) < 1e-9);
});
