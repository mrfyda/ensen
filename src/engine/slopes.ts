// SLOPES — how steep the track is, as the Driver is told it: stretches of even slope, as a railway draws its own
// gradients, and the way ahead as a line made of them.
//
// Heights off a survey are never quite even, so a slope read off them from metre to metre never stands still. The
// stretches are cut for the whole way beforehand: what is told only changes where one ends.
//
// Pure, like the physics that feels the same slope.

/** From one place to another (m), so many per thousand up, or below 0 down. */
export interface Slope { fromM: number; toM: number; perMille: number }

export interface SlopeTold {
  /** 0 is level, or as good as. */
  perMille: number;
  /** The way ahead from the train on: metres ahead, and metres above it. */
  line: [aheadM: number, climbM: number][];
}

const STEP_M = 10;
/** How far off the heights under the train an even stretch may be (m), as with the gradient posts of tools/japan.py. */
const CLOSE_M = 0.5;
/** What is less steep is as good as level: a train's own resistance is more. */
const LEVEL = 2;
/** How far ahead the line goes, and how far the train goes before it is another (m). */
export const AHEAD_M = 2000;
const EVERY_M = 5;

/** The even stretches of a way so long, one after the other: as few as keep close to its heights. `gradient` is the rise per metre under a train. */
export function evenSlopes(gradient: (posM: number) => number, lengthM: number): Slope[] {
  const last = Math.max(1, Math.floor(lengthM / STEP_M)), z = new Float64Array(last + 1), out: Slope[] = [];
  for (let i = 1; i <= last; i++) z[i] = z[i - 1] + STEP_M * gradient((i - 0.5) * STEP_M);
  const rise = (a: number, b: number) => (z[b] - z[a]) / (b - a);
  const cut = (a: number, b: number): void => {
    let most = CLOSE_M, at = 0;
    for (let i = a + 1; i < b; i++) {
      const off = Math.abs(z[i] - z[a] - (i - a) * rise(a, b));
      if (off > most) { most = off; at = i; }
    }
    if (at) { cut(a, at); cut(at, b); return; }
    const exact = Math.round((1000 * rise(a, b)) / STEP_M), perMille = Math.abs(exact) < LEVEL ? 0 : exact;
    const before = out.at(-1), toM = b === last ? lengthM : b * STEP_M;
    if (before?.perMille === perMille) before.toM = toM;
    else out.push({ fromM: a * STEP_M, toM, perMille });
  };
  cut(0, last);
  return out;
}

/** What is told of them at a place. Figure and line are both of the same place, so that they always agree. */
export function slopeAt(slopes: Slope[], posM: number): SlopeTold {
  const here = EVERY_M * Math.floor(posM / EVERY_M), at = Math.max(0, slopes.findLastIndex((s) => s.fromM <= here)), line: SlopeTold["line"] = [[0, 0]];
  let from = here, climb = 0;
  for (const { toM, perMille } of slopes.slice(at)) {
    const to = Math.min(toM, here + AHEAD_M);
    if (to <= from) break;
    climb += ((to - from) * perMille) / 1000;
    line.push([to - here, climb]);
    from = to;
  }
  return { perMille: slopes[at].perMille, line };
}
