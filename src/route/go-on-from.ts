// GO ON FROM — another stop of the same train, chosen while the drive is paused. The drive that goes on from there is a new
// one, at an address of its own: what was driven before cannot be joined to it, for the way between was not driven.

import { need } from "../shell/dom.ts";
import { made } from "../shell/screen.ts";
import { amongCalls, endFrom, wayBetween } from "./booked.ts";
import { openOver } from "./over-drive.ts";
import { stopLine } from "./stop-line.ts";

import "./go-on-from.css";

import type { Drive } from "./drive.ts";

/** `next`: the station that the train stands at or comes to, and how far it still is (m). */
export function openGoOnFrom({ calls, end, onFrom }: Pick<Drive, "calls" | "end" | "onFrom">, next: { name: string; distanceM: number }, closed: () => void): void {
  const last = calls.length - 1, here = Math.max(0, calls.findIndex((c) => c.name === next.name)), go = () => { location.href = onFrom(at); };
  let at = Math.min(last - 1, here);
  const sheet = made(`<section class="column elsewhere"><div aria-live="polite"><p class="facts"></p><p class="small"></p></div><p class="go"><button class="start">Go on from here</button></p></section>`);
  const line = stopLine({
    label: "Where to go on from", calls, at, end, train: amongCalls(calls, here, next.distanceM),
    chosen(i) {
      at = i;
      need(".facts", sheet).textContent = `${wayBetween(calls, at, endFrom(at, end, last))}.`;
      need(".small", sheet).innerHTML = `The train stands there shortly before ${calls[at].dep}. <span>The score begins anew.</span>`;
    },
  });
  sheet.prepend(line.root);
  need(".start", sheet).onclick = go;
  openOver({
    label: "Go on from another stop", place: "go-on", sheet, first: line.root, closed,
    does(deed) {
      if (deed === "next") line.step(1);
      if (deed === "before") line.step(-1);
      if (deed === "open") go();
    },
  });
}
