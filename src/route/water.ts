// WATER — rivers and the sea: what they mirror, and how they move.
//
// GENERIC: how rough water is goes by what it is. A river behind its dams lies nearly
// still, one with a tide has small waves, and the sea a slow swell as well. A long
// wave runs as fast as one of its length does on deep water, a short one slower, and all
// stand while the game does.
//
// It mirrors the sky itself (skies.ts) and, near the train, a picture of the land taken
// from under it. Waves too small to be told at a distance make it only duller there.

import * as THREE from "three";

import { STIR } from "./land-things.ts";
import { WATER_LAYER } from "./layers.ts";
import { SHORE, shoreLook } from "./shore-look.ts";
import { SKY, skyLook } from "./skies.ts";
import { shutOut } from "./tunnels.ts";

import type { Place } from "./ribbon.ts";

/** How much of its true speed a wave has. Small ones at theirs look restless from a train. By eye. */
const pace = (long: number) => Math.min(1, 0.45 + 0.17 * Math.log(long));
/** Waves: metres long, which way they run (radians off the wind), how steep where water is stirred most, and only on so stirred water. */
export const WAVES = ([[0.55, 0.9, 0.03, 0], [0.83, -0.7, 0.034, 0], [1.27, 0.35, 0.036, 0], [1.9, -0.25, 0.034, 0], [2.9, 0.62, 0.03, 0], [4.3, -0.5, 0.026, 0], [7.1, 0.12, 0.024, 0.3], [11.3, -0.33, 0.02, 0.3], [31, 0.2, 0.022, 0.6], [74, -0.08, 0.034, 0.6]] as const)
  .map(([long, off, steep, least]) => { const way = 2.2 + off, k = (2 * Math.PI) / long; return { x: Math.cos(way) * k, z: Math.sin(way) * k, k, speed: Math.sqrt(9.81 * k) * pace(long), steep, least }; });

/** What the shader of all water reads: how far each wave has run, and the picture of the land. */
export const waves = { waveAt: { value: WAVES.map(() => 0) }, swashAt: { value: 0 }, patchAt: { value: new THREE.Vector2() }, mirrorMap: { value: null as THREE.Texture | null }, mirrorAt: { value: new THREE.Matrix4() }, mirrorHigh: { value: 1e6 }, mirrorClear: { value: 1 } };
/** 1 while that picture is taken: from under the water ground must not show its underside, which would darken the water behind every islet; and leaves are there or not, as nothing smooths their edges in it. */
export const fromUnder = { value: 0 };
/** Metres over which patches of stiller and rougher water repeat. */
const PATCH_M = 4096;
/** How fast the sea washes up and down its shore (radians a second). */
const SWASH = 0.75;
let ran = 0;

/** From the page's colours back to light: ACESFilmicToneMapping and sRGB undone. After the curve by Stephen Hill that three.js uses. */
const AS_LIGHT = (() => {
  const back = (...rows: number[]) => `mat3(${new THREE.Matrix3().fromArray(rows).invert().elements.map((v) => v.toFixed(6)).join(", ")})`;
  return `vec3 asLight(vec3 shown) {
    vec3 y = clamp(${back(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602)} * sRGBTransferEOTF(vec4(shown, 1.0)).rgb, 0.0, 0.9);
    vec3 a = 1.0 - 0.983729 * y, b = 0.0245786 - 0.4329510 * y, c = -0.000090537 - 0.238081 * y;
    return max(${back(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777)} * ((sqrt(b * b - 4.0 * a * c) - b) / (2.0 * a)), 0.0) * 0.6 / toneMappingExposure;
  }`;
})();

/**
 * How far a pixel is into the water (m): the map's edge, ragged, and by the sea washed to and fro. Where it is out of
 * it there is none. Foam lies where the sea runs out, and on the last waves before that.
 */
const AT_EDGE = `
  float pixelM = max(length(dFdx(vHere.xz)), length(dFdy(vHere.xz))), foam = 0.0, sea = smoothstep(0.7, 0.95, vStir);
  vec2 onShore;
  float into = intoWater(vHere, onShore);
  if (into < 12.6) {
    into -= ragged(onShore);
    if (sea > 0.0) {
      float along = 6.2832 * still(onShore / 25.0, 25.0), runs = 0.5 + 0.5 * sin(swashAt + 2.0 * along);
      float lace = still(onShore / 0.625 + 3.0 * still(onShore / 2.5, 250.0), 1000.0) * 0.6 + still(onShore / 0.2, 3125.0) * 0.4;
      lace = mix(lace, 0.5, smoothstep(0.15, 0.6, pixelM));
      into -= sea * 1.3 * runs;
      // Waves break in short stretches, never in one line along the whole shore.
      float crest = sin(into * 0.85 + swashAt + 2.0 * along + 6.0 * still(onShore / 12.5, 50.0)), breaks = smoothstep(0.5, 0.8, still(onShore / 25.0 + 0.4, 25.0)) * smoothstep(9.0, 5.0, into) * smoothstep(1.0, 2.5, into);
      foam = sea * max(smoothstep(1.3, 0.1, into) * smoothstep(0.32, 0.66, lace + 0.16), 0.6 * smoothstep(0.7, 0.98, crest) * breaks * smoothstep(0.4, 0.68, lace));
    }
    if (into <= 0.0) discard;
  }`;

/** Shallow water lets the ground through that is under it, but for what it mirrors. How murky a river is, one with a tide, and the sea: by eye. */
const THIN = `
  if (into < 12.6) {
    float level = clamp(dot(normalize(cameraPosition - vHere), waveUp), 0.0, 1.0), mirrored = 0.02 + 0.98 * pow(1.0 - level, 5.0);
    float deep = 0.03 + 0.07 * into + 0.014 * into * into, slant = sqrt(1.0 - (1.0 - level * level) * 0.563);
    float through = exp(-deep * mix(3.4, 1.6, sea) * (1.0 + 1.0 / slant)), covers = max(1.0 - through * (1.0 - mirrored), 0.004);
    vec3 lit = totalDiffuse / max(diffuseColor.rgb, vec3(0.001));
    outgoingLight = mix((totalSpecular + totalDiffuse * (1.0 - through)) / covers, lit * 0.75, foam);
    diffuseColor.a = mix(covers, 1.0, foam) * smoothstep(0.0, max(0.14, 1.6 * pixelM), into);
  }`;

/** Goes on with the waves by some seconds, for a picture of a scene whose origin is at a place: before every one, as the origin goes with the train. */
export function runWater(seconds: number, nose: { x: number; y: number }): void {
  ran += seconds;
  // Worked out here, where a number has places enough for a phase hundreds of kilometres from nowhere.
  WAVES.forEach((w, i) => { waves.waveAt.value[i] = (w.x * nose.x - w.z * nose.y - w.speed * ran) % (2 * Math.PI); });
  waves.swashAt.value = (ran * SWASH) % (2 * Math.PI);
  waves.patchAt.value.set(((nose.x + ran * 0.12) % PATCH_M) / PATCH_M, ((-nose.y + ran * 0.05) % PATCH_M) / PATCH_M);
}

export function waterSurface(): THREE.MeshStandardMaterial {
  // Over what lies under it, but among what is not seen through: after the land, and before the sky, which it hides.
  const seeThrough = { blending: THREE.CustomBlending, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
  const m = shutOut(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0, ...seeThrough })), before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    Object.assign(shader.uniforms, waves, skyLook, shoreLook);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float stir;\nvarying float vStir;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvStir = stir;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
        varying float vStir; uniform float waveAt[${WAVES.length}]; uniform float swashAt; uniform vec2 patchAt; uniform sampler2D mirrorMap; uniform mat4 mirrorAt; uniform float mirrorHigh, mirrorClear;
        float dulled = 0.0;
        ${SHORE}`)
      .replace("void main() {", `${SKY}\n${AS_LIGHT}\nvoid main() {`)
      .replace("#include <map_fragment>", `${AT_EDGE}\ndiffuseColor.rgb = mix(vec3(0.030, 0.042, 0.030), vec3(0.012, 0.036, 0.045), smoothstep(0.3, 1.0, vStir));`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        // How much of a wave is left where a pixel takes in a good part of its length.
        float own, left;
        vec2 on = vHere.xz / ${PATCH_M.toFixed(1)} + patchAt;
        float rough = 0.35 + 1.9 * still(on * 128.0, 128.0) * still(on * 37.0 + 0.5, 37.0);
        // No crest is straight for long: where each wave is looked up wanders, or they would cross in a lattice.
        vec2 broad = vec2(still(on * 150.0, 150.0), still(on * 150.0 + 0.61, 150.0)), bent = vHere.xz + 2.6 * vec2(still(on * 640.0, 640.0), still(on * 640.0 + 0.37, 640.0)) + 9.0 * broad;
        // And short waves run in groups, those of one length here and of another there.
        float group = 1.7 * broad.x + 0.9 * broad.y;
        vec2 slope = vec2(0.0);
        ${WAVES.map((w, i) => `own = ${w.steep.toFixed(3)} * ${w.least ? `max(0.0, vStir - ${w.least.toFixed(1)}) * ${(1 / (1 - w.least)).toFixed(2)}` : "vStir * rough"}${w.k > 0.5 ? ` * (0.2 + 1.45 * abs(fract(group + ${(i * 0.618).toFixed(3)}) * 2.0 - 1.0))` : ""}; left = 1.0 - smoothstep(0.12, 0.42, pixelM * ${(w.k / (2 * Math.PI)).toFixed(4)}); slope += vec2(${(w.x / w.k).toFixed(4)}, ${(w.z / w.k).toFixed(4)}) * own * left * cos(dot(bent, vec2(${w.x.toFixed(6)}, ${w.z.toFixed(6)})) + waveAt[${i}]); dulled += own * own * 0.5 * (1.0 - left * left);`).join("\n        ")}
        slope *= mix(0.3, 1.0, smoothstep(0.0, 6.0, into));
        vec3 waveUp = normalize(vec3(-slope.x, 1.0, -slope.y));
        normal = normalize((viewMatrix * vec4(waveUp, 0.0)).xyz);
        dulled = sqrt(dulled + 0.00002 + 0.0004 * vStir * vStir);
        roughnessFactor = sqrt(1.42 * dulled);`)
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor = vec3(0.02);")
      .replace("#include <lights_fragment_end>", `
        vec3 down = normalize(vHere - cameraPosition), back = reflect(down, waveUp);
        // Rough water seen along its face shows more of the faces turned towards the eye.
        back = normalize(vec3(back.x, abs(back.y) + 0.9 * dulled, back.z));
        vec3 seenIn = skyLight(back);
        // A river is laid in steps, and one height serves for those near it.
        float near = mirrorClear * (1.0 - smoothstep(1.6, 2.6, abs(vHere.y - mirrorHigh)));
        if (near > 0.0) {
          vec4 at = mirrorAt * vec4(vHere.x, mirrorHigh, vHere.z, 1.0);
          vec2 to = at.xy / at.w, along = normalize(down.xz), turned = 2.0 * vec2(-slope.x * along.y + slope.y * along.x, -dot(slope, along));
          to += vec2(turned.x * -down.y * 0.9, turned.y * 1.0) * 0.8;
          // Stirred water draws out what stands on the shore towards the eye, and never shows what would be under it: that would be a white line along the shore.
          float blur = clamp(log2(1.0 + dulled * 260.0), 0.0, 4.5), tall = dulled * 1.1;
          to.y -= 0.7 * (exp2(blur) - 1.0) / float(textureSize(mirrorMap, 0).y);
          vec4 land = 0.4 * textureLod(mirrorMap, to, blur) + 0.3 * textureLod(mirrorMap, to - vec2(0.0, tall), blur) + 0.3 * textureLod(mirrorMap, to - vec2(0.0, 2.0 * tall), blur);
          seenIn = mix(seenIn * dim, seenIn * (1.0 - land.a) + asLight(land.rgb / max(land.a, 0.01)) * land.a, near);
        } else seenIn *= dim;
        radiance = seenIn * (1.0 - gone);
        #include <lights_fragment_end>`)
      .replace("#include <opaque_fragment>", `${THIN}\n#include <opaque_fragment>`)
      .replaceAll("#include <lights_fragment_end>\n#include <lights_fragment_end>", "#include <lights_fragment_end>");
  };
  m.customProgramCacheKey = () => `${key} water`;
  return m;
}

/** Gives a surface of water how stirred it is. */
export function stirred(g: THREE.BufferGeometry, stir: number): THREE.BufferGeometry {
  return g.setAttribute("stir", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(stir), 1));
}

/** The sea: a sheet to the horizon whose points stand close where the eye is, or places on it could not be told apart. */
export function seaSheet(): THREE.BufferGeometry {
  const rings = [0, 30, 90, 270, 800, 2400, 7000, 20_000, 42_000], AROUND = 24, pos: number[] = [0, 0, 0], index: number[] = [];
  for (const r of rings.slice(1)) for (let i = 0; i < AROUND; i++) pos.push(r * Math.cos((i * 2 * Math.PI) / AROUND), 0, -r * Math.sin((i * 2 * Math.PI) / AROUND));
  for (let i = 0; i < AROUND; i++) index.push(0, 1 + i, 1 + ((i + 1) % AROUND));
  for (let r = 1; r + 1 < rings.length; r++) for (let i = 0; i < AROUND; i++) {
    const a = 1 + (r - 1) * AROUND + i, b = 1 + (r - 1) * AROUND + ((i + 1) % AROUND), c = a + AROUND, d = b + AROUND;
    index.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return stirred(g, STIR.sea);
}

/** A picture of the land serves for so long (ms). */
const SERVES_MS = 30;

/** Takes the picture of the land that water near the train mirrors. */
export class WaterMirror {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly target = new THREE.WebGLRenderTarget(16, 16, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private readonly from = new THREE.PerspectiveCamera();
  private readonly look = new THREE.Vector3();
  private readonly plane = new THREE.Plane();
  private readonly cut = new THREE.Vector4();
  private readonly corner = new THREE.Vector4();
  /** The last picture: what took it, where the scene's origin was in the world, and when. */
  private readonly taken = { at: new THREE.Matrix4(), nose: { x: 0, y: 0, z: 0 }, high: NaN, ms: -Infinity };
  private readonly shift = new THREE.Matrix4();

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.renderer = renderer; this.scene = scene;
    this.from.layers.set(WATER_LAYER);
    // three.js draws the picture of a headset as it does the page. Any other would have each shader made a second time.
    Object.assign(this.target, { isXRRenderTarget: true });
    waves.mirrorMap.value = this.target.texture;
  }

  /**
   * For a picture a camera is about to take of some water, or of none, with the scene's origin at a place in the world.
   * A `busy` one uses that of the picture before again.
   */
  take(camera: THREE.PerspectiveCamera, water: { high: number; clear: number } | null, nose: Place, busy: boolean): void {
    const now = performance.now(), { taken } = this;
    if (!water || camera.position.y < water.high + 0.5) { waves.mirrorHigh.value = 1e6; taken.ms = -Infinity; return; }
    const { high } = water;
    waves.mirrorClear.value = water.clear;
    if (busy && now - taken.ms < SERVES_MS && Math.abs(high + nose.z - taken.high) < 0.01) {
      waves.mirrorAt.value.copy(taken.at).multiply(this.shift.makeTranslation(nose.x - taken.nose.x, nose.z - taken.nose.z, taken.nose.y - nose.y));
      waves.mirrorHigh.value = high;
      return;
    }
    const { renderer, scene, from, target, look, plane, cut, corner } = this, size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const wide = Math.min(800, Math.round(size.x / 2.5)), tall = Math.round((wide * size.y) / size.x);
    if (target.width !== wide || target.height !== tall) target.setSize(wide, tall);
    // The eye and what it looks at, turned over in the water.
    camera.getWorldDirection(look).add(camera.position);
    from.position.set(camera.position.x, 2 * high - camera.position.y, camera.position.z);
    from.up.set(0, 1, 0).applyQuaternion(camera.quaternion); from.up.y *= -1;
    from.lookAt(look.x, 2 * high - look.y, look.z);
    from.updateMatrixWorld();
    from.projectionMatrix.copy(camera.projectionMatrix);
    waves.mirrorAt.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(from.projectionMatrix).multiply(from.matrixWorldInverse);
    waves.mirrorHigh.value = high;
    Object.assign(taken, { nose: { x: nose.x, y: nose.y, z: nose.z }, high: high + nose.z, ms: now });
    taken.at.copy(waves.mirrorAt.value);
    // Nothing under the water comes into it. After Lengyel, "Oblique View Frustum Depth Projection and Clipping" (2005).
    plane.setComponents(0, 1, 0, -high + 0.05).applyMatrix4(from.matrixWorldInverse);
    cut.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = from.projectionMatrix.elements;
    corner.set((Math.sign(cut.x) + p[8]) / p[0], (Math.sign(cut.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    cut.multiplyScalar(2 / cut.dot(corner));
    p[2] = cut.x; p[6] = cut.y; p[10] = cut.z + 1; p[14] = cut.w;
    from.projectionMatrixInverse.copy(from.projectionMatrix).invert();

    const before = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(target);
    fromUnder.value = 1;
    renderer.render(scene, from);
    fromUnder.value = 0;
    renderer.setRenderTarget(before);
    renderer.setClearAlpha(alpha);
  }

  dispose(): void { this.target.dispose(); }
}
