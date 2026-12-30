// BEHIND — what stands behind the menu's words: a picture that is there at once, and over it,
// when it is made, a train in the game's own world.

import { Backdrop } from "./backdrop.ts";
import { need } from "./dom.ts";
import { keyOf, shownOf } from "./railway.ts";

import type { TrainWithCalls } from "./board.ts";
import type { Frame, LookName } from "./looks.ts";

/** A computer whose pictures are further apart than this stays with the still one, for this visit. */
const WEAK_MS = 70, WEAK = "ensen-weak", FADES_MS = 700;

interface There { key: string; it: Backdrop; ready: boolean }

export class Behind {
  private readonly host = need("#behind");
  private shown: There | null = null;
  private coming: There | null = null;
  private resting = false;
  /** A train has come, and can be seen. */
  onReady: () => void = () => {};
  private readonly free: () => Frame["free"];

  /** `free` says what the words leave free of the window. */
  constructor(free: () => Frame["free"]) { this.free = free; }

  /** Whether a train is there to be seen. */
  has(train: TrainWithCalls): boolean { return this.shown?.key === keyOf(train); }
  get backdrop(): Backdrop | null { return this.shown?.it ?? null; }

  /** Brings a train, or if it is there moves the camera. `stays`: it is to be looked at, and does not leave whatever the hour. */
  show(train: TrainWithCalls, look: LookName, ms = 2400, stays = false): void {
    const key = keyOf(train);
    if (sessionStorage.getItem(WEAK)) return;
    if (this.shown?.key === key) { this.forget(); this.shown.it.stay(stays); this.shown.it.go(look, ms); return; }
    if (this.coming?.key === key) { this.coming.it.stay(stays); this.coming.it.go(look, 0); return; }
    this.forget();
    const it = new Backdrop(shownOf(train), look, this.free), there: There = { key, it, ready: false };
    this.coming = there;
    it.stay(stays);
    it.onEvery = (every) => { if (every > WEAK_MS) { sessionStorage.setItem(WEAK, "1"); this.dispose(); } };
    it.ready.then(() => { if (this.coming === there) this.change(there); }, () => { if (this.coming === there) this.forget(); });
    this.host.append(it.root);
  }

  /** Nothing of it is seen for now, or it is again. */
  rest(rest: boolean): void {
    this.resting = rest;
    this.shown?.it.rest(rest);
  }

  /** Lets go of a train that is still on its way. */
  forget(): void {
    this.coming?.it.dispose();
    this.coming = null;
  }

  dispose(): void {
    this.forget();
    this.shown?.it.dispose();
    this.shown = null;
  }

  private change(there: There) {
    const old = this.shown;
    [this.shown, this.coming] = [there, null];
    there.ready = true;
    there.it.root.classList.add("there");
    there.it.makeCab();
    if (this.resting) there.it.rest(true);
    if (old) setTimeout(() => old.it.dispose(), FADES_MS);
    this.onReady();
  }
}
