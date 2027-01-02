// RENDERERS — the one place that makes what draws a drive. The test of three.js's WebGPURenderer
// (src/webgpu-test, dev only) puts its own maker here; nothing else does.

import * as THREE from "three";

export const make = { renderer: (options: THREE.WebGLRendererParameters): THREE.WebGLRenderer => new THREE.WebGLRenderer(options) };
