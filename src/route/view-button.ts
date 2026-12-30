// VIEW BUTTON — goes round the views of the train (camera-views.ts) with the pointer, and
// says for a moment which one it has come to.

import { CALLED } from "./camera-views.ts";

import type { ViewName } from "./camera-views.ts";

const NAMED_MS = 2500, READ_MS = 8000;

let host: HTMLElement | null = null, line: HTMLElement, until = Infinity;

export function offer(press: () => void): void {
  host = document.createElement("div");
  host.id = "view-button";
  // Reached by its key, not by Tab: Space and Enter are the train's.
  const button = Object.assign(document.createElement("button"), { type: "button", tabIndex: -1, innerHTML: "View <kbd>C</kbd>" });
  button.setAttribute("aria-keyshortcuts", "C");
  button.addEventListener("click", () => { press(); button.blur(); });
  line = document.createElement("p");
  line.setAttribute("role", "status");
  host.append(line, button);
  document.body.append(host);
}

/** `why`: what kept the one that was asked for from being shown. */
export function name(view: ViewName, why = ""): void {
  if (!host) return;
  const called = document.createElement("strong");
  called.textContent = CALLED[view];
  line.replaceChildren(called, ...(why ? [` ${why}`] : []));
  until = performance.now() + (why ? READ_MS : NAMED_MS);
}

export function tick(now: number): void {
  if (now > until) { line.replaceChildren(); until = Infinity; }
}
