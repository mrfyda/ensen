// SHORE LOOK — the edge of water as the shaders of ground and water see it: how far each
// place near the train is into the water (shores.ts), kept in one picture for all of them.
//
// GENERIC: how ragged the edge is, how far up the bank is wet, bare and stony, and how
// clear the water. Near is what is less than some tiles off; further away nothing of it shows.

import * as THREE from "three";

import { RIM_PX, SHORE_PX } from "./shores.ts";
import { TILE_M } from "./world-builder.ts";

import type { Place } from "./ribbon.ts";

/** Tiles along each side of what is known. */
const SIDE = 4, WIDE_PX = SHORE_PX + 2 * RIM_PX;

const picture = new THREE.DataArrayTexture(new Uint8Array(WIDE_PX * WIDE_PX * SIDE * SIDE), WIDE_PX, WIDE_PX, SIDE * SIDE);
picture.format = THREE.RedFormat;
picture.minFilter = picture.magFilter = THREE.LinearFilter;
picture.unpackAlignment = 1;
picture.needsUpdate = true;

/** The south-west corner of what is known, in the scene and in tiles; and which tiles of it have an edge of water. */
export const shoreLook = { shoreMap: { value: picture }, shoreFrom: { value: new THREE.Vector2() }, shoreTile: { value: new THREE.Vector2() }, shoreOn: { value: new THREE.Matrix4() } };

const rest = (a: number, n: number) => ((a % n) + n) % n;

/** Puts the pictures of the tiles round the train where the shaders find them. */
export class ShoreLook {
  /** What is in each place now. */
  private readonly has = new Array<Uint8Array | null>(SIDE * SIDE).fill(null);

  /** `of` has the picture of a tile, or null. The scene's origin is at `nose`. */
  follow(nose: Place, of: (tile: string) => Uint8Array | null): void {
    const [i0, j0] = [nose.x, nose.y].map((v) => Math.round(v / TILE_M) - SIDE / 2), on = shoreLook.shoreOn.value.elements;
    shoreLook.shoreFrom.value.set(i0 * TILE_M - nose.x, nose.y - j0 * TILE_M);
    shoreLook.shoreTile.value.set(rest(i0, SIDE), rest(j0, SIDE));
    for (let i = i0; i < i0 + SIDE; i++) for (let j = j0; j < j0 + SIDE; j++) {
      const slot = rest(j, SIDE) * SIDE + rest(i, SIDE), tile = of(`${i}_${j}`);
      on[slot] = tile ? 1 : 0;
      if (!tile || this.has[slot] === tile) continue;
      this.has[slot] = tile;
      picture.image.data!.set(tile, slot * WIDE_PX * WIDE_PX);
      picture.addLayerUpdate(slot);
      picture.needsUpdate = true;
    }
  }
}

/** For ground and water alike, or the one would not end where the other begins. */
export const SHORE = `
  uniform mediump sampler2DArray shoreMap; uniform vec2 shoreFrom, shoreTile; uniform mat4 shoreOn;
  /** Smooth noise that repeats after so many cells. */
  float still(vec2 at, float times) {
    vec2 i = floor(at), f = fract(at); f = f * f * (3.0 - 2.0 * f);
    vec4 h = vec4(i, i + 1.0); h = mod(h, times);
    vec4 n = fract(sin(vec4(dot(h.xy, vec2(12.9, 78.2)), dot(h.zy, vec2(12.9, 78.2)), dot(h.xw, vec2(12.9, 78.2)), dot(h.zw, vec2(12.9, 78.2)))) * 4375.85);
    return mix(mix(n.x, n.y, f.x), mix(n.z, n.w, f.x), f.y);
  }
  /** Metres into the water by the map, less than 0 on land, and 99 where it is not known. \`on\` is the place in patterns that repeat with every tile. */
  float intoWater(vec3 here, out vec2 on) {
    on = vec2(here.x - shoreFrom.x, shoreFrom.y - here.z);
    vec2 at = on / ${TILE_M.toFixed(1)};
    if (min(at.x, at.y) < 0.0 || max(at.x, at.y) >= ${SIDE}.0) return 99.0;
    ivec2 slot = (ivec2(at) + ivec2(shoreTile)) & ${SIDE - 1};
    if (shoreOn[slot.y][slot.x] < 0.5) return 99.0;
    return (textureLod(shoreMap, vec3((fract(at) * ${SHORE_PX}.0 + ${RIM_PX}.0) / ${WIDE_PX}.0, float(slot.y * ${SIDE} + slot.x)), 0.0).r * 255.0 - 128.0) * 0.1;
  }
  /** How far up the water keeps from the map's edge at a place: no bank is straight. */
  float ragged(vec2 on) { return 1.3 * still(on / 6.25, 100.0) + 0.7 * still(on / 1.5625, 400.0) + 0.25 * still(on / 0.625, 1000.0); }`;

/** Ground near the edge of water: bare and stony in patches, dark where it is wet, and all of it under water. */
export const BANK = `
  /** Of the bed that no water lets through: 1. Land goes under a little before the map's edge, so from behind a shore one looks past that and under the water. */
  float deepBed = 0.0;
  vec3 bank(vec3 dry, vec3 here, float blades, float fine) {
    vec2 on;
    float s = intoWater(here, on);
    deepBed = smoothstep(6.0, 8.0, s) * step(s, 50.0);
    if (abs(s) > 12.0) return dry;
    s -= ragged(on);
    float patches = still(on / 12.5, 50.0), loose = still(on / 3.125, 200.0);
    float bare = smoothstep(-2.2 - 5.0 * patches * patches, -0.6 - 1.6 * loose, s);
    vec3 mud = mix(vec3(0.19, 0.16, 0.115), vec3(0.26, 0.235, 0.19), patches) * (0.55 + 0.45 * clamp(blades, 0.3, 1.8));
    // Sand is bare already.
    vec3 colour = mix(dry, mud, bare * (0.55 + 0.45 * loose) * (1.0 - smoothstep(0.19, 0.28, dry.b)));
    // Stones, each in a cell of its own, and larger ones among them.
    float many = smoothstep(0.35, 0.75, still(on / 6.25 + 0.5, 100.0)) * smoothstep(-5.5, -1.5, s);
    for (int k = 0; k < 2; k++) {
      float cell = k == 0 ? 0.625 : 0.25, seen = 1.0 - smoothstep(0.25, 0.6, fine / cell);
      vec2 at = on / cell, i = mod(floor(at), 625.0 / cell), f = fract(at) - 0.5;
      vec3 n = fract(sin(vec3(dot(i, vec2(12.9, 78.2)), dot(i, vec2(39.3, 11.1)), dot(i, vec2(73.1, 52.2)))) * 4375.85);
      float size = 0.12 + 0.24 * n.x * n.y, there = step(n.z, many * (k == 0 ? 0.4 : 0.85));
      f -= (n.xy - 0.5) * (0.9 - 2.0 * size); f = mat2(n.z, 1.0 - n.z, n.z - 1.0, n.z) * f; f.x *= 0.7 + 0.9 * n.x;
      float r = length(f) / size, soft = max(fine / cell / size, 0.05);
      vec3 stone = mix(vec3(0.23, 0.215, 0.19), vec3(0.37, 0.35, 0.32), n.y) * (0.72 + 0.5 * f.y / size);
      colour = mix(colour, colour * 0.55, there * seen * (1.0 - smoothstep(1.0, 1.45, r)));
      colour = mix(colour, stone, there * seen * (1.0 - smoothstep(1.0 - soft, 1.0 + soft, r)));
      colour = mix(colour, vec3(0.27, 0.25, 0.225), many * (1.0 - seen) * (k == 0 ? 0.12 : 0.25));
    }
    return colour * mix(1.0, 0.46, smoothstep(-1.4 - 1.1 * loose, -0.3, s));
  }`;
