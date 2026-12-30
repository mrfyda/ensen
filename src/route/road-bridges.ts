// ROAD BRIDGES — roads and footpaths over the railway and beside it: what they are built of, the
// banks by which a road climbs to one, and the stairs up to a footbridge.
//
// Where they are, how wide and how high is the scenery's (tools/scenery_things.py), which lifts a deck clear of the
// trains below it. ASSUMED: of what kind each is, by its road and its length, and every bank and stair: the survey
// is too coarse to show the first and the map has few of the others.
//
// For a worker: geometry only.

import { BridgeBody } from "./bridge-body.ts";
import { columnsAt, raise, spansOf, supportsOf } from "./bridges.ts";

import type { Below, BridgeKind, BridgePlan, Masses } from "./bridges.ts";
import type { Place, Vec } from "./ribbon.ts";

/** A line on the map with the height of its road at each point (m above the sea), and how wide that is. */
export interface RoadLine { x: number[]; y: number[]; z: number[]; wideM: number; road: "main" | "street" | "foot"; /** Whether it goes on from another bridge, and into another. */ after?: boolean; before?: boolean }

/** A bank that a road climbs to a bridge on, by its middle line. */
export interface Ramp { x: number[]; y: number[]; z: number[]; halfM: number; box: [number, number, number, number] }

/** How steeply a road climbs, and the sides of its bank fall; what lies level beside it (m); and a deck this little over the ground needs none (m). */
const CLIMB = 0.06, SIDE = 1 / 1.6, VERGE_M = 1, LEAST_M = 0.4;
const STEP_M = 6;

/**
 * The way up to the end of a bridge: `on` is the road that goes on from there, its first point at the end, or if the map
 * has none, straight on. Null where the ground is as high as the deck.
 */
export function rampTo(top: number, on: [number, number][], halfM: number, ground: (x: number, y: number) => number): Ramp | null {
  if (top - ground(...on[0]) < LEAST_M) return null;
  const x: number[] = [], y: number[] = [], z: number[] = [];
  let run = 0;
  for (let i = 0; i + 1 < on.length; i++) {
    const [[ax, ay], [bx, by]] = [on[i], on[i + 1]], l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(l / STEP_M));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const f = k / n, px = ax + f * (bx - ax), py = ay + f * (by - ay), h = top - CLIMB * (run + f * l);
      x.push(px); y.push(py); z.push(h);
      if (k + i && h <= ground(px, py)) return finished(x, y, z, halfM);
    }
    run += l;
  }
  return x.length > 1 ? finished(x, y, z, halfM) : null;
}
function finished(x: number[], y: number[], z: number[], halfM: number): Ramp {
  const reach = halfM + VERGE_M + Math.max(...z.map((v) => v - Math.min(...z)), 8) / SIDE;
  return { x, y, z, halfM, box: [Math.min(...x) - reach, Math.min(...y) - reach, Math.max(...x) + reach, Math.max(...y) + reach] };
}

/** How high a bank stands at a place: as high as its road on it, and falling away from its sides. Under the bridge there is none: the wall at its end holds it. */
export function bankAt({ x, y, z, halfM, box }: Ramp, px: number, py: number): number {
  if (px < box[0] || py < box[1] || px > box[2] || py > box[3]) return -Infinity;
  let most = -Infinity;
  if ((px - x[0]) * (x[1] - x[0]) + (py - y[0]) * (y[1] - y[0]) < 0) return most;
  for (let i = 0; i + 1 < x.length; i++) {
    const dx = x[i + 1] - x[i], dy = y[i + 1] - y[i], f = Math.max(0, Math.min(1, ((px - x[i]) * dx + (py - y[i]) * dy) / (dx * dx + dy * dy || 1)));
    most = Math.max(most, z[i] + f * (z[i + 1] - z[i]) - Math.max(0, Math.hypot(x[i] + f * dx - px, y[i] + f * dy - py) - halfM - VERGE_M) * SIDE);
  }
  return most;
}

/** What a road bridge is likely to be. */
function kindOf(road: RoadLine["road"], lengthM: number, stony: boolean, highM: number): BridgeKind {
  // A footway that long and that high goes along an aqueduct, like that of Lisbon over the Alcântara valley.
  if (road === "foot") return lengthM > 250 && highM > 25 ? "arches" : "girder";
  if (road === "street" && stony && lengthM > 7 && lengthM < 17) return "arches";
  return lengthM < 15 ? "slab" : road === "main" && lengthM > 240 ? "box" : "beams";
}

/** From a road to the crown of the arch under it (m). */
const CROWN_M = 1.2;
/** Whether trains pass under the opening of a single arch from one end of a bridge to the other, and not where it comes down. */
function archClears(body: BridgeBody, { ground, free, noTrain = free }: Below): boolean {
  const half = body.lengthM / 2 - 0.5, crown = body.topAt(half) - CROWN_M, { x, y } = body.placeAt(half, 0), rise = Math.max(0.6, Math.min(half, (crown - ground(x, y)) * 0.8));
  for (let u = 0; u <= body.lengthM; u += 0.5) for (const side of [0, 0.5, 1]) {
    const f = (u - body.lengthM / 2) / half, from = Math.abs(f) < 1 ? crown - rise + rise * Math.sqrt(1 - f * f) : -Infinity, off = body.leftAt(u) + side * (body.rightAt(u) - body.leftAt(u)), at = body.placeAt(u, off);
    if (!noTrain(at.x, at.y, Math.max(from, ground(at.x, at.y) - 1), body.topAt(u))) return false;
  }
  return true;
}

/** `stony`: whether old bridges there are of cut stone. */
export function planOf({ x, y, z, wideM, road, after, before }: RoadLine, below: Below, stony: boolean): BridgePlan {
  const points = x.flatMap((v, i) => [v, y[i]]), body = new BridgeBody(points, [{ points, z }], 1, wideM / 2), highest = Math.max(...z.map((v, i) => v - below.ground(x[i], y[i]))), likely = kindOf(road, body.lengthM, stony, highest), kind = likely === "arches" && road !== "foot" && !archClears(body, below) ? "slab" : likely;
  const frames = new Map<number, number[]>();
  const supports = supportsOf(body, kind, highest, below, undefined, frames);
  // Where another bridge goes on, what holds this end stands over the track as well.
  for (const u of [...(after ? [0] : []), ...(before ? [body.lengthM] : [])]) { const columns = columnsAt(body, u, below); if (columns) frames.set(u, columns); }
  return { body, kind, road, after, before, frames, seed: Math.abs(Math.round(x[0] + y[0])) % 97, supports };
}

/** Builds the spans whose middle is `own`, but for any that is not `open`. */
export function build(plan: BridgePlan, own: (x: number, y: number) => boolean, below: Below, into: Masses, centre: Place, open: (from: number, to: number) => boolean = () => true): void {
  for (const span of spansOf(plan)) { const { x, y } = plan.body.placeAt((span.from + span.to) / 2, 0); if (own(x, y) && open(span.from, span.to)) raise(plan, span, below, into, centre); }
  if (plan.road !== "foot" || plan.kind === "arches") return;
  for (const end of [0, 1]) { const { x, y } = plan.body.placeAt(end * plan.body.lengthM, 0); if (own(x, y)) stairs(plan.body, end, below, into, centre); }
}

const RISER_M = 0.17, TREAD_M = 0.3, LANDING_M = 1.6;
/** A flight from the end of a footbridge to the ground: straight on, or to a side where a train would be in its way. */
function stairs(body: BridgeBody, end: number, below: Below, { concrete, steel }: Masses, centre: Place): void {
  const u = end * body.lengthM, top = body.topAt(u), at = body.placeAt(u, 0), on = body.placeAt(u + (end ? 1 : -1), 0), ahead: [number, number] = [on.x - at.x, on.y - at.y], half = (body.rightAt(u) - body.leftAt(u)) / 2;
  const landing = { x: at.x + ahead[0] * (LANDING_M / 2 + 0.2), y: at.y + ahead[1] * (LANDING_M / 2 + 0.2) }, tall = top - below.ground(landing.x, landing.y);
  if (tall < 0.8) return;
  const n = Math.ceil(tall / RISER_M), long = n * TREAD_M, ways: [number, number][] = [ahead, [ahead[1], -ahead[0]], [-ahead[1], ahead[0]]];
  const clear = (free: Below["free"]) => ([dx, dy]: [number, number]) => { for (let d = 0; d <= long; d += 1.5) for (const s of [-half, half]) { const px = landing.x + dx * d - dy * s, py = landing.y + dy * d + dx * s; if (!free(px, py, below.ground(px, py), top + 1)) return false; } return true; };
  const found = ways.find(clear(below.free)) ?? ways.find(clear(below.noTrain ?? below.free));
  if (!found) return;
  const [dx, dy] = found, start = dx === ahead[0] && dy === ahead[1] ? LANDING_M / 2 : half;
  const v = (d: number, side: number, z: number, from = landing): Vec => [from.x + dx * d - dy * side - centre.x, z - centre.z, -(from.y + dy * d + dx * side - centre.y)];
  const slab = (d0: number, d1: number, z: number, thick: number) => { const ring = (h: number): Vec[] => [v(d0, -half, h), v(d1, -half, h), v(d1, half, h), v(d0, half, h)]; concrete.prism(ring(z - thick), ring(z), [0.8, 0.95], 1.05); };
  slab(-start, start, top, 0.22);
  const foot = below.ground(landing.x + dx * long, landing.y + dy * long), steps = Math.max(1, Math.ceil((top - foot) / RISER_M));
  for (let i = 1; i <= steps; i++) slab(start + (i - 1) * TREAD_M, start + i * TREAD_M + 0.03, top - i * RISER_M, 0.3);
  const ring = (m: number, z: number): Vec[] => [v(-m, -m * 1.6, z), v(m, -m * 1.6, z), v(m, m * 1.6, z), v(-m, m * 1.6, z)];
  concrete.prism(ring(0.25, below.ground(landing.x, landing.y) - 1), ring(0.25, top - 0.2), [0.7, 0.95]);
  const tint = [0.36, 0.37, 0.37, 0.7] as const, far = start + steps * TREAD_M, low = top - steps * RISER_M;
  for (const side of [-half, half]) for (const h of [0.5, 1]) { steel.bar(v(start, side, top + h), v(far, side, low + h), 0.024, tint, 4); }
  for (const side of [-half, half]) for (let i = 0; i <= steps; i += 5) steel.bar(v(start + i * TREAD_M, side, top - i * RISER_M), v(start + i * TREAD_M, side, top - i * RISER_M + 1), 0.022, tint, 4);
}
