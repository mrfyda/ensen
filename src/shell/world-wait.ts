// The wait for a train in the game's own world, as every screen that shows one says it.

import { Waiting } from "../route/waiting.ts";
import { wantsStill } from "./dom.ts";
import { made } from "./screen.ts";

import type { Backdrop } from "./backdrop.ts";

const WORLD = { kept: "ensen-world-ms", usualMs: 3500 }, FOLDS_MS = 350;

export interface WorldWait {
  root: HTMLElement;
  /** What it usually takes (ms). */
  usualMs: number;
  /** The train that is waited for: it may have been on its way for a while. Says whether it has come. */
  follow(it: Backdrop): Promise<boolean>;
}

/** `cannot` is said in its place if there is nothing to wait for any more. */
export function worldWait(cannot: string): WorldWait {
  const waiting = new Waiting(WORLD), { root } = waiting;
  waiting.tell(0, "Looking up the train…");
  return {
    root, usualMs: waiting.usualMs,
    async follow(it) {
      it.onShare = () => waiting.tell(it.far.share, it.far.said, it.began);
      it.onShare();
      try { await it.ready; } catch { waiting.end(); root.replaceWith(made(`<p class="small">${cannot}</p>`)); return false; }
      waiting.arrive();
      return true;
    },
  };
}

/** Takes a wait that is over out of a column of words: what stands over it comes down. */
export function fold(root: HTMLElement): void {
  if (wantsStill() || !root.parentElement) return root.remove();
  const goes = root.animate([{ height: `${root.offsetHeight}px`, marginBottom: 0, opacity: 1 }, { height: 0, marginBottom: `-${getComputedStyle(root.parentElement).rowGap}`, opacity: 0 }], { duration: FOLDS_MS, delay: FOLDS_MS / 2, easing: "ease", fill: "both" });
  void goes.finished.then(() => root.remove(), () => {});
}
