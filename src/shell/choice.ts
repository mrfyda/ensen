// CHOICE — one of a list that is longer than the screen shows: which one is chosen, and
// which part of the list is seen.

/** The one so many further on, if there are so many. */
export const stepped = (n: number, chosen: number, by: number) => Math.max(0, Math.min(n - 1, chosen + by));

/** The nearest one at least so long after the chosen one, or with a negative time before it; null where the list ends sooner. */
export function sooner(times: readonly number[], chosen: number, ms: number): number | null {
  const goal = times[chosen] + ms, k = ms > 0 ? times.findIndex((t) => t >= goal) : times.findLastIndex((t) => t <= goal);
  return k < 0 ? null : k;
}

/** The first to be seen, so that the chosen one is, and as little as can be moves. */
export const topOf = (n: number, chosen: number, rows: number, top: number) => Math.max(0, Math.min(n - rows, Math.max(chosen - rows + 1, Math.min(chosen, top))));
