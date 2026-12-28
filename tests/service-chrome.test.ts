// The gameplay chrome — the in-cab HUD, the paper timetable card, the debrief.
//
// These modules are what the Player actually reads, and two of the three are
// PURE: `render()` takes a scorecard and returns markup, `draw()` takes a
// context and paints. So the markup and the paint CALLS can be asserted
// headlessly, even though how they LOOK cannot.
//
// This is deliberately not a substitute for the in-browser pass the HUD work
// still gets by hand (ADR-0009). What it does cover is the class of failure that
// a screenshot catches late and a diff never catches at all: a panel that stops
// being drawn, a label that stops reaching the canvas, a row that silently drops
// out of the card, an unescaped station name.

import { test } from "vitest";
import assert from "node:assert/strict";

import * as ServiceHud from "../src/route/service-hud.ts";
import * as TimetableCard from "../src/route/timetable-card.ts";
import * as ServiceResults from "../src/route/service-results.ts";
import { atSight, reason } from "../src/route/drive-traffic.ts";
import { formsOf, litOf } from "../src/route/signal-forms.ts";
import { mkRunner, cab, must } from "./helpers.ts";
import { openSignals } from "./sources.ts";

import type { Aspect } from "../src/engine/interlocking.ts";
import type { ServiceRunner, ServiceView } from "../src/engine/service-runner.ts";

// ── A canvas that records instead of painting ────────────────────────────
// Every property and method service-hud.ts touches, and nothing else: an
// unimplemented call throws rather than silently doing nothing, which is the
// point — a HUD that reaches for a method the real context has and this one
// does not is a HUD nobody has looked at.
function recordingCtx(width = 1920, height = 1080) {
  const texts: { text: string; x: number; y: number }[] = [];
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  const ctx = {
    canvas: { width, height },
    font: "", fillStyle: "", strokeStyle: "", lineWidth: 0,
    textAlign: "left", textBaseline: "alphabetic", globalAlpha: 1, shadowColor: "transparent", shadowBlur: 0,
    save() {}, restore() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, stroke() {},
    arc() {}, fill() {}, setLineDash() {}, roundRect() {},
    // A monospaced face is 0.6 of its size wide.
    measureText(text: string) { return { width: text.length * 0.6 * Number(/(\d+)px/.exec(this.font)?.[1]) }; },
    fillRect(x: number, y: number, w: number, h: number) { rects.push({ x, y, w, h }); },
    strokeRect() {},
    fillText(text: string, x: number, y: number) { texts.push({ text, x, y }); },
  };
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    texts,
    rects,
    said: (needle: string) => texts.some((t) => t.text.includes(needle)),
  };
}

// Drive far enough to have a confirm standing, without answering it.
function viewWithConfirmStanding(): { view: ServiceView; runner: ServiceRunner } {
  const runner = mkRunner();
  const c = cab(runner, { confirms: () => false });
  // The departure check is asked on the chime, 8 s out, with a 5 s window — so
  // stopping 2 s after it is asked leaves it standing and unanswered.
  c.standUntil((v) => v.confirm != null);
  c.stand({ seconds: 2 });
  return { view: runner.view(), runner };
}

// ── The in-cab confirm prompt (G3, story 28) ─────────────────────────────

test("the HUD draws the confirm prompt: what is being asked, and which key", () => {
  const { view } = viewWithConfirmStanding();
  const ask = must(view.confirm, "a confirm standing");
  const rec = recordingCtx();

  ServiceHud.draw(rec.ctx, view);

  assert.ok(rec.said(ask.label), `the prompt must name what it is asking (${ask.label})`);
  assert.ok(rec.said("CONFIRM"), "…and say that it is a confirm");
  // The key is on screen: PRODUCT.md's rule is that nothing is carried by colour
  // alone, and "press something" is not an instruction.
  assert.ok(rec.said("ENTER"), "…and which key answers it");
});

test("the HUD draws nothing about confirms when nothing is asking", () => {
  const runner = mkRunner();
  const view = runner.view();
  assert.equal(view.confirm, null, "the fixture opens with nothing asked yet");
  const rec = recordingCtx();

  ServiceHud.draw(rec.ctx, view);

  assert.ok(!rec.said("CONFIRM"), "chrome recedes: no prompt, no panel");
  assert.ok(!rec.said("ENTER"));
});

test("a device prompt says out loud that letting it lapse brakes the train", () => {
  const runner = mkRunner();
  const view = runner.view();
  // The runner builds this shape; assembling it here keeps the test about the
  // DRAWING, and a change to the view's shape fails to compile rather than
  // quietly painting the wrong thing.
  const withDevice: ServiceView = {
    ...view,
    confirm: { kind: "device", label: "EB装置", remainS: 3.2, windowS: 5, ebOnMiss: true },
  };
  const rec = recordingCtx();

  ServiceHud.draw(rec.ctx, withDevice);

  assert.ok(rec.said("EB装置"), "the real device, by the name its cab uses");
  assert.ok(rec.said("BRAKES") || rec.said("BRAKE"), "the consequence is in words, not just colour");
});

// ── Trains of the timetable ──────────────────────────────────────────────

test("a speed that nobody posted is shown as assumed and not scored, and only then", () => {
  const view = mkRunner({ limits: [{ fromKm: 0, toKm: 2, kmh: 30, source: "none", assumed: true }] }).view(), with30 = recordingCtx(), without = recordingCtx();
  ServiceHud.draw(with30.ctx, view, { bright: true });
  ServiceHud.draw(without.ctx, mkRunner().view());
  assert.ok(with30.said("30") && with30.said("ASSUMED") && with30.said("not scored"));
  assert.ok(!without.said("ASSUMED"));
});

test("the next lower limit is told in words and metres, and so is when to brake for it", () => {
  const view = mkRunner().view(), said = (over: Partial<ServiceView>) => { const { ctx, texts } = recordingCtx(); ServiceHud.draw(ctx, { ...view, ...over }); return texts.map((t) => t.text); };
  const a = { kmh: 45, assumed: false, distanceM: 1234, brake: null } as const;
  const [ahead, now, harder, assumed] = [a, { ...a, distanceM: 480, brake: "now" as const }, { ...a, brake: "harder" as const }, { ...a, assumed: true }].map((limitAhead) => said({ limitAhead }));
  for (const text of ["LIMIT AHEAD", "45", "1.23 km"]) assert.ok(ahead.includes(text), text);
  assert.ok(now.includes("BRAKE NOW") && now.includes("480 m") && harder.includes("BRAKE HARDER"));
  assert.ok(assumed.includes("assumed, not scored") && !ahead.includes("assumed, not scored"));
  assert.ok(!said({}).some((text) => /AHEAD|BRAKE/.test(text)), "and nothing where none is near");
});

test("the limit in force says how much further it holds, and when the system will brake", () => {
  const limit = must(mkRunner({ limits: [{ fromKm: 0, toKm: 2, kmh: 45, source: "toy" }] }).view().limit), view = mkRunner().view(), rec = recordingCtx(), over = recordingCtx();
  ServiceHud.draw(rec.ctx, { ...view, limit: { ...limit, tailM: 57 } });
  ServiceHud.draw(over.ctx, { ...view, limit: { ...limit, over: true, brakesInS: 2.4 } });
  assert.ok(rec.said("57 m more"));
  assert.ok(over.said("OVER") && over.said("brakes in 3 s"));
});

test("a long station name in the clock panel stops short of the time beside it", () => {
  const view = mkRunner().view(), rec = recordingCtx(), station = "Bifurcação de Lares e mais além";
  ServiceHud.draw(rec.ctx, { ...view, nextEvents: [{ station, kind: "arr", clock: "10:03:00", scheduledS: 0 }] });
  const row = must(rec.texts.find((t) => t.text.startsWith("arr ")), "its row"), clock = must(rec.texts.find((t) => t.text === "10:03:00"), "its time");
  assert.ok(row.text.endsWith("…") && row.x + row.text.length * 0.6 * 17 < clock.x - clock.text.length * 0.6 * 17);
});

test("what is assumed is on the card and in the debrief, which leads back to the board", () => {
  const card = mkRunner().scorecard(), notes = ["Assumed: the type of train."];
  assert.ok(TimetableCard.render(card, mkRunner().view(), notes).includes(notes[0]));
  const html = ServiceResults.render(card, { back: { href: "index.html#departures/94_2006", label: "Back to departures" }, notes, credits: ["© those who drew the map"] });
  for (const text of [notes[0], "Back to departures", "© those who drew the map"]) assert.ok(html.includes(text), text);
  assert.ok(ServiceResults.render(card).includes("Back to services"), "and a filmed Route's as it did");
});

// ── The paper timetable card (G3, story 30) ──────────────────────────────

test("the card lists every station of the run, with its booked times", () => {
  const runner = mkRunner();
  const html = TimetableCard.render(runner.scorecard(), runner.view());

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
  const before = TimetableCard.render(runner.scorecard(), runner.view());
  c.brakeToStand({ targetPos: 1000 });
  const after = TimetableCard.render(runner.scorecard(), runner.view());

  // A's departure has happened, so it is annotated in both.
  assert.ok(/class="[^"]*done/.test(before), "the departure just made is pencilled in");
  // B's arrival only exists in the later card.
  const doneRows = (html: string) => (html.match(/class="[^"]*done/g) || []).length;
  assert.ok(doneRows(after) > doneRows(before), "arriving at B adds a row to the worked ones");
});

test("the card marks where the Service has got to", () => {
  const runner = mkRunner();
  const html = TimetableCard.render(runner.scorecard(), runner.view());

  assert.ok(/class="[^"]*here/.test(html), "the row the Player is working must be marked");
});

test("station names are escaped where they land in the card's markup", () => {
  const runner = mkRunner({
    stations: [
      { name: 'A"><script>x</script>', km: 0, arr: null, dep: 100, stop: true },
      { name: "B & C", km: 1, arr: 300, dep: 340, stop: true },
      { name: "D", km: 2, arr: 600, dep: null, stop: true },
    ],
  });
  const html = TimetableCard.render(runner.scorecard(), runner.view());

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
const signal = (over: object = {}) => ({ id: 7, name: "S1", kind: "home" as const, assumed: false, order: false, block: "automatic" as const, cascais: false, standS: null, leftS: 0, aspect: "red" as const, distanceM: 420, stopM: 420, ...over });

test("the next signal is told in words, with its distance, and so is why the train waits", () => {
  const r = mkRunner(), said = (chrome: object) => { const { ctx, texts } = recordingCtx(); ServiceHud.draw(ctx as never, r.view(), chrome); return texts.map((t) => t.text); };
  const lines = said({ signal: signal(), wait: ["Red signal: IR 995 has the single line to Pinhão"] });
  for (const text of ["SIGNAL S1", "Red", "420 m", "Red signal: IR 995 has the single line to Pinhão"]) assert.ok(lines.includes(text), text);
  assert.ok(said({ signal: signal({ kind: "distant", aspect: "yellow" }) }).includes("DISTANT S1"));
  assert.ok(said({ signal: signal({ distanceM: -26 }) }).includes("26 m past"));
  const order = said({ signal: signal({ kind: "starting", order: true, aspect: "green" }) });
  assert.ok(order.includes("ORDER TO GO") && order.includes("Given"));
  assert.ok(!said({}).some((text) => /SIGNAL|ORDER/.test(text)), "a filmed Route has none");
  const board = said({ signal: signal({ block: "simplified", aspect: "sight" }) });
  assert.ok(board.includes("HOME BOARD S1") && board.includes("Go in at sight"));
  assert.ok(said({ signal: signal({ kind: "block", standS: 30 }) }).includes("P"), "the plate of one that can be passed at sight");
  assert.ok(!said({ signal: signal({ kind: "block", standS: 5, cascais: true }) }).includes("P"), "which has no letter on the Cascais line");
  assert.ok(said({ signal: signal(), wait: ["one", "two"] }).filter((text) => text === "one" || text === "two").length === 2);
});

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
