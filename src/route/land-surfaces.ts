// LAND SURFACES — what the land and what stands on it are made of: ground that
// wears a painted map of its own fields and roads, houses and water.

import * as THREE from "three";

import { EARTH, EARTH_M, earthLooks } from "./earth-look.ts";
import { facingsTexture } from "./facings.ts";
import { shutOut } from "./tunnels.ts";
import { matte } from "./masonry-look.ts";
import { roadLook } from "./road-look.ts";
import { BANK, SHORE, shoreLook } from "./shore-look.ts";
import { EDGE_M, LEVEL, mulberry, RISES, STEEPEST, VINES_APART_M, WIDEST_M } from "./land-things.ts";
import { fromUnder, waterSurface } from "./water.ts";
import { groundTexture } from "./world-surfaces.ts";

import type { Rock } from "./earth-look.ts";
import type { MasonryLooks } from "./masonry-look.ts";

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
  roads: THREE.MeshStandardMaterial;
  /** Walls of thin stones, of cut ones, and plastered or of concrete. */
  walls: Record<"rubble" | "ashlar" | "plaster", THREE.MeshStandardMaterial>;
  water: THREE.MeshStandardMaterial;
  /** The same for the sheet of the sea, which lies under any other water as high as it. */
  sea: THREE.MeshStandardMaterial;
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

export function createLandSurfaces(cellM: number, masonry: MasonryLooks): LandSurfaces {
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
        Object.assign(shader.uniforms, { fromUnder, grain: { value: grain }, sizeM: { value: sizeM }, ...(marks && { marks: { value: marks }, swayMap, baseM: { value: baseM }, ...earth(rock), ...shoreLook }) });
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float sizeM;\nvarying vec2 vGrain;\nvarying float vSteep;\nvarying vec3 vPlace;\nvarying float vClimb;\nvarying vec3 vUp;")
          .replace("#include <uv_vertex>", `#include <uv_vertex>\nvPlace = position; vUp = normal; vClimb = length(normal.xz) / max(normal.y, 0.05);\nvMapUv = vec2(position.x / sizeM, 1.0 + position.z / sizeM);\nvSteep = 1.0 - smoothstep(0.35, 0.72, normal.y);
            vGrain = (normal.y < 0.2 ? vec2(position.x + position.z, position.y) : position.xz) / ${GRAIN_M.toFixed(5)};`);
        // Its colour from the map, its light and dark from the grass; and that twice, at two sizes, so that no pattern shows.
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform sampler2D grain;\nuniform float fromUnder;\nvarying vec2 vGrain;\nvarying float vSteep;\nvarying vec3 vPlace;\nvarying float vClimb;\nvarying vec3 vUp;${marks ? MARKED + SHORE + EARTH + COVERED + BANK : ""}`)
          .replace("#include <map_fragment>", `${marks ? "vec4 land = laid(map, vMapUv);" : "vec4 land = vec4(texture2D(map, vMapUv).rgb, 0.0);"}
            // Where it repeats every few pixels it would be a net over the hills.
            float often = min(length(dFdx(vGrain)), length(dFdy(vGrain)));
            float blades = mix(dot(texture2D(grain, vGrain).rgb, vec3(0.3333)) / ${GRAIN_MEAN}, 1.0, smoothstep(0.02, 0.09, often));
            float patches = mix(dot(texture2D(grain, vGrain * 0.173 + 0.31).rgb, vec3(0.3333)) / ${GRAIN_MEAN}, 1.0, smoothstep(0.02, 0.09, 0.173 * often));
            float rough = clamp(blades, 0.35, 1.9) * mix(1.0, clamp(patches, 0.5, 1.6), 0.55);
            ${marks ? "land.rgb = covered(land, blades, patches, rough);" : ""}
            diffuseColor.rgb *= mix(land.rgb, vec3(0.19, 0.165, 0.13), vSteep);          // nothing much grows on a face that steep
            ${marks ? "vec4 mark = texture2D(marks, vMapUv);\n// Between two plots of vines the filter would read a third kind.\nfloat plot = texelFetch(marks, ivec2(clamp(vMapUv, 0.0, 0.9999) * vec2(textureSize(marks, 0))), 0).b;\nif (min(mark.b, plot) > 0.12) mark.b = plot;\nvec3 lies = normalize(vUp);\ndiffuseColor.rgb = bank(onMarks(diffuseColor.rgb, rough, blades, mark, lies), vHere, blades, max(length(dFdx(vHere.xz)), length(dFdy(vHere.xz))));" : "diffuseColor.rgb *= rough;"}`)
          .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>${marks ? "\nnormal = normalize(normal + (viewMatrix * vec4(leaning, 0.0)).xyz);" : ""}`)
          .replace("#include <opaque_fragment>", `${marks ? "outgoingLight = mix(outgoingLight, skyRim(normalize(vHere - cameraPosition), 0.1) * vec3(0.55, 0.63, 0.72), deepBed * (1.0 - gone));          // as light as water that far off\n" : ""}#include <opaque_fragment>`)
          .replace("#include <dithering_fragment>", "#include <dithering_fragment>\nif (fromUnder > 0.5 && !gl_FrontFacing) gl_FragColor = vec4(0.0);");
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
    roads: roadLook(),
    walls: { rubble: masonry.of("rubble"), ashlar: masonry.of("ashlar"), plaster: masonry.of("formwork") },
    water: waterSurface(),
    sea: Object.assign(waterSurface(), { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }),
    windows,
  };
}

/** The ground picture's edges between one kind of land and another, made ragged; and what covers each kind, by the picture's alpha (world-builder.ts): grass, litter, or soil with its furrows. */
const COVERED = `
  uniform float sizeM;
  uniform sampler2D swayMap;
  float grained(vec2 at) { return dot(texture2D(grain, at).rgb, vec3(0.3333)) / ${GRAIN_MEAN}; }
  vec4 laid(sampler2D picture, vec2 at) {
    vec2 on = vPlace.xz / sizeM, sway = texture2D(swayMap, on * 15.0).rg * 2.0 - 1.0;
    // Two tiles must agree where they meet.
    vec2 rim = min(vec2(on.x, -on.y), vec2(1.0 - on.x, 1.0 + on.y));
    // Read as wide as it would be with straight edges, or it costs as much again.
    return textureGrad(picture, at + sway * 3.6 * smoothstep(0.0, 0.012, min(rim.x, rim.y)) / sizeM, dFdx(at), dFdy(at));
  }
  vec3 covered(vec4 land, float blades, float patches, inout float rough) {
    float broad = grained(vPlace.xz / sizeM * 7.0 + 0.23), soily = smoothstep(0.72, 0.9, land.a), litter = smoothstep(0.42, 0.56, land.a) * (1.0 - soily), meadow = 1.0 - smoothstep(0.2, 0.5, land.a);
    // Lush in one place and thin and dry in the next.
    float dry = smoothstep(0.72, 1.3, 0.55 * patches + 0.45 * broad);
    vec3 colour = land.rgb * mix(vec3(1.0), mix(vec3(0.8, 0.9, 0.7), vec3(1.13, 1.04, 0.86), dry), meadow);
    if (land.a > 0.42) {
      vec2 at = vPlace.xz / ${EARTH_M.toFixed(5)};
      float crumbs = dot(texture2D(earthMap, at).rgb, vec3(1.72)), lumps = dot(texture2D(earthMap, at * 0.3125 + 0.37).rgb, vec3(1.72));
      vec2 n = texture2D(earthNormal, at).xy * 2.0 - 1.0;
      // Ploughed one way, as deep as a hand.
      float run = dot(vPlace.xz, vec2(0.83, 0.56)) / 0.8 + 0.25 * (broad - 1.0), fine = fwidth(run), furrow = sin(6.2832 * run) * (1.0 - smoothstep(0.25, 0.6, fine)) * smoothstep(0.88, 0.96, land.a);
      vec3 leaves = land.rgb * mix(vec3(0.74, 0.7, 0.64), vec3(1.22, 1.12, 0.98), clamp(0.6 * crumbs * lumps + 0.4 * (blades - 0.5), 0.0, 1.0));
      // Between the trees grass and moss come up in patches.
      leaves = mix(leaves * mix(0.8, 1.14, smoothstep(0.7, 1.3, patches)), land.rgb * vec3(0.92, 1.08, 0.72) * mix(0.8, 1.1, blades * 0.5), smoothstep(0.92, 1.22, 0.6 * broad + 0.4 * patches));
      vec3 soil = land.rgb * (0.4 + 0.62 * crumbs * (0.5 + 0.5 * lumps)) * (1.0 + 0.26 * furrow);
      colour = mix(mix(colour, leaves, litter), soil, soily);
      rough = mix(rough, 1.0, max(litter, soily));
      leaning += (vec3(n.x, 0.0, -n.y) * (0.7 * litter + 1.2 * soily) + vec3(0.83, 0.0, 0.56) * 0.3 * cos(6.2832 * run) * smoothstep(0.88, 0.96, land.a) * (1.0 - smoothstep(0.25, 0.6, fine)));
    }
    return colour;
  }`;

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
    bool vineyard = mark.b > 0.12;
    // Nobody plants beside the track, nor on a face of rock.
    float wild = max(smoothstep(${(STEEPEST - 0.12).toFixed(2)}, ${STEEPEST.toFixed(2)}, vClimb), smoothstep(0.4, 0.56, mark.a));
    vec3 colour = vineyard && wild <= 0.0 ? ground : earthed(ground * rough, mark.a, blades, up);
    if (vineyard) {
      float rise = vClimb < ${LEVEL.toFixed(3)} ? 0.0 : floor((mark.b * 255.0 - 40.0) / 30.0 + 0.5);
      float climb = ${RISES.slice(1).map((h, i) => `rise < ${(i + 1.5).toFixed(1)} ? ${h.toFixed(2)} : `).join("")}1.0;
      climb /= exp2(clamp(floor(log2(climb / max(vClimb, 0.001) / ${WIDEST_M.toFixed(1)}) + 1.0), 0.0, 4.0));
      float rows = rise < 0.5 ? vPlace.x / ${VINES_APART_M.toFixed(2)} : (vPlace.y + baseM) / climb, fine = fwidth(rows);
      // A row of vines, the bare path beside it, and the bank down to the next. Together they are as light as the field.
      float vines = band(rows, 0.3, 0.72, fine), bank = band(rows, 0.76, 0.98, fine), walled = fine / 6.0, wall = rise < 0.5 ? 0.0 : band(rows / 6.0 + 0.04, 0.0, 0.09 + 0.14 * smoothstep(0.03, 0.2, walled), walled);
      vec3 rowed = ground * mix(1.0, rough, 0.6) * mix(mix(vec3(1.14, 1.1, 1.08), vec3(0.76, 0.88, 0.68), vines), vec3(0.9, 0.82, 0.74), bank);
      // From across a valley terraces are told by the shade at the foot of their walls, and by one being greener than the next.
      float afar = rise < 0.5 ? 0.0 : smoothstep(0.02, 0.12, walled);
      rowed *= mix(1.0, (0.82 + 0.36 * fract(sin(floor(rows / 6.0 + 0.04) * 12.9898) * 43.7585)) * (1.0 - 0.6 * band(rows / 6.0 + 0.04, 0.74, 0.98, walled)), afar * (1.0 - smoothstep(0.3, 0.7, walled)));
      rowed = mix(rowed, vec3(0.2, 0.18, 0.145) * mix(1.0, blades, 0.5), wall);
      colour = mix(rowed, colour, wild);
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

/** Two smooth noises from -1 to 1, in red and green, that join up at the edges. */
const swayMap = { value: (() => {
  const n = 256, random = mulberry(5), data = new Uint8Array(4 * n * n), octaves = [6, 13, 29].map((cells) => ({ cells, v: Array.from({ length: 2 * cells * cells }, () => 2 * random() - 1) }));
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) for (const k of [0, 1]) data[4 * (r * n + c) + k] = 127.5 + 127.5 * Math.max(-1, Math.min(1, octaves.reduce((sum, { cells, v }, o) => {
    const x = (c / n) * cells, y = (r / n) * cells, i = Math.floor(x), j = Math.floor(y), [f, g] = [x - i, y - j].map((t) => t * t * (3 - 2 * t)), at = (a: number, b: number) => v[2 * (((j + b) % cells) * cells + ((i + a) % cells)) + k];
    return sum + 0.9 * 0.6 ** o * ((at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - g) + (at(0, 1) * (1 - f) + at(1, 1) * f) * g);
  }, 0)));
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
})() };

const BLANK = (() => {
  const t = new THREE.DataTexture(new Uint8Array([117, 118, 80, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
})();
