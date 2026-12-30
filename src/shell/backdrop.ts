// BACKDROP — one train in the game's own world, as the menu shows it: the page's side of
// backdrop-worker.ts. Every train has a worker of its own, so that letting go of one is
// the end of all it holds.

import { SHIFT } from "./clock.ts";
import { SWAP_MS } from "./looks.ts";

import type { ViewName } from "../route/camera-views.ts";
import type { Glide } from "../route/glide.ts";
import type { FromBackdrop, Shown, Size, ToBackdrop } from "./backdrop-worker.ts";
import type { Look } from "./looks.ts";

/** Finer than this no eye tells it from the real thing behind the words, and every picture costs more. */
const FINEST = 1.5;

export class Backdrop {
  readonly root = Object.assign(document.createElement("div"), { className: "backdrop" });
  /** How much of it is made, 0 to 1, for whoever waits for it. */
  onShare: (share: number) => void = () => {};
  /** How far apart its pictures are while the camera moves (ms). */
  onEvery: (ms: number) => void = () => {};
  /** Which view along the train is shown. */
  onView: (view: ViewName) => void = () => {};
  /** The train has changed ends and leaves again: this one stays where it is. */
  onTurned: () => void = () => {};
  readonly ready: Promise<void>;
  private readonly worker = new Worker(new URL("./backdrop-worker.ts", import.meta.url), { type: "module", name: "backdrop" });
  private readonly over = document.createElement("canvas");
  private readonly fit = () => this.send({ size: this.size() });

  constructor(train: Shown, look: Look) {
    const [canvas, cab] = [document.createElement("canvas"), document.createElement("canvas")], [drawnOn, forCab] = [canvas, cab].map((c) => c.transferControlToOffscreen());
    this.over.hidden = true;
    this.root.append(canvas, cab, this.over);
    this.ready = new Promise((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message));
      this.worker.onmessage = ({ data }: MessageEvent<FromBackdrop>) => {
        if ("share" in data) this.onShare(data.share);
        else if ("every" in data) this.onEvery(data.every);
        else if ("inside" in data) this.change(data.inside, true);
        else if ("outside" in data) this.change(data.outside, false);
        else if ("sees" in data) this.onView(data.sees);
        else if ("turned" in data) this.onTurned();
        else if ("ready" in data) resolve();
        else { console.error("behind the menu:", data.failed); reject(new Error(data.failed)); }
      };
    });
    this.ready.catch(() => {});
    this.send({ open: train, look, canvas: drawnOn, cab: forCab, base: document.baseURI, still: matchMedia("(prefers-reduced-motion: reduce)").matches, shift: SHIFT, size: this.size() }, [drawnOn, forCab]);
    addEventListener("resize", this.fit);
  }

  go(look: Look, ms: number): void { this.send({ go: look, ms }); }
  along(along: ViewName): void { this.send({ along }); }
  rest(rest: boolean): void { this.send({ rest }); }
  /** Has the way into the cab ready. */
  makeCab(): void { this.send({ cab: true }); }
  enter(glide: Glide): void { this.send({ enter: glide }); }

  dispose(): void {
    removeEventListener("resize", this.fit);
    this.worker.terminate();
    this.root.remove();
  }

  private send(message: ToBackdrop, give: Transferable[] = []) { this.worker.postMessage(message, give); }
  private size = (): Size => [innerWidth, innerHeight, Math.min(FINEST, devicePixelRatio)];

  /** Into the cab or out of it: what was seen last lies over it until the other is there. */
  private change(last: ImageBitmap, inside: boolean) {
    [this.over.width, this.over.height] = [last.width, last.height];
    this.over.getContext("bitmaprenderer")!.transferFromImageBitmap(last);
    this.over.hidden = false;
    setTimeout(() => {
      this.root.classList.toggle("inside", inside);
      this.over.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, delay: 2 * SWAP_MS, fill: "both", easing: "ease" });
    }, SWAP_MS);
  }
}
