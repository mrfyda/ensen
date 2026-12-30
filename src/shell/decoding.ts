// DECODING — for a worker that reads pictures, to be imported before anything that does.
// Firefox decodes what createImageBitmap is given on the page's own thread, which holds the
// keys there for a third of a second; its ImageDecoder does not.

const own = self.createImageBitmap.bind(self) as (source: ImageBitmapSource, ...how: unknown[]) => Promise<ImageBitmap>;

async function decoded(source: ImageBitmapSource, ...how: unknown[]): Promise<ImageBitmap> {
  if (!(source instanceof Blob)) return own(source, ...how);
  const { colorSpaceConversion } = (how.at(-1) ?? {}) as ImageBitmapOptions;
  const decoder = new ImageDecoder({ data: await source.arrayBuffer(), type: source.type, colorSpaceConversion }), { image } = await decoder.decode();
  try { return await own(image, ...how); } finally { image.close(); decoder.close(); }
}

if (navigator.userAgent.includes("Firefox") && "ImageDecoder" in self) self.createImageBitmap = decoded as typeof self.createImageBitmap;
