// SLOPES — how steep the track is, as the Driver is told it: stretches of even slope, as a railway draws its own
// gradients, and which marked change comes next.
//
// Heights off a survey are never quite even, so a slope read off them from metre to metre never stands still. The
// stretches are cut for the whole way beforehand: what is told only changes where one ends.
//
// Pure, like the physics that feels the same slope.

/** From a place on (m), so many per thousand up, or below 0 down. */
export interface Slope { fromM: number; perMille: number }

export interface SlopeTold {
  /** 0 is level, or as good as. */
  perMille: number;
  /** The next marked change, once it is near. */
  next: { perMille: number; distanceM: number } | null;
}

const STEP_M = 10;
/** How far off the heights under the train an even stretch may be (m), as with the gradient posts of tools/japan.py. */
const CLOSE_M = 0.5;
/** What is less steep is as good as level: a train's own resistance is more. */
const LEVEL = 2;
/** What a change has to be to be told beforehand (per thousand), and from how far off (m). */
const MARKED = 5, NEAR_M = 1000;

/** The even stretches of a way so long: as few as keep close to its heights. `gradient` is the rise per metre under a train. */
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
    if (out.at(-1)?.perMille !== perMille) out.push({ fromM: a * STEP_M, perMille });
  };
  cut(0, last);
  return out;
}

/** What is told of them at a place. `untilM`: where the train stands next, beyond which nothing matters yet. */
export function slopeAt(slopes: Slope[], posM: number, untilM = Infinity): SlopeTold {
  const at = Math.max(0, slopes.findLastIndex((s) => s.fromM <= posM)), { perMille } = slopes[at];
  const next = slopes.slice(at + 1).find((s) => Math.abs(s.perMille - perMille) >= MARKED), distanceM = next ? next.fromM - posM : Infinity;
  return { perMille, next: next && distanceM <= NEAR_M && next.fromM < untilM ? { perMille: next.perMille, distanceM } : null };
}
