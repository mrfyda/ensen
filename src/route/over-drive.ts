// OVER A DRIVE — the menu's frame over a drive that waits, with one sheet in it. Loaded when it is asked for.

import { need } from "../shell/dom.ts";
import { deedOf, SAID } from "../shell/keys.ts";
import { made } from "../shell/screen.ts";
import { toggleSound } from "../shell/settings.ts";

import type { Deed, Place } from "../shell/keys.ts";

import "../shell/shell.css";

interface Over {
  /** What it is called, and by what name keys.ts has its keys. */
  label: string;
  place: Place;
  sheet: HTMLElement;
  /** What of it has the keys at first. */
  first: HTMLElement;
  does(deed: Deed): void;
  closed(): void;
}

export function openOver({ label, place, sheet, first, does, closed }: Over): void {
  const root = made(`<div id="menu" class="driving" role="dialog" aria-modal="true" aria-label="${label}">
    <div id="shade"></div><header><h1><b lang="ja">沿線</b> <span>ENSEN</span></h1></header><main id="words"></main>
    <footer><button id="back">Back</button><p id="keys" aria-hidden="true">${SAID[place]}</p></footer></div>`);
  function pressed(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || (["Enter", " "].includes(e.key) && (e.target as HTMLElement).matches("#back, .go button"))) return;
    const deed = deedOf(place, e.key);
    if (!deed) return;
    e.preventDefault();
    if (deed === "leave") close(); else if (deed === "music") toggleSound(); else does(deed);
  }
  function close() {
    removeEventListener("keydown", pressed);
    document.documentElement.classList.remove("setting");
    root.remove();
    closed();
  }
  need("#words", root).append(sheet);
  need("#back", root).onclick = close;
  addEventListener("keydown", pressed);
  document.documentElement.classList.add("setting");
  document.body.append(root);
  first.focus({ preventScroll: true });
}
