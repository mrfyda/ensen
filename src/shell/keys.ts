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
  /** The next view of it. */
  | "view"
  | "music" | "about" | "settings"
  /** Hides the display while driving, and brings it back. */
  | "display";

/** Where keys do something: a screen, the settings over it, or the line of stops over a drive that is paused. */
export type Place = ScreenName | "settings" | "go-on";

const KEYS: Record<Place, Record<string, Deed>> = {
  home: { ArrowDown: "next", ArrowRight: "next", ArrowUp: "before", ArrowLeft: "before", Enter: "open", " ": "drive", m: "music", s: "settings", i: "about" },
  drive: { ArrowDown: "next", ArrowUp: "before", ArrowRight: "later", ArrowLeft: "earlier", Enter: "drive", Escape: "leave" },
  watch: {
    ArrowDown: "next", ArrowUp: "before", ArrowRight: "later", ArrowLeft: "earlier", Enter: "open", Escape: "leave", m: "music", s: "settings",
    "+": "nearer", "=": "nearer", "-": "further", c: "view", d: "drive",
  },
  depot: {
    ArrowDown: "next", ArrowUp: "before", ArrowRight: "later", ArrowLeft: "earlier", Enter: "open", Escape: "leave", m: "music", s: "settings",
    "+": "nearer", "=": "nearer", "-": "further", c: "inside", n: "light", d: "drive",
  },
  "cab-rides": { ArrowDown: "next", ArrowRight: "next", ArrowUp: "before", ArrowLeft: "before", Enter: "open", Escape: "leave", m: "music", s: "settings" },
  settings: { ArrowDown: "next", ArrowUp: "before", ArrowRight: "later", ArrowLeft: "earlier", Enter: "open", " ": "open", Escape: "leave", s: "leave", m: "music", v: "display" },
  "go-on": { ArrowRight: "next", ArrowLeft: "before", Enter: "open", " ": "open", Escape: "leave", m: "music" },
};
const TYPED: Place[] = ["drive"];

export const SAID: Record<Place, string> = {
  home: "", drive: "↑ ↓ train   ← → an hour   type a station   enter drive   esc back", watch: "↑ ↓ country   enter go there   esc back",
  depot: "↑ ↓ train   ← → railway   enter walk round it   esc back", "cab-rides": "↑ ↓ ride   enter go there   esc back",
  settings: "↑ ↓ setting   ← → change   esc back", "go-on": "← → stop   enter go on from there   esc back",
};
/** The same further in: among the trains of a country, with one of them on the map or beside it, at the line of a film, and at a train of the Depot. */
export const SAID_IN = {
  country: "↑ ↓ train   ← → an hour   enter follow it   esc back",
  train: "↑ ↓ train   + − nearer   enter go along beside it   D drive it   esc back",
  beside: "C the next view   D drive it   esc back",
  ride: "↑ ↓ ride   enter drive   esc back",
  noFilm: "↑ ↓ ride   esc back",
  walk: "← → round it   ↑ ↓ higher   + − nearer   C cab   N night   D drive it   esc back",
};

/** `key` as KeyboardEvent.key has it. */
export function deedOf(screen: Place, key: string): Deed | null {
  return KEYS[screen][key.length === 1 ? key.toLowerCase() : key] ?? (TYPED.includes(screen) && /^\p{L}$/u.test(key) ? "type" : null);
}
