// SURFACE PICTURES — the photographs and paintings in assets/surfaces/, which tools/surfaces.py makes.
//
// A drive does not wait for them. Each is one plain colour until it has come, and stays that
// if it never does.

import * as THREE from "three";

const FILES = import.meta.glob<string>("../../assets/surfaces/*.webp", { query: "?url", import: "default", eager: true });

/** What stands in for a picture, as sRGB: a normal that leans nowhere, or about the picture's own colour. */
export const FLAT = 0x8080ff;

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

/** One of the files as it is, or turned over: a bitmap cannot be on its way to the card. */
export async function pictureOf(name: string, turned = false): Promise<ImageBitmap> {
  return createImageBitmap(await fileOf(name), { imageOrientation: turned ? "flipY" : "from-image", premultiplyAlpha: "none", colorSpaceConversion: "none" });
}

/** The file itself, for a picture that needs more care. */
export async function fileOf(name: string): Promise<Blob> {
  const answer = await fetch(FILES[`../../assets/surfaces/${name}.webp`]);
  if (!answer.ok) throw new Error(`status of ${answer.status}`);
  return answer.blob();
}

async function load(name: string, t: THREE.Texture): Promise<void> {
  const bitmap = await pictureOf(name, true);
  t.dispose();                                     // the card's storage has the old size
  t.flipY = false;
  t.image = bitmap;
  t.onUpdate = () => bitmap.close();
  t.needsUpdate = true;
}
