// WAY IN — what stands over a drive until it is there: which train it is, how far the
// loading has come and how long it still takes. Whoever opens the drive begins it: the
// drive's own page, or before that the menu, which has more to show behind it.

import { hear, startsAs } from "./start-steps.ts";
import { Waiting } from "./waiting.ts";

/** What is said of the drive to come: "10:20 Azambuja", and under it which train that is. */
export interface Coming { title: string; under: string }
interface WayInOpts {
  coming?: Coming;
  /** It leads to a film, which takes another time than a world that has to be built. */
  film?: boolean;
  /** Where Escape leads to as long as it lasts. */
  back?: string;
  /** Told at the beginning, and at each step of the loading, how much of the wait is thought to be left (ms). */
  goes?(leftMs: number): void;
  /** The drive is there to be seen. */
  arrived?(): void;
}

const WORLD = { kept: "ensen-start-ms", usualMs: 4500 }, FILM = { kept: "ensen-film-ms", usualMs: 2000 }, FADES_MS = 750;

let box: HTMLElement | null = null, o: WayInOpts = {}, waiting: Waiting;
const part = <T extends HTMLElement>(of: string) => box!.querySelector<T>(of)!;

/** Puts it there, unless it is there already. */
export function begin(opts: WayInOpts = {}): void {
  if (box) return;
  o = opts;
  box = Object.assign(document.createElement("div"), { id: "way-in", className: o.arrived ? "" : "alone", innerHTML: '<div><h1></h1><p class="under"></p></div>' });
  waiting = new Waiting(o.film ? FILM : WORLD);
  box.firstElementChild!.append(waiting.root);
  document.body.append(box);
  if (o.coming) tell(o.coming);
  addEventListener("keydown", leave);
  if (o.film) startsAs("film");
  hear(({ share, said }) => { waiting.tell(share, said); o.goes?.(waiting.leftMs); });
}

export function tell({ title, under }: Coming, back = o.back): void {
  o.back = back;
  if (!box) return;
  part("h1").textContent = title;
  part(".under").textContent = under;
}

/** The drive can be seen. */
export function arrive(): void {
  if (!box) return;
  waiting.arrive();
  o.arrived?.();
  end().classList.add("gone");
}

/** There is nothing to arrive at: whoever says why has the page. */
function giveUp(): void {
  if (!box) return;
  o.arrived?.();
  end().remove();
}

/** Says why there is nothing to drive, and the way back. */
export function refuse(status: HTMLElement, title: string, why: string, back: string): void {
  giveUp();
  const words = document.createElement("div"), again = Object.assign(document.createElement("a"), { href: location.href, textContent: "Try once more" }), home = Object.assign(document.createElement("a"), { href: back, textContent: "Back to the menu", id: "way-back" });
  status.classList.add("not-yet");
  status.style.display = "";
  const p = document.createElement("p");
  p.append(home, " (esc)   ", again);
  words.append(Object.assign(document.createElement("h1"), { textContent: title }), Object.assign(document.createElement("p"), { textContent: why }), p);
  status.replaceChildren(words);
  addEventListener("keydown", (e) => { if (e.key === "Escape") home.click(); });
  home.focus();
}

function end(): HTMLElement {
  const it = box!;
  box = null;
  hear(null);
  waiting.end();
  removeEventListener("keydown", leave);
  setTimeout(() => it.remove(), FADES_MS);
  return it;
}

function leave(e: KeyboardEvent) { if (e.key === "Escape") location.href = o.back ?? "index.html"; }
