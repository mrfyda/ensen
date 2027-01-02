// OVER A DRIVE — the menu's frame over a drive that waits, with one sheet in it. Loaded when it is asked for.

import { need } from "../shell/dom.ts";
import { deedOf } from "../shell/keys.ts";
import { made } from "../shell/screen.ts";
import { toggleSound } from "../shell/settings.ts";

import type { Deed } from "../shell/keys.ts";

import "../shell/shell.css";

interface Over {
  /** What it is called, and what its keys do. */
  label: string;
  keys: string;
  sheet: HTMLElement;
  does(deed: Deed): void;
  closed(): void;
}

export function openOver({ label, keys, sheet, does, closed }: Over): void {
  const root = made(`<div id="menu" class="driving" role="dialog" aria-modal="true" aria-label="${label}">
    <div id="shade"></div><header><h1><b lang="ja">沿線</b> <span>ENSEN</span></h1></header><main id="words"></main>
    <footer><button id="back">Back</button><p id="keys" aria-hidden="true">${keys}</p></footer></div>`);
  function pressed(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest("input") && e.key !== "Escape") return;   // PROTOTYPE
    if (e.metaKey || e.ctrlKey || e.altKey || (["Enter", " "].includes(e.key) && (e.target as HTMLElement).matches("#back, .go button"))) return;
    const deed = deedOf("settings", e.key);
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
  (root.querySelector<HTMLElement>("[data-first]") ?? need("[role=listbox]", root)).focus({ preventScroll: true });
}
