// The views from outside, on small made-up track: which side they take, what they keep out
// of, and how they get from one to the next. How they LOOK needs a browser.

import { test } from "vitest";
import assert from "node:assert/strict";
import * as THREE from "three";

import { Alignment, straightTrack } from "../src/route/alignment.ts";
import { CameraRig } from "../src/route/camera-rig.ts";
import { RAD, Sight, VIEWS, viewAfter, wayAt } from "../src/route/camera-views.ts";
import { Heaper, Standing, tracksBeside } from "../src/route/standing.ts";
import { Tunnels } from "../src/route/tunnels.ts";

import type { Around, Point, Pose, ViewName } from "../src/route/camera-views.ts";
import type { Bore } from "../src/route/tunnels.ts";

const LONG = 4000, line = new Alignment(straightTrack(LONG)), HAND = { spin: 0, lift: 0, scale: 1 }, DT = 1 / 30;
const same = (v: number) => Array.from({ length: 11 }, () => v);
const bore = (from: number, to: number): Bore => ({ kind: "arch", from, to, opens: [true, true], wired: true, left: same(0), right: same(0), z: same(0), roof: same(6.3) });

/** Houses as [from, to, left, right, high], in metres along the path, right of it and above the rail. */
type House = [number, number, number, number, number];
function world({ houses = [], ground = () => -0.85, bores = [], tracks = [] }: { houses?: House[]; ground?: (s: number, off: number) => number; bores?: Bore[]; tracks?: number[] } = {}): Around {
  const standing = new Standing();
  for (const [from, to, left, right, high] of houses) {
    const heap = new Heaper([from - 500, -right, to - 500, -left]);
    for (let x = from; x < to; x += 0.5) for (let off = left; off < right; off += 0.5) heap.put(x - 500, -off, null, high);
    for (const h of heap.done()) standing.add(h);
  }
  return { line, standing, tunnels: new Tunnels(line, bores), groundAt: ground, tracksAt: () => tracks, readyAt: () => true };
}
/** The Driver's eye. */
const seat = (s: number): Pose => ({ x: line.at(s).x - 1.5, y: 0.4, z: 2.7, yaw: 0, pitch: -0.1, fov: 58, far: 20 });

/** Drives on, and tells of every picture where the camera is: metres ahead of the nose, right of the track and above the rail. */
function ride(rig: CameraRig, from: number, seconds: number, velMs: number, see: (p: { a: number; r: number; u: number; s: number; pose: Pose; t: number }) => void = () => {}, trains: { x: number; y: number }[] = []): number {
  let s = from;
  for (let t = 0; t < seconds; t += DT) {
    s += velMs * DT;
    const pose = rig.step({ s, velMs }, DT, HAND, seat(s), () => trains);
    see({ a: pose.x - line.at(s).x, r: -pose.y, u: pose.z, s, pose, t });
  }
  return s;
}
const start = (around: Around, view: ViewName, s: number, velMs: number, trainM = 100, calm = false) => {
  const rig = new CameraRig(around, trainM, calm);
  rig.go(view, { s, velMs }, seat(s), true);
  return rig;
};
const inHouse = (houses: House[], { x, y, z }: Point) => houses.some(([from, to, left, right, high]) => x > from - 500 && x < to - 500 && -y > left && -y < right && z < high);

test("one key goes round the five views and the other way back", () => {
  const all = () => true, on = VIEWS.map((v) => viewAfter(v, 1, all));
  assert.deepEqual(on, ["ahead", "curb", "above", "driver", "behind"]);
  assert.deepEqual(on.map((v) => viewAfter(v, -1, all)), [...VIEWS]);
  const inTunnel = (v: ViewName) => v === "ahead" || v === "driver";
  assert.deepEqual([viewAfter("ahead", 1, inTunnel), viewAfter("driver", 1, inTunnel)], ["driver", "ahead"]);
});

test("each view is where it belongs, for a railcar and for a long train", () => {
  for (const trainM of [23.6, 107, 318]) {
    const place = (view: ViewName) => { let at = { a: 0, r: 0, u: 0, pose: seat(0) }; ride(start(world(), view, 1000, 0, trainM), 1000, 14, 0, (p) => { at = p; }); return at; };
    const behind = place("behind"), ahead = place("ahead"), curb = place("curb"), above = place("above");
    assert.ok(behind.a < -30 && behind.a > -70 && Math.abs(behind.r) > 5 && behind.u > 8, `behind ${behind.a}`);
    assert.ok(ahead.a > 8 && ahead.a < 20 && Math.abs(Math.abs(ahead.pose.yaw) - Math.PI) < 0.6, `ahead ${ahead.a}`);
    assert.ok(curb.a > 20 && curb.a < 30 && curb.u > 1.5 && curb.u < 4, `curb ${curb.a}`);
    const down = -above.pose.pitch / RAD, under = (a: number) => Math.atan2(above.u - 2, a - above.a) / RAD - down;
    assert.ok(down > 23 && down < 27, `the horizon is just over the picture: ${down.toFixed(0)} degrees down`);
    assert.ok(under(-trainM) < 23 && under(0) > -5, `the whole train is in its lower part: from ${under(0).toFixed(0)} to ${under(-trainM).toFixed(0)} degrees`);
    assert.ok(under(500) > -23, "and so is the line half a kilometre ahead");
  }
});

test("the side is the one without houses, and no camera is ever in one", () => {
  for (const [side, houses] of [[-1, [[500, 3000, 4, 30, 14]]], [1, [[500, 3000, -30, -4, 14]]]] as [number, House[]][]) {
    for (const view of ["behind", "ahead", "curb"] as const) {
      const around = world({ houses });
      ride(start(around, view, 1000, 25), 1000, 12, 25, ({ r, pose }) => {
        assert.ok(r * side > 0, `${view} is ${r.toFixed(1)} m to the right`);
        assert.ok(!inHouse(houses, pose));
      });
    }
  }
});

test("it goes over to the other side before a row of houses begins", () => {
  const houses: House[] = [[1400, 2600, 4, 30, 14]], around = world({ houses });
  let before = NaN, first = 0, sharpest = 0;
  ride(start(around, "behind", 1000, 25), 1000, 30, 25, ({ a, r, s, pose }) => {
    if (Number.isNaN(before)) first = r;
    assert.ok(!inHouse(houses, pose), `in a house at ${s.toFixed(0)} m`);
    if (s + a > 1400 && s + a < 2300) assert.ok(r < 4, "still on the side of the houses");
    sharpest = Math.max(sharpest, Math.abs(r - before) || 0);
    before = r;
  });
  assert.ok(first > 5, "it began on that side");
  assert.ok(sharpest < 0.5, `it glides over: ${sharpest.toFixed(2)} m in a picture`);
});

test("it is never in the ground, however that lies", () => {
  // Cuttings and banks that come and go on both sides.
  const ground = (s: number, off: number) => -0.85 + Math.max(0, Math.abs(off) - 4) * (0.8 + 0.8 * Math.sin(s / 90 + (off > 0 ? 0 : 1.7)));
  for (const view of ["behind", "ahead", "curb", "above"] as const) {
    ride(start(world({ ground }), view, 1000, 20), 1000, 30, 20, ({ pose, s }) => {
      const at = line.locate(pose.x, pose.y);
      assert.ok(pose.z > ground(at.s, at.off) + 0.5, `${view} at ${s.toFixed(0)} m`);
    });
  }
});

test("a bridge over the line is gone over, not through", () => {
  const houses: House[] = [[1500, 1512, -40, 40, 8.5]], around = world();
  const heap = new Heaper([1000, -40, 1012, 40]);
  for (let x = 1000; x < 1012; x += 0.5) for (let y = -40; y < 40; y += 0.5) heap.put(x, y, 6.5, 8.5);
  for (const h of heap.done()) around.standing.add(h);
  let highest = 0;
  ride(start(around, "behind", 1300, 25), 1300, 14, 25, ({ pose }) => { assert.ok(!inHouse(houses, pose)); highest = Math.max(highest, pose.z); });
  assert.ok(highest < 13);
});

test("under the roof of a station it is held low, where the train can be seen", () => {
  const around = world(), heap = new Heaper([500, -12, 900, 12]);
  for (let x = 500; x < 900; x += 0.5) for (let y = -11; y < 11; y += 0.5) heap.put(x, y, 6.5, 7);
  for (const h of heap.done()) around.standing.add(h);
  ride(start(around, "behind", 1200, 0), 1200, 3, 0, ({ u }) => assert.ok(u < 4, `${u.toFixed(1)} m up`));
});

test("at the curb it stands still until the train has gone by, then takes a place further on, never on a track", () => {
  const places = new Map<string, number>(), around = world({ tracks: [-12, 12] });
  ride(start(around, "curb", 1000, 25), 1000, 40, 25, ({ pose, a, r }) => {
    const key = `${pose.x.toFixed(2)} ${pose.y.toFixed(2)}`;
    places.set(key, Math.min(places.get(key) ?? Infinity, a));
    assert.ok([-12, 0, 12].every((track) => Math.abs(r - track) > 2.4), `on a track ${r} m to the right`);
  });
  const gone = [...places.values()].slice(0, -1);
  assert.ok(places.size >= 4 && places.size <= 9, `${places.size} places`);
  for (const a of gone) assert.ok(a < -100 - 42 && a > -100 - 42 - 25, `left ${a.toFixed(0)} m from the nose`);
});

test("Ahead makes room for a train on the track it goes along", () => {
  const houses: House[] = [[0, 4500, -30, -4, 14]], around = world({ houses, tracks: [5.5, 8] }), rig = start(around, "ahead", 1000, 20);
  let last = 0;
  const s = ride(rig, 1000, 4, 20, ({ r }) => { last = r; });
  assert.ok(last > 4, "the houses leave it the other track's side");
  let r = 0, u = 0;
  ride(rig, s, 4, 20, (p) => { ({ r, u } = p); }, Array.from({ length: 5 }, (_, i) => ({ x: line.at(s + 220 + 25 * i).x, y: -last })));
  assert.ok(u > 6 || Math.abs(r - last) > 3, `and it goes out of its way: ${(r - last).toFixed(1)} m aside, ${u.toFixed(1)} m up`);
});

test("every flight is smooth, and goes through no train, no house and no ground", () => {
  const houses: House[] = [[900, 1300, 14, 40, 17], [940, 1200, -60, -16, 24]], around = world({ houses }), sight = new Sight(around);
  for (const velMs of [0, 30]) for (const trainM of [23.6, 318]) for (const from of VIEWS) for (const to of VIEWS) {
    if (from === to) continue;
    const rig = start(around, from, 1000, velMs, trainM), s0 = from === "driver" ? 1000 : ride(rig, 1000, 2, velMs), at = `${from} to ${to}, ${velMs} m/s, ${trainM} m`;
    let before: { a: number; r: number; u: number } | null = null, flew = false;
    rig.go(to, { s: s0, velMs }, seat(s0));
    assert.ok(rig.flying, `${at}: a cut`);
    ride(rig, s0, 5, velMs, ({ a, r, u, s, pose }) => {
      flew ||= rig.flying;
      assert.ok(!inHouse(houses, pose), `${at}: in a house`);
      assert.ok(u > 0, `${at}: in the ground`);
      if (Math.abs(r) < 1.6 && u < 4.2 && a < 0 && a > -trainM) assert.ok(a > -2.5 && rig.aboard, `${at}: in the train, ${a.toFixed(1)} m from its nose`);
      const within = (p: { a: number; r: number; u: number }) => p.a < 0 && p.a > -trainM && Math.abs(p.r) < 1.6 && p.u < 4.4;
      if (before && within(before) !== within({ a, r, u })) assert.ok(Math.max(a, before.a) > 0, `${at}: through a wall of the cab, ${a.toFixed(1)} m from the nose, ${u.toFixed(1)} m up`);
      if (before && rig.flying) assert.ok(Math.hypot(a - before.a, r - before.r, u - before.u) < 10 + 0.03 * trainM, `${at}: jumps ${Math.hypot(a - before.a, r - before.r, u - before.u).toFixed(1)} m`);
      before = { a, r, u };
      if (!rig.flying && to !== "driver" && to !== "curb") assert.ok(pose.z >= sight.clearAt(sight.spot(pose, s)) - 0.01);
    });
    assert.ok(flew && !rig.flying);
  }
});

test("in a tunnel it flies out of the cab inside the bore", () => {
  const rig = new CameraRig(world({ ground: () => 40, bores: [bore(600, 3500)] }), 107, false);
  rig.go("ahead", { s: 1500, velMs: 15 }, seat(1500));
  assert.ok(rig.flying);
  ride(rig, 1500, 3, 15, ({ r, u }) => assert.ok(Math.abs(r) < 2.4 && u > 0.5 && u < 5.5, `${r.toFixed(1)} right, ${u.toFixed(1)} up`));
});

test("with less motion asked for, every change is a cut", () => {
  const rig = start(world(), "behind", 1000, 20, 100, true), s = ride(rig, 1000, 1, 20);
  rig.go("ahead", { s, velMs: 20 }, seat(s));
  assert.ok(!rig.flying);
});

test("a train is seen into a long tunnel from behind, and in it from ahead", () => {
  const T = [1300, 2100], hill = (s: number) => (s > T[0] && s < T[1] ? 40 : -0.85), around = world({ ground: hill, bores: [bore(T[0], T[1])] });
  for (const view of ["behind", "ahead", "curb", "above"] as const) {
    const rig = start(around, view, 1000, 25), shown = new Set<ViewName>();
    assert.equal(rig.works(view, { s: 1700, velMs: 25 }), view === "ahead");
    let deep = 0;
    ride(rig, 1000, 62, 25, ({ pose, r, u, s }) => {
      shown.add(rig.shown);
      const at = line.locate(pose.x, pose.y).s;
      if (at > T[0] + 1 && at < T[1] - 1) {
        const inside = Math.abs(r) < 2.6 && u > 0 && u < 6.3;
        if (inside) deep++;
        assert.ok(inside || u > 40, `${view}: in the hill at ${s.toFixed(0)} m, ${r.toFixed(1)} right and ${u.toFixed(1)} up`);
      }
    });
    assert.ok(deep > 300, `${view}: ${deep} pictures inside`);
    assert.equal(rig.shown, view, "and back again after it");
    assert.deepEqual([...shown], view === "ahead" ? ["ahead"] : view === "behind" ? ["behind", "ahead"] : [view, "behind", "ahead"]);
  }
});

test("a camera swings through a kink in the track, and does not copy it", () => {
  const bent = new Alignment({ path: Array.from({ length: 401 }, (_, i) => [i * 5, i > 200 ? (i - 200) * 0.5 : 0]).flat(), pathZ: new Array(401).fill(0), fit: [[0, 0], [1, 1]], ground: { rowM: 10, across: [-1, 1], z: [0, 0] } });
  let most = 0;
  for (let s = 900; s < 1100; s++) most = Math.max(most, Math.abs(wayAt(bent, s + 1, 50).way - wayAt(bent, s, 50).way));
  assert.ok(most < 0.004, `${most} in a metre`);
});

test("what stands there is read off its faces: a house down to the ground, a roof on posts not", () => {
  const box = new THREE.BoxGeometry(12, 9, 8).translate(0, 4.5, 0), centre = { x: 100, y: 200, z: 50 }, house = new Heaper([60, 160, 140, 240]);
  house.faces(box, centre, true);
  const standing = new Standing();
  for (const h of house.done()) standing.add(h);
  assert.equal(standing.topAt(100, 200, 51), 59);
  assert.equal(standing.topAt(100, 200, 60), -Infinity, "over it");
  assert.equal(standing.topAt(100, 208, 51), -Infinity, "beside it");
  house.under([94, 196, 106, 196, 106, 204, 94, 204], 57);
  assert.equal(standing.topAt(100, 200, 51), -Infinity, "under a roof");
  assert.equal(standing.topAt(100, 200, 58), 59);
});

test("other tracks are told of by how far right of ours they run", () => {
  const points = Array.from({ length: 100 }, (_, i) => [i * 5, 4]).flat(), rows = tracksBeside(line, [{ points, z: new Array(100).fill(0) }, { points: points.map((v, i) => (i % 2 ? 9 : v)), z: new Array(100).fill(7) }]);
  assert.deepEqual([...new Set(rows.get(60))], [-4]);
});
