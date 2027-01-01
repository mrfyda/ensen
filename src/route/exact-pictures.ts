// EXACT PICTURES — those whose alpha says something else than how clear they are: what covers
// the ground, or how brightly a wall is lit after dark. Their colours must come through as they are.
//
// Safari's engine has no way to keep them in a bitmap, whatever it is asked. It divides the colours of
// one made from bytes by an alpha that was never multiplied in, and fields come out blue and pink; one
// made from a file it darkens, and walls come out black. There they stay bare bytes.

/** A picture as its bare bytes, four to a pixel. */
export interface Pixels { pixels: Uint8ClampedArray; width: number; height: number }

/** Chrome names Safari's engine too. */
const SPOILS_ALPHA = /AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)/.test(navigator.userAgent);
const EXACT: ImageBitmapOptions = { premultiplyAlpha: "none", colorSpaceConversion: "none" };

/** A picture made here, as it can be sent to the page. */
export const exact = async (image: ImageData): Promise<ImageBitmap | Pixels> =>
  SPOILS_ALPHA ? { pixels: image.data, width: image.width, height: image.height } : createImageBitmap(image, EXACT);

/** A picture from a file, turned over if need be. */
export async function exactOf(file: Blob, imageOrientation: ImageOrientation = "from-image"): Promise<ImageBitmap | ImageData> {
  const how = { ...EXACT, imageOrientation }, colours = SPOILS_ALPHA ? coloursOf(await file.arrayBuffer()) : null;
  if (!colours) return createImageBitmap(file, how);
  // The colours are read once more, without what darkens them.
  const [all, clear] = await Promise.all([new Blob([colours], { type: file.type }), file].map(async (it) => read(await createImageBitmap(it, how))));
  for (let i = 3; i < all.data.length; i += 4) all.data[i] = clear.data[i];
  return all;
}

function read(bitmap: ImageBitmap): ImageData {
  const { width, height } = bitmap, ctx = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, width, height);
}

/** A webp with nothing but its colours, or null if it does not keep them apart: developers.google.com/speed/webp/docs/riff_container. */
export function coloursOf(data: ArrayBuffer): ArrayBuffer | null {
  const view = new DataView(data), HEAD = 12, LENGTH = 8;
  for (let at = HEAD; at + LENGTH < data.byteLength;) {
    const size = LENGTH + view.getUint32(at + 4, true) + (view.getUint32(at + 4, true) % 2);
    if (view.getUint32(at) === 0x56503820) {          // "VP8 "
      const it = new Uint8Array(HEAD + size);
      it.set(new Uint8Array(data, 0, HEAD));
      it.set(new Uint8Array(data, at, Math.min(size, data.byteLength - at)), HEAD);
      new DataView(it.buffer).setUint32(4, it.length - LENGTH, true);
      return it.buffer;
    }
    at += size;
  }
  return null;
}
