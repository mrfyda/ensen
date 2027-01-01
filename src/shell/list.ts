// LIST — a list to choose one of. A click chooses, and on the chosen one opens it; keys come
// by the screen it is on.

import { stepped } from "./choice.ts";
import { $$, attr } from "./dom.ts";
import { made } from "./screen.ts";

/** So many rows are seen all at once. */
const SHORT = 6;

/** `head` stands over a row with which something new begins: a day, a railway. `says` is read out instead of its words. By its `key` a row is known again when the list is filled anew. */
export interface Row { row: string; head?: string; says?: string; key?: string }

let lists = 0;

export class List {
  readonly root: HTMLElement;
  private readonly id = ++lists;
  on = 0;
  private rows: HTMLElement[] = [];
  private readonly chosen: () => void;
  private readonly open: () => void;

  constructor(label: string, chosen: () => void, open: () => void, kind = "list") {
    this.root = made(`<ol class="${kind}" role="listbox" tabindex="0" aria-label="${attr(label)}"></ol>`);
    this.chosen = chosen;
    this.open = open;
  }

  /** Puts up other rows, one of them chosen, and says nothing of it. What is looked at stays where it is: the chosen row, or if that is out of sight the first that is not. */
  fill(rows: Row[], on: number): void {
    const { scrollTop: top, clientHeight: high } = this.root, was = this.rows[this.on], held = [was, ...this.rows].find((li) => li?.dataset.key && li.offsetTop + li.offsetHeight > top && li.offsetTop < top + high), from = held && held.offsetTop - top;
    this.root.innerHTML = rows.map(({ row, head, says, key }, i) => `${head ? `<li class="head" role="presentation">${head}</li>` : ""}<li role="option" id="row-${this.id}-${i}"${key ? ` data-key="${attr(key)}"` : ""}${says ? ` aria-label="${attr(says)}"` : ""}>${row}</li>`).join("");
    this.root.classList.toggle("short", rows.length <= SHORT);
    this.rows = $$("[role=option]", this.root);
    this.rows.forEach((li, i) => { li.onclick = () => { if (i === this.on) this.open(); else this.choose(i); }; });
    const again = held && this.rows.find((li) => li.dataset.key === held.dataset.key);
    this.root.scrollTop = again ? again.offsetTop - from! : top;
    this.mark(on, !was?.dataset.key || (held === was && !again));
  }
  choose(i: number): void {
    if (!this.rows.length) return;
    this.mark(i);
    this.chosen();
  }
  step(by: number): void { this.choose(stepped(this.rows.length, this.on, by)); }

  private mark(i: number, brings = true) {
    const was = this.rows[this.on], li = this.rows[this.on = i];
    was?.classList.remove("on");
    was?.setAttribute("aria-selected", "false");
    if (!li) return;
    li.classList.add("on");
    li.setAttribute("aria-selected", "true");
    this.root.setAttribute("aria-activedescendant", li.id);
    if (!brings) return;
    // Before the list is on the page nothing has a place in it.
    if (this.root.isConnected) this.bring(li); else requestAnimationFrame(() => this.bring(li));
  }
  /** Moves the list, and nothing else of the page, so that a row is seen, and what stands over it. */
  private bring(row: HTMLElement) {
    const head = row.previousElementSibling as HTMLElement | null;
    if (head?.classList.contains("head")) this.reveal(head);
    this.reveal(row);
  }
  private reveal({ offsetTop: top, offsetHeight: high }: HTMLElement) {
    const { root } = this, air = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    if (top - air < root.scrollTop) root.scrollTop = top - air; else if (top + high + air > root.scrollTop + root.clientHeight) root.scrollTop = top + high + air - root.clientHeight;
  }
}
