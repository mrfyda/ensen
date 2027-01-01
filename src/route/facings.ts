// FACINGS — what houses.ts faces its walls and roofs with: one texture with a layer for
// each, from assets/surfaces/facings.webp, which tools/surfaces.py paints. All of it is
// generic: no building is drawn as it is.
//
// A layer's fourth part is not how solid it is but how brightly it is lit from inside
// after dark. Until the picture has come each layer is of one colour, and stays so if it never does.

import * as THREE from "three";

import { exactOf } from "./exact-pictures.ts";
import { FACINGS } from "./houses.ts";
import { fileOf } from "./surface-pictures.ts";

import type { Facing } from "./houses.ts";

const PX = 512;
/** Colours to begin with, as sRGB; walls and sheets are white, for a paint of their own. */
const PLAIN: Partial<Record<Facing, number>> = {
  tiles: 0xa8705a, oldtiles: 0x8a6a5b, gravel: 0x9a948a, rubble: 0xa59c8f, ashlar: 0xb8b1a4, panes: 0x49545d, doors: 0x4c4338, glazing: 0x49545d, shopfront: 0x8f9290, glass: 0xc6d1cd,
};

export function facingsTexture(): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(new Uint8Array(FACINGS.flatMap((name) => { const c = PLAIN[name] ?? 0xdedbd4; return [c >> 16, (c >> 8) & 255, c & 255, 0]; })), 1, 1, FACINGS.length);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  void fileOf("facings").then((file) => exactOf(file)).then((picture) => {
    if (picture.height !== PX * FACINGS.length) throw new Error(`${picture.height / PX} layers instead of ${FACINGS.length}`);
    t.dispose();
    // The layers lie in one picture on top of each other, each from its lowest row up, as the card takes a stack of them.
    t.image = { data: ("data" in picture ? new Uint8Array(picture.data.buffer) : picture) as Uint8Array<ArrayBuffer>, width: PX, height: PX, depth: FACINGS.length };
    t.onUpdate = () => { if ("close" in picture) picture.close(); };
    t.needsUpdate = true;
  }).catch((err: unknown) => console.warn(`no picture of facings: ${err instanceof Error ? err.message : String(err)}`));
  return t;
}
