// What a Player has set is there at the next visit, and what cannot be read is as if nothing had been set.

import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vitest";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } });
/** As a page that is opened anew has them. */
const visit = () => { vi.resetModules(); return import("../src/shell/settings.ts"); };
const read = ({ settings: s }: Awaited<ReturnType<typeof visit>>) => ({ volume: s.volume, display: s.display, automatic: [...s.automatic] });
const FIRST = { volume: 10, display: true, automatic: [] };
beforeEach(() => kept.clear());

test("a new Player has it as loud as it goes, sees the display and does everything by hand", async () => {
  const page = await visit();
  assert.deepEqual(read(page), FIRST);
  assert.equal(page.settings.gain, 1);
});

test("what was set is there at the next visit", async () => {
  const page = await visit();
  page.setVolume(4);
  page.setDisplay(false);
  page.setAutomatic("vigilance", true);
  page.setAutomatic("protection", true);
  page.setAutomatic("vigilance", false);
  assert.deepEqual(read(await visit()), { volume: 4, display: false, automatic: ["protection"] });
});

test("the sound can be turned off and on with one key, and the next visit has it as loud as it was", async () => {
  const page = await visit();
  page.setVolume(6);
  page.toggleSound();
  assert.deepEqual([page.settings.volume, page.settings.gain], [0, 0]);
  assert.equal((await visit()).settings.volume, 6);
  page.toggleSound();
  assert.equal(page.settings.volume, 6);
  page.toggleSound();
  page.setVolume(7);
  assert.equal(page.settings.volume, 7, "to set it turns it on");
});

test("a volume of nothing is kept, and the key brings back a sound that is heard", async () => {
  const page = await visit();
  page.setVolume(3);
  page.setVolume(0);
  const next = await visit();
  assert.equal(next.settings.volume, 0);
  next.toggleSound();
  assert.equal(next.settings.volume, 10);
  page.toggleSound();
  assert.equal(page.settings.volume, 3);
});

test.each(["", "{", "null", "7", "[]", `"off"`, `{"volume":11}`, `{"volume":-1}`, `{"volume":2.5}`, `{"volume":"4"}`, `{"display":"hidden"}`, `{"automatic":"vigilance"}`, `{"automatic":["doors",null]}`])("an entry of %j gives what a new Player has", async (entry) => {
  kept.set("ensen-settings", entry);
  assert.deepEqual(read(await visit()), FIRST);
});

test("of an entry that is broken in one place the rest is kept", async () => {
  kept.set("ensen-settings", `{"volume":99,"display":false,"automatic":["wipers","vigilance"]}`);
  assert.deepEqual(read(await visit()), { volume: 10, display: false, automatic: ["vigilance"] });
});

test("who asked hears of every change, until they ask no more", async () => {
  const page = await visit();
  let heard = 0;
  const forget = page.onSet(() => { heard++; });
  page.setVolume(5);
  page.toggleSound();
  page.setDisplay(false);
  page.setAutomatic("protection", true);
  forget();
  page.setVolume(9);
  assert.equal(heard, 4);
});
