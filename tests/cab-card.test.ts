// The timetable card in the cabs that have a place for it: read, it is whole and level in the picture, and what is written on it is what the run has made of it.

import { describe, test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";

import { reading } from "../src/route/cab-view.ts";
import { layOut } from "../src/route/hud-layout.ts";
import { cardOf, onPaper, render } from "../src/route/timetable-card.ts";
import make2600 from "../src/unit-models/cp-le-2600-cab.ts";
import make3500, { PAPER } from "../src/unit-models/cp-uqe-3500-cab.ts";
import make3150 from "../src/unit-models/cp-ute-3150-cab.ts";
import { PAPER as PAPER_120 } from "../src/unit-models/jrw-kiha120-cab-blender.ts";
import { readCab } from "./cab-sight.ts";
import { cab, loadProfile, mkRunner, paintNothing } from "./helpers.ts";

import type { CabCard } from "../src/content/trains.ts";
import type { Card } from "../src/route/timetable-card.ts";

paintNothing();
const { more: { eye } } = await readCab(fs.readFileSync("assets/models/jrw-kiha120-cab.glbz"));
const stood = PAPER_120.at.map((v, i) => v - eye[i]) as [number, number, number], card120: Pick<CabCard, "form" | "at" | "right" | "up" | "lean"> = { form: PAPER_120.form, lean: PAPER_120.lean, at: stood, right: PAPER_120.x, up: PAPER_120.y };
const CARDS = [...([["3500", "cp-uqe-3500", make3500], ["3150", "cp-ute-3150", make3150], ["2600", "cp-le-2600", make2600]] as const).map(([name, id, make]) => [name, make(loadProfile(id)).card!] as const), ["KiHa 120", card120] as const];
const length = (v: number[]) => Math.hypot(...v), dot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);

describe.each(CARDS)("the %s", (_, card) => {
  test("its paper has the shape of what is written on it, and faces the Driver", () => {
    assert.ok(Math.abs(length(card.right) / length(card.up) - card.form.wide / card.form.high) < 0.01);
    const [[a, b, c], [d, e, f]] = [card.right, card.up], out = [b * f - c * e, c * d - a * f, a * e - b * d], eye = card.at.map((v, i) => card.lean[i] - v);
    assert.ok(dot(out, eye) / length(out) / length(eye) > 0.7, "seen no flatter than 45 degrees");
    assert.ok(length(card.lean) < 0.45, "without leaving the seat");
  });
  test("read, it is whole in the picture, clear of the display, and its print is 12 px and more", () => {
    const { place, fov } = reading(card);
    assert.ok(fov > 12 && fov < 60);
    for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080], [1024, 576]]) {
      const { parts, picture: { w } } = layOut(width, height, { panel: null, paper: place }), point = w / 1920;
      assert.ok(place.x * point > parts.say.x + parts.say.w && (place.x + place.w) * point < parts.column.x && (place.y + place.h) * point < parts.corner.y, `${width}: ${JSON.stringify(place)}`);
      if (width >= 1280) assert.ok((36 * place.h * point) / card.form.high >= 12);
    }
  });
});

test("the 3500's card has a place on its lid as large as the paper", () => assert.ok(PAPER.size[0] <= 0.205 && PAPER.size[1] <= 0.3));

const rows = (n: number, here: number): Card => ({ name: "U 1", from: "A", to: "B", reconstructed: false, rows: Array.from({ length: n }, (_, i) => ({ name: `S${i}`, km: "0.0", arr: "10:00", dep: "10:01", actual: "", delta: "", here: i === here })) });

describe("what is written", () => {
  test("covers the whole sheet once, whatever the number of stops", () => {
    for (const [, { form }] of CARDS) for (const n of [2, 19, 21, 37, 80]) {
      const strips = onPaper(rows(n, n - 1), form);
      assert.equal(strips.reduce((sum, { at }) => sum + at.w * at.h, 0), form.wide * form.high);
      assert.ok(strips.every(({ at }) => at.h > 0));
      assert.ok(strips.some(({ key }) => key.includes(`"S${n - 1}"`)), "with the next stop on the page that lies there");
    }
  });
  test("goes on two strips when a stop is made: its own times, and the mark of the next", () => {
    const runner = mkRunner(), c = cab(runner), form = PAPER.form, now = () => onPaper(cardOf(runner.scorecard(), runner.view()), form).map((s) => s.key);
    c.departOnTime();
    const before = now();
    c.brakeToStand({ targetPos: 1000 });
    const stood = now();
    c.departOnTime();
    const after = now();
    assert.equal(stood.filter((k, i) => k !== before[i]).length, 1);
    assert.equal(after.filter((k, i) => k !== stood[i]).length, 2);
  });
  test("is the same on the screen", () => {
    const runner = mkRunner(), c = cab(runner);
    c.departOnTime();
    const card = cardOf(runner.scorecard(), runner.view()), html = render(card);
    for (const r of card.rows) for (const text of [r.name, r.arr, r.dep, r.actual, r.delta]) assert.ok(html.includes(`>${text}<`), text);
    assert.equal(card.rows.filter((r) => r.here).length, 1);
    assert.match(html, /aria-current="step"><th scope="row">B</);
  });
});
