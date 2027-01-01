// PROTOTYPE — the game's own shaders in TSL. The game patches three.js's materials with
// `onBeforeCompile`, which WebGPURenderer never calls. Here each patch is known by the key it
// leaves on its material, its values are taken from what it gives a shader, and the nodes that
// do the same are put on the node material the renderer makes of it. The game's files stay as
// they are; in a real move each of these would stand where its GLSL stands now.

import * as THREE from "three/webgpu";

import { openAirM } from "../route/tunnels.ts";
import { ground, houses, inTilesInFull } from "./land.ts";
import { backdrop, dome, lamp } from "./own-shaders.ts";
import { lightingOf, darkness } from "./shut-out.ts";
import { T } from "./tsl.ts";
import { weathered } from "./weathered.ts";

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

/** A value of the material that is being drawn: materials of one kind share their shader, not this. */
class Own extends THREE.Node {
  private readonly key: string;
  private readonly node: N;
  constructor(key: string, value: unknown, type?: string) { super(); this.key = key; this.node = T.uniform(value, type); this.updateType = THREE.NodeUpdateType.OBJECT; }
  override update(frame: N): N { this.node.value = uniformsOf(frame.material)[this.key].value; }
  override generateNodeType(builder: N): N { return this.node.getNodeType(builder); }
  override setup(): N { return this.node; }
}
export const own = (m: THREE.Material, key: string, type?: string): N => T.nodeObject(new Own(key, uniformsOf(m)[key].value, type));

class OwnTexture extends THREE.TextureNode {
  key = "";
  override getUpdateType(): N { return THREE.NodeUpdateType.OBJECT; }
  override clone(): this { return Object.assign(super.clone(), { key: this.key }); }
  override update(frame?: N): N {
    const m = frame?.material as THREE.Material & { map: THREE.Texture };
    this.value = this.key === "map" ? m.map : uniformsOf(m)[this.key].value as THREE.Texture;
  }
}
/** A texture of the material that is being drawn, to be sampled where one likes. */
export function ownTexture(m: THREE.Material, key: string): N {
  const value = key === "map" ? (m as THREE.MeshStandardMaterial).map! : uniformsOf(m)[key].value as THREE.Texture;
  return T.nodeObject(Object.assign(new OwnTexture(value), { key }));
}

/** How far ahead of the eye, as the haze counts it. */
export const depthOfFog = (): N => T.positionView.z.negate();

export interface Page { exposure: number; /** Whether the browser copies a VideoFrame to the graphics card. */ takesFrames: boolean }

export function translate(renderer: THREE.WebGPURenderer, inline: boolean): Page {
  const page: Page = { exposure: 1, takesFrames: true }, exposure = everywhere({ get value() { return page.exposure; } });
  const library = renderer.library as unknown as { fromMaterial(m: THREE.Material): THREE.NodeMaterial | null }, plain = library.fromMaterial.bind(library);
  const onPage = (builder: N) => inline && builder.renderer.getRenderTarget() === null;
  const asSeen = (light: N): N => T.sRGBTransferOETF(T.acesFilmicToneMapping(light, exposure));

  library.fromMaterial = (material) => {
    if ((material as THREE.NodeMaterial).isNodeMaterial) return plain(material);
    const { type } = material, key = material.customProgramCacheKey();
    if (type === "ShaderMaterial") {
      const u = uniformsOf(material);
      return "sunWay" in u ? dome(material, onPage, asSeen) : "spread" in u ? backdrop(material, inline, page) : lamp(material, inline);
    }
    const node = plain(material);
    if (!node) return null;
    const kind = /shutOut (\w+)/.exec(key)?.[1] as Kind | undefined, matte = key.includes(" matte"), gone = kind ? darkness(kind) : null;
    if (key.includes("uNoise")) weathered(node as THREE.MeshStandardNodeMaterial, material);
    if (key.includes(" land")) ground(node as THREE.MeshStandardNodeMaterial, material, key.includes(" marked"));
    if (key.includes(" house")) houses(node as THREE.MeshStandardNodeMaterial, material);
    if (key.includes("leaveOut")) node.maskNode = inTilesInFull(material);
    if (gone || matte) (node).setupLightingModel = () => lightingOf(node as THREE.MeshPhysicalNodeMaterial, gone, matte);

    // WebGLRenderer mixes in the haze after tone mapping, in the page's own colours; the new one before, as light.
    (node).setupOutput = (builder: N, lit: N): N => {
      const { fog } = builder.scene as { fog: THREE.Fog | null }, here = onPage(builder);
      let out = lit;
      if (here) out = T.vec4(material.toneMapped ? asSeen(out.rgb) : T.sRGBTransferOETF(out.rgb), out.a);
      if (fog && (material as THREE.MeshStandardMaterial).fog) {
        const { color, near, far, openAir } = haze(fog), depth = depthOfFog(), through = gone ? T.mix(depth, T.min(depth, openAir), gone.fragment) : depth;
        out = T.vec4(T.mix(out.rgb, here ? T.sRGBTransferOETF(color) : color, T.smoothstep(near, far, through)), out.a);
      }
      return material.premultipliedAlpha ? T.premultiplyAlpha(out) : out;
    };
    // What draws from lists of its own has more to say (plants.ts).
    (material.userData.nodes as ((node: N) => void) | undefined)?.(node);
    return node;
  };
  return page;
}

const hazes = new WeakMap<THREE.Fog, N>();
function haze(fog: THREE.Fog): N {
  if (!hazes.has(fog)) {
    const at = (key: "color" | "near" | "far") => everywhere({ get value() { return fog[key]; } });
    hazes.set(fog, { color: at("color"), near: at("near"), far: at("far"), openAir: everywhere(openAirM) });
  }
  return hazes.get(fog);
}
