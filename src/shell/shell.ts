// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — the menu. index.html has its first picture, which needs no code; this puts
//  the words on it at once, and then brings in what takes longer: the timetable, and in
//  workers the world behind the words (behind.ts) and the map (map.ts), first the one that
//  is looked at. No key waits for any of them.
// ─────────────────────────────────────────────────────────────────────────

import { addressOf, hashOf } from "./addresses.ts";
import { Behind } from "./behind.ts";
import { lisbonTimeOf } from "./board.ts";
import { now } from "./clock.ts";
import { $, need } from "./dom.ts";
import { driveFrom } from "./drive-from.ts";
import { home, WORDS } from "./home.ts";
import * as Music from "./music.ts";
import { loadRailway, whyNone } from "./railway.ts";
import { made } from "./screen.ts";
import { toTheCab, wayTo } from "./to-the-cab.ts";

import type { ScreenName } from "./addresses.ts";
import type { TrainWithCalls } from "./board.ts";
import type { Menu, Screen } from "./screen.ts";

const TICK_MS = 500;
const root = need("#menu"), words = need("#words"), where = need("#where"), keys = need("#keys"), back = need("#back"), sound = need("#sound"), mapHost = need("#map");
let screen: Screen | null = null, name: ScreenName = "home", leaving = false;

const menu: Menu = {
  rail: null, none: null, behind: new Behind(), map: null,
  go(to, ...parts) { history.pushState(null, "", `#${hashOf(to, ...parts)}`); show(); },
  stay(to, ...parts) { history.replaceState(null, "", `#${hashOf(to, ...parts)}`); },
  drive(train, at) { if (!leaving) drive(train, at); },
};

const SCREENS: Record<ScreenName, (parts: string[]) => Screen> = {
  home: () => home(menu),
  drive: (parts) => driveFrom(menu, parts),
  watch: () => later("Watch"),
  depot: () => later("Depot"),
  "cab-rides": () => later("Cab rides"),
};
const later = (word: string): Screen => ({ root: made(`<section class="column"><h2>${word}</h2><p class="facts">Not built yet.</p></section>`), mapped: false, keys: "esc back", where: "", key: () => false });

/** Shows what the address says. */
function show() {
  const { screen: to, parts } = addressOf(location.hash);
  screen?.leave?.();
  name = to;
  root.dataset.screen = to;
  screen = SCREENS[to](parts);
  words.replaceChildren(screen.root);
  root.classList.toggle("mapped", screen.mapped);
  back.hidden = to === "home";
  keys.textContent = screen.keys;
  (screen.root.querySelector<HTMLElement>("[role=listbox]") ?? (to === "home" ? null : screen.root.querySelector("button")))?.focus({ preventScroll: true });
  document.title = to === "home" ? "沿線 ENSEN" : `${WORDS.find((w) => w.screen === to)!.word} · 沿線 ENSEN`;
  tick();
  // What is behind has to be looked at by the browser too: after the picture that answers the key.
  afterwards(() => {
    menu.behind.rest(screen!.mapped);
    menu.map?.rest(!screen!.mapped);
    screen!.behindReady?.();
  });
}
const afterwards = (f: () => void) => requestAnimationFrame(() => setTimeout(f));

function tick() {
  if (document.hidden || leaving) return;
  const moment = new Date(now());
  where.innerHTML = `<b>${lisbonTimeOf(moment)}</b> ${screen!.where}`;
  screen!.tick?.(moment);
}

// ── Keys and pointer ─────────────────────────────────────────────────────
function pressed(e: KeyboardEvent) {
  Music.touch();
  const at = e.target as HTMLElement;
  if (leaving || e.metaKey || e.ctrlKey || e.altKey || at.matches("input, select")) return;
  // A button or link that was gone to with the tab key is pressed by itself.
  if ((e.key === "Enter" || e.key === " ") && at.matches("a, button") && !at.closest("nav")) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (screen!.key(key)) e.preventDefault();
  else if (key === "Escape" && name !== "home") menu.go("home");
  else if (key === "m") mute();
}
function mute() { sound.textContent = Music.toggle() ? "Music on" : "Music off"; }
addEventListener("keydown", pressed);
addEventListener("pointerdown", Music.touch);
back.onclick = () => menu.go("home");
sound.onclick = mute;
sound.textContent = Music.isOn() ? "Music on" : "Music off";
addEventListener("popstate", () => { if (leaving) location.reload(); else show(); });

// ── Into the cab ─────────────────────────────────────────────────────────
function drive(train: TrainWithCalls, at: number) {
  leaving = true;
  clearInterval(ticking);
  screen!.leave?.();
  Music.end();
  const { behind, map } = menu, along = at === 0 && behind.has(train);
  behind.forget();
  if (along) { behind.rest(false); root.classList.remove("mapped"); } else if (screen!.mapped) behind.dispose();
  toTheCab({
    ...wayTo(train, at, name === "home" ? "home" : undefined),
    glides(glide) { if (along) behind.backdrop?.enter(glide); else map?.enter(glide); },
    arrived() { setTimeout(() => { behind.dispose(); map?.dispose(); root.remove(); }, FADES_MS); },
  });
}
const FADES_MS = 750;

// ── What comes in behind ─────────────────────────────────────────────────
show();
const ticking = setInterval(tick, TICK_MS);
afterwards(() => void behind());

async function behind() {
  try {
    menu.rail = await loadRailway();
    Music.useTimetable(menu.rail.timetable);
  } catch (err) {
    menu.none = whyNone(err);
  }
  if (leaving) return;
  show();
  // First what is looked at.
  if (screen!.mapped) await openMap();
  else setTimeout(() => void openMap(), MAP_LATER_MS);
}
/** The map is made when it is looked at, or when the world behind the first screen has had time to come. */
const MAP_LATER_MS = 6000;
let mapOpened = false;
async function openMap() {
  if (mapOpened || !menu.rail || leaving) return;
  mapOpened = true;
  const { EarthMap } = await import("./map.ts"), { timetable, board } = menu.rail;
  const map = menu.map = new EarthMap(timetable.stations.map(({ id, name, lat, lon }) => ({ id, name, lat, lon, weight: board.weight(id) })));
  map.covered = () => { const box = $(".column", words)?.getBoundingClientRect(); return !box ? [0, 0] : innerWidth > innerHeight ? [box.right, 0] : [0, innerHeight - box.top]; };
  mapHost.append(map.root);
  screen!.behindReady?.();
  await map.ready;
  map.root.classList.add("there");
  map.rest(!screen!.mapped);
}
