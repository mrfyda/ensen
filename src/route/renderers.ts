// RENDERERS — the one place that makes what draws. The test of three.js's WebGPURenderer
// (src/webgpu-test, dev only) puts its own makers here; nothing else does.

import * as THREE from "three";

export const make = {
  renderer: (options: THREE.WebGLRendererParameters): THREE.WebGLRenderer => new THREE.WebGLRenderer(options),
  /** What turns a scene into something to be mirrored. */
  reflections: (renderer: THREE.WebGLRenderer): THREE.PMREMGenerator => new THREE.PMREMGenerator(renderer),
  /** Many lamps in one draw. */
  lamps: (material: THREE.ShaderMaterial): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> => new THREE.Points(new THREE.BufferGeometry(), material),
  /** The colour of each of many, a byte a channel. */
  tints: (rgb: Uint8Array): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(rgb, 3, true),
};
