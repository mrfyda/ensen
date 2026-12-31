// The slope as the display tells it: even stretches out of heights that are not, and the way ahead as a line made of them.

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { AHEAD_M, evenSlopes, slopeAt } from "../src/engine/slopes.ts";

import type { Slope } from "../src/engine/slopes.ts";

/** A way of [metres, per thousand] one after the other, as a survey has it: every 5 m, each height off by up to `offM`. */
function surveyed(plan: [number, number][], offM: number) {
  const z = [0], total = plan.reduce((sum, [m]) => sum + m, 0);
  for (const [m, perMille] of plan) for (let i = 0; i < m / 5; i++) z.push(z.at(-1)! + perMille / 200);
  let a = 7;
  const seen = z.map((v) => { a = (a * 16807) % 2147483647; return v + offM * ((2 * a) / 2147483647 - 1); });
  const height = (m: number) => { const v = Math.max(0, Math.min(z.length - 1.001, m / 5)), i = Math.floor(v); return seen[i] + (v - i) * (seen[i + 1] - seen[i]); };
  return { total, under: (lengthM: number) => (posM: number) => (height(posM) - height(posM - lengthM)) / lengthM };
}
const PLAN: [number, number][] = [[1500, 0], [900, 12], [1200, -18], [2000, 0], [800, 7]];

describe("even stretches", () => {
  test.each([[16, 0.1], [60, 0.15], [160, 0.15]])("are those the track was built with, under a train of %i m and a survey out by %f m", (lengthM, offM) => {
    // Between two of them, while the train is over the break, there can be short ones.
    const { total, under } = surveyed(PLAN, offM), got = evenSlopes(under(lengthM), total), long = got.filter((s) => s.toM - s.fromM > 250);
    assert.ok(got.length <= PLAN.length + 3, `${got.length} stretches`);
    let from = lengthM / 2;                                  // told under the middle of the train
    for (const [m, perMille] of PLAN) {
      const it = long.find((s) => Math.abs(s.fromM - from) <= 120 || (!s.fromM && from < 100));
      assert.ok(it && Math.abs(it.perMille - perMille) <= 2, `${perMille} from ${from}: ${JSON.stringify(got)}`);
      from += m;
    }
  });
  test("change a hundred times less than the slope under the train, read as it is", () => {
    const { total, under } = surveyed(PLAN, 0.15), read = under(60), slopes = evenSlopes(read, total), changes = (of: (m: number) => number) => { let n = 0; for (let m = 1; m < total; m++) if (of(m) !== of(m - 1)) n++; return n; };
    assert.ok(changes((m) => slopeAt(slopes, m).perMille) <= 8);
    assert.ok(changes((m) => Math.round(1000 * read(m))) > 800);
  });
  test("of less than 2 per thousand are level", () => {
    assert.deepEqual(evenSlopes((m) => (m < 1000 ? 0.0014 : -0.0012), 3000), [{ fromM: 0, toM: 3000, perMille: 0 }]);
    assert.deepEqual(evenSlopes(() => -0.002, 5), [{ fromM: 0, toM: 5, perMille: -2 }]);
  });
  test("lie end to end, from the start to the last stop", () => {
    const { under } = surveyed(PLAN, 0.15), got = evenSlopes(under(60), 6397.4);
    assert.deepEqual(got.map((s) => s.fromM), [0, ...got.slice(0, -1).map((s) => s.toM)]);
    assert.equal(got.at(-1)!.toM, 6397.4);
  });
});

describe("what is told", () => {
  const slopes: Slope[] = [{ fromM: 0, toM: 1500, perMille: 0 }, { fromM: 1500, toM: 1900, perMille: 3 }, { fromM: 1900, toM: 2500, perMille: 14 }, { fromM: 2500, toM: 6000, perMille: -20 }];
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  /** How high a line is over its train, so far ahead. */
  const heightAt = (line: [number, number][], m: number) => { const i = Math.max(1, line.findIndex(([ahead]) => ahead >= m)), [[a, y], [b, z]] = [line[i - 1], line[i]]; return y + ((m - a) / (b - a)) * (z - y); };

  test("is the slope here, and a line made of the stretches ahead", () => {
    assert.deepEqual([0, 1499, 1500, 1900, 2500, 9999].map((m) => slopeAt(slopes, m).perMille), [0, 0, 3, 14, -20, -20]);
    const { line } = slopeAt(slopes, 1000), expected = [[0, 0], [500, 0], [900, 1.2], [1500, 9.6], [2000, -0.4]];
    assert.ok(line.length === expected.length && line.every(([m, climb], i) => near(m, expected[i][0]) && near(climb, expected[i][1])), JSON.stringify(line));
  });
  test("agrees: the line sets out as steep as the figure says", () => {
    for (let m = -20; m < 5990; m += 3) {
      const { perMille, line: [, [ahead, climb]] } = slopeAt(slopes, m);
      assert.ok(near((1000 * climb) / ahead, perMille), `at ${m}`);
    }
  });
  test("is the same within 5 m", () => {
    for (let m = 0; m < 6000; m += 5) assert.deepEqual(slopeAt(slopes, m + 4.99), slopeAt(slopes, m));
  });
  test("is one line that slides: no place on it moves but by the way gone, where a stretch ends or a new one comes in too", () => {
    for (let m = 0; m < 3990; m += 5) {
      const [was, now] = [slopeAt(slopes, m), slopeAt(slopes, m + 5)], gone = (5 * was.perMille) / 1000;
      assert.equal(now.line.at(-1)![0], AHEAD_M);
      for (let ahead = 5; ahead <= AHEAD_M; ahead += 5) assert.ok(near(heightAt(now.line, ahead - 5), heightAt(was.line, ahead) - gone), `at ${m}, ${ahead} m ahead`);
    }
  });
  test("ends at the last stop, until nothing but the train is left", () => {
    assert.deepEqual([3999, 4000, 4005, 5000, 5995].map((m) => slopeAt(slopes, m).line.at(-1)![0]), [2000, 2000, 1995, 1000, 5]);
    assert.deepEqual([6000, 6004].map((m) => slopeAt(slopes, m).line), [[[0, 0]], [[0, 0]]]);
  });
  test("before the start is what is there", () => assert.equal(slopeAt([{ fromM: 0, toM: 900, perMille: -9 }], -20).perMille, -9));
});
