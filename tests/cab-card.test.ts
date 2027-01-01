// The timetable card in the cabs that have a place for it: read, it is whole and level in the picture, and what is written on it is what the run has made of it.

import { describe, test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";

import { reading } from "../src/route/cab-view.ts";
import { layOut } from "../src/route/hud-layout.ts";
import { cardOf, onPaper, render } from "../src/route/timetable-card.ts";
import make0350 from "../src/unit-models/cp-0350-cab.ts";
import make9630 from "../src/unit-models/cp-9630-cab.ts";
import make4000 from "../src/unit-models/cp-cpa-4000-cab.ts";
import make2600 from "../src/unit-models/cp-le-2600-cab.ts";
import make3400 from "../src/unit-models/cp-ume-3400-cab.ts";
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
const MADE = ([["3500", "cp-uqe-3500", make3500], ["3150", "cp-ute-3150", make3150], ["2600", "cp-le-2600", make2600], ["4000", "cp-cpa-4000", make4000], ["3400", "cp-ume-3400", make3400], ["9630", "cp-9630", make9630], ["0350", "cp-0350", make0350]] as const).map(([name, id, make]) => [name, make(loadProfile(id))] as const);
const CARDS = [...MADE.map(([name, { card }]) => [name, card!] as const), ["KiHa 120", card120] as const];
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

/** The first line on it, in points: it is short, and the clip of the 0350, which is askew, reaches over its end. */
const LINE = 60;
/** Hangs in a holder on a pillar. */
const HUNG = "3150";
test.each(MADE)("the %s has it lie on something, and nothing over its print wherever the levers are", (name, { group, update, card }) => {
  const { at, right, up, lean, form: { high, clear } } = card!, [o, x, y, bent] = [at, right, up, lean].map((v) => new THREE.Vector3(...v)), out = x.clone().cross(y).normalize(), from = (clear + LINE) / high, ray = new THREE.Raycaster(), all: THREE.Mesh[] = [];
  group.traverse((it) => { if (it instanceof THREE.Mesh && (it.material as THREE.MeshStandardMaterial).map !== card!.sheet) all.push(it); });
  const steps = Array.from({ length: 8 }, (_, i) => i / 7), points = steps.flatMap((a) => steps.map((b) => o.clone().addScaledVector(x, 1.76 * a - 0.88).addScaledVector(y, 1 - 2 * (from + (0.98 - from) * b))));
  const meets = (start: THREE.Vector3, way: THREE.Vector3, far: number) => { ray.set(start, way.clone().normalize()); ray.far = far; return ray.intersectObjects(all, false).length > 0; };
  for (const notch of [0, -5, 4]) {
    for (let i = 0; i < 60; i++) update({ kmh: 0, notch, atEnd: false, vigilance: false, doorsOpen: false }, 0.05);
    group.updateMatrixWorld(true);
    for (const p of points) {
      for (const eye of [new THREE.Vector3(), bent]) assert.ok(!meets(eye, p.clone().sub(eye), p.distanceTo(eye) - 1e-4), `hidden at notch ${notch}: ${p.toArray()}`);
      assert.ok(name === HUNG || notch || meets(p, out.clone().negate(), 0.004), `nothing under ${p.toArray()}`);
    }
  }
}, 60_000);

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
