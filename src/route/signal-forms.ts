// SIGNAL FORMS — what kind of signal stands where, and which of its lamps are lit: for the
// post beside the track (signal-posts.ts) and for the head on the screen (service-hud.ts).
//
// Portugal: RGS II, 17, 18 and 19, and Annex 1 for the Cascais line (docs/signalling.md).
// Japan: the ministry's interpretation of article 55 (docs/signalling-japan.md).

import { isCascais, standFor } from "../engine/interlocking.ts";

import type { Aspect } from "../engine/interlocking.ts";
import type { NetworkSignals } from "../../schemas/types.js";

type Signal = NetworkSignals["signals"][number];
type Block = NetworkSignals["systems"][number]["block"];
export type Lens = "green" | "yellow" | "red";

export interface Head {
  /** From the top; null for a place without one. */
  lenses: (Lens | null)[];
  /** A round board: a distant that only tells of its main signal. */
  round: boolean;
  /** Japan's, on a board without a white edge, which is square for a distant. */
  japan?: "main" | "distant";
}

/** A line's block signals and all others of automatic lines can show two yellows; a distant where the track between is not watched is a pure one. */
export function headOf(kind: Signal["kind"], block: Block, cascais: boolean, bay = false): Head {
  if (block === "special-automatic") return kind === "distant" ? { lenses: ["yellow", null, "yellow", "green"], round: false, japan: "distant" } : { lenses: bay ? ["yellow", "red"] : kind === "starting" ? ["green", "red"] : ["green", "yellow", "red"], round: false, japan: "main" };
  if (kind === "distant" && block !== "automatic-distants") return { lenses: ["green", "yellow"], round: true };
  return { lenses: block === "automatic" && !cascais ? ["yellow", "green", "red", "yellow"] : ["green", "red", "yellow"], round: false };
}

/** Half a period of a flashing lamp (ms). ASSUMED. */
const FLASH_MS = 500;

/** The lenses that are lit now, by their place from the top. On the Cascais line one orange flashes in place of two yellows, and so does the red that may be passed at sight. */
export function litOf({ lenses }: Head, aspect: Aspect, { cascais, passable }: { cascais: boolean; passable: boolean }, nowMs: number): number[] {
  const last = lenses.lastIndexOf("yellow"), on = !cascais || Math.floor(nowMs / FLASH_MS) % 2 === 0;
  if (aspect === "yellow") return [last];
  if (aspect === "yellow-green") return [0, lenses.indexOf("green")];
  if (aspect === "double-yellow") return cascais ? (on ? [last] : []) : [0, last];
  if (aspect === "red") return passable && !on ? [] : [lenses.indexOf("red")];
  return aspect === "green" ? [lenses.indexOf("green")] : [];
}

export interface Form {
  head: Head | null;
  /** Without a head: the red chevron of a simplified line's home signal, or the board and the box at the end of its stations. */
  board: "chevron" | "order" | null;
  /** Height of the bands on the post (m); 0 for a plain one. */
  bandM: number;
  /** A round lamp for shunting under the head. */
  shunts: boolean;
  /** The blue plate of a signal that can be passed at sight. */
  plate: "P" | "blue" | null;
}

/** Tells what stands at each signal; null where nothing does. */
export function formsOf(plan: NetworkSignals): (id: number) => Form | null {
  const { signals, sections, switches } = plan, known = new Map(sections.map((s) => [s.id, s])), points = new Set(switches);
  const main = Map.groupBy(signals.filter((g) => g.kind !== "distant"), (g) => g.section * g.facing), leads = new Map<number, number[]>();
  for (const { id, joints: [a, b] } of sections) for (const [j, i] of [[a, id], [b, -id]]) leads.set(j, [...leads.get(j) ?? [], i]);

  /** Whether the next main signal on the line is a home signal: RGS II 11.1.2 gives the one before it the bands of a distant, where what that shows depends on it. */
  function precedesHome(g: Signal): boolean {
    const along = (v: Signal) => v.at * v.facing;
    let i = g.section * g.facing, next = main.get(i)!.filter((v) => along(v) > along(g));
    for (let n = 0; !next.length && n < 40; n++) {
      const j = known.get(Math.abs(i))!.joints[i > 0 ? 1 : 0], on = points.has(j) ? [] : leads.get(j)!.filter((v) => v !== -i);
      if (on.length !== 1) return false;
      next = main.get(i = on[0]) ?? [];
    }
    return next.sort((a, b) => along(a) - along(b))[0]?.kind === "home";
  }

  return (id) => {
    const g = signals[id], { kind } = g, { block } = plan.systems[g.system], cascais = isCascais(plan, g), passable = standFor(plan, g) !== null;
    if (block === "simplified") return { head: null, board: kind === "home" ? "chevron" : "order", bandM: 0, shunts: false, plate: null };
    if (block === "special-automatic") return { head: headOf(kind, block, false, g.bay), board: null, bandM: 0, shunts: false, plate: null };
    if (block === "unsigned") return null;                                       // what stands there is another railway's, and not known yet
    if (block === "telephone" && kind === "starting") return null;               // the order to go is a person's: 90.4
    const bandM = cascais || kind === "starting" ? 0 : kind === "distant" ? 0.3 : !passable ? 0.75 : block === "automatic" && precedesHome(g) ? 0.3 : 0;
    return { head: headOf(kind, block, cascais), board: null, bandM, shunts: kind === "home" || kind === "starting", plate: !passable ? null : cascais ? "blue" : "P" };
  };
}
