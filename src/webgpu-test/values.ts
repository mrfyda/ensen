// PROTOTYPE — the values that the game's patches give their shaders, for TSL. A patch is known by the key it leaves on its material.

import * as THREE from "three/webgpu";

import { T } from "./tsl.ts";

import type { N } from "./tsl.ts";

type Uniforms = Record<string, { value: unknown }>;
export type Kind = "inside" | "train" | "ground" | "other";

const harvested = new WeakMap<object, Uniforms>();
/** The values a material's patches give their shader. */
export function uniformsOf(material: THREE.Material): Uniforms {
  let all = harvested.get(material);
  if (!all) {
    const own = (material as THREE.Material & { uniforms?: Uniforms }).uniforms, shader = { uniforms: {} as Uniforms, vertexShader: "", fragmentShader: "" };
    if (!own) (material.onBeforeCompile as (shader: unknown, renderer: unknown) => void)(shader, null);
    harvested.set(material, all = own ?? shader.uniforms);
  }
  return all;
}

const shared = new WeakMap<object, N>();
/** A value that is one for all that is drawn, read once a frame. */
export function everywhere(held: { value: unknown }, type?: string): N {
  if (!shared.has(held)) {
    const v = held.value;
    shared.set(held, Array.isArray(v) ? T.uniformArray(v, "float") : (T.uniform(v, type)).setGroup(T.renderGroup).onRenderUpdate(() => held.value));
  }
  return shared.get(held);
}

/** How far ahead of the eye, as the haze counts it. */
export const depthOfFog = (): N => T.positionView.z.negate();
