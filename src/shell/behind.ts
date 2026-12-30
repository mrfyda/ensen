// BEHIND — what stands behind the menu's words: a picture that is there at once, and over it,
// when it is made, a train in the game's own world.

import { Backdrop } from "./backdrop.ts";
import { need } from "./dom.ts";
import { keyOf, shownOf } from "./railway.ts";

import type { ViewName } from "../route/camera-views.ts";
import type { Shown } from "./backdrop-worker.ts";
import type { TrainWithCalls } from "./board.ts";
import type { Frame, LookName } from "./looks.ts";

/** A computer whose pictures are further apart than this stays with the still one, for this visit. */
const WEAK_MS = 70, WEAK = "ensen-weak", FADES_MS = 700;

/** `along`: it was brought to go along with. */
interface There { key: string; it: Backdrop; ready: boolean; along: boolean }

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

  /** Brings a train, or if it is there moves the camera. `stays`: it was asked for to be looked at, however slow the computer is, and does not leave whatever the hour. */
  show(train: TrainWithCalls, look: LookName, ms = 2400, stays = false): Backdrop | null {
    const key = keyOf(train);
    if (this.shown?.along || this.coming?.along) this.dispose();
    if (!stays && sessionStorage.getItem(WEAK)) return null;
    if (this.shown?.key === key) this.forget();
    const there = [this.shown, this.coming].find((it) => it?.key === key);
    if (there) { there.it.stay(stays); there.it.go(look, there.ready ? ms : 0); return there.it; }
    this.forget();
    const it = this.bring(key, shownOf(train), look);
    it.stay(stays);
    if (!stays) it.onEvery = (every) => { if (every > WEAK_MS) { sessionStorage.setItem(WEAK, "1"); this.dispose(); } };
    return it;
  }

  /** `look`: null for one that is gone along with, which is held by the game's own views. */
  private bring(key: string, train: Shown, look: LookName | null): Backdrop {
    const it = new Backdrop(train, look, this.free), there: There = { key, it, ready: false, along: !look };
    this.coming = there;
    it.ready.then(() => { if (this.coming === there) this.change(there); }, () => { if (this.coming === there) this.forget(); });
    this.host.append(it.root);
    return it;
  }

  /** Brings a train by one of the game's own views of it, for who asked to go along with it: however slow the computer is. `anew`: though it is there already, which it stays until then. */
  along(train: Shown, view: ViewName, anew = false): Backdrop {
    const key = keyOf(train), there = [this.shown, this.coming].find((it) => it?.along && it.key === key);
    if (there && !anew) { there.it.along(view); return there.it; }
    if (anew) this.forget(); else this.dispose();
    const it = this.bring(key, train, null);
    it.along(view);
    return it;
  }

  /** What is shown gives way to the dark ground. */
  uncover(): void {
    const old = this.shown;
    this.shown = null;
    old?.it.root.classList.remove("there");
    if (old) setTimeout(() => old.it.dispose(), FADES_MS);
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
