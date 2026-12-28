// The outside view's arithmetic. How it LOOKS needs a browser; what is pinned
// here is what would be wrong without looking wrong.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parse as parseYaml } from "yaml";

import * as articulated from "../src/unit-models/cp-ume-3400.ts";
import { HALF_WIDTH_M as SINTRA_HALF_WIDTH_M, MOTOR_M, ROOF_TOP_M as SINTRA_ROOF_TOP_M, TRAILER_M } from "../src/unit-models/cp-uqe-2300.ts";
import { HALF_WIDTH_M, MOTOR_M as DOUBLE_DECK_MOTOR_M, ROOF_TOP_M, TRAILER_M as DOUBLE_DECK_TRAILER_M } from "../src/unit-models/cp-uqe-3500.ts";
import * as UTE_2240 from "../src/unit-models/cp-ute-2240.ts";
import { UNIT_M } from "../src/unit-models/cp-ute-3150.ts";
import { Alignment, BED_M, straightTrack } from "../src/route/alignment.ts";
import { sleeperVisibility } from "../src/route/world-surfaces.ts";
import { UNIT_MODEL_IDS } from "../src/content/trains.ts";
import { profileProblems } from "../src/content/content-invariants.ts";
import type { RouteTrack } from "../schemas/types.js";

const profile = parseYaml(fs.readFileSync("trains/cp-uqe-2300/profile.yaml", "utf8"));
const track: RouteTrack = JSON.parse(fs.readFileSync("routes/campolide-alverca/track.json", "utf8"));

test("the four modelled cars add up to the sourced length over couplers", () => {
  const sourcedM = Number(/([\d.]+) m$/.exec(profile.spec.cars)?.[1]);
  assert.ok(Math.abs(2 * (MOTOR_M + TRAILER_M) - sourcedM) < 0.01, `sourced ${sourcedM} m`);
});

test("the 2300 is as long, wide and high as its dimensioned drawing", () => {
  const drawn = { overCouplersM: 95.59, trailerM: 22.94, gapM: 0.65, widthM: 3.016, heightM: 3.88, bogieGapM: 16.82, axleGapM: 2.6 };
  assert.ok(Math.abs(2 * (MOTOR_M + TRAILER_M) - drawn.overCouplersM) < 1e-9);
  assert.equal(profile.spec.lengthM, drawn.overCouplersM, "and the profile says so");
  assert.ok(Math.abs(TRAILER_M - drawn.trailerM - drawn.gapM) < 1e-9);
  assert.deepEqual([2 * SINTRA_HALF_WIDTH_M, SINTRA_ROOF_TOP_M], [drawn.widthM, drawn.heightM]);
  assert.deepEqual([profile.bogie.bogieGapM, profile.bogie.axleGapM], [drawn.bogieGapM, drawn.axleGapM]);
});

test("the three-car Unit is as long over couplers as its profile says", () => {
  const ute = parseYaml(fs.readFileSync("trains/cp-ute-3150/profile.yaml", "utf8"));
  assert.equal(UNIT_M, Number(/([\d.]+) m$/.exec(ute.spec.cars)?.[1]));
});

test("the 2240's cars, gangways and couplers add up to the length written on its drawing", () => {
  const ute = parseYaml(fs.readFileSync("trains/cp-ute-2240/profile.yaml", "utf8"));
  assert.ok(Math.abs(UTE_2240.UNIT_M - 71.052) < 1e-9);
  assert.ok(Math.abs(UTE_2240.UNIT_M - Number(/([\d.]+) m$/.exec(ute.spec.cars)?.[1])) < 0.01);
});

test("the 2240 is as wide and as high as its drawing says", () => {
  assert.equal(2 * UTE_2240.HALF_WIDTH, 3.204);
  assert.deepEqual([UTE_2240.ROOF_TOP, UTE_2240.AC_TOP], [3.865, 4.298]);
});

test("the double-deck Unit is as long, wide and high as its dimensioned drawing", () => {
  const uqe = parseYaml(fs.readFileSync("trains/cp-uqe-3500/profile.yaml", "utf8"));
  const drawn = { motorM: 26.9, trailerM: 26.4, overCouplersM: 106.6, widthM: 2.926, heightM: 4.3, bogieGapM: 20, axleGapM: 2.45 };
  assert.deepEqual([DOUBLE_DECK_MOTOR_M, DOUBLE_DECK_TRAILER_M], [drawn.motorM, drawn.trailerM]);
  assert.ok(Math.abs(2 * (DOUBLE_DECK_MOTOR_M + DOUBLE_DECK_TRAILER_M) - drawn.overCouplersM) < 1e-9);
  assert.equal(uqe.spec.lengthM, drawn.overCouplersM, "and the profile says so");
  assert.equal(2 * HALF_WIDTH_M, drawn.widthM);
  assert.equal(ROOF_TOP_M, drawn.heightM);
  assert.deepEqual([uqe.bogie.bogieGapM, uqe.bogie.axleGapM], [drawn.bogieGapM, drawn.axleGapM]);
});

test("the articulated Unit is as long, wide and high as its dimensioned drawing", () => {
  const ume = parseYaml(fs.readFileSync("trains/cp-ume-3400/profile.yaml", "utf8"));
  const drawn = { overCouplersM: 66.8, overhangM: 3.02, endBogiesM: 15.06, betweenJointsM: 15.32, widthM: 3.122, heightM: 3.946, axleGapM: 2.2 };
  const { END_M, MIDDLE_M, END_BOGIES_M, HALF_WIDTH_M, ROOF_TOP_M: heightM } = articulated;
  assert.ok(Math.abs(2 * (END_M + MIDDLE_M) - drawn.overCouplersM) < 1e-9);
  assert.equal(ume.spec.lengthM, drawn.overCouplersM, "and the profile says so");
  assert.ok(Math.abs(END_M - END_BOGIES_M - drawn.overhangM) < 1e-9);
  assert.deepEqual([END_BOGIES_M, MIDDLE_M], [drawn.endBogiesM, drawn.betweenJointsM]);
  assert.deepEqual([2 * HALF_WIDTH_M, heightM], [drawn.widthM, drawn.heightM]);
  assert.deepEqual([ume.bogie.bogieGapM, ume.bogie.axleGapM], [drawn.endBogiesM, drawn.axleGapM]);
});

test("cars that share a bogie stay joined over it, whatever the curve", () => {
  const line = new Alignment(track), end = (s: number, car: { behind: number; pivot: number }, way: 1 | -1) => {
    const p = line.at(s - car.behind, car.pivot), flat = way * car.pivot * Math.cos(p.pitch);
    return { x: p.x + flat * Math.cos(p.heading), y: p.y + flat * Math.sin(p.heading), z: p.z + way * car.pivot * Math.sin(p.pitch), heading: p.heading };
  };
  let sharpest = 0;
  for (let s = 100; s < line.length; s += 7) {
    articulated.PLACES.slice(1).forEach((car, i) => {
      const ahead = end(s, articulated.PLACES[i], -1), behind = end(s, car, 1);
      const gap = Math.hypot(ahead.x - behind.x, ahead.y - behind.y, ahead.z - behind.z);
      assert.ok(gap < 0.03, `${(gap * 1000).toFixed(0)} mm apart ${s} m along`);
      sharpest = Math.max(sharpest, Math.abs(ahead.heading - behind.heading));
    });
  }
  assert.ok(sharpest > 0.02, "and the route did bend them");
});

test("sleepers are drawn at rest and gone before they can alias", () => {
  const spacingM = 0.6, fps = 60;
  assert.equal(sleeperVisibility(0, spacingM, fps), 1);
  // At half a pitch per frame the eye cannot tell forwards from backwards.
  assert.equal(sleeperVisibility(0.5 * spacingM * fps, spacingM, fps), 0);
});

test("a profile naming a Unit model nobody bundled is rejected", () => {
  assert.deepEqual(profileProblems(profile, { models: UNIT_MODEL_IDS }), []);
  const [problem] = profileProblems({ ...profile, model: "cp-uqe-9999" }, { models: UNIT_MODEL_IDS });
  assert.match(problem, /cp-uqe-9999/);
});

test("driving forwards always moves the train forwards along the mapped track", () => {
  const line = new Alignment(track), end = track.fit[track.fit.length - 1][0];
  for (let posM = 0; posM < end; posM += 25) {
    const gained = line.fromEngine(posM + 25) - line.fromEngine(posM);
    assert.ok(gained > 12 && gained < 40, `25 m driven at ${posM} m moves the train ${gained.toFixed(1)} m`);
  }
});

/** Distance from a point to the nearest part of a flat [x0, y0, x1, y1, …] line. */
function distance(x: number, y: number, p: number[]): number {
  let least = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1];
    const t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(p[i] + t * dx - x, p[i + 1] + t * dy - y));
  }
  return least;
}

test("the train clears every platform on its way", () => {
  const stepsM = 1.68;                             // half the UQE 2300's width over its door steps
  assert.ok(UTE_2240.STEPS_M <= stepsM, "nor does the 2240 reach out further");
  for (const { station, ref, outline } of track.platforms) {
    for (let i = 0; i < outline.length; i += 2) {
      const m = distance(outline[i], outline[i + 1], track.path);
      assert.ok(m > stepsM, `${station} ${ref} comes within ${m.toFixed(2)} m of the track centre`);
    }
    const closed = [...outline, outline[0], outline[1]];
    for (let k = 0; k < track.path.length; k += 2) {
      const m = distance(track.path[k], track.path[k + 1], closed);
      assert.ok(m > stepsM, `${station} ${ref} comes within ${m.toFixed(2)} m of the track centre`);
    }
  }
});

test("no gradient is steeper than a railway can be", () => {
  const line = new Alignment(track);
  for (let s = 10; s < line.length - 10; s += 5) {
    const perMille = 1000 * Math.tan(line.at(s, 10).pitch);
    assert.ok(Math.abs(perMille) < 27, `${perMille.toFixed(0)} per thousand at ${s} m`);
  }
});

test("the ground stays under the ballast of every track", () => {
  const line = new Alignment(track);
  const [from, to] = track.railed;
  const ours = { points: track.path.slice(2 * from, 2 * to + 2), z: track.pathZ.slice(from, to + 1) };
  for (const { points, z } of [ours, ...track.tracks]) {
    let at = line.locate(points[0], points[1]);
    z.forEach((rail, i) => {
      at = line.locate(points[2 * i], points[2 * i + 1], at.index, 12);
      if (at.s < 10 || at.s > line.length - 10) return;      // past the end of the surveyed strip
      const above = line.groundAt(at.s, at.off) - rail;
      assert.ok(above < -0.1, `ground ${above.toFixed(2)} m from the rail head, ${at.s.toFixed(0)} m along and ${at.off.toFixed(0)} m right`);
    });
  }
});

test("a Route with no track plan runs straight and level, metre for metre", () => {
  const line = new Alignment(straightTrack(1000)), a = line.at(line.fromEngine(0)), b = line.at(line.fromEngine(1000));
  assert.ok(Math.abs(b.x - a.x - 1000) < 1e-6);
  assert.deepEqual([b.heading, b.pitch, b.z], [0, 0, 0]);
  assert.ok(Math.abs(line.groundAt(500, 30) + BED_M) < 1e-9);
});
