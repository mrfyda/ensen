// WAITING — what is seen of a wait: what is being done, how far that has come and how long it
// still takes. It moves evenly, and never stands still at its end (glide.ts).

import { glideAt, keyframes, leftOf, secondsOf } from "./glide.ts";

import type { Glide } from "./glide.ts";

/** What a wait of a kind took the last time in this browser is kept by this name; before that it takes about so long on a computer of today (ms). */
export interface Kind { kept: string; usualMs: number }
const COUNTDOWN_MS = 200, ENDS_MS = 160;

export class Waiting {
  readonly root = Object.assign(document.createElement("div"), { className: "waiting", innerHTML: '<div class="bar"><i></i></div><p class="far"><span role="status"></span><b></b></p>' });
  private readonly bar = this.root.querySelector("i")!;
  private readonly said = this.root.querySelector("span")!;
  private readonly count = this.root.querySelector("b")!;
  private readonly kind: Kind;
  private readonly ticking: number;
  private began = performance.now();
  private aimed = 0;
  private seconds = Infinity;
  private glide: Glide;
  private move: Animation | null = null;

  constructor(kind: Kind) {
    this.kind = kind;
    this.glide = { from: 0, left: this.usualMs };
    this.ticking = window.setInterval(() => (this.root.isConnected ? this.countDown() : this.end()), COUNTDOWN_MS);
  }

  /** What it took the last time, or takes on the whole (ms). */
  get usualMs(): number { return Number(localStorage.getItem(this.kind.kept)) || this.kind.usualMs; }

  /** What is thought to be left of it (ms). */
  get leftMs(): number { return this.glide.left - (performance.now() - this.aimed); }

  /** So far it has come, 0 to 1, and this is being done. `began`: when it began, if that was before it was looked at. */
  tell(share: number, said: string, began = this.began): void {
    this.began = began;
    this.said.textContent = said;
    const ms = performance.now(), from = Math.max(share * 0.9, glideAt(this.glide, this.aimed ? ms - this.aimed : 0));
    [this.glide, this.aimed] = [{ from, left: leftOf(share, ms - began, this.usualMs) }, ms];
    this.move?.cancel();
    this.move = this.bar.animate(...keyframes(this.glide, (at) => ({ transform: `scaleX(${at})` })));
    this.countDown();
  }

  /** What was waited for is there. */
  arrive(): void {
    localStorage.setItem(this.kind.kept, String(Math.round(performance.now() - this.began)));
    this.bar.animate([{ transform: "scaleX(1)" }], { duration: ENDS_MS, fill: "forwards" });
    this.end();
  }
  end(): void { clearInterval(this.ticking); }

  private countDown() {
    this.seconds = secondsOf(this.leftMs, this.seconds);
    this.count.textContent = this.seconds > 1 ? `about ${this.seconds} s` : "a moment";
  }
}
