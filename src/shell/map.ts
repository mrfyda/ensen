// MAP — the page's side of map-worker.ts: its two canvases, and what a pointer does to them.

import { SHIFT } from "./clock.ts";

import type { Glide } from "../route/glide.ts";
import type { Chosen, FromMap, MapSize, MapStation, ToMap } from "./map-worker.ts";

/** Moved by less than this it was a click (px). */
const CLICK_PX = 5;

export class EarthMap {
  readonly root = Object.assign(document.createElement("div"), { className: "earth" });
  readonly ready: Promise<void>;
  /** A station that was clicked. */
  onPick: (id: string) => void = () => {};
  private readonly covered: () => MapSize["covered"];
  private readonly worker = new Worker(new URL("./map-worker.ts", import.meta.url), { type: "module", name: "map" });
  /** The window, or what the words take of it, is another. */
  readonly fit = () => this.send({ size: this.size() });

  /** `covered`: how much of the window the words take. */
  constructor(stations: MapStation[], covered: () => MapSize["covered"]) {
    this.covered = covered;
    const canvases = [0, 1].map(() => document.createElement("canvas")), [open, names] = canvases.map((c) => c.transferControlToOffscreen());
    this.root.append(...canvases);
    this.ready = new Promise((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message));
      this.worker.onmessage = ({ data }: MessageEvent<FromMap>) => {
        if ("ready" in data) resolve();
        else if ("picked" in data) this.onPick(data.picked);
        else if ("over" in data) this.root.style.cursor = data.over ? "pointer" : "";
        else { console.error("the map:", data.failed); reject(new Error(data.failed)); }
      };
    });
    this.ready.catch(() => {});
    this.send({ open, names, stations, size: this.size(), paths: new URL("network/paths.json", document.baseURI).href, still: matchMedia("(prefers-reduced-motion: reduce)").matches, shift: SHIFT }, [open, names]);
    addEventListener("resize", this.fit);
    this.listen();
  }

  /** Shows a train's way from one of its calls on, or a station alone. */
  choose(choose: Chosen | null, here: string): void { this.send({ choose, here }); }
  rest(rest: boolean): void { this.send({ rest }); }
  zoom(zoom: number): void { this.send({ zoom }); }
  enter(glide: Glide): void { this.send({ enter: glide }); }

  dispose(): void {
    removeEventListener("resize", this.fit);
    this.worker.terminate();
    this.root.remove();
  }

  private send(message: ToMap, give: Transferable[] = []) { this.worker.postMessage(message, give); }
  private size = (): MapSize => ({ width: innerWidth, height: innerHeight, ratio: devicePixelRatio, covered: this.covered() });

  private listen() {
    const { root } = this;
    let last: { x: number; y: number } | null = null, moved = 0;
    root.addEventListener("contextmenu", (e) => e.preventDefault());
    root.addEventListener("pointerdown", (e) => { root.setPointerCapture(e.pointerId); last = { x: e.clientX, y: e.clientY }; moved = 0; });
    root.addEventListener("pointermove", (e) => {
      if (!last) { this.send({ over: [e.clientX, e.clientY] }); return; }
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved >= CLICK_PX) this.send({ drag: [dx, dy], turning: e.shiftKey || (e.buttons & 2) > 0 });
    });
    root.addEventListener("pointerup", (e) => { if (last && moved < CLICK_PX) this.send({ pick: [e.clientX, e.clientY] }); last = null; });
    root.addEventListener("pointercancel", () => { last = null; });
    root.addEventListener("pointerleave", () => this.send({ over: null }));
    root.addEventListener("wheel", (e) => { e.preventDefault(); this.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022)); }, { passive: false });
  }
}
