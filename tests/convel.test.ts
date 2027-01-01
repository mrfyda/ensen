// What the train protection panel shows, on a made-up line, as the Service runner and the signals tell it.

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { convelAlong, convelPanel, DARK } from "../src/engine/convel.ts";
import { createServiceRunner } from "../src/engine/service-runner.ts";
import { loadProfile } from "./helpers.ts";

import type { ConvelPanel } from "../src/engine/convel.ts";
import type { SignalInput } from "../src/engine/service-runner.ts";
import type { NetworkSignals } from "../schemas/types.js";

type Dip = [fromKm: number, toKm: number, kmh: number, assumed?: boolean];
type Red = Pick<SignalInput, "aspect" | "stopM" | "between">;
/** A locomotive with coaches, 20 km to its next stop, and what its panel reads: `*` after what flashes, twice while it is too fast for it. */
function onTheLine(limits: Dip[], red: (posM: number) => Red | null = () => null, lengthM = 0) {
  const { physics } = loadProfile("cp-le-5600");
  const runner = createServiceRunner({
    stations: [{ name: "A", km: 0, arr: null, dep: 0, stop: true }, { name: "B", km: 20, arr: 1000, dep: null, stop: true }],
    totalM: 20_500, posAtSourceT: (t) => t * 20, anchor: { wallClock: "10:00:00", sourceT: 0 }, unitMaxKmh: physics.maxSpeed, physics, lengthM,
    limits: limits.map(([fromKm, toKm, kmh, assumed]) => ({ fromKm, toKm, kmh, source: "toy line", ...(assumed ? { assumed } : {}) })),
  });
  let panel: ConvelPanel = DARK, pos = 0;
  const read = () => `${panel.main ?? "-"}${panel.brakesTo ? (panel.fast ? "**" : "*") : ""} ${panel.next ?? "-"}${panel.over ? " over" : ""}`;
  return {
    read,
    /** Runs on at a speed to a place, and tells each thing that the panel read on the way. */
    run(kmh: number, toM: number, speeds: { fromM: number; toM: number; kmh: number }[] = []): string[] {
      const vel = kmh / 3.6, seen: string[] = [];
      do {
        const signal = red(pos);
        runner.tick({ dt: 0.05, pos, vel, notch: 0, signal: signal && { id: 1, name: null, kind: "block", distanceM: signal.stopM ?? 10, ...signal }, speeds: speeds.map((s) => ({ fromM: s.fromM - pos, toM: s.toM - pos, leftM: s.toM - pos, kmh: s.kmh, why: "sight" as const })) });
        panel = convelPanel(runner.view(), kmh, panel);
        if (seen.at(-1) !== read()) seen.push(read());
        pos += vel * 0.05;
      } while (pos < toM && vel);
      return seen;
    },
  };
}
const NEXT = (m: number) => (pos: number): Red | null => (pos < m ? { aspect: pos < m - 1500 ? "green" : "yellow", stopM: m - pos, between: pos < m - 1500 ? 1 : 0 } : null);

describe("the limits", () => {
  test("a free line: the speed allowed, and nothing else", () => {
    assert.deepEqual(onTheLine([[0, 20, 120]]).run(115, 3000), ["120 -"]);
  });

  test("a lower one comes up in amber, goes over to green and flashes, and stands once it holds", () => {
    const { run } = onTheLine([[0, 5, 120], [5, 20, 60]]);
    assert.deepEqual(run(120, 4600), ["120 -", "120 60", "60** -"]);
    assert.deepEqual(run(58, 4990), ["60* -"], "down to it, and still on the way there");
    assert.deepEqual(run(58, 5500), ["60* -", "60 -"]);
  });

  test("one that the train is below already is told of, and never flashes", () => {
    assert.deepEqual(onTheLine([[0, 5, 120], [5, 20, 60]]).run(55, 5500), ["120 -", "120 60", "60 -"]);
  });

  test("a higher one counts once the tail is past", () => {
    const { run } = onTheLine([[0, 2, 60], [2, 20, 120]], undefined, 200);
    assert.deepEqual(run(55, 2190), ["60 -"]);
    assert.deepEqual(run(55, 2300), ["60 -", "120 -"]);
  });

  test("the lamp is lit above 5 km/h over", () => {
    const { run } = onTheLine([[0, 20, 60]]);
    assert.deepEqual([run(65, 100), run(65.5, 200), run(60, 300)], [["60 -"], ["60 - over"], ["60 -"]]);
  });

  test("one that is only assumed is never shown, and where it holds the panel is dark", () => {
    assert.deepEqual(onTheLine([[0, 5, 120], [5, 6, 30, true], [6, 20, 120]]).run(115, 6500), ["120 -", "- -", "120 -"]);
  });
});

describe("a signal at danger", () => {
  test("0d two signals off, 00 at the last, flashing when braking has to begin, and amber all the while", () => {
    const { run, read } = onTheLine([[0, 20, 140]], NEXT(6000));
    assert.deepEqual(run(140, 5000), ["140 -", "140 0d", "0d** 0d", "00** 00"]);
    run(0, 5000);
    assert.equal(read(), "00* 00", "standing before it");
  });

  test("the lower of two that need braking for is the one that flashes", () => {
    const { run } = onTheLine([[0, 5, 120], [5, 20, 60]], NEXT(5300));
    assert.equal(run(120, 4900).at(-1), "00** 00");
  });

  test("once told it stays, also where a lower limit begins before it", () => {
    const { run } = onTheLine([[0, 5, 120], [5, 20, 60]], NEXT(6200));
    run(58, 4900);
    assert.deepEqual(run(58, 5500), ["120 60", "60 00"]);
  });

  test("when it clears, the limit is back", () => {
    let clear = false;
    const { run } = onTheLine([[0, 20, 120]], (pos) => (clear ? { aspect: "green", stopM: null } : NEXT(5000)(pos)));
    assert.equal(run(120, 4500).at(-1), "00** 00");
    clear = true;
    assert.deepEqual(run(60, 4600), ["120 -"]);
  });

  test("the next one further on does not flash before its time", () => {
    const { run } = onTheLine([[0, 20, 120]], (pos) => NEXT(pos < 4500 ? 5000 : 9000)(pos));
    assert.equal(run(120, 4490).at(-1), "00** 00");
    assert.deepEqual(run(100, 5000), ["00** 00", "120 -"]);
  });

  test("a third one off has no code yet", () => {
    assert.deepEqual(onTheLine([[0, 20, 140]], (pos) => ({ aspect: "green", stopM: 6000 - pos, between: 2 })).run(140, 5000), ["140 -"]);
  });

  test("at sight, 00 stands still", () => {
    const { run } = onTheLine([[0, 20, 120]], (pos) => (pos < 1000 ? { aspect: "red", stopM: null } : { aspect: "green", stopM: null }));
    assert.deepEqual(run(20, 2200, [{ fromM: 1000, toM: 2000, kmh: 30 }]), ["00 -", "120 -"]);
    assert.deepEqual(onTheLine([[0, 20, 120]]).run(36, 500, [{ fromM: 0, toM: 2000, kmh: 30 }]), ["00 - over"]);
  });
});

test("a place has Convel where the next signal is on a line that has", () => {
  const signal = (section: number, at: number, system: number) => ({ section, at, facing: 1 as const, kind: "block" as const, system });
  const plan: NetworkSignals = {
    source: { map: "made up", asOf: "today", tool: "none", systems: "made up" }, systems: [{ block: "automatic", protection: "convel" }, { block: "telephone" }, { block: "automatic", protection: "brake" }],
    sections: [], switches: [], loops: [], signals: [signal(7, 900, 0), signal(8, 400, 1), signal(9, 100, 2), signal(5, 10, 0)],
  };
  const has = convelAlong({ sections: [{ id: 7, fromM: 0, toM: 1000 }, { id: -8, fromM: 1000, toM: 2000 }, { id: 9, fromM: 2000, toM: 3000 }] }, plan);
  assert.deepEqual([100, 950, 1700, 2900].map(has), [true, false, false, false]);
});
