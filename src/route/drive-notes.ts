// DRIVE NOTES — what the Player should know of the drive they are on, and whose data
// they see: a bus runs instead today, what is assumed, the credits in full.
//
// It is up as the drive begins and folds away by itself; I brings it back.

import type { Drive } from "./drive.ts";

/** How long it stays up at the start (ms): enough to read it. */
const READ_MS = 14_000;
/** How long the outside view shows the credits in full (ms). */
const CREDITS_MS = 9_000;
/** Where the terms of what is credited are to be read. */
const TERMS: Record<string, string> = {
  "OpenStreetMap contributors": "https://www.openstreetmap.org/copyright", "ODbL 1.0": "https://opendatacommons.org/licenses/odbl/1-0/", "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC0 1.0": "https://creativecommons.org/publicdomain/zero/1.0/", "ambientCG": "https://ambientcg.com/", "Poly Haven": "https://polyhaven.com/",
};

let host: HTMLElement | null = null, line: HTMLElement | null = null, until = 0, seenUntil = 0;

function panel(id: string, label: string): HTMLElement {
  const el = document.createElement("aside");
  el.id = id;
  el.setAttribute("aria-label", label);
  el.hidden = true;
  document.body.append(el);
  return el;
}

/** A text with links to the terms it names. */
const linked = (text: string): (Node | string)[] => text.split(new RegExp(`(${Object.keys(TERMS).join("|")})`)).map((part) => (TERMS[part] ? Object.assign(document.createElement("a"), { href: TERMS[part], target: "_blank", rel: "noopener", textContent: part }) : part));

const paragraphs = (texts: string[]) => texts.map((text) => { const p = document.createElement("p"); p.append(...linked(text)); return p; });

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

/** Folds it away when its time is up, and the credits. */
export function tick(drive: Drive, now: number): void {
  if (until && now > until) { until = 0; if (host) host.hidden = true; }
  if (line && !line.hidden && !line.classList.contains("short") && drive.notes.length && now > seenUntil) credit(drive, true, now);
}

/**
 * The credits in the outside view: in full when it is first seen, then one line in the corner that
 * leads back to them. After OpenStreetMap's guideline for games and simulations, and for interactive
 * maps, whose credits may fold away after five seconds if a mark in the corner brings them back:
 * https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
 */
export function credit(drive: Drive, on: boolean, now: number): void {
  line ??= panel("drive-credits", "Credits");
  const all = drive.credits();
  line.hidden = !on || !all.length;
  if (line.hidden) return;
  // The notes have them too.
  if (!seenUntil) seenUntil = host && !host.hidden ? now : now + CREDITS_MS;
  // Without notes there is no panel to lead to.
  if (!drive.notes.length || now < seenUntil) { line.classList.remove("short"); line.replaceChildren(...linked(all.join(" · "))); return; }
  const more = Object.assign(document.createElement("button"), { type: "button", tabIndex: -1, textContent: "© OpenStreetMap and others · I", title: "About this drive, and whose data it shows" });
  more.addEventListener("click", () => { toggle(drive); more.blur(); });
  line.classList.add("short");
  line.replaceChildren(more);
}
