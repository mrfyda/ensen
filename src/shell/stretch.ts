// STRETCH — a part of a train's way, from one of its calls to a later one: the list that it
// is chosen from, in the menu and over a drive that is paused, and what is said of it.

import { clockAt, wayOf } from "./board.ts";
import { attr, press } from "./dom.ts";
import { List } from "./list.ts";
import { made } from "./screen.ts";

import type { Call, Clocks } from "../content/timetable.ts";
import type { Deed } from "./keys.ts";

/** A call as it is booked: what clocks read then, the same in seconds, and how far along the way it is (m). Null where there is no arrival or no departure. */
export interface Booked { name: string; arr: string | null; dep: string | null; arrS: number | null; depS: number | null; m: number }

export const bookedOf = (calls: Pick<Call, "station" | "arr" | "dep" | "m">[], clocks: Clocks): Booked[] => calls.map(({ station, arr, dep, m }) => {
  const clock = (at: Date | null) => at && clockAt(clocks, at), seconds = (at: Date | null) => at && at.getTime() / 1000;
  return { name: station.name, m, arr: clock(arr), dep: clock(dep), arrS: seconds(arr), depS: seconds(dep) };
});

/** How long it takes from one call to another, how far that is and how often it stops between. */
export const wayBetween = (calls: readonly Booked[], at: number, to: number) => wayOf(calls[to].arrS! - calls[at].depS!, calls[to].m - calls[at].m, to - at - 1);

/** A choice has to stand for so long before the map goes there (ms). */
export const MAP_MS = 90;

/** Where one gets on, or off. */
export type End = "on" | "off";
/** The calls one can get on at, or off at, as long as the other end stays where it is: the first of them, and the one after the last. */
export const openTo = (end: End, { at, to }: { at: number; to: number }, n: number): [number, number] => (end === "on" ? [0, to] : [at + 1, n]);

/** The stretch that an address names by its two ends, if the train can be driven so. */
export function stretchNamed(names: readonly string[], from?: string, to?: string): { at: number; to: number } | null {
  const at = from ? names.indexOf(from) : 0, last = to ? names.indexOf(to) : names.length - 1;
  return at >= 0 && last > at ? { at, to: last } : null;
}

/** A drive that is gone on with from another of its calls, by the names an address has: as far as before, or from there on to the last one. */
export const endFrom = (call: number, end: number, last: number) => (call < end ? end : last);
export function goneOnFrom(calls: readonly Booked[], call: number, end: number): { from: string | null; to: string | null } {
  const last = calls.length - 1, to = endFrom(call, end, last);
  return { from: call ? calls[call].name : null, to: to < last ? calls[to].name : null };
}

interface Opts {
  calls: readonly Booked[];
  at: number;
  to: number;
  /** What of it can be chosen, the first of them first. */
  ends: readonly End[];
  changed(): void;
  open(): void;
}

export class Stretch {
  at: number;
  to: number;
  /** What goes into the column. */
  readonly parts: HTMLElement[];
  private readonly list: List;
  private readonly views: HTMLElement | null;
  private end: End;
  private readonly o: Opts;

  constructor(o: Opts) {
    this.o = o;
    [this.at, this.to, this.end] = [o.at, o.to, o.ends[0]];
    this.list = new List(o.ends.length > 1 ? "Stations" : o.ends[0] === "on" ? "Where to go on from" : "Where to get off", () => this.chosen(), o.open, "list trains");
    this.views = o.ends.length > 1 ? made(`<div class="views">${o.ends.map((end) => `<button>Get ${end}</button>`).join("")}</div>`) : null;
    [...this.views?.children ?? []].forEach((b, i) => { (b as HTMLElement).onclick = () => { this.turn(o.ends[i]); this.list.root.focus({ preventScroll: true }); }; });
    this.parts = [...(this.views ? [this.views] : []), this.list.root];
    this.turn(this.end);
  }

  does(deed: Deed): void {
    if (deed === "next") this.list.step(1);
    if (deed === "before") this.list.step(-1);
    if (deed === "earlier") this.turn(this.o.ends[0]);
    if (deed === "later") this.turn(this.o.ends.at(-1)!);
    if (deed === "open" || deed === "drive") this.o.open();
  }
  /** Chooses a call by its name; false if that cannot be this end. */
  pick(name: string): boolean {
    const [first, after] = this.open(), i = this.o.calls.findIndex((c, k) => k >= first && k < after && c.name === name);
    if (i >= 0) this.list.choose(i - first);
    return i >= 0;
  }

  private open() { return openTo(this.end, this, this.o.calls.length); }
  private turn(end: End) {
    this.end = end;
    const [first, after] = this.open();
    this.list.fill(this.o.calls.slice(first, after).map(({ name, arr, dep }) => ({ row: `<time>${(end === "on" ? dep : arr) ?? ""}</time> ${attr(name)}` })), (end === "on" ? this.at : this.to) - first);
    [...this.views?.children ?? []].forEach((b, i) => press(b as HTMLElement, this.o.ends[i] === end));
  }
  private chosen() {
    const i = this.open()[0] + this.list.on;
    if (this.end === "on") this.at = i; else this.to = i;
    this.o.changed();
  }
}
