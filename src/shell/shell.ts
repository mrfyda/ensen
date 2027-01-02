// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — the menu. index.html is a dark page with a frame; this puts
//  the words on it at once, and then brings in what takes longer: the timetable, and in
//  workers the world behind the words (behind.ts) and the map (map.ts), first the one that
//  is looked at. No key waits for any of them.
// ─────────────────────────────────────────────────────────────────────────

import { addressOf, hashOf } from "./addresses.ts";
import { Behind } from "./behind.ts";
import { cabRides } from "./cab-rides.ts";
import { PORTUGAL } from "../content/countries.ts";
import { clocksOf } from "../content/timetable.ts";
import { now } from "./clock.ts";
import { $, $$, need } from "./dom.ts";
import { depot } from "./depot.ts";
import { driveFrom } from "./drive-from.ts";
import { home, WORDS } from "./home.ts";
import { deedOf, SAID } from "./keys.ts";
import * as Music from "./music.ts";
import { loadRailway, railways, whyNone } from "./railway.ts";
import { settingsSheet } from "./settings-sheet.ts";
import { onSet, settings } from "./settings.ts";
import { switcher } from "./prototype-stops/variant.ts";
import { toTheCab, wayTo } from "./to-the-cab.ts";
import { watch } from "./watch.ts";

import "./prototype-stops/prototype.css";

import type { ScreenName } from "./addresses.ts";
import type { Frame } from "./looks.ts";
import type { MapSize } from "./map-worker.ts";
import type { Menu, Screen } from "./screen.ts";
import type { SettingsSheet } from "./settings-sheet.ts";
import type { Way } from "./to-the-cab.ts";

const TICK_MS = 500;
const root = need("#menu"), words = need("#words"), where = need("#where"), keys = need("#keys"), back = need("#back"), sound = need("#sound"), about = need("#about"), set = need("#settings"), mapHost = need("#map");
let screen: Screen | null = null, name: ScreenName = "home", over: SettingsSheet | null = null, leaving = false, mapOpened = false;

const menu: Menu = {
  rail: null, none: null, behind: new Behind(free), map: null,
  go(to, ...parts) { history.pushState(null, "", `#${hashOf(to, ...parts)}`); show(); },
  stay(to, ...parts) { history.replaceState(null, "", `#${hashOf(to, ...parts)}`); },
  drive(train, at, back, to) {
    const { behind } = menu, along = behind.has(train) && (at === 0 || !screen!.mapped);
    leave(wayTo(train, at, back ?? (name === "home" ? "home" : undefined), to), along);
  },
  ride(way) { leave(way, false); },
  changed: () => present(true), again: show, tick,
};

const SCREENS: Record<ScreenName, (parts: string[]) => Screen> = {
  home: () => home(menu),
  drive: (parts) => driveFrom(menu, parts),
  watch: (parts) => watch(menu, parts),
  depot: (parts) => depot(menu, parts),
  "cab-rides": (parts) => cabRides(menu, parts),
};

/** Shows what the address says. */
function show() {
  const { screen: to, parts } = addressOf(location.hash);
  screen?.leave?.();
  name = to;
  root.dataset.screen = to;
  screen = SCREENS[to](parts);
  words.replaceChildren(screen.root, ...(over ? [over.root] : []));
  tellFoot();
  takeKeys();
  document.title = to === "home" ? "沿線 ENSEN" : `${WORDS.find((w) => w.screen === to)!.word} · 沿線 ENSEN`;
  tick();
  present();
  if (screen.mapped) void openMap();
  afterwards(() => screen!.behindReady?.());
}
function tellFoot() {
  back.hidden = !over && name === "home";
  about.hidden = !!over || name !== "home";
  set.hidden = !!over;
  keys.textContent = over ? SAID.settings : screen!.keys ?? SAID[name];
}
function takeKeys() {
  const { root } = over ?? screen!;
  (root.matches("[tabindex]") ? root : root.querySelector<HTMLElement>("[role=listbox]:not([hidden])") ?? root.querySelector<HTMLElement>(".views .on") ?? (name === "home" ? null : root.querySelector("button")))?.focus({ preventScroll: true });
}
/** Shows what the screen has behind it, the map or a train. That has to be looked at by the browser too: after the picture that answers the key. */
function present(handsOver = false) {
  root.classList.toggle("mapped", screen!.mapped);
  afterwards(() => {
    menu.behind.rest(screen!.mapped);
    const rest = () => menu.map?.rest(!screen!.mapped);
    // The map goes on as long as it can still be seen.
    if (handsOver) setTimeout(rest, MAP_FADES_MS); else rest();
    if (screen!.mapped) menu.map?.fit();
  });
}
const MAP_FADES_MS = 450;
const HERE = { country: PORTUGAL, clocks: clocksOf({}) };
const afterwards = (f: () => void) => requestAnimationFrame(() => setTimeout(f));

function tick() {
  if (document.hidden || leaving) return;
  const moment = new Date(screen!.moment?.() ?? now()), { country, clocks } = screen!.rail ?? HERE;
  where.innerHTML = `<b>${clocks.time(moment)}</b> ${country.clock ? `${country.clock}, ` : ""}${screen!.where}`;
  screen!.tick?.(moment);
}

// ── Keys and pointer ─────────────────────────────────────────────────────
function pressed(e: KeyboardEvent) {
  Music.touch();
  const at = e.target as HTMLElement;
  if (leaving || e.metaKey || e.ctrlKey || e.altKey || at.closest("input, dialog")) return;
  // A button or link that was gone to with the tab key is pressed by itself.
  if ((e.key === "Enter" || e.key === " ") && at.matches("a, button") && !at.closest("nav")) return;
  const deed = deedOf(over ? "settings" : name, e.key);
  if (!deed) return;
  e.preventDefault();
  if (deed === "leave") goUp();
  else if (deed === "music") mute();
  else if (deed === "about") void tellAbout();
  else if (deed === "settings") openSettings();
  else if (over) over.does(deed);
  else screen!.does(deed, e.key);
}
function goUp() { if (over) closeSettings(); else menu.go(...screen!.up ?? ["home"] as const); }
function openSettings() {
  words.append((over = settingsSheet()).root);
  tellFoot();
  takeKeys();
}
function closeSettings() {
  over?.leave();
  over?.root.remove();
  over = null;
  tellFoot();
  takeKeys();
}
async function tellAbout() { (await import("./about.ts")).about(); }
function mute() { Music.toggle(); tellMusic(); }
function tellMusic() { sound.textContent = `Music ${Music.isOn() ? "on" : "off"}${settings.volume ? "" : ", volume off"}`; }
addEventListener("keydown", pressed);
addEventListener("pointerup", Music.touch);
back.onclick = goUp;
about.onclick = () => void tellAbout();
sound.onclick = mute;
set.onclick = openSettings;
tellMusic();
onSet(tellMusic);
addEventListener("popstate", () => { if (leaving) { location.reload(); return; } if (over) closeSettings(); show(); });

// ── Into the cab ─────────────────────────────────────────────────────────
/** `along`: past the train that is behind the words, and not down to it on the map. */
function leave(way: Omit<Way, "goes" | "arrived">, along: boolean) {
  if (leaving) return;
  leaving = true;
  clearInterval(ticking);
  screen!.leave?.();
  Music.end();
  const { behind, map } = menu;
  behind.forget();
  if (along) { behind.rest(false); root.classList.remove("mapped"); } else if (screen!.mapped) behind.dispose();
  toTheCab({
    ...way,
    goes(leftMs) { if (along) behind.backdrop?.enter(leftMs); else map?.enter(leftMs); },
    arrived() { setTimeout(() => { behind.dispose(); map?.dispose(); root.remove(); }, FADES_MS); },
  });
}
const FADES_MS = 750;

// PROTOTYPE
if (import.meta.env.DEV) switcher(() => { if (!leaving) show(); });

// ── What comes in behind ─────────────────────────────────────────────────
show();
const ticking = setInterval(tick, TICK_MS);
afterwards(() => { Music.prepare(); void behind(); });

async function behind() {
  try {
    menu.rail = await loadRailway();
    Music.useTimetable(menu.rail.timetable);
  } catch (err) {
    menu.none = whyNone(err);
  }
  if (leaving) return;
  tellMap();
  show();
  setTimeout(() => void openMap(), MAP_LATER_MS);
}
/** The map is made when it is looked at, or when the world behind the first screen has had time to come. */
const MAP_LATER_MS = 6000;
/** What the words leave free of the window, in shares from its left and top: they stand at its left, or at its foot where it is high; and a line of the day at its foot. */
function free(): Frame["free"] {
  const [box, line] = [".column, .home", ".day-line"].map((it) => $(it, words)?.getBoundingClientRect());
  const wide = innerWidth > innerHeight, foot = wide ? line : box;
  return [wide && box ? box.right / innerWidth : 0, HEADER, 1 - MARGIN, Math.min(1 - MARGIN, foot ? foot.top / innerHeight : 1)];
}
const HEADER = 0.07, MARGIN = 0.03;
/** Where those words are (px), each as wide as it is written. */
function written(): MapSize["words"] {
  const range = new Range();
  return $$(".column > *, .day-line > *", words).map((it) => {
    range.selectNodeContents(it);
    const { left, top, right, bottom } = range.getBoundingClientRect();
    return [left, top, right, bottom];
  });
}
async function openMap() {
  if (mapOpened || leaving) return;
  mapOpened = true;
  const { EarthMap } = await import("./map.ts"), map = menu.map = new EarthMap(() => ({ free: free(), words: written() }));
  mapHost.append(map.root);
  tellMap();
  if (screen!.mapped) screen!.behindReady?.(); else map.choose(PORTUGAL.id, null, "");
  await map.ready;
  map.root.classList.add("there");
  map.rest(!screen!.mapped);
}
function tellMap() { for (const rail of railways()) menu.map?.knows(rail); }
