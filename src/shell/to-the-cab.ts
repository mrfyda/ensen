// TO THE CAB — from the menu into a drive without a page between them: the drive is loaded
// into this page, behind what the menu shows, and the menu goes when it can be seen.

import * as WayIn from "../route/way-in.ts";
import { serviceHref } from "../content/hrefs.ts";
import { placeIn } from "../content/countries.ts";
import { hashOf } from "./addresses.ts";
import { clockAt } from "./board.ts";
import { need } from "./dom.ts";
import { nameOf } from "./out.ts";

import type { Coming } from "../route/way-in.ts";
import type { Train } from "./railway.ts";

export interface Way {
  href: string;
  coming: Coming;
  /** Where in the menu one comes back to. */
  back: string;
  film?: boolean;
  /** Goes along with the loading, of which so much is thought to be left (ms). */
  goes(leftMs: number): void;
  /** The drive can be seen, and hides the menu soon. */
  arrived(): void;
}

/** Where a train is taken up and where one gets off, and what is said of it on the way. */
export function wayTo(train: Train, at: number, back?: string, to = train.calls.length - 1): Pick<Way, "href" | "coming" | "back"> {
  const { station, dep } = train.calls[at], { country, clocks } = train.rail, end = train.calls[to].station, part = to < train.calls.length - 1;
  back ??= hashOf("drive", ...placeIn(country), station.id, train.number, train.date, ...(part ? [end.id] : []));
  return {
    href: serviceHref(train.number, train.date, { country: placeIn(country)[0], from: at ? station.name : null, to: part ? end.name : null, back }), back: `index.html#${back}`,
    coming: { title: `${clockAt(clocks, dep!)} ${end.name}`, under: `${nameOf(train)} from ${station.name}` },
  };
}

export function toTheCab({ href, coming, back, film, goes, arrived }: Way): void {
  const menu = need("#menu");
  menu.classList.add("leaving");
  WayIn.begin({ coming, back, film, goes, arrived() { menu.classList.add("gone"); arrived(); } });
  // First the picture that answers the key.
  requestAnimationFrame(() => setTimeout(() => {
    history.pushState(null, "", href);
    openDrive().catch((err: unknown) => { console.error("the drive opens in a page of its own:", err); location.reload(); });
  }));
}

/** Puts the drive's page into this one: its styles, its elements and then its code. */
async function openDrive() {
  const answer = await fetch("route.html");
  if (!answer.ok) throw new Error(`route.html → HTTP ${answer.status}`);
  const page = new DOMParser().parseFromString(await answer.text(), "text/html");
  await Promise.all([...page.querySelectorAll("style, link[rel=stylesheet]")].map((it) => new Promise((done) => {
    const own = document.importNode(it, true) as HTMLElement;
    if (own instanceof HTMLLinkElement) own.onload = own.onerror = done; else done(null);
    document.head.append(own);
  })));
  document.body.append(...[...page.body.children].filter((it) => !it.matches("script, style, link")).map((it) => document.importNode(it, true)));
  await import("../route/route-page.ts");
}
