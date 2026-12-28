// PROTOTYPE — how long each frame takes, for either renderer. What it gathers is at window.__timing.

import type { Camera, Object3D, WebGLRenderer } from "three";
import type { Renderer } from "three/webgpu";

export interface Timing {
  /** For each frame of the page (ms): when it began, and what the calls that draw took of it. */
  frames: { at: number; cpu: number }[];
  /** What the graphics card took of each frame that it told us about (ms). */
  gpu: number[];
  renderers: Record<string, unknown>;
  /** What each of them drew last. */
  seen: Record<string, { scene: Object3D; camera: Camera }>;
}
export const timing: Timing = { frames: [], gpu: [], renderers: {}, seen: {} };
Object.assign(window, { __timing: timing });

const tick = (at: number) => { timing.frames.push({ at, cpu: 0 }); if (timing.frames.length > 60_000) timing.frames.splice(0, 30_000); requestAnimationFrame(tick); };
requestAnimationFrame(tick);

export function timed<R extends WebGLRenderer>(renderer: R, name: string, gpu: boolean): R {
  const { render } = renderer, newer = renderer as unknown as Renderer & { isRenderer?: boolean };
  timing.renderers[name] = renderer;
  const clock = gpu && !newer.isRenderer ? timer(renderer.getContext() as WebGL2RenderingContext) : null;
  let asked = false;
  renderer.render = (scene, camera) => {
    timing.seen[name] = { scene, camera };
    const from = performance.now();
    clock?.begin();
    render.call(renderer, scene, camera);
    clock?.end();
    const last = timing.frames[timing.frames.length - 1];
    if (last) last.cpu += performance.now() - from;
    if (gpu && newer.isRenderer && !asked) {
      asked = true;
      void newer.resolveTimestampsAsync("render").then((ms) => { asked = false; if (ms) timing.gpu.push(ms); }, () => {});
    }
  };
  return renderer;
}

/** https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/ */
function timer(gl: WebGL2RenderingContext) {
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  if (!ext) return null;
  const waiting: WebGLQuery[] = [];
  let depth = 0;
  return {
    begin() { if (depth++) return; const q = gl.createQuery()!; waiting.push(q); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); },
    end() {
      if (--depth) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = waiting.shift()!;
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) timing.gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(q);
      }
    },
  };
}
