// PROTOTYPE — WebGPU draws every point one pixel large, so each lamp is a quad of its own here.

import * as THREE from "three/webgpu";

export class LampQuads extends THREE.InstancedBufferGeometry {
  constructor() {
    super();
    this.setIndex([0, 1, 2, 2, 1, 3]);
    super.setAttribute("corner", new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2));
    this.instanceCount = 0;
  }

  /** What was one value a point is one an instance. */
  override setAttribute(name: string, attribute: THREE.BufferAttribute): this {
    return super.setAttribute(name, new THREE.InstancedBufferAttribute(attribute.array, attribute.itemSize));
  }

  override setDrawRange(_from: number, count: number): void { this.instanceCount = count; }
}
