// No part of the display while driving lies over another, over the drawn instruments, over the card in the cab, or out of the picture: in every state, at every size.

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import makeAbe812 from "../src/hud-skins/rhb-abe812.ts";
import makeUqe2300 from "../src/hud-skins/cp-uqe-2300.ts";
import { reading } from "../src/route/cab-view.ts";
import { CANVAS, layOut } from "../src/route/hud-layout.ts";
import { message, whileHidden } from "../src/route/hud-words.ts";
import make0350 from "../src/unit-models/cp-0350-cab.ts";
import make9630 from "../src/unit-models/cp-9630-cab.ts";
import make4000 from "../src/unit-models/cp-cpa-4000-cab.ts";
import make2600 from "../src/unit-models/cp-le-2600-cab.ts";
import make3400 from "../src/unit-models/cp-ume-3400-cab.ts";
import make3500 from "../src/unit-models/cp-uqe-3500-cab.ts";
import make3150 from "../src/unit-models/cp-ute-3150-cab.ts";
import { loadProfile, paintNothing } from "./helpers.ts";
import { STATES } from "./hud-states.ts";

import type { Rect } from "../src/route/hud-layout.ts";
import type { State } from "./hud-states.ts";

const SIZES = [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [1024, 576], [1000, 1200], [2400, 800]];
paintNothing();
const CARDS = Object.fromEntries(([["3500", "cp-uqe-3500", make3500], ["3150", "cp-ute-3150", make3150], ["2600", "cp-le-2600", make2600], ["4000", "cp-cpa-4000", make4000], ["3400", "cp-ume-3400", make3400], ["9630", "cp-9630", make9630], ["0350", "cp-0350", make0350]] as const).map(([name, id, make]) => [name, reading(make(loadProfile(id)).card!).place]));
const PANELS = { "2300": makeUqe2300(loadProfile("cp-uqe-2300")).panel!, "ABe 8/12": makeAbe812(loadProfile("rhb-abe812")).panel! };

/** What a state has on the screen, and what is in the picture besides. */
function on({ look, sheet, buttons, hidden }: State, [width, height]: number[], held: { panel?: Rect; paper?: Rect }): Map<string, Rect> {
  const paper = sheet === "timetable" ? held.paper ?? null : null, { picture, parts, rows } = layOut(width, height, { panel: held.panel ?? null, paper }), point = picture.w / CANVAS.w;
  const all = new Map<string, Rect>(rows.map((r, i) => [`row ${i + 1}`, { ...r, x: parts.column.x + r.x, y: parts.column.y + r.y }]));
  const put = (name: string, r: Rect | null | undefined) => { if (r) all.set(name, r); }, inCanvas = (r?: Rect | null) => r && { x: r.x * point, y: r.y * point, w: r.w * point, h: r.h * point };
  if (hidden ? whileHidden(look) : message(look)) put("message", parts.say);
  if (sheet || look.paused) put("sheet", parts.sheet);
  if (look.scored) put("score", parts.score);
  if (look.view.nextStop?.fine) put("guide", parts.guide);
  if (buttons || look.other || look.paused) put("buttons", parts.corner);
  put("instruments", inCanvas(held.panel)); put("card", inCanvas(paper));
  for (const [name, r] of all) assert.ok(r.w > 0 && r.h > 0 && r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= picture.w + 0.01 && r.y + r.h <= picture.h + 0.01, `${name} leaves the picture: ${JSON.stringify(r)}`);
  return all;
}

describe.each([["in the cab or outside", {}], ...Object.entries(CARDS).map(([unit, paper]) => [`over the card of the ${unit}`, { paper }] as const), ...Object.entries(PANELS).map(([unit, panel]) => [`with the instruments of the ${unit}`, { panel }] as const)] as [string, { panel?: Rect; paper?: Rect }][])("%s", (_, held) => {
  test.each(SIZES)("nothing lies over anything at %i x %i", (...size) => {
    for (const state of STATES) {
      const parts = [...on(state, size, held)];
      parts.forEach(([a, p], i) => parts.slice(i + 1).forEach(([b, q]) => {
        const wide = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x), high = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
        assert.ok(wide <= 0.01 || high <= 0.01, `${state.name}: ${a} and ${b} lie over each other, ${wide.toFixed(0)} x ${high.toFixed(0)} px`);
      }));
    }
  });
});

test("the rows keep their places in every state, and the line ahead stays free", () => {
  for (const [width, height] of SIZES.slice(0, 3)) {
    const { parts, picture } = layOut(width, height, { panel: null, paper: null }), column = parts.column;
    assert.ok(column.x > 0.78 * picture.w && column.y + column.h < 0.32 * picture.h);
    assert.ok(parts.say.y + parts.say.h < 0.12 * picture.h && parts.corner.y > 0.93 * picture.h);
  }
});

test("the smallest print, 18 units, is 12 px and more", () => {
  for (const [width, height] of SIZES) assert.ok(layOut(width, height, { panel: null, paper: null }).unit * 18 >= 12 - 1e-9);
});
