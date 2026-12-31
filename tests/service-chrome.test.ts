// What the Player reads besides the display while driving (hud-words.test.ts): the timetable card, the debrief, and what is
// said of signals. All of it is markup or text, so it can be asserted without a browser.

import { test } from "vitest";
import assert from "node:assert/strict";

import * as ServiceResults from "../src/route/service-results.ts";
import { cardOf, render } from "../src/route/timetable-card.ts";
import { atSight, reason } from "../src/route/drive-traffic.ts";
import { formsOf, litOf } from "../src/route/signal-forms.ts";
import { mkRunner, cab } from "./helpers.ts";
import { filesOf, openSignals } from "./sources.ts";

import type { Aspect } from "../src/engine/interlocking.ts";
import type { ServiceRunner } from "../src/engine/service-runner.ts";

const onScreen = (runner: ServiceRunner) => render(cardOf(runner.scorecard(), runner.view()));

test("what is assumed is in the debrief, which leads back to where one came from", () => {
  const card = mkRunner().scorecard(), notes = ["Assumed: the type of train."];
  const html = ServiceResults.render(card, { back: { href: "index.html#drive/94_2006", label: "Back to Drive" }, notes, credits: ["© those who drew the map"] });
  for (const text of [notes[0], "Back to Drive", "© those who drew the map"]) assert.ok(html.includes(text), text);
  assert.ok(ServiceResults.render(card).includes("Back to the menu"), "or to the menu");
});

// ── The paper timetable card (G3, story 30) ──────────────────────────────

test("the card lists every station of the run, with its booked times", () => {
  const runner = mkRunner();
  const html = onScreen(runner);

  for (const name of ["A", "B", "C"]) {
    assert.ok(html.includes(`>${name}</th>`), `station ${name} must be on the card`);
  }
  assert.ok(html.includes("10:00"), "A's booked departure");
  assert.ok(html.includes("10:03"), "B's booked arrival");
  assert.ok(html.includes("10:08"), "C's booked arrival");
  // A card shows times. The score lives on the HUD and in the debrief.
  assert.ok(!/grade|score/i.test(html), "no score anywhere on a timetable card");
});

test("the card pencils in actual times only where the run has reached", () => {
  const runner = mkRunner();
  const c = cab(runner);
  c.departOnTime();
  const before = onScreen(runner);
  c.brakeToStand({ targetPos: 1000 });
  const after = onScreen(runner);

  const written = (html: string) => html.match(/<td class="actual">\d\d:\d\d</g)?.length ?? 0;
  assert.equal(written(before), 1, "the departure just made");
  assert.equal(written(after), 2, "and the arrival at B");
});

test("the card marks where the Service has got to", () => {
  const runner = mkRunner();
  const html = onScreen(runner);

  assert.match(html, /<tr class="here" aria-current="step"><th scope="row">A</);
});

test("station names are escaped where they land in the card's markup", () => {
  const runner = mkRunner({
    stations: [
      { name: 'A"><script>x</script>', km: 0, arr: null, dep: 100, stop: true },
      { name: "B & C", km: 1, arr: 300, dep: 340, stop: true },
      { name: "D", km: 2, arr: 600, dep: null, stop: true },
    ],
  });
  const html = onScreen(runner);

  assert.ok(!html.includes("<script>"), "content must not be able to open a tag");
  assert.ok(html.includes("B &amp; C"), "…and an ampersand survives as an ampersand");
});

// ── The debrief still renders what G3 added to it ────────────────────────

test("a missed confirm reaches the debrief as a named penalty", () => {
  const runner = mkRunner();
  const c = cab(runner, { confirms: () => false });
  c.standUntil((v) => v.departWindowOpen);          // the departure check lapses
  const html = ServiceResults.render(runner.scorecard());

  assert.ok(html.includes("Missed confirmation"), "the debrief names it in words");
  assert.ok(html.includes("−10"), "…with what it cost");
});

// ── Signals ──────────────────────────────────────────────────────────────
test("what may be done at a signal at danger is told step by step", () => {
  const speed = (fromM: number, kmh = 30) => [{ fromM, toM: 900, leftM: 800, kmh, why: "sight" as const }], red = { aspect: "red" as const, standS: 30, leftS: 30 };
  assert.equal(atSight({ ...red, standS: null }, []), null, "a station's is not passed");
  assert.equal(atSight(red, []), "Stand 30 s before it, then go on at sight");
  assert.equal(atSight({ ...red, leftS: 11.2 }, []), "Stand 12 s more, then go on at sight");
  assert.equal(atSight({ ...red, leftS: 0 }, speed(12)), "Go on at sight: 30 km/h at most");
  assert.equal(atSight({ ...red, standS: 5, leftS: 0 }, speed(12, 40)), "Go on at sight: 40 km/h at most");
  assert.equal(atSight({ ...red, aspect: "green" }, speed(-10)), "At sight: 30 km/h at most, able to stop within what you see");
  assert.equal(atSight({ ...red, roomM: 240 }, speed(-10)), "At sight: the next train is 240 m ahead. Stop 30 m short of it");
  assert.equal(atSight({ ...red, aspect: "green" }, []), null);
});

test("each kind of line has its own signals, and its own lamps lit", () => {
  const plan = { ...openSignals() }, form = (kind: string, block: string, protection?: string, name?: string) => {
    const system = plan.systems.findIndex((s) => s.block === block && s.protection === protection), id = plan.signals.findIndex((g) => g.kind === kind && g.system === system && (!name || g.name === name));
    return formsOf(plan)(id);
  };
  // RGS II, 11.1.1, 11.1.2, 17.2, 18 and 21.1.1; 20.1.5, 22.1.4 and 44; Annex 1, 2.1.
  assert.deepEqual(form("home", "automatic", "convel"), { head: { lenses: ["yellow", "green", "red", "yellow"], round: false }, board: null, bandM: 0.75, shunts: true, plate: null });
  assert.equal(form("block", "automatic", "convel")!.plate, "P");
  assert.deepEqual(form("distant", "automatic-distants", "convel"), { head: { lenses: ["green", "red", "yellow"], round: false }, board: null, bandM: 0.3, shunts: false, plate: null });
  for (const [block, protection] of [["interposed", "convel"], ["telephone", undefined]]) assert.deepEqual(form("distant", block!, protection)!.head, { lenses: ["green", "yellow"], round: true });
  assert.equal(form("starting", "telephone"), null, "the order is a person's");
  assert.deepEqual([form("home", "simplified")!.board, form("starting", "simplified")!.board], ["chevron", "order"]);
  const cascais = form("block", "automatic", "brake")!;
  assert.deepEqual([cascais.head!.lenses.length, cascais.plate], [3, "blue"]);

  const lit = (aspect: Aspect, more: { cascais?: boolean; passable?: boolean }, nowMs: number) => litOf(more.cascais ? cascais.head! : form("home", "automatic", "convel")!.head!, aspect, { cascais: false, passable: false, ...more }, nowMs);
  assert.deepEqual([lit("double-yellow", {}, 0), lit("double-yellow", {}, 500)], [[0, 3], [0, 3]]);
  assert.deepEqual([lit("double-yellow", { cascais: true }, 0), lit("double-yellow", { cascais: true }, 500), lit("yellow", { cascais: true }, 500)], [[2], [], [2]]);
  assert.deepEqual([lit("red", { cascais: true, passable: true }, 500), lit("red", { cascais: true }, 500), lit("red", { passable: true }, 500)], [[], [1], [2]]);
});

test("Japan's signals have green on top, a square board for a distant, and yellow at the most for a track that ends", () => {
  const plan = openSignals(filesOf("japan")), form = formsOf(plan), at = (kind: string, bay?: true) => form(plan.signals.findIndex((g) => g.kind === kind && g.bay === bay))!;
  const lit = (kind: string, aspect: Aspect, bay?: true) => { const { head } = at(kind, bay); return litOf(head!, aspect, { cascais: false, passable: false }, 0).map((i) => `${i} ${head!.lenses[i]}`); };
  assert.deepEqual([at("home").head, at("starting").head!.lenses, at("home", true).head!.lenses, at("distant").head], [{ lenses: ["green", "yellow", "red"], round: false, japan: "main" }, ["green", "red"], ["yellow", "red"], { lenses: ["yellow", null, "yellow", "green"], round: false, japan: "distant" }]);
  assert.deepEqual([lit("home", "green"), lit("home", "yellow"), lit("starting", "red"), lit("home", "yellow", true), lit("home", "red", true)], [["0 green"], ["1 yellow"], ["1 red"], ["0 yellow"], ["1 red"]]);
  assert.deepEqual([lit("distant", "green"), lit("distant", "yellow"), lit("distant", "yellow-green")], [["3 green"], ["2 yellow"], ["0 yellow", "3 green"]]);
  assert.ok(plan.signals.every((_, id) => { const f = form(id)!; return !f.board && !f.plate && !f.bandM && !f.shunts; }), "a board of Portugal's");
});

test("the reason at a signal names the train and what it does there", () => {
  const train = { category: "IR", number: 995 } as never, red = { order: false };
  assert.equal(reason({ train, first: false, how: "single", standsAt: null, to: "Pinhão" }, red), "Red signal: IR 995 has the single line to Pinhão");
  assert.equal(reason({ train, first: true, how: "single", standsAt: null, to: "Pinhão" }, red), "Red signal: IR 995 comes first over the single line to Pinhão");
  assert.equal(reason({ train, first: false, how: "ahead", standsAt: "Tua", to: "Pinhão" }, red), "Red signal: IR 995 stands at Tua");
  assert.equal(reason({ train, first: false, how: "across", standsAt: null, to: "Pinhão" }, { order: true }), "No order to go: IR 995 is crossing ahead");
  assert.equal(reason({ train: null, first: false, how: "across", standsAt: null, to: "Pinhão" }, red), "Red signal: the way ahead is not set yet");
});

test("the debrief tells of signals where the line has them", () => {
  const card = mkRunner().scorecard();
  assert.ok(!ServiceResults.render(card).includes("Passed at danger"));
  const html = ServiceResults.render({ ...card, signals: { passed: 1, heldS: 294 } });
  assert.match(html, /Passed at danger<\/span><b>1</);
  assert.match(html, /4 min 54 s/);
});
