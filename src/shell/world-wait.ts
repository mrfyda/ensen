// The wait for a train in the game's own world, as every screen that shows one says it.

import { Waiting } from "../route/waiting.ts";
import { made } from "./screen.ts";

import type { Backdrop } from "./backdrop.ts";

const WORLD = { kept: "ensen-world-ms", usualMs: 3500 }, GOES_MS = 350;

export interface WorldWait {
  root: HTMLElement;
  /** The train that is waited for: it may have been on its way for a while. When it is there the wait goes, and what stands over it comes down. */
  follow(it: Backdrop): Promise<void>;
}

/** `cannot` is said in its place if there is nothing to wait for any more. */
export function worldWait(cannot: string): WorldWait {
  const waiting = new Waiting(WORLD), { root } = waiting;
  waiting.tell(0, "Looking up the train…");
  return {
    root,
    async follow(it) {
      it.onShare = () => waiting.tell(it.far.share, it.far.said, it.began);
      it.onShare();
      try { await it.ready; } catch { waiting.end(); root.replaceWith(made(`<p class="small">${cannot}</p>`)); return; }
      waiting.arrive();
      const { rowGap } = getComputedStyle(root.parentElement ?? root), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const goes = root.animate([{ height: `${root.offsetHeight}px`, marginBottom: 0, opacity: 1 }, { height: 0, marginBottom: `-${rowGap}`, opacity: 0 }], { duration: still ? 0 : GOES_MS, delay: still ? 0 : GOES_MS / 2, easing: "ease", fill: "both" });
      void goes.finished.then(() => root.remove(), () => {});
    },
  };
}
