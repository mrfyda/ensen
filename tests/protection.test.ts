// Train protection, where the train and the line both have it: when it warns, when it brakes, and how the Driver gets the brake back.

import fs from "node:fs";

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { CONVEL } from "../src/engine/convel.ts";
import { reckon } from "../src/engine/losses.ts";
import { protectedAlong, protectionOn } from "../src/engine/protection.ts";
import { createServiceRunner } from "../src/engine/service-runner.ts";
import { step } from "../src/engine/train-physics.ts";
import { heard, linesOf, tellLoss } from "../src/route/debrief-words.ts";
import { createScoreWatch, message, protectionNote } from "../src/route/hud-words.ts";
import { loadProfile, must } from "./helpers.ts";

import type { Limit, Procedure, ServiceEvent, ServiceRunnerOpts, ServiceView } from "../src/engine/service-runner.ts";
import type { NetworkSignals } from "../schemas/types.js";

const { physics } = loadProfile("cp-ute-2240"), EVERYWHERE = { ...CONVEL, at: () => true };
type Dip = [fromKm: number, toKm: number, kmh: number, assumed?: boolean];

/** A 2240 on a level line, 20 km to its next stop, on the move from the first tick. */
function onTheLine(limits: Dip[], more: Partial<ServiceRunnerOpts> = { protection: EVERYWHERE }) {
  const runner = createServiceRunner({
    stations: [{ name: "A", km: 0, arr: null, dep: 0, stop: true }, { name: "B", km: 20, arr: 1000, dep: null, stop: true }],
    totalM: 20_500, posAtSourceT: (t) => t * 20, anchor: { wallClock: "10:00:00", sourceT: 0 }, physics,
    limits: limits.map(([fromKm, toKm, kmh, assumed]): Limit => ({ fromKm, toKm, kmh, source: "toy line", ...(assumed ? { assumed } : {}) })), ...more,
  });
  const events: ServiceEvent[] = [];
  let at = { pos: 0, vel: 0 }, notch = 0, automatic: ReadonlySet<Procedure> | undefined;
  function tick(confirm: boolean) {
    const out = runner.tick({ dt: 0.05, ...at, notch, confirm, automatic });
    events.push(...out.events);
    if (out.commands.some((c) => c.cmd === "coast")) notch = 0;
    const { held } = runner.view();
    if (held !== null) notch = Math.min(notch, held);
  }
  const ride = {
    events, view: runner.view, card: runner.scorecard,
    kmh: () => at.vel * 3.6,
    notch: () => notch,
    braked: () => events.filter((e) => e.type === "system-brake" || (e.type === "eb" && e.reason === "system")).map((e) => e.cause),
    /** At one speed, whatever the handle says. */
    hold(kmh: number, seconds: number) {
      at.vel = kmh / 3.6;
      for (let t = 0; t < seconds - 1e-9; t += 0.05) { at.pos += at.vel * 0.05; tick(false); }
      return ride;
    },
    /** As the handle has it, until something holds. */
    run(handle: number, until: (v: ServiceView, kmh: number) => boolean) {
      if (runner.view().held === null) notch = handle;
      for (let n = 0; n < 20_000 && !until(runner.view(), ride.kmh()); n++) { at = step(physics, at, { dt: 0.05, notch, gradient: 0, totalM: 20_500 }); tick(false); }
      assert.ok(until(runner.view(), ride.kmh()), "it never came to that");
      return ride;
    },
    enter() { tick(true); return ride; },
    automatic(...all: Procedure[]) { automatic = new Set(all); return ride; },
  };
  return ride;
}
const shown = ({ view }: ReturnType<typeof onTheLine>) => { const p = must(view().protection, "what the protection does"); return [p.name, p.brakesAtKmh, p.brake]; };

describe("on a line that has the train's own system", () => {
  test("up to 5 km/h over it does nothing, for as long as that lasts", () => {
    const ride = onTheLine([[0, 20, 100]]).hold(105, 60);
    assert.deepEqual(shown(ride), ["Convel", null, null]);
    assert.deepEqual(ride.braked(), []);
    assert.equal(must(ride.view().limit).brakesInS, null, "no seconds to count");
  });

  test("above that it warns, and never brakes below 10 over", () => {
    const ride = onTheLine([[0, 20, 100]]).hold(107, 60);
    assert.deepEqual(shown(ride), ["Convel", 110, null]);
    assert.deepEqual([ride.braked(), ride.view().held], [[], null]);
    assert.ok(Math.abs(ride.view().overspeed.points - 60) < 0.2, "the time over the limit costs what it always did");
  });

  test("at 10 over it puts the full service brake in, which is no emergency brake", () => {
    const ride = onTheLine([[0, 20, 100]]).hold(109.9, 10);
    assert.deepEqual(ride.braked(), []);
    ride.hold(110, 0.05);
    assert.deepEqual([ride.braked(), shown(ride), ride.notch()], [["Convel"], ["Convel", 110, "held"], -4]);
    assert.equal(ride.view().ebLock.active, false);
    assert.deepEqual(ride.card().penalties.filter((p) => p.reason !== "overspeed" && p.reason !== "early-departure"), [{ reason: "system-brake", points: 25, count: 1 }], "half of what the emergency brake costs");
  });

  test("it brakes down to the limit, and then the Driver takes the brake back", () => {
    const ride = onTheLine([[0, 20, 100]]).hold(112, 0.05).run(4, (_, kmh) => kmh < 103);
    assert.equal(must(ride.view().protection).brake, "held");
    ride.enter();
    assert.equal(ride.view().held, -4, "not before the speed is right");
    ride.run(4, (v) => v.protection?.brake === "free");
    assert.ok(ride.kmh() <= 100 && ride.kmh() > 99.5, `free at ${ride.kmh().toFixed(1)} km/h`);
    ride.run(4, (_, kmh) => kmh < 90);
    assert.equal(ride.view().held, -4, "it stays in until it is taken back");
    ride.enter();
    assert.deepEqual([shown(ride), ride.view().held], [["Convel", null, null], null]);
    ride.run(4, (_, kmh) => kmh > 99);
    assert.equal(ride.braked().length, 1);
  });

  test("a train whose Driver does not answer comes to a stand, and can still be taken back there", () => {
    const ride = onTheLine([[0, 20, 60]]).hold(72, 0.05).run(4, (_, kmh) => kmh === 0);
    assert.deepEqual(shown(ride), ["Convel", null, "free"]);
    assert.equal(ride.enter().view().held, null);
  });

  test("Enter answers what is asked on the screen first", () => {
    const ride = onTheLine([[0, 20, 60]], { protection: EVERYWHERE, safety: { device: "Homem-morto", cadenceS: 3, alertS: 2.5, armAboveKmh: 20, source: "toy" } });
    ride.hold(72, 0.05).run(4, (v) => v.protection?.brake === "free" && v.confirm !== null).enter();
    assert.deepEqual([ride.view().confirm, ride.view().held], [null, -4]);
    assert.equal(ride.enter().view().held, null);
  });

  test("it brakes at a lower limit also where the train is slowing down already", () => {
    const ride = onTheLine([[0, 1, 100], [1, 20, 60]]).hold(85, 42).run(-1, (v) => must(v.limit).kmh === 60);
    assert.deepEqual(ride.braked(), ["Convel"]);
  });

  test("the brake holds again where a lower limit begins before it was taken back", () => {
    const ride = onTheLine([[0, 1, 100], [1, 20, 60]]).hold(85, 42).hold(112, 0.05).hold(95, 0.05);
    assert.equal(must(ride.view().protection).brake, "free");
    ride.hold(95, 1);
    assert.deepEqual([must(ride.view().limit).kmh, must(ride.view().protection).brake], [60, "held"]);
  });

  test("the emergency brake stays the Player's, and while it is in nothing else brakes", () => {
    const ride = onTheLine([[0, 20, 100]]).hold(105, 1).run(-5, (v) => v.ebLock.active);
    assert.deepEqual([ride.view().held, ride.hold(112, 1).braked()], [-5, []]);
  });
});

describe("where it is automatic", () => {
  const cost = (ride: ReturnType<typeof onTheLine>) => ride.card().penalties.filter((p) => p.reason === "system-brake");

  test("the brake comes off by itself at the limit, and the handle coasts", () => {
    const ride = onTheLine([[0, 20, 100]]).automatic("protection").hold(112, 0.05);
    assert.deepEqual([shown(ride), ride.notch()], [["Convel", 110, "held"], -4]);
    ride.run(4, (v) => v.held === null);
    assert.ok(ride.kmh() <= 100 && ride.kmh() > 99.5, `off at ${ride.kmh().toFixed(1)} km/h`);
    assert.deepEqual([shown(ride), ride.notch()], [["Convel", null, null], 0]);
  });

  test("it costs what it costs by hand", () => {
    const byHand = onTheLine([[0, 20, 100]]).hold(112, 0.05).run(4, (v) => v.protection?.brake === "free").enter(), byItself = onTheLine([[0, 20, 100]]).automatic("protection").hold(112, 0.05).run(4, (v) => v.held === null);
    assert.deepEqual(cost(byItself), [{ reason: "system-brake", points: 25, count: 1 }]);
    assert.deepEqual(cost(byItself), cost(byHand));
    assert.deepEqual(byItself.view().overspeed.points, byHand.view().overspeed.points);
  });

  test("a brake that waits to be taken back comes off as soon as it is made automatic", () => {
    const ride = onTheLine([[0, 20, 100]]).hold(112, 0.05).run(4, (v) => v.protection?.brake === "free").automatic("protection").hold(99, 0.05);
    assert.deepEqual([ride.view().held, ride.notch()], [null, 0]);
  });

  test("automatic vigilance leaves that brake to the Driver", () => {
    const ride = onTheLine([[0, 20, 100]]).automatic("vigilance").hold(112, 0.05).run(4, (v) => v.protection?.brake === "free").hold(99, 5);
    assert.equal(ride.view().held, -4);
  });
});

describe("everywhere else the game's own rule stays", () => {
  const OWN = ["sustained"];
  test("a train without one, and a line without one", () => {
    assert.deepEqual(onTheLine([[0, 20, 100]], {}).hold(107, 6).braked(), OWN);
    const there = onTheLine([[0, 20, 100]], { protection: { ...CONVEL, at: () => false } }).hold(107, 6);
    assert.deepEqual([there.braked(), there.view().protection], [OWN, null]);
    assert.deepEqual(onTheLine([[0, 20, 100]], {}).hold(121, 0.05).braked(), ["gross"]);
  });

  test("a limit that is only assumed is not enforced, by nobody", () => {
    const ride = onTheLine([[0, 20, 30, true]]).hold(90, 60);
    assert.deepEqual([ride.braked(), must(ride.view().protection).brakesAtKmh], [[], null]);
  });

  test("where the line's system ends its brake can be taken back at any speed", () => {
    const ride = onTheLine([[0, 20, 100]], { protection: { ...CONVEL, at: (posM) => posM < 1000 } }).hold(112, 0.05);
    assert.deepEqual(shown(ride), ["Convel", 110, "held"]);
    ride.hold(112, 33);
    assert.deepEqual(shown(ride), ["Convel", null, "free"]);
    assert.equal(ride.enter().view().protection, null);
  });
});

describe("another system", () => {
  const OTHER = { name: "Made-up", warnsOverKmh: 2, brakesOverKmh: 6, at: () => true };

  test("goes by its own figures, and is called by its name wherever the Player reads of it", () => {
    const ride = onTheLine([[0, 20, 100]], { protection: OTHER, rules: { penEarlyDeparture: 0 } }), watch = createScoreWatch(), told: string[] = [];
    const reads = () => told.push(message({ view: ride.view(), signal: null, slope: null, wait: [], news: [], scored: null, kmh: ride.kmh(), notch: ride.notch(), nowMs: 0, paused: false, restart: false, other: null })!.text);
    ride.hold(103, 1); reads();
    watch(ride.view(), []);
    ride.hold(106, 0.05); reads();
    told.push(watch(ride.view(), ride.events.slice(-2))!.why[0]);
    ride.run(4, (v) => v.protection?.brake === "free"); reads();
    const card = ride.card(), it = reckon(card), loss = must(it.losses.find((l) => l.fault?.reason === "system-brake"), "what it cost");
    told.push(tellLoss(loss, card, 1).what, heard(linesOf(card, it)[1]), protectionNote(OTHER));
    told.push(tellLoss({ cause: "way", station: 1, points: 1, of: {}, s: 60 }, card, 1).why);
    assert.deepEqual(told.slice(0, 5), ["Over the limit: Made-up brakes at 106 km/h", "Made-up brakes: down to 100 km/h", "Made-up braked", "Made-up: take the brake back", "Made-up braked, 20.0 km before B"]);
    assert.match(told[5], /braked by Made-up/);
    assert.match(told[6], /^This train has Made-up\. .* above 2 km\/h over the limit and brakes at 6 over/);
    assert.equal(told[7], "Made-up braked on the way.");
  });

  test("the name of the one there is stands in one place", () => {
    const src = new URL("../src/", import.meta.url), bare = (file: string) => fs.readFileSync(new URL(file, src), "utf8").replace(/\/\*[^]*?\*\/|(^|\s)\/\/.*$/gm, "");
    const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && !f.startsWith("unit-models"));
    assert.deepEqual(files.filter((f) => /\bConvel\b/.test(bare(f))), ["engine/convel.ts"]);
  });
});

describe("who has one", () => {
  const signal = (section: number, at: number, system: number) => ({ section, at, facing: 1 as const, kind: "block" as const, system });
  const plan: NetworkSignals = {
    source: { map: "made up", asOf: "today", tool: "none", systems: "made up" }, systems: [{ block: "automatic", protection: "convel" }, { block: "telephone" }, { block: "automatic", protection: "brake" }],
    sections: [], switches: [], loops: [], signals: [signal(7, 900, 0), signal(8, 400, 1), signal(9, 100, 2), signal(5, 10, 0)],
  };
  const run = { sections: [{ id: 7, fromM: 0, toM: 1000 }, { id: -8, fromM: 1000, toM: 2000 }, { id: 9, fromM: 2000, toM: 3000 }] };

  test("a place has the system of the next signal there, or of the last of all", () => {
    assert.deepEqual([100, 950, 1700, 2900].map(protectedAlong(run, plan, "convel")), [true, false, false, false]);
    assert.deepEqual([100, 950, 1700, 2900].map(protectedAlong(run, plan, "brake")), [false, false, true, true]);
  });

  test("the train and the line together", () => {
    const own = must(protectionOn({ protection: { system: "convel", source: "made up" } }, run, plan), "what the train has");
    assert.deepEqual([own.name, own.at(100), own.at(950), own.at(2900)], ["Convel", true, false, false]);
    assert.equal(protectionOn({}, run, plan), undefined);
  });

  test("the trains of which a source says so", () => {
    const has = fs.readdirSync(new URL("../trains", import.meta.url)).filter((id) => !id.includes(".")).filter((id) => loadProfile(id).protection);
    assert.deepEqual(has, ["cp-cpa-4000", "cp-ld-1400", "cp-le-2600", "cp-le-5600", "cp-udd-450", "cp-ume-3400", "cp-uqe-2300", "cp-uqe-2400", "cp-uqe-3500", "cp-utd-592", "cp-ute-2240"]);
    for (const id of has) assert.ok(loadProfile(id).protection!.source.length > 40, `${id} says where that is from`);
  });
});
