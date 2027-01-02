// PROTOTYPE — one place of the world, or a cab, drawn again and again by a renderer of its own: the present one or the new one, with the
// same scene, the same camera and the same canvas size. The game builds the place with the renderer it has and is then held still.
//
//   &bench=webgl|webgpu    which renderer
//   &at=M &keys=v          where the train is put, and what is pressed there
//   &look=plain            three.js's own materials without any shader of ours (both renderers); lit: with the light outside that all of
//                          them read (light.ts), and the sky; full: as they are, which the new renderer can only of a cab
//   &part=world|cab|both   which of the two pictures; &every=3: the cab only every third time, as the game has it on a screen of 120 a second
//   &still                 the camera moves and the world does not, where the game has it the other way round
//   &bundle                all of the world recorded once (BundleGroup), and played back
//   &only=few|half         ten triangles of every mesh, or every second mesh: what draws cost, and what triangles do
//   &aside                 into a picture of its own in place of a canvas, without tone mapping
//   &told=URL              where the result goes

import * as THREE from "three/webgpu";
import { WebGLRenderer } from "three";

import { putBack, readBack } from "./copies.ts";
import { dress } from "./plain.ts";
import { teach, widen } from "./teach.ts";
import { uniformsOf } from "./values.ts";
import { timing } from "./timing.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const channel = new MessageChannel(), waiting: (() => void)[] = [];
channel.port1.onmessage = () => waiting.shift()?.();
/** The shortest pause in which the browser can do something else. */
const turn = () => new Promise<void>((done) => { waiting.push(done); channel.port2.postMessage(0); });
const at = (v: number[], f: number) => (v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(f * v.length))] : NaN);

interface Drawer { renderer: WebGLRenderer; draw(scene: THREE.Scene, camera: THREE.Camera): void; /** Ends when the card has done all that it was given. */ done(): Promise<void>; info(): { draws: number; triangles: number }; backend: string }

async function drawer(kind: string, canvas: HTMLCanvasElement, width: number, height: number, ratio: number, scene: THREE.Scene, like: WebGLRenderer, alpha: boolean): Promise<Drawer> {
  // Smoothed in a picture of its own, by either renderer in the same way, and never shown: what the browser does for a canvas is left out.
  const aside = new URLSearchParams(location.search).has("aside") ? new THREE.RenderTarget(width * ratio, height * ratio, { samples: 4, generateMipmaps: false }) : null;
  if (kind === "webgl") {
    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: "high-performance" }), gl = renderer.getContext() as WebGL2RenderingContext;
    renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = like.toneMappingExposure;
    return {
      renderer, backend: "WebGL", draw: (s, c) => { if (aside) renderer.setRenderTarget(aside as never); renderer.render(s, c); }, info: () => ({ draws: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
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
    renderer: renderer as unknown as WebGLRenderer, backend: device ? "WebGPU" : "WebGL 2 by the new renderer", draw: (s, c) => { if (aside) renderer.setRenderTarget(aside); through.render(s, c); }, info: () => ({ draws: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }),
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
  const like = timing.renderers.world as WebGLRenderer | undefined, ratio = Number(params.get("ratio") ?? 2) / devicePixelRatio;
  for (const it of document.body.children) (it as HTMLElement).style.display = "none";
  const world = part === "cab" ? null : await layer("world", kind, look, ratio), cab = part === "world" ? null : await layer("cab", kind, "full", ratio), { left } = world ?? cab!, every = Number(params.get("every") ?? 1);
  /** All goes by, as when the train runs: every place has to be worked out again. */
  const eye = world?.camera.position.clone(), still = params.has("still");
  const go = (i: number) => {
    if (still) { if (world) { world.camera.position.x = eye!.x + 0.01 * Math.sin(i * 0.3); world.camera.updateMatrixWorld(); } return; }
    for (const [it, { x }] of world?.moved ?? []) { it.position.x = x + 0.01 * Math.sin(i * 0.3); it.updateMatrix(); }
  };
  let pictures = 0;
  // As the game does it: the cab first, which it draws only every third time where the screen is a quick one, and then the world behind it.
  const d = {
    backend: (world ?? cab!).drawer.backend,
    draw() { if (cab && pictures++ % every === 0) cab.drawer.draw(cab.scene, cab.camera); if (world) world.drawer.draw(world.scene, world.camera); },
    async done() { await Promise.all([world?.drawer.done(), cab?.drawer.done()]); },
    info() { const all = [world, cab].flatMap((l) => (l ? [l.drawer.info()] : [])); return { draws: all.reduce((n, v) => n + v.draws, 0), triangles: all.reduce((n, v) => n + v.triangles, 0) }; },
  };
  const calls = params.has("calls") ? counted() : null;
  const firstAt = performance.now();
  d.draw(); await d.done();
  const firstMs = performance.now() - firstAt;
  for (let i = 0; i < 40; i++) { go(i); d.draw(); await d.done(); }
  const before = d.info(); d.draw(); await d.done();
  const after = d.info(), info = d.backend === "WebGL" ? after : { draws: after.draws - before.draws, triangles: after.triangles - before.triangles }, out: Record<string, unknown> = { kind, backend: d.backend, look, part, every, left, ratio, like: like?.getPixelRatio(), pos: e.pos, firstMs, ...info };
  if (calls) { calls.clear(); for (let i = 0; i < 100; i++) { go(i); d.draw(); await turn(); } out.calls = calls.told(100); calls.off(); await d.done(); }
  // As fast as it goes, with the card never left without work: what is slower, the page or the card, decides how long a picture takes.
  // Firefox tells only every 100 ms that the card is done with something, so a good many may be on their way. Each ends before the next
  // task, and nothing waits for the screen or for the page to be put together.
  const EACH = 8, MOST = 10, ms = seconds * 1000;
  const flood = async () => {
    const ahead: Promise<void>[] = [], cpu: number[] = [], from = performance.now(); let n = 0;
    while (performance.now() - from < ms) {
      go(n);
      const a = performance.now(); d.draw(); cpu.push(performance.now() - a);
      if (++n % EACH === 0) { ahead.push(d.done()); if (ahead.length > MOST) await ahead.shift(); }
      await turn();
    }
    await Promise.all(ahead); await d.done();
    return { frame: (performance.now() - from) / n, cpu: at(cpu, 0.5), cpuMean: cpu.reduce((a, b) => a + b, 0) / n, cpu99: at(cpu, 0.99) };
  };
  await flood();
  Object.assign(out, await flood());
  // The same as the browser shows it, a picture each time that it asks for one; it does not wait for the screen where it is told not to (layout.frame_rate).
  // What is still on its way at the end is waited for, or pictures that pile up before the card would pass for quick ones.
  const gaps: number[] = [], cpuShown: number[] = [], began = performance.now();
  await new Promise<void>((over) => {
    const until = performance.now() + ms; let last = 0, n = 0;
    const next = (): void => { const now = performance.now(); if (last) gaps.push(now - last); last = now; go(n++); const a = performance.now(); d.draw(); cpuShown.push(performance.now() - a); if (now < until) ask(next); else over(); };
    ask(next);
  });
  const loopMs = performance.now() - began;
  await d.done();
  const wholeMs = performance.now() - began;
  Object.assign(out, { shownAll: wholeMs / gaps.length, drainMs: wholeMs - loopMs, shown: gaps.reduce((a, b) => a + b, 0) / gaps.length, shown50: at(gaps, 0.5), shown99: at(gaps, 0.99), cpuShown: at(cpuShown, 0.5) });
  if (params.has("shoot")) {
    pictures = 0; d.draw();
    const small = document.createElement("canvas"), c = small.getContext("2d")!; [small.width, small.height] = [1280, 720];
    for (const l of [world, cab]) if (l) c.drawImage(l.canvas, 0, 0, 1280, 720);
    out.picture = small.toDataURL("image/png");
  }
  const broken = timing.said.find((v) => /creation failed|ValidationError/.test(v));
  if (broken) throw new Error(`something was not drawn: ${broken}`);
  return { ...out, said: [...new Set(timing.said)].slice(0, 12) };
}

interface Layer { scene: THREE.Scene; camera: THREE.Camera; canvas: HTMLCanvasElement; drawer: Drawer; left: Record<string, number>; moved: (readonly [THREE.Object3D, THREE.Vector3])[] }
/** The world or the cab as the game drew it last, on a canvas and with a renderer of its own; `ratio` times as sharp as the game has it. */
async function layer(part: "world" | "cab", kind: string, look: string, ratio: number): Promise<Layer> {
  const { scene, camera } = timing.seen[part] as { scene: THREE.Scene; camera: THREE.PerspectiveCamera }, like = timing.renderers[part] as WebGLRenderer, canvas = document.createElement("canvas");
  Object.assign(canvas.style, { position: "fixed", left: "0", top: "0", width: "1280px", height: "720px", display: "block" });
  document.body.append(canvas);
  const left = dress(scene, look);
  if (kind !== "webgl") widen(scene);
  const params = new URLSearchParams(location.search), only = params.get("only");
  if (only && part === "world") { let n = 0; scene.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (!g) return; if (only === "half") { if (n++ % 2) o.layers.mask = 0; } else { g.drawRange = { start: 0, count: 30 }; g.setDrawRange = () => {}; } }); }
  if (params.has("bundle") && part === "world" && kind !== "webgl") {
    const all = new THREE.BundleGroup(), some = scene.children.filter((o) => !(o as THREE.Light).isLight && !(o as THREE.Mesh).isMesh);
    for (const o of some) { scene.remove(o); all.add(o); }
    scene.add(all);
  }
  const sun = scene.children.find((it) => (it as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight, kept = look === "plain" || part === "cab" ? null : readBack(like, sun, pictured(scene));
  const it = await drawer(kind, canvas, 1280, 720, ratio * like.getPixelRatio(), scene, like, part === "cab");
  if (kept) putBack(it.renderer, sun, kept);
  // What the game's own renderer made to be mirrored is on its card, and no other can read it.
  const sky = new Float32Array(4 * 64 * 32);
  for (let i = 0; i < 64 * 32; i++) sky.set(i < 64 * 16 ? [0.25, 0.22, 0.18, 1] : [0.4, 0.5, 0.7, 1], 4 * i);
  if (scene.environment) { const t = new THREE.DataTexture(sky, 64, 32, THREE.RGBAFormat, THREE.FloatType, THREE.EquirectangularReflectionMapping); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; scene.environment = t; }
  return { scene, camera, canvas, drawer: it, left, moved: scene.children.map((c) => [c, c.position.clone()] as const) };
}

/** The pictures of plants, which the game's renderer took. */
function pictured(scene: THREE.Scene): THREE.Texture[] {
  const all = new Set<THREE.Texture>();
  scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m?.customProgramCacheKey?.().includes("plant pictures")) for (const k of ["pictures", "faces_"]) all.add(uniformsOf(m)[k].value as THREE.Texture); });
  return [...all];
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
