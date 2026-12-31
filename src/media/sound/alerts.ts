// What the Service asks to be heard, and how often. The two tones of a limit are asked for on every
// tick for as long as it lasts: they keep a pace of their own.

import type { Shot } from "./scene.ts";

const SHOTS: Record<string, Shot> = { doors_open: "doorsOpen", doors_close: "doorsClose", limit_warn: "warn", limit_over: "over", limit_brake: "brake", eb: "emergency", device: "buzzer", ats: "ats" };
/** The least between two tones of a limit (ms). */
const PACE: Record<string, number> = { limit_warn: 1400, limit_over: 700 };

/** Tells what to play for what is asked for at a moment, or null for nothing. */
export function createAlerts(): (kind: string, nowMs: number) => Shot | null {
  let spokeMs = -Infinity;
  return (kind, nowMs) => {
    const every = PACE[kind];
    if (every) { if (nowMs - spokeMs < every) return null; spokeMs = nowMs; }
    return SHOTS[kind] ?? null;
  };
}
