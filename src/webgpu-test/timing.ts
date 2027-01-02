// PROTOTYPE — for bench.ts: what the game's renderers drew to the page last, and what the page complained of.

import type { Camera, Object3D, WebGLRenderer } from "three";

export const timing = { renderers: {} as Record<string, WebGLRenderer>, seen: {} as Record<string, { scene: Object3D; camera: Camera }>, said: [] as string[] };
Object.assign(window, { __timing: timing });

const say = (...what: unknown[]) => { if (timing.said.length < 40) timing.said.push(what.map(String).join(" ").slice(0, 240)); };
for (const k of ["error", "warn"] as const) { const plain = console[k]; console[k] = (...what: unknown[]) => { say(...what); plain(...what); }; }
addEventListener("error", (e) => say("error:", e.message));
addEventListener("unhandledrejection", (e) => say("rejected:", e.reason));

export function timed(renderer: WebGLRenderer, name: string): WebGLRenderer {
  const { render } = renderer;
  timing.renderers[name] = renderer;
  renderer.render = (scene, camera) => {
    if (!renderer.getRenderTarget()) timing.seen[name] = { scene, camera };
    render.call(renderer, scene, camera);
  };
  return renderer;
}
