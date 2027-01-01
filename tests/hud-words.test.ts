// What the display while driving says in each state, row by row, and which one thing it says of all that could be said.

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { askFirst, bar, createScoreWatch, first, limitNote, limitRow, message, notchName, signalRow, slopeRow, stopRow, timeLeft, together, whileHidden } from "../src/route/hud-words.ts";
import { cab, mkRunner } from "./helpers.ts";
import { RUNNING, signal, STATES } from "./hud-states.ts";

import type { ServiceEvent, ServiceView } from "../src/engine/service-runner.ts";

const look = (name: string) => STATES.find((s) => s.name === name)!.look;
/** The rows as they are read: time left, stop, limit ahead, signal, what is known of the limit that holds; and the row that comes first. */
function rows(name: string): string[] {
  const { view, signal: g } = look(name), coming = [stopRow(view), limitRow(view), signalRow(g)], at = coming.indexOf(first(coming)!);
  return [timeLeft(view)?.text ?? "", ...coming.map((r) => [r.word, r.note, r.figure].filter(Boolean).join(", ")), limitNote(view.limit), ["stop", "limit", "signal"][at] ?? ""];
}
const said = (name: string) => { const m = message(look(name)); return m && `${m.tone}: ${m.text}`; };

describe("the rows", () => {
  test.each<[string, string[]]>([
    ["waiting to depart", ["in 0:42", "Campolide", "", "Red, 76 m", "assumed", "signal"]],
    ["running", ["in 2:14", "Sete Rios, 1.24 km", "", "Green, 820 m", "", "signal"]],
    ["limit ahead, braking is enough", ["in 2:14", "Sete Rios, 1.04 km", "640 m", "Green, 820 m", "", "limit"]],
    ["limit ahead, brake now", ["in 2:14", "Sete Rios, 1.04 km", "Brake, 420 m", "Green, 820 m", "", "limit"]],
    ["limit ahead, braking too weak", ["in 2:14", "Sete Rios, 640 m", "Brake harder, 114 m", "Green, 820 m", "", "limit"]],
    ["over the limit", ["in 2:14", "Sete Rios, 1.24 km", "", "Green, 820 m", "over", "signal"]],
    ["the tail is still in the limit", ["in 2:14", "Sete Rios, 1.24 km", "", "Green, 820 m", "122 m more", "signal"]],
    ["yellow signal ahead", ["in 2:14", "Sete Rios, 1.24 km", "", "Yellow, distant, 410 m", "", "signal"]],
    ["going on at sight", ["in 2:14", "Sete Rios, 610 m", "", "Red, past, 140 m", "at sight", "stop"]],
    ["a white board: go in at sight", ["in 2:14", "Sete Rios, 1.24 km", "", "Go in at sight, 260 m", "", "signal"]],
    ["the last orange of the Cascais line", ["in 2:14", "Sete Rios, 1.24 km", "", "Flashing orange, 1.53 km", "", "stop"]],
    ["the last metres", ["0:03 late", "Sete Rios, 4.3 m", "", "Yellow, 84 m", "", "stop"]],
    ["stopped too far", ["0:11 late", "Sete Rios, past 3.6 m", "", "Yellow, 76 m", "", "signal"]],
    ["late", ["1:12 late", "Sete Rios, 860 m", "", "Green, 820 m", "", "signal"]],
    ["everything is assumed", ["in 2:14", "Sete Rios, 1.24 km", "Brake, assumed, 760 m", "Double yellow, 1.53 km", "assumed", "limit"]],
    ["on a filmed route", ["in 2:14", "Sete Rios, 1.24 km", "", "", "", "stop"]],
  ])("%s", (name, expected) => { assert.deepEqual(rows(name), expected); });

  test("a person's order is told as one", () => {
    const g = signal("red", 12, { kind: "starting", order: true, block: "telephone" });
    assert.deepEqual([signalRow(g).word, signalRow({ ...g, aspect: "green" }).word], ["No order yet", "Order given"]);
  });
  test("late is a colour only where it costs points, and a word always", () => {
    const at = (clockS: number) => timeLeft({ ...RUNNING, clockS, nextEvents: [{ station: "", kind: "arr", clock: "", scheduledS: 10_000 }] });
    assert.deepEqual([at(9999.5), at(10_000), at(10_015), at(10_016)], [{ text: "in 0:01", late: false }, { text: "in 0:00", late: false }, { text: "0:15 late", late: false }, { text: "0:16 late", late: true }]);
    assert.equal(at(5_000)!.text, "in 1:23:20");
  });
  test("the slope has a figure where there is one", () => assert.deepEqual(["running", "climbing", "falling steeply", "on a filmed route"].map((name) => slopeRow(look(name).slope)), ["", "7 ‰", "25 ‰", ""]));
  test("a stop that was missed is told by more than its colour", () => assert.deepEqual([stopRow(look("stopped too far").view).tone, stopRow(look("in the band").view).tone], ["stop", ""]));
  test("each notch has its name", () => assert.deepEqual([4, 1, 0, -1, -4, -5].map(notchName), ["P4", "P1", "N", "B1", "B4", "EB"]));
  test("a bar grows with the distance, fastest where that is short", () => {
    const [a, b, c, d] = [0, 500, 1000, 9000].map(bar);
    assert.ok(a === 0 && b - a > c - b && c < d && d === 1);
  });
});

describe("the message", () => {
  test.each<[string, string | null]>([
    ["waiting to depart", "info: Doors open, departure at 11:01:30"],
    ["doors closed", "info: Doors closed, departure at 11:01:30"],
    ["you may depart", "go: Doors closed: depart"],
    ["kept at the platform by a red signal", "info: Red signal: IR 995 has the single line to Pinhão"],
    ["waiting for a person's order", "info: Wait for the order to go"],
    ["running", null],
    ["over the limit", "stop: Over the limit: brakes in 5 s"],
    ["train protection has nothing to say", "stop: Over the limit"],
    ["train protection warns", "stop: Over the limit: Convel brakes at 100 km/h"],
    ["train protection brakes", "stop: Convel brakes: down to 90 km/h"],
    ["train protection lets the brake go", "act: Convel: take the brake back"],
    ["red signal ahead", "info: Red signal: U 16416 is on the track ahead. Stand 30 s before it, then go on at sight"],
    ["free to pass a red signal", "go: Go on at sight: 30 km/h at most"],
    ["asked to confirm", "act: Stop position — Sete Rios"],
    ["the vigilance device asks", "stop: Homem-morto: answer, or it brakes"],
    ["emergency brake", "stop: Emergency brake: released in 9 s"],
    ["a film is coming", "info: Finding the place in the film…"],
    ["restart?", "act: Restart the service? Any other key: no"],
    ["end the drive?", "act: End the drive? Any other key: no"],
  ])("%s", (name, expected) => assert.equal(said(name), expected));

  test("the key that answers is named, and how long there is left", () => {
    const m = message(look("asked to confirm"))!;
    assert.equal(m.key, "Enter");
    assert.ok(Math.abs(m.left! - 0.82) < 1e-9);
    assert.deepEqual(["train protection lets the brake go", "restart?", "end the drive?"].map((name) => message(look(name))!.key), ["Enter", "R", "Esc"]);
  });
  test("of all there is to say the brake comes first, then what asks, then what went wrong", () => {
    const all = { ...look("the vigilance device asks"), wait: ["Red signal"], news: [{ text: "went wrong", bad: true, until: Infinity }, { text: "by the way", bad: false, until: Infinity }] }, { view } = all;
    const eb = message({ ...all, view: { ...view, ebLock: { active: true, remainS: 3 } } })!, plain = { ...view, confirm: null };
    assert.match(eb.text, /^Emergency brake/);
    assert.match(message(all)!.text, /^Homem-morto/);
    assert.match(message({ ...all, view: { ...view, ...look("train protection lets the brake go").view, confirm: view.confirm } })!.text, /^Homem-morto/, "which is what Enter answers then");
    assert.equal(message({ ...all, view: plain })!.text, "went wrong");
    assert.equal(message({ ...all, view: plain, news: all.news.slice(1) })!.text, "Red signal");
    assert.equal(message({ ...all, view: plain, news: all.news.slice(1), wait: [] })!.text, "by the way");
    assert.equal(message({ ...all, view: plain, wait: [], news: [{ text: "over", bad: true, until: -1 }] }), null);
  });
});

describe("while the display is hidden", () => {
  const still = (name: string, view: Partial<ServiceView> = {}) => { const l = look(name), m = whileHidden({ ...l, view: { ...l.view, ...view } }); return m && `${m.tone}: ${m.text}`; };
  const red = (distanceM: number, brake: "now" | "harder" | null): Partial<ServiceView> => ({ stopAhead: { kmh: 0, distanceM, brake, assumed: false } });

  test("nothing is said that can wait", () => {
    for (const name of ["waiting to depart", "you may depart", "running", "red signal ahead", "free to pass a red signal", "going on at sight", "limit ahead, brake now", "a film can be had", "everything is assumed", "late"]) assert.equal(still(name), null, name);
  });
  test("what asks, what brakes the train and what went wrong is said in the same words", () => {
    for (const name of ["asked to confirm", "the vigilance device asks", "over the limit", "train protection warns", "train protection brakes", "train protection lets the brake go", "emergency brake", "restart?", "end the drive?"]) assert.deepEqual(whileHidden(look(name)), message(look(name)), name);
    assert.equal(whileHidden({ ...look("running"), news: [{ text: "No 3D model of this train yet", bad: true, until: Infinity }] })!.tone, "bad");
  });
  test("a red signal is told of once braking has to begin", () => {
    assert.equal(still("running", red(884, null)), null);
    assert.equal(still("running", red(884, "now")), "act: Red signal in 880 m: brake");
    assert.equal(still("running", red(412, "harder")), "stop: Red signal in 410 m: brake harder");
    assert.equal(still("red signal ahead", red(180, "now")), "act: Red signal in 180 m: brake", "and before why it is red");
  });
  test("a lower limit is told of when it is nearly too late for it", () => {
    assert.equal(still("limit ahead, braking too weak"), "stop: 30 km/h in 110 m: brake harder");
    assert.equal(still("limit ahead, braking too weak", red(640, "now")), "stop: 30 km/h in 110 m: brake harder", "the nearer comes first");
  });
});

describe("what loses the drive", () => {
  test("its question comes before all else, and what it hid is back after it", () => {
    for (const name of ["emergency brake", "the vigilance device asks", "asked to confirm", "over the limit", "train protection brakes", "train protection lets the brake go", "all at once"]) {
      for (const say of [message, whileHidden]) assert.equal(say({ ...look(name), asks: "leave" })!.key, "Esc", name);
      assert.notEqual(message(look(name))!.key, "Esc", name);
    }
  });
  test("is done at the second press, and only once the question has been seen", () => {
    const first = askFirst(null, "leave");
    assert.deepEqual(first, { what: "leave", seen: false });
    assert.deepEqual(askFirst({ what: "leave", seen: false }, "leave"), first, "pressed again before the display is there");
    assert.equal(askFirst({ what: "leave", seen: true }, "leave"), "yes");
  });
  test("of two questions the later stands, and has to be seen itself", () => {
    assert.deepEqual(askFirst({ what: "restart", seen: true }, "leave"), { what: "leave", seen: false });
    assert.deepEqual(askFirst({ what: "leave", seen: true }, "restart"), { what: "restart", seen: false });
  });
});

describe("the score", () => {
  const view = (score: number, more: Partial<ServiceView> = {}): ServiceView => ({ ...RUNNING, score, ...more }), event = (e: object) => ({ clock: "", clockS: 0, ...e }) as ServiceEvent;

  test("is told when it changes, with the reason", () => {
    const watch = createScoreWatch();
    assert.equal(watch(view(100), []), null);
    assert.deepEqual(watch(view(75), [event({ type: "penalty", reason: "signal-at-danger", points: 100 }), event({ type: "signal-passed", name: "S1", kmh: 40 })]), { why: ["Passed signal S1 at danger: put back before it"], from: 100, to: 75 });
    assert.equal(watch(view(75.2), [event({ type: "departure", station: "B", deltaS: 3 })]), null, "not when nobody could see it");
    assert.deepEqual(watch(view(73.9, { overspeed: { active: true, points: 4, sustainedS: 1 } }), [])!.why, ["Over the limit"]);
    assert.deepEqual(watch(view(72), [])!.why, ["Rough handling"]);
    assert.deepEqual(watch(view(71.4), [event({ type: "penalty", reason: "system-brake", points: 50 }), event({ type: "system-brake", cause: "Convel" })])!.why, ["Convel braked"]);
    assert.deepEqual(watch(view(70), [event({ type: "departure", station: "B", deltaS: 40, keptS: 12 })])!.why, ["Departed 40 s late, 12 s of it kept by a signal"]);
  });
  test("what costs nothing is on time, and a second more is late", () => {
    const left = (deltaS: number, keptS = 0) => createScoreWatch()(view(98), [event({ type: "departure", station: "B", deltaS, keptS })])!.why;
    for (const s of [0, 1, 15]) assert.deepEqual(left(s), ["Departed on time"]);
    assert.deepEqual(left(12, 9), ["Departed on time"]);
    assert.deepEqual(left(16), ["Departed 16 s late"]);
  });
  test("how well it stopped is told even where the score stays", () => {
    const stopped = (errorM: number, score: number | null, more: object[] = []) => createScoreWatch()(view(100), [event({ type: "stop", station: "B", errorM, score }), ...more.map(event)])!.why;
    assert.deepEqual(stopped(-0.34, 100), ["Stopped 34 cm short: 100 points"]);
    assert.deepEqual(stopped(1.2, 90, [{ type: "arrival", station: "B", deltaS: 9 }]), ["Stopped 120 cm past: 90 points"]);
    assert.deepEqual(stopped(0, null, [{ type: "arrival", station: "B", deltaS: -44 }]), ["Stopped on the mark", "Arrived 44 s early"]);
  });
  test("two changes at once are told as one", () => {
    const a = { why: ["Over the limit"], from: 97, to: 96 };
    assert.deepEqual(together(a, { ...a, from: 96, to: 95 }), { why: ["Over the limit"], from: 97, to: 95 });
    assert.deepEqual(together(null, a), a);
    assert.deepEqual(together(a, { why: ["Emergency brake"], from: 96, to: 46 }), { why: ["Emergency brake", "Over the limit"], from: 97, to: 46 });
  });
  test("a whole run is told: every change of the score has a reason", () => {
    const runner = mkRunner(), c = cab(runner, { confirms: () => false }), watch = createScoreWatch();
    const { events } = c.standUntil((v) => v.departWindowOpen), did = watch(runner.view(), events)!;
    assert.deepEqual(did.why, ["Departure check: not answered"]);
    assert.ok(did.to < did.from);
  });
});
