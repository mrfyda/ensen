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
  const place = T.varying(position), climb = T.varying(T.length(normal.xz).div(T.max(normal.y, 0.05)));
  // In a function of its own, where a variable is worked out at the line that makes it. Elsewhere that happens where it is
  // first used, and if that is one arm of a `select`, the other arm reads it empty.
  node.colorNode = T.Fn(() => {
    const own_ = T.materialReference("color", "color").mul(T.mix(ownTexture(m, "map").sample(at).rgb, T.vec3(0.19, 0.165, 0.13), steep)).toVar();        // nothing much grows on a face that steep
    const blades = light(grain).toVar(), patches = light(grain.mul(0.173).add(0.31)).toVar();
    const rough = blades.clamp(0.35, 1.9).mul(T.mix(1, patches.clamp(0.5, 1.6), 0.55)).toVar(), colour = own_.mul(rough).toVar();
    if (marked) onMarks(m, colour, own_, rough, blades, ownTexture(m, "marks").sample(at).rgb.toVar(), place, climb);
    return T.vec4(colour, 1);
  })();
}

/** A band from `lo` to `hi` of something that repeats once for every 1 of `at`; where that is finer than the screen, how much of it the band is. */
function band(at: N, lo: number, hi: number, fine: N): N {
  const f = T.fract(at), s = T.max(fine, 0.02), edge = (e: number) => T.smoothstep(T.float(e).sub(s), T.float(e).add(s), f);
  return T.mix(edge(lo).mul(edge(hi).oneMinus()), hi - lo, T.smoothstep(0.3, 0.7, fine));
}

function onMarks(m: Material, colour: N, ground_: N, rough: N, blades: N, mark: N, place: N, climb_: N): void {
  // How fast a value changes across the screen may not be asked for inside a branch, so it is worked out before them.
  const rise = T.floor(mark.b.mul(255).sub(40).div(30).add(0.5)).toVar(), level = rise.lessThan(0.5).toVar(), climb = T.float(1).toVar();
  for (const [i, h] of [...RISES.slice(1).entries()].reverse()) climb.assign(T.select(rise.lessThan(i + 1.5), h, climb));
  climb.divAssign(T.exp2(T.floor(T.log2(climb.div(T.max(climb_, 0.001)).div(WIDEST_M))).add(1).clamp(0, 4)));
  const rows = T.select(level, place.x.div(VINES_APART_M), place.y.add(own(m, "baseM")).div(climb)).toVar(), fine = T.fwidth(rows).toVar();
  const inside = mark.r.sub(0.5).mul(2 * EDGE_M).toVar(), soft = T.fwidth(inside).clamp(0.03, 1.2).toVar();
  T.If(mark.b.greaterThan(0.12), () => {
    // A row of vines, the bare path beside it, and the bank down to the next. Together they are as light as the field.
    const vines = band(rows, 0.3, 0.72, fine), bank = band(rows, 0.76, 0.98, fine), wall = T.select(level, 0, band(rows.div(6).add(0.04), 0, 0.09, fine.div(6)));
    colour.assign(ground_.mul(T.mix(1, rough, 0.6)).mul(T.mix(T.mix(T.vec3(1.28, 1.2, 1.14), T.vec3(0.66, 0.9, 0.5), vines), T.vec3(0.95, 0.8, 0.66), bank)));
    colour.assign(T.mix(colour, T.vec3(0.2, 0.18, 0.145).mul(T.mix(1, blades, 0.5)), wall));
  });
  T.If(mark.r.greaterThan(0.02), () => {
    const path = T.step(0.25, mark.g).oneMinus().toVar(), main = T.step(0.75, mark.g).toVar();
    const verge = T.mix(T.vec3(0.27, 0.25, 0.215), T.vec3(0.2, 0.175, 0.13), main), tar = T.mix(T.vec3(0.115, 0.112, 0.108), T.vec3(0.24, 0.2, 0.145), path);
    colour.assign(T.mix(colour, verge.mul(T.mix(1, blades, 0.35)), T.smoothstep(soft.negate().sub(1.1), soft.sub(1.1), inside).mul(path.oneMinus())));
    colour.assign(T.mix(colour, tar.mul(T.mix(1, blades, path.mul(0.3).add(0.22))), T.smoothstep(soft.negate(), soft, inside)));
    colour.assign(T.mix(colour, T.vec3(0.42), main.mul(T.smoothstep(0.05, soft.add(0.05), inside.sub(0.4).abs()).oneMinus()).mul(T.min(1, T.float(0.06).div(soft)))));
  });
}

export function houses(node: MeshStandardNodeMaterial, m: Material): void {
  const facing = ownTexture(m, "facings").sample(T.varying(T.uv())).depth(T.int(T.floor(T.varying(T.attribute("color", "vec4")).a.mul(255).add(0.5)))).toVar();
  node.colorNode = T.vec4(facing.rgb, 1);                                   // the renderer puts the colour of the corners to it
  node.emissiveNode = T.vec3(0.72, 0.44, 0.19).mul(facing.a).mul(everywhere(uniformsOf(m).windows as { value: number }));
}
