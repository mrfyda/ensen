// PROTOTYPE — for the test written up in docs/webgpu-test.md: has bench.ts time one place of a drive. Dev only: route-page.ts loads it where the address asks for it.

import { make } from "../route/renderers.ts";
import { timed } from "./timing.ts";

export function start(params: URLSearchParams): void {
  const plain = make.renderer;
  make.renderer = (options) => timed(plain(options), options.alpha ? "cab" : "world");
  // Pictures are let go of once they are on the card of the game's own renderer, and the one that is timed needs them too.
  ImageBitmap.prototype.close = () => {};
  void import("./bench.ts").then(({ bench }) => bench(params));
}
