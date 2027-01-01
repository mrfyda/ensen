// DECODING — for a worker that reads pictures, to be imported before anything that does.
// Firefox decodes what createImageBitmap is given on the page's own thread, which holds the
// keys there for a third of a second; its ImageDecoder does not, but it darkens whatever is
// see-through, and what is wholly so it makes black. Many of the world's pictures keep
// something else there than how clear they are: of those the colours are read once more,
// without it.

import { coloursOf } from "../route/exact-pictures.ts";

const own = self.createImageBitmap.bind(self) as (source: ImageBitmapSource, ...how: unknown[]) => Promise<ImageBitmap>;

async function decoded(source: ImageBitmapSource, ...how: unknown[]): Promise<ImageBitmap> {
  if (!(source instanceof Blob)) return own(source, ...how);
  const { colorSpaceConversion } = (how.at(-1) ?? {}) as ImageBitmapOptions, data = await source.arrayBuffer();
  const read = async <T>(data: ArrayBuffer, use: (image: VideoFrame) => Promise<T>): Promise<T> => {
    const decoder = new ImageDecoder({ data, type: source.type, colorSpaceConversion }), { image } = await decoder.decode();
    try { return await use(image); } finally { image.close(); decoder.close(); }
  };
  return read(data, async (image) => {
    if (image.format !== "BGRA") return own(image, ...how);
    const colours = coloursOf(data);
    if (!colours) return own(source, ...how);
    const [clear, all] = await Promise.all([pixels(image), read(colours, pixels)]);
    for (let i = 0; i < all.length; i += 4) [all[i], all[i + 2], all[i + 3]] = [all[i + 2], all[i], clear[i + 3]];
    return own(new ImageData(all, image.codedWidth, image.codedHeight), ...how);
  });
}

async function pixels(image: VideoFrame) {
  const all = new Uint8ClampedArray(image.allocationSize());
  await image.copyTo(all);
  return all;
}

if (navigator.userAgent.includes("Firefox") && "ImageDecoder" in self) self.createImageBitmap = decoded as typeof self.createImageBitmap;
