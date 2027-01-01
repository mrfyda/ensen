// What every screen of the menu has, and what it finds there.

import type { ScreenName } from "./addresses.ts";
import type { Behind } from "./behind.ts";
import type { EarthMap } from "./map.ts";
import type { Deed } from "./keys.ts";
import type { Railway, Train } from "./railway.ts";
import type { Way } from "./to-the-cab.ts";

export interface Menu {
  /** Portugal's, where the first screen and the Depot are. Null until the timetable is read, and where there is none. */
  rail: Railway | null;
  /** Why there is none. */
  none: string | null;
  behind: Behind;
  /** Null until it is made. */
  map: EarthMap | null;
  go(screen: ScreenName, ...parts: (string | number)[]): void;
  /** The same screen by another address, which is where a drive comes back to. */
  stay(screen: ScreenName, ...parts: (string | number)[]): void;
  /** Into the cab of a train, at one of its calls. `back`: the address in the menu to come back to, if it is not the one in Drive. `to`: the call one gets off at, if not the last. */
  drive(train: Train, at: number, back?: string, to?: number): void;
  /** Into the cab of a filmed ride. */
  ride(way: Omit<Way, "goes" | "arrived">): void;
  /** The screen that is on has something else behind it now; or the address is another, and is to be shown. */
  changed(): void;
  again(): void;
  /** The clock of the screen that is on has been set. */
  tick(): void;
}

export interface Screen {
  root: HTMLElement;
  /** Whether the map is behind it, and not the train. */
  mapped: boolean;
  /** What its keys do, where it is not what they do there else (keys.ts). */
  keys?: string;
  /** What stands at the top right: where one is, beside the hour there. */
  where: string;
  /** Where Escape leads, if not to the first screen. */
  up?: [ScreenName, ...string[]];
  /** The moment it shows (ms), if not this one; and by whose clocks, if not Portugal's. */
  moment?(): number;
  rail?: Railway;
  /** Does what a key means here (keys.ts). */
  does(deed: Deed, key: string): void;
  /** The map or the train behind has come, or this screen is shown to one that is there. */
  behindReady?(): void;
  /** Twice a second. */
  tick?(now: Date): void;
  leave?(): void;
}

export function made(markup: string): HTMLElement {
  const t = document.createElement("template");
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as HTMLElement;
}
