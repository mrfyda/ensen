// Where the traffic's places are in the world: two sections of a line that runs due
// east, the second mapped the other way about, with a tunnel from one into the other.

import { test } from "vitest";
import assert from "node:assert/strict";

import { SectionTrack } from "../src/route/section-track.ts";

import type { NetworkPiece } from "../schemas/types.js";

const pack = (metres: number[]) => {
  const mm = metres.map((v) => Math.round(v * 1000)), steps = mm.map((v, i) => (i ? v - mm[i - 1] : v));
  return steps.map((v, i) => (i > 1 ? v - steps[i - 1] : v));
};
const line = (id: number, x: number[], north: number, tunnels?: number[][]) => ({ id, joints: [id, id + 1], x: pack(x), y: pack(x.map(() => north)), z: pack(x.map((v) => 50 + v / 100)), kind: "running" as const, ...(tunnels ? { tunnels } : {}) });
const PIECES: Record<string, NetworkPiece> = {
  a: { id: "a", lines: [], sections: [line(1, [0, 100, 200], 0, [[150, 200]]), line(2, [400, 300, 200], 0, [[140, 200]])] },
  b: { id: "b", lines: [], sections: [line(3, [0, 200, 400], 4)] },
} as never;
const network = () => new SectionTrack({ pieces: [{ id: "a", first: 1, sections: 2 }, { id: "b", first: 3, sections: 1 }] } as never, async (id) => PIECES[id]);
const loaded = async () => {
  const track = network();
  assert.equal(track.at({ section: 1, at: 0 }), null, "its piece is only now asked for");
  track.at({ section: 3, at: 0 });
  await new Promise((r) => setTimeout(r));
  return track;
};

test("a place is on the rails of its section, whichever way that is mapped, and runs straight on past its end", async () => {
  const track = await loaded();
  assert.deepEqual(track.at({ section: 1, at: 150 }), { x: 150, y: 0, z: 51.5 });
  assert.deepEqual(track.at({ section: 2, at: 50 }), { x: 350, y: 0, z: 53.5 });
  assert.equal(track.at({ section: 2, at: -30 })!.x, 430);
});

test("it is dark in a tunnel, darkest where two sections meet inside it", async () => {
  const track = await loaded(), dark = (section: number, at: number) => track.dark({ section, at });
  assert.equal(dark(1, 100), 0);
  assert.ok(dark(1, 155) > 0.3 && dark(1, 155) < 0.6, "daylight comes in at the mouth");
  assert.ok(dark(1, 199) > 0.99 && dark(2, 199) > 0.99, "and not from where it goes on");
});

test("a post knows how near the next track is", async () => {
  const track = await loaded();
  assert.equal(track.clearance(100, 1.5, 4), 1.5);
  assert.equal(track.clearance(100, 2.4, 4), 1.6);
  assert.equal(track.clearance(100, -9, 4), 4, "nothing within reach");
});
