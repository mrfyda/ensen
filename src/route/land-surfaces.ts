// LAND SURFACES — what the land and what stands on it are made of: ground that
// wears a painted map of its own fields and roads, houses and water.

import * as THREE from "three";

import { EARTH, earthLooks } from "./earth-look.ts";
import { facingsTexture } from "./facings.ts";
import { shutOut } from "./tunnels.ts";
import { masonry, matte } from "./masonry-look.ts";
import { BANK, SHORE, shoreLook } from "./shore-look.ts";
import { EDGE_M, RISES, STEEPEST, VINES_APART_M, WIDEST_M } from "./land-things.ts";
import { waterSurface } from "./water.ts";
import { groundTexture } from "./world-surfaces.ts";

import type { Rock } from "./earth-look.ts";

/** Metres the grass's texture repeats over: a whole number of them in a tile. */
const GRAIN_M = 625 / 39;
/** What the grass's texture shows on average, as linear light. */
const GRAIN_MEAN = 0.094;

interface LandSurfaces {
  /**
   * Ground wearing `map`, which covers `sizeM` from its south-west corner. With `gone`, squares of it marked there are left out.
   * With `marks` (land-things.ts) it has roads, rows of vines, and earth and `rock` by the track; `baseM` is the height above the sea that it is measured from.
   */
  ground(map: THREE.Texture | null, sizeM: number, gone: THREE.Texture | null, marks?: THREE.Texture | null, baseM?: number, rock?: Rock | null): THREE.MeshStandardMaterial;
  houses(gone: THREE.Texture | null): THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  /** Walls of thin stones, of cut ones, and plastered or of concrete. */
  walls: Record<"rubble" | "ashlar" | "plaster", THREE.MeshStandardMaterial>;
  water: THREE.MeshStandardMaterial;
  /** How many windows are lit: 0 by day. */
  windows: { value: number };
}

const stoneReach = { value: 1 };
/** Leaves less of its reach to each stone where all of them pass too fast to be seen singly: `blurM` is how far they run while seen once. Returns how much. */
export const thinAtSpeed = (blurM: number) => (stoneReach.value = 1 - 0.75 * THREE.MathUtils.smoothstep(blurM, 0.1, 0.36));

/** Lets each of many copies shrink away as it comes out of its own `reach` from the eye (m). */
export function thinOut<M extends THREE.Material>(m: M): M {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.stoneReach = stoneReach;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float reach;\nuniform float stoneReach;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\ntransformed *= 1.0 - smoothstep(0.7, 1.0, length((modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz) / (reach * stoneReach));\n#endif");
  };
  m.customProgramCacheKey = () => `${key} thinOut`;
  return m;
}

export function createLandSurfaces(cellM: number): LandSurfaces {
  const grain = groundTexture(), earth = earthLooks(), facings = facingsTexture(), windows = { value: 0 };

  /** Leaves out what lies in tiles that are there in full. */
  function leaveOut<M extends THREE.Material>(m: M, gone: THREE.Texture | null): M {
    if (!gone) return m;
    const before = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      Object.assign(shader.uniforms, { inFull: { value: gone }, cellM: { value: cellM } });
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float cellM;\nvarying vec2 vCell;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCell = vec2(position.x, -position.z) / cellM;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D inFull;\nvarying vec2 vCell;")
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (texture2D(inFull, vCell).r > 0.5) discard;");
    };
    m.customProgramCacheKey = () => `${key} leaveOut`;
    return m;
  }

  return {
    ground(map, sizeM, gone, marks = null, baseM = 0, rock = null) {
      const bare = new THREE.MeshStandardMaterial({ map: map ?? BLANK, roughness: 1, side: THREE.DoubleSide }), m = shutOut(bare, gone ? "inside" : "ground"), before = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = (shader, renderer) => {
        before.call(m, shader, renderer);
        Object.assign(shader.uniforms, { grain: { value: grain }, sizeM: { value: sizeM }, ...(marks && { marks: { value: marks }, baseM: { value: baseM }, ...earth(rock), ...shoreLook }) });
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float sizeM;\nvarying vec2 vGrain;\nvarying float vSteep;\nvarying vec3 vPlace;\nvarying float vClimb;\nvarying vec3 vUp;")
          .replace("#include <uv_vertex>", `#include <uv_vertex>\nvPlace = position; vUp = normal; vClimb = length(normal.xz) / max(normal.y, 0.05);\nvMapUv = vec2(position.x / sizeM, 1.0 + position.z / sizeM);\nvSteep = 1.0 - smoothstep(0.35, 0.72, normal.y);
            vGrain = (normal.y < 0.2 ? vec2(position.x + position.z, position.y) : position.xz) / ${GRAIN_M.toFixed(5)};`);
        // Its colour from the map, its light and dark from the grass; and that twice, at two sizes, so that no pattern shows.
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform sampler2D grain;\nvarying vec2 vGrain;\nvarying float vSteep;\nvarying vec3 vPlace;\nvarying float vClimb;\nvarying vec3 vUp;${marks ? MARKED + SHORE + EARTH + BANK : ""}`)
          .replace("#include <map_fragment>", `diffuseColor.rgb *= mix(texture2D(map, vMapUv).rgb, vec3(0.19, 0.165, 0.13), vSteep);          // nothing much grows on a face that steep
            float blades = dot(texture2D(grain, vGrain).rgb, vec3(0.3333)) / ${GRAIN_MEAN};
            float patches = dot(texture2D(grain, vGrain * 0.173 + 0.31).rgb, vec3(0.3333)) / ${GRAIN_MEAN};
            float rough = clamp(blades, 0.35, 1.9) * mix(1.0, clamp(patches, 0.5, 1.6), 0.55);
            ${marks ? "vec4 mark = texture2D(marks, vMapUv);\nvec3 lies = normalize(vUp);\ndiffuseColor.rgb = bank(onMarks(diffuseColor.rgb, rough, blades, mark, lies), vHere, blades, max(length(dFdx(vHere.xz)), length(dFdy(vHere.xz))));" : "diffuseColor.rgb *= rough;"}`)
          .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>${marks ? "\nnormal = normalize(normal + (viewMatrix * vec4(leaning, 0.0)).xyz);" : ""}`);
      };
      m.customProgramCacheKey = () => `${key} land${marks ? " marked" : ""}`;
      return leaveOut(matte(m), gone);
    },
    houses(gone) {
      const m = shutOut(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, roughness: 0.92 })), before = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = (shader, renderer) => {
        before.call(m, shader, renderer);
        Object.assign(shader.uniforms, { facings: { value: facings }, windows });
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vFacing;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvFacing = uv;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform mediump sampler2DArray facings;\nuniform float windows;\nvarying vec2 vFacing;")
          .replace("#include <color_fragment>", "vec4 facing = texture(facings, vec3(vFacing, floor(vColor.a * 255.0 + 0.5)));\ndiffuseColor.rgb *= vColor.rgb * facing.rgb;")
          .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = vec3(0.82, 0.5, 0.22) * vColor.rgb * facing.a * windows;");
      };
      m.customProgramCacheKey = () => `${key} house`;
      return leaveOut(matte(m), gone);
    },
    deck: shutOut(new THREE.MeshStandardMaterial({ color: 0x9a958c, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })),
    walls: { rubble: masonry("rubble"), ashlar: masonry("ashlar"), plaster: masonry("formwork") },
    water: waterSurface(),
    windows,
  };
}

/** What the marks of land-things.ts make of the ground: roads with a sharp edge at any distance, and terraces of vines. */
const MARKED = `
  uniform sampler2D marks;
  uniform float baseM;
  /** A band from \`lo\` to \`hi\` of something that repeats once for every 1 of \`at\`; where that is finer than the screen, how much of it the band is. */
  float band(float at, float lo, float hi, float fine) {
    float f = fract(at), s = max(fine, 0.02);
    return mix(smoothstep(lo - s, lo + s, f) * (1.0 - smoothstep(hi - s, hi + s, f)), hi - lo, smoothstep(0.3, 0.7, fine));
  }
  vec3 earthed(vec3 green, float byTrack, float blades, vec3 up);
  vec3 onMarks(vec3 ground, float rough, float blades, vec4 mark, vec3 up) {
    vec3 colour = earthed(ground * rough, mark.a, blades, up);
    if (mark.b > 0.12) {
      float rise = floor((mark.b * 255.0 - 40.0) / 30.0 + 0.5);
      float climb = ${RISES.slice(1).map((h, i) => `rise < ${(i + 1.5).toFixed(1)} ? ${h.toFixed(2)} : `).join("")}1.0;
      climb /= exp2(clamp(floor(log2(climb / max(vClimb, 0.001) / ${WIDEST_M.toFixed(1)}) + 1.0), 0.0, 4.0));
      float rows = rise < 0.5 ? vPlace.x / ${VINES_APART_M.toFixed(2)} : (vPlace.y + baseM) / climb, fine = fwidth(rows);
      // A row of vines, the bare path beside it, and the bank down to the next. Together they are as light as the field.
      float vines = band(rows, 0.3, 0.72, fine), bank = band(rows, 0.76, 0.98, fine), wall = rise < 0.5 ? 0.0 : band(rows / 6.0 + 0.04, 0.0, 0.09, fine / 6.0);
      vec3 rowed = ground * mix(1.0, rough, 0.6) * mix(mix(vec3(1.14, 1.1, 1.08), vec3(0.76, 0.88, 0.68), vines), vec3(0.9, 0.82, 0.74), bank);
      rowed = mix(rowed, vec3(0.2, 0.18, 0.145) * mix(1.0, blades, 0.5), wall);
      colour = mix(rowed, colour, smoothstep(${(STEEPEST - 0.12).toFixed(2)}, ${STEEPEST.toFixed(2)}, vClimb));
    }
    float inside = (mark.r - 0.5) * ${(2 * EDGE_M).toFixed(1)}, soft = clamp(fwidth(inside), 0.03, 1.2);
    // On a bank the map's road has slid down from beside it.
    float carries = 1.0 - smoothstep(0.42, 0.62, vClimb);
    if (mark.r > 0.02 && carries > 0.0) {
      float path = 1.0 - step(0.25, mark.g), main = step(0.75, mark.g);
      vec3 verge = mix(vec3(0.27, 0.25, 0.215), vec3(0.2, 0.175, 0.13), main), tar = mix(vec3(0.115, 0.112, 0.108), vec3(0.24, 0.2, 0.145), path);
      colour = mix(colour, verge * mix(1.0, blades, 0.35), smoothstep(-1.1 - soft, -1.1 + soft, inside) * (1.0 - path) * carries);
      colour = mix(colour, tar * mix(1.0, blades, 0.22 + 0.3 * path), smoothstep(-soft, soft, inside) * carries);
      colour = mix(colour, vec3(0.42), carries * main * (1.0 - smoothstep(0.05, 0.05 + soft, abs(inside - 0.4))) * min(1.0, 0.06 / soft));
    }
    return colour;
  }`;

const BLANK = (() => {
  const t = new THREE.DataTexture(new Uint8Array([117, 118, 80, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
})();
