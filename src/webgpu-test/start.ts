// PROTOTYPE — the game drawn by three.js's WebGPURenderer, for the test written up in
// docs/webgpu-test.md. Dev only: route-page.ts loads it where the address asks for it.
//
//   &renderer=webgl       the renderer the game has, only timed
//   &renderer=webgpu      WebGPURenderer
//   &renderer=webgpu-gl   the same on its WebGL 2 fallback
//   &pass=own             colours and haze the new renderer's own way: light is added up in a half-float
//                         buffer and tone mapped afterwards, all of it. Left out, each material does it itself
//                         as WebGLRenderer's do, and the buffer is not needed.
//   &stock                without the two mends below for what three.js 0.185.1 makes anew while driving
//   &canvas               the film by way of a canvas, as where the browser cannot copy a VideoFrame to the graphics card
//   &ao                   ambient occlusion on the built world, or &ao=only for nothing else; goes with &pass=own
//   &gpu                  also times the graphics card

import * as THREE from "three/webgpu";

import { make } from "../route/renderers.ts";
import { contact } from "./contact.ts";
import { LampQuads } from "./lamps.ts";
import { timed } from "./timing.ts";
import { translate } from "./translate.ts";

type Classic = ReturnType<typeof make.renderer>;

export async function start(params: URLSearchParams): Promise<void> {
  const asked = params.get("renderer"), gpu = params.has("gpu"), plain = make.renderer;
  if (asked !== "webgpu" && asked !== "webgpu-gl") {
    make.renderer = (options) => timed(plain(options), options.alpha ? "cab" : "world", gpu);
    return;
  }
  // `init` is asynchronous and the game makes its renderers where it cannot wait: both are made ready first.
  const inline = params.get("pass") !== "own" && !params.has("ao");
  const mended = !params.has("stock"), ready = await Promise.all([true, false].map((alpha) => open(alpha, asked === "webgpu-gl", inline, gpu, mended)));
  make.renderer = ({ alpha }) => timed(ready[alpha ? 0 : 1], alpha ? "cab" : "world", gpu);
  make.reflections = (renderer) => {
    const pmrem = new THREE.PMREMGenerator(renderer as unknown as THREE.Renderer), { fromScene } = pmrem;
    let kept: THREE.RenderTarget | null = null;
    // A new picture to mirror is a new shader for all that mirrors it. The same one drawn again is not.
    if (mended) pmrem.fromScene = (scene, sigma, near, far, options) => {
      kept = fromScene.call(pmrem, scene, sigma, near, far, { ...options, ...(kept && { renderTarget: kept }) });
      return Object.assign(kept, { dispose() {} });
    };
    return pmrem as unknown as ReturnType<typeof make.reflections>;
  };
  // WebGPU has no vertex format of three bytes.
  make.tints = (rgb) => new THREE.InstancedBufferAttribute(Float32Array.from(rgb, (v) => v / 255), 3);
  make.lamps = (material) => new THREE.Mesh(new LampQuads(), material) as unknown as ReturnType<typeof make.lamps>;
}

async function open(alpha: boolean, forceWebGL: boolean, inline: boolean, trackTimestamp: boolean, mended: boolean): Promise<Classic> {
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha, powerPreference: "high-performance", forceWebGL, trackTimestamp });
  // With nothing left to do after a frame, the renderer draws straight to the page. It asks for a smooth canvas only if it knows that by now.
  if (inline) renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  await renderer.init();
  const look = translate(renderer, inline);
  look.takesFrames = !new URLSearchParams(location.search).has("canvas") && takesFrames(renderer);
  if (mended) {
    // Up to so many copies of a mesh have their places in a uniform buffer, whose length is part of the shader: a shader for every number of copies.
    const { backend } = renderer as unknown as { backend: { createNodeBuilder(...of: unknown[]): { getUniformBufferLimit(): number } } }, { createNodeBuilder } = backend;
    backend.createNodeBuilder = (...of) => Object.assign(createNodeBuilder.apply(backend, of), { getUniformBufferLimit: () => 0 });
  }
  if (inline) {
    Object.defineProperty(renderer, "toneMapping", { get: () => THREE.NoToneMapping, set() {} });
    Object.defineProperty(renderer, "toneMappingExposure", { get: () => look.exposure, set: (v: number) => { look.exposure = v; } });
  }

  // Shadows are asked for at their lights here, not at the renderer.
  let due = false;
  const behind = new THREE.Color(), shaded = !alpha && new URLSearchParams(location.search).has("ao") ? contact(renderer) : null;
  const { render } = renderer, shadowMap = renderer.shadowMap as typeof renderer.shadowMap & { autoUpdate: boolean; needsUpdate: boolean };
  Object.defineProperty(shadowMap, "needsUpdate", { get: () => due, set: (v: boolean) => { due = v; } });
  renderer.render = (scene, camera) => {
    if (due) scene.traverse((it) => {
      const { shadow } = it as THREE.DirectionalLight;
      if (shadow && (it as THREE.Light).isLight) Object.assign(shadow, { autoUpdate: false, needsUpdate: true });
    });
    due = false;
    // A plain background is not tone mapped either, but it is put into the page's own colours.
    const held = scene as THREE.Scene, { background } = held;
    if (inline && background instanceof THREE.Color && !renderer.getRenderTarget()) held.background = behind.copyLinearToSRGB(background);
    if (shaded && held.isScene && !renderer.getRenderTarget()) shaded(held, camera); else render.call(renderer, scene, camera);
    held.background = background;
  };
  return Object.assign(renderer, { forceContextLoss() {} }) as unknown as Classic;
}

/** Firefox throws at this: https://bugzilla.mozilla.org/show_bug.cgi?id=1827116 */
function takesFrames(renderer: THREE.WebGPURenderer): boolean {
  const { device } = renderer.backend as unknown as { device?: { createTexture(o: object): { destroy(): void }; queue: { copyExternalImageToTexture(from: object, to: object, size: number[]): void } } };
  if (!device || !("VideoFrame" in window)) return true;
  const frame = new VideoFrame(new Uint8Array(16), { format: "RGBA", codedWidth: 2, codedHeight: 2, timestamp: 0 }), texture = device.createTexture({ size: [2, 2], format: "rgba8unorm", usage: 0x02 | 0x10 });
  try { device.queue.copyExternalImageToTexture({ source: frame }, { texture }, [2, 2]); return true; } catch { return false; } finally { frame.close(); texture.destroy(); }
}
