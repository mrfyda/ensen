// DRIVE NOTES — what the Player should know of the drive they are on, and whose data
// they see: a bus runs instead today, what is assumed, the credits in full.
//
// It is up as the drive begins and folds away by itself; I brings it back. In the
// outside view, where the map is all there is to look at, the credits stay.

import type { Drive } from "./drive.ts";

/** How long it stays up at the start (ms): enough to read it. */
const READ_MS = 14_000;

let host: HTMLElement | null = null, line: HTMLElement | null = null, until = 0;

function panel(id: string, label: string): HTMLElement {
  const el = document.createElement("aside");
  el.id = id;
  el.setAttribute("aria-label", label);
  el.hidden = true;
  document.body.append(el);
  return el;
}

const paragraphs = (texts: string[]) => texts.map((textContent) => Object.assign(document.createElement("p"), { textContent }));

function show(drive: Drive): void {
  host ??= panel("drive-notes", "About this drive");
  const credits = document.createElement("footer");
  credits.append(...paragraphs(drive.credits()));
  host.replaceChildren(...paragraphs(drive.notes), credits);
  host.hidden = false;
}

export function open(drive: Drive, now: number): void {
  if (!drive.notes.length) return;
  show(drive);
  until = now + READ_MS;
}

export function toggle(drive: Drive): void {
  if (!drive.notes.length) return;
  until = 0;
  if (host && !host.hidden) host.hidden = true; else show(drive);
}

/** Folds it away when its time is up. */
export function tick(now: number): void {
  if (until && now > until) { until = 0; if (host) host.hidden = true; }
}

/** The credits along the foot of the outside view. */
export function credit(credits: string[], on: boolean): void {
  line ??= panel("drive-credits", "Credits");
  line.textContent = credits.join(" · ");
  line.hidden = !on || !credits.length;
}
