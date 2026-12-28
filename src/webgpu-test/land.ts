// PROTOTYPE — land-surfaces.ts's ground, houses and what is left out of tiles, in TSL.


import { EDGE_M, RISES, VINES_APART_M, WIDEST_M } from "../route/land-things.ts";
import { T } from "./tsl.ts";
import { everywhere, own, ownTexture, uniformsOf } from "./translate.ts";

import type { N } from "./tsl.ts";
import type { Material, MeshStandardNodeMaterial } from "three/webgpu";


/** As in land-surfaces.ts, where they are not exported. */
const GRAIN_M = 625 / 39, GRAIN_MEAN = 0.094;

const position = T.positionGeometry, normal = T.normalGeometry;

export function inTilesInFull(m: Material): N {
  return ownTexture(m, "inFull").sample(T.varying(T.vec2(position.x, position.z.negate()).div(own(m, "cellM")))).r.lessThanEqual(0.5);
}

export function ground(node: MeshStandardNodeMaterial, m: Material, marked: boolean): void {
  const sizeM = own(m, "sizeM"), at = T.varying(T.vec2(position.x.div(sizeM), position.z.div(sizeM).add(1)));
  const steep = T.varying(T.smoothstep(0.35, 0.72, normal.y).oneMinus());
  const grain = T.varying(T.select(normal.y.lessThan(0.2), T.vec2(position.x.add(position.z), position.y), position.xz).div(GRAIN_M));
  const light = (uv: N) => T.dot(ownTexture(m, "grain").sample(uv).rgb, T.vec3(0.3333)).div(GRAIN_MEAN);
  const own_ = T.mix(ownTexture(m, "map").sample(at).rgb, T.vec3(0.19, 0.165, 0.13), steep);        // nothing much grows on a face that steep
  const blades = light(grain).toVar(), patches = light(grain.mul(0.173).add(0.31)).toVar();
  const rough = blades.clamp(0.35, 1.9).mul(T.mix(1, patches.clamp(0.5, 1.6), 0.55)).toVar();
  const colour = (T.materialReference("color", "color")).mul(own_);
  node.colorNode = T.vec4(marked ? onMarks(m, colour, rough, blades, ownTexture(m, "marks").sample(at).rgb.toVar()) : colour.mul(rough), 1);
}

/** A band from `lo` to `hi` of something that repeats once for every 1 of `at`; where that is finer than the screen, how much of it the band is. */
function band(at: N, lo: number, hi: number, fine: N): N {
  const f = T.fract(at), s = T.max(fine, 0.02), edge = (e: number) => T.smoothstep(T.float(e).sub(s), T.float(e).add(s), f);
  return T.mix(edge(lo).mul(edge(hi).oneMinus()), hi - lo, T.smoothstep(0.3, 0.7, fine));
}

function onMarks(m: Material, ground_: N, rough: N, blades: N, mark: N): N {
  const place = T.varying(position), climb_ = T.varying(T.length(normal.xz).div(T.max(normal.y, 0.05)));
  // Everything is worked out and then chosen from: how fast a value changes across the screen may not be asked for inside a branch.
  const rise = T.floor(mark.b.mul(255).sub(40).div(30).add(0.5));
  let climb: N = T.float(1);
  RISES.slice(1).map((h, i) => [h, i + 1.5] as const).reverse().forEach(([h, below]) => { climb = T.select(rise.lessThan(below), h, climb); });
  climb = climb.div(T.exp2(T.floor(T.log2(climb.div(T.max(climb_, 0.001)).div(WIDEST_M))).add(1).clamp(0, 4)));
  const level = rise.lessThan(0.5), rows = T.select(level, place.x.div(VINES_APART_M), place.y.add(own(m, "baseM")).div(climb)).toVar(), fine = T.fwidth(rows).toVar();
  // A row of vines, the bare path beside it, and the bank down to the next. Together they are as light as the field.
  const vines = band(rows, 0.3, 0.72, fine), bank = band(rows, 0.76, 0.98, fine), wall = T.select(level, 0, band(rows.div(6).add(0.04), 0, 0.09, fine.div(6)));
  let terrace: N = ground_.mul(T.mix(1, rough, 0.6)).mul(T.mix(T.mix(T.vec3(1.28, 1.2, 1.14), T.vec3(0.66, 0.9, 0.5), vines), T.vec3(0.95, 0.8, 0.66), bank));
  terrace = T.mix(terrace, T.vec3(0.2, 0.18, 0.145).mul(T.mix(1, blades, 0.5)), wall);
  const inside = mark.r.sub(0.5).mul(2 * EDGE_M).toVar(), soft = T.fwidth(inside).clamp(0.03, 1.2).toVar();
  const path = T.step(0.25, mark.g).oneMinus(), main = T.step(0.75, mark.g);
  const verge = T.mix(T.vec3(0.27, 0.25, 0.215), T.vec3(0.2, 0.175, 0.13), main), tar = T.mix(T.vec3(0.115, 0.112, 0.108), T.vec3(0.24, 0.2, 0.145), path);
  const field = T.select(mark.b.greaterThan(0.12), terrace, ground_.mul(rough));
  let road: N = T.mix(field, verge.mul(T.mix(1, blades, 0.35)), T.smoothstep(soft.negate().sub(1.1), soft.sub(1.1), inside).mul(path.oneMinus()));
  road = T.mix(road, tar.mul(T.mix(1, blades, path.mul(0.3).add(0.22))), T.smoothstep(soft.negate(), soft, inside));
  road = T.mix(road, T.vec3(0.42), main.mul(T.smoothstep(0.05, soft.add(0.05), inside.sub(0.4).abs()).oneMinus()).mul(T.min(1, T.float(0.06).div(soft))));
  return T.select(mark.r.greaterThan(0.02), road, field);
}

export function houses(node: MeshStandardNodeMaterial, m: Material): void {
  const facing = ownTexture(m, "facings").sample(T.varying(T.uv())).depth(T.int(T.floor(T.varying(T.attribute("color", "vec4")).a.mul(255).add(0.5)))).toVar();
  node.colorNode = T.vec4(facing.rgb, 1);                                   // the renderer puts the colour of the corners to it
  node.emissiveNode = T.vec3(0.72, 0.44, 0.19).mul(facing.a).mul(everywhere(uniformsOf(m).windows as { value: number }));
}
