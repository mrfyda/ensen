// HOME — four words beside a train that stands at its platform at this hour, somewhere in the
// country; when it has left, beside another.

import { trainOn } from "../content/timetable.ts";
import { lisbonClock, until } from "./board.ts";
import { now as clockNow } from "./clock.ts";
import { $$, attr, need, said } from "./dom.ts";
import { homeTrain, markOf, SOON_MS } from "./home-train.ts";
import { drawingOf } from "./drawings.ts";
import { keyOf, trainsAbout } from "./railway.ts";
import { made } from "./screen.ts";
import { wayTo } from "./to-the-cab.ts";
import { worldWait } from "./world-wait.ts";

import type { Station } from "../content/timetable.ts";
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
const GONE_MS = 16_000, FADES_MS = 700, KEPT = "ensen-home";
/** In development `?home=180/2026-12-30` sets the first of them. */
const ASKED = import.meta.env.DEV ? new URLSearchParams(location.search).get("home")?.split("/") : undefined;
let chosen = 0, train: TrainWithCalls | null = null;
/** Where the train of the first screen stands. */
export const homeStation = (): Station | undefined => train?.calls[0].station;

export function home(menu: Menu): Screen {
  const root = made(`<div class="first"><div class="home">
    <nav aria-label="Menu">${WORDS.map(({ word }) => `<button>${word}</button>`).join("")}</nav>
    <p class="says" aria-live="polite"></p>
    <button class="next"></button>
  </div></div>`), buttons = $$<HTMLButtonElement>("nav button", root), next = need(".next", root);
  let comes: HTMLElement | null = null;

  /** The train in the picture; another once it has gone. */
  function current(ms: number): TrainWithCalls | null {
    if (!menu.rail || (train && train.calls[0].dep!.getTime() > ms - GONE_MS)) return train;
    train = (!train && ASKED && trainOn(menu.rail.timetable, Number(ASKED[0]), ASKED[1])) || homeTrain(trainsAbout(menu.rail, ms + SOON_MS).filter((t) => drawingOf(t.train)), ms, localStorage.getItem(KEPT), Math.random);
    if (train) localStorage.setItem(KEPT, markOf(train));
    return train;
  }
  /** Shows it: until its world is made as a drawing, with how far that has come. */
  function show(ms?: number) {
    if (!train) return;
    const { behind } = menu, it = behind.show(train, WORDS[chosen].screen, ms);
    if (behind.has(train) || comes?.dataset.train === keyOf(train)) return;
    behind.uncover();
    comes?.remove();
    const { title, under } = wayTo(train, 0).coming, own = comes = made(`<div class="comes" data-train="${keyOf(train)}"><div class="side"><img src="${drawingOf(train.train)}" alt=""></div><h2>${attr(title)}</h2><p>${attr(under)}</p></div>`);
    root.prepend(own);
    if (!it) return;
    const wait = worldWait("");
    own.append(wait.root);
    void wait.follow(it).then((came) => { if (came) { own.classList.add("over"); setTimeout(() => own.remove(), FADES_MS); } });
  }
  function choose(i: number, focus = true) {
    chosen = (i + WORDS.length) % WORDS.length;
    buttons.forEach((b, k) => { b.classList.toggle("on", k === chosen); b.tabIndex = k === chosen ? 0 : -1; });
    if (focus) buttons[chosen].focus({ preventScroll: true });
    need(".says", root).textContent = WORDS[chosen].says;
    show();
  }
  next.onclick = () => { if (train) menu.drive(train, 0); };
  buttons.forEach((b, i) => {
    b.onpointerenter = () => { if (i !== chosen) choose(i); };
    b.onclick = () => menu.go(WORDS[i].screen);
  });
  choose(chosen, false);

  return {
    root, mapped: false, get where() { return train?.calls[0].station.name ?? ""; },
    does(deed) {
      if (deed === "next") choose(chosen + 1);
      if (deed === "before") choose(chosen - 1);
      if (deed === "open") menu.go(WORDS[chosen].screen);
      if (deed === "drive" && train) menu.drive(train, 0);
    },
    behindReady() { current(clockNow()); show(); },
    tick(now) {
      const was = train, t = current(now.getTime());
      if (!t) return;
      if (was && t !== was) show();
      const { dep, station } = t.calls[0];
      said(next, `<kbd>space</kbd> drives the ${menu.behind.has(t) ? "train in the picture:" : ""} <b>${lisbonClock(dep!).hm}</b> ${menu.behind.has(t) ? "" : `from ${attr(station.name)} `}to ${attr(t.calls.at(-1)!.station.name)}, ${until(dep!, now)}`);
    },
  };
}
