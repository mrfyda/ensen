// How the network and the scenery keep long lists of places small.

/** Whole millimetres stored as the first, the first step, and then how much each step differs from the one before. In metres. */
export function unpack(packed: number[]): number[] {
  let at = 0, step = 0;
  return packed.map((v, i) => {
    if (i) step += v;
    at += i ? step : v;
    return at / 1000;
  });
}

/** Whole decimetres stored as the first, and then each step. In metres. */
export function unstep(packed: number[]): Float64Array {
  const out = new Float64Array(packed.length);
  let at = 0;
  for (let i = 0; i < packed.length; i++) out[i] = (at += packed[i]) / 10;
  return out;
}
