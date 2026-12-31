// When the menu's music begins, in a page that is made up: a browser lets it sound after some
// keys and not after others.

import assert from "node:assert/strict";
import { test, vi } from "vitest";

import type { Timetable } from "../schemas/types.js";

test("the music asks at every key until the browser lets it sound, and then begins once", async () => {
  let lets = false, asked = 0;
  const contexts: { state: string }[] = [];
  /** Takes all that is done with a part of a sound. */
  const part: unknown = new Proxy(() => {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : part), set: () => true, apply: () => part });
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
  vi.stubGlobal("Audio", class { play() { asked++; return lets ? Promise.resolve() : Promise.reject(new DOMException("not yet", "NotAllowedError")); } });
  vi.stubGlobal("AudioContext", class {
    constructor() { const own = { state: "running", currentTime: 0, close() { own.state = "closed"; } }; contexts.push(own); return new Proxy(own, { get: (it, key) => (key in it ? it[key as keyof typeof it] : part) }); }
  });
  const music = await import("../src/shell/music.ts"), key = async () => { music.touch(); await vi.advanceTimersByTimeAsync(3000); };

  music.useTimetable({ trips: [], stations: [], assignments: {}, calendars: {} } as unknown as Timetable);
  await key();
  await key();
  assert.deepEqual([asked, contexts.length], [2, 0]);
  lets = true;
  await key();
  await key();
  assert.deepEqual([asked, contexts.length], [3, 1]);
  music.toggle();
  await vi.advanceTimersByTimeAsync(3000);
  assert.equal(contexts[0].state, "closed");
  music.toggle();
  await vi.advanceTimersByTimeAsync(3000);
  assert.deepEqual([asked, contexts.length, contexts[1].state], [3, 2, "running"]);
  music.end();
});
