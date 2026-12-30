/** Where the index of an mp4 ends (bytes), read from its beginning: all of that has to be there before the first picture can be. Null where the beginning is too short to tell. */
export function indexEnd(head: Uint8Array): number | null {
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  for (let at = 0; at + 8 <= head.byteLength;) {
    const size = view.getUint32(at), type = String.fromCharCode(...head.subarray(at + 4, at + 8));
    if (type === "moov") return at + size;
    if (type === "mdat") throw new Error("the index of the film comes after its pictures: encode it with +faststart (ADR-0004)");
    if (size < 8) return null;
    at += size;
  }
  return null;
}
