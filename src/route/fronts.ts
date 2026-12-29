// FRONTS — the walls of houses close to the line, with openings that have depth: windows
// and doors set back in their wall, stone round them and sills under them, balconies that
// stand out, a plinth at the foot, and the dirt that water leaves below all that.
//
// GENERIC, after photographs of Portuguese towns: where the openings are, how large, and
// which has a blind down. Houses further off have the same painted on (facings.ts).

import type { Vector2 } from "three";
import type { Facing } from "./houses.ts";

export type Rgb = readonly [r: number, g: number, b: number];
/** A corner: its place, where it is on the texture, and how light it is there. */
export type Corner = [x: number, y: number, z: number, u: number, v: number, shade?: number];
export type Face = (facing: Facing, c: Rgb, n: [number, number, number], corners: Corner[]) => void;

/** What a front is like. `stone`: cut stone round its openings. */
export interface Look { kind: "house" | "tall" | "station" | "flats" | "offices"; wall: Facing; paint: Rgb; plinth: Rgb; stone: Rgb | null; seed: number }
/** A wall, seen from outside, from its left end to its right; its lowest floor begins at `from` and is on the ground if it has doors. It can be a part of a longer one: `first` counts the bays before it, and `ends` says whether it reaches either corner. Nothing stands out from it where that is `tight`. */
export interface Wall { a: Vector2; b: Vector2; from: number; to: number; floorM: number; bays: number; doors: boolean; base: number; first: number; ends: [boolean, boolean]; tight?: (x: number, y: number) => boolean }

interface Opening { wide: number; high: number; sill: number; facing: Facing; cell: number; balcony: boolean; stone: boolean }

const TILE_M = 4, SET_BACK_M = 0.17, STONE_M = 0.13, OUT_M = 0.025, PLINTH_M = 0.55;
const BALCONY = { deep: 1.05, thick: 0.15, high: 1, wall: 0.09 };

/** A number from 0 to 1 for a place in a front, always the same. */
const mixed = (seed: number, i: number, j: number) => {
  let h = 2166136261;
  for (const v of [seed, i, j]) { h = Math.imul(h ^ (v + 101), 1597334677); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; }
  return (h >>> 0) / 4294967296;
};

/** What there is in a bay of a floor. Cells of the pictures with panes: 0 and 1 below, 2 and 3 above, the odd ones lit. */
function openingAt({ kind, seed }: Look, bay: number, floor: number, doors: boolean, bayM: number): Opening {
  const chance = mixed(seed, bay, floor), lit = mixed(seed, floor + 40, bay) < 0.28 ? 1 : 0, blind = chance < 0.45 ? 0 : 2;
  const window = (wide: number, high: number, sill: number, stone = true): Opening => ({ wide: Math.min(wide, bayM - 0.5), high, sill, facing: "panes", cell: blind + lit, balcony: false, stone });
  if (kind === "flats") {
    if (doors && floor === 0) return { wide: bayM - 0.5, high: 2.5, sill: 0.12, facing: "glazing", cell: 0 + lit, balcony: false, stone: false };
    if ((bay + seed) % 2) return window(1.5, 1.25, 0.95, false);
    return { wide: Math.min(2.3, bayM - 0.6), high: 2.15, sill: 0.04, facing: "glazing", cell: (mixed(seed, bay, 7) < 0.25 ? 0 : 2) + lit, balcony: true, stone: false };
  }
  if (kind === "offices") return { wide: bayM - 0.14, high: 1.5, sill: 0.9, facing: "glazing", cell: 2 + lit, balcony: false, stone: false };
  if (kind === "station" && doors && floor === 0) return { wide: 1.35, high: 2.75, sill: 0, facing: "doors", cell: seed % 2, balcony: false, stone: true };
  if (doors && floor === 0 && (bay === seed % 3 || (bay + seed) % 6 === 4)) return { wide: 1.02, high: 2.15, sill: 0, facing: "doors", cell: Math.floor(mixed(seed, 1, bay) * 4), balcony: false, stone: true };
  return kind === "tall" || kind === "station" ? window(1.3, 2.05, 0.8) : window(1.05, 1.32, 0.92);
}

/** Lays a wall in faces. Balconies are laid once more in `cast`, as what throws a shadow. */
export function front(face: Face, cast: Face, look: Look, { a, b, from, to, floorM, bays, doors, base, first, ends, tight }: Wall): void {
  const l = a.distanceTo(b), tx = (b.x - a.x) / l, ty = (b.y - a.y) / l, nx = ty, ny = -tx, bayM = l / bays, floors = Math.max(1, Math.round((to - from) / floorM)), high = (to - from) / floors, { paint, plinth, stone, wall, seed } = look;
  /** A place on the wall: along it, up, and out from it. */
  const at = (s: number, z: number, d: number, u = s / TILE_M, v = z / TILE_M, shade = 1): Corner => [a.x + tx * s + nx * d, a.y + ty * s + ny * d, z, u, v, shade];
  const flat = (facing: Facing, c: Rgb, s0: number, s1: number, z0: number, z1: number, d: number, low = 1, up = 1) => {
    if (s1 - s0 < 0.01 || z1 - z0 < 0.01) return;
    face(facing, c, [nx, ny, 0], [at(s0, z0, d, undefined, undefined, low), at(s1, z0, d, undefined, undefined, low), at(s1, z1, d, undefined, undefined, up), at(s0, z1, d, undefined, undefined, up)]);
  };
  /** A face square to the wall: level, looking up or down, between two distances out from it; or upright, looking along it. */
  const level = (c: Rgb, s0: number, s1: number, z: number, d0: number, d1: number, up: boolean, shade = 1) => {
    const p = [at(s0, z, d1, s0 / TILE_M, d1 / TILE_M, shade), at(s1, z, d1, s1 / TILE_M, d1 / TILE_M, shade), at(s1, z, d0, s1 / TILE_M, d0 / TILE_M, shade), at(s0, z, d0, s0 / TILE_M, d0 / TILE_M, shade)];
    face("plain", c, [0, 0, up ? 1 : -1], up ? p : p.reverse());
  };
  const cheek = (c: Rgb, s: number, z0: number, z1: number, d0: number, d1: number, right: boolean, shade = 1) => {
    const p = [at(s, z0, d1, d1 / TILE_M, z0 / TILE_M, shade), at(s, z0, d0, d0 / TILE_M, z0 / TILE_M, shade), at(s, z1, d0, d0 / TILE_M, z1 / TILE_M, shade), at(s, z1, d1, d1 / TILE_M, z1 / TILE_M, shade)];
    face("plain", c, right ? [tx, ty, 0] : [-tx, -ty, 0], right ? p : p.reverse());
  };

  if (base < from) flat(wall, paint, 0, l, base, from, 0, 0.6, 0.85);
  for (let r = 0; r < floors; r++) {
    const z0 = from + r * high, z1 = z0 + high, ground = r === 0, eaves = r === floors - 1 ? 0.8 : 1, foot = ground ? 0.78 : 1;
    let done = 0;
    for (let k = 0; k < bays; k++) {
      const o = openingAt(look, k + first, r, doors, bayM), s0 = (k + 0.5) * bayM - o.wide / 2, s1 = s0 + o.wide, sill = z0 + o.sill, head = Math.min(sill + o.high, z1 - 0.22);
      flat(wall, paint, done, s0, z0, z1, 0, foot, eaves);
      // Dirt runs down from the sill.
      flat(wall, paint, s0, s1, z0, sill, 0, ground ? 0.76 : 0.98, 0.8);
      flat(wall, paint, s0, s1, head, z1, 0, 0.94, eaves);
      if (ground && doors) { flat("plain", plinth, done, s0, z0, z0 + PLINTH_M, 0.03, 0.62, 0.95); if (o.sill > PLINTH_M) flat("plain", plinth, s0, s1, z0, z0 + PLINTH_M, 0.03, 0.62, 0.95); }
      done = s1;
      const shop = look.kind === "flats" && ground && doors, chance = shop ? mixed(seed, k + first, 61) : 0;
      if (shop && chance < 0.62) {
        const sign = SIGNS[Math.floor(chance * 50) % SIGNS.length], up = Math.min(head + 0.5, z1 - 0.05);
        flat("plain", sign, s0 - 0.08, s1 + 0.08, head - 0.02, up, 0.1, 0.9, 1); level(sign, s0 - 0.08, s1 + 0.08, head - 0.02, 0, 0.1, false, 0.45);
      }
      // A shop that is shut has its blind of steel down, its slats level.
      if (shop && chance > 0.68) {
        face("metal", SHUTTER, [nx, ny, 0], [at(s0, sill, -0.08, sill / 1.2, s0 / TILE_M, 0.8), at(s1, sill, -0.08, sill / 1.2, s1 / TILE_M, 0.8), at(s1, head, -0.08, head / 1.2, s1 / TILE_M), at(s0, head, -0.08, head / 1.2, s0 / TILE_M)]);
        continue;
      }
      const cu = (o.cell % 2) / 2, cv = o.cell < 2 ? 0.5 : 0, e = 0.004;
      face(o.facing, LAMPS[Math.floor(mixed(seed, k + first, r + 90) * LAMPS.length)], [nx, ny, 0], [at(s0, sill, -SET_BACK_M, cu + e, cv + e), at(s1, sill, -SET_BACK_M, cu + 0.5 - e, cv + e), at(s1, head, -SET_BACK_M, cu + 0.5 - e, cv + 0.5 - e, 0.8), at(s0, head, -SET_BACK_M, cu + e, cv + 0.5 - e, 0.8)]);
      const inner = o.stone && stone ? stone : paint;
      level(inner, s0, s1, sill, -SET_BACK_M, 0, true, 0.8); level(inner, s0, s1, head, -SET_BACK_M, 0, false, 0.5); cheek(inner, s0, sill, head, -SET_BACK_M, 0, true, 0.72); cheek(inner, s1, sill, head, -SET_BACK_M, 0, false, 0.72);
      if (o.stone && stone) {
        const w = STONE_M;
        flat("plain", stone, s0 - w, s1 + w, head, head + w * 1.25, OUT_M, 0.96, 1); flat("plain", stone, s0 - w, s0, sill, head, OUT_M, 0.9, 1); flat("plain", stone, s1, s1 + w, sill, head, OUT_M, 0.9, 1);
      }
      if (!o.balcony && o.sill > 0.3) {
        const c = stone ?? LEDGE, w = 0.17;
        level(c, s0 - w, s1 + w, sill + 0.01, -0.02, 0.09, true); flat("plain", c, s0 - w, s1 + w, sill - 0.07, sill + 0.01, 0.09, 0.8, 1); level(c, s0 - w, s1 + w, sill - 0.07, 0, 0.09, false, 0.5);
      }
      const [bx, by] = at((s0 + s1) / 2, 0, BALCONY.deep), [cx, cy] = at(s0, 0, BALCONY.deep), [dx, dy] = at(s1, 0, BALCONY.deep);
      if (o.balcony && !(ground && doors) && !tight?.(bx, by) && !tight?.(cx, cy) && !tight?.(dx, dy)) balcony(s0 - 0.3, s1 + 0.3, z0);
    }
    flat(wall, paint, done, l, z0, z1, 0, foot, eaves);
    if (ground && doors) flat("plain", plinth, done, l, z0, z0 + PLINTH_M, 0.03, 0.62, 0.95);
  }
  if (stone && look.kind !== "flats") {
    // Cut stone up the corners, and a cornice under the eaves.
    for (const [s0, s1] of [...(ends[0] ? [[0, 0.32]] : []), ...(ends[1] ? [[l - 0.32, l]] : [])]) flat("plain", stone, s0, s1, from, to - 0.16, OUT_M, 0.8, 0.94);
    flat("plain", stone, 0, l, to - 0.17, to, 0.1, 0.9, 0.8); level(stone, 0, l, to - 0.17, 0, 0.1, false, 0.55);
  }

  function balcony(s0: number, s1: number, z: number) {
    const { deep, thick, high, wall: t } = BALCONY;
    // A little smaller than it is, or it would lie in its own shadow.
    const [l0, l1, foot, rim, d] = [s0 + 0.05, s1 - 0.05, z, z + high - 0.05, deep - 0.06];
    cast("plain", paint, [nx, ny, 0], [at(l0, foot, d), at(l1, foot, d), at(l1, rim, d), at(l0, rim, d)]); cast("plain", paint, [0, 0, -1], [at(l0, foot, 0), at(l1, foot, 0), at(l1, foot, d), at(l0, foot, d)]);
    cast("plain", paint, [-tx, -ty, 0], [at(l0, foot, 0), at(l0, foot, d), at(l0, rim, d), at(l0, rim, 0)]); cast("plain", paint, [tx, ty, 0], [at(l1, foot, d), at(l1, foot, 0), at(l1, rim, 0), at(l1, rim, d)]);
    const solid = seed % 3 !== 1, rail: [Facing, Rgb] = solid ? ["plain", seed % 3 ? LEDGE : paint] : ["glass", GLASS], low = z - thick, top = z + high;
    level(LEDGE, s0, s1, z + 0.02, 0, deep, true, 0.72); level(LEDGE, s0, s1, low, 0, deep, false, 0.55); flat("plain", LEDGE, s0, s1, low, z + 0.04, deep, 0.75, 0.95); cheek(LEDGE, s0, low, z + 0.04, 0, deep, false, 0.8); cheek(LEDGE, s1, low, z + 0.04, 0, deep, true, 0.8);
    flat(rail[0], rail[1], s0, s1, z + 0.04, top, deep, 0.86, 1); level(solid ? LEDGE : METAL, s0, s1, top, deep - t, deep, true);
    face(rail[0], rail[1], [-nx, -ny, 0], [at(s1, z, deep - t, undefined, undefined, 0.5), at(s0, z, deep - t, undefined, undefined, 0.5), at(s0, top, deep - t, undefined, undefined, 0.8), at(s1, top, deep - t, undefined, undefined, 0.8)]);
    for (const [s, out] of [[s0, false], [s1, true]] as const) { cheek(rail[1], s, z + 0.04, top, 0, deep, out, 0.88); cheek(rail[1], s + (out ? -t : t), z, top, 0, deep - t, !out, 0.62); level(solid ? LEDGE : METAL, out ? s - t : s, out ? s : s + t, top, 0, deep - t, true); }
  }
}

/** Rooms are lit by lamps of different kinds. */
const LAMPS: Rgb[] = [[1, 1, 1], [1, 0.94, 0.8], [0.84, 0.95, 1], [1, 1, 1]];
/** Boards over shops, with nothing on them, and blinds of steel. */
const SIGNS: Rgb[] = [[0.08, 0.14, 0.24], [0.4, 0.06, 0.05], [0.07, 0.19, 0.12], [0.55, 0.5, 0.42], [0.16, 0.13, 0.11], [0.5, 0.33, 0.08]], SHUTTER: Rgb = [0.55, 0.56, 0.54];
const LEDGE: Rgb = [0.62, 0.6, 0.56], GLASS: Rgb = [0.5, 0.58, 0.6], METAL: Rgb = [0.35, 0.36, 0.36];
