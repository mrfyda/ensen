// WORLD MAKERS — the workers (world-worker.ts) that make the world of a run. They need a
// moment to read what they work from, so they can be opened before the run is known.

import { PORTUGAL } from "../content/countries.ts";

import type { Request } from "./world-worker.ts";

/** `squares`: one that makes the squares to the horizon and nothing else, so that neither they nor what is near wait for the other. */
export interface Maker { worker: Worker; squares: boolean; flying: number }

export function openMakers({ folder } = PORTUGAL): Maker[] {
  return [false, false, true].map((squares) => {
    const worker = new Worker(new URL("./world-worker.ts", import.meta.url), { type: "module", name: squares ? "horizon" : "world" });
    worker.postMessage({ open: new URL(folder, document.baseURI).href } satisfies Request);
    return { worker, squares, flying: 0 };
  });
}
