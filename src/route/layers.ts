// LAYERS — which things are drawn for whom, besides the eye: three.js draws for a camera
// what shares a layer with it. And what throws shadows.

import type { Coarse } from "./houses.ts";
import type { Camera, Material, Mesh, MeshDepthMaterial, Object3D } from "three";

/** What shuts out the sky (sky-shade.ts), and what is mirrored in water (water.ts). */
export const SKY_LAYER = 1, WATER_LAYER = 2;
/** Other trains, and the Player's own. They move, and in maps of shadows they are drawn apart from what stands (sun-shadows.ts). */
const TRAINS_LAYER = 3, OWN_LAYER = 4;
/** What is laid in a map of shadows where they were. No other camera sees it. */
export const KEPT_LAYER = 5;

export const coversSky = <O extends Object3D>(it: O): O => { it.layers.enable(SKY_LAYER); return it; };
/** Of something that is only there to cover the sky. */
export const onlyCoversSky = <O extends Object3D>(it: O): O => { it.layers.set(SKY_LAYER); return it; };
/** Of another train, which only a camera made for it sees. */
export const ofOtherTrain = <O extends Object3D>(it: O): O => { it.layers.set(TRAINS_LAYER); it.layers.enable(WATER_LAYER); return it; };
/** Of the Player's own train, likewise. */
export const ofOwnTrain = <O extends Object3D>(it: O): O => { it.layers.set(OWN_LAYER); it.layers.enable(WATER_LAYER); return it; };
/** What a camera sees: what stands, other trains, the Player's own. */
export const sees = (camera: Camera, stands: boolean, others: boolean, own: boolean): void => { camera.layers.mask = Number(stands) | (Number(others) << TRAINS_LAYER) | (Number(own) << OWN_LAYER); };
export const mirrored = <O extends Object3D>(it: O): O => { it.layers.enable(WATER_LAYER); return it; };

/** three.js draws all shadows with one material, and lends it the picture of whatever comes: one of land let go of since would be sent to the card again. */
const withoutPicture: Object3D["onBeforeShadow"] = (_renderer, _object, _camera, _shadowCamera, _geometry, material) => { (material as MeshDepthMaterial).map = null; };
/** Has a mesh throw shadows. Only leaves and the like need their picture for it. */
export const throwsShadow = <M extends Mesh>(it: M): M => {
  it.castShadow = true;
  if (!(it.material as Material).alphaTest) it.onBeforeShadow = withoutPicture;
  return it;
};

/** Draws less of a mesh for maps of shadows and of the sky, and for what water mirrors. After `throwsShadow`. */
export function coarser(it: Mesh, { from, upTo }: Coarse): void {
  const { geometry } = it, { onBeforeShadow } = it;
  geometry.setDrawRange(from, Infinity);
  it.onBeforeShadow = (...of) => { onBeforeShadow.apply(it, of); geometry.setDrawRange(0, upTo); };
  it.onBeforeRender = (_renderer, _scene, camera) => { if (camera.layers.mask & 1) geometry.setDrawRange(from, Infinity); else geometry.setDrawRange(0, upTo); };
}
