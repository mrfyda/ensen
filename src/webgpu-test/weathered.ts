// PROTOTYPE — unit-models/weathering.ts in TSL.


import { T } from "./tsl.ts";
import { own, ownTexture } from "./translate.ts";

import type { N } from "./tsl.ts";
import type { Material, MeshStandardNodeMaterial } from "three/webgpu";


export function weathered(node: MeshStandardNodeMaterial, m: Material): void {
  const car = T.varying(T.positionGeometry), way = T.varying(T.normalGeometry);
  const span = own(m, "uSpan"), wear = own(m, "uWear"), noise = (uv: N) => ownTexture(m, "uNoise").sample(uv);
  const flank = T.vec2(car.x.add(car.z.mul(0.7)), car.y.add(car.z.mul(0.3))).toVar();
  const broad = noise(flank.mul(0.17)).toVar(), fine = noise(flank.mul(1.3)).toVar(), runs = noise(T.vec2(flank.x.mul(1.9), flank.y.mul(0.16)));
  const soiled = ownTexture(m, "uSoiling").sample(T.vec2(car.x.div(span.x), car.y.sub(span.y).div(span.z))).rg.toVar();
  const grime = soiled.r.mul(runs.g.mul(0.9).add(broad.r.mul(0.55)).add(0.25)).mul(wear.x)
    .add(wear.y.mul(T.smoothstep(0.3, 0.95, way.y)).mul(fine.g.mul(0.9).add(0.35))).clamp(0, 0.94).toVar();
  let paint: N = T.materialColor;
  if (node.vertexColors) { node.vertexColors = false; paint = paint.mul(T.vertexColor()); }
  const worn = paint.rgb.mul(broad.g.mul(0.2).add(fine.b.mul(0.12)).add(0.84));
  node.colorNode = T.vec4(T.mix(worn, own(m, "uDirt", "color").mul(fine.r.mul(0.6).add(0.7)), grime).mul(soiled.g.mul(0.75).oneMinus()), paint.a);
  node.roughnessNode = T.mix((T.materialRoughness).mul(broad.r.mul(0.4).add(fine.r.mul(0.25)).add(0.72)), 0.95, grime);
  node.metalnessNode = (T.materialMetalness).mul(grime.oneMinus());
  const bow = T.vec2(noise(flank.mul(T.vec2(0.21, 0.3))).a, noise(flank.mul(T.vec2(0.17, 0.37)).add(0.37)).a).sub(0.5).mul(wear.z);
  // Not `transformNormalToView`, which makes whatever it is given one long.
  node.normalNode = T.normalize((T.materialNormal).add(T.cameraViewMatrix.mul(T.vec4(T.modelNormalMatrix.mul(T.vec3(bow, 0)), 0)).xyz));
}
