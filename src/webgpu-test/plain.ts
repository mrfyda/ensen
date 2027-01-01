// PROTOTYPE — for bench.ts: takes our own shaders off a scene, and says what had to go altogether.

import * as THREE from "three";

const made = new Map<THREE.Material, THREE.Material>();
/** three.js's own material with the same settings and pictures, and nothing of ours in its shader. */
function plain(m: THREE.Material): THREE.Material {
  let it = made.get(m);
  if (!it) {
    it = m.clone();
    Object.assign(it, { onBeforeCompile: () => {}, customProgramCacheKey: () => "plain", defines: { ...(m instanceof THREE.MeshStandardMaterial ? { STANDARD: "" } : {}) } });
    made.set(m, it);
  }
  return it;
}

export function dress(scene: THREE.Scene, look: string): Record<string, number> {
  const left: Record<string, number> = {}, gone = (it: THREE.Object3D, why: string) => { it.layers.mask = 0; left[why] = (left[why] ?? 0) + 1; };
  if (look !== "plain") return left;
  scene.traverse((it) => {
    if (it instanceof THREE.Light) it.castShadow = false;
    if (!("material" in it)) return;
    const { material, geometry } = it as THREE.Mesh;
    if (!geometry?.attributes.position) { gone(it, "no corners of its own (plants)"); return; }
    if ([material].flat().some((m) => (m as THREE.ShaderMaterial).isShaderMaterial)) { gone(it, `ShaderMaterial ${(it as THREE.Mesh).name}`); return; }
    (it as THREE.Mesh).material = Array.isArray(material) ? material.map(plain) : plain(material);
  });
  return left;
}
