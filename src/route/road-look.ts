// ROAD LOOK — what roads.ts lays: asphalt worn by wheels and mended in patches, setts, pavements of small limestone
// cubes, gravel and earth, from one texture with a layer for each (assets/surfaces/roads.webp, by tools/surfaces.py),
// and the lines painted on them, sharp at any distance.
//
// GENERIC: where a road is mended, how worn it is, and how long the strokes of a broken line are.

import * as THREE from "three";

import { matte } from "./masonry-look.ts";
import { LAYERS, LINES } from "./roads.ts";
import { pictureOf } from "./surface-pictures.ts";
import { shutOut } from "./tunnels.ts";

const PX = 512, PICTURED = LAYERS.length - 1;
/** Metres that each layer covers. What lies still on the ground repeats a whole number of times in a tile, or tiles would not join. */
const COVERS_M = [625 / 208, 1.6, 625 / 416, 625 / 312];

function roadPictures(): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(new Uint8Array(4 * PICTURED).map((_, i) => (i % 4 === 3 ? 255 : 128)), 1, 1, PICTURED);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 16;
  t.needsUpdate = true;
  void pictureOf("roads").then((bitmap) => {
    if (bitmap.height !== PX * PICTURED) throw new Error(`${bitmap.height / PX} layers instead of ${PICTURED}`);
    t.dispose();
    // The layers lie in one picture on top of each other, each from its lowest row up, as the card takes a stack of them.
    t.image = { data: bitmap as unknown as Uint8Array<ArrayBuffer>, width: PX, height: PX, depth: PICTURED };
    t.onUpdate = () => bitmap.close();
    t.needsUpdate = true;
  }).catch((err: unknown) => console.warn(`no picture of roads: ${err instanceof Error ? err.message : String(err)}`));
  return t;
}

const has = (line: keyof typeof LINES) => `(mod(floor(vWay.y / ${LINES[line].toFixed(1)} + 0.01), 2.0) > 0.5)`;

const ROAD = `
  uniform mediump sampler2DArray roadMap;
  varying vec2 vOn;
  varying vec3 vWay;
  varying vec3 vPlace;
  vec3 roadLean = vec3(0.0);
  float chance(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  /** How much of a pixel a line covers that is \`wide\` and whose middle is \`d\` away. */
  float stripe(float d, float wide, float px) { return clamp((0.5 * wide - abs(d)) / px + 0.5, 0.0, 1.0) * min(1.0, wide / px); }
  /** Strokes \`on\` long every \`every\` metres. */
  float strokes(float s, float on, float every, float px) { return mix(clamp((0.5 * on - abs((fract(s / every) - 0.5) * every)) / px + 0.5, 0.0, 1.0), on / every, smoothstep(0.3, 0.8, px / every)); }
  vec3 roadway(vec4 paint) {
    int layer = int(paint.a * 255.0 + 0.5);
    vec3 own = paint.rgb * 1.992;
    if (layer == ${PICTURED}) return own;
    vec2 at = layer == 0 ? vPlace.xz / ${COVERS_M[0].toFixed(5)} : layer == 1 ? vOn / ${COVERS_M[1].toFixed(5)} : layer == 2 ? vPlace.xz / ${COVERS_M[2].toFixed(5)} : vPlace.xz / ${COVERS_M[3].toFixed(5)};
    vec3 near = texture(roadMap, vec3(at, float(layer))).rgb;
    float broad = texture(roadMap, vec3(vPlace.xz / 25.0, 0.0)).r + texture(roadMap, vec3(vPlace.zx / 89.2857, 3.0)).r, grain = 2.0 * near.r, half_ = vWay.x * 0.1, a = vOn.x, s = vOn.y;
    vec2 lean = near.gb * 2.0 - 1.0;
    float pa = max(fwidth(a), 0.004), ps = max(fwidth(s), 0.004), edge = half_ - abs(a);
    vec3 colour;
    if (layer == 0) {
      float old = smoothstep(0.75, 1.3, broad);
      colour = mix(vec3(0.098, 0.098, 0.099), vec3(0.158, 0.152, 0.143), old) * mix(0.72, 1.28, clamp(grain - 0.5, 0.0, 1.0));
      if (half_ > 0.0) {
        // Wheels polish two tracks in each lane, and oil drips between them. Dust stays along the edges.
        float lane = abs(abs(a) - 0.5 * half_), wheel = exp(-pow((abs(lane - 0.78) ) / 0.26, 2.0)), oil = exp(-pow(lane / 0.3, 2.0));
        if (half_ > 2.4) colour *= 1.0 + 0.1 * wheel - 0.1 * oil;
        colour = mix(colour, vec3(0.2, 0.18, 0.15), 0.42 * (1.0 - smoothstep(0.0, 0.55, edge + 0.3 * (grain - 1.0))));
        // Mended: a patch in one lane, or a trench along the road.
        vec2 cell = vec2(floor(s / 23.0), a > 0.0 ? 1.0 : 0.0) + floor(half_ * 10.0);
        float luck = chance(cell), long_ = 1.2 + 5.0 * chance(cell + 3.1), wide = half_ * mix(0.3, 0.8, chance(cell + 7.7)), ds = abs(fract(s / 23.0) - 0.5) * 23.0 - 0.5 * long_, da = abs(abs(a) - half_ * 0.5) - 0.5 * wide, d = max(ds, da);
        float run = chance(vec2(floor(s / 70.0), 5.0 + floor(half_ * 10.0))), trench = run < 0.35 ? abs(a - half_ * (run * 4.0 - 0.7)) - 0.32 : 1.0;
        d = luck < 0.3 ? min(d, trench) : trench;
        float px = max(pa, ps);
        colour = mix(colour, vec3(0.074, 0.074, 0.076) * mix(0.8, 1.2, grain * 0.5), 0.85 * (1.0 - smoothstep(-px, px, d)));
        colour *= 1.0 - 0.45 * stripe(d, 0.05, px);
      }
    } else if (layer == 1) {
      colour = vec3(0.19, 0.183, 0.172) * grain * mix(0.8, 1.15, broad - 0.5);
      colour *= mix(1.0, 0.72, 1.0 - smoothstep(0.0, 0.5, edge));
    } else if (layer == 2) colour = vec3(0.4, 0.385, 0.35) * mix(1.0, grain, 0.8) * mix(0.72, 1.12, clamp(broad - 0.4, 0.0, 1.0));
    else {
      colour = vec3(0.235, 0.205, 0.165) * mix(1.0, grain, 0.9) * mix(0.82, 1.15, broad - 0.5);
      if (${has("ruts")}) {
        // Two ruts, and between them what grows.
        float rut = exp(-pow((abs(a) - 0.72) / 0.3, 2.0)), green = (1.0 - rut) * smoothstep(0.8, 1.25, broad + 0.5 * (grain - 1.0)) * (half_ < 1.9 ? 1.0 : 0.25);
        colour = mix(colour * (1.0 + 0.14 * rut), vec3(0.115, 0.125, 0.06) * grain, 0.75 * green);
      }
    }
    lean *= 0.7 * (1.0 - smoothstep(0.02, 0.12, max(pa, ps)));
    if (vWay.y > 0.5) {
      float white = 0.0, town = ${has("left")} || ${has("ragged")} ? 0.0 : 1.0, lines = vWay.z;
      if (${has("dashed")}) white = stripe(a, 0.12, pa) * strokes(s, mix(4.0, 2.5, town), mix(10.0, 6.0, town), ps);
      if (${has("solid")}) white = max(stripe(a - 0.13, 0.12, pa), stripe(a + 0.13, 0.12, pa));
      if (${has("lanes")}) {
        float n = max(lines, 2.0), wide = 2.0 * half_ / n, k = (a + half_) / wide, off = (fract(k + 0.5) - 0.5) * wide;
        bool middle = ${has("solid")} && abs(a) < 0.5;
        if (edge > 0.6 * wide && !middle) white = max(white, stripe(off, 0.12, pa) * strokes(s, 4.0, 12.0, ps));
      }
      if (${has("bays")}) white = stripe((fract(s / 2.4 + 0.5) - 0.5) * 2.4, 0.1, ps);
      if (${has("left")}) white = max(white, stripe(a + half_ - 0.32, 0.14, pa));
      if (${has("right")}) white = max(white, stripe(a - half_ + 0.32, 0.14, pa));
      white *= smoothstep(0.22, 0.6, grain * 0.62 + 0.3 * broad);
      colour = mix(colour, vec3(0.6, 0.6, 0.57), 0.88 * white);
      // The verge has crept over the edge, more in one place than in the next.
      if (${has("ragged")}) colour = mix(colour, vec3(0.2, 0.172, 0.13) * grain, 1.0 - smoothstep(-0.03 - pa, 0.03 + pa, edge - 0.34 * max(0.0, texture(roadMap, vec3(vOn / vec2(2.9, 6.1), 3.0)).r * 2.0 + broad - 1.75)));
    }
    roadLean = vec3(lean.x, 0.0, -lean.y);
    return colour * own;
  }`;

/** The one material of all that is laid. */
export function roadLook(): THREE.MeshStandardMaterial {
  const m = shutOut(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })), before = m.onBeforeCompile, key = m.customProgramCacheKey(), pictures = { value: roadPictures() };
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.roadMap = pictures;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 way;\nvarying vec2 vOn;\nvarying vec3 vWay;\nvarying vec3 vPlace;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvOn = uv; vWay = way.xyz; vPlace = position;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${ROAD}`)
      .replace("#include <color_fragment>", "diffuseColor.rgb = roadway(vColor);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(roadLean, 0.0)).xyz);");
  };
  m.customProgramCacheKey = () => `${key} road`;
  return matte(m);
}
