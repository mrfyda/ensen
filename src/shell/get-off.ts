// GET OFF — where to get off a train that was chosen in Drive: its stops in place of the
// trains, and the map lights the way as far as the one that is chosen.

import { placeIn } from "../content/countries.ts";
import { clockAt, whenLeaves } from "./board.ts";
import { attr, need } from "./dom.ts";
import { now } from "./clock.ts";
import { SAID_IN } from "./keys.ts";
import { nameOf } from "./out.ts";
import { made } from "./screen.ts";
import { bookedOf, MAP_MS, Stretch, wayBetween } from "./stretch.ts";

import type { Train } from "./railway.ts";
import type { Menu, Screen } from "./screen.ts";

/** The map has to stand for so long before the train itself is made (ms). */
const TRAIN_MS = 1100;

/** Has a train made once the map stands, to be seen on the way to its cab. */
export function bringTrain(menu: Menu, train: Train, at: number): void {
  // It stands where it starts from: elsewhere on its way one gets in without seeing it first.
  // And it is seen only on the way to its cab: so it waits there, however long one takes to choose it.
  menu.map?.afterwards(TRAIN_MS, at === 0 && !train.bus ? () => menu.behind.show(train, "drive", 0)?.stay(true) : null);
}

/** `to`: the call that is chosen at first. */
export function getOff(menu: Menu, train: Train, at: number, to: number): Screen {
  const { rail, calls, number, date } = train, { country, clocks } = rail, here = calls[at], own = ["drive", ...placeIn(country), here.station.id, String(number), date] as const;
  const booked = bookedOf(calls, clocks), last = calls.length - 1;
  const root = made(`<section class="column drive" aria-label="Where to get off">
    <p class="from"><b>${attr(nameOf(train))}</b> from ${attr(here.station.name)} at ${clockAt(clocks, here.dep!)}</p>
    <p class="facts" aria-live="polite"></p>
    <p class="go"><button class="start">Start driving</button> <span></span></p>
  </section>`), facts = need(".facts", root);
  const stretch = new Stretch({ calls: booked, at, to, ends: ["off"], changed, open: begin });
  let mapDue = 0;
  facts.before(...stretch.parts);

  function changed() {
    say();
    clearTimeout(mapDue);
    mapDue = window.setTimeout(light, MAP_MS);
  }
  const say = (more = "") => { facts.textContent = `To ${calls[stretch.to].station.name}: ${wayBetween(booked, at, stretch.to)}.${more}`; };
  /** On the map, and in the address. */
  function light() {
    menu.map?.choose(country.id, { calls: calls.map((c) => c.station.id), at, ...(stretch.to < last && { to: stretch.to }) }, here.station.id);
    menu.stay(...own, calls[stretch.to].station.id);
  }
  function begin() { light(); menu.drive(train, at, undefined, stretch.to); }
  need(".start", root).onclick = begin;
  say();

  return {
    root, mapped: true, rail, where: here.station.name, keys: SAID_IN.getOff, up: [...own],
    tick(moment = new Date(now())) { need(".go span", root).textContent = whenLeaves(clocks, here.dep!, moment); },
    does: (deed) => stretch.does(deed),
    behindReady() {
      if (!menu.map) return;
      menu.map.onPick = (id) => {
        const name = rail.board.station(id)?.name;
        if (name && !stretch.pick(name)) say(name === here.station.name ? "" : ` It does not stop at ${name} on the way from here.`);
      };
      light();
      bringTrain(menu, train, at);
    },
    leave() { clearTimeout(mapDue); menu.map?.afterwards(); },
  };
}
