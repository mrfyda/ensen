// HOME — four words beside a train that stands at its platform at this hour.

import { lisbonClock, until } from "./board.ts";
import { now as clockNow } from "./clock.ts";
import { $$, need } from "./dom.ts";
import { HOME } from "./looks.ts";
import { homeStation, homeTrain } from "./railway.ts";
import { made } from "./screen.ts";

import type { ScreenName } from "./addresses.ts";
import type { TrainWithCalls } from "./board.ts";
import type { Menu, Screen } from "./screen.ts";

type Word = Exclude<ScreenName, "home">;
export const WORDS: { screen: Word; word: string; says: string }[] = [
  { screen: "drive", word: "Drive", says: "Any train of the timetable, from the station you choose" },
  { screen: "watch", word: "Watch", says: "Every train where the timetable has it now" },
  { screen: "depot", word: "Depot", says: "The trains side by side. Walk round one, and sit in its cab" },
  { screen: "cab-rides", word: "Cab rides", says: "Real rides, filmed from the cab. The film goes as fast as you drive" },
];

/** A train is still the one in the picture for so long after it has left (ms). */
const GONE_MS = 60_000;
let chosen = 0, train: TrainWithCalls | null = null;

export function home(menu: Menu): Screen {
  const root = made(`<div class="home">
    <nav aria-label="Menu">${WORDS.map(({ word }) => `<button>${word}</button>`).join("")}</nav>
    <p class="says" aria-live="polite"></p>
    <p class="next"></p>
  </div>`), buttons = $$<HTMLButtonElement>("nav button", root), next = need(".next", root);

  /** The train in the picture; the next one once it has gone. */
  function current(now: Date): TrainWithCalls | null {
    if (train && train.calls[0].dep!.getTime() > now.getTime() - GONE_MS) return train;
    return train = menu.rail && homeTrain(menu.rail, now);
  }
  function choose(i: number, focus = true) {
    chosen = (i + WORDS.length) % WORDS.length;
    buttons.forEach((b, k) => { b.classList.toggle("on", k === chosen); b.tabIndex = k === chosen ? 0 : -1; });
    if (focus) buttons[chosen].focus({ preventScroll: true });
    need(".says", root).textContent = WORDS[chosen].says;
    if (train) menu.behind.show(train, HOME[WORDS[chosen].screen]);
  }
  buttons.forEach((b, i) => {
    b.onpointerenter = () => { if (i !== chosen) choose(i); };
    b.onclick = () => menu.go(WORDS[i].screen);
  });
  choose(chosen, false);

  return {
    root, mapped: false, keys: "", where: menu.rail ? homeStation(menu.rail)?.name ?? "" : "",
    key(key) {
      if (key === "ArrowDown" || key === "ArrowRight") choose(chosen + 1);
      else if (key === "ArrowUp" || key === "ArrowLeft") choose(chosen - 1);
      else if (key === "Enter") menu.go(WORDS[chosen].screen);
      else if (key === " " && train) menu.drive(train, 0);
      else return false;
      return true;
    },
    behindReady() { const t = current(new Date(clockNow())); if (t) menu.behind.show(t, HOME[WORDS[chosen].screen]); },
    tick(now) {
      const was = train, t = current(now);
      if (!t) return;
      if (was && t !== was) menu.behind.show(t, HOME[WORDS[chosen].screen]);
      const { dep } = t.calls[0];
      next.innerHTML = `<kbd>space</kbd> drives the train in the picture: <b>${lisbonClock(dep!).hm}</b> to ${t.calls.at(-1)!.station.name}, ${until(dep!, now)}`;
    },
  };
}
