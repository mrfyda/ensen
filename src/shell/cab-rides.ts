// CAB RIDES — the filmed Routes on the globe, and one of them from close by, where its film
// is started. They need no timetable.

import { routeHref } from "../content/hrefs.ts";
import { hashOf } from "./addresses.ts";
import { wayOf } from "./board.ts";
import { stepped } from "./choice.ts";
import { attr, need } from "./dom.ts";
import { SAID_IN } from "./keys.ts";
import { List } from "./list.ts";
import { rideBy } from "./prototype-stops/ride.ts";
import { variant } from "./prototype-stops/variant.ts";
import { made } from "./screen.ts";
import { MAP_MS, Stretch, stretchNamed, wayBetween } from "./stretch.ts";

import type { Ride } from "./rides.ts";
import type { Menu, Screen } from "./screen.ts";

let rides: Ride[] = [], on = "";
const NO_FILM = import.meta.env.DEV
  ? "Its film is not on this computer: films are not kept with the code. docs/media-reconstitution.md says how to make it."
  : "This copy of the game came without its film.";

export function cabRides(menu: Menu, [id, from, to]: string[]): Screen {
  if (!rides.length) return coming(menu);
  const one = rides.find((r) => r.id === id);
  if (!one) return all(menu);
  const part = from && to && one.film !== false ? stretchNamed(one.calls.map((c) => c.name), from, to) : null;
  if (variant() !== "0") { one.film ??= true; return rideBy(menu, one, part ?? { at: 0, to: one.calls.length - 1 }, (by) => { const i = rides.indexOf(one), to = stepped(rides.length, i, by); if (to !== i) { on = rides[to].id; menu.stay("cab-rides", on); menu.again(); } }); }
  return part ? stretchOf(menu, one, part) : ride(menu, one);
}

/** While the rides are being read. */
function coming(menu: Menu): Screen {
  const root = made(`<section class="column" aria-label="Cab rides"><p class="facts">Looking up the rides…</p></section>`);
  import("./rides.ts").then(({ loadRides }) => loadRides()).then((found) => { rides = found; if (root.isConnected) menu.again(); },
    (err: unknown) => { console.error(err); need(".facts", root).textContent = "The rides could not be read. Load this page again to try once more."; });
  return { root, mapped: true, where: "", does() {} };
}

const facts = (r: Ride) => `${attr(r.line)}. ${wayOf(r.minutes * 60, r.km * 1000, r.stops)}.`;
const titleOf = (r: Ride) => `${r.from} – ${r.to}`;

function all(menu: Menu): Screen {
  const root = made(`<section class="column" aria-label="Cab rides"><p class="facts"></p><p class="go"><button class="start">Go there</button></p></section>`);
  const list = new List("Cab rides", choose, open), chosen = () => rides[list.on];
  root.prepend(list.root);
  list.fill(rides.map((r) => ({ row: `${attr(titleOf(r))}<small>${attr(r.country)}</small>` })), Math.max(0, rides.findIndex((r) => r.id === on)));
  need(".start", root).onclick = open;
  function choose() {
    on = chosen().id;
    need(".facts", root).innerHTML = `${facts(chosen())} Filmed from the cab.`;
    show();
  }
  function show() { menu.map?.show({ places: rides.map((r) => ({ id: r.id, name: titleOf(r), ...r.at })), on: chosen().id }); }
  function open() { menu.go("cab-rides", chosen().id); }
  choose();
  return {
    root, mapped: true, where: "",
    does(deed) {
      if (deed === "next" || deed === "later") list.step(1);
      if (deed === "before" || deed === "earlier") list.step(-1);
      if (deed === "open") open();
    },
    behindReady() {
      if (!menu.map) return;
      menu.map.onPick = (id) => { const i = rides.findIndex((r) => r.id === id); if (i === list.on) open(); else list.choose(i); };
      show();
    },
  };
}

function ride(menu: Menu, r: Ride): Screen {
  on = r.id;
  const root = made(`<section class="column" aria-label="Cab rides">
    <p class="from">${attr(r.country)}</p><h2>${attr(titleOf(r))}</h2><p class="facts">${facts(r)} ${attr(r.unit)}. ${attr(r.light)}.</p>
    <p class="small">Filmed by <a href="${attr(r.url)}" rel="external noopener" target="_blank">${attr(r.by)}</a>. The film goes as fast as you drive.</p>
    <p class="go">${r.film === false ? NO_FILM : '<button class="start">Start driving</button>'}${r.film !== false && parted(r) ? ' <button class="less">Part of it</button>' : ""}</p>
  </section>`), start = root.querySelector<HTMLElement>(".start"), less = root.querySelector<HTMLElement>(".less"), back = hashOf("cab-rides", r.id);
  const begin = () => { if (start) menu.ride({ href: routeHref(r.id, { back }), back: `index.html#${back}`, coming: r.coming, film: true }); };
  const part = () => menu.go("cab-rides", r.id, r.calls[0].name, r.calls.at(-1)!.name);
  if (start) start.onclick = begin;
  if (less) less.onclick = part;
  if (r.film === undefined) void lookForFilm(r).then(() => { if (r.film === false && root.isConnected) menu.again(); });
  const step = (by: 1 | -1) => { const i = rides.indexOf(r), to = stepped(rides.length, i, by); if (to !== i) { menu.stay("cab-rides", rides[to].id); menu.again(); } };
  return {
    root, mapped: true, where: "", keys: !start ? SAID_IN.noFilm : less ? SAID_IN.ride : SAID_IN.wholeRide, up: ["cab-rides"],
    does(deed) {
      if (deed === "next" || deed === "later") step(1);
      if (deed === "before" || deed === "earlier") step(-1);
      if (deed === "open") begin();
      if (deed === "part" && less) part();
    },
    behindReady() { menu.map?.show({ film: r.id, stops: r.stations }); },
  };
}

/** Whether it stops anywhere between its ends. */
const parted = (r: Ride) => r.calls.length > 2;

/** A stretch of a ride: where to get on, and where to get off. */
function stretchOf(menu: Menu, r: Ride, { at, to }: { at: number; to: number }): Screen {
  on = r.id;
  const root = made(`<section class="column" aria-label="Part of a cab ride">
    <p class="from">${attr(r.country)}</p><h2></h2>
    <p class="facts" aria-live="polite"></p><p class="go"><button class="start">Start driving</button></p>
  </section>`), facts = need(".facts", root), last = r.calls.length - 1;
  const stretch = new Stretch({ calls: r.calls, at, to, ends: ["on", "off"], changed, open: begin }), ends = () => [r.calls[stretch.at].name, r.calls[stretch.to].name] as const, address = () => ["cab-rides", r.id, ...ends()] as const;
  let mapDue = 0;
  facts.before(...stretch.parts);
  function say() {
    need("h2", root).textContent = ends().join(" – ");
    facts.textContent = `${stretch.at || stretch.to < last ? wayBetween(r.calls, stretch.at, stretch.to) : wayOf(r.minutes * 60, r.km * 1000, r.stops)}.`;
  }
  function changed() {
    say();
    clearTimeout(mapDue);
    mapDue = window.setTimeout(light, MAP_MS);
  }
  function light() {
    const [from, to] = ends(), at = (name: string) => r.stations.findIndex((s) => s.name === name);
    menu.map?.show({ film: r.id, stops: r.stations.map((s) => ({ ...s, end: s.name === from || s.name === to })), part: [at(from), at(to)] });
    menu.stay(...address());
  }
  function begin() {
    light();
    const back = hashOf(...address()), [from, to] = ends();
    menu.ride({ href: routeHref(r.id, { from: stretch.at ? from : null, to: stretch.to < last ? to : null, back }), back: `index.html#${back}`, coming: { ...r.coming, title: `${from} – ${to}` }, film: true });
  }
  need(".start", root).onclick = begin;
  say();
  if (r.film === undefined) void lookForFilm(r).then(() => { if (r.film === false && root.isConnected) menu.again(); });
  return {
    root, mapped: true, where: "", keys: SAID_IN.part, up: ["cab-rides", r.id],
    does: (deed) => stretch.does(deed),
    behindReady() {
      if (!menu.map) return;
      menu.map.onPick = (i) => { const { name } = r.stations[Number(i)] ?? {}; if (name) stretch.pick(name); };
      light();
    },
    leave() { clearTimeout(mapDue); },
  };
}

/** Asks whether its film is there. */
async function lookForFilm(ride: Ride): Promise<void> {
  if (import.meta.env.DEV) { ride.film = true; return; }   // PROTOTYPE: pretends that every film is here
  try {
    const answer = await fetch(ride.recording, { method: "HEAD" });
    // Vite answers for a missing file with index.html and a 200.
    ride.film = answer.ok && !answer.headers.get("content-type")?.startsWith("text/html");
  } catch { /* It may be there: starting it will tell. */ }
}
