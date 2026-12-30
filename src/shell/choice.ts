// CHOICE — which one of a list is chosen next.

/** The one so many further on, if there are so many. */
export const stepped = (n: number, chosen: number, by: number) => Math.max(0, Math.min(n - 1, chosen + by));

/** The nearest one at least so long after the chosen one, or with a negative time before it; null where the list ends sooner. */
export function sooner(times: readonly number[], chosen: number, ms: number): number | null {
  const goal = times[chosen] + ms, k = ms > 0 ? times.findIndex((t) => t >= goal) : times.findLastIndex((t) => t <= goal);
  return k < 0 ? null : k;
}
