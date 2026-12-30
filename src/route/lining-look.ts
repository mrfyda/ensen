// LINING LOOK — materials of a tunnel's lining: photographs of stone, brick, concrete and rock that repeat in metres,
// with soot under the vault, damp, lime run down from the joints, and the light of the tunnel's own lamps on them.
//
// A corner's colour says how sooty and how light it is, or, where its last figure is 0, what it is painted (tunnel-lining.ts).

import * as THREE from "three";

import { masonryPictures } from "./masonry-look.ts";
import { surfacePicture } from "./surface-pictures.ts";
import { TUNNEL_LAMPS } from "./tunnel-lining.ts";
import { shutOut } from "./tunnels.ts";

import type { Lining } from "./tunnel-lining.ts";

interface Look {
  picture: Parameters<typeof masonryPictures>[0];
  /** Its colour on the whole, and how much of the picture's own colours and contrast is left. */
  tint: [number, number, number]; own: number;
  soot: number; lime: number;
  /** Seams all the way round, so far apart (m); 0 for none. */
  seamM: number;
  relief: number;
}
const LOOKS: Record<Lining, Look> = {
  ashlar: { picture: "ashlar", tint: [0.5, 0.51, 0.52], own: 0.35, soot: 1.15, lime: 0.85, seamM: 0, relief: 0.6 },
  brick: { picture: "brick", tint: [0.62, 0.6, 0.58], own: 0.75, soot: 1.25, lime: 0.8, seamM: 0, relief: 1.2 },
  concrete: { picture: "formwork", tint: [0.56, 0.57, 0.57], own: 0.8, soot: 0.75, lime: 0.7, seamM: 10, relief: 1 },
  sprayed: { picture: "boulder", tint: [0.58, 0.59, 0.6], own: 0.3, soot: 0.95, lime: 0.7, seamM: 0, relief: 0.8 },
  rock: { picture: "boulder", tint: [0.58, 0.58, 0.57], own: 0.75, soot: 1.05, lime: 0.35, seamM: 0, relief: 1.6 },
};
const SEEP_M = 8;
const vec = (v: readonly number[]) => `vec3(${v.map((n) => n.toFixed(3)).join(", ")})`;

/** Lamps on the left wall and on the right one by turns: the light they throw on a place so far along, from either wall and up. */
const LAMPS = `
  vec3 fromTunnelLamps(vec4 cross, float along) {
    if (cross.w < 0.5) return vec3(0.0);
    float every = cross.w < 1.5 ? ${TUNNEL_LAMPS.white.everyM.toFixed(1)} : ${TUNNEL_LAMPS.sodium.everyM.toFixed(1)}, up = cross.z - (cross.w < 1.5 ? ${TUNNEL_LAMPS.white.upM} : ${TUNNEL_LAMPS.sodium.upM});
    vec3 light = cross.w < 1.5 ? ${vec(TUNNEL_LAMPS.white.light)} : ${vec(TUNNEL_LAMPS.sodium.light)};
    float sum = 0.0;
    for (int side = 0; side < 2; side++) {
      float off = side == 0 ? cross.x : cross.y, run = fract(along / every + 0.5 * float(side) + 0.5) - 0.5;
      for (int k = -1; k < 2; k++) {
        float s = (run + float(k)) * every, d2 = off * off + up * up + s * s;
        // On its own wall a lamp grazes; the far wall it meets squarely.
        sum += (0.12 + 0.88 * sqrt((off * off + 0.04) / (d2 + 0.04))) / (d2 + 0.3);
      }
    }
    return light * sum * 2.4;
  }`;

const seep = { value: null as THREE.Texture | null };
const made = new Map<Lining, THREE.MeshStandardMaterial>();

/** One material for all that is lined with the same. */
export function liningLook(name: Lining): THREE.MeshStandardMaterial {
  let m = made.get(name);
  if (m) return m;
  const { picture, tint, own, soot, lime, seamM, relief } = LOOKS[name], { map, normalMap } = masonryPictures(picture);
  seep.value ??= surfacePicture("seep", 0x800080, true);
  m = new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(relief, relief), vertexColors: true, roughness: 0.93 });
  const uniforms = { seepMap: seep, liningTint: { value: new THREE.Vector4(...tint, own) }, liningWear: { value: new THREE.Vector3(soot, lime, seamM) } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 cross;\nvarying vec4 vCross;\nvarying vec2 vWall;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvCross = cross;\nvWall = uv;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform sampler2D seepMap;\nuniform vec4 liningTint;\nuniform vec3 liningWear;\nvarying vec4 vCross;\nvarying vec2 vWall;\n${LAMPS}`)
      .replace("#include <color_fragment>", `
        float wet = 0.0;
        if (vColor.a > 0.5) {
          vec3 seen = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, liningTint.a);
          seen = mix(vec3(0.27), seen, 0.5 + 0.5 * liningTint.a) * liningTint.rgb;
          vec3 close = texture2D(seepMap, vWall / ${SEEP_M.toFixed(1)}).rgb, broad = texture2D(seepMap, vWall / vec2(37.0, 26.0) + 0.37).rgb;
          float foot = 1.0 - smoothstep(-0.4, 0.9, vCross.z), seam = 0.0;
          if (liningWear.z > 0.0) { float d = abs(fract(vWall.x / liningWear.z + 0.5) - 0.5) * liningWear.z, wide = fwidth(vWall.x) * 0.7; seam = 1.0 - smoothstep(0.014, 0.022 + wide, d); seam *= min(1.0, 0.02 / wide + 0.2); }
          wet = smoothstep(0.62, 0.95, 0.55 * close.r + 0.6 * broad.r + 0.3 * foot);
          float black = clamp(vColor.r * liningWear.x * (0.7 + 0.9 * (broad.b - 0.2) + 0.4 * (close.b - 0.5)), 0.0, 0.94);
          float white = close.g * smoothstep(0.42, 0.62, broad.r) * liningWear.y;
          seen *= (0.42 + 0.75 * broad.b + 0.4 * close.b) * (1.0 - 0.3 * foot);
          seen = mix(seen, vec3(0.019, 0.017, 0.015), black);
          seen = mix(seen, vec3(0.36, 0.34, 0.29), 0.75 * white * (1.0 - 0.45 * black));
          diffuseColor.rgb = seen * (1.0 - 0.42 * wet) * (1.0 - 0.7 * seam) * vColor.g;
        } else diffuseColor.rgb = vColor.rgb * (0.65 + 0.5 * texture2D(seepMap, vec2(vCross.z, vCross.x) * 0.3).b);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vColor.a > 0.5 ? mix(roughnessFactor, 0.4, 0.8 * wet) : 0.6;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * RECIPROCAL_PI * fromTunnelLamps(vCross, vWall.x);");
  };
  m.customProgramCacheKey = () => "lining";
  made.set(name, shutOut(m));
  return m;
}
