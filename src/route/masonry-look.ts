// MASONRY LOOK — materials of what is built beside the line and over it: cut stone, rubble and concrete
// from photographs that repeat in metres, shaded by each corner's colour (170 of 255 is as photographed).

import * as THREE from "three";

import { FLAT, surfacePicture } from "./surface-pictures.ts";
import { shutOut } from "./tunnels.ts";

/** Takes the sky's glare off leaves and earth, which mirror nothing: seen along their face they would shine. */
export function matte<M extends THREE.Material>(m: M): M {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectSpecular = vec3(0.0);\nreflectedLight.directSpecular *= 0.2;");
  };
  m.customProgramCacheKey = () => `${key} matte`;
  return m;
}

/** How many metres each picture covers. */
const COVERS_M = { ashlar: 2.1, rubble: 1.9, formwork: 5, brick: 2, boulder: 3.6, dressed: 0.9 };
/** Smooth cut stone has the grain of the ballast's. */
const PICTURE: Partial<Record<Masonry, [string, string]>> = { dressed: ["stone", "cement-normal"] };
export type Masonry = keyof typeof COVERS_M;
interface Pictures { map: THREE.Texture; normalMap: THREE.Texture }
const pictures = new Map<Masonry, Pictures>(), made = new Map<Masonry, THREE.MeshStandardMaterial>();

/** The pictures of a kind, its colour and its relief, for geometry textured in metres. */
export function masonryPictures(name: Masonry): Pictures {
  let it = pictures.get(name);
  if (it) return it;
  const [colour, relief] = PICTURE[name] ?? [name, `${name}-normal`];
  pictures.set(name, it = { map: surfacePicture(colour, 0x8f877b), normalMap: surfacePicture(relief, FLAT, true) });
  for (const t of [it.map, it.normalMap]) t.repeat.set(1 / COVERS_M[name], 1 / COVERS_M[name]);
  return it;
}

/** One material for all that is built of the same. */
export function masonry(name: Masonry): THREE.MeshStandardMaterial {
  let it = made.get(name);
  if (it) return it;
  made.set(name, it = matte(shutOut(new THREE.MeshStandardMaterial({ ...masonryPictures(name), vertexColors: true, color: name === "dressed" ? new THREE.Color(0.56, 0.54, 0.5) : new THREE.Color(1.5, 1.5, 1.5), roughness: 0.95 }))));
  return it;
}
