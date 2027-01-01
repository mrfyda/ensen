// What the picture service (picture-service.ts) puts in a page of the game, so that two visits to one place give the same picture to
// the last pixel: time goes by pictures and not by the clock, chance is the same each time, and the page tells when nothing more is
// on its way. These functions run in the page, and can use nothing of this file but themselves and the types.

import type { Place } from "./places.ts";

/** What the page and the game's test handle hold is not typed. */
type Page = any;

/** `moves`: what still did when the picture was taken. `lacks`: what of the world did not come. */
export interface Told { pos: number; moves: string; draws: number; triangles: number; programs: number; lacks: string }

/** Before the page's own scripts, and by itself in each of its workers. `day` is the date it is, for ever. */
export function steady(day: number, worker = "", address = location.href): void {
  const self = globalThis as Page, real = { raf: self.requestAnimationFrame?.bind(self), now: performance.now.bind(performance), Worker: self.Worker as typeof Worker, Date }, /** The most that the game lets go by from one picture to the next. */ STEP_MS = 50, STILL = 200;
  const S = self.__steady = {
    /** Pictures are made one after another by themselves. */
    going: true, coarse: false,
    /** Milliseconds since the page began, for all that runs in it. */
    time: 0, now: real.now, draws: 0, triangles: 0, programs: 0, asked: 0, made: 0, reads: 0, quiet: 0, seen: 0, /** Of a worker: that it has a canvas. */ paints: false, missing: [] as string[],
    /** Workers that draw, and whether each has come to rest. */
    drawing: new Map<string, { still: boolean; draws: number; triangles: number }>(),
    frame(ms = STEP_MS) {
      const all = due, { draws, triangles } = S; due = [];
      S.time += ms; S.draws = S.triangles = 0;
      for (const [, run] of all) run(S.time);
      if (!S.draws) Object.assign(S, { draws, triangles });
    },
    rest: (ms: number) => new Promise<void>((done) => { if (ms) { setTimeout(done, ms); return; } const c = new MessageChannel(); c.port1.onmessage = () => done(); c.port2.postMessage(0); }),
    /** What makes other trains ready, a little in each picture (train-forms.ts): it is known only from within. */
    forms: null as Page, watches: false,
    /** For a picture there are no models of them. One near by is shown as its model until it is a little further off than where that began: so each begins anew, wherever the camera was before. */
    blind: false, trainsReady: null as Promise<void> | null,
    async watch() {
      const from = performance.getEntriesByType("resource").find(({ name }) => /\/train-forms\.ts/.test(name));
      if (!from || S.watches) return;
      S.watches = true;
      const { prototype } = (await reading(import(from.name))).TrainForms, { look, work } = prototype;
      prototype.work = function () { S.forms = this; work.call(this); };
      prototype.look = function (kind: unknown) { const it = look.call(this, kind); return S.blind ? null : it; };
    },
    /** Until all that were asked for are ready. */
    async trains(between = () => {}) {
      while (S.forms && S.forms.queue !== S.trainsReady) {
        const queue: Promise<void> = S.trainsReady = S.forms.queue;
        let over = false;
        void queue.then(() => { over = true; });
        for (await S.rest(0); !over; between()) for (let i = 0; i < 40 && !over; i++) { S.forms.work(); await S.rest(0); }
      }
    },
    /** Another word for each thing that came, and while the picture settles for each picture. */
    settling: false, runs: false,
    step: () => [S.asked, S.made, S.reads, S.programs, S.settling ? S.time : 0].join(),
    lacks: () => [S.runs ? "the end of the script that was given" : "", S.asked > S.made ? `${S.asked - S.made} parts of the world` : "", S.reads ? `${S.reads} files` : "", ...[...S.drawing].filter(([, d]) => !d.still).map(([id]) => `the ${id.split(" ")[0]} to come to rest`)].filter(Boolean).join(", "),
  };
  let due: [number, FrameRequestCallback][] = [], ids = 0, a = 7, drawn = false, calls = 0; const grids = new Map<number, number>();
  // Each stretch of work begins with the same numbers, in whatever order they come. What is added at the end of each is for the names three.js makes of them, no two of which may be the same.
  Math.random = () => {
    if (!drawn) queueMicrotask(() => { a = 7; drawn = false; grids.clear(); });
    drawn = true;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a), own = Math.imul(++calls, 0x9e3779b1);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; own = Math.imul(own ^ (own >>> 15), 0x85ebca6b);
    return (((t ^ (t >>> 14)) + (own >>> 20)) >>> 0) / 4294967296;
  };
  // Nor does what is painted on a canvas depend on what was painted before it.
  for (const canvas of [self.HTMLCanvasElement, self.OffscreenCanvas].filter(Boolean)) {
    const { getContext } = canvas.prototype;
    canvas.prototype.getContext = function (kind: string, ...more: unknown[]) { if (kind === "2d") a = 7; return getContext.call(this, kind, ...more); };
  }
  // Nor a texture of noise, which whoever needs it first has made: it is made of lists of chance.
  for (const list of [Array, Float32Array] as Page[]) {
    const { from } = list;
    list.from = function (of: ArrayLike<unknown>, each?: unknown, ...more: unknown[]) {
      if (each === Math.random) { const n = of.length, times = grids.get(n) ?? 0; grids.set(n, times + 1); a = 7 + 31 * n + times; }
      return from.call(this, of, each, ...more);
    };
  }
  performance.now = () => S.time;
  // A drive is made ready with coarse pictures, and only the last are as sharp as they were asked for.
  const sharp = self.devicePixelRatio;
  S.coarse = !worker && location.pathname.endsWith("/route.html");
  if (!worker) Object.defineProperty(self, "devicePixelRatio", { get: () => (S.coarse ? 0.5 : sharp) });
  performance.setResourceTimingBufferSize(5000);
  self.Date = class extends real.Date { constructor(...of: [number]) { super(...(of.length ? of : [day]) as [number]); } static override now() { return day; } };
  self.requestAnimationFrame = (run: FrameRequestCallback) => { due.push([++ids, run]); if (S.paints) goOn(); return ids; };
  self.cancelAnimationFrame = (id: number) => { due = due.filter(([i]) => i !== id); };

  const reading = <T>(it: Promise<T>): Promise<T> => { S.reads++; if (S.paints) goOn(); const over = () => { S.reads--; }; it.then(over, over); return it; };
  // A worker that is started from a text of ours knows no address of its own to go on from.
  const full = (to: RequestInfo | URL) => (typeof to === "string" ? new URL(to, address).href : to), { fetch, Request } = self;
  self.fetch = (to: RequestInfo | URL, o?: RequestInit) => reading(fetch.call(self, full(to), o));
  const { createImageBitmap } = self;
  self.createImageBitmap = (...of: unknown[]) => reading(createImageBitmap.apply(self, of));
  self.Request = class extends Request { constructor(to: RequestInfo | URL, o?: RequestInit) { super(full(to), o); } };
  if (worker) { const { FontFace } = self; self.FontFace = class extends FontFace { constructor(name: string, src: string, o?: FontFaceDescriptors) { super(name, typeof src === "string" ? src.replace(/url\((["']?)([^)"']+)/g, (_, q, to) => `url(${q}${full(to)}`) : src, o); } }; }
  for (const how of ["arrayBuffer", "blob", "json", "text"] as const) { const own = Response.prototype[how]; Response.prototype[how] = function () { return reading(own.call(this)) as Promise<never>; }; }
  if (!worker) {
    const { set, get } = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!;
    Object.defineProperty(HTMLImageElement.prototype, "src", { get, set(to) { void reading(new Promise<void>((done) => { for (const over of ["load", "error"]) this.addEventListener(over, () => done(), { once: true }); })); set!.call(this, to); } });
  }

  for (const gl of [self.WebGL2RenderingContext?.prototype].filter(Boolean)) {
    const count = (name: string, of: (a: number[]) => number) => { const own = gl[name]; gl[name] = function (...args: number[]) { S.draws++; if (args[0] === 4) S.triangles += of(args) / 3; return own.apply(this, args); }; };
    count("drawElements", (v) => v[1]); count("drawArrays", (v) => v[2]); count("drawRangeElements", (v) => v[3]);
    count("drawElementsInstanced", (v) => v[1] * v[4]); count("drawArraysInstanced", (v) => v[2] * v[3]);
    const link = gl.linkProgram; gl.linkProgram = function (p: WebGLProgram) { S.programs++; link.call(this, p); };
  }

  const line = new BroadcastChannel("steady"), module = (code: string) => URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  if (!worker) line.onmessage = ({ data: { id, ...rest } }) => { if (S.drawing.has(id)) S.drawing.set(id, rest); };
  self.Worker = class extends real.Worker {
    private readonly id: string;
    constructor(url: string | URL, o?: WorkerOptions) {
      const id = `${o?.name || "worker"} ${++ids}-${Math.round(real.now() * 1000)}`, from = new URL(url, address).href;
      // What is imported first is run first, and a message that comes meanwhile waits for both.
      super(module(`import ${JSON.stringify(module(`(${steady})(${day}, ${JSON.stringify(id)}, ${JSON.stringify(from)})`))}; import ${JSON.stringify(from)};`), { ...o, type: "module" });
      this.id = id;
      this.addEventListener("message", ({ data }) => { if (data?.made || (data?.failed && data.wanted)) S.made++; S.missing.push(...(data?.missing ?? []), ...(data?.failed ? [String(data.failed)] : [])); });
    }
    override postMessage(m: Page, more?: Page) {
      if (m?.make) S.asked++;
      if (S.drawing.has(this.id) || (Array.isArray(more) && more.some((v) => v instanceof OffscreenCanvas))) S.drawing.set(this.id, { still: false, draws: 0, triangles: 0 });
      super.postMessage(m, more);
    }
    override terminate() { S.drawing.delete(this.id); super.terminate(); }
  };

  /** The page's goes on until somebody else makes its pictures; a worker's until nothing has come for a while. */
  function loop() {
    // No drive may begin by itself: how far it came would depend on who was quicker.
    if (!worker) { const e = self.__ensen; if (S.going && !e?.outside && e?.shows !== "film") { S.frame(1000 / 60); real.raf(loop); } return; }
    S.frame();
    S.blind = false;
    if (!S.watches && S.quiet % 20 === 0) void S.watch();
    if (S.forms && S.forms.queue !== S.trainsReady) void reading(S.trains());
    // The menu makes no more than some forty pictures of what stands until it is told that it is seen again. How much sky each place sees takes up to 128, a piece in each.
    if (S.watches && S.quiet === 60 && S.seen < 5) { S.blind = S.seen++ === 0; for (const rest of [true, false]) self.dispatchEvent(new MessageEvent("message", { data: { rest } })); }
    S.quiet = S.asked > S.made || S.reads ? 0 : S.quiet + 1;
    if (S.quiet < STILL) { if (S.quiet && S.quiet < STILL - 4) void S.rest(0).then(loop); else real.raf(loop); return; }
    S.quiet = -1;
    line.postMessage({ id: worker, still: true, draws: S.draws, triangles: S.triangles });
  }
  function goOn(anew = false) {
    if (S.quiet >= 0) { if (anew) S.quiet = Math.min(S.quiet, 1); return; }
    S.quiet = 0;
    S.seen = 0;
    line.postMessage({ id: worker, still: false, draws: 0, triangles: 0 });
    real.raf(loop);
  }
  if (!worker) { real.raf(loop); return; }
  S.quiet = -1;
  // Only what has a canvas makes pictures, and a worker of a worker could not.
  self.addEventListener("message", ({ data }: MessageEvent) => { S.paints ||= Object.values(data ?? {}).some((v) => v instanceof OffscreenCanvas); if (S.paints) goOn(true); });
}

/** Until the world is there and all that was asked for has come. Called again while files are on their way. */
export async function arrive(p: Place, fresh: boolean): Promise<void> {
  const w = window as Page, S = w.__steady, e = w.__ensen, until = async (there: () => boolean, apartMs = 25) => { while (!there()) { S.frame(filmed() ? apartMs : undefined); await S.rest(apartMs); } };
  // A film comes in the time that it takes.
  const filmed = () => e?.shows === "film";
  S.going = S.settling = false;
  S.coarse = !!e;
  if (S.unpaused) { S.unpaused = false; dispatchEvent(new KeyboardEvent("keydown", { key: "p" })); }
  S.cover ??= document.head.appendChild(document.createElement("style"));
  S.cover.textContent = p.display || !e ? "" : "body *:not(:has(canvas)):not(canvas), #view.over-3d { visibility: hidden !important }";
  const world = () => {
    const v = e.outside;
    if (v && !v.__held) {
      const { at, go, render } = v, { line } = v.stands.world;
      v.__held = true;
      v.at = (day: Date, lat: number, lon: number) => { S.sun = [day, lat, lon]; at.call(v, S.moment ? new Date(S.moment) : day, lat, lon); };
      v.__at = at.bind(v);
      v.go = (to: string, m: number, velMs: number, eye: unknown) => go.call(v, to, m, velMs, eye, true);
      // A camera of ours is held as the menu's is, and nothing of how the game's own goes about has a say in it.
      v.render = (m: number, velMs: number, eye: unknown, dt: number) => {
        if (!S.camera) { render.call(v, m, velMs, eye, dt); return; }
        const { from, to, fov, tail } = S.camera, s = line.fromEngine(m) - (tail ? v.trainM : 0);
        const [a, b] = [from, to].map(([ahead, right, up]: number[]) => { const q = line.at(s + ahead); return { x: q.x + Math.sin(q.heading) * right, y: q.y - Math.cos(q.heading) * right, z: q.z + up }; });
        const flat = Math.hypot(b.x - a.x, b.y - a.y);
        v.renderPosed(m, velMs, { ...a, yaw: Math.atan2(b.y - a.y, b.x - a.x), pitch: Math.atan2(b.z - a.z, flat), fov, far: Math.hypot(flat, b.z - a.z) });
      };
    }
    return v;
  };
  const key = (key: string) => { for (const type of ["keydown", "keyup"]) dispatchEvent(new KeyboardEvent(type, { key, bubbles: true })); };
  const here = () => (filmed() ? e.source.decoded.has(e.frameIdx) : !e.waiting && !!world()?.readyAt(e.pos));
  if (e) {
    S.moment = p.moment ?? null;
    if (!filmed()) await until(() => !!world());
    if (fresh || S.place !== p.at) {
      const stops = e.DRIVE.legs[e.leg].runner.stations, stop = stops.find((s: { name: string }) => s.name === p.at);
      if (typeof p.at === "string" && !stop) throw new Error(`no station ${p.at}, but ${stops.map((s: { name: string }) => s.name).join(", ")}`);
      e.seekTo(stop ? stop.km * 1000 : p.at ?? e.pos);
      S.place = p.at;
      // The other trains make way for one that stands here, and not where it stood before.
      e.traffic?.begin(e.service.view().clockS, { leg: e.leg, posM: e.pos, vel: 0 });
    }
    for (let n = 1; filmed() && !here(); n++) { if (n % 300 === 0) e.seekTo(e.pos); S.frame(10); await S.rest(10); }
    await until(here);
    if (fresh && p.doors) {
      const s = e.service, view = s.view;
      s.view = () => ({ ...view.call(s), doorsOpen: p.doors === "open" });
      S.frame();
      for (let i = 0; i < 100; i++) world().pass(0.05);
    }
    if (fresh && p.drive) {
      const from = e.pos;
      key("p"); e.autopilot(20);
      // The last of it in single steps, or the train would stand where the world happened to be ready.
      const metres = p.drive === "home" ? Infinity : p.drive;
      await until(() => e.finished || e.pos - from >= metres - 60, 2);
      e.autopilot(1);
      await until(() => e.finished || e.pos - from >= metres, 2);
      e.autopilot(null);
      if (!e.finished) key("p"); else await until(() => !!document.querySelector("#debrief, .debrief"));
    }
    const view = typeof p.view === "string" ? p.view : p.view ? "behind" : "driver";
    S.camera = typeof p.view === "object" ? p.view : null;
    if (!e.finished) for (let i = 0; i < 6 && (S.camera ? e.view === "driver" : e.view !== view); i++) { const was = e.view; key("c"); for (let n = 0; n < 400 && e.view === was; n++) { S.frame(); await S.rest(4); } }
    if (S.camera && e.view === "driver") S.missing.push("a place for a camera outside, as in a tunnel");
    e.cab?.face(...(p.head ?? [0, 0, 58]));
    await until(here);
  }
  if (fresh && (p.keys || p.run)) {
    for (const k of p.keys ?? []) { key(k); S.frame(); await S.rest(0); }
    if (p.run) {
      S.runs = true;
      const done = new Function("__ensen", `return (async () => { ${p.run} })()`)(e).finally(() => { S.runs = false; });
      await until(() => !S.runs);
      await done;
    }
  }
  // What came is put in the world a little in each picture.
  const things = () => { let n = 0; e?.outside?.stands.world.root.traverse(() => n++); return n; };
  for (let had = -1, same = 0; same < 3 || S.lacks();) {
    for (let i = 0; i < 4; i++) S.frame();
    await S.rest(S.lacks() ? 12 : 0);
    const now = things(); same = now === had ? same + 1 : 0; had = now;
  }
  if (e) {
    await S.watch();
    S.frame();
    if (S.watches && !S.forms?.queue) S.missing.push("word of whether other trains are ready: steady.ts does not know train-forms.ts any more");
    await S.trains(() => S.frame());
    S.frame();
    await S.trains(() => S.frame());
  }
  await document.fonts.ready;
  // The menu says what it is waiting for, and brings some things only when one has stayed for a moment.
  if (!e) {
    let news = S.now(), said = "";
    await until(() => {
      const says = document.body.innerText;
      if (says !== said || S.lacks() || document.querySelector("#behind .backdrop:not(.there)") || [...document.images].some((it) => !it.complete)) { news = S.now(); said = says; }
      return S.now() - news > 900;
    }, 30);
    // One that may be unpacked later would be seen later than its frame.
    await Promise.all([...document.images].map((it) => { it.decoding = "sync"; return it.decode().catch(() => {}); }));
  }
}

/** Draws anew what is kept from one picture to the next, and goes on until the picture stands still. */
export async function settle(p: Place): Promise<Told> {
  const w = window as Page, S = w.__steady, e = w.__ensen, v = e?.outside, wide = 320, high = 180;
  S.settling = true;
  if (v && S.sun) {
    const [day, lat, lon] = S.sun, moment = S.moment ? new Date(S.moment) : day;
    v.__at(new Date(+moment + 43_200_000), lat, lon); v.__at(moment, lat, lon);
  }
  S.blind = true; S.frame(); S.blind = false;
  // Each shadow map is as of the moment when it was drawn last.
  const redraw = () => { if (v && e.shows === "world" && !e.finished) v.inCab(e.view === "driver"); };
  redraw();
  const ctx = (S.small ??= new OffscreenCanvas(wide, high).getContext("2d", { willReadFrequently: true })) as OffscreenCanvasRenderingContext2D;
  const look = () => {
    ctx.clearRect(0, 0, wide, high);
    for (const c of document.querySelectorAll("canvas")) if (c.width && c.height && getComputedStyle(c).display !== "none") ctx.drawImage(c, 0, 0, wide, high);
    return ctx.getImageData(0, 0, wide, high).data;
  };
  // Some things go by the time and come at once, others by the picture.
  const jumps = e?.shows !== "film";
  if (jumps) S.frame(20_000);
  for (let i = 0; i < 60; i++) { S.frame(); await S.rest(0); if (i % 15 === 14) look(); }
  const head = () => (e?.view === "driver" && e.cab ? e.cab.eye.position.toArray().join() : ""), stood = head();
  S.frame();
  let moves = e?.vel > 0 ? "the train, which drives" : head() !== stood ? "the head, which sways by a speed that was set" : "";
  for (let i = 0, before = look(), still = !!moves; !still && i < 15; i++) {
    // Signals flash, and after a second they are as they were.
    for (let k = 0; k < 20; k++) S.frame();
    const now = look(), at: number[] = []; let most = 0;
    for (let k = 0; k < now.length; k++) { const d = Math.abs(now[k] - before[k]); if (d) { at.push(k >> 2); most = Math.max(most, d); } }
    still = at.length <= 12 && most <= 3; before = now;
    const x = at.map((k) => (k % wide) / wide), y = at.map((k) => Math.floor(k / wide) / high), share = (v: number[]) => `${Math.round(100 * Math.min(...v))} to ${Math.round(100 * Math.max(...v))} %`;
    moves = still ? "" : `something ${share(x)} from the left and ${share(y)} from the top`;
    await S.rest(0);
  }
  // How much sky each place sees is worked out a piece at a time, and as long as there are more the pictures take more to draw.
  // Close in time only every third has the cab in it.
  let counts = { draws: 0, triangles: 0 };
  const drawn = async (ms?: number) => {
    for (let was = -1, same = 0, n = 0; e && same < 2 && n < 130; n++) {
      const three = [0, 1, 2].map(() => { S.frame(ms); return { draws: S.draws as number, triangles: S.triangles as number }; });
      counts = three.reduce((a, b) => (b.draws > a.draws ? b : a));
      same = counts.draws === was ? same + 1 : 0; was = counts.draws;
      await S.rest(0);
    }
  };
  await drawn();
  S.coarse = false;
  redraw();
  for (let i = 0; i < 6; i++) { S.frame(); await S.rest(0); }
  // What blinks does it by the time. And what is looked at again now and then is looked at now, and drawn.
  if (jumps) S.frame(60_000 - (S.time % 60_000));
  await drawn(0);
  // The display of a game that is paused says so: it goes on, by no time at all.
  if (e && p.display && !e.finished) { for (const type of ["keydown", "keyup"]) dispatchEvent(new KeyboardEvent(type, { key: "p" })); for (let i = 0; i < 4; i++) { S.frame(0); await S.rest(0); } S.unpaused = true; }
  const all = [e ? counts : S, ...S.drawing.values()], sum = (k: "draws" | "triangles") => Math.round(all.reduce((n, d) => n + d[k], 0));
  return { pos: e?.pos ?? 0, moves, draws: sum("draws"), triangles: sum("triangles"), programs: S.programs, lacks: [...new Set(S.missing)].join(", ") };
}

/** So many pictures from the seat, each a step further on, as on a screen of 120 a second: to look for flicker. */
export function passing([n, stepM, velMs]: NonNullable<Place["passing"]>): string[] {
  const { __ensen: e, __steady: S } = window as Page, view = e.outside, eye = { seat: { behind: 1.6, up: 2.6, right: 0 }, position: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: -0.2, fov: 58 };
  view.inCab(true);
  S.frame();
  return Array.from({ length: n }, (_, i) => { view.follow(e.pos + i * stepM, velMs); view.renderFrom(e.pos + i * stepM, velMs, eye); return view.canvas.toDataURL("image/png").split(",")[1]; });
}
