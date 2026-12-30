// KEYS — what each key does on each screen of the menu, and how the screen says so.

import type { ScreenName } from "./addresses.ts";

export type Deed =
  /** To the next of what is chosen among, or the one before. */
  | "next" | "before"
  /** An hour on, or back; or to the right and the left. */
  | "later" | "earlier"
  /** Goes to what is chosen; into the cab of what is chosen; back to where one came from. */
  | "open" | "drive" | "leave"
  /** Nearer to a train or further off, into its cab and out, and into the night and back. */
  | "nearer" | "further" | "inside" | "light"
  /** Begins to type a name. */
  | "type"
  | "music" | "about";

const KEYS: Record<ScreenName, Record<string, Deed>> = {
  home: { ArrowDown: "next", ArrowRight: "next", ArrowUp: "before", ArrowLeft: "before", Enter: "open", " ": "drive", m: "music", i: "about" },
  drive: { ArrowDown: "next", ArrowUp: "before", ArrowRight: "later", ArrowLeft: "earlier", Enter: "drive", Escape: "leave" },
  watch: { Escape: "leave", m: "music" },
  depot: {
    ArrowDown: "next", ArrowUp: "before", ArrowRight: "later", ArrowLeft: "earlier", Enter: "open", Escape: "leave", m: "music",
    "+": "nearer", "=": "nearer", "-": "further", c: "inside", n: "light", d: "drive",
  },
  "cab-rides": { Escape: "leave", m: "music" },
};
const TYPED: ScreenName[] = ["drive"];

export const SAID: Record<ScreenName, string> = {
  home: "", drive: "↑ ↓ train   ← → an hour   type a station   enter drive   esc back", watch: "esc back", depot: "↑ ↓ train   ← → railway   enter walk round it   esc back", "cab-rides": "esc back",
};

/** `key` as KeyboardEvent.key has it. */
export function deedOf(screen: ScreenName, key: string): Deed | null {
  return KEYS[screen][key.length === 1 ? key.toLowerCase() : key] ?? (TYPED.includes(screen) && /^\p{L}$/u.test(key) ? "type" : null);
}
