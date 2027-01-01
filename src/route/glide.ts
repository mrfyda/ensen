// GLIDE — how what is shown of a wait moves: its bar evenly to nearly the end in the time that
// is thought to be left, and from there on ever slower; the map's camera by a curve of its own;
// and a walk by what is left. None of them stands or goes back, and only the walk ends by itself.

export interface Glide {
  /** Where it begins, 0 to 1. */
  from: number;
  /** What is thought to be left (ms). */
  left: number;
}

/** So much of its way it has gone by the time that was thought to be left. */
const NEARLY = 0.92;

/** Where a glide is after `ms`. */
export function glideAt({ from, left }: Glide, ms: number): number {
  const x = Math.max(0, ms) / left, gone = x < 1 ? NEARLY * x : 1 - (1 - NEARLY) / (1 + ((x - 1) * NEARLY) / (1 - NEARLY));
  return from + (1 - from) * gone;
}

/** Where a camera is that goes along with a wait, 0 to 1, `ms` after its beginning, by what such a wait usually takes. It is told nothing more, for every change of its speed would be seen: softly off, ever slower, and never at the end. */
export function goneAt(ms: number, usualMs: number): number {
  const far = (Math.max(0, ms) / usualMs) ** 2;
  return far / (far + SOFT);
}
const SOFT = 0.24;

/** A walk that goes along with a wait: how far it has come, 1 at the door, and how fast it is (a second). */
export interface Walk { at: number; vel: number }
/** The slowest that is still walking, the fastest, and the steps in at the door (a second); how soon another pace is taken up, and how near to its end a wait is not trusted (s). */
const SLOWEST = 0.1, FASTEST = 0.65, IN = 0.32, TAKES_UP_S = 0.5, END_S = 0.5;
/** Where it is `dt` seconds on, with so much of the wait left: at the door as that ends, and on through it if the end is late. */
export function walked({ at, vel }: Walk, leftS: number, dt: number): Walk {
  const wanted = at < 1 ? Math.min(FASTEST, Math.max(SLOWEST, (1 - at) / Math.max(END_S, leftS))) : IN, now = vel + (wanted - vel) * (1 - Math.exp(-dt / TAKES_UP_S));
  return { at: at + now * dt, vel: now };
}

/** What is left, by how far it is after `ms` and by what the whole took the last time: the more of it is done, or of that time gone, the less the last time counts. */
export function leftOf(share: number, ms: number, lastMs: number): number {
  const byLast = Math.max(0, lastMs - ms), byShare = share ? (ms * (1 - share)) / share : lastMs, sure = Math.max(share, Math.min(1, ms / lastMs));
  return Math.max(LEAST_MS, byLast * (1 - sure) + byShare * sure);
}
const LEAST_MS = 350;

/** What is said of it in whole seconds: never more than was said `before`, though it takes longer than was thought. */
export const secondsOf = (leftMs: number, before: number): number => Math.min(before, Math.max(0, Math.ceil(leftMs / 1000)));

/** The same as keyframes, for a browser to move without the page: it may be busy. */
const MOMENTS = [0, 1, 1.05, 1.12, 1.25, 1.5, 2, 3, 6, 20];
export function keyframes(glide: Glide, look: (share: number) => Keyframe): [Keyframe[], KeyframeAnimationOptions] {
  const whole = MOMENTS[MOMENTS.length - 1];
  return [MOMENTS.map((m) => ({ ...look(glideAt(glide, m * glide.left)), offset: m / whole })), { duration: whole * glide.left, fill: "forwards" }];
}
