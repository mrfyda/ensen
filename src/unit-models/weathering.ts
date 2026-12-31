// WEATHERING — what stops a modelled train reading as a toy: brushed panels that
// are not quite flat, dust on every ledge, streaks below every drain, brake dust
// low down. Added to three's own materials, so they keep its lighting and shadows.
//
// Works in car-local metres, which is what the merged car meshes are built in.

import * as THREE from "three";

export interface Weathering {
  /** Painted soiling for one car: red is grime, green is panel joints. */
  soiling: THREE.Texture;
  lengthM: number;
  /** Heights the soiling map spans (m above the rail head). */
  low: number;
  high: number;
  /** Overall strength of the grime, and the extra that settles on level surfaces. */
  grime?: number;
  dust?: number;
  /** How far panels bow, as a tilt of the surface normal. */
  wave?: number;
  dirt?: number;
}

/** Tileable noise. r, g: cloudy. b: fine grain. a: smooth, for bowing panels. */
function noiseTexture(): THREE.DataTexture {
  const S = 512;
  const data = new Uint8Array(S * S * 4);
  const layer = (channel: number, cells: number, octaves: number) => {
    const sum = new Float32Array(S * S);
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++, cells *= 2, amp *= 0.55) {
      const grid = Float32Array.from({ length: cells * cells }, Math.random);
      total += amp;
      for (let y = 0; y < S; y++) {
        const fy = (y / S) * cells, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
        const r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells;
        for (let x = 0; x < S; x++) {
          const fx = (x / S) * cells, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
          const c0 = x0 % cells, c1 = (x0 + 1) % cells;
          const top = grid[r0 + c0] + (grid[r0 + c1] - grid[r0 + c0]) * sx;
          const low = grid[r1 + c0] + (grid[r1 + c1] - grid[r1 + c0]) * sx;
          sum[y * S + x] += amp * (top + (low - top) * sy);
        }
      }
    }
    for (let i = 0; i < S * S; i++) {
      data[i * 4 + channel] = Math.max(0, Math.min(255, ((sum[i] / total - 0.5) * 1.7 + 0.5) * 255));
    }
  };
  layer(0, 4, 6);
  layer(1, 6, 6);
  layer(2, 64, 3);
  layer(3, 6, 2);
  const t = new THREE.DataTexture(data, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

let noise: THREE.DataTexture | null = null;

type Wear = Record<"uNoise" | "uSoiling", { value: THREE.Texture }> & Record<"uSpan" | "uWear", { value: THREE.Vector3 }> & { uDirt: { value: THREE.Color }; patch: THREE.Material["onBeforeCompile"] };
const wears = new WeakMap<THREE.Material, Wear>();
/** What the dirt on a material goes by, if it has any, and what puts it into its shader. */
export const wearOf = (m: THREE.Material): Wear | undefined => wears.get(m);

export function weather<M extends THREE.MeshStandardMaterial>(material: M, w: Weathering): M {
  noise ??= noiseTexture();
  const uniforms = {
    uNoise: { value: noise },
    uSoiling: { value: w.soiling },
    uSpan: { value: new THREE.Vector3(w.lengthM, w.low, w.high - w.low) },
    uWear: { value: new THREE.Vector3(w.grime ?? 1, w.dust ?? 0.5, w.wave ?? 0) },
    uDirt: { value: new THREE.Color(w.dirt ?? 0x4d443a) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCar;\nvarying vec3 vCarNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCar = position;\nvCarNormal = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vCar;
        varying vec3 vCarNormal;
        uniform mat3 normalMatrix;
        uniform sampler2D uNoise, uSoiling;
        uniform vec3 uSpan;
        uniform vec3 uWear;
        uniform vec3 uDirt;
        const float worn = 1.0;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 flank = vec2(vCar.x + vCar.z * 0.7, vCar.y + vCar.z * 0.3);
        vec4 broad = texture2D(uNoise, flank * 0.17);
        vec4 fine = texture2D(uNoise, flank * 1.3);
        vec4 runs = texture2D(uNoise, vec2(flank.x * 1.9, flank.y * 0.16));
        vec2 soiled = texture2D(uSoiling, vec2(vCar.x / uSpan.x, (vCar.y - uSpan.y) / uSpan.z)).rg;
        float grime = soiled.r * (0.25 + 0.9 * runs.g + 0.55 * broad.r) * uWear.x;
        grime += uWear.y * smoothstep(0.3, 0.95, vCarNormal.y) * (0.35 + 0.9 * fine.g);
        grime = clamp(grime, 0.0, 0.94);
        diffuseColor.rgb *= mix(1.0, 0.84 + 0.2 * broad.g + 0.12 * fine.b, worn);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDirt * (0.7 + 0.6 * fine.r), grime);
        diffuseColor.rgb *= 1.0 - 0.75 * soiled.g * worn;`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor * mix(1.0, 0.72 + 0.4 * broad.r + 0.25 * fine.r, worn), 0.95, grime);`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        metalnessFactor *= 1.0 - grime;`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if (uWear.z > 0.0) {
          vec2 bow = vec2(texture2D(uNoise, flank * vec2(0.21, 0.3)).a, texture2D(uNoise, flank * vec2(0.17, 0.37) + 0.37).a) - 0.5;
          normal = normalize(normal + normalMatrix * vec3(bow * uWear.z, 0.0));
        }`);
  };
  wears.set(material, { ...uniforms, patch: material.onBeforeCompile });
  return material;
}
