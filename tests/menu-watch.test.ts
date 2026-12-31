// What of Watch and Cab rides can be told without a browser: which trains are out and what is
// said of them, where they are on the map, the whole earth in a window, the keys of each
// depth, the filmed rides, and how far a film has come.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { test } from "vitest";

import { PORTUGAL } from "../src/content/countries.ts";
import { trainsOn } from "../src/content/timetable.ts";
import { indexEnd } from "../src/media/film-index.ts";
import { leftOf } from "../src/route/glide.ts";
import { howFar, startsAs, told } from "../src/route/start-steps.ts";
import { framing, hourAt, inBox, R, sunFrom, upAt, whole } from "../src/shell/earth.ts";
import { deedOf, SAID, SAID_IN } from "../src/shell/keys.ts";
import { Trains } from "../src/shell/map-trains.ts";
import { countOver, doing, isOut, nextOut, outAt, takenUpAt, whereIs } from "../src/shell/out.ts";
import { openRailway, trainIn } from "../src/shell/railway.ts";
import { rideOf } from "../src/shell/rides.ts";
import { from, placeOn, unstepped, Ways } from "../src/shell/ways.ts";

import type { NetworkPaths, Timetable } from "../schemas/types.js";
import type { Track } from "../src/shell/ways.ts";

const near = (a: number, b: number, off: number, what = "") => assert.ok(Math.abs(a - b) <= off, `${what} ${a} is not ${b} to within ${off}`);
const text = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), read = <T>(file: string) => JSON.parse(text(file)) as T;
/** Portugal's trains of a day. */
const portugal = () => openRailway(PORTUGAL, read<Timetable>("timetable/timetable.json")), ofDay = (rail = portugal()) => trainsOn(rail.timetable, DAY).flatMap((t) => (t.bus ? [] : { ...t, rail }));
const HAS = existsSync(new URL("../timetable/timetable.json", import.meta.url)), DAY = "2026-12-30", at = (time: string) => Date.parse(`${DAY}T${time}Z`);

test.skipIf(!HAS)("the trains that are out: the last that left first, none that has not left or has arrived", () => {
  const all = ofDay(), out = outAt(all, at("10:15"));
  assert.ok(out.length > 50 && out.every((t) => isOut(t, at("10:15"))));
  assert.ok(out.every((t, i) => !i || t.calls[0].dep! <= out[i - 1].calls[0].dep!));
  assert.deepEqual(new Set(out.map((t) => t.category)), new Set(Object.keys(PORTUGAL.categories)));
  const counts = countOver(all, at("00:00"), 600_000, 144);
  for (const i of [0, 30, 60, 61, 120, 143]) assert.equal(counts[i], all.filter((t) => isOut(t, at("00:00") + i * 600_000)).length, `at ${i * 10} min`);
  const first = nextOut(all, at("04:00"))!;
  assert.ok(first.calls[0].dep!.getTime() > at("04:00") && outAt(all, first.calls[0].dep!.getTime()).includes(first));
  assert.equal(nextOut(all, at("23:59") + 86_400_000), null);
});

test.skipIf(!HAS)("what is said of a train, and where one can still get in", () => {
  const t = trainIn(portugal(), 123, DAY)!, last = t.calls.length - 1, leaves = t.calls[0].dep!.getTime(), ends = t.calls[last].arr!.getTime();
  assert.match(doing(t, leaves - 60_000), /^Leaves Lisboa Santa Apolónia at \d\d:\d\d\.$/);
  assert.match(doing(t, leaves + 60_000), /^Next Lisboa Oriente at \d\d:\d\d\. \d+\skm\/\u2060h\.$/);
  assert.match(doing(t, t.calls[1].arr!.getTime() + 1000), /^Stands at Lisboa Oriente until/);
  assert.match(doing(t, ends + 1000), /^Arrived at Porto Campanhã at/);
  assert.deepEqual([leaves - 1, leaves + 60_000, t.calls[1].arr!.getTime() + 1, ends - 60_000, ends + 1].map((ms) => takenUpAt(t, ms)), [0, 1, 1, last - 1, last - 1]);
  assert.equal(whereIs(t, ends + 1).standing, true);
});

test.skipIf(!HAS)("every train of a day has a way on the map, and is on it where it calls", () => {
  const ways = new Ways(read<NetworkPaths>("network/paths.json"), read<Track>("assets/map/track.json")), all = ofDay();
  const trains = new Trains(all.map((t) => ({ key: String(t.number), says: "", colour: "", stops: t.calls.map((c) => c.station.id).join(), times: Float64Array.from(t.calls.flatMap(({ arr, dep }) => [arr?.getTime() ?? NaN, dep?.getTime() ?? NaN])) })), ways);
  for (const t of all) for (const c of [t.calls[0], t.calls[t.calls.length >> 1], t.calls.at(-1)!]) {
    const { at: p } = trains.one(String(t.number), (c.dep ?? c.arr)!.getTime())!;
    near(Math.hypot((p.lat - c.station.lat) * 111, (p.lon - c.station.lon) * 85), 0, 1.2, `${t.number} at ${c.station.name} (km)`);
  }
  assert.equal(trains.out(at("10:15"), 0).length, outAt(all, at("10:15")).length);
  const { trail, vel } = trains.one("123", at("10:15"), 10_000)!;
  assert.ok(vel > 30 && trail.length > 3 && trail.every((p, i) => !i || p.lat < trail[i - 1].lat), "it goes north, and has come from the south");
  assert.equal(trains.one("nothing", 0), null);
});

test("a place on a way, and what is before and after it", () => {
  const way = { lon: [0, 1, 1], lat: [0, 0, 2], m: [0, 100, 300], at: [0, 300] };
  assert.deepEqual([-5, 50, 100, 200, 900].map((m) => placeOn(way, m)), [{ lon: 0, lat: 0 }, { lon: 0.5, lat: 0 }, { lon: 1, lat: 0 }, { lon: 1, lat: 1 }, { lon: 1, lat: 2 }]);
  assert.deepEqual([50, 100, 300].map((m) => from(way, m)), [{ lon: [0.5, 1, 1], lat: [0, 0, 2] }, { lon: [1, 1], lat: [0, 2] }, { lon: [1], lat: [2] }]);
});

test("the whole earth fills what the words leave of a window, however it is shaped", () => {
  const half = (aspect: number, free: [number, number]) => Math.tan(Math.asin(R / (R + whole({ lat: 40, lon: -8 }, aspect, free).range))) / Math.tan((16 * Math.PI) / 180);
  near(half(1.6, [0.6, 1]), 0.96, 1e-9);
  near(half(1.6, [1, 1]), 1, 1e-9);
  near(half(0.5, [1, 0.6]), 0.5, 1e-9);
});

test("a film was taken by day wherever it was", () => {
  for (const [lat, lon] of [[36.9, 137.9], [46.4, 10], [38.8, -9.1]]) {
    const sun = sunFrom(hourAt(at("02:00"), lon, 11)), up = upAt(lat, lon).reduce((s, v, i) => s + v * sun[i], 0);
    assert.ok(up > 0.25, `${lat} ${lon}: ${up}`);
  }
});

test("every filmed ride has its line on the map, on a piece of country that is kept, and says what it is", () => {
  const lines = read<Record<string, [number[], number[]]>>("assets/map/films.json"), lands = Object.values(read<Record<string, { box: number[] }>>("assets/map/lands.json"));
  for (const id of readdirSync(new URL("../routes", import.meta.url)).filter((d) => existsSync(new URL(`../routes/${d}/meta.json`, import.meta.url)))) {
    const ride = rideOf({ id, route: parse(text(`routes/${id}/route.yaml`)), meta: read(`routes/${id}/meta.json`) }, "a train"), [lon, lat] = lines[id].map((v) => unstepped(v, 1e-5));
    const ends = [ride.stations[0], ride.stations.at(-1)!];
    ends.forEach((s, i) => near(Math.hypot((s.lat - lat.at(-i)!) * 111, (s.lon - lon.at(-i)!) * 80), 0, 1, `${id}, ${s.name} (km)`));
    assert.ok(ends.every((s) => s.end) && ride.stations.filter((s) => s.end).length === 2);
    assert.ok(lands.some(({ box }) => ride.stations.every((s) => inBox(box, s))), id);
    assert.ok(ride.km > 20 && ride.minutes > 20 && ride.stops >= 0 && ride.stops < ride.stations.length - 1);
    assert.ok(framing(ride.stations, 1.6, [0.5, 0.7], 40).range < 200);
  }
});

test("keys: in Watch and Cab rides the arrows go through what there is, Enter goes in and Escape out", () => {
  for (const screen of ["watch", "cab-rides"] as const) {
    assert.deepEqual(["ArrowDown", "ArrowUp", "Enter", "Escape"].map((key) => deedOf(screen, key)), ["next", "before", "open", "leave"]);
    assert.equal(deedOf(screen, "x"), null);
  }
  assert.deepEqual(["ArrowRight", "ArrowLeft", "c", "D", "+", "-"].map((key) => deedOf("watch", key)), ["later", "earlier", "view", "drive", "nearer", "further"]);
  for (const said of [SAID.watch, SAID["cab-rides"], ...Object.values(SAID_IN)]) assert.match(said, /esc back$/);
});

test("how far a film has come goes by its index, which has to come before its pictures", () => {
  const box = (type: string, size: number) => { const b = new Uint8Array(16); new DataView(b.buffer).setUint32(0, size); b.set([...type].map((c) => c.charCodeAt(0)), 4); return b; };
  assert.equal(indexEnd(new Uint8Array([...box("ftyp", 16), ...box("moov", 5000)])), 5016);
  assert.equal(indexEnd(new Uint8Array([...box("ftyp", 16)])), null);
  assert.throws(() => indexEnd(new Uint8Array([...box("ftyp", 16), ...box("mdat", 9e8)])), /faststart/);
  startsAs("film");
  told("service"); told("cab"); told("film", 0.5);
  const half = howFar();
  assert.equal(half.said, "Fetching the film…");
  assert.ok(half.share > 0.5 && half.share < 0.8);
  told("film", 1);
  assert.equal(howFar().share, 1);
});

test("a wait that is longer than the last one goes by how far it is", () => {
  near(leftOf(0.4, 8000, 2000), 12_000, 1);
  assert.ok(leftOf(0.4, 1000, 2000) < 1600);
});
