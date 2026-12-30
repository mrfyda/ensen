// BY THE CLOCK — where a train is, going by its timetable alone: it gains speed and loses it
// evenly, and holds one speed between. CP tells no live positions.

/** A call of a train: how far along its way, and when it comes and goes (ms). The first has no arrival and the last no departure. */
export interface TimedCall { m: number; arr: number | null; dep: number | null }

export interface Running {
  /** Along the way (m), and how fast (m/s). */
  m: number;
  vel: number;
  /** The call it stands at, or left last. */
  call: number;
  standing: boolean;
}

/** Usual for a train that gains speed or slows (m/s²). One in more of a hurry than that takes as much as its time asks for. */
const GENTLE = 0.45, TIGHT = 4.2;

export function runningAt(calls: readonly TimedCall[], ms: number): Running {
  const last = calls.length - 1, stand = (call: number): Running => ({ m: calls[call].m, vel: 0, call, standing: true });
  if (ms >= calls[last].arr!) return stand(last);
  let call = 0;
  while (call < last - 1 && ms >= calls[call + 1].arr!) call++;
  const { m, dep } = calls[call], next = calls[call + 1];
  if (ms <= dep!) return stand(call);
  const whole = (next.arr! - dep!) / 1000, far = next.m - m, t = (ms - dep!) / 1000;
  const gain = Math.max(GENTLE, (TIGHT * far) / whole ** 2), top = (gain * whole - Math.sqrt((gain * whole) ** 2 - 4 * gain * far)) / 2, gained = top / gain;
  const slow = whole - gained;
  const [done, vel] = t < gained ? [(gain * t ** 2) / 2, gain * t] : t > slow ? [far - (gain * (whole - t) ** 2) / 2, gain * (whole - t)] : [top * (t - gained / 2), top];
  return { m: m + done, vel, call, standing: false };
}
