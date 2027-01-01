// PROTOTYPE — one place of the world, or a cab, drawn again and again by a renderer of its own: the present one or the new one, with the
// same scene, the same camera and the same canvas size. The game builds the place with the renderer it has and is then held still.
//
//   &bench=webgl|webgpu    which renderer
//   &at=M &keys=v          where the train is put, and what is pressed there
//   &look=plain            three.js's own materials without any shader of ours (both renderers); lit: with the light outside that all of
//                          them read (light.ts), and the sky; full: as they are, which the new renderer can only of a cab
//   &part=world|cab        which of the two pictures
//   &told=URL              where the result goes

import * as THREE from "three/webgpu";
import { WebGLRenderer } from "three";

import { putBack, readBack } from "./copies.ts";
import { dress } from "./plain.ts";
import { teach, widen } from "./teach.ts";
import { timing } from "./timing.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const channel = new MessageChannel(), waiting: (() => void)[] = [];
channel.port1.onmessage = () => waiting.shift()?.();
/** The shortest pause in which the browser can do something else. */
const turn = () => new Promise<void>((done) => { waiting.push(done); channel.port2.postMessage(0); });
const at = (v: number[], f: number) => (v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(f * v.length))] : NaN);

interface Drawer { renderer: WebGLRenderer; draw(scene: THREE.Scene, camera: THREE.Camera): void; /** Ends when the card has done all that it was given. */ done(): Promise<void>; info(): { draws: number; triangles: number }; backend: string }

async function drawer(kind: string, canvas: HTMLCanvasElement, width: number, height: number, ratio: number, scene: THREE.Scene, like: WebGLRenderer, alpha: boolean): Promise<Drawer> {
  if (kind === "webgl") {
    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: "high-performance" }), gl = renderer.getContext() as WebGL2RenderingContext;
    renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = like.toneMappingExposure;
    return {
      renderer, backend: "WebGL", draw: (s, c) => renderer.render(s, c), info: () => ({ draws: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
      async done() {
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
        gl.flush();
        while (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) await turn();
        gl.deleteSync(fence);
      },
    };
  }
  if (new URLSearchParams(location.search).has("discard")) discard();
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha, powerPreference: "high-performance", forceWebGL: kind === "webgpu-gl" });
  await renderer.init();
  renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = like.toneMappingExposure;
  teach(renderer, () => scene);
  // three.js 0.188 has this for what December's prototype did by hand: each material does its own tone mapping, and no buffer is needed between.
  const through = new THREE.DirectRenderPipeline(renderer), { device } = renderer.backend as unknown as { device: { queue: { onSubmittedWorkDone(): Promise<void> } } | undefined };
  return {
    renderer: renderer as unknown as WebGLRenderer, backend: device ? "WebGPU" : "WebGL 2 by the new renderer", draw: (s, c) => through.render(s, c), info: () => ({ draws: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }),
    done: async () => { await device?.queue.onSubmittedWorkDone(); },
  };
}

export async function bench(params: URLSearchParams): Promise<void> {
  const told = params.get("told"), tell = (what: object) => { Object.assign(window, { __bench: what }); if (told) void fetch(told, { method: "POST", mode: "no-cors", body: JSON.stringify(what) }); };
  try { tell(await run(params)); } catch (err) { tell({ failed: err instanceof Error ? `${err.message}\n${err.stack}` : String(err), said: timing.said }); }
}

async function run(params: URLSearchParams): Promise<object> {
  const game = window as unknown as { __ensen?: any }, kind = params.get("bench")!, part = params.get("part") ?? "world", look = params.get("look") ?? "plain", seconds = Number(params.get("seconds") ?? 4);
  while (!game.__ensen || game.__ensen.waiting) await sleep(50);
  const e = game.__ensen;
  if (params.has("at")) { e.seekTo(Number(params.get("at"))); await sleep(300); }
  for (const key of params.get("keys") ?? "") { dispatchEvent(new KeyboardEvent("keydown", { key })); await sleep(300); }
  for (let i = 0; i < 300 && !(e.outside?.readyAt(e.pos) ?? true); i++) await sleep(50);
  await sleep(Number(params.get("settle") ?? 2500));
  // The game stands still from here on.
  const ask = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = () => 0;
  await sleep(200);
  const { scene, camera } = timing.seen[part] as { scene: THREE.Scene; camera: THREE.PerspectiveCamera };
  const like = timing.renderers[part] as WebGLRenderer, ratio = params.has("ratio") ? Number(params.get("ratio")) * like.getPixelRatio() / devicePixelRatio : like.getPixelRatio(), width = 1280, height = 720, canvas = document.createElement("canvas");
  for (const it of document.body.children) (it as HTMLElement).style.display = "none";
  Object.assign(canvas.style, { position: "fixed", left: "0", top: "0", width: "1280px", height: "720px", display: "block" });
  document.body.append(canvas);
  const left = dress(scene, look);
  if (kind !== "webgl") widen(scene);
  const sun = scene.children.find((it) => (it as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight, kept = look === "plain" || part === "cab" ? null : readBack(like, sun);
  const d = await drawer(kind, canvas, width, height, ratio, scene, like, part === "cab");
  if (kept) putBack(d.renderer, sun, kept);
  // What the game's own renderer made to be mirrored is on its card, and no other can read it.
  const sky = new Float32Array(4 * 64 * 32);
  for (let i = 0; i < 64 * 32; i++) sky.set(i < 64 * 16 ? [0.25, 0.22, 0.18, 1] : [0.4, 0.5, 0.7, 1], 4 * i);
  if (scene.environment) { const t = new THREE.DataTexture(sky, 64, 32, THREE.RGBAFormat, THREE.FloatType, THREE.EquirectangularReflectionMapping); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; scene.environment = t; }
  const moved = scene.children.map((it) => [it, it.position.clone()] as const);
  /** All goes by, as when the train runs: every place has to be worked out again. */
  const go = (i: number) => { for (const [it, { x }] of moved) { it.position.x = x + 0.01 * Math.sin(i * 0.3); it.updateMatrix(); } };
  const calls = params.has("calls") ? counted() : null;
  const firstAt = performance.now();
  d.draw(scene, camera); await d.done();
  const firstMs = performance.now() - firstAt;
  for (let i = 0; i < 40; i++) { go(i); d.draw(scene, camera); await d.done(); }
  const before = d.info(); d.draw(scene, camera); await d.done();
  const after = d.info(), info = d.backend === "WebGL" ? after : { draws: after.draws - before.draws, triangles: after.triangles - before.triangles }, out: Record<string, unknown> = { kind, backend: d.backend, look, part, left, ratio, pos: e.pos, firstMs, ...info };
  if (calls) { calls.clear(); for (let i = 0; i < 100; i++) { go(i); d.draw(scene, camera); await turn(); } out.calls = calls.told(100); calls.off(); await d.done(); }
  // As fast as it goes, with the card never left without work: what is slower, the page or the card, decides how long a picture takes.
  // Firefox tells only every 100 ms that the card is done with something, so a good many may be on their way. Each ends before the next
  // task, and nothing waits for the screen or for the page to be put together.
  const EACH = 8, MOST = 10, ms = seconds * 1000;
  const flood = async () => {
    const ahead: Promise<void>[] = [], cpu: number[] = [], from = performance.now(); let n = 0;
    while (performance.now() - from < ms) {
      go(n);
      const a = performance.now(); d.draw(scene, camera); cpu.push(performance.now() - a);
      if (++n % EACH === 0) { ahead.push(d.done()); if (ahead.length > MOST) await ahead.shift(); }
      await turn();
    }
    await Promise.all(ahead); await d.done();
    return { frame: (performance.now() - from) / n, cpu: at(cpu, 0.5), cpuMean: cpu.reduce((a, b) => a + b, 0) / n, cpu99: at(cpu, 0.99) };
  };
  await flood();
  Object.assign(out, await flood());
  // The same as the browser shows it, a picture each time that it asks for one; it does not wait for the screen where it is told not to (layout.frame_rate).
  const gaps: number[] = [], cpuShown: number[] = [];
  await new Promise<void>((over) => {
    const until = performance.now() + ms; let last = 0, n = 0;
    const next = (): void => { const now = performance.now(); if (last) gaps.push(now - last); last = now; go(n++); const a = performance.now(); d.draw(scene, camera); cpuShown.push(performance.now() - a); if (now < until) ask(next); else over(); };
    ask(next);
  });
  Object.assign(out, { shown: gaps.reduce((a, b) => a + b, 0) / gaps.length, shown50: at(gaps, 0.5), shown99: at(gaps, 0.99), cpuShown: at(cpuShown, 0.5) });
  if (params.has("shoot")) { d.draw(scene, camera); const small = document.createElement("canvas"); [small.width, small.height] = [1280, 720]; small.getContext("2d")!.drawImage(canvas, 0, 0, 1280, 720); out.picture = small.toDataURL("image/png"); }
  return { ...out, said: [...new Set(timing.said)].slice(0, 12) };
}

/** Counts the calls to WebGPU and what they take, in a picture. */
function counted() {
  const all = new Map<string, [number, number]>(), undo: (() => void)[] = [], G = window as unknown as Record<string, { prototype: Record<string, (...of: unknown[]) => unknown> } | undefined>;
  for (const of of ["GPUQueue", "GPUDevice", "GPUCommandEncoder", "GPURenderPassEncoder", "GPUCanvasContext", "GPUTexture", "GPUBuffer"]) {
    const it = G[of]?.prototype;
    for (const name of it ? Object.getOwnPropertyNames(it) : []) {
      const { value: plain } = Object.getOwnPropertyDescriptor(it, name)!;
      if (typeof plain !== "function" || name === "constructor") continue;
      const sum: [number, number] = [0, 0];
      all.set(`${of}.${name}`, sum);
      it![name] = function (this: unknown, ...with_: unknown[]) { const a = performance.now(), got = plain.apply(this, with_); sum[0]++; sum[1] += performance.now() - a; return got; };
      undo.push(() => { it![name] = plain; });
    }
  }
  return { clear: () => { for (const s of all.values()) s.fill(0); }, off: () => { for (const back of undo) back(); }, told: (n: number) => Object.fromEntries([...all].filter(([, [c]]) => c).sort(([, a], [, b]) => b[1] - a[1]).map(([k, [c, ms]]) => [k, `${(c / n).toFixed(1)}x ${(ms / n).toFixed(3)}ms`])) };
}

/** Of a smoothed picture three.js 0.188 keeps every sample and its depth, which nobody reads again when it was the page's. */
function discard(): void {
  const it = (window as any).GPUCommandEncoder.prototype, { beginRenderPass } = it;
  it.beginRenderPass = function (o: any) {
    const first = o.colorAttachments[0];
    if (first?.resolveTarget && first.loadOp === "clear") { first.storeOp = "discard"; if (o.depthStencilAttachment) o.depthStencilAttachment.depthStoreOp = "discard"; }
    return beginRenderPass.call(this, o);
  };
}
