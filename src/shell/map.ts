// MAP — the page's side of map-worker.ts: its canvas, and what a pointer does to them.

import { byHand } from "./by-hand.ts";
import { SHIFT } from "./clock.ts";
import { wantsStill } from "./dom.ts";

import type { Chosen, FromMap, MapSize, Shows, ToMap } from "./map-worker.ts";
import type { Moving } from "./map-trains.ts";
import type { Railway } from "./railway.ts";

export class EarthMap {
  readonly root = Object.assign(document.createElement("div"), { className: "earth" });
  readonly ready: Promise<void>;
  /** A station, a train or a place that was clicked. */
  onPick: (id: string) => void = () => {};
  /** PROTOTYPE: an end of the way was dragged to one of the calls. */
  onGrip: (end: "at" | "to", call: number) => void = () => {};
  private pointed: string | null = null;
  private held: "at" | "to" | null = null;
  private readonly room: () => Pick<MapSize, "free" | "words">;
  private readonly worker = new Worker(new URL("./map-worker.ts", import.meta.url), { type: "module", name: "map" });
  private readonly known = new Set<Railway>();
  private moves = false;
  private next: { does: () => void; ms: number } | null = null;
  private due = 0;
  /** The window, or what the words leave free of it, is another. */
  readonly fit = () => this.send({ size: this.size() });

  /** `room` says where the words of the page stand, and what they leave free. */
  constructor(room: () => Pick<MapSize, "free" | "words">) {
    this.room = room;
    const canvas = document.createElement("canvas"), open = canvas.transferControlToOffscreen();
    this.root.append(canvas);
    this.ready = new Promise((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message));
      this.worker.onmessage = ({ data }: MessageEvent<FromMap>) => {
        if ("ready" in data) resolve();
        else if ("picked" in data) this.onPick(data.picked);
        else if ("grip" in data) this.onGrip(data.grip, data.call);
        else if ("moves" in data) { this.moves = data.moves; this.wait(); }
        else if ("over" in data) { this.pointed = data.over; this.root.style.cursor = data.over?.startsWith("grip:") ? "grab" : data.over ? "pointer" : ""; }
        else { console.error("the map:", data.failed); reject(new Error(data.failed)); }
      };
    });
    this.ready.catch(() => {});
    this.send({ open, size: this.size(), paths: new URL("network/paths.json", document.baseURI).href, calm: wantsStill(), shift: SHIFT }, [open]);
    addEventListener("resize", this.fit);
    this.listen();
  }

  show(shows: Shows): void { this.send({ shows }); }
  /** Shows a train's way from one of its calls on, or a station alone. */
  choose(country: string, drive: Chosen | null, here: string): void { this.show({ country, drive, here }); }
  /** Tells it of a country, once. */
  knows(rail: Railway): void {
    if (this.known.has(rail)) return;
    this.known.add(rail);
    const { country: { id, folder }, timetable, board } = rail;
    this.send({ country: id, paths: new URL(`${folder}network/paths.json`, document.baseURI).href, stations: timetable.stations.map(({ id, name, local, lat, lon }) => ({ id, name, local, lat, lon, weight: board.weight(id) })) });
  }
  trains({ country }: Railway, trains: Moving[]): void { this.send({ trains, of: country.id }); }
  /** So far is the clock it goes by from the real one (ms). */
  clock(shift: number): void { this.send({ shift }); }
  rest(rest: boolean): void { this.send({ rest }); }
  zoom(zoom: number): void { this.send({ zoom }); }
  /** `beside`: to the train that one goes along with, and not into a drive. */
  enter(usualMs: number, beside = false): void { this.send({ enter: usualMs, beside }); }

  /** Does what would hold the map up once it has stood still for so long (ms), in place of what was to be done before; or nothing. */
  afterwards(ms = 0, does: (() => void) | null = null): void {
    this.next = does && { does, ms };
    this.wait();
  }
  private wait() {
    clearTimeout(this.due);
    if (this.next && !this.moves) this.due = window.setTimeout(() => { const { does } = this.next!; this.next = null; does(); }, this.next.ms);
  }

  dispose(): void {
    clearTimeout(this.due);
    removeEventListener("resize", this.fit);
    this.worker.terminate();
    this.root.remove();
  }

  private send(message: ToMap, give: Transferable[] = []) { this.worker.postMessage(message, give); }
  private size = (): MapSize => ({ width: innerWidth, height: innerHeight, ratio: devicePixelRatio, ...this.room() });

  private listen() {
    const { root } = this;
    root.addEventListener("contextmenu", (e) => e.preventDefault());
    root.addEventListener("pointermove", (e) => { if (!root.hasPointerCapture(e.pointerId)) this.send({ over: [e.clientX, e.clientY] }); });
    root.addEventListener("pointerleave", () => this.send({ over: null }));
    root.addEventListener("pointerdown", () => { this.held = this.pointed?.startsWith("grip:") ? this.pointed.slice(5) as "at" | "to" : null; });
    root.addEventListener("pointerup", () => { if (this.held) this.send({ grip: null, x: 0, y: 0 }); this.held = null; });
    byHand(root, {
      moves: (x, y, e) => (this.held ? this.send({ grip: this.held, x: e.clientX, y: e.clientY }) : this.send({ drag: [x, y], turning: e.shiftKey || (e.buttons & 2) > 0 })),
      nearer: (by) => this.zoom(by),
      clicks: (e) => this.send({ pick: [e.clientX, e.clientY] }),
    });
  }
}
