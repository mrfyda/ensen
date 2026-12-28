// PROTOTYPE — ambient occlusion for the built world: soft dark where things meet, three.js's GTAO on the depth of the picture.

import * as THREE from "three/webgpu";
import { denoise } from "three/examples/jsm/tsl/display/DenoiseNode.js";
import { ao } from "three/examples/jsm/tsl/display/GTAONode.js";

import { T } from "./tsl.ts";

import type { N } from "./tsl.ts";

/** How far from a thing its dark reaches (m), and what share of the page's width and height it is worked out at. */
const REACH_M = 0.7, SHARE = 0.5;

/** Draws a scene to the page with it, for whichever camera looks. */
export function contact(renderer: THREE.WebGPURenderer): (scene: THREE.Scene, camera: THREE.Camera) => void {
  const made = new Map<THREE.Camera, THREE.RenderPipeline>();
  return (scene, camera) => {
    let pipeline = made.get(camera);
    if (!pipeline) {
      // It cannot read the depth of a smoothed picture, so all is drawn a second time for that.
      const seen: N = T.pass(scene, camera), depth: N = T.pass(scene, camera, { samples: 0 }).getTextureNode("depth"), shade: N = ao(depth, null as N, camera as THREE.PerspectiveCamera);
      shade.resolutionScale = SHARE;
      shade.radius.value = REACH_M;
      const soft: N = denoise(shade.getTextureNode(), depth, null as N, camera), light: N = seen.getTextureNode("output");
      const only = new URLSearchParams(location.search).get("ao") === "only";
      made.set(camera, pipeline = new THREE.RenderPipeline(renderer, only ? T.vec4(T.vec3(soft.r), 1) : T.vec4(light.rgb.mul(soft.r), light.a)));
    }
    pipeline.render();
  };
}
