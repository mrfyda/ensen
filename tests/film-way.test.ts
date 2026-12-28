// Which trains a film shows the way of, and one place in its three measures: the film's
// frames, the Route's own metres and the metres of the track.
//
// The made-up film runs 5 km over sections 1, 2 and -3; the real one is Campolide → Alverca.

import { describe, test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { filmedStretch, filmMarks } from "../src/content/film-way.ts";
import { filmedTrack, timetabledService } from "../src/content/timetabled-service.ts";
import { createEngineCoordinate } from "../src/engine/engine-coordinate.ts";
import { Alignment } from "../src/route/alignment.ts";
import { runTrack } from "../src/route/near-track.ts";
import { loadProfile, loadRouteConfig, must, ROOT } from "./helpers.ts";

import type { FilmWay } from "../src/content/film-way.ts";
import type { ServiceRun } from "../src/content/timetabled-service.ts";
import type { NetworkPiece } from "../schemas/types.js";

const near = (a: number, b: number, within: number, what = "") => assert.ok(Math.abs(a - b) <= within, `${what} ${a} is not within ${within} of ${b}`);

// ── a made-up film ──────────────────────────────────────────────────────────
/** 10 m/s from 100 m on, but for ten seconds' stand at 2100 m. */
const FILM: FilmWay = { route: "film", sections: [[1, 0], [2, 1500], [-3, 3000]], at: [[0, 100], [200, 2100], [210, 2100], [500, 5000]] };
/** A run over sections of these lengths, one after another from `fromM`. */
function over(fromM: number, ...sections: [id: number, lengthM: number][]): Pick<ServiceRun, "sections"> {
  let at = fromM;
  return { sections: sections.map(([id, lengthM]) => ({ id, fromM: at, toM: (at += lengthM) })) };
}

describe("the part of a run that a film shows", () => {
  test("is where it runs over the film's own track", () => {
    const part = must(filmedStretch(FILM, over(-400, [9, 7000], [1, 1500], [2, 1500], [-3, 2500], [8, 900])), "a stretch");
    assert.deepEqual([part.fromM, part.toM], [6700, 11_600]);           // from the film's first metre to its last
    near(part.momentAt(6700), 0, 1e-9);
    near(part.momentAt(7600), 90, 1e-9);
    near(part.momentAt(11_600), 500, 1e-9);
  });

  test("goes on from where its train left, not from where it came to a stand", () => {
    const part = must(filmedStretch(FILM, over(0, [1, 1500], [2, 1500])), "a stretch");
    near(part.momentAt(2100), 210, 1e-9);
    near(part.momentAt(2099.9), 200, 0.1);
  });

  test("is not on the track beside it, nor the other way over the same track", () => {
    assert.equal(filmedStretch(FILM, over(0, [11, 1500], [12, 1500], [-13, 2500])), null);
    assert.equal(filmedStretch(FILM, over(0, [3, 2500], [-2, 1500], [-1, 1500])), null);
  });

  test("is the longest one, and none where that is short", () => {
    const part = must(filmedStretch(FILM, over(0, [1, 1500], [12, 1500], [-3, 2500])), "a stretch");
    assert.deepEqual([part.fromM, part.toM], [3000, 5000]);
    assert.equal(filmedStretch({ ...FILM, sections: [[1, 0], [2, 900]] }, over(0, [1, 900], [12, 1500])), null);
  });
});

// ── the real one ────────────────────────────────────────────────────────────
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, "network", file), "utf8"));
const piece = async (id: string): Promise<NetworkPiece> => read(`pieces/${id}.json`);
const [REAL] = read("films.json").films as FilmWay[], coord = createEngineCoordinate(loadRouteConfig(REAL.route)), index = read("index.json");
const { platforms } = YAML.parse(fs.readFileSync(path.join(ROOT, "routes", REAL.route, "track.yaml"), "utf8")) as { platforms: { t: (number | null)[]; station: string }[] };
const line = ({ track, sections }: Pick<ServiceRun, "track" | "sections">) => new Alignment({ ...runTrack({ track, sections }), ground: { rowM: 1, across: [], z: [] } });

describe(REAL.route, () => {
  test("is at every platform when its film is", async () => {
    const { track, sections } = await filmedTrack({ index, piece }, REAL, filmMarks(REAL, coord)), nose = track.fit[0][1], path = line({ track, sections });
    const beside = new Map<string, number[]>(), names = new Map<string, string>(index.stops.map((s: { id: string; name: string }) => [s.id, s.name]));
    for (const { id } of index.pieces) {
      for (const p of (await piece(id)).platforms ?? []) for (const e of p.edges) {
        const on = sections.find((s) => Math.abs(s.id) === e.section);
        if (on) beside.set(names.get(p.stop)!, [...beside.get(names.get(p.stop)!) ?? [], ...(on.id > 0 ? [on.fromM + e.from, on.fromM + e.to] : [on.toM - e.to, on.toM - e.from])]);
      }
    }
    let edges = 0;
    for (const { t, station } of platforms) {
      const ends = [...beside].find(([name]) => name.includes(station))?.[1];
      if (!ends) continue;
      for (const [at, edge] of [[t[0], Math.min(...ends)], [t[1], Math.max(...ends)]] as const) {
        if (at == null) continue;
        edges++;
        near(path.fromEngine(coord.posAtSourceT(at)) - nose, edge - 4, 16, `${station} at ${at} s:`);       // timed as it leaves the picture, 4 m ahead of the nose
      }
    }
    assert.equal(edges, 24);
  });

  // The times are invented.
  test("is at the same place on the ground as a train of the timetable that shows its film", async () => {
    const paths = read("paths.json"), { runs: [{ calls }] } = paths.paths.find((p: { id: string }) => p.id === "sintra-alverca");
    const stations = calls.map((c: { stop: string }) => ({ id: c.stop, name: c.stop, lat: 38.7, lon: -9.1 })), arr = calls.map((_: unknown, i: number) => i * 8);
    const timetable = {
      feed: { from: "2027-01-01", to: "2027-01-01" }, credits: "", stations, calendars: ["1"], patterns: [{ stations: arr.map((_: number, i: number) => i), m: arr }],
      timings: [{ pattern: 0, arr, dep: arr }], assignments: [{ id: "u", train: "cp-uqe-2300", assumed: false, bus: false }], trips: [{ number: 1, category: "U", start: 960, timing: 0, calendar: 0, assignment: 0 }],
    } as never;
    const { runs: [run] } = must(await timetabledService({ timetable, index, paths, piece, unit: async (id) => loadProfile(id) }, 1, "2027-01-01"), "the train");
    const part = must(filmedStretch(REAL, run), "a stretch"), theirs = line(run), own = line(await filmedTrack({ index, piece }, REAL, filmMarks(REAL, coord)));
    assert.ok(part.toM - part.fromM > 7000);
    for (let posM = part.fromM + 1; posM < part.toM; posM += 50) {
      const frame = coord.srcTToFrame(part.momentAt(posM)), a = theirs.at(theirs.fromEngine(posM)), b = own.at(own.fromEngine(coord.distAtFrame(frame)));
      near(Math.hypot(a.x - b.x, a.y - b.y), 0, 3, `${Math.round(posM)} m, frame ${frame}:`);
    }
  });
});
