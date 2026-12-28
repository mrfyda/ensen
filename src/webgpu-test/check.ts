// PROTOTYPE — webgpu-check.html: the comparison of docs/webgpu-test.md in whatever browser opens it.

import type { Timing } from "./timing.ts";

interface Result {
  what: string; renderer: string; ok: boolean; why?: string; backend?: string; startMs?: number; frames?: number; medianMs?: number; p99Ms?: number; over17?: number; worstMs?: number; cpuMs?: number; cpu99Ms?: number;
  said?: string[]; hidden?: boolean; differs?: number; picture?: string;
}
type Game = Window & { __ensen?: any; __timing?: Timing; __plants?: { count: number } };          // eslint-disable-line @typescript-eslint/no-explicit-any

const need = (id: string) => document.getElementById(id)!, doing = need("doing"), stage = need("stage");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const at = (v: number[], f: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(f * v.length))];
const NAMES: Record<string, string> = { webgl: "The renderer the game has", webgpu: "The new one", "webgpu-gl": "The new one without WebGPU" };
const PLANTS = 200_000;

async function page(url: string): Promise<{ it: Game; close(): void }> {
  const frame = document.createElement("iframe");
  frame.src = url;
  stage.replaceChildren(frame);
  await new Promise((r) => { frame.onload = r; });
  return { it: frame.contentWindow as Game, close: () => frame.remove() };
}

async function until(done: () => unknown, seconds: number, what: string): Promise<void> {
  for (const end = performance.now() + seconds * 1000; !done(); await sleep(50)) if (performance.now() > end) throw new Error(what);
}

function timed(t: Timing, from: number): Partial<Result> {
  const f = t.frames.slice(from), gaps = f.slice(1).map((v, i) => v.at - f[i].at), cpu = f.map((v) => v.cpu);
  if (gaps.length < 5) throw new Error("hardly any frames were drawn");
  return { frames: gaps.length, medianMs: at(gaps, 0.5), p99Ms: at(gaps, 0.99), over17: gaps.filter((g) => g > 17.5).length / gaps.length, worstMs: Math.max(...gaps), cpuMs: at(cpu, 0.5), cpu99Ms: at(cpu, 0.99) };
}

/** Runs one piece of the comparison, whatever becomes of it. */
async function piece(what: string, renderer: string, url: string, run: (it: Game, t: () => Timing) => Promise<Partial<Result>>): Promise<Result> {
  doing.textContent = `${NAMES[renderer]}: ${what} …`;
  const { it, close } = await page(url);
  const result: Result = { what, renderer, ok: false };
  try {
    await until(() => it.__timing, 15, "the page did not start");
    Object.assign(result, await run(it, () => it.__timing!), { ok: true });
  } catch (e) { result.why = e instanceof Error ? e.message : String(e); }
  result.said = [...new Set(it.__timing?.said ?? [])].slice(0, 6);
  result.backend = it.__timing?.backend;
  result.hidden = document.hidden;
  close();
  return result;
}

async function shoot(t: Timing): Promise<string> {
  t.picture = null;
  t.shoot = true;
  await until(() => t.picture, 5, "no picture could be taken");
  return t.picture!;
}

const drive = (renderer: string) => piece("a drive on the Cascais line", renderer, `/route.html?service=19221&date=2026-12-30&renderer=${renderer}`, async (it, t) => {
  await until(() => t().first.ready, 40, "the drive was never ready");
  const startMs = t().first.ready, key = (k: string) => it.dispatchEvent(new (it as unknown as typeof globalThis).KeyboardEvent("keydown", { key: k }));
  it.__ensen.autopilot(20);
  key("r"); key("r");
  await until(() => it.__ensen.service.view().clockS >= 34_500, 20, "it did not get along the line");
  it.__ensen.autopilot(0);
  await sleep(1500);
  const from = t().frames.length;
  await sleep(8000);
  const got = timed(t(), from);
  // Put down at one place, for a picture that can be compared.
  it.__ensen.seekTo(3000);
  await sleep(1500);
  return { startMs, ...got, picture: await shoot(t()) };
});

const film = (renderer: string) => piece("the film behind the windscreen", renderer, `/route.html?route=campolide-alverca&renderer=${renderer}`, async (it, t) => {
  await until(() => it.__ensen && t().first.cab, 15, "the cab never came");
  await sleep(1500);
  const seen = await it.__ensen.awaitFrame(it.__ensen.seekTo(3000));
  if (!seen) throw new Error("the film was not decoded");
  await sleep(800);
  const picture = await shoot(t());
  it.__ensen.seekTo(2000);
  return { picture };
});

const plants = (renderer: string, way: string) => piece(`${PLANTS / 1000} thousand plants, ${way === "compute" ? "chosen by the graphics card" : "in squares"}`, renderer, `/webgpu-plants.html?renderer=${renderer}&way=${way}&n=${PLANTS}`, async (it, t) => {
  await until(() => it.__plants && t().first.world, 20, "the plants never came");
  await sleep(1500);
  const from = t().frames.length;
  await sleep(4000);
  return { ...timed(t(), from), picture: await shoot(t()) };
});

async function pixels(url: string): Promise<Uint8ClampedArray> {
  const image = new Image(), c = document.createElement("canvas"), ctx = c.getContext("2d")!;
  image.src = url;
  await image.decode();
  [c.width, c.height] = [160, 90];
  ctx.drawImage(image, 0, 0, 160, 90);
  return ctx.getImageData(0, 0, 160, 90).data;
}

/** How far a picture is from the one of the renderer the game has: 0 is the same, 255 is black for white. */
async function compare(results: Result[]): Promise<void> {
  for (const r of results) {
    const old = results.find((o) => o.what === r.what && o.renderer === "webgl");
    if (!r.picture || !old?.picture || old === r) continue;
    const [a, b] = await Promise.all([pixels(old.picture), pixels(r.picture)]);
    r.differs = a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / (a.length * 0.75);
  }
}

async function browser() {
  const { gpu } = navigator as unknown as { gpu?: { requestAdapter(): Promise<{ info?: Record<string, unknown>; features: Set<string> } | null> } };
  const adapter = await gpu?.requestAdapter().catch(() => null), gl = document.createElement("canvas").getContext("webgl2"), told = gl?.getExtension("WEBGL_debug_renderer_info");
  const { vendor, architecture, device, description } = adapter?.info ?? {};
  return {
    agent: navigator.userAgent, webgpu: gpu ? (adapter ? "yes" : "there, but it gives no adapter") : "no", adapter: { vendor, architecture, device, description }, features: adapter ? [...adapter.features] : [],
    webgl2: gl ? String(gl.getParameter(told ? told.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "no", webcodecs: "VideoDecoder" in window, ratio: devicePixelRatio, window: [innerWidth, innerHeight],
  };
}

const fps = (r: Result) => (r.medianMs ? `${Math.round(1000 / r.medianMs)} a second` : "");
function words(r: Result): string {
  if (!r.ok) return `did not work: ${r.why}`;
  const same = r.differs === undefined ? "" : r.differs < 6 ? "; the picture is the same" : r.differs < 20 ? "; the picture differs a little" : "; the picture is not the same";
  if (!r.frames) return `works${same}`;
  return `${fps(r)}, slowest one in a hundred ${r.p99Ms!.toFixed(0)} ms, ${(100 * r.over17!).toFixed(1)}% late, ${r.cpuMs!.toFixed(1)} ms of work a frame${r.startMs ? `, ready after ${(r.startMs / 1000).toFixed(1)} s` : ""}${same}`;
}

function tell(results: Result[], done: boolean): void {
  const rows = results.map((r) => `<tr><td>${r.what}<td>${NAMES[r.renderer]}<td>${words(r)}</tr>`).join("");
  need("result").innerHTML = `<table>${rows}</table>`;
  if (done) need("pictures").innerHTML = results.filter((r) => r.picture).map((r) => `<img alt="${r.what}, ${NAMES[r.renderer]}" title="${r.what}, ${NAMES[r.renderer]}" src="${r.picture}">`).join("");
}

need("go").onclick = async () => {
  need("go").remove();
  const began = performance.now(), here = await browser(), results: Result[] = [];
  const go = async (r: Promise<Result>) => { results.push(await r); tell(results, false); };
  for (const r of ["webgl", "webgpu"]) await go(drive(r));
  for (const r of ["webgl", "webgpu"]) await go(film(r));
  await go(plants("webgl", "chunks"));
  if (here.webgpu === "yes") await go(plants("webgpu", "compute"));
  // Some browsers take 20 s to get a drive ready.
  if (performance.now() - began < 85_000) await go(drive("webgpu-gl"));
  await compare(results);
  tell(results, true);
  stage.remove();
  const body = JSON.stringify({ when: new Date().toISOString(), seconds: Math.round((performance.now() - began) / 1000), here, results });
  const kept = await fetch("/webgpu-check", { method: "POST", body }).then((r) => r.ok, () => false);
  doing.textContent = kept ? "Done. The result is written down; you can close this tab." : "Done, but the result could not be written down. Please copy the table.";
};
