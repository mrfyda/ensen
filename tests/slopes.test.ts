// The slope as the display tells it: even stretches out of heights that are not, and the next marked change.

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { evenSlopes, slopeAt } from "../src/engine/slopes.ts";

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
    const { total, under } = surveyed(PLAN, offM), got = evenSlopes(under(lengthM), total), long = got.filter((s, i) => (got[i + 1]?.fromM ?? total) - s.fromM > 250);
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
    assert.deepEqual(evenSlopes((m) => (m < 1000 ? 0.0014 : -0.0012), 3000), [{ fromM: 0, perMille: 0 }]);
    assert.deepEqual(evenSlopes(() => -0.002, 5), [{ fromM: 0, perMille: -2 }]);
  });
});

describe("what is told", () => {
  const slopes: Slope[] = [{ fromM: 0, perMille: 0 }, { fromM: 1500, perMille: 3 }, { fromM: 1900, perMille: 14 }, { fromM: 2500, perMille: 0 }];
  test("is the slope here, and the next one that differs by enough, from 1000 m off", () => {
    assert.deepEqual([0, 899, 900, 1500, 1899, 1900, 2500, 9999].map((m) => slopeAt(slopes, m)), [
      { perMille: 0, next: null }, { perMille: 0, next: null }, { perMille: 0, next: { perMille: 14, distanceM: 1000 } },
      { perMille: 3, next: { perMille: 14, distanceM: 400 } }, { perMille: 3, next: { perMille: 14, distanceM: 1 } },
      { perMille: 14, next: { perMille: 0, distanceM: 600 } }, { perMille: 0, next: null }, { perMille: 0, next: null },
    ]);
  });
  test("ends at the next stop", () => assert.deepEqual([1800, 2000].map((untilM) => slopeAt(slopes, 1200, untilM).next?.distanceM), [undefined, 700]));
  test("before the start is what is there", () => assert.equal(slopeAt([{ fromM: 0, perMille: -9 }], -20).perMille, -9));
});
