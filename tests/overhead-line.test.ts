// Where masts stand and wires run, on small made-up track.

import { test } from "vitest";
import assert from "node:assert/strict";

import { Alignment, straightTrack } from "../src/route/alignment.ts";
import { createOverheadLine, longestSpan, rowPlaces, supports } from "../src/route/overhead-line.ts";
import { Tunnels } from "../src/route/tunnels.ts";
import type { TrackPlan } from "../src/route/alignment.ts";

const wired = (...offs: number[]) => offs.map((off) => ({ off, wired: true }));

test("double track has a mast outside each track and none between", () => {
  const { masts, arms, hung } = supports(wired(0, 4.3));
  assert.deepEqual(masts, [-3.2, 7.5]);
  assert.deepEqual(arms, [{ mast: -3.2, track: 0 }, { mast: 7.5, track: 1 }]);
  assert.equal(hung.length, 0);
});

test("single track has its masts on the left", () => {
  assert.deepEqual(supports(wired(0)).masts, [-3.2]);
});

test("three tracks side by side hang between two masts, or from a beam where two would", () => {
  const { masts, arms, hung } = supports(wired(0, 4.3, 8.6));
  assert.deepEqual(masts, [-3.2, 11.8]);
  assert.equal(arms.length, 0);
  assert.deepEqual(hung, [{ from: -3.2, to: 11.8, tracks: [0, 1, 2] }]);
  assert.deepEqual(supports(wired(0, 4.3), [], true).hung, [{ from: -3.2, to: 7.5, tracks: [0, 1] }]);
});

test("a track with no wires gets no mast, but is still kept clear of", () => {
  assert.deepEqual(supports([{ off: 0, wired: false }]).masts, []);
  const { masts, arms } = supports([{ off: -4, wired: false }, { off: 0, wired: true }]);
  assert.deepEqual([masts, arms], [[3.2], [{ mast: 3.2, track: 1 }]]);
});

test("tracks either side of an island platform share a mast in its middle", () => {
  const { masts, arms } = supports(wired(0, 4.3, 14.3, 18.6), [{ from: 6.1, to: 12.5 }]);
  assert.deepEqual([masts.length, masts[0], masts[2]], [3, -3.2, 21.8]);
  assert.ok(masts[1] >= 6.1 + 1.5 && masts[1] <= 12.5 - 1.5);
  assert.equal(new Set(arms.map((a) => a.track)).size, 4);
});

test("whatever the tracks and platforms, every wired track is held and every mast stands clear", () => {
  let seed = 7;
  const rnd = (a: number, b: number) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
  for (let k = 0; k < 3000; k++) {
    const tracks: { off: number; wired: boolean }[] = [], platforms: { from: number; to: number }[] = [];
    let off = rnd(-30, 0);
    for (let i = 0; i < rnd(1, 9); i++) {
      tracks.push({ off, wired: rnd(0, 1) < 0.8 });
      const gap = rnd(0, 1) < 0.7 ? rnd(0.3, 6) : rnd(6, 16);
      if (gap > 8) platforms.push({ from: off + 1.78, to: off + gap - 1.78 });
      off += gap;
    }
    const { masts, arms, hung } = supports(tracks, platforms, k % 2 === 1);
    const held = [...arms.map((a) => a.track), ...hung.flatMap((h) => h.tracks)].sort((a, b) => a - b);
    assert.deepEqual(held, tracks.flatMap((t, i) => (t.wired ? [i] : [])));
    for (const m of masts) {
      for (const t of tracks) assert.ok(Math.abs(t.off - m) >= 2.9 - 1e-9, `mast at ${m} beside track at ${t.off}`);
      for (const p of platforms) for (const edge of [p.from, p.to]) assert.ok(m < p.from || m > p.to || Math.abs(edge - m) >= 1.5 - 1e-9);
    }
    for (const h of hung) assert.ok(h.tracks.every((i) => tracks[i].off > h.from && tracks[i].off < h.to));
  }
});

test("masts stand closer together on curves and bridges", () => {
  assert.deepEqual([longestSpan(1e6, false), longestSpan(600, false), longestSpan(300, false), longestSpan(1e6, true)], [50, 40, 30, 20]);
});

test("rows keep to the fixed places and never stand further apart than allowed", () => {
  const longest = (s: number) => (s > 200 && s < 400 ? 30 : 50), rows = rowPlaces([0, 5, 333, 1000], longest);
  assert.ok(rows.includes(0) && !rows.includes(5) && rows.includes(333) && rows.at(-1) === 1000);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i] - rows[i - 1] > 5 && rows[i] - rows[i - 1] <= 50 + 1e-9);
});

const beside = (y: number, from: number, to: number) => {
  const points: number[] = [], z: number[] = [];
  for (let x = from; x <= to; x += 5) { points.push(x, y); z.push(0); }
  return { main: true, points, z };
};
const plan = (over: Partial<TrackPlan> = {}): TrackPlan => ({ ...straightTrack(1000), ...over });
const overhead = (p: TrackPlan) => { const line = new Alignment(p); return createOverheadLine(line, p, new Tunnels(line, p.tunnels), 5.4, 0); };
const drawn = (p: TrackPlan, from: number, to: number) => {
  const line = new Alignment(p), { frame, wire } = createOverheadLine(line, p, new Tunnels(line, p.tunnels), 5.4, 0).build(from, to, { x: 0, y: 0, z: 0 });
  const xs = (g: { getAttribute(name: string): { count: number; getX(i: number): number } }) => { const a = g.getAttribute("position"); return Array.from({ length: a.count }, (_, i) => a.getX(i)); };
  return { frame, wires: xs(wire.geometry(1)) };
};

test("the wire ends at a mast where the electrified track does, and nothing stands beyond", () => {
  const p = plan({ pathWires: [[0, 200, 25000]] }), line = new Alignment(p), { rows } = createOverheadLine(line, p, new Tunnels(line, p.tunnels), 5.4, 0);
  const end = line.along[200], last = rows.filter((r) => r.met.some((m) => m.wired)).at(-1)!;
  assert.ok(end - last.s < 1, `wired to ${end} m, last mast at ${last.s} m`);
  const { frame, wires } = drawn(p, end + 1, line.length);
  assert.ok(frame.empty && !wires.length);
});

test("where the plan says nothing of wires every track has them; where it does, only those it names", () => {
  const tracks = [beside(4.3, 0, 500)], at = 700;         // our path starts at x = -500
  const row = (p: TrackPlan) => overhead(p).rows.find((r) => r.s > at)!.met.map((m) => m.wired);
  assert.deepEqual(row(plan({ tracks })), [true, true]);
  assert.deepEqual(row(plan({ tracks, pathWires: [[0, 499, 25000]] })), [false, true]);
});

test("a siding's wire joins the main one at its switch, with no mast of its own there", () => {
  const siding = beside(0, 115, 315);
  siding.points = siding.points.map((v, i) => (i % 2 ? Math.min(4.5, (siding.points[i - 1] - 115) * 0.09) : v));
  const p = plan({ tracks: [{ ...siding, wires: [[0, siding.z.length - 1, 25000]] }], pathWires: [[0, 499, 25000]] });
  const { rows } = overhead(p), start = 615;
  assert.ok(!rows.some((r) => Math.abs(r.s - start) < 5));
  const lone = drawn({ ...p, tracks: [] }, 550, 650).wires.length;
  assert.ok(drawn(p, 550, 650).wires.length > lone);
});

test("masts stand on a deck's edge, off the tracks of other heights, and somewhere at all beside a platform on a deck", () => {
  const on = (off: number, deck = true) => ({ off, wired: true, deck });
  const [mast] = supports([on(0)]).masts;
  assert.ok(Math.abs(mast) >= 2.9 && Math.abs(mast) <= 3.3, `a mast ${mast} m from the only track of a bridge`);
  assert.ok(supports([on(0)], [{ from: -6, to: -1.6 }, { from: 1.6, to: 6 }]).arms.length === 1, "between two platforms on a bridge");
  // A lower track passes where the mast would stand.
  const clear = supports([on(0, false)], [], false, [{ from: -6, to: -2 }]).masts;
  assert.ok(clear.every((m) => m <= -6 || m >= -2), `masts at ${clear}`);
});

test("no mast stands in the room of a train on a track that crosses at a slant", () => {
  const slope = Math.tan(Math.PI / 3), slanting = (at: number) => { const points: number[] = [], z: number[] = []; for (let v = -30; v <= 30; v += 4) { points.push(at + v / slope, v); z.push(0); } return { main: false, points, z, wires: [] }; };
  const tracks = Array.from({ length: 9 }, (_, i) => slanting(-200 + 48.5 * i)), over = overhead(plan({ tracks, pathWires: [[0, 199, 25000]] }));
  let masts = 0;
  for (const row of over.rows) for (const { masts: here } of over.held(row)) for (const m of here) {
    const x = row.x + Math.sin(row.heading) * m, y = row.y - Math.cos(row.heading) * m;
    for (let i = 0; i < 9; i++) assert.ok(Math.abs((x - (-200 + 48.5 * i)) * Math.sin(Math.PI / 3) - y * Math.cos(Math.PI / 3)) >= 2.09, `a mast at ${x.toFixed(1)}, ${y.toFixed(1)}`);
    masts++;
  }
  assert.ok(masts > 10);
});

test("a row whose mast would stand on a road is moved beside it", () => {
  const p = plan({ pathWires: [[0, 199, 25000]] }), line = new Alignment(p), rows = (onRoad?: (x: number, y: number) => boolean) => createOverheadLine(line, p, new Tunnels(line, p.tunnels), 5.4, 0, [], onRoad).rows;
  const at = rows()[4].x, road = (x: number) => Math.abs(x - at) < 4.5, moved = rows(road);
  assert.equal(moved.length, rows().length);
  assert.ok(!moved.some((r) => road(r.x)) && Math.abs(moved[4].x - at) < 7);
  assert.equal(moved[3].x, rows()[3].x);
});

test("two tracks at different heights have masts of their own, and wires under a low bridge hang from it", () => {
  const own = straightTrack(1000), wires: [number, number, number][] = [[0, own.pathZ.length - 1, 25000]], beside = { points: own.path.map((v: number, i: number) => (i % 2 ? v - 4 : v)), z: own.pathZ.map((v: number) => v + 7.4), wires, main: true };
  const line = new Alignment(own), over = createOverheadLine(line, { ...own, pathWires: wires, tracks: [beside], bridges: [{ points: beside.points, z: beside.z }] } as never, new Tunnels(line), 5.4, 0);
  const row = over.rows.find((r) => r.s > 300 && r.met.length === 2)!, levels = over.held(row);
  assert.equal(levels.length, 2);
  const [low, up] = levels;
  assert.ok(low.under.length === 1 && !low.arms.length, "the lower wire hangs from the bridge");
  assert.ok(up.arms.length === 1 && up.masts.every((m) => Math.abs(m - row.met[up.tracks[0]].off) < 3.4), "the upper one is held from its own deck");
});
