// Where the sun is over Portugal, against the times Lisbon's observatory would give.

import { test } from "vitest";
import assert from "node:assert/strict";

import { sunAt } from "../src/route/daylight.ts";

const LISBON = [38.72, -9.14] as const;
const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: ${got.toFixed(2)}, expected ${want}`);

test("it rises and sets when it should, in winter and in summer", () => {
  // Published sunrise and sunset, to the minute: the upper edge on the horizon, the middle a quarter of a degree under.
  for (const [moment, bearing] of [["2026-12-21T07:51Z", 120], ["2026-12-21T17:19Z", 240], ["2026-06-21T05:12Z", 58.5], ["2026-06-21T20:05Z", 301.5]] as const) {
    const sun = sunAt(new Date(moment), ...LISBON);
    near(sun.height, -0.25, 0.3, moment);
    near(sun.bearing, bearing, 1, `${moment}, bearing`);
  }
});

test("at noon it stands in the south, as high as the season has it", () => {
  near(sunAt(new Date("2026-06-21T12:38Z"), ...LISBON).height, 90 - 38.72 + 23.44, 0.1, "midsummer");
  const sun = sunAt(new Date("2026-12-21T12:35Z"), ...LISBON);
  near(sun.height, 90 - 38.72 - 23.44, 0.1, "midwinter");
  near(sun.bearing, 180, 1, "bearing");
});

test("at midnight it is far under the horizon", () => {
  assert.ok(sunAt(new Date("2026-12-28T00:30Z"), ...LISBON).height < -60);
});
