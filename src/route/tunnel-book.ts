// TUNNEL BOOK — what a bore is lined with, and what its fronts are built of (network/tunnels.json).

import type { NetworkTunnels } from "../../schemas/types.js";
import type { TunnelLook } from "./tunnel-lining.ts";
import type { Bore } from "./tunnels.ts";

/** A road or a house across a cutting, and whatever nothing is known of. */
const COVER: TunnelLook = { walls: "concrete", vault: "concrete", front: "concrete" };
/** From a place in a tunnel to a bore of it, at most (m). */
const IN_IT_M = 45;

export class TunnelBook {
  private readonly tunnels: NetworkTunnels["tunnels"];
  constructor(data?: NetworkTunnels) { this.tunnels = data?.tunnels ?? []; }

  /** What the bore there looks like. Only through a hill is it assumed to be older than concrete. */
  at(kind: Bore["kind"], x: number, y: number): TunnelLook {
    let best: NetworkTunnels["tunnels"][number] | null = null, least = IN_IT_M;
    for (const t of this.tunnels) for (let i = 0; i < t.x.length; i++) {
      if (Math.abs(t.x[i] - x) > least || Math.abs(t.y[i] - y) > least) continue;
      const d = Math.hypot(t.x[i] - x, t.y[i] - y);
      if (d < least) { least = d; best = t; }
    }
    return best && (kind === "arch" || best.how !== "assumed") ? best : COVER;
  }
}
