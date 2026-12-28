// The change between the film and the built world, frame by frame, without a screen.

import { describe, test } from "vitest";
import assert from "node:assert/strict";

import { createWindscreen } from "../src/route/windscreen.ts";

describe("the windscreen", () => {
  test("keeps the view there is until the one asked for can be seen", () => {
    const w = createWindscreen("film");
    w.ask();
    assert.deepEqual([w.shows, w.coming], ["film", "world"]);
    assert.equal(w.look(true, false), null);
    assert.equal(w.shows, "film");
    assert.equal(w.look(true, true), "world");
    assert.deepEqual([w.shows, w.coming], ["world", null]);
    assert.equal(w.look(true, true), null);
    w.ask();
    assert.equal(w.look(false, true), null);                 // still decoding
    assert.equal(w.look(true, true), "film");
  });

  test("stays as it is when asked twice, or when there is nothing to be had", () => {
    const w = createWindscreen("world");
    w.ask(); w.ask();
    assert.equal(w.look(true, true), null);
    w.ask(); w.stay();
    assert.equal(w.look(true, true), null);
    assert.equal(w.shows, "world");
  });

  test("goes back to the built world by itself where the film ends, ready or not", () => {
    const w = createWindscreen("world");
    w.ask(); w.look(true, true);
    assert.equal(w.look(null, false), "over");
    assert.equal(w.shows, "world");
    assert.equal(w.look(null, true), null);                  // said once
  });

  test("gives up on a film that ends before it is ready", () => {
    const w = createWindscreen("world");
    w.ask(); w.look(false, true);
    assert.equal(w.look(null, true), "over");
    assert.deepEqual([w.shows, w.coming], ["world", null]);
  });
});
