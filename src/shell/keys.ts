// KEYS — what each key does on each screen of the menu, and how the screen says so.

import type { ScreenName } from "./addresses.ts";

export type Deed =
  /** To the next of what is chosen among, or the one before. */
  | "next" | "before"
  /** An hour on, or back. */
  | "later" | "earlier"
  /** Goes to what is chosen; into the cab of what is chosen; back to where one came from. */
  | "open" | "drive" | "leave"
  /** Begins to type a name. */
  | "type"
  /** The next view of the train; nearer to it or further off. */
  | "view" | "nearer" | "further"
  | "music" | "about";

const KEYS: Record<ScreenName, Record<string, Deed>> = {
  home: { ArrowDown: "next", ArrowRight: "next", ArrowUp: "before", ArrowLeft: "before", Enter: "open", " ": "drive", m: "music", i: "about" },
  drive: { ArrowDown: "next", ArrowUp: "before", ArrowRight: "later", ArrowLeft: "earlier", Enter: "drive", Escape: "leave" },
  watch: {
    ArrowDown: "next", ArrowUp: "before", ArrowRight: "later", ArrowLeft: "earlier", Enter: "open", Escape: "leave", m: "music",
    c: "view", d: "drive", "+": "nearer", "=": "nearer", "-": "further",
  },
  depot: { Escape: "leave", m: "music" },
  "cab-rides": { ArrowDown: "next", ArrowRight: "next", ArrowUp: "before", ArrowLeft: "before", Enter: "open", Escape: "leave", m: "music" },
};
const TYPED: ScreenName[] = ["drive"];

export const SAID: Record<ScreenName, string> = {
  home: "", drive: "↑ ↓ train   ← → an hour   type a station   enter drive   esc back", watch: "↑ ↓ country   enter go there   esc back", depot: "esc back", "cab-rides": "↑ ↓ ride   enter go there   esc back",
};
/** The same further in, where one is among the trains of a country, follows one of them, goes along beside it, or is at the line of a film. */
export const SAID_IN = {
  country: "↑ ↓ train   ← → an hour   enter follow it   esc back",
  train: "↑ ↓ train   + − nearer   enter go along beside it   D drive it   esc back",
  beside: "C the next view   D drive it   esc back",
  ride: "↑ ↓ ride   enter drive   esc back",
  noFilm: "↑ ↓ ride   esc back",
};

/** `key` as KeyboardEvent.key has it. */
export function deedOf(screen: ScreenName, key: string): Deed | null {
  return KEYS[screen][key.length === 1 ? key.toLowerCase() : key] ?? (TYPED.includes(screen) && /^\p{L}$/u.test(key) ? "type" : null);
}
