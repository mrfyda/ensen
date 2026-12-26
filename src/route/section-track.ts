// SECTION TRACK — where a place on the network's track is in the world, for what moves
// over it or stands beside it: the traffic knows a section and the metres along it.
//
// Pieces come one by one, as they are asked for: until one is there its places are null.
//
// Pure: pieces arrive through `load`, and no browser API is used.

import { unpack } from "../content/packed.ts";

import type { Spot } from "../engine/traffic.ts";
import type { NetworkPiece, RailwayNetwork } from "../../schemas/types.js";

export interface At { x: number; y: number; z: number }

interface Rails { x: number[]; y: number[]; z: number[]; s: number[]; box: number[]; tunnels: number[][] }
type Index = Pick<RailwayNetwork, "pieces">;

/** Daylight falls to a third in this far, as in tunnels.ts. */
const DAYLIGHT_M = 8;

export class SectionTrack {
  /** The network's pieces in the order of their sections, which the file does not have. */
  private readonly order: Index["pieces"];
  private readonly load: (id: string) => Promise<NetworkPiece>;
  private readonly pieces = new Map<string, Map<number, Rails> | null>();

  constructor(index: Index, load: (id: string) => Promise<NetworkPiece>) {
    this.order = index.pieces.filter((p) => p.sections).sort((a, b) => a.first - b.first);
    this.load = load;
  }

  private ask(id: string): Map<number, Rails> | null {
    const known = this.pieces.get(id);
    if (known !== undefined) return known;
    this.pieces.set(id, null);
    // A piece that will not come leaves its places unknown: what is drawn there is only not drawn.
    void this.load(id).then((piece) => this.pieces.set(id, new Map((piece.sections ?? []).map((raw) => [raw.id, open(raw)]))), () => {});
    return null;
  }

  private rails(section: number): Rails | null {
    const { order } = this;
    let lo = 0, hi = order.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (order[mid].first <= section) lo = mid; else hi = mid - 1; }
    return this.ask(order[lo].id)?.get(section) ?? null;
  }

  /** Metres on the network's grid, and the height of the rail. Off either end it runs straight on. */
  at({ section, at }: Pick<Spot, "section" | "at">): At | null {
    const r = this.rails(section);
    if (!r) return null;
    const { x, y, z, s } = r;
    let lo = 0, hi = s.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid] <= at) lo = mid; else hi = mid - 1; }
    const f = (at - s[lo]) / (s[lo + 1] - s[lo]);
    return { x: x[lo] + f * (x[lo + 1] - x[lo]), y: y[lo] + f * (y[lo + 1] - y[lo]), z: z[lo] + f * (z[lo + 1] - z[lo]) };
  }

  /** How much of the daylight is shut out there: 0 in the open, 1 deep in a tunnel. */
  dark({ section, at }: Pick<Spot, "section" | "at">): number {
    const r = this.rails(section), bore = r?.tunnels.find(([a, b]) => at > a && at < b);
    if (!r || !bore) return 0;
    // One that reaches the end of its section goes on in the next.
    const [a, b] = bore, light = (a > 1 ? Math.exp((a - at) / DAYLIGHT_M) : 0) + (b < r.s.at(-1)! - 1 ? Math.exp((at - b) / DAYLIGHT_M) : 0);
    return Math.max(0, 1 - light);
  }

  /** Metres from a place to the middle of the nearest track that is loaded, looked for within `reach`. */
  clearance(px: number, py: number, reach: number): number {
    let least = reach;
    for (const piece of this.pieces.values()) for (const { x, y, box } of piece?.values() ?? []) {
      if (px < box[0] - reach || px > box[2] + reach || py < box[1] - reach || py > box[3] + reach) continue;
      for (let i = 0; i + 1 < x.length; i++) {
        const dx = x[i + 1] - x[i], dy = y[i + 1] - y[i], f = Math.max(0, Math.min(1, ((px - x[i]) * dx + (py - y[i]) * dy) / (dx * dx + dy * dy || 1)));
        least = Math.min(least, Math.hypot(px - x[i] - f * dx, py - y[i] - f * dy));
      }
    }
    return least;
  }
}

function open(raw: NonNullable<NetworkPiece["sections"]>[number]): Rails {
  const x = unpack(raw.x), y = unpack(raw.y), s = [0];
  for (let i = 1; i < x.length; i++) s.push(s[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
  return { x, y, z: unpack(raw.z), s, box: [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], tunnels: raw.tunnels ?? [] };
}
