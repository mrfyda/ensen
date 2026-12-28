// The sound of a drive: nothing is heard that does not happen, every wheel strikes every gap, the
// listener is where the picture is taken from, and what the game itself says is always heard.
// How it sounds, no test can tell.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";

import { networkTrackOnDisk, ROOT } from "./sound-helpers.ts";
import { drive, engineOf, level, RATE, voiced, world } from "./sound-helpers.ts";
import { filmMarks } from "../src/content/film-way.ts";
import { profileProblems } from "../src/content/content-invariants.ts";
import { filmedTrack } from "../src/content/timetabled-service.ts";
import { createAlerts } from "../src/media/sound/alerts.ts";
import { revsAt } from "../src/media/sound/diesel.ts";
import { frogM } from "../src/media/sound/rolling.ts";
import { CAMERAS } from "../src/media/sound/standard-run.ts";
import { BLOCK, Stage } from "../src/media/sound/stage.ts";
import { SOUND_MS } from "../src/media/sound/scene.ts";
import { soundTrain } from "../src/media/sound/train.ts";
import { filmedWorld, networkWorld } from "../src/media/sound/world.ts";
import { createEngineCoordinate } from "../src/engine/engine-coordinate.ts";
import { HOLD_NOTCH } from "../src/engine/train-physics.ts";
import { loadProfile, loadRouteConfig, loadTelemetry, must } from "./helpers.ts";

import type { Ear, Other } from "../src/media/sound/scene.ts";

const TRAINS = readdirSync(path.join(ROOT, "trains")).filter((id) => existsSync(path.join(ROOT, "trains", id, "profile.yaml")));
const CAB: Ear = { inCab: true, aheadM: -2, rightM: 0, upM: 2.6, yaw: 0 }, BESIDE = CAMERAS.side, ELECTRIC = "cp-uqe-3500", DIESEL = "cp-udd-450";

describe("the train that is heard", () => {
  it("has its axles where the profile has them, under every car, for as many Units as are coupled", () => {
    const one = soundTrain(loadProfile(ELECTRIC)), two = soundTrain(loadProfile(ELECTRIC), 2);
    assert.deepEqual([one.bogies.length, one.cars.length, one.bogies.filter((b) => b.driven).length], [8, 4, 4]);
    assert.deepEqual(one.bogies[1].axlesM.map((m) => +m.toFixed(3)), [22.225, 24.675]);
    assert.ok(Math.abs(two.lengthM - 2 * one.lengthM) < 1e-9 && Math.abs(two.bogies[8].behindM - one.lengthM - one.bogies[0].behindM) < 1e-9);
    // Four cars that share five bogies, and a locomotive's ahead of its coaches'.
    assert.equal(soundTrain(loadProfile("cp-ume-3400")).bogies.length, 5);
    assert.deepEqual(soundTrain(loadProfile("cp-le-5600")).bogies.map((b) => b.driven), [true, true, ...Array(12).fill(false)]);
  });

  it("is of its own kind for every train, and the profiles hold together", () => {
    for (const id of TRAINS) {
      const profile = loadProfile(id);
      assert.deepEqual(profileProblems(profile, { id }), [], id);
      assert.ok(profile.sound.heldAgainst.length > 20, id);
    }
    const profile = loadProfile(ELECTRIC), said = (more: object) => profileProblems({ ...profile, ...more }).join();
    assert.match(said({ cars: profile.cars.slice(1) }), /the cars come to/);
    assert.match(said({ sound: { ...profile.sound, motors: undefined } }), /exactly one of motors/);
  });
});

describe("at a stand", () => {
  for (const id of [ELECTRIC, DIESEL]) it(`${id}: the brakes are silent however hard they are held, in the cab and beside it`, () => {
    for (const ear of [CAB, BESIDE]) {
      const { core, both } = drive(id, world(), 14, () => ({ notch: HOLD_NOTCH, velMs: 0, ear }));
      assert.deepEqual(core.brakes.told, []);
      assert.equal(core.hits.count, 0);
      assert.ok(Math.abs(both(2, 5) - both(10, 13)) < 1.5, "what hums or idles stays as it is");
    }
  });

  it("a stop is told once, and then nothing but the compressor, when it is due", () => {
    const { core } = drive(ELECTRIC, world(), 30, (s) => ({ notch: s < 14 ? -2 : HOLD_NOTCH, velMs: Math.max(0, 12 - s) }));
    assert.equal(core.brakes.told.filter((t) => t === "stop").length, 1);
    assert.deepEqual(core.brakes.told.slice(core.brakes.told.indexOf("stop") + 1).filter((t) => t !== "compressor"), ["air"], "the one move of the handle");
  });
});

describe("brakes and handle", () => {
  it("let air out when the handle moves, and not while it stays", () => {
    const { core } = drive(ELECTRIC, world(), 12, (s) => ({ notch: s < 3 ? 0 : s < 8 ? -2 : 0, velMs: 20 }));
    assert.deepEqual(core.brakes.told, ["air", "release"]);
  });
  it("dump the pipe once in an emergency", () => {
    const { core } = drive(ELECTRIC, world(), 6, (s) => ({ notch: s < 2 ? 0 : -5, velMs: 20 }));
    assert.deepEqual(core.brakes.told, ["dump"]);
  });
  it("squeal, if at all, only just before the stop", () => {
    const { core } = drive(ELECTRIC, world(), 10, (s) => ({ notch: -2, velMs: Math.max(0, 12 - s) }));
    assert.ok(!core.brakes.told.includes("squeal") && !core.brakes.told.includes("stop"));
  });
  it("turn a diesel by the handle and its gear, not by the speed alone", () => {
    const e = engineOf(DIESEL);
    assert.equal(revsAt(e, 0, 0), e.rpm[0]);
    assert.equal(revsAt(e, 0, 110), e.rpm[0], "it runs along at its idling speed");
    assert.ok(revsAt(e, 4, 44) > revsAt(e, 4, 2), "it climbs through a stage");
    assert.ok(revsAt(e, 4, 46) < revsAt(e, 4, 44), "and falls back at the change");
    assert.ok(revsAt(e, 2, 30) < revsAt(e, 4, 30));
    const { core } = drive(DIESEL, world(), 9, (s) => ({ notch: s < 1 ? HOLD_NOTCH : 4, velMs: Math.max(0, s - 1) * 0.6 }));
    assert.ok(core.diesel!.revs > 1200, `at a stand it is up before the train is: ${core.diesel!.revs}`);
  });
});

describe("the track", () => {
  it("strikes every gap with every axle, and the frog of a switch before or after its points", () => {
    const frog = frogM(1.668), { core } = drive(ELECTRIC, world({ switches: [{ atM: 40, facing: true }, { atM: 100, facing: false }], joints: [{ fromM: 150, toM: 186, everyM: 18 }] }), 16, () => ({ notch: 0, velMs: 20 }));
    assert.ok(frog > 26.5 && frog < 27.5);
    assert.equal(core.hits.count, 16 * 4 + 16 * 3);
    // The nose has gone 85 m: the first axles have met the frog that comes before the second switch's points.
    const early = drive(ELECTRIC, world({ switches: [{ atM: 100, facing: false }] }), 4.2, () => ({ notch: 0, velMs: 20 })).core.hits.count;
    assert.ok(early > 0 && early < 16);
  });

  it("strikes nothing on the way to where the train is put, and what lies ahead of there again", () => {
    const w = world({ switches: [{ atM: 60, facing: true }, { atM: 300, facing: true }] });
    // Driven to 100 m; put back to 95, a little, as after an overrun, with its brakes on; then to 250; then on.
    const at = (s: number) => (s < 5 ? { notch: 0, velMs: 20 } : { notch: HOLD_NOTCH, velMs: 0 });
    const { core, run } = drive(ELECTRIC, w, 5, at), before = core.hits.count, told = core.brakes.told.length;
    core.put(95); run(3, () => ({ notch: HOLD_NOTCH, velMs: 0 }), 95);
    assert.deepEqual([core.hits.count, core.brakes.told.length], [before, told], "a train that is put somewhere has not braked");
    core.put(250); run(2, () => ({ notch: HOLD_NOTCH, velMs: 0 }), 250);
    assert.equal(core.hits.count, before);
    core.put(0); run(8, () => ({ notch: 0, velMs: 20 }), 0);
    assert.ok(core.hits.count >= before * 1.5, "the first switch strikes again");
  });

  it("gives more of the wheels back in a tunnel", () => {
    const { both } = drive(ELECTRIC, world({ rooms: [{ fromM: 100, toM: 500, kind: "tunnel" }] }), 9, () => ({ notch: 0, velMs: 25 }));
    assert.ok(both(7, 9) > both(1, 3) + 1.5);
  });
});

describe("the listener", () => {
  it("goes over from the cab to the camera in a fraction of a second, and hears the train where it is seen", () => {
    const at = (s: number) => ({ notch: 0, velMs: 25, ear: s < 3 ? CAB : s < 6 ? BESIDE : { ...BESIDE, rightM: -BESIDE.rightM, yaw: -BESIDE.yaw, aheadM: 30 } }), { core, l, r } = drive(ELECTRIC, world(), 9, at);
    assert.equal(core.stage.cabShare, 0);
    assert.ok(level(l, 4, 6) > level(r, 4, 6) + 1, "from its right, looking at it from near its front, most of the train is on the left");
    assert.ok(level(r, 7, 9) > level(l, 7, 9) + 1, "and from its left, on the right");
    const bright = (c: Float32Array, from: number, to: number) => { let low = 0, high = 0, m = 0; for (let i = from * RATE; i < to * RATE; i++) { m += (c[i] - m) * 0.123; low += m * m; high += (c[i] - m) ** 2; } return 10 * Math.log10(high / low); };
    assert.ok(bright(l, 4, 6) > bright(l, 1, 3) + 4, "the body of the cab keeps the high sounds out");
    let step = 0;
    for (let i = RATE; i < l.length; i++) step = Math.max(step, Math.abs(l[i] - l[i - 1]));
    assert.ok(step < 0.25, "and no click on the way");
  });

  it("hears a source higher as it comes and lower as it goes", () => {
    const ear: Ear = { inCab: false, aheadM: 0, rightM: 8, upM: 0.5, yaw: -Math.PI / 2, atM: 100 }, stage = new Stage(RATE, [], [{ behindM: 0, rightM: 0, upM: 0.5, sides: false }], ear), v = 30, HZ = 1000, n = Math.floor(7 * RATE / BLOCK), l = new Float32Array(n * BLOCK), r = new Float32Array(n * BLOCK);
    for (let b = 0; b < n; b++) {
      for (let i = 0; i < BLOCK; i++) stage.sources[0].buf[i] = 0.3 * Math.sin(2 * Math.PI * HZ * (b * BLOCK + i) / RATE);
      stage.mix(l.subarray(b * BLOCK, (b + 1) * BLOCK), r.subarray(b * BLOCK, (b + 1) * BLOCK), BLOCK, v * b * BLOCK / RATE, ear, BLOCK / RATE);
    }
    const pitch = (from: number, to: number) => { let turns = 0; for (let i = Math.floor(from * RATE); i < to * RATE; i++) if (l[i - 1] < 0 && l[i] >= 0) turns++; return turns / (to - from); };
    assert.ok(Math.abs(pitch(1, 2) - HZ * (1 + v / SOUND_MS)) < 6, `coming: ${pitch(1, 2)}`);
    assert.ok(Math.abs(pitch(5.5, 6.5) - HZ * (1 - v / SOUND_MS)) < 6, `going: ${pitch(5.5, 6.5)}`);
  });

  it("hears another train from its side, with its own engine, and no longer once it is gone", () => {
    const passing = (s: number): Other[] => (s < 7 ? [{ id: 7, aheadM: 120 - 30 * s, rightM: 4, upM: 1, velMs: 30, unit: DIESEL, drives: true }] : []);
    const alone = drive(ELECTRIC, world(), 9, () => ({ notch: HOLD_NOTCH, velMs: 0, ear: CAB })), met = drive(ELECTRIC, world(), 9, (s) => ({ notch: HOLD_NOTCH, velMs: 0, ear: CAB, others: passing(s) }), (core) => core.know(DIESEL, voiced(DIESEL).kit));
    assert.ok(met.both(3.5, 4.5) > alone.both(3.5, 4.5) + 6, "it is heard in the cab as it comes by");
    assert.ok(level(met.r, 3.8, 4.4) > level(met.l, 3.8, 4.4) + 1, "on the right");
    assert.ok(Math.abs(met.both(8, 9) - alone.both(8, 9)) < 1);
    const stands = drive(ELECTRIC, world(), 6, () => ({ notch: HOLD_NOTCH, velMs: 0, ear: BESIDE, others: [{ id: 9, aheadM: -10, rightM: 21, upM: 1, velMs: 0, unit: DIESEL, drives: true }] }), (core) => core.know(DIESEL, voiced(DIESEL).kit));
    assert.ok(stands.both(3, 6) > drive(ELECTRIC, world(), 6, () => ({ notch: HOLD_NOTCH, velMs: 0, ear: BESIDE })).both(3, 6) + 2, "one that stands at the next platform idles");
  });
});

describe("the game's own voice", () => {
  it("is as loud in the cab as beside the train, and over the train at speed", () => {
    for (const ear of [CAB, BESIDE]) {
      const quiet = drive(ELECTRIC, world(), 4, () => ({ notch: 2, velMs: 30, ear })), loud = drive(ELECTRIC, world(), 4, () => ({ notch: 2, velMs: 30, ear }), undefined, (core, s) => { if (s === 3) core.shot("warn"); });
      const at = (c: Float32Array) => { let re = 0, im = 0; for (let i = 3.02 * RATE; i < 3.12 * RATE; i++) { re += c[i | 0] * Math.cos(2 * Math.PI * 880 * i / RATE); im += c[i | 0] * Math.sin(2 * Math.PI * 880 * i / RATE); } return 20 * Math.log10(Math.hypot(re, im)); };
      assert.ok(at(loud.l) > at(quiet.l) + 10, `${ear.inCab ? "in the cab" : "beside it"}: ${(at(loud.l) - at(quiet.l)).toFixed(0)} dB over what is there`);
    }
  });

  it("says that a limit is near, or passed, at a pace of its own however often it is asked", () => {
    const asked = createAlerts(), over = Array.from({ length: 300 }, (_, i) => asked("limit_over", i * 16)).filter(Boolean);
    assert.equal(over.length, 7);
    const again = createAlerts();
    assert.deepEqual([again("limit_warn", 0), again("limit_warn", 1000), again("limit_brake", 1000), again("limit_warn", 1400), again("eb", 1401), again("doors_open", 1402), again("nothing", 1403)], ["warn", null, "brake", "warn", "emergency", "doorsOpen", null]);
  });

  it("has a buzzer for the device that watches the Driver, heard at once and at speed, even right after a limit's tone", () => {
    const asked = createAlerts();
    assert.deepEqual([asked("limit_warn", 0), asked("device", 100)], ["warn", "buzzer"]);
    const at = (shot: "buzzer" | "warn" | null) => {
      const { l } = drive(ELECTRIC, world(), 4, () => ({ notch: 2, velMs: 30, ear: CAB }), undefined, (core, s) => { if (s === 3 && shot) core.shot(shot); });
      let re = 0, im = 0;
      for (let i = 3.05 * RATE; i < 3.35 * RATE; i++) { re += l[i | 0] * Math.cos(2 * Math.PI * 1550 * i / RATE); im += l[i | 0] * Math.sin(2 * Math.PI * 1550 * i / RATE); }
      return 20 * Math.log10(Math.hypot(re, im));
    };
    assert.ok(at("buzzer") > at(null) + 10, `${(at("buzzer") - at(null)).toFixed(0)} dB over the train`);
    assert.ok(at("buzzer") > at("warn") + 10, "it is not the tone of a limit");
  });

  it("falls silent while the drive is halted, and goes on where it was", () => {
    const { core, both } = drive(ELECTRIC, world({ switches: [{ atM: 60, facing: true }] }), 9, (s) => ({ notch: 0, velMs: 20, live: s < 2 || s > 6 }));
    assert.ok(both(3, 5.5) < -90);
    assert.ok(both(7, 9) > -40);
    assert.ok(core.hits.count > 0);
  });

  it("blows the horn for as long as it is held", () => {
    const { both } = drive(ELECTRIC, world(), 8, () => ({ notch: HOLD_NOTCH, velMs: 0 }), undefined, (core, s) => { if (s === 1) core.shot("horn"); if (s === 6) core.shot("hornOff"); });
    assert.ok(both(1.5, 5.8) > both(0.2, 0.9) + 10 && both(6.6, 7.8) < both(1.5, 5.8) - 10);
  });
});

describe("a drive's world", () => {
  it("has the rooms, switches and bells of the network", () => {
    const w = networkWorld({ switches: [{ atM: 5, facing: true }], diamonds: [9], bells: [70], tunnels: [{ fromM: 0, toM: 15 }, { fromM: 100, toM: 400 }], bridges: [{ fromM: 500, toM: 505 }, { fromM: 600, toM: 640 }], platforms: [{ fromM: -100, toM: 40 }] });
    assert.deepEqual(w.rooms.map((r) => `${r.kind} ${r.fromM}`), ["station -100", "tunnel 100", "bridge 600"], "what is over in a moment is left out");
    assert.deepEqual([w.switches.length, w.diamonds, w.bells, w.joints], [1, [9], [70], []]);
  });

  it("keeps what a filmed Route's author set, in the metres its film is driven in", () => {
    const cfg = loadRouteConfig("alcantara-castanheira"), coord = createEngineCoordinate({ ...cfg, telemetry: loadTelemetry("alcantara-castanheira") } as never), w = filmedWorld(cfg.environment!, coord.posAtSourceT, coord.totalM, null);
    const authored = cfg.environment!.triggers!.filter((t) => t.kind === "switch");
    assert.equal(w.switches.length, authored.length);
    assert.ok(Math.abs(w.switches[0].atM - coord.posAtSourceT(authored[0].t)) < 1e-9);
    assert.equal(w.switches.filter((s) => s.squeal).length, authored.filter((t) => t.squeal).length);
    assert.equal(w.rooms.length, cfg.environment!.ambience!.length);
  });

  it("has a filmed Route's switches off the network, where its place there is known", async () => {
    const id = "campolide-alverca", cfg = loadRouteConfig(id), coord = createEngineCoordinate({ ...cfg, telemetry: loadTelemetry(id) } as never), { way, from } = networkTrackOnDisk(id);
    const { heard } = await filmedTrack(from, must(way), filmMarks(must(way), coord)), w = filmedWorld(cfg.environment!, coord.posAtSourceT, coord.totalM, heard);
    assert.ok(w.switches.length > 15, `${w.switches.length} switches`);
    assert.equal(w.switches.filter((s) => s.squeal).length, 2, "the author's two squeals are at the switches nearest to them");
    assert.ok(w.rooms.some((r) => r.kind === "station") && w.rooms.some((r) => r.kind === "bridge"));
  });
});

describe("what is shipped", () => {
  it("has no recording in it, and no page to listen to it", () => {
    const files = readdirSync(path.join(ROOT, "src/media"), { recursive: true }) as string[];
    assert.deepEqual(files.filter((f) => /\.(mp3|wav|ogg|opus|m4a|webm|flac)$/.test(f)), []);
    assert.ok(existsSync(path.join(ROOT, "sound.html")));
    assert.ok(!readFileSync(path.join(ROOT, "vite.config.ts"), "utf8").includes("sound.html"));
  });
});
