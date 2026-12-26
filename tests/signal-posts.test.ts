// Every signal of the network has its post beside the track it is for, and clear of
// every other.

import { test } from "vitest";
import assert from "node:assert/strict";

import { SectionTrack } from "../src/route/section-track.ts";
import { footOf } from "../src/route/signal-posts.ts";
import { openSignals, readJson, FILES } from "./sources.ts";

import type { NetworkPiece, RailwayNetwork } from "../schemas/types.js";

/** The widest train is 2.9 m; and what the narrowest place in a station leaves (m). */
const HALF_WIDE_M = 1.45, POST_M = 0.07;

test("no post stands in a train's way", async () => {
  const index: RailwayNetwork = readJson(`${FILES.network}/index.json`), { signals } = openSignals();
  const pieces: Promise<NetworkPiece>[] = [], track = new SectionTrack(index, (id) => { const piece = Promise.resolve(readJson(`${FILES.network}/pieces/${id}.json`) as NetworkPiece); pieces.push(piece); return piece; });
  for (const g of signals) track.at(g);
  await Promise.all(pieces);
  await new Promise((r) => setTimeout(r));
  const feet = signals.map((g) => footOf(track, g)!), clear = feet.filter((f) => f.clearM >= 1.95).length;
  assert.ok(feet.every(Boolean), "every signal has a place");
  const near = signals.flatMap((g, i) => (feet[i].clearM < HALF_WIDE_M + POST_M ? [`${g.kind} on ${g.section} at ${g.at}: ${feet[i].clearM.toFixed(2)} m`] : []));
  assert.deepEqual(near, []);
  assert.ok(clear > 0.99 * signals.length, `${clear} of ${signals.length} have room for the board too`);
}, 60_000);
