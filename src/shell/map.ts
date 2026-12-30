// MAP — the page's side of map-worker.ts: its two canvases, and what a pointer does to them.

import { byHand } from "./by-hand.ts";
import { SHIFT } from "./clock.ts";

import type { Glide } from "../route/glide.ts";
import type { Frame } from "./looks.ts";
import type { Chosen, FromMap, MapSize, MapStation, Shows, ToMap } from "./map-worker.ts";
import type { Moving } from "./map-trains.ts";

export class EarthMap {
  readonly root = Object.assign(document.createElement("div"), { className: "earth" });
  readonly ready: Promise<void>;
  /** A station, a train or a place that was clicked. */
  onPick: (id: string) => void = () => {};
  private readonly free: () => Frame["free"];
  private readonly worker = new Worker(new URL("./map-worker.ts", import.meta.url), { type: "module", name: "map" });
  /** The window, or what the words leave free of it, is another. */
  readonly fit = () => this.send({ size: this.size() });

  /** `free` says what the words leave free of the window. */
  constructor(free: () => Frame["free"]) {
    this.free = free;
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
    this.send({ open, names, size: this.size(), paths: new URL("network/paths.json", document.baseURI).href, still: matchMedia("(prefers-reduced-motion: reduce)").matches, shift: SHIFT }, [open, names]);
    addEventListener("resize", this.fit);
    this.listen();
  }

  show(shows: Shows): void { this.send({ shows }); }
  /** Shows a train's way from one of its calls on, or a station alone. */
  choose(drive: Chosen | null, here: string): void { this.show({ drive, here }); }
  stations(stations: MapStation[]): void { this.send({ stations }); }
  trains(trains: Moving[]): void { this.send({ trains }); }
  /** So far is the clock it goes by from the real one (ms). */
  clock(shift: number): void { this.send({ shift }); }
  rest(rest: boolean): void { this.send({ rest }); }
  zoom(zoom: number): void { this.send({ zoom }); }
  enter(glide: Glide): void { this.send({ enter: glide }); }

  dispose(): void {
    removeEventListener("resize", this.fit);
    this.worker.terminate();
    this.root.remove();
  }

  private send(message: ToMap, give: Transferable[] = []) { this.worker.postMessage(message, give); }
  private size = (): MapSize => ({ width: innerWidth, height: innerHeight, ratio: devicePixelRatio, free: this.free() });

  private listen() {
    const { root } = this;
    root.addEventListener("contextmenu", (e) => e.preventDefault());
    root.addEventListener("pointermove", (e) => { if (!root.hasPointerCapture(e.pointerId)) this.send({ over: [e.clientX, e.clientY] }); });
    root.addEventListener("pointerleave", () => this.send({ over: null }));
    byHand(root, {
      moves: (x, y, e) => this.send({ drag: [x, y], turning: e.shiftKey || (e.buttons & 2) > 0 }),
      nearer: (by) => this.zoom(by),
      clicks: (e) => this.send({ pick: [e.clientX, e.clientY] }),
    });
  }
}
