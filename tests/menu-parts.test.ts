// What of the menu can be told without a browser: its addresses and keys, which trains leave
// next, where a train is at a moment, how a wait and a camera move, and what the music plays.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, test } from "vitest";

import { COUNTRIES } from "../src/content/countries.ts";
import { departures, trainOn } from "../src/content/timetable.ts";
import { glideAt, goneAt, keyframes, leftOf, secondsOf, walked } from "../src/route/glide.ts";
import { addressOf, hashOf, SCREENS } from "../src/shell/addresses.ts";
import { until } from "../src/shell/board.ts";
import { runningAt } from "../src/shell/by-the-clock.ts";
import { sooner, stepped } from "../src/shell/choice.ts";
import { inOrder, named, rowM } from "../src/shell/depot-line.ts";
import { flown, framing, heightAt, laid, onGround, R, sunFrom, upAt } from "../src/shell/earth.ts";
import { deedOf, SAID } from "../src/shell/keys.ts";
import { between, costOf, darkAt, DARK_BY, lengthIn, LOOKS, onWayIn, placesOf, poseOf, seenIn, sideBy, sideOf, strolled, strollLook, WAYS_IN, yielding } from "../src/shell/looks.ts";
import { openRailway, trainOf } from "../src/shell/railway.ts";
import { beat, leaving, strung } from "../src/shell/tune.ts";
import { from, Ways } from "../src/shell/ways.ts";
import { inDepot } from "../tools/depot-units.ts";

import type { NetworkPaths, Timetable } from "../schemas/types.js";
import type { DepotUnit } from "../src/shell/depot-line.ts";
import type { Vec } from "../src/shell/earth.ts";
import type { Track } from "../src/shell/ways.ts";

const near = (a: number, b: number, off: number, what = "") => assert.ok(Math.abs(a - b) <= off, `${what} ${a} is not ${b} to within ${off}`);
const read = <T>(file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8")) as T;
const HAS = existsSync(new URL("../timetable/timetable.json", import.meta.url));

test("every address of the menu before this one leads to where the same is now", () => {
  assert.deepEqual(addressOf("#departures/94-1008/2026-12-30T10:20"), { screen: "drive", parts: ["94-1008", "2026-12-30T10:20"] });
  assert.deepEqual(addressOf("#departures"), { screen: "drive", parts: [] });
  assert.deepEqual(addressOf("#train/16015/2026-12-30/94-1008"), { screen: "drive", parts: ["94-1008", "16015", "2026-12-30"] });
  assert.deepEqual(addressOf("#train/16015/2026-12-30"), { screen: "drive", parts: ["", "16015", "2026-12-30"] });
  assert.deepEqual(addressOf("#routes"), { screen: "cab-rides", parts: [] });
  assert.deepEqual(addressOf("#service/bernina/st-moritz-tirano"), { screen: "cab-rides", parts: ["st-moritz-tirano"] });
  for (const old of ["", "#splash", "#menu", "#%E0%A4%A"]) assert.equal(addressOf(old).screen, "home");
});

test("an address reads back as what it was made from", () => {
  for (const screen of SCREENS) if (screen !== "home") assert.deepEqual(addressOf(`#${hashOf(screen, "a/b ç", 12)}`), { screen, parts: ["a/b ç", "12"] });
  assert.equal(addressOf(`#${hashOf("home")}`).screen, "home");
});

test("keys: Escape leaves every screen but the first, and letters type a station where one is asked for", () => {
  for (const screen of SCREENS) assert.equal(deedOf(screen, "Escape"), screen === "home" ? null : "leave");
  assert.equal(deedOf("home", " "), "drive");
  assert.equal(deedOf("drive", "Enter"), "drive");
  assert.equal(deedOf("drive", "M"), "type");
  assert.equal(deedOf("drive", "Ç"), "type");
  assert.equal(deedOf("home", "M"), "music");
  assert.deepEqual(["+", "-", "C", "n", "Enter", "ArrowLeft"].map((key) => deedOf("depot", key)), ["nearer", "further", "inside", "light", "open", "earlier"]);
  for (const key of ["Tab", "Shift", "F5", "7"]) for (const screen of SCREENS) assert.equal(deedOf(screen, key), null);
  for (const screen of SCREENS) if (screen !== "home") assert.match(SAID[screen], /esc back/);
  for (const screen of SCREENS) assert.equal(deedOf(screen, "s"), screen === "drive" ? "type" : "settings");
  assert.deepEqual(["s", "Escape", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", "m", "v", "d"].map((key) => deedOf("settings", key)), ["leave", "leave", "earlier", "later", "before", "next", "open", "music", "display", null]);
});

test("a choice stays in its list, and goes an hour on or back", () => {
  assert.equal(stepped(5, 4, 1), 4);
  assert.equal(stepped(5, 0, -1), 0);
  const at = [0, 20, 55, 61, 200].map((min) => min * 60_000), HOUR = 3_600_000;
  assert.equal(sooner(at, 0, HOUR), 3);
  assert.equal(sooner(at, 3, -HOUR), 0);
  assert.equal(sooner(at, 4, HOUR), null);
  assert.equal(sooner(at, 0, -HOUR), null);
});

test("how long it still is to a train", () => {
  const now = new Date("2026-12-30T10:15:40Z"), at = (time: string) => new Date(`2026-12-30T${time}Z`);
  assert.equal(until(at("10:15:30"), now), "now");
  assert.equal(until(at("10:20:00"), now), "in 5 min");
  assert.equal(until(at("11:20:00"), now), "in 1 h 05 min");
  assert.equal(until(at("10:05:00"), now), "left 10 min ago");
});

test("by the clock a train stands at its calls and is at each on time", () => {
  const calls = [{ m: 0, arr: null, dep: 0 }, { m: 5000, arr: 300_000, dep: 330_000 }, { m: 5900, arr: 390_000, dep: null }];
  assert.deepEqual(runningAt(calls, -1e6), { m: 0, vel: 0, call: 0, standing: true });
  assert.deepEqual(runningAt(calls, 310_000), { m: 5000, vel: 0, call: 1, standing: true });
  assert.deepEqual(runningAt(calls, 1e9), { m: 5900, vel: 0, call: 2, standing: true });
  near(runningAt(calls, 299_999).m, 5000, 0.01);
  let last = 0;
  for (let ms = 0; ms <= 390_000; ms += 500) {
    const { m, vel } = runningAt(calls, ms), next = runningAt(calls, ms + 1);
    assert.ok(m >= last && vel >= 0 && vel < 40, `${ms} ms: ${m} m at ${vel} m/s`);
    if (!next.standing) near(next.m - m, vel / 1000, 0.002, `${ms} ms`);
    last = m;
  }
});

test("a wait goes on evenly, then ever slower, and never stands or ends by itself", () => {
  const glide = { from: 0.2, left: 1000 };
  near(glideAt(glide, 0), 0.2, 1e-9);
  near(glideAt(glide, 1000), 0.936, 1e-9);
  for (let ms = 0, last = 0; ms < 60_000; ms += 50) { const at = glideAt(glide, ms); assert.ok(at > last && at < 1); last = at; }
  const [frames] = keyframes(glide, (at) => ({ opacity: at }));
  assert.equal(frames[0].offset, 0);
  assert.equal(frames.at(-1)!.offset, 1);
});

test("a camera goes along with a wait softly, without a jump of its speed, and is never at the end", () => {
  const step = 1000 / 60, at = Array.from({ length: 1200 }, (_, i) => goneAt(i * step, 4000)), speed = at.slice(1).map((v, i) => (v - at[i]) / step);
  assert.equal(at[0], 0);
  assert.ok(speed.every((v) => v > 0) && at.every((v) => v < 1));
  assert.ok(speed[0] < 0.05 * Math.max(...speed), "it sets off softly");
  assert.ok(speed.slice(1).every((v, i) => Math.abs(v - speed[i]) < 0.03 * Math.max(...speed)), "no picture goes much further than the one before it");
  near(goneAt(4000, 4000), 0.81, 0.01);
});

describe("the walk to the cab", () => {
  /** Walks along with a wait that takes `endS`, by what is thought to be left of it at each moment: where one is then, and how fast one was all the way. */
  function walk(endS: number, leftS: (s: number) => number) {
    const speed: number[] = [], dt = 1 / 60;
    let it = { at: 0, vel: 0 };
    for (let s = 0; s < endS; s += dt) { it = walked(it, leftS(s), dt); speed.push(it.vel); }
    return { at: it.at, speed };
  }
  const evenly = ({ speed }: { speed: number[] }) => speed.every((v, i) => Math.abs(v - (speed[i - 1] ?? 0)) < 0.03);

  test("is at the door when the drive is there, whatever that takes", () => {
    for (const endS of [2.5, 4, 8]) { const it = walk(endS, (s) => endS - s); near(it.at, 1, 0.08, `${endS} s`); assert.ok(evenly(it), `${endS} s`); }
  });
  test("goes by what is loaded: faster or slower as that comes sooner or later than the last time, without a jolt", () => {
    const sooner = walk(3, (s) => (s < 1 ? 8 - s : 3 - s)), later = walk(7, (s) => (s < 2 ? 4 - s : 7 - s));
    near(sooner.at, 1, 0.1); near(later.at, 1, 0.08);
    assert.ok(evenly(sooner) && evenly(later));
  });
  test("never stands, and is in the dark before long where the drive does not come", () => {
    for (const leftS of [() => 60, (s: number) => Math.max(0.35, 4 - s)]) {
      const { at, speed } = walk(14, leftS);
      assert.ok(at >= DARK_BY, String(at));
      assert.ok(speed.slice(60).every((v) => v > 0.06));
    }
  });
  test("moves until it is dark, and it is dark only past the door", () => {
    const { look } = placesOf("drive", 106)[0], at = (f: number) => poseOf(train, onWayIn(train, look, { side: 1, along: 0.55 }, f), WHOLE);
    for (let f = 0; f < DARK_BY - 0.02; f += 0.02) { const [a, b] = [at(f), at(f + 0.02)], m = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); assert.ok(m > 0.05 && m < 0.9, `${m} m at ${f}`); }
    assert.deepEqual([darkAt(0), darkAt(1), darkAt(DARK_BY), darkAt(9)], [0, 0, 1, 1]);
    assert.ok(at(DARK_BY).y < -1.5, "and not into the train");
  });
  test("goes from wherever one is to the window on either side, on straight track and in a curve, and never through the train", () => {
    const RADIUS_M = 300, curve = { ...train, line: { at: (s: number) => ({ x: RADIUS_M * Math.sin(s / RADIUS_M), y: RADIUS_M - RADIUS_M * Math.cos(s / RADIUS_M), z: 10, heading: s / RADIUS_M, pitch: 0 }) } };
    const froms = [...LOOKS.flatMap((name) => placesOf(name, 106).slice(0, 4).map(({ look }) => look)), ...[0, 20, 45, 90, 120, 150, 172, 180, 200, 270, 315, 350].flatMap((round) => [5, 20, 50].map((away) => strollLook({ round, high: 3, away }, 106)))];
    for (const [said, it] of [["straight", train], ["curve", curve]] as const) for (const from of froms) for (const side of [1, -1] as const) for (const along of WAYS_IN) {
      const what = `${said}, from ${from.round.toFixed(0)}° and ${from.away.toFixed(0)} m to the ${side > 0 ? "right" : "left"}, ${along}`, [start, ...all] = [-1, ...Array.from({ length: 201 }, (_, i) => i / 200)].map((f) => poseOf(it, f < 0 ? from : onWayIn(it, from, { side, along }, f), WHOLE));
      near(Math.hypot(all[0].x - start.x, all[0].y - start.y, all[0].z - start.z), 0, 0.01, what);
      // By the track: how far ahead of the nose and to its right.
      const places = all.map(({ x, y }) => { const a = Math.atan2(x, RADIUS_M - y); return said === "straight" ? [x, -y] : [a * RADIUS_M, Math.hypot(x, RADIUS_M - y) - RADIUS_M]; });
      near(places.at(-1)![0], -1.1, 0.1, what); near(places.at(-1)![1], side * 2.6, 0.1, what);
      for (const [x, off] of places) assert.ok(x > 0.3 || x < -106 || Math.abs(off) > 1.55, `${what}: in the train at ${x.toFixed(1)} m, ${off.toFixed(1)}`);
      for (const [i, [x, off]] of places.entries()) if (i) assert.ok(Math.hypot(x - places[i - 1][0], off - places[i - 1][1]) < 6, `${what}: a leap of ${Math.hypot(x - places[i - 1][0], off - places[i - 1][1]).toFixed(1)} m`);
    }
  });
  test("walks the last of it close along the edge of the platform, nearer than anything on it stands", () => {
    const { look } = placesOf("drive", 106)[0], all = Array.from({ length: 41 }, (_, i) => poseOf(train, onWayIn(train, look, { side: -1, along: 0.55 }, 0.6 + i / 100), WHOLE));
    for (const { y } of all) near(y, 2.6, 0.06);
  });
  test("goes on the platform's side, however much nearer the other is", () => {
    const [RIGHT, LEFT, BOTH, NONE] = [[true, false], [false, true], [true, true], [false, false]].map(([right, left]) => ({ right, left }));
    assert.deepEqual([RIGHT, LEFT, BOTH, NONE].flatMap((it) => [1, -1].map((own) => sideBy(own as 1 | -1, it).side)), [1, 1, -1, -1, 1, -1, 1, -1]);
    assert.ok(sideBy(1, LEFT).most > 3 * sideBy(1, NONE).most);
  });
});

test("what is left of a wait goes by the last one at first, and by this one near its end", () => {
  assert.equal(leftOf(0, 0, 4000), 4000);
  // What is said never climbs, though the wait is longer than was thought.
  assert.deepEqual([4000, 3100, 5200, 900, 2500, -80].reduce<number[]>((said, left) => [...said, secondsOf(left, said.at(-1) ?? Infinity)], []), [4, 4, 4, 1, 1, 0]);
  near(leftOf(0.9, 9000, 4000), 1000, 600);
  assert.ok(leftOf(0.99, 20_000, 4000) > 0);
});

// A train that stands with its nose at the origin and looks east.
const train = { s: 0, trainM: 106, line: { at: (s: number) => ({ x: s, y: 0, z: 10, heading: 0, pitch: 0 }) } }, WHOLE = { aspect: 16 / 9, free: [0, 0, 1, 1] as [number, number, number, number] };
/** Where in the picture a place is, from -1 to 1 to the right and up. */
function inPicture({ x, y, z, yaw, pitch, fov }: ReturnType<typeof poseOf>, aspect: number, at: { x: number; y: number; z: number }) {
  const [dx, dy, dz] = [at.x - x, at.y - y, at.z - z], ahead = dx * Math.cos(yaw) + dy * Math.sin(yaw), right = dx * Math.sin(yaw) - dy * Math.cos(yaw), half = Math.tan((fov * Math.PI) / 360);
  const deep = ahead * Math.cos(pitch) + dz * Math.sin(pitch), up = dz * Math.cos(pitch) - ahead * Math.sin(pitch);
  return [right / deep / half / aspect, up / deep / half];
}

test("a look goes the short way round, and the way into the cab ends at the window of its side", () => {
  const { look } = placesOf("drive", 106)[0], pose = poseOf(train, look, WHOLE);
  assert.ok(pose.x > 0 && pose.y < 0, "ahead of the train and to its right");
  near(Math.hypot(pose.x + look.behind, pose.y, pose.z - 10 - look.up), look.away, 1e-9);
  near(between({ ...look, round: 170 }, { ...look, round: -170 }, 0.5).round, 180, 1e-9);
  assert.equal(sideOf(onWayIn(train, { ...look, round: 300 }, { side: -1, along: 0.55 }, 1)), -1);
});

test("the whole train lies in the middle of what the words leave free, as large as it can be, in a window of any shape", () => {
  for (const trainM of [24, 106, 179]) for (const frame of [WHOLE, { aspect: 1.6, free: [0.39, 0.07, 0.97, 0.97] }, { aspect: 2.4, free: [0.3, 0.07, 0.97, 0.97] }, { aspect: 390 / 800, free: [0, 0.07, 0.97, 0.52] }] as typeof WHOLE[]) for (const name of LOOKS.filter((it) => it !== "walk")) {
    const { look } = placesOf(name, trainM)[0], own = { ...train, trainM }, pose = poseOf(own, look, frame), { free: [left, top, right, bottom], aspect } = frame, said = `${name}, ${trainM} m, ${aspect}`;
    const at = Array.from({ length: 21 }, (_, i) => [0.2, 4.4].flatMap((up) => [-1.5, 1.5].map((y) => inPicture(pose, aspect, { x: (-i / 20) * trainM, y, z: 10 + up })))).flat(), [u, v] = [0, 1].map((k) => at.map((p) => p[k])), room = [right - left, bottom - top];
    if (pose.fov > 69) { assert.ok(lengthIn(own, pose, frame) > 0, said); continue; }      // no lens is wide enough
    assert.equal(lengthIn(own, pose, frame), 1, said);
    near((Math.min(...u) + Math.max(...u)) / 2, left + right - 1, 0.02, said);
    near((Math.min(...v) + Math.max(...v)) / 2, 1 - top - bottom, 0.02, said);
    assert.ok(pose.fov < 12.7 || Math.max((Math.max(...u) - Math.min(...u)) / 2 / room[0], (Math.max(...v) - Math.min(...v)) / 2 / room[1]) > 0.85, `${said}: large`);
  }
  const { look } = placesOf("drive", 106)[0], window = onWayIn(train, look, { side: 1, along: 0.55 }, 1);
  assert.deepEqual(inPicture(poseOf(train, window, WHOLE), WHOLE.aspect, { x: -window.behind, y: 0, z: 10 + window.up }).map((v) => Math.round(v * 1e6) + 0), [0, 0]);
});

test("places are tried from the best on, on both sides of the train, and what hides it or stands before it costs", () => {
  for (const name of LOOKS) {
    const all = placesOf(name, 106);
    assert.equal(all[0].cost, 0);
    assert.ok(all.every(({ cost }, i) => !i || cost >= all[i - 1].cost));
    assert.ok(all.some(({ look }) => sideOf(look) !== sideOf(all[0].look)));
  }
  // The train fills the middle half of a picture, 15 m off; and what stands in the world is so far off (dm).
  const pose = { x: 0, y: 0, z: 12, yaw: 0, pitch: 0, fov: 40, far: 15 }, taken = (world: (c: number, r: number) => number) => {
    const far = new Uint16Array(2 * 40 * 20);
    for (let r = 0; r < 20; r++) for (let c = 0; c < 40; c++) far.set([world(c, r), c >= 10 && c < 30 && r >= 5 && r < 15 ? 150 : 65535], 2 * (r * 40 + c));
    return seenIn({ columns: 40, rows: 20, far }, pose, WHOLE, 10);
  };
  const clear = taken(() => 900), post = taken((c) => (c === 15 ? 60 : 900)), bench = taken((_, r) => (r < 5 ? 60 : 900)), wall = taken(() => 40);
  assert.deepEqual([clear.hidden, clear.before], [0, 0]);
  near(clear.fills, 0.25, 0.01);
  assert.ok(post.hidden > 0.04 && post.hidden < 0.08 && post.before > 0);
  assert.equal(bench.hidden, 0);
  assert.equal(wall.hidden, 1);
  assert.ok(costOf(clear) < costOf(post) && costOf(post) < costOf(wall));
});

test("who walks round a train sees its nose, its side and its tail, as fast along it as round its ends, and stays about it", () => {
  assert.deepEqual([0, 90, 180].map((round) => Math.round(strollLook({ round, high: 5, away: 20 }, 106).behind)), [3, 53, 103]);
  assert.ok(strollLook({ round: 0, high: 5, away: 20 }, 9).behind > 0);
  const eye = (round: number) => { const { x, y } = poseOf(train, strollLook({ round, high: 0.5, away: 20 }, train.trainM), WHOLE); return [x, y]; };
  for (const round of [0, 45, 90, 135, 180, 300]) {
    const on = strolled({ round, high: 0.5, away: 20 }, train.trainM, { along: 2 }).round, [a, b] = [eye(round), eye(on)];
    near(Math.hypot(a[0] - b[0], a[1] - b[1]), 2, 0.75, `from ${round} degrees`);
  }
  const far = strolled({ round: 0, high: 5, away: 20 }, 106, { lift: 500, nearer: 100 }), close = strolled(far, 106, { lift: -500, nearer: 1e-4 });
  assert.ok(far.high < 90 && far.away < 100 && close.high > 0 && close.away > 3);
  assert.deepEqual(yielding({ round: 30, high: 10, away: 20 }, 106)[0], { to: { round: 30, high: 10, away: 20 }, cost: 0 });
});

test("the Depot: the railway with the most trains first, the longest train first, and room for it in a row", () => {
  const own = [["b1", "B", 20], ["a1", "A", 30], ["a2", "A", 90]].map(([id, railway, lengthM]) => ({ id, railway, lengthM }) as DepotUnit);
  assert.deepEqual(inOrder(own).map((r) => r.map(({ id }) => id)), [["a2", "a1"], ["b1"]]);
  assert.deepEqual([named("CP LE 5600"), named("RhB ABe 8/12 «Allegra»")], [{ kind: "CP LE", series: "5600" }, { kind: "RhB ABe", series: "8/12" }]);
  assert.equal(rowM(own), 100);
});

test("the Depot says of every train what its profile says, and has a picture of all that have a model", () => {
  const root = new URL("../", import.meta.url), told = read<DepotUnit[]>("assets/menu/depot/depot.json");
  const now = inDepot((path) => readFileSync(new URL(path, root), "utf8"), (path) => readdirSync(new URL(path, root)));
  assert.deepEqual(told, JSON.parse(JSON.stringify(now)), "run tools/depot-pictures.ts again");
  assert.deepEqual(readdirSync(new URL("assets/menu/depot/", root)).filter((file) => file.endsWith(".webp")).sort(), told.filter(({ modelled }) => modelled).map(({ id }) => `${id}.webp`).sort());
});

test("the earth: the sun, the ground, and a camera that has every place in its picture", () => {
  const noon = sunFrom(Date.parse("2026-12-30T12:35Z")), up = (lat: number, lon: number) => upAt(lat, lon).reduce((s, v, i) => s + v * noon[i], 0);
  near((Math.asin(up(38.71, -9.12)) * 180) / Math.PI, 28.2, 0.5, "over Lisbon");
  assert.ok(up(36, 138) < 0, "night in Japan");
  const land = { box: [-9, 38, -8, 39], z: Float32Array.from([0, 0, 1, 1]), w: 2, h: 2 };
  near(heightAt(land, 38.5, -8.5), 0.5, 0.01);
  near(Math.hypot(...onGround(null, 10, 20)), R, 1e-9);
  const pieces = laid([{ lon: [-8.9, -8.1], lat: [38.5, 38.5] }], land, [0, 0, 0] as Vec, 5, 0);
  assert.equal(pieces.length % 6, 0);
  assert.ok(pieces.length / 6 >= 13);
  const { range } = framing([{ lat: 37, lon: -9 }, { lat: 42, lon: -8 }], 16 / 9, [0.5, 0.7], 10);
  near(range, 555 / 0.5735 / 0.7, 5);
  const a = { lat: 38, lon: -9, range: 100, tilt: 0, turn: 350 }, b = { lat: 41, lon: -8, range: 50, tilt: 30, turn: 10 };
  assert.ok(flown(a, b, 0.5).range > 100, "over the country rather than along it");
  near(flown(a, b, 0.5).turn, 360, 1e-9);
  near(flown(a, b, 1).range, 50, 1e-9);
});

test("trains that leave together are strung out over the half minute, and none is lost", () => {
  const all = Array.from({ length: 9 }, (_, i) => ({ at: 60_000 * (1 + (i >> 2)), lat: 37 + (i % 5), lon: -8, far: 1000 })), out = strung(all);
  assert.equal(out.length, 9);
  out.forEach((l, i) => { assert.ok(!i || l.at > out[i - 1].at); assert.ok(l.at % 60_000 < 30_000); });
});

test("the tune: further north is higher, no two notes alike in a row, and by night the left hand is alone", () => {
  const south = { at: 0, lat: 37.1, lon: -8, far: 1000 }, north = { ...south, lat: 41.8 };
  for (let n = 0; n < 200; n++) {
    const [low] = beat(n, [south], 0).keys.slice(-1), [high] = beat(n, [north], 0).keys.slice(-1);
    assert.ok(high.midi > low.midi);
    assert.notEqual(beat(n, [south], low.midi).keys.at(-1)!.midi, low.midi);
    assert.ok(beat(n, [], 0).keys.every((k) => k.loud > 0 && k.midi >= 33 && k.midi < 80));
  }
});

test.skipIf(!HAS)("the ways of the timetable: every train has one, with each call in its place", () => {
  const tt = read<Timetable>("timetable/timetable.json"), ways = new Ways(read<NetworkPaths>("network/paths.json"), read<Track>("assets/map/track.json"));
  for (const { stations, m } of tt.patterns) {
    const way = ways.of(stations.map((s) => tt.stations[s].id));
    assert.ok(way, `no way from ${tt.stations[stations[0]].name} to ${tt.stations[stations.at(-1)!].name}`);
    assert.equal(way.at.length, stations.length);
    for (const [i, s] of stations.entries()) {
      const k = way.m.findIndex((v) => v >= way.at[i]), { lat, lon, name } = tt.stations[s];
      assert.ok(Math.hypot((way.lat[k] - lat) * 111, (way.lon[k] - lon) * 85) < 3, `${name} is far from its call`);
      assert.ok(!i || way.at[i] > way.at[i - 1]);
    }
    near(way.at.at(-1)! - way.at[0], m.at(-1)!, 0.12 * m.at(-1)! + 500);
    assert.ok(from(way, way.at[1]).lon.length < way.lon.length);
  }
});

test.skipIf(!HAS)("every train of the Depot that has a model stands somewhere in the days to come", () => {
  const rails = new Map(COUNTRIES.map((c) => [c.name, openRailway(c, read<Timetable>(`${c.folder}timetable/timetable.json`))])), now = new Date("2026-12-30T10:15Z");
  for (const { id, country, modelled } of read<DepotUnit[]>("assets/menu/depot/depot.json")) {
    if (!modelled) continue;
    const it = trainOf(rails.get(country)!, id, now);
    assert.ok(it && it.train === id && it.calls[0].dep! > now, id);
  }
});

test.skipIf(!HAS)("the music has the departures of the country in it", () => {
  const tt = read<Timetable>("timetable/timetable.json"), at = Date.parse("2026-12-30T10:00Z"), hour = leaving(tt, at, at + 3_600_000);
  const own = departures(tt, tt.stations.find((s) => s.name === "Entrecampos")!.id, new Date(at), new Date(at + 3_600_000)).filter((d) => !d.bus);
  const there = hour.filter((l) => l.lat === tt.stations.find((s) => s.name === "Entrecampos")!.lat);
  assert.equal(there.length, own.length);
  assert.ok(hour.length > 500, `${hour.length}`);
  assert.ok(leaving(tt, at - 7 * 3_600_000, at - 6 * 3_600_000).length < hour.length / 10);
  assert.ok(trainOn(tt, own[0].number, own[0].date));
});
