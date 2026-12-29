// SURFACE PICTURES — the photographs and paintings in assets/surfaces/, which tools/surfaces.py makes.
//
// A drive does not wait for them. Each is one plain colour until it has come, and stays that
// if it never does.

import * as THREE from "three";

import CREDITS from "../../assets/surfaces/credits.json";

const FILES = import.meta.glob<string>("../../assets/surfaces/*.webp", { query: "?url", import: "default", eager: true });

/** What stands in for a picture, as sRGB: a normal that leans nowhere, or about the picture's own colour. */
export const FLAT = 0x8080ff;

/** Whose photographs the pictures were made from. */
export const SURFACE_CREDITS = [...Map.groupBy(CREDITS, (c) => `${c.author.replace(/^.*\((Poly Haven)\)$|^(ambientCG).*$/, "$1$2")} (${c.licence})`).keys()].map((by) => `Surfaces: ${by}`);

/** A picture of a surface, repeating every way. `data` is one whose numbers are not colours. */
export function surfacePicture(name: string, plain: number, data = false): THREE.Texture {
  const one = document.createElement("canvas"), ctx = one.getContext("2d")!;
  one.width = one.height = 1;
  ctx.fillStyle = `#${plain.toString(16).padStart(6, "0")}`;
  ctx.fillRect(0, 0, 1, 1);
  const t = new THREE.Texture(one);
  if (!data) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  t.needsUpdate = true;
  void load(name, t).catch((err: unknown) => console.warn(`no picture of ${name}: ${err instanceof Error ? err.message : String(err)}`));
  return t;
}

async function load(name: string, t: THREE.Texture): Promise<void> {
  const answer = await fetch(FILES[`../../assets/surfaces/${name}.webp`]);
  if (!answer.ok) throw new Error(`status of ${answer.status}`);
  // Turned over here, as a bitmap cannot be on its way to the card.
  const bitmap = await createImageBitmap(await answer.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  t.dispose();                                     // the card's storage has the old size
  t.flipY = false;
  t.image = bitmap;
  t.onUpdate = () => bitmap.close();
  t.needsUpdate = true;
}
