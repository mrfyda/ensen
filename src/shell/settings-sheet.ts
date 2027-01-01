import { $$, attr, need } from "./dom.ts";
import { List } from "./list.ts";
import { made } from "./screen.ts";
import { LOUDEST, onSet, setAutomatic, setDisplay, settings, setVolume } from "./settings.ts";

import type { Procedure } from "../engine/service-runner.ts";
import type { Deed } from "./keys.ts";

interface Row {
  name: string;
  /** Over the first of several. */
  head?: string;
  /** What it is, and how it counts. A key stands in brackets. */
  says: string;
  counts: string;
  /** What it can be. Left out, it is a line from off to as loud as it goes. */
  values?: [string, string];
  at(): number;
  put(to: number): void;
}

const byHand = (procedure: Procedure, row: Pick<Row, "name" | "head" | "says" | "counts">): Row => ({ ...row, values: ["by hand", "automatic"], at: () => Number(settings.automatic.has(procedure)), put: (to) => setAutomatic(procedure, to === 1) });
const rows = (drive?: Drive): Row[] => [
  { name: "Volume", says: "One for everything that sounds.", counts: `[M] turns ${drive ? "all sound" : "the music"} off and on.`, at: () => settings.volume, put: setVolume },
  { name: "Display", says: "Hidden, it still says what cannot wait.", counts: "[V] hides it and brings it back while driving. The score is the same.", values: ["shown", "hidden"], at: () => Number(!settings.display), put: (to) => setDisplay(to === 0) },
  byHand("protection", { name: "Train protection", head: "By hand, or automatic", says: `${drive?.system ?? "Where the train and the line have it, it"} brakes a train that is far over the limit. By hand, you take the brake back with [enter].`, counts: "Each time it brakes costs safety, by hand or not." }),
  byHand("vigilance", { name: "Vigilance", says: "It sounds when you have touched nothing for a while. By hand, you answer with [enter].", counts: "With no answer the train brakes, and that costs safety." }),
];
const keyed = (s: string) => attr(s).replace(/\[(\w+)\]/g, "<kbd>$1</kbd>");
const reads = ({ values, at }: Row) => values?.[at()] ?? (at() ? `${at()}0 %` : "off");

/** The drive that it is over. */
export interface Drive {
  /** What its train protection is called, if it has one. */
  system?: string;
  /** Whether the volume is being chosen, and has to be heard. */
  hears(on: boolean): void;
}
export interface SettingsSheet { root: HTMLElement; does(deed: Deed): void; leave(): void }

export function settingsSheet(drive?: Drive): SettingsSheet {
  const all = rows(drive), root = made(`<section class="column settings"><div class="meanwhile">${all.map(({ says, counts }, i) => `<div id="setting-${i}"><p class="facts">${keyed(says)}</p><p class="small">${keyed(counts)}</p></div>`).join("")}</div></section>`), told = $$(".meanwhile > *", root);
  const list = new List("Settings", () => { told.forEach((it, i) => it.classList.toggle("over", i !== list.on)); drive?.hears(list.on === 0); }, () => turn());
  const put = (row: Row, to: number) => row.put(Math.max(0, Math.min(row.values ? 1 : LOUDEST, to))), turn = () => { const row = all[list.on]; if (row.values) put(row, 1 - row.at()); };
  root.prepend(list.root);
  list.fill(all.map(({ name, head, values }) => ({ head, row: `<span>${name}</span><span class="now"></span><span class="views">${values ? values.map((v) => `<button tabindex="-1">${v}</button>`).join("") : `<input type="range" max="${LOUDEST}" tabindex="-1" aria-label="${name}"><b></b>`}</span>` })), 0);
  list.choose(0);
  const lines = $$("[role=option]", list.root), line = need<HTMLInputElement>("input", root);
  lines.forEach((li, i) => {
    li.setAttribute("aria-describedby", `setting-${i}`);
    $$("button", li).forEach((b, to) => { b.onclick = (e) => { e.stopPropagation(); put(all[i], to); }; });
  });
  line.oninput = () => setVolume(Number(line.value));
  line.onpointerup = () => list.root.focus({ preventScroll: true });

  function draw() {
    all.forEach((row, i) => {
      const li = lines[i], now = need(".now", li);
      li.setAttribute("aria-label", `${row.name}, ${reads(row)}`);
      now.textContent = reads(row);
      now.classList.toggle("set", !!row.values && row.at() === 1);
      $$("button", li).forEach((b, k) => b.classList.toggle("on", k === row.at()));
    });
    line.value = String(settings.volume);
    line.style.setProperty("--at", `${(100 * settings.volume) / LOUDEST}%`);
    line.nextElementSibling!.textContent = reads(all[0]);
  }
  draw();
  return {
    root, leave: onSet(draw),
    does(deed) {
      const row = all[list.on];
      if (deed === "next") list.step(1);
      if (deed === "before") list.step(-1);
      if (deed === "later") put(row, row.at() + 1);
      if (deed === "earlier") put(row, row.at() - 1);
      if (deed === "open") turn();
      if (deed === "display") setDisplay(!settings.display);
    },
  };
}
