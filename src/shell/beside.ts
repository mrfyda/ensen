// BESIDE — along with a train of the timetable in the game's own world, by the views the game
// has. Until that is made the map goes down to the train.

import { CALLED, NO_ROOM, viewAfter, VIEWS } from "../route/camera-views.ts";
import { hashOf } from "./addresses.ts";
import { now } from "./clock.ts";
import { $$, attr, need, press, said } from "./dom.ts";
import { SAID_IN } from "./keys.ts";
import { doing, nameOf, takenUpAt } from "./out.ts";
import { keyOf, shownOf } from "./railway.ts";
import { missing } from "./missing.ts";
import { made } from "./screen.ts";
import { worldWait } from "./world-wait.ts";

import type { ViewName } from "../route/camera-views.ts";
import type { Backdrop } from "./backdrop.ts";
import type { Train } from "./railway.ts";
import type { Menu, Screen } from "./screen.ts";

const UNDER_ROOF = "Under this roof it cannot be seen from above.";

/** `ahead`: how far from now the hour is that is looked at (ms). `tellMap`: has the map know the trains of the day. */
export function beside(menu: Menu, train: Train, first: string, { ahead, tellMap }: { ahead: number; tellMap(): void }): Screen {
  const { rail } = train, { country } = rail, place = [country.id, String(train.number), train.date], clock = () => now() + ahead;
  const root = made(`<section class="column beside" aria-label="Watch">
    <p class="from"><b>${nameOf(train)}</b> to <b>${attr(train.calls.at(-1)!.station.name)}</b></p><p class="facts"></p>
    <p class="views" role="group" aria-label="Views of the train">${VIEWS.map((v) => `<button>${CALLED[v]}</button>`).join("")}</p>
    <div class="meanwhile"><p class="small" role="status"></p></div><p class="go"><button class="second"></button></p><p class="small lacks"></p>
  </section>`), status = need("[role=status]", root), wait = worldWait("It cannot be shown from close by. You can follow it on the map."), views = $$<HTMLButtonElement>(".views button", root);
  let view: ViewName = VIEWS.find((v) => v === first) ?? "ahead", seen: ViewName | null = null, asked = false, there = false;

  function mark() {
    views.forEach((b, i) => press(b, VIEWS[i] === view));
    if (views.some((b) => b === document.activeElement)) views[VIEWS.indexOf(view)].focus({ preventScroll: true });
  }
  function see(to: ViewName) {
    view = to;
    mark();
    if (there) status.textContent = "";
    menu.stay("watch", ...place, view);
    bring();
  }
  function bring(anew = false) {
    // The world goes by the real clock: at another hour the train's times are moved instead.
    const shown = shownOf(train), moved = (ms: number | null) => (ms === null ? null : ms - ahead);
    return menu.behind.along({ ...shown, times: shown.times.map(({ arr, dep }) => ({ arr: moved(arr), dep: moved(dep) })) }, view, anew);
  }
  function tellOf(it: Backdrop) {
    it.onView = (now) => { seen = now; if (there) sayView(); };
    it.onTurned = () => { if (root.isConnected) tellOf(bring(true)); };
  }
  /** Why another view is shown than the one that was asked for. */
  function sayView() { status.textContent = !seen || seen === view || view === "driver" ? "" : seen === "ahead" ? UNDER_ROOF : NO_ROOM; }
  function tick() {
    said(need(".facts", root), `${attr(doing(train, clock()))} By ${country.times}${ahead ? ", at another hour than now" : ""}.`);
    need(".second", root).textContent = `Drive it from ${train.calls[takenUpAt(train, clock())].station.name}`;
  }
  const drive = () => menu.drive(train, takenUpAt(train, clock()), hashOf("watch", ...place));
  views.forEach((b, i) => { b.onclick = () => see(VIEWS[i]); });
  need(".second", root).onclick = drive;
  need(".meanwhile", root).append(wait.root);
  mark();
  tick();
  void missing(country, train.train, (said) => { need(".lacks", root).textContent = said; });

  const screen: Screen = {
    root, mapped: true, rail, where: country.name, keys: SAID_IN.beside, up: ["watch", ...place], moment: clock, tick,
    does(deed) {
      if (deed === "view" || deed === "later" || deed === "next") see(viewAfter(view, 1, () => true));
      if (deed === "earlier" || deed === "before") see(viewAfter(view, -1, () => true));
      if (deed === "drive") drive();
    },
    behindReady() {
      if (!there) { tellMap(); menu.map?.show({ country: country.id, train: keyOf(train), along: true }); }
      if (asked) return;
      asked = true;
      menu.stay("watch", ...place, view);
      const it = bring();
      tellOf(it);
      if (!menu.behind.has(train)) menu.map?.enter(wait.usualMs, true);
      void wait.follow(it).then((came) => {
        if (!came || !root.isConnected) return;
        there = true;
        wait.root.classList.add("over");
        sayView();
        screen.mapped = false;
        menu.changed();
      });
    },
  };
  return screen;
}
