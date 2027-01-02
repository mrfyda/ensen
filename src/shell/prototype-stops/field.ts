// PROTOTYPE (variant.ts). A field that a stop is typed into, as Drive has one for its station.

import { stepped } from "../choice.ts";
import { $$, attr, need } from "../dom.ts";
import { made } from "../screen.ts";

export interface Option { name: string; note?: string }
interface Opts<T extends Option> {
  label: string;
  value: string;
  /** What it reads while nothing is chosen. */
  quiet?: string;
  options(typed: string): T[];
  picked(option: T): void;
  asking(on: boolean): void;
}

const words = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const means = (typed: string, name: string) => words(typed).every((t) => words(name).some((w) => w.startsWith(t)));

let ids = 0;
export function stationField<T extends Option>(o: Opts<T>) {
  const id = `proto-${++ids}`, root = made(`<label class="from proto-field"><span>${o.label}</span><span class="field"><input role="combobox" aria-expanded="false" aria-controls="${id}" autocomplete="off" spellcheck="false" placeholder="${attr(o.quiet ?? "Name of a stop")}"></span></label>`);
  const list = made(`<ul class="list found" id="${id}" role="listbox" aria-label="${o.label}" hidden></ul>`), input = need<HTMLInputElement>("input", root);
  let value = o.value, found: T[] = [], sel = 0;
  const show = () => { input.value = value; root.classList.toggle("quiet", !value); };
  function seek(from = 0) {
    found = o.options(input.value);
    sel = stepped(found.length, from, 0);
    list.innerHTML = found.map(({ name, note }, i) => `<li role="option"${i === sel ? ' class="on" aria-selected="true"' : ""}>${attr(name)}${note ? `<small>${attr(note)}</small>` : ""}</li>`).join("") || '<li class="none">No stop is called that</li>';
    $$("[role=option]", list).forEach((li, i) => { li.onpointerdown = (e) => { e.preventDefault(); choose(found[i]); }; });
    const on = list.querySelector<HTMLElement>(".on");
    if (on) list.scrollTop = on.offsetTop - list.clientHeight / 2;
  }
  function choose(it: T) { input.blur(); o.picked(it); }
  input.onfocus = () => { input.value = ""; list.hidden = false; root.classList.remove("quiet"); o.asking(true); seek(Math.max(0, o.options("").findIndex((it) => it.name === value))); };
  input.onblur = () => { list.hidden = true; o.asking(false); show(); };
  input.oninput = () => seek();
  input.onkeydown = (e) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (by) { e.preventDefault(); seek(stepped(found.length, sel, by)); }
    else if (e.key === "Enter" && found[sel]) { e.preventDefault(); choose(found[sel]); }
  };
  show();
  return { root, list, input, set(to: string) { value = to; show(); } };
}
