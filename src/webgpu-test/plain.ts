// PROTOTYPE — for bench.ts: takes our own shaders off a scene, and says what had to go altogether.

import * as THREE from "three";

import { matte } from "../route/masonry-look.ts";
import { shutOut } from "../route/tunnels.ts";

const made = new Map<THREE.Material, THREE.Material>();
/** three.js's own material with the same settings and pictures, and nothing of ours in its shader; or, `lit`, nothing but the light that all of the world reads. */
function bare(m: THREE.Material, lit: boolean): THREE.Material {
  let it = made.get(m);
  if (it) return it;
  const key = m.customProgramCacheKey(), kind = /shutOut (\w+)/.exec(key)?.[1];
  it = m.clone();
  Object.assign(it, { onBeforeCompile: () => {}, customProgramCacheKey: () => "plain", defines: { ...(m instanceof THREE.MeshStandardMaterial ? { STANDARD: "" } : {}), ...(m instanceof THREE.MeshPhysicalMaterial ? { PHYSICAL: "" } : {}) } });
  // White, where a shader of ours says how much of it there is: lit windows, and lamps.
  if (/ (house|steelwork|always lit)/.test(key)) (it as THREE.MeshStandardMaterial).emissive.set(0);
  if (lit && kind) { it = shutOut(it, kind as "inside"); if (key.includes(" matte")) it = matte(it); }
  made.set(m, it);
  return it;
}

/** `look`: "plain", "lit", or "full" for all as it is. */
export function dress(scene: THREE.Scene, look: string): Record<string, number> {
  const left: Record<string, number> = {}, gone = (it: THREE.Object3D, why: string) => { it.layers.mask = 0; left[why] = (left[why] ?? 0) + 1; }, lit = look === "lit";
  if (look === "full") return left;
  scene.traverse((it) => {
    if (it instanceof THREE.Light && !lit) it.castShadow = false;
    if (!("material" in it)) return;
    const { material, geometry } = it as THREE.Mesh, sky = (material as THREE.ShaderMaterial).uniforms?.disc;
    if (lit && geometry?.attributes.place) return;          // plants, as they are
    if (!geometry?.attributes.position) { gone(it, "plants"); return; }
    if (sky && lit) return;
    if ([material].flat().some((m) => (m as THREE.ShaderMaterial).isShaderMaterial)) { gone(it, sky ? "sky" : "lamps, glare and shade"); return; }
    (it as THREE.Mesh).material = Array.isArray(material) ? material.map((m) => bare(m, lit)) : bare(material, lit);
  });
  return left;
}
