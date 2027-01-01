// GLTF — shapes made in Blender (blender/), as the game uses them: each mesh by its name in
// car metres, its corners' paint looked up in the list the file brings.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Red, green and blue as light, then how rough, metallic and dirty: 0 to 1; and how much light of its own colour it gives, up to `GLOW`. */
type Paint = [number, number, number, number, number, number, number?];
export const GLOW = 2;
/** The geometries that make up one mesh; more than one where it has too many corners for short indices. */
export type Shapes = Map<string, THREE.BufferGeometry[]> & { /** What else its maker wrote into the file. */ more?: Record<string, unknown> };

/** Of a mesh that turns about an upright pin, as a mirror does: where that is, and its angles about y folded in and out. In `userData.hinge` of its geometry. */
export interface Hinge { x: number; z: number; inDeg: number; outDeg: number }

const loaded = new Map<string, Promise<Shapes>>();

/** The meshes of a file, fetched once. */
export function loadShapes(url: string): Promise<Shapes> {
  let shapes = loaded.get(url);
  if (!shapes) {
    loaded.set(url, shapes = open(url));
    shapes.catch(() => loaded.delete(url));
  }
  return shapes;
}

async function open(url: string): Promise<Shapes> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} did not come: HTTP ${answer.status}`);
  // Not called .gz: some servers would say of such a file that it is only packed for the journey.
  return readShapes(await new Response(answer.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

export async function readShapes(file: ArrayBuffer): Promise<Shapes> {
  const { scene } = await new GLTFLoader().parseAsync(file, ""), paints: Paint[] = scene.userData.paints, shapes: Shapes = new Map();
  shapes.more = scene.userData;
  scene.updateMatrixWorld(true);
  scene.traverse((it) => {
    if (!(it instanceof THREE.Mesh)) return;
    // A mesh of several pieces comes as a group that has its name.
    const name = it.parent === scene ? it.userData.name ?? it.name : it.parent!.userData.name ?? it.parent!.name;
    const geometry = unpacked(it, paints), hinge: Hinge | undefined = it.userData.hinge ?? it.parent!.userData.hinge;
    if (hinge) geometry.userData.hinge = hinge;
    shapes.set(name, [...(shapes.get(name) ?? []), geometry]);
  });
  return shapes;
}

function unpacked(mesh: THREE.Mesh, paints: Paint[]): THREE.BufferGeometry {
  const { geometry } = mesh, p = geometry.getAttribute("position"), n = geometry.getAttribute("normal"), paint = geometry.getAttribute("_paint"), count = p.count;
  const out = new THREE.BufferGeometry(), place = new Float32Array(count * 3), normal = new Float32Array(count * 3), v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).toArray(place, i * 3);
    v.fromBufferAttribute(n, i).normalize().toArray(normal, i * 3);
  }
  out.setAttribute("position", new THREE.BufferAttribute(place, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  if (geometry.hasAttribute("uv")) out.setAttribute("uv", geometry.getAttribute("uv"));
  if (paint) {
    const colour = new Uint16Array(count * 4), finish = new Uint8Array(count * 4), whole = (x: number, most: number) => Math.round(Math.min(1, x) * most);
    for (let i = 0; i < count; i++) {
      const [r, g, b, rough, metal, grime, glow = 0] = paints[paint.getX(i)];
      colour.set([whole(r, 65535), whole(g, 65535), whole(b, 65535), paint.getY(i) * 257], i * 4);
      finish.set([whole(rough, 255), whole(metal, 255), whole(grime, 255), whole(glow / GLOW, 255)], i * 4);
    }
    if (paint.itemSize > 2) out.setAttribute("beam", new THREE.BufferAttribute(Uint8Array.from({ length: count }, (_, i) => paint.getZ(i)), 1, true));
    out.setAttribute("color", new THREE.BufferAttribute(colour, 4, true));
    out.setAttribute("finish", new THREE.BufferAttribute(finish, 4, true));
  }
  out.setIndex(geometry.index);
  return out;
}

/** How wide a pixel is across the ribs, in ribs: half of `vFinish.w` says that they are twice as far apart. The normal comes smooth; near by it is that of each little face. */
const RIBBED = (pitchM: number | string) => `
  float ribs = 0.0;
  {
    vec3 across = normalize(cross(vec3(1.0, 0.0, 0.0), vCarNormal));
    float wide = (abs(dot(dFdx(vCar), across)) + abs(dot(dFdy(vCar), across))) / ${pitchM} * vFinish.w, ribbed = step(0.4, vFinish.w);
    facet = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    ribs = ribbed * (1.0 - smoothstep(0.22, 0.65, wide));
    smoothed = ribbed - ribs;
  }`;

/**
 * Has a material take its roughness, metal and dirt from each corner's paint, and let in only as much of the sky as
 * was worked out to reach that corner. Goes on after `weather`, whose dirt it scales. `ribM` is how far apart the ribs
 * of a train are that has some (blender/lib/ribs.py), and `roofRibM` those of its roof where they are not the same.
 */
export function painted<M extends THREE.MeshStandardMaterial>(material: M, ribM?: number, roofRibM = ribM): M {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 finish;\nvarying vec4 vFinish;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFinish = finish;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vFinish;")
      .replaceAll("uWear.x", "(uWear.x * vFinish.z)")
      .replaceAll("uWear.y", "(uWear.y * vFinish.z)")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vFinish.x;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = vFinish.y;")
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= vColor.a;
        reflectedLight.indirectSpecular *= clamp(vColor.a * vColor.a * 1.3, 0.0, 1.0);
        reflectedLight.directDiffuse *= mix(1.0, vColor.a, 0.35);`);
    if (ribM) shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `void main() {\nvec3 facet;\nfloat smoothed;${RIBBED(roofRibM === ribM ? ribM : `(vCarNormal.y > 0.35 ? ${roofRibM} : ${ribM})`)}`)
      .replace("roughnessFactor = vFinish.x;", "roughnessFactor = mix(vFinish.x, max(vFinish.x, 0.52), smoothed);")
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(mix(normal, facet, ribs));")
      // Half of what ribs mirror is each other and the ground, which a plain side does not.
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\nreflectedLight.indirectSpecular *= 1.0 - 0.3 * smoothed;");
  };
  material.customProgramCacheKey = () => `${key} painted${ribM ?? ""}${roofRibM === ribM ? "" : ` ${roofRibM}`}`;
  return material;
}
