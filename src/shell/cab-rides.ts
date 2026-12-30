// CAB RIDES — the filmed Routes on the globe, and one of them from close by, where its film
// is started. They need no timetable.

import { routeHref } from "../content/hrefs.ts";
import { hashOf } from "./addresses.ts";
import { stepped } from "./choice.ts";
import { attr, need } from "./dom.ts";
import { SAID_IN } from "./keys.ts";
import { List } from "./list.ts";
import { made } from "./screen.ts";

import type { Ride } from "./rides.ts";
import type { Menu, Screen } from "./screen.ts";

let rides: Ride[] = [], on = "";
const NO_FILM = import.meta.env.DEV
  ? "Its film is not on this computer: films are not kept with the code. docs/media-reconstitution.md says how to make it."
  : "This copy of the game came without its film.";

export function cabRides(menu: Menu, [id]: string[]): Screen {
  if (!rides.length) return coming(menu);
  const one = rides.find((r) => r.id === id);
  return one ? ride(menu, one) : all(menu);
}

/** While the rides are being read. */
function coming(menu: Menu): Screen {
  const root = made(`<section class="column" aria-label="Cab rides"><p class="facts">Looking up the rides…</p></section>`);
  import("./rides.ts").then(({ loadRides }) => loadRides()).then((found) => { rides = found; if (root.isConnected) menu.again(); },
    (err: unknown) => { console.error(err); need(".facts", root).textContent = "The rides could not be read. Load this page again to try once more."; });
  return { root, mapped: true, where: "", does() {} };
}

const facts = (r: Ride) => `${attr(r.line)}. ${r.km} km, ${r.minutes} min, ${r.stops ? `${r.stops} ${r.stops === 1 ? "stop" : "stops"} on the way` : "no stop on the way"}.`;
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
      if (deed === "next") list.step(1);
      if (deed === "before") list.step(-1);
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
    <p class="go">${r.film === false ? NO_FILM : '<button class="start">Start driving</button>'}</p>
  </section>`), start = root.querySelector("button"), back = hashOf("cab-rides", r.id);
  const begin = () => { if (start) menu.ride({ href: routeHref(r.id, { back }), back: `index.html#${back}`, coming: r.coming, film: true }); };
  if (start) start.onclick = begin;
  if (r.film === undefined) void lookForFilm(r).then(() => { if (r.film === false && root.isConnected) menu.again(); });
  const step = (by: 1 | -1) => { const i = rides.indexOf(r), to = stepped(rides.length, i, by); if (to !== i) { menu.stay("cab-rides", rides[to].id); menu.again(); } };
  return {
    root, mapped: true, where: "", keys: start ? SAID_IN.ride : SAID_IN.noFilm, up: ["cab-rides"],
    does(deed) {
      if (deed === "next") step(1);
      if (deed === "before") step(-1);
      if (deed === "open") begin();
    },
    behindReady() { menu.map?.show({ film: r.id, stops: r.stations }); },
  };
}

/** Asks whether its film is there. */
async function lookForFilm(ride: Ride): Promise<void> {
  try {
    const answer = await fetch(ride.recording, { method: "HEAD" });
    // Vite answers for a missing file with index.html and a 200.
    ride.film = answer.ok && !answer.headers.get("content-type")?.startsWith("text/html");
  } catch { ride.film = undefined; }
}
