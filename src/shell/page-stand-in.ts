// PAGE STAND-IN — the few things of a page that the game's world (src/route) asks for,
// for a worker, which has no page. To be imported before anything that needs them.

import "./decoding.ts";

const here = globalThis as unknown as Record<string, unknown>;
const nothing = () => {};

/** Makes a canvas as good as an element to who draws on it. */
export const asElement = (canvas: OffscreenCanvas) => Object.assign(canvas, { style: {}, remove: nothing });

/** Stands in for an <img>: a canvas that fetches what its `src` says, which does as well for a texture. */
function image() {
  const canvas = asElement(new OffscreenCanvas(1, 1));
  async function load(src: string) {
    const response = await fetch(src);
    if (!response.ok) throw new Error(`${src} → HTTP ${response.status}`);
    const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
    [canvas.width, canvas.height] = [bitmap.width, bitmap.height];
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    bitmap.close();
  }
  Object.defineProperty(canvas, "src", { set: (src: string) => void load(src).then(() => canvas.dispatchEvent(new Event("load")), () => canvas.dispatchEvent(new Event("error"))) });
  return canvas;
}

const make = (tag: string) => (tag === "img" ? image() : asElement(new OffscreenCanvas(300, 150)));

/** What the page has: its address, and whether its Player wants less to move. */
export const page = { base: "", still: false };

here.document = { createElement: make, createElementNS: (_: string, tag: string) => make(tag), get baseURI() { return page.base; }, title: "", fonts: here.fonts };
here.window = self;
here.HTMLCanvasElement = OffscreenCanvas;
here.devicePixelRatio = 1;
here.matchMedia = (query: string) => ({ matches: page.still && query.includes("reduced-motion"), addEventListener: nothing });

// Addresses are the page's, and not this file's.
const whole = (at: RequestInfo | URL) => (typeof at === "string" ? new URL(at, page.base).href : at), { fetch: get, Request: Asked } = self;
self.fetch = (at, how) => get(whole(at), how);
here.Request = class extends Asked { constructor(at: RequestInfo | URL, how?: RequestInit) { super(whole(at), how); } };

/** Stands in for the element a view is fitted to and listens to. */
export function surface(): HTMLCanvasElement & { size: [number, number] } {
  const it = {
    size: [1, 1], get clientWidth() { return it.size[0]; }, get clientHeight() { return it.size[1]; },
    style: {}, addEventListener: nothing, removeEventListener: nothing, getRootNode: () => it, get ownerDocument() { return it; },
  };
  return it as unknown as HTMLCanvasElement & { size: [number, number] };
}
