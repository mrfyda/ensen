// What a drive's track sounds like, in the metres the engine drives it in: off the network, or as
// a Route's author has it.
//
// ASSUMED: every rail is welded. No source used here says where one is not.

import type { RouteConfig } from "../../../schemas/types.js";
import type { Heard } from "../../content/timetabled-service.ts";
import type { Room, SoundWorld } from "./scene.ts";

/** A shorter tunnel is a bridge over the line, and a shorter bridge a culvert under it (m). */
const TUNNEL_M = 20, BRIDGE_M = 12;
const long = (least: number) => ({ fromM, toM }: Pick<Room, "fromM" | "toM">) => toM - fromM > least;

export function networkWorld({ switches, diamonds, bells, tunnels, bridges, platforms }: Heard): SoundWorld {
  const rooms = (of: Pick<Room, "fromM" | "toM">[], kind: Room["kind"]) => of.map(({ fromM, toM }): Room => ({ fromM, toM, kind }));
  return { switches, diamonds, bells, joints: [], rooms: [...rooms(platforms, "station"), ...rooms(tunnels.filter(long(TUNNEL_M)), "tunnel"), ...rooms(bridges.filter(long(BRIDGE_M)), "bridge")] };
}

/**
 * A filmed Route's, by the seconds its author gave. Where its place on the network is known, `heard` has what
 * lies there, in the engine's metres: then the author's switches stand down but for their squeals.
 */
export function filmedWorld({ ambience = [], triggers = [] }: NonNullable<RouteConfig["environment"]>, posAt: (t: number) => number, totalM: number, heard: Heard | null): SoundWorld {
  const beds = ambience.map((z, i): Room => ({ fromM: posAt(z.t), toM: ambience[i + 1] ? posAt(ambience[i + 1].t) : totalM, kind: z.bed }));
  const authored = triggers.filter((t) => t.kind === "switch").map((t) => ({ atM: posAt(t.t), facing: true, squeal: !!t.squeal }));
  const bells = triggers.filter((t) => t.kind === "crossing_bell").map((t) => posAt(t.t));
  if (!heard) return { switches: authored, diamonds: [], bells, joints: [], rooms: beds };
  const known = networkWorld(heard);
  for (const { atM } of authored.filter((s) => s.squeal)) {
    const near = known.switches.reduce((a, b) => (Math.abs(b.atM - atM) < Math.abs(a.atM - atM) ? b : a), known.switches[0]);
    if (near) near.squeal = true;
  }
  return { ...known, bells: [...bells, ...known.bells], rooms: [...beds, ...known.rooms] };
}
