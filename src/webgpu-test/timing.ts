// PROTOTYPE — how long each frame takes, for either renderer. What it gathers is at window.__timing.

import type { Camera, Object3D, WebGLRenderer } from "three";
import type { Renderer } from "three/webgpu";

export interface Timing {
  /** For each frame of the page (ms): when it began, and what the calls that draw took of it. */
  frames: { at: number; cpu: number }[];
  /** What the graphics card took of each frame that it told us about (ms), for the cab and for the world. */
  gpu: Record<string, number[]>;
  /** When each of them first drew to the page, and when the drive could begin (ms since the page was asked for). */
  first: Record<string, number>;
  renderers: Record<string, unknown>;
  /** What each of them drew last. */
  seen: Record<string, { scene: Object3D; camera: Camera }>;
  /** What draws: WebGL, WebGPU, or the new renderer on WebGL 2. */
  backend: string;
  /** What the page complained of. */
  said: string[];
  /** Asks for a picture of the next frame, which then is in `picture`. */
  shoot: boolean;
  picture: string | null;
}
export const timing: Timing = { frames: [], gpu: {}, first: {}, renderers: {}, seen: {}, backend: "WebGL", said: [], shoot: false, picture: null };
Object.assign(window, { __timing: timing });

const say = (...what: unknown[]) => { if (timing.said.length < 40) timing.said.push(what.map(String).join(" ").slice(0, 240)); };
for (const k of ["error", "warn"] as const) { const plain = console[k]; console[k] = (...what: unknown[]) => { say(...what); plain(...what); }; }
addEventListener("error", (e) => say("error:", e.message));
addEventListener("unhandledrejection", (e) => say("rejected:", e.reason));

/** A picture of a frame: what is behind the windscreen, and the cab over it. */
const shots = new Map<string, HTMLCanvasElement>();
function shoot(name: string, from: HTMLCanvasElement): void {
  const to = document.createElement("canvas");
  [to.width, to.height] = [640, 360];
  to.getContext("2d")!.drawImage(from, 0, 0, 640, 360);
  shots.set(name, to);
}
function develop(): void {
  const all = document.createElement("canvas"), ctx = all.getContext("2d")!;
  [all.width, all.height] = [640, 360];
  for (const name of ["world", "cab"]) if (shots.has(name)) ctx.drawImage(shots.get(name)!, 0, 0);
  timing.picture = all.toDataURL("image/jpeg", 0.8);
  shots.clear();
  timing.shoot = false;
}

const tick = (at: number) => {
  if (shots.size) develop();
  if (!timing.first.ready && (window as unknown as { __ensen?: { waiting: boolean } }).__ensen?.waiting === false) timing.first.ready = performance.now();
  timing.frames.push({ at, cpu: 0 }); if (timing.frames.length > 60_000) timing.frames.splice(0, 30_000); requestAnimationFrame(tick); };
requestAnimationFrame(tick);

export function timed<R extends WebGLRenderer>(renderer: R, name: string, gpu: boolean): R {
  const { render } = renderer, newer = renderer as unknown as Renderer & { isRenderer?: boolean };
  timing.renderers[name] = renderer;
  const took: number[] = timing.gpu[name] = [];
  const clock = gpu && !newer.isRenderer ? timer(renderer.getContext() as WebGL2RenderingContext, took) : null;
  let asked = false;
  if (newer.isRenderer) timing.backend = (newer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "WebGPU" : "WebGL 2 by the new renderer";
  // The new renderer draws its shadows by calling this again from within, which is not to be counted twice.
  let within = false;
  renderer.render = (scene, camera) => {
    if (within) { render.call(renderer, scene, camera); return; }
    within = true;
    if (!renderer.getRenderTarget()) timing.seen[name] = { scene, camera };
    const from = performance.now();
    clock?.begin();
    render.call(renderer, scene, camera);
    clock?.end();
    within = false;
    if (!renderer.getRenderTarget() && renderer.domElement.isConnected) timing.first[name] ??= performance.now();
    if (timing.shoot && !renderer.getRenderTarget()) shoot(name, renderer.domElement);
    const last = timing.frames[timing.frames.length - 1];
    if (last) last.cpu += performance.now() - from;
    if (gpu && newer.isRenderer && !asked) {
      asked = true;
      void newer.resolveTimestampsAsync().then((ms) => { asked = false; if (ms) took.push(ms); }, () => {});
    }
  };
  return renderer;
}

/** https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/ */
function timer(gl: WebGL2RenderingContext, took: number[]) {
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
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) took.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(q);
      }
    },
  };
}
