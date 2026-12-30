// WAY IN — what stands over a drive until it is there: which train it is, how far the
// loading has come and how long it still takes. Whoever opens the drive begins it: the
// drive's own page, or before that the menu, which has more to show behind it.

import { glideAt, keyframes, leftOf } from "./glide.ts";
import { hear } from "./start-steps.ts";

import type { Glide } from "./glide.ts";

/** What is said of the drive to come: "10:20 Azambuja", and under it which train that is. */
export interface Coming { title: string; under: string }
interface WayInOpts {
  coming?: Coming;
  /** It leads to a film, which takes another time than a world that has to be built. */
  film?: boolean;
  /** Where Escape leads to as long as it lasts. */
  back?: string;
  /** Told of every change in how the wait goes on. */
  glides?(glide: Glide): void;
  /** The drive is there to be seen. */
  arrived?(): void;
}

/** What the last start took in this browser, for the first guess at this one; before that, about what it takes on a computer of today (ms). */
const KEPT = "ensen-start-ms", USUAL_MS = 4500, KEPT_FILM = "ensen-film-ms", USUAL_FILM_MS = 2000;
/** The parts of a wait that nothing is told of are taken for this much at most. */
const COUNTDOWN_MS = 200, ENDS_MS = 160, FADES_MS = 750;

let box: HTMLElement | null = null, o: WayInOpts = {}, began = 0, aimed = 0, glide: Glide = { from: 0, left: USUAL_MS }, move: Animation | null = null, count = 0;
const part = <T extends HTMLElement>(of: string) => box!.querySelector<T>(of)!;
const kept = () => (o.film ? KEPT_FILM : KEPT), lastMs = () => Number(localStorage.getItem(kept())) || (o.film ? USUAL_FILM_MS : USUAL_MS);

/** Puts it there, unless it is there already. */
export function begin(opts: WayInOpts = {}): void {
  if (box) return;
  o = opts;
  began = performance.now();
  box = Object.assign(document.createElement("div"), { id: "way-in", className: o.arrived ? "" : "alone", innerHTML: '<div><h1></h1><p class="under"></p><div class="bar"><i></i></div><p class="far"><span role="status"></span><b></b></p></div>' });
  document.body.append(box);
  if (o.coming) tell(o.coming);
  addEventListener("keydown", escape);
  aim(0);
  count = window.setInterval(countDown, COUNTDOWN_MS);
  hear(({ share, said }) => { part(".far span").textContent = said; aim(share); });
}

export function tell({ title, under }: Coming, back = o.back): void {
  o.back = back;
  if (!box) return;
  part("h1").textContent = title;
  part(".under").textContent = under;
}

function aim(share: number) {
  const ms = performance.now(), from = Math.max(share * 0.9, glideAt(glide, aimed ? ms - aimed : 0));
  [glide, aimed] = [{ from, left: leftOf(share, ms - began, lastMs()) }, ms];
  move?.cancel();
  move = part(".bar i").animate(...keyframes(glide, (at) => ({ transform: `scaleX(${at})` })));
  countDown();
  o.glides?.(glide);
}

function countDown() {
  const s = Math.ceil((glide.left - (performance.now() - aimed)) / 1000);
  part(".far b").textContent = s > 1 ? `about ${s} s` : "a moment";
}

/** The drive can be seen. */
export function arrive(): void {
  if (!box) return;
  localStorage.setItem(kept(), String(Math.round(performance.now() - began)));
  part(".bar i").animate([{ transform: "scaleX(1)" }], { duration: ENDS_MS, fill: "forwards" });
  o.arrived?.();
  end().classList.add("gone");
}

/** There is nothing to arrive at: whoever says why has the page. */
export function giveUp(): void {
  if (!box) return;
  o.arrived?.();
  end().remove();
}

/** Says why there is nothing to drive, and the way back. */
export function refuse(status: HTMLElement, title: string, why: string, back: string): void {
  giveUp();
  const box = document.createElement("div"), again = Object.assign(document.createElement("a"), { href: location.href, textContent: "Try once more" }), home = Object.assign(document.createElement("a"), { href: back, textContent: "Back to the menu", id: "way-back" });
  status.classList.add("not-yet");
  status.style.display = "";
  const p = document.createElement("p");
  p.append(home, " (esc)   ", again);
  box.append(Object.assign(document.createElement("h1"), { textContent: title }), Object.assign(document.createElement("p"), { textContent: why }), p);
  status.replaceChildren(box);
  addEventListener("keydown", (e) => { if (e.key === "Escape") home.click(); });
  home.focus();
}

function end(): HTMLElement {
  const it = box!;
  box = null;
  hear(null);
  clearInterval(count);
  removeEventListener("keydown", escape);
  setTimeout(() => it.remove(), FADES_MS);
  return it;
}

function escape(e: KeyboardEvent) { if (e.key === "Escape") location.href = o.back ?? "index.html"; }
