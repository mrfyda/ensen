// PROTOTYPE — whether three.js still does what December's test had to mend or go round (docs/webgpu-test.md), without the game: webgpu-faults.html?told=URL

import * as THREE from "three/webgpu";

const G = window as any, told = new URLSearchParams(location.search).get("told");
let shaders = 0, pipelines = 0; const said: string[] = [];
for (const k of ["warn", "error"] as const) { const plain = console[k]; console[k] = (...what: unknown[]) => { said.push(what.map(String).join(" ").slice(0, 200)); plain(...what); }; }
for (const [name, add] of [["createShaderModule", () => { shaders++; }], ["createRenderPipeline", () => { pipelines++; }], ["createRenderPipelineAsync", () => { pipelines++; }]] as const) {
  const it = G.GPUDevice?.prototype, plain = it?.[name];
  if (plain) it[name] = function (o: unknown) { add(); return plain.call(this, o); };
}

async function run(): Promise<object> {
  const canvas = document.createElement("canvas"); document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true }); await renderer.init();
  renderer.setSize(320, 180, false);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100), out: Record<string, unknown> = { backend: (renderer.backend as any).isWebGPUBackend ? "WebGPU" : "WebGL 2" };
  camera.position.z = 8;
  const during = async (what: () => void) => { const was = [shaders, pipelines], from = performance.now(); what(); renderer.render(scene, camera); const ms = performance.now() - from; await new Promise((r) => setTimeout(r, 50)); return `${shaders - was[0]} shaders, ${pipelines - was[1]} pipelines, ${ms.toFixed(1)} ms`; };
  const pmrem = new THREE.PMREMGenerator(renderer), sky = new THREE.Scene(), box = new THREE.BoxGeometry();
  const day = (v: number) => { sky.background = new THREE.Color(v, v, 1); scene.environment = pmrem.fromScene(sky).texture; };
  day(0.2);
  for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ roughness: i / 12, color: 0xffffff * Math.random(), ...(i % 2 && { side: THREE.DoubleSide }) })); m.position.x = i - 6; scene.add(m); }
  out.first = await during(() => {});
  out.newSky = [await during(() => day(0.5)), await during(() => day(0.8)), await during(() => day(0.3))];
  const many = (n: number) => () => { const m = new THREE.InstancedMesh(box, scene.children[0] instanceof THREE.Mesh ? scene.children[0].material : undefined, n); for (let i = 0; i < n; i++) m.setMatrixAt(i, new THREE.Matrix4().setPosition(i % 7, i % 5, 0)); scene.add(m); };
  out.copies = [await during(many(10)), await during(many(20)), await during(many(35)), await during(many(2000))];
  // A picture of the film, red: what of it is seen.
  if ("VideoFrame" in window) {
    const from = new OffscreenCanvas(64, 64), c = from.getContext("2d")!; c.fillStyle = "#f00"; c.fillRect(0, 0, 64, 64);
    const film = new THREE.VideoFrameTexture(); film.colorSpace = THREE.SRGBColorSpace; film.generateMipmaps = false; film.minFilter = THREE.LinearFilter;
    film.setFrame(new VideoFrame(from, { timestamp: 0 }) as never);
    const alone = new THREE.Scene(), look = new THREE.MeshBasicMaterial({ map: film }), target = new THREE.RenderTarget(8, 8);
    alone.add(new THREE.Mesh(new THREE.PlaneGeometry(100, 100), look));
    try { renderer.setRenderTarget(target); renderer.render(alone, camera); renderer.setRenderTarget(null); out.film = [...(await renderer.readRenderTargetPixelsAsync(target, 4, 4, 1, 1)).slice(0, 4)].join(); } catch (err) { out.film = String(err); }
  }
  return out;
}
const got = await run().catch((err: unknown) => ({ failed: err instanceof Error ? `${err.message} ${err.stack}` : String(err) }));
Object.assign(window, { __bench: got });
if (told) await fetch(told, { method: "POST", mode: "no-cors", body: JSON.stringify({ ...got, said: [...new Set(said)] }) });
