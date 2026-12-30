// TO THE CAB — from the menu into a drive without a page between them: the drive is loaded
// into this page, behind what the menu shows, and the menu goes when it can be seen.

import * as WayIn from "../route/way-in.ts";
import { serviceHref } from "../content/hrefs.ts";
import { hashOf } from "./addresses.ts";
import { CATEGORIES, lisbonClock } from "./board.ts";
import { need } from "./dom.ts";

import type { Glide } from "../route/glide.ts";
import type { TrainWithCalls } from "./board.ts";
import type { Coming } from "../route/way-in.ts";

export interface Way {
  href: string;
  coming: Coming;
  /** Where in the menu one comes back to. */
  back: string;
  film?: boolean;
  /** Goes along with the loading. */
  glides(glide: Glide): void;
  /** The drive can be seen, and hides the menu soon. */
  arrived(): void;
}

/** Where a train is taken up, and what is said of it on the way. */
export function wayTo(train: TrainWithCalls, at: number, back = hashOf("drive", train.calls[at].station.id, train.number, train.date)): Pick<Way, "href" | "coming" | "back"> {
  const { station, dep } = train.calls[at];
  return {
    href: serviceHref(train.number, train.date, { from: at ? station.name : null, back }), back: `index.html#${back}`,
    coming: { title: `${lisbonClock(dep!).hm} ${train.calls.at(-1)!.station.name}`, under: `${CATEGORIES[train.category]} ${train.number} from ${station.name}` },
  };
}

export function toTheCab({ href, coming, back, film, glides, arrived }: Way): void {
  const menu = need("#menu");
  menu.classList.add("leaving");
  WayIn.begin({ coming, back, film, glides, arrived() { menu.classList.add("gone"); arrived(); } });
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
  const { head, body } = new DOMParser().parseFromString(await answer.text(), "text/html"), styles = [...head.querySelectorAll("style, link[rel=stylesheet]"), ...body.querySelectorAll("style, link[rel=stylesheet]")];
  await Promise.all(styles.map((it) => new Promise((done) => {
    const own = document.importNode(it, true) as HTMLElement;
    if (own instanceof HTMLLinkElement) own.onload = own.onerror = done; else done(null);
    document.head.append(own);
  })));
  document.body.append(...[...body.children].filter((it) => !it.matches("script, style, link")).map((it) => document.importNode(it, true)));
  await import("../route/route-page.ts");
}
