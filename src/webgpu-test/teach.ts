// PROTOTYPE — for bench.ts: has a WebGPURenderer make of the game's patched materials what WebGLRenderer makes of them, as far as they are ported.

import * as THREE from "three/webgpu";

import { cab } from "./cab.ts";
import { dome, worldLight } from "./light.ts";
import { plants } from "./plants.ts";
import { uniformsOf } from "./translate.ts";

import type { N } from "./tsl.ts";

export function teach(renderer: THREE.WebGPURenderer, scene: () => THREE.Scene): void {
  const library = renderer.library as unknown as { fromMaterial(m: THREE.Material): N }, plain = library.fromMaterial.bind(library);
  library.fromMaterial = (m) => {
    if ((m as THREE.ShaderMaterial).isShaderMaterial) return "disc" in (m as THREE.ShaderMaterial).uniforms ? dome(m) : null;
    const node = plain(m);
    if (!node || (m as THREE.NodeMaterial).isNodeMaterial) return node;
    const key = m.customProgramCacheKey();
    if (key.startsWith("cab ")) cab(node, m as THREE.MeshStandardMaterial, uniformsOf(m).dials as { value: number } | undefined, scene);
    else if (/plant (cards|pictures)/.test(key)) plants(node, m, key.includes("plant cards"));
    else if (key.includes("shutOut")) worldLight(node, m, key);
    return node;
  };
}

/** three.js 0.188 knows no single number of one or two bytes at a corner, which WebGPU itself has by now. */
export function widen(scene: THREE.Object3D): void {
  scene.traverse((it) => {
    const g = (it as THREE.Mesh).geometry;
    for (const [name, a] of Object.entries(g?.attributes ?? {}) as [string, THREE.BufferAttribute][]) {
      if (a.itemSize !== 1 || a.array instanceof Float32Array) continue;
      const wide = new ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute ? THREE.InstancedBufferAttribute : THREE.BufferAttribute)(Float32Array.from({ length: a.count }, (_, i) => a.getX(i)), 1);
      g.setAttribute(name, wide);
    }
  });
}
