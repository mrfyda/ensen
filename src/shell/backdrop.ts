// BACKDROP — one train in the game's own world, as the menu shows it: the page's side of
// backdrop-worker.ts. Every train has a worker of its own, so that letting go of one is
// the end of all it holds.

import { SHIFT } from "./clock.ts";
import { wantsStill } from "./dom.ts";

import type { ViewName } from "../route/camera-views.ts";
import type { FromBackdrop, Shown, ToBackdrop, Window } from "./backdrop-worker.ts";
import type { Frame, LookName, Step } from "./looks.ts";

/** Finer than this no eye tells it from the real thing behind the words, and every picture costs more. */
const FINEST = 1.5;
/** What the browser takes from a picture of the page to the screen, at most: a worker's canvas has a shorter way there (ms). */
const PUT_UP_MS = 50;

export class Backdrop {
  readonly root = Object.assign(document.createElement("div"), { className: "backdrop" });
  /** For whoever waits for it: how much of it is made, 0 to 1, and what is being done; since when; and that there is news of it. */
  far = { share: 0, said: "Looking up the train…" };
  readonly began = performance.now();
  onShare: () => void = () => {};
  /** How far apart its pictures are while the camera moves (ms). */
  onEvery: (ms: number) => void = () => {};
  /** Which view along the train is shown. */
  onView: (view: ViewName) => void = () => {};
  /** The train has changed ends and leaves again: this one stays where it is. */
  onTurned: () => void = () => {};
  readonly ready: Promise<void>;
  private readonly worker = new Worker(new URL("./backdrop-worker.ts", import.meta.url), { type: "module", name: "backdrop" });
  private readonly over = document.createElement("canvas");
  private readonly fit = () => this.send({ window: this.window() });
  private readonly free: () => Frame["free"];

  /** `look`: null if it is gone along with (`along`). `free` says what the words leave free of the window. */
  constructor(train: Shown, look: LookName | null, free: () => Frame["free"]) {
    this.free = free;
    const [canvas, cab] = [document.createElement("canvas"), document.createElement("canvas")], [drawnOn, forCab] = [canvas, cab].map((c) => c.transferControlToOffscreen());
    this.over.hidden = true;
    this.root.append(canvas, cab, this.over);
    this.ready = new Promise((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message));
      this.worker.onmessage = ({ data }: MessageEvent<FromBackdrop>) => {
        if ("share" in data) { this.far = data; this.onShare(); }
        else if ("every" in data) this.onEvery(data.every);
        else if ("last" in data) this.cover(data.last);
        else if ("next" in data) this.uncover(data.inside);
        else if ("sees" in data) this.onView(data.sees);
        else if ("turned" in data) this.onTurned();
        else if ("ready" in data) resolve();
        else { console.error("behind the menu:", data.failed); reject(new Error(data.failed)); }
      };
    });
    this.ready.catch(() => {});
    this.send({ open: train, look, canvas: drawnOn, cab: forCab, base: document.baseURI, still: wantsStill(), shift: SHIFT, window: this.window() }, [drawnOn, forCab]);
    addEventListener("resize", this.fit);
  }

  go(look: LookName, ms: number): void { this.send({ go: look, ms, window: this.window() }); }
  along(along: ViewName): void { this.send({ along, window: this.window() }); }
  rest(rest: boolean): void { this.send({ rest }); }
  stay(stays: boolean): void { this.send({ stays }); }
  /** Round the train by hand, or in its cab round the head. */
  stroll(stroll: Step): void { this.send({ stroll }); }
  sit(sit: boolean): void { this.send({ sit }); }
  /** Shows it by the light of another moment (ms), or with null by that of now. */
  light(light: number | null): void { this.send({ light }); }
  /** Has the way into the cab ready. */
  makeCab(): void { this.send({ cab: true }); }
  enter(usualMs: number): void { this.send({ enter: usualMs }); }

  dispose(): void {
    removeEventListener("resize", this.fit);
    this.worker.terminate();
    this.root.remove();
  }

  private send(message: ToBackdrop, give: Transferable[] = []) { this.worker.postMessage(message, give); }
  private window = (): Window => ({ size: [innerWidth, innerHeight, Math.min(FINEST, devicePixelRatio)], free: this.free() });

  /** What was seen last stands before it all until there is a picture of what comes next. */
  private cover(last: ImageBitmap) {
    [this.over.width, this.over.height] = [last.width, last.height];
    this.over.getContext("bitmaprenderer")!.transferFromImageBitmap(last);
    this.over.getAnimations().forEach((a) => a.cancel());
    this.over.hidden = false;
    requestAnimationFrame(() => setTimeout(() => this.send({ covered: true }), PUT_UP_MS));
  }
  private uncover(inside: boolean) {
    this.root.classList.toggle("inside", inside);
    this.over.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: "both", easing: "ease" });
  }
}
