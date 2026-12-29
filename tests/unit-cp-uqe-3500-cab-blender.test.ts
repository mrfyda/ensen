import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, it } from "vitest";

import { readShapes } from "../src/unit-models/gltf.ts";
import { skinOf } from "./shell.ts";

import type { Shapes } from "../src/unit-models/gltf.ts";
import type { Skin } from "./shell.ts";

type Vec = [number, number, number];
interface Print { at: Vec; x: Vec; y: Vec; light: number[] }

const FILE = "assets/models/cp-uqe-3500-cab.glbz", LIGHT = "assets/models/cp-uqe-3500-cab.webp";
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (from: Vec, way: Vec, by: number): Vec => [from[0] + way[0] * by, from[1] + way[1] * by, from[2] + way[2] * by];

/** The first face a line of sight meets, how far off it is, and whether it is seen from behind. */
function meets({ at }: Skin, from: Vec, way: Vec, within = Infinity): { t: number; tri: number; back: boolean } | null {
  let best = within, tri = -1, back = false;
  for (let i = 0; i < at.length; i += 9) {
    const e1: Vec = [at[i + 3] - at[i], at[i + 4] - at[i + 1], at[i + 5] - at[i + 2]], e2: Vec = [at[i + 6] - at[i], at[i + 7] - at[i + 1], at[i + 8] - at[i + 2]];
    const p = cross(way, e2), d = dot(e1, p);
    if (Math.abs(d) < 1e-14) continue;
    const s: Vec = [from[0] - at[i], from[1] - at[i + 1], from[2] - at[i + 2]], u = dot(s, p) / d;
    if (u < -1e-6 || u > 1 + 1e-6) continue;
    const q = cross(s, e1), v = dot(way, q) / d;
    if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const t = dot(e2, q) / d;
    if (t > 1e-5 && t < best) { best = t; tri = i / 9; back = d < 0; }
  }
  return tri < 0 ? null : { t: best, tri, back };
}

/** Whether a line of sight leaves by one of the windows: the windscreen, one in each cheek, one in each door. */
function byWindow([x, y, z]: Vec, [a, b, c]: Vec): boolean {
  const where = (t: number): Vec => [x + a * t, y + b * t, z + c * t];
  const [wx, wy] = where((-0.898 + 0.2333 * (y - 0.12) - z) / (c - 0.2333 * b));
  if (c < 0 && wx > -0.88 && wx < 1.37 && wy > 0.08 && wy < 1.06) return true;
  const side = a < 0 ? -1.12 : 1.61, [, dy, dz] = where((side - x) / a);
  if (dy > -0.09 && dy < 1.0 && (a < 0 ? dz > 0.32 && dz < 0.84 : dz > 0.35 && dz < 0.87)) return true;
  // The cheeks run inwards, 0.2 m in 0.66.
  const lean = a < 0 ? -0.303 : 0.303, t = (side - lean * (z + 0.06) - x) / (a + lean * c), [, cy, cz] = where(t);
  return t > 0 && cy > 0.28 && cy < 0.71 && cz < -0.06 && cz > -0.80;
}

describe("the 3500's cab made in Blender", () => {
  const packed = fs.readFileSync(FILE), file = gunzipSync(packed);
  let shapes: Shapes, more: { eye: Vec; prints: Record<string, Print>; moving: Record<string, number[]>; windows: Omit<Print, "light">[]; ledges: { y: number; line: [number, number][] }[] };
  beforeAll(async () => {
    shapes = await readShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
    more = shapes.more as typeof more;
  });

  it("is small, with its light map", () => assert.ok(packed.length + fs.statSync(LIGHT).size < 2.5e6));

  it("has every mesh and hand the game looks for", () => {
    for (const name of ["room", "parts", "beyond", "cloth", "glass"]) assert.ok(shapes.has(name), name);
    for (const part of ["hand-speed-0", "hand-effort-0", "hand-volts-0", "hand-blind-0", "hand-cylinders-0", "hand-cylinders-1", "hand-supply-0", "hand-supply-1", "lever-brake", "lever-traction"]) {
      assert.ok(shapes.has(part), part);
      assert.equal(more.moving[part].length, 12, part);
    }
    for (const g of shapes.get("room")!) assert.ok(g.hasAttribute("uv"));
  });

  it("shows no hole, wherever the Driver looks", () => {
    const skin = skinOf(shapes, (n) => ["room", "parts", "beyond", "cloth"].includes(n)), found: string[] = [];
    for (let yaw = -119; yaw <= 119; yaw += 3.5) for (let pitch = -84; pitch <= 44; pitch += 3.5) {
      const [a, b] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180], way: Vec = [-Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)], hit = meets(skin, more.eye, way);
      if (hit ? hit.back : !byWindow(more.eye, way)) found.push(`${yaw}, ${pitch}: ${hit ? `behind ${skin.names[skin.of[hit.tri]]} at ${along(more.eye, way, hit.t).map((v) => v.toFixed(2))}` : "nothing"}`);
    }
    assert.deepEqual(found.slice(0, 8), []);
  }, 120_000);

  it("has everything printed just before what it stands on, and nothing over it but the radio's keys", () => {
    const wrong: string[] = [];
    const skin = skinOf(shapes, (n) => ["room", "parts"].includes(n));
    for (const [name, { at, x, y, light }] of Object.entries(more.prints)) {
      const out = cross(x, y), n = out.map((v) => v / Math.hypot(...out)) as Vec, back = n.map((v) => -v) as Vec;
      if (light.some((v) => v <= 0)) wrong.push(`${name} is in the dark: ${light.join()}`);
      for (const [a, b] of [[0, 0.45], [0.5, 0.5], [-0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]]) {
        const spot = along(along(at, x, a), y, b), under = meets(skin, spot, back, 0.02), over = meets(skin, spot, n, 0.03);
        if (!under || under.t > 0.008) wrong.push(`${name} floats: ${under?.t}`);
        if (over && name !== "radio") wrong.push(`${name} is covered at ${a}, ${b} by ${skin.names[skin.of[over.tri]]}, ${over.t.toFixed(4)}`);
      }
    }
    assert.deepEqual(wrong, []);
  });

  it("has its windows where light can come in: open right through, and facing the Driver", () => {
    const skin = skinOf(shapes, (n) => ["room", "parts"].includes(n));
    assert.equal(more.windows.length, 5);
    for (const { at, x, y } of more.windows) {
      const inwards = cross(x, y).map((v) => v / Math.hypot(...cross(x, y))) as Vec, out = inwards.map((v) => -v) as Vec;
      assert.ok(dot(inwards, more.eye) > dot(inwards, at), `${at} faces away`);
      // Its very edges are open, less what a hand's breadth of blind and wall covers.
      for (const [a, b] of [[0, 0], [0.96, 0], [-0.96, 0], [0, 0.96], [0, -0.96]]) assert.equal(meets(skin, along(along(along(at, x, a), y, b), inwards, 0.03), out, 1), null, `${at} is shut at ${a}, ${b}`);
    }
  });

  it("has its ledges where the hood and the desk end", () => {
    const skin = skinOf(shapes, (n) => n === "room" || n === "mid");
    for (const { y, line } of more.ledges) for (const [i, [x, z]] of line.entries()) {
      if (!i || i > line.length - 4) continue;
      const [px, pz] = line[i - 1], mid = [(x + px) / 2, (z + pz) / 2], long = Math.hypot(x - px, z - pz), away: Vec = [-(z - pz) / long, 0, (x - px) / long];
      const from: Vec = [mid[0] + away[0] * 0.05, y, mid[1] + away[2] * 0.05], hit = meets(skin, from, away.map((v) => -v) as Vec, 0.2);
      assert.ok(hit && Math.abs(hit.t - 0.05) < 0.02, `at ${mid.map((v) => v.toFixed(2))}, ${y}: ${hit?.t}`);
    }
  });
});
