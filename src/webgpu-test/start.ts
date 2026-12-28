// PROTOTYPE — the game drawn by three.js's WebGPURenderer, for the test written up in
// docs/webgpu-test.md. Dev only: route-page.ts loads it where the address asks for it.
//
//   &renderer=webgl       the renderer the game has, only timed
//   &renderer=webgpu      WebGPURenderer
//   &renderer=webgpu-gl   the same on its WebGL 2 fallback
//   &pass=own             colours and haze the new renderer's own way: light is added up in a half-float
//                         buffer and tone mapped afterwards, all of it. Left out, each material does it itself
//                         as WebGLRenderer's do, and the buffer is not needed.
//   &gpu                  also times the graphics card

import * as THREE from "three/webgpu";

import { make } from "../route/renderers.ts";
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
  const inline = params.get("pass") !== "own";
  const ready = await Promise.all([true, false].map((alpha) => open(alpha, asked === "webgpu-gl", inline, gpu)));
  make.renderer = ({ alpha }) => timed(ready[alpha ? 0 : 1], alpha ? "cab" : "world", gpu);
  make.reflections = (renderer) => new THREE.PMREMGenerator(renderer as unknown as THREE.Renderer) as unknown as ReturnType<typeof make.reflections>;
  // WebGPU has no vertex format of three bytes.
  make.tints = (rgb) => new THREE.InstancedBufferAttribute(Float32Array.from(rgb, (v) => v / 255), 3);
  make.lamps = (material) => new THREE.Mesh(new LampQuads(), material) as unknown as ReturnType<typeof make.lamps>;
}

async function open(alpha: boolean, forceWebGL: boolean, inline: boolean, trackTimestamp: boolean): Promise<Classic> {
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha, powerPreference: "high-performance", forceWebGL, trackTimestamp });
  // With nothing left to do after a frame, the renderer draws straight to the page. It asks for a smooth canvas only if it knows that by now.
  if (inline) renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  await renderer.init();
  const look = translate(renderer, inline);
  if (inline) {
    Object.defineProperty(renderer, "toneMapping", { get: () => THREE.NoToneMapping, set: (v: THREE.ToneMapping) => { look.toneMapping = v; } });
    Object.defineProperty(renderer, "toneMappingExposure", { get: () => 1, set: (v: number) => { look.exposure = v; } });
  }

  // Shadows are asked for at their lights here, not at the renderer.
  let due = false;
  const { render } = renderer, shadowMap = renderer.shadowMap as typeof renderer.shadowMap & { autoUpdate: boolean; needsUpdate: boolean };
  Object.defineProperty(shadowMap, "needsUpdate", { get: () => due, set: (v: boolean) => { due = v; } });
  renderer.render = (scene, camera) => {
    if (due) scene.traverse((it) => {
      const { shadow } = it as THREE.DirectionalLight;
      if (shadow && (it as THREE.Light).isLight) Object.assign(shadow, { autoUpdate: false, needsUpdate: true });
    });
    due = false;
    render.call(renderer, scene, camera);
  };
  return Object.assign(renderer, { forceContextLoss() {} }) as unknown as Classic;
}
