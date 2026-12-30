export const $ = <T extends HTMLElement = HTMLElement>(sel: string, el: ParentNode = document) =>
  el.querySelector<T>(sel);

// index.html is first-party markup shipped with this file, so a mount point that
// is not there is a broken build. Failing loudly beats painting into nothing.
export const need = <T extends HTMLElement = HTMLElement>(sel: string, el: ParentNode = document): T => {
  const found = el.querySelector<T>(sel);
  if (!found) throw new Error(`shell: index.html has no ${sel}`);
  return found;
};

export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, el: ParentNode = document) =>
  [...el.querySelectorAll<T>(sel)];

// Content is first-party and the shell interpolates it as text throughout, but a
// station NAME also lands inside quoted attributes, where a stray quote would end
// the attribute rather than merely look wrong.
export const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Shows whether a button is the one that is on. */
export function press(button: HTMLElement, on: boolean): void { button.classList.toggle("on", on); button.setAttribute("aria-pressed", String(on)); }

/** Whether the Player wants less to move. */
export const wantsStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Puts words there if they are others: what is said twice a second need not be made twice a second. */
export function said(where: HTMLElement, markup: string): void { if (where.dataset.said !== markup) where.innerHTML = where.dataset.said = markup; }
